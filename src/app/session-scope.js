// ContaIA · Ámbito de la sesión de la pestaña (Bloque 37).
//
// Todas las claves de persistencia solo-sesión quedan ligadas al usuario
// activo: el ámbito es el id del usuario autenticado o "anonymous" antes
// de iniciar sesión. `main.js` escribe el ámbito en cada cambio de
// autenticación y al arrancar; los almacenes lo leen al guardar y al
// cargar. Así, aunque una limpieza no llegara a ejecutarse, los datos de
// un usuario nunca se restauran en la sesión de otro.
//
// Solo `sessionStorage` (sesión de la pestaña); nada sale del navegador y
// nada se guarda en Supabase.

export const SESSION_SCOPE_KEY = "contaia.session.scope.v1";
export const ANONYMOUS_SCOPE = "anonymous";

/** Tope por clave en sessionStorage: un snapshot mayor vive solo en memoria. */
export const SESSION_ITEM_MAX_BYTES = 2_000_000;

/** Guarda un JSON en sessionStorage si cabe en el tope; false si no cabe o falla. */
export function trySetSessionItem(storage, key, json) {
  if (!storage) return false;
  try {
    if (new Blob([json]).size > SESSION_ITEM_MAX_BYTES) return false;
    storage.setItem(key, json);
    return true;
  } catch { return false; }
}

/** Aplica un estado guardado (ya saneado por su módulo) sobre el estado
 *  en memoria, sin tocar los campos nulos: los valores por defecto del
 *  workspace se conservan cuando el guardado no los trae. */
export function applySavedSessionState(state, saved) {
  if (!state || !saved || typeof saved !== "object") return false;
  let applied = false;
  for (const [key, value] of Object.entries(saved)) {
    if (key === "savedAt" || value === null || value === undefined) continue;
    state[key] = value;
    applied = true;
  }
  return applied;
}

export function getSessionStorage() {
  try {
    return typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null;
  } catch { return null; }
}

export function readSessionScope(storage) {
  if (!storage) return ANONYMOUS_SCOPE;
  try {
    const scope = storage.getItem(SESSION_SCOPE_KEY);
    return typeof scope === "string" && scope ? scope : ANONYMOUS_SCOPE;
  } catch { return ANONYMOUS_SCOPE; }
}

export function writeSessionScope(storage, scope) {
  if (!storage) return false;
  try {
    storage.setItem(SESSION_SCOPE_KEY, String(scope || ANONYMOUS_SCOPE));
    return true;
  } catch { return false; }
}

export function clearSessionScope(storage) {
  if (!storage) return false;
  try { storage.removeItem(SESSION_SCOPE_KEY); return true; } catch { return false; }
}
