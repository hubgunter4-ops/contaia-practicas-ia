// Fase 2, Paso 19 — V8: monedas coherentes entre pago y documentos.
//
// Regla del plan: si un pago es en MXN, sus documentos en otra
// moneda se marcan para revisión (pueden ser legítimos con tipo de
// cambio, pero deben verse); si MonedaDR difiere entre documentos
// del mismo pago, aviso. No se hace ninguna conversión de moneda en
// esta regla ni en esta fase. La V8 del plan es la V8 del spec §9
// ("Moneda consistente"), misma numeración en ambos. Los dos tests
// que ordena el plan van aquí (todo MXN, y un documento en USD bajo
// un pago MXN), junto a los bordes: la diferencia entre documentos
// del mismo pago, el pago sin moneda, el documento sin moneda, la
// caja y los espacios, y el fixture, que sale limpio. Las dos
// condiciones son avisos, nunca errores: un documento en otra moneda
// puede ser legítimo con tipo de cambio, y el modelo no lleva
// TipoCambioP, así que la conversión no se puede confirmar aquí. La
// regla señala el documento exacto con sus dos monedas y su motivo
// exacto. Detalle marca la fila con aviso junto a su factura — no
// tiene columna de moneda, el plan fija siete columnas — y el bloque
// las nombra sin marcarse como error.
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
  filasDetallePagos,
  renderContenidoPestanaPagos,
  renderTablaDetallePagos,
  renderValidacionV8Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV8 } from "../src/tablas-hibrido/pagos/core/validations.js";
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


// Un modelo mínimo a mano: documentos con su operación y su
// complemento (filasDetallePagos los necesita para resolver la
// factura y el complemento de cada fila).
function modeloDe(documentos, operaciones = [operacion(0)]) {
  return {
    complementos: [{
      id: 0, archivo: "prueba.xml", uuid: "UUID-PRUEBA", fecha: null,
      rfcEmisor: null, rfcReceptor: null, total: null,
      operaciones: operaciones.map((operacion) => operacion.id),
    }],
    operaciones,
    documentos,
    errores: [],
    noAplica: [],
  };
}

function operacion(id, { monto = 490, numOperacion = `OP-2026-${String(id).padStart(3, "0")}`, moneda = "MXN", documentos = [] } = {}) {
  return {
    id, complementoId: 0, fechaPago: "2026-01-14T10:00:00", formaPago: "03",
    moneda, monto, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos,
  };
}

function documento(id, operacionId, {
  impSaldoAnt = 1000, impPagado = 400, impSaldoInsoluto = 600,
  idDocumento = `doc-${id}`, serie = "A", folio = String(1000 + id),
  numParcialidad = 1, monedaDR = "MXN",
} = {}) {
  return {
    id, operacionId, idDocumento, serie, folio, monedaDR,
    numParcialidad, impSaldoAnt, impPagado, impSaldoInsoluto,
    estado: impSaldoInsoluto === 0 ? "liquidado" : "con saldo",
  };
}

test("V8: todo MXN cuadra", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001" }),
    documento(2, 1, { idDocumento: "aaa-102", folio: "1002" }),
  ], [operacion(0, { documentos: [0, 1] }), operacion(1, { documentos: [2] })]);
  const resultado = validarV8(modelo);
  assert.equal(resultado.regla, "V8");
  assert.equal(resultado.aplica, true, "con documentos juzgables la regla aplica");
  assert.equal(resultado.documentos, 3);
  assert.equal(resultado.correctas, 3);
  assert.equal(resultado.conError, 0, "V8 no tiene errores: solo avisos");
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V8: documento en USD bajo un pago MXN (aviso, no error)", () => {
  // El documento en USD va solo en su operación: el documento en
  // MXN de la otra operación cuadra y no se mezcla con él.
  const resultado = validarV8(modeloDe([
    documento(0, 1, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD" }),
  ], [operacion(0, { documentos: [1] }), operacion(1, { documentos: [0] })]));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.documentos, 2);
  assert.equal(resultado.correctas, 1, "el documento en MXN cuadra; el de USD no se cuenta como correcto");
  assert.equal(resultado.conError, 0, "el documento en USD puede ser legítimo con tipo de cambio: es aviso, no error");
  assert.equal(resultado.conAviso, 1);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, [{
    documentoId: 1,
    operacionId: 0,
    idDocumento: "aaa-101",
    serie: "A",
    folio: "1001",
    monedaDocumento: "USD",
    monedaPago: "MXN",
    motivo: "moneda-distinta-pago",
  }]);
});

test("V8: MonedaDR difiere entre documentos del mismo pago (aviso)", () => {
  const resultado = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: "MXN" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD" }),
  ]));
  assert.equal(resultado.documentos, 2);
  assert.equal(resultado.correctas, 0, "ninguno de los dos se cuenta como correcto: el pago mezcla monedas");
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 2, "los dos documentos del pago mezclado llevan el aviso, también el que coincide con la moneda del pago");
  assert.equal(resultado.avisos[0].documentoId, 0);
  assert.equal(resultado.avisos[0].motivo, "moneda-distinta-documentos", "el que coincide con el pago se marca por discrepar con sus hermanos");
  assert.equal(resultado.avisos[0].monedaDocumento, "MXN");
  assert.equal(resultado.avisos[0].monedaPago, "MXN");
  assert.equal(resultado.avisos[1].documentoId, 1);
  assert.equal(resultado.avisos[1].motivo, "moneda-distinta-pago", "el que difiere del pago lleva ese motivo, que manda");
  assert.equal(resultado.avisos[1].monedaDocumento, "USD");
  assert.equal(resultado.avisos[1].monedaPago, "MXN");
});

test("V8: pago sin moneda y documentos en monedas distintas", () => {
  const resultado = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: "USD" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "EUR" }),
  ], [operacion(0, { moneda: null, documentos: [0, 1] })]));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.documentos, 2);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 2, "sin moneda del pago, la mezcla entre documentos igual se marca");
  assert.equal(resultado.avisos[0].motivo, "moneda-distinta-documentos");
  assert.equal(resultado.avisos[0].monedaPago, null, "sin moneda del pago, el aviso no inventa ninguna");
  assert.equal(resultado.avisos[1].motivo, "moneda-distinta-documentos");
  const uniformes = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: "USD" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD" }),
  ], [operacion(0, { moneda: null, documentos: [0, 1] })]));
  assert.equal(uniformes.aplica, false, "sin moneda del pago y sin mezcla entre documentos no hay nada que juzgar");
  assert.equal(uniformes.documentos, 0);
  assert.equal(uniformes.noVerificables, 2);
  assert.equal(uniformes.conAviso, 0);
});

test("V8: sin monedaDR no se puede juzgar", () => {
  const sinMoneda = validarV8(modeloDe([documento(0, 0, { monedaDR: null })]));
  assert.equal(sinMoneda.aplica, false, "sin moneda del documento no hay nada que juzgar");
  assert.equal(sinMoneda.noVerificables, 1);
  assert.equal(sinMoneda.conAviso, 0);
  const vacia = validarV8(modeloDe([documento(0, 0, { monedaDR: "" })]));
  assert.equal(vacia.aplica, false, "una moneda vacía es lo mismo que ausente");
  assert.equal(vacia.noVerificables, 1);
  const mixto = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: null }),
  ]));
  assert.equal(mixto.aplica, true);
  assert.equal(mixto.correctas, 1);
  assert.equal(mixto.noVerificables, 1, "el documento sin moneda se cuenta aparte");
  assert.equal(mixto.conAviso, 0);
});

test("V8: la caja y los espacios no cambian la moneda", () => {
  const minusculas = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: "mxn" }),
  ]));
  assert.equal(minusculas.correctas, 1, "\"mxn\" es MXN: la caja es presentación, no identidad");
  assert.equal(minusculas.conAviso, 0);
  const espacios = validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: " usd " }),
  ], [operacion(0, { moneda: "USD", documentos: [0] })]));
  assert.equal(espacios.correctas, 1, "\" usd \" es USD: los espacios no cambian la moneda");
  assert.equal(espacios.conAviso, 0);
});

test("V8: un modelo sin documentos no aplica", () => {
  const resultado = validarV8(modeloDe([]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.documentos, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V8: validarV8 no cambia el modelo", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", monedaDR: "USD" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "EUR" }),
    documento(2, 0, { idDocumento: "aaa-102", folio: "1002" }),
  ]);
  const antes = JSON.stringify(modelo);
  validarV8(modelo);
  assert.equal(JSON.stringify(modelo), antes, "la validación solo lee el modelo, nunca lo muta");
});

test("V8: validarV8 exige el modelo", () => {
  assert.throws(() => validarV8(null), TypeError);
  assert.throws(() => validarV8({}), TypeError);
  assert.throws(() => validarV8({ documentos: "no-es-lista" }), TypeError);
  assert.throws(() => validarV8({ operaciones: [], documentos: "no-es-lista" }), TypeError);
});

test("V8: el fixture sale limpio", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV8(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.documentos, ESPERADO.documentos, "los 10 documentos del fixture se juzgan");
  assert.equal(resultado.correctas, 10, "los 10 documentos del fixture van en MXN como sus pagos");
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0, "ningún documento del fixture mezcla monedas");
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V8: el bloque nombra el documento con sus dos monedas, no solo un conteo", () => {
  const modelo = modeloDe([
    documento(0, 1, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD" }),
  ], [operacion(0, { documentos: [1] }), operacion(1, { documentos: [0] })]);
  const html = renderValidacionV8Pagos(validarV8(modelo));
  assert.ok(html.includes("data-th-pagos-validacion-v8"), "el bloque lleva su marca");
  assert.ok(!html.includes("is-error"), "con solo un aviso el bloque no se marca como error");
  assert.ok(html.includes("1 de 2"), "el bloque dice cuántos cuadran");
  assert.ok(html.includes("1 aviso"), "el bloque cuenta el aviso");
  assert.ok(html.includes("aaa-101 (A-1001)"), "el bloque nombra el documento en USD");
  assert.ok(html.includes("moneda USD distinta de la del pago (MXN)"), "el bloque muestra las dos monedas");
  assert.ok(html.includes("puede ser legítima con tipo de cambio"), "el bloque dice por qué es aviso y no error");
  const limpio = renderValidacionV8Pagos(validarV8(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001" }),
  ])));
  assert.ok(limpio.includes("2 de 2"), "sin aviso el bloque dice cuántos cuadran");
  assert.ok(!limpio.includes("is-error"), "sin aviso el bloque no se marca como error");
  const noAplica = renderValidacionV8Pagos({
    regla: "V8", aplica: false, documentos: 0, correctas: 0, conError: 0,
    conAviso: 0, noVerificables: 1, fallos: [], avisos: [],
  });
  assert.ok(noAplica.includes("no aplica"), "sin documentos juzgables la regla dice que no aplica");
});

test("V8: Detalle marca la fila con aviso junto a su factura", () => {
  const modelo = modeloDe([
    documento(0, 1, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD" }),
  ], [operacion(0, { documentos: [1] }), operacion(1, { documentos: [0] })]);
  const filas = filasDetallePagos(modelo);
  const v8 = validarV8(modelo);
  const html = renderTablaDetallePagos(filas, { v8 });
  assert.equal((html.match(/class="is-aviso"/g) || []).length, 1, "solo la fila en USD se marca como aviso");
  assert.equal((html.match(/class="is-error"/g) || []).length, 0, "V8 nunca marca una fila como error");
  assert.ok(html.includes("V8: aviso — moneda USD distinta de la del pago (MXN)"), "la fila muestra el aviso con las dos monedas");
  assert.ok(html.includes("aaa-101 (A-1001)"), "la fila marcada es la del documento en USD");
  assert.equal((html.match(/<th>/g) || []).length, 7, "Detalle sigue teniendo siete columnas: la marca no añade ninguna");
  const sinV8 = renderTablaDetallePagos(filas);
  assert.ok(!sinV8.includes("is-aviso"), "sin el resultado de V8 no se marca ninguna fila como aviso");
  assert.ok(!sinV8.includes("is-error"), "sin el resultado de V8 no se marca ninguna fila como error");
  assert.equal((sinV8.match(/<tr/g) || []).length, 3, "el encabezado más las dos filas");
});

test("V8: el contenido de Detalle muestra los bloques V2, V3 y V8 junto a su tabla", async () => {
  const modelo = await modeloDelFixture();
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v2"), "Detalle sigue mostrando el bloque de V2");
  assert.ok(contenido.includes("data-th-pagos-validacion-v3"), "Detalle sigue mostrando el bloque de V3");
  assert.ok(contenido.includes("data-th-pagos-validacion-v8"), "Detalle muestra el bloque de V8");
  assert.ok(contenido.includes("10 de 10"), "con el fixture, V2 y V8 dicen que los 10 cuadran");
  assert.ok(contenido.includes("9 de 10"), "con el fixture, V3 dice que 9 de 10 cuadran");
  assert.ok(contenido.includes("1 aviso"), "con el fixture, V3 cuenta el aviso de la A-1002");
  assert.ok(!contenido.includes("is-error"), "con el fixture, ninguna fila de Detalle se marca como error");
  assert.equal((contenido.match(/class="is-aviso"/g) || []).length, 1, "con el fixture, solo la fila de la A-1002 se marca como aviso");
  assert.ok(contenido.includes("data-th-pagos-detalle"), "la tabla de Detalle sigue ahí");
});

test("V8: el bloque juzga la carga completa aunque el filtro oculte la fila con aviso", () => {
  // Cada documento va en su propia operación: el liquidado en MXN
  // cuadra y el de USD lleva el aviso, sin mezclarse entre sí.
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", impSaldoAnt: 400, impPagado: 400, impSaldoInsoluto: 0 }),
    documento(1, 1, { idDocumento: "aaa-101", folio: "1001", monedaDR: "USD", impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
  ], [operacion(0, { documentos: [0] }), operacion(1, { documentos: [1] })]);
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
    filtro: "liquidadas",
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v8"), "el bloque de V8 sigue presente con el filtro activo");
  assert.ok(contenido.includes("1 de 2"), "el bloque sigue juzgando la carga completa, no el subconjunto filtrado");
  assert.ok(contenido.includes("aaa-101 (A-1001)"), "el bloque sigue nombrando el documento en USD aunque su fila esté oculta");
  assert.equal((contenido.match(/<tr/g) || []).length, 3, "la tabla filtrada muestra la fila de letras, el encabezado y el documento liquidado");
});

test("V8: los importes no importan a V8 (no convierte nada)", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 999 }),
  ]);
  const resultado = validarV8(modelo);
  assert.equal(resultado.correctas, 1, "el documento va en MXN como su pago: cuadra en V8 aunque sus importes no cuadren en V2");
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.conError, 0);
});

test("V8: un documento con error de V2 y aviso de V8 lleva ambas marcas", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 999, monedaDR: "USD" }),
    documento(1, 0, { idDocumento: "aaa-101", folio: "1001" }),
  ]);
  const filas = filasDetallePagos(modelo);
  const v2 = { regla: "V2", aplica: true, documentos: 2, correctas: 1, conError: 1, noVerificables: 0, fallos: [{ documentoId: 0, operacionId: 0, idDocumento: "aaa-100", serie: "A", folio: "1000", impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 999, insolutoEsperado: 600, diferencia: 399 }] };
  const v8 = validarV8(modelo);
  const html = renderTablaDetallePagos(filas, { v2, v8 });
  assert.equal((html.match(/class="is-error"/g) || []).length, 1, "la fila con error de V2 se marca como error aunque también tenga aviso de V8");
  assert.equal((html.match(/class="is-aviso"/g) || []).length, 1, "la fila hermana en MXN también lleva aviso: el pago mezcla monedas");
  assert.ok(html.includes("V2: anterior menos pagado es"), "la fila lleva la marca de V2 junto al insoluto");
  assert.ok(html.includes("V8: aviso — moneda USD distinta de la del pago (MXN)"), "la fila lleva la marca de V8 junto a la factura");
  assert.ok(html.includes("V8: aviso — moneda MXN distinta de la de otros documentos del pago"), "la fila hermana lleva el aviso de la mezcla de monedas");
});
