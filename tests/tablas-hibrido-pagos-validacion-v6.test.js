// Fase 2, Paso 17 — V6: fechas coherentes (el pago no precede a la
// factura).
//
// Regla del plan: la FechaPago de una operación no debe ser anterior
// a la fecha de emisión del documento que paga, cuando ambas fechas
// están en los datos cargados. La fecha de emisión de la factura
// (DoctoRelacionado) NO está en los datos cargados — el
// DoctoRelacionado no trae Fecha, el CFDI relacionado no se carga y
// el modelo congelado no la lleva — así que esa comparación no se
// intenta en esta fase. Lo que V6 juzga es el par de fechas que sí
// está en los datos cargados: la FechaPago de la operación contra
// la Fecha de su complemento (el comprobante que documenta el
// pago). Un comprobante no puede emitirse antes del pago que
// documenta: una FechaPago posterior a la Fecha de su complemento
// es el error. La dirección literal del plan (pago anterior a la
// fecha del documento = error) NO se aplica: en los datos cargados
// — incluido el fixture del propio plan, pagos del 5 al 14 de enero
// con comprobantes del 15 — todo pago real precede a su
// comprobante, así que aplicarla marcaría las 11 operaciones del
// fixture y todo dato real normal como error, que es justo el falso
// error que el plan ordena a V6 evitar. El primer test fija ese
// caso: un pago fechado antes que su comprobante cuadra. La
// desviación queda documentada en la cabecera de validations.js y
// en el parche para que Manuel decida.
//
// Los tests que ordena el plan (fechas correctas y un pago fechado
// antes que su factura) van aquí, junto a los bordes: mismo
// instante, un segundo después, sin datos para juzgar (sin
// FechaPago, sin Fecha del complemento, fecha ilegible) y el
// fixture, que debe salir limpio. La regla señala la operación
// exacta con sus dos fechas: cada fallo trae el id interno de la
// operación, su complemento, su número visible, su FechaPago y la
// Fecha del comprobante; el panel muestra la operación infractora,
// no solo un conteo. El juicio es por operación dentro de su propio
// complemento: un pago tardío en un complemento no afecta a los
// pagos de otro.
//
// Los datos de prueba se construyen aquí mismo: modelos a mano y el
// ZIP del fixture del Paso 11 con su hoja de números esperados.
// Este test no escribe ninguna cifra del video como valor esperado
// en el código de producción: los conteos del fixture se leen de la
// hoja o del modelo construido desde el fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  contenidoRejillaVentanaPagos,
  renderContenidoPestanaPagos,
  renderTablaRegistroPagos,
  renderValidacionV6Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV6 } from "../src/tablas-hibrido/pagos/core/validations.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture.
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const modelo = buildPagosModel(parsePagosLote(files));
  return modelo;
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}
// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}


// Un modelo mínimo a mano: complementos con sus pagos.
function modeloDe(complementos, operaciones) {
  return {
    complementos,
    operaciones,
    documentos: [],
    errores: [],
    noAplica: [],
  };
}

function complemento(id, { fecha = "2026-01-15T10:00:00", uuid = `uuid-complemento-${id}`, archivo = `pago-${id}.xml`, operaciones = [] } = {}) {
  return {
    id, archivo, uuid, fecha,
    rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB",
    total: 490, operaciones: operaciones.map((operacion) => operacion.id),
  };
}

function operacion(id, complementoId, { fechaPago = "2026-01-05T09:00:00", formaPago = "03", monto = 490, numOperacion = `OP-2026-${String(id).padStart(3, "0")}` } = {}) {
  return {
    id, complementoId, fechaPago, formaPago,
    moneda: "MXN", monto, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos: [],
  };
}

// El caso del plan, tal como se puede juzgar con los datos
// cargados: un pago fechado antes que su comprobante cuadra. Un
// pago real siempre precede a su comprobante (en el fixture, pagos
// del 5 al 14 de enero con comprobantes del 15): marcarlo como
// error sería el falso error que el plan ordena evitar.
test("V6: un pago fechado antes que su comprobante cuadra (plan)", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-05T09:00:00" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.regla, "V6");
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.operaciones, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

// El caso de error de V6: el comprobante no puede emitirse antes
// del pago que documenta. Un pago fechado después de su
// comprobante es la incoherencia que esta regla señala.
test("V6: un pago fechado después de su comprobante es error (plan)", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-20T09:00:00", numOperacion: "OP-2026-001" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", uuid: "uuid-tardio", operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.operaciones, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos.length, 1);
  assert.equal(resultado.fallos[0].operacionId, 0);
  assert.equal(resultado.fallos[0].complementoId, 0);
  assert.equal(resultado.fallos[0].numOperacion, "OP-2026-001");
  assert.equal(resultado.fallos[0].fechaPago, "2026-01-20T09:00:00");
  assert.equal(resultado.fallos[0].fechaComprobante, "2026-01-15T10:00:00");
  assert.equal(resultado.fallos[0].uuid, "uuid-tardio");
});

test("V6: el mismo instante es coherente (borde)", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-15T10:00:00" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
});

test("V6: un segundo después del comprobante ya es error (borde)", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-15T10:00:01" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].operacionId, 0);
});

test("V6: operación sin FechaPago no se puede juzgar", () => {
  const pago = operacion(0, 0, { fechaPago: null });
  const resultado = validarV6(modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.operaciones, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 1);
  assert.deepEqual(resultado.fallos, []);
});

test("V6: complemento sin Fecha no se puede juzgar", () => {
  const pago = operacion(0, 0);
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: null, operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.noVerificables, 1);
});

test("V6: fecha ilegible no se puede juzgar (no es error)", () => {
  const pago = operacion(0, 0, { fechaPago: "no-es-una-fecha" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.noVerificables, 1);
  assert.equal(resultado.conError, 0);
});

test("V6: modelo sin operaciones no aplica", () => {
  const resultado = validarV6(modeloDe(
    [complemento(0, { operaciones: [] })],
    [],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.operaciones, 0);
  assert.equal(resultado.noVerificables, 0);
});

test("V6: un pago tardío en un complemento no afecta a otro complemento", () => {
  const pagoA = operacion(0, 0, { fechaPago: "2026-01-20T09:00:00" });
  const pagoB = operacion(1, 1, { fechaPago: "2026-01-05T09:00:00" });
  const resultado = validarV6(modeloDe(
    [
      complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pagoA] }),
      complemento(1, { fecha: "2026-01-15T10:00:00", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.operaciones, 2);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos.length, 1);
  assert.equal(resultado.fallos[0].operacionId, 0);
});

test("V6: no cambia el modelo", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-20T09:00:00" });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
  );
  const antes = JSON.stringify(modelo);
  validarV6(modelo);
  assert.equal(JSON.stringify(modelo), antes);
});

test("V6: exige el modelo", () => {
  assert.throws(() => validarV6(null), TypeError);
  assert.throws(() => validarV6({}), TypeError);
  assert.throws(() => validarV6({ complementos: [], operaciones: "no-es-lista" }), TypeError);
  assert.throws(() => validarV6({ complementos: "no-es-lista", operaciones: [] }), TypeError);
});

test("V6: el fixture sale limpio (11 juzgadas, 0 errores)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV6(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.operaciones, ESPERADO.operaciones);
  assert.equal(resultado.correctas, 11);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V6: el bloque nombra la operación infractora con sus dos fechas", () => {
  const pago = operacion(0, 0, { fechaPago: "2026-01-20T09:00:00", numOperacion: "OP-2026-001" });
  const resultado = validarV6(modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pago] })],
    [pago],
  ));
  const bloque = renderValidacionV6Pagos(resultado);
  assert.match(bloque, /data-th-pagos-validacion-v6/);
  assert.match(bloque, /OP-2026-001/);
  assert.match(bloque, /2026-01-20T09:00:00/);
  assert.match(bloque, /2026-01-15T10:00:00/);
  assert.match(bloque, /is-error/);
  const limpio = renderValidacionV6Pagos({ aplica: true, operaciones: 11, correctas: 11, conError: 0, noVerificables: 0, fallos: [] });
  assert.match(limpio, /11 de 11 operaciones cuadran/);
  assert.doesNotMatch(limpio, /is-error/);
  const noAplica = renderValidacionV6Pagos({ aplica: false, operaciones: 0, correctas: 0, conError: 0, noVerificables: 1, fallos: [] });
  assert.match(noAplica, /no aplica/);
  assert.match(renderValidacionV6Pagos(null), /no aplica/);
});

test("V6: Registro marca la fila con el pago tardío (una sola)", () => {
  const pagoA = operacion(0, 0, { fechaPago: "2026-01-20T09:00:00", numOperacion: "OP-2026-001" });
  const pagoB = operacion(1, 0, { fechaPago: "2026-01-05T09:00:00", numOperacion: "OP-2026-002" });
  const modelo = modeloDe(
    [complemento(0, { fecha: "2026-01-15T10:00:00", operaciones: [pagoA, pagoB] })],
    [pagoA, pagoB],
  );
  const resultado = validarV6(modelo);
  const filas = [
    { id: 0, fechaPago: "2026-01-20T09:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-001", nomBancoOrdExt: null, ctaOrdenante: null, ctaBeneficiario: null, complementoId: 0, documentos: [] },
    { id: 1, fechaPago: "2026-01-05T09:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-002", nomBancoOrdExt: null, ctaOrdenante: null, ctaBeneficiario: null, complementoId: 0, documentos: [] },
  ];
  const html = renderTablaRegistroPagos(filas, { v6: resultado });
  assert.equal((html.match(/<tr class="is-error"/g) || []).length, 1);
  assert.match(html, /V6: pago posterior a su comprobante/);
  assert.match(html, /2026-01-15T10:00:00/);
  // Sin el resultado de V6, ninguna fila se marca.
  const sinV6 = renderTablaRegistroPagos(filas);
  assert.doesNotMatch(sinV6, /is-error/);
  assert.doesNotMatch(sinV6, /V6:/);
});

test("V6: Registro muestra V1, V4, V5 y V6 con el fixture, sin marcas", async () => {
  const modelo = await modeloDelFixture();
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(), carga,
  });
  assert.match(html, /data-th-pagos-validacion-v1/);
  assert.match(html, /9 de 9 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v4/);
  assert.match(html, /11 de 11 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v5/);
  assert.match(html, /10 de 10 complementos cuadran/);
  assert.match(html, /data-th-pagos-validacion-v6/);
  assert.match(html, /11 de 11 operaciones cuadran/);
  // G2 — Registro es la rejilla: 2 filas de encabezado (letras A–H
  // + títulos) y 11 de datos, no 1 + 11 como la tabla de solo lectura.
  assert.equal((html.match(/<tr/g) || []).length, 13);
  assert.equal((html.match(/<tr class="is-error"/g) || []).length, 0);
  assert.equal((html.match(/<tr class="is-aviso"/g) || []).length, 0);

  // Un pago manipulado en memoria (su FechaPago después de su
  // comprobante): el bloque V6 nombra su operación y su fila queda
  // marcada junto a la fecha de pago, una sola.
  const manipulado = await modeloDelFixture();
  const operacionTardia = manipulado.operaciones[0];
  operacionTardia.fechaPago = "2026-02-01T09:00:00";
  const htmlManipulado = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", modelo: manipulado },
  });
  assert.match(htmlManipulado, /data-th-pagos-validacion-v6/);
  assert.match(htmlManipulado, /1 de 11 operaciones no cuadran/);
  // La primera operación del fixture es en efectivo y no trae
  // número de operación: el bloque la nombra como "sin número de
  // operación" y su fila queda marcada igual.
  assert.match(htmlManipulado, /sin número de operación/);
  assert.equal((htmlManipulado.match(/<tr class="is-error"/g) || []).length, 1);
  assert.match(htmlManipulado, /V6: pago posterior a su comprobante/);
});

test("V6: una operación con error de V1 y de V6 lleva ambas marcas", async () => {
  const modelo = await modeloDelFixture();
  // La primera operación del fixture tiene documentos que suman su
  // monto (V1 cuadra). Se descuadra su documento en memoria y se
  // atrasa su pago: V1 la marca junto al monto y V6 junto a la
  // fecha; la fila es is-error por ambos.
  const operacionAfectada = modelo.operaciones[0];
  operacionAfectada.fechaPago = "2026-02-01T09:00:00";
  const documento = modelo.documentos.find((d) => d.operacionId === operacionAfectada.id);
  documento.impPagado = Math.round((documento.impPagado + 1) * 100) / 100;
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(), carga,
  });
  assert.match(html, /data-th-pagos-validacion-v1/);
  assert.match(html, /data-th-pagos-validacion-v6/);
  assert.equal((html.match(/<tr class="is-error"/g) || []).length, 1);
  assert.match(html, /V1: documentos suman/);
  assert.match(html, /V6: pago posterior a su comprobante/);
});
