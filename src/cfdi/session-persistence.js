// ContaIA · Persistencia del análisis CFDI solo en la sesión (Bloque 37).
//
// El análisis cargado vive en `sessionStorage` para que sobreviva a la
// navegación por hash y a la recarga completa dentro de la misma pestaña:
// se puede estudiar las clases y volver al analizador sin volver a subir
// los archivos. Solo-sesión: al cerrar la pestaña desaparece, y al cerrar
// sesión o cambiar de usuario se borra (ver `clearCfdiAnalysisSession`,
// llamada desde el reset de autenticación de `main.js`).
//
// Privacidad: solo se guarda el análisis ya saneado. Se eliminan los
// campos locales (`fileName`, `rawXml`, `xml`, `sourcePath`, `localPath`)
// y nunca se guarda el XML crudo. Si el análisis saneado supera el tope
// de ~2 MB, no se guarda y el análisis queda solo en memoria, con aviso
// visible en la vista (nunca un fallo silencioso).

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const CFDI_SESSION_STORAGE_KEY = "contaia.cfdi.analysis.v1";
export const CFDI_SESSION_SCHEMA_VERSION = "contaia.cfdi.analysis.v1";
export const CFDI_SESSION_MAX_BYTES = 2_000_000;

const OMITTED_SESSION_FIELDS = new Set(["fileName", "rawXml", "xml", "sourcePath", "localPath", "sello"]);
// Bloque 47: el sello completo nunca se guarda en la sesión (solo sus
// últimos 8 caracteres, `selloFin`, que es lo único que pide el SAT y
// no sirve para firmar nada por sí solo).
const FORBIDDEN_SESSION_FIELDS = new Set(["rawXml", "xml", "file", "blob", "arraybuffer", "arrayBuffer"]);

function fnv1a(text) {
  let result = 2166136261;
  for (let index = 0; index < text.length; index += 1) result = Math.imul(result ^ text.charCodeAt(index), 16777619) >>> 0;
  return result.toString(16).padStart(8, "0");
}

function stripSessionFields(value) {
  if (Array.isArray(value)) return value.map(stripSessionFields);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !OMITTED_SESSION_FIELDS.has(key))
      .map(([key, child]) => [key, stripSessionFields(child)]),
  );
}

function hasForbiddenFields(value, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.some((entry) => hasForbiddenFields(entry, seen));
  return Object.entries(value).some(([key, child]) => FORBIDDEN_SESSION_FIELDS.has(key) || hasForbiddenFields(child, seen));
}

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function readStored(storage) {
  if (!storage) return null;
  try { return storage.getItem(CFDI_SESSION_STORAGE_KEY); } catch { return null; }
}

/** Huella estable del contenido del análisis (para detectar que cambió). */
export function analysisFingerprint(analysis) {
  if (!analysis || typeof analysis !== "object" || !analysis.summary) return "";
  const sanitized = stripSessionFields(analysis);
  return fnv1a(JSON.stringify(sanitized));
}

/** Devuelve el análisis saneado para guardar, o null si no es válido. */
export function sanitizeCfdiAnalysisForSession(analysis) {
  if (!analysis || typeof analysis !== "object" || !analysis.summary) return null;
  if (!Array.isArray(analysis.facturas) || !Array.isArray(analysis.pagos)) return null;
  const sanitized = stripSessionFields(analysis);
  if (hasForbiddenFields(sanitized)) return null;
  return sanitized;
}

/**
 * Guarda el análisis en la sesión. Devuelve `{ ok: true, savedAt,
 * fingerprint, bytes }` o `{ ok: false, reason }` con `reason` en
 * "no_analysis" | "too_large" | "unavailable". Nunca lanza.
 */
export function saveCfdiAnalysisSession(storage, { analysis, fileCount = 0, scope = null, sessionEpoch = 0 } = {}) {
  const sanitized = sanitizeCfdiAnalysisForSession(analysis);
  if (!sanitized) return { ok: false, reason: "no_analysis" };
  const serialized = JSON.stringify(sanitized);
  const bytes = byteLength(serialized);
  if (bytes > CFDI_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  const payload = {
    schemaVersion: CFDI_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    sessionEpoch: Number.isInteger(sessionEpoch) ? sessionEpoch : 0,
    savedAt: new Date().toISOString(),
    fileCount: Number(fileCount) || 0,
    fingerprint: fnv1a(serialized),
    analysis: sanitized,
  };
  try {
    storage.setItem(CFDI_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, savedAt: payload.savedAt, fingerprint: payload.fingerprint, bytes };
}

/**
 * Lee el análisis guardado. Devuelve `{ analysis, fileCount, savedAt,
 * fingerprint }` o null si no hay nada, el ámbito o la época no
 * coinciden, el esquema no es el esperado, la huella no cuadra o el
 * contenido trae campos prohibidos.
 */
export function loadCfdiAnalysisSession(storage, { scope = null, sessionEpoch = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(readStored(storage) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== CFDI_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  if (sessionEpoch !== null && parsed.sessionEpoch !== sessionEpoch) return null;
  const sanitized = sanitizeCfdiAnalysisForSession(parsed.analysis);
  if (!sanitized) return null;
  if (parsed.fingerprint && fnv1a(JSON.stringify(sanitized)) !== parsed.fingerprint) return null;
  return {
    analysis: sanitized,
    fileCount: Number(parsed.fileCount) || 0,
    savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    fingerprint: parsed.fingerprint || "",
  };
}

/** Borra el análisis guardado de la sesión. */
export function clearCfdiAnalysisSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(CFDI_SESSION_STORAGE_KEY); return true; } catch { return false; }
}

export const __test = {
  CFDI_SESSION_STORAGE_KEY,
  stripSessionFields,
  hasForbiddenFields,
};
