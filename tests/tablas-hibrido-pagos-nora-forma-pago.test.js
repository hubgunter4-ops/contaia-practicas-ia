// Fase 5, Paso 6 — Segundo prompt de Nora: resumen por forma de pago.
//
// La respuesta es una lectura de la distribución de `aggregate.js`
// (la misma de la vista Resumen y del Excel): conteo, importe y
// porcentaje por clave, nombrando la clave y su nombre SAT. Ninguna
// distribución se calcula dentro del prompt: los números salen de
// `contexto.resumen.distribucionPorFormaPago`, que `resumenPagos` ya
// calculó al construir el contexto. Cada renglón cita las
// operaciones de Registro que lo componen.
//
// Las cifras de este archivo son de los lotes inventados aquí mismo
// o del fixture del video, como en los demás tests de Pagos: ninguna
// cifra del fixture aparece en código de producción. Lote C ("Cobranza
// enero"): 01 Efectivo $500.00, 02 Cheque nominativo $2,000.00 y 03
// Transferencia $600.00 (total $3,100.00). Lote D: la misma forma en
// dos monedas (MXN y USD) para el caso de varias monedas.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  buildNoraPagosContext, contextoPagosVacio, distribucionConCitas,
  esPreguntaFormaPago, formasMencionadas, respuestaSinFormaPago,
  respuestaSinPagos,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { handleTutorStream } from "../src/tutor/server.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, moneda?, monto, doctos?: [{ id, serie, folio, parcialidad,
// ant, pagado, insoluto }] }. (Mismo constructor que los tests de
// perímetro y de saldos.) `forma: null` omite FormaDePagoP: el parser
// lo deja en null y la operación no tiene fila en la distribución.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="${p.fecha ?? "2026-01-14T09:00:00"}"${p.forma == null ? "" : ` FormaDePagoP="${p.forma}"`} MonedaP="${p.moneda ?? "MXN"}" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}" Serie="${d.serie}" Folio="${d.folio}" MonedaDR="MXN" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
          )
          .join("") +
        `</pago20:Pago>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-01-15T10:30:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-01-15T10:31:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${total}"/>
      ${pagosXml}
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

const RFC = "AAA010101AAA";
const ID_A1002 = "aaaaaaaa-1111-2222-3333-444444444444";
const ID_A1003 = "bbbbbbbb-1111-2222-3333-444444444444";
const ID_B2001 = "cccccccc-1111-2222-3333-444444444444";
const ID_C3001 = "dddddddd-1111-2222-3333-444444444444";

const LOTE_C = [
  {
    name: "pago-C1.xml",
    text: xmlPago("11111111-aaaa-1111-aaaa-111111111111", "500.00", [
      {
        forma: "01",
        monto: "500.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-C2.xml",
    text: xmlPago("22222222-bbbb-2222-bbbb-222222222222", "2000.00", [
      {
        forma: "02",
        monto: "2000.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "2000.00", pagado: "2000.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-C3.xml",
    text: xmlPago("33333333-cccc-3333-cccc-333333333333", "600.00", [
      {
        forma: "03",
        monto: "600.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "1000.00", pagado: "600.00", insoluto: "400.00" },
        ],
      },
    ]),
  },
];

const LOTE_D = [
  {
    name: "pago-D1.xml",
    text: xmlPago("44444444-dddd-4444-dddd-444444444444", "500.00", [
      {
        forma: "01",
        moneda: "MXN",
        monto: "500.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-D2.xml",
    text: xmlPago("55555555-eeee-5555-eeee-555555555555", "100.00", [
      {
        forma: "01",
        moneda: "USD",
        monto: "100.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

// Dos complementos con el mismo UUID: el segundo es la copia
// duplicada que V7 excluye (la primera se conserva).
const UUID_DUPLICADO = "66666666-ffff-6666-ffff-666666666666";
const LOTE_DUP = [
  {
    name: "pago-E1.xml",
    text: xmlPago(UUID_DUPLICADO, "500.00", [
      {
        forma: "01",
        monto: "500.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-E2.xml",
    text: xmlPago(UUID_DUPLICADO, "700.00", [
      {
        forma: "01",
        monto: "700.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "700.00", pagado: "700.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

// Lote con fechas de pago distintas: el Efectivo son las dos
// operaciones más antiguas (ids 0 y 1) y la Transferencia las dos más
// recientes (ids 2 y 3). En Registro (fecha descendente) el Efectivo
// son las filas 3 y 4 y la Transferencia las 1 y 2: la posición no es
// el id + 1.
const LOTE_FECHAS = [
  {
    name: "pago-G1.xml",
    text: xmlPago("88888888-1111-8888-1111-888888888888", "100.00", [
      {
        forma: "01", fecha: "2026-01-05T09:00:00", monto: "100.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-G2.xml",
    text: xmlPago("99999999-2222-9999-2222-999999999999", "200.00", [
      {
        forma: "01", fecha: "2026-01-06T09:00:00", monto: "200.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "200.00", pagado: "200.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-G3.xml",
    text: xmlPago("aaaaaaaa-3333-aaaa-3333-aaaaaaaaaaaa", "400.00", [
      {
        forma: "03", fecha: "2026-01-07T09:00:00", monto: "400.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "400.00", pagado: "400.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-G4.xml",
    text: xmlPago("bbbbbbbb-4444-bbbb-4444-bbbbbbbbbbbb", "500.00", [
      {
        forma: "03", fecha: "2026-01-08T09:00:00", monto: "500.00",
        doctos: [
          { id: ID_C3001, serie: "C", folio: "3001", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

const LOTE_SIN_FORMA = [
  {
    name: "pago-F1.xml",
    text: xmlPago("77777777-1111-7777-1111-777777777777", "300.00", [
      {
        forma: null,
        monto: "300.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "300.00", pagado: "300.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

function contextoC() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_C)), { rfc: RFC, sesion: "Cobranza enero" });
}

function contextoD() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_D)), { rfc: RFC, sesion: "Cobranza enero" });
}

function contextoDup() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_DUP)), { rfc: RFC, sesion: "Cobranza enero" });
}

function contextoFechas() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_FECHAS)), { rfc: RFC, sesion: "Cobranza enero" });
}

function contextoSinForma() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_SIN_FORMA)), { rfc: RFC, sesion: "Cobranza enero" });
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { section: "pagos" }, pagosContext });
}

// ---------------------------------------------------------------------------
// El detector: qué preguntas piden el resumen por forma de pago
// ---------------------------------------------------------------------------

test("esPreguntaFormaPago reconoce las formas de pedir el resumen por forma de pago", () => {
  for (const pregunta of [
    "¿cuál es el resumen por forma de pago?",
    "resumen por forma de pago",
    "dame el resumen por formas de pago",
    "¿cómo se distribuyen los pagos?",
    "¿cómo se distribuye el pago?",
    "¿cuánto se pagó en efectivo?",
    "¿cuánto se pagó con tarjeta?",
    "¿cuánto se pagó por transferencia?",
    "¿cuánto se pagó con tarjeta de crédito?",
    "¿cuánto se pagó con cheque nominativo?",
    "¿en qué forma se pagó?",
    "¿cuánto se pagó con la forma 03?",
    "¿qué es lo que se pagó en efectivo?",
  ]) {
    assert.equal(esPreguntaFormaPago(pregunta), true, pregunta);
  }
  for (const pregunta of [
    "¿qué es el IVA?",
    "¿cuánto pago de ISR?",
    "¿qué es la forma de pago?",
    "¿qué es un cheque?",
    "¿qué significa transferencia electrónica?",
    "¿cómo se paga el ISR?",
    "¿cómo se pagó?",
    "¿cuánto pagué en total?",
    "¿qué facturas quedan con saldo?",
    "resico 30000",
  ]) {
    assert.equal(esPreguntaFormaPago(pregunta), false, pregunta);
  }
});

test("formasMencionadas reconoce la forma nombrada, por nombre o por clave", () => {
  assert.deepEqual(formasMencionadas("¿cuánto se pagó en efectivo?"), ["01"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con tarjeta de crédito?"), ["04"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con tarjeta?"), ["04", "28", "29"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con tarjeta de crédito o débito?"), ["04", "28"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con cheque?"), ["02"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con monedero electrónico?"), ["05"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó por subrogación?"), ["13"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con la forma 03?"), ["03"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con la forma 3?"), ["03"]);
  assert.deepEqual(formasMencionadas("¿cuánto se pagó con la clave 99?"), ["99"]);
  assert.deepEqual(formasMencionadas("¿qué es el IVA?"), []);
  assert.deepEqual(formasMencionadas("resumen por forma de pago"), []);
});

// ---------------------------------------------------------------------------
// La distribución con sus citas: números del resumen, operaciones de Registro
// ---------------------------------------------------------------------------

test("distribucionConCitas lee los números del resumen y cita las operaciones de cada renglón", () => {
  const filas = distribucionConCitas(contextoC());
  assert.equal(filas.length, 3);
  assert.deepEqual(filas[0], {
    formaPago: "01", moneda: "MXN", operaciones: 1, importe: 500, porcentaje: 16.13, operacionIds: [0], filasRegistro: [1],
  });
  assert.deepEqual(filas[1], {
    formaPago: "02", moneda: "MXN", operaciones: 1, importe: 2000, porcentaje: 64.52, operacionIds: [1], filasRegistro: [2],
  });
  assert.deepEqual(filas[2], {
    formaPago: "03", moneda: "MXN", operaciones: 1, importe: 600, porcentaje: 19.35, operacionIds: [2], filasRegistro: [3],
  });
  // La misma forma en dos monedas son dos renglones, cada uno con su
  // porcentaje sobre el total de su propia moneda (V8).
  const filasD = distribucionConCitas(contextoD());
  assert.equal(filasD.length, 2);
  assert.equal(filasD[0].moneda, "MXN");
  assert.equal(filasD[0].porcentaje, 100);
  assert.deepEqual(filasD[0].operacionIds, [0]);
  assert.deepEqual(filasD[0].filasRegistro, [1]);
  assert.equal(filasD[1].moneda, "USD");
  assert.equal(filasD[1].porcentaje, 100);
  assert.deepEqual(filasD[1].operacionIds, [1]);
  assert.deepEqual(filasD[1].filasRegistro, [2]);
  assert.throws(() => distribucionConCitas(null), TypeError);
});

test("distribucionConCitas no cita las operaciones de la copia duplicada que V7 excluye", () => {
  const contexto = contextoDup();
  // La distribución ya excluye la copia: 1 operación, $500.00.
  assert.equal(contexto.resumen.duplicadosExcluidos, 1);
  assert.equal(contexto.resumen.distribucionPorFormaPago.length, 1);
  assert.equal(contexto.resumen.distribucionPorFormaPago[0].importe, 500);
  // El contexto trae las dos operaciones; la cita es solo la
  // conservada (la primera copia): la segunda no cuenta ni se cita.
  assert.equal(contexto.operaciones.length, 2);
  const filas = distribucionConCitas(contexto);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].operaciones, 1);
  assert.deepEqual(filas[0].operacionIds, [0]);
  assert.deepEqual(filas[0].filasRegistro, [1]);
});

// Reparación H (resumen por forma en base 0): con fechas distintas
// la posición en Registro no es el id + 1. El Efectivo (ids 0 y 1,
// los pagos más antiguos) son las filas 3 y 4 de Registro; la
// Transferencia (ids 2 y 3, los más recientes) son las filas 1 y 2.
test("distribucionConCitas cita la fila de Registro, no el id del modelo", () => {
  const filas = distribucionConCitas(contextoFechas());
  assert.equal(filas.length, 2);
  assert.deepEqual(filas[0].operacionIds, [0, 1]);
  assert.deepEqual(filas[0].filasRegistro, [3, 4]);
  assert.deepEqual(filas[1].operacionIds, [2, 3]);
  assert.deepEqual(filas[1].filasRegistro, [1, 2]);
  const respuesta = preguntar("¿cuál es el resumen por forma de pago?", contextoFechas());
  assert.equal(respuesta.intent, "pagos_forma_pago");
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operaciones 3, 4): 2 operaciones · MXN $300.00 · 25.00%."));
  assert.ok(respuesta.text.includes("03 — Transferencia electrónica de fondos (Registro, operaciones 1, 2): 2 operaciones · MXN $900.00 · 75.00%."));
});

// ---------------------------------------------------------------------------
// La respuesta: los renglones de la distribución, con clave, nombre, conteo, importe y porcentaje
// ---------------------------------------------------------------------------

test("la respuesta lista cada forma con clave, nombre SAT, conteo, importe y porcentaje, con su cita", () => {
  const respuesta = preguntar("¿cuál es el resumen por forma de pago?", contextoC());
  assert.equal(respuesta.intent, "pagos_forma_pago");
  assert.ok(respuesta.text.startsWith("Resumen por forma de pago en la sesión «Cobranza enero» del RFC AAA010101AAA (total MXN $3,100.00):"));
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operación 1): 1 operación · MXN $500.00 · 16.13%."));
  assert.ok(respuesta.text.includes("02 — Cheque nominativo (Registro, operación 2): 1 operación · MXN $2,000.00 · 64.52%."));
  assert.ok(respuesta.text.includes("03 — Transferencia electrónica de fondos (Registro, operación 3): 1 operación · MXN $600.00 · 19.35%."));
  assert.ok(respuesta.text.includes("Revisión humana requerida"));
});

test("las variantes de la pregunta llegan al mismo resumen", () => {
  for (const pregunta of [
    "resumen por forma de pago",
    "¿cómo se distribuyen los pagos?",
    "¿cómo se distribuye el pago?",
  ]) {
    const respuesta = preguntar(pregunta, contextoC());
    assert.equal(respuesta.intent, "pagos_forma_pago", pregunta);
    assert.ok(respuesta.text.includes("01 — Efectivo"), pregunta);
    assert.ok(respuesta.text.includes("02 — Cheque nominativo"), pregunta);
    assert.ok(respuesta.text.includes("03 — Transferencia electrónica de fondos"), pregunta);
  }
});

test("con varias monedas, el encabezado lleva los totales por moneda y cada renglón su moneda", () => {
  const respuesta = preguntar("resumen por forma de pago", contextoD());
  assert.equal(respuesta.intent, "pagos_forma_pago");
  assert.ok(respuesta.text.startsWith("Resumen por forma de pago en la sesión «Cobranza enero» del RFC AAA010101AAA (totales por moneda: MXN $500.00, USD $100.00):"));
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operación 1): 1 operación · MXN $500.00 · 100.00%."));
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operación 2): 1 operación · USD $100.00 · 100.00%."));
});

// ---------------------------------------------------------------------------
// La forma concreta: solo su renglón, o el vacío si no tiene pagos
// ---------------------------------------------------------------------------

test("la pregunta por una forma concreta responde solo esa forma", () => {
  const respuesta = preguntar("¿cuánto se pagó en efectivo?", contextoC());
  assert.equal(respuesta.intent, "pagos_forma_pago");
  assert.ok(respuesta.text.startsWith("Pagos con 01 — Efectivo en la sesión «Cobranza enero» del RFC AAA010101AAA:"));
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operación 1): 1 operación · MXN $500.00 · 16.13%."));
  assert.ok(!respuesta.text.includes("02 — Cheque nominativo"));
  assert.ok(!respuesta.text.includes("03 — Transferencia electrónica de fondos"));
  const porClave = preguntar("¿cuánto se pagó con la forma 03?", contextoC());
  assert.equal(porClave.intent, "pagos_forma_pago");
  assert.ok(porClave.text.includes("03 — Transferencia electrónica de fondos"));
  assert.ok(!porClave.text.includes("01 — Efectivo"));
});

test("la forma concreta sin pagos responde que no hay pagos con esa forma, sin inventar una fila en cero", () => {
  const respuesta = preguntar("¿cuánto se pagó con tarjeta de crédito?", contextoC());
  assert.equal(respuesta.intent, "pagos_forma_pago_vacia");
  assert.equal(
    respuesta.text,
    `No hay pagos con Tarjeta de crédito (04) en la sesión «Cobranza enero» del RFC ${RFC}.\n\n— Revisión humana requerida antes de registrar, declarar o pagar.`,
  );
  // "Tarjeta" sola nombra las tres: ninguna tiene pagos en este lote.
  const tarjeta = preguntar("¿cuánto se pagó con tarjeta?", contextoC());
  assert.equal(tarjeta.intent, "pagos_forma_pago_vacia");
  assert.ok(tarjeta.text.startsWith("No hay pagos con Tarjeta de crédito (04), Tarjeta de débito (28) ni con Tarjeta de servicios (29) en la sesión «Cobranza enero»"));
  assert.equal(
    respuestaSinFormaPago({ rfc: RFC, sesion: "Cobranza enero", formas: ["04"] }),
    `No hay pagos con Tarjeta de crédito (04) en la sesión «Cobranza enero» del RFC ${RFC}.`,
  );
  assert.equal(
    respuestaSinFormaPago({ rfc: RFC, sesion: "Cobranza enero", formas: [] }),
    `En la sesión «Cobranza enero» del RFC ${RFC} no hay pagos con forma de pago registrada.`,
  );
  assert.equal(
    respuestaSinPagos({ rfc: RFC, sesion: "Cobranza enero" }),
    `No hay pagos registrados en la sesión «Cobranza enero» del RFC ${RFC}.`,
  );
});

test("sin ninguna forma registrada, la pregunta general responde el vacío sin inventar", () => {
  const contexto = contextoSinForma();
  assert.equal(contexto.resumen.distribucionPorFormaPago.length, 0);
  assert.equal(contexto.resumen.totalPagado, 300);
  const respuesta = preguntar("resumen por forma de pago", contexto);
  assert.equal(respuesta.intent, "pagos_forma_pago_vacia");
  assert.ok(respuesta.text.startsWith(`En la sesión «Cobranza enero» del RFC ${RFC} no hay pagos con forma de pago registrada.`));
});

test("sin sesión activa, la pregunta por forma de pago responde sin-sesión en vez de inventar", () => {
  const respuesta = preguntar("resumen por forma de pago", contextoPagosVacio({ rfc: RFC, sesion: "" }));
  assert.equal(respuesta.intent, "pagos_sin_sesion");
  assert.ok(respuesta.text.includes("No hay una sesión activa de Pagos 2.0"));
});

// ---------------------------------------------------------------------------
// Precedencia y no regresión
// ---------------------------------------------------------------------------

test("la pregunta por una factura concreta sigue siendo de factura, aunque mencione la forma de pago", () => {
  const respuesta = preguntar("¿qué forma de pago se usó para la factura A-1002?", contextoC());
  assert.equal(respuesta.intent, "pagos_factura");
  assert.ok(respuesta.text.includes("forma 03"));
  assert.notEqual(respuesta.intent, "pagos_forma_pago");
});

test("la pregunta por saldos sigue siendo de saldos, aunque la sesión tenga varias formas", () => {
  const respuesta = preguntar("¿qué facturas quedan con saldo?", contextoC());
  assert.equal(respuesta.intent, "pagos_con_saldo");
  assert.ok(respuesta.text.includes("A-1002"));
  assert.notEqual(respuesta.intent, "pagos_forma_pago");
});

test("las preguntas genéricas no se ven afectadas por el prompt nuevo", () => {
  const iva = preguntar("¿qué es el IVA?", contextoC());
  assert.equal(iva.intent, "tema");
  assert.equal(iva.topicId, "iva");
  // Una definición del término no pide el resumen.
  const definicion = preguntar("¿qué es la forma de pago?", contextoC());
  assert.notEqual(definicion.intent, "pagos_forma_pago");
  assert.ok(!definicion.text.includes("Resumen por forma de pago"));
  const definicionCheque = preguntar("¿qué es un cheque?", contextoC());
  assert.notEqual(definicionCheque.intent, "pagos_forma_pago");
  assert.ok(!definicionCheque.text.includes("Resumen por forma de pago"));
  // "¿cómo se pagó?" sin más no dispara el prompt (puede preguntar
  // por el procedimiento, no por la forma).
  const como = preguntar("¿cómo se pagó?", contextoC());
  assert.notEqual(como.intent, "pagos_forma_pago");
});

// ---------------------------------------------------------------------------
// Verificación del plan con el fixture real
// ---------------------------------------------------------------------------

const ZIP_FIXTURE = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

test("fixture: los tres renglones coinciden con el Paso 2 de la Fase 4 al centavo", async () => {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  const contexto = buildNoraPagosContext(modelo, { rfc: RFC, sesion: "Cobranza enero" });
  // Los números del resumen cuadran con la hoja de números esperados.
  const porForma = ESPERADO.porFormaPago;
  const filas = distribucionConCitas(contexto);
  assert.equal(filas.length, 3);
  for (const fila of filas) {
    const esperado = porForma[fila.formaPago];
    assert.equal(fila.operaciones, esperado.operaciones, fila.formaPago);
    assert.equal(fila.importe, esperado.importe, fila.formaPago);
    assert.equal(fila.porcentaje, esperado.porcentaje, fila.formaPago);
    // Las citas cubren exactamente las operaciones del renglón.
    assert.equal(fila.operacionIds.length, esperado.operaciones, fila.formaPago);
  }
  assert.deepEqual(filas[0].operacionIds, [0, 1]);
  assert.deepEqual(filas[1].operacionIds, [2]);
  assert.deepEqual(filas[2].operacionIds, [3, 4, 5, 6, 7, 8, 9, 10]);
  // Las citas son las filas de Registro (fecha de pago descendente),
  // no los ids del modelo (fecha ascendente): el Efectivo son las
  // filas 10 y 11, el Cheque la 9 y la Transferencia las 1–8.
  assert.deepEqual(filas[0].filasRegistro, [10, 11]);
  assert.deepEqual(filas[1].filasRegistro, [9]);
  assert.deepEqual(filas[2].filasRegistro, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(contexto.resumen.totalPagado, ESPERADO.totalPagado);
  const respuesta = preguntar("¿cuál es el resumen por forma de pago?", contexto);
  assert.equal(respuesta.intent, "pagos_forma_pago");
  assert.ok(respuesta.text.startsWith("Resumen por forma de pago en la sesión «Cobranza enero» del RFC AAA010101AAA (total MXN $7,703.45):"));
  assert.ok(respuesta.text.includes("01 — Efectivo (Registro, operaciones 10, 11): 2 operaciones · MXN $1,283.45 · 16.66%."));
  assert.ok(respuesta.text.includes("02 — Cheque nominativo (Registro, operación 9): 1 operación · MXN $2,500.00 · 32.45%."));
  assert.ok(respuesta.text.includes("03 — Transferencia electrónica de fondos (Registro, operaciones 1, 2, 3, 4, 5, 6, 7, 8): 8 operaciones · MXN $3,920.00 · 50.89%."));
  // La forma concreta del fixture responde solo su renglón.
  const efectivo = preguntar("¿cuánto se pagó en efectivo?", contexto);
  assert.equal(efectivo.intent, "pagos_forma_pago");
  assert.ok(efectivo.text.includes("01 — Efectivo (Registro, operaciones 10, 11): 2 operaciones · MXN $1,283.45 · 16.66%."));
  assert.ok(!efectivo.text.includes("02 — Cheque nominativo"));
});

// ---------------------------------------------------------------------------
// El servidor: la regla de forma de pago también va en la instrucción remota
// ---------------------------------------------------------------------------

const ENV_GATEWAY = { AI_GATEWAY_API_KEY: "clave-de-prueba" };

function resFalso() {
  const chunks = [];
  const res = {
    headersSent: false,
    destroyed: false,
    writableEnded: false,
    setHeader() {},
    writeHead(status) { this.headersSent = true; this.status = status; },
    write(chunk) { chunks.push(String(chunk)); },
    end() { this.writableEnded = true; },
    on() {},
  };
  return { res, chunks };
}

async function instruccionesRemotas(body) {
  let instrucciones = null;
  const streamTextImpl = async (opciones) => {
    instrucciones = opciones.instructions;
    return {
      textStream: (async function* () { yield "respuesta remota"; })(),
      text: Promise.resolve("respuesta remota"),
    };
  };
  const req = {
    method: "POST",
    headers: {},
    body,
    socket: { remoteAddress: "127.0.0.1" },
    on() {},
  };
  const { res } = resFalso();
  await handleTutorStream(req, res, { env: ENV_GATEWAY, streamTextImpl });
  return instrucciones;
}

test("el servidor lleva la regla de forma de pago en la instrucción remota cuando hay contexto de Pagos", async () => {
  const instrucciones = await instruccionesRemotas({
    message: "¿cuál es el resumen por forma de pago?",
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoC(),
  });
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(instrucciones.includes("lista cada clave con su nombre SAT, conteo de operaciones, importe y porcentaje"));
  assert.ok(instrucciones.includes("no calcules ninguna distribución ni inventes formas sin operaciones"));
  assert.ok(instrucciones.includes("si preguntan por una forma concreta responde solo esa"));
});

test("el servidor no lleva ninguna regla de Pagos en la instrucción remota sin contexto", async () => {
  const instrucciones = await instruccionesRemotas({
    message: "¿cuál es el resumen por forma de pago?",
    context: { section: "advisor" },
    provider: "gateway",
  });
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  // Sin contexto no hay cláusula de Pagos: ni la regla de forma de
  // pago, ni la de saldos, ni la de fuera de alcance, ni la
  // presentación de los datos.
  assert.ok(!instrucciones.includes("lista cada clave con su nombre SAT"));
  assert.ok(!instrucciones.includes('lista solo las de estado "con saldo"'));
  assert.ok(!instrucciones.includes("no está en el ZIP cargado para esa sesión de ese RFC"));
  assert.ok(!instrucciones.includes("La persona compartió los datos de su sesión activa de Pagos 2.0"));
});
