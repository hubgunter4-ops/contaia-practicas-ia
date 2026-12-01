// Fase 2, Paso 14 — V3: parcialidades secuenciales sin saltos.
//
// Regla del plan: para un mismo IdDocumento, las parcialidades
// dentro de la sesión deben ser 1, 2, 3... sin saltos ni repetidos,
// y el saldo anterior de cada una debe continuar el insoluto de la
// anterior cuando ambas están en la sesión. La V3 del plan es la V3
// del spec §9 ("Parcialidad secuencial"), misma numeración en
// ambos. Los tres tests que ordena el plan van aquí (secuencia
// completa, secuencia que empieza en 2 y secuencia con repetido),
// junto a los bordes: salto interno, continuidad del saldo anterior
// (coherente, incoherente y en el borde de la tolerancia), sin datos
// para juzgar (sin numParcialidad o sin IdDocumento) y el fixture,
// que sale con un aviso y sin errores. La regla señala el documento
// exacto con su motivo exacto: cada fallo trae el id interno del
// documento, su factura visible, su parcialidad y la esperada; cada
// aviso trae lo mismo para la secuencia que empieza después de la 1.
// Empezar después de la 1 es un aviso, no un error: la parcialidad
// que falta puede estar en otra sesión, y castigarla como error
// marcaría mal todo el trabajo por clasificaciones. El bloque
// distingue error de aviso y Detalle marca la fila con error junto
// a su parcialidad y la fila con aviso como aviso, no como error.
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
  renderValidacionV3Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV3 } from "../src/tablas-hibrido/pagos/core/validations.js";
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

// Una secuencia completa de una misma factura: la parcialidad 1
// paga 400 de 1000 y deja 600; la 2 paga 300 de esos 600 y deja
// 300; la 3 paga los 300 que quedan y liquida.
function secuenciaCompleta() {
  return modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
    documento(2, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 300, impPagado: 300, impSaldoInsoluto: 0 }),
  ]);
}

test("V3: secuencia completa 1, 2, 3 con saldos que continúan", () => {
  const resultado = validarV3(secuenciaCompleta());
  assert.equal(resultado.regla, "V3");
  assert.equal(resultado.aplica, true, "con documentos juzgables la regla aplica");
  assert.equal(resultado.documentos, 3);
  assert.equal(resultado.correctas, 3);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V3: secuencia que empieza en 2 (aviso, no error)", () => {
  const sola = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 }),
  ]));
  assert.equal(sola.aplica, true);
  assert.equal(sola.documentos, 1);
  assert.equal(sola.correctas, 0, "la que empieza en 2 no se cuenta como correcta: tiene aviso");
  assert.equal(sola.conError, 0, "empezar en 2 no es un error: la 1 puede estar en otra sesión");
  assert.equal(sola.conAviso, 1);
  assert.deepEqual(sola.fallos, []);
  assert.deepEqual(sola.avisos, [{
    documentoId: 0,
    operacionId: 0,
    idDocumento: "aaa-100",
    serie: "A",
    folio: "1000",
    numParcialidad: 2,
    numParcialidadEsperada: 1,
    motivo: "empieza-despues-de-1",
  }]);
  const seguida = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 150, impPagado: 150, impSaldoInsoluto: 0 }),
  ]));
  assert.equal(seguida.documentos, 2);
  assert.equal(seguida.correctas, 1, "la 3 continúa bien la secuencia y no tiene aviso propio");
  assert.equal(seguida.conAviso, 1);
  assert.equal(seguida.conError, 0);
});

test("V3: secuencia con repetido (1, 2, 2)", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
    documento(2, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
  ]);
  const resultado = validarV3(modelo);
  assert.equal(resultado.documentos, 3);
  assert.equal(resultado.correctas, 2, "la 1 y la primera 2 cuadran; la segunda 2 es la repetida");
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.deepEqual(resultado.fallos[0], {
    documentoId: 2,
    operacionId: 0,
    idDocumento: "aaa-100",
    serie: "A",
    folio: "1000",
    numParcialidad: 2,
    numParcialidadEsperada: null,
    motivo: "repetida",
    saldoAnt: null,
    insolutoAnterior: null,
    diferencia: null,
  });
});

test("V3: salto interno (1, 3)", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
  ]);
  const resultado = validarV3(modelo);
  assert.equal(resultado.documentos, 2);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.equal(resultado.fallos[0].documentoId, 1);
  assert.equal(resultado.fallos[0].motivo, "salto");
  assert.equal(resultado.fallos[0].numParcialidad, 3);
  assert.equal(resultado.fallos[0].numParcialidadEsperada, 2, "tras la 1, la siguiente es la 2");
});

test("V3: el saldo anterior no continúa el insoluto de la anterior", () => {
  const incoherente = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 650, impPagado: 300, impSaldoInsoluto: 350 }),
  ]));
  assert.equal(incoherente.conError, 1);
  assert.equal(incoherente.correctas, 1);
  assert.equal(incoherente.fallos.length, 1);
  assert.deepEqual(incoherente.fallos[0], {
    documentoId: 1,
    operacionId: 0,
    idDocumento: "aaa-100",
    serie: "A",
    folio: "1000",
    numParcialidad: 2,
    numParcialidadEsperada: 2,
    motivo: "saldo-anterior",
    saldoAnt: 650,
    insolutoAnterior: 600,
    diferencia: 50,
  });
  const coherente = validarV3(secuenciaCompleta());
  assert.equal(coherente.conError, 0, "cuando el saldo anterior continúa el insoluto, no hay error");
});

test("V3: la continuidad se juzga con la tolerancia única, también en el borde", () => {
  const dentro = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600.005, impPagado: 300, impSaldoInsoluto: 300.005 }),
  ]));
  assert.equal(dentro.correctas, 2, "una diferencia menor que la tolerancia cuadra");
  assert.equal(dentro.conError, 0);
  const borde = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600.01, impPagado: 300, impSaldoInsoluto: 300.01 }),
  ]));
  assert.equal(borde.correctas, 2, "una diferencia igual a la tolerancia cuadra");
  assert.equal(borde.conError, 0);
  const fuera = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 600.02, impPagado: 300, impSaldoInsoluto: 300.02 }),
  ]));
  assert.equal(fuera.conError, 1, "una diferencia mayor que la tolerancia no cuadra");
});

test("V3: sin numParcialidad o sin IdDocumento no se puede juzgar", () => {
  const sinParcialidad = validarV3(modeloDe([documento(0, 0, { numParcialidad: null })]));
  assert.equal(sinParcialidad.aplica, false, "sin parcialidad no hay nada que juzgar");
  assert.equal(sinParcialidad.noVerificables, 1);
  assert.equal(sinParcialidad.conError, 0);
  const sinId = validarV3(modeloDe([documento(0, 0, { idDocumento: null })]));
  assert.equal(sinId.aplica, false, "sin IdDocumento no se sabe a qué secuencia pertenece");
  assert.equal(sinId.noVerificables, 1);
  assert.equal(sinId.conError, 0);
  const mixto = validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000" }),
    documento(1, 0, { idDocumento: "aaa-111", folio: "1001", numParcialidad: null }),
  ]));
  assert.equal(mixto.aplica, true);
  assert.equal(mixto.correctas, 1);
  assert.equal(mixto.noVerificables, 1, "el documento sin datos se cuenta aparte");
  assert.equal(mixto.conError, 0);
});

test("V3: un modelo sin documentos no aplica", () => {
  const resultado = validarV3(modeloDe([]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.documentos, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V3: validarV3 no cambia el modelo", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3 }),
    documento(2, 0, { idDocumento: "aaa-111", folio: "1001", numParcialidad: 2 }),
  ]);
  const antes = JSON.stringify(modelo);
  validarV3(modelo);
  assert.equal(JSON.stringify(modelo), antes, "la validación solo lee el modelo, nunca lo muta");
});

test("V3: validarV3 exige el modelo", () => {
  assert.throws(() => validarV3(null), TypeError);
  assert.throws(() => validarV3({}), TypeError);
  assert.throws(() => validarV3({ documentos: "no-es-lista" }), TypeError);
});

test("V3: el fixture sale con 1 aviso y 0 errores", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV3(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.documentos, ESPERADO.documentos, "los 10 documentos del fixture se juzgan");
  assert.equal(resultado.correctas, 9, "9 facturas van en parcialidad 1 y cuadran");
  assert.equal(resultado.conError, 0, "ninguna secuencia del fixture tiene salto ni repetido");
  assert.equal(resultado.conAviso, 1, "la factura A-1002 va en parcialidad 2 sin su 1 en la sesión: aviso, no error");
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.equal(resultado.avisos.length, 1);
  assert.equal(resultado.avisos[0].folio, "1002");
  assert.equal(resultado.avisos[0].numParcialidad, 2);
  assert.equal(resultado.avisos[0].motivo, "empieza-despues-de-1");
});

test("V3: el bloque nombra el documento con error y el aviso, no solo un conteo", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
    documento(2, 0, { idDocumento: "aaa-111", folio: "1001", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 }),
  ]);
  const html = renderValidacionV3Pagos(validarV3(modelo));
  assert.ok(html.includes("data-th-pagos-validacion-v3"), "el bloque lleva su marca");
  assert.ok(html.includes("is-error"), "con un error el bloque se marca como error");
  assert.ok(html.includes("aaa-100 (A-1000)"), "el bloque nombra el documento con el salto");
  assert.ok(html.includes("falta la parcialidad 2"), "el bloque dice cuál parcialidad falta");
  assert.ok(html.includes("1 de 3"), "el bloque muestra el conteo de afectados");
  assert.ok(html.includes("aaa-111 (A-1001)"), "el bloque también nombra el aviso");
  assert.ok(html.includes("empieza en la parcialidad 2"), "el bloque dice en qué parcialidad empieza el aviso");
  const soloAviso = renderValidacionV3Pagos(validarV3(modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 150, impPagado: 150, impSaldoInsoluto: 0 }),
  ])));
  assert.ok(soloAviso.includes("data-th-pagos-validacion-v3"), "el bloque de aviso lleva su marca");
  assert.ok(!soloAviso.includes("is-error"), "con solo un aviso el bloque no se marca como error");
  assert.ok(soloAviso.includes("1 de 2"), "con solo un aviso el bloque dice cuántos cuadran");
  assert.ok(soloAviso.includes("1 aviso"), "con solo un aviso el bloque cuenta el aviso");
  assert.ok(soloAviso.includes("la 1 puede estar en otra sesión"), "el bloque explica el aviso");
  const limpio = renderValidacionV3Pagos(validarV3(secuenciaCompleta()));
  assert.ok(limpio.includes("3 de 3"), "sin error ni aviso el bloque dice cuántos cuadran");
  assert.ok(!limpio.includes("is-error"), "sin error el bloque no se marca como error");
  const noAplica = renderValidacionV3Pagos({
    regla: "V3", aplica: false, documentos: 0, correctas: 0, conError: 0,
    conAviso: 0, noVerificables: 1, fallos: [], avisos: [],
  });
  assert.ok(noAplica.includes("no aplica"), "sin documentos juzgables la regla dice que no aplica");
});

test("V3: Detalle marca la fila con error y la fila con aviso, cada una a su manera", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
    documento(2, 0, { idDocumento: "aaa-111", folio: "1001", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 }),
  ]);
  const filas = filasDetallePagos(modelo);
  const v3 = validarV3(modelo);
  const html = renderTablaDetallePagos(filas, { v3 });
  assert.equal((html.match(/class="is-error"/g) || []).length, 1, "solo la fila con el salto se marca como error");
  assert.equal((html.match(/class="is-aviso"/g) || []).length, 1, "solo la fila que empieza en 2 se marca como aviso");
  assert.ok(html.includes("V3: salto — falta la parcialidad 2"), "la fila con error muestra el salto exacto");
  assert.ok(html.includes("V3: aviso — empieza en la parcialidad 2"), "la fila con aviso muestra el aviso");
  assert.ok(html.includes("aaa-100 (A-1000)"), "la fila marcada como error es la del salto");
  assert.ok(html.includes("aaa-111 (A-1001)"), "la fila marcada como aviso es la que empieza en 2");
  const sinV3 = renderTablaDetallePagos(filas);
  assert.ok(!sinV3.includes("is-error"), "sin el resultado de V3 no se marca ninguna fila como error");
  assert.ok(!sinV3.includes("is-aviso"), "sin el resultado de V3 no se marca ninguna fila como aviso");
  assert.equal((sinV3.match(/<tr/g) || []).length, 4, "el encabezado más las tres filas");
});

test("V3: el contenido de Detalle muestra los bloques V2 y V3 junto a su tabla", async () => {
  const modelo = await modeloDelFixture();
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v2"), "Detalle sigue mostrando el bloque de V2");
  assert.ok(contenido.includes("10 de 10"), "con el fixture, V2 dice que los 10 cuadran");
  assert.ok(contenido.includes("data-th-pagos-validacion-v3"), "Detalle muestra el bloque de V3");
  assert.ok(contenido.includes("9 de 10"), "con el fixture, V3 dice que 9 de 10 cuadran");
  assert.ok(contenido.includes("1 aviso"), "con el fixture, V3 cuenta el aviso de la A-1002");
  assert.ok(!contenido.includes("is-error"), "con el fixture, ninguna fila de Detalle se marca como error");
  assert.equal((contenido.match(/class="is-aviso"/g) || []).length, 1, "con el fixture, solo la fila de la A-1002 se marca como aviso");
  assert.ok(contenido.includes("data-th-pagos-detalle"), "la tabla de Detalle sigue ahí");
});

test("V3: el bloque juzga la carga completa aunque el filtro oculte la fila con error", () => {
  const modelo = modeloDe([
    documento(0, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 1, impSaldoAnt: 400, impPagado: 400, impSaldoInsoluto: 0 }),
    documento(1, 0, { idDocumento: "aaa-100", folio: "1000", numParcialidad: 3, impSaldoAnt: 600, impPagado: 300, impSaldoInsoluto: 300 }),
  ]);
  const contenido = contenidoConVentana({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
    filtro: "liquidadas",
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v3"), "el bloque de V3 sigue presente con el filtro activo");
  assert.ok(contenido.includes("1 de 2"), "el bloque sigue juzgando la carga completa, no el subconjunto filtrado");
  assert.ok(contenido.includes("aaa-100 (A-1000)"), "el bloque sigue nombrando el documento con el salto aunque su fila esté oculta");
  assert.equal((contenido.match(/<tr/g) || []).length, 3, "la tabla filtrada muestra la fila de letras, el encabezado y el documento liquidado");
});
