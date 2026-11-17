// ContaIA · Bloque 63: paquete MSIX para Windows (electron-builder 26).
//
// En electron-builder 26 NO existe un target "msix" separado: el
// target es "appx" y produce el paquete con el formato MSIX (el mismo
// contenedor APPX/MSIX de Windows 10 1809+; la extensión es .appx).
// El target se construye JUNTO al NSIS actual, nunca en su lugar, y
// solo con firma: require-msix-signing.mjs falla antes de empaquetar
// si no hay certificado configurado.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidCapabilityName } from "../electron/node_modules/app-builder-lib/out/targets/AppxCapabilities.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronDir = path.join(repoRoot, "electron");
const pkg = JSON.parse(readFileSync(path.join(electronDir, "package.json"), "utf8"));

// Capacidades explícitas del manifiesto MSIX: solo lo que la app usa.
// runFullTrust es obligatoria para apps Electron (sin ella no corre);
// internetClient es la salida a la API de contaia.site y Supabase.
// Nada más: el almacenamiento local no necesita capacidad, y con
// runFullTrust la app corre como proceso Win32 de confianza plena,
// así que Chromium accede a cámara/micrófono (Anam) por Win32 sin
// capacidades de dispositivo UWP.
export const EXPECTED_MSIX_CAPABILITIES = ["runFullTrust", "internetClient"];

test("msix: la configuración appx existe con las capacidades exactas", () => {
  const appx = pkg.build.appx;
  assert.ok(appx, "falta build.appx en electron/package.json");
  assert.deepEqual(appx.capabilities, EXPECTED_MSIX_CAPABILITIES);
  assert.equal(appx.displayName, "ContaIA");
  assert.equal(appx.publisherDisplayName, "ContaIA");
  assert.equal(appx.languages[0], "es-MX", "el idioma por defecto del paquete debe ser es-MX");
});

test("msix: cada capacidad es válida en electron-builder y no hay extras", () => {
  for (const capability of pkg.build.appx.capabilities) {
    assert.ok(isValidCapabilityName(capability), `${capability} no es una capacidad válida de electron-builder`);
  }
});

test("msix: identityName y applicationId cumplen el formato del manifiesto", () => {
  // Cada campo separado por puntos debe empezar por una letra ASCII.
  const field = "[A-Za-z][A-Za-z0-9]*";
  const pattern = new RegExp(`^${field}(\\.${field})*$`);
  assert.match(pkg.build.appx.identityName, pattern);
  assert.match(pkg.build.appx.applicationId, pattern);
});

test("msix: el target NSIS sigue siendo el predeterminado (MSIX nunca se construye por defecto)", () => {
  assert.deepEqual(pkg.build.win.target, "nsis");
  assert.ok(pkg.scripts["dist:msix"], "falta el script dist:msix");
  assert.match(pkg.scripts["dist:msix"], /require-msix-signing\.mjs/);
  assert.match(pkg.scripts["dist:msix"], /electron-builder --win appx/);
});

test("msix: los módulos nuevos del proceso principal están en build.files", () => {
  // electron-builder solo empaqueta los archivos listados: si un
  // módulo importado por main.js no está aquí, la app instalada no
  // arranca (error de módulo no encontrado dentro del asar).
  const mainJs = readFileSync(path.join(electronDir, "main.js"), "utf8");
  const preload = readFileSync(path.join(electronDir, "preload.cjs"), "utf8");
  const imports = new Set();
  for (const source of [mainJs, preload]) {
    for (const match of source.matchAll(/(?:from\s+["']|require\(["'])\.\/([^"']+)["']/g)) {
      imports.add(match[1]);
    }
  }
  assert.ok(imports.size > 0, "no se encontraron imports locales en main.js/preload.cjs");
  for (const file of imports) {
    assert.ok(pkg.build.files.includes(file), `${file} lo importa main.js/preload.cjs pero no está en build.files`);
  }
});

const SIGNING_ENV_VARS = [
  "WIN_CSC_LINK",
  "CSC_LINK",
  "CSC_KEY_PASSWORD",
  "AZURE_TRUSTED_SIGNING_ENDPOINT",
  "AZURE_TRUSTED_SIGNING_ACCOUNT",
  "AZURE_TRUSTED_SIGNING_PROFILE",
  "AZURE_TENANT_ID",
  "AZURE_CLIENT_ID",
  "AZURE_CLIENT_SECRET",
];

function runGate(extraEnv) {
  const env = { ...process.env };
  for (const name of SIGNING_ENV_VARS) delete env[name];
  Object.assign(env, extraEnv);
  return spawnSync("node", [path.join(electronDir, "require-msix-signing.mjs")], {
    env,
    encoding: "utf8",
  });
}

test("msix: sin firma, el gate falla de forma honesta (nunca un MSIX sin firmar)", () => {
  const result = runGate({});
  assert.notEqual(result.status, 0, "el gate debe fallar sin firma configurada");
  assert.match(result.stderr, /MSIX sin firma/);
});

test("msix: con Azure Trusted Signing configurado, el gate pasa", () => {
  const result = runGate({
    AZURE_TRUSTED_SIGNING_ENDPOINT: "https://example.com",
    AZURE_TRUSTED_SIGNING_ACCOUNT: "cuenta",
    AZURE_TRUSTED_SIGNING_PROFILE: "perfil",
    AZURE_TENANT_ID: "tenant",
    AZURE_CLIENT_ID: "cliente",
    AZURE_CLIENT_SECRET: "secreto",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /modo azure/);
});

test("msix: con certificado .pfx existente, el gate pasa; sin el archivo, falla", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "contaia-msix-"));
  try {
    const certPath = path.join(dir, "cert.pfx");
    writeFileSync(certPath, "falso");
    const ok = runGate({ WIN_CSC_LINK: certPath, CSC_KEY_PASSWORD: "clave" });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /modo file/);
    const missing = runGate({ WIN_CSC_LINK: path.join(dir, "no-existe.pfx"), CSC_KEY_PASSWORD: "clave" });
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /MSIX sin firma/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
