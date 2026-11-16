import test from "node:test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import http from "node:http";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { handleHealth, buildHealthStatus, readAssetVersion } from "../src/health/server.js";
import { logApiRequest, newRequestId } from "../src/observability/request-log.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetVersion = readFileSync(path.join(projectRoot, "ASSET_VERSION"), "utf8").trim();

class ResponseMock {
  constructor() { this.headers = {}; this.statusCode = 0; this.body = ""; }
  setHeader(name, value) { this.headers[name] = value; }
  writeHead(status, headers = {}) { this.statusCode = status; Object.assign(this.headers, headers); }
  end(body = "") { this.body = body; }
}

const req = (method = "GET") => ({
  method,
  url: "/api/health",
  headers: { host: "localhost:3000" },
  socket: { remoteAddress: "127.0.0.1" },
});

async function callHealth(method = "GET", options = {}) {
  const response = new ResponseMock();
  await handleHealth(req(method), response, options);
  return { response, payload: JSON.parse(response.body) };
}

test("Bloque 52: GET /api/health responde 200 con status, versión, timestamp, uptime y checks", async () => {
  resetSharedRateLimiters();
  const { response, payload } = await callHealth();
  assert.equal(response.statusCode, 200);
  assert.equal(payload.status, "ok");
  assert.equal(payload.version, assetVersion);
  assert.match(payload.version, /^\d+$/);
  assert.ok(!Number.isNaN(Date.parse(payload.timestamp)), "timestamp debe ser ISO válido");
  assert.equal(typeof payload.uptimeSeconds, "number");
  assert.ok(payload.uptimeSeconds >= 0);
  assert.deepEqual(payload.checks, { server: { ok: true }, version: { ok: true } });
  assert.equal(response.headers["Content-Type"], "application/json; charset=utf-8");
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.headers["Access-Control-Allow-Origin"], "*");
  assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
});

test("Bloque 52: /api/health no expone secretos ni PII", async () => {
  resetSharedRateLimiters();
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secreto-de-prueba";
  process.env.AI_GATEWAY_API_KEY = "gateway-secreto-de-prueba";
  process.env.TURNSTILE_SECRET = "turnstile-secreto-de-prueba";
  try {
    const { response, payload } = await callHealth();
    assert.equal(response.statusCode, 200);
    for (const secret of ["service-role-secreto-de-prueba", "gateway-secreto-de-prueba", "turnstile-secreto-de-prueba"]) {
      assert.equal(response.body.includes(secret), false, `el cuerpo expone ${secret}`);
    }
    for (const key of Object.keys(payload)) {
      assert.doesNotMatch(key, /secret|token|password|key|auth|rfc|uuid|xml/i, `campo sospechoso: ${key}`);
    }
    assert.equal("checks" in payload, true);
  } finally {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.TURNSTILE_SECRET;
  }
});

test("Bloque 52: /api/health rechaza métodos distintos de GET", async () => {
  resetSharedRateLimiters();
  const { response, payload } = await callHealth("POST");
  assert.equal(response.statusCode, 405);
  assert.equal(payload.error, "Método no permitido.");
});

test("Bloque 52: sin versión disponible el estado es degraded, nunca 500", async () => {
  resetSharedRateLimiters();
  const throwing = await callHealth("GET", { readVersion: () => { throw new Error("sin archivo"); } });
  assert.equal(throwing.response.statusCode, 200);
  assert.equal(throwing.payload.status, "degraded");
  assert.equal(throwing.payload.version, "unknown");
  assert.equal(throwing.payload.checks.version.ok, false);

  const invalid = await callHealth("GET", { readVersion: () => "nope" });
  assert.equal(invalid.payload.status, "degraded");
  assert.equal(invalid.payload.checks.version.ok, false);
});

test("Bloque 52: buildHealthStatus marca degraded con uptime inválido", () => {
  const degraded = buildHealthStatus({ version: "52", uptimeSeconds: -1 });
  assert.equal(degraded.status, "degraded");
  assert.equal(degraded.checks.server.ok, false);
  assert.equal(degraded.uptimeSeconds, 0);
  const ok = buildHealthStatus({ version: "52", uptimeSeconds: 12.7, timestamp: "2026-11-12T00:00:00.000Z" });
  assert.equal(ok.status, "ok");
  assert.equal(ok.uptimeSeconds, 12);
});

test("Bloque 52: el límite es 120/10 min por IP como las otras configuraciones públicas", async () => {
  resetSharedRateLimiters();
  let last;
  for (let i = 0; i < 120; i += 1) {
    last = await callHealth();
    assert.equal(last.response.statusCode, 200, `petición ${i + 1} debería pasar`);
  }
  const blocked = await callHealth();
  assert.equal(blocked.response.statusCode, 429);
  assert.ok(Number(blocked.response.headers["Retry-After"]) >= 1);
  resetSharedRateLimiters();
});

test("Bloque 52: el log estructurado es una línea JSON sin IP ni secretos", () => {
  const lines = [];
  const sink = { write: (text) => { lines.push(text); } };
  const line = logApiRequest(
    { method: "GET", path: "/api/health", status: 200, durationMs: 3.6, requestId: "req-de-prueba" },
    sink,
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0], `${line}\n`);
  const parsed = JSON.parse(line);
  assert.equal(parsed.level, "info");
  assert.equal(parsed.method, "GET");
  assert.equal(parsed.path, "/api/health");
  assert.equal(parsed.status, 200);
  assert.equal(parsed.durationMs, 4);
  assert.equal(parsed.requestId, "req-de-prueba");
  assert.ok(!Number.isNaN(Date.parse(parsed.timestamp)));
  assert.equal("ip" in parsed, false);
  assert.equal("token" in parsed, false);
  const idA = newRequestId();
  const idB = newRequestId();
  assert.match(idA, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.notEqual(idA, idB);
});

test("Bloque 52: readAssetVersion lee la única fuente ASSET_VERSION", () => {
  assert.equal(readAssetVersion(), assetVersion);
});

// Integración: el servidor real deja la línea JSON por petición API.
let serverProcess;
let serverPort;
let serverOutput = "";

async function reservePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())));
  return port;
}

function httpGet(pathname) {
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: "127.0.0.1", port: serverPort, path: pathname, method: "GET" }, (response) => {
      let body = "";
      response.on("data", (chunk) => { body += chunk; });
      response.once("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    request.once("error", reject);
    request.end();
  });
}

async function waitForServer() {
  const deadline = Date.now() + 10_000;
  let lastError;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`El servidor de pruebas terminó (${serverProcess.exitCode}): ${serverOutput}`);
    }
    try {
      if ((await httpGet("/api/health")).status === 200) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`El servidor de pruebas no arrancó: ${lastError || serverOutput}`);
}

// La respuesta HTTP puede llegar antes que la línea de log por el pipe
// de stdout: se sondea la salida hasta que aparece la entrada buscada.
function jsonLogLines(fromOffset) {
  return serverOutput
    .slice(fromOffset)
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line));
}

async function waitForLogEntry(fromOffset, predicate) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const entry = jsonLogLines(fromOffset).find(predicate);
    if (entry) return entry;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return null;
}

before(async () => {
  resetSharedRateLimiters();
  serverPort = await reservePort();
  serverProcess = spawn(process.execPath, [path.join(projectRoot, "server.js")], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(serverPort) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  serverProcess.stdout.on("data", (chunk) => { serverOutput += chunk; });
  serverProcess.stderr.on("data", (chunk) => { serverOutput += chunk; });
  await waitForServer();
});

after(() => {
  if (serverProcess && serverProcess.exitCode === null) serverProcess.kill();
});

test("Bloque 52: el servidor real responde /api/health y registra la petición en JSON", async () => {
  const before = serverOutput.length;
  const { status, headers, body } = await httpGet("/api/health");
  assert.equal(status, 200);
  const payload = JSON.parse(body);
  assert.equal(payload.status, "ok");
  assert.equal(payload.version, assetVersion);
  assert.ok(headers["x-request-id"], "debe viajar X-Request-Id");
  assert.match(headers["x-request-id"], /^[0-9a-f-]{36}$/);

  const entry = await waitForLogEntry(before, (line) => line.path === "/api/health" && line.requestId === headers["x-request-id"]);
  assert.ok(entry, "falta la línea de log de /api/health");
  assert.equal(entry.method, "GET");
  assert.equal(entry.status, 200);
  assert.equal(typeof entry.durationMs, "number");
  assert.equal(serverOutput.includes("127.0.0.1"), false, "el log no debe registrar IPs");
});

test("Bloque 52: una ruta /api/* desconocida también queda registrada con su 404", async () => {
  const before = serverOutput.length;
  const { status } = await httpGet("/api/no-existe");
  assert.equal(status, 404);
  const entry = await waitForLogEntry(before, (line) => line.path === "/api/no-existe");
  assert.ok(entry, "falta la línea de log del 404");
  assert.equal(entry.status, 404);
});
