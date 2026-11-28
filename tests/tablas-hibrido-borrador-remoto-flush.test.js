// Reparación B — Flush remoto al salir y autoguardado remoto al cambiar de sesión.
//
// Restos del Paso 6: el flush de destroy() y el autoguardado por debounce
// seguían solo en local, y el cambio de sesión (mismo RFC) no disparaba
// el autoguardado remoto. La copia remota podía quedar una edición
// atrás en esos dos casos. Ahora destroy() sube el estado vigente vía
// PUT /api/pagos/borrador antes de limpiar (con 5 s de tope, sin
// bloquear la navegación si falla) y el cambio de sesión usa el mismo
// cierre que el cambio de cliente.
//
// El arnés es el del Paso 6 (tests/tablas-hibrido-fase6-paso6.test.js),
// reducido: servidor falso de /api/pagos/* con la empresa y las
// sesiones ya creadas, montaje con el modelo del fixture y selectores
// falsos. El borrador local (PR #135/#136) no se toca: estas pruebas
// solo fijan que la copia remota también se sube en esos dos caminos.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  crearSesionPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  loadTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";
import {
  PAGOS_BORRADOR_PENDIENTE_KEY,
  PAGOS_MIGRACION_KEY,
  leerRegistroMigracionPagos,
} from "../src/tablas-hibrido/pagos-borrador-remoto.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC = "AAA010101AAA";
const TOKEN = "token-de-prueba";
const SESION_REMOTA_ENERO = "uuid-remota-enero";
const SESION_REMOTA_FEBRERO = "uuid-remota-febrero";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

// Host falso que registra cuándo se vacía (destroy): el evento
// "host-vacio" marca el final de destroy(), así que el PUT debe
// quedar antes que él en el registro compartido.
function fakeHost(eventos) {
  const handlers = {};
  let html = "";
  return {
    handlers,
    get innerHTML() { return html; },
    set innerHTML(valor) {
      html = valor;
      if (valor === "") eventos.push("host-vacio");
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

class FakeElement {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
  }
  getAttribute(name) {
    if (name === "data-th-pagos-filtro-detalle") return this.value;
    return null;
  }
  closest(selector) {
    if (selector === "[data-th-pagos-filtro-detalle]" && this.kind === "filtro") return this;
    return null;
  }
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

// Selector falso de sesión (change de [data-th-pagos-sesion]).
class FakeSesionSelect {
  constructor(value) {
    this.value = value;
  }
  matches(selector) {
    return selector === "[data-th-pagos-sesion]";
  }
}

function dispatchClick(host, element) {
  globalThis.Element = FakeElement;
  try {
    host.handlers.click({ target: element });
  } finally {
    delete globalThis.Element;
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function esperarCondicion(condicion, mensaje, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return;
    await sleep(10);
  }
  throw new Error(mensaje);
}

function respuesta(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ data }),
  };
}

// Servidor falso mínimo de /api/pagos/*: la empresa y las dos
// sesiones ya existen, así que el camino es GET, GET, PUT. El PUT
// puede devolver 200 (ok), 500 (falla) o no resolver nunca
// (cuelga, para el tope de 5 s de destroy()).
class FakePagosServer {
  constructor({ modoPut = "ok", eventos = [] } = {}) {
    this.modoPut = modoPut;
    this.eventos = eventos;
    this.llamadas = [];
  }
  puts() {
    return this.llamadas.filter((llamada) => llamada.method === "PUT");
  }
  async fetch(url, options = {}) {
    const method = options.method || "GET";
    const [ruta] = String(url).split("?");
    const auth = options.headers?.Authorization || "";
    if (auth !== `Bearer ${TOKEN}`) return respuesta(401, null);
    if (method === "GET" && ruta === "/api/pagos/empresas") {
      return respuesta(200, [{ id: "empresa-1", rfc: RFC }]);
    }
    if (method === "GET" && ruta === "/api/pagos/sesiones") {
      return respuesta(200, [
        { id: SESION_REMOTA_ENERO, nombre: "Cobranza enero", rfc: RFC },
        { id: SESION_REMOTA_FEBRERO, nombre: "Cobranza febrero", rfc: RFC },
      ]);
    }
    if (method === "PUT" && ruta === "/api/pagos/borrador") {
      const cuerpo = JSON.parse(options.body);
      this.llamadas.push({ method, ruta, cuerpo });
      this.eventos.push("PUT");
      if (this.modoPut === "falla") return respuesta(500, null);
      if (this.modoPut === "cuelga") return new Promise(() => {});
      if (!cuerpo?.rfc || !cuerpo?.sesion_id || !cuerpo?.estado) return respuesta(400, null);
      return respuesta(200, { sesion_id: cuerpo.sesion_id });
    }
    return respuesta(404, null);
  }
}

async function mount(host, storage, servidor, extras = {}) {
  resetTablasHibridoWorkspace();
  return mountIsland({
    host,
    islandId: "hibrido",
    session: { storage },
    capabilities: {
      getFiscalProfiles: () => [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
      getSelectedProfileId: () => RFC,
      getAccessToken: async () => TOKEN,
      fetchPagos: (url, options) => servidor.fetch(url, options),
      ...extras,
    },
  });
}

async function esperarCargaLista(timeoutMs = 5000) {
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`,
    timeoutMs,
  );
}

async function montarConModelo(host, storage, servidor, extras = {}) {
  const instance = await mount(host, storage, servidor, extras);
  assert.equal(tablasHibridoState.clientId, RFC);
  const creada = crearSesionPagos("Cobranza enero");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCargaLista();
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  return instance;
}

function leerPendiente(storage) {
  const texto = storage.getItem(PAGOS_BORRADOR_PENDIENTE_KEY);
  if (!texto) return null;
  return JSON.parse(texto);
}

// --- Flush remoto en destroy() ---

test("Reparación B: destroy() sube el borrador remoto antes de limpiar", async () => {
  const eventos = [];
  const storage = fakeStorage();
  const servidor = new FakePagosServer({ eventos });
  const host = fakeHost(eventos);
  const instance = await montarConModelo(host, storage, servidor);
  // Una edición después del último estado migrado: sin ella el hash
  // diría "ya-migrada" y no habría PUT que observar.
  dispatchClick(host, new FakeElement("filtro", "con saldo"));
  assert.equal(tablasHibridoState.pagosFiltroDetalle, "con saldo");

  await instance.destroy();

  const puts = servidor.puts();
  assert.equal(puts.length, 1, "destroy() debe hacer exactamente un PUT");
  assert.equal(puts[0].cuerpo.sesion_id, SESION_REMOTA_ENERO);
  assert.equal(puts[0].cuerpo.estado.sesion.nombre, "Cobranza enero");
  assert.equal(puts[0].cuerpo.estado.filtro, "con saldo");
  assert.equal(puts[0].cuerpo.estado.carga.modelo.complementos.length, 15);
  // El PUT quedó antes de vaciar el host: el flush remoto corre
  // antes de cleanupScope.run() en destroy().
  assert.ok(eventos.indexOf("PUT") < eventos.indexOf("host-vacio"));
  // El borrador local también se guardó (flush síncrono de siempre).
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.filtro, "con saldo");
  // El PUT con éxito limpia el pendiente y deja el registro.
  assert.equal(leerPendiente(storage), null);
  const registro = leerRegistroMigracionPagos(storage);
  assert.equal(registro?.sesionRemotaId, SESION_REMOTA_ENERO);
  assert.equal(host.innerHTML, "");
});

test("Reparación B: un PUT fallido no bloquea destroy() y el estado queda en el borrador local", async () => {
  const eventos = [];
  const storage = fakeStorage();
  const servidor = new FakePagosServer({ modoPut: "falla", eventos });
  const host = fakeHost(eventos);
  const instance = await montarConModelo(host, storage, servidor);
  dispatchClick(host, new FakeElement("filtro", "con saldo"));

  await instance.destroy();

  assert.equal(servidor.puts().length, 1, "el PUT se intentó una vez");
  assert.equal(host.innerHTML, "", "la limpieza corrió aunque el PUT falló");
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.filtro, "con saldo", "el borrador local sí se guardó");
  // En destroy() no se escribe pendiente: el reintento del próximo
  // arranque sale del borrador local (que flushSave() acaba de
  // escribir) y el flush local sigue siendo una sola escritura.
  assert.equal(leerPendiente(storage), null, "destroy() no escribe pendiente");
});

test("Reparación B: sin token no se llama a ninguna ruta en destroy()", async () => {
  const eventos = [];
  const storage = fakeStorage();
  const servidor = new FakePagosServer({ eventos });
  const host = fakeHost(eventos);
  const instance = await montarConModelo(host, storage, servidor, {
    getAccessToken: async () => "",
  });
  dispatchClick(host, new FakeElement("filtro", "con saldo"));

  await instance.destroy();

  assert.equal(servidor.llamadas.length, 0, "sin token no hay llamadas a /api/pagos/*");
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.filtro, "con saldo", "el borrador local sí se guardó");
});

test("Reparación B: un PUT colgado no frena destroy() (tope de 5 s) y el estado queda en el borrador local", async () => {
  const eventos = [];
  const storage = fakeStorage();
  const servidor = new FakePagosServer({ modoPut: "cuelga", eventos });
  const host = fakeHost(eventos);
  const instance = await montarConModelo(host, storage, servidor);
  dispatchClick(host, new FakeElement("filtro", "con saldo"));

  const inicio = Date.now();
  await instance.destroy();
  const duracion = Date.now() - inicio;

  assert.ok(duracion < 8000, `destroy() debe volver por el tope, no por el PUT: tardó ${duracion} ms`);
  assert.equal(servidor.puts().length, 1, "el PUT se intentó aunque colgó");
  assert.equal(host.innerHTML, "", "la limpieza corrió aunque el PUT colgó");
  // Sin pendiente en este camino: el reintento sale del borrador
  // local, que sí se guardó.
  assert.equal(leerPendiente(storage), null, "destroy() no escribe pendiente");
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.filtro, "con saldo");
});

// --- Autoguardado remoto al cambiar de sesión (mismo RFC) ---

test("Reparación B: cambiar de sesión sube el estado de la sesión que se deja a su sesión remota", async () => {
  const eventos = [];
  const storage = fakeStorage();
  const servidor = new FakePagosServer({ eventos });
  const host = fakeHost(eventos);
  // Las dos sesiones se crean ANTES de cargar el ZIP: crear una
  // sesión limpia la carga, así que el modelo debe cargarse con
  // enero ya activa.
  const instance = await mount(host, storage, servidor);
  assert.equal(tablasHibridoState.clientId, RFC);
  assert.equal(crearSesionPagos("Cobranza enero").ok, true);
  assert.equal(crearSesionPagos("Cobranza febrero").ok, true);
  // Volver a enero dispara el hook con el estado de febrero (carga
  // vacía): es el PUT 1.
  dispatchChange(host, new FakeSesionSelect("sesion-1"), FakeSesionSelect);
  assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza enero");
  await esperarCondicion(() => servidor.puts().length === 1, "no llegó el PUT de febrero");
  assert.equal(servidor.puts()[0].cuerpo.estado.sesion.nombre, "Cobranza febrero");
  assert.equal(servidor.puts()[0].cuerpo.sesion_id, SESION_REMOTA_FEBRERO);

  // Modelo en enero y una edición que cambia el hash.
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCargaLista();
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  dispatchClick(host, new FakeElement("filtro", "con saldo"));
  assert.equal(tablasHibridoState.pagosFiltroDetalle, "con saldo");

  // Cambiar a febrero: el hook sube el estado de enero antes de
  // limpiar su carga.
  dispatchChange(host, new FakeSesionSelect("sesion-2"), FakeSesionSelect);
  assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza febrero");
  await esperarCondicion(() => servidor.puts().length === 2, "no llegó el PUT de enero al cambiar de sesión");

  const putEnero = servidor.puts()[1];
  assert.equal(putEnero.cuerpo.sesion_id, SESION_REMOTA_ENERO);
  assert.equal(putEnero.cuerpo.estado.sesion.nombre, "Cobranza enero");
  assert.equal(putEnero.cuerpo.estado.filtro, "con saldo");
  assert.equal(putEnero.cuerpo.estado.carga.modelo.complementos.length, 15);
  await instance.destroy();
});
