// G3 — Nora estructurada: analizadores, propuestas con vista previa,
// deshacer compartido y referencias clicables.
//
// Analizadores deterministas sobre el modelo efectivo, propuestas
// estructuradas (pins de insoluto, marcas, revisión, saldos),
// aplicación como UNA entrada en la pila compartida y salto por
// referencia. Todo va DENTRO del Creador de Pagos 2.0 real.
//
// Los datos de prueba son literales (no del video): tres operaciones
// que cuadran en V1, con un documento con V2 en fallo (insoluto 999
// frente a 500 − 100 = 400) y una transferencia de $25,000 para el
// criterio de marcas.
//
// Desviaciones anotadas (prototipo vs código real):
// - "Normalizar fechas" y "Completar forma de pago" NO se ofrecen:
//   fechas y claves SAT nunca se editan, y el prototipo inventaba
//   la forma 03 por defecto.
// - "Recalcular saldos" NO escribe en la celda F (no editable):
//   marca el documento como "insoluto recalculado" (pin) y el modelo
//   efectivo toma anterior − pagado.
// - Ninguna acción de la G3 produce ediciones de celda: el lote
//   las soporta (mecanismo probado aparte) pero las propuestas
//   reales son pins, marcas o solo lectura.

import test from "node:test";
import assert from "node:assert/strict";
import {
  aplicarLoteRejilla,
  confirmarEdicion,
  crearEstadoRejilla,
  deshacer,
  hayMarcaOverlay,
  hayPinInsoluto,
  iniciarEdicion,
  modeloEfectivoPagos,
  rehacer,
  COLUMNAS_REJILLA_REGISTRO,
} from "../src/tablas-hibrido/pagos/rejilla.js";
import {
  ACCIONES_RAPIDAS_NORA,
  analizarMarcas,
  analizarRecalculo,
  analizarSaldosPendientes,
  crearPropuestaRejilla,
  esAmbitoSeleccion,
  etiquetaAmbitoRejilla,
  expandirAmbito,
  idsEnAmbitoRejilla,
  loteDesdePropuesta,
  resolverAmbitoRejilla,
  resolverSaltoReferencia,
  revisarHoja,
} from "../src/tablas-hibrido/pagos/nora-propuestas.js";
import { buildNoraPagosContext, posicionesCita } from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { computeValidationsPagos } from "../src/tablas-hibrido/pagos/core/validations.js";
import { loadTablasHibridoSession, pickPagosDraftState, saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import {
  aplicarPropuestaRejilla,
  breadcrumbPagos,
  contenidoRejillaVentanaPagos,
  descartarPropuestaRejilla,
  deshacerPropuestaRejilla,
  ejecutarAccionRapidaNora,
  filasDetallePagos,
  filasRegistroPagos,
  limpiarEdicionesRejillaPagos,
  renderContenidoPestanaPagos,
  renderRejillaDetallePagos,
  renderRejillaRegistroPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  saltarAReferenciaNora,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { crearEstadoRejillaFlotante } from "../src/tablas-hibrido/pagos/views/rejilla-flotante.js";

// Tres operaciones que cuadran en V1. El documento 3 trae V2 en
// fallo (insoluto 999 frente a 500 − 100 = 400) y la operación 12 es
// una transferencia de $25,000 (criterio de marcas de Registro).
function modeloFixture() {
  return {
    complementos: [
      { id: 0, uuid: "comp-uuid-0" },
      { id: 1, uuid: "comp-uuid-1" },
      { id: 2, uuid: "comp-uuid-2" },
    ],
    operaciones: [
      { id: 0, complementoId: 0, documentos: [0, 1], fechaPago: "2026-01-15", formaPago: "03", moneda: "MXN", monto: 1000, numOperacion: "OP-1", nomBancoOrdExt: "Banco A", ctaOrdenante: "1234567890", ctaBeneficiario: "0987654321" },
      { id: 1, complementoId: 1, documentos: [2], fechaPago: "2026-01-10", formaPago: "01", moneda: "MXN", monto: 100, numOperacion: "OP-2", nomBancoOrdExt: null, ctaOrdenante: "1111222233334444", ctaBeneficiario: null },
      { id: 2, complementoId: 2, documentos: [3], fechaPago: "2026-01-12", formaPago: "03", moneda: "MXN", monto: 25000, numOperacion: "OP-3", nomBancoOrdExt: "Banco C", ctaOrdenante: "1234567890", ctaBeneficiario: "0987654321" },
    ],
    documentos: [
      { id: 0, operacionId: 0, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600, estado: "con saldo" },
      { id: 1, operacionId: 0, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 2, impSaldoAnt: 600, impPagado: 600, impSaldoInsoluto: 0, estado: "liquidado" },
      { id: 2, operacionId: 1, idDocumento: "doc-2", serie: "A", folio: "1002", numParcialidad: 1, impSaldoAnt: 500, impPagado: 100, impSaldoInsoluto: 999, estado: "con saldo" },
      { id: 3, operacionId: 2, idDocumento: "doc-3", serie: "A", folio: "1003", numParcialidad: 1, impSaldoAnt: 25000, impPagado: 25000, impSaldoInsoluto: 0, estado: "liquidado" },
    ],
  };
}

// Posiciones de cita (base 1) sobre el fixture: Detalle en orden de
// complemento y parcialidad (1, 2, 3, 4) y Registro por fecha de pago
// descendente (0, 2, 1).
function posicionesFixture(modelo = modeloFixture()) {
  const contexto = buildNoraPagosContext(modelo, { rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  return posicionesCita(contexto);
}

function ambitoTodo(hoja = "Detalle") {
  return { hoja, tipo: "toda", etiqueta: "toda la hoja", ids: [] };
}

function expandidoTodo(modelo = modeloFixture(), hoja = "Detalle") {
  return expandirAmbito(modelo, ambitoTodo(hoja));
}

function estadoDetalleFixture(seleccion = null) {
  const estado = crearEstadoRejilla({ idsFila: [0, 1, 2, 3], hoja: "Detalle" });
  if (seleccion) estado.seleccion = seleccion;
  return estado;
}

function estadoRegistroFixture(seleccion = null) {
  const estado = crearEstadoRejilla({ idsFila: [0, 2, 1], columnas: COLUMNAS_REJILLA_REGISTRO, hoja: "Registro" });
  if (seleccion) estado.seleccion = seleccion;
  return estado;
}

function almacenamientoFake() {
  const datos = {};
  return {
    getItem: (clave) => (clave in datos ? datos[clave] : null),
    setItem: (clave, valor) => { datos[clave] = String(valor); },
    removeItem: (clave) => { delete datos[clave]; },
  };
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

// Estado con carga lista, como en la G2, sin resetear al salir: el
// llamador hace el reset en `finally`.
function conCarga(pestana, modelo, ediciones = { documentos: {}, operaciones: {} }) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
  tablasHibridoState.pagosPestana = pestana;
  tablasHibridoState.pagosEdicionesRejilla = ediciones;
}

function renderWorkspacePestana(pestana, modelo) {
  conCarga(pestana, modelo);
  try {
    return renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
  } finally {
    resetTablasHibridoWorkspace();
  }
}

// --- Ámbito -------------------------------------------------------------------

test("ámbito: una sola celda es toda la hoja; un rango de más de una celda es selección", () => {
  assert.deepEqual(ACCIONES_RAPIDAS_NORA.map((accion) => accion.id), ["revisar", "recalcular", "marcar", "saldos"]);
  const rejilla = estadoDetalleFixture();
  assert.equal(esAmbitoSeleccion(rejilla), false, "la selección por defecto (una celda) no es un rango elegido");
  assert.equal(etiquetaAmbitoRejilla(rejilla), "toda la hoja");
  assert.deepEqual(idsEnAmbitoRejilla(rejilla), [0, 1, 2, 3]);
  const conRango = estadoDetalleFixture({ r1: 2, c1: 0, r2: 3, c2: 6 });
  assert.equal(esAmbitoSeleccion(conRango), true);
  assert.equal(etiquetaAmbitoRejilla(conRango), "selección A4:G5 (14 celdas)");
  assert.deepEqual(idsEnAmbitoRejilla(conRango), [2, 3], "el rango cubre las filas 3 y 4 de Detalle");
  const unaFila = estadoDetalleFixture({ r1: 2, c1: 3, r2: 2, c2: 4 });
  assert.equal(esAmbitoSeleccion(unaFila), true, "un rango de una fila por dos columnas también es selección");
  assert.deepEqual(idsEnAmbitoRejilla(unaFila), [2]);
  const ambito = resolverAmbitoRejilla(conRango, "Detalle");
  assert.deepEqual({ hoja: ambito.hoja, tipo: ambito.tipo, etiqueta: ambito.etiqueta, ids: ambito.ids }, { hoja: "Detalle", tipo: "seleccion", etiqueta: "selección A4:G5 (14 celdas)", ids: [2, 3] });
});

test("ámbito: se expande a las filas enlazadas del otro lado del pago", () => {
  const modelo = modeloFixture();
  const desdeDetalle = expandirAmbito(modelo, { hoja: "Detalle", tipo: "seleccion", ids: [2] });
  assert.deepEqual([...desdeDetalle.idsDocumentos], [2]);
  assert.deepEqual([...desdeDetalle.idsOperaciones], [1], "el documento 2 alcanza a su operación 1");
  const desdeRegistro = expandirAmbito(modelo, { hoja: "Registro", tipo: "seleccion", ids: [2] });
  assert.deepEqual([...desdeRegistro.idsOperaciones], [2]);
  assert.deepEqual([...desdeRegistro.idsDocumentos], [3], "la operación 2 alcanza a su documento 3");
  const todo = expandirAmbito(modelo, ambitoTodo());
  assert.equal(todo.idsDocumentos.size, 4);
  assert.equal(todo.idsOperaciones.size, 3);
});

// --- Revisión V1–V8 -----------------------------------------------------------

test("revisión: toda la hoja encuentra solo el V2 del documento 3, con ref F4 y cita", () => {
  const modelo = modeloFixture();
  const hallazgos = revisarHoja(modelo, { ambitoExpandido: expandidoTodo(modelo), posiciones: posicionesFixture(modelo) });
  assert.equal(hallazgos.length, 1, "V1, V3–V8 están limpios en el fixture");
  assert.equal(hallazgos[0].regla, "V2");
  assert.equal(hallazgos[0].fila.tabla, "documentos");
  assert.equal(hallazgos[0].fila.id, 2);
  assert.equal(hallazgos[0].hoja, "Detalle");
  assert.equal(hallazgos[0].columna, 5, "V2 salta a la columna F (insoluto)");
  assert.equal(hallazgos[0].ref, "F4", "el documento 3 es la fila 3 de Detalle, o sea la fila A1 4");
  assert.match(hallazgos[0].mensaje, /999/);
  assert.match(hallazgos[0].mensaje, /400/);
});

test("revisión: el ámbito recorta los hallazgos y la cita nombra la fila en base 1", () => {
  const modelo = modeloFixture();
  const citas = new Map([["V2:documentos:2", "Detalle, documento 3 (folio A-1002)"]]);
  const fuera = revisarHoja(modelo, {
    ambitoExpandido: expandirAmbito(modelo, { hoja: "Detalle", tipo: "seleccion", ids: [0, 1] }),
    posiciones: posicionesFixture(modelo),
    citas,
  });
  assert.deepEqual(fuera, [], "el V2 del documento 2 queda fuera de la selección de los documentos 0 y 1");
  const dentro = revisarHoja(modelo, {
    ambitoExpandido: expandirAmbito(modelo, { hoja: "Detalle", tipo: "seleccion", ids: [2] }),
    posiciones: posicionesFixture(modelo),
    citas,
  });
  assert.equal(dentro.length, 1);
  assert.equal(dentro[0].cita, "Detalle, documento 3 (folio A-1002)");
});

test("revisión: un V1 en fallo sale en Registro con ref a su monto", () => {
  const modelo = modeloFixture();
  modelo.operaciones[1].monto = 500;
  const hallazgos = revisarHoja(modelo, { ambitoExpandido: expandidoTodo(modelo), posiciones: posicionesFixture(modelo) });
  const v1 = hallazgos.find((hallazgo) => hallazgo.regla === "V1");
  assert.ok(v1, "el monto 500 ya no cuadra con los 100 pagados del documento 3");
  assert.equal(v1.hoja, "Registro");
  assert.equal(v1.columna, 3, "V1 salta a la columna D (monto)");
  assert.equal(v1.ref, "D4", "la operación 11 es la fila 3 de Registro, o sea la fila A1 4");
});

// --- Recalcular saldos (pin de insoluto) --------------------------------------

test("recalcular: el documento 3 con V2 en fallo da un pin con el valor de la fórmula", () => {
  const modelo = modeloFixture();
  const pins = analizarRecalculo(modelo, { idsDocumentos: expandidoTodo(modelo).idsDocumentos, posiciones: posicionesFixture(modelo) });
  assert.equal(pins.length, 1);
  assert.equal(pins[0].documentoId, 2);
  assert.equal(pins[0].ref, "F4");
  assert.equal(pins[0].anterior, 500);
  assert.equal(pins[0].pagado, 100);
  assert.equal(pins[0].insolutoXml, 999);
  assert.equal(pins[0].insolutoFormula, 400, "anterior − pagado, el valor del catálogo, no uno inventado");
});

test("recalcular: fuera del ámbito o con V2 desactivada no hay pins", () => {
  const modelo = modeloFixture();
  assert.deepEqual(
    analizarRecalculo(modelo, { idsDocumentos: new Set([0, 1]), posiciones: posicionesFixture(modelo) }),
    [],
    "los documentos 0 y 1 cuadran",
  );
  assert.deepEqual(
    analizarRecalculo(modelo, { idsDocumentos: expandidoTodo(modelo).idsDocumentos, posiciones: posicionesFixture(modelo), validacionesActivas: { V2: false } }),
    [],
    "una V2 desactivada no se juzga ni se recalcula",
  );
});

test("pin: el modelo efectivo toma anterior − pagado, V2 se limpia y el cargado no se toca", () => {
  const modelo = modeloFixture();
  const overlay = { documentos: {}, operaciones: {}, insolutosRecalculados: [2], marcas: { documentos: [], operaciones: [] } };
  const efectivo = modeloEfectivoPagos(modelo, overlay);
  assert.equal(efectivo.documentos[2].impSaldoInsoluto, 400);
  assert.equal(efectivo.documentos[2].estado, "con saldo", "el estado se re-deriva del insoluto recalculado (400 > 0)");
  assert.equal(modelo.documentos[2].impSaldoInsoluto, 999, "el modelo cargado no se muta");
  const lista = computeValidationsPagos(efectivo);
  assert.equal(lista.reglas[1].conError, 0, "V2 ya no marca el documento con pin");
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 600, "los demás documentos no cambian");
  assert.equal(modeloEfectivoPagos(modelo, { documentos: {}, operaciones: {} }), modelo, "sin ediciones ni pins, el efectivo ES el cargado");
});

test("pin: sin sumandos no se puede recalcular y el insoluto queda como en el XML", () => {
  const modelo = {
    complementos: [{ id: 0, uuid: "c0" }],
    operaciones: [{ id: 0, complementoId: 0, documentos: [1], fechaPago: "2026-01-15", formaPago: "01", moneda: "MXN", monto: 100, numOperacion: "OP-1" }],
    documentos: [{ id: 1, operacionId: 0, idDocumento: "d1", serie: "A", folio: "1", numParcialidad: 1, impSaldoAnt: null, impPagado: 100, impSaldoInsoluto: 999, estado: "con saldo" }],
  };
  const efectivo = modeloEfectivoPagos(modelo, { documentos: {}, operaciones: {}, insolutosRecalculados: [1], marcas: { documentos: [], operaciones: [] } });
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 999, "sin saldo anterior no hay fórmula que aplicar");
});

// --- Marcar filas -------------------------------------------------------------

test("marcar: en Registro marca la transferencia mayor a $20,000, con ref D3", () => {
  const modelo = modeloFixture();
  const marcas = analizarMarcas(modelo, { ambito: ambitoTodo("Registro"), ambitoExpandido: expandidoTodo(modelo, "Registro"), posiciones: posicionesFixture(modelo) });
  assert.equal(marcas.length, 1);
  assert.equal(marcas[0].id, 2);
  assert.equal(marcas[0].hoja, "Registro");
  assert.equal(marcas[0].ref, "D3", "la operación 2 es la fila 2 de Registro, o sea la fila A1 3");
  assert.match(marcas[0].motivo, /\$25,000\.00/);
  assert.match(marcas[0].motivo, /20,000/);
  const soloPequenas = analizarMarcas(modelo, {
    ambito: { hoja: "Registro", tipo: "seleccion", ids: [0, 1] },
    ambitoExpandido: expandirAmbito(modelo, { hoja: "Registro", tipo: "seleccion", ids: [10, 11] }),
    posiciones: posicionesFixture(modelo),
  });
  assert.deepEqual(soloPequenas, [], "la transferencia de $1,000 no pasa el umbral");
});

test("marcar: en Detalle marca el documento con V2, y con V3 en fallo también ese", () => {
  const modelo = modeloFixture();
  const marcas = analizarMarcas(modelo, { ambito: ambitoTodo("Detalle"), ambitoExpandido: expandidoTodo(modelo), posiciones: posicionesFixture(modelo) });
  assert.deepEqual(marcas.map((marca) => marca.id), [2], "solo el documento con V2");
  assert.match(marcas[0].motivo, /V2/);
  const conSalto = modeloFixture();
  conSalto.documentos[1].numParcialidad = 3;
  const marcasV3 = analizarMarcas(conSalto, { ambito: ambitoTodo("Detalle"), ambitoExpandido: expandidoTodo(conSalto), posiciones: posicionesFixture(conSalto) });
  assert.deepEqual(marcasV3.map((marca) => marca.id), [1, 2], "el salto de parcialidad (1 → 3) marca el documento 1 por V3");
  assert.match(marcasV3.find((marca) => marca.id === 1).motivo, /V3/);
});

// --- Saldos pendientes --------------------------------------------------------

test("saldos pendientes: lista los documentos con saldo, con ref y folio", () => {
  const modelo = modeloFixture();
  const filas = analizarSaldosPendientes(modelo, { idsDocumentos: expandidoTodo(modelo).idsDocumentos, posiciones: posicionesFixture(modelo) });
  assert.deepEqual(filas.map((fila) => fila.documentoId), [0, 2]);
  assert.equal(filas[0].folio, "A-1001");
  assert.equal(filas[0].ref, "F2");
  assert.equal(filas[0].insoluto, 600);
  assert.equal(filas[1].folio, "A-1002");
  assert.equal(filas[1].ref, "F4");
  assert.equal(filas[1].insoluto, 999);
  const fuera = analizarSaldosPendientes(modelo, { idsDocumentos: new Set([1, 3]), posiciones: posicionesFixture(modelo) });
  assert.deepEqual(fuera, [], "los liquidados no tienen saldo pendiente");
});

// --- Propuestas y lote ----------------------------------------------------------

test("propuesta: la forma exacta (celdas, pins, marcas) y qué es accionable", () => {
  const revision = crearPropuestaRejilla({ tipo: "revision", titulo: "Revisión de la hoja", descripcion: "x", ambito: ambitoTodo(), hallazgos: [{ regla: "V2" }] });
  assert.equal(revision.accionable, false, "la revisión es de solo lectura");
  assert.equal(revision.estado, "pendiente");
  assert.deepEqual(revision.celdas, []);
  const recalculo = crearPropuestaRejilla({ tipo: "recalculo", titulo: "Recalcular saldos", descripcion: "x", ambito: ambitoTodo(), pins: [{ documentoId: 2 }] });
  assert.equal(recalculo.accionable, true);
  const marcas = crearPropuestaRejilla({ tipo: "marcas", titulo: "Marcar filas", descripcion: "x", ambito: ambitoTodo("Registro"), marcasAgregar: [{ hoja: "Registro", id: 2 }] });
  assert.equal(marcas.accionable, true);
  const lote = loteDesdePropuesta(recalculo);
  assert.deepEqual(lote.pins, [2]);
  const loteMarcas = loteDesdePropuesta(marcas);
  assert.deepEqual(loteMarcas.marcasAgregar, { documentos: [], operaciones: [2] });
  assert.deepEqual(loteDesdePropuesta(revision), { celdas: [], pins: [], marcasAgregar: { documentos: [], operaciones: [] }, marcasQuitar: [] });
});

test("lote: aplicar una propuesta entera es UNA entrada en la pila compartida", () => {
  const overlay = { documentos: {}, operaciones: {} };
  const estado = crearEstadoRejilla({ idsFila: [0, 1, 2, 3], overlay, hoja: "Detalle" });
  const propuesta = crearPropuestaRejilla({
    tipo: "recalculo",
    titulo: "Recalcular saldos",
    descripcion: "x",
    ambito: ambitoTodo(),
    pins: [{ documentoId: 2 }],
    marcasAgregar: [{ hoja: "Detalle", id: 2 }],
    celdas: [{ ref: "E2", hoja: "Detalle", id: 0, campo: "impPagado", anterior: 400, nuevo: "450" }],
  });
  const resultado = aplicarLoteRejilla(estado, loteDesdePropuesta(propuesta), "Nora: Recalcular saldos");
  assert.deepEqual(resultado, { ok: true, celdas: 1, pins: 1, marcas: 1 });
  assert.equal(estado.deshacer.length, 1, "pins, marca y celda entran juntos en una sola entrada");
  assert.equal(estado.registro[0].accion, "Nora: Recalcular saldos");
  assert.equal(hayPinInsoluto(overlay, 2), true);
  assert.equal(hayMarcaOverlay(overlay, "documentos", 2), true);
  assert.equal(overlay.documentos[0].impPagado, "450");
  assert.equal(deshacer(estado).ok, true, "un solo deshacer revierte el lote entero");
  assert.equal(hayPinInsoluto(overlay, 2), false);
  assert.equal(hayMarcaOverlay(overlay, "documentos", 2), false);
  assert.equal(overlay.documentos[0], undefined);
  assert.equal(rehacer(estado).ok, true);
  assert.equal(hayPinInsoluto(overlay, 2), true);
});

test("lote: aplicar lo mismo dos veces no duplica la pila; un lote vacío no toca la pila", () => {
  const overlay = { documentos: {}, operaciones: {}, insolutosRecalculados: [2], marcas: { documentos: [2], operaciones: [] } };
  const estado = crearEstadoRejilla({ idsFila: [0, 1, 2, 3], overlay, hoja: "Detalle" });
  const repetido = aplicarLoteRejilla(estado, { celdas: [], pins: [2], marcasAgregar: { documentos: [2], operaciones: [] }, marcasQuitar: [] }, "Nora: Recalcular saldos");
  assert.deepEqual(repetido, { ok: false, celdas: 0, pins: 0, marcas: 0 }, "el pin y la marca ya están: no hay cambio que guardar");
  assert.equal(estado.deshacer.length, 0);
  const vacio = aplicarLoteRejilla(estado, { celdas: [], pins: [], marcasAgregar: [], marcasQuitar: [] }, "Nora: Revisión");
  assert.equal(vacio.ok, false);
});

test("lote: deshacer en Registro revierte una propuesta aplicada en Detalle (pila compartida)", () => {
  const overlay = { documentos: {}, operaciones: {} };
  const detalle = crearEstadoRejilla({ idsFila: [0, 1, 2, 3], overlay, hoja: "Detalle" });
  const registro = crearEstadoRejilla({ idsFila: [0, 2, 1], columnas: COLUMNAS_REJILLA_REGISTRO, overlay, hoja: "Registro" });
  registro.deshacer = detalle.deshacer;
  registro.rehacer = detalle.rehacer;
  registro.registro = detalle.registro;
  iniciarEdicion(detalle, 0, 4);
  confirmarEdicion(detalle, "450", 400);
  aplicarLoteRejilla(detalle, { celdas: [], pins: [2], marcasAgregar: { documentos: [], operaciones: [] }, marcasQuitar: [] }, "Nora: Recalcular saldos");
  assert.equal(detalle.deshacer.length, 2);
  assert.equal(deshacer(registro).ok, true, "deshacer desde Registro revierte la propuesta de Detalle");
  assert.equal(hayPinInsoluto(overlay, 2), false);
  assert.equal(overlay.documentos[0].impPagado, "450", "la edición manual anterior sigue");
  assert.equal(deshacer(registro).ok, true);
  assert.equal(overlay.documentos[0], undefined);
});

test("lote: quitar marcas es una entrada en la pila y se deshace", () => {
  const overlay = { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [2], operaciones: [2] } };
  const estado = crearEstadoRejilla({ idsFila: [0, 1, 2, 3], overlay, hoja: "Detalle" });
  const resultado = aplicarLoteRejilla(estado, { celdas: [], pins: [], marcasAgregar: [], marcasQuitar: { documentos: [2], operaciones: [] } }, "Nora: quitar marcas");
  assert.equal(resultado.ok, true);
  assert.equal(resultado.marcas, 1);
  assert.equal(hayMarcaOverlay(overlay, "documentos", 2), false);
  assert.equal(hayMarcaOverlay(overlay, "operaciones", 2), true, "la marca de Registro no se toca");
  assert.equal(deshacer(estado).ok, true);
  assert.equal(hayMarcaOverlay(overlay, "documentos", 2), true);
});

// --- Persistencia del overlay ---------------------------------------------------

test("borrador: pins y marcas sobreviven a guardar y cargar; el saneado descarta basura", () => {
  const picked = pickPagosDraftState({
    ediciones: {
      documentos: { 1: { impPagado: "450" } },
      operaciones: {},
      insolutosRecalculados: [2, 2, "x", -1, 2.5],
      marcas: { documentos: [2, "no", 2], operaciones: [2] },
    },
  });
  assert.deepEqual(picked.ediciones.insolutosRecalculados, [2]);
  assert.deepEqual(picked.ediciones.marcas, { documentos: [2], operaciones: [2] });
  const storage = almacenamientoFake();
  const ediciones = { documentos: {}, operaciones: {}, insolutosRecalculados: [2], marcas: { documentos: [2], operaciones: [2] } };
  const guardado = saveTablasHibridoSession(storage, {
    template: "vacia",
    columns: [],
    period: "all",
    clientId: "",
    pagos: { sesion: null, sesiones: {}, pestana: "detalle", filtro: "todas", operacionDetalle: null, validacionesActivas: undefined, carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" }, ediciones, modo: "hibrido" },
  });
  assert.equal(guardado, true);
  const cargado = loadTablasHibridoSession(storage);
  assert.deepEqual(cargado.pagos.ediciones, ediciones);
  const viejo = pickPagosDraftState({ ediciones: { documentos: { 1: { impPagado: "450" } }, operaciones: {} } });
  assert.deepEqual(viejo.ediciones.insolutosRecalculados, [], "un borrador viejo, sin pins, da la lista vacía");
  assert.deepEqual(viejo.ediciones.marcas, { documentos: [], operaciones: [] });
});

// --- Acciones rápidas en el workspace ------------------------------------------

test("acción rápida: recalcular en Detalle propone el pin y el panel lo muestra con vista previa", () => {
  conCarga("detalle", modeloFixture());
  try {
    const propuesta = ejecutarAccionRapidaNora("recalcular");
    assert.equal(propuesta.tipo, "recalculo");
    assert.equal(propuesta.pins.length, 1);
    assert.equal(propuesta.pins[0].ref, "F4");
    assert.equal(propuesta.accionable, true);
    const html = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(html.includes("Propuesta de Nora · Recalcular saldos"), "el panel muestra la propuesta");
    assert.ok(html.includes("F4"), "la vista previa trae la referencia");
    assert.ok(html.includes("$999.00"), "la vista previa trae el insoluto del XML");
    assert.ok(html.includes("$400.00"), "la vista previa trae el valor de la fórmula");
    assert.ok(html.includes("data-th-nora-propuesta-aplicar"), "el botón Aplicar está");
    assert.ok(html.includes("data-th-nora-propuesta-descartar"), "el botón Descartar está");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: el resultado es el mismo en modo híbrido y en modo IA", () => {
  conCarga("detalle", modeloFixture());
  try {
    tablasHibridoState.pagosModoNora = "hibrido";
    const enHibrido = ejecutarAccionRapidaNora("revisar");
    tablasHibridoState.pagosModoNora = "ia";
    const enIa = ejecutarAccionRapidaNora("revisar");
    assert.equal(enHibrido.tipo, enIa.tipo);
    assert.deepEqual(enHibrido.hallazgos, enIa.hallazgos, "el analizador es determinista: el modo no cambia nada");
    assert.equal(tablasHibridoState.pagosSugerenciaIa, null, "las acciones rápidas no disparan la sugerencia de cambio a IA");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: revisar propone la revisión (solo lectura) con su hallazgo clicable", () => {
  conCarga("detalle", modeloFixture());
  try {
    const propuesta = ejecutarAccionRapidaNora("revisar");
    assert.equal(propuesta.tipo, "revision");
    assert.equal(propuesta.accionable, false);
    assert.equal(propuesta.hallazgos.length, 1);
    assert.equal(propuesta.hallazgos[0].cita, "Detalle, documento 3 (folio A-1002)");
    const html = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(html.includes("Propuesta de Nora · Revisión de la hoja"));
    assert.ok(html.includes('data-th-nora-ref'), "el hallazgo lleva su referencia clicable");
    assert.ok(html.includes('data-th-ref-id="2"'), "la referencia apunta al documento 2");
    assert.ok(!html.includes("data-th-nora-propuesta-aplicar"), "la revisión no tiene botón Aplicar: no hay nada que aplicar");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: saldos pendientes lista los dos documentos con saldo", () => {
  conCarga("detalle", modeloFixture());
  try {
    const propuesta = ejecutarAccionRapidaNora("saldos");
    assert.equal(propuesta.tipo, "saldos");
    assert.equal(propuesta.accionable, false);
    assert.deepEqual(propuesta.filas.map((fila) => fila.documentoId), [0, 2]);
    assert.match(propuesta.descripcion, /2 documentos con saldo/);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: con selección, el ámbito es la selección y la etiqueta lo dice", () => {
  conCarga("detalle", modeloFixture());
  try {
    tablasHibridoState.pagosRejilla = estadoDetalleFixture({ r1: 2, c1: 0, r2: 3, c2: 6 });
    const propuesta = ejecutarAccionRapidaNora("recalcular");
    assert.equal(propuesta.ambito.tipo, "seleccion");
    assert.equal(propuesta.pins.length, 1, "el documento 3 está en la selección A4:G5");
    const html = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(html.includes("selección A4:G5"), "la acción rápida dice sobre qué ámbito actúa");
    tablasHibridoState.pagosRejilla = estadoDetalleFixture({ r1: 0, c1: 0, r2: 1, c2: 6 });
    const fuera = ejecutarAccionRapidaNora("recalcular");
    assert.equal(fuera.pins.length, 0, "los documentos 1 y 2 no tienen V2 en fallo");
    assert.match(fuera.descripcion, /Ningún documento/);
    assert.equal(fuera.accionable, true, "la propuesta vacía sigue siendo accionable en forma, pero no aplica nada");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: marcar en Registro propone la transferencia y aplicar + deshacer van por la pila compartida", () => {
  conCarga("registro", modeloFixture());
  try {
    const propuesta = ejecutarAccionRapidaNora("marcar");
    assert.equal(propuesta.tipo, "marcas");
    assert.deepEqual(propuesta.marcasAgregar.map((marca) => marca.id), [2]);
    const aplicado = aplicarPropuestaRejilla();
    assert.equal(aplicado.ok, true);
    assert.equal(aplicado.marcas, 1);
    assert.equal(tablasHibridoState.propuestaRejilla.estado, "aplicada");
    assert.equal(hayMarcaOverlay(tablasHibridoState.pagosEdicionesRejilla, "operaciones", 2), true);
    // F2 — La franja de la rejilla vive en la ventana flotante: se
    // abre la ventana antes de pintar el workspace.
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    const html = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(html.includes("1 fila marcada por Nora"), "la franja cuenta la marca");
    assert.ok(html.includes("Quitar marcas"), "la franja ofrece quitarlas");
    assert.ok(html.includes("data-th-nora-propuesta-deshacer"), "tras aplicar, el panel ofrece deshacer esta propuesta");
    const deshecho = deshacerPropuestaRejilla();
    assert.equal(deshecho.ok, true);
    assert.equal(hayMarcaOverlay(tablasHibridoState.pagosEdicionesRejilla, "operaciones", 2), false);
    assert.equal(tablasHibridoState.propuestaRejilla, null, "al deshacer, la propuesta se retira del panel");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("acción rápida: aplicar un recálculo limpia V2 y la rejilla marca el insoluto como recalculado", () => {
  conCarga("detalle", modeloFixture());
  try {
    ejecutarAccionRapidaNora("recalcular");
    assert.equal(aplicarPropuestaRejilla().ok, true);
    // F2 — La nota de recalculado vive en la celda F de la rejilla,
    // que se dibuja en la ventana flotante, no en la pestaña.
    const html = renderContenidoPestanaPagos({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" },
    }) + contenidoRejillaVentanaPagos({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" },
    });
    assert.ok(html.includes("Insoluto recalculado"), "la celda F del documento 3 lleva la nota de recalculado");
    assert.ok(!html.includes("V2: anterior menos pagado"), "V2 ya no marca el documento con pin");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("propuesta: sin propuesta no se aplica nada; descartar la retira sin tocar la hoja", () => {
  conCarga("detalle", modeloFixture());
  try {
    assert.deepEqual(aplicarPropuestaRejilla(), { ok: false, motivo: "sin propuesta aplicable" });
    assert.equal(descartarPropuestaRejilla(), false);
    ejecutarAccionRapidaNora("recalcular");
    assert.equal(descartarPropuestaRejilla(), true);
    assert.equal(tablasHibridoState.propuestaRejilla, null);
    assert.deepEqual(tablasHibridoState.pagosEdicionesRejilla, { documentos: {}, operaciones: {} }, "descartar no toca el overlay");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("propuesta: sin carga no hay acción rápida, y una acción desconocida no hace nada", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(ejecutarAccionRapidaNora("revisar"), null);
    conCarga("detalle", modeloFixture());
    assert.equal(ejecutarAccionRapidaNora("inexistente"), null, "una acción que no existe no crea propuesta");
    assert.equal(tablasHibridoState.propuestaRejilla, null);
    const html = renderWorkspacePestana("detalle", modeloFixture());
    assert.ok(html.includes("Normalizar fechas"), "la nota de exclusión nombra la acción no ofrecida");
    assert.ok(html.includes("Completar forma de pago"), "la nota de exclusión nombra la acción no ofrecida");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Salto por referencia ------------------------------------------------------

test("salto: resolverSaltoReferencia mapea id a fila visible o null", () => {
  assert.deepEqual(
    resolverSaltoReferencia({ hoja: "Detalle", tabla: "documentos", id: 2, columna: 5 }, { idsDetalle: [0, 1, 2, 3], idsRegistro: [0, 2, 1] }),
    { hoja: "Detalle", fila: 2, columna: 5 },
  );
  assert.deepEqual(
    resolverSaltoReferencia({ hoja: "Registro", tabla: "operaciones", id: 2, columna: 3 }, { idsDetalle: [0, 1, 2, 3], idsRegistro: [0, 2, 1] }),
    { hoja: "Registro", fila: 1, columna: 3 },
  );
  assert.equal(resolverSaltoReferencia({ hoja: "Detalle", tabla: "documentos", id: 99, columna: 5 }, { idsDetalle: [0, 1, 2, 3], idsRegistro: [] }), null);
  assert.equal(resolverSaltoReferencia({ hoja: "Detalle", tabla: "documentos", id: 2, columna: -1 }, { idsDetalle: [0, 1, 2, 3], idsRegistro: [] }), null);
  assert.equal(resolverSaltoReferencia(null, {}), null);
});

test("salto: desde Registro a un documento de Detalle cambia de pestaña, fija la selección y marca el flash", () => {
  conCarga("registro", modeloFixture());
  try {
    const resultado = saltarAReferenciaNora({ hoja: "Detalle", tabla: "documentos", id: 2, columna: 5 });
    assert.deepEqual(resultado, { ok: true, hoja: "Detalle", fila: 2, columna: 5 });
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "el salto activa la pestaña de la hoja de la referencia");
    assert.deepEqual(tablasHibridoState.pagosRejilla.seleccion, { r1: 2, c1: 5, r2: 2, c2: 5 });
    assert.deepEqual(tablasHibridoState.pagosSaltoFlash, { hoja: "Detalle", fila: 2, columna: 5 });
    // F2 — El flash vive en la celda de la rejilla, que se dibuja en
    // la ventana flotante, no en la pestaña.
    const html = renderContenidoPestanaPagos({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" },
    }) + contenidoRejillaVentanaPagos({
      pestana: "detalle",
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" },
    });
    assert.ok(html.includes("is-salto"), "la celda destino lleva el flash");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("salto: a una operación de Registro desde Detalle, y a una fila inexistente no salta", () => {
  conCarga("detalle", modeloFixture());
  try {
    const resultado = saltarAReferenciaNora({ hoja: "Registro", tabla: "operaciones", id: 2, columna: 3 });
    assert.deepEqual(resultado, { ok: true, hoja: "Registro", fila: 1, columna: 3 });
    assert.equal(tablasHibridoState.pagosPestana, "registro");
    assert.deepEqual(tablasHibridoState.pagosRejillaRegistro.seleccion, { r1: 1, c1: 3, r2: 1, c2: 3 });
    const fallo = saltarAReferenciaNora({ hoja: "Detalle", tabla: "documentos", id: 99, columna: 5 });
    assert.deepEqual(fallo, { ok: false, motivo: "fila no visible" });
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Render de las rejillas con marcas y pins ----------------------------------

test("render Detalle: la fila marcada lleva is-marcada y ◆, y el pin lleva su nota", () => {
  const modelo = modeloFixture();
  const overlay = { documentos: {}, operaciones: {}, insolutosRecalculados: [2], marcas: { documentos: [2], operaciones: [] } };
  const efectivo = modeloEfectivoPagos(modelo, overlay);
  const lista = computeValidationsPagos(efectivo);
  const html = renderRejillaDetallePagos({
    filas: filasDetallePagos(efectivo),
    v2: lista.reglas[1],
    v3: lista.reglas[2],
    v8: lista.reglas[7],
    validaciones: lista,
    ediciones: overlay,
    rejilla: estadoDetalleFixture(),
  });
  assert.ok(html.includes("is-marcada"), "la fila del documento 3 lleva la clase de marcada");
  assert.ok(html.includes("◆"), "el número de fila lleva el distintivo");
  assert.ok(html.includes("Insoluto recalculado"), "la celda F lleva la nota del pin");
  assert.ok(html.includes("1 fila marcada por Nora"), "la franja cuenta la marca de Detalle");
  assert.ok(html.includes("data-th-rejilla-quitar-marcas"), "la franja ofrece quitar las marcas");
});

test("render Registro: la fila marcada lleva is-marcada y la franja la cuenta", () => {
  const modelo = modeloFixture();
  const overlay = { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [2] } };
  const efectivo = modeloEfectivoPagos(modelo, overlay);
  const lista = computeValidationsPagos(efectivo);
  const html = renderRejillaRegistroPagos({
    filas: filasRegistroPagos(efectivo),
    v1: lista.reglas[0],
    v4: lista.reglas[3],
    v6: lista.reglas[5],
    v7: lista.reglas[6],
    validaciones: lista,
    ediciones: overlay,
    rejilla: estadoRegistroFixture(),
  });
  assert.ok(html.includes("is-marcada"), "la fila de la operación 12 lleva la clase de marcada");
  assert.ok(html.includes("1 fila marcada por Nora"), "la franja cuenta la marca de Registro");
});

// --- Panel: acciones rápidas y pendingProposal intacto ---------------------------

test("panel: las 4 acciones rápidas están, con su ámbito, y la ruta pendingProposal sigue intacta", () => {
  const html = renderWorkspacePestana("detalle", modeloFixture());
  for (const titulo of ["Revisar toda la hoja", "Recalcular saldos", "Marcar filas", "Saldos por cobrar"]) {
    assert.ok(html.includes(titulo), `la acción «${titulo}» está en el panel`);
  }
  assert.ok(html.includes("Ámbito: toda la hoja"), "la acción dice sobre qué ámbito actúa");
  assert.ok(html.includes("Deterministas en ambos modos"), "el panel dice que las acciones son deterministas");
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "AAA010101AAA";
    tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
    tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" };
    tablasHibridoState.pagosPestana = "detalle";
    tablasHibridoState.pendingProposal = { tpl: "", cols: [], why: [], valid: false };
    const htmlRetirada = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(htmlRetirada.includes("plantillas"), "la rama pendingProposal de plantillas retiradas sigue dibujándose");
    assert.ok(!htmlRetirada.includes("data-th-nora-propuesta"), "sin propuestaRejilla no hay bloque de propuesta estructurada");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("restablecer: vacía pins y marcas además de las ediciones", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosEdicionesRejilla = { documentos: { 1: { impPagado: "800" } }, operaciones: {}, insolutosRecalculados: [2], marcas: { documentos: [2], operaciones: [2] } };
    tablasHibridoState.propuestaRejilla = crearPropuestaRejilla({ tipo: "revision", titulo: "x", descripcion: "x" });
    limpiarEdicionesRejillaPagos();
    assert.deepEqual(tablasHibridoState.pagosEdicionesRejilla, { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } });
    assert.equal(tablasHibridoState.propuestaRejilla, null, "Restablecer retira también la propuesta pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
