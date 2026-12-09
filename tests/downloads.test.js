import test from "node:test";
import assert from "node:assert/strict";
import {
  BETA_BUILD_COMMAND,
  BETA_EXPECTED_SIZE_LABEL,
  BETA_INSTALLER_EXTERNAL_URL,
  BETA_INSTALLER_FILE,
  BETA_INSTALLER_FILENAME,
  BETA_INSTALLER_PATH,
  BETA_PLATFORM_LABEL,
  BETA_STATUS_PENDING,
  BETA_VERSION,
  formatDownloadSize,
  getInstallerDownloadHref,
  isValidInstallerFile,
  renderDownloadsSection,
  resolveDownloads,
} from "../src/downloads/downloads.js";

const USER = { id: "user-1", email: "prueba@contaia.site" };
const VALID_FILE = {
  href: BETA_INSTALLER_PATH,
  sizeBytes: 142902408,
  sha256: "a".repeat(64),
};
const VALID_EXTERNAL_FILE = {
  href: BETA_INSTALLER_PATH,
  externalHref: BETA_INSTALLER_EXTERNAL_URL,
  sizeBytes: 142902408,
  sha256: "a".repeat(64),
};
const VALID_EXTERNAL_HREF_FILE = {
  href: BETA_INSTALLER_EXTERNAL_URL,
  sizeBytes: 142902408,
  sha256: "a".repeat(64),
};

test("descriptor local válido: sigue validando y el enlace usa la ruta local", () => {
  assert.equal(isValidInstallerFile(VALID_FILE), true);
  assert.equal(getInstallerDownloadHref(VALID_FILE), BETA_INSTALLER_PATH);
  const state = resolveDownloads({ user: USER, file: VALID_FILE });
  assert.equal(state.status, "ready");
  const html = renderDownloadsSection({ user: USER, file: VALID_FILE });
  assert.ok(html.includes(`href="${BETA_INSTALLER_PATH}"`));
  assert.doesNotMatch(html, /github\.com/);
});

test("descriptor externo válido: valida y el enlace usa la URL de la Release", () => {
  assert.equal(
    BETA_INSTALLER_EXTERNAL_URL,
    "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe",
  );
  for (const file of [VALID_EXTERNAL_FILE, VALID_EXTERNAL_HREF_FILE]) {
    assert.equal(isValidInstallerFile(file), true, JSON.stringify(file));
    assert.equal(getInstallerDownloadHref(file), BETA_INSTALLER_EXTERNAL_URL);
    const state = resolveDownloads({ user: USER, file });
    assert.equal(state.gated, false);
    assert.equal(state.status, "ready");
    assert.deepEqual(state.file, file);
    const html = renderDownloadsSection({ user: USER, file });
    assert.match(html, /Listo para descargar/);
    assert.ok(html.includes(`href="${BETA_INSTALLER_EXTERNAL_URL}"`));
    assert.doesNotMatch(html, new RegExp(`href="${BETA_INSTALLER_PATH.replace(/\//g, "\\/")}"`));
    assert.ok(html.includes(`download="${BETA_INSTALLER_FILENAME}"`));
  }
});

test("gating sin sesión con descriptor externo: no revela el archivo ni su URL", () => {
  const state = resolveDownloads({ user: null, file: VALID_EXTERNAL_FILE });
  assert.equal(state.gated, true);
  assert.equal(state.status, "login-required");
  assert.equal(state.file, null);
  const html = renderDownloadsSection({ user: null, file: VALID_EXTERNAL_FILE });
  assert.match(html, /Inicia sesión para descargar/);
  assert.doesNotMatch(html, /github\.com/);
  assert.doesNotMatch(html, /releases\/download/);
  assert.doesNotMatch(html, /Contaia-Setup-0\.1\.0-beta\.1\.exe/);
  assert.doesNotMatch(html, /download="/);
});

test("un href externo inválido sigue rechazándose", () => {
  for (const bad of [
    { ...VALID_FILE, externalHref: "https://ejemplo.com/Contaia-Setup.exe" },
    { ...VALID_FILE, externalHref: "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.2/Contaia-Setup-0.1.0-beta.1.exe" },
    { ...VALID_FILE, externalHref: "https://github.com/otro-usuario/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe" },
    { ...VALID_FILE, externalHref: "http://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe" },
    { ...VALID_FILE, externalHref: "" },
    { ...VALID_FILE, externalHref: 123 },
    { href: "https://ejemplo.com/Contaia-Setup.exe", sizeBytes: 142902408, sha256: "a".repeat(64) },
    { href: "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Otro.exe", sizeBytes: 142902408, sha256: "a".repeat(64) },
  ]) {
    assert.equal(isValidInstallerFile(bad), false, JSON.stringify(bad));
    assert.equal(getInstallerDownloadHref(bad), null);
    assert.equal(resolveDownloads({ user: USER, file: bad }).status, "pending");
    assert.doesNotMatch(renderDownloadsSection({ user: USER, file: bad }), /Listo para descargar/);
    assert.doesNotMatch(renderDownloadsSection({ user: USER, file: bad }), /github\.com\/hubgunter4-ops/);
  }
});

test("sin sesión la sección está cerrada: pide iniciar sesión y no muestra ningún enlace al instalador", () => {
  const state = resolveDownloads({ user: null, file: VALID_FILE });
  assert.equal(state.gated, true);
  assert.equal(state.status, "login-required");
  assert.equal(state.file, null);
  const html = renderDownloadsSection({ user: null, file: VALID_FILE });
  assert.match(html, /Inicia sesión para descargar/);
  assert.match(html, /data-action="auth-toggle"/);
  assert.doesNotMatch(html, new RegExp(`href="${BETA_INSTALLER_PATH.replace(/\//g, "\\/")}"`));
  assert.doesNotMatch(html, /download="/);
  assert.doesNotMatch(html, /En construcción/);
});

test("sin sesión y sin archivo tampoco se revela el instalador", () => {
  const html = renderDownloadsSection({ user: null });
  assert.match(html, /Inicia sesión para descargar/);
  assert.doesNotMatch(html, /Contaia-Setup-0\.1\.0-beta\.1\.exe/);
});

test("con sesión y sin archivo real: estado pendiente, sin enlace roto", () => {
  const state = resolveDownloads({ user: USER, file: null });
  assert.equal(state.gated, false);
  assert.equal(state.status, "pending");
  assert.equal(state.file, null);
  const html = renderDownloadsSection({ user: USER, file: null });
  assert.match(html, /En construcción — pendiente del build en Windows/);
  assert.match(html, /0\.1\.0-beta\.1/);
  assert.match(html, /Windows 10\/11 de 64 bits/);
  assert.match(html, /Sin firmar/);
  assert.match(html, /del orden de 150–160 MB/);
  assert.match(html, /npx electron-builder/);
  assert.doesNotMatch(html, new RegExp(`href="${BETA_INSTALLER_PATH.replace(/\//g, "\\/")}"`));
  assert.doesNotMatch(html, /[0-9a-f]{64}/);
});

test("con archivo válido: estado listo, enlace con tamaño y sha256", () => {
  const state = resolveDownloads({ user: USER, file: VALID_FILE });
  assert.equal(state.gated, false);
  assert.equal(state.status, "ready");
  assert.deepEqual(state.file, VALID_FILE);
  const html = renderDownloadsSection({ user: USER, file: VALID_FILE });
  assert.match(html, /Listo para descargar/);
  assert.match(html, new RegExp(`href="${BETA_INSTALLER_PATH.replace(/\//g, "\\/")}"`));
  assert.match(html, new RegExp(`download="${BETA_INSTALLER_FILENAME}"`));
  assert.match(html, /SHA-256/);
  assert.match(html, new RegExp("a".repeat(64)));
  assert.match(html, /136\.3 MB/);
});

test("un archivo sin hash real no activa el enlace", () => {
  for (const bad of [
    { ...VALID_FILE, sha256: "no-es-un-hash" },
    { ...VALID_FILE, sha256: "A".repeat(64) },
    { ...VALID_FILE, sha256: "" },
    { ...VALID_FILE, href: "https://ejemplo.com/Contaia-Setup.exe" },
    { ...VALID_FILE, href: "/downloads/otro.exe" },
    { ...VALID_FILE, sizeBytes: 0 },
    { ...VALID_FILE, sizeBytes: -5 },
    null,
    "no-un-objeto",
  ]) {
    assert.equal(isValidInstallerFile(bad), false, JSON.stringify(bad));
    assert.equal(resolveDownloads({ user: USER, file: bad }).status, "pending");
    assert.doesNotMatch(renderDownloadsSection({ user: USER, file: bad }), /Listo para descargar/);
  }
});

test("el estado resuelto está congelado y no inventa archivo", () => {
  assert.deepEqual(BETA_INSTALLER_FILE, {
    href: "/downloads/Contaia-Setup-0.1.0-beta.1.exe",
    externalHref: "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe",
    sizeBytes: 161662764,
    sha256: "62dae6af0803b2b6a67c0a17a65b64214e9ba6813c34d8f891b31e311ae5affb",
  });
  assert.ok(isValidInstallerFile(BETA_INSTALLER_FILE));
  assert.equal(getInstallerDownloadHref(BETA_INSTALLER_FILE), BETA_INSTALLER_EXTERNAL_URL);
  assert.ok(renderDownloadsSection({ user: USER }).includes(`href="${BETA_INSTALLER_EXTERNAL_URL}"`));
  assert.equal(resolveDownloads({ user: USER }).status, "ready");
  assert.equal(BETA_VERSION, "0.1.0-beta.1");
  assert.equal(BETA_INSTALLER_FILENAME, "Contaia-Setup-0.1.0-beta.1.exe");
  assert.equal(BETA_INSTALLER_PATH, "/downloads/Contaia-Setup-0.1.0-beta.1.exe");
  assert.equal(BETA_PLATFORM_LABEL, "Windows 10/11 de 64 bits");
  assert.equal(BETA_EXPECTED_SIZE_LABEL, "del orden de 150–160 MB");
  assert.equal(BETA_STATUS_PENDING, "En construcción — pendiente del build en Windows");
  assert.match(BETA_BUILD_COMMAND, /electron-builder.*--win dir/);
  assert.match(BETA_BUILD_COMMAND, /ISCC\.exe.*installer\.iss/);
  assert.doesNotMatch(BETA_BUILD_COMMAND, /nsis/i);
  assert.ok(Object.isFrozen(resolveDownloads({ user: USER })));
  assert.ok(Object.isFrozen(resolveDownloads({ user: USER, file: VALID_FILE }).file));
});

test("el tamaño se formatea en MB y sin tamaño válido dice que no está disponible", () => {
  assert.equal(formatDownloadSize(142902408), "136.3 MB");
  assert.equal(formatDownloadSize(104857600), "100 MB");
  assert.equal(formatDownloadSize(0), "tamaño no disponible");
  assert.equal(formatDownloadSize(Number.NaN), "tamaño no disponible");
});
