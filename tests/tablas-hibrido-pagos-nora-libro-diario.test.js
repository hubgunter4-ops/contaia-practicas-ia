// Fase 5, Paso 7 — Tercer prompt de Nora: qué dice el libro diario
// de esta sesión y este periodo.
//
// La respuesta es una lectura del libro diario derivado de las
// operaciones de la sesión activa, con la misma derivación que la
// ruta GET /api/pagos/libro-diario (Fase 3, Pasos 16–17): un asiento
// por cada operación con importe — dos filas, Debe a Bancos y Haber
// a Clientes por el mismo monto, fecha igual a la fecha de pago —,
// totales Debe y Haber, y el pago que origina cada asiento citado
// (su operación de Registro). Sin asientos en el periodo pedido, el
// vacío se responde como vacío con la frase del plan, no se inventa.
//
// Las cifras de este archivo son de los lotes inventados aquí mismo
// o del fixture, como en los demás tests de Pagos: ninguna cifra del
// fixture aparece en código de producción. Lote A ("Cobranza enero"):
// enero $1,283.45 (2 asientos), febrero $250.00 (1 asiento), total
// de la sesión $1,533.45. Lote B: un pago sin Monto (no genera
// asiento) y un pago sin FechaPago (asiento sin fecha, al final del
// libro y fuera de cualquier filtro por periodo).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  buildNoraPagosContext, contextoPagosVacio, esPreguntaLibroDiario,
  extraerPeriodoLibro, libroDiarioEnContexto, respuestaLibroAmbiguo,
  respuestaSinAsientosLibro, respuestaSinAsientosPeriodo,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { handleTutorStream } from "../src/tutor/server.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { fecha?, forma?, moneda?, monto?, doctos?: [{ id, serie, folio,
// parcialidad, ant, pagado, insoluto }] }. `fecha: null` omite
// FechaPagoP (la operación queda sin fecha) y `monto: null` omite
// Monto (la operación queda sin importe). (Mismo constructor que
// los tests de saldos y de forma de pago, con fecha y monto
// opcionales para este paso.)
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago${p.fecha == null ? "" : ` FechaPago="${p.fecha}"`}${p.forma == null ? "" : ` FormaDePagoP="${p.forma}"`} MonedaP="${p.moneda ?? "MXN"}"${p.monto == null ? "" : ` Monto="${p.monto}"`}>` +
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
const ID_A1001 = "aaaaaaaa-1111-2222-3333-444444444444";
const ID_A1002 = "bbbbbbbb-1111-2222-3333-444444444444";
const ID_B2001 = "cccccccc-1111-2222-3333-444444444444";

const LOTE_A = [
  {
    name: "pago-A1.xml",
    text: xmlPago("11111111-aaaa-1111-aaaa-111111111111", "683.45", [
      {
        fecha: "2026-01-05T09:00:00",
        forma: "01",
        monto: "683.45",
        doctos: [
          { id: ID_A1001, serie: "A", folio: "1001", parcialidad: "1", ant: "683.45", pagado: "683.45", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-A2.xml",
    text: xmlPago("22222222-aaaa-1111-aaaa-222222222222", "600.00", [
      {
        fecha: "2026-01-06T09:00:00",
        forma: "01",
        monto: "600.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "2", ant: "750.00", pagado: "600.00", insoluto: "150.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-A3.xml",
    text: xmlPago("33333333-aaaa-1111-aaaa-333333333333", "250.00", [
      {
        fecha: "2026-02-03T09:00:00",
        forma: "02",
        monto: "250.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "250.00", pagado: "250.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

// Un pago sin Monto (no genera asiento) y un pago sin FechaPago
// (asiento sin fecha, al final del libro y fuera de cualquier
// filtro por periodo).
const LOTE_B = [
  {
    name: "pago-B1.xml",
    text: xmlPago("44444444-aaaa-1111-aaaa-444444444444", "0", [
      {
        fecha: "2026-01-07T09:00:00",
        forma: "01",
        monto: null,
        doctos: [
          { id: ID_A1001, serie: "A", folio: "1001", parcialidad: "1", ant: "100.00", pagado: "0.00", insoluto: "100.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-B2.xml",
    text: xmlPago("55555555-aaaa-1111-aaaa-555555555555", "100.00", [
      {
        fecha: null,
        forma: "01",
        monto: "100.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

// Dos complementos con el mismo UUID: el segundo es una copia
// duplicada (V7) y su operación no genera asiento, como en la
// ingesta de la ruta.
const UUID_DUP = "66666666-aaaa-1111-aaaa-666666666666";
const LOTE_DUP = [
  {
    name: "pago-D1.xml",
    text: xmlPago(UUID_DUP, "100.00", [
      {
        fecha: "2026-01-05T09:00:00",
        forma: "01",
        monto: "100.00",
        doctos: [
          { id: ID_A1001, serie: "A", folio: "1001", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-D2.xml",
    text: xmlPago(UUID_DUP, "200.00", [
      {
        fecha: "2026-01-06T09:00:00",
        forma: "01",
        monto: "200.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "200.00", pagado: "200.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

// Un pago en enero de 2025 y otro en enero de 2026: el mes "enero"
// sin año es ambiguo.
const LOTE_AMB = [
  {
    name: "pago-M1.xml",
    text: xmlPago("77777777-aaaa-1111-aaaa-777777777777", "100.00", [
      {
        fecha: "2025-01-10T09:00:00",
        forma: "01",
        monto: "100.00",
        doctos: [
          { id: ID_A1001, serie: "A", folio: "1001", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-M2.xml",
    text: xmlPago("88888888-aaaa-1111-aaaa-888888888888", "200.00", [
      {
        fecha: "2026-01-12T09:00:00",
        forma: "01",
        monto: "200.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "200.00", pagado: "200.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

function contextoDe(lote, sesion = "Cobranza enero") {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(lote)), { rfc: RFC, sesion });
}

function contextoA() {
  return contextoDe(LOTE_A);
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { section: "pagos" }, pagosContext });
}

// ---------------------------------------------------------------------------
// El detector: qué preguntas piden el libro diario de la sesión
// ---------------------------------------------------------------------------

test("esPreguntaLibroDiario reconoce las formas de pedir el libro diario", () => {
  for (const pregunta of [
    "¿qué dice el libro diario?",
    "muéstrame el libro diario",
    "¿qué asientos hay en el libro diario de enero?",
    "el libro diario de enero de 2026",
    "¿qué asientos hay en este periodo?",
    "asientos de enero",
    "el libro diario de 2026",
    "¿qué dice el libro diario de este mes?",
    "¿qué es lo que dice el libro diario de enero?",
    "¿qué asientos tiene el libro?",
    "asientos de esta sesión",
    "libro diario de 2026-01",
  ]) {
    assert.equal(esPreguntaLibroDiario(pregunta), true, pregunta);
  }
  for (const pregunta of [
    "¿qué es el libro diario?",
    "¿qué es un asiento contable?",
    "¿qué es el IVA?",
    "¿cuánto pago de ISR?",
    "¿cómo se registra un asiento?",
    "¿qué forma de pago se usó?",
    "¿qué facturas quedan con saldo?",
    "¿qué dice el diario?",
    "¿cuánto se pagó en efectivo?",
  ]) {
    assert.equal(esPreguntaLibroDiario(pregunta), false, pregunta);
  }
});

// ---------------------------------------------------------------------------
// El periodo: de dónde sale y cómo se resuelve el mes sin año
// ---------------------------------------------------------------------------

test("extraerPeriodoLibro acepta mes con año, AAAA-MM y ejercicio", () => {
  const contexto = contextoA();
  assert.deepEqual(extraerPeriodoLibro("el libro diario de enero de 2026", contexto), {
    tipo: "mes", valor: "2026-01", inicio: "2026-01-01", fin: "2026-02-01", etiqueta: "enero de 2026",
  });
  assert.deepEqual(extraerPeriodoLibro("libro diario de 2026-01", contexto), {
    tipo: "mes", valor: "2026-01", inicio: "2026-01-01", fin: "2026-02-01", etiqueta: "enero de 2026",
  });
  assert.deepEqual(extraerPeriodoLibro("el libro diario de diciembre de 2026", contexto), {
    tipo: "mes", valor: "2026-12", inicio: "2026-12-01", fin: "2027-01-01", etiqueta: "diciembre de 2026",
  });
  assert.deepEqual(extraerPeriodoLibro("el libro diario de 2026", contexto), {
    tipo: "ejercicio", valor: "2026", inicio: "2026-01-01", fin: "2027-01-01", etiqueta: "2026",
  });
  assert.deepEqual(extraerPeriodoLibro("el libro diario del ejercicio 2025", contexto), {
    tipo: "ejercicio", valor: "2025", inicio: "2025-01-01", fin: "2026-01-01", etiqueta: "2025",
  });
});

test("extraerPeriodoLibro: el mes sin año toma el año de los asientos de la sesión", () => {
  const contexto = contextoA();
  assert.deepEqual(extraerPeriodoLibro("el libro diario de enero", contexto), {
    tipo: "mes", valor: "2026-01", inicio: "2026-01-01", fin: "2026-02-01", etiqueta: "enero de 2026",
  });
  assert.deepEqual(extraerPeriodoLibro("el libro diario de febrero", contexto), {
    tipo: "mes", valor: "2026-02", inicio: "2026-02-01", fin: "2026-03-01", etiqueta: "febrero de 2026",
  });
});

test("extraerPeriodoLibro: el mes sin año y sin asientos en ningún año queda sin año", () => {
  const contexto = contextoA();
  assert.deepEqual(extraerPeriodoLibro("el libro diario de marzo", contexto), {
    tipo: "mes", valor: null, mes: 3, etiqueta: "marzo",
  });
});

test("extraerPeriodoLibro: el mes con asientos en varios años es ambiguo, no se inventa el año", () => {
  const contexto = contextoDe(LOTE_AMB);
  assert.deepEqual(extraerPeriodoLibro("el libro diario de enero", contexto), {
    ambiguo: true, mes: "enero", anos: [2025, 2026], etiqueta: "enero",
  });
});

test("extraerPeriodoLibro: este mes, este año y sin periodo", () => {
  const contexto = contextoA();
  const ahora = new Date();
  const mesActual = ahora.getMonth() + 1;
  const anoActual = ahora.getFullYear();
  const esteMes = extraerPeriodoLibro("¿qué dice el libro diario de este mes?", contexto);
  assert.equal(esteMes.tipo, "mes");
  assert.equal(esteMes.valor, `${anoActual}-${String(mesActual).padStart(2, "0")}`);
  const esteAno = extraerPeriodoLibro("el libro diario de este año", contexto);
  assert.deepEqual(esteAno, {
    tipo: "ejercicio", valor: `${anoActual}`, inicio: `${anoActual}-01-01`, fin: `${anoActual + 1}-01-01`, etiqueta: `${anoActual}`,
  });
  assert.equal(extraerPeriodoLibro("¿qué dice el libro diario?", contexto), null);
  assert.equal(extraerPeriodoLibro("¿qué asientos hay en este periodo?", contexto), null);
});

// ---------------------------------------------------------------------------
// La derivación: un asiento por operación con importe, dos filas,
// totales Debe y Haber, y el pago que lo origina
// ---------------------------------------------------------------------------

test("libroDiarioEnContexto deriva un asiento por operación, en orden de libro", () => {
  const libro = libroDiarioEnContexto(contextoA(), null);
  assert.equal(libro.periodo, null);
  assert.equal(libro.balanceado, true);
  assert.deepEqual(libro.totales, { debe: 1533.45, haber: 1533.45 });
  assert.equal(libro.asientos.length, 3);
  assert.deepEqual(
    libro.asientos.map((asiento) => [asiento.operacionId, asiento.fecha, asiento.monto]),
    [
      [0, "2026-01-05", 683.45],
      [1, "2026-01-06", 600],
      [2, "2026-02-03", 250],
    ],
  );
  // Reparación I — Cada asiento lleva su posición 1-based en
  // Registro para citarla: el id interno es base 0 y en otro orden
  // (el modelo va en fecha ascendente y Registro al revés), así que
  // el asiento más antiguo es la operación 3 de Registro.
  assert.deepEqual(libro.asientos.map((asiento) => asiento.filaRegistro), [3, 2, 1]);
  // Cada asiento cita los documentos de su pago, con folio y
  // parcialidad, para rastrearlo.
  assert.deepEqual(libro.asientos[0].documentos, [{ folio: "A-1001", parcialidad: 1 }]);
  assert.deepEqual(libro.asientos[1].documentos, [{ folio: "A-1002", parcialidad: 2 }]);
  assert.deepEqual(libro.asientos[2].documentos, [{ folio: "B-2001", parcialidad: 1 }]);
});

test("libroDiarioEnContexto filtra por periodo con el rango [inicio, fin)", () => {
  const contexto = contextoA();
  const enero = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de enero", contexto));
  assert.equal(enero.periodo, "2026-01");
  assert.deepEqual(enero.totales, { debe: 1283.45, haber: 1283.45 });
  assert.deepEqual(enero.asientos.map((asiento) => asiento.operacionId), [0, 1]);
  const febrero = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de febrero", contexto));
  assert.equal(febrero.periodo, "2026-02");
  assert.deepEqual(febrero.totales, { debe: 250, haber: 250 });
  assert.deepEqual(febrero.asientos.map((asiento) => asiento.operacionId), [2]);
  const ejercicio = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de 2026", contexto));
  assert.equal(ejercicio.periodo, "2026");
  assert.equal(ejercicio.asientos.length, 3);
  assert.deepEqual(ejercicio.totales, { debe: 1533.45, haber: 1533.45 });
});

test("libroDiarioEnContexto: el periodo vacío devuelve lista vacía y totales en cero, no un error", () => {
  const contexto = contextoA();
  const marzo = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de marzo", contexto));
  assert.deepEqual(marzo.asientos, []);
  assert.deepEqual(marzo.totales, { debe: 0, haber: 0 });
  assert.equal(marzo.balanceado, true);
});

test("libroDiarioEnContexto: la operación sin monto no genera asiento", () => {
  const libro = libroDiarioEnContexto(contextoDe(LOTE_B), null);
  assert.equal(libro.asientos.length, 1);
  assert.deepEqual(libro.totales, { debe: 100, haber: 100 });
  assert.equal(libro.asientos[0].fecha, null);
});

test("libroDiarioEnContexto: el asiento sin fecha va al final y fuera de cualquier filtro por periodo", () => {
  const contexto = contextoDe(LOTE_B);
  const libro = libroDiarioEnContexto(contexto, null);
  assert.equal(libro.asientos[0].fecha, null);
  assert.equal(libro.asientos[0].monto, 100);
  const enero = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de enero", contexto));
  assert.deepEqual(enero.asientos, []);
  assert.deepEqual(enero.totales, { debe: 0, haber: 0 });
});

test("libroDiarioEnContexto: la copia duplicada (V7) no genera asiento, como en la ingesta", () => {
  const contexto = contextoDe(LOTE_DUP);
  assert.equal(contexto.complementos.length, 2);
  assert.equal(contexto.operaciones.length, 2);
  const libro = libroDiarioEnContexto(contexto, null);
  assert.equal(libro.asientos.length, 1);
  assert.deepEqual(libro.totales, { debe: 100, haber: 100 });
  assert.equal(libro.asientos[0].operacionId, 0);
});

test("libroDiarioEnContexto exige un contexto de Pagos", () => {
  assert.throws(() => libroDiarioEnContexto(null), TypeError);
  assert.throws(() => libroDiarioEnContexto({}), TypeError);
});

// ---------------------------------------------------------------------------
// La respuesta: asientos, totales y el pago que origina cada asiento
// ---------------------------------------------------------------------------

test("la respuesta lista los asientos de la sesión con sus totales y su pago citado", () => {
  const respuesta = preguntar("¿qué dice el libro diario?", contextoA());
  assert.equal(respuesta.intent, "pagos_libro_diario");
  assert.ok(respuesta.text.startsWith(
    "Libro diario de la sesión «Cobranza enero» del RFC AAA010101AAA — 3 asientos (Debe $1,533.45 · Haber $1,533.45):",
  ));
  assert.ok(respuesta.text.includes(
    "2026-01-05 — Bancos Debe $683.45 · Clientes Haber $683.45 (Registro, operación 3, folio A-1001 parcialidad 1).",
  ));
  assert.ok(respuesta.text.includes(
    "2026-01-06 — Bancos Debe $600.00 · Clientes Haber $600.00 (Registro, operación 2, folio A-1002 parcialidad 2).",
  ));
  assert.ok(respuesta.text.includes(
    "2026-02-03 — Bancos Debe $250.00 · Clientes Haber $250.00 (Registro, operación 1, folio B-2001 parcialidad 1).",
  ));
});

test("la respuesta del periodo pedido lista solo sus asientos", () => {
  const enero = preguntar("¿qué dice el libro diario de enero?", contextoA());
  assert.equal(enero.intent, "pagos_libro_diario");
  assert.ok(enero.text.startsWith(
    "Libro diario de enero de 2026 en la sesión «Cobranza enero» del RFC AAA010101AAA — 2 asientos (Debe $1,283.45 · Haber $1,283.45):",
  ));
  assert.ok(!enero.text.includes("2026-02-03"));
  const febrero = preguntar("el libro diario de febrero", contextoA());
  assert.equal(febrero.intent, "pagos_libro_diario");
  assert.ok(febrero.text.includes("2026-02-03 — Bancos Debe $250.00 · Clientes Haber $250.00 (Registro, operación 1, folio B-2001 parcialidad 1)."));
  assert.ok(!febrero.text.includes("2026-01-05"));
});

test("sin asientos en el periodo pedido, el vacío se responde como vacío con la frase del plan", () => {
  const respuesta = preguntar("¿qué dice el libro diario de marzo?", contextoA());
  assert.equal(respuesta.intent, "pagos_libro_diario_vacio");
  assert.ok(respuesta.text.startsWith(respuestaSinAsientosPeriodo()));
  assert.equal(respuestaSinAsientosPeriodo(), "No hay asientos en ese periodo para esta sesión.");
  // Sin inventar una explicación: ni totales inventados ni asientos
  // de otro periodo.
  assert.ok(!respuesta.text.includes("2026-01"));
  assert.ok(!respuesta.text.includes("$"));
});

test("sin sesión activa, la pregunta por el libro diario responde el texto de sin-sesión", () => {
  const respuesta = preguntar("¿qué dice el libro diario?", contextoPagosVacio({ rfc: RFC, sesion: "Cobranza enero" }));
  assert.equal(respuesta.intent, "pagos_sin_sesion");
  const sinPagos = preguntar("¿qué dice el libro diario?", contextoDe([]));
  assert.equal(sinPagos.intent, "pagos_sin_sesion");
});

test("sin operaciones con importe, el libro vacío se responde como vacío", () => {
  const soloSinMonto = contextoDe([LOTE_B[0]]);
  const respuesta = preguntar("¿qué dice el libro diario?", soloSinMonto);
  assert.equal(respuesta.intent, "pagos_libro_diario_vacio");
  assert.ok(respuesta.text.startsWith(respuestaSinAsientosLibro({ rfc: RFC, sesion: "Cobranza enero" })));
});

test("el mes con asientos en varios años pregunta de qué año, no inventa uno", () => {
  const respuesta = preguntar("¿qué dice el libro diario de enero?", contextoDe(LOTE_AMB));
  assert.equal(respuesta.intent, "pagos_libro_diario_ambiguo");
  // La respuesta pregunta el año (más el cierre de modo
  // herramientas, como las demás respuestas de Pagos).
  assert.ok(respuesta.text.startsWith(respuestaLibroAmbiguo({ mes: "enero", anos: [2025, 2026] })));
  assert.ok(respuesta.text.includes("enero de 2025 y en enero de 2026"));
});

test("la precedencia: la factura concreta, los saldos y la forma de pago van antes que el libro", () => {
  const contexto = contextoA();
  const factura = preguntar("¿qué asiento generó el pago de la factura A-1002?", contexto);
  assert.equal(factura.intent, "pagos_factura");
  const saldos = preguntar("¿qué facturas quedan con saldo?", contexto);
  assert.equal(saldos.intent, "pagos_con_saldo");
  const forma = preguntar("¿cuál es el resumen por forma de pago?", contexto);
  assert.equal(forma.intent, "pagos_forma_pago");
  const generica = preguntar("¿qué es el IVA?", contexto);
  assert.notEqual(generica.intent, "pagos_libro_diario");
  assert.notEqual(generica.intent, "pagos_libro_diario_vacio");
});

// ---------------------------------------------------------------------------
// Verificación del plan con el fixture real
// ---------------------------------------------------------------------------

const ZIP_FIXTURE = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

test("fixture: el periodo 2026-01 devuelve 11 asientos con Debe igual a Haber, como la ruta", async () => {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  const contexto = buildNoraPagosContext(modelo, { rfc: RFC, sesion: "Cobranza enero" });
  // La paridad con la ruta (su test: 22 asientos, Debe = Haber =
  // 7703.45, primera fecha 2026-01-05, última 2026-01-14): 11
  // asientos de dos filas cada uno, con los mismos totales.
  const libro = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de enero", contexto));
  assert.equal(libro.asientos.length, 11);
  assert.deepEqual(libro.totales, { debe: 7703.45, haber: 7703.45 });
  assert.equal(libro.totales.debe, ESPERADO.totalPagado);
  assert.equal(libro.balanceado, true);
  assert.equal(libro.asientos[0].fecha, "2026-01-05");
  assert.equal(libro.asientos.at(-1).fecha, "2026-01-14");
  assert.deepEqual(libro.asientos.map((asiento) => asiento.operacionId), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(libro.asientos[0].monto, 683.45);
  const respuesta = preguntar("¿qué dice el libro diario de enero?", contexto);
  assert.equal(respuesta.intent, "pagos_libro_diario");
  assert.ok(respuesta.text.startsWith(
    "Libro diario de enero de 2026 en la sesión «Cobranza enero» del RFC AAA010101AAA — 11 asientos (Debe $7,703.45 · Haber $7,703.45):",
  ));
  assert.ok(respuesta.text.includes(
    "2026-01-05 — Bancos Debe $683.45 · Clientes Haber $683.45 (Registro, operación 11, folio A-1001 parcialidad 1).",
  ));
  assert.ok(respuesta.text.includes(
    "2026-01-14 — Bancos Debe $490.00 · Clientes Haber $490.00 (Registro, operación 2).",
  ));
  assert.ok(respuesta.text.includes(
    "2026-01-14 — Bancos Debe $490.00 · Clientes Haber $490.00 (Registro, operación 1).",
  ));
});

test("fixture: el ejercicio 2026 y toda la sesión devuelven los mismos 11 asientos", async () => {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  const contexto = buildNoraPagosContext(modelo, { rfc: RFC, sesion: "Cobranza enero" });
  const ejercicio = libroDiarioEnContexto(contexto, extraerPeriodoLibro("el libro diario de 2026", contexto));
  assert.equal(ejercicio.asientos.length, 11);
  assert.deepEqual(ejercicio.totales, { debe: 7703.45, haber: 7703.45 });
  const toda = libroDiarioEnContexto(contexto, null);
  assert.equal(toda.asientos.length, 11);
  assert.deepEqual(toda.totales, { debe: 7703.45, haber: 7703.45 });
});

test("fixture: pedir un periodo sin asientos produce la respuesta del plan, no una explicación inventada", async () => {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  const contexto = buildNoraPagosContext(modelo, { rfc: RFC, sesion: "Cobranza enero" });
  const respuesta = preguntar("¿qué dice el libro diario de febrero?", contexto);
  assert.equal(respuesta.intent, "pagos_libro_diario_vacio");
  // La frase del plan abre la respuesta (el cierre de modo
  // herramientas sigue después, como en las demás respuestas).
  assert.ok(respuesta.text.startsWith("No hay asientos en ese periodo para esta sesión."));
});

// ---------------------------------------------------------------------------
// El servidor: la regla del libro diario también va en la instrucción
// remota, y el libro derivado viaja saneado en el contexto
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

async function llamadaRemota(body) {
  let capturado = null;
  const streamTextImpl = async (opciones) => {
    capturado = opciones;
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
  return capturado;
}

function resumenPagosEnviado(capturado) {
  const mensajes = capturado?.messages ?? [];
  for (const mensaje of mensajes) {
    const contenido = typeof mensaje?.content === "string" ? mensaje.content : "";
    const at = contenido.indexOf("pagosSummary");
    if (at === -1) continue;
    const inicio = contenido.lastIndexOf("{", at);
    const fin = contenido.indexOf("}}", at);
    if (inicio === -1 || fin === -1) continue;
    try {
      return JSON.parse(contenido.slice(inicio, fin + 2)).pagosSummary ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

// El libro que adjunta el cliente (como en `main.js`): derivado y
// filtrado por el periodo de la pregunta, con la misma derivación
// que usa el tutor local.
function contextoConLibro(pregunta, contexto) {
  return {
    ...contexto,
    libroDiario: libroDiarioEnContexto(contexto, extraerPeriodoLibro(pregunta, contexto)),
  };
}

test("el servidor lleva la regla del libro diario en la instrucción remota cuando hay contexto de Pagos", async () => {
  const pregunta = "¿qué dice el libro diario de enero?";
  const capturado = await llamadaRemota({
    message: pregunta,
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoConLibro(pregunta, contextoA()),
  });
  const instrucciones = capturado?.instructions ?? "";
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(instrucciones.includes("lee los asientos de `libroDiario`"));
  assert.ok(instrucciones.includes("los totales Debe y Haber son los de `libroDiario.totales`"));
  assert.ok(instrucciones.includes("no compongas asientos que no estén en `libroDiario`"));
  assert.ok(instrucciones.includes("no hay asientos en ese periodo para esta sesión"));
});

test("el servidor sanea el libro diario en el contexto y lo pasa tal cual, sin folio del servidor ni concepto", async () => {
  const pregunta = "¿qué dice el libro diario de enero?";
  const capturado = await llamadaRemota({
    message: pregunta,
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoConLibro(pregunta, contextoA()),
  });
  const resumen = resumenPagosEnviado(capturado);
  assert.ok(resumen && typeof resumen === "object", "el contexto canónico lleva pagosSummary");
  assert.equal(resumen.libroDiario.periodo, "2026-01");
  assert.deepEqual(resumen.libroDiario.totales, { debe: 1283.45, haber: 1283.45 });
  assert.equal(resumen.libroDiario.asientos.length, 2);
  assert.deepEqual(resumen.libroDiario.asientos[0], {
    operacionId: 0,
    fecha: "2026-01-05",
    monto: 683.45,
    documentos: [{ folio: "A-1001", parcialidad: 1 }],
  });
  // Ni folio del servidor ni concepto: el contexto no los lleva.
  assert.equal("folio" in (resumen.libroDiario.asientos[0] ?? {}), false);
  assert.equal("concepto" in (resumen.libroDiario.asientos[0] ?? {}), false);
});

test("el servidor no lleva ninguna regla de Pagos en la instrucción remota sin contexto", async () => {
  const capturado = await llamadaRemota({
    message: "¿qué dice el libro diario de enero?",
    context: { section: "advisor" },
    provider: "gateway",
  });
  const instrucciones = capturado?.instructions ?? "";
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(!instrucciones.includes("lee los asientos de `libroDiario`"));
  assert.ok(!instrucciones.includes("lista cada clave con su nombre SAT"));
  assert.ok(!instrucciones.includes('lista solo las de estado "con saldo"'));
  assert.ok(!instrucciones.includes("no está en el ZIP cargado para esa sesión de ese RFC"));
  assert.ok(!instrucciones.includes("La persona compartió los datos de su sesión activa de Pagos 2.0"));
});
