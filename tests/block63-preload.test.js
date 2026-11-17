// ContaIA · Bloque 63: el preload expone solo lo necesario y valida
// los argumentos antes de enviarlos.
//
// Reglas que fija este test:
// - `ipcRenderer` nunca se expone entero en `window` (solo funciones
//   específicas bajo CONTAIA_DESKTOP).
// - No existe ningún canal de guardado de archivos (`guardarArchivo`):
//   la app no tiene ni necesita esa función.
// - `license.activate` rechaza en el preload los argumentos inválidos
//   (tipos y longitudes, mismo criterio que main.js) sin llegar al
//   proceso principal (sin `invoke`).
//
// La parte dinámica corre preload.cjs de verdad en un proceso hijo con
// un módulo `electron` falso (vía NODE_PATH): contextBridge registra
// lo expuesto y el ipcRenderer falso registra cada invoke.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidLicenseArgs } from "../electron/license-args.cjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronDir = path.join(repoRoot, "electron");
const preloadSource = readFileSync(path.join(electronDir, "preload.cjs"), "utf8");

test("preload: los argumentos de licencia se validan (tipos y longitudes)", () => {
  assert.equal(isValidLicenseArgs("a@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"), true);
  assert.equal(isValidLicenseArgs("a".repeat(249) + "@b.co", "K".repeat(64)), true, "límites 254/64 incluidos");
  assert.equal(isValidLicenseArgs(123, "CTIA-AAAA-BBBB-CCCC-DDDD"), false);
  assert.equal(isValidLicenseArgs("a@b.co", 456), false);
  assert.equal(isValidLicenseArgs(null, "CTIA-AAAA-BBBB-CCCC-DDDD"), false);
  assert.equal(isValidLicenseArgs("a@b.co", null), false);
  assert.equal(isValidLicenseArgs("", "CTIA-AAAA-BBBB-CCCC-DDDD"), false);
  assert.equal(isValidLicenseArgs("a@b.co", ""), false);
  assert.equal(isValidLicenseArgs("a".repeat(250) + "@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"), false, "correo >254");
  assert.equal(isValidLicenseArgs("a@b.co", "K".repeat(65)), false, "llave >64");
});

test("preload: el código fuente valida antes del invoke y no expone ipcRenderer ni guardarArchivo", () => {
  assert.ok(preloadSource.includes("isValidLicenseArgs"), "el preload debe validar los argumentos");
  // No hay canal de guardado de archivos: la app no tiene ni necesita
  // `guardarArchivo` (la palabra aparece solo en el comentario que lo
  // prohíbe; lo que se comprueba es que no exista como clave expuesta).
  assert.ok(!/\bguardarArchivo\s*:/.test(preloadSource), "no debe existir ningún canal guardarArchivo");
  assert.ok(!/exposeInMainWorld\([^)]*ipcRenderer/.test(preloadSource), "ipcRenderer no debe exponerse");
});

function runPreloadWithFakeElectron() {
  const dir = mkdtempSync(path.join(tmpdir(), "contaia-preload-"));
  try {
    const electronDir = path.join(dir, "node_modules", "electron");
    mkdirSync(electronDir, { recursive: true });
    writeFileSync(path.join(electronDir, "package.json"), JSON.stringify({ name: "electron", main: "index.js" }));
    writeFileSync(
      path.join(electronDir, "index.js"),
      `"use strict";
const exposed = {};
const invokes = [];
const contextBridge = { exposeInMainWorld: (name, api) => { exposed[name] = api; } };
const ipcRenderer = {
  sendSync: () => ({ version: "0.2.1", apiBase: "https://contaia.site" }),
  invoke: (...args) => { invokes.push(args); return Promise.resolve({ ok: true }); },
};
globalThis.__exposed = exposed;
globalThis.__invokes = invokes;
module.exports = { contextBridge, ipcRenderer };
`,
    );
    // Copia del preload real al directorio temporal: el require("electron")
    // del preload resuelve por el árbol de node_modules desde su propia
    // ubicación, así que debe vivir junto al stub y no junto al electron
    // real de electron/. La copia NO incluye license-args.cjs a
    // propósito: el preload lleva el validador incrustado (con sandbox
    // no puede hacer require() de un módulo local) y debe funcionar
    // solo; la paridad con el módulo compartido se comprueba abajo.
    writeFileSync(path.join(dir, "preload.cjs"), preloadSource);
    const driver = path.join(dir, "driver.cjs");
    writeFileSync(
      driver,
      `"use strict";
require(${JSON.stringify(path.join(dir, "preload.cjs"))});
const api = globalThis.__exposed.CONTAIA_DESKTOP;
const cases = [
  ["a@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"],
  [123, "CTIA-AAAA-BBBB-CCCC-DDDD"],
  ["a@b.co", "K".repeat(65)],
  ["", "CTIA-AAAA-BBBB-CCCC-DDDD"],
  ["a@b.co", ""],
  ["a".repeat(250) + "@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"],
  ["a".repeat(249) + "@b.co", "K".repeat(64)],
];
(async () => {
  const results = [];
  for (const [email, key] of cases) {
    const before = globalThis.__invokes.length;
    const returned = await api.license.activate(email, key);
    results.push({ email: String(email).slice(0, 20), invoked: globalThis.__invokes.length > before, ok: returned.ok });
  }
  console.log(JSON.stringify({
    results,
    topKeys: Object.keys(api),
    licenseKeys: Object.keys(api.license),
  }));
})().catch((error) => { console.error(error); process.exit(1); });
`,
    );
    const result = spawnSync("node", [driver], {
      env: { ...process.env, NODE_PATH: path.join(dir, "node_modules") },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `el driver del preload falló: ${result.stderr}`);
    return JSON.parse(result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("preload: argumentos inválidos no llegan al proceso principal; ipcRenderer no se expone", () => {
  const out = runPreloadWithFakeElectron();
  // La misma matriz, evaluada con el módulo compartido (main.js): el
  // validador incrustado en el preload debe decidir igual que él.
  const matrix = [
    ["a@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"],
    [123, "CTIA-AAAA-BBBB-CCCC-DDDD"],
    ["a@b.co", "K".repeat(65)],
    ["", "CTIA-AAAA-BBBB-CCCC-DDDD"],
    ["a@b.co", ""],
    ["a".repeat(250) + "@b.co", "CTIA-AAAA-BBBB-CCCC-DDDD"],
    ["a".repeat(249) + "@b.co", "K".repeat(64)],
  ];
  assert.equal(out.results.length, matrix.length);
  for (let i = 0; i < matrix.length; i++) {
    const expected = isValidLicenseArgs(matrix[i][0], matrix[i][1]);
    assert.equal(out.results[i].invoked, expected, `caso ${i}: el preload debe invocar solo si el validador acepta`);
    assert.equal(out.results[i].ok, expected, `caso ${i}: el resultado debe coincidir con el validador`);
  }
  assert.ok(!out.topKeys.includes("ipcRenderer"), "ipcRenderer no debe exponerse en window");
  assert.deepEqual(out.licenseKeys.sort(), ["activate", "deactivate", "getStatus"]);
});
