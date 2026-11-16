// ContaIA · Persistencia de la comparación de Conciliación solo en la
// sesión (Bloque 37).
//
// Se guardan las ENTRADAS de la comparación (extracto ya leído, fila de
// encabezados, mapeo y ajustes), no el resultado: al montar la isla, la
// comparación se vuelve a calcular con el análisis CFDI vigente. Así las
// decisiones guardadas (Bloque 21) reaparecen porque la huella de la
// comparación es la misma. El extracto nunca sale del navegador y nunca
// se guarda en Supabase. Si las entradas superan el tope de ~2 MB, no se
// guardan y la vista avisa que habrá que volver a cargar el archivo.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const RECON_SESSION_STORAGE_KEY = "contaia.reconciliation.inputs.v1";
export const RECON_SESSION_SCHEMA_VERSION = "contaia.reconciliation.inputs.v1";
export const RECON_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validInputs(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (!Array.isArray(payload.rawRows) || payload.rawRows.length < 2) return false;
  if (!isPlainObject(payload.mapping) || !isPlainObject(payload.settings)) return false;
  if (!Number.isInteger(payload.headerRow) || payload.headerRow < 0) return false;
  return true;
}

/**
 * Recorta las entradas a lo que se guarda. Bloque 53: se exporta para
 * reutilizarlo en el guardado fuera de la sesión. Devuelve null si las
 * entradas no son válidas.
 */
export function pickReconciliationInputs(inputs) {
  if (!validInputs(inputs)) return null;
  return {
    fileName: String(inputs.fileName || ""),
    fileSize: Number(inputs.fileSize) || 0,
    fileKind: String(inputs.fileKind || ""),
    delimiter: String(inputs.delimiter || ","),
    sheetName: String(inputs.sheetName || ""),
    csvText: typeof inputs.csvText === "string" ? inputs.csvText : "",
    headerRow: inputs.headerRow,
    rawRows: inputs.rawRows,
    mapping: inputs.mapping,
    settings: inputs.settings,
  };
}

/**
 * Guarda las entradas de la comparación. Devuelve `{ ok: true, bytes }`
 * o `{ ok: false, reason }` ("no_inputs" | "too_large" | "unavailable").
 * Nunca lanza.
 */
export function saveReconciliationSession(storage, inputs, { scope = null } = {}) {
  const picked = pickReconciliationInputs(inputs);
  if (!picked) return { ok: false, reason: "no_inputs" };
  const payload = {
    schemaVersion: RECON_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    ...picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > RECON_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(RECON_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

/** Lee las entradas guardadas, o null si no hay nada o el ámbito no coincide. */
export function loadReconciliationSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(RECON_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== RECON_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  if (!validInputs(parsed)) return null;
  return {
    fileName: parsed.fileName, fileSize: parsed.fileSize, fileKind: parsed.fileKind,
    delimiter: parsed.delimiter, sheetName: parsed.sheetName, csvText: parsed.csvText,
    headerRow: parsed.headerRow, rawRows: parsed.rawRows,
    mapping: parsed.mapping, settings: parsed.settings,
    savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
  };
}

/** Borra las entradas guardadas de la sesión. */
export function clearReconciliationSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(RECON_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
