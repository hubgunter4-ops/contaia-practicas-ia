import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { GEMINI_MODEL, GEMINI_PROVIDER_ID, handleTutorConfig, handleTutorStream, validateTutorInput } from "../src/tutor/server.js";

// Respaldo del tutor: Kimi (AI Gateway) es el modelo remoto principal y
// Gemini solo entra si Kimi falla. La clave de Gemini nunca se escribe
// en archivos ni en logs: aquí solo van valores ficticios de prueba.
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";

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

function request(body, { method = "POST", ip = "127.0.10.1", headers = {} } = {}) {
  return { method, body, headers, socket: { remoteAddress: ip } };
}

const gatewayOnlyEnv = { AI_GATEWAY_API_KEY: "gateway-key-test" };
const geminiEnv = { ...gatewayOnlyEnv, GEMINI_API_KEY: "gemini-key-test" };
const geminiOnlyEnv = { GEMINI_API_KEY: "gemini-key-test" };

const fakeStreamText = (calls) => (options) => {
  calls.push(options);
  return {
    textStream: (async function* () { yield "Hola, "; yield "soy Nora."; })(),
    text: Promise.resolve("Hola, soy Nora."),
  };
};

const failingStreamText = (calls, statusCode = 429) => () => {
  calls.push(true);
  throw Object.assign(new Error("gateway down"), { statusCode });
};

const geminiReply = (text = "Respuesta de Gemini.") => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text }], role: "model" }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
}), { status: 200, headers: { "content-type": "application/json" } });

const geminiErrorReply = (status = 503) => new Response(JSON.stringify({
  error: { code: status, message: "Service Unavailable", status: "UNAVAILABLE" },
}), { status, headers: { "content-type": "application/json" } });

const streamBody = (overrides = {}) => ({
  provider: "gateway",
  message: "¿Qué es el CFDI?",
  context: { section: "course", moduleId: "modulo-01" },
  ...overrides,
});

test("Kimi OK: Gemini no se llama", async () => {
  const sdkCalls = [];
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.1" }), response, {
    env: geminiEnv,
    fetchImpl: async () => { throw new Error("no se esperaba ninguna llamada fetch"); },
    streamTextImpl: fakeStreamText(sdkCalls),
  });
  assert.equal(sdkCalls.length, 1);
  assert.equal(sdkCalls[0].model, "moonshotai/kimi-k2");
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"text":"Hola, "/);
  assert.match(response.body, /event: done/);
});

test("Kimi falla con 429: Gemini responde por SSE con el mismo tope de 450 tokens", async () => {
  const sdkCalls = [];
  const geminiCalls = [];
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.2" }), response, {
    env: geminiEnv,
    fetchImpl: async (url, options) => { geminiCalls.push({ url, options }); return geminiReply(); },
    streamTextImpl: failingStreamText(sdkCalls, 429),
  });
  assert.equal(sdkCalls.length, 1);
  assert.equal(geminiCalls.length, 1);
  assert.equal(geminiCalls[0].url, GEMINI_URL);
  assert.equal(geminiCalls[0].options.headers["X-goog-api-key"], "gemini-key-test");
  assert.equal(geminiCalls[0].options.method, "POST");
  const geminiBody = JSON.parse(geminiCalls[0].options.body);
  assert.equal(geminiBody.generationConfig.maxOutputTokens, 450);
  assert.equal(geminiBody.contents[0].role, "user");
  assert.match(geminiBody.systemInstruction.parts[0].text, /Nora/);
  assert.match(geminiBody.contents.at(-1).parts[0].text, /¿Qué es el CFDI\?/);
  assert.equal(JSON.stringify(geminiBody).includes("gemini-key-test"), false);
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"text":"Respuesta de Gemini\."/);
  assert.match(response.body, /event: done/);
  assert.equal(response.body.includes("gemini-key-test"), false);
});

test("Kimi falla y Gemini falla: se devuelve el error del primario (el cliente cae al local)", async () => {
  const sdkCalls = [];
  const geminiCalls = [];
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.3" }), response, {
    env: geminiEnv,
    fetchImpl: async (url, options) => { geminiCalls.push(url); return geminiErrorReply(503); },
    streamTextImpl: failingStreamText(sdkCalls, 429),
  });
  assert.equal(sdkCalls.length, 1);
  assert.deepEqual(geminiCalls, [GEMINI_URL]);
  assert.equal(response.statusCode, 429);
  assert.match(response.body, /límite/);
  assert.equal(response.body.includes("gemini-key-test"), false);
});

test("Sin clave de gateway: Gemini atiende la petición", async () => {
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.4" }), response, {
    env: geminiOnlyEnv,
    fetchImpl: async () => geminiReply(),
    streamTextImpl: () => { throw new Error("el SDK no debe llamarse sin clave de gateway"); },
  });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"text":"Respuesta de Gemini\."/);
  assert.match(response.body, /event: done/);
});

test("Sin proveedor pedido y solo Gemini configurado: el respaldo es el predeterminado", async () => {
  const input = validateTutorInput(
    { message: "¿Qué es el CFDI?", context: { section: "course", moduleId: "modulo-01" } },
    geminiOnlyEnv,
  );
  assert.equal(input.provider, GEMINI_PROVIDER_ID);
  assert.equal(GEMINI_MODEL, "gemini-flash-latest");
  const response = new MockResponse();
  const { provider, ...bodyWithoutProvider } = streamBody();
  assert.equal(provider, "gateway");
  await handleTutorStream(request(bodyWithoutProvider, { ip: "127.0.10.5" }), response, {
    env: geminiOnlyEnv,
    fetchImpl: async () => geminiReply(),
  });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"text":"Respuesta de Gemini\."/);
});

test("Sin clave de Gemini: el fallo de Kimi se devuelve sin intentar el respaldo", async () => {
  const sdkCalls = [];
  const fetchCalls = [];
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.6" }), response, {
    env: gatewayOnlyEnv,
    fetchImpl: async (url) => { fetchCalls.push(url); return geminiReply(); },
    streamTextImpl: failingStreamText(sdkCalls, 429),
  });
  assert.equal(sdkCalls.length, 1);
  assert.deepEqual(fetchCalls, []);
  assert.equal(response.statusCode, 429);
  assert.match(response.body, /límite/);
});

test("Gemini no se puede pedir directamente", async () => {
  const response = new MockResponse();
  await handleTutorStream(request(streamBody({ provider: "gemini" }), { ip: "127.0.10.7" }), response, {
    env: geminiEnv,
    fetchImpl: async () => geminiReply(),
  });
  assert.equal(response.statusCode, 503);
  assert.match(response.body, /no está configurado/);
  assert.equal(response.body.includes("gemini-key-test"), false);
});

test("La configuración pública no lista a Gemini", async () => {
  const response = new MockResponse();
  await handleTutorConfig(request(undefined, { method: "GET", ip: "127.0.10.8" }), response, geminiEnv);
  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(response.body);
  assert.deepEqual(payload.providers.map(({ id }) => id), ["gateway"]);
  assert.equal(payload.defaultProvider, "gateway");
  assert.equal(response.body.includes("gemini-key-test"), false);
  assert.equal(response.body.includes("gemini"), false);
});

test("Kimi falla a mitad del stream: no se mezcla con Gemini", async () => {
  const geminiCalls = [];
  const response = new MockResponse();
  await handleTutorStream(request(streamBody(), { ip: "127.0.10.9" }), response, {
    env: geminiEnv,
    fetchImpl: async (url) => { geminiCalls.push(url); return geminiReply(); },
    streamTextImpl: () => ({
      textStream: (async function* () {
        yield "Hola, ";
        throw Object.assign(new Error("mid-stream"), { statusCode: 503 });
      })(),
      text: Promise.resolve("Hola, "),
    }),
  });
  assert.deepEqual(geminiCalls, []);
  assert.match(response.body, /"text":"Hola, "/);
  assert.match(response.body, /event: error/);
  assert.equal(response.body.includes("gemini-key-test"), false);
});
