// Fase 5, Paso 2 — Cada escenario de la matriz, convertido en test
// del motor.
//
// Por cada escenario de core/catalogo.js, un test que construye su
// modelo mínimo y comprueba que las validaciones V1–V8 dan
// exactamente el resultado que la matriz promete. La matriz es la
// fuente: el test lee los veredictos esperados de ESCENARIOS_PAGOS
// (no los repite a mano), así que cambiar una regla sin actualizar
// la matriz rompe un test, y cambiar la matriz sin que el motor la
// cumpla también. Son 15 tests, uno por escenario (ESC-01..ESC-15).
//
// Cómo se construye cada modelo mínimo: con el constructor real
// buildPagosModel (el contrato congelado de la Fase 1), a partir
// de la misma forma que entrega parsePagosLote (resultados con
// aplica, uuid, fecha, total y pagos con sus documentos). Nada se
// construye a mano fila a fila: si el contrato cambia, estos tests
// lo notan igual que el resto de la suite.
//
// Cómo se comparan los veredictos (el contrato de la cabecera de
// catalogo.js, aplicado al resultado de computeValidationsPagos):
// "no-aplica" cuando la regla no aplica; "error" cuando conError
// es al menos uno; "aviso" cuando conAviso es al menos uno y no
// hay errores; "correcta" en el resto. Ninguno de los 15 declara
// "no-aplica" hoy: todos los modelos mínimos traen los datos
// completos, así que las ocho reglas aplican en los 15, y la
// comparación lo exige (una regla que no aplicara fallaría aquí).
//
// Los importes son dato de cada escenario, no cifras del fixture:
// importes redondos de ejemplo (1000, 400, 600...) y las
// diferencias que cada caso declara en palabras (un centavo, cinco
// centavos, un peso). El insoluto de ESC-08 se escribe como
// expresión redondeada (100 menos 99.99), nunca como literal: la
// tolerancia única vive solo en core/defaults.js y ningún otro
// archivo del módulo la escribe "a mano".
//
// Los dos casos delicados del Paso 1, comprobados aquí con el
// motor: ESC-12 (duplicado) marca V3 error y V7 error a la vez
// (el panel valida el modelo completo tal como se cargó; la
// exclusión del duplicado vive en el Resumen, no en las
// validaciones) y ESC-10 (pago sin datos bancarios) sale con las
// ocho correctas, dejando asentado el hueco conocido: ninguna
// V1–V8 lee datos bancarios (la regla de datos bancarios según
// forma del spec §9 V7 no tiene paso en la Fase 2 del plan).
// Ningún escenario fija la V6 literal (pago anterior a la fecha
// de la factura): esa decisión sigue pendiente de Manuel y la V6
// que se comprueba aquí es la implementada, la del pago posterior
// a la fecha de su complemento.

import test from "node:test";
import assert from "node:assert/strict";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { computeValidationsPagos } from "../src/tablas-hibrido/pagos/core/validations.js";
import {
  ESCENARIOS_PAGOS,
  REGLAS_CATALOGO,
} from "../src/tablas-hibrido/pagos/core/catalogo.js";

// Fechas del caso base: el pago precede a su comprobante, que es
// lo normal en datos reales (pagos del 10 con comprobante del 15),
// así que V6 no marca nada en ningún escenario. La fecha de
// emisión de la factura no está en el modelo (ver la cabecera).
const FECHA_COMPROBANTE = "2026-01-15T12:00:00";
const FECHA_PAGO = "2026-01-10T12:00:00";

// Un documento del lote, en la forma que entrega el parser.
function documento({
  idDocumento,
  numParcialidad = 1,
  monedaDR = "MXN",
  impSaldoAnt,
  impPagado,
  impSaldoInsoluto,
  serie = "A",
  folio = "1001",
}) {
  return {
    idDocumento,
    serie,
    folio,
    monedaDR,
    numParcialidad,
    impSaldoAnt,
    impPagado,
    impSaldoInsoluto,
  };
}

// Un pago del lote, en la forma que entrega el parser. Por defecto
// trae datos bancarios completos (transferencia con cuentas): solo
// ESC-10 los deja vacíos, que es justo su caso.
function pago({
  monto,
  numOperacion = "1",
  formaPago = "03",
  moneda = "MXN",
  fechaPago = FECHA_PAGO,
  documentos,
  rfcEmisorCtaOrd = "AAA010101AAA",
  nomBancoOrdExt = "BANCO EJEMPLO",
  ctaOrdenante = "0123456789",
  rfcEmisorCtaBen = "BBB010101BBB",
  ctaBeneficiario = "9876543210",
}) {
  return {
    fechaPago,
    formaPago,
    moneda,
    monto,
    numOperacion,
    rfcEmisorCtaOrd,
    nomBancoOrdExt,
    ctaOrdenante,
    rfcEmisorCtaBen,
    ctaBeneficiario,
    documentos,
  };
}

// Un complemento del lote, en la forma que entrega el parser.
function complemento({ uuid, archivo, total, pagos, fecha = FECHA_COMPROBANTE }) {
  return {
    name: archivo,
    aplica: true,
    uuid,
    fecha,
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total,
    pagos,
  };
}

// El lote mínimo de cada escenario, en la forma que entrega
// parsePagosLote. Cada función es el caso: qué trae y qué no trae.
const LOTE_MINIMO_POR_ESCENARIO = {
  // ESC-01 — Pago a una factura: un complemento, un pago, un
  // documento que se liquida.
  "ESC-01": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-01",
        archivo: "esc-01.xml",
        total: 1000,
        pagos: [
          pago({
            monto: 1000,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-01",
                impSaldoAnt: 1000,
                impPagado: 1000,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-02 — Pago a dos facturas: un pago que cubre dos
  // documentos; el monto es la suma de los dos importes pagados.
  "ESC-02": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-02",
        archivo: "esc-02.xml",
        total: 1000,
        pagos: [
          pago({
            monto: 1000,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-02-A",
                impSaldoAnt: 400,
                impPagado: 400,
                impSaldoInsoluto: 0,
              }),
              documento({
                idDocumento: "DOC-ESC-02-B",
                folio: "1002",
                impSaldoAnt: 600,
                impPagado: 600,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-03 — Pago a tres facturas: un pago que cubre tres
  // documentos; el monto es la suma de los tres importes pagados.
  "ESC-03": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-03",
        archivo: "esc-03.xml",
        total: 1000,
        pagos: [
          pago({
            monto: 1000,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-03-A",
                impSaldoAnt: 300,
                impPagado: 300,
                impSaldoInsoluto: 0,
              }),
              documento({
                idDocumento: "DOC-ESC-03-B",
                folio: "1002",
                impSaldoAnt: 300,
                impPagado: 300,
                impSaldoInsoluto: 0,
              }),
              documento({
                idDocumento: "DOC-ESC-03-C",
                folio: "1003",
                impSaldoAnt: 400,
                impPagado: 400,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-04 — Parcialidades secuenciales: el mismo documento se
  // paga en parcialidades 1, 2 y 3; el saldo anterior de cada una
  // continúa el insoluto de la anterior y la última liquida.
  "ESC-04": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-04",
        archivo: "esc-04.xml",
        total: 900,
        pagos: [
          pago({
            monto: 300,
            numOperacion: "1",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-04",
                numParcialidad: 1,
                impSaldoAnt: 900,
                impPagado: 300,
                impSaldoInsoluto: 600,
              }),
            ],
          }),
          pago({
            monto: 300,
            numOperacion: "2",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-04",
                numParcialidad: 2,
                impSaldoAnt: 600,
                impPagado: 300,
                impSaldoInsoluto: 300,
              }),
            ],
          }),
          pago({
            monto: 300,
            numOperacion: "3",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-04",
                numParcialidad: 3,
                impSaldoAnt: 300,
                impPagado: 300,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-05 — Comprobante multi-pago: un complemento con tres
  // nodos Pago; su total es la suma de los tres montos.
  "ESC-05": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-05",
        archivo: "esc-05.xml",
        total: 600,
        pagos: [
          pago({
            monto: 100,
            numOperacion: "1",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-05-A",
                impSaldoAnt: 100,
                impPagado: 100,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
          pago({
            monto: 200,
            numOperacion: "2",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-05-B",
                folio: "1002",
                impSaldoAnt: 200,
                impPagado: 200,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
          pago({
            monto: 300,
            numOperacion: "3",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-05-C",
                folio: "1003",
                impSaldoAnt: 300,
                impPagado: 300,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-06 — Pago que liquida: el importe pagado deja el
  // insoluto en cero.
  "ESC-06": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-06",
        archivo: "esc-06.xml",
        total: 250,
        pagos: [
          pago({
            monto: 250,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-06",
                impSaldoAnt: 250,
                impPagado: 250,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-07 — Pago parcial: el importe pagado deja saldo
  // insoluto mayor que cero.
  "ESC-07": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-07",
        archivo: "esc-07.xml",
        total: 400,
        pagos: [
          pago({
            monto: 400,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-07",
                impSaldoAnt: 1000,
                impPagado: 400,
                impSaldoInsoluto: 600,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-08 — Redondeo dentro de tolerancia: la suma de los
  // importes pagados difiere del monto del pago en un centavo, el
  // límite de la tolerancia única (inclusivo). El insoluto se
  // escribe como expresión redondeada para no escribir la
  // tolerancia "a mano": es 100 menos 99.99, en centavos.
  "ESC-08": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-08",
        archivo: "esc-08.xml",
        total: 100,
        pagos: [
          pago({
            monto: 100,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-08",
                impSaldoAnt: 100,
                impPagado: 99.99,
                impSaldoInsoluto: Math.round((100 - 99.99) * 100) / 100,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-09 — Redondeo fuera de tolerancia: el monto del pago
  // difiere cinco centavos de la suma de los importes pagados.
  // El insoluto del documento sí cuadra.
  "ESC-09": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-09",
        archivo: "esc-09.xml",
        total: 100,
        pagos: [
          pago({
            monto: 100,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-09",
                impSaldoAnt: 100,
                impPagado: 99.95,
                impSaldoInsoluto: 0.05,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-10 — Pago sin datos bancarios: forma 03 (transferencia)
  // sin cuenta ordenante ni cuenta beneficiaria. Ninguna V1–V8
  // lee datos bancarios, así que el motor no lo marca: el
  // escenario deja asentado ese hueco conocido (ver la cabecera).
  "ESC-10": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-10",
        archivo: "esc-10.xml",
        total: 800,
        pagos: [
          pago({
            monto: 800,
            rfcEmisorCtaOrd: null,
            nomBancoOrdExt: null,
            ctaOrdenante: null,
            rfcEmisorCtaBen: null,
            ctaBeneficiario: null,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-10",
                impSaldoAnt: 800,
                impPagado: 800,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-11 — Moneda distinta: el pago va en MXN y su documento
  // en USD. El modelo no lleva tipo de cambio, así que la
  // conversión no se puede confirmar.
  "ESC-11": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-11",
        archivo: "esc-11.xml",
        total: 1000,
        pagos: [
          pago({
            monto: 1000,
            moneda: "MXN",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-11",
                monedaDR: "USD",
                impSaldoAnt: 1000,
                impPagado: 1000,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-12 — Duplicado en sesión: el mismo UUID de complemento
  // aparece dos veces, como copia exacta (mismo contenido en
  // ambas copias, distinto archivo). La segunda copia es error
  // de V7 y su documento repite la parcialidad 1, error de V3.
  "ESC-12": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-12",
        archivo: "esc-12-a.xml",
        total: 500,
        pagos: [
          pago({
            monto: 500,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-12",
                impSaldoAnt: 500,
                impPagado: 500,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
      complemento({
        uuid: "uuid-esc-12",
        archivo: "esc-12-b.xml",
        total: 500,
        pagos: [
          pago({
            monto: 500,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-12",
                impSaldoAnt: 500,
                impPagado: 500,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-13 — Insoluto alterado en un peso: el insoluto del XML
  // difiere un peso de su saldo anterior menos lo pagado.
  "ESC-13": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-13",
        archivo: "esc-13.xml",
        total: 400,
        pagos: [
          pago({
            monto: 400,
            documentos: [
              documento({
                idDocumento: "DOC-ESC-13",
                impSaldoAnt: 1000,
                impPagado: 400,
                impSaldoInsoluto: 601,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-14 — Forma de pago por definir: clave 99 del catálogo
  // SAT c_FormaPago, válida pero para revisar.
  "ESC-14": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-14",
        archivo: "esc-14.xml",
        total: 700,
        pagos: [
          pago({
            monto: 700,
            formaPago: "99",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-14",
                impSaldoAnt: 700,
                impPagado: 700,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),

  // ESC-15 — Total del complemento descuadrado: el total difiere
  // cinco centavos de la suma de los montos de sus pagos. Cada
  // pago por separado cuadra con su documento.
  "ESC-15": () => ({
    resultados: [
      complemento({
        uuid: "uuid-esc-15",
        archivo: "esc-15.xml",
        total: 999.95,
        pagos: [
          pago({
            monto: 600,
            numOperacion: "1",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-15-A",
                impSaldoAnt: 600,
                impPagado: 600,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
          pago({
            monto: 400,
            numOperacion: "2",
            documentos: [
              documento({
                idDocumento: "DOC-ESC-15-B",
                folio: "1002",
                impSaldoAnt: 400,
                impPagado: 400,
                impSaldoInsoluto: 0,
              }),
            ],
          }),
        ],
      }),
    ],
    errores: [],
  }),
};

// El veredicto de una regla a partir de su resultado, con el
// vocabulario de la matriz (ver la cabecera de catalogo.js).
function veredictoDe(resultado) {
  if (!resultado.aplica) return "no-aplica";
  if (resultado.conError >= 1) return "error";
  if ((resultado.conAviso ?? 0) >= 1) return "aviso";
  return "correcta";
}

function resultadoDe(reglas, regla) {
  return reglas.find((resultado) => resultado.regla === regla);
}

// Aserciones exactas, además del veredicto: la diferencia exacta
// en centavos o el motivo exacto de la marca, donde la matriz lo
// promete en su "qué debería pasar". Solo los escenarios que
// marcan algo las llevan; el resto se juzga solo por veredicto.
const ASERCIONES_EXACTAS = {
  "ESC-09": (reglas) => {
    const v1 = resultadoDe(reglas, "V1");
    assert.equal(v1.fallos.length, 1, "ESC-09.V1 marca una operación");
    assert.equal(v1.fallos[0].diferencia, -0.05, "ESC-09.V1 diferencia exacta");
  },
  "ESC-11": (reglas) => {
    const v8 = resultadoDe(reglas, "V8");
    assert.equal(v8.avisos.length, 1, "ESC-11.V8 marca un documento");
    assert.equal(v8.avisos[0].motivo, "moneda-distinta-pago", "ESC-11.V8 motivo");
  },
  "ESC-12": (reglas) => {
    const v3 = resultadoDe(reglas, "V3");
    assert.equal(v3.fallos.length, 1, "ESC-12.V3 marca un documento");
    assert.equal(v3.fallos[0].motivo, "repetida", "ESC-12.V3 motivo");
    const v7 = resultadoDe(reglas, "V7");
    assert.equal(v7.fallos.length, 1, "ESC-12.V7 marca una copia");
    assert.equal(v7.fallos[0].complementoId, 1, "ESC-12.V7 marca la segunda copia");
    assert.equal(v7.fallos[0].uuid, "uuid-esc-12", "ESC-12.V7 marca el UUID duplicado");
  },
  "ESC-13": (reglas) => {
    const v2 = resultadoDe(reglas, "V2");
    assert.equal(v2.fallos.length, 1, "ESC-13.V2 marca un documento");
    assert.equal(v2.fallos[0].diferencia, 1, "ESC-13.V2 diferencia exacta");
  },
  "ESC-14": (reglas) => {
    const v4 = resultadoDe(reglas, "V4");
    assert.equal(v4.avisos.length, 1, "ESC-14.V4 marca una operación");
    assert.equal(v4.avisos[0].motivo, "por-definir", "ESC-14.V4 motivo");
    assert.equal(v4.avisos[0].formaPago, "99", "ESC-14.V4 clave");
  },
  "ESC-15": (reglas) => {
    const v5 = resultadoDe(reglas, "V5");
    assert.equal(v5.fallos.length, 1, "ESC-15.V5 marca un complemento");
    assert.equal(v5.fallos[0].diferencia, 0.05, "ESC-15.V5 diferencia exacta");
  },
};

// Un test por escenario de la matriz: el modelo mínimo del caso
// pasa por el motor completo (las ocho validaciones, en orden) y
// cada veredicto debe ser exactamente el que la matriz promete.
// Si un escenario no tiene modelo mínimo, el test falla a
// propósito: la matriz no puede crecer sin su caso.
for (const escenario of ESCENARIOS_PAGOS) {
  test(`${escenario.id} ${escenario.nombre}: V1–V8 dan lo que la matriz promete`, () => {
    const construir = LOTE_MINIMO_POR_ESCENARIO[escenario.id];
    assert.ok(
      typeof construir === "function",
      `${escenario.id} no tiene modelo mínimo`,
    );
    const modelo = buildPagosModel(construir());
    const { reglas } = computeValidationsPagos(modelo);
    assert.equal(reglas.length, 8, `${escenario.id} juzga las ocho reglas`);
    for (const regla of REGLAS_CATALOGO) {
      const resultado = resultadoDe(reglas, regla);
      assert.ok(resultado, `${escenario.id}.${regla} tiene resultado`);
      assert.equal(
        veredictoDe(resultado),
        escenario.validaciones[regla],
        `${escenario.id}.${regla}: la matriz promete "${escenario.validaciones[regla]}"`,
      );
    }
    const asercionExacta = ASERCIONES_EXACTAS[escenario.id];
    if (asercionExacta) asercionExacta(reglas);
  });
}
