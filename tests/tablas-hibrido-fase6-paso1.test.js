// Fase 6, Paso 1 — CFDI deja de ofrecerse como plantilla seleccionable.
//
// Verificación del plan: el selector ya no ofrece CFDI; las demás
// plantillas siguen ofreciéndose y funcionando; la suite pasa. La
// definición de CFDI no se borra en este paso (su borrado llega en el
// Paso 9): TEMPLATES, TPL_REQUIRES y el código interno de CFDI siguen
// intactos, y un borrador guardado con CFDI se restaura igual. Lo que
// se cierra son los caminos para crear tablas NUEVAS con CFDI en este
// apartado: el botón del toolbar, la plantilla inicial, la propuesta de
// Nora y el clic de plantilla.

import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  deriveTablasHibrido,
  isNoraProposalValid,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { TEMPLATES, TEMPLATES_OFRECIDAS } from "../src/tablas-hibrido/table.js";
import {
  TABLAS_HIBRIDO_SESSION_KEY,
  loadTablasHibridoSession,
  saveTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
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

class FakeElement {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
    this.disabled = false;
  }
  getAttribute(name) {
    if (name === "data-th-tpl") return this.value;
    return null;
  }
  closest(selector) {
    if (selector === "[data-th-tpl]" && this.kind === "tpl") return this;
    return null;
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

async function mount(host, storage, perfil = "AAA010101AAA") {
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

test("Fase 6 Paso 1: la definición de CFDI sigue, pero ya no se ofrece", () => {
  assert.deepEqual(Object.keys(TEMPLATES), ["cfdi", "conciliacion", "polizas", "libro", "vacia"]);
  assert.deepEqual([...TEMPLATES.cfdi], ["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]);
  // Fase 6, Paso 2 — La lista perdió también "conciliacion"; el resto
  // de este archivo sigue fijando lo del Paso 1 (CFDI retirado, las
  // demás funcionan), con Pólizas como plantilla de referencia.
  // Fase 6, Paso 3 — La lista perdió también "polizas"; la plantilla
  // de referencia pasa a ser Libro, que sigue ofrecida.
  // Fase 6, Paso 4 — La lista perdió también "libro"; solo queda
  // "vacia". La plantilla de referencia pasa a ser En blanco, que
  // sigue ofrecida.
  // Fase 6, Paso 5 — La lista perdió también "vacia": ya no se ofrece
  // ninguna plantilla y el selector se cierra. La referencia pasa a
  // ser el aviso de Libro (sigue visible en el toolbar) y el flujo
  // Pagos (sin selector); lo fija el archivo del Paso 5.
  assert.deepEqual([...TEMPLATES_OFRECIDAS], []);
  assert.equal(TEMPLATES_OFRECIDAS.includes("vacia"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("cfdi"), false);
});

test("Fase 6 Paso 1: el toolbar ya no ofrece ninguna plantilla (selector cerrado)", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.equal(host.innerHTML.includes('data-th-tpl="cfdi"'), false);
  // Fase 6, Paso 4 — Libro ya no se dibuja como botón; la única
  // plantilla que sigue ofreciéndose es En blanco.
  // Fase 6, Paso 5 — En blanco tampoco se dibuja ya como botón: el
  // grupo .th-templates desapareció del toolbar y ningún data-th-tpl
  // queda en el HTML. El aviso de Libro sigue visible en el toolbar.
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.equal(host.innerHTML.includes(`data-th-tpl="${tpl}"`), false, `sigue el botón ${tpl}`);
  }
  assert.equal(host.innerHTML.includes("th-templates"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 1: un clic en CFDI no aplica la plantilla; En blanco tampoco", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  dispatchClick(host, new FakeElement("tpl", "cfdi"));
  assert.equal(tablasHibridoState.template, "vacia");
  // Fase 6, Paso 4 — Un clic en Libro ya no aplica la plantilla
  // (retirada); el clic de referencia es En blanco, que sigue
  // ofrecida y se aplica con sus columnas (vacías).
  dispatchClick(host, new FakeElement("tpl", "libro"));
  assert.equal(tablasHibridoState.template, "vacia");
  // Fase 6, Paso 5 — Un clic en En blanco tampoco aplica nada: ya no
  // es una acción ofrecida y el guard la rechaza. La plantilla sigue
  // siendo "vacia" con columnas vacías porque ese es el estado
  // inicial interno ("sin plantilla"), no porque el clic la aplicara.
  dispatchClick(host, new FakeElement("tpl", "vacia"));
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 1: una propuesta de Nora para CFDI ya no es válida", () => {
  const derived = deriveTablasHibrido({
    sourceRows: {
      cfdi: [{ fecha: "2026-11-01", emisor: "AAA010101AAA", receptor: "BBB020202BBB", uuid: "U", subtotal: 1, iva: 0.16, total: 1.16 }],
      conciliacion: [{ fecha: "2026-11-01", concepto: "X", banco: "B", total: 1 }],
    },
  });
  // Con todos sus datos, la propuesta CFDI sería válida por campos: lo
  // que la invalida es el retiro, no la falta de datos.
  assert.equal(isNoraProposalValid({ tpl: "cfdi", cols: ["fecha", "total"] }, derived), false);
  // Fase 6, Paso 2 — La propuesta de referencia ya no es Conciliación
  // (retirada): es Pólizas, con sus datos, que sigue siendo válida.
  // Fase 6, Paso 3 — La propuesta de referencia ya no es Pólizas
  // (retirada): es Libro, con sus datos, que sigue siendo válida.
  // Fase 6, Paso 4 — La propuesta de referencia ya no es Libro
  // (retirada): es En blanco, que no tiene requisitos y sigue siendo
  // válida. La propuesta de Libro con todos sus datos pasa a inválida:
  // la invalida el retiro, no la falta de datos.
  // Fase 6, Paso 5 — La propuesta de referencia ya no es En blanco
  // (retirada): ya no hay ninguna propuesta válida. La propuesta de
  // En blanco con cols [] pasa a inválida: la invalida el retiro.
  const derivedLibro = deriveTablasHibrido({
    sourceRows: {
      libro: [{ fecha: "2026-11-01", concepto: "X", cuenta: "C", debe: 1, haber: 1 }],
    },
  });
  assert.equal(isNoraProposalValid({ tpl: "libro", cols: ["fecha", "saldo"] }, derivedLibro), false);
  assert.equal(isNoraProposalValid({ tpl: "vacia", cols: [] }, derivedLibro), false);
});

test("Fase 6 Paso 1: un borrador guardado con CFDI se restaura igual", async () => {
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "cfdi",
    columns: [...TEMPLATES.cfdi],
    period: "all",
    clientId: "",
  }), true);
  assert.equal(loadTablasHibridoSession(storage).template, "cfdi");
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "cfdi");
  assert.deepEqual([...tablasHibridoState.columns], [...TEMPLATES.cfdi]);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});
