// ContaIA · Huellas escritas y preguntas abiertas, solo en la sesión
// (Bloque B / 38).
//
// Al cerrar una clase el alumno escribe su huella («qué sé hacer ahora»)
// y Nora deja una pregunta abierta para la siguiente. Ambas viven en
// `sessionStorage`, ligadas al usuario activo (ámbito de la sesión del
// Bloque 37): sobreviven a la navegación por hash y a la recarga dentro
// de la misma pestaña, y se borran al cerrar sesión o cambiar de usuario
// (ver `clearClassroomFootprints`, llamada desde el reset de
// autenticación de `main.js`). Nada sale del navegador y nada se guarda
// en Supabase.
//
// Privacidad: solo se guarda el texto que el alumno escribe. Se sanea
// (recorte, tope de 500 caracteres, sin caracteres de control) y nunca se
// guarda nada más de la clase.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const CLASSROOM_FOOTPRINTS_KEY = "contaia.classroom.footprints.v1";
export const CLASSROOM_FOOTPRINT_SCHEMA_VERSION = "contaia.classroom.footprints.v1";
export const CLASSROOM_FOOTPRINT_MAX_CHARS = 500;

function cleanText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, CLASSROOM_FOOTPRINT_MAX_CHARS);
}

/** Sanea una huella escrita por el alumno; "" cuando no dice nada. */
export function sanitizeFootprintText(text) {
  return cleanText(text);
}

function sanitizeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const footprint = cleanText(entry.footprint);
  if (!footprint) return null;
  return {
    footprint,
    openQuestion: cleanText(entry.openQuestion),
    savedAt: typeof entry.savedAt === "string" && Number.isFinite(Date.parse(entry.savedAt)) ? entry.savedAt : "",
  };
}

function readStored(storage) {
  if (!storage) return null;
  try { return storage.getItem(CLASSROOM_FOOTPRINTS_KEY); } catch { return null; }
}

/**
 * Lee las huellas guardadas. Devuelve un mapa `{ [moduleId]: entry }` o
 * `{}` si no hay nada, el ámbito no coincide o el esquema no es el
 * esperado. Nunca lanza.
 */
export function loadClassroomFootprints(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(readStored(storage) || ""); } catch { return {}; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== CLASSROOM_FOOTPRINT_SCHEMA_VERSION) return {};
  if (scope !== null && parsed.scope !== scope) return {};
  const entries = parsed.entries && typeof parsed.entries === "object" ? parsed.entries : {};
  const cleaned = {};
  for (const [moduleId, entry] of Object.entries(entries)) {
    if (typeof moduleId !== "string" || !moduleId) continue;
    const sanitized = sanitizeEntry(entry);
    if (sanitized) cleaned[moduleId] = sanitized;
  }
  return cleaned;
}

/**
 * Guarda la huella de una clase. Devuelve `{ ok: true, savedAt }` o
 * `{ ok: false, reason }` con `reason` en "empty" | "unavailable".
 * Nunca lanza.
 */
export function saveClassroomFootprint(storage, { moduleId, footprint, openQuestion = "", scope = null } = {}) {
  const text = cleanText(footprint);
  if (!text) return { ok: false, reason: "empty" };
  if (typeof moduleId !== "string" || !moduleId) return { ok: false, reason: "empty" };
  if (!storage) return { ok: false, reason: "unavailable" };
  const effectiveScope = scope || readSessionScope(storage) || ANONYMOUS_SCOPE;
  // Se leen solo las entradas del ámbito actual: un resto de otro
  // usuario (si una limpieza no llegó a ejecutarse) se descarta, no
  // se mezcla con las huellas de esta sesión.
  const entries = loadClassroomFootprints(storage, { scope: effectiveScope });
  const savedAt = new Date().toISOString();
  entries[moduleId] = { footprint: text, openQuestion: cleanText(openQuestion), savedAt };
  const payload = {
    schemaVersion: CLASSROOM_FOOTPRINT_SCHEMA_VERSION,
    scope: effectiveScope,
    savedAt,
    entries,
  };
  try {
    storage.setItem(CLASSROOM_FOOTPRINTS_KEY, JSON.stringify(payload));
  } catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, savedAt };
}

/** Huella guardada de un módulo, o null. */
export function footprintFor(moduleId, footprints) {
  if (!footprints || typeof footprints !== "object") return null;
  return footprints[moduleId] ?? null;
}

/** La huella guardada más reciente del mapa, con su módulo, o null. */
export function latestFootprint(footprints) {
  if (!footprints || typeof footprints !== "object") return null;
  let latest = null;
  for (const [moduleId, entry] of Object.entries(footprints)) {
    if (!entry || typeof entry.footprint !== "string") continue;
    if (!latest || (entry.savedAt || "") > (latest.entry.savedAt || "")) latest = { moduleId, entry };
  }
  return latest;
}

/** Borra las huellas guardadas de la sesión. */
export function clearClassroomFootprints(storage) {
  if (!storage) return false;
  try { storage.removeItem(CLASSROOM_FOOTPRINTS_KEY); return true; } catch { return false; }
}
