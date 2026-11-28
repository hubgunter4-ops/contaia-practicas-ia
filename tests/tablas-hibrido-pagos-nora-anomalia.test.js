// Fase 5, Paso 8 — Cuarto prompt de Nora: explica esta anomalía
// (edición enfocada).
//
// Con una fila o un rango seleccionado, Nora explica los hallazgos
// de V1–V8 de esa selección, desde `analizarPagos` (la misma salida
// que lee el panel de validaciones): cada hallazgo con su regla, su
// severidad, su fila citada y su cifra exacta. Sin selección
// nombrada pregunta qué fila revisar; sin hallazgos en la selección
// lo dice sin ir a buscarlos a otra parte.
//
// Las cifras de este archivo son de los lotes inventados aquí mismo
// o del fixture, como en los demás tests de Pagos: ninguna cifra del
// fixture aparece en código de producción. Lote A ("Cobranza enero"):
// la operación 0 limpia; la factura A-1002 con el aviso V3 de
// empezar en la parcialidad 2; la operación 2 con el error V1
// (documentos suman $489.98 contra un monto de $490.00, diferencia
// -$0.02); la operación 3 con el aviso V4 de forma 99. Lote B:
// dos complementos con el mismo UUID (la segunda copia es el
// hallazgo V7).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  buildNoraPagosContext, citarHallazgo, contextoPagosVacio, descripcionSeleccion,
  esPreguntaAnomalia, extraerReglaAnomalia, extraerSeleccionAnomalia,
  filasDeSeleccion, hallazgosDeSeleccion,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { handleTutorStream } from "../src/tutor/server.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { fecha?, forma?, moneda?, monto?, numOperacion?, doctos?: [{ id,
// serie, folio, parcialidad, ant, pagado, insoluto }] }.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago${p.fecha == null ? "" : ` FechaPago="${p.fecha}"`}${p.numOperacion == null ? "" : ` NumOperacion="${p.numOperacion}"`} FormaDePagoP="${p.forma}" MonedaP="MXN"${p.monto == null ? "" : ` Monto="${p.monto}"`}>` +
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
const ID_A1003 = "cccccccc-1111-2222-3333-444444444444";
const ID_A1004 = "dddddddd-1111-2222-3333-444444444444";

const LOTE_A = [
  {
    name: "pago-A1.xml",
    text: xmlPago("11111111-aaaa-1111-aaaa-111111111111", "683.45", [
      {
        fecha: "2026-01-05T09:00:00",
        forma: "03",
        monto: "683.45",
        numOperacion: "OP-2026-001",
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
        forma: "03",
        monto: "600.00",
        numOperacion: "OP-2026-002",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "2", ant: "750.00", pagado: "600.00", insoluto: "150.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-A3.xml",
    text: xmlPago("33333333-aaaa-1111-aaaa-333333333333", "490.00", [
      {
        fecha: "2026-01-07T09:00:00",
        forma: "03",
        monto: "490.00",
        numOperacion: "OP-2026-009",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "490.00", pagado: "489.98", insoluto: "0.02" },
        ],
      },
    ]),
  },
  {
    name: "pago-A4.xml",
    text: xmlPago("44444444-aaaa-1111-aaaa-444444444444", "500.00", [
      {
        fecha: "2026-01-08T09:00:00",
        forma: "99",
        monto: "500.00",
        numOperacion: "OP-2026-004",
        doctos: [
          { id: ID_A1004, serie: "A", folio: "1004", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

const LOTE_B = [
  {
    name: "pago-B1.xml",
    text: xmlPago("88888888-9999-aaaa-bbbb-cccccccccccc", "800.00", [
      {
        fecha: "2026-01-05T09:00:00",
        forma: "03",
        monto: "800.00",
        numOperacion: "OP-2026-005",
        doctos: [
          { id: "eeeeeeee-1111-2222-3333-444444444444", serie: "A", folio: "2001", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-B2.xml",
    text: xmlPago("88888888-9999-aaaa-bbbb-cccccccccccc", "800.00", [
      {
        fecha: "2026-01-06T09:00:00",
        forma: "03",
        monto: "800.00",
        numOperacion: "OP-2026-006",
        doctos: [
          { id: "ffffffff-1111-2222-3333-444444444444", serie: "A", folio: "2002", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

function contextoDe(lote, sesion = "Cobranza enero") {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(lote)), {
    rfc: RFC,
    sesion,
    hallazgos: true,
  });
}

function contextoA() {
  return contextoDe(LOTE_A);
}

function contextoB() {
  return contextoDe(LOTE_B, "Cobranza febrero");
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { section: "pagos" }, pagosContext });
}

// ---------------------------------------------------------------------------
// El detector: qué preguntas piden explicar una anomalía
// ---------------------------------------------------------------------------

test("esPreguntaAnomalia reconoce las formas de pedir la explicación", () => {
  for (const pregunta of [
    "explica esta anomalía",
    "¿qué le pasa a esta fila?",
    "¿por qué está marcada la factura A-1002?",
    "¿por qué da error la operación 1?",
    "¿qué error tiene el documento 2?",
    "explica la V1 de la operación 1",
    "¿qué avisos tiene esta operación?",
    "¿por qué está marcado esto?",
    "explica este error",
    "¿qué anomalías hay en la operación 0?",
    "¿por qué la fila 3 de Registro está marcada?",
  ]) {
    assert.equal(esPreguntaAnomalia(pregunta), true, pregunta);
  }
  for (const pregunta of [
    "¿qué es una anomalía?",
    "¿qué es un error de validación?",
    "¿cómo se corrige un error?",
    "¿qué facturas quedan con saldo?",
    "¿cuánto se pagó en efectivo?",
    "¿qué dice el libro diario?",
    "¿qué es el IVA?",
    "¿cuánto pago de ISR?",
    "¿la factura A-1002 tiene saldo pendiente?",
    "¿qué forma de pago se usó?",
  ]) {
    assert.equal(esPreguntaAnomalia(pregunta), false, pregunta);
  }
});

test("extraerReglaAnomalia reconoce la regla nombrada y nada cuando no se nombra", () => {
  assert.equal(extraerReglaAnomalia("explica la V1 de la operación 1"), "V1");
  assert.equal(extraerReglaAnomalia("¿qué error V3 tiene la factura A-1002?"), "V3");
  assert.equal(extraerReglaAnomalia("¿por qué está marcada la factura A-1002?"), null);
  assert.equal(extraerReglaAnomalia("¿qué errores hay en la operación 0?"), null);
});

// ---------------------------------------------------------------------------
// La selección: qué fila o rango nombra la pregunta
// ---------------------------------------------------------------------------

test("extraerSeleccionAnomalia reconoce factura, operación, documento, complemento y rangos", () => {
  assert.deepEqual(extraerSeleccionAnomalia("¿por qué está marcada la factura A-1002?"), {
    tipo: "factura",
    referencia: { tipo: "folio", serie: "A", folio: "1002", texto: "A-1002" },
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica la anomalía de la operación 1"), {
    tipo: "filas",
    tabla: "operaciones",
    desde: 1,
    hasta: 1,
  });
  assert.deepEqual(extraerSeleccionAnomalia("¿qué error tiene el documento 2?"), {
    tipo: "filas",
    tabla: "documentos",
    desde: 2,
    hasta: 2,
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica la anomalía de la fila 3 de Registro"), {
    tipo: "filas",
    tabla: "operaciones",
    desde: 3,
    hasta: 3,
  });
  assert.deepEqual(extraerSeleccionAnomalia("¿qué le pasa a la fila 1 de Detalle?"), {
    tipo: "filas",
    tabla: "documentos",
    desde: 1,
    hasta: 1,
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica la anomalía del complemento 2"), {
    tipo: "filas",
    tabla: "complementos",
    desde: 2,
    hasta: 2,
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica las anomalías de las operaciones 1 a 3"), {
    tipo: "filas",
    tabla: "operaciones",
    desde: 1,
    hasta: 3,
  });
  assert.deepEqual(extraerSeleccionAnomalia("¿qué errores hay en los documentos 0 a 1?"), {
    tipo: "filas",
    tabla: "documentos",
    desde: 0,
    hasta: 1,
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica las anomalías de las filas 2 a 4 de Registro"), {
    tipo: "filas",
    tabla: "operaciones",
    desde: 2,
    hasta: 4,
  });
  assert.deepEqual(extraerSeleccionAnomalia("explica la anomalía de la operación OP-2026-009"), {
    tipo: "operacion-numero",
    numOperacion: "OP-2026-009",
  });
  assert.equal(extraerSeleccionAnomalia("¿qué anomalías hay?"), null);
  assert.equal(extraerSeleccionAnomalia("explica esta anomalía"), null);
  assert.equal(extraerSeleccionAnomalia("¿por qué está marcada esta fila?"), null);
  assert.equal(extraerSeleccionAnomalia("explica las anomalías de las filas 2 a 4"), null);
});

test("descripcionSeleccion nombra la selección con su artículo y su vista", () => {
  assert.equal(descripcionSeleccion({ tipo: "factura", referencia: { texto: "A-1002" } }), "la factura A-1002");
  assert.equal(descripcionSeleccion({ tipo: "filas", tabla: "operaciones", desde: 1, hasta: 1 }), "la operación 1 de Registro");
  assert.equal(descripcionSeleccion({ tipo: "filas", tabla: "operaciones", desde: 1, hasta: 3 }), "las operaciones 1 a 3 de Registro");
  assert.equal(descripcionSeleccion({ tipo: "filas", tabla: "documentos", desde: 1, hasta: 1 }), "el documento 1 de Detalle");
  assert.equal(descripcionSeleccion({ tipo: "filas", tabla: "complementos", desde: 2, hasta: 2 }), "el complemento 2");
  assert.equal(descripcionSeleccion({ tipo: "operacion-numero", numOperacion: "OP-2026-009" }), "la operación OP-2026-009");
});

test("citarHallazgo resuelve el folio del documento y el UUID del complemento contra el contexto", () => {
  const contexto = contextoA();
  const hallazgos = contexto.hallazgos;
  const v3 = hallazgos.find((hallazgo) => hallazgo.regla === "V3");
  assert.equal(citarHallazgo(contexto, v3), "Detalle, documento 2 (folio A-1002)");
  const v1 = hallazgos.find((hallazgo) => hallazgo.regla === "V1");
  assert.equal(citarHallazgo(contexto, v1), "Registro, operación 2");
  const contextoB2 = contextoB();
  const v7 = contextoB2.hallazgos.find((hallazgo) => hallazgo.regla === "V7");
  assert.equal(citarHallazgo(contextoB2, v7), "complemento 1 (UUID 88888888-9999-aaaa-bbbb-cccccccccccc)");
  // Si la fila no está en el contexto, la cita cae a la forma corta.
  assert.equal(citarHallazgo(contexto, { regla: "V1", fila: { tabla: "operaciones", id: 99 }, mensaje: "" }), "Registro, operación 99");
  assert.equal(citarHallazgo(contexto, { regla: "V3", fila: { tabla: "documentos", id: 99 }, mensaje: "" }), "Detalle, documento 99 (folio sin folio)");
});

test("filasDeSeleccion expande la selección a sus filas enlazadas", () => {
  const contexto = contextoA();
  // La factura A-1002: su documento, su operación y su complemento.
  assert.deepEqual(
    [...filasDeSeleccion(contexto, { tipo: "factura", referencia: { tipo: "folio", serie: "A", folio: "1002", texto: "A-1002" } })].sort(),
    ["complementos:1", "documentos:1", "operaciones:1"],
  );
  // La operación 2: sus documentos y su complemento.
  assert.deepEqual(
    [...filasDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 2, hasta: 2 })].sort(),
    ["complementos:2", "documentos:2", "operaciones:2"],
  );
  // El documento 0: su operación y su complemento.
  assert.deepEqual(
    [...filasDeSeleccion(contexto, { tipo: "filas", tabla: "documentos", desde: 0, hasta: 0 })].sort(),
    ["complementos:0", "documentos:0", "operaciones:0"],
  );
  // El complemento 3: su operación y su documento.
  assert.deepEqual(
    [...filasDeSeleccion(contexto, { tipo: "filas", tabla: "complementos", desde: 3, hasta: 3 })].sort(),
    ["complementos:3", "documentos:3", "operaciones:3"],
  );
  // Una fila que no está en la sesión no aporta ninguna clave.
  assert.deepEqual([...filasDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 99, hasta: 99 })], []);
});

test("hallazgosDeSeleccion filtra por la selección y por la regla, en el orden V1–V8", () => {
  const contexto = contextoA();
  assert.equal(contexto.hallazgos.length, 3, "el lote A trae V3, V1 y V4");
  const deLaFactura = hallazgosDeSeleccion(contexto, { tipo: "factura", referencia: { tipo: "folio", serie: "A", folio: "1002", texto: "A-1002" } });
  assert.equal(deLaFactura.length, 1);
  assert.equal(deLaFactura[0].regla, "V3");
  const deLaOperacion2 = hallazgosDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 2, hasta: 2 });
  assert.equal(deLaOperacion2.length, 1);
  assert.equal(deLaOperacion2[0].regla, "V1");
  // El rango trae los hallazgos de sus dos filas, en orden de regla
  // (V1 de la operación 2 antes que V3 del documento A-1002).
  const delRango = hallazgosDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 1, hasta: 2 });
  assert.deepEqual(delRango.map((hallazgo) => hallazgo.regla), ["V1", "V3"]);
  // Con regla nombrada, solo los de esa regla dentro de la selección.
  assert.equal(hallazgosDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 2, hasta: 2 }, "V1").length, 1);
  assert.equal(hallazgosDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 2, hasta: 2 }, "V3").length, 0);
  // La operación limpia no tiene hallazgos.
  assert.deepEqual(hallazgosDeSeleccion(contexto, { tipo: "filas", tabla: "operaciones", desde: 0, hasta: 0 }), []);
  // Sin hallazgos en el contexto no hay nada que filtrar: es un error
  // de uso, no un vacío.
  assert.throws(
    () => hallazgosDeSeleccion(buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_A)), { rfc: RFC, sesion: "Cobranza enero" }), { tipo: "filas", tabla: "operaciones", desde: 0, hasta: 0 }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// La respuesta: la explicación de la selección, sin salir de ella
// ---------------------------------------------------------------------------

test("la factura A-1002 se explica con su aviso V3 y su fila citada", () => {
  const respuesta = preguntar("¿por qué está marcada la factura A-1002?", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.startsWith("La factura A-1002 — 1 hallazgo en la sesión «Cobranza enero» del RFC AAA010101AAA:"), respuesta.text);
  assert.ok(respuesta.text.includes("V3 (Detalle, documento 2 (folio A-1002)): Aviso — la secuencia empieza en la parcialidad 2; la 1 puede estar en otra sesión."), respuesta.text);
  assert.ok(!respuesta.text.includes("V1"), "la explicación no menciona hallazgos fuera de la selección");
  assert.ok(!respuesta.text.includes("V4"), "la explicación no menciona hallazgos fuera de la selección");
});

test("la operación con V1 se explica con su diferencia exacta", () => {
  const respuesta = preguntar("explica la anomalía de la operación 2", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.startsWith("La operación 2 de Registro — 1 hallazgo en la sesión «Cobranza enero» del RFC AAA010101AAA:"), respuesta.text);
  assert.ok(respuesta.text.includes("V1 (Registro, operación 2): Error — el monto del pago ($490.00) no cuadra con la suma de sus documentos ($489.98): diferencia -$0.02."), respuesta.text);
});

test("la operación por su número visible se explica igual que por su id", () => {
  const respuesta = preguntar("explica la anomalía de la operación OP-2026-009", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.includes("V1 (Registro, operación 2): Error — el monto del pago ($490.00) no cuadra con la suma de sus documentos ($489.98): diferencia -$0.02."), respuesta.text);
});

test("con la regla nombrada solo se explican los hallazgos de esa regla", () => {
  const soloV1 = preguntar("explica la V1 de la operación 2", contextoA());
  assert.equal(soloV1.intent, "pagos_anomalia");
  assert.ok(soloV1.text.includes("1 hallazgo de V1"), soloV1.text);
  assert.ok(soloV1.text.includes("diferencia -$0.02"), soloV1.text);
  const sinV3 = preguntar("explica la V3 de la operación 2", contextoA());
  assert.equal(sinV3.intent, "pagos_anomalia_sin_hallazgos");
  assert.ok(sinV3.text.startsWith("La operación 2 de Registro no tiene anomalías"), sinV3.text);
});

test("el rango explica los hallazgos de todas sus filas, en orden de regla", () => {
  const respuesta = preguntar("explica las anomalías de las operaciones 1 a 2", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.startsWith("Las operaciones 1 a 2 de Registro — 2 hallazgos en la sesión «Cobranza enero» del RFC AAA010101AAA:"), respuesta.text);
  const lineas = respuesta.text.split("\n");
  assert.ok(lineas[1].startsWith("V1 (Registro, operación 2):"), lineas[1]);
  assert.ok(lineas[2].startsWith("V3 (Detalle, documento 2 (folio A-1002)):"), lineas[2]);
});

test("la selección sin hallazgos se responde como vacía, sin ir a buscarlos a otra parte", () => {
  const respuesta = preguntar("explica la anomalía de la operación 0", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia_sin_hallazgos");
  assert.ok(respuesta.text.startsWith("La operación 0 de Registro no tiene anomalías en la sesión «Cobranza enero» del RFC AAA010101AAA."), respuesta.text);
  assert.ok(!respuesta.text.includes("V1"), "no se mencionan hallazgos de otras filas");
  assert.ok(!respuesta.text.includes("V3"), "no se mencionan hallazgos de otras filas");
  assert.ok(!respuesta.text.includes("V4"), "no se mencionan hallazgos de otras filas");
});

test("sin selección nombrada Nora pregunta qué fila revisar", () => {
  for (const pregunta of ["¿qué anomalías hay?", "explica esta anomalía", "¿por qué está marcada esta fila?"]) {
    const respuesta = preguntar(pregunta, contextoA());
    assert.equal(respuesta.intent, "pagos_anomalia_sin_seleccion", pregunta);
    assert.ok(respuesta.text.startsWith("Dime qué fila revisar:"), respuesta.text);
  }
});

test("la fila nombrada que no está en la sesión se responde como fuera de alcance", () => {
  const respuesta = preguntar("explica la anomalía de la operación 99", contextoA());
  assert.equal(respuesta.intent, "pagos_anomalia_fuera_de_alcance");
  assert.ok(respuesta.text.startsWith("La operación 99 de Registro no está en la sesión «Cobranza enero» del RFC AAA010101AAA."), respuesta.text);
  const factura = preguntar("¿por qué está marcada la factura B-2001?", contextoA());
  assert.equal(factura.intent, "pagos_anomalia_fuera_de_alcance");
  assert.ok(factura.text.startsWith("La factura B-2001 no está en la sesión «Cobranza enero» del RFC AAA010101AAA."), factura.text);
  assert.ok(!factura.text.includes("A-1002"), "no se filtra nada de la sesión activa");
});

test("el complemento duplicado se explica con su hallazgo V7", () => {
  const respuesta = preguntar("explica la anomalía del complemento 1", contextoB());
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.includes("V7 (complemento 1 (UUID 88888888-9999-aaaa-bbbb-cccccccccccc)): Error — el UUID 88888888-9999-aaaa-bbbb-cccccccccccc ya aparece en esta sesión: esta copia está duplicada y sus 1 operación y 1 documento quedan excluidos de los conteos."), respuesta.text);
});

test("sin sesión activa, la pregunta por una anomalía dice que no hay sesión", () => {
  const respuesta = preguntar("¿por qué está marcada la factura A-1002?", contextoPagosVacio({ rfc: RFC, sesion: "Cobranza enero" }));
  assert.equal(respuesta.intent, "pagos_sin_sesion");
  assert.ok(respuesta.text.startsWith("No hay una sesión activa de Pagos 2.0"), respuesta.text);
});

// ---------------------------------------------------------------------------
// Verificación del plan con el fixture y con el ZIP manipulado
// ---------------------------------------------------------------------------

test("verificación del plan con el fixture: la A-1002 se explica con su aviso V3", async () => {
  const bytes = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
  const { files } = await extractXmlEntries(bytes);
  const contexto = buildNoraPagosContext(buildPagosModel(parsePagosLote(files)), {
    rfc: RFC,
    sesion: "Cobranza enero",
    hallazgos: true,
  });
  assert.equal(contexto.hallazgos.length, 1, "el fixture trae un solo hallazgo");
  const respuesta = preguntar("¿por qué está marcada la factura A-1002?", contexto);
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.includes("V3 (Detalle, documento 2 (folio A-1002)): Aviso — la secuencia empieza en la parcialidad 2; la 1 puede estar en otra sesión."), respuesta.text);
  assert.ok(!respuesta.text.includes("V1"), "el fixture no tiene hallazgos V1 que explicar");
});

// El ZIP manipulado de la Fase 2 (el mismo modelo del test de V1:
// la operación OP-2026-009 con documentos que suman $489.98 contra
// un monto de $490.00): seleccionar esa operación produce la
// explicación de V1 con su diferencia exacta.
function modeloManipuladoV1() {
  return {
    complementos: [{
      id: 0, archivo: "prueba.xml", uuid: null, fecha: null,
      rfcEmisor: null, rfcReceptor: null, total: null,
      operaciones: [0, 1],
    }],
    operaciones: [
      { id: 0, complementoId: 0, fechaPago: "2026-01-14T10:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-008", rfcEmisorCtaOrd: null, nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null, ctaBeneficiario: null, documentos: [0] },
      { id: 1, complementoId: 0, fechaPago: "2026-01-14T10:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-009", rfcEmisorCtaOrd: null, nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null, ctaBeneficiario: null, documentos: [1] },
    ],
    documentos: [
      { id: 0, operacionId: 0, idDocumento: "doc-0", serie: "A", folio: "1000", monedaDR: "MXN", numParcialidad: 1, impSaldoAnt: 490, impPagado: 490, impSaldoInsoluto: 0, estado: "liquidado" },
      { id: 1, operacionId: 1, idDocumento: "doc-1", serie: "A", folio: "1001", monedaDR: "MXN", numParcialidad: 1, impSaldoAnt: 489.98, impPagado: 489.98, impSaldoInsoluto: 0, estado: "liquidado" },
    ],
    errores: [],
    noAplica: [],
  };
}

test("verificación del plan con el ZIP manipulado: la operación con V1 se explica con su diferencia exacta", () => {
  const contexto = buildNoraPagosContext(modeloManipuladoV1(), {
    rfc: RFC,
    sesion: "Cobranza enero",
    hallazgos: true,
  });
  const respuesta = preguntar("explica la anomalía de la operación OP-2026-009", contexto);
  assert.equal(respuesta.intent, "pagos_anomalia");
  assert.ok(respuesta.text.includes("V1 (Registro, operación 2): Error — el monto del pago ($490.00) no cuadra con la suma de sus documentos ($489.98): diferencia -$0.02."), respuesta.text);
  // La operación sana no tiene nada que explicar.
  const sana = preguntar("explica la anomalía de la operación OP-2026-008", contexto);
  assert.equal(sana.intent, "pagos_anomalia_sin_hallazgos");
});

// ---------------------------------------------------------------------------
// Sin regresión: los prompts de los Pasos 4–7 y las preguntas generales
// ---------------------------------------------------------------------------

test("los prompts anteriores siguen respondiendo como antes", () => {
  const contexto = contextoA();
  const factura = preguntar("¿la factura A-1002 tiene saldo pendiente?", contexto);
  assert.equal(factura.intent, "pagos_factura", "la pregunta por una factura concreta sigue siendo de factura");
  const saldos = preguntar("¿qué facturas quedan con saldo?", contexto);
  assert.equal(saldos.intent, "pagos_con_saldo");
  const forma = preguntar("¿cuánto se pagó con transferencia?", contexto);
  assert.equal(forma.intent, "pagos_forma_pago");
  const libro = preguntar("¿qué dice el libro diario?", contexto);
  assert.equal(libro.intent, "pagos_libro_diario");
  const general = preguntar("¿qué es el IVA?", contexto);
  assert.notEqual(general.intent, "pagos_anomalia");
  assert.ok(!String(general.intent).startsWith("pagos_"), "una pregunta general no es de Pagos");
});

// ---------------------------------------------------------------------------
// El camino remoto: la regla y los hallazgos saneados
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

test("el servidor lleva la regla de la anomalía en la instrucción remota cuando hay contexto de Pagos", async () => {
  const capturado = await llamadaRemota({
    message: "¿por qué está marcada la factura A-1002?",
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoA(),
  });
  const instrucciones = capturado?.instructions ?? "";
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(instrucciones.includes("explica solo los hallazgos de `hallazgos`"));
  assert.ok(instrucciones.includes("no expliques hallazgos fuera de la selección"));
  assert.ok(instrucciones.includes("ni compongas causas"));
});

test("el servidor sanea los hallazgos en el contexto y los pasa tal cual", async () => {
  const capturado = await llamadaRemota({
    message: "¿por qué está marcada la factura A-1002?",
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoA(),
  });
  const resumen = resumenPagosEnviado(capturado);
  assert.ok(resumen && typeof resumen === "object", "el contexto canónico lleva pagosSummary");
  assert.equal(resumen.hallazgos.length, 3, "el lote A trae tres hallazgos");
  assert.deepEqual(resumen.hallazgos[0], {
    regla: "V1",
    fila: { tabla: "operaciones", id: 2 },
    mensaje: "Error — el monto del pago ($490.00) no cuadra con la suma de sus documentos ($489.98): diferencia -$0.02.",
  });
  // Solo regla, fila y mensaje: nada más viaja.
  assert.deepEqual(Object.keys(resumen.hallazgos[0]).sort(), ["fila", "mensaje", "regla"]);
});

test("el servidor no lleva ninguna regla de Pagos en la instrucción remota sin contexto", async () => {
  const capturado = await llamadaRemota({
    message: "¿por qué está marcada la factura A-1002?",
    context: { section: "advisor" },
    provider: "gateway",
  });
  const instrucciones = capturado?.instructions ?? "";
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(!instrucciones.includes("explica solo los hallazgos de `hallazgos`"));
  assert.ok(!instrucciones.includes("La persona compartió los datos de su sesión activa de Pagos 2.0"));
});
