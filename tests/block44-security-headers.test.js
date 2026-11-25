// Bloque 44: cabeceras de seguridad y límite de peticiones por IP.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import http from "node:http";
import path from "node:path";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS, applySecurityHeaders } from "../src/security/headers.js";
import { createRateLimiter, getClientIp, API_RATE_LIMITS } from "../src/security/rate-limit.js";
import { setCaptchaConfig, captchaMarkup } from "../src/auth/captcha.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// --- Unidad: cabeceras ---

test("la CSP no permite scripts inline y bloquea el enmarcado de la página", () => {
  const directives = new Map(
    CONTENT_SECURITY_POLICY.split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
  assert.ok(!directives.get("script-src").includes("'unsafe-inline'"), "script-src no debe permitir 'unsafe-inline'");
  assert.ok(!directives.get("script-src").includes("'unsafe-eval'"));
  assert.ok(directives.get("script-src").includes("'self'"));
  assert.ok(directives.get("script-src").includes("https://cdn.vercel-insights.com"));
  assert.ok(directives.get("script-src").includes("https://challenges.cloudflare.com"));
  assert.ok(directives.get("script-src").includes("https://js.hcaptcha.com"));
  assert.deepEqual(directives.get("frame-ancestors"), ["'none'"]);
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.deepEqual(directives.get("base-uri"), ["'self'"]);
  assert.deepEqual(directives.get("form-action"), ["'self'"]);
  assert.ok(directives.get("connect-src").some((origin) => origin === "https://*.supabase.co"));
  assert.ok(directives.get("connect-src").some((origin) => origin === "https://*.anam.ai"));
  assert.ok(directives.get("style-src").includes("https://fonts.googleapis.com"));
  assert.ok(directives.get("font-src").includes("https://fonts.gstatic.com"));
  // El video promocional del hero vive en Drive: media-src debe permitirlo
  // o el navegador bloquea el <video> y se queda en 0:00.
  assert.ok(directives.get("media-src").includes("'self'"));
  assert.ok(directives.get("media-src").includes("https://drive.usercontent.google.com"));
  // Los videos de apertura/cierre del aula se incrustan con un iframe
  // /preview de Drive (drivePreviewUrl en src/course-videos.js): frame-src
  // debe permitirlo o el navegador bloquea el iframe con
  // "This content is blocked".
  assert.ok(directives.get("frame-src").includes("https://drive.google.com"));
  assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
  assert.equal(SECURITY_HEADERS["X-Content-Type-Options"], "nosniff");
  // La sesión en vivo de Nora (Anam) necesita cámara y micrófono; el resto, no.
  assert.match(SECURITY_HEADERS["Permissions-Policy"], /camera=\(self\), microphone=\(self\)/);
  assert.match(SECURITY_HEADERS["Permissions-Policy"], /geolocation=\(\)/);
});

test("applySecurityHeaders fija todas las cabeceras sin borrar las existentes", () => {
  const stored = new Map([["X-Ya-Existente", "si"]]);
  const response = { setHeader: (name, value) => stored.set(name, value) };
  applySecurityHeaders(response);
  assert.equal(stored.get("X-Ya-Existente"), "si");
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(stored.get(name), value);
});

// --- Unidad: límite por IP (ventana deslizante) ---

test("el limitador permite N peticiones y bloquea la N+1 con Retry-After", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, limit: 3 });
  const request = { headers: {}, socket: { remoteAddress: "10.0.0.1" } };
  assert.deepEqual(limiter.check(request, 1_000), { allowed: true, retryAfterSeconds: 0 });
  assert.deepEqual(limiter.check(request, 2_000), { allowed: true, retryAfterSeconds: 0 });
  assert.deepEqual(limiter.check(request, 3_000), { allowed: true, retryAfterSeconds: 0 });
  const blocked = limiter.check(request, 4_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60);
});

test("el limitador aísla por IP y la ventana se renueva al expirar", () => {
  const limiter = createRateLimiter({ windowMs: 10_000, limit: 1 });
  const one = { headers: {}, socket: { remoteAddress: "10.0.0.1" } };
  const two = { headers: {}, socket: { remoteAddress: "10.0.0.2" } };
  assert.equal(limiter.check(one, 1_000).allowed, true);
  assert.equal(limiter.check(one, 2_000).allowed, false);
  assert.equal(limiter.check(two, 2_000).allowed, true);
  assert.equal(limiter.check(one, 11_001).allowed, true);
});

test("getClientIp usa la primera IP de X-Forwarded-For y si no, la del socket", () => {
  assert.equal(getClientIp({ headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" }, socket: {} }), "203.0.113.9");
  assert.equal(getClientIp({ headers: {}, socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");
  assert.equal(getClientIp({ headers: {} }), "unknown");
});

test("los límites configurados para las rutas sin límite previo son los documentados", () => {
  assert.deepEqual(API_RATE_LIMITS.tutorConfig, { windowMs: 600_000, limit: 120 });
  assert.deepEqual(API_RATE_LIMITS.cfdiConfig, { windowMs: 600_000, limit: 120 });
  assert.deepEqual(API_RATE_LIMITS.tools, { windowMs: 600_000, limit: 60 });
});

// --- Unidad: camino del captcha (listo para reactivar) ---

test("captchaMarkup solo muestra el widget cuando hay proveedor y sitekey", () => {
  setCaptchaConfig("turnstile", "0x4AAAAAAA-dummy-sitekey-0000000000");
  assert.match(captchaMarkup(), /data-captcha-widget/);
  assert.match(captchaMarkup(), /Cloudflare Turnstile/);
  setCaptchaConfig("", "");
  assert.equal(captchaMarkup(), "");
  setCaptchaConfig("turnstile", "corta");
  assert.equal(captchaMarkup(), "");
  setCaptchaConfig("", "");
});

// --- Integración: servidor local ---

let serverProcess;
let serverPort;
let serverOutput = "";
let captchaProcess;
let captchaPort;
let captchaOutput = "";

async function reservePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

function fetchPath(port, pathname, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.once("end", () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.once("error", reject);
    req.end();
  });
}

async function waitForServer(process, port, output) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (process.exitCode !== null) throw new Error(`El servidor de pruebas terminó (${process.exitCode}): ${output}`);
    try {
      if ((await fetchPath(port, "/analytics.js")).status === 200) return;
    } catch { /* aún no escucha */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`El servidor de pruebas no arrancó: ${output}`);
}

function spawnServer(port, env) {
  const child = spawn(process.execPath, [path.join(projectRoot, "server.js")], {
    cwd: projectRoot,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return child;
}

before(async () => {
  serverPort = await reservePort();
  serverProcess = spawnServer(serverPort, {});
  serverProcess.stdout.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  serverProcess.stderr.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  await waitForServer(serverProcess, serverPort, serverOutput);
  captchaPort = await reservePort();
  captchaProcess = spawnServer(captchaPort, {
    CAPTCHA_PROVIDER: "turnstile",
    TURNSTILE_SITEKEY: "0x4AAAAAAA-dummy-sitekey-0000000000",
  });
  captchaProcess.stdout.setEncoding("utf8").on("data", (chunk) => { captchaOutput += chunk; });
  captchaProcess.stderr.setEncoding("utf8").on("data", (chunk) => { captchaOutput += chunk; });
  await waitForServer(captchaProcess, captchaPort, captchaOutput);
});

after(async () => {
  for (const child of [serverProcess, captchaProcess]) {
    if (!child || child.exitCode !== null) continue;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    if (await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3_000, null))]) === null) child.kill("SIGKILL");
  }
});

function assertSecurityHeaders(headers) {
  assert.equal(headers["content-security-policy"], CONTENT_SECURITY_POLICY);
  assert.equal(headers["x-frame-options"], "DENY");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["permissions-policy"], SECURITY_HEADERS["Permissions-Policy"]);
}

test("la portada, los assets y el 404 llevan las cabeceras de seguridad", async () => {
  for (const pathname of ["/", "/analytics.js", "/brand/contaia-logo.png", "/no-existe"]) {
    const response = await fetchPath(serverPort, pathname);
    assertSecurityHeaders(response.headers);
  }
  const home = await fetchPath(serverPort, "/");
  assert.equal(home.status, 200);
  assert.match(home.body, /ContaIA/);
  const analytics = await fetchPath(serverPort, "/analytics.js");
  assert.equal(analytics.status, 200);
  assert.match(analytics.body, /window\.va/);
  assert.ok(!home.body.includes("window.va = window.va || function"), "el fragmento de Analytics ya no es inline");
  const missing = await fetchPath(serverPort, "/no-existe");
  assert.equal(missing.status, 404);
});

test("/api/cfdi/config lleva cabeceras y sin captcha devuelve el proveedor vacío", async () => {
  const response = await fetchPath(serverPort, "/api/cfdi/config");
  assert.equal(response.status, 200);
  assertSecurityHeaders(response.headers);
  const payload = JSON.parse(response.body);
  assert.equal(payload.captchaProvider, "");
  assert.equal(payload.captchaSitekey, "");
});

test("con CAPTCHA_PROVIDER el config devuelve Turnstile (listo para reactivar)", async () => {
  const response = await fetchPath(captchaPort, "/api/cfdi/config");
  assert.equal(response.status, 200);
  assertSecurityHeaders(response.headers);
  const payload = JSON.parse(response.body);
  assert.equal(payload.captchaProvider, "turnstile");
  assert.equal(payload.captchaSitekey, "0x4AAAAAAA-dummy-sitekey-0000000000");
});

test("/api/tools devuelve 429 con Retry-After al superar 60/10 min por IP", async () => {
  const headers = { "x-forwarded-for": "203.0.113.46" };
  let last;
  for (let index = 0; index < 61; index += 1) last = await fetchPath(serverPort, "/api/tools", { headers });
  assert.equal(last.status, 429);
  assert.match(last.body, /Demasiadas peticiones/);
  assert.ok(Number(last.headers["retry-after"]) >= 1, "el 429 lleva Retry-After");
  const withinLimit = await fetchPath(serverPort, "/api/tools", { headers: { "x-forwarded-for": "203.0.113.47" } });
  assert.equal(withinLimit.status, 401, "otra IP sigue pasando hasta su propio límite");
});

test("/api/cfdi/config devuelve 429 con Retry-After al superar 120/10 min por IP", async () => {
  const headers = { "x-forwarded-for": "203.0.113.44" };
  let last;
  for (let index = 0; index < 121; index += 1) last = await fetchPath(serverPort, "/api/cfdi/config", { headers });
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers["retry-after"]) >= 1);
});

test("/api/tutor/config devuelve 429 con Retry-After al superar 120/10 min por IP", async () => {
  const headers = { "x-forwarded-for": "203.0.113.45" };
  let last;
  for (let index = 0; index < 121; index += 1) last = await fetchPath(serverPort, "/api/tutor/config", { headers });
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers["retry-after"]) >= 1);
});

// --- vercel.json: las cabeceras de producción coinciden con el módulo ---

test("vercel.json publica las mismas cabeceras que el módulo de seguridad", () => {
  const vercel = JSON.parse(readFileSync(path.join(projectRoot, "vercel.json"), "utf8"));
  const entry = vercel.headers.find(({ source }) => source === "/(.*)");
  assert.ok(entry, "vercel.json debe tener cabeceras para /(.*)");
  const values = new Map(entry.headers.map(({ key, value }) => [key, value]));
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(values.get(name), value);
});
