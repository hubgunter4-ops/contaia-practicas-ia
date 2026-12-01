// Fase 6, Paso 5 — Retirar En blanco y cerrar el selector.
//
// Verificación del plan: abrir el Creador lleva a Pagos sin pasar por
// ningún selector; ningún camino de la interfaz alcanza una plantilla
// antigua; Nora tampoco puede proponerlas. En blanco deja de existir
// como acción y, con las cinco fuera, el selector de plantillas
// desaparece del toolbar. El botón Restablecer de la Fase 2 es ahora
// la única vía de vaciar una sesión, con su confirmación y su copia
// recuperable. No se borra código de plantillas en este paso (su
// borrado llega en el Paso 9): TEMPLATES, TPL_REQUIRES, EXAMPLES y el
// código interno de las cinco plantillas siguen intactos, y un
// borrador guardado con cualquier plantilla se restaura igual. Lo que
// se cierra son los caminos para crear tablas NUEVAS con plantillas
// en este apartado.
//
// Qué significa "abrir en el flujo Pagos" en el código: al montar, la
// isla ya dibuja el panel Pagos 2.0 (renderPagosUpload, justo debajo
// del toolbar) con su breadcrumb permanente, sus selectores de RFC y
// sesión y su subida de ZIP; lo que impedía que fuera la entrada
// directa era el selector de plantillas del toolbar. Con el grupo
// .th-templates fuera, el montaje es el flujo Pagos sin pasar por
// ningún selector. La plantilla inicial interna sigue siendo "vacia",
// pero ya no como acción ofrecida: es el estado "sin plantilla", con
// columnas vacías.
//
// El aviso de Libro no desaparece con el grupo: queda visible en el
// toolbar (último elemento), en la misma área donde estaba el
// selector, porque su trabajo —decir a dónde fue el libro diario—
// sigue siendo útil justo en el corte.
//
// Caminos escondidos cerrados en este paso:
// - Ejemplos de Nora: los cuatro proponían plantillas retiradas a
//   través de propose() y ya no se dibujan (sus datos EXAMPLES siguen
//   congelados en table.js; su borrado es el Paso 9).
// - noraPropose: devuelve null para cualquier mensaje (ya no hay
//   plantilla a la que apuntar); el gate isNoraProposalValid queda
//   como respaldo para la ruta del asistente real.
// - Prompt del asistente real: ya no pide JSON con el enum de las
//   cinco plantillas; pide responder solo con texto orientando a
//   Pagos 2.0. Si devolviera JSON con una plantilla de todos modos,
//   parseNoraProposal lo extraería igual, pero el gate lo rechazaría.
// - Formulario de Nora: ya no promete "Proponer tabla" (acción
//   retirada); es una caja de preguntas ("Preguntar a Nora").
// - Mensaje genérico de propuesta inválida: con la lista ofrecida
//   vacía, toda propuesta inválida lo es por el retiro, así que se
//   sustituye por el aviso de retirada (AVISO_PLANTILLAS_RETIRADAS).
// - Clic de plantilla y manejador de ejemplos: sin botones que los
//   disparen; el guard por TEMPLATES_OFRECIDAS los rechaza además
//   por vía programática. El código se conserva; su borrado es el
//   Paso 9.
// - Convertir selección en columnas: no es un camino de creación
//   (necesita filas ya cargadas y con el Creador recién abierto la
//   hoja está vacía); solo edita las columnas de un borrador
//   restaurado, que se conserva.

import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  cambiarModoNoraPagos,
  deriveTablasHibrido,
  isNoraProposalValid,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  AVISO_LIBRO_DERIVADO,
  AVISO_PLANTILLAS_RETIRADAS,
  EXAMPLES,
  TEMPLATES,
  TEMPLATES_OFRECIDAS,
  buildNoraProposalPrompt,
  noraPropose,
  parseNoraProposal,
} from "../src/tablas-hibrido/table.js";
import {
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

class FakeForm {
  closest(selector) {
    if (selector === "[data-th-nora-form]") return this;
    return null;
  }
}

function dispatchNoraSubmit(host, inputValue) {
  host.querySelector = (selector) => (selector === "[data-th-nora-input]" ? { value: inputValue } : null);
  globalThis.Element = FakeForm;
  try {
    host.handlers.submit({ target: new FakeForm(), preventDefault: () => {} });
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

test("Fase 6 Paso 5: ninguna plantilla se ofrece, pero las cinco definiciones siguen", () => {
  assert.deepEqual(Object.keys(TEMPLATES), ["cfdi", "conciliacion", "polizas", "libro", "vacia"]);
  assert.deepEqual([...TEMPLATES.vacia], []);
  assert.deepEqual([...TEMPLATES_OFRECIDAS], []);
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.equal(TEMPLATES_OFRECIDAS.includes(tpl), false, `sigue ofrecida ${tpl}`);
  }
  assert.equal(
    AVISO_PLANTILLAS_RETIRADAS,
    "Las plantillas de tabla se retiraron: el Creador ahora abre directo en Pagos 2.0. Elige un RFC y una sesión y sube el ZIP con los complementos.",
  );
  assert.equal(
    AVISO_LIBRO_DERIVADO,
    "El libro diario ahora se genera solo, desde tus pagos, y se consulta por RFC y sesión dentro de Pagos 2.0",
  );
});

test("Fase 6 Paso 5: el Creador abre directo en el flujo Pagos, sin selector", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  // Estado inicial interno: "sin plantilla", con columnas vacías. No
  // hay plantilla que elegir sin selector.
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  // No hay selector: ni el grupo ni ningún botón de plantilla.
  assert.equal(host.innerHTML.includes("th-templates"), false);
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.equal(host.innerHTML.includes(`data-th-tpl="${tpl}"`), false, `sigue el botón ${tpl}`);
  }
  // El aviso de Libro sigue visible, en el toolbar.
  assert.equal(host.innerHTML.includes(AVISO_LIBRO_DERIVADO), true);
  assert.equal(
    host.innerHTML.includes(`<p class="th-aviso-libro" role="note">${AVISO_LIBRO_DERIVADO}</p>`),
    true,
  );
  assert.equal(host.innerHTML.indexOf("th-toolbar") < host.innerHTML.indexOf(AVISO_LIBRO_DERIVADO), true);
  // El flujo Pagos es la entrada: breadcrumb, selectores de RFC y
  // sesión y subida de ZIP, sin pasar por ningún selector.
  assert.equal(host.innerHTML.includes("Pagos 2.0"), true);
  assert.equal(host.innerHTML.includes("data-th-pagos-breadcrumb"), true);
  assert.equal(host.innerHTML.includes("data-th-pagos-rfc"), true);
  assert.equal(host.innerHTML.includes("data-th-pagos-sesion"), true);
  assert.equal(host.innerHTML.includes("data-th-pagos-subir"), true);
  // Con el Creador recién abierto la hoja está vacía: no hay filas
  // que convertir en columnas, así que la selección no es un camino
  // de creación (solo edita un borrador restaurado).
  assert.equal(host.innerHTML.includes("Sin datos de esta fuente"), true);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 5: pedir una tabla a Nora muestra el aviso de retirada, no una propuesta", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  // El formulario ya no promete proponer tablas.
  assert.equal(host.innerHTML.includes("Proponer tabla"), false);
  assert.equal(host.innerHTML.includes("Preguntar a Nora"), true);
  assert.equal(host.innerHTML.includes("¿qué pagos tienen saldo en esta sesión?"), true);
  // Sin asistente real, la propuesta local no existe.
  assert.equal(noraPropose("arma las pólizas del mes", "Noviembre 2026"), null);
  // G1 — El modo por defecto es híbrido y en híbrido responde el
  // tutor local (sin propuesta ni aviso: el tutor contesta en texto).
  // El fallback sin asistente real vive en la ruta IA, así que el
  // test elige IA antes de enviar: ahí la pregunta sin asistente
  // deja el marcador inválido y el panel muestra el aviso de
  // retirada, como antes.
  cambiarModoNoraPagos("ia");
  dispatchNoraSubmit(host, "arma las pólizas del mes");
  assert.equal(tablasHibridoState.noraText, "arma las pólizas del mes");
  assert.deepEqual(tablasHibridoState.pendingProposal, { tpl: "", cols: [], why: [], valid: false });
  assert.equal(host.innerHTML.includes(AVISO_PLANTILLAS_RETIRADAS), true);
  assert.equal(host.innerHTML.includes("data-th-nora-apply"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 5: los ejemplos ya no se dibujan, pero sus datos siguen", async () => {
  assert.deepEqual(
    EXAMPLES.map((example) => example.id),
    ["pagos", "iva", "polizas", "concilia"],
  );
  assert.deepEqual(
    EXAMPLES.map((example) => example.label),
    [
      "Pagos de noviembre con RFC y monto",
      "Desglose de IVA por cliente",
      "Pólizas del mes con Debe y Haber",
      "Conciliar banco contra CFDI",
    ],
  );
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(host.innerHTML.includes("th-examples"), false);
  assert.equal(host.innerHTML.includes("data-th-example"), false);
  for (const example of EXAMPLES) {
    assert.equal(host.innerHTML.includes(example.label), false, `sigue el ejemplo ${example.id}`);
  }
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 5: el asistente real tampoco puede proponer una plantilla (gate como respaldo)", async () => {
  const prompt = buildNoraProposalPrompt({
    text: "tabla de pagos",
    availableFields: ["fecha", "total"],
    rowCount: 3,
    periodLabel: "Noviembre 2026",
  });
  assert.doesNotMatch(prompt, /\{"tpl"/);
  assert.doesNotMatch(prompt, /cfdi\|conciliacion\|polizas\|libro\|vacia/);
  assert.match(prompt, /No propongas ninguna tabla/);
  // Aunque el asistente devolviera JSON con una plantilla, el parser
  // lo extraería igual pero el gate lo rechazaría por no ofrecida.
  const parsed = parseNoraProposal('{"tpl":"cfdi","cols":["fecha","total"],"why":["x"]}');
  assert.equal(parsed.tpl, "cfdi");
  assert.equal(isNoraProposalValid(parsed, derivedConDatos()), false);
  assert.equal(isNoraProposalValid(null, derivedConDatos()), false);
  // La rama inválida del panel muestra el aviso de retirada (no el
  // mensaje genérico de antes) y sin botón de aplicar.
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  tablasHibridoState.pendingProposal = { tpl: "cfdi", cols: ["fecha", "total"], why: ["x"], valid: false };
  instance.update();
  assert.equal(host.innerHTML.includes(AVISO_PLANTILLAS_RETIRADAS), true);
  assert.equal(host.innerHTML.includes("no coincide con los campos"), false);
  assert.equal(host.innerHTML.includes("data-th-nora-apply"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 5: Restablecer es la única vía de vaciar una sesión", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  // El botón Restablecer existe en el panel de Pagos; sin carga queda
  // deshabilitado con su motivo. Su comportamiento (confirmación y
  // copia recuperable) sigue fijado por sus tests de la Fase 2
  // (tests/tablas-hibrido-pagos-restablecer.test.js), que deben seguir
  // en verde: aquí solo se fija que es la vía que queda, porque no hay
  // ningún otro camino para vaciar (ni botones de plantilla ni
  // propuestas que creen tablas).
  assert.equal(host.innerHTML.includes("data-th-pagos-restablecer"), true);
  assert.equal(host.innerHTML.includes("Restablecer"), true);
  assert.equal(host.innerHTML.includes("data-th-pagos-restablecer disabled"), true);
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.equal(host.innerHTML.includes(`data-th-tpl="${tpl}"`), false, `sigue el botón ${tpl}`);
  }
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 5: un borrador guardado con En blanco se restaura igual", async () => {
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "vacia",
    columns: [],
    period: "all",
    clientId: "",
  }), true);
  assert.equal(loadTablasHibridoSession(storage).template, "vacia");
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "vacia");
  assert.deepEqual([...tablasHibridoState.columns], []);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});
