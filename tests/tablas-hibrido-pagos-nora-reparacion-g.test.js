// Reparación G — Nora no respondía en el Creador (Paso 8,
// re-verificación con v109): los 4 prompts se hicieron en la caja
// del Creador y en el chat sin obtener respuesta.
//
// Tres defectos compuestos, todos con evidencia en código:
//   1. src/tutor/api.js — El repliegue al tutor local solo existía
//      para el proveedor gateway. En vivo el proveedor por defecto es
//      openai (openai/gpt-4.1-mini, no aprobado), así que /api/tutor/
//      stream falla con 503 "El modelo de IA no está aprobado para uso
//      remoto" y requestTutorReply propagaba el error: el chat mostraba
//      "Revisa la conexión de Nora". Ahora cualquier proveedor remoto
//      elegido repliega al tutor local cuando falla antes de entregar
//      ningún fragmento (sin mezclar si ya hubo streaming; la
//      cancelación del usuario nunca repliega; sin proveedor elegido
//      el error se mantiene).
//   2. propose() (src/tablas-hibrido/workspace.js) — La pregunta se
//      envolvía en buildNoraProposalPrompt ("elegir un RFC y una sesión
//      y subir el ZIP…") antes de onAssistantSend. Ese envoltorio
//      dispara el límite real-data del tutor local
//      (/(curp|rfc|cuenta).{0,30}(subo|subir|…)/: "RFC … subir" se lee
//      como intento de subir el RFC) y la respuesta era el rechazo de
//      "No compartas datos reales" en vez de la respuesta de Pagos;
//      además el envoltorio quedaba como mensaje del usuario en el
//      panel. La pregunta ahora viaja tal cual: el servidor ya
//      instruye al modelo remoto sobre los 4 prompts de Pagos
//      (pagosContextInstruction en tutor/server.js).
//   3. renderNoraPanel — El panel pintaba solo el formulario (y la
//      caja de propuesta): assistant.messages nunca se dibujaba, así
//      que una respuesta generada era invisible en el Creador. Ahora
//      se dibuja la conversación con su estado de streaming y su error.
//
// Estos tests fijan los tres: el repliegue para openai, los 4 prompts
// del Paso 8 con el contexto del fixture, el envío de la pregunta
// cruda y el pintado de los mensajes en el panel.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { requestTutorReply, LOCAL_PROVIDER_ID } from "../src/tutor/api.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { buildNoraPagosContext } from "../src/tablas-hibrido/pagos/core/nora-context.js";
import {
  bindTablasHibridoWorkspace,
  cambiarModoNoraPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

// El contexto de la isla, tal como lo pasa sendHibridoAssistantMessage.
const NORA_CONTEXT_ISLA = { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "tablas-hibrido", returnSection: "hibrido" };

async function contextoFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const modelo = buildPagosModel(parsePagosLote(files));
  return buildNoraPagosContext(modelo, { rfc: "AAA010101AAA", sesion: "Prueba Paso 8", hallazgos: true });
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { ...NORA_CONTEXT_ISLA }, pagosContext });
}

const PROMPTS = [
  { texto: "¿qué facturas quedan con saldo?", intent: "pagos_con_saldo", contiene: ["A-1002", "A-1004", "A-1005"] },
  { texto: "resumen por forma de pago", intent: "pagos_forma_pago", contiene: ["Efectivo", "Transferencia"] },
  { texto: "¿qué dice el libro diario de esta sesión y periodo?", intent: "pagos_libro_diario", contiene: ["Bancos Debe", "Clientes Haber"] },
  { texto: "explicar la anomalía de A-1002", intent: "pagos_anomalia", contiene: ["V3", "A-1002"] },
];

const sse = (frames) => new Response(new ReadableStream({
  start(controller) {
    for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
    controller.close();
  },
}), { headers: { "content-type": "text/event-stream" } });
const event = (name, payload) => `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`;

// --- G2a. El repliegue local cubre a cualquier proveedor remoto ---

test("nora G: con proveedor openai y 503 de modelo no aprobado, el chat repliega al tutor local", async () => {
  const modos = [];
  const texto = await requestTutorReply({
    message: "¿qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
    provider: "openai",
    onMode: (mode, info) => modos.push([mode, info]),
    fetchImpl: async () => new Response(JSON.stringify({ error: "El modelo de IA no está aprobado para uso remoto." }), { status: 503, headers: { "content-type": "application/json" } }),
  });
  assert.match(texto, /CFDI/i, "el repliegue local responde la pregunta");
  assert.equal(modos[0]?.[0], LOCAL_PROVIDER_ID, "el modo informado es el local");
  assert.equal(modos[0]?.[1]?.fallback, true, "el repliegue se marca como fallback");
});

test("nora G: sin proveedor elegido, el 503 sigue siendo error (no hay remoto del que replegar)", async () => {
  await assert.rejects(
    requestTutorReply({
      message: "hola",
      context: { section: "course", moduleId: "modulo-01" },
      fetchImpl: async () => new Response(JSON.stringify({ error: "IA sin configurar" }), { status: 503, headers: { "content-type": "application/json" } }),
    }),
    /IA sin configurar/,
  );
});

test("nora G: si el remoto ya entregó un fragmento, el error posterior no se mezcla con el tutor local", async () => {
  await assert.rejects(
    requestTutorReply({
      message: "hola",
      context: { section: "course", moduleId: "modulo-01" },
      provider: "openai",
      fetchImpl: async () => sse([event("token", { text: "Primero " }), event("error", { error: "flujo interrumpido" })]),
    }),
    /flujo interrumpido/,
  );
});

// --- G2b. Los 4 prompts del Paso 8 con el contexto del fixture ---

test("nora G: el tutor local responde los 4 prompts del Paso 8 con el contexto de la sesión", async () => {
  const contexto = await contextoFixture();
  for (const { texto, intent, contiene } of PROMPTS) {
    const respuesta = preguntar(texto, contexto);
    assert.equal(respuesta.intent, intent, texto);
    for (const fragmento of contiene) assert.ok(respuesta.text.includes(fragmento), `${texto}: falta «${fragmento}»`);
  }
});

// --- G2c. propose() envía la pregunta tal cual ---

class FakeForm {
  closest(selector) {
    if (selector === "[data-th-nora-form]") return this;
    return null;
  }
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

test("nora G: la caja del Creador envía la pregunta tal cual, sin el envoltorio de propuesta de tabla", () => {
  resetTablasHibridoWorkspace();
  // G1 — Híbrido es el modo por defecto y NO llama a onAssistantSend:
  // la ruta remota es la del modo IA, así que el test elige IA antes
  // de enviar (la ruta IA sigue siendo la de antes, sin cambios).
  cambiarModoNoraPagos("ia");
  const host = fakeHost();
  const enviados = [];
  const dispose = bindTablasHibridoWorkspace(host, {
    onAssistantSend: (message) => { enviados.push(message); },
    onUpdate: () => {},
  });
  try {
    host.querySelector = (selector) => (selector === "[data-th-nora-input]" ? { value: "¿qué facturas quedan con saldo?" } : null);
    globalThis.Element = FakeForm;
    try {
      host.handlers.submit({ target: new FakeForm(), preventDefault: () => {} });
    } finally {
      delete globalThis.Element;
    }
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0], "¿qué facturas quedan con saldo?");
    assert.doesNotMatch(enviados[0], /Las plantillas de tabla del Creador se retiraron/);
  } finally {
    dispose();
    resetTablasHibridoWorkspace();
  }
});

// --- G2d. El panel del Creador pinta la conversación ---

test("nora G: el panel de Nora del Creador muestra la pregunta, la respuesta y el error del asistente", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.assistant.messages = [
      { role: "user", text: "¿qué facturas quedan con saldo?" },
      { role: "assistant", text: "Quedan 3 facturas con saldo en la sesión «Prueba Paso 8»: A-1002, A-1004 y A-1005.", streaming: false },
    ];
    tablasHibridoState.assistant.error = "";
    let html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("¿qué facturas quedan con saldo?"), "la pregunta del usuario se ve en el panel");
    assert.ok(html.includes("Quedan 3 facturas con saldo"), "la respuesta de Nora se ve en el panel");
    assert.ok(html.includes("A-1002"), "la respuesta cita la factura");

    tablasHibridoState.assistant.messages = [
      { role: "user", text: "hola" },
      { role: "assistant", text: "", streaming: true },
    ];
    tablasHibridoState.assistant.error = "No se pudo consultar a Nora.";
    html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("data-hibrido-assistant-stream"), "el mensaje en streaming lleva el marcador para onToken");
    assert.ok(html.includes("No se pudo consultar a Nora."), "el error del asistente se ve en el panel");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
