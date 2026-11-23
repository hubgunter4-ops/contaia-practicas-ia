import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { configuredProviders, handleCfdiPlanner, handleTutorStream, validateTutorInput } from "../src/tutor/server.js";
import { requestTutorReply, tutorModeBadgeHTML, tutorModeLabel, GATEWAY_FREE_MODEL, GATEWAY_PROVIDER_ID } from "../src/tutor/api.js";
import { createAiAdmissionService } from "../src/cfdi/ai/ai-admission.js";
import { AI_MODEL_APPROVALS_JSON } from "./ai-model-approval-fixture.js";

const projectRoot = new URL("..", import.meta.url).pathname;

const gatewayOnlyEnv = { AI_GATEWAY_API_KEY: "gateway-key-test" };
const gatewayEnv = {
  AI_GATEWAY_OPENAI_API_KEY: "gateway-openai-secret-test",
  AI_GATEWAY_OPENAI_MODEL: "openai/gpt-test",
  AI_GATEWAY_ANTHROPIC_API_KEY: "gateway-anthropic-secret-test",
  AI_GATEWAY_ANTHROPIC_MODEL: "anthropic/claude-test",
  AI_GATEWAY_API_KEY: "gateway-key-test",
  AI_MODEL_APPROVALS_JSON,
};

class MockResponse extends EventEmitter {
  constructor() {
    super();
    this.headers = {};
    this.statusCode = 0;
    this.chunks = [];
    this.headersSent = false;
    this.writableEnded = false;
    this.destroyed = false;
  }
  setHeader(name, value) { this.headers[name.toLowerCase()] = value; }
  writeHead(status, headers = {}) {
    this.statusCode = status;
    Object.entries(headers).forEach(([name, value]) => this.setHeader(name, value));
    this.headersSent = true;
  }
  flushHeaders() { this.headersSent = true; }
  write(chunk) { this.chunks.push(String(chunk)); return true; }
  end(chunk = "") { if (chunk) this.chunks.push(String(chunk)); this.writableEnded = true; }
  get body() { return this.chunks.join(""); }
}

function request(body, { method = "POST", ip = "127.0.9.2", headers = {} } = {}) {
  return { method, body, headers, socket: { remoteAddress: ip } };
}

const aiAccountId = "0b907fb8-9f2f-4e50-8f8a-e8a54a1591c2";
const aiKey = (suffix) => `ai_${suffix}-12345678`;
function aiOptions() {
  return {
    admissionService: createAiAdmissionService({ entitlementResolver: () => ({ plan: "free", status: "active", contractVersion: 1, source: "test" }) }),
    resolveAccount: async () => ({ accountId: aiAccountId }),
  };
}

test("el proveedor de gateway aparece con el modelo gratuito fijado y es el predeterminado", () => {
  assert.deepEqual(configuredProviders(gatewayOnlyEnv), {
    providers: [{ id: "gateway", label: "AI Gateway · Kimi K2", model: "moonshotai/kimi-k2", approvalStatus: "approved" }],
    defaultProvider: "gateway",
  });
  assert.equal(GATEWAY_PROVIDER_ID, "gateway");
  assert.equal(GATEWAY_FREE_MODEL, "moonshotai/kimi-k2");
});

test("sin la clave de AI Gateway no se ofrece el proveedor, y el local sigue disponible por otro lado", () => {
  assert.deepEqual(configuredProviders({}), { providers: [], defaultProvider: "" });
  assert.deepEqual(configuredProviders({
    AI_GATEWAY_OPENAI_API_KEY: "openai-key",
    AI_GATEWAY_OPENAI_MODEL: "openai/gpt-test",
  }).providers, [{ id: "openai", label: "OpenAI", model: "openai/gpt-test", approvalStatus: "unapproved" }]);
});

test("una preferencia explícita del administrador sigue ganando al gateway como predeterminado", () => {
  const config = configuredProviders({ ...gatewayEnv, AI_PROVIDER_DEFAULT: "openai" });
  assert.equal(config.defaultProvider, "openai");
  assert.ok(config.providers.some(({ id }) => id === "gateway"));
  const noDefault = configuredProviders({ ...gatewayEnv, AI_PROVIDER_DEFAULT: "" });
  assert.equal(noDefault.defaultProvider, "gateway");
});

test("validateTutorInput acepta el proveedor de gateway cuando está configurado", () => {
  const input = validateTutorInput({
    message: "¿Qué es el CFDI?",
    provider: "gateway",
    context: { section: "course", moduleId: "modulo-01" },
  }, gatewayOnlyEnv);
  assert.equal(input.provider, "gateway");
});

const fakeStreamText = (calls) => (options) => {
  calls.push(options);
  return {
    textStream: (async function* () { yield "Hola, "; yield "soy Nora."; })(),
    text: Promise.resolve("Hola, soy Nora."),
  };
};

test("el stream del gateway usa el AI SDK con kimi-k2 y emite los fragmentos por SSE", async () => {
  const calls = [];
  const response = new MockResponse();
  await handleTutorStream(request({
    provider: "gateway",
    message: "¿Qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
  }, { ip: "127.0.9.3" }), response, {
    env: gatewayOnlyEnv,
    fetchImpl: async () => { throw new Error("el SDK no usa fetch directo"); },
    streamTextImpl: fakeStreamText(calls),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, "moonshotai/kimi-k2");
  assert.equal(calls[0].maxOutputTokens, 450);
  // El AI SDK v7 no admite mensajes system en `messages`: van en
  // `instructions`. Regresión: el mensaje de sistema nunca viaja en el
  // arreglo de mensajes.
  assert.ok(!calls[0].messages.some((message) => message.role === "system"));
  assert.match(calls[0].instructions, /una sola instrucción ejecutable a la vez/i);
  assert.equal(calls[0].messages[0].role, "user");
  assert.match(calls[0].messages.at(-1).content, /¿Qué es el CFDI\?/);
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"text":"Hola, "/);
  assert.match(response.body, /"text":"soy Nora\."/);
  assert.match(response.body, /event: done/);
});

test("si el SDK del gateway falla con 403, el servidor responde 503 sin exponer la clave", async () => {
  const response = new MockResponse();
  await handleTutorStream(request({
    provider: "gateway",
    message: "¿Qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
  }, { ip: "127.0.9.4" }), response, {
    env: gatewayOnlyEnv,
    streamTextImpl: () => { throw Object.assign(new Error("Free tier users do not have access"), { statusCode: 403 }); },
  });
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.includes("gateway-key-test"), false);
});

test("el SDK del gateway no vuelca el error crudo a la consola cuando falta la clave", async () => {
  const errors = [];
  const originalConsoleError = console.error;
  const originalApiKey = process.env.AI_GATEWAY_API_KEY;
  console.error = (...args) => { errors.push(args); };
  delete process.env.AI_GATEWAY_API_KEY;
  try {
    const response = new MockResponse();
    await handleTutorStream(request({
      provider: "gateway",
      message: "¿Qué es el CFDI?",
      context: { section: "course", moduleId: "modulo-01" },
    }, { ip: "127.0.9.6" }), response, {
      env: gatewayOnlyEnv,
    });
    assert.equal(errors.length, 0);
    assert.match(response.body, /event: error/);
  } finally {
    console.error = originalConsoleError;
    if (originalApiKey === undefined) delete process.env.AI_GATEWAY_API_KEY;
    else process.env.AI_GATEWAY_API_KEY = originalApiKey;
  }
});

test("el planner CFDI sigue usando OpenAI aunque el gateway sea el predeterminado", async () => {
  let providerRequest;
  const response = new MockResponse();
  const validPlan = {
    intent: "cfdi.summary", toolId: "cfdi.summary", toolVersion: "1",
    arguments: { scope: "all" }, missing: [],
    requiresExplicitUserAction: false, humanReviewRequired: true,
  };
  await handleCfdiPlanner(request({ message: "Resume mi análisis" }, { ip: "127.0.9.5", headers: { Authorization: "Bearer <redacted>", "Idempotency-Key": aiKey("planner-gateway") } }), response, {
    env: { ...gatewayEnv, AI_PROVIDER_DEFAULT: "" },
    ...aiOptions(),
    fetchImpl: async (_url, options) => { providerRequest = options; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(validPlan) } }] }), { status: 200 }); },
  });
  assert.equal(JSON.parse(providerRequest.body).model, "openai/gpt-test");
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).toolId, "cfdi.summary");
});

const sse = (frames) => new Response(new ReadableStream({
  start(controller) {
    for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
    controller.close();
  },
}), { headers: { "content-type": "text/event-stream" } });
const event = (name, payload) => `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`;

test("el cliente cae al tutor local cuando el gateway falla antes de entregar texto", async () => {
  const tokens = [];
  const modes = [];
  const reply = await requestTutorReply({
    message: "qué es el cfdi",
    context: { section: "course", moduleId: "modulo-01" },
    provider: "gateway",
    onToken: (token) => tokens.push(token),
    onMode: (mode, info) => modes.push([mode, info]),
    fetchImpl: async () => new Response(JSON.stringify({ error: "La clave o configuración de Vercel AI Gateway no es válida." }), { status: 503, headers: { "content-type": "application/json" } }),
  });
  assert.match(reply, /CFDI/i);
  assert.equal(tokens.join(""), reply);
  assert.deepEqual(modes, [["local", { fallback: true, error: "La clave o configuración de Vercel AI Gateway no es válida." }]]);
});

test("el cliente informa el modo gateway cuando el stream responde y no inventa un fallback", async () => {
  const modes = [];
  const reply = await requestTutorReply({
    message: "hola",
    context: { section: "course", moduleId: "modulo-01" },
    provider: "gateway",
    onMode: (mode, info) => modes.push([mode, info]),
    fetchImpl: async () => sse([event("token", { text: "Hola, " }), event("token", { text: "soy Nora." }), event("done", {})]),
  });
  assert.equal(reply, "Hola, soy Nora.");
  assert.deepEqual(modes, [["gateway", undefined]]);
});

test("si el gateway falla después de entregar un fragmento, no se mezcla con el tutor local", async () => {
  await assert.rejects(
    requestTutorReply({
      message: "hola",
      context: { section: "course", moduleId: "modulo-01" },
      provider: "gateway",
      fetchImpl: async () => sse([event("token", { text: "Hola, " }), event("error", { error: "flujo interrumpido" })]),
    }),
    /flujo interrumpido/
  );
});

test("los proveedores remotos existentes siguen rechazando el error sin fallback local", async () => {
  await assert.rejects(
    requestTutorReply({
      message: "hola",
      context: { section: "course", moduleId: "modulo-01" },
      provider: "openai",
      fetchImpl: async () => new Response(JSON.stringify({ error: "IA sin configurar" }), { status: 503, headers: { "content-type": "application/json" } }),
    }),
    /IA sin configurar/
  );
});

test("la insignia refleja el modo real que respondió", () => {
  assert.equal(tutorModeLabel("gateway"), "Nora responde con reglas fiscales y, si hace falta, con IA");
  assert.equal(tutorModeBadgeHTML("gateway"), `<span class="tutor-gateway-badge" data-testid="nora-gateway-badge">Nora responde con reglas fiscales y, si hace falta, con IA</span>`);
  assert.equal(tutorModeLabel("local"), "Nora responde con reglas fiscales");
  assert.equal(tutorModeBadgeHTML("local"), `<span class="tutor-local-badge" data-testid="nora-local-badge">Nora responde con reglas fiscales</span>`);
  assert.equal(tutorModeLabel("openai"), "");
  assert.equal(tutorModeBadgeHTML("openai"), "");
});

test("el ejemplo de AI Gateway usa kimi-k2 por defecto", () => {
  const example = readFileSync(`${projectRoot}examples/ai-gateway/index.ts`, "utf8");
  assert.match(example, /process\.env\.AI_GATEWAY_MODEL \?\? "moonshotai\/kimi-k2"/);
  assert.equal(example.includes('?? "moonshotai/kimi-k3"'), false);
  assert.match(example, /import \{ generateText \} from "ai"/);
});
