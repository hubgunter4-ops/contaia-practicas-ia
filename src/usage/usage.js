// Bloque 46: medición de uso por usuario para el piloto del contador.
//
// El registro es best-effort y nunca interrumpe la operación: si Supabase
// no está configurado, la migración aún no está aplicada o el insert falla,
// record() devuelve { recorded: false } y la respuesta al usuario sigue.
// El servidor inserta con el token del propio usuario (igual que el
// navegador inserta hoy en cfdi_analysis_runs), así que la RLS
// (auth.uid() = user_id) se cumple sin ninguna clave service_role y el
// user_id nunca se toma del cuerpo de la petición.
//
// En usage_events solo van conteos, tokens y metadatos sin identificadores
// fiscales: nunca XML, RFC, CURP, UUID de CFDI, folios, e.firma ni
// contraseñas. sanitizeUsageMetadata elimina esas claves si aparecen.

import { createClient } from "@supabase/supabase-js";

export const USAGE_TOOL_KEYS = Object.freeze([
  "nora",
  "asistente",
  "cfdi",
  "polizas",
  "conciliacion",
  "libro-diario",
  "diot",
  "papeles",
  "monitor",
  "nomina",
  "tablas-pagos",
  "tablas-hibrido",
  "curso",
  // "auth" solo lo escribe el servidor al iniciar sesión (src/auth/server.js):
  // así el panel SIEM registra los inicios de sesión como actividad real.
  "auth",
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SENSITIVE_METADATA_KEY = /rfc|curp|xml|password|secret|token|firma|folio|cuenta|tarjeta|clave|uuid/i;
const MAX_METADATA_BYTES = 4000;

function boundedInt(value, { min = 0, max = 1_000_000 } = {}) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isInteger(number)) return null;
  return Math.max(min, Math.min(max, number));
}

// PILOT_EXEMPT_USER_IDS: UUID de Supabase Auth separados por coma, vacía
// por defecto. Solo exime del límite de /api/tutor/stream. El correo del
// piloto NUNCA se hardcodea: la variable la pone el administrador en Vercel.
export function parsePilotExemptUserIds(env = process.env) {
  const raw = String(env?.PILOT_EXEMPT_USER_IDS || "");
  const ids = new Set();
  for (const item of raw.split(",")) {
    const id = item.trim();
    if (UUID_PATTERN.test(id)) ids.add(id.toLowerCase());
  }
  return ids;
}

export function isPilotExemptUserId(userId, env = process.env) {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) return false;
  return parsePilotExemptUserIds(env).has(userId.toLowerCase());
}

export function sanitizeUsageMetadata(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(raw).slice(0, 20)) {
    if (typeof key !== "string" || !key || SENSITIVE_METADATA_KEY.test(key)) continue;
    if (typeof value === "string") clean[key] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean") clean[key] = value;
    else if (value === null) clean[key] = null;
  }
  let encoded = JSON.stringify(clean);
  if (encoded.length > MAX_METADATA_BYTES) {
    // Recorta por valor hasta caber; si ni vacío cabe, devuelve {}.
    for (const key of Object.keys(clean)) {
      delete clean[key];
      encoded = JSON.stringify(clean);
      if (encoded.length <= MAX_METADATA_BYTES) break;
    }
  }
  return clean;
}

// Acepta tanto la forma camelCase del llamador (userId, toolKey,
// tokensIn) como la forma de columna ya normalizada (user_id, tool_key,
// tokens_in), para que el registro pueda componerse sin doble validación
// frágil: handleUsage normaliza y el registrador vuelve a normalizar.
export function normalizeUsageEvent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("El evento de uso no es válido.");
  }
  const pickString = (...keys) => {
    for (const key of keys) if (typeof input[key] === "string" && input[key].trim()) return input[key].trim();
    return "";
  };
  const pickValue = (...keys) => {
    for (const key of keys) if (input[key] !== undefined) return input[key];
    return undefined;
  };
  const userId = pickString("userId", "user_id");
  if (!UUID_PATTERN.test(userId)) throw new Error("El usuario del evento de uso no es válido.");
  const toolKey = pickString("toolKey", "tool_key");
  if (!USAGE_TOOL_KEYS.includes(toolKey)) throw new Error("La herramienta del evento de uso no es válida.");
  const action = pickString("action");
  if (!ACTION_PATTERN.test(action)) throw new Error("La acción del evento de uso no es válida.");
  const quantity = Number(pickValue("quantity") ?? 1);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100_000) {
    throw new Error("La cantidad del evento de uso no es válida.");
  }
  const tokensInRaw = pickValue("tokensIn", "tokens_in");
  const tokensOutRaw = pickValue("tokensOut", "tokens_out");
  const tokensIn = boundedInt(tokensInRaw);
  const tokensOut = boundedInt(tokensOutRaw);
  if ((tokensInRaw !== null && tokensInRaw !== undefined && tokensIn === null)
    || (tokensOutRaw !== null && tokensOutRaw !== undefined && tokensOut === null)) {
    throw new Error("Los tokens del evento de uso no son válidos.");
  }
  const model = pickString("model") ? pickString("model").slice(0, 160) : null;
  const provider = input.provider === "gateway" ? "gateway" : "local";
  const durationRaw = pickValue("durationMs", "duration_ms");
  const durationMs = durationRaw === null || durationRaw === undefined
    ? null
    : boundedInt(durationRaw, { min: 0, max: 3_600_000 });
  if (durationRaw !== null && durationRaw !== undefined && durationMs === null) {
    throw new Error("La duración del evento de uso no es válida.");
  }
  return {
    user_id: userId,
    tool_key: toolKey,
    action,
    quantity,
    tokens_in: tokensIn,
    tokens_out: tokensOut,
    model,
    provider,
    duration_ms: durationMs,
    metadata: sanitizeUsageMetadata(input.metadata),
  };
}

function usageSupabaseConfig(env) {
  const url = String(env?.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = String(env?.SUPABASE_PUBLISHABLE_KEY || env?.SUPABASE_ANON_KEY || "").trim();
  let validUrl = false;
  try {
    const parsed = new URL(url);
    validUrl = parsed.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname);
  } catch { /* configuración inválida */ }
  if (!validUrl || !/^sb_publishable_[A-Za-z0-9_-]{12,200}$/.test(key)) return null;
  return { url, key };
}

export async function recordUsageEvent({ supabaseClient, event } = {}) {
  let row;
  try {
    row = normalizeUsageEvent(event);
  } catch (error) {
    return { recorded: false, error: error?.message || "El evento de uso no es válido." };
  }
  try {
    const { error } = await supabaseClient.from("usage_events").insert(row);
    if (error) return { recorded: false, error: error.message || "No se pudo registrar el uso." };
    return { recorded: true };
  } catch (error) {
    return { recorded: false, error: error?.message || "No se pudo registrar el uso." };
  }
}

// El token es el del propio usuario (Bearer de la petición). Sin token o
// sin configuración de Supabase, record() devuelve { recorded: false }.
export function createUsageRecorder({ env = process.env, token = "", createClientImpl = createClient } = {}) {
  return {
    async record(event) {
      const bearer = typeof token === "string" ? token.trim() : "";
      if (!bearer) return { recorded: false, error: "Sin sesión para registrar el uso." };
      const config = usageSupabaseConfig(env);
      if (!config) return { recorded: false, error: "La medición de uso no está configurada." };
      let client;
      try {
        client = createClientImpl(config.url, config.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          global: { headers: { Authorization: `Bearer ${bearer}` } },
        });
      } catch (error) {
        return { recorded: false, error: error?.message || "No se pudo registrar el uso." };
      }
      return recordUsageEvent({ supabaseClient: client, event });
    },
  };
}
