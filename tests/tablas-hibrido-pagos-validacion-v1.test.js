// Fase 2, Paso 12 — V1: la suma de documentos iguala el monto del pago.
//
// Regla del plan: por cada operación, la suma de ImpPagado de sus
// documentos debe igualar su Monto dentro de la tolerancia única de
// defaults.js. El plan la numera V1; en el spec §9 es la V2 ("Monto
// del pago cuadra"). Los tres tests que ordena el plan (un caso que
// cuadra, uno que se pasa por $0.02 y uno que se queda corto) van
// aquí, junto a los bordes: dentro de la tolerancia, en el borde,
// sin datos para juzgar (operación sin documentos, sin Monto, sin
// ImpPagado) y el fixture, que debe salir limpio. La regla señala
// la fila exacta con la diferencia exacta: cada fallo trae el id
// interno de la operación, su número visible, el monto, la suma de
// documentos y la diferencia; el panel muestra la operación
// infractora, no solo un conteo, y su fila en Registro queda
// marcada con esa diferencia.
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
  filasRegistroPagos,
  renderContenidoPestanaPagos,
  renderTablaRegistroPagos,
  renderValidacionV1Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV1 } from "../src/tablas-hibrido/pagos/core/validations.js";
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


// Un modelo mínimo a mano: operaciones con sus documentos.
function modeloDe(operaciones, documentos = []) {
  return {
    complementos: [{
      id: 0, archivo: "prueba.xml", uuid: null, fecha: null,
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

function documento(id, operacionId, { impPagado = 490 } = {}) {
  return {
    id, operacionId, idDocumento: `doc-${id}`, serie: "A", folio: String(1000 + id),
    monedaDR: "MXN", numParcialidad: 1, impSaldoAnt: impPagado, impPagado,
    impSaldoInsoluto: 0, estado: "liquidado",
  };
}

test("V1: un caso que cuadra (300 + 190 = 490)", () => {
  const modelo = modeloDe(
    [operacion(0, { monto: 490, documentos: [0, 1] })],
    [documento(0, 0, { impPagado: 300 }), documento(1, 0, { impPagado: 190 })],
  );
  const resultado = validarV1(modelo);
  assert.equal(resultado.regla, "V1");
  assert.equal(resultado.aplica, true, "con una operación juzgable la regla aplica");
  assert.equal(resultado.operaciones, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V1: se pasa por $0.02 (documentos suman 490.02, monto 490)", () => {
  const modelo = modeloDe(
    [operacion(0, { monto: 490, numOperacion: "OP-2026-009", documentos: [0] })],
    [documento(0, 0, { impPagado: 490.02 })],
  );
  const resultado = validarV1(modelo);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.deepEqual(resultado.fallos[0], {
    operacionId: 0,
    complementoId: 0,
    numOperacion: "OP-2026-009",
    monto: 490,
    sumaDocumentos: 490.02,
    diferencia: 0.02,
  });
});

test("V1: se queda corto (documentos suman 489.98, monto 490)", () => {
  const modelo = modeloDe(
    [operacion(0, { monto: 490, numOperacion: "OP-2026-009", documentos: [0] })],
    [documento(0, 0, { impPagado: 489.98 })],
  );
  const resultado = validarV1(modelo);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].diferencia, -0.02);
  assert.equal(resultado.fallos[0].sumaDocumentos, 489.98);
});

test("V1: dentro de la tolerancia cuadra, también en el borde", () => {
  const dentro = modeloDe(
    [operacion(0, { monto: 100, documentos: [0] })],
    [documento(0, 0, { impPagado: 100.005 })],
  );
  assert.equal(validarV1(dentro).correctas, 1, "una diferencia menor que la tolerancia cuadra");
  const borde = modeloDe(
    [operacion(0, { monto: 100, documentos: [0] })],
    [documento(0, 0, { impPagado: 100.01 })],
  );
  assert.equal(validarV1(borde).correctas, 1, "una diferencia igual a la tolerancia cuadra");
  assert.equal(validarV1(borde).conError, 0);
});

test("V1: una operación sin documentos no es un error, es sin datos para juzgar", () => {
  const sola = modeloDe([operacion(0, { monto: 490, documentos: [] })]);
  const resultadoSola = validarV1(sola);
  assert.equal(resultadoSola.aplica, false, "sin operaciones juzgables la regla no aplica");
  assert.equal(resultadoSola.operaciones, 0);
  assert.equal(resultadoSola.conError, 0);
  assert.equal(resultadoSola.noVerificables, 1);
  const mixta = modeloDe(
    [
      operacion(0, { monto: 490, documentos: [0] }),
      operacion(1, { monto: 490, numOperacion: "OP-2026-010A", documentos: [] }),
    ],
    [documento(0, 0, { impPagado: 490 })],
  );
  const resultadoMixta = validarV1(mixta);
  assert.equal(resultadoMixta.aplica, true);
  assert.equal(resultadoMixta.correctas, 1);
  assert.equal(resultadoMixta.noVerificables, 1, "la operación sin documentos se cuenta aparte");
  assert.equal(resultadoMixta.conError, 0);
});

test("V1: sin Monto o sin ImpPagado no se puede juzgar", () => {
  const sinMonto = modeloDe(
    [operacion(0, { monto: null, documentos: [0] })],
    [documento(0, 0, { impPagado: 490 })],
  );
  assert.equal(validarV1(sinMonto).noVerificables, 1);
  assert.equal(validarV1(sinMonto).conError, 0);
  const sinPagado = modeloDe(
    [operacion(0, { monto: 490, documentos: [0] })],
    [documento(0, 0, { impPagado: null })],
  );
  assert.equal(validarV1(sinPagado).noVerificables, 1);
  assert.equal(validarV1(sinPagado).conError, 0);
});

test("V1: un modelo sin operaciones no aplica", () => {
  const resultado = validarV1(modeloDe([]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.operaciones, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V1: validarV1 no cambia el modelo", () => {
  const modelo = modeloDe(
    [operacion(0, { monto: 490, documentos: [0, 1] })],
    [documento(0, 0, { impPagado: 300 }), documento(1, 0, { impPagado: 190 })],
  );
  const antes = JSON.stringify(modelo);
  validarV1(modelo);
  assert.equal(JSON.stringify(modelo), antes, "la validación solo lee el modelo, nunca lo muta");
});

test("V1: validarV1 exige el modelo", () => {
  assert.throws(() => validarV1(null), TypeError);
  assert.throws(() => validarV1({}), TypeError);
  assert.throws(() => validarV1({ operaciones: [], documentos: "no-es-lista" }), TypeError);
});

test("V1: el fixture sale limpio (9 juzgadas, 0 errores, 2 sin documentos)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV1(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.operaciones, ESPERADO.operaciones - 2, "las 2 operaciones sin documentos no se juzgan");
  assert.equal(resultado.correctas, ESPERADO.operaciones - 2);
  assert.equal(resultado.conError, 0, "ninguna operación del fixture descuadra");
  assert.equal(resultado.noVerificables, 2, "las 2 operaciones sin documentos se cuentan aparte");
  assert.deepEqual(resultado.fallos, []);
});

test("V1: el bloque nombra la operación infractora con su diferencia exacta, no solo un conteo", () => {
  const resultado = {
    regla: "V1", aplica: true, operaciones: 2, correctas: 1, conError: 1,
    noVerificables: 0,
    fallos: [{
      operacionId: 8, complementoId: 8, numOperacion: "OP-2026-009",
      monto: 490, sumaDocumentos: 490.02, diferencia: 0.02,
    }],
  };
  const html = renderValidacionV1Pagos(resultado);
  assert.ok(html.includes("data-th-pagos-validacion-v1"), "el bloque lleva su marca");
  assert.ok(html.includes("OP-2026-009"), "el bloque nombra la operación infractora");
  assert.ok(html.includes("$0.02"), "el bloque muestra la diferencia exacta");
  assert.ok(html.includes("$490.02"), "el bloque muestra la suma de documentos");
  assert.ok(html.includes("1 de 2"), "el bloque muestra el conteo de afectadas");
  const limpio = renderValidacionV1Pagos({
    regla: "V1", aplica: true, operaciones: 9, correctas: 9, conError: 0,
    noVerificables: 2, fallos: [],
  });
  assert.ok(limpio.includes("9 de 9"), "sin error el bloque dice cuántas cuadran");
  assert.ok(limpio.includes("2 sin datos para revisar"), "sin error el bloque cuenta las no verificables");
  assert.ok(!limpio.includes("is-error"), "sin error el bloque no se marca como error");
  const noAplica = renderValidacionV1Pagos({
    regla: "V1", aplica: false, operaciones: 0, correctas: 0, conError: 0,
    noVerificables: 1, fallos: [],
  });
  assert.ok(noAplica.includes("no aplica"), "sin operaciones juzgables la regla dice que no aplica");
});

test("V1: Registro marca la fila infractora con su diferencia exacta", () => {
  const modelo = modeloDe(
    [
      operacion(0, { monto: 490, numOperacion: "OP-2026-008", documentos: [0] }),
      operacion(1, { monto: 490, numOperacion: "OP-2026-009", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 490.02 })],
  );
  const filas = filasRegistroPagos(modelo);
  const v1 = validarV1(modelo);
  const html = renderTablaRegistroPagos(filas, { v1 });
  assert.equal((html.match(/class="is-error"/g) || []).length, 1, "solo la fila infractora se marca");
  assert.ok(html.includes("V1: documentos suman $490.02; diferencia $0.02"), "la fila muestra la diferencia exacta");
  assert.ok(html.includes("OP-2026-009"), "la fila marcada es la de la operación infractora");
  const sinV1 = renderTablaRegistroPagos(filas);
  assert.ok(!sinV1.includes("is-error"), "sin el resultado de V1 no se marca ninguna fila");
  assert.equal((sinV1.match(/<tr/g) || []).length, 3, "el encabezado más las dos filas");
});

test("V1: el contenido de Registro muestra el bloque V1 junto a su tabla", async () => {
  const modelo = await modeloDelFixture();
  const contenido = contenidoConVentana({
    pestana: "registro",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v1"), "Registro muestra el bloque de V1");
  assert.ok(contenido.includes("9 de 9"), "con el fixture, V1 dice que las 9 cuadran");
  assert.ok(!contenido.includes("is-error"), "con el fixture, ninguna fila de Registro se marca");
  assert.ok(contenido.includes("data-th-pagos-registro"), "la tabla de Registro sigue ahí");
});

test("V1: con una operación manipulada, Registro muestra la infractora y la marca", () => {
  const modelo = modeloDe(
    [
      operacion(0, { monto: 490, numOperacion: "OP-2026-008", documentos: [0] }),
      operacion(1, { monto: 490, numOperacion: "OP-2026-009", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 489.98 })],
  );
  const contenido = contenidoConVentana({
    pestana: "registro",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("OP-2026-009"), "el bloque nombra la operación infractora");
  assert.ok(contenido.includes("diferencia -$0.02"), "el bloque muestra la diferencia exacta con su signo");
  assert.equal((contenido.match(/is-error/g) || []).length, 2, "el bloque y la fila infractora se marcan");
});
