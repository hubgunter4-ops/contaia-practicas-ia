// Fase 2, Paso 11 — Restablecer con confirmación y retorno.
//
// El botón Restablecer de Pagos descarta la carga y el borrador de
// la sesión activa (solo de esa sesión) y deja la sesión vacía y
// lista para otra carga. Descartar nunca es un clic sin retorno: el
// botón primero pide confirmación explicando qué se descarta, y
// antes de descartar guarda una copia recuperable del estado
// descartado dentro de la misma sesión, recuperable desde el propio
// aviso durante la sesión de trabajo. En esta fase no hay un
// borrador persistente de Pagos (llega en la Fase 3,
// pagos_borradores) y el lote vive en el estado de la página (spec
// §14): el estado descartado es la carga (pagosCarga) y la vista
// asociada (pestaña, filtro y salto). El alcance es exactamente una
// sesión: la copia se consume al recuperarla y se limpia al cargar
// un ZIP nuevo o al cambiar de RFC o de sesión.
//
// Los datos de prueba se construyen aquí mismo: el ZIP del fixture
// del Paso 11 con su hoja de números esperados
// tests/fixtures/pagos-demo.esperado.json. Este test no escribe
// ninguna cifra del video como valor esperado en el código de
// producción: los conteos esperados se leen de la hoja o del modelo
// construido desde el fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarFiltroDetallePagos,
  cambiarPestanaPagos,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cancelarRestablecerPagos,
  cargarZipPagos,
  confirmarRestablecerPagos,
  contenidoRejillaVentanaPagos,
  crearSesionPagos,
  estadoBotonRestablecerPagos,
  estadoBotonSubidaPagos,
  pedirRestablecerPagos,
  recuperarCopiaPagos,
  renderContenidoPestanaPagos,
  renderRestablecerPagos,
  resetTablasHibridoWorkspace,
  saltarADetallePagos,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

// Carga vacía: el estado inicial de pagosCarga tras un restablecimiento.
function cargaVacia() {
  return { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
}

// Breadcrumb completo: los tres niveles con valores.
function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

function filasTbody(html) {
  const cuerpo = html.split("<tbody>")[1].split("</tbody>")[0];
  return (cuerpo.match(/<tr/g) || []).length;
}

// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}

// Carga el fixture en una sesión activa (sin pasar por el selector:
// el test pone la sesión directamente, como el test del salto).
async function cargarFixture() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosSesion = { id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
  const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
  assert.ok(modelo, "el fixture carga");
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  return modelo;
}

test("restablecer: sin confirmación no se borra nada", async () => {
  // El error que se evita (P1-1): una acción destructiva en un clic,
  // sin confirmación. Confirmar o cancelar sin haber pedido la
  // confirmación no cambia nada.
  const modelo = await cargarFixture();
  try {
    assert.equal(confirmarRestablecerPagos(), false, "confirmar sin pedir no borra nada");
    assert.equal(cancelarRestablecerPagos(), false, "cancelar sin pedir no cambia nada");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "la carga sigue lista");
    assert.equal(tablasHibridoState.pagosCarga.modelo, modelo, "el modelo sigue siendo el cargado");
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "no hay copia sin confirmar");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "no hay confirmación pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: pedir confirmación muestra el aviso y todavía no borra", async () => {
  await cargarFixture();
  try {
    assert.equal(pedirRestablecerPagos(), true, "pedir la confirmación cambia algo");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, true, "la confirmación queda pendiente");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "pedir no borra: la carga sigue lista");
    assert.equal(pedirRestablecerPagos(), false, "pedir dos veces no cambia nada");
    const html = renderRestablecerPagos({
      carga: tablasHibridoState.pagosCarga,
      pendiente: tablasHibridoState.pagosRestablecerPendiente,
      copia: tablasHibridoState.pagosRestablecerCopia,
    });
    assert.ok(html.includes("data-th-pagos-restablecer-confirmacion"), "el aviso de confirmación se dibuja");
    assert.ok(html.includes("¿Restablecer la sesión?"), "el aviso pregunta antes de borrar");
    assert.ok(html.includes("Se descarta la carga y el borrador de la sesión activa"), "el aviso explica qué se descarta");
    assert.ok(html.includes("solo de esta sesión"), "el aviso explica el alcance");
    assert.ok(html.includes("copia recuperable"), "el aviso dice que antes se guarda una copia");
    assert.ok(html.includes("data-th-pagos-restablecer-confirmar"), "el aviso trae el botón de confirmar");
    assert.ok(html.includes("Confirmar restablecimiento"), "el botón de confirmar dice qué hace");
    assert.ok(html.includes("data-th-pagos-restablecer-cancelar"), "el aviso trae el botón de cancelar");
    assert.ok(html.includes("Cancelar"), "el botón de cancelar dice qué hace");
    assert.ok(html.includes("data-th-pagos-restablecer disabled"), "mientras se confirma, el botón Restablecer queda deshabilitado");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: confirmar deja la sesión vacía y lista para otra carga", async () => {
  await cargarFixture();
  try {
    cambiarPestanaPagos("registro");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true, "confirmar con la confirmación pendiente restablece");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "tras confirmar ya no hay confirmación pendiente");
    assert.deepEqual(tablasHibridoState.pagosCarga, cargaVacia(), "la carga queda vacía");
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "la pestaña vuelve a Detalle");
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "todas", "el filtro vuelve a Todas");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "el salto se limpia con la carga");
    assert.ok(tablasHibridoState.pagosSesion, "la sesión sigue activa: queda vacía, no se borra");
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza enero");
    // La sesión queda lista para otra carga: el botón de subida
    // sigue habilitado con la sesión activa.
    assert.equal(
      estadoBotonSubidaPagos({ sesionActiva: tablasHibridoState.pagosSesion }).habilitado,
      true,
      "con la sesión activa, el botón de subida sigue habilitado",
    );
    const contenido = renderContenidoPestanaPagos({
      pestana: tablasHibridoState.pagosPestana,
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
    });
    assert.ok(contenido.includes("Sin carga todavía"), "la pestaña queda vacía con su motivo");
    assert.ok(!contenido.includes("data-th-pagos-detalle"), "tras restablecer no hay tabla de Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: la copia recuperable restaura la carga y la vista", async () => {
  const modelo = await cargarFixture();
  try {
    // Primera vuelta: la copia guarda la carga, la pestaña y el
    // filtro. La pestaña Registro no tiene filtro, así que el filtro
    // se pone en Detalle antes de cambiar a Registro.
    assert.equal(cambiarFiltroDetallePagos("liquidadas"), true);
    assert.equal(cambiarPestanaPagos("registro"), true);
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.ok(tablasHibridoState.pagosRestablecerCopia, "al confirmar queda una copia guardada");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null, "la carga se descartó");
    assert.equal(recuperarCopiaPagos(), true, "recuperar la copia cambia algo");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "la carga vuelve a estar lista");
    assert.equal(tablasHibridoState.pagosCarga.modelo, modelo, "la copia restaura el mismo modelo");
    assert.equal(tablasHibridoState.pagosPestana, "registro", "la copia restaura la pestaña");
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "liquidadas", "la copia restaura el filtro");
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "la copia se consume al recuperarla");
    assert.equal(recuperarCopiaPagos(), false, "sin copia no hay nada que recuperar");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "recuperar sin copia no toca la carga");
    // Segunda vuelta: la copia también guarda el salto de Registro
    // a Detalle, que apunta a los ids del modelo descartado.
    const operacionDoble = modelo.operaciones.find((op) => op.documentos.length === 2);
    assert.ok(operacionDoble, "el fixture tiene una operación que paga dos facturas");
    assert.equal(saltarADetallePagos(operacionDoble.id), true);
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "el salto cambia la pestaña a Detalle");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "al confirmar el salto se limpia");
    assert.equal(recuperarCopiaPagos(), true);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, operacionDoble.id, "la copia restaura el salto");
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "la copia restaura la pestaña del salto");
    const html = contenidoConVentana({
      pestana: tablasHibridoState.pagosPestana,
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
      filtro: tablasHibridoState.pagosFiltroDetalle,
      operacion: tablasHibridoState.pagosOperacionDetalle,
    });
    assert.equal(filasTbody(html), 2, "tras recuperar, Detalle vuelve a mostrar las dos facturas del salto");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: cancelar vuelve sin borrar", async () => {
  await cargarFixture();
  try {
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(cancelarRestablecerPagos(), true, "cancelar con la confirmación pendiente cambia algo");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "tras cancelar ya no hay confirmación pendiente");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "cancelar no borra la carga");
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "cancelar no guarda copia");
    const html = renderRestablecerPagos({
      carga: tablasHibridoState.pagosCarga,
      pendiente: tablasHibridoState.pagosRestablecerPendiente,
      copia: tablasHibridoState.pagosRestablecerCopia,
    });
    assert.ok(!html.includes("data-th-pagos-restablecer-confirmacion"), "tras cancelar el aviso ya no se dibuja");
    assert.ok(!html.includes("data-th-pagos-restablecer disabled"), "tras cancelar el botón vuelve a estar habilitado");
    assert.equal(cancelarRestablecerPagos(), false, "cancelar dos veces no cambia nada");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: sin carga el botón está deshabilitado con su motivo", () => {
  resetTablasHibridoWorkspace();
  try {
    const boton = estadoBotonRestablecerPagos({ carga: tablasHibridoState.pagosCarga });
    assert.equal(boton.habilitado, false, "sin carga no hay nada que descartar");
    assert.equal(boton.motivo, "Sin carga en esta sesión.");
    assert.equal(pedirRestablecerPagos(), false, "pedir sin carga no cambia nada");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false);
    const html = renderRestablecerPagos({ carga: tablasHibridoState.pagosCarga, pendiente: false, copia: null });
    assert.ok(html.includes("data-th-pagos-restablecer disabled"), "el botón se ve deshabilitado, nunca oculto");
    assert.ok(html.includes("Sin carga en esta sesión."), "el motivo se ve junto al botón");
    assert.ok(!html.includes("data-th-pagos-restablecer-confirmacion"), "sin carga no hay aviso de confirmación");
    assert.ok(!html.includes("data-th-pagos-restablecer-aviso"), "sin copia no hay aviso de recuperación");
    assert.deepEqual(estadoBotonRestablecerPagos({}), { habilitado: false, motivo: "Sin carga en esta sesión." }, "sin carga, la vacía es el estado por defecto");
    assert.deepEqual(estadoBotonRestablecerPagos({ carga: null }), { habilitado: false, motivo: "Sin carga en esta sesión." });
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: durante el procesado el botón está deshabilitado", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosCarga = { estado: "procesando", procesados: 1, total: 15, modelo: null, errores: [], error: "" };
    const boton = estadoBotonRestablecerPagos({ carga: tablasHibridoState.pagosCarga });
    assert.equal(boton.habilitado, false, "restablecer en mitad de una carga dejaría el resultado sin estado al que volver");
    assert.equal(boton.motivo, "Hay una carga en curso.");
    assert.equal(pedirRestablecerPagos(), false, "pedir durante el procesado no cambia nada");
    const html = renderRestablecerPagos({ carga: tablasHibridoState.pagosCarga, pendiente: false, copia: null });
    assert.ok(html.includes("data-th-pagos-restablecer disabled"));
    assert.ok(html.includes("Hay una carga en curso."));
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: con un error de carga también se puede restablecer", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesion = { id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
    tablasHibridoState.pagosCarga = { estado: "error", procesados: 0, total: 0, modelo: null, errores: [], error: "No se pudo procesar el ZIP." };
    assert.equal(estadoBotonRestablecerPagos({ carga: tablasHibridoState.pagosCarga }).habilitado, true, "un error de carga también es algo que descartar");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.deepEqual(tablasHibridoState.pagosCarga, cargaVacia(), "el error se limpia con el resto de la carga");
    assert.equal(recuperarCopiaPagos(), true, "la copia del error también se recupera");
    assert.equal(tablasHibridoState.pagosCarga.estado, "error");
    assert.equal(tablasHibridoState.pagosCarga.error, "No se pudo procesar el ZIP.");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: el alcance es exactamente una sesión", async () => {
  // Dos sesiones del mismo RFC y un cambio de RFC: la copia y la
  // confirmación pertenecen a la sesión en la que se restableció.
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "AAA010101AAA";
    assert.equal(crearSesionPagos("Cobranza enero").ok, true);
    assert.equal(crearSesionPagos("Cobranza febrero").ok, true);
    assert.equal(cambiarSesionPagos("sesion-1"), true);
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo, "el fixture carga en enero");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.ok(tablasHibridoState.pagosRestablecerCopia, "en enero queda una copia guardada");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "enero queda vacía");
    // Cambiar de sesión limpia la copia: febrero no puede recuperar
    // la carga de enero, y al volver a enero tampoco.
    assert.equal(cambiarSesionPagos("sesion-2"), true);
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "al cambiar de sesión no hay copia");
    assert.equal(recuperarCopiaPagos(), false, "febrero no recupera la carga de enero");
    assert.equal(cambiarSesionPagos("sesion-1"), true);
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "al volver a enero sigue sin haber copia");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "enero sigue vacía");
    // Cambiar de RFC también limpia la copia.
    const modelo2 = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo2, "el fixture carga de nuevo en enero");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.ok(tablasHibridoState.pagosRestablecerCopia, "tras restablecer hay copia");
    assert.equal(cambiarRfcPagos("BBB010101BBB"), true);
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "al cambiar de RFC no hay copia");
    assert.equal(recuperarCopiaPagos(), false, "el RFC nuevo no recupera la carga del anterior");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: una carga nueva limpia la copia y la confirmación", async () => {
  await cargarFixture();
  try {
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.ok(tablasHibridoState.pagosRestablecerCopia, "tras confirmar hay copia");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    // Una carga nueva reemplaza el modelo: recuperar la copia
    // vieja reemplazaría la carga nueva por la vieja.
    const modeloNuevo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modeloNuevo, "la carga nueva deja su modelo");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "la carga nueva limpia la copia");
    assert.equal(recuperarCopiaPagos(), false, "tras la carga nueva no hay copia que recuperar");
    // La confirmación pendiente también se limpia al cargar.
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, true);
    const modeloOtraVez = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modeloOtraVez, "otra carga nueva deja su modelo");
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "la carga nueva limpia la confirmación pendiente");
    assert.equal(confirmarRestablecerPagos(), false, "confirmar tras la carga nueva no borra nada");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "la carga nueva sigue lista");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: el resto del Creador no se toca", async () => {
  await cargarFixture();
  try {
    // El resto del Creador (plantilla, columnas, periodo, RFC
    // activo, sesiones creadas) no es de Pagos y el Restablecer no
    // lo toca: solo la carga y la vista de Pagos de la sesión activa.
    tablasHibridoState.template = "polizas";
    tablasHibridoState.columns = ["fecha", "emisor"];
    tablasHibridoState.period = "2026-01";
    tablasHibridoState.clientId = "AAA010101AAA";
    const sesion = tablasHibridoState.pagosSesion;
    const sesionesAntes = tablasHibridoState.pagosSesiones;
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    assert.equal(tablasHibridoState.template, "polizas", "la plantilla no cambia");
    assert.deepEqual(tablasHibridoState.columns, ["fecha", "emisor"], "las columnas no cambian");
    assert.equal(tablasHibridoState.period, "2026-01", "el periodo no cambia");
    assert.equal(tablasHibridoState.clientId, "AAA010101AAA", "el RFC activo no cambia");
    assert.equal(tablasHibridoState.pagosSesion, sesion, "la sesión activa no cambia");
    assert.equal(tablasHibridoState.pagosSesiones, sesionesAntes, "las sesiones creadas no cambian");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: verificación inmediata del plan, de principio a fin", async () => {
  // Manual del plan, automatizada: cargar el fixture, restablecer,
  // confirmar que la sesión queda vacía, y recuperar la copia desde
  // el aviso.
  const modelo = await cargarFixture();
  try {
    const conCarga = contenidoConVentana({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
    });
    assert.equal(filasTbody(conCarga), 10, "con carga, Detalle muestra sus 10 filas");
    assert.equal(pedirRestablecerPagos(), true);
    assert.equal(confirmarRestablecerPagos(), true);
    const vacia = renderContenidoPestanaPagos({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
    });
    assert.ok(vacia.includes("Sin carga todavía"), "tras restablecer, la sesión queda vacía");
    assert.ok(!vacia.includes("data-th-pagos-detalle"), "tras restablecer no hay tabla");
    const aviso = renderRestablecerPagos({
      carga: tablasHibridoState.pagosCarga,
      pendiente: tablasHibridoState.pagosRestablecerPendiente,
      copia: tablasHibridoState.pagosRestablecerCopia,
    });
    assert.ok(aviso.includes("data-th-pagos-restablecer-aviso"), "tras restablecer se ve el aviso con la copia");
    assert.ok(aviso.includes("Sesión restablecida."), "el aviso dice qué pasó");
    assert.ok(aviso.includes("data-th-pagos-recuperar"), "el aviso trae el botón de recuperar");
    assert.ok(aviso.includes("Recuperar la carga descartada"), "el botón dice qué recupera");
    assert.equal(recuperarCopiaPagos(), true, "recuperar la copia desde el aviso restaura la carga");
    const recuperada = contenidoConVentana({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: tablasHibridoState.pagosCarga,
    });
    assert.equal(filasTbody(recuperada), 10, "tras recuperar, Detalle vuelve a mostrar sus 10 filas");
    assert.equal(tablasHibridoState.pagosCarga.modelo, modelo, "la carga recuperada es la misma del fixture");
    const sinAviso = renderRestablecerPagos({
      carga: tablasHibridoState.pagosCarga,
      pendiente: tablasHibridoState.pagosRestablecerPendiente,
      copia: tablasHibridoState.pagosRestablecerCopia,
    });
    assert.ok(!sinAviso.includes("data-th-pagos-restablecer-aviso"), "tras recuperar el aviso ya no se dibuja");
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

function objetivoPara(selector, { disabled = false } = {}) {
  const boton = { disabled, getAttribute: () => null };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === selector ? boton : null;
    }
  }
  return new Objetivo();
}

function clic(host, objetivo) {
  host.listeners.click[0]({ target: objetivo });
}

test("restablecer: el clic pide confirmación, confirma, cancela y recupera; sin cambio no repinta", async () => {
  await cargarFixture();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer]"));
    });
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, true, "el clic en Restablecer pide la confirmación");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "pedir la confirmación no borra");
    assert.equal(avisos, 1, "pedir la confirmación repinta una vez");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer]"));
    });
    assert.equal(avisos, 1, "pedir dos veces no repinta");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer-cancelar]"));
    });
    assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "el clic en Cancelar vuelve sin borrar");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "cancelar no borra la carga");
    assert.equal(avisos, 2, "cancelar repinta una vez");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer-confirmar]"));
    });
    assert.equal(avisos, 2, "confirmar sin confirmación pendiente no repinta ni borra");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer]"));
    });
    assert.equal(avisos, 3, "pedir la confirmación de nuevo repinta una vez");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer-confirmar]"));
    });
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "el clic en Confirmar restablece");
    assert.ok(tablasHibridoState.pagosRestablecerCopia, "al confirmar queda la copia");
    assert.equal(avisos, 4, "confirmar repinta una vez");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-restablecer-confirmar]"));
    });
    assert.equal(avisos, 4, "confirmar dos veces no repinta");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-recuperar]"));
    });
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista", "el clic en Recuperar restaura la carga");
    assert.equal(tablasHibridoState.pagosRestablecerCopia, null, "la copia se consume al recuperarla");
    assert.equal(avisos, 5, "recuperar repinta una vez");
    conElemento(() => {
      clic(host, objetivoPara("[data-th-pagos-recuperar]"));
    });
    assert.equal(avisos, 5, "recuperar sin copia no repinta");
  } finally {
    resetTablasHibridoWorkspace();
  }
  // Sin carga, el botón Restablecer está deshabilitado y el clic se
  // ignora: no pide confirmación ni repinta.
  const host = hostFalso();
  let avisos = 0;
  bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
  conElemento(() => {
    clic(host, objetivoPara("[data-th-pagos-restablecer]", { disabled: true }));
  });
  assert.equal(tablasHibridoState.pagosRestablecerPendiente, false, "el clic en el botón deshabilitado no pide confirmación");
  assert.equal(avisos, 0, "el clic en el botón deshabilitado no repinta");
});
