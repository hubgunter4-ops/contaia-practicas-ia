// F1 — Ventana flotante con la tabla editable (rejilla Genspark) y
// el lateral de Nora.
//
// Módulo puro (`src/tablas-hibrido/pagos/views/rejilla-flotante.js`):
// estado, botón "Abrir tabla" y render del diálogo. La rejilla y el
// panel de Nora llegan ya renderizados; el módulo solo los compone
// (Nora a la izquierda, hoja a la derecha, como el prototipo).

import test from "node:test";
import assert from "node:assert/strict";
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
