// Reparación P — P2: la carga del borrador local pertenece a su sesión.
//
// En vivo v131 (2026-11-30): bajo AAA010101AAA el Creador seguía
// ofreciendo «Prueba Aislamiento» y «Prueba Paso 8» y, al elegirla,
// cargaba ÍNTEGRO el fixture de XAXX bajo el encabezado AAA. Dos
// mecanismos distintos:
//
// P2b-1 (este fix) — El montaje restauraba la CARGA del borrador local
// sin comprobar su RFC: la sesión sí se descartaba cuando su rfc no
// coincidía con el clientId restaurado, pero pagosCarga se asignaba
// incondicionalmente. Al cambiar de RFC (remontaje por el render() de
// main.js) el fixture quedaba en memoria bajo el RFC nuevo — la tabla
// lo ocultaba sin sesión, pero las validaciones ya lo leían («15
// complementos cuadran») y Nora contestaba con él. Aquí la carga solo
// se restaura si su sesión pertenece al cliente restaurado.
//
// P2b-2 (límite documentado, NO cubierto por este fix) — El borrador
// remoto bajo la sesión AAA ya está lavado: el autoguardado tras la
// carga cruzada de v129 re-estampó su sesión con el RFC AAA, así que
// la guarda O2 (que juzga el contenedor) lo deja pasar. El modelo no
// tiene señal de origen (el fixture lleva emisor AAA010101AAA y
// receptor BBB010101BBB: ninguno es el perfil que subió el ZIP), así
// que ningún chequeo cliente puede rechazar ese borrador concreto.
// Se limpia borrando las sesiones AAA contaminadas en el servidor,
// con la palabra de Manuel (sus id no son visibles en la página).
// Este fix impide que se vuelva a contaminar: con la carga atada a su
// sesión en el montaje y la guarda O2 en la descarga, ningún lavado
// nuevo es posible.
//
// P2a (el desplegable) tampoco se toca aquí: el servidor atestigua las
// sesiones bajo AAA (existen ahí, creadas por la migración O2a), así
// que la caché de O2 las muestra correctamente; solo el borrado en el
// servidor quita el ofrecimiento.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { tablasHibridoState, resetTablasHibridoWorkspace } from "../src/tablas-hibrido/workspace.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", name: "Empresa Prueba Paso 8", rfc: RFC_X, regimen: "601" };
const PERFIL_A = { id: "perfil-aaa", name: "Empresa Prueba Aislamiento", rfc: RFC_A, regimen: "601" };
const SESION_X = { id: "sesion-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: PERFIL_X.id };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

function fakeHost() {
  return {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren() { this.innerHTML = ""; },
  };
}

function fakeStorage() {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
}

function capacidades(seleccionGlobal) {
  return {
    getFiscalProfiles: () => [{ ...PERFIL_X }, { ...PERFIL_A }],
    getSelectedProfileId: () => seleccionGlobal,
    getCurrentUser: () => ({ ...USUARIO }),
    getAccountLabel: (id) => id,
    getAccessToken: async () => "",
    fetchPagos: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    getAnalysis: () => null,
    getJournalDrafts: () => [],
    getLedgerEntries: () => [],
    getReconciliationResults: () => [],
  };
}

function guardarBorrador(storage, { sesion, carga }) {
  const ok = saveTablasHibridoSession(storage, {
    template: "cfdi",
    columns: [],
    period: "all",
    clientId: PERFIL_X.id,
    pagos: {
      sesion: sesion === undefined ? { ...SESION_X } : sesion,
      sesiones: { [PERFIL_X.id]: [{ ...SESION_X }] },
      pestana: "detalle",
      filtro: "todas",
      operacionDetalle: null,
      validacionesActivas: undefined,
      carga,
    },
  });
  assert.equal(ok, true, "el borrador de prueba se guarda");
}

// --- P2a. Borrador de XAXX + selección global AAA: la sesión se
// descarta Y la carga también (antes la carga quedaba en memoria). ---

test("aislamiento P: el montaje no restaura la carga de un borrador cuya sesión es de otro RFC", async () => {
  const modelo = await modeloDelFixture();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  guardarBorrador(storage, {
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: capacidades(PERFIL_A.id) });
  try {
    await sleep(50);
    assert.equal(tablasHibridoState.pagosSesion, null, "la sesión de otro RFC se descarta");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "la carga de otro RFC no se restaura");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null, "el modelo de otro RFC no queda en memoria");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "el salto no apunta al modelo descartado");
    assert.ok(host.innerHTML.includes("Sin carga"), "la vista muestra «Sin carga» bajo AAA");
    assert.ok(!host.innerHTML.includes("A-1002"), "la vista no muestra filas del fixture de XAXX");
  } finally {
    await instance.destroy("test");
    resetTablasHibridoWorkspace();
    delete globalThis.sessionStorage;
  }
});

// --- P2b (control). Borrador de XAXX + selección XAXX: la carga
// propia sí se restaura, como antes. ---

test("aislamiento P: el montaje sí restaura la carga cuando su sesión pertenece al cliente", async () => {
  const modelo = await modeloDelFixture();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  guardarBorrador(storage, {
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: capacidades(PERFIL_X.id) });
  try {
    await sleep(50);
    assert.equal(tablasHibridoState.pagosSesion?.nombre, "Prueba Paso 8", "la sesión propia se adopta");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "la carga propia se restaura");
    assert.equal(tablasHibridoState.pagosCarga.modelo?.complementos?.length, 15, "el modelo propio trae sus 15 complementos");
    assert.ok(host.innerHTML.includes("A-1002"), "la vista muestra las filas del fixture propio");
  } finally {
    await instance.destroy("test");
    resetTablasHibridoWorkspace();
    delete globalThis.sessionStorage;
  }
});

// --- P2d. La restauración D: el montaje sin perfiles deja la carga
// pendiente, y si los perfiles llegan con OTRO RFC, la carga se suelta
// al adoptarse el cliente (con el mismo RFC se conserva: test D de
// tests/tablas-hibrido-recarga.test.js). ---

test("aislamiento P: si los perfiles llegan con otro RFC, la carga pendiente del borrador se suelta", async () => {
  const modelo = await modeloDelFixture();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  guardarBorrador(storage, {
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  // Al montar, los perfiles aún no llegaron: el cliente queda vacío y
  // la carga se queda pendiente (restauración D).
  let perfiles = [];
  let seleccion = "";
  const host = fakeHost();
  const instance = await mountIsland({
    host,
    islandId: "hibrido",
    session: {},
    capabilities: {
      getFiscalProfiles: () => perfiles.map((p) => ({ ...p })),
      getSelectedProfileId: () => seleccion,
      getCurrentUser: () => ({ ...USUARIO }),
      getAccountLabel: (id) => id,
      getAccessToken: async () => "",
      fetchPagos: async () => ({ ok: false, status: 404, json: async () => ({}) }),
      getAnalysis: () => null,
      getJournalDrafts: () => [],
      getLedgerEntries: () => [],
      getReconciliationResults: () => [],
    },
  });
  try {
    await sleep(50);
    assert.equal(tablasHibridoState.clientId, "", "sin perfiles el cliente queda vacío al montar");
    assert.equal(tablasHibridoState.pagosSesion, null, "sin cliente la sesión del borrador se descarta");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "sin cliente conocido la carga queda pendiente");
    // Llegan los perfiles con OTRO RFC (AAA): el repintado adopta el
    // cliente y la sesión del borrador no vuelve; su carga tampoco.
    perfiles = [{ ...PERFIL_X }, { ...PERFIL_A }];
    seleccion = PERFIL_A.id;
    instance.update();
    await sleep(50);
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "el cliente adoptado es AAA");
    assert.equal(tablasHibridoState.pagosSesion, null, "la sesión de XAXX no se adopta bajo AAA");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "la carga pendiente de otro RFC se suelta al adoptarse el cliente");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null, "el modelo de otro RFC no queda en memoria");
    assert.ok(!host.innerHTML.includes("A-1002"), "la vista no muestra filas del fixture de XAXX");
  } finally {
    await instance.destroy("test");
    resetTablasHibridoWorkspace();
    delete globalThis.sessionStorage;
  }
});

test("aislamiento P: un borrador con carga pero sin sesión conserva su carga al montar", async () => {
  const modelo = await modeloDelFixture();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  guardarBorrador(storage, {
    sesion: null,
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: capacidades(PERFIL_A.id) });
  try {
    await sleep(50);
    assert.equal(tablasHibridoState.pagosSesion, null, "no hay sesión que adoptar");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "la carga huérfana se conserva como antes");
  } finally {
    await instance.destroy("test");
    resetTablasHibridoWorkspace();
    delete globalThis.sessionStorage;
  }
});
