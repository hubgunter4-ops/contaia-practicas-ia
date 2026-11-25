// ContaIA · Persistencia del Libro diario solo en la sesión (Bloque 37).
//
// Se guardan el asiento en curso y los asientos ya confirmados (folio,
// fecha, periodo, líneas Debe/Haber), el catálogo y el lado de la
// empresa. Las fuentes CFDI no se guardan aquí: se reconstruyen al
// reautorizar el análisis con un clic, y la factura seleccionada se
// conserva solo si sigue existiendo. Nunca se guarda XML.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const LEDGER_SESSION_STORAGE_KEY = "contaia.ledger.workspace.v1";
export const LEDGER_SESSION_SCHEMA_VERSION = "contaia.ledger.workspace.v1";
export const LEDGER_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Recorta el estado a lo que se guarda. Bloque 53: se exporta para
 *  reutilizarlo en el guardado fuera de la sesión. */
export function pickLedgerState(state) {
  if (!state || typeof state !== "object") return null;
  return {
    companyLocalId: String(state.companyLocalId || ""),
    companySide: String(state.companySide || "unknown"),
    period: String(state.period || ""),
    catalog: isPlainObject(state.catalog) ? state.catalog : null,
    entry: isPlainObject(state.entry) ? state.entry : null,
    savedEntries: Array.isArray(state.savedEntries) ? state.savedEntries : [],
    nextFolio: Number.isInteger(state.nextFolio) ? state.nextFolio : 2,
    selectedCfdiSourceId: String(state.selectedCfdiSourceId || ""),
  };
}

/**
 * Guarda el estado del Libro diario. Devuelve `{ ok: true, bytes }` o
 * `{ ok: false, reason }` ("no_state" | "too_large" | "unavailable").
 */
export function saveLedgerSession(storage, state, { scope = null } = {}) {
  const picked = pickLedgerState(state);
  if (!picked) return { ok: false, reason: "no_state" };
  const payload = {
    schemaVersion: LEDGER_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    state: picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > LEDGER_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(LEDGER_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

/** Lee el estado guardado, o null si no hay nada o el ámbito no coincide. */
export function loadLedgerSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(LEDGER_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== LEDGER_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  const picked = pickLedgerState(parsed.state);
  if (!picked) return null;
  return { ...picked, savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "" };
}

/** Borra el estado guardado de la sesión. */
export function clearLedgerSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(LEDGER_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
