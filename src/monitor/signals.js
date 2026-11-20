// Monitor fiscal: almacén de señales de esta sesión.
//
// Cada herramienta registra en sessionStorage un resumen de sus señales
// reales (alertas, hallazgos, pendientes, bloqueos) cuando el usuario la
// abandona; el Monitor las lee y las agrega. Ninguna señal se inventa:
// una fuente sin datos simplemente no aparece. Al cerrar sesión o cambiar
// de cuenta, todas las señales se borran junto con el resto del estado
// de la sesión. Nada sale de esta sesión.
export const MONITOR_SIGNALS_STORAGE_KEY = "contaia.monitor.signals.v1";

// Versión del esquema de la foto del Monitor que se guarda fuera de la
// sesión (Fase 5d, tabla `tool_states`, clave "monitor"): la misma
// versión que la clave de sessionStorage, para que el servidor y la
// sesión hablen del mismo formato.
export const MONITOR_SNAPSHOT_SCHEMA_VERSION = "contaia.monitor.signals.v1";

// Retención de la foto del Monitor (Fase 5d):
// - Una sola fila por usuario en `tool_states` (upsert por
//   user_id + tool_key): la foto nueva sustituye a la anterior, nunca se
//   acumulan fotos.
// - Al guardar y al cargar se podan las entradas por fuente con más de
//   30 días (la misma ventana de "vencimientos próximos (30 días)" que
//   ya usa workspace.js) y las de fuentes que ya no existen: una alerta
//   de hace más de un mes no resucita en el próximo inicio de sesión y
//   una herramienta retirada no deja señales huérfanas.
// - La poda es por entrada (recordedAt), no por foto: una fuente
//   reciente sobrevive aunque otra de la misma foto ya caducó.
// - La comparación servidor-vs-sesión es por foto completa
//   (loadNewerToolState): si la foto del servidor es más reciente que
//   la señal más reciente de la sesión, sus entradas ganan; si no, gana
//   la sesión y la foto se reescribe al guardar. No hay fusión por
//   fuente entre fotos de distinta fecha.
// - La foto NO mezcla fiscal_alerts ni fiscal_deadlines: esas tablas se
//   leen solo desde el panel de Herramientas (requestTools) y el Monitor
//   sigue agregando únicamente señales locales de las herramientas.
export const MONITOR_SNAPSHOT_RETENTION_DAYS = 30;

export const MONITOR_SIGNAL_SOURCES = ["cfdi", "journal", "reconciliation", "diot", "workpapers"];

// Razones de destrucción de una isla que terminan la sesión. En esos casos
// la isla NO registra señales: el estado ya se borró (o se va a borrar) y
// registrarlo volvería a mostrar alertas de una sesión cerrada.
export const MONITOR_SESSION_END_REASONS = new Set(["auth-signout", "session-change"]);

let memoryFallback = new Map();

function signalStorage() {
  try {
    if (typeof sessionStorage !== "undefined") return sessionStorage;
  } catch {
    // El navegador puede bloquear el almacenamiento.
  }
  return null;
}

function readStoredSignals() {
  const storage = signalStorage();
  const raw = storage ? storage.getItem(MONITOR_SIGNALS_STORAGE_KEY) : memoryFallback.get(MONITOR_SIGNALS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeStoredSignals(signals) {
  const storage = signalStorage();
  const raw = JSON.stringify(signals);
  if (storage) storage.setItem(MONITOR_SIGNALS_STORAGE_KEY, raw);
  else memoryFallback.set(MONITOR_SIGNALS_STORAGE_KEY, raw);
}

/**
 * Guarda la señal de una fuente. Un payload `null` no toca nada: la fuente
 * no tenía datos en ese momento y no se borra lo registrado antes.
 * Cada payload queda con su fecha de registro.
 */
export function recordMonitorSignals(source, payload) {
  if (!MONITOR_SIGNAL_SOURCES.includes(source)) return false;
  if (payload === null || payload === undefined) return false;
  const signals = readStoredSignals();
  signals[source] = { recordedAt: new Date().toISOString(), data: payload };
  writeStoredSignals(signals);
  return true;
}

/** Borra la señal de una fuente (por ejemplo, al reiniciar su herramienta). */
export function clearMonitorSignals(source) {
  if (!MONITOR_SIGNAL_SOURCES.includes(source)) return false;
  const signals = readStoredSignals();
  if (!(source in signals)) return false;
  delete signals[source];
  writeStoredSignals(signals);
  return true;
}

/** Borra todas las señales del Monitor (cierre de sesión / cambio de cuenta). */
export function clearAllMonitorSignals() {
  const storage = signalStorage();
  if (storage) storage.removeItem(MONITOR_SIGNALS_STORAGE_KEY);
  else memoryFallback.delete(MONITOR_SIGNALS_STORAGE_KEY);
}

/** Devuelve las señales registradas, como `{ fuente: { recordedAt, data } }`. */
export function readMonitorSignals() {
  const signals = readStoredSignals();
  const result = {};
  for (const source of MONITOR_SIGNAL_SOURCES) {
    if (signals[source] && typeof signals[source] === "object") result[source] = signals[source];
  }
  return result;
}

/**
 * Poda de retención (Fase 5d): deja solo las entradas de fuentes que
 * existen y con menos de 30 días (una entrada con exactamente 30 días
 * sobrevive; con más, caduca). Las entradas sin fecha válida no se
 * pueden fechar y se descartan: nunca se resucita una señal sin edad
 * conocida. No muta la entrada.
 */
export function pruneMonitorSignals(signals, { now = new Date() } = {}) {
  if (!signals || typeof signals !== "object" || Array.isArray(signals)) return {};
  const nowTime = Date.parse(now instanceof Date ? now.toISOString() : String(now));
  const cutoff = (Number.isNaN(nowTime) ? Date.now() : nowTime) - MONITOR_SNAPSHOT_RETENTION_DAYS * 86400000;
  const pruned = {};
  for (const source of MONITOR_SIGNAL_SOURCES) {
    const entry = signals[source];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const recorded = Date.parse(String(entry.recordedAt || ""));
    if (Number.isNaN(recorded) || recorded < cutoff) continue;
    pruned[source] = entry;
  }
  return pruned;
}

/** Fecha de registro más reciente entre las señales, o "" si no hay. */
export function latestMonitorRecordedAt(signals = readMonitorSignals()) {
  let latest = "";
  if (!signals || typeof signals !== "object") return latest;
  for (const source of MONITOR_SIGNAL_SOURCES) {
    const recordedAt = signals[source]?.recordedAt;
    if (typeof recordedAt === "string" && recordedAt > latest) latest = recordedAt;
  }
  return latest;
}

/**
 * Recorta el estado del Monitor a lo que se guarda fuera de la sesión
 * (Fase 5d, espejo de pickDiotState): la foto ya podada por retención
 * con su fecha de guardado. Las señales ya son resúmenes pequeños sin
 * XML ni secretos; `saveToolState` vuelve a quitar las claves
 * prohibidas como última defensa. Nunca devuelve null: una foto vacía
 * ({ signals: {} }) también se guarda, para que limpiar las señales en
 * sesión no resucite la foto anterior al volver.
 */
export function pickMonitorState(signals = readMonitorSignals()) {
  return { signals: pruneMonitorSignals(signals), savedAt: new Date().toISOString() };
}

/**
 * Aplica una foto del servidor encima de las señales de la sesión
 * (Fase 5d): sus entradas podadas por retención sustituyen a las de la
 * sesión por fuente y las fuentes solo locales se conservan. Solo se
 * llama cuando la foto ya pasó el filtro de loadNewerToolState (más
 * reciente que la sesión y mismo schema_version). Devuelve true si
 * cambió algo en la sesión.
 */
export function applyMonitorSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  const pruned = pruneMonitorSignals(snapshot.signals);
  const current = readStoredSignals();
  let changed = false;
  for (const [source, entry] of Object.entries(pruned)) {
    if (JSON.stringify(current[source] ?? null) !== JSON.stringify(entry)) {
      current[source] = entry;
      changed = true;
    }
  }
  if (changed) writeStoredSignals(current);
  return changed;
}

/** ¿Debe una isla registrar sus señales al destruirse con esta razón? */
export function shouldRecordMonitorSignals(reason) {
  return !MONITOR_SESSION_END_REASONS.has(reason);
}

export const __test = {
  MONITOR_SIGNALS_STORAGE_KEY,
  MONITOR_SIGNAL_SOURCES,
  readStoredSignals,
  writeStoredSignals,
  resetMemory() {
    memoryFallback = new Map();
  },
};
