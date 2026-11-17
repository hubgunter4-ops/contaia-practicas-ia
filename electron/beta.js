// ContaIA Escritorio · Beta: bandera de compilación beta.
//
// La beta abre las herramientas sin pedir licencia (Stripe no está
// conectado y no hay forma de emitir licencias ahora). El bypass es
// SOLO de tiempo de construcción: vive en `beta.json` junto a
// main.js (dentro del asar) y está APAGADO por defecto
// (`{"beta": false}`, commiteado así). Solo el empaquetado beta lo
// enciende (`npm run pack:beta` / `npm run dist:beta`, o el paso de CI
// para tags beta); el build de release nunca lo pone. Un valor
// corrupto, ausente o distinto de `true` se lee como NO beta (fallo
// cerrado: la puerta de licencia queda activa).
//
// Módulo puro (sin Electron ni DOM) para poder probarlo en Node.
// Cuando está encendido, el proceso principal (main.js) devuelve la
// licencia como activa sin llamar a /api/license/validate, pone
// "BETA" en el título de la ventana y lo expone al renderer para el
// distintivo. Nada más cambia: fuses, sandbox, contextIsolation,
// CSP, will-navigate y la validación del remitente IPC quedan
// intactos.

import path from "node:path";

export const BETA_FLAG_FILE = "beta.json";
export const BETA_FLAG_ON = '{\n  "beta": true\n}\n';
export const BETA_FLAG_OFF = '{\n  "beta": false\n}\n';

// true solo si el archivo existe, es JSON válido y dice beta: true
// (booleano, no "true" ni 1). Cualquier otra cosa es NO beta.
export function readBetaFlag({ appPath, readFileSync } = {}) {
  try {
    const raw = readFileSync(path.join(appPath, BETA_FLAG_FILE), "utf8");
    const parsed = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object" && parsed.beta === true;
  } catch {
    return false;
  }
}
