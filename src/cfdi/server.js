import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";
import {
  SAT_CONSULTA_SOAP_ACTION,
  SAT_CONSULTA_TIMEOUT_MS,
  SAT_CONSULTA_URL,
  buildConsultaSoapEnvelope,
  buildExpresionImpresa,
  parseConsultaResponse,
  validateSatInput,
} from "./sat-validation.js";

// Bloque 47: cuerpo JSON con tope pequeño (la consulta solo lleva
// identificadores del CFDI, nunca el XML).
const MAX_VALIDAR_BODY_BYTES = 16 * 1024;

async function readJsonBody(request) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) return request.body;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_VALIDAR_BODY_BYTES) {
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

const sendJson = (response, status, payload) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  response.end(JSON.stringify(payload));
};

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

// CORS para orígenes permitidos (p. ej. browdb.space): sin esta cabecera
// el navegador bloquea leer la respuesta aunque el servidor devuelva 200.
// Solo se emite para el origen exacto que ya pasó originAllowed; sigue el
// mismo patrón que src/tutor/anam-session.js (applyCors).
function applyCors(request, response, env) {
  const origin = request.headers?.origin;
  if (!origin || !originAllowed(request, env)) return;
  if (typeof response.setHeader !== "function") return;
  try {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
  } catch { /* respuesta ya enviada */ }
}

function publicCaptchaConfig(env) {
  const validSitekey = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{20,200}$/.test(value.trim())
    ? value.trim()
    : "";
  const turnstileSitekey = validSitekey(env.TURNSTILE_SITEKEY);
  const hcaptchaSitekey = validSitekey(env.HCAPTCHA_SITEKEY);
  const configuredProvider = typeof env.CAPTCHA_PROVIDER === "string" ? env.CAPTCHA_PROVIDER.trim().toLowerCase() : "";
  const provider = configuredProvider
    ? (Object.hasOwn({ turnstile: true, hcaptcha: true }, configuredProvider) ? configuredProvider : "")
    : "";
  const captchaSitekey = provider === "turnstile" ? turnstileSitekey : provider === "hcaptcha" ? hcaptchaSitekey : "";
  return captchaSitekey ? { captchaProvider: provider, captchaSitekey } : { captchaProvider: "", captchaSitekey: "" };
}

export async function handleCfdiConfig(request, response, env = process.env) {
  // Bloque 44: cabeceras en todas las respuestas y límite por IP (esta
  // ruta no tenía ninguno). La configuración es pública y se pide al
  // arrancar, así que el límite es generoso: 120/10 min por IP.
  applySecurityHeaders(response);
  applyCors(request, response, env);
  const limit = rateLimiterFor("cfdiConfig").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones de configuración desde esta conexión; espera un momento." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  const url = typeof env.SUPABASE_URL === "string" ? env.SUPABASE_URL.trim().replace(/\/$/, "") : "";
  const publishableKey = typeof env.SUPABASE_PUBLISHABLE_KEY === "string" ? env.SUPABASE_PUBLISHABLE_KEY.trim() : "";
  const captcha = publicCaptchaConfig(env);
  let validUrl = false;
  try { validUrl = new URL(url).protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/i.test(new URL(url).hostname); } catch { /* valor omitido */ }
  const validKey = /^sb_publishable_[A-Za-z0-9_-]{12,200}$/.test(publishableKey);
  if (!validUrl || !validKey) return sendJson(response, 200, { enabled: false, ...captcha });
  sendJson(response, 200, { enabled: true, url, publishableKey, ...captcha });
}

// Bloque 47: validación del estado de un CFDI ante el SAT.
//
// POST /api/cfdi/validar con { uuid, rfcEmisor, rfcReceptor, total,
// sello | selloFin }. Llama al web service público ConsultaCFDIService
// del SAT (sin PAC, sin e.firma, sin autenticación de usuario: el
// servicio es público) y devuelve { codigoEstatus, estado, esCancelable,
// estatusCancelacion, validacionEfos, consultadoEn }.
//
// La consulta confirma que el folio fue autorizado y su estado actual
// (Vigente o Cancelado); no confirma que los importes estén bien. Si
// el SAT no responde o devuelve algo inutilizable, responde 502 con
// error "sat_sin_respuesta" (nunca se cuelga la petición ni se inventa
// un estado). No se guarda nada en Supabase. Límite 30/10 min por IP.
export async function handleCfdiValidar(request, response, { env = process.env, fetchImpl = fetch } = {}) {
  applySecurityHeaders(response);
  applyCors(request, response, env);
  const limit = rateLimiterFor("cfdiValidar").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas validaciones ante el SAT desde esta conexión; espera unos minutos y vuelve a intentar." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Método no permitido." });
  let input;
  try {
    input = validateSatInput(await readJsonBody(request));
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message || "Solicitud inválida." });
  }
  const expresionImpresa = buildExpresionImpresa(input);
  const soapBody = buildConsultaSoapEnvelope(expresionImpresa);
  let satResponse;
  try {
    satResponse = await fetchImpl(SAT_CONSULTA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: SAT_CONSULTA_SOAP_ACTION,
        Accept: "text/xml",
      },
      body: soapBody,
      signal: AbortSignal.timeout(SAT_CONSULTA_TIMEOUT_MS),
    });
  } catch {
    return sendJson(response, 502, { error: "sat_sin_respuesta", message: "El servicio del SAT no respondió a tiempo; reintenta más tarde." });
  }
  if (!satResponse.ok) {
    return sendJson(response, 502, { error: "sat_sin_respuesta", message: "El servicio del SAT devolvió un error; reintenta más tarde." });
  }
  let xmlText = "";
  try { xmlText = await satResponse.text(); } catch {
    return sendJson(response, 502, { error: "sat_sin_respuesta", message: "El servicio del SAT devolvió una respuesta ilegible; reintenta más tarde." });
  }
  const parsed = parseConsultaResponse(xmlText);
  if (!parsed) {
    return sendJson(response, 502, { error: "sat_sin_respuesta", message: "El servicio del SAT devolvió una respuesta sin el estado del comprobante; reintenta más tarde." });
  }
  return sendJson(response, 200, { ...parsed, consultadoEn: new Date().toISOString() });
}
