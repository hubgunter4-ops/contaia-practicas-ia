// G2 — Registro como rejilla + vistas derivadas del borrador efectivo
// + historial de cambios.
//
// Motor reutilizado (src/tablas-hibrido/pagos/rejilla.js, mismo que
// Detalle en G1), modelo efectivo con ediciones de operaciones,
// Resumen y Libro diario sobre el efectivo, libro remoto contra
// edición local, historial compartido y tarjeta de Nora por pestaña
// activa.
//
// Los datos de prueba son literales (no del video): dos operaciones
// con montos redondos que cuadran con sus documentos en V1, para
// fijar que una edición de monto mueve Resumen, Libro y V1. El
// fixture ZIP (pagos-demo.zip) se usa solo para el libro remoto,
// donde hacen falta las filas del servidor con folio.
//
// Desviaciones anotadas (prototipo vs código real):
// - El Catálogo real es el catálogo de escenarios (Fase 5 Paso 3),
//   no una tabla de clientes como en el prototipo: no se convierte
//   y no deriva nada del modelo efectivo.
// - V1 SÍ juzga el monto de la operación contra la suma de sus
//   documentos (su contrato): editar el monto puede hacer que una
//   operación deje de cuadrar, y la fila queda marcada.
// - El libro remoto refleja la carga SIN editar: con ediciones en
//   la rejilla de Registro, la derivación local manda siempre.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  aplicarBarraFormulas,
  cancelarEdicion,
  confirmarEdicion,
  crearEstadoRejilla,
  deshacer,
  hayEdicionesOperaciones,
  iniciarEdicion,
  limpiarSeleccion,
  copiarSeleccion,
  modeloEfectivoPagos,
  pegarTSV,
  rehacer,
  rellenarAbajo,
  valorEfectivoRejilla,
  COLUMNAS_REJILLA_REGISTRO,
} from "../src/tablas-hibrido/pagos/rejilla.js";
import { resumenPagos } from "../src/tablas-hibrido/pagos/core/aggregate.js";
import { computeValidationsPagos } from "../src/tablas-hibrido/pagos/core/validations.js";
import { loadTablasHibridoSession, pickPagosDraftState, saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { money } from "../src/tablas-hibrido/table.js";
import {
  breadcrumbPagos,
  cargarZipPagos,
  contenidoRejillaVentanaPagos,
  crearSesionPagos,
  enmascararCuenta,
  filasRegistroPagos,
  libroDiarioPagosDesdeModelo,
  limpiarEdicionesRejillaPagos,
  renderContenidoPestanaPagos,
  renderHistorialCambiosRejilla,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
  textoCeldaRejillaRegistroPagos,
} from "../src/tablas-hibrido/workspace.js";
import { crearEstadoRejillaFlotante } from "../src/tablas-hibrido/pagos/views/rejilla-flotante.js";

// Dos operaciones que cuadran en V1 (monto = suma de impPagado de
// sus documentos), con cuentas largas para fijar el enmascarado.
function modeloFixture() {
  return {
    complementos: [
      { id: 0, uuid: "comp-uuid-0", rfcReceptor: "AAA010101AAA" },
      { id: 1, uuid: "comp-uuid-1", rfcReceptor: "AAA010101AAA" },
    ],
    operaciones: [
      { id: 10, complementoId: 0, documentos: [1], fechaPago: "2026-01-15", formaPago: "03", moneda: "MXN", monto: 1000, numOperacion: "OP-1", nomBancoOrdExt: "Banco A", ctaOrdenante: "1234567890", ctaBeneficiario: "0987654321" },
      { id: 11, complementoId: 1, documentos: [2], fechaPago: "2026-01-10", formaPago: "01", moneda: "MXN", monto: 500, numOperacion: "OP-2", nomBancoOrdExt: null, ctaOrdenante: "1111222233334444", ctaBeneficiario: null },
    ],
    documentos: [
      { id: 1, operacionId: 10, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 1000, impSaldoInsoluto: 0, estado: "liquidado" },
      { id: 2, operacionId: 11, idDocumento: "doc-2", serie: "A", folio: "1002", numParcialidad: 1, impSaldoAnt: 500, impPagado: 500, impSaldoInsoluto: 0, estado: "liquidado" },
    ],
  };
}

// Valores que muestra la rejilla de Registro, por fila y columna
// (A–H): los que leería quien renderiza. Las filas van en orden
// fechaPago descendente: la operación 10 (15 ene) antes que la 11.
const VALORES_REGISTRO = [
  ["2026-01-15", "03 — Transferencia electrónica de fondos", "MXN", "1000", "OP-1", "Banco A", "••••7890", "••••4321"],
  ["2026-01-10", "01 — Efectivo", "MXN", "500", "OP-2", "—", "••••4444", "—"],
];

function estadoRegistroFixture() {
  return crearEstadoRejilla({
    idsFila: [10, 11],
    columnas: COLUMNAS_REJILLA_REGISTRO,
    hoja: "Registro",
  });
}

function leerRegistro(fila, columna) {
  return VALORES_REGISTRO[fila]?.[columna] ?? "";
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

function renderPestana(pestana, modelo, ediciones = { documentos: {}, operaciones: {} }, extra = {}) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
  tablasHibridoState.pagosEdicionesRejilla = ediciones;
  try {
    const args = {
      pestana,
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
      ...extra,
    };
    // F2 — La rejilla ya no va incrustada en la pestaña: el ayudante
    // dibuja la pestaña y la rejilla de la ventana flotante, como
    // las ve el usuario con la ventana abierta.
    return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
  } finally {
    resetTablasHibridoWorkspace();
  }
}

// --- Columnas de Registro ---------------------------------------------------

test("rejilla registro: las 8 columnas A–H, solo D (monto) y F (banco) editables", () => {
  assert.equal(COLUMNAS_REJILLA_REGISTRO.length, 8, "las 8 columnas reales A–H");
  assert.deepEqual(COLUMNAS_REJILLA_REGISTRO.map((col) => col.clave), ["fechaPago", "formaPago", "moneda", "monto", "numOperacion", "nomBancoOrdExt", "ctaOrdenante", "ctaBeneficiario"]);
  assert.deepEqual(COLUMNAS_REJILLA_REGISTRO.filter((col) => col.editable).map((col) => col.letra), ["D", "F"]);
  assert.equal(COLUMNAS_REJILLA_REGISTRO[3].tipo, "importe", "el monto es importe");
  assert.equal(COLUMNAS_REJILLA_REGISTRO[5].tipo, "texto", "el banco es texto libre");
  assert.ok(COLUMNAS_REJILLA_REGISTRO.every((col) => col.bolsa === "operaciones"), "todas las columnas van a la bolsa de operaciones");
});

test("rejilla registro: fecha, forma, moneda, número de operación y cuentas no se editan", () => {
  const estado = estadoRegistroFixture();
  assert.equal(iniciarEdicion(estado, 0, 3), true, "D (monto) es editable");
  assert.equal(cancelarEdicion(estado), true);
  assert.equal(iniciarEdicion(estado, 0, 5), true, "F (banco) es editable");
  assert.equal(cancelarEdicion(estado), true);
  for (const columna of [0, 1, 2, 4, 6, 7]) {
    assert.equal(iniciarEdicion(estado, 0, columna), false, `la columna ${COLUMNAS_REJILLA_REGISTRO[columna].letra} no es editable`);
  }
});

// --- Edición en Registro ----------------------------------------------------

test("rejilla registro: editar el monto escribe la bolsa de operaciones y entra en el historial", () => {
  const estado = estadoRegistroFixture();
  iniciarEdicion(estado, 0, 3);
  const resultado = confirmarEdicion(estado, "900", 1000);
  assert.deepEqual(resultado, { ok: true, valido: true, etiqueta: "Edición manual en D2" });
  assert.equal(estado.overlay.operaciones[10].monto, "900");
  assert.deepEqual(estado.overlay.documentos, {}, "la bolsa de documentos no se toca");
  assert.equal(estado.deshacer.length, 1);
  assert.equal(estado.registro[0].hoja, "Registro");
  assert.equal(estado.registro[0].celda, "D2");
  assert.equal(estado.registro[0].anterior, 1000);
  assert.equal(estado.registro[0].nuevo, "900");
  assert.equal(estado.registro[0].accion, "Edición manual en D2");
});

test("rejilla registro: editar el banco es texto libre y repetirlo no toca el historial", () => {
  const estado = estadoRegistroFixture();
  iniciarEdicion(estado, 0, 5);
  const resultado = confirmarEdicion(estado, "Banco B", "Banco A");
  assert.deepEqual(resultado, { ok: true, valido: true, etiqueta: "Edición manual en F2" });
  assert.equal(estado.overlay.operaciones[10].nomBancoOrdExt, "Banco B");
  assert.equal(valorEfectivoRejilla(estado.overlay, 10, "nomBancoOrdExt", "Banco A", "registro"), "Banco B");
  iniciarEdicion(estado, 0, 5);
  const repetido = confirmarEdicion(estado, "Banco B", "Banco B");
  assert.equal(repetido.etiqueta, "", "el mismo texto no es un cambio");
  assert.equal(estado.deshacer.length, 1, "sin cambio no hay historial");
  iniciarEdicion(estado, 0, 5);
  const vaciado = confirmarEdicion(estado, "", "Banco B");
  assert.equal(vaciado.ok, true);
  assert.equal(valorEfectivoRejilla(estado.overlay, 10, "nomBancoOrdExt", "Banco B", "registro"), null, "vaciar el banco es sin valor");
});

test("rejilla registro: un monto no válido se guarda crudo, marca la celda y no entra en el modelo", () => {
  const estado = estadoRegistroFixture();
  iniciarEdicion(estado, 0, 3);
  const negativo = confirmarEdicion(estado, "-5", 1000);
  assert.equal(negativo.ok, true);
  assert.equal(negativo.valido, false);
  assert.equal(estado.overlay.operaciones[10].monto, "-5");
  const efectivo = modeloEfectivoPagos(modeloFixture(), estado.overlay);
  assert.equal(efectivo.operaciones[0].monto, null, "el monto no válido no entra en el modelo efectivo");
  assert.equal(efectivo.operaciones[1].monto, 500, "la otra operación no cambia");
});

test("rejilla registro: pegar TSV escribe solo en D y F, y rellenar solo copia D y F", () => {
  const estado = estadoRegistroFixture();
  fijarSeleccionEstado(estado, 0, 3);
  const pegado = pegarTSV(estado, "900\tOP-X\tBanco B");
  assert.equal(pegado.ok, true);
  assert.equal(pegado.celdas, 2, "el monto cae en D y el banco en F; OP-X cae en E (no editable) y se salta sin desplazar el resto");
  assert.equal(estado.overlay.operaciones[10].monto, "900");
  assert.equal(estado.overlay.operaciones[10].nomBancoOrdExt, "Banco B");
  const estado2 = estadoRegistroFixture();
  estado2.seleccion = { r1: 0, c1: 3, r2: 1, c2: 5 };
  const rellenado = rellenarAbajo(estado2, leerRegistro);
  assert.equal(rellenado.ok, true);
  assert.equal(estado2.overlay.operaciones[11].monto, "1000", "el monto se rellena hacia abajo");
  assert.equal(estado2.overlay.operaciones[11].nomBancoOrdExt, "Banco A", "el banco se rellena hacia abajo");
  assert.equal(estado2.overlay.operaciones[11].numOperacion, undefined, "el número de operación no se rellena");
});

function fijarSeleccionEstado(estado, fila, columna) {
  estado.seleccion = { r1: fila, c1: columna, r2: fila, c2: columna };
}

test("rejilla registro: limpiar borra monto y banco y deja las demás; la barra de fórmulas confirma en F", () => {
  const estado = estadoRegistroFixture();
  estado.overlay.operaciones[10] = { monto: "900", nomBancoOrdExt: "Banco B" };
  estado.seleccion = { r1: 0, c1: 0, r2: 0, c2: 7 };
  const limpiado = limpiarSeleccion(estado, leerRegistro);
  assert.equal(limpiado.ok, true);
  assert.equal(limpiado.celdas, 2, "solo monto y banco tenían contenido editable");
  assert.equal(estado.overlay.operaciones[10].monto, "");
  assert.equal(estado.overlay.operaciones[10].nomBancoOrdExt, "");
  const estado2 = estadoRegistroFixture();
  estado2.seleccion = { r1: 0, c1: 5, r2: 0, c2: 5 };
  const fx = aplicarBarraFormulas(estado2, "Banco C", "Banco A");
  assert.deepEqual(fx, { ok: true, valido: true, etiqueta: "Edición desde barra de fórmulas en F2" });
  assert.equal(estado2.overlay.operaciones[10].nomBancoOrdExt, "Banco C");
});

test("rejilla registro: copiar TSV lleva la fila entera, cuentas enmascaradas incluidas", () => {
  const estado = estadoRegistroFixture();
  estado.seleccion = { r1: 0, c1: 0, r2: 0, c2: 7 };
  const tsv = copiarSeleccion(estado, leerRegistro);
  assert.equal(tsv, "2026-01-15\t03 — Transferencia electrónica de fondos\tMXN\t1000\tOP-1\tBanco A\t••••7890\t••••4321");
});

// --- Enmascarado --------------------------------------------------------------

test("registro: las cuentas se muestran enmascaradas y nunca se editan", () => {
  assert.equal(enmascararCuenta("1234567890"), "••••7890");
  assert.equal(enmascararCuenta("1234"), "1234", "4 dígitos o menos se ven tal cual");
  assert.equal(enmascararCuenta(null), null);
  const fila = filasRegistroPagos(modeloFixture())[0];
  assert.equal(textoCeldaRejillaRegistroPagos(fila, 6, {}), "••••7890");
  assert.equal(textoCeldaRejillaRegistroPagos(fila, 7, {}), "••••4321");
  const html = renderPestana("registro", modeloFixture());
  assert.ok(html.includes("••••7890"), "la cuenta ordenante va enmascarada en la rejilla");
  assert.ok(!html.includes("1234567890"), "la cuenta completa no aparece en pantalla");
});

// --- Modelo efectivo con operaciones ------------------------------------------

test("modeloEfectivo: sin ediciones, el modelo efectivo es el cargado (también en operaciones)", () => {
  const modelo = modeloFixture();
  assert.equal(modeloEfectivoPagos(modelo, { documentos: {}, operaciones: {} }), modelo);
});

test("modeloEfectivo: una edición de monto y banco cambia solo esa operación", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: {}, operaciones: { 10: { monto: "900", nomBancoOrdExt: "Banco B" } } });
  assert.notEqual(efectivo, modelo, "el modelo efectivo es una copia");
  assert.equal(efectivo.operaciones[0].monto, 900);
  assert.equal(efectivo.operaciones[0].nomBancoOrdExt, "Banco B");
  assert.equal(efectivo.operaciones[1], modelo.operaciones[1], "la operación sin edición es la misma referencia");
  assert.equal(modelo.operaciones[0].monto, 1000, "el cargado no se muta");
  assert.equal(efectivo.documentos, modelo.documentos, "sin ediciones de documentos, la lista es la misma");
});

test("modeloEfectivo: ediciones de documentos y de operaciones conviven", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: { 1: { impPagado: "800" } }, operaciones: { 11: { monto: "400" } } });
  assert.equal(efectivo.documentos[0].impPagado, 800);
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 200, "el insoluto se recalcula: 1000 − 800");
  assert.equal(efectivo.operaciones[1].monto, 400);
});

// --- Vistas derivadas sobre el efectivo -----------------------------------------

test("resumen: editar el monto en Registro mueve el total pagado y la distribución", () => {
  const modelo = modeloFixture();
  assert.equal(resumenPagos(modelo).totalPagado, 1500);
  const efectivo = modeloEfectivoPagos(modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  const resumen = resumenPagos(efectivo);
  assert.equal(resumen.totalPagado, 1400);
  assert.equal(resumen.distribucionPorFormaPago.find((grupo) => grupo.formaPago === "03").importe, 900);
  const html = renderPestana("resumen", modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  assert.ok(html.includes("$1,400.00"), "el tablero muestra el total efectivo");
});

test("validaciones: editar el monto rompe V1 (su contrato) y la fila queda marcada", () => {
  const modelo = modeloFixture();
  const listaLimpia = computeValidationsPagos(modelo);
  assert.equal(listaLimpia.reglas[0].conError, 0, "el fixture cuadra en V1");
  const efectivo = modeloEfectivoPagos(modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  const lista = computeValidationsPagos(efectivo);
  assert.equal(lista.reglas[0].conError, 1, "V1 juzga el monto efectivo: 900 frente a documentos que suman 1000");
  assert.equal(lista.reglas[0].fallos[0].diferencia, 100);
  const html = renderPestana("registro", modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  assert.ok(html.includes("data-th-pagos-validacion-v1"), "el bloque de V1 se ve junto a la rejilla");
  assert.match(html, /no cuadran/, "el bloque dice que hay operaciones que no cuadran");
  assert.ok(html.includes("V1: documentos suman $1,000.00; diferencia $100.00"), "la fila marca su diferencia exacta");
});

test("libro: editar el monto mueve los asientos derivados del modelo efectivo", () => {
  const modelo = modeloFixture();
  const libro = libroDiarioPagosDesdeModelo(modelo, { rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.deepEqual(libro.totales, { debe: 1500, haber: 1500 });
  const efectivo = modeloEfectivoPagos(modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  const libroEfectivo = libroDiarioPagosDesdeModelo(efectivo, { rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.deepEqual(libroEfectivo.totales, { debe: 1400, haber: 1400 });
  assert.equal(libroEfectivo.balanceado, true);
  const html = renderPestana("libro", modelo, { documentos: {}, operaciones: { 10: { monto: "900" } } });
  assert.ok(html.includes("$1,400.00"), "el libro muestra los totales efectivos");
});

// --- Libro remoto contra edición local ------------------------------------------

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

async function conCargaZip() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  crearSesionPagos("Prueba Paso 8");
  const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
  assert.ok(modelo);
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  return modelo;
}

function htmlLibroZip({ libroRemoto = null } = {}) {
  return renderContenidoPestanaPagos({
    pestana: "libro",
    breadcrumb: breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Prueba Paso 8" }),
    carga: tablasHibridoState.pagosCarga,
    libroRemoto,
  });
}

function filasServidorZip(modelo) {
  const libro = libroDiarioPagosDesdeModelo(modelo, { rfc: "AAA010101AAA", sesion: "Prueba Paso 8" });
  let numero = 0;
  return {
    asientos: libro.asientos.map((asiento) => ({
      ...asiento,
      folio: `F-${Math.floor(numero++ / 2) + 1}`,
    })),
  };
}

test("libro: sin ediciones, las filas del servidor mandan cuando cuadran en número", async () => {
  const modelo = await conCargaZip();
  try {
    tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {} };
    const html = htmlLibroZip({ libroRemoto: filasServidorZip(modelo) });
    assert.ok(html.includes("F-1"), "el folio del servidor se ve");
    assert.ok(html.includes("Libro diario guardado en el servidor"), "la fuente es el servidor");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("libro: con ediciones en Registro, la derivación local manda y el aviso lo dice", async () => {
  const modelo = await conCargaZip();
  try {
    const primera = modelo.operaciones[0];
    const montoNuevo = (primera.monto ?? 0) + 100;
    tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: { [primera.id]: { monto: String(montoNuevo) } } };
    assert.equal(hayEdicionesOperaciones(tablasHibridoState.pagosEdicionesRejilla), true);
    const html = htmlLibroZip({ libroRemoto: filasServidorZip(modelo) });
    assert.ok(!html.includes("F-1"), "el folio del servidor no se ve: sus montos son los viejos");
    assert.ok(html.includes("Con ediciones en la rejilla de Registro"), "el aviso dice que los montos son los vigentes");
    const efectivo = modeloEfectivoPagos(modelo, tablasHibridoState.pagosEdicionesRejilla);
    const esperado = libroDiarioPagosDesdeModelo(efectivo, { rfc: "AAA010101AAA", sesion: "Prueba Paso 8" }).totales.debe;
    assert.ok(html.includes(money(esperado)), "el total es el efectivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Render de Registro como rejilla ----------------------------------------------

test("render: Registro es la rejilla con toolbar, barra de fórmulas y las 8 columnas A–H", () => {
  const html = renderPestana("registro", modeloFixture());
  for (const boton of ["data-th-rejilla-deshacer", "data-th-rejilla-rehacer", "data-th-rejilla-cortar", "data-th-rejilla-copiar", "data-th-rejilla-pegar", "data-th-rejilla-limpiar", "data-th-rejilla-rellenar", "data-th-rejilla-pantalla", "data-th-rejilla-enviar-nora"]) {
    assert.ok(html.includes(boton), `el toolbar trae ${boton}`);
  }
  assert.ok(html.includes("data-th-rejilla-fx"), "la barra de fórmulas está");
  assert.ok(html.includes(">A2<"), "el namebox muestra la celda activa A2");
  for (const titulo of ["Fecha de pago", "Forma de pago", "Moneda", "Monto", "Número de operación", "Banco", "Cuenta ordenante", "Cuenta beneficiaria"]) {
    assert.ok(html.includes(titulo), `la columna ${titulo} está`);
  }
  assert.ok(html.includes("data-th-pagos-registro"), "la tabla conserva el marcador de Registro");
  assert.ok(html.includes("2026-01-15"), "la fila muestra la fecha de pago");
  assert.ok(html.includes("03 — Transferencia electrónica de fondos"), "la fila muestra la forma de pago con su nombre");
  assert.ok(html.includes("data-th-pagos-salto"), "el número de operación sigue siendo el salto a Detalle");
  assert.ok(html.includes("Historial de cambios (0)"), "el historial está bajo la franja, vacío todavía");
});

test("render: una edición de monto y banco se ve en la rejilla y mueve la franja", () => {
  const html = renderPestana("registro", modeloFixture(), { documentos: {}, operaciones: { 10: { monto: "900", nomBancoOrdExt: "Banco B" } } });
  assert.ok(html.includes("is-editada"), "las celdas editadas quedan marcadas");
  assert.match(html, /<td[^>]*>900 <small class="th-pagos-validacion">V1:/, "el monto muestra el valor crudo editado, con su marca V1");
  assert.ok(html.includes("Banco B"), "el banco muestra el texto editado");
  assert.ok(html.includes("Operaciones: <b>2</b>"), "la franja cuenta las operaciones");
  assert.ok(html.includes("Total pagado: <b>$1,400.00</b>"), "la franja suma el monto efectivo");
});

test("render: un monto no válido marca la celda y la píldora marca observaciones", () => {
  const html = renderPestana("registro", modeloFixture(), { documentos: {}, operaciones: { 10: { monto: "abc" } } });
  assert.ok(html.includes("is-invalida"), "la celda no válida queda marcada");
  assert.match(html, /<td[^>]*>abc<\/td>/, "la celda muestra el texto crudo");
  assert.ok(html.includes("1 celda con importe no válido"), "la franja cuenta la celda no válida");
  assert.ok(html.includes("Con observaciones V1–V8"), "la píldora marca observaciones por la celda no válida");
});

test("render: la rejilla de Registro dibuja las marcas V1/V4/V6/V7 como la tabla", () => {
  const modelo = modeloFixture();
  modelo.operaciones[0].formaPago = "77";
  const html = renderPestana("registro", modelo);
  assert.ok(html.includes("V4: clave 77 fuera del catálogo"), "la forma fuera del catálogo se marca junto a la forma de pago");
  assert.ok(html.includes("is-error"), "la fila queda marcada como error");
});

// --- Catálogo: no es tabla de clientes ------------------------------------------

test("catálogo: sigue siendo el catálogo de escenarios, no una tabla de clientes", () => {
  const html = renderPestana("catalogo", modeloFixture(), { documentos: {}, operaciones: { 10: { monto: "900" } } });
  assert.ok(html.includes("data-th-pagos-catalogo"), "la vista del catálogo sigue ahí");
  assert.ok(!html.includes("Catálogo de receptores"), "no hay tabla de clientes del prototipo");
  assert.ok(html.includes("Esta vista no se filtra por usuario, RFC ni sesión"), "la nota del catálogo de escenarios sigue");
});

// --- Historial de cambios ---------------------------------------------------------

test("historial: las entradas llevan hora, hoja, celda y anterior → nuevo, en orden", () => {
  const estado = estadoRegistroFixture();
  iniciarEdicion(estado, 0, 3);
  confirmarEdicion(estado, "900", 1000);
  iniciarEdicion(estado, 0, 5);
  confirmarEdicion(estado, "Banco B", "Banco A");
  assert.equal(estado.registro.length, 2);
  assert.equal(estado.registro[0].hoja, "Registro");
  assert.equal(estado.registro[0].celda, "F2");
  assert.equal(estado.registro[0].anterior, "Banco A");
  assert.equal(estado.registro[0].nuevo, "Banco B");
  assert.match(estado.registro[0].hora, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/, "la hora es ISO");
  const html = renderHistorialCambiosRejilla(estado);
  assert.ok(html.includes("Historial de cambios (2)"), "el bloque cuenta las entradas");
  assert.ok(html.includes("Registro"), "la hoja se ve");
  assert.ok(html.includes("F2"), "la celda se ve");
  assert.ok(html.includes("Banco A → Banco B"), "el cambio anterior → nuevo se ve");
  assert.ok(html.includes("1000 → 900"), "el cambio de monto se ve");
  assert.equal((html.match(/data-th-rejilla-historial-deshacer/g) || []).length, 1, "solo la última acción lleva Deshacer");
});

test("historial: sin entradas, el bloque dice que todavía no hay cambios", () => {
  const html = renderHistorialCambiosRejilla(crearEstadoRejilla({ idsFila: [10] }));
  assert.ok(html.includes("Historial de cambios (0)"));
  assert.ok(html.includes("Todavía no hay cambios en esta sesión."));
});

test("historial: el botón Deshacer está en la entrada que es la cima de la pila", () => {
  const estado = estadoRegistroFixture();
  iniciarEdicion(estado, 0, 3);
  confirmarEdicion(estado, "900", 1000);
  iniciarEdicion(estado, 0, 5);
  confirmarEdicion(estado, "Banco B", "Banco A");
  const html = renderHistorialCambiosRejilla(estado);
  const indiceBoton = html.indexOf("data-th-rejilla-historial-deshacer");
  const indiceF2 = html.indexOf("F2");
  const indiceD2 = html.indexOf("D2");
  assert.ok(indiceBoton > indiceF2, "el botón está en la entrada F2 (la más reciente)");
  assert.ok(indiceBoton < indiceD2, "el botón no está en la entrada D2");
  assert.equal(deshacer(estado).ok, true);
  const htmlTrasDeshacer = renderHistorialCambiosRejilla(estado);
  assert.ok(htmlTrasDeshacer.includes("Historial de cambios (3)"), "deshacer también queda asentado");
  assert.ok(htmlTrasDeshacer.includes("Se deshizo:"), "la entrada de deshacer se ve");
});

// --- Pila compartida ----------------------------------------------------------------

test("pila compartida: deshacer en una pestaña revierte la última edición de la otra", () => {
  const overlay = { documentos: {}, operaciones: {} };
  const detalle = crearEstadoRejilla({ idsFila: [1, 2], overlay, hoja: "Detalle" });
  const registro = crearEstadoRejilla({ idsFila: [10, 11], columnas: COLUMNAS_REJILLA_REGISTRO, overlay, hoja: "Registro" });
  // Vínculo como lo hace la isla: mismas pilas y mismo registro.
  registro.deshacer = detalle.deshacer;
  registro.rehacer = detalle.rehacer;
  registro.registro = detalle.registro;
  iniciarEdicion(registro, 0, 3);
  confirmarEdicion(registro, "900", 1000);
  iniciarEdicion(detalle, 0, 4);
  confirmarEdicion(detalle, "450", 400);
  assert.equal(detalle.deshacer.length, 2, "una sola pila con las dos ediciones");
  assert.equal(registro.registro[0].hoja, "Detalle", "la entrada más reciente es de Detalle");
  assert.equal(registro.registro[1].hoja, "Registro", "la anterior es de Registro");
  assert.equal(deshacer(registro).ok, true, "deshacer desde Registro revierte la última acción, que es de Detalle");
  assert.equal(overlay.documentos[1], undefined, "la edición de Detalle desaparece del overlay");
  assert.equal(overlay.operaciones[10].monto, "900", "el monto de Registro sigue");
  assert.equal(deshacer(detalle).ok, true, "el siguiente deshacer revierte la edición de Registro");
  assert.equal(overlay.operaciones[10], undefined, "la edición de Registro desaparece del overlay");
  assert.equal(rehacer(registro).ok, true, "rehacer devuelve la edición de Registro");
  assert.equal(overlay.operaciones[10].monto, "900");
});

test("pila compartida: al pintar Registro y Detalle, las dos rejillas comparten pilas y registro", () => {
  const modelo = modeloFixture();
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {} };
    const carga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
    // F2 — Pintar las pestañas ya no crea las rejillas: la rejilla
    // de cada hoja se crea al dibujarla en la ventana flotante.
    contenidoRejillaVentanaPagos({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga });
    contenidoRejillaVentanaPagos({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga });
    const detalle = tablasHibridoState.pagosRejilla;
    const registro = tablasHibridoState.pagosRejillaRegistro;
    assert.ok(detalle && registro, "las dos rejillas existen");
    assert.equal(detalle.deshacer, registro.deshacer, "la pila de deshacer es la misma");
    assert.equal(detalle.rehacer, registro.rehacer, "la pila de rehacer es la misma");
    assert.equal(detalle.registro, registro.registro, "el registro de cambios es el mismo");
    assert.equal(detalle.hoja, "Detalle");
    assert.equal(registro.hoja, "Registro");
    assert.equal(detalle.overlay, registro.overlay, "el overlay es el mismo objeto");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Tarjeta de Nora por pestaña activa ------------------------------------------

function renderWorkspacePestana(pestana, modelo) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
  tablasHibridoState.pagosPestana = pestana;
  // F2 — La tarjeta de selección solo se dibuja con la ventana
  // flotante abierta (sin rejilla visible no hay selección viva).
  tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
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

test("tarjeta: en Registro refleja la selección de Registro y el panel va en la ventana", () => {
  const html = renderWorkspacePestana("registro", modeloFixture());
  assert.equal((html.match(/data-th-nora-form/g) || []).length, 1, "un solo formulario de Nora en todo el workspace");
  assert.ok(!html.includes("th-pagos-detalle-layout"), "en Registro no hay layout de Detalle");
  assert.ok(html.includes("Selección actual · Registro"), "la tarjeta nombra la hoja activa");
  assert.ok(html.includes("A2 · 1 celda"), "la tarjeta muestra el rango y el nº de celdas");
});

test("tarjeta: en Detalle refleja la selección de Detalle, y la marca de enviada distingue la hoja", () => {
  const html = renderWorkspacePestana("detalle", modeloFixture());
  assert.ok(html.includes("Selección actual · Detalle"), "la tarjeta nombra Detalle");
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "AAA010101AAA";
    tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
    tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" };
    tablasHibridoState.pagosPestana = "registro";
    tablasHibridoState.pagosSelNoraEnviada = { rango: "A2", celdas: 1, hoja: "Detalle" };
    // F2 — La tarjeta solo se dibuja con la ventana flotante abierta.
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    const htmlRegistro = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(!htmlRegistro.includes("enviada a Nora"), "una selección enviada en Detalle no marca la tarjeta de Registro");
    tablasHibridoState.pagosSelNoraEnviada = { rango: "A2", celdas: 1, hoja: "Registro" };
    const htmlRegistroEnviada = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.ok(htmlRegistroEnviada.includes("enviada a Nora"), "la misma selección enviada en Registro sí marca la tarjeta");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Borrador y Restablecer ---------------------------------------------------------

test("borrador: las ediciones de operaciones sobreviven a guardar y cargar el borrador", () => {
  const storage = almacenamientoFake();
  const ediciones = { documentos: {}, operaciones: { 10: { monto: "900", nomBancoOrdExt: "Banco B" } } };
  const guardado = saveTablasHibridoSession(storage, {
    template: "vacia",
    columns: [],
    period: "all",
    clientId: "",
    pagos: { sesion: null, sesiones: {}, pestana: "registro", filtro: "todas", operacionDetalle: null, validacionesActivas: undefined, carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" }, ediciones, modo: "hibrido" },
  });
  assert.equal(guardado, true);
  const cargado = loadTablasHibridoSession(storage);
  assert.deepEqual(cargado.pagos.ediciones, { ...ediciones, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } });
  assert.equal(pickPagosDraftState({ ediciones }).ediciones.operaciones[10].monto, "900");
});

function almacenamientoFake() {
  const datos = {};
  return {
    getItem: (clave) => (clave in datos ? datos[clave] : null),
    setItem: (clave, valor) => { datos[clave] = String(valor); },
    removeItem: (clave) => { delete datos[clave]; },
  };
}

test("restablecer: vacía el overlay y las dos rejillas, también las ediciones de Registro", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosEdicionesRejilla = { documentos: { 1: { impPagado: "800" } }, operaciones: { 10: { monto: "900" } } };
    tablasHibridoState.pagosRejilla = { seleccion: { r1: 0, c1: 0, r2: 0, c2: 0 } };
    tablasHibridoState.pagosRejillaRegistro = { seleccion: { r1: 0, c1: 0, r2: 0, c2: 0 } };
    limpiarEdicionesRejillaPagos();
    // G3 — Restablecer vacía también los conjuntos de Nora (pins y
    // marcas), así que el overlay queda en su forma completa vacía.
    assert.deepEqual(tablasHibridoState.pagosEdicionesRejilla, { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } });
    assert.equal(tablasHibridoState.pagosRejilla, null);
    assert.equal(tablasHibridoState.pagosRejillaRegistro, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});
