import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { handleTutorStream } from "../src/tutor/server.js";
import { handleUsage } from "../src/usage/server.js";
import {
  createUsageRecorder,
  isPilotExemptUserId,
  normalizeUsageEvent,
  parsePilotExemptUserIds,
  recordUsageEvent,
} from "../src/usage/usage.js";
import { reportUsageEvent } from "../src/usage/client.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";
import { AI_MODEL_APPROVALS_JSON } from "./ai-model-approval-fixture.js";

// UUID claramente ficticios, solo para tests. El UUID real del piloto
// NUNCA aparece aquí ni en el código.
const EXEMPT_UUID = "11111111-2222-4333-8444-555555555555";
const OTHER_UUID = "22222222-3333-4444-8555-666666666666";
const ACCOUNT_UUID = "33333333-4444-4555-8666-777777777777";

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

function request(body, { method = "POST", ip = "127.0.8.1", headers = {} } = {}) {
  return { method, body, headers, socket: { remoteAddress: ip } };
}

const gatewayOnlyEnv = { AI_GATEWAY_API_KEY: "gateway-key-test" };
const gatewayEnv = {
  AI_GATEWAY_OPENAI_API_KEY: "gateway-openai-secret-test",
  AI_GATEWAY_OPENAI_MODEL: "openai/gpt-test",
  AI_GATEWAY_ANTHROPIC_API_KEY: "gateway-anthropic-secret-test",
  AI_GATEWAY_ANTHROPIC_MODEL: "anthropic/claude-test",
  AI_GATEWAY_API_KEY: "gateway-key-test",
  AI_MODEL_APPROVALS_JSON,
};

const chunkedReply = () => {
  const source = [
    `data: ${JSON.stringify({ id: "chatcmpl-test", choices: [{ index: 0, delta: { content: "¡Hola, " }, finish_reason: null }] })}\n\n`,
    `data: ${JSON.stringify({ id: "chatcmpl-test", choices: [{ index: 0, delta: { content: "soy Nora." }, finish_reason: null }] })}\n\n`,
    "data: [DONE]\n\n",
  ].join("");
  const bytes = new TextEncoder().encode(source);
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream" } });
};

const fakeStreamText = (calls, usage) => (options) => {
  calls.push(options);
  return {
    textStream: (async function* () { yield "Hola, "; yield "soy Nora."; })(),
    text: Promise.resolve("Hola, soy Nora."),
    ...(usage ? { usage: Promise.resolve(usage) } : {}),
  };
};

function capturingRecorder(events) {
  // El registrador real normaliza antes de insertar; el falso hace lo
  // mismo para que las aserciones usen las columnas de la tabla.
  return () => ({
    async record(event) { events.push(normalizeUsageEvent(event)); return { recorded: true }; },
  });
}

test("PILOT_EXEMPT_USER_IDS solo admite UUID válidos y vacía por defecto", () => {
  assert.deepEqual([...parsePilotExemptUserIds({})], []);
  assert.deepEqual([...parsePilotExemptUserIds({ PILOT_EXEMPT_USER_IDS: "" })], []);
  assert.deepEqual(
    [...parsePilotExemptUserIds({ PILOT_EXEMPT_USER_IDS: ` ${EXEMPT_UUID} , no-es-uuid, claus765@hotmail.com, ${OTHER_UUID} ` })],
    [EXEMPT_UUID.toLowerCase(), OTHER_UUID.toLowerCase()],
  );
  assert.equal(isPilotExemptUserId(EXEMPT_UUID, { PILOT_EXEMPT_USER_IDS: EXEMPT_UUID }), true);
  assert.equal(isPilotExemptUserId(OTHER_UUID, { PILOT_EXEMPT_USER_IDS: EXEMPT_UUID }), false);
  assert.equal(isPilotExemptUserId("no-es-uuid", { PILOT_EXEMPT_USER_IDS: EXEMPT_UUID }), false);
});

test("normalizeUsageEvent valida y depura metadatos sensibles", () => {
  const event = normalizeUsageEvent({
    userId: ACCOUNT_UUID,
    toolKey: "nora",
    action: "reply",
    quantity: 1,
    tokensIn: 120,
    tokensOut: 45,
    model: "moonshotai/kimi-k2",
    provider: "gateway",
    durationMs: 800,
    metadata: { section: "course", rfc: "XAXX010101000", xml: "<cfdi/>", token: "secreto", rate_limit_exempt: true },
  });
  assert.equal(event.user_id, ACCOUNT_UUID);
  assert.equal(event.tool_key, "nora");
  assert.equal(event.tokens_in, 120);
  assert.equal(event.tokens_out, 45);
  assert.deepEqual(event.metadata, { section: "course", rate_limit_exempt: true });
  assert.throws(() => normalizeUsageEvent({ userId: ACCOUNT_UUID, toolKey: "inventada", action: "reply" }), /herramienta/);
  assert.throws(() => normalizeUsageEvent({ userId: ACCOUNT_UUID, toolKey: "nora", action: "Acción con espacios" }), /acción/);
  assert.throws(() => normalizeUsageEvent({ userId: "no-es-uuid", toolKey: "nora", action: "reply" }), /usuario/);
  assert.throws(() => normalizeUsageEvent({ userId: ACCOUNT_UUID, toolKey: "nora", action: "reply", quantity: -1 }), /cantidad/);
});

test("recordUsageEvent inserta la fila normalizada y nunca lanza", async () => {
  const inserted = [];
  const result = await recordUsageEvent({
    supabaseClient: { from: (table) => ({ insert: async (row) => { inserted.push({ table, row }); return { error: null }; } }) },
    event: { userId: ACCOUNT_UUID, toolKey: "cfdi", action: "analysis_saved", quantity: 3, provider: "local" },
  });
  assert.deepEqual(result, { recorded: true });
  assert.equal(inserted[0].table, "usage_events");
  assert.equal(inserted[0].row.user_id, ACCOUNT_UUID);
  assert.equal(inserted[0].row.quantity, 3);
  const failed = await recordUsageEvent({
    supabaseClient: { from: () => ({ insert: async () => { throw new Error("tabla no aplicada"); } }) },
    event: { userId: ACCOUNT_UUID, toolKey: "cfdi", action: "analysis_saved", quantity: 1, provider: "local" },
  });
  assert.equal(failed.recorded, false);
  assert.match(failed.error, /tabla no aplicada/);
});

test("createUsageRecorder usa el token del usuario y respeta RLS por token", async () => {
  const inserted = [];
  const fakeCreateClient = (url, key, options) => {
    assert.equal(url, "https://test123.supabase.co");
    assert.equal(options.global.headers.Authorization, "Bearer token-de-prueba");
    return { from: () => ({ insert: async (row) => { inserted.push(row); return { error: null }; } }) };
  };
  const recorder = createUsageRecorder({
    env: { SUPABASE_URL: "https://test123.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnop1234" },
    token: "token-de-prueba",
    createClientImpl: fakeCreateClient,
  });
  const result = await recorder.record({ userId: ACCOUNT_UUID, toolKey: "nora", action: "reply", provider: "gateway" });
  assert.deepEqual(result, { recorded: true });
  assert.equal(inserted[0].user_id, ACCOUNT_UUID);
  const withoutToken = createUsageRecorder({ env: {}, token: "" });
  assert.equal((await withoutToken.record({ userId: ACCOUNT_UUID, toolKey: "nora", action: "reply" })).recorded, false);
});

test("reportUsageEvent no hace nada sin sesión y es fire-and-forget", async () => {
  assert.equal(await reportUsageEvent({ toolKey: "cfdi", action: "analysis_saved", quantity: 2 }), false);
  let called;
  const ok = await reportUsageEvent({
    toolKey: "cfdi",
    action: "analysis_saved",
    quantity: 2,
    accessToken: "token-de-prueba",
    fetchImpl: async (url, options) => {
      called = { url, options };
      return { ok: true };
    },
  });
  assert.equal(ok, true);
  assert.equal(called.url, "/api/usage");
  assert.equal(called.options.headers.Authorization, "Bearer token-de-prueba");
  assert.deepEqual(JSON.parse(called.options.body), { tool_key: "cfdi", action: "analysis_saved", quantity: 2 });
  assert.equal(await reportUsageEvent({
    toolKey: "cfdi",
    action: "analysis_saved",
    accessToken: "token-de-prueba",
    fetchImpl: async () => { throw new Error("sin red"); },
  }), false);
});

test("POST /api/usage exige sesión, valida el cuerpo y registra con el user_id del token", async () => {
  resetSharedRateLimiters();
  const noAuth = new MockResponse();
  await handleUsage(request({ tool_key: "cfdi", action: "analysis_saved", quantity: 1 }, { ip: "127.0.8.2" }), noAuth, {
    resolveAccount: async () => { throw Object.assign(new Error("sin sesión"), { status: 401 }); },
  });
  assert.equal(noAuth.statusCode, 401);

  const badTool = new MockResponse();
  await handleUsage(request({ tool_key: "inventada", action: "analysis_saved", quantity: 1 }, { ip: "127.0.8.3", headers: { Authorization: "Bearer token-de-prueba" } }), badTool, {
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
  });
  assert.equal(badTool.statusCode, 400);

  const events = [];
  const recorded = new MockResponse();
  await handleUsage(request({ tool_key: "cfdi", action: "analysis_saved", quantity: 4 }, { ip: "127.0.8.4", headers: { Authorization: "Bearer token-de-prueba" } }), recorded, {
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
    usageRecorderFactory: capturingRecorder(events),
  });
  assert.equal(recorded.statusCode, 201);
  assert.deepEqual(JSON.parse(recorded.body), { recorded: true });
  assert.equal(events.length, 1);
  assert.equal(events[0].user_id, ACCOUNT_UUID);
  assert.equal(events[0].tool_key, "cfdi");
  assert.equal(events[0].quantity, 4);

  const failed = new MockResponse();
  await handleUsage(request({ tool_key: "cfdi", action: "analysis_saved", quantity: 1 }, { ip: "127.0.8.5", headers: { Authorization: "Bearer token-de-prueba" } }), failed, {
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
    usageRecorderFactory: () => ({ record: async () => ({ recorded: false, error: "tabla no aplicada" }) }),
  });
  assert.equal(failed.statusCode, 503);

  const wrongMethod = new MockResponse();
  await handleUsage(request(undefined, { method: "GET", ip: "127.0.8.6" }), wrongMethod, {
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
  });
  assert.equal(wrongMethod.statusCode, 405);
});

test("el tutor registra cada respuesta gateway con tokens reales y sin sesión no registra", async () => {
  const events = [];
  const calls = [];
  const response = new MockResponse();
  await handleTutorStream(request({
    provider: "gateway",
    message: "¿Qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
  }, { ip: "127.0.8.7", headers: { Authorization: "Bearer token-de-prueba" } }), response, {
    env: gatewayOnlyEnv,
    streamTextImpl: fakeStreamText(calls, { inputTokens: 120, outputTokens: 45 }),
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
    usageRecorderFactory: capturingRecorder(events),
  });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /event: done/);
  assert.equal(calls[0].model, "moonshotai/kimi-k2");
  assert.equal(events.length, 1);
  assert.equal(events[0].tool_key, "nora");
  assert.equal(events[0].action, "reply");
  assert.equal(events[0].quantity, 1);
  assert.equal(events[0].tokens_in, 120);
  assert.equal(events[0].tokens_out, 45);
  assert.equal(events[0].model, "moonshotai/kimi-k2");
  assert.equal(events[0].provider, "gateway");
  assert.equal(events[0].user_id, ACCOUNT_UUID);
  assert.equal(typeof events[0].duration_ms, "number");
  assert.equal(events[0].metadata.section, "course");
  assert.equal(events[0].metadata.rate_limit_exempt, false);
  assert.equal(events[0].metadata.fallback_to_local, false);

  const anonymousEvents = [];
  let factoryCalled = 0;
  const anonymous = new MockResponse();
  await handleTutorStream(request({
    provider: "gateway",
    message: "¿Qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
  }, { ip: "127.0.8.8" }), anonymous, {
    env: gatewayOnlyEnv,
    streamTextImpl: fakeStreamText([], { inputTokens: 10, outputTokens: 5 }),
    usageRecorderFactory: () => { factoryCalled += 1; return { record: async (event) => { anonymousEvents.push(event); return { recorded: true }; } }; },
  });
  assert.equal(anonymous.statusCode, 200);
  assert.equal(factoryCalled, 0);
  assert.equal(anonymousEvents.length, 0);
});

test("el fallo del gateway registra gateway_failed sin romper la respuesta", async () => {
  const events = [];
  const response = new MockResponse();
  await handleTutorStream(request({
    provider: "gateway",
    message: "¿Qué es el CFDI?",
    context: { section: "course", moduleId: "modulo-01" },
  }, { ip: "127.0.8.9", headers: { Authorization: "Bearer token-de-prueba" } }), response, {
    env: gatewayOnlyEnv,
    streamTextImpl: () => { throw Object.assign(new Error("Free tier users do not have access"), { statusCode: 403 }); },
    resolveAccount: async () => ({ accountId: ACCOUNT_UUID }),
    usageRecorderFactory: capturingRecorder(events),
  });
  assert.equal(response.statusCode, 503);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, "gateway_failed");
  assert.equal(events[0].tokens_in, null);
  assert.equal(events[0].tokens_out, null);
  assert.equal(events[0].metadata.gateway_failed, true);
});

test("el piloto exento supera el límite 30/10 min del tutor y queda registrado", async () => {
  const ip = "127.0.9.99";
  const body = { message: "¿Cómo entiendo este caso?", context: { section: "lab", moduleId: "modulo-09", exerciseId: "isr", stage: "hint" } };
  for (let index = 0; index < 30; index += 1) {
    const response = new MockResponse();
    await handleTutorStream(request(body, { ip }), response, {
      env: { ...gatewayEnv, AI_PROVIDER_DEFAULT: "openai" },
      fetchImpl: async () => chunkedReply(),
    });
    assert.equal(response.statusCode, 200);
  }
  const events = [];
  const exempt = new MockResponse();
  await handleTutorStream(request(body, { ip, headers: { Authorization: "Bearer token-piloto" } }), exempt, {
    env: { ...gatewayEnv, AI_PROVIDER_DEFAULT: "openai", PILOT_EXEMPT_USER_IDS: EXEMPT_UUID },
    fetchImpl: async () => chunkedReply(),
    resolveAccount: async () => ({ accountId: EXEMPT_UUID }),
    usageRecorderFactory: capturingRecorder(events),
  });
  assert.equal(exempt.statusCode, 200);
  assert.equal(events.length, 1);
  assert.equal(events[0].metadata.rate_limit_exempt, true);
  assert.equal(events[0].user_id, EXEMPT_UUID);

  const blocked = new MockResponse();
  await handleTutorStream(request(body, { ip }), blocked, {
    env: { ...gatewayEnv, AI_PROVIDER_DEFAULT: "openai", PILOT_EXEMPT_USER_IDS: EXEMPT_UUID },
    fetchImpl: async () => chunkedReply(),
    resolveAccount: async () => ({ accountId: OTHER_UUID }),
  });
  assert.equal(blocked.statusCode, 429);
});
