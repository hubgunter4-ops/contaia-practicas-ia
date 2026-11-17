// ContaIA · Beta de escritorio: la bandera beta es solo de tiempo de
// construcción, apagada por defecto, y solo el empaquetado beta la
// enciende. En beta la app abre las herramientas sin pedir licencia
// (sin llamar a /api/license/validate al arrancar) y muestra el
// marcador BETA; en release la puerta de licencia queda intacta.
//
// Reglas que fija este test:
// - `readBetaFlag` solo es true con beta: true (booleano); sin
//   archivo, JSON roto o cualquier otro valor es NO beta.
// - El archivo commiteado (electron/beta.json) está apagado.
// - El script de la bandera enciende, apaga y guarda el release
//   (--assert-off falla con la bandera encendida).
// - `getDesktopInfo` pasa isBeta al renderer; en la web es null.
// - En beta, el proceso principal devuelve la licencia activa sin
//   red, DESPUÉS de validar el remitente IPC, y marca BETA en el
//   título y en el log.
// - El preload expone isBeta y el renderer muestra el distintivo.
// - El empaquetado incluye la bandera y solo el empaquetado beta la
//   enciende (pack/dist de release no la tocan).
// - El workflow detecta el tag beta, publica como prerelease, omite
//   el MSIX sin firma y verifica la bandera apagada en release.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BETA_FLAG_FILE, readBetaFlag } from "../electron/beta.js";
import { getDesktopInfo } from "../src/app/connectivity.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronDir = path.join(repoRoot, "electron");

function fakeRead(content) {
  return () => content;
}

test("beta: la bandera está apagada por defecto (sin archivo, JSON roto o beta distinto de true)", () => {
  const missing = () => { throw new Error("no existe"); };
  assert.equal(readBetaFlag({ appPath: "/no/existe", readFileSync: missing }), false);
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead("no-json") }), false);
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead('{"beta": false}') }), false);
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead('{"beta": "true"}') }), false);
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead('{"beta": 1}') }), false);
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead("{}") }), false);
  assert.equal(readBetaFlag({}), false, "sin argumentos es NO beta");
});

test("beta: la bandera solo se enciende con beta: true (booleano)", () => {
  assert.equal(readBetaFlag({ appPath: "/x", readFileSync: fakeRead('{\n  "beta": true\n}') }), true);
});

test("beta: el archivo commiteado está apagado por defecto", () => {
  const flagPath = path.join(electronDir, BETA_FLAG_FILE);
  assert.ok(existsSync(flagPath), "electron/beta.json debe existir en el repo");
  assert.equal(JSON.parse(readFileSync(flagPath, "utf8")).beta, false);
});

test("beta: el script de la bandera enciende, apaga y guarda el release", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "contaia-beta-"));
  const flagPath = path.join(dir, "beta.json");
  writeFileSync(flagPath, '{\n  "beta": false\n}', "utf8");
  const env = { ...process.env, CONTAIA_BETA_FLAG_PATH: flagPath };
  const script = path.join(repoRoot, "scripts", "make-desktop-beta-flag.mjs");
  const run = (args) => spawnSync(process.execPath, [script, ...args], { env, encoding: "utf8" });
  // Enciende.
  assert.equal(run([]).status, 0);
  assert.equal(JSON.parse(readFileSync(flagPath, "utf8")).beta, true);
  // --assert-off falla con la bandera encendida.
  assert.notEqual(run(["--assert-off"]).status, 0);
  // Apaga y --assert-off pasa.
  assert.equal(run(["--off"]).status, 0);
  assert.equal(JSON.parse(readFileSync(flagPath, "utf8")).beta, false);
  assert.equal(run(["--assert-off"]).status, 0);
  // Argumento desconocido falla sin tocar el archivo.
  assert.notEqual(run(["--nope"]).status, 0);
  assert.equal(JSON.parse(readFileSync(flagPath, "utf8")).beta, false);
});

test("beta: getDesktopInfo pasa isBeta y en la web es null", () => {
  const beta = { CONTAIA_DESKTOP: { isDesktop: true, version: "0.2.1", apiBase: "https://contaia.site", isBeta: true } };
  assert.equal(getDesktopInfo(beta).isBeta, true);
  const release = { CONTAIA_DESKTOP: { isDesktop: true, version: "0.2.1", apiBase: "https://contaia.site" } };
  assert.equal(getDesktopInfo(release).isBeta, false);
  const notBoolean = { CONTAIA_DESKTOP: { isDesktop: true, version: "0.2.1", apiBase: "https://contaia.site", isBeta: "sí" } };
  assert.equal(getDesktopInfo(notBoolean).isBeta, false);
  assert.equal(getDesktopInfo({}), null);
});

test("beta: el proceso principal devuelve la licencia activa sin red y marca BETA", () => {
  const mainSource = readFileSync(path.join(electronDir, "main.js"), "utf8");
  // El bypass está en el handler de estado, DESPUÉS de la validación
  // del remitente (la seguridad no se relaja en beta).
  const handler = mainSource.slice(mainSource.indexOf('ipcMain.handle("contaia:license-status"'));
  assert.ok(handler.includes("isTrustedSender(event)"), "el remitente se valida también en beta");
  assert.ok(handler.indexOf("isTrustedSender(event)") < handler.indexOf("isBeta"), "primero el remitente, luego la beta");
  assert.ok(handler.includes('state: "active"'), "en beta el estado es activo");
  assert.ok(handler.includes('plan: "beta"'), "en beta el plan es beta");
  assert.ok(mainSource.includes("BETA: bypass de licencia activo"), "la beta se registra en el log");
  assert.ok(mainSource.includes("— BETA"), "el título de la ventana marca BETA");
  assert.ok(mainSource.includes("readBetaFlag"), "la bandera se lee de beta.json");
});

test("beta: el preload expone isBeta y el renderer muestra el distintivo", () => {
  const preloadSource = readFileSync(path.join(electronDir, "preload.cjs"), "utf8");
  assert.ok(preloadSource.includes("isBeta: info?.isBeta === true"), "el preload expone isBeta");
  const mainRenderer = readFileSync(path.join(repoRoot, "src", "main.js"), "utf8");
  assert.ok(mainRenderer.includes("desktop-badge--beta"), "el distintivo BETA existe en el topbar");
  assert.ok(mainRenderer.includes("· BETA"), "el texto BETA se muestra en el distintivo");
  const css = readFileSync(path.join(repoRoot, "src", "styles.css"), "utf8");
  assert.ok(css.includes(".desktop-badge--beta"), "el distintivo BETA tiene estilo propio");
});

test("beta: el empaquetado incluye la bandera y solo el empaquetado beta la enciende", () => {
  const pkg = JSON.parse(readFileSync(path.join(electronDir, "package.json"), "utf8"));
  assert.ok(pkg.build.files.includes("beta.js"), "beta.js debe ir en el asar");
  assert.ok(pkg.build.files.includes("beta.json"), "beta.json debe ir en el asar");
  assert.ok(pkg.scripts["pack:beta"].includes("make-desktop-beta-flag.mjs"), "pack:beta enciende la bandera");
  assert.ok(pkg.scripts["dist:beta"].includes("make-desktop-beta-flag.mjs"), "dist:beta enciende la bandera");
  assert.ok(pkg.scripts["pack:beta"].includes("--off"), "pack:beta apaga la bandera al terminar");
  assert.ok(pkg.scripts["dist:beta"].includes("--off"), "dist:beta apaga la bandera al terminar");
  assert.ok(!pkg.scripts.pack.includes("make-desktop-beta-flag"), "pack (release) no toca la bandera");
  assert.ok(!pkg.scripts.dist.includes("make-desktop-beta-flag"), "dist (release) no toca la bandera");
  const rootPkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.ok(rootPkg.scripts["desktop:pack:beta"].includes("pack:beta"), "desktop:pack:beta existe en la raíz");
});

test("beta: el workflow detecta el tag beta, publica como prerelease y omite el MSIX sin firma", () => {
  const workflow = readFileSync(path.join(repoRoot, ".github", "workflows", "desktop-release.yml"), "utf8");
  assert.ok(workflow.includes("is_beta"), "el workflow detecta el tag beta");
  assert.ok(workflow.includes("*beta*"), "el tag beta se detecta por contener 'beta'");
  assert.ok(workflow.includes("--prerelease"), "la beta se publica como prerelease");
  assert.ok(workflow.includes("MSIX omitido"), "el MSIX se omite en beta sin firma");
  assert.ok(workflow.includes("--assert-off"), "en release se verifica que la bandera esté apagada");
  assert.ok(workflow.includes("make-desktop-beta-flag.mjs"), "el workflow usa el script de la bandera");
});
