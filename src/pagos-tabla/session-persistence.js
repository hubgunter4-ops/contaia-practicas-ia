// ContaIA · Persistencia de Tablas de complementos de pago (sesión + nube).
//
// Guarda las filas de la tabla (captura manual, desde CFDI o desde Nora
// confirmada). Con sesión iniciada, una copia va a tool_states con clave
// "pagos-tabla" (debounce de 1 s, como el resto de herramientas). Sin
// sesión, solo vive en la pestaña. Nunca se guarda XML ni archivos.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";
import { normalizePaymentRow } from "./table.js";

export const PAGOS_TABLA_SESSION_STORAGE_KEY = "contaia.pagos-tabla.draft.v1";
export const PAGOS_TABLA_SESSION_SCHEMA_VERSION = "contaia.pagos-tabla.draft.v1";
export const PAGOS_TABLA_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function pickPagosTablaState(state) {
  if (!state || typeof state !== "object") return null;
  const rows = Array.isArray(state.rows)
    ? state.rows.filter(isPlainObject).map(normalizePaymentRow).slice(0, 5000)
    : [];
  return {
    rows,
    title: String(state.title || "").trim().slice(0, 120),
    source: ["cfdi", "manual", "nora", "empty"].includes(String(state.source || "")) ? String(state.source) : "empty",
  };
}

export function savePagosTablaSession(storage, state, { scope = null } = {}) {
  const picked = pickPagosTablaState(state);
  if (!picked) return { ok: false, reason: "no_state" };
  const payload = {
    schemaVersion: PAGOS_TABLA_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    state: picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > PAGOS_TABLA_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(PAGOS_TABLA_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

export function loadPagosTablaSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(PAGOS_TABLA_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== PAGOS_TABLA_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  const picked = pickPagosTablaState(parsed.state);
  if (!picked) return null;
  return { ...picked, savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "" };
}

export function clearPagosTablaSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(PAGOS_TABLA_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
