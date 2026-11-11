// Monitor fiscal: almacén de señales de esta sesión.
//
// Cada herramienta registra en sessionStorage un resumen de sus señales
// reales (alertas, hallazgos, pendientes, bloqueos) cuando el usuario la
// abandona; el Monitor las lee y las agrega. Ninguna señal se inventa:
// una fuente sin datos simplemente no aparece. Al cerrar sesión o cambiar
// de cuenta, todas las señales se borran junto con el resto del estado
// de la sesión. Nada sale de esta sesión.
export const MONITOR_SIGNALS_STORAGE_KEY = "contaia.monitor.signals.v1";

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
