// Fase 6, Paso 3 — Pólizas deja de ofrecerse como plantilla
// seleccionable.
//
// Verificación del plan: Pólizas ya no se ofrece; Pagos y Libro diario
// siguen accesibles. El mismo cambio, solo para Pólizas: fuera del
// selector y del toolbar, sin borrar su código interno. La definición
// de Pólizas no se borra en este paso (su borrado llega en el Paso 9):
// TEMPLATES, TPL_REQUIRES y el código interno de Pólizas siguen
// intactos, y un borrador guardado con Pólizas se restaura igual. Lo
// que se cierra son los caminos para crear tablas NUEVAS con Pólizas
// en este apartado: el botón del toolbar, la propuesta de Nora y el
// clic de plantilla, todos por la lista TEMPLATES_OFRECIDAS que el
// Paso 1 dejó como única fuente de lo ofrecible (la plantilla inicial
// ya es "vacia" desde el Paso 1).
//
// Gating propio de Pólizas encontrado y cómo queda cerrado:
// - El botón del toolbar: renderToolbar itera TEMPLATES_OFRECIDAS.
// - El clic de plantilla: solo aplica plantillas ofrecidas.
// - La propuesta de Nora por palabras clave (noraPropose: "poliza" /
//   "póliza" → tpl "polizas") y el ejemplo "Pólizas del mes con Debe y
//   Haber" (que llama a propose con esa misma etiqueta): la propuesta
//   se genera igual, pero isNoraProposalValid la rechaza por no
//   ofrecida y el botón "Aplicar propuesta" no se dibuja. No se toca
//   noraPropose (tests/tablas-hibrido.test.js:307-309 fija que sigue
//   devolviendo tpl "polizas") ni el ejemplo: el cierre es el gate
//   común, igual que la rama por defecto de noraPropose que devuelve
//   "cfdi" quedó cerrada en el Paso 1 y la rama "concil"/"banco" en el
//   Paso 2. La propuesta inválida muestra el mensaje genérico de
//   siempre; no crea ninguna tabla.
// - La ruta del asistente real (buildNoraProposalPrompt enumera las
//   cinco plantillas; parseNoraProposal acepta cualquier clave de
//   TEMPLATES): la propuesta se valida en syncPendingProposal con
//   isNoraProposalValid, así que también queda cerrada por el gate.
// - TPL_REQUIRES.polizas, rowsFromJournalDrafts y la carga de la
//   fuente en island.js no se tocan: son código interno y datos, no
//   caminos de creación.
// - La herramienta Pólizas sugeridas (src/journal/, ficha "accounting"
//   en src/tools/catalog.js) no es la plantilla híbrida; es otra
//   herramienta y no se toca, igual que la herramienta Conciliación
//   bancaria no se tocó en el Paso 2.

import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  deriveTablasHibrido,
  isNoraProposalValid,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { TEMPLATES, TEMPLATES_OFRECIDAS, noraPropose } from "../src/tablas-hibrido/table.js";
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

// Filas con todos los campos que cada fuente aporta, para que la única
// razón de invalidez de una propuesta retirada sea el retiro.
function derivedConDatos() {
  return deriveTablasHibrido({
    sourceRows: {
      cfdi: [{ fecha: "2026-11-01", emisor: "AAA010101AAA", receptor: "BBB020202BBB", uuid: "U", subtotal: 1, iva: 0.16, total: 1.16 }],
      conciliacion: [{ fecha: "2026-11-01", concepto: "X", banco: 100, total: 100 }],
      polizas: [{ fecha: "2026-11-01", cuenta: "C", concepto: "X", debe: 1, haber: 1 }],
      libro: [{ fecha: "2026-11-01", concepto: "X", cuenta: "C", debe: 1, haber: 1 }],
    },
  });
}

test("Fase 6 Paso 3: la definición de Pólizas sigue, pero ya no se ofrece", () => {
  assert.deepEqual(Object.keys(TEMPLATES), ["cfdi", "conciliacion", "polizas", "libro", "vacia"]);
  assert.deepEqual([...TEMPLATES.polizas], ["fecha", "cuenta", "concepto", "debe", "haber", "uuid"]);
  // Fase 6, Paso 5 — La lista perdió también "vacia": ya no se ofrece
  // ninguna plantilla y el selector se cierra. La referencia pasa a
  // ser el aviso de Libro (sigue visible en el toolbar) y el flujo
  // Pagos (sin selector); lo fija el archivo del Paso 5.
  assert.deepEqual([...TEMPLATES_OFRECIDAS], []);
  assert.equal(TEMPLATES_OFRECIDAS.includes("vacia"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("libro"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("polizas"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("conciliacion"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("cfdi"), false);
});

test("Fase 6 Paso 3: el toolbar ya no ofrece ninguna plantilla (selector cerrado)", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.equal(host.innerHTML.includes('data-th-tpl="polizas"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="conciliacion"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="cfdi"'), false);
  // Fase 6, Paso 4 — Libro tampoco se dibuja ya como botón; solo
  // queda En blanco.
  assert.equal(host.innerHTML.includes('data-th-tpl="libro"'), false);
  // Fase 6, Paso 5 — En blanco tampoco se dibuja ya como botón: el
  // grupo .th-templates desapareció del toolbar y ningún data-th-tpl
  // queda en el HTML. El aviso de Libro sigue visible en el toolbar.
  assert.equal(host.innerHTML.includes('data-th-tpl="vacia"'), false);
  assert.equal(host.innerHTML.includes("th-templates"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 3: un clic en Pólizas, Conciliación o CFDI no aplica la plantilla; En blanco tampoco", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  dispatchClick(host, new FakeElement("tpl", "polizas"));
  assert.equal(tablasHibridoState.template, "vacia");
  dispatchClick(host, new FakeElement("tpl", "conciliacion"));
  assert.equal(tablasHibridoState.template, "vacia");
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

test("Fase 6 Paso 3: una propuesta de Nora para Pólizas, Conciliación o CFDI ya no es válida", () => {
  const derived = derivedConDatos();
  // Con todos sus datos, las propuestas retiradas serían válidas por
  // campos: lo que las invalida es el retiro, no la falta de datos.
  assert.equal(isNoraProposalValid({ tpl: "polizas", cols: ["fecha", "debe"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "conciliacion", cols: ["fecha", "total"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "cfdi", cols: ["fecha", "total"] }, derived), false);
  // Fase 6, Paso 4 — La propuesta para Libro también quedó retirada
  // (con todos sus datos sería válida por campos, pero el gate la
  // rechaza por no ofrecida); En blanco es la referencia válida.
  assert.equal(isNoraProposalValid({ tpl: "libro", cols: ["fecha", "saldo"] }, derived), false);
  // Fase 6, Paso 5 — Ya no hay propuesta de referencia válida: En
  // blanco también quedó retirada y el gate rechaza cualquier tpl
  // con la lista ofrecida vacía.
  assert.equal(isNoraProposalValid({ tpl: "vacia", cols: [] }, derived), false);
  // Fase 6, Paso 5 — El camino por palabras clave (y el ejemplo
  // "Pólizas del mes con Debe y Haber", que proponía con esa misma
  // etiqueta y ya no se dibuja) ya no genera propuesta: noraPropose
  // devuelve null y ni siquiera se llega al gate. El gate sigue
  // rechazando null como respaldo.
  assert.equal(noraPropose("Pólizas del mes con Debe y Haber", "Noviembre 2026"), null);
  assert.equal(isNoraProposalValid(null, derived), false);
});

test("Fase 6 Paso 3: un borrador guardado con Pólizas se restaura igual", async () => {
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "polizas",
    columns: [...TEMPLATES.polizas],
    period: "all",
    clientId: "",
  }), true);
  assert.equal(loadTablasHibridoSession(storage).template, "polizas");
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "polizas");
  assert.deepEqual([...tablasHibridoState.columns], [...TEMPLATES.polizas]);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 3: un borrador guardado con CFDI sigue restaurándose igual", async () => {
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
