import { TEMPLATES } from "./table.js";

export const TABLAS_HIBRIDO_SESSION_KEY = "contaia.tablas-hibrido.draft.v1";
export const TABLAS_HIBRIDO_SCHEMA_VERSION = "contaia.tablas-hibrido.draft.v1";
export const TABLAS_HIBRIDO_MAX_BYTES = 2 * 1024 * 1024;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampText(value, max = 4000) {
  return String(value ?? "").slice(0, max);
}

export function pickTablasHibridoState(state = {}) {
  const source = isPlainObject(state) ? state : {};
  const template = Object.hasOwn(TEMPLATES, source.template) ? source.template : "cfdi";
  const knownCols = new Set(Object.keys(TEMPLATES[template] || []));
  // Las columnas se validan contra los campos conocidos al guardar/cargar:
  // se conservan solo claves de campo válidas y sin duplicados.
  return {
    template,
    columns: (Array.isArray(source.columns) ? source.columns : [])
      .map((key) => String(key || ""))
      .filter((key, index, list) => key && list.indexOf(key) === index),
    period: clampText(source.period || "all", 40),
    clientId: clampText(source.clientId || "", 120),
  };
}

export function buildTablasHibridoSessionPayload(state = {}, savedAt = new Date().toISOString()) {
  return {
    schemaVersion: TABLAS_HIBRIDO_SCHEMA_VERSION,
    savedAt,
    state: pickTablasHibridoState(state),
  };
}

export function parseTablasHibridoSessionPayload(payload) {
  if (!isPlainObject(payload)) return null;
  if (payload.schemaVersion !== TABLAS_HIBRIDO_SCHEMA_VERSION) return null;
  if (!isPlainObject(payload.state)) return null;
  return pickTablasHibridoState(payload.state);
}

export function saveTablasHibridoSession(storage, state = {}) {
  if (!storage) return false;
  try {
    const payload = buildTablasHibridoSessionPayload(state);
    const text = JSON.stringify(payload);
    if (new TextEncoder().encode(text).length > TABLAS_HIBRIDO_MAX_BYTES) return false;
    storage.setItem(TABLAS_HIBRIDO_SESSION_KEY, text);
    return true;
  } catch {
    return false;
  }
}

export function loadTablasHibridoSession(storage) {
  if (!storage) return null;
  try {
    const text = storage.getItem(TABLAS_HIBRIDO_SESSION_KEY);
    if (!text) return null;
    return parseTablasHibridoSessionPayload(JSON.parse(text));
  } catch {
    return null;
  }
}

export function clearTablasHibridoSession(storage) {
  if (!storage) return false;
  try {
    storage.removeItem(TABLAS_HIBRIDO_SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}

export const __test = {
  knownCols: () => Object.keys(TEMPLATES),
};
