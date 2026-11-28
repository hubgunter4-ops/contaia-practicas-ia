// Reparación G (Problema 3) — Libro diario derivado dentro de
// Pagos 2.0 (Paso 8, re-verificación con v109).
//
// Dentro de Pagos 2.0 solo existían Resumen, Detalle, Registro y
// Catálogo: no había ninguna vista del libro diario derivado, aunque
// el Creador dice que "se consulta por RFC y sesión dentro de Pagos
// 2.0". La ruta GET /api/pagos/libro-diario existe desde el PR #105,
// pero el Creador nunca la llamaba: además, el Creador parsea el ZIP
// en local y nunca sube a /api/pagos/uploads, así que libro_diario
// está vacío para sus sesiones y la ruta devolvería cero asientos.
// La corrección (src/tablas-hibrido/workspace.js, island.js,
// pagos-borrador-remoto.js):
//   · Quinta pestaña "Libro diario" tras Catálogo.
//   · La fuente principal es la derivación local del modelo cargado
//     (misma regla que el servidor y que cita Nora: un asiento por
//     operación, Debe a Bancos y Haber a Clientes por el mismo
//     monto), así que el libro siempre refleja la carga en pantalla.
//   · La isla consulta GET /api/pagos/libro-diario con la pestaña
//     activa; la pestaña prefiere esas filas (traen folio) solo si
//     cuadran en número con la carga en pantalla: una re-subida
//     posterior a la ingesta dejaría el libro guardado desactualizado.
// Estos tests fijan la pestaña, el libro local del fixture, la
// preferencia por las filas del servidor cuando cuadran, el repliegue
// al local cuando no cuadran o la ruta falla, y la consulta remota
// desde la isla.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cambiarPestanaPagos,
  cargarZipPagos,
  crearSesionPagos,
  libroDiarioPagosDesdeModelo,
  normalizarLibroDiarioRemoto,
  renderContenidoPestanaPagos,
  renderLibroDiarioPagos,
  renderPestanasPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { listarLibroDiarioPagosRemoto } from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC_A = "AAA010101AAA";
const SESION_REMOTA_ID = "11111111-2222-3333-4444-555555555555";
const TOKEN = "token-de-prueba";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function conCargaFixture() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = RFC_A;
  crearSesionPagos("Prueba Paso 8");
  const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
  assert.ok(modelo);
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  return modelo;
}

function breadcrumbCompleto() {
  return { completo: true, rfc: RFC_A, sesion: "Prueba Paso 8", motivo: "" };
}

function htmlLibro({ libroRemoto = null } = {}) {
  return renderContenidoPestanaPagos({
    pestana: "libro",
    breadcrumb: breadcrumbCompleto(),
    carga: tablasHibridoState.pagosCarga,
    libroRemoto,
  });
}

// Filas del servidor para el mismo fixture: los asientos derivados
// en local, con el folio que el servidor les asigna al ingerir.
function filasServidorFixture(modelo) {
  const libro = libroDiarioPagosDesdeModelo(modelo, { rfc: RFC_A, sesion: "Prueba Paso 8" });
  let numero = 0;
  const filas = [];
  for (let i = 0; i < libro.asientos.length; i += 2) {
    numero += 1;
    const folio = `${RFC_A}-2026-01-${String(numero).padStart(3, "0")}`;
    filas.push({ ...libro.asientos[i], folio });
    filas.push({ ...libro.asientos[i + 1], folio });
  }
  return filas;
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

async function esperarCondicion(condicion, mensaje, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return;
    await sleep(25);
  }
  throw new Error(mensaje);
}

// --- G3a. La pestaña existe y se activa ---

test("libro G: Pagos 2.0 tiene quinta pestaña Libro diario y se activa", async () => {
  try {
    resetTablasHibridoWorkspace();
    assert.equal(cambiarPestanaPagos("libro"), true, "libro es una pestaña válida");
    assert.equal(tablasHibridoState.pagosPestana, "libro");
    assert.equal(cambiarPestanaPagos("no-existe"), false, "una clave inventada sigue rechazándose");
    const pestanas = renderPestanasPagos("libro");
    for (const etiqueta of ["Resumen", "Detalle", "Registro", "Catálogo", "Libro diario"]) {
      assert.ok(pestanas.includes(etiqueta), `la barra muestra ${etiqueta}`);
    }
    assert.ok(pestanas.includes(`data-th-pagos-pestana="libro" aria-selected="true"`), "la pestaña Libro diario queda activa");
    assert.ok(!pestanas.includes(`data-th-pagos-pestana="detalle" aria-selected="true"`), "Detalle deja de ser la activa");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- G3b. El libro local del fixture ---

test("libro G: con la carga del fixture, la pestaña muestra el libro derivado (22 filas, cuadra $7,703.45, cita A-1002)", async () => {
  try {
    const modelo = await conCargaFixture();
    const libro = libroDiarioPagosDesdeModelo(modelo, { rfc: RFC_A, sesion: "Prueba Paso 8" });
    assert.equal(libro.fuente, "local");
    assert.equal(libro.asientos.length, 22, "11 operaciones × 2 filas (Bancos Debe, Clientes Haber)");
    assert.equal(libro.totales.debe, 7703.45);
    assert.equal(libro.totales.haber, 7703.45);
    assert.equal(libro.balanceado, true);
    assert.ok(libro.asientos.some((fila) => fila.concepto.includes("A-1002") && fila.cuenta === "Bancos" && fila.debe === 600), "el asiento de A-1002 carga $600.00 a Bancos");
    const html = htmlLibro();
    assert.ok(html.includes(`data-th-pagos-libro`), "el contenido es el del libro diario, no el de Detalle ni el de Registro");
    assert.equal((html.match(/<td>Bancos<\/td>/g) || []).length, 11, "11 filas Debe a Bancos");
    assert.equal((html.match(/<td>Clientes<\/td>/g) || []).length, 11, "11 filas Haber a Clientes");
    assert.ok((html.match(/\$7,703\.45/g) || []).length >= 2, "el total $7,703.45 aparece en Debe y en Haber");
    assert.match(html, /Cuadrado: Debe = Haber/, "el libro indica que cuadra");
    assert.ok(html.includes("A-1002"), "el libro cita los documentos del pago");
    assert.ok(html.includes("derivado de la carga de esta sesión"), "la nota dice que el libro es el derivado local");
    assert.ok(!html.includes("guardado en el servidor"), "sin filas remotas no se finge un libro del servidor");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- G3c. Filas del servidor cuando cuadran ---

test("libro G: con filas del servidor que cuadran en número, la pestaña muestra el libro guardado con sus folios", async () => {
  try {
    const modelo = await conCargaFixture();
    const filas = filasServidorFixture(modelo);
    const remoto = normalizarLibroDiarioRemoto({ asientos: filas, totales: { debe: 7703.45, haber: 7703.45 }, balanceado: true });
    assert.equal(remoto.fuente, "servidor");
    assert.equal(remoto.asientos.length, 22);
    assert.equal(remoto.totales.debe, 7703.45);
    assert.equal(remoto.balanceado, true);
    const html = htmlLibro({ libroRemoto: { clave: `${RFC_A}|${SESION_REMOTA_ID}`, estado: "lista", asientos: filas, totales: { debe: 7703.45, haber: 7703.45 }, balanceado: true, error: "" } });
    assert.ok(html.includes(`${RFC_A}-2026-01-001`), "el primer asiento muestra su folio del servidor");
    assert.ok(html.includes("guardado en el servidor"), "la nota dice que el libro es el guardado en el servidor");
    assert.ok(!html.includes("derivado de la carga"), "con filas remotas no se muestra la nota local");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- G3d. Filas del servidor que no cuadran: repliegue al local ---

test("libro G: con filas del servidor que no cuadran en número con la carga, la pestaña usa el libro local", async () => {
  try {
    const modelo = await conCargaFixture();
    const filasViejas = [{
      id: "viejo-1", fecha: "2026-01-01", cuenta: "Bancos", concepto: "Pago de cliente viejo", debe: 1, haber: null, referenciaTipo: "pago", referenciaId: "viejo", folio: `${RFC_A}-2025-12-001`,
    }, {
      id: "viejo-2", fecha: "2026-01-01", cuenta: "Clientes", concepto: "Pago de cliente viejo", debe: null, haber: 1, referenciaTipo: "pago", referenciaId: "viejo", folio: `${RFC_A}-2025-12-001`,
    }];
    const html = htmlLibro({ libroRemoto: { clave: `${RFC_A}|${SESION_REMOTA_ID}`, estado: "lista", asientos: filasViejas, totales: { debe: 1, haber: 1 }, balanceado: true, error: "" } });
    assert.ok(!html.includes(`${RFC_A}-2025-12-001`), "el libro guardado desactualizado no se muestra");
    assert.ok(html.includes("derivado de la carga de esta sesión"), "se muestra el libro derivado de la carga en pantalla");
    assert.ok(html.includes("A-1002"), "el libro local cita los documentos de la carga actual");
    assert.equal((html.match(/<td>Bancos<\/td>/g) || []).length, 11, "el libro local trae sus 11 filas a Bancos");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- G3e. Sin carga ---

test("libro G: sin carga, la pestaña pide subir el ZIP para ver el libro diario", async () => {
  try {
    resetTablasHibridoWorkspace();
    tablasHibridoState.clientId = RFC_A;
    crearSesionPagos("Prueba Paso 8");
    const html = renderContenidoPestanaPagos({
      pestana: "libro",
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
    });
    assert.ok(html.includes("Sin carga todavía: sube un ZIP de Pagos en esta sesión para ver el libro diario."), "el motivo nombra el libro diario");
    assert.ok(!html.includes("data-th-pagos-libro"), "sin carga no hay tabla del libro");
    const vacio = renderLibroDiarioPagos({ fuente: "local", asientos: [], totales: { debe: 0, haber: 0 }, balanceado: true });
    assert.ok(vacio.includes("No hay asientos en el libro diario de esta sesión."), "el libro vacío dice que no hay asientos");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- G3f. La consulta remota ---

test("libro G: listarLibroDiarioPagosRemoto consulta GET /libro-diario con el token, el RFC y la sesión", async () => {
  const llamadas = [];
  const filas = [{ id: "a1", fecha: "2026-01-05", cuenta: "Bancos", concepto: "Pago de X", debe: 100, haber: null, referenciaTipo: "pago", referenciaId: "op-1", folio: `${RFC_A}-2026-01-001` }];
  const fetchImpl = async (url, opciones) => {
    llamadas.push({ url, opciones });
    return { ok: true, status: 200, json: async () => ({ data: { asientos: filas, totales: { debe: 100, haber: 100 }, balanceado: true, periodo: null } }) };
  };
  const resultado = await listarLibroDiarioPagosRemoto({ fetchImpl, token: TOKEN, rfc: RFC_A, sesionId: SESION_REMOTA_ID });
  assert.equal(resultado.ok, true);
  assert.equal(resultado.asientos.length, 1);
  assert.equal(resultado.asientos[0].folio, `${RFC_A}-2026-01-001`);
  assert.deepEqual(resultado.totales, { debe: 100, haber: 100 });
  assert.equal(resultado.balanceado, true);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].url, `/api/pagos/libro-diario?rfc=${RFC_A}&sesion_id=${SESION_REMOTA_ID}`);
  assert.equal(llamadas[0].opciones.method, "GET");
  assert.equal(llamadas[0].opciones.headers.Authorization, `Bearer ${TOKEN}`);
});

test("libro G: listarLibroDiarioPagosRemoto sin token, RFC o sesión no llama a la ruta", async () => {
  const fetchImpl = async () => { throw new Error("no debería llamarse a la ruta"); };
  assert.deepEqual(await listarLibroDiarioPagosRemoto({ fetchImpl, token: "", rfc: RFC_A, sesionId: SESION_REMOTA_ID }), { ok: false, error: "Sin sesión" });
  assert.deepEqual(await listarLibroDiarioPagosRemoto({ fetchImpl, token: TOKEN, rfc: "", sesionId: SESION_REMOTA_ID }), { ok: false, error: "Falta el RFC" });
  assert.deepEqual(await listarLibroDiarioPagosRemoto({ fetchImpl, token: TOKEN, rfc: RFC_A, sesionId: "" }), { ok: false, error: "Falta la sesión" });
  const fetchError = async () => ({ ok: false, status: 401, json: async () => ({ error: "Sin sesión" }) });
  const resultado = await listarLibroDiarioPagosRemoto({ fetchImpl: fetchError, token: TOKEN, rfc: RFC_A, sesionId: SESION_REMOTA_ID });
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, "Sin sesión");
});

// --- G3g. La isla consulta el libro al abrir la pestaña ---

test("libro G: la isla consulta el libro guardado al abrir la pestaña y lo muestra con folios; sin filas del servidor muestra el derivado local", async () => {
  const modelo = await conCargaFixture();
  const filas = filasServidorFixture(modelo);
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  const host = capturingHost();
  const fetchPagos = async (url) => {
    if (String(url).includes("/libro-diario")) {
      return { ok: true, status: 200, json: async () => ({ data: { asientos: filas, totales: { debe: 7703.45, haber: 7703.45 }, balanceado: true, periodo: null } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const capabilities = {
    getFiscalProfiles: () => [{ id: "perfil-1", name: "Empresa Prueba Paso 8", rfc: RFC_A, regimen: "601" }],
    getSelectedProfileId: () => "perfil-1",
    getCurrentUser: () => ({ id: "u-1", email: "hubgunter4@gmail.com" }),
    getAccessToken: async () => TOKEN,
    fetchPagos,
  };
  let manager = null;
  try {
    manager = await mountIsland({ host, session: { storage, hasSession: true }, capabilities });
    // La isla nace con la carga del fixture y la sesión local; se le
    // da su id remoto y se abre la pestaña del libro.
    tablasHibridoState.pagosSesion.remotaId = SESION_REMOTA_ID;
    tablasHibridoState.pagosPestana = "libro";
    manager.update();
    await esperarCondicion(
      () => host.innerHTML.includes(`${RFC_A}-2026-01-001`),
      "la isla no mostró el folio del libro guardado en el servidor",
    );
    assert.ok(host.innerHTML.includes("guardado en el servidor"), "la nota dice que el libro es el guardado");
    assert.ok(host.innerHTML.includes("$7,703.45"), "el total del libro guardado es el del fixture");
  } finally {
    if (manager) await manager.destroy();
    delete globalThis.sessionStorage;
    resetTablasHibridoWorkspace();
  }
});

test("libro G: la isla sin filas del servidor muestra el libro derivado local y no vacía la pestaña", async () => {
  await conCargaFixture();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  const host = capturingHost();
  const fetchPagos = async () => ({ ok: true, status: 200, json: async () => ({ data: { asientos: [], totales: { debe: 0, haber: 0 }, balanceado: true, periodo: null } }) });
  const capabilities = {
    getFiscalProfiles: () => [{ id: "perfil-1", name: "Empresa Prueba Paso 8", rfc: RFC_A, regimen: "601" }],
    getSelectedProfileId: () => "perfil-1",
    getCurrentUser: () => ({ id: "u-1", email: "hubgunter4@gmail.com" }),
    getAccessToken: async () => TOKEN,
    fetchPagos,
  };
  let manager = null;
  try {
    manager = await mountIsland({ host, session: { storage, hasSession: true }, capabilities });
    tablasHibridoState.pagosSesion.remotaId = SESION_REMOTA_ID;
    tablasHibridoState.pagosPestana = "libro";
    manager.update();
    await esperarCondicion(
      () => host.innerHTML.includes("derivado de la carga de esta sesión"),
      "la isla no mostró el libro derivado local con la ruta vacía",
    );
    assert.equal((host.innerHTML.match(/<td>Bancos<\/td>/g) || []).length, 11, "el libro local trae sus 11 filas a Bancos");
    assert.ok(host.innerHTML.includes("A-1002"), "el libro local cita los documentos de la carga");
  } finally {
    if (manager) await manager.destroy();
    delete globalThis.sessionStorage;
    resetTablasHibridoWorkspace();
  }
});
