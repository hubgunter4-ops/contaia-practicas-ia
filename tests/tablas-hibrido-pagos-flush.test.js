// Guardado antes de salir de la isla de Pagos (idea: no perder ediciones).
//
// Espejo de tests/tablas-hibrido-flush.test.js para la sesión de Pagos:
// el debounce de 600 ms ya se programa con cada edición de Pagos (cada
// acción llama a onUpdate) y el destroy() hace flush síncrono del
// borrador, ahora con sesión activa, lista de sesiones, pestaña, filtro,
// validaciones y carga con su modelo. La ventana de Excel y la copia de
// Restablecer no se guardan (son transitorias por diseño) y un modelo
// que no cabe en el borrador se guarda sin él, sin perder la sesión.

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
  TABLAS_HIBRIDO_SESSION_KEY,
  loadTablasHibridoSession,
  pickPagosDraftState,
} from "../src/tablas-hibrido/session-persistence.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC = "AAA010101AAA";

// sessionStorage falso con conteo de escrituras.
function fakeStorage() {
  const map = new Map();
  let writes = 0;
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { writes += 1; map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    writes: () => writes,
  };
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

// Elemento falso que responde a un solo selector de la isla, como en
// tests/tablas-hibrido-flush.test.js.
class FakeElement {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
    this.disabled = false;
  }
  getAttribute(name) {
    if (name === "data-th-tpl") return this.value;
    if (name === "data-th-pagos-pestana") return this.value;
    if (name === "data-th-pagos-filtro-detalle") return this.value;
    if (name === "data-th-pagos-salto") return this.value;
    return null;
  }
  closest(selector) {
    if (selector === "[data-th-tpl]" && this.kind === "tpl") return this;
    if (selector === "[data-th-pagos-pestana]" && this.kind === "pestana") return this;
    if (selector === "[data-th-pagos-filtro-detalle]" && this.kind === "filtro") return this;
    if (selector === "[data-th-pagos-salto]" && this.kind === "salto") return this;
    return null;
  }
}

// Input de archivo falso con el ZIP del fixture como único archivo.
class FakeInput {
  constructor() {
    this.files = [ZIP_BYTES];
    this.value = "pagos-demo.zip";
  }
  matches(selector) {
    return selector === "[data-th-pagos-archivo]";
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

function dispatchChange(host, target) {
  globalThis.Element = FakeInput;
  try {
    host.handlers.change({ target });
  } finally {
    delete globalThis.Element;
  }
}

async function mount(host, storage, perfil = RFC) {
  resetTablasHibridoWorkspace();
  return mountIsland({
    host,
    islandId: "hibrido",
    session: { storage },
    capabilities: {
      getFiscalProfiles: () => [{ id: perfil }],
      getSelectedProfileId: () => perfil,
    },
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function esperarCargaLista(timeoutMs = 5000) {
  const inicio = Date.now();
  while (tablasHibridoState.pagosCarga.estado !== "lista") {
    if (Date.now() - inicio > timeoutMs) {
      throw new Error(`la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`);
    }
    await sleep(20);
  }
}

// Monta, crea la sesión y sube el ZIP del fixture por el camino real
// (change del input de archivo, con el onUpdate de la isla). La sección
// de Pagos vive siempre en el Creador (no es una plantilla del selector:
// "pagos" no está en TEMPLATES), así que no hay clic de plantilla que
// dar: el RFC llega por el perfil fiscal seleccionado al montar.
async function montarConModelo(host, storage) {
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.clientId, RFC);
  const creada = crearSesionPagos("Cobranza enero");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput());
  await esperarCargaLista();
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  return instance;
}

// Un clic que programa el guardado sin cambiar el estado de Pagos:
// pulsar la plantilla activa (vacia, la inicial desde la Fase 6, Paso 1)
// repinta y llama a onUpdate.
function programarGuardado(host) {
  dispatchClick(host, new FakeElement("tpl", "vacia"));
}

test("flush Pagos: subir el ZIP y destruir antes de 600 ms guarda la sesión y el modelo", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  assert.deepEqual(await instance.destroy("navigation"), []);
  const saved = loadTablasHibridoSession(storage);
  assert.ok(saved, "el borrador debe existir tras el destroy inmediato");
  assert.equal(saved.clientId, RFC);
  assert.equal(saved.pagos.sesion.nombre, "Cobranza enero");
  assert.equal(saved.pagos.sesion.rfc, RFC);
  assert.equal(saved.pagos.sesiones[RFC].length, 1);
  assert.equal(saved.pagos.carga.estado, "lista");
  assert.equal(saved.pagos.carga.modelo.complementos.length, 15);
  assert.equal(saved.pagos.carga.modelo.operaciones.length, 11);
  assert.equal(saved.pagos.carga.modelo.documentos.length, 10);
  assert.equal(storage.writes(), 1);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: remontar restaura sesión, modelo, pestaña y filtro", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const first = await montarConModelo(host, storage);
  dispatchClick(host, new FakeElement("filtro", "con saldo"));
  assert.equal(tablasHibridoState.pagosFiltroDetalle, "con saldo");
  dispatchClick(host, new FakeElement("pestana", "registro"));
  assert.equal(tablasHibridoState.pagosPestana, "registro");
  assert.deepEqual(await first.destroy("navigation"), []);
  const second = await mount(host, storage);
  assert.equal(tablasHibridoState.pagosSesion?.nombre, "Cobranza enero");
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  assert.equal(tablasHibridoState.pagosCarga.modelo.operaciones.length, 11);
  assert.equal(tablasHibridoState.pagosCarga.modelo.documentos.length, 10);
  assert.equal(tablasHibridoState.pagosPestana, "registro");
  assert.equal(tablasHibridoState.pagosFiltroDetalle, "con saldo");
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: el salto a Detalle se restaura con su modelo", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const first = await montarConModelo(host, storage);
  dispatchClick(host, new FakeElement("salto", "3"));
  assert.equal(tablasHibridoState.pagosOperacionDetalle, 3);
  assert.equal(tablasHibridoState.pagosPestana, "detalle");
  assert.deepEqual(await first.destroy("navigation"), []);
  const second = await mount(host, storage);
  assert.equal(tablasHibridoState.pagosOperacionDetalle, 3);
  assert.equal(tablasHibridoState.pagosCarga.modelo.operaciones.length, 11);
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: el segundo destroy no vuelve a guardar (idempotente)", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1);
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "el segundo destroy no debe guardar de nuevo");
  instance.update();
  assert.equal(host.innerHTML, "");
  resetTablasHibridoWorkspace();
});

test("flush Pagos: dos ediciones rápidas y un destroy guardan una sola vez, con el último estado", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  dispatchClick(host, new FakeElement("pestana", "registro"));
  dispatchClick(host, new FakeElement("pestana", "detalle"));
  assert.equal(tablasHibridoState.pagosPestana, "detalle");
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "el debounce debe coalescer las dos ediciones en un solo guardado");
  assert.equal(loadTablasHibridoSession(storage).pagos.pestana, "detalle");
  resetTablasHibridoWorkspace();
});

test("flush Pagos: el guardado por timer sigue funcionando y el destroy posterior no duplica", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  await sleep(700);
  assert.equal(storage.writes(), 1, "el timer de 600 ms debe haber guardado solo");
  assert.equal(loadTablasHibridoSession(storage).pagos.sesion.nombre, "Cobranza enero");
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "tras el timer, el destroy no debe escribir de nuevo");
  resetTablasHibridoWorkspace();
});

test("flush Pagos: un modelo demasiado grande guarda la sesión sin el modelo", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  dispatchClick(host, new FakeElement("salto", "3"));
  // Inflar el modelo por encima del tope del borrador (2 MB).
  const modeloGrande = {
    ...tablasHibridoState.pagosCarga.modelo,
    complementos: [{ uuid: "x".repeat(2_100_000) }],
  };
  tablasHibridoState.pagosCarga = { ...tablasHibridoState.pagosCarga, modelo: modeloGrande };
  programarGuardado(host);
  assert.deepEqual(await instance.destroy("navigation"), []);
  const saved = loadTablasHibridoSession(storage);
  assert.ok(saved, "la sesión debe guardarse aunque el modelo no quepa");
  assert.equal(saved.pagos.sesion.nombre, "Cobranza enero");
  assert.equal(saved.pagos.carga.estado, "vacia");
  assert.equal(saved.pagos.carga.modelo, null);
  assert.equal(saved.pagos.operacionDetalle, null, "el salto se pierde con su modelo");
  assert.equal(storage.writes(), 1);
  // Al remontar, la sesión sigue ahí aunque haya que volver a subir el ZIP.
  const second = await mount(host, storage);
  assert.equal(tablasHibridoState.pagosSesion?.nombre, "Cobranza enero");
  assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
  assert.equal(tablasHibridoState.pagosOperacionDetalle, null);
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: la ventana de Excel y la copia de Restablecer no se guardan", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage);
  tablasHibridoState.pagosExcelModal = { abierto: true, hoja: "detalle", ediciones: { a: 1 } };
  tablasHibridoState.pagosRestablecerCopia = { pestana: "registro", filtro: "todas" };
  programarGuardado(host);
  assert.deepEqual(await instance.destroy("navigation"), []);
  const raw = storage.getItem(TABLAS_HIBRIDO_SESSION_KEY);
  assert.ok(raw);
  assert.doesNotMatch(raw, /ExcelModal/);
  assert.doesNotMatch(raw, /Restablecer/);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: la sesión de otro RFC no se restaura como activa", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const first = await montarConModelo(host, storage);
  assert.deepEqual(await first.destroy("navigation"), []);
  // Remontar con otro perfil fiscal seleccionado: el RFC cambia.
  const second = await mount(host, storage, "BBB020202BBB");
  assert.equal(tablasHibridoState.clientId, "BBB020202BBB");
  assert.equal(tablasHibridoState.pagosSesion, null);
  assert.equal(tablasHibridoState.pagosSesiones[RFC].length, 1, "la lista de sesiones se conserva");
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("flush Pagos: destruir sin storage disponible no falla", async () => {
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: {} });
  tablasHibridoState.clientId = RFC;
  const creada = crearSesionPagos("Cobranza enero");
  assert.equal(creada.ok, true);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("pickPagosDraftState: sanea pestaña, filtro, validaciones y carga", () => {
  assert.equal(pickPagosDraftState(null), null);
  assert.equal(pickPagosDraftState("texto"), null);
  const picked = pickPagosDraftState({
    sesion: { id: "sesion-1", nombre: "  Cobranza enero  ", tipo: "rara", rfc: RFC },
    sesiones: {
      [RFC]: [
        { id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: RFC },
        { id: "" },
      ],
    },
    pestana: "inventada",
    filtro: "inventado",
    operacionDetalle: -1,
    validacionesActivas: { V1: false, V9: true, inventada: true },
    carga: {
      estado: "procesando",
      modelo: { complementos: [] },
      errores: [{ name: "a.xml", code: "X", message: "m" }],
      error: "",
    },
  });
  assert.equal(picked.sesion.tipo, "sesion");
  assert.equal(picked.sesion.nombre, "Cobranza enero");
  assert.equal(picked.sesiones[RFC].length, 1);
  assert.equal(picked.pestana, "detalle");
  assert.equal(picked.filtro, "todas");
  assert.equal(picked.operacionDetalle, null);
  assert.equal(picked.validacionesActivas.V1, false);
  assert.equal(picked.validacionesActivas.V2, true);
  assert.equal(picked.validacionesActivas.V9, undefined);
  assert.equal(picked.validacionesActivas.inventada, undefined);
  assert.equal(picked.carga.estado, "vacia", "una carga a medias no se persiste");
  assert.equal(picked.carga.modelo, null);
});
