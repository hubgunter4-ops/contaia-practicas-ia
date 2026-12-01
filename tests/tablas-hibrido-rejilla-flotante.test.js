// F1 — Ventana flotante con la tabla editable (rejilla Genspark) y
// el lateral de Nora.
//
// Módulo puro (`src/tablas-hibrido/pagos/views/rejilla-flotante.js`):
// estado, botón "Abrir tabla" y render del diálogo. La rejilla y el
// panel de Nora llegan ya renderizados; el módulo solo los compone
// (Nora a la izquierda, hoja a la derecha, como el prototipo).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { iniciarEdicion } from "../src/tablas-hibrido/pagos/rejilla.js";
import {
  bindTablasHibridoWorkspace,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  crearSesionPagos,
  renderContenidoPestanaPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  cambiarNoraRejillaFlotante,
  cerrarRejillaFlotante,
  crearEstadoRejillaFlotante,
  estadoBotonRejillaFlotante,
  renderBotonRejillaFlotante,
  renderRejillaFlotante,
} from "../src/tablas-hibrido/pagos/views/rejilla-flotante.js";

const REJILLA_HTML = `<div class="th-rejilla" data-th-rejilla-bloque>REJILLA</div>`;
const NORA_HTML = `<div class="th-panel"><h2>Pídesela a Nora</h2></div>`;

function breadcrumbCompleto() {
  return { completo: true, motivo: "" };
}

function cargaLista() {
  return { estado: "lista", modelo: { documentos: [{ id: 1 }] } };
}

// ---------- Estado ----------

test("estado: abre con la ventana abierta y Nora abierta por defecto", () => {
  const estado = crearEstadoRejillaFlotante();
  assert.equal(estado.abierto, true, "la ventana nace abierta");
  assert.equal(estado.noraAbierta, true, "el lateral de Nora nace abierto");
});

test("cerrar: cierra una vez y la segunda no hace nada; sin estado no hace nada", () => {
  const estado = crearEstadoRejillaFlotante();
  assert.equal(cerrarRejillaFlotante(estado), true, "cierra la ventana abierta");
  assert.equal(estado.abierto, false, "queda cerrada");
  assert.equal(cerrarRejillaFlotante(estado), false, "cerrada no se vuelve a cerrar");
  assert.equal(cerrarRejillaFlotante(null), false, "sin estado no hace nada");
  assert.equal(cerrarRejillaFlotante(undefined), false, "sin estado no hace nada");
});

test("cerrar: no toca el lateral de Nora (las ediciones no se descartan al cerrar)", () => {
  const estado = crearEstadoRejillaFlotante();
  estado.noraAbierta = false;
  cerrarRejillaFlotante(estado);
  assert.equal(estado.noraAbierta, false, "el cierre no resetea el lateral");
});

test("nora: el botón alterna el lateral; con la ventana cerrada no hace nada", () => {
  const estado = crearEstadoRejillaFlotante();
  assert.equal(cambiarNoraRejillaFlotante(estado), true, "oculta el lateral");
  assert.equal(estado.noraAbierta, false, "queda oculto");
  assert.equal(cambiarNoraRejillaFlotante(estado), true, "lo vuelve a mostrar");
  assert.equal(estado.noraAbierta, true, "queda visible");
  cerrarRejillaFlotante(estado);
  assert.equal(cambiarNoraRejillaFlotante(estado), false, "cerrada no alterna");
  assert.equal(cambiarNoraRejillaFlotante(null), false, "sin estado no hace nada");
});

// ---------- Botón "Abrir tabla" ----------

test("boton: deshabilitado sin jerarquía completa, con su motivo visible", () => {
  const estado = estadoBotonRejillaFlotante({ breadcrumb: { completo: false, motivo: "Elige un RFC" }, carga: cargaLista() });
  assert.equal(estado.habilitado, false, "sin RFC ni sesión no se abre");
  assert.match(estado.motivo, /RFC/, "el motivo nombra el RFC");
  const html = renderBotonRejillaFlotante({ breadcrumb: { completo: false, motivo: "Elige un RFC" }, carga: cargaLista() });
  assert.ok(html.includes("disabled"), "el botón sale deshabilitado");
  assert.ok(html.includes(estado.motivo), "el motivo se ve en el botón");
  assert.ok(html.includes("data-th-rejilla-flotante-abrir"), "el botón nunca se oculta");
});

test("boton: deshabilitado sin carga lista o sin documentos", () => {
  const sinCarga = estadoBotonRejillaFlotante({ breadcrumb: breadcrumbCompleto(), carga: { estado: "vacia", modelo: null } });
  assert.equal(sinCarga.habilitado, false, "sin carga no se abre");
  assert.match(sinCarga.motivo, /ZIP/, "el motivo pide el ZIP");
  const sinDocumentos = estadoBotonRejillaFlotante({ breadcrumb: breadcrumbCompleto(), carga: { estado: "lista", modelo: { documentos: [] } } });
  assert.equal(sinDocumentos.habilitado, false, "sin documentos no se abre");
});

test("boton: habilitado con jerarquía completa y carga con documentos", () => {
  const estado = estadoBotonRejillaFlotante({ breadcrumb: breadcrumbCompleto(), carga: cargaLista() });
  assert.deepEqual(estado, { habilitado: true, motivo: "" }, "se abre");
  const html = renderBotonRejillaFlotante({ breadcrumb: breadcrumbCompleto(), carga: cargaLista() });
  assert.ok(html.includes("data-th-rejilla-flotante-abrir"), "el botón lleva su atributo");
  assert.ok(!html.includes("disabled"), "el botón no sale deshabilitado");
  assert.ok(html.includes("Abrir tabla"), "el botón dice Abrir tabla");
});

// ---------- Render de la ventana ----------

test("render: sin estado o cerrada no hay HTML", () => {
  assert.equal(renderRejillaFlotante(null, { rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML }), "", "sin estado no hay ventana");
  assert.equal(renderRejillaFlotante(undefined, { rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML }), "", "sin estado no hay ventana");
  const estado = crearEstadoRejillaFlotante();
  cerrarRejillaFlotante(estado);
  assert.equal(renderRejillaFlotante(estado, { rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML }), "", "cerrada no hay ventana");
});

test("render: sin rejilla no hay HTML (la ventana no existe sin tabla)", () => {
  const estado = crearEstadoRejillaFlotante();
  assert.equal(renderRejillaFlotante(estado, { rejillaHtml: "", noraHtml: NORA_HTML }), "", "sin rejilla no hay ventana");
});

test("render: diálogo con cabecera, pestañas, lateral de Nora y hoja", () => {
  const estado = crearEstadoRejillaFlotante();
  const html = renderRejillaFlotante(estado, { hoja: "detalle", rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML });
  assert.ok(html.includes(`role="dialog"`), "es un diálogo");
  assert.ok(html.includes(`aria-modal="true"`), "es modal");
  assert.ok(html.includes(`aria-label="Tabla editable"`), "lleva su título accesible");
  assert.ok(html.includes("Tabla editable"), "la cabecera nombra la tabla");
  assert.ok(html.includes(`data-th-rejilla-flotante-hoja="detalle"`), "ofrece la hoja Detalle");
  assert.ok(html.includes(`data-th-rejilla-flotante-hoja="registro"`), "ofrece la hoja Registro");
  assert.ok(html.includes(`aria-selected="true"`), "marca la hoja activa");
  assert.ok(html.includes(REJILLA_HTML), "la rejilla va dentro de la ventana");
  assert.ok(html.includes(NORA_HTML), "el panel de Nora va dentro de la ventana");
  assert.ok(html.includes(`class="th-rejilla-flotante-nora"`), "Nora va en su lateral");
  assert.ok(html.includes("Ocultar Nora"), "el botón ofrece ocultar el lateral abierto");
  assert.ok(html.includes(`data-th-rejilla-flotante-cerrar`), "lleva botón de cierre");
});

test("render: la hoja Registro queda marcada cuando es la activa", () => {
  const estado = crearEstadoRejillaFlotante();
  const html = renderRejillaFlotante(estado, { hoja: "registro", rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML });
  assert.ok(html.includes(`data-th-rejilla-flotante-hoja="registro" aria-selected="true"`), "Registro queda seleccionada");
  assert.ok(html.includes(`data-th-rejilla-flotante-hoja="detalle" aria-selected="false"`), "Detalle queda sin seleccionar");
});

test("render: con el lateral oculto no hay aside de Nora y el botón ofrece mostrarlo", () => {
  const estado = crearEstadoRejillaFlotante();
  cambiarNoraRejillaFlotante(estado);
  const html = renderRejillaFlotante(estado, { hoja: "detalle", rejillaHtml: REJILLA_HTML, noraHtml: NORA_HTML });
  assert.ok(!html.includes(`class="th-rejilla-flotante-nora"`), "sin lateral no hay aside de Nora");
  assert.ok(!html.includes(NORA_HTML), "sin lateral el panel no se dibuja");
  assert.ok(html.includes("Mostrar Nora"), "el botón ofrece mostrar el lateral");
  assert.ok(html.includes(REJILLA_HTML), "la rejilla sigue dentro");
});

test("render: sin panel de Nora la ventana se dibuja solo con la hoja", () => {
  const estado = crearEstadoRejillaFlotante();
  const html = renderRejillaFlotante(estado, { hoja: "detalle", rejillaHtml: REJILLA_HTML, noraHtml: "" });
  assert.ok(html.includes(REJILLA_HTML), "la rejilla va dentro");
  assert.ok(!html.includes(`class="th-rejilla-flotante-nora"`), "sin panel no hay lateral");
});

// ---------- Integración F2 con el workspace ----------
//
// La ventana se abre desde el Creador con el botón "Abrir tabla" y
// acoge la rejilla de la hoja activa y el panel de Nora. El patrón
// de host falso es el mismo que el del test de la ventana de Excel
// (Fase 4, Paso 11).

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

function cargaDelFixture(modelo) {
  return { estado: "lista", procesados: ESPERADO.complementos, total: ESPERADO.complementos, modelo, errores: [], error: "" };
}

function conRfc() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  return {
    usuario: "Manuel",
    clientId: "AAA010101AAA",
    profiles: [{ id: "AAA010101AAA", name: "Empresa ejemplo", rfc: "AAA010101AAA" }],
  };
}

function conSesion() {
  const ctx = conRfc();
  const sesion = crearSesionPagos("Cobranza enero");
  assert.equal(sesion.ok, true);
  return ctx;
}

async function conCarga() {
  const ctx = conSesion();
  const modelo = await cargarZipPagos(new File([ZIP_BYTES], "pagos-demo.zip", { type: "application/zip" }), {});
  assert.ok(modelo, "la carga del fixture funciona");
  return ctx;
}

function hostFalso() {
  const listeners = {};
  return {
    listeners,
    querySelector: () => null,
    addEventListener: (type, handler) => {
      (listeners[type] ||= []).push(handler);
    },
    removeEventListener: () => {},
  };
}

function conElemento(fn) {
  const ElementPrevio = globalThis.Element;
  globalThis.Element = class Element {};
  try {
    return fn();
  } finally {
    if (ElementPrevio === undefined) delete globalThis.Element;
    else globalThis.Element = ElementPrevio;
  }
}

function objetivoConAtributo(atributo, valor, deshabilitado = false) {
  const boton = {
    disabled: deshabilitado,
    getAttribute: (nombre) => (nombre === atributo ? valor : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === `[${atributo}]` ? boton : null;
    }
  }
  return new Objetivo();
}

function objetivoEditor() {
  class Editor extends globalThis.Element {
    matches(sel) {
      return sel === "[data-th-rejilla-editor]";
    }
    closest() {
      return null;
    }
  }
  return new Editor();
}

function pulsar(host, evento) {
  host.listeners.click[0](evento);
}

test("integracion: el botón Abrir tabla aparece habilitado en Detalle y en Registro con carga, y la rejilla no va en las pestañas", async () => {
  const modelo = await modeloDelFixture();
  const carga = cargaDelFixture(modelo);
  for (const pestana of ["detalle", "registro"]) {
    const html = renderContenidoPestanaPagos({ pestana, breadcrumb: breadcrumbCompleto(), carga });
    assert.ok(html.includes("data-th-rejilla-flotante-abrir"), `el botón aparece en ${pestana}`);
    assert.ok(!html.includes("data-th-rejilla-flotante-abrir disabled"), `el botón está habilitado en ${pestana}`);
    assert.ok(!html.includes("data-th-rejilla-bloque"), `la rejilla no va incrustada en ${pestana}`);
  }
});

test("integracion: el clic en Abrir tabla abre la ventana y repinta una vez; rejilla y Nora van una sola vez", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; }, getContext: () => ctx });
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
    });
    assert.equal(tablasHibridoState.pagosRejillaFlotante?.abierto, true, "el botón abre la ventana");
    assert.equal(avisos, 1, "abrir repinta una vez");
    const html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes(`class="th-rejilla-flotante"`), "el workspace dibuja la ventana abierta");
    assert.equal((html.match(/data-th-rejilla-bloque/g) || []).length, 1, "la rejilla se dibuja una sola vez");
    assert.equal((html.match(/data-th-nora-form/g) || []).length, 1, "el panel de Nora se dibuja una sola vez");
    assert.ok(html.includes("data-th-pagos-detalle"), "la ventana muestra la rejilla de Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: la pestaña de hoja de la ventana cambia pagosPestana y dibuja la rejilla de esa hoja", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    bindTablasHibridoWorkspace(host, { onUpdate: () => {}, getContext: () => ctx });
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-hoja", "registro") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "registro", "la ventana cambia a Registro");
    const html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes("data-th-pagos-registro"), "la ventana muestra la rejilla de Registro");
    assert.ok(!html.includes("data-th-pagos-detalle"), "Detalle ya no se dibuja");
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-hoja", "detalle") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "la ventana vuelve a Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: el botón de Nora oculta y muestra el lateral dentro de la ventana", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    bindTablasHibridoWorkspace(host, { onUpdate: () => {}, getContext: () => ctx });
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
    });
    assert.equal(tablasHibridoState.pagosRejillaFlotante.noraAbierta, true, "el lateral nace abierto");
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-nora", "") });
    });
    assert.equal(tablasHibridoState.pagosRejillaFlotante.noraAbierta, false, "el botón oculta el lateral");
    let html = renderTablasHibridoWorkspace(ctx);
    assert.ok(!html.includes(`class="th-rejilla-flotante-nora"`), "sin lateral no hay aside de Nora");
    assert.ok(!html.includes("data-th-nora-form"), "sin lateral el panel no se dibuja");
    assert.ok(html.includes("data-th-rejilla-bloque"), "la rejilla sigue dentro");
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-nora", "") });
    });
    assert.equal(tablasHibridoState.pagosRejillaFlotante.noraAbierta, true, "el botón vuelve a mostrarlo");
    html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes("data-th-nora-form"), "el panel vuelve a dibujarse");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: Esc cierra la ventana; con una edición abierta el primer Esc no cierra", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    bindTablasHibridoWorkspace(host, { onUpdate: () => {}, getContext: () => ctx });
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
    });
    renderTablasHibridoWorkspace(ctx);
    assert.equal(iniciarEdicion(tablasHibridoState.pagosRejilla, 0, 4), true, "se abre una edición en E2");
    host.listeners.keydown[0]({ key: "Escape" });
    assert.equal(tablasHibridoState.pagosRejillaFlotante?.abierto, true, "con la edición abierta Esc no cierra la ventana");
    assert.ok(tablasHibridoState.pagosRejilla.edicion, "la edición sigue abierta");
    conElemento(() => {
      host.listeners.keydown[1]({ key: "Escape", target: objetivoEditor(), preventDefault: () => {} });
    });
    assert.equal(tablasHibridoState.pagosRejilla.edicion, null, "el Esc de la rejilla cancela la edición");
    host.listeners.keydown[0]({ key: "Escape" });
    assert.equal(tablasHibridoState.pagosRejillaFlotante?.abierto, false, "el siguiente Esc cierra la ventana");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: cambiar de RFC o de sesión cierra la ventana", async () => {
  const ctx = await conCarga();
  try {
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    assert.equal(cambiarSesionPagos("sesion-1"), false, "la sesión ya era la activa");
    assert.ok(tablasHibridoState.pagosRejillaFlotante, "sin cambio de sesión la ventana sigue");
    crearSesionPagos("Cobranza febrero");
    assert.equal(tablasHibridoState.pagosRejillaFlotante, null, "crear una sesión nueva cierra la ventana");
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    cambiarRfcPagos("BBB010101BBB");
    assert.equal(tablasHibridoState.pagosRejillaFlotante, null, "cambiar de RFC cierra la ventana");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: la tarjeta de selección solo se ve con la ventana abierta", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    bindTablasHibridoWorkspace(host, { onUpdate: () => {}, getContext: () => ctx });
    const cerrada = renderTablasHibridoWorkspace(ctx);
    assert.ok(!cerrada.includes("Selección actual"), "con la ventana cerrada no hay selección viva");
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
    });
    const abierta = renderTablasHibridoWorkspace(ctx);
    assert.ok(abierta.includes("Selección actual"), "con la ventana abierta la tarjeta muestra la selección");
    assert.ok(abierta.includes("Selección actual · Detalle"), "la tarjeta nombra la hoja activa");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: la ventana de Excel sigue abriendo y cerrando sola, y convive con la rejilla", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    bindTablasHibridoWorkspace(host, { onUpdate: () => {}, getContext: () => ctx });
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-pagos-excel-abrir", "") });
    });
    assert.equal(tablasHibridoState.pagosExcelModal?.abierto, true, "la ventana de Excel sigue abriendo");
    assert.equal(tablasHibridoState.pagosRejillaFlotante, null, "abrir Excel no abre la rejilla");
    let html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes("data-th-pagos-excel-modal"), "el workspace dibuja la ventana de Excel");
    assert.ok(!html.includes(`class="th-rejilla-flotante"`), "la rejilla no se dibuja con Excel abierto");
    host.listeners.keydown[0]({ key: "Escape" });
    assert.equal(tablasHibridoState.pagosExcelModal?.abierto, false, "Esc cierra la ventana de Excel");
    conElemento(() => {
      pulsar(host, { target: objetivoConAtributo("data-th-rejilla-flotante-abrir", "") });
    });
    assert.equal(tablasHibridoState.pagosRejillaFlotante?.abierto, true, "la rejilla abre después de cerrar Excel");
    html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes(`class="th-rejilla-flotante"`), "el workspace dibuja la ventana de la rejilla");
    assert.ok(!html.includes("data-th-pagos-excel-modal"), "la ventana de Excel no se dibuja con la rejilla abierta");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
