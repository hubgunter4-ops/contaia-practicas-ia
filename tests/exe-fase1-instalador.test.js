import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ensureDataPath,
  isUsableDataPath,
  resolveDataPath,
} from "../beta/build/app/data-path.js";
import {
  BETA_BUILD_COMMAND,
  renderDownloadsSection,
} from "../src/downloads/downloads.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (relative) => readFileSync(path.join(root, relative), "utf8");
const packageJson = JSON.parse(readText("package.json"));

function sandbox() {
  const base = mkdtempSync(path.join(tmpdir(), "contaia-fase1-"));
  const appData = path.join(base, "AppData", "Roaming");
  const userData = path.join(appData, "ContaIA");
  mkdirSync(userData, { recursive: true });
  return { base, appData, userData };
}

test("carpeta de datos por defecto: sin puntero, %APPDATA%\\ContaIA\\", () => {
  const { appData, userData } = sandbox();
  const { dataPath, source } = resolveDataPath({ appDataDir: appData, userDataDir: userData });
  assert.equal(dataPath, path.join(appData, "ContaIA"));
  assert.equal(source, "default");
});

test("puntero config.json válido: se usa la carpeta elegida en el instalador", () => {
  const { appData, userData } = sandbox();
  writeFileSync(
    path.join(userData, "config.json"),
    JSON.stringify({ dataPath: "D:\\ContaIA-Data" }),
    "utf8"
  );
  const { dataPath, source } = resolveDataPath({ appDataDir: appData, userDataDir: userData });
  assert.equal(dataPath, "D:\\ContaIA-Data");
  assert.equal(source, "config.json");
});

test("puntero roto o con ruta prohibida: cae a la carpeta por defecto, nunca a la prohibida", () => {
  const { appData, userData } = sandbox();
  writeFileSync(path.join(userData, "config.json"), "{no-json", "utf8");
  assert.equal(resolveDataPath({ appDataDir: appData, userDataDir: userData }).source, "default");
  writeFileSync(
    path.join(userData, "config.json"),
    JSON.stringify({ dataPath: "C:\\Program Files\\ContaIA" }),
    "utf8"
  );
  const { dataPath } = resolveDataPath({ appDataDir: appData, userDataDir: userData });
  assert.equal(dataPath, path.join(appData, "ContaIA"));
});

test("rutas prohibidas del instalador (1.2): raíz C:\\, Program Files y Windows", () => {
  assert.equal(isUsableDataPath("C:\\"), false);
  assert.equal(isUsableDataPath("C:\\Program Files\\ContaIA"), false);
  assert.equal(isUsableDataPath("C:\\Program Files (x86)\\ContaIA"), false);
  assert.equal(isUsableDataPath("C:\\Windows\\ContaIA"), false);
  assert.equal(isUsableDataPath("D:\\ContaIA-Data"), true);
  assert.equal(isUsableDataPath("relativa\\ContaIA"), false);
  assert.equal(isUsableDataPath(""), false);
});

test("ensureDataPath crea la carpeta si falta y no borra lo que ya hay", () => {
  const { base } = sandbox();
  const target = path.join(base, "datos", "ContaIA");
  const existing = path.join(base, "datos-existentes");
  mkdirSync(existing, { recursive: true });
  writeFileSync(path.join(existing, "contaia.db"), "datos", "utf8");
  assert.equal(ensureDataPath(target), target);
  assert.equal(ensureDataPath(existing), existing);
  assert.equal(readFileSync(path.join(existing, "contaia.db"), "utf8"), "datos");
  rmSync(base, { recursive: true, force: true });
});

test("build:exe y BETA_BUILD_COMMAND son el mismo comando Inno Setup en dos pasos", () => {
  assert.equal(packageJson.scripts["build:exe"], BETA_BUILD_COMMAND);
  assert.match(BETA_BUILD_COMMAND, /--win dir/);
  assert.match(BETA_BUILD_COMMAND, /ISCC\.exe/);
  assert.match(BETA_BUILD_COMMAND, /installer\.iss/);
  assert.doesNotMatch(BETA_BUILD_COMMAND, /nsis/i);
});

test("electron-builder.beta.yml: target dir (Inno Setup), sin target NSIS", () => {
  const yml = readText("electron-builder.beta.yml");
  assert.match(yml, /target:\s*dir/);
  assert.match(yml, /win-unpacked/);
  // Sin target ni sección NSIS (el comentario puede nombrar NSIS al
  // explicar por qué el build es en dos pasos).
  assert.doesNotMatch(yml, /^\s*target:\s*nsis/m);
  assert.doesNotMatch(yml, /^nsis:/m);
});

test("installer.iss: pantalla de carpeta de datos, registro, puntero y aviso sin firmar", () => {
  const iss = readText("beta/build/app/installer.iss");
  assert.match(iss, /CreateInputDirPage/);
  assert.match(iss, /HKCU; Subkey: "Software\\ContaIA"/);
  assert.match(iss, /ValueName: "DataPath"/);
  assert.match(iss, /config\.json/);
  assert.match(iss, /Sin firmar · beta interna, solo pruebas/);
  assert.match(iss, /uninsneveruninstall/);
  assert.match(iss, /\{userappdata\}\\ContaIA/);
  assert.match(iss, /Program Files/);
  assert.match(iss, /win-unpacked/);
  assert.match(iss, /Contaia-Setup-0\.1\.0-beta\.1\.exe/);
});

test("tarjeta de Descargas: menciona Inno Setup y el aviso sin firmar, no NSIS", () => {
  const html = renderDownloadsSection({ user: { id: "user-1" }, file: null });
  assert.match(html, /Inno Setup/);
  assert.match(html, /Sin firmar/);
  assert.doesNotMatch(html, /NSIS/);
  assert.match(html, /ISCC\.exe/);
});
