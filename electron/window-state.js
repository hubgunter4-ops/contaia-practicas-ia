// ContaIA Escritorio · Bloque 61: estado de la ventana (posición y tamaño).
//
// Módulo puro (sin Electron) para poder probarlo en Node. El proceso
// principal lo guarda en <userData>/window-state.json y lo restaura al
// arrancar; si el archivo falta, está corrupto o la ventana quedó fuera
// de todas las pantallas (monitor desconectado), se vuelve al tamaño
// predeterminado centrado.

export const DEFAULT_BOUNDS = Object.freeze({ width: 1280, height: 800 });
export const MIN_BOUNDS = Object.freeze({ width: 960, height: 600 });

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function saneBounds(bounds) {
  if (!bounds || typeof bounds !== "object") return null;
  const { x, y, width, height } = bounds;
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width < MIN_BOUNDS.width || height < MIN_BOUNDS.height) return null;
  if ((x !== undefined && !isFiniteNumber(x)) || (y !== undefined && !isFiniteNumber(y))) return null;
  return { x, y, width, height };
}

// ¿El rectángulo toca al menos una pantalla? Basta con que una esquina
// (o el centro) caiga dentro de un área visible; si no, la ventana
// sería irrecuperable tras desconectar un monitor.
export function boundsOnDisplays(bounds, displays) {
  if (!Array.isArray(displays) || displays.length === 0) return true;
  const points = [
    [bounds.x, bounds.y],
    [bounds.x + bounds.width, bounds.y],
    [bounds.x, bounds.y + bounds.height],
    [bounds.x + bounds.width, bounds.y + bounds.height],
    [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
  ];
  return displays.some((display) => {
    const area = display?.workArea ?? display?.bounds;
    if (!area) return false;
    return points.some(([px, py]) => px >= area.x && px <= area.x + area.width && py >= area.y && py <= area.y + area.height);
  });
}

// Devuelve unos límites válidos para crear la ventana: los guardados
// si son sanos y visibles en alguna pantalla, o el predeterminado.
export function clampBounds(bounds, displays) {
  const sane = saneBounds(bounds);
  if (sane && boundsOnDisplays(sane, displays)) return sane;
  return { ...DEFAULT_BOUNDS };
}

// Lee el estado guardado. `readText` es la lectura (inyectada para
// probar); cualquier fallo (falta el archivo, JSON corrupto, valores
// inválidos) devuelve el predeterminado, nunca lanza.
export function loadWindowState(readText) {
  try {
    const text = readText();
    if (!text) return { ...DEFAULT_BOUNDS };
    const parsed = JSON.parse(text);
    return clampBounds(parsed?.bounds ?? parsed, []);
  } catch {
    return { ...DEFAULT_BOUNDS };
  }
}

// Serializa el estado para guardarlo. `writeText` es la escritura
// (inyectada para probar).
export function saveWindowState(writeText, bounds) {
  const sane = saneBounds(bounds);
  if (!sane) return false;
  try {
    writeText(JSON.stringify({ bounds: sane }));
    return true;
  } catch {
    return false;
  }
}
