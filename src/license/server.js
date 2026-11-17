// Bloque 62: licencias del software de escritorio (Fase 6).
//
// Flujo de punta a punta:
// 1. Compra: POST /api/license/checkout { email } crea una sesión de
//    Stripe Checkout (suscripción) y devuelve su URL; el usuario paga
//    en la página alojada de Stripe.
// 2. Emisión: el webhook POST /api/stripe/webhook verifica la firma de
//    Stripe con el cuerpo crudo, y al pago exitoso crea la fila en
//    public.licenses. La llave se deriva de forma determinista del id
//    de la sesión + LICENSE_KEY_SECRET (solo del servidor): en la base
//    de datos solo vive su hash SHA-256, nunca el texto plano.
// 3. Entrega: la página de éxito (/licencia-exito) llama a
//    GET /api/license/redeem?session_id=... y muestra la llave; el
//    envío por correo queda pendiente (no hay remitente cableado en el
//    repo; ver BLOCK62.md).
// 4. Activación: la app de escritorio pide correo + llave y valida con
//    POST /api/license/validate; la llave se guarda cifrada en local
//    (Electron safeStorage) y la validación se cachea con gracia
//    offline de 7 días (electron/license.js).
// 5. Revocación: al cancelar la suscripción o al reembolsar el cargo,
//    el webhook marca la licencia como revocada.
//
// Seguridad: la validación usa la service_role del servidor (ocurre
// antes de iniciar sesión, así que la RLS por usuario no aplica);
// la llave nunca se registra en logs ni se devuelve salvo en el canje
// (que exige conocer el id de sesión de Stripe); la validación no
// distingue entre correo y llave incorrectos (siempre 200
// { valid: false }); los endpoints llevan límite por IP (Bloque 44).

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";

export const LICENSE_PLAN = "desktop";
export const LICENSE_KEY_PREFIX = "CTIA";
// 16 caracteres base32 (80 bits) en 4 grupos de 4: CTIA-XXXX-XXXX-XXXX-XXXX.
export const LICENSE_KEY_RE = /^CTIA-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/;
export const LICENSE_KEY_SECRET_ENV = "LICENSE_KEY_SECRET";
export const STRIPE_SECRET_ENV = "STRIPE_SECRET_KEY";
export const STRIPE_WEBHOOK_SECRET_ENV = "STRIPE_WEBHOOK_SECRET";
export const STRIPE_PRICE_ENV = "STRIPE_PRICE_ID";
export const SITE_URL_ENV = "CONTAIA_SITE_URL";
export const DEFAULT_SITE_URL = "https://contaia.site";

const MAX_BODY_BYTES = 16 * 1024;
const MAX_WEBHOOK_BYTES = 1024 * 1024;
const STRIPE_SIGNATURE_TOLERANCE_SECONDS = 300;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(value >>> bits) & 31];
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// Normaliza lo que teclea el usuario (con o sin prefijo, con guiones
// o espacios, en minúsculas) a la forma canónica con guiones, o ""
// si no tiene la forma de una llave.
export function normalizeLicenseKey(input) {
  if (typeof input !== "string") return "";
  const alnum = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = alnum.startsWith(LICENSE_KEY_PREFIX) ? alnum.slice(LICENSE_KEY_PREFIX.length) : alnum;
  if (body.length !== 16 || !/^[A-Z2-7]{16}$/.test(body)) return "";
  return `${LICENSE_KEY_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
}

export function isLicenseKeyFormat(key) {
  return typeof key === "string" && LICENSE_KEY_RE.test(key);
}

// Deriva la llave de una sesión de Stripe: determinista, así que el
// canje puede volver a calcularla sin guardar el texto plano. El
// secreto nunca sale del servidor; sin él, la llave no se puede
// reconstruir a partir del id de sesión.
export function deriveLicenseKey(sessionId, secret) {
  if (typeof sessionId !== "string" || !sessionId) throw new Error("sessionId inválido.");
  if (typeof secret !== "string" || !secret) throw new Error("Falta LICENSE_KEY_SECRET.");
  const digest = createHmac("sha256", secret).update(`contaia-license-v1:${sessionId}`).digest();
  const body = base32Encode(digest.subarray(0, 10));
  return `${LICENSE_KEY_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
}

// Lo único que se guarda de la llave: su hash SHA-256 en hex.
export function hashLicenseKey(normalizedKey) {
  return createHash("sha256").update(normalizedKey, "utf8").digest("hex");
}

export function isValidEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) return request.body;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      const error = new Error("El cuerpo de la solicitud supera el tamaño permitido.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch {
    const error = new Error("El cuerpo de la solicitud no contiene JSON válido.");
    error.status = 400;
    throw error;
  }
}

async function readRawBody(request, maxBytes = MAX_WEBHOOK_BYTES) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      const error = new Error("El cuerpo de la solicitud supera el tamaño permitido.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function originAllowed(request, env) {
  const origin = request.headers?.origin;
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  const protocol = request.headers["x-forwarded-proto"]?.split(",")[0]?.trim() || (request.socket?.encrypted ? "https" : "http");
  const sameOrigin = origin === `${protocol}://${request.headers.host}`;
  const allowed = String(env.TUTOR_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).includes(origin);
  return sameOrigin || allowed || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
}

function corsPreflight(request, response, methods) {
  if (request.method !== "OPTIONS") return false;
  response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": methods, "Access-Control-Allow-Headers": "Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
  response.end();
  return true;
}

function getServiceClient(env, createClientImpl = createClient) {
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return null;
  try {
    return createClientImpl(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch {
    return null;
  }
}

function siteUrl(env) {
  const configured = String(env[SITE_URL_ENV] || "").trim().replace(/\/+$/, "");
  if (!configured) return DEFAULT_SITE_URL;
  try {
    const url = new URL(configured);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return DEFAULT_SITE_URL;
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

// Verifica la firma de Stripe (esquema v1): HMAC-SHA256 del secreto
// sobre "<timestamp>.<cuerpo crudo>", con tolerancia de 5 minutos y
// comparación en tiempo constante. Devuelve true solo si alguna de
// las firmas v1 de la cabecera coincide.
export function verifyStripeSignature(rawBody, signatureHeader, secret, nowMs = Date.now()) {
  if (!Buffer.isBuffer(rawBody) || typeof signatureHeader !== "string" || typeof secret !== "string" || !secret) return false;
  // La cabecera puede traer varias firmas v1 (t=...,v1=...,v1=...):
  // hay que probarlas todas, no solo la última.
  let timestamp = NaN;
  const signatures = [];
  for (const item of signatureHeader.split(",")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    const name = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (name === "t") timestamp = Number(value);
    else if (name === "v1" && value) signatures.push(value);
  }
  if (!Number.isSafeInteger(timestamp) || !signatures.length) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - timestamp) > STRIPE_SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody.toString("utf8")}`, "utf8").digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  return signatures.some((candidate) => {
    const candidateBuffer = Buffer.from(candidate, "utf8");
    return candidateBuffer.length === expectedBuffer.length && timingSafeEqual(candidateBuffer, expectedBuffer);
  });
}

// POST /api/license/validate { email, key } → { valid: true, plan,
// email } o { valid: false }. Nunca distingue entre correo y llave
// incorrectos, y nunca revela si existe una licencia con esa llave.
export async function handleLicenseValidate(request, response, { env = process.env, createClientImpl = createClient, now = Date.now } = {}) {
  applySecurityHeaders(response);
  const limit = rateLimiterFor("licenseValidate").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas validaciones de licencia desde esta conexión; espera unos minutos y vuelve a intentar." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (corsPreflight(request, response, "POST, OPTIONS")) return;
  if (request.method !== "POST") return sendJson(response, 405, { error: "Método no permitido." });
  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message });
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const key = normalizeLicenseKey(body?.key);
  if (!isValidEmail(email) || !key) return sendJson(response, 200, { valid: false });
  const client = getServiceClient(env, createClientImpl);
  if (!client) return sendJson(response, 503, { error: "La validación de licencias no está configurada en el servidor." });
  let row;
  try {
    const { data, error } = await client.from("licenses").select("id,email,status").eq("key_hash", hashLicenseKey(key)).maybeSingle();
    if (error) throw error;
    row = data;
  } catch {
    return sendJson(response, 502, { error: "No se pudo validar la licencia; inténtalo de nuevo." });
  }
  if (!row || row.status !== "active" || String(row.email || "").toLowerCase() !== email) {
    return sendJson(response, 200, { valid: false });
  }
  try {
    await client.from("licenses").update({ last_validated_at: new Date(now()).toISOString() }).eq("id", row.id);
  } catch { /* La validación ya pasó; el sello de tiempo es informativo. */ }
  return sendJson(response, 200, { valid: true, plan: LICENSE_PLAN, email: row.email });
}

// POST /api/license/checkout { email } → { url } (sesión de Stripe
// Checkout, suscripción). Sin STRIPE_SECRET_KEY o STRIPE_PRICE_ID
// responde 503 honesto: la compra no está configurada.
export async function handleLicenseCheckout(request, response, { env = process.env, fetchImpl = fetch } = {}) {
  applySecurityHeaders(response);
  const limit = rateLimiterFor("licenseCheckout").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas solicitudes de compra desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (corsPreflight(request, response, "POST, OPTIONS")) return;
  if (request.method !== "POST") return sendJson(response, 405, { error: "Método no permitido." });
  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message });
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email)) return sendJson(response, 400, { error: "Escribe un correo válido para comprar la licencia." });
  const secret = String(env[STRIPE_SECRET_ENV] || "").trim();
  const priceId = String(env[STRIPE_PRICE_ENV] || "").trim();
  if (!secret || !priceId) {
    return sendJson(response, 503, { error: "La compra de licencias aún no está configurada. Escríbenos y te avisamos cuando esté lista." });
  }
  const site = siteUrl(env);
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("success_url", `${site}/licencia-exito?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${site}/`);
  form.set("customer_email", email);
  form.set("metadata[product]", "contaia-desktop");
  form.set("metadata[email]", email);
  let stripeResponse;
  try {
    stripeResponse = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
  } catch {
    return sendJson(response, 502, { error: "No se pudo contactar con el pago; inténtalo de nuevo." });
  }
  let session;
  try {
    session = await stripeResponse.json();
  } catch {
    return sendJson(response, 502, { error: "El pago devolvió una respuesta no válida; inténtalo de nuevo." });
  }
  if (!stripeResponse.ok || typeof session?.url !== "string") {
    return sendJson(response, 502, { error: "No se pudo crear la sesión de pago; inténtalo de nuevo." });
  }
  return sendJson(response, 200, { url: session.url });
}

// GET /api/license/redeem?session_id=cs_... → { key, email, plan }.
// El id de sesión es el comprobante: solo quien pagó lo conoce (llega
// por la redirección de Stripe). Si el webhook aún no procesó el pago
// responde 409 para que la página reintente.
export async function handleLicenseRedeem(request, response, { env = process.env, createClientImpl = createClient } = {}) {
  applySecurityHeaders(response);
  const limit = rateLimiterFor("licenseRedeem").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas solicitudes desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  let sessionId = "";
  try {
    sessionId = new URL(request.url ?? "/", "http://localhost").searchParams.get("session_id") || "";
  } catch { /* session_id queda vacío y se rechaza abajo. */ }
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return sendJson(response, 400, { error: "Falta el identificador de la sesión de pago." });
  }
  const secret = String(env[LICENSE_KEY_SECRET_ENV] || "").trim();
  if (!secret) return sendJson(response, 503, { error: "El canje de licencias no está configurado en el servidor." });
  const client = getServiceClient(env, createClientImpl);
  if (!client) return sendJson(response, 503, { error: "El canje de licencias no está configurado en el servidor." });
  let row;
  try {
    const { data, error } = await client.from("licenses").select("email,status").eq("stripe_session_id", sessionId).maybeSingle();
    if (error) throw error;
    row = data;
  } catch {
    return sendJson(response, 502, { error: "No se pudo canjear la licencia; inténtalo de nuevo." });
  }
  if (!row) {
    return sendJson(response, 409, { error: "El pago aún se está procesando; espera unos segundos y actualiza la página." });
  }
  if (row.status !== "active") {
    return sendJson(response, 409, { error: "Esta licencia no está activa." });
  }
  let key;
  try {
    key = deriveLicenseKey(sessionId, secret);
  } catch {
    return sendJson(response, 503, { error: "El canje de licencias no está configurado en el servidor." });
  }
  return sendJson(response, 200, { key, email: row.email, plan: LICENSE_PLAN });
}

async function revokeLicenses(client, { subscriptionId, customerId }, nowIso) {
  const query = client.from("licenses").update({ status: "revoked", revoked_at: nowIso }).eq("status", "active");
  if (subscriptionId) await query.eq("stripe_subscription_id", subscriptionId);
  else if (customerId) await query.eq("stripe_customer_id", customerId);
}

// POST /api/stripe/webhook — eventos de Stripe. La firma se verifica
// con el CUERPO CRUDO antes de confiar en nada del JSON; un evento
// sin firma válida se rechaza con 400. Los eventos desconocidos se
// aceptan con 200 (Stripe los considera entregados).
export async function handleStripeWebhook(request, response, { env = process.env, createClientImpl = createClient, now = Date.now } = {}) {
  applySecurityHeaders(response);
  const limit = rateLimiterFor("stripeWebhook").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones al webhook." });
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Método no permitido." });
  const webhookSecret = String(env[STRIPE_WEBHOOK_SECRET_ENV] || "").trim();
  const keySecret = String(env[LICENSE_KEY_SECRET_ENV] || "").trim();
  if (!webhookSecret || !keySecret) {
    return sendJson(response, 503, { error: "El webhook de Stripe no está configurado en el servidor." });
  }
  let rawBody;
  try {
    rawBody = await readRawBody(request);
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message });
  }
  const signature = request.headers?.["stripe-signature"];
  if (!verifyStripeSignature(rawBody, signature, webhookSecret, now())) {
    return sendJson(response, 400, { error: "Firma de Stripe no válida." });
  }
  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return sendJson(response, 400, { error: "El evento de Stripe no contiene JSON válido." });
  }
  const client = getServiceClient(env, createClientImpl);
  if (!client) return sendJson(response, 503, { error: "El webhook de Stripe no está configurado en el servidor." });
  const nowIso = new Date(now()).toISOString();
  try {
    if (event?.type === "checkout.session.completed") {
      const session = event?.data?.object ?? {};
      const email = String(session?.customer_details?.email || session?.customer_email || "").trim().toLowerCase();
      const sessionId = String(session?.id || "");
      if (email && isValidEmail(email) && /^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
        const key = deriveLicenseKey(sessionId, keySecret);
        const { error } = await client.from("licenses").upsert({
          email,
          key_hash: hashLicenseKey(key),
          status: "active",
          plan: LICENSE_PLAN,
          stripe_customer_id: typeof session?.customer === "string" ? session.customer : null,
          stripe_subscription_id: typeof session?.subscription === "string" ? session.subscription : null,
          stripe_session_id: sessionId,
          updated_at: nowIso,
          revoked_at: null,
        }, { onConflict: "stripe_session_id" });
        if (error) throw error;
      }
    } else if (event?.type === "customer.subscription.deleted") {
      const subscription = event?.data?.object ?? {};
      if (typeof subscription?.id === "string") {
        await revokeLicenses(client, { subscriptionId: subscription.id }, nowIso);
      }
    } else if (event?.type === "charge.refunded") {
      const charge = event?.data?.object ?? {};
      if (typeof charge?.customer === "string") {
        await revokeLicenses(client, { customerId: charge.customer }, nowIso);
      }
    }
  } catch {
    return sendJson(response, 502, { error: "No se pudo procesar el evento de Stripe; Stripe lo reintentará." });
  }
  return sendJson(response, 200, { received: true });
}
