// Fase 2, Paso 16 — V5: el total del complemento iguala la suma de
// sus pagos.
//
// Regla del plan: por cada complemento, su total (MontoTotalPagos
// del nodo Totales) debe igualar la suma de los Monto de sus
// subnodos Pago dentro de la tolerancia única de defaults.js. El
// plan la numera V5; en el spec §9 es también la V5 ("Totales del
// complemento"), misma numeración en ambos. Los tests que ordena el
// plan (complemento de un pago y complemento multi-pago, uno
// correcto y uno descuadrado por $0.05) van aquí, junto a los
// bordes: dentro de la tolerancia, en el borde, sin datos para
// juzgar (complemento sin total, sin pagos, con un pago sin Monto)
// y el fixture, que debe salir limpio. La regla señala el
// complemento exacto con su diferencia exacta: cada fallo trae el
// id interno del complemento, su UUID, su archivo, el total, la
// suma de sus pagos y la diferencia; el panel muestra el
// complemento infractor, no solo un conteo. El descuadre se señala
// en el complemento, no en las operaciones: V5 no marca ninguna
// fila de Registro, porque el error es del total del complemento y
// no de un pago concreto. El juicio es solo dentro del mismo
// complemento: nunca se suman pagos de complementos distintos.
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
  renderContenidoPestanaPagos,
  renderValidacionV5Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV5 } from "../src/tablas-hibrido/pagos/core/validations.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";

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

function complemento(id, { total = 490, uuid = `uuid-complemento-${id}`, archivo = `pago-${id}.xml`, operaciones = [] } = {}) {
  return {
    id, archivo, uuid, fecha: "2026-01-14T10:00:00",
    rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB",
    total, operaciones: operaciones.map((operacion) => operacion.id),
  };
}

function operacion(id, complementoId, { monto = 490, numOperacion = `OP-2026-${String(id).padStart(3, "0")}` } = {}) {
  return {
    id, complementoId, fechaPago: "2026-01-14T10:00:00", formaPago: "03",
    moneda: "MXN", monto, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos: [],
  };
}

// Los dos casos del plan: complemento de un pago y multi-pago.
test("V5: un complemento de un solo pago que cuadra", () => {
  const pago = operacion(0, 0, { monto: 490 });
  const resultado = validarV5(modeloDe([complemento(0, { total: 490, operaciones: [pago] })], [pago]));
  assert.equal(resultado.regla, "V5");
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V5: un complemento multi-pago que cuadra (300 + 190 = 490)", () => {
  const pagoA = operacion(0, 0, { monto: 300 });
  const pagoB = operacion(1, 0, { monto: 190 });
  const resultado = validarV5(modeloDe(
    [complemento(0, { total: 490, operaciones: [pagoA, pagoB] })],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
});

test("V5: complemento multi-pago descuadrado por $0.05 (plan)", () => {
  const pagoA = operacion(0, 0, { monto: 300 });
  const pagoB = operacion(1, 0, { monto: 189.95 });
  const resultado = validarV5(modeloDe(
    [complemento(0, { total: 490, uuid: "uuid-descuadrado", operaciones: [pagoA, pagoB] })],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos.length, 1);
  assert.equal(resultado.fallos[0].complementoId, 0);
  assert.equal(resultado.fallos[0].uuid, "uuid-descuadrado");
  assert.equal(resultado.fallos[0].total, 490);
  assert.equal(resultado.fallos[0].sumaPagos, 489.95);
  assert.equal(resultado.fallos[0].diferencia, -0.05);
});

test("V5: complemento de un pago descuadrado por $0.05 al otro lado", () => {
  const pago = operacion(0, 0, { monto: 490 });
  const resultado = validarV5(modeloDe([complemento(0, { total: 489.95, operaciones: [pago] })], [pago]));
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].sumaPagos, 490);
  assert.equal(resultado.fallos[0].total, 489.95);
  assert.equal(resultado.fallos[0].diferencia, 0.05);
});

test("V5: diferencia en el borde de la tolerancia cuadra (inclusiva)", () => {
  // 489.99 contra 490.00 es exactamente -0.01 tras redondear a
  // centavos: el borde es inclusivo, como en V1 y V2.
  const enBorde = operacion(0, 0, { monto: 489.99 });
  const exacto = operacion(1, 1, { monto: 490 });
  const resultado = validarV5(modeloDe(
    [
      complemento(0, { total: 490, operaciones: [enBorde] }),
      complemento(1, { total: 490, operaciones: [exacto] }),
    ],
    [enBorde, exacto],
  ));
  assert.equal(resultado.complementos, 2);
  assert.equal(resultado.correctas, 2);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.fallos.length, 0);
});

test("V5: diferencia fuera de la tolerancia es error", () => {
  const pago = operacion(0, 0, { monto: 490 });
  const resultado = validarV5(modeloDe(
    [complemento(0, { total: 490 + PAGOS_DEFAULTS.tolerancia * 2, operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].diferencia, -0.02);
});

test("V5: complemento sin total no se puede juzgar", () => {
  const pago = operacion(0, 0, { monto: 490 });
  const resultado = validarV5(modeloDe([complemento(0, { total: null, operaciones: [pago] })], [pago]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 1);
});

test("V5: complemento sin pagos no se puede juzgar", () => {
  const resultado = validarV5(modeloDe([complemento(0, { total: 0, operaciones: [] })], []));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.noVerificables, 1);
});

test("V5: pago sin Monto deja su complemento sin juzgar", () => {
  const pago = operacion(0, 0, { monto: null });
  const resultado = validarV5(modeloDe([complemento(0, { total: 490, operaciones: [pago] })], [pago]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.noVerificables, 1);
});

test("V5: modelo sin complementos no aplica", () => {
  const resultado = validarV5(modeloDe([], []));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.noVerificables, 0);
});

test("V5: no hay sumas cruzadas entre complementos", () => {
  // Dos errores opuestos (+10 y -10) que se cancelarían si se
  // sumara todo junto: cada complemento se juzga solo con sus
  // pagos, así que ambos son errores.
  const pagoA = operacion(0, 0, { monto: 490 });
  const pagoB = operacion(1, 1, { monto: 500 });
  const resultado = validarV5(modeloDe(
    [
      complemento(0, { total: 500, operaciones: [pagoA] }),
      complemento(1, { total: 490, operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.complementos, 2);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 2);
  assert.equal(resultado.fallos[0].diferencia, -10);
  assert.equal(resultado.fallos[1].diferencia, 10);
});

test("V5: no cambia el modelo", () => {
  const pagoA = operacion(0, 0, { monto: 300 });
  const pagoB = operacion(1, 0, { monto: 190 });
  const modelo = modeloDe([complemento(0, { total: 490, operaciones: [pagoA, pagoB] })], [pagoA, pagoB]);
  const antes = JSON.stringify(modelo);
  validarV5(modelo);
  assert.equal(JSON.stringify(modelo), antes);
});

test("V5: exige el modelo", () => {
  assert.throws(() => validarV5(null), TypeError);
  assert.throws(() => validarV5({}), TypeError);
  assert.throws(() => validarV5({ complementos: [], operaciones: "no-lista" }), TypeError);
  assert.throws(() => validarV5({ complementos: "no-lista", operaciones: [] }), TypeError);
});

test("V5: el fixture sale limpio (10 juzgados, 5 sin datos)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV5(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, ESPERADO.complementos - 5);
  assert.equal(resultado.correctas, 10);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 5);
  assert.deepEqual(resultado.fallos, []);
});

test("V5: el bloque nombra el complemento infractor con su diferencia", () => {
  const pagoA = operacion(0, 0, { monto: 300 });
  const pagoB = operacion(1, 0, { monto: 189.95 });
  const resultado = validarV5(modeloDe(
    [complemento(0, { total: 490, uuid: "uuid-descuadrado", operaciones: [pagoA, pagoB] })],
    [pagoA, pagoB],
  ));
  const bloque = renderValidacionV5Pagos(resultado);
  assert.match(bloque, /data-th-pagos-validacion-v5/);
  assert.match(bloque, /uuid-descuadrado/);
  assert.match(bloque, /489\.95/);
  assert.match(bloque, /490\.00/);
  assert.match(bloque, /is-error/);
  const limpio = renderValidacionV5Pagos({ aplica: true, complementos: 10, correctas: 10, conError: 0, noVerificables: 5, fallos: [] });
  assert.match(limpio, /10 de 10 complementos cuadran/);
  assert.match(limpio, /5 sin datos para revisar/);
  assert.doesNotMatch(limpio, /is-error/);
  const noAplica = renderValidacionV5Pagos({ aplica: false, complementos: 0, correctas: 0, conError: 0, noVerificables: 1, fallos: [] });
  assert.match(noAplica, /no aplica/);
  assert.match(renderValidacionV5Pagos(null), /no aplica/);
});

test("V5: Registro muestra V1, V4 y V5 con el fixture, y el descuadre no marca filas", async () => {
  const modelo = await modeloDelFixture();
  const carga = { estado: "lista", modelo };
  const html = renderContenidoPestanaPagos({
    pestana: "registro", breadcrumb: breadcrumbCompleto(), carga,
  });
  assert.match(html, /data-th-pagos-validacion-v1/);
  assert.match(html, /9 de 9 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v4/);
  assert.match(html, /11 de 11 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v5/);
  assert.match(html, /10 de 10 complementos cuadran/);
  assert.match(html, /5 sin datos para revisar/);

  // Un complemento descuadrado en memoria: el bloque V5 nombra su
  // UUID, pero ninguna fila de Registro queda marcada por V5: el
  // descuadre es del complemento, no de las operaciones.
  const manipulado = await modeloDelFixture();
  const conPagos = manipulado.complementos.find((c) => c.operaciones.length > 0);
  conPagos.total = Math.round((conPagos.total + 0.05) * 100) / 100;
  const htmlManipulado = renderContenidoPestanaPagos({
    pestana: "registro", breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", modelo: manipulado },
  });
  assert.match(htmlManipulado, /data-th-pagos-validacion-v5/);
  assert.match(htmlManipulado, new RegExp(conPagos.uuid));
  assert.match(htmlManipulado, /1 de 10 complementos no cuadran/);
  assert.equal((htmlManipulado.match(/<tr class="is-error"/g) || []).length, 0);
  assert.equal((htmlManipulado.match(/<tr class="is-aviso"/g) || []).length, 0);
});
