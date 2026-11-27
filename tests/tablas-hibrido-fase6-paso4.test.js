// Fase 6, Paso 4 — Libro diario deja de ofrecerse como plantilla
// seleccionable (y se dice a dónde fue).
//
// Verificación del plan: Libro diario ya no se ofrece; en su lugar el
// Creador muestra el aviso "El libro diario ahora se genera solo, desde
// tus pagos, y se consulta por RFC y sesión dentro de Pagos 2.0". El
// concepto no desaparece: cambia de plantilla manual a tabla derivada
// (Fase 3). El aviso se muestra donde antes estaba la plantilla Libro
// (en el toolbar, en el lugar de su botón, que era el primero del grupo
// de plantillas) y no es un botón de plantilla: no se puede aplicar ni
// crea ninguna tabla. La definición de Libro no se borra en este paso
// (su borrado llega en el Paso 9): TEMPLATES, TPL_REQUIRES y el código
// interno de Libro siguen intactos, y un borrador guardado con Libro se
// restaura igual. Lo que se cierra son los caminos para crear tablas
// NUEVAS con Libro en este apartado: el botón del toolbar, la propuesta
// de Nora y el clic de plantilla, todos por la lista TEMPLATES_OFRECIDAS
// que el Paso 1 dejó como única fuente de lo ofrecible (la plantilla
// inicial ya es "vacia" desde el Paso 1).
//
// Gating propio de Libro encontrado y cómo queda cerrado:
// - El botón del toolbar: renderToolbar itera TEMPLATES_OFRECIDAS, así
//   que el botón ya no se dibuja; en su lugar se dibuja el aviso
//   AVISO_LIBRO_DERIVADO (table.js) como primer elemento del grupo de
//   plantillas, donde estaba el botón.
// - El clic de plantilla: solo aplica plantillas ofrecidas; el aviso no
//   lleva data-th-tpl, así que un clic sobre él no aplica nada.
// - La propuesta de Nora por palabras clave (noraPropose: "libro" →
//   tpl "libro", table.js:543): la propuesta se genera igual, pero
//   isNoraProposalValid la rechaza por no ofrecida y el botón "Aplicar
//   propuesta" no se dibuja. No se toca noraPropose (el mismo trato
//   que la rama por defecto que devuelve "cfdi" recibió en el Paso 1,
//   la rama "concil"/"banco" en el Paso 2 y la rama "poliza"/"póliza"
//   en el Paso 3). No hay ejemplo de Libro en EXAMPLES (solo pagos,
//   iva, polizas y concilia), así que no hay camino de ejemplo que
//   inventariar.
// - La ruta del asistente real (buildNoraProposalPrompt enumera las
//   cinco plantillas; parseNoraProposal acepta cualquier clave de
//   TEMPLATES): la propuesta se valida en syncPendingProposal con
//   isNoraProposalValid, así que también queda cerrada por el gate.
// - TPL_REQUIRES.libro, rowsFromJournalDrafts / rowsFromLedgerEntries
//   y la carga de la fuente en island.js no se tocan: son código
//   interno y datos, no caminos de creación. Los datos ya cargados con Libro
//   se conservan y un borrador guardado con Libro se restaura igual.
// - La herramienta Libro diario (src/tools/catalog.js, la isla ledger)
//   no es la plantilla híbrida; es otra herramienta y no se toca, igual
//   que la herramienta Conciliación bancaria no se tocó en el Paso 2
//   ni Pólizas sugeridas en el Paso 3.
// - El libro diario derivado de Pagos (Fase 3: ruta /api/pagos/
//   libro-diario y su pestaña) tampoco se toca: ya existe y debe seguir
//   respondiendo; este paso solo retira la plantilla manual y avisa
//   de que el libro ahora se genera solo desde los pagos.

import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  deriveTablasHibrido,
  isNoraProposalValid,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { AVISO_LIBRO_DERIVADO, TEMPLATES, TEMPLATES_OFRECIDAS, noraPropose } from "../src/tablas-hibrido/table.js";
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

test("Fase 6 Paso 4: la definición de Libro sigue, pero ya no se ofrece", () => {
  assert.deepEqual(Object.keys(TEMPLATES), ["cfdi", "conciliacion", "polizas", "libro", "vacia"]);
  assert.deepEqual([...TEMPLATES.libro], ["fecha", "concepto", "cuenta", "debe", "haber", "saldo"]);
  assert.deepEqual([...TEMPLATES_OFRECIDAS], ["vacia"]);
  assert.equal(TEMPLATES_OFRECIDAS.includes("libro"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("polizas"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("conciliacion"), false);
  assert.equal(TEMPLATES_OFRECIDAS.includes("cfdi"), false);
  assert.equal(
    AVISO_LIBRO_DERIVADO,
    "El libro diario ahora se genera solo, desde tus pagos, y se consulta por RFC y sesión dentro de Pagos 2.0",
  );
});

test("Fase 6 Paso 4: el aviso se ve en el toolbar donde antes estaba la plantilla Libro", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  // Ninguna plantilla retirada se dibuja como botón; solo queda En blanco.
  assert.equal(host.innerHTML.includes('data-th-tpl="libro"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="polizas"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="conciliacion"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="cfdi"'), false);
  assert.equal(host.innerHTML.includes('data-th-tpl="vacia"'), true);
  // El aviso lleva el texto exacto del plan, como nota (no botón) y en
  // el lugar del botón de Libro: era el primero del grupo de
  // plantillas, así que el aviso aparece antes que el botón de En blanco.
  assert.equal(host.innerHTML.includes(AVISO_LIBRO_DERIVADO), true);
  assert.equal(
    host.innerHTML.includes(`<p class="th-aviso-libro" role="note">${AVISO_LIBRO_DERIVADO}</p>`),
    true,
  );
  assert.equal(host.innerHTML.indexOf(AVISO_LIBRO_DERIVADO) < host.innerHTML.indexOf('data-th-tpl="vacia"'), true);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 4: un clic en Libro, Pólizas, Conciliación o CFDI no aplica la plantilla; En blanco sí", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  dispatchClick(host, new FakeElement("tpl", "libro"));
  assert.equal(tablasHibridoState.template, "vacia");
  dispatchClick(host, new FakeElement("tpl", "polizas"));
  assert.equal(tablasHibridoState.template, "vacia");
  dispatchClick(host, new FakeElement("tpl", "conciliacion"));
  assert.equal(tablasHibridoState.template, "vacia");
  dispatchClick(host, new FakeElement("tpl", "cfdi"));
  assert.equal(tablasHibridoState.template, "vacia");
  dispatchClick(host, new FakeElement("tpl", "vacia"));
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 4: un clic sobre el aviso no aplica ninguna plantilla", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(host.innerHTML.includes(AVISO_LIBRO_DERIVADO), true);
  // El aviso no es un botón de plantilla (sin data-th-tpl): el clic no
  // pasa por el camino de plantillas y la plantilla sigue siendo En blanco.
  dispatchClick(host, new FakeElement("aviso", null));
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 4: una propuesta de Nora para Libro ya no es válida", () => {
  const derived = derivedConDatos();
  // Con todos sus datos, las propuestas retiradas serían válidas por
  // campos: lo que las invalida es el retiro, no la falta de datos.
  assert.equal(isNoraProposalValid({ tpl: "libro", cols: ["fecha", "saldo"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "polizas", cols: ["fecha", "debe"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "conciliacion", cols: ["fecha", "total"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "cfdi", cols: ["fecha", "total"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "vacia", cols: [] }, derived), true);
  // El camino por palabras clave ("libro" → tpl "libro") sigue
  // generando la propuesta, pero el gate la rechaza: no se puede
  // aplicar ni crear una tabla nueva con ella.
  const porPalabras = noraPropose("Muéstrame el libro diario", "Noviembre 2026");
  assert.equal(porPalabras.tpl, "libro");
  assert.equal(isNoraProposalValid(porPalabras, derived), false);
});

test("Fase 6 Paso 4: un borrador guardado con Libro se restaura igual", async () => {
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "libro",
    columns: [...TEMPLATES.libro],
    period: "all",
    clientId: "",
  }), true);
  assert.equal(loadTablasHibridoSession(storage).template, "libro");
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "libro");
  assert.deepEqual([...tablasHibridoState.columns], [...TEMPLATES.libro]);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});
