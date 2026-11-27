// Fase 5, Paso 5 — Primer prompt de Nora: qué facturas quedan con saldo.
//
// La respuesta es una lectura del Detalle filtrado por estado "con
// saldo" (el mismo filtro rápido de la vista): lista factura,
// parcialidad e insoluto, en el orden del modelo, citando sus filas.
// El insoluto y el estado se leen del modelo, nunca se recalculan
// (Fase 1: el insoluto es el del XML).
//
// Las cifras de este archivo son de los lotes inventados aquí mismo
// (A-1002 con saldo, A-1003 liquidada) o del fixture del video
// (A-1002, A-1004 y A-1005 con saldo), como en los demás tests de
// Pagos: ninguna cifra del fixture aparece en código de producción.
// Dos sesiones del mismo RFC: "Cobranza enero" (A-1002 con saldo,
// A-1003 liquidada) y "Cobranza febrero" (B-2001 liquidada).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  buildNoraPagosContext, contextoPagosVacio, documentosConSaldoEnContexto,
  esPreguntaConSaldo, respuestaSinSaldo,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { handleTutorStream } from "../src/tutor/server.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, serie, folio, parcialidad, ant,
// pagado, insoluto }] }. (Mismo constructor que el test de perímetro
// del Paso 4.)
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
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

// Un documento sin ImpSaldoInsoluto en el XML: el modelo no puede
// derivar su estado (Fase 1, Paso 9: estado null) y no es ni
// liquidado ni con saldo.
const XML_SIN_INSOLUTO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-01-15T10:30:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="44444444-dddd-4444-dddd-444444444444" FechaTimbrado="2026-01-15T10:31:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="300.00"/>
      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="300.00">
        <pago20:DoctoRelacionado IdDocumento="dddddddd-1111-2222-3333-444444444444" Serie="A" Folio="1009" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="300.00" ImpPagado="300.00"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

const RFC = "AAA010101AAA";
const ID_A1002 = "aaaaaaaa-1111-2222-3333-444444444444";
const ID_A1003 = "bbbbbbbb-1111-2222-3333-444444444444";
const ID_B2001 = "cccccccc-1111-2222-3333-444444444444";
const UUID_COMPLEMENTO_A1 = "11111111-aaaa-1111-aaaa-111111111111";

const LOTE_A = [
  {
    name: "pago-A1.xml",
    text: xmlPago(UUID_COMPLEMENTO_A1, "600.00", [
      {
        forma: "03",
        monto: "600.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "1000.00", pagado: "600.00", insoluto: "400.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-A2.xml",
    text: xmlPago("22222222-bbbb-2222-bbbb-222222222222", "500.00", [
      {
        forma: "01",
        monto: "500.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

const LOTE_B = [
  {
    name: "pago-B1.xml",
    text: xmlPago("33333333-cccc-3333-cccc-333333333333", "2000.00", [
      {
        forma: "02",
        monto: "2000.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "2000.00", pagado: "2000.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

const LOTE_SIN_ESTADO = [{ name: "pago-S1.xml", text: XML_SIN_INSOLUTO }];

function modeloA() {
  return buildPagosModel(parsePagosLote(LOTE_A));
}

function contextoA() {
  return buildNoraPagosContext(modeloA(), { rfc: RFC, sesion: "Cobranza enero" });
}

function contextoB() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_B)), { rfc: RFC, sesion: "Cobranza febrero" });
}

function contextoSinEstado() {
  return buildNoraPagosContext(buildPagosModel(parsePagosLote(LOTE_SIN_ESTADO)), { rfc: RFC, sesion: "Cobranza enero" });
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { section: "pagos" }, pagosContext });
}

// ---------------------------------------------------------------------------
// El detector: qué preguntas piden la lista de saldos
// ---------------------------------------------------------------------------

test("esPreguntaConSaldo reconoce las formas de pedir las facturas con saldo", () => {
  for (const pregunta of [
    "¿qué facturas quedan con saldo?",
    "¿cuáles tienen saldo?",
    "¿cuáles tienen saldos?",
    "¿qué facturas tienen saldo pendiente?",
    "¿hay facturas con saldo?",
    "¿qué facturas quedan por pagar?",
    "¿cuáles quedan pendientes?",
    "dame la lista de facturas con saldo",
    "¿qué documentos quedan sin pagar?",
    "¿qué facturas quedan con insoluto?",
  ]) {
    assert.equal(esPreguntaConSaldo(pregunta), true, pregunta);
  }
  for (const pregunta of [
    "¿qué es el IVA?",
    "¿cuánto pago de ISR?",
    "¿qué es el saldo insoluto?",
    "¿qué significa saldo insoluto?",
    "¿cuánto saldo queda?",
    "¿qué facturas hay en esta sesión?",
    "resico 30000",
  ]) {
    assert.equal(esPreguntaConSaldo(pregunta), false, pregunta);
  }
});

// ---------------------------------------------------------------------------
// La lista: solo los de estado "con saldo", en el orden del modelo
// ---------------------------------------------------------------------------

test("documentosConSaldoEnContexto lista solo los de estado con saldo, en el orden del modelo", () => {
  const conSaldo = documentosConSaldoEnContexto(contextoA());
  assert.equal(conSaldo.length, 1);
  assert.equal(conSaldo[0].folio, "1002");
  assert.equal(conSaldo[0].estado, "con saldo");
  assert.equal(conSaldo[0].parcialidad, 1);
  assert.equal(conSaldo[0].insoluto, 400);
  assert.deepEqual(documentosConSaldoEnContexto(contextoB()), []);
  // Un documento sin estado derivado (insoluto ausente en el XML) no
  // es ni liquidado ni con saldo: no entra en la lista.
  const sinEstado = contextoSinEstado();
  assert.equal(sinEstado.documentos.length, 1);
  assert.equal(sinEstado.documentos[0].folio, "1009");
  assert.equal(sinEstado.documentos[0].estado, null);
  assert.deepEqual(documentosConSaldoEnContexto(sinEstado), []);
  assert.throws(() => documentosConSaldoEnContexto(null), TypeError);
});

test("la respuesta lista exactamente los documentos con saldo, con factura, parcialidad e insoluto y su cita", () => {
  const respuesta = preguntar("¿qué facturas quedan con saldo?", contextoA());
  assert.equal(respuesta.intent, "pagos_con_saldo");
  assert.ok(respuesta.text.startsWith("Queda 1 factura con saldo en la sesión «Cobranza enero» del RFC AAA010101AAA:"));
  assert.ok(respuesta.text.includes("Factura A-1002 (Detalle, documento 0 (folio A-1002)): parcialidad 1 · insoluto $400.00."));
  // La liquidada no se lista.
  assert.ok(!respuesta.text.includes("A-1003"));
  assert.ok(respuesta.text.includes("Revisión humana requerida"));
});

test("las variantes de la pregunta llegan a la misma lista", () => {
  for (const pregunta of [
    "¿cuáles tienen saldo?",
    "¿hay facturas con saldo?",
    "¿qué facturas quedan por pagar?",
    "¿qué facturas tienen saldo pendiente?",
  ]) {
    const respuesta = preguntar(pregunta, contextoA());
    assert.equal(respuesta.intent, "pagos_con_saldo", pregunta);
    assert.ok(respuesta.text.includes("A-1002"), pregunta);
    assert.ok(respuesta.text.includes("$400.00"), pregunta);
    assert.ok(!respuesta.text.includes("A-1003"), pregunta);
  }
});

// ---------------------------------------------------------------------------
// El vacío se responde como vacío
// ---------------------------------------------------------------------------

test("sin ninguna factura con saldo, Nora dice que no queda ninguna, sin inventar", () => {
  const respuesta = preguntar("¿qué facturas quedan con saldo?", contextoB());
  assert.equal(respuesta.intent, "pagos_sin_saldo");
  assert.equal(
    respuesta.text,
    `No queda ninguna factura con saldo en la sesión «Cobranza febrero» del RFC ${RFC}.\n\n— Revisión humana requerida antes de registrar, declarar o pagar.`,
  );
  assert.equal(
    respuestaSinSaldo({ rfc: RFC, sesion: "Cobranza enero" }),
    `No queda ninguna factura con saldo en la sesión «Cobranza enero» del RFC ${RFC}.`,
  );
  // Tampoco hay saldos cuando el único documento no tiene estado.
  const sinEstado = preguntar("¿qué facturas quedan con saldo?", contextoSinEstado());
  assert.equal(sinEstado.intent, "pagos_sin_saldo");
  assert.ok(!sinEstado.text.includes("A-1009"));
});

test("sin sesión activa, la pregunta por saldos responde sin-sesión en vez de inventar", () => {
  const respuesta = preguntar("¿qué facturas quedan con saldo?", contextoPagosVacio({ rfc: RFC, sesion: "" }));
  assert.equal(respuesta.intent, "pagos_sin_sesion");
  assert.ok(respuesta.text.includes("No hay una sesión activa de Pagos 2.0"));
});

// ---------------------------------------------------------------------------
// Precedencia y no regresión
// ---------------------------------------------------------------------------

test("la pregunta por una factura concreta sigue siendo de factura, aunque mencione saldo", () => {
  const porFolio = preguntar("¿qué saldo tiene la factura A-1002?", contextoA());
  assert.equal(porFolio.intent, "pagos_factura");
  assert.ok(porFolio.text.includes("estado con saldo"));
  const conPendiente = preguntar("¿la factura A-1002 tiene saldo pendiente?", contextoA());
  assert.equal(conPendiente.intent, "pagos_factura");
  assert.notEqual(conPendiente.intent, "pagos_con_saldo");
});

test("las preguntas genéricas no se ven afectadas por el prompt nuevo", () => {
  const iva = preguntar("¿qué es el IVA?", contextoA());
  assert.equal(iva.intent, "tema");
  assert.equal(iva.topicId, "iva");
  // Una definición del término no pide la lista.
  const definicion = preguntar("¿qué es el saldo insoluto?", contextoA());
  assert.notEqual(definicion.intent, "pagos_con_saldo");
  assert.notEqual(definicion.intent, "pagos_sin_saldo");
  assert.ok(!definicion.text.includes("A-1002"));
  // Una pregunta por un total no es la lista.
  const total = preguntar("¿cuánto saldo queda?", contextoA());
  assert.notEqual(total.intent, "pagos_con_saldo");
  assert.notEqual(total.intent, "pagos_sin_saldo");
  // Una pregunta por las facturas en general tampoco.
  const todas = preguntar("¿qué facturas hay en esta sesión?", contextoA());
  assert.notEqual(todas.intent, "pagos_con_saldo");
  assert.notEqual(todas.intent, "pagos_sin_saldo");
  assert.notEqual(todas.intent, "pagos_factura");
});

// ---------------------------------------------------------------------------
// Verificación del plan con el fixture real
// ---------------------------------------------------------------------------

const ZIP_FIXTURE = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

test("fixture: la respuesta lista exactamente los documentos con saldo del JSON esperado, con sus importes", async () => {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  const contexto = buildNoraPagosContext(modelo, { rfc: RFC, sesion: "Cobranza enero" });
  // El conteo cuadra con la hoja de números esperados.
  assert.equal(documentosConSaldoEnContexto(contexto).length, ESPERADO.estados.conSaldo);
  const respuesta = preguntar("¿qué facturas quedan con saldo?", contexto);
  assert.equal(respuesta.intent, "pagos_con_saldo");
  assert.ok(respuesta.text.startsWith("Quedan 3 facturas con saldo en la sesión «Cobranza enero» del RFC AAA010101AAA:"));
  // Los tres, en el orden del modelo, con parcialidad e insoluto del XML.
  assert.ok(respuesta.text.includes("Factura A-1002 (Detalle, documento 1 (folio A-1002)): parcialidad 2 · insoluto $150.00."));
  assert.ok(respuesta.text.includes("Factura A-1004 (Detalle, documento 4 (folio A-1004)): parcialidad 1 · insoluto $100.00."));
  assert.ok(respuesta.text.includes("Factura A-1005 (Detalle, documento 7 (folio A-1005)): parcialidad 1 · insoluto $250.50."));
  // Ninguna liquidada se cuela en la lista.
  for (const liquidada of ["A-1001", "A-1003", "B-2001", "C-3001", "A-1006", "A-1007"]) {
    assert.ok(!respuesta.text.includes(liquidada), liquidada);
  }
});

// ---------------------------------------------------------------------------
// El servidor: la regla de saldos también va en la instrucción remota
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

test("el servidor lleva la regla de saldos en la instrucción remota cuando hay contexto de Pagos", async () => {
  const instrucciones = await instruccionesRemotas({
    message: "¿qué facturas quedan con saldo?",
    context: { section: "advisor" },
    provider: "gateway",
    pagosContext: contextoA(),
  });
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  assert.ok(instrucciones.includes('lista solo las de estado "con saldo" con su factura, parcialidad e insoluto'));
  assert.ok(instrucciones.includes("si no hay ninguna dilo"));
  assert.ok(instrucciones.includes("no está en el ZIP cargado para esa sesión de ese RFC"));
});

test("el servidor no lleva ninguna regla de Pagos en la instrucción remota sin contexto", async () => {
  const instrucciones = await instruccionesRemotas({
    message: "¿qué facturas quedan con saldo?",
    context: { section: "advisor" },
    provider: "gateway",
  });
  assert.ok(typeof instrucciones === "string" && instrucciones.length > 0);
  // Sin contexto no hay cláusula de Pagos: ni la regla de saldos, ni
  // la de fuera de alcance, ni la presentación de los datos. (La
  // base de conocimiento puede mencionar "saldo" por su cuenta: lo
  // que no debe aparecer es la cláusula de Pagos.)
  assert.ok(!instrucciones.includes('lista solo las de estado "con saldo"'));
  assert.ok(!instrucciones.includes("no está en el ZIP cargado para esa sesión de ese RFC"));
  assert.ok(!instrucciones.includes("La persona compartió los datos de su sesión activa de Pagos 2.0"));
});
