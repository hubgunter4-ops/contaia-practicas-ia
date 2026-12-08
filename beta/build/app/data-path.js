// ContaIA · Resolución de la carpeta de datos del .exe (Fase 1).
//
// El instalador Inno Setup (beta/build/app/installer.iss) escribe la
// elección del usuario en dos sitios:
//   - HKCU\Software\ContaIA\DataPath (registro; el instalador lo lee al
//     reinstalar para proponer la ruta anterior como defecto, paso 1.3)
//   - %APPDATA%\ContaIA\config.json  {"dataPath": "..."} (puntero que lee
//     el .exe en cada arranque; la carpeta de datos puede estar en otro
//     disco, p. ej. D:\ContaIA-Data)
//
// ESM (el package.json del repo tiene "type": "module" y Electron 28+
// carga el proceso principal como ESM): sin require() ni module.exports.
// Las rutas del sistema (appData, userData) se unen con `path` del
// sistema; solo la validación del valor de la carpeta de datos usa
// `path.win32`, porque esa ruta siempre es una ruta de Windows aunque el
// test corra en Linux.
//
// Reglas (las mismas que el instalador, paso 1.2):
//   - la ruta debe ser absoluta;
//   - no puede ser la raíz de C:\ ni estar dentro de Program Files o
//     de Windows (ahí Windows no deja escribir los datos);
//   - si el puntero no existe, está roto o no es usable, se usa la
//     carpeta por defecto %APPDATA%\ContaIA\.

import path from 'node:path';
import fs from 'node:fs';

const win32 = path.win32;

const DEFAULT_DATA_DIR_NAME = 'ContaIA';
const CONFIG_FILE_NAME = 'config.json';

/** Carpeta de datos por defecto: %APPDATA%\ContaIA\ */
function defaultDataPath(appDataDir) {
  return path.join(appDataDir, DEFAULT_DATA_DIR_NAME);
}

/** Lee el puntero config.json; devuelve la ruta o null si no existe o está roto. */
function readDataPathPointer(userDataDir) {
  try {
    const raw = fs.readFileSync(path.join(userDataDir, CONFIG_FILE_NAME), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.dataPath === 'string' && parsed.dataPath.trim() !== '') {
      return parsed.dataPath.trim();
    }
    return null;
  } catch {
    return null;
  }
}

/** ¿Es una ruta de datos usable? (misma lista de prohibidas que el instalador). */
function isUsableDataPath(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === '') return false;
  if (!win32.isAbsolute(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  if (lower === 'c:\\' || lower === 'c:') return false;
  if (lower.startsWith('c:\\program files')) return false;
  if (lower.startsWith('c:\\windows')) return false;
  return true;
}

/**
 * Resuelve la carpeta de datos efectiva.
 * Devuelve { dataPath, source } con source 'config.json' o 'default'.
 * Nunca devuelve una ruta prohibida: un puntero inválido cae al default.
 */
function resolveDataPath({ appDataDir, userDataDir }) {
  const fallback = defaultDataPath(appDataDir);
  const pointer = readDataPathPointer(userDataDir);
  if (pointer !== null && isUsableDataPath(pointer)) {
    return { dataPath: pointer, source: 'config.json' };
  }
  return { dataPath: fallback, source: 'default' };
}

/** Crea la carpeta de datos si no existe; nunca borra nada (paso 1.4). */
function ensureDataPath(dataPath) {
  fs.mkdirSync(dataPath, { recursive: true });
  return dataPath;
}

export {
  defaultDataPath,
  readDataPathPointer,
  isUsableDataPath,
  resolveDataPath,
  ensureDataPath,
  DEFAULT_DATA_DIR_NAME,
  CONFIG_FILE_NAME,
};
