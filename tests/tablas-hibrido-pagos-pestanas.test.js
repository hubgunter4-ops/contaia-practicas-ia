// Fase 2, Paso 6 — Pestañas Detalle y Registro (Resumen y Catálogo
// llegan después).
//
// El área de Pagos muestra siempre las seis pestañas, en el orden
// del spec §8 (Resumen, Detalle, Registro, Catálogo) más Libro diario
// (Reparación G, Problema 3) y Creados (C1: los artefactos que crea
// Nora). Fase 4, Paso 4 activa Resumen y Fase 5, Paso 3 activa
// Catálogo: las seis están activas, ninguna lleva motivo de llegada. La pestaña activa vive en `pagosPestana`. Con la jerarquía incompleta, la
// pestaña queda vacía con el motivo del breadcrumb (ya calculado,
// sin recalcularlo); sin carga, vacía con su motivo; con carga,
// Detalle muestra su tabla (Fase 2, Paso 7), Registro muestra la
// suya (Fase 2, Paso 9) y Resumen muestra su tablero (Fase 4,
// Paso 4). La excepción es Catálogo (Fase 5, Paso 3): no se filtra
// por usuario, RFC ni sesión y se muestra siempre, con y sin carga.
// Nunca se inventan filas.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos salvo el ZIP del fixture del Paso 11, y los números
// esperados se leen de su hoja tests/fixtures/pagos-demo.esperado.json:
// este test no escribe ninguna cifra del video como valor esperado.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarPestanaPagos,
  cargarZipPagos,
  contenidoRejillaVentanaPagos,
  crearSesionPagos,
  renderContenidoPestanaPagos,
  renderPestanasPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { crearEstadoRejillaFlotante } from "../src/tablas-hibrido/pagos/views/rejilla-flotante.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

const RFC_A = "AAA010101AAA";
// El id del perfil es el clientId del RFC: así `deriveTablasHibrido`
// lo encuentra como perfil activo y el breadcrumb muestra su RFC.
const PERFIL = {
  id: RFC_A,
  name: "Empresa Ejemplo SA de CV",
  rfc: RFC_A,
  regimen: "601",
};

function conRfc(rfc = RFC_A) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = rfc;
}

function conSesion() {
  conRfc();
  const resultado = crearSesionPagos("Cobranza enero");
  assert.equal(resultado.ok, true);
  return resultado.sesion;
}

// Breadcrumb completo: los tres niveles con valores.
function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: RFC_A, sesion: "Cobranza enero" });
}

// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}

test("pestanas: la activa nace en Detalle y las cinco pueden ser la activa", () => {  resetTablasHibridoWorkspace();
  try {
    assert.equal(tablasHibridoState.pagosPestana, "detalle");
    assert.equal(cambiarPestanaPagos("registro"), true);
    assert.equal(tablasHibridoState.pagosPestana, "registro");
    assert.equal(cambiarPestanaPagos("registro"), false, "la misma pestaña no cambia nada");
    // Fase 4, Paso 4 — Resumen ya es una pestaña activa.
    assert.equal(cambiarPestanaPagos("resumen"), true, "Resumen se activa en la Fase 4, Paso 4");
    assert.equal(tablasHibridoState.pagosPestana, "resumen");
    // Fase 5, Paso 3 — Catálogo ya es una pestaña activa.
    assert.equal(cambiarPestanaPagos("catalogo"), true, "Catálogo se activa en la Fase 5, Paso 3");
    assert.equal(tablasHibridoState.pagosPestana, "catalogo");
    // C1 — Creados ya es una pestaña activa.
    assert.equal(cambiarPestanaPagos("creados"), true, "Creados se activa en la C1");
    assert.equal(tablasHibridoState.pagosPestana, "creados");
    assert.equal(cambiarPestanaPagos("excel"), false);
    assert.equal(cambiarPestanaPagos(null), false);
    assert.equal(tablasHibridoState.pagosPestana, "creados");
    assert.equal(cambiarPestanaPagos("detalle"), true);
    assert.equal(tablasHibridoState.pagosPestana, "detalle");
    resetTablasHibridoWorkspace();
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "al restablecer vuelve a Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: las seis se ven, en el orden del spec, con Detalle activa", () => {
  const html = renderPestanasPagos("detalle");
  const orden = ["Resumen", "Detalle", "Registro", "Catálogo", "Libro diario", "Creados"];
  let ultimo = -1;
  for (const etiqueta of orden) {
    const posicion = html.indexOf(`>${etiqueta}`);
    assert.ok(posicion > ultimo, `la pestaña ${etiqueta} está en su sitio, en orden`);
    ultimo = posicion;
  }
  assert.ok(html.includes(`data-th-pagos-pestana="detalle" aria-selected="true"`), "Detalle es la activa");
  assert.ok(html.includes(`data-th-pagos-pestana="registro" aria-selected="false"`), "Registro no es la activa");
  // Fase 4, Paso 4 — Resumen ya no está deshabilitada.
  assert.ok(!html.includes(`data-th-pagos-pestana="resumen" disabled`), "Resumen ya no está deshabilitada");
  assert.ok(!html.includes("Llega en la Fase 4"), "Resumen ya no explica cuándo llega: ya llegó");
  // Fase 5, Paso 3 — Catálogo ya no está deshabilitado.
  assert.ok(!html.includes(`data-th-pagos-pestana="catalogo" disabled`), "Catálogo ya no está deshabilitado");
  assert.ok(!html.includes("Llega en la Fase 5"), "Catálogo ya no explica cuándo llega: ya llegó");
  assert.ok(html.includes(`data-th-pagos-pestanas`), "la barra de pestañas existe");
});

test("pestanas: con Registro activa, Detalle deja de ser la activa", () => {
  const html = renderPestanasPagos("registro");
  assert.ok(html.includes(`data-th-pagos-pestana="registro" aria-selected="true"`), "Registro es la activa");
  assert.ok(html.includes(`data-th-pagos-pestana="detalle" aria-selected="false"`), "Detalle no es la activa");
  assert.ok(!html.includes(`data-th-pagos-pestana="resumen" disabled`), "Resumen ya no está deshabilitada");
  // Fase 5, Paso 3 — Catálogo ya no está deshabilitado.
  assert.ok(!html.includes(`data-th-pagos-pestana="catalogo" disabled`), "Catálogo ya no está deshabilitado");
});

test("pestanas: un valor inválido dibuja Detalle como activa", () => {
  const html = renderPestanasPagos("excel");
  assert.ok(html.includes(`data-th-pagos-pestana="detalle" aria-selected="true"`));
});

test("pestanas: con la jerarquía incompleta, el contenido queda vacío con el motivo del breadcrumb", () => {
  const breadcrumb = breadcrumbPagos({ usuario: "manuel", rfc: RFC_A, sesion: null });
  assert.equal(breadcrumb.motivo, "Falta elegir o crear una sesión");
  const html = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb, carga: null });
  // El motivo es el mismo que calcula breadcrumbPagos: la pestaña lo
  // reutiliza, no lo recalcula.
  assert.ok(html.includes(breadcrumb.motivo), "el contenido muestra el motivo del breadcrumb");
  assert.ok(html.includes(`data-th-pagos-contenido="detalle"`), "el contenido es el de Detalle");
  assert.ok(!html.includes("La tabla Detalle"), "sin jerarquía no hay tabla ni nota de tabla");
  const sinUsuario = breadcrumbPagos({});
  const htmlRegistro = renderContenidoPestanaPagos({ pestana: "registro", breadcrumb: sinUsuario, carga: null });
  assert.ok(htmlRegistro.includes("Falta identificar al usuario"), "el motivo es el del primer nivel que falta");
  assert.ok(htmlRegistro.includes(`data-th-pagos-contenido="registro"`));
});

test("pestanas: con la jerarquía completa y sin carga, el contenido queda vacío con su motivo", () => {
  const breadcrumb = breadcrumbCompleto();
  assert.equal(breadcrumb.completo, true);
  const detalle = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb, carga: { estado: "vacia", modelo: null } });
  assert.ok(detalle.includes("Sin carga todavía"), "Detalle queda vacía sin carga");
  assert.ok(detalle.includes("documentos relacionados"), "el motivo dice qué se vería en Detalle");
  const registro = renderContenidoPestanaPagos({ pestana: "registro", breadcrumb, carga: { estado: "vacia", modelo: null } });
  assert.ok(registro.includes("Sin carga todavía"), "Registro queda vacío sin carga");
  assert.ok(registro.includes("operaciones de pago"), "el motivo dice qué se vería en Registro");
  const procesando = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb, carga: { estado: "procesando", modelo: null } });
  assert.ok(procesando.includes("Sin carga todavía"), "procesando aún no hay carga que mostrar");
});

test("pestanas: con carga, Detalle muestra su tabla y Registro muestra la suya, sin inventar filas", async () => {
  conSesion();
  try {
    const extraidos = await extractXmlEntries(ZIP_BYTES);
    const lote = parsePagosLote(extraidos.files);
    const modelo = buildPagosModel(lote);
    assert.equal(modelo.documentos.length, 10);
    const carga = { estado: "lista", modelo };
    const detalle = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga });
    // Fase 2, Paso 7 — Detalle ya no dice cuándo llega su tabla:
    // la muestra, con sus 10 filas.
    assert.ok(detalle.includes(`data-th-pagos-detalle`), "con carga, Detalle muestra su tabla");
    assert.ok(!detalle.includes("La tabla Detalle se construye en el Paso 7."), "Detalle ya no dice cuándo llega su tabla");
    assert.ok(!detalle.includes("7703"), "el contenido no inventa cifras del fixture");
    const registro = contenidoConVentana({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga });
    // Fase 2, Paso 9 — Registro ya no dice cuándo llega su tabla:
    // la muestra, con sus 11 filas.
    assert.ok(registro.includes(`data-th-pagos-registro`), "con carga, Registro muestra su tabla");
    assert.ok(!registro.includes("La tabla Registro se construye en el Paso 9."), "Registro ya no dice cuándo llega su tabla");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: el render muestra las seis pestañas y el contenido vacío con el motivo del breadcrumb", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({});
    for (const clave of ["resumen", "detalle", "registro", "catalogo", "libro", "creados"]) {
      assert.ok(html.includes(`data-th-pagos-pestana="${clave}"`), `la pestaña ${clave} se ve`);
    }
    assert.ok(!html.includes("Llega en la Fase 4"), "Resumen ya no explica cuándo llega");
    assert.ok(!html.includes("Llega en la Fase 5"), "Catálogo ya no explica cuándo llega: ya llegó");
    assert.ok(html.includes("Falta identificar al usuario"), "sin jerarquía el contenido muestra el motivo");
    assert.ok(html.includes(`data-th-pagos-pestana="detalle" aria-selected="true"`), "Detalle es la activa por defecto");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: con jerarquía completa y sin carga, el render muestra Detalle vacía con su motivo", () => {
  conSesion();
  try {
    const html = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    assert.ok(html.includes("Usuario: manuel"), "el breadcrumb muestra el usuario");
    assert.ok(html.includes(`RFC: ${RFC_A}`), "el breadcrumb muestra el RFC");
    assert.ok(html.includes("Sesión: Cobranza enero"), "el breadcrumb muestra la sesión");
    assert.ok(html.includes("Sin carga todavía"), "sin carga la pestaña queda vacía con su motivo");
    assert.ok(html.includes(`data-th-pagos-contenido="detalle"`), "el contenido es el de Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: con carga del fixture, el render muestra la tabla de Detalle", async () => {
  conSesion();
  try {
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo);
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    // F2 — El render del workspace solo dibuja la tabla cuando la
    // ventana flotante está abierta: se abre antes de pintar.
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    const html = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    // Fase 2, Paso 7 — con carga, Detalle muestra su tabla (10 filas
    // del fixture), no la nota de cuándo llega.
    assert.ok(html.includes(`data-th-pagos-detalle`), "con carga, Detalle muestra su tabla");
    assert.ok(!html.includes("La tabla Detalle se construye en el Paso 7."), "Detalle ya no dice cuándo llega su tabla");
    assert.ok(html.includes("15 archivo(s) procesados"), "el reporte de parseo sigue ahí");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// El bind se prueba con un host falso mínimo: registra los listeners
// y dispara el click con un objetivo falso. Node no tiene Element,
// así que el test lo define de forma temporal y lo restaura.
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

function objetivoPestana(clave, deshabilitada = false) {
  const boton = {
    disabled: deshabilitada,
    getAttribute: (nombre) => (nombre === "data-th-pagos-pestana" ? clave : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === "[data-th-pagos-pestana]" ? boton : null;
    }
  }
  return new Objetivo();
}

test("pestanas: el clic en Registro cambia la pestaña activa y repinta una vez", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoPestana("registro") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "registro");
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: el clic en Resumen cambia la pestaña activa y repinta una vez", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoPestana("resumen") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "resumen");
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: el clic en Catálogo cambia la pestaña activa y repinta una vez", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoPestana("catalogo") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "catalogo");
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("pestanas: el clic en una pestaña deshabilitada no cambia nada ni repinta", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoPestana("catalogo", true) });
    });
    assert.equal(tablasHibridoState.pagosPestana, "detalle");
    assert.equal(avisos, 0, "el clic en una pestaña deshabilitada se ignora");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
