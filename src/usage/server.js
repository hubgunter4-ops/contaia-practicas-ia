// Bloque 46: POST /api/usage — registro de uso por usuario.
//
// El cliente solo inicia el registro; el servidor autentica con Supabase
// Auth, toma el user_id del token (nunca del cuerpo) y escribe en
// public.usage_events con ese token, así que la RLS (auth.uid() = user_id)
// impide registrar uso de otra cuenta. El cuerpo solo admite tool_key,
// action y quantity; tokens, modelo y duración solo los pone el servidor
// (por ejemplo, el tutor en src/tutor/server.js).
// Límite del Bloque 44: 60 peticiones / 10 min por IP (ruta "usage").
// Sin exención de piloto aquí: la exención solo aplica a /api/tutor/stream.

import { createClient } from "@supabase/supabase-js";
import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";
import { resolveAiAccount } from "../tutor/server.js";
import { createUsageRecorder, normalizeUsageEvent } from "./usage.js";

const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(JSON.stringify(payload));
}

function originAllowed(req, env) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  const protocol = req.headers["x-forwarded-proto"]?.split(",")[0]?.trim() || (req.socket?.encrypted ? "https" : "http");
  const sameOrigin = origin === `${protocol}://${req.headers.host}`;
  const allowed = String(env.TUTOR_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).includes(origin);
  return sameOrigin || allowed || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
}

function applyUsageCors(req, res, env) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  if (!originAllowed(req, env)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept");
  res.setHeader("Access-Control-Max-Age", "600");
  return true;
}

async function readJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) throw new Error("El cuerpo de la solicitud supera el tamaño permitido.");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new Error("El cuerpo de la solicitud no contiene JSON válido."); }
}

export async function handleUsage(req, res, {
  env = process.env,
  resolveAccount = resolveAiAccount,
  createClientImpl = createClient,
  usageRecorderFactory,
} = {}) {
  applySecurityHeaders(res);
  const limit = rateLimiterFor("usage").check(req);
  if (!limit.allowed) {
    return sendJson(res, 429, { error: "Demasiadas peticiones de medición desde esta conexión; espera un momento." }, { "Retry-After": String(limit.retryAfterSeconds) });
  }
  if (!applyUsageCors(req, res, env)) return sendJson(res, 403, { error: "Origen no autorizado." });
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Cache-Control": "no-store" });
    return res.end();
  }
  if (req.method !== "POST") return sendJson(res, 405, { error: "Método no permitido." });
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    return sendJson(res, 400, { error: error.message });
  }
  let accountId;
  try {
    ({ accountId } = await resolveAccount(req, env, { createClientImpl }));
  } catch (error) {
    const status = error?.status === 503 ? 503 : 401;
    return sendJson(res, status, { error: status === 503
      ? "La medición de uso no está configurada en el servidor."
      : "Inicia sesión para registrar el uso." });
  }
  let event;
  try {
    event = normalizeUsageEvent({
      userId: accountId,
      toolKey: body?.tool_key,
      action: body?.action,
      quantity: body?.quantity,
      provider: "local",
      metadata: {},
    });
  } catch (error) {
    return sendJson(res, 400, { error: error.message });
  }
  const recorder = usageRecorderFactory
    ? usageRecorderFactory({ env, token: (req.headers?.authorization || "").replace(/^Bearer\s+/i, ""), createClientImpl })
    : createUsageRecorder({ env, token: (req.headers?.authorization || "").replace(/^Bearer\s+/i, ""), createClientImpl });
  const result = await recorder.record(event);
  if (!result.recorded) {
    return sendJson(res, 503, { error: "No se pudo registrar el uso. La tabla de medición puede no estar aplicada todavía." });
  }
  return sendJson(res, 201, { recorded: true });
}
