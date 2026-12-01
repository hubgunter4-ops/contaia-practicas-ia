// Fase 2, Paso 13 — V2: saldo insoluto coherente (anterior menos
// pagado).
//
// Regla del plan: por cada documento, el ImpSaldoInsoluto del XML
// debe igualar ImpSaldoAnt menos ImpPagado dentro de la tolerancia
// única de defaults.js. El plan la numera V2; en el spec §9 es la
// V1 ("Saldo insoluto correcto"). Los dos tests que ordena el plan
// (un documento correcto y uno con el insoluto alterado en $1.00)
// van aquí, junto a los bordes: dentro de la tolerancia, en el
// borde, sin datos para juzgar (sin ImpSaldoAnt, sin ImpPagado o
// sin ImpSaldoInsoluto) y el fixture, que debe salir limpio. La
// regla señala el documento exacto con su diferencia exacta: cada
// fallo trae el id interno del documento, su factura visible, los
// tres importes del XML, el insoluto esperado y la diferencia; el
// bloque muestra el documento incoherente, no solo un conteo, y su
// fila en Detalle queda marcada con esa diferencia. El insoluto se
// toma tal como viene en el XML, nunca se recalcula: la celda sigue
// mostrando el dato del XML y la marca muestra el esperado.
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
  renderValidacionV2Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV2 } from "../src/tablas-hibrido/pagos/core/validations.js";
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

function operacion(id, { monto = 490, numOperacion = `OP-2026-${String(id).padStart(3, "0")}`, documentos = [] } = {}) {
  return {
    id, complementoId: 0, fechaPago: "2026-01-14T10:00:00", formaPago: "03",
    moneda: "MXN", monto, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos,
  };
}

function documento(id, operacionId, {
  impSaldoAnt = 1000, impPagado = 400, impSaldoInsoluto = 600,
  idDocumento = `doc-${id}`, serie = "A", folio = String(1000 + id),
  numParcialidad = 1,
} = {}) {
  return {
    id, operacionId, idDocumento, serie, folio, monedaDR: "MXN",
    numParcialidad, impSaldoAnt, impPagado, impSaldoInsoluto,
    estado: impSaldoInsoluto === 0 ? "liquidado" : "con saldo",
  };
}

test("V2: un documento correcto (1000 − 400 = 600)", () => {
  const modelo = modeloDe([documento(0, 0)]);
  const resultado = validarV2(modelo);
  assert.equal(resultado.regla, "V2");
  assert.equal(resultado.aplica, true, "con un documento juzgable la regla aplica");
  assert.equal(resultado.documentos, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V2: el insoluto alterado en $1.00 (1000 − 400 = 600, el XML trae 601)", () => {
  const modelo = modeloDe(
    [documento(0, 0, { impSaldoInsoluto: 601, idDocumento: "aaa-111", folio: "1001" })],
  );
  const resultado = validarV2(modelo);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.deepEqual(resultado.fallos[0], {
    documentoId: 0,
    operacionId: 0,
    idDocumento: "aaa-111",
    serie: "A",
    folio: "1001",
    impSaldoAnt: 1000,
    impPagado: 400,
    impSaldoInsoluto: 601,
    insolutoEsperado: 600,
    diferencia: 1,
  });
});

test("V2: el insoluto alterado en $1.00 hacia abajo (el XML trae 599)", () => {
  const modelo = modeloDe([documento(0, 0, { impSaldoInsoluto: 599 })]);
  const resultado = validarV2(modelo);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].diferencia, -1);
  assert.equal(resultado.fallos[0].insolutoEsperado, 600);
});

test("V2: dentro de la tolerancia cuadra, también en el borde", () => {
  const dentro = modeloDe([documento(0, 0, { impSaldoInsoluto: 600.005 })]);
  assert.equal(validarV2(dentro).correctas, 1, "una diferencia menor que la tolerancia cuadra");
  const borde = modeloDe([documento(0, 0, { impSaldoInsoluto: 600.01 })]);
  assert.equal(validarV2(borde).correctas, 1, "una diferencia igual a la tolerancia cuadra");
  assert.equal(validarV2(borde).conError, 0);
});

test("V2: sin ImpSaldoAnt, sin ImpPagado o sin ImpSaldoInsoluto no se puede juzgar", () => {
  const sinAnt = modeloDe([documento(0, 0, { impSaldoAnt: null })]);
  assert.equal(validarV2(sinAnt).noVerificables, 1);
  assert.equal(validarV2(sinAnt).conError, 0);
  const sinPagado = modeloDe([documento(0, 0, { impPagado: null })]);
  assert.equal(validarV2(sinPagado).noVerificables, 1);
  assert.equal(validarV2(sinPagado).conError, 0);
  const sinInsoluto = modeloDe([documento(0, 0, { impSaldoInsoluto: null })]);
  assert.equal(validarV2(sinInsoluto).noVerificables, 1);
  assert.equal(validarV2(sinInsoluto).conError, 0);
  const mixto = modeloDe([
    documento(0, 0),
    documento(1, 0, { impSaldoAnt: null }),
  ]);
  const resultadoMixto = validarV2(mixto);
  assert.equal(resultadoMixto.aplica, true);
  assert.equal(resultadoMixto.correctas, 1);
  assert.equal(resultadoMixto.noVerificables, 1, "el documento sin datos se cuenta aparte");
  assert.equal(resultadoMixto.conError, 0);
});

test("V2: un modelo sin documentos no aplica", () => {
  const resultado = validarV2(modeloDe([]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.documentos, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V2: validarV2 no cambia el modelo", () => {
  const modelo = modeloDe([documento(0, 0), documento(1, 0, { impSaldoInsoluto: 601 })]);
  const antes = JSON.stringify(modelo);
  validarV2(modelo);
  assert.equal(JSON.stringify(modelo), antes, "la validación solo lee el modelo, nunca lo muta");
});

test("V2: validarV2 exige el modelo", () => {
  assert.throws(() => validarV2(null), TypeError);
  assert.throws(() => validarV2({}), TypeError);
  assert.throws(() => validarV2({ documentos: "no-es-lista" }), TypeError);
});

test("V2: el fixture sale limpio (10 juzgados, 0 errores)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV2(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.documentos, ESPERADO.documentos, "los 10 documentos del fixture se juzgan");
  assert.equal(resultado.correctas, ESPERADO.documentos);
  assert.equal(resultado.conError, 0, "ningún documento del fixture es incoherente");
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V2: el bloque nombra el documento incoherente con su diferencia exacta, no solo un conteo", () => {
  const resultado = {
    regla: "V2", aplica: true, documentos: 2, correctas: 1, conError: 1,
    noVerificables: 0,
    fallos: [{
      documentoId: 0, operacionId: 0, idDocumento: "aaa-111", serie: "A",
      folio: "1001", impSaldoAnt: 1000, impPagado: 400,
      impSaldoInsoluto: 601, insolutoEsperado: 600, diferencia: 1,
    }],
  };
  const html = renderValidacionV2Pagos(resultado);
  assert.ok(html.includes("data-th-pagos-validacion-v2"), "el bloque lleva su marca");
  assert.ok(html.includes("aaa-111 (A-1001)"), "el bloque nombra el documento incoherente");
  assert.ok(html.includes("$1.00"), "el bloque muestra la diferencia exacta");
  assert.ok(html.includes("$601.00"), "el bloque muestra el insoluto del XML");
  assert.ok(html.includes("$600.00"), "el bloque muestra el insoluto esperado");
  assert.ok(html.includes("1 de 2"), "el bloque muestra el conteo de afectados");
  const limpio = renderValidacionV2Pagos({
    regla: "V2", aplica: true, documentos: 10, correctas: 10, conError: 0,
    noVerificables: 1, fallos: [],
  });
  assert.ok(limpio.includes("10 de 10"), "sin error el bloque dice cuántos cuadran");
  assert.ok(limpio.includes("1 sin datos para revisar"), "sin error el bloque cuenta los no verificables");
  assert.ok(!limpio.includes("is-error"), "sin error el bloque no se marca como error");
  const noAplica = renderValidacionV2Pagos({
    regla: "V2", aplica: false, documentos: 0, correctas: 0, conError: 0,
    noVerificables: 1, fallos: [],
  });
  assert.ok(noAplica.includes("no aplica"), "sin documentos juzgables la regla dice que no aplica");
});

test("V2: Detalle marca la fila incoherente con su diferencia exacta, sin corregir el dato", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { impSaldoInsoluto: 601, idDocumento: "aaa-111", folio: "1001" }),
  ]);
  const filas = filasDetallePagos(modelo);
  const v2 = validarV2(modelo);
  const html = renderTablaDetallePagos(filas, { v2 });
  assert.equal((html.match(/class="is-error"/g) || []).length, 1, "solo la fila incoherente se marca");
  assert.ok(html.includes("V2: anterior menos pagado es $600.00; diferencia $1.00"), "la fila muestra la diferencia exacta");
  assert.ok(html.includes("aaa-111 (A-1001)"), "la fila marcada es la del documento incoherente");
  assert.ok(html.includes("$601.00"), "la celda sigue mostrando el insoluto del XML, nunca el recalculado");
  const sinV2 = renderTablaDetallePagos(filas);
  assert.ok(!sinV2.includes("is-error"), "sin el resultado de V2 no se marca ninguna fila");
  assert.equal((sinV2.match(/<tr/g) || []).length, 3, "el encabezado más las dos filas");
});

test("V2: el contenido de Detalle muestra el bloque V2 junto a su tabla", async () => {
  const modelo = await modeloDelFixture();
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v2"), "Detalle muestra el bloque de V2");
  assert.ok(contenido.includes("10 de 10"), "con el fixture, V2 dice que los 10 cuadran");
  assert.ok(!contenido.includes("is-error"), "con el fixture, ninguna fila de Detalle se marca");
  assert.ok(contenido.includes("data-th-pagos-detalle"), "la tabla de Detalle sigue ahí");
});

test("V2: con un documento manipulado, Detalle muestra el incoherente y lo marca", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { impSaldoInsoluto: 599, idDocumento: "aaa-111", folio: "1001" }),
  ]);
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("aaa-111 (A-1001)"), "el bloque nombra el documento incoherente");
  assert.ok(contenido.includes("diferencia -$1.00"), "el bloque muestra la diferencia exacta con su signo");
  assert.equal((contenido.match(/is-error/g) || []).length, 2, "el bloque y la fila incoherente se marcan");
});

test("V2: el bloque juzga la carga completa aunque el filtro oculte la fila incoherente", () => {
  const modelo = modeloDe([
    documento(0, 0, { impSaldoInsoluto: 0, impSaldoAnt: 400, impPagado: 400, idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { impSaldoInsoluto: 601, idDocumento: "aaa-111", folio: "1001" }),
  ]);
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
    filtro: "liquidadas",
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v2"), "el bloque de V2 sigue presente con el filtro activo");
  assert.ok(contenido.includes("1 de 2"), "el bloque sigue juzgando la carga completa, no el subconjunto filtrado");
  assert.ok(contenido.includes("aaa-111 (A-1001)"), "el bloque sigue nombrando el documento incoherente aunque su fila esté oculta");
  assert.equal((contenido.match(/<tr/g) || []).length, 3, "la tabla filtrada muestra la fila de letras, el encabezado y el documento liquidado");
});
