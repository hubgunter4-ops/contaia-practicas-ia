// Fase 4, Paso 1 — KPIs del Resumen como funciones puras; Paso 2 —
// distribución por forma de pago.
//
// `aggregate.js` recibe el modelo y devuelve los KPI: número de
// complementos, CFDI relacionados, operaciones, documentos, total
// pagado, documentos liquidados y con saldo, más la distribución
// por forma de pago (conteo, importe y porcentaje por clave).
// Cada KPI es una función pequeña con su test contra el fixture,
// y los bordes (modelo vacío, duplicados, monedas, documentos sin
// estado) con modelos a mano.
//
// Los números del fixture se leen SIEMPRE de la hoja
// tests/fixtures/pagos-demo.esperado.json: este test no escribe
// ninguna cifra del video como valor esperado. Los modelos a mano
// usan importes de ejemplo (100, 50, 0.07) que no son cifras del
// fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  contarCfdiRelacionados,
  contarComplementos,
  contarDocumentos,
  contarDocumentosConSaldo,
  contarDocumentosLiquidados,
  contarOperaciones,
  distribucionPorFormaPago,
  excluirDuplicados,
  resumenPagos,
  totalPagado,
  totalPagadoPorMoneda,
} from "../src/tablas-hibrido/pagos/core/aggregate.js";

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

// El mismo XML dos veces en una sesión (mismo patrón que el test
// de V7): el modelo trae el mismo UUID dos veces y el segundo es
// la copia duplicada que aggregate.js debe excluir de los conteos.
async function modeloConDuplicado() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const base = buildPagosModel(parsePagosLote(files));
  const conPagos = base.complementos.find((c) => c.operaciones.length > 0);
  const texto = files.find((f) => f.name === conPagos.archivo).text;
  const duplicados = [...files, { name: "pago-duplicado.xml", text: texto }];
  return buildPagosModel(parsePagosLote(duplicados));
}

// Un modelo mínimo a mano: las tres tablas con sus enlaces por id
// interno, como los construye buildPagosModel.
function modeloDe(complementos, operaciones, documentos) {
  return {
    complementos,
    operaciones,
    documentos,
    errores: [],
    noAplica: [],
  };
}

function complemento(id, { uuid = `uuid-complemento-${id}`, archivo = `pago-${id}.xml`, operaciones = [] } = {}) {
  return {
    id,
    archivo,
    uuid,
    fecha: "2026-01-15T10:00:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: null,
    operaciones: operaciones.map((operacion) => operacion.id),
  };
}

function operacion(id, complementoId, { formaPago = "03", moneda = "MXN", monto = 100, documentos = [] } = {}) {
  return {
    id,
    complementoId,
    fechaPago: "2026-01-05T09:00:00",
    formaPago,
    moneda,
    monto,
    numOperacion: `OP-2026-${String(id).padStart(3, "0")}`,
    rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null,
    ctaOrdenante: null,
    rfcEmisorCtaBen: null,
    ctaBeneficiario: null,
    documentos: documentos.map((documento) => documento.id),
  };
}

// La distribución del fixture, leída del esperado: las filas de
// porFormaPago ordenadas por clave, con la moneda del esperado.
function distribucionEsperada() {
  return Object.entries(ESPERADO.porFormaPago)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([formaPago, fila]) => ({
      formaPago,
      moneda: ESPERADO.moneda,
      operaciones: fila.operaciones,
      importe: fila.importe,
      porcentaje: fila.porcentaje,
    }));
}

function documento(id, operacionId, { idDocumento = `id-documento-${id}`, estado = "liquidado", ant = 0, pagado = 0, insoluto = 0 } = {}) {
  return {
    id,
    operacionId,
    idDocumento,
    serie: null,
    folio: null,
    monedaDR: "MXN",
    numParcialidad: 1,
    impSaldoAnt: ant,
    impPagado: pagado,
    impSaldoInsoluto: insoluto,
    estado,
  };
}

// Congela un valor en profundidad: si aggregate.js mutara el
// modelo, el acceso en modo estricto lanzaría TypeError.
function congelarProfundo(valor) {
  if (valor && typeof valor === "object") {
    for (const v of Object.values(valor)) congelarProfundo(v);
    Object.freeze(valor);
  }
  return valor;
}

test("aggregate: resumenPagos del fixture da los 7 KPI del esperado, exactos", async () => {
  const modelo = await modeloDelFixture();
  assert.deepEqual(resumenPagos(modelo), {
    complementos: ESPERADO.complementos,
    cfdiRelacionados: ESPERADO.cfdiRelacionados,
    operaciones: ESPERADO.operaciones,
    documentos: ESPERADO.documentos,
    totalPagado: ESPERADO.totalPagado,
    totalPagadoPorMoneda: { [ESPERADO.moneda]: ESPERADO.totalPagado },
    liquidados: ESPERADO.estados.liquidado,
    conSaldo: ESPERADO.estados.conSaldo,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: distribucionEsperada(),
  });
});

test("aggregate: cada KPI por separado coincide con el esperado del fixture", async () => {
  const modelo = await modeloDelFixture();
  assert.equal(contarComplementos(modelo), ESPERADO.complementos);
  assert.equal(contarCfdiRelacionados(modelo), ESPERADO.cfdiRelacionados);
  assert.equal(contarOperaciones(modelo), ESPERADO.operaciones);
  assert.equal(contarDocumentos(modelo), ESPERADO.documentos);
  assert.equal(totalPagado(modelo), ESPERADO.totalPagado);
  assert.deepEqual(totalPagadoPorMoneda(modelo), {
    [ESPERADO.moneda]: ESPERADO.totalPagado,
  });
  assert.equal(contarDocumentosLiquidados(modelo), ESPERADO.estados.liquidado);
  assert.equal(contarDocumentosConSaldo(modelo), ESPERADO.estados.conSaldo);
});

// Fase 4, Paso 2 — distribución por forma de pago.

test("aggregate: la distribución del fixture reproduce el esperado al centavo y al punto (plan)", async () => {
  const modelo = await modeloDelFixture();
  assert.deepEqual(distribucionPorFormaPago(modelo), distribucionEsperada());
  // Cada fila por separado: clave, conteo, importe y porcentaje.
  const porClave = Object.fromEntries(
    distribucionPorFormaPago(modelo).map((fila) => [fila.formaPago, fila]),
  );
  for (const [clave, fila] of Object.entries(ESPERADO.porFormaPago)) {
    assert.equal(porClave[clave].operaciones, fila.operaciones);
    assert.equal(porClave[clave].importe, fila.importe);
    assert.equal(porClave[clave].porcentaje, fila.porcentaje);
    assert.equal(porClave[clave].moneda, ESPERADO.moneda);
  }
  assert.equal(resumenPagos(modelo).distribucionPorFormaPago.length, 3);
});

test("aggregate: los porcentajes no se ajustan para sumar 100 (plan)", () => {
  const pagos = [
    operacion(0, 0, { formaPago: "01", monto: 100 }),
    operacion(1, 0, { formaPago: "02", monto: 100 }),
    operacion(2, 0, { formaPago: "03", monto: 100 }),
  ];
  const modelo = modeloDe([complemento(0, { operaciones: pagos })], pagos, []);
  const distribucion = distribucionPorFormaPago(modelo);
  // Tres tercios exactos: cada uno 33.33, y la suma 99.99 se queda
  // así: corregirla a 100 sería decorar, no calcular.
  assert.deepEqual(
    distribucion.map((fila) => fila.porcentaje),
    [33.33, 33.33, 33.33],
  );
  assert.equal(
    distribucion.reduce((suma, fila) => suma + fila.porcentaje, 0),
    99.99,
  );
});

test("aggregate: una clave fuera del catálogo agrupa igual: la distribución cuenta lo que hay (V4 juzga)", () => {
  const pagoDesconocido = operacion(0, 0, { formaPago: "77", monto: 100 });
  const pagoConocido = operacion(1, 1, { formaPago: "03", monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoDesconocido] }),
      complemento(1, { operaciones: [pagoConocido] }),
    ],
    [pagoDesconocido, pagoConocido],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 50 },
    { formaPago: "77", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 50 },
  ]);
});

// Fase 4, Paso 9 — Una clave como número se agrupa con su forma
// canónica de dos dígitos, como el workbook la escribe en Registro
// (Paso 8): sin esto, el agregado agruparía un 3 numérico bajo el
// número mientras Registro lo mostraría como "03" y el COUNTIFS del
// Resumen lo contaría en la fila "03". Una clave de texto de un
// dígito se respeta tal cual ("3" no es "03": V4 la juzga así).
test("aggregate: una clave numérica agrupa bajo su forma canónica de dos dígitos", () => {
  const pagoNumerico = operacion(0, 0, { formaPago: 3, monto: 100 });
  const pagoTexto = operacion(1, 1, { formaPago: "03", monto: 100 });
  const pagoUnDigito = operacion(2, 2, { formaPago: "3", monto: 50 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoNumerico] }),
      complemento(1, { operaciones: [pagoTexto] }),
      complemento(2, { operaciones: [pagoUnDigito] }),
    ],
    [pagoNumerico, pagoTexto, pagoUnDigito],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "03", moneda: "MXN", operaciones: 2, importe: 200, porcentaje: 80 },
    { formaPago: "3", moneda: "MXN", operaciones: 1, importe: 50, porcentaje: 20 },
  ]);
  // Y un número fuera de 1–99 o no entero no es clave: no tiene fila.
  const pagoInvalido = operacion(0, 0, { formaPago: 0, monto: 100 });
  const modeloInvalido = modeloDe(
    [complemento(0, { operaciones: [pagoInvalido] })],
    [pagoInvalido],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modeloInvalido), []);
});

test("aggregate: una operación sin forma de pago no tiene fila en la distribución", () => {
  const pagoSinForma = operacion(0, 0, { formaPago: null, monto: 100 });
  const pagoConForma = operacion(1, 1, { formaPago: "03", monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoSinForma] }),
      complemento(1, { operaciones: [pagoConForma] }),
    ],
    [pagoSinForma, pagoConForma],
    [],
  );
  // Las dos operaciones cuentan y su importe está en el total, pero
  // solo la que trae clave tiene fila.
  assert.equal(contarOperaciones(modelo), 2);
  assert.equal(totalPagado(modelo), 200);
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 50 },
  ]);
});

test("aggregate: una operación sin importe cuenta en su fila con importe 0 y porcentaje 0", () => {
  const pagoSinMonto = operacion(0, 0, { formaPago: "01", monto: null });
  const pagoConMonto = operacion(1, 1, { formaPago: "01", monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoSinMonto] }),
      complemento(1, { operaciones: [pagoConMonto] }),
    ],
    [pagoSinMonto, pagoConMonto],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "01", moneda: "MXN", operaciones: 2, importe: 100, porcentaje: 100 },
  ]);
});

test("aggregate: los duplicados V7 no entran en la distribución", async () => {
  const modelo = await modeloConDuplicado();
  assert.deepEqual(distribucionPorFormaPago(modelo), distribucionEsperada());
  assert.deepEqual(
    resumenPagos(modelo).distribucionPorFormaPago,
    distribucionEsperada(),
  );
});

test("aggregate: con varias monedas, cada fila lleva su porcentaje sobre el total de su moneda (V8)", () => {
  const pagoMxn01 = operacion(0, 0, { formaPago: "01", moneda: "MXN", monto: 50 });
  const pagoMxn03 = operacion(1, 1, { formaPago: "03", moneda: "MXN", monto: 100 });
  const pagoUsd03 = operacion(2, 2, { formaPago: "03", moneda: "USD", monto: 200 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoMxn01] }),
      complemento(1, { operaciones: [pagoMxn03] }),
      complemento(2, { operaciones: [pagoUsd03] }),
    ],
    [pagoMxn01, pagoMxn03, pagoUsd03],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "01", moneda: "MXN", operaciones: 1, importe: 50, porcentaje: 33.33 },
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 66.67 },
    { formaPago: "03", moneda: "USD", operaciones: 1, importe: 200, porcentaje: 100 },
  ]);
  // El total único no existe con dos monedas, pero la distribución
  // sigue siendo completa: cada moneda se reparte entre sus formas.
  assert.equal(totalPagado(modelo), null);
});

test("aggregate: un importe sin moneda conocida tiene fila con su importe y porcentaje null", () => {
  const pagoSinMoneda = operacion(0, 0, { formaPago: "03", moneda: null, monto: 100 });
  const pagoMxn = operacion(1, 1, { formaPago: "03", moneda: "MXN", monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoSinMoneda] }),
      complemento(1, { operaciones: [pagoMxn] }),
    ],
    [pagoSinMoneda, pagoMxn],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 100 },
    { formaPago: "03", moneda: null, operaciones: 1, importe: 100, porcentaje: null },
  ]);
  // La fila sin moneda no mueve el porcentaje de la fila con moneda.
  assert.equal(totalPagado(modelo), null);
});

test("aggregate: con el total de la moneda en cero, el porcentaje es null, no un cero inventado", () => {
  const pagoSinMonto = operacion(0, 0, { formaPago: "03", monto: null });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pagoSinMonto] })],
    [pagoSinMonto],
    [],
  );
  assert.deepEqual(distribucionPorFormaPago(modelo), [
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 0, porcentaje: null },
  ]);
});

test("aggregate: con el modelo vacío, todos los KPI en cero sin errores (plan)", () => {
  const modelo = modeloDe([], [], []);
  assert.deepEqual(resumenPagos(modelo), {
    complementos: 0,
    cfdiRelacionados: 0,
    operaciones: 0,
    documentos: 0,
    totalPagado: 0,
    totalPagadoPorMoneda: {},
    liquidados: 0,
    conSaldo: 0,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [],
  });
  assert.equal(totalPagado(modelo), 0);
  assert.deepEqual(totalPagadoPorMoneda(modelo), {});
  assert.deepEqual(distribucionPorFormaPago(modelo), []);
});

test("aggregate: un complemento sin operaciones cuenta, y sus KPI en cero", () => {
  const modelo = modeloDe([complemento(0, { operaciones: [] })], [], []);
  assert.equal(contarComplementos(modelo), 1);
  assert.equal(contarOperaciones(modelo), 0);
  assert.equal(contarDocumentos(modelo), 0);
  assert.equal(totalPagado(modelo), 0);
  assert.deepEqual(resumenPagos(modelo).totalPagadoPorMoneda, {});
});

test("aggregate: el mismo XML dos veces excluye la segunda copia de todos los KPI (V7)", async () => {
  const modelo = await modeloConDuplicado();
  assert.equal(modelo.complementos.length, ESPERADO.complementos + 1);
  const resumen = resumenPagos(modelo);
  assert.equal(resumen.complementos, ESPERADO.complementos);
  assert.equal(resumen.cfdiRelacionados, ESPERADO.cfdiRelacionados);
  assert.equal(resumen.operaciones, ESPERADO.operaciones);
  assert.equal(resumen.documentos, ESPERADO.documentos);
  assert.equal(resumen.totalPagado, ESPERADO.totalPagado);
  assert.equal(resumen.liquidados, ESPERADO.estados.liquidado);
  assert.equal(resumen.conSaldo, ESPERADO.estados.conSaldo);
  assert.equal(resumen.duplicadosExcluidos, 1);
  const { excluidos } = excluirDuplicados(modelo);
  assert.equal(excluidos.length, 1);
  assert.equal(excluidos[0].archivo, "pago-duplicado.xml");
  assert.equal(excluidos[0].complementoId, modelo.complementos[modelo.complementos.length - 1].id);
});

test("aggregate: el UUID no distingue mayúsculas: la copia en minúsculas se excluye (V7)", () => {
  const pagoA = operacion(0, 0, { monto: 100 });
  const pagoB = operacion(1, 1, { monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { uuid: "AAAAAAAA-1111-2222-3333-444444444444", operaciones: [pagoA] }),
      complemento(1, { uuid: "aaaaaaaa-1111-2222-3333-444444444444", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
    [],
  );
  assert.equal(contarComplementos(modelo), 1);
  assert.equal(contarOperaciones(modelo), 1);
  assert.equal(totalPagado(modelo), 100);
  assert.equal(resumenPagos(modelo).duplicadosExcluidos, 1);
});

test("aggregate: dos complementos sin UUID cuentan los dos: sin UUID no hay duplicado (V7)", () => {
  const pagoA = operacion(0, 0, { monto: 100 });
  const pagoB = operacion(1, 1, { monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { uuid: null, operaciones: [pagoA] }),
      complemento(1, { uuid: null, operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
    [],
  );
  assert.equal(contarComplementos(modelo), 2);
  assert.equal(contarOperaciones(modelo), 2);
  assert.equal(totalPagado(modelo), 200);
  assert.equal(resumenPagos(modelo).duplicadosExcluidos, 0);
});

test("aggregate: excluirDuplicados devuelve el modelo sin copias y la lista de excluidos", () => {
  const pagoA = operacion(0, 0, { monto: 100 });
  const pagoB = operacion(1, 1, { monto: 100 });
  const doctoA = documento(0, 0, { idDocumento: "doc-a" });
  pagoA.documentos = [0];
  const modelo = modeloDe(
    [
      complemento(0, { uuid: "uuid-compartido", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-compartido", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
    [doctoA],
  );
  const { modelo: sinDuplicados, excluidos } = excluirDuplicados(modelo);
  assert.deepEqual(sinDuplicados.complementos.map((c) => c.id), [0]);
  assert.deepEqual(sinDuplicados.operaciones.map((o) => o.id), [0]);
  assert.deepEqual(sinDuplicados.documentos.map((d) => d.id), [0]);
  assert.deepEqual(excluidos, [
    { complementoId: 1, uuid: "uuid-compartido", archivo: "pago-1.xml" },
  ]);
  // El modelo de entrada no se muta.
  assert.equal(modelo.complementos.length, 2);
  assert.equal(modelo.operaciones.length, 2);
});

test("aggregate: dos parcialidades de la misma factura son dos documentos de un solo CFDI", () => {
  const docto1 = documento(0, 0, { idDocumento: "factura-unica" });
  const docto2 = documento(1, 0, { idDocumento: "factura-unica" });
  const pago = operacion(0, 0, { monto: 100, documentos: [docto1, docto2] });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
    [docto1, docto2],
  );
  assert.equal(contarDocumentos(modelo), 2);
  assert.equal(contarCfdiRelacionados(modelo), 1);
  assert.equal(resumenPagos(modelo).cfdiRelacionados, 1);
});

test("aggregate: un documento sin IdDocumento no es un CFDI relacionado", () => {
  const docto = documento(0, 0, { idDocumento: null });
  const pago = operacion(0, 0, { monto: 100, documentos: [docto] });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
    [docto],
  );
  assert.equal(contarDocumentos(modelo), 1);
  assert.equal(contarCfdiRelacionados(modelo), 0);
});

test("aggregate: dos monedas no se suman: totalPagado null y totales por moneda (V8)", () => {
  const pagoMxn = operacion(0, 0, { moneda: "MXN", monto: 100 });
  const pagoUsd = operacion(1, 1, { moneda: "USD", monto: 50 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoMxn] }),
      complemento(1, { operaciones: [pagoUsd] }),
    ],
    [pagoMxn, pagoUsd],
    [],
  );
  assert.equal(totalPagado(modelo), null);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { MXN: 100, USD: 50 });
  assert.equal(resumenPagos(modelo).totalPagado, null);
  // Los conteos no dependen de la moneda: las dos operaciones cuentan.
  assert.equal(contarOperaciones(modelo), 2);
});

test("aggregate: una sola moneda distinta de MXN también da un total único", () => {
  const pagoUsd = operacion(0, 0, { moneda: "USD", monto: 50 });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pagoUsd] })],
    [pagoUsd],
    [],
  );
  assert.equal(totalPagado(modelo), 50);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { USD: 50 });
});

test("aggregate: la moneda no distingue mayúsculas: mxn y MXN son la misma moneda (V8)", () => {
  const pagoA = operacion(0, 0, { moneda: "MXN", monto: 100 });
  const pagoB = operacion(1, 1, { moneda: "mxn", monto: 50 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoA] }),
      complemento(1, { operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
    [],
  );
  assert.equal(totalPagado(modelo), 150);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { MXN: 150 });
});

test("aggregate: un importe sin moneda conocida no se suma ni se inventa su moneda", () => {
  const pagoMxn = operacion(0, 0, { moneda: "MXN", monto: 100 });
  const pagoSinMoneda = operacion(1, 1, { moneda: null, monto: 50 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoMxn] }),
      complemento(1, { operaciones: [pagoSinMoneda] }),
    ],
    [pagoMxn, pagoSinMoneda],
    [],
  );
  assert.equal(contarOperaciones(modelo), 2);
  assert.equal(totalPagado(modelo), null);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { MXN: 100 });
});

test("aggregate: una operación sin importe cuenta como operación pero no entra en el total", () => {
  const pagoSinMonto = operacion(0, 0, { monto: null });
  const pagoMxn = operacion(1, 1, { moneda: "MXN", monto: 100 });
  const modelo = modeloDe(
    [
      complemento(0, { operaciones: [pagoSinMonto] }),
      complemento(1, { operaciones: [pagoMxn] }),
    ],
    [pagoSinMonto, pagoMxn],
    [],
  );
  assert.equal(contarOperaciones(modelo), 2);
  assert.equal(totalPagado(modelo), 100);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { MXN: 100 });
});

test("aggregate: un documento sin estado no es ni liquidado ni con saldo", () => {
  const doctoSinEstado = documento(0, 0, { estado: null, ant: null, pagado: null, insoluto: null });
  const doctoLiquidado = documento(1, 0, { estado: "liquidado", ant: 100, pagado: 100, insoluto: 0 });
  const doctoConSaldo = documento(2, 0, { estado: "con saldo", ant: 200, pagado: 100, insoluto: 100 });
  const pago = operacion(0, 0, {
    monto: 100,
    documentos: [doctoSinEstado, doctoLiquidado, doctoConSaldo],
  });
  const modelo = modeloDe(
    [complemento(0, { operaciones: [pago] })],
    [pago],
    [doctoSinEstado, doctoLiquidado, doctoConSaldo],
  );
  assert.equal(contarDocumentos(modelo), 3);
  assert.equal(contarDocumentosLiquidados(modelo), 1);
  assert.equal(contarDocumentosConSaldo(modelo), 1);
});

test("aggregate: la suma es exacta en centavos, no deriva con el flotante", () => {
  const pagos = [0, 1, 2].map((i) => operacion(i, 0, { monto: 0.07 }));
  const modelo = modeloDe(
    [complemento(0, { operaciones: pagos })],
    pagos,
    [],
  );
  // La suma en flotante daría 0.21000000000000002.
  assert.notEqual(0.07 + 0.07 + 0.07, 0.21);
  assert.equal(totalPagado(modelo), 0.21);
  assert.deepEqual(totalPagadoPorMoneda(modelo), { MXN: 0.21 });
});

test("aggregate: no muta el modelo de entrada", async () => {
  const modelo = congelarProfundo(await modeloDelFixture());
  const antes = JSON.stringify(modelo);
  resumenPagos(modelo);
  contarComplementos(modelo);
  contarCfdiRelacionados(modelo);
  contarOperaciones(modelo);
  contarDocumentos(modelo);
  totalPagado(modelo);
  totalPagadoPorMoneda(modelo);
  distribucionPorFormaPago(modelo);
  contarDocumentosLiquidados(modelo);
  contarDocumentosConSaldo(modelo);
  excluirDuplicados(modelo);
  assert.equal(JSON.stringify(modelo), antes);
});

test("aggregate: un modelo mal formado es TypeError, no un dato", () => {
  for (const malo of [null, undefined, {}, { complementos: [] }, { complementos: [], operaciones: [] }]) {
    assert.throws(() => resumenPagos(malo), TypeError);
    assert.throws(() => contarComplementos(malo), TypeError);
    assert.throws(() => totalPagado(malo), TypeError);
    assert.throws(() => distribucionPorFormaPago(malo), TypeError);
    assert.throws(() => excluirDuplicados(malo), TypeError);
  }
});
