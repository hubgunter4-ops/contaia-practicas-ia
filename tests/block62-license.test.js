// ContaIA · Bloque 62: licencias + almacén cifrado + firma de Windows.
//
// Cubre solo lo que corre en Node: derivación y hash de la llave,
// verificación de la firma de Stripe, los cuatro manejadores del
// servidor (validar, comprar, canjear, webhook) con Supabase y Stripe
// simulados, el almacén seguro AES-GCM con safeStorage simulado, el
// gestor de licencia de escritorio (gracia offline) y la resolución
// de la firma de Windows (en seco, sin certificado).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  LICENSE_KEY_RE,
  deriveLicenseKey,
  handleLicenseCheckout,
  handleLicenseRedeem,
  handleLicenseValidate,
  handleStripeWebhook,
  hashLicenseKey,
  isValidEmail,
  normalizeLicenseKey,
  verifyStripeSignature,
} from "../src/license/server.js";
import { API_RATE_LIMITS, resetSharedRateLimiters } from "../src/security/rate-limit.js";
import {
  isLicenseKeyFormat as rendererIsLicenseKeyFormat,
  isValidEmail as rendererIsValidEmail,
  licenseBridge,
  normalizeLicenseKey as rendererNormalizeLicenseKey,
  renderLicenseActivation,
} from "../src/app/license.js";
import { createSecureStore } from "../electron/secure-store.js";
import {
  LICENSE_OFFLINE_GRACE_MS,
  createLicenseManager,
  isLicenseKeyFormat as desktopIsLicenseKeyFormat,
  normalizeLicenseKey as desktopNormalizeLicenseKey,
} from "../electron/license.js";
import { resolveWindowsSigning, windowsSigningConfigFragment } from "../electron/signing.js";

const TEST_KEY_SECRET = "secreto-de-prueba-para-licencias";
const TEST_WEBHOOK_SECRET = "whsec_de_prueba";

function fakeResponse() {
  const res = {
    status: 0,
    headers: {},
    body: "",
    setHeader(name, value) { res.headers[name.toLowerCase()] = value; },
    writeHead(status, headers = {}) {
      res.status = status;
      for (const [name, value] of Object.entries(headers)) res.headers[name.toLowerCase()] = value;
    },
    end(body = "") { res.body = String(body); },
  };
  return res;
}

function jsonRequest({ method = "POST", body = {}, headers = {}, url = "/" } = {}) {
  return { method, url, headers, socket: {}, body };
}

function rawRequest({ method = "POST", raw = "", headers = {}, url = "/" } = {}) {
  return {
    method,
    url,
    headers,
    socket: {},
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(raw, "utf8");
    },
  };
}

function jsonBody(res) {
  return JSON.parse(res.body);
}

function testEnv(overrides = {}) {
  return {
    SUPABASE_URL: "https://proyecto.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-de-prueba",
    LICENSE_KEY_SECRET: TEST_KEY_SECRET,
    STRIPE_SECRET_KEY: "sk_test_de_prueba",
    STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    STRIPE_PRICE_ID: "price_de_prueba",
    ...overrides,
  };
}

// Cliente Supabase falso: encadena from/select/eq/maybeSingle y
// from/update/eq, y registra las llamadas para afirmar sobre ellas.
function fakeSupabase({ row = null, upsertError = null, updateError = null } = {}) {
  const calls = [];
  const client = {
    calls,
    from(table) {
      return {
        select() {
          return {
            eq(column, value) {
              calls.push({ op: "select", table, column, value });
              return { maybeSingle: async () => ({ data: row, error: null }) };
            },
          };
        },
        update(values) {
          calls.push({ op: "update", table, values });
          const chain = {
            eq(column, value) {
              calls.push({ op: "update-eq", table, column, value });
              return chain;
            },
            then(resolve, reject) {
              return Promise.resolve(updateError ? { error: updateError } : { error: null }).then(resolve, reject);
            },
          };
          return chain;
        },
        upsert(values, options) {
          calls.push({ op: "upsert", table, values, options });
          return Promise.resolve(upsertError ? { error: upsertError } : { error: null });
        },
      };
    },
  };
  return client;
}

function stripeSignature(rawBody, secret, timestamp) {
  const signed = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${signed}`;
}

test("la llave: formato, normalización y paridad renderer ↔ escritorio", () => {
  const cases = [
    ["CTIA-ABCD-EFGH-IJKL-MNOP", "CTIA-ABCD-EFGH-IJKL-MNOP"],
    ["ctia-abcd-efgh-ijkl-mnop", "CTIA-ABCD-EFGH-IJKL-MNOP"],
    ["CTIAABCDEFGHIJKLMNOP", "CTIA-ABCD-EFGH-IJKL-MNOP"],
    ["  ctia abcd efgh ijkl mnop  ", "CTIA-ABCD-EFGH-IJKL-MNOP"],
    ["CTIA-ABCD-EFGH-IJKL-MNO", ""],
    ["CTIA-ABCD-EFGH-IJKL-MNO1", ""],
    ["CTIA-ABCD-EFGH-IJKL-MN0P", ""],
    ["", ""],
    [null, ""],
    [42, ""],
  ];
  for (const [input, expected] of cases) {
    assert.equal(normalizeLicenseKey(input), expected, String(input));
    assert.equal(rendererNormalizeLicenseKey(input), expected, `renderer: ${String(input)}`);
    assert.equal(desktopNormalizeLicenseKey(input), expected, `escritorio: ${String(input)}`);
  }
  assert.equal(LICENSE_KEY_RE.test("CTIA-ABCD-EFGH-IJKL-MNOP"), true);
  assert.equal(LICENSE_KEY_RE.test("CTIA-ABCD-EFGH-IJKL-MN0P"), false);
  assert.equal(rendererIsLicenseKeyFormat("CTIA-ABCD-EFGH-IJKL-MNOP"), true);
  assert.equal(desktopIsLicenseKeyFormat("CTIA-ABCD-EFGH-IJKL-MNOP"), true);
  assert.equal(isValidEmail("usuario@contaia.site"), true);
  assert.equal(isValidEmail("no-es-correo"), false);
  assert.equal(rendererIsValidEmail("usuario@contaia.site"), true);
});

test("deriveLicenseKey: determinista, con formato y distinta por sesión y por secreto", () => {
  const keyA = deriveLicenseKey("cs_test_abc123", TEST_KEY_SECRET);
  assert.match(keyA, LICENSE_KEY_RE);
  assert.equal(deriveLicenseKey("cs_test_abc123", TEST_KEY_SECRET), keyA);
  assert.notEqual(deriveLicenseKey("cs_test_otra456", TEST_KEY_SECRET), keyA);
  assert.notEqual(deriveLicenseKey("cs_test_abc123", "otro-secreto"), keyA);
  assert.throws(() => deriveLicenseKey("cs_test_abc123", ""), /LICENSE_KEY_SECRET/);
  assert.throws(() => deriveLicenseKey("", TEST_KEY_SECRET), /sessionId/);
});

test("hashLicenseKey: SHA-256 en hex, estable", () => {
  const key = "CTIA-ABCD-EFGH-IJKL-MNOP";
  const expected = createHash("sha256").update(key, "utf8").digest("hex");
  assert.equal(hashLicenseKey(key), expected);
  assert.match(hashLicenseKey(key), /^[0-9a-f]{64}$/);
  assert.notEqual(hashLicenseKey("CTIA-AAAA-AAAA-AAAA-AAAA"), hashLicenseKey(key));
});

test("verifyStripeSignature: acepta la firma válida y rechaza lo demás", () => {
  const rawBody = JSON.stringify({ type: "checkout.session.completed", id: "evt_1" });
  const nowMs = 1780000000000;
  const timestamp = Math.floor(nowMs / 1000);
  const good = stripeSignature(rawBody, TEST_WEBHOOK_SECRET, timestamp);
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), good, TEST_WEBHOOK_SECRET, nowMs), true);
  // Varias firmas v1: basta con que una sea válida.
  const badFirst = `t=${timestamp},v1=${"0".repeat(64)},v1=${createHmac("sha256", TEST_WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest("hex")}`;
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), badFirst, TEST_WEBHOOK_SECRET, nowMs), true);
  // Cuerpo manipulado, secreto distinto, firma vieja y cabecera vacía.
  assert.equal(verifyStripeSignature(Buffer.from(rawBody + "x"), good, TEST_WEBHOOK_SECRET, nowMs), false);
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), good, "otro-secreto", nowMs), false);
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), stripeSignature(rawBody, TEST_WEBHOOK_SECRET, timestamp - 3600), TEST_WEBHOOK_SECRET, nowMs), false);
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), "", TEST_WEBHOOK_SECRET, nowMs), false);
  assert.equal(verifyStripeSignature(Buffer.from(rawBody), good, "", nowMs), false);
});

test("límites de velocidad: existen entradas para las rutas de licencia y webhook", () => {
  for (const route of ["licenseValidate", "licenseCheckout", "licenseRedeem", "stripeWebhook"]) {
    assert.ok(API_RATE_LIMITS[route], route);
    assert.equal(API_RATE_LIMITS[route].windowMs, 10 * 60 * 1000);
  }
  assert.equal(API_RATE_LIMITS.licenseCheckout.limit, 10);
  assert.equal(API_RATE_LIMITS.licenseValidate.limit, 30);
});

test("POST /api/license/validate: licencia activa, correo distinto y revocada", async () => {
  resetSharedRateLimiters();
  const env = testEnv();
  const key = deriveLicenseKey("cs_test_sesion1", TEST_KEY_SECRET);
  const client = fakeSupabase({ row: { id: "lic-1", email: "cliente@ejemplo.mx", status: "active" } });
  const createClientImpl = () => client;

  const ok = fakeResponse();
  await handleLicenseValidate(jsonRequest({ body: { email: "cliente@ejemplo.mx", key } }), ok, { env, createClientImpl, now: () => 1780000000000 });
  assert.equal(ok.status, 200);
  assert.equal(jsonBody(ok).valid, true);
  assert.equal(jsonBody(ok).plan, "desktop");
  assert.deepEqual(client.calls.filter((c) => c.op === "select")[0], {
    op: "select", table: "licenses", column: "key_hash", value: hashLicenseKey(key),
  });
  // La llave nunca se guarda ni se consulta en texto plano.
  assert.equal(JSON.stringify(client.calls).includes(key), false);

  const wrongEmail = fakeResponse();
  await handleLicenseValidate(jsonRequest({ body: { email: "otro@ejemplo.mx", key } }), wrongEmail, { env, createClientImpl });
  assert.equal(jsonBody(wrongEmail).valid, false);

  const revoked = fakeSupabase({ row: { id: "lic-1", email: "cliente@ejemplo.mx", status: "revoked" } });
  const revokedRes = fakeResponse();
  await handleLicenseValidate(jsonRequest({ body: { email: "cliente@ejemplo.mx", key } }), revokedRes, { env, createClientImpl: () => revoked });
  assert.equal(jsonBody(revokedRes).valid, false);
});

test("POST /api/license/validate: llave con mal formato y servidor sin configurar", async () => {
  resetSharedRateLimiters();
  let supabaseCalls = 0;
  const createClientImpl = () => { supabaseCalls += 1; return fakeSupabase(); };
  const badKey = fakeResponse();
  await handleLicenseValidate(jsonRequest({ body: { email: "cliente@ejemplo.mx", key: "no-es-una-llave" } }), badKey, { env: testEnv(), createClientImpl });
  assert.equal(jsonBody(badKey).valid, false);
  assert.equal(supabaseCalls, 0);

  const unconfigured = fakeResponse();
  await handleLicenseValidate(
    jsonRequest({ body: { email: "cliente@ejemplo.mx", key: deriveLicenseKey("cs_test_s1", TEST_KEY_SECRET) } }),
    unconfigured,
    { env: testEnv({ SUPABASE_SERVICE_ROLE_KEY: "" }), createClientImpl },
  );
  assert.equal(unconfigured.status, 503);
});

test("POST /api/license/checkout: crea la sesión de Stripe con los campos correctos", async () => {
  resetSharedRateLimiters();
  const seen = [];
  const fetchImpl = async (url, options) => {
    seen.push({ url, options });
    return { ok: true, json: async () => ({ url: "https://checkout.stripe.com/pay/cs_test_sesion1" }) };
  };
  const res = fakeResponse();
  await handleLicenseCheckout(jsonRequest({ body: { email: "Cliente@Ejemplo.mx" } }), res, { env: testEnv(), fetchImpl });
  assert.equal(res.status, 200);
  assert.equal(jsonBody(res).url, "https://checkout.stripe.com/pay/cs_test_sesion1");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(seen[0].options.method, "POST");
  const auth = seen[0].options.headers.Authorization;
  assert.equal(auth, `Basic ${Buffer.from("sk_test_de_prueba:").toString("base64")}`);
  const form = new URLSearchParams(seen[0].options.body);
  assert.equal(form.get("mode"), "subscription");
  assert.equal(form.get("line_items[0][price]"), "price_de_prueba");
  assert.equal(form.get("customer_email"), "cliente@ejemplo.mx");
  assert.equal(form.get("success_url"), "https://contaia.site/licencia-exito?session_id={CHECKOUT_SESSION_ID}");
  assert.equal(form.get("metadata[product]"), "contaia-desktop");
});

test("POST /api/license/checkout: sin configurar y con correo inválido", async () => {
  resetSharedRateLimiters();
  const unconfigured = fakeResponse();
  await handleLicenseCheckout(jsonRequest({ body: { email: "cliente@ejemplo.mx" } }), unconfigured, { env: testEnv({ STRIPE_SECRET_KEY: "" }), fetchImpl: async () => { throw new Error("no debe llamarse"); } });
  assert.equal(unconfigured.status, 503);

  const badEmail = fakeResponse();
  await handleLicenseCheckout(jsonRequest({ body: { email: "no-es-correo" } }), badEmail, { env: testEnv(), fetchImpl: async () => { throw new Error("no debe llamarse"); } });
  assert.equal(badEmail.status, 400);

  const stripeDown = fakeResponse();
  await handleLicenseCheckout(jsonRequest({ body: { email: "cliente@ejemplo.mx" } }), stripeDown, { env: testEnv(), fetchImpl: async () => { throw new Error("red caída"); } });
  assert.equal(stripeDown.status, 502);
});

test("GET /api/license/redeem: devuelve la llave derivada; pendiente y revocada son 409", async () => {
  resetSharedRateLimiters();
  const env = testEnv();
  const sessionId = "cs_test_sesion9";
  const client = fakeSupabase({ row: { email: "cliente@ejemplo.mx", status: "active" } });
  const res = fakeResponse();
  await handleLicenseRedeem(
    { method: "GET", url: `/api/license/redeem?session_id=${sessionId}`, headers: {}, socket: {} },
    res,
    { env, createClientImpl: () => client },
  );
  assert.equal(res.status, 200);
  assert.equal(jsonBody(res).key, deriveLicenseKey(sessionId, TEST_KEY_SECRET));
  assert.equal(jsonBody(res).email, "cliente@ejemplo.mx");

  const pending = fakeResponse();
  await handleLicenseRedeem(
    { method: "GET", url: `/api/license/redeem?session_id=${sessionId}`, headers: {}, socket: {} },
    pending,
    { env, createClientImpl: () => fakeSupabase({ row: null }) },
  );
  assert.equal(pending.status, 409);

  const revoked = fakeResponse();
  await handleLicenseRedeem(
    { method: "GET", url: `/api/license/redeem?session_id=${sessionId}`, headers: {}, socket: {} },
    revoked,
    { env, createClientImpl: () => fakeSupabase({ row: { email: "cliente@ejemplo.mx", status: "revoked" } }) },
  );
  assert.equal(revoked.status, 409);

  const badSession = fakeResponse();
  await handleLicenseRedeem(
    { method: "GET", url: "/api/license/redeem?session_id=no-es-sesion", headers: {}, socket: {} },
    badSession,
    { env, createClientImpl: () => client },
  );
  assert.equal(badSession.status, 400);
});

test("POST /api/stripe/webhook: firma inválida y sin configurar se rechazan", async () => {
  resetSharedRateLimiters();
  const rawBody = JSON.stringify({ type: "checkout.session.completed", data: { object: {} } });
  const badSignature = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: rawBody, headers: { "stripe-signature": "t=1,v1=00" } }),
    badSignature,
    { env: testEnv(), now: () => 1780000000000 },
  );
  assert.equal(badSignature.status, 400);

  const unconfigured = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: rawBody, headers: { "stripe-signature": stripeSignature(rawBody, TEST_WEBHOOK_SECRET, 1780000000) } }),
    unconfigured,
    { env: testEnv({ STRIPE_WEBHOOK_SECRET: "" }), now: () => 1780000000000 },
  );
  assert.equal(unconfigured.status, 503);
});

test("POST /api/stripe/webhook: pago exitoso crea la licencia con el hash, no con la llave", async () => {
  resetSharedRateLimiters();
  const sessionId = "cs_test_compra1";
  const event = {
    type: "checkout.session.completed",
    data: {
      object: {
        id: sessionId,
        customer: "cus_123",
        subscription: "sub_123",
        customer_email: "Cliente@Ejemplo.mx",
      },
    },
  };
  const rawBody = JSON.stringify(event);
  const nowMs = 1780000000000;
  const client = fakeSupabase();
  const res = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: rawBody, headers: { "stripe-signature": stripeSignature(rawBody, TEST_WEBHOOK_SECRET, Math.floor(nowMs / 1000)) } }),
    res,
    { env: testEnv(), createClientImpl: () => client, now: () => nowMs },
  );
  assert.equal(res.status, 200);
  assert.equal(jsonBody(res).received, true);
  const upsert = client.calls.find((c) => c.op === "upsert");
  assert.ok(upsert);
  assert.equal(upsert.values.email, "cliente@ejemplo.mx");
  assert.equal(upsert.values.status, "active");
  assert.equal(upsert.values.plan, "desktop");
  assert.equal(upsert.values.stripe_session_id, sessionId);
  assert.equal(upsert.values.stripe_customer_id, "cus_123");
  assert.equal(upsert.values.stripe_subscription_id, "sub_123");
  assert.equal(upsert.values.key_hash, hashLicenseKey(deriveLicenseKey(sessionId, TEST_KEY_SECRET)));
  // El texto plano de la llave nunca llega a Supabase.
  assert.equal(JSON.stringify(client.calls).includes(deriveLicenseKey(sessionId, TEST_KEY_SECRET)), false);
});

test("POST /api/stripe/webhook: cancelación y reembolso revocan; evento desconocido se ignora", async () => {
  resetSharedRateLimiters();
  const nowMs = 1780000000000;
  const sign = (event) => {
    const rawBody = JSON.stringify(event);
    return { rawBody, signature: stripeSignature(rawBody, TEST_WEBHOOK_SECRET, Math.floor(nowMs / 1000)) };
  };
  const client = fakeSupabase();
  const deleted = sign({ type: "customer.subscription.deleted", data: { object: { id: "sub_999" } } });
  const resDeleted = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: deleted.rawBody, headers: { "stripe-signature": deleted.signature } }),
    resDeleted,
    { env: testEnv(), createClientImpl: () => client, now: () => nowMs },
  );
  assert.equal(resDeleted.status, 200);
  const revokeSub = client.calls.find((c) => c.op === "update-eq" && c.column === "stripe_subscription_id");
  assert.equal(revokeSub?.value, "sub_999");

  const refunded = sign({ type: "charge.refunded", data: { object: { id: "ch_999", customer: "cus_999" } } });
  const resRefunded = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: refunded.rawBody, headers: { "stripe-signature": refunded.signature } }),
    resRefunded,
    { env: testEnv(), createClientImpl: () => client, now: () => nowMs },
  );
  assert.equal(resRefunded.status, 200);
  const revokeCustomer = client.calls.find((c) => c.op === "update-eq" && c.column === "stripe_customer_id");
  assert.equal(revokeCustomer?.value, "cus_999");

  const unknown = sign({ type: "invoice.paid", data: { object: { id: "in_1" } } });
  const before = client.calls.length;
  const resUnknown = fakeResponse();
  await handleStripeWebhook(
    rawRequest({ raw: unknown.rawBody, headers: { "stripe-signature": unknown.signature } }),
    resUnknown,
    { env: testEnv(), createClientImpl: () => client, now: () => nowMs },
  );
  assert.equal(resUnknown.status, 200);
  assert.equal(client.calls.length, before);
});

const fakeSafeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`ENC:${plain}`, "utf8"),
  decryptString: (buffer) => Buffer.from(buffer).toString("utf8").replace(/^ENC:/, ""),
};

test("almacén seguro: cifra en reposo, redondea y no guarda texto plano", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "contaia-secure-store-"));
  const store = createSecureStore({ safeStorage: fakeSafeStorage, dir });
  assert.equal(store.isAvailable(), true);
  assert.equal(store.set("license", { email: "a@b.mx", key: "CTIA-SECRETA" }), true);
  assert.deepEqual(store.get("license").value, { email: "a@b.mx", key: "CTIA-SECRETA" });
  const dataFile = readFileSync(path.join(dir, "secure-store.json"), "utf8");
  assert.equal(dataFile.includes("CTIA-SECRETA"), false);
  assert.equal(dataFile.includes("a@b.mx"), false);
  const keyFile = readFileSync(path.join(dir, "secure-store.key"));
  assert.equal(keyFile.toString("utf8").includes("ENC:"), true);
  assert.equal(store.remove("license"), true);
  assert.equal(store.get("license").value, undefined);
});

test("almacén seguro: sin safeStorage no guarda nada; datos corruptos se tratan como vacíos", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "contaia-secure-store-"));
  const unavailable = createSecureStore({
    safeStorage: { isEncryptionAvailable: () => false, encryptString: () => Buffer.alloc(0), decryptString: () => "" },
    dir,
  });
  assert.equal(unavailable.isAvailable(), false);
  assert.equal(unavailable.set("license", { key: "x" }), false);
  assert.equal(unavailable.get("license").ok, false);

  const dir2 = mkdtempSync(path.join(tmpdir(), "contaia-secure-store-"));
  const store = createSecureStore({ safeStorage: fakeSafeStorage, dir: dir2 });
  assert.equal(store.set("license", { key: "CTIA-AAAA-BBBB-CCCC-DDDD" }), true);
  // Corrompe el archivo de datos: la lectura vuelve vacía, sin lanzar.
  writeFileSync(path.join(dir2, "secure-store.json"), "{no-json", "utf8");
  assert.equal(store.get("license").value, undefined);
});

function memoryStore(initial = {}) {
  let data = { ...initial };
  let available = true;
  return {
    store: {
      isAvailable: () => available,
      get: (name) => ({ ok: available, value: data[name] }),
      set: (name, value) => { if (!available) return false; data[name] = value; return true; },
      remove: (name) => { delete data[name]; return true; },
    },
    setAvailable(value) { available = value; },
    read: () => data,
  };
}

function validateFetch(valid = true) {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ valid, plan: "desktop" }) };
  };
  return { fetchImpl, calls: () => calls };
}

test("gestor de licencia: activa, usa la gracia sin red y revalida al caducar", async () => {
  const now0 = 1780000000000;
  let now = now0;
  const { store, read } = memoryStore();
  const { fetchImpl, calls } = validateFetch(true);
  const manager = createLicenseManager({ store, fetchImpl, apiBase: "https://contaia.site", now: () => now });
  const key = "CTIA-ABCD-EFGH-IJKL-MNOP";

  assert.deepEqual(await manager.getStatus(), { state: "inactive", email: "" });
  const activated = await manager.activate("cliente@ejemplo.mx", "ctia abcd efgh ijkl mnop");
  assert.equal(activated.ok, true);
  assert.equal(read().license.key, key);
  assert.equal(read().license.validatedAt, now0);
  assert.equal(calls(), 1);

  // Dentro de la gracia: activo sin tocar la red.
  now = now0 + 3 * 24 * 60 * 60 * 1000;
  const cached = await manager.getStatus();
  assert.equal(cached.state, "active");
  assert.equal(cached.offline, true);
  assert.equal(calls(), 1);

  // Gracia caducada: revalida en línea con la llave guardada.
  now = now0 + LICENSE_OFFLINE_GRACE_MS + 1000;
  const renewed = await manager.getStatus();
  assert.equal(renewed.state, "active");
  assert.equal(renewed.offline, false);
  assert.equal(calls(), 2);
  assert.equal(read().license.validatedAt, now);
});

test("gestor de licencia: sin red tras caducar queda expirada; llave inválida no se guarda", async () => {
  const now0 = 1780000000000;
  let now = now0;
  const { store, read } = memoryStore({
    license: { email: "cliente@ejemplo.mx", key: "CTIA-ABCD-EFGH-IJKL-MNOP", plan: "desktop", validatedAt: now0 },
  });
  const failingFetch = async () => { throw new Error("sin red"); };
  const manager = createLicenseManager({ store, fetchImpl: failingFetch, apiBase: "https://contaia.site", now: () => now });
  now = now0 + LICENSE_OFFLINE_GRACE_MS + 1000;
  const expired = await manager.getStatus();
  assert.equal(expired.state, "expired");
  assert.equal(expired.email, "cliente@ejemplo.mx");

  const bad = await manager.activate("cliente@ejemplo.mx", "no-es-una-llave");
  assert.equal(bad.ok, false);
  assert.equal(read().license.key, "CTIA-ABCD-EFGH-IJKL-MNOP");

  const { fetchImpl } = validateFetch(false);
  const denied = createLicenseManager({ store, fetchImpl, apiBase: "https://contaia.site", now: () => now0 });
  const rejected = await denied.activate("otro@ejemplo.mx", "CTIA-ABCD-EFGH-IJKL-MNOP");
  assert.equal(rejected.ok, false);

  const deactivated = await manager.deactivate();
  assert.equal(deactivated.ok, true);
  assert.equal(read().license, undefined);
});

test("gestor de licencia: sin cifrado local no activa y el estado es unavailable", async () => {
  const { store, setAvailable } = memoryStore();
  setAvailable(false);
  const { fetchImpl } = validateFetch(true);
  const manager = createLicenseManager({ store, fetchImpl, apiBase: "https://contaia.site", now: () => 1780000000000 });
  assert.equal((await manager.getStatus()).state, "unavailable");
  const result = await manager.activate("cliente@ejemplo.mx", "CTIA-ABCD-EFGH-IJKL-MNOP");
  assert.equal(result.ok, false);
});

test("firma de Windows: sin nada, por archivo, por Azure y fragmento de config", () => {
  assert.deepEqual(resolveWindowsSigning({}), { mode: "none", reason: "Sin certificado configurado: el instalador de Windows se construye sin firmar." });
  assert.equal(windowsSigningConfigFragment({ mode: "none" }), null);
  assert.equal(windowsSigningConfigFragment({ mode: "file" }), null);

  const file = resolveWindowsSigning(
    { WIN_CSC_LINK: "C:\\certs\\contaia.pfx", CSC_KEY_PASSWORD: "secreto" },
    { exists: (p) => p === "C:\\certs\\contaia.pfx" },
  );
  assert.equal(file.mode, "file");
  assert.equal(file.hasPassword, true);

  assert.equal(resolveWindowsSigning(
    { WIN_CSC_LINK: "C:\\certs\\contaia.pfx" },
    { exists: () => true },
  ).mode, "none");
  assert.equal(resolveWindowsSigning(
    { WIN_CSC_LINK: "C:\\certs\\falta.pfx", CSC_KEY_PASSWORD: "secreto" },
    { exists: () => false },
  ).mode, "none");

  const azureEnv = {
    AZURE_TRUSTED_SIGNING_ENDPOINT: "https://eus.codesigning.azure.net",
    AZURE_TRUSTED_SIGNING_ACCOUNT: "contaia-signing",
    AZURE_TRUSTED_SIGNING_PROFILE: "contaia-desktop",
    AZURE_TENANT_ID: "tenant",
    AZURE_CLIENT_ID: "client",
    AZURE_CLIENT_SECRET: "secret",
  };
  const azure = resolveWindowsSigning(azureEnv, { exists: () => false });
  assert.equal(azure.mode, "azure");
  assert.equal(azure.codeSigningAccountName, "contaia-signing");
  assert.deepEqual(windowsSigningConfigFragment(azure), {
    win: {
      azureSignOptions: {
        endpoint: "https://eus.codesigning.azure.net",
        codeSigningAccountName: "contaia-signing",
        certificateProfileName: "contaia-desktop",
        publisherName: "ContaIA",
        fileDigest: "SHA256",
        timestampDigest: "SHA256",
      },
    },
  });
  // Azure incompleto: ninguno, con motivo.
  assert.equal(resolveWindowsSigning({ AZURE_TRUSTED_SIGNING_ENDPOINT: "https://x" }).mode, "none");
  // Con ambos configurados, gana Azure (sin archivo .pfx que gestionar).
  assert.equal(resolveWindowsSigning({ ...azureEnv, WIN_CSC_LINK: "C:\\c.pfx", CSC_KEY_PASSWORD: "s" }, { exists: () => true }).mode, "azure");
});

test("pantalla de activación: formulario, compra y enlace web; puente ausente en la web", () => {
  const html = renderLicenseActivation({ status: "inactive", email: "cliente@ejemplo.mx" });
  assert.match(html, /data-license-form/);
  assert.match(html, /CTIA-XXXX-XXXX-XXXX-XXXX/);
  assert.match(html, /data-license-buy/);
  assert.match(html, /Usar la versión web gratuita/);
  assert.match(html, /cliente@ejemplo\.mx/);
  assert.match(html, /7 días/);

  const checking = renderLicenseActivation({ status: "checking" });
  assert.match(checking, /Comprobando tu licencia/);
  assert.doesNotMatch(checking, /data-license-form/);

  const expired = renderLicenseActivation({ status: "expired", email: "cliente@ejemplo.mx" });
  assert.match(expired, /revalidarse/);

  assert.equal(licenseBridge({}), null);
  assert.equal(licenseBridge({ CONTAIA_DESKTOP: { isDesktop: true } }), null);
  const bridge = { getStatus: async () => ({}), activate: async () => ({}) };
  assert.equal(licenseBridge({ CONTAIA_DESKTOP: { license: bridge } }), bridge);
});
