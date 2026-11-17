// ContaIA · Bloque 63: Fuses de Electron al empaquetar.
//
// Fija la configuración de fuses esperada en electron/package.json
// (electron-builder la aplica con @electron/fuses justo antes de
// firmar) y las dos condiciones que la hacen segura: Electron
// suficientemente nuevo para la integridad ASAR en Windows y sin uso
// de child_process.fork (que no funcionaría con runAsNode: false).
// Si alguien quita o afloja un fuse, o baja Electron a una versión
// vulnerable, este test falla.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronDir = path.join(repoRoot, "electron");

// La configuración exacta que debe llevar electron/package.json
// (build.electronFuses). Orden alfabético en el archivo; aquí el
// orden no importa (deepEqual ignora el orden de claves).
export const EXPECTED_ELECTRON_FUSES = {
  enableCookieEncryption: true,
  enableEmbeddedAsarIntegrityValidation: true,
  enableNodeCliInspectArguments: false,
  enableNodeOptionsEnvironmentVariable: false,
  grantFileProtocolExtraPrivileges: false,
  onlyLoadAppFromAsar: true,
  runAsNode: false,
};

test("fuses: la configuración de electron-builder es la esperada", () => {
  const pkg = JSON.parse(
    readFileSync(path.join(electronDir, "package.json"), "utf8"),
  );
  assert.deepEqual(pkg.build.electronFuses, EXPECTED_ELECTRON_FUSES);
});

test("fuses: @electron/fuses es dependencia directa (la usa el empaquetado y la verificación)", () => {
  const pkg = JSON.parse(
    readFileSync(path.join(electronDir, "package.json"), "utf8"),
  );
  assert.ok(
    pkg.devDependencies["@electron/fuses"],
    "falta @electron/fuses en devDependencies de electron/",
  );
});

function parseVersion(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  return { major, minor, patch };
}

function atLeast(version, [major, minor, patch]) {
  if (version.major !== major) return version.major > major;
  if (version.minor !== minor) return version.minor > minor;
  return version.patch >= patch;
}

test("fuses: Electron es nuevo para la integridad ASAR en Windows y sin el bypass CVE-2025-55305", () => {
  // La integridad ASAR en Windows exige Electron 30+; el bypass
  // CVE-2025-55305 afectaba a <35.7.5 / <36.8.1 / <37.3.1. Exigir
  // >=37.3.1 cubre ambas cosas (cualquier línea vulnerable o sin
  // parche queda fuera).
  const installed = JSON.parse(
    readFileSync(
      path.join(electronDir, "node_modules", "electron", "package.json"),
      "utf8",
    ),
  );
  assert.ok(
    atLeast(parseVersion(installed.version), [37, 3, 1]),
    `Electron instalado (${installed.version}) es anterior a 37.3.1: la integridad ASAR no es fiable en Windows`,
  );
});

test("fuses: el proceso principal no usa child_process.fork (incompatible con runAsNode: false)", () => {
  const sources = readdirSync(electronDir).filter((f) => f.endsWith(".js") || f.endsWith(".cjs"));
  assert.ok(sources.length > 0, "no se encontraron fuentes del proceso principal");
  for (const file of sources) {
    const content = readFileSync(path.join(electronDir, file), "utf8");
    assert.ok(
      !content.includes("child_process"),
      `${file} usa child_process: no funciona con runAsNode: false`,
    );
    assert.ok(
      !content.includes(".fork("),
      `${file} usa .fork(): no funciona con runAsNode: false`,
    );
  }
});
