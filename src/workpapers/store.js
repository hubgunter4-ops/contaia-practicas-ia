/**
 * Persistencia del papel de trabajo solo en la sesión (decisión 2, fases 1–2).
 *
 * El libro se guarda en `sessionStorage` (o en memoria si no está
 * disponible, como en Node) junto a su huella y la época de sesión. Al
 * cambiar de sesión —o si el análisis actual ya no corresponde a la huella—
 * el papel guardado se descarta y el estado vuelve a `unavailable`, sin
 * mostrar ceros engañosos. El libro guardado solo contiene agregados y
 * referencias opacas, nunca XML ni extractos.
 */

const STORAGE_KEY = "contaia.workpapers.book.v1";
const memoryStore = new Map();

function storageAvailable() {
  try {
    return typeof globalThis.sessionStorage !== "undefined" && typeof globalThis.sessionStorage.getItem === "function";
  } catch { return false; }
}

function readStored() {
  try {
    if (storageAvailable()) return globalThis.sessionStorage.getItem(STORAGE_KEY);
    return memoryStore.get(STORAGE_KEY) || null;
  } catch { return memoryStore.get(STORAGE_KEY) || null; }
}

function writeStored(text) {
  try {
    if (storageAvailable()) globalThis.sessionStorage.setItem(STORAGE_KEY, text);
    else memoryStore.set(STORAGE_KEY, text);
  } catch { memoryStore.set(STORAGE_KEY, text); }
}

function clearStored() {
  try {
    if (storageAvailable()) globalThis.sessionStorage.removeItem(STORAGE_KEY);
    else memoryStore.delete(STORAGE_KEY);
  } catch { memoryStore.delete(STORAGE_KEY); }
}

export function saveWorkpaperBook(book, { sessionEpoch = 0 } = {}) {
  if (!book || typeof book !== "object" || !book.fingerprint) return false;
  writeStored(JSON.stringify({ sessionEpoch, fingerprint: book.fingerprint, book }));
  return true;
}

export function loadWorkpaperBook({ sessionEpoch = 0, fingerprint = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(readStored() || ""); } catch { return null; }
  if (!parsed || parsed.sessionEpoch !== sessionEpoch) return null;
  if (fingerprint && parsed.fingerprint !== fingerprint) return null;
  if (!parsed.book || parsed.book.fingerprint !== parsed.fingerprint) return null;
  return parsed.book;
}

export function clearWorkpaperBook() {
  clearStored();
}

export const __test = { STORAGE_KEY };
