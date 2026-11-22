// ContaIA · Persistencia de DIOT solo en la sesión (Bloque 37).
//
// Se guarda la revisión del usuario (contexto, fuentes seleccionadas y
// confirmaciones de proveedor global). Las filas se derivan del análisis
// CFDI vigente en cada render (`syncSources`): las selecciones y
// confirmaciones de fuentes que ya no existen se descartan solas, y si el
// análisis cambió hay que reautorizarlo con un clic. Nunca se guarda el
// análisis completo aquí ni XML.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const DIOT_SESSION_STORAGE_KEY = "contaia.diot.review.v1";
export const DIOT_SESSION_SCHEMA_VERSION = "contaia.diot.review.v1";
export const DIOT_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Recorta el estado a lo que se guarda. Bloque 53: se exporta para
 *  reutilizarlo en el guardado fuera de la sesión. */
export function pickDiotState(state) {
  if (!state || typeof state !== "object") return null;
  return {
    context: isPlainObject(state.context)
      ? {
        period: String(state.context.period || ""),
        taxpayerType: String(state.context.taxpayerType || ""),
        companyRole: String(state.context.companyRole || "unknown"),
        currency: String(state.context.currency || "MXN"),
      }
      : { period: "", taxpayerType: "", companyRole: "unknown", currency: "MXN" },
    selectedSourceIds: Array.isArray(state.selectedSourceIds) ? [...state.selectedSourceIds] : [],
    overrides: isPlainObject(state.overrides) ? state.overrides : {},
    manifiesto: ["01", "02"].includes(String(state.manifiesto || "")) ? String(state.manifiesto) : "",
    // Fase 5b: se recuerda cuándo se descargó el archivo oficial, para
    // la lista de presentación manual del paso 05. Es solo una marca de
    // tiempo local de descarga; no es un acuse ni una presentación ante
    // el SAT, y se borra (vuelve a "") cuando la preparación cambia.
    downloadedAt: typeof state.downloadedAt === "string" ? state.downloadedAt : "",
  };
}

/**
 * Guarda la revisión DIOT. Devuelve `{ ok: true, bytes }` o
 * `{ ok: false, reason }` ("no_state" | "too_large" | "unavailable").
 */
export function saveDiotSession(storage, state, { scope = null } = {}) {
  const picked = pickDiotState(state);
  if (!picked) return { ok: false, reason: "no_state" };
  const payload = {
    schemaVersion: DIOT_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    state: picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > DIOT_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(DIOT_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

/** Lee la revisión guardada, o null si no hay nada o el ámbito no coincide. */
export function loadDiotSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(DIOT_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== DIOT_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  const picked = pickDiotState(parsed.state);
  if (!picked) return null;
  return { ...picked, savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "" };
}

/** Borra la revisión guardada de la sesión. */
export function clearDiotSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(DIOT_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
