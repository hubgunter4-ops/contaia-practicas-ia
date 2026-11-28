// Reparación D — Recarga: el perfil y la sesión sobreviven
// (Paso 8, re-verificación con v106).
//
// Con la v106 el usuario ya seguía identificado tras recargar, pero
// el perfil fiscal y la sesión NO sobrevivían a la recarga, y la
// sesión que se mostraba en el selector nunca llegaba a activarse.
// Tres causas raíz, todas en el cliente:
//
// 1. La carga de perfiles corría una sola vez al montar la isla,
//    antes de que existiera el cliente de Supabase Auth: el primer
//    render() del arranque va antes de initializeAuthClient, así
//    que requestTools("profiles") fallaba sin cliente y nada la
//    reintentaba — el manejador de contaia:auth-updated solo
//    recargaba perfiles en "tools" y el repintado posterior solo
//    releía unos perfiles que seguían vacíos. El Creador se quedaba
//    en "Sin perfil fiscal" tras recargar aunque el usuario ya
//    estuviera identificado.
// 2. La sesión del borrador local se descartaba en mountIsland
//    cuando los perfiles llegaban tarde: clientId aún era "" y la
//    condición pedía que la sesión perteneciera al RFC restaurado.
//    Al adoptarse el cliente después, la sesión no volvía y la carga
//    quedaba huérfana ("Sesión: pendiente") aunque el modelo
//    siguiera en memoria.
// 3. La restauración remota fusionaba la lista del servidor sin
//    activar ninguna sesión, y el selector enseñaba la primera
//    opción por defecto mientras pagosSesion seguía null: la
//    jerarquía decía "Sesión: pendiente" y la subida quedaba
//    deshabilitada. Con una sola opción el usuario ni siquiera
//    podía activarla a mano (elegir el valor que ya se muestra no
//    dispara ningún cambio) y crear una nueva con ese nombre se
//    rechazaba como duplicada: un callejón sin salida.
//
// Estos tests fijan las tres: reintento de perfiles al resolverse la
// sesión, re-adopción de la sesión del borrador al llegar el perfil,
// activación de la sesión única restaurada con su borrador, y
// selector que no enseña una sesión que no está activa.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  crearSesionPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  clearTablasHibridoSession,
  loadTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC = "XAXX010101000";
const PERFIL = { id: "perfil-paso8", name: "Empresa Prueba Paso 8", rfc: RFC, regimen: "601" };
const PERFIL2 = { id: "perfil-2", name: "Otra Empresa", rfc: "AAA010101AAA", regimen: "601" };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";
const UUID_PRUEBA = "11111111-2222-3333-4444-555555555555";
const UUID_SEGUNDA = "22222222-3333-4444-5555-666666666666";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function esperarCondicion(condicion, mensaje, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return;
    await sleep(10);
  }
  throw new Error(mensaje);
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function capturingHost() {
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
    replaceChildren: function (...nodes) { this.innerHTML = nodes.length ? nodes.map(String).join("") : ""; },
    handlers,
  };
  return host;
}

class FakeInput {
  constructor() {
    this.files = [ZIP_BYTES];
    this.value = "pagos-demo.zip";
  }
  matches(selector) {
    return selector === "[data-th-pagos-archivo]";
  }
}

function dispatchChange(host, target, ElementClass) {
  globalThis.Element = ElementClass;
  try {
    host.handlers.change({ target });
  } finally {
    delete globalThis.Element;
  }
}

function respuesta(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ data }),
  };
}

// Servidor falso con estado, como /api/pagos/* (misma forma que en
// tablas-hibrido-usuario-pendiente.test.js).
class FakePagosServer {
  constructor() {
    this.empresas = [{ id: "empresa-1", rfc: RFC }];
    this.sesiones = [];
    this.borradores = new Map();
    this.llamadas = [];
  }
  puts() {
    return this.llamadas.filter((llamada) => llamada.method === "PUT" && llamada.ruta === "/api/pagos/borrador");
  }
  async fetch(url, options = {}) {
    const method = options.method || "GET";
    const [ruta, query = ""] = String(url).split("?");
    const params = new URLSearchParams(query);
    const auth = options.headers?.Authorization || "";
    if (auth !== `Bearer ${TOKEN}`) return respuesta(401, null);
    if (method === "GET" && ruta === "/api/pagos/empresas") {
      return respuesta(200, this.empresas);
    }
    if (method === "GET" && ruta === "/api/pagos/sesiones") {
      return respuesta(200, this.sesiones.filter((item) => item.rfc === params.get("rfc")));
    }
    if (method === "POST" && ruta === "/api/pagos/sesiones") {
      const cuerpo = JSON.parse(options.body);
      const existente = this.sesiones.find(
        (item) => item.nombre.trim().toLowerCase() === String(cuerpo.nombre || "").trim().toLowerCase(),
      );
      if (existente) return respuesta(409, null);
      const creada = {
        id: `00000000-0000-4000-8000-${String(this.sesiones.length + 1).padStart(12, "0")}`,
        rfc: cuerpo.rfc,
        tipo: cuerpo.tipo || "sesion",
        nombre: cuerpo.nombre,
        descripcion: "",
        created_at: new Date().toISOString(),
      };
      this.sesiones.push(creada);
      return respuesta(201, creada);
    }
    if (method === "GET" && ruta === "/api/pagos/borrador") {
      const estado = this.borradores.get(params.get("sesion_id")) || null;
      return respuesta(200, estado ? { id: "borrador-1", rfc: params.get("rfc"), sesion_id: params.get("sesion_id"), estado, updated_at: "", created_at: "" } : null);
    }
    if (method === "PUT" && ruta === "/api/pagos/borrador") {
      const cuerpo = JSON.parse(options.body);
      this.llamadas.push({ method, ruta, cuerpo });
      if (!cuerpo?.rfc || !cuerpo?.sesion_id || !cuerpo?.estado) return respuesta(400, null);
      this.borradores.set(cuerpo.sesion_id, cuerpo.estado);
      return respuesta(200, { sesion_id: cuerpo.sesion_id });
    }
    return respuesta(404, null);
  }
}

function selectorSesion(html) {
  const inicio = html.indexOf("<select data-th-pagos-sesion");
  const fin = html.indexOf("</select>", inicio);
  return html.slice(inicio, fin);
}

async function montarIsla(storage, servidor, extras = {}) {
  const host = capturingHost();
  const instance = await mountIsland({
    host,
    islandId: "hibrido",
    session: { storage },
    capabilities: {
      getFiscalProfiles: () => [{ ...PERFIL }],
      getSelectedProfileId: () => PERFIL.id,
      getCurrentUser: () => ({ ...USUARIO }),
      getAccessToken: async () => TOKEN,
      fetchPagos: (url, options) => servidor.fetch(url, options),
      ...extras,
    },
  });
  return { host, instance };
}

// Sube el fixture en la isla montada y espera a que el modelo llegue
// al servidor (PUT del autoguardado por debounce).
async function subirFixture(host, servidor) {
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`,
  );
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  await esperarCondicion(
    () => servidor.puts().some((put) => put.cuerpo.estado.carga.modelo?.complementos.length === 15),
    "el autoguardado remoto no subió el modelo",
  );
}

// --- 1. Perfiles tardíos: la sesión del borrador vuelve al adoptarse el cliente ---

test("recarga con perfiles tardíos: la sesión del borrador vuelve al adoptarse el cliente", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  resetTablasHibridoWorkspace();
  const primera = await montarIsla(storage, servidor);
  await subirFixture(primera.host, servidor);
  await primera.instance.destroy();
  // El borrador local guarda la sesión con su modelo.
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.sesion.nombre, "Prueba Paso 8");
  assert.equal(local.pagos.carga.modelo.complementos.length, 15);

  // Recarga: la memoria se vacía, los perfiles llegan tarde (como en
  // el arranque real, donde el primer render corre antes de que el
  // cliente de Supabase Auth exista).
  resetTablasHibridoWorkspace();
  let perfiles = [];
  let seleccion = "";
  const segunda = await montarIsla(storage, servidor, {
    getFiscalProfiles: () => perfiles.map((perfil) => ({ ...perfil })),
    getSelectedProfileId: () => seleccion,
  });
  // Al montar sin perfiles, el cliente queda vacío y la sesión del
  // borrador se descarta (su RFC no se puede comprobar todavía),
  // aunque la carga sigue en memoria.
  assert.equal(tablasHibridoState.clientId, "");
  assert.equal(tablasHibridoState.pagosSesion, null);
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  // Llegan los perfiles (la carga que en producción reintenta la
  // Reparación D al resolverse la sesión): el repintado adopta el
  // cliente y con él la sesión del borrador.
  perfiles = [{ ...PERFIL }];
  seleccion = PERFIL.id;
  segunda.instance.update();
  await esperarCondicion(
    () => tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
    "la sesión del borrador no volvió al adoptarse el cliente",
  );
  assert.equal(tablasHibridoState.clientId, PERFIL.id);
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  assert.match(segunda.host.innerHTML, /Usuario: hubgunter4@gmail\.com/);
  assert.doesNotMatch(segunda.host.innerHTML, /Sesión: pendiente/);
  assert.doesNotMatch(segunda.host.innerHTML, /Falta elegir o crear una sesión/);
  await segunda.instance.destroy();
});

// --- 2. Navegador nuevo: la sesión única del servidor se activa sola ---

test("recarga en navegador nuevo: la sesión única del servidor se activa sola y su borrador se descarga", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  resetTablasHibridoWorkspace();
  const primera = await montarIsla(storage, servidor);
  await subirFixture(primera.host, servidor);
  const sesionRemotaId = servidor.sesiones[0].id;
  await primera.instance.destroy();

  // Navegador nuevo: sin borrador local, solo el servidor. La sesión
  // y su carga sobreviven al cierre de sesión desde el servidor.
  resetTablasHibridoWorkspace();
  const storageNuevo = fakeStorage();
  assert.equal(loadTablasHibridoSession(storageNuevo), null);
  const segunda = await montarIsla(storageNuevo, servidor);
  await esperarCondicion(
    () => tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
    "la sesión única del servidor no se activó sola",
  );
  assert.equal(tablasHibridoState.pagosSesion.id, sesionRemotaId);
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no se restauró: ${tablasHibridoState.pagosCarga.estado}`,
  );
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  assert.equal(tablasHibridoState.pagosCarga.modelo.operaciones.length, 11);
  assert.equal(tablasHibridoState.pagosCarga.modelo.documentos.length, 10);
  assert.match(segunda.host.innerHTML, /Usuario: hubgunter4@gmail\.com/);
  assert.match(segunda.host.innerHTML, /Sesión: Prueba Paso 8/);
  assert.doesNotMatch(segunda.host.innerHTML, /Falta elegir o crear una sesión/);
  assert.ok(!segunda.host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  assert.match(segunda.host.innerHTML, /A-1002/);
  await segunda.instance.destroy();
});

// --- 3. La carga de otra sesión no se mezcla al activar la única remota ---

test("recarga con borrador de otra sesión: la carga ajena se limpia al activar la única remota", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  servidor.empresas.push({ id: "empresa-2", rfc: PERFIL2.rfc });
  resetTablasHibridoWorkspace();
  // El usuario trabajaba en otro RFC ("Cobranza enero", AAA010101AAA)
  // y su borrador local guarda esa sesión con su modelo.
  const primera = await montarIsla(storage, servidor, {
    getFiscalProfiles: () => [{ ...PERFIL }, { ...PERFIL2 }],
    getSelectedProfileId: () => PERFIL2.id,
  });
  const creada = crearSesionPagos("Cobranza enero");
  assert.equal(creada.ok, true);
  dispatchChange(primera.host, new FakeInput(), FakeInput);
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`,
  );
  await primera.instance.destroy();
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.sesion.nombre, "Cobranza enero");
  assert.equal(local.pagos.carga.modelo.complementos.length, 15);

  // En el servidor, el RFC actual solo tiene "Prueba Paso 8" y sin
  // borrador. Al abrir con el perfil de ese RFC, la única sesión
  // remota se activa sola, pero la carga en memoria es de otra
  // sesión: se limpia en vez de mostrarse bajo la sesión nueva.
  servidor.sesiones = servidor.sesiones.filter((item) => item.rfc === PERFIL2.rfc);
  servidor.sesiones.push({ id: UUID_PRUEBA, rfc: RFC, tipo: "sesion", nombre: "Prueba Paso 8", descripcion: "", created_at: "" });
  resetTablasHibridoWorkspace();
  const segunda = await montarIsla(storage, servidor, {
    getFiscalProfiles: () => [{ ...PERFIL }, { ...PERFIL2 }],
    getSelectedProfileId: () => PERFIL.id,
  });
  await esperarCondicion(
    () => tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
    "la sesión única del servidor no se activó sola",
  );
  assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "la carga de otra sesión no se mezcla con la activada");
  assert.doesNotMatch(segunda.host.innerHTML, /A-1002/);
  assert.match(segunda.host.innerHTML, /Sin carga todavía/);
  await segunda.instance.destroy();
});

// --- 4. El selector no enseña una sesión que no está activa ---

test("selector de sesión con varias sesiones y ninguna activa: muestra 'Elige una sesión', no la primera", () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = PERFIL.id;
  tablasHibridoState.pagosSesiones[PERFIL.id] = [
    { id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: PERFIL.id },
    { id: "sesion-2", nombre: "Cobranza febrero", tipo: "sesion", rfc: PERFIL.id },
  ];
  tablasHibridoState.pagosSesion = null;
  try {
    // Con usuario y RFC presentes, el primer nivel que falta es la
    // sesión: el motivo del breadcrumb es el de la sesión.
    const html = renderTablasHibridoWorkspace({ usuario: USUARIO.email, profiles: [{ ...PERFIL }], selectedProfileId: PERFIL.id });
    const select = selectorSesion(html);
    assert.ok(select.includes('<option value="" selected>Elige una sesión</option>'), "sin activa se muestra el placeholder");
    assert.ok(select.includes('<option value="sesion-1">Cobranza enero</option>'), "enero está en la lista sin marcar");
    assert.ok(select.includes('<option value="sesion-2">Cobranza febrero</option>'), "febrero está en la lista sin marcar");
    assert.ok(!select.includes('selected>Cobranza'), "ninguna sesión se enseña como activa");
    assert.ok(html.includes("Falta elegir o crear una sesión"), "la jerarquía sigue pendiente hasta elegir");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- 5. Guardas de cableado ---

function cuerpoFuncion(mainJs, firma) {
  const start = mainJs.indexOf(firma);
  assert.notEqual(start, -1, `${firma} no existe en src/main.js`);
  const end = mainJs.indexOf("\nfunction ", start + 1);
  return mainJs.slice(start, end === -1 ? undefined : end);
}

test("cableado: al resolverse la sesión se recargan los perfiles en el Creador si no cargaron", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const start = mainJs.indexOf('document.addEventListener("contaia:auth-updated"');
  assert.notEqual(start, -1, "el listener contaia:auth-updated no existe en src/main.js");
  const end = mainJs.indexOf("\n});", start);
  const body = mainJs.slice(start, end === -1 ? undefined : end);
  assert.match(body, /else if \(state\.section === "hibrido" && !toolsWorkspace\.loaded\) void loadToolsWorkspace\(\);/);
});

test("cableado: la restauración activa la sesión única del servidor", () => {
  const islandJs = readFileSync(new URL("../src/tablas-hibrido/island.js", import.meta.url), "utf8");
  assert.match(islandJs, /if \(!tablasHibridoState\.pagosSesion && fusionadas\.length === 1\)/);
  assert.match(islandJs, /tablasHibridoState\.pagosSesion = fusionadas\[0\];/);
});

test("cableado: la sesión del borrador vuelve al adoptarse el cliente tras llegar los perfiles", () => {
  const islandJs = readFileSync(new URL("../src/tablas-hibrido/island.js", import.meta.url), "utf8");
  assert.match(islandJs, /sesionBorrador\?\.rfc === tablasHibridoState\.clientId/);
  assert.match(islandJs, /tablasHibridoState\.pagosSesion = sesionBorrador;/);
});

test("cableado: el selector de sesión no enseña una sesión inactiva", () => {
  const workspaceJs = readFileSync(new URL("../src/tablas-hibrido/workspace.js", import.meta.url), "utf8");
  assert.match(workspaceJs, /Elige una sesión/);
});
