// Reparación C — "Usuario: pendiente" (Paso 8, re-verificación con v105).
//
// Con la v105 el perfil fiscal ya aparecía en el Creador, pero la
// jerarquía de Pagos se quedaba en "Usuario: pendiente" / "Falta
// identificar al usuario" aunque la sesión estuviera activa, y con
// ella Detalle, Resumen y Registro quedaban vacíos aunque la subida
// del fixture procesara 15/11/10. Tres causas raíz, todas en el
// cliente:
//
// 1. La identidad del usuario nunca llegaba a la isla: buildContext
//    no ponía `usuario` y syncHibridoIsland no pasaba ninguna
//    capacidad de usuario, así que deriveTablasHibrido dejaba el
//    nivel pendiente para siempre y el breadcrumb incompleto vaciaba
//    las pestañas (el parseo y el panel de validaciones no miran el
//    breadcrumb, por eso sí se veían). La identidad existe: el mismo
//    usuario de Supabase Auth que muestra la cabecera.
// 2. La sesión de Pagos nunca llegaba al servidor: crearSesionPagos
//    es solo local y el único PUT remoto corría al migrar, al cambiar
//    de RFC/sesión o al salir; tras subir el ZIP no había autoguardado
//    remoto, y al cerrar sesión el borrador local se borra por diseño
//    (Bloque 37). Tampoco había lectura: nada hacía GET al borrador.
// 3. Nora en el Creador preguntaba sin contexto de Pagos: el
//    asistente de la isla no recibía pagosContext, así que el tutor
//    local respondía con conocimiento genérico y el remoto sin los
//    datos de la sesión; y sin repliegue local, una vía remota sin
//    fallback dejaba el chat sin ninguna respuesta.
//
// Estos tests fijan las tres: usuario en el contexto y breadcrumb
// completo con el modelo visible; sesiones y borrador que sobreviven
// al cierre de sesión; y Nora con contexto de la sesión activa.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createIslandRegistry } from "../src/app/island-registry.js";
import { createIslandManager } from "../src/app/island-manager.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  breadcrumbPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  crearSesionPagos,
  renderContenidoPestanaPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  clearTablasHibridoSession,
  loadTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";
import {
  PAGOS_BORRADOR_PENDIENTE_KEY,
  PAGOS_MIGRACION_KEY,
  clearPagosRemotoSession,
  descargarBorradorPagosRemoto,
  fusionarSesionesPagosRemotas,
  idRemotoSesion,
  listarSesionesPagosRemotas,
} from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import {
  buildNoraPagosContext,
  extraerPeriodoLibro,
  libroDiarioEnContexto,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { requestTutorReply, LOCAL_PROVIDER } from "../src/tutor/api.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC = "XAXX010101000";
const PERFIL = { id: "perfil-paso8", name: "Empresa Prueba Paso 8", rfc: RFC, regimen: "601" };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";
const UUID_PRUEBA = "11111111-2222-3333-4444-555555555555";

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

class FakeSesionSelect {
  constructor(value) {
    this.value = value;
  }
  matches(selector) {
    return selector === "[data-th-pagos-sesion]";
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

class FakeRfcSelect {
  constructor(value) {
    this.value = value;
  }
  matches(selector) {
    return selector === "[data-th-pagos-rfc]";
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

// Servidor falso con estado, como /api/pagos/*: empresas y sesiones
// se crean bajo demanda (el resolutor las crea si faltan) y el
// borrador se guarda por sesion_id. Sin Bearer válido, 401.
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
      // El servidor real filtra por RFC: la lista es por usuario y RFC.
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

async function modeloFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const resultados = [];
  const errores = [];
  for (const file of files) {
    const lote = parsePagosLote([file]);
    resultados.push(...lote.resultados);
    errores.push(...lote.errores);
  }
  return buildPagosModel({ resultados, errores });
}

// --- 1. La identidad del usuario llega a la isla ---

test("isla real por el gestor: el usuario de la sesión aparece en el breadcrumb", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  const host = capturingHost();
  const manager = createIslandManager({
    host,
    registry,
    capabilitiesFor: () => ({
      getFiscalProfiles: () => [{ ...PERFIL }],
      getSelectedProfileId: () => PERFIL.id,
      getCurrentUser: () => ({ ...USUARIO }),
    }),
  });
  await manager.navigate("hibrido");
  assert.match(host.innerHTML, /Usuario: hubgunter4@gmail\.com/);
  assert.doesNotMatch(host.innerHTML, /Usuario: pendiente/);
  assert.doesNotMatch(host.innerHTML, /Falta identificar al usuario/);
});

test("isla real por el gestor: sin usuario la jerarquía queda pendiente y no se inventa", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  const host = capturingHost();
  const manager = createIslandManager({
    host,
    registry,
    capabilitiesFor: () => ({
      getFiscalProfiles: () => [{ ...PERFIL }],
      getSelectedProfileId: () => PERFIL.id,
      getCurrentUser: () => null,
    }),
  });
  await manager.navigate("hibrido");
  assert.match(host.innerHTML, /Usuario: pendiente/);
  assert.match(host.innerHTML, /Falta identificar al usuario/);
});

test("isla real por el gestor: el usuario que llega después del montaje aparece al repintar", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  const host = capturingHost();
  let usuario = null;
  const manager = createIslandManager({
    host,
    registry,
    capabilitiesFor: () => ({
      getFiscalProfiles: () => [{ ...PERFIL }],
      getSelectedProfileId: () => PERFIL.id,
      getCurrentUser: () => usuario,
    }),
  });
  await manager.navigate("hibrido");
  assert.match(host.innerHTML, /Usuario: pendiente/);
  // La sesión de Supabase Auth resuelve después del montaje (como
  // setAuthClient tras getSession()): el repintado trae al usuario.
  usuario = { ...USUARIO };
  manager.update();
  assert.match(host.innerHTML, /Usuario: hubgunter4@gmail\.com/);
  assert.doesNotMatch(host.innerHTML, /Usuario: pendiente/);
});

test("isla real por el gestor: sin correo, el usuario se muestra por su id", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  const host = capturingHost();
  const manager = createIslandManager({
    host,
    registry,
    capabilitiesFor: () => ({
      getFiscalProfiles: () => [{ ...PERFIL }],
      getSelectedProfileId: () => PERFIL.id,
      getCurrentUser: () => ({ id: USUARIO.id }),
    }),
  });
  await manager.navigate("hibrido");
  assert.match(host.innerHTML, new RegExp(`Usuario: ${USUARIO.id}`));
  assert.doesNotMatch(host.innerHTML, /Usuario: pendiente/);
});

// --- 2. Con la jerarquía completa, las vistas muestran el modelo ---

test("breadcrumb completo + carga lista: Detalle muestra la tabla y nombra A-1002 en V3", async () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = PERFIL.id;
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  await cargarZipPagos(ZIP_BYTES, {});
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  const breadcrumb = breadcrumbPagos({ usuario: USUARIO.email, rfc: RFC, sesion: "Prueba Paso 8" });
  assert.equal(breadcrumb.completo, true);
  const html = renderContenidoPestanaPagos({
    pestana: "detalle",
    breadcrumb,
    carga: tablasHibridoState.pagosCarga,
  });
  assert.doesNotMatch(html, /Falta identificar al usuario/);
  assert.match(html, /Ver tabla en Excel/);
  assert.match(html, /A-1002/);
});

test("breadcrumb completo + carga lista: Resumen muestra el total del fixture", async () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = PERFIL.id;
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  await cargarZipPagos(ZIP_BYTES, {});
  const breadcrumb = breadcrumbPagos({ usuario: USUARIO.email, rfc: RFC, sesion: "Prueba Paso 8" });
  const html = renderContenidoPestanaPagos({
    pestana: "resumen",
    breadcrumb,
    carga: tablasHibridoState.pagosCarga,
  });
  assert.match(html, /7,703\.45/);
  assert.doesNotMatch(html, /Falta identificar al usuario/);
});

test("breadcrumb sin usuario + carga lista: las pestañas quedan vacías con el motivo", async () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = PERFIL.id;
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  await cargarZipPagos(ZIP_BYTES, {});
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  const breadcrumb = breadcrumbPagos({ usuario: null, rfc: RFC, sesion: "Prueba Paso 8" });
  assert.equal(breadcrumb.completo, false);
  const html = renderContenidoPestanaPagos({
    pestana: "detalle",
    breadcrumb,
    carga: tablasHibridoState.pagosCarga,
  });
  assert.match(html, /Falta identificar al usuario/);
  assert.doesNotMatch(html, /A-1002/);
  assert.doesNotMatch(html, /Ver tabla en Excel/);
});

// --- 3. Fusión de sesiones y cliente remoto ---

test("fusionarSesionesPagosRemotas: mismo nombre conserva la local y le pone su remotaId", () => {
  const locales = [{ id: "sesion-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: PERFIL.id }];
  const remotas = [{ id: UUID_PRUEBA, nombre: "prueba paso 8", tipo: "sesion", rfc: RFC }];
  const fusionadas = fusionarSesionesPagosRemotas(locales, remotas, PERFIL.id);
  assert.equal(fusionadas.length, 1);
  assert.equal(fusionadas[0].id, "sesion-1");
  assert.equal(fusionadas[0].remotaId, UUID_PRUEBA);
  assert.equal(locales[0].remotaId, undefined, "no muta la lista local");
  assert.equal(remotas[0].remotaId, undefined, "no muta la lista remota");
});

test("fusionarSesionesPagosRemotas: la remota sin homónima entra con su id y el rfc del perfil", () => {
  const locales = [{ id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: PERFIL.id }];
  const remotas = [{ id: UUID_PRUEBA, nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC }];
  const fusionadas = fusionarSesionesPagosRemotas(locales, remotas, PERFIL.id);
  assert.equal(fusionadas.length, 2);
  assert.equal(fusionadas[1].id, UUID_PRUEBA);
  assert.equal(fusionadas[1].nombre, "Prueba Paso 8");
  assert.equal(fusionadas[1].rfc, PERFIL.id);
  assert.equal(fusionadas[1].remotaId, UUID_PRUEBA);
});

test("idRemotoSesion: remotaId manda, luego el id UUID, luego vacío", () => {
  assert.equal(idRemotoSesion({ id: "sesion-1", remotaId: UUID_PRUEBA }), UUID_PRUEBA);
  assert.equal(idRemotoSesion({ id: UUID_PRUEBA }), UUID_PRUEBA);
  assert.equal(idRemotoSesion({ id: "sesion-1" }), "");
  assert.equal(idRemotoSesion(null), "");
});

test("listarSesionesPagosRemotas: normaliza la lista del servidor", async () => {
  const fetchImpl = async (url, options) => {
    assert.equal(options.headers.Authorization, `Bearer ${TOKEN}`);
    assert.match(url, /\/api\/pagos\/sesiones\?rfc=XAXX010101000/);
    return respuesta(200, [
      { id: UUID_PRUEBA, nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC },
      { id: "otro-id", nombre: "  ", tipo: "sesion", rfc: RFC },
    ]);
  };
  const lista = await listarSesionesPagosRemotas({ fetchImpl, token: TOKEN, rfc: RFC });
  assert.equal(lista.ok, true);
  assert.equal(lista.sesiones.length, 1);
  assert.equal(lista.sesiones[0].id, UUID_PRUEBA);
  assert.equal(lista.sesiones[0].nombre, "Prueba Paso 8");
});

test("listarSesionesPagosRemotas: sin token no llama a la ruta y con 401 falla", async () => {
  let llamadas = 0;
  const fetchImpl = async () => {
    llamadas += 1;
    return respuesta(401, null);
  };
  const sinToken = await listarSesionesPagosRemotas({ fetchImpl, token: "", rfc: RFC });
  assert.equal(sinToken.ok, false);
  assert.equal(llamadas, 0);
  const sinAcceso = await listarSesionesPagosRemotas({ fetchImpl, token: TOKEN, rfc: RFC });
  assert.equal(sinAcceso.ok, false);
  assert.equal(llamadas, 1);
  const rfcMalo = await listarSesionesPagosRemotas({ fetchImpl, token: TOKEN, rfc: "XX" });
  assert.equal(rfcMalo.ok, false);
  assert.equal(llamadas, 1, "el RFC inválido no llama a la ruta");
});

test("descargarBorradorPagosRemoto: devuelve el estado y null cuando no hay borrador", async () => {
  const estado = { sesion: { id: "sesion-1", nombre: "Prueba Paso 8" }, carga: { estado: "vacia" } };
  const fetchImpl = async (url) => {
    assert.match(url, /\/api\/pagos\/borrador\?rfc=XAXX010101000&sesion_id=sesion-remota/);
    return respuesta(200, { id: "b-1", rfc: RFC, sesion_id: "sesion-remota", estado });
  };
  const descargado = await descargarBorradorPagosRemoto({ fetchImpl, token: TOKEN, rfc: RFC, sesionId: "sesion-remota" });
  assert.equal(descargado.ok, true);
  assert.deepEqual(descargado.estado, estado);
  const fetchVacio = async () => respuesta(200, null);
  const vacio = await descargarBorradorPagosRemoto({ fetchImpl: fetchVacio, token: TOKEN, rfc: RFC, sesionId: "sesion-remota" });
  assert.equal(vacio.ok, true);
  assert.equal(vacio.estado, null);
  const sinSesion = await descargarBorradorPagosRemoto({ fetchImpl: fetchVacio, token: TOKEN, rfc: RFC, sesionId: "" });
  assert.equal(sinSesion.ok, false);
});

test("clearPagosRemotoSession: borra el registro y el pendiente, nada más", () => {
  const storage = fakeStorage();
  storage.setItem(PAGOS_MIGRACION_KEY, "{}");
  storage.setItem(PAGOS_BORRADOR_PENDIENTE_KEY, "{}");
  storage.setItem("otra-clave", "se queda");
  assert.equal(clearPagosRemotoSession(storage), true);
  assert.equal(storage.getItem(PAGOS_MIGRACION_KEY), null);
  assert.equal(storage.getItem(PAGOS_BORRADOR_PENDIENTE_KEY), null);
  assert.equal(storage.getItem("otra-clave"), "se queda");
  assert.equal(clearPagosRemotoSession(null), false);
});

// --- 4. La sesión y su carga sobreviven al cierre de sesión ---

async function montarConServidor(storage, servidor, extras = {}) {
  resetTablasHibridoWorkspace();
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

test("autoguardado remoto por debounce: tras subir el ZIP el estado llega al servidor", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const { host, instance } = await montarConServidor(storage, servidor);
  assert.equal(tablasHibridoState.clientId, PERFIL.id);
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`,
  );
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  // El debounce (600 ms) sube el estado: la sesión se crea en el
  // servidor por su nombre y el PUT lleva el modelo.
  await esperarCondicion(
    () => servidor.puts().some((put) => put.cuerpo.estado.carga.modelo?.complementos.length === 15),
    "el autoguardado remoto no subió el modelo",
  );
  await sleep(100);
  assert.equal(servidor.puts().length, 1, "un solo PUT por debounce, no uno por edición");
  const put = servidor.puts()[0];
  assert.equal(put.cuerpo.rfc, RFC);
  assert.equal(put.cuerpo.estado.sesion.nombre, "Prueba Paso 8");
  assert.equal(servidor.sesiones.length, 1);
  assert.equal(servidor.sesiones[0].nombre, "Prueba Paso 8");
  // El borrador local también se guardó.
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.sesion.nombre, "Prueba Paso 8");
  assert.equal(local.pagos.carga.modelo.complementos.length, 15);
  await instance.destroy();
});

test("cierre de sesión: la sesión y su carga vuelven del servidor sin recrear ni resubir", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const { host, instance } = await montarConServidor(storage, servidor);
  const creada = crearSesionPagos("Prueba Paso 8");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`,
  );
  await esperarCondicion(
    () => servidor.puts().some((put) => put.cuerpo.estado.carga.modelo?.complementos.length === 15),
    "el autoguardado remoto no subió el modelo",
  );
  const sesionRemotaId = servidor.sesiones[0].id;
  // Cierre de sesión: lo mismo que hace main.js (Bloque 37) — el
  // borrador local y las claves remotas de sessionStorage se borran.
  resetTablasHibridoWorkspace();
  clearTablasHibridoSession(storage);
  clearPagosRemotoSession(storage);
  assert.equal(tablasHibridoState.pagosSesion, null);
  assert.equal(loadTablasHibridoSession(storage), null);
  // Al volver a entrar, la isla fusiona la lista del servidor y,
  // como trae una sola sesión (Reparación D), la activa sola: sin
  // esto el selector enseñaba "Prueba Paso 8" mientras la jerarquía
  // decía "Sesión: pendiente" y la subida quedaba deshabilitada, y
  // con una sola opción ni siquiera se podía elegir a mano (elegir
  // el valor que ya se muestra no dispara ningún cambio).
  await instance.update();
  await esperarCondicion(
    () => (tablasHibridoState.pagosSesiones[PERFIL.id] || []).some((item) => item.nombre === "Prueba Paso 8"),
    "la lista remota no se fusionó",
  );
  const remota = tablasHibridoState.pagosSesiones[PERFIL.id].find((item) => item.nombre === "Prueba Paso 8");
  assert.equal(remota.id, sesionRemotaId);
  assert.equal(remota.remotaId, sesionRemotaId);
  assert.equal(tablasHibridoState.pagosSesion?.nombre, "Prueba Paso 8", "la sesión única se activa sola al restaurar");
  assert.match(host.innerHTML, /Prueba Paso 8/);
  // Su borrador se descarga solo al activarse: el modelo, las vistas
  // y el usuario vuelven sin volver a subir el ZIP.
  await esperarCondicion(
    () => tablasHibridoState.pagosCarga.estado === "lista",
    `la carga no se restauró: ${tablasHibridoState.pagosCarga.estado}`,
  );
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  assert.equal(tablasHibridoState.pagosCarga.modelo.operaciones.length, 11);
  assert.equal(tablasHibridoState.pagosCarga.modelo.documentos.length, 10);
  assert.match(host.innerHTML, /A-1002/);
  assert.match(host.innerHTML, /Usuario: hubgunter4@gmail\.com/);
  // La pestaña activa restaurada es Detalle (sin total global); el
  // total vive en Resumen y se calcula del modelo restaurado.
  const breadcrumbRestaurado = breadcrumbPagos({
    usuario: USUARIO.email,
    rfc: RFC,
    sesion: tablasHibridoState.pagosSesion.nombre,
  });
  const resumenRestaurado = renderContenidoPestanaPagos({
    pestana: "resumen",
    breadcrumb: breadcrumbRestaurado,
    carga: tablasHibridoState.pagosCarga,
  });
  assert.match(resumenRestaurado, /7,703\.45/);
  assert.match(resumenRestaurado, /Liquidados<\/span><strong[^>]*>7<\/strong>/);
  assert.match(resumenRestaurado, /Con saldo<\/span><strong[^>]*>3<\/strong>/);
  await instance.destroy();
});

test("cambiar de RFC lista las sesiones remotas del nuevo RFC y con varias no activa ninguna por defecto", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const PERFIL2 = { id: "perfil-2", name: "Otra Empresa", rfc: "AAA010101AAA", regimen: "601" };
  // Reparación D: con una sola sesión remota se activaría sola, así
  // que este caso usa dos: con varias no se adivina cuál quiere el
  // usuario y el selector muestra "Elige una sesión".
  servidor.sesiones = [
    { id: UUID_PRUEBA, rfc: PERFIL2.rfc, tipo: "sesion", nombre: "Cobranza febrero", descripcion: "", created_at: "" },
    { id: "22222222-3333-4444-5555-666666666666", rfc: PERFIL2.rfc, tipo: "sesion", nombre: "Cobranza marzo", descripcion: "", created_at: "" },
  ];
  const { host, instance } = await montarConServidor(storage, servidor, {
    getFiscalProfiles: () => [{ ...PERFIL }, { ...PERFIL2 }],
  });
  await esperarCondicion(
    () => (tablasHibridoState.pagosSesiones[PERFIL.id] || []).length === 0,
    "la lista del primer RFC debería estar vacía",
  );
  dispatchChange(host, new FakeRfcSelect(PERFIL2.id), FakeRfcSelect);
  await esperarCondicion(
    () => (tablasHibridoState.pagosSesiones[PERFIL2.id] || []).some((item) => item.nombre === "Cobranza febrero"),
    "las sesiones remotas del nuevo RFC no se listaron",
  );
  assert.equal(tablasHibridoState.pagosSesion, null, "con varias sesiones no se activa ninguna por defecto");
  assert.match(host.innerHTML, /Cobranza febrero/);
  assert.match(host.innerHTML, /Cobranza marzo/);
  assert.match(host.innerHTML, /Elige una sesión/, "sin activa el selector no enseña una sesión que no está activa");
  assert.match(host.innerHTML, /RFC: AAA010101AAA/);
  await instance.destroy();
});

test("cierre de sesión: sin borrador remoto la sesión aparece vacía, lista para subir el ZIP", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  servidor.sesiones = [{ id: UUID_PRUEBA, rfc: RFC, tipo: "sesion", nombre: "Prueba Paso 8", descripcion: "", created_at: "" }];
  const { host, instance } = await montarConServidor(storage, servidor);
  await instance.update();
  await esperarCondicion(
    () => (tablasHibridoState.pagosSesiones[PERFIL.id] || []).some((item) => item.nombre === "Prueba Paso 8"),
    "la lista remota no se fusionó",
  );
  // Reparación D: con una sola sesión remota se activa sola, sin
  // tener que elegirla a mano (con una sola opción no habría cambio
  // que disparar). Sin borrador remoto nace vacía, lista para subir
  // el ZIP.
  await esperarCondicion(
    () => tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
    "la sesión única no se activó sola",
  );
  await sleep(50);
  assert.equal(tablasHibridoState.pagosSesion?.nombre, "Prueba Paso 8");
  assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
  assert.match(host.innerHTML, /Sin carga todavía/);
  await instance.destroy();
});

// --- 5. Nora con el contexto de la sesión activa ---

test("tutor local con contexto del fixture: las 4 preguntas del Paso 8 se responden con cifras", async () => {
  const modelo = await modeloFixture();
  assert.equal(modelo.complementos.length, 15);
  const contexto = buildNoraPagosContext(modelo, {
    rfc: RFC,
    sesion: "Prueba Paso 8",
    hallazgos: true,
    validacionesActivas: PAGOS_DEFAULTS.validacionesActivas,
  });
  const contextoLibro = {
    ...contexto,
    libroDiario: libroDiarioEnContexto(contexto, extraerPeriodoLibro("qué dice el libro diario de esta sesión y periodo", contexto)),
  };
  const contextoPregunta = { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "tablas-hibrido", returnSection: "hibrido" };
  const conSaldo = await requestTutorReply({
    message: "qué facturas quedan con saldo",
    context: contextoPregunta,
    pagosContext: contexto,
    provider: LOCAL_PROVIDER.id,
  });
  assert.match(conSaldo, /A-1002/);
  assert.match(conSaldo, /150\.00/);
  assert.match(conSaldo, /A-1004/);
  assert.match(conSaldo, /A-1005/);
  const formaPago = await requestTutorReply({
    message: "resumen por forma de pago",
    context: contextoPregunta,
    pagosContext: contexto,
    provider: LOCAL_PROVIDER.id,
  });
  assert.match(formaPago, /7,703\.45/);
  const libro = await requestTutorReply({
    message: "qué dice el libro diario de esta sesión y periodo",
    context: contextoPregunta,
    pagosContext: contextoLibro,
    provider: LOCAL_PROVIDER.id,
  });
  assert.match(libro, /7,703\.45/);
  const anomalia = await requestTutorReply({
    message: "explicar la anomalía de A-1002",
    context: contextoPregunta,
    pagosContext: contexto,
    provider: LOCAL_PROVIDER.id,
  });
  assert.match(anomalia, /A-1002/);
});

// --- 6. Guardas de cableado en src/main.js ---

function cuerpoFuncion(mainJs, firma) {
  const start = mainJs.indexOf(firma);
  assert.notEqual(start, -1, `${firma} no existe en src/main.js`);
  const end = mainJs.indexOf("\nfunction ", start + 1);
  return mainJs.slice(start, end === -1 ? undefined : end);
}

test("cableado: el sincronizador híbrido pasa getCurrentUser a la isla", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  // Reparación P (P1): syncHibridoIsland es ahora un envoltorio fino;
  // el cableado vive en la llamada al factory. Se lee ese bloque.
  const start = mainJs.indexOf("crearSincronizadorIslaHibrido({");
  assert.notEqual(start, -1, "crearSincronizadorIslaHibrido no existe en src/main.js");
  const end = mainJs.indexOf("\nasync function syncHibridoIsland()", start + 1);
  const body = mainJs.slice(start, end === -1 ? undefined : end);
  assert.match(body, /getCurrentUser:\s*\(\)\s*=>\s*currentUser\(\)/);
});

test("cableado: el asistente híbrido pregunta con pagosContext y credenciales", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const body = cuerpoFuncion(mainJs, "async function sendHibridoAssistantMessage(");
  assert.match(body, /buildPagosContextForNora\(\{\s*pregunta:\s*question,\s*desdeIsla:\s*true\s*\}\)/);
  assert.match(body, /pagosContext,/);
  assert.match(body, /await getAiRemoteCredentials\(\)\.catch\(\(\)\s*=>\s*\(\{\}\)\)/);
  assert.match(body, /\.\.\.remoteCredentials,/);
});

test("cableado: el asistente híbrido reintenta en local cuando la vía remota falla", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const body = cuerpoFuncion(mainJs, "async function sendHibridoAssistantMessage(");
  assert.match(body, /requestLocalTutorReply\(\{\s*message:\s*question,\s*context:\s*noraContext,\s*pagosContext/);
  assert.match(body, /recordTutorReplyMode\(LOCAL_PROVIDER\.id,\s*\{\s*fallback:\s*true\s*\}\)/);
});

test("cableado: al resolverse la sesión la isla híbrida se repinta con el usuario", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const start = mainJs.indexOf('document.addEventListener("contaia:auth-updated"');
  assert.notEqual(start, -1, "el listener contaia:auth-updated no existe en src/main.js");
  const end = mainJs.indexOf("\n});", start);
  const body = mainJs.slice(start, end === -1 ? undefined : end);
  assert.match(body, /if \(state\.section === "hibrido"\) refreshHibridoIsland\(\);/);
});

test("cableado: el cierre de sesión borra también las claves remotas de Pagos", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainJs, /clearPagosRemotoSession\(getSessionStorage\(\)\);/);
  const start = mainJs.indexOf('document.addEventListener("contaia:auth-updated"');
  const end = mainJs.indexOf("\n});", start);
  const body = mainJs.slice(start, end === -1 ? undefined : end);
  assert.match(body, /clearTablasHibridoSession\(getSessionStorage\(\)\);/);
  assert.match(body, /clearPagosRemotoSession\(getSessionStorage\(\)\);/);
});

test("cableado: buildPagosContextForNora acepta preguntas desde la isla", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const body = cuerpoFuncion(mainJs, "function buildPagosContextForNora(");
  assert.match(body, /desdeIsla = false/);
  // Reparación chat flotante (AV 146): el predicado vive en
  // src/app/nora-flotante-creacion.js (probado en Node: desdeIsla
  // sigue siendo superficie de Pagos) e incluye «hibrido»; main.js
  // ya no repite el `|| desdeIsla` en línea.
  assert.match(body, /esSuperficiePagosNora\(\{ section, openMode, returnSection, desdeIsla \}\)/);
});
