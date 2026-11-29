// ContaIA · Persistencia fuera de la sesión (Bloque 53).
//
// Una fila por usuario y herramienta en la tabla pública `tool_states`
// (migración 20261113032000_tool_states.sql): el estado ya saneado por
// cada módulo, con su schema_version y su fecha de guardado. RLS solo
// para el dueño autenticado; el anónimo no ve ni escribe nada.
//
// Reglas:
// - Sin sesión no hay guardado en servidor: la demo y el modo Práctica
//   siguen viviendo solo en sessionStorage.
// - sessionStorage sigue siendo la caché inmediata: cada guardado escribe
//   primero ahí (síncrono, en el render) y el servidor recibe una copia
//   con debounce (1 s) para no pegar a Supabase en cada tecleo.
// - Al montar, si la copia del servidor es más reciente que la de la
//   sesión y trae el mismo schema_version, se aplica encima.
// - Al cerrar sesión o cambiar de usuario, main.js borra solo la caché
//   local (las claves sessionStorage): lo guardado en el servidor sigue
//   ahí para la próxima entrada. Un guardado con debounce que dispare
//   después del cierre no puede escribir nada ajeno: la RLS exige
//   auth.uid() = user_id y sin sesión no hay uid.
// - Nada de esto guarda XML, el sello completo del CFDI, e.firma, CSD ni
//   contraseñas: cada módulo ya sanea su estado antes de guardarlo y
//   `saveToolState` vuelve a quitar esas claves como última defensa.
// - Tope de 900 KB por fila (como cfdi_analysis_runs): lo que no cabe
//   sigue solo en sesión y el guardado en servidor devuelve "too_large".
// - Nada de esto lanza: cualquier fallo de red o de Supabase devuelve
//   { ok: false, reason } o null y la sesión sigue funcionando.

export const TOOL_STATE_TABLE = "tool_states";
export const TOOL_STATE_MAX_BYTES = 900000;
export const TOOL_STATE_KEYS = Object.freeze(["journal", "ledger", "reconciliation", "diot", "workpapers", "payroll", "monitor", "tools", "pagos-tabla", "tablas-hibrido"]);
// "tools" guarda la selección del perfil fiscal del usuario
// (src/tools/workspace.js): el perfil elegido sigue al usuario entre
// dispositivos y recargas, no solo en la memoria de la sesión.

/** Claves que nunca salen del navegador: el sello completo del CFDI
 *  (solo selloFin, que es lo único que pide el SAT) y restos de XML. */
export const TOOL_STATE_FORBIDDEN_KEYS = Object.freeze(["sello", "xml", "rawXml", "rawxml", "sourcePath", "localPath"]);

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

/** Cliente Supabase del navegador, si ya se inició (lo crea el cliente
 *  de auth; ver src/auth/client.js y src/cfdi/workspace.js). */
export function getToolStateClient() {
  try {
    if (typeof globalThis.window === "undefined") return null;
    return globalThis.window.__contaiaAuth?.client ?? null;
  } catch { return null; }
}

/** Id del usuario autenticado, si lo hay. */
export function getToolStateUserId() {
  try {
    if (typeof globalThis.window === "undefined") return null;
    const id = globalThis.window.__contaiaAuth?.user?.id;
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
}

/**
 * Clona un estado JSON y quita las claves prohibidas en cualquier
 * profundidad. No muta el original. Devuelve null si el valor no es un
 * objeto JSON válido.
 */
export function stripForbiddenStateKeys(value, forbidden = TOOL_STATE_FORBIDDEN_KEYS) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  let cloned;
  try { cloned = JSON.parse(JSON.stringify(value)); } catch { return null; }
  const forbiddenSet = new Set(forbidden);
  const strip = (node) => {
    if (Array.isArray(node)) { node.forEach(strip); return; }
    if (!node || typeof node !== "object") return;
    for (const key of Object.keys(node)) {
      if (forbiddenSet.has(key)) delete node[key];
      else strip(node[key]);
    }
  };
  strip(cloned);
  return cloned;
}

/** Bytes que ocuparía el estado ya saneado, o -1 si no es serializable. */
export function toolStateByteLength(state) {
  const stripped = stripForbiddenStateKeys(state);
  if (!stripped) return -1;
  try { return byteLength(JSON.stringify(stripped)); } catch { return -1; }
}

/** true si el estado supera el tope del servidor (sigue solo en sesión). */
export function toolStateTooLarge(state) {
  const bytes = toolStateByteLength(state);
  return bytes < 0 || bytes > TOOL_STATE_MAX_BYTES;
}

/**
 * Guarda (inserta o actualiza) el estado de una herramienta en el
 * servidor. Devuelve `{ ok: true, bytes }` o `{ ok: false, reason }`
 * ("no_client" | "no_user" | "bad_tool" | "bad_state" | "too_large" |
 * "error"). Nunca lanza.
 */
export async function saveToolState(client, { toolKey, userId, state, schemaVersion, savedAt } = {}) {
  if (!client || typeof client.from !== "function") return { ok: false, reason: "no_client" };
  if (!userId) return { ok: false, reason: "no_user" };
  if (!TOOL_STATE_KEYS.includes(toolKey)) return { ok: false, reason: "bad_tool" };
  const stripped = stripForbiddenStateKeys(state);
  if (!stripped) return { ok: false, reason: "bad_state" };
  let serialized;
  try { serialized = JSON.stringify(stripped); } catch { return { ok: false, reason: "bad_state" }; }
  const bytes = byteLength(serialized);
  if (bytes > TOOL_STATE_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  try {
    const { error } = await client.from(TOOL_STATE_TABLE).upsert({
      user_id: userId,
      tool_key: toolKey,
      state: stripped,
      schema_version: String(schemaVersion || ""),
      updated_at: savedAt || new Date().toISOString(),
    }, { onConflict: "user_id,tool_key" });
    if (error) return { ok: false, reason: "error" };
    return { ok: true, bytes };
  } catch { return { ok: false, reason: "error" }; }
}

/**
 * Lee el estado guardado de una herramienta, o null si no hay nada, si
 * la herramienta no es conocida o si la lectura falla. Nunca lanza.
 */
export async function loadToolState(client, toolKey) {
  if (!client || typeof client.from !== "function") return null;
  if (!TOOL_STATE_KEYS.includes(toolKey)) return null;
  try {
    const { data, error } = await client.from(TOOL_STATE_TABLE)
      .select("state,schema_version,updated_at")
      .eq("tool_key", toolKey)
      .maybeSingle();
    if (error || !data || !data.state || typeof data.state !== "object" || Array.isArray(data.state)) return null;
    return {
      state: data.state,
      schemaVersion: String(data.schema_version || ""),
      updatedAt: String(data.updated_at || ""),
    };
  } catch { return null; }
}

/** Borra la fila guardada de una herramienta. Devuelve true si se borró. */
export async function deleteToolState(client, toolKey) {
  if (!client || typeof client.from !== "function") return false;
  if (!TOOL_STATE_KEYS.includes(toolKey)) return false;
  try {
    const { error } = await client.from(TOOL_STATE_TABLE).delete().eq("tool_key", toolKey);
    return !error;
  } catch { return false; }
}

/** true si la copia del servidor es más reciente que la de la sesión.
 *  Sin copia local, cualquier copia del servidor es más reciente. */
export function isServerStateNewer(serverUpdatedAt, localSavedAt) {
  if (!localSavedAt) return true;
  const serverTime = Date.parse(String(serverUpdatedAt || ""));
  const localTime = Date.parse(String(localSavedAt || ""));
  if (Number.isNaN(serverTime)) return false;
  if (Number.isNaN(localTime)) return true;
  return serverTime > localTime;
}

/**
 * Lee la copia del servidor solo si es más reciente que la local y trae
 * el schema_version esperado. Devuelve `{ state, updatedAt }` o null.
 * Nunca lanza.
 */
export async function loadNewerToolState(client, toolKey, { localSavedAt = "", schemaVersion = "" } = {}) {
  const loaded = await loadToolState(client, toolKey);
  if (!loaded) return null;
  if (schemaVersion && loaded.schemaVersion !== schemaVersion) return null;
  if (!isServerStateNewer(loaded.updatedAt, localSavedAt)) return null;
  return { state: loaded.state, updatedAt: loaded.updatedAt };
}

// --- Guardado con debounce (una llamada por herramienta) ---

const pendingToolStateSaves = new Map();

/**
 * Programa el guardado en servidor con debounce: si se vuelve a llamar
 * para la misma herramienta antes de que dispare, solo se guarda el
 * último estado. Sin cliente o sin usuario no programa nada. Devuelve
 * true si quedó programado. Nunca lanza.
 */
export function scheduleToolStateSave(client, { toolKey, userId, state, schemaVersion, savedAt } = {}, { debounceMs = 1000 } = {}) {
  if (!client || typeof client.from !== "function") return false;
  if (!userId || !TOOL_STATE_KEYS.includes(toolKey)) return false;
  const previous = pendingToolStateSaves.get(toolKey);
  if (previous?.timer) clearTimeout(previous.timer);
  const timer = setTimeout(() => {
    pendingToolStateSaves.delete(toolKey);
    void saveToolState(client, { toolKey, userId, state, schemaVersion, savedAt });
  }, debounceMs);
  if (typeof timer.unref === "function") timer.unref();
  pendingToolStateSaves.set(toolKey, { client, args: { toolKey, userId, state, schemaVersion, savedAt }, timer });
  return true;
}

/** Ejecuta ya el guardado pendiente de una herramienta y devuelve su resultado (o null si no había nada pendiente). Es el flush de salida: al destruir la isla se vacía el guardado con debounce en vez de cancelarlo, para que la última edición no se pierda si se sale antes de 1 s. */
export async function flushToolStateSave(toolKey) {
  const pending = pendingToolStateSaves.get(toolKey);
  if (!pending) return null;
  if (pending.timer) clearTimeout(pending.timer);
  pendingToolStateSaves.delete(toolKey);
  return saveToolState(pending.client, pending.args);
}

/** Ejecuta ya todos los guardados pendientes y devuelve sus resultados. */
export async function flushToolStateSaves() {
  const pending = [...pendingToolStateSaves.values()];
  pendingToolStateSaves.clear();
  for (const { timer } of pending) if (timer) clearTimeout(timer);
  const results = [];
  for (const { client, args } of pending) results.push(await saveToolState(client, args));
  return results;
}

/** true si hay algún guardado en servidor pendiente (debounce sin disparar).
 *  Lo usa el indicador de guardado del tablero único: mientras haya uno
 *  pendiente se muestra "Guardando…", y al vaciarse, "Guardado". */
export function hasPendingToolStateSaves() {
  return pendingToolStateSaves.size > 0;
}

/** Cancela el guardado pendiente de una herramienta (o de todas). */
export function cancelToolStateSaves(toolKey = null) {
  if (toolKey) {
    const pending = pendingToolStateSaves.get(toolKey);
    if (pending?.timer) clearTimeout(pending.timer);
    pendingToolStateSaves.delete(toolKey);
    return;
  }
  for (const { timer } of pendingToolStateSaves.values()) if (timer) clearTimeout(timer);
  pendingToolStateSaves.clear();
}

export const __test = { pendingToolStateSaves };

