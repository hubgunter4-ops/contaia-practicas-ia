import test from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const dist = path.join(projectRoot, "dist");
const assetVersion = readFileSync(path.join(projectRoot, "ASSET_VERSION"), "utf8").trim();

// Este archivo corre el build real (una sola vez) y verifica su salida.
// Es el único test que reconstruye dist/; los demás tests leen src/ o
// public/ y no dependen del contenido de dist/ salvo comprobar que existe.
// No reconstruye dist/ si ya está construido para la versión vigente:
// el build borra dist/ al inicio y, con los archivos de test corriendo en
// paralelo, una reconstrucción a mitad de la suite dejaba el bundle sin
// versionar justo cuando otro test lo leía (flaky, Bloque 51 workerSrc).
// Si dist/ falta o está desfasado, se construye como antes.
const distIndex = path.join(dist, "index.html");
const distFresh = existsSync(distIndex)
  && readFileSync(distIndex, "utf8").includes(`/src/main.js?v=${assetVersion}`);
if (!distFresh) {
  execFileSync("node", ["scripts/build-site.js"], { cwd: projectRoot, stdio: "pipe" });
}

const indexHtml = readFileSync(path.join(dist, "index.html"), "utf8");
const v = assetVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const relJs = (name) => new RegExp(`from "[^"]*${name}\\.js\\?v=${v}"`);

test("Bloque 51: la versión tiene una única fuente (ASSET_VERSION)", () => {
  assert.match(assetVersion, /^\d+$/, "ASSET_VERSION debe ser un entero");
  assert.ok(Number(assetVersion) >= 51, "la versión debe ser al menos la del Bloque 51");
});

test("Bloque 51: dist/index.html referencia main.js y styles.css con la misma versión", () => {
  const mainMatch = indexHtml.match(/src="\/src\/main\.js\?v=(\d+)"/);
  const stylesMatch = indexHtml.match(/href="\/src\/styles\.css\?v=(\d+)"/);
  assert.ok(mainMatch, "dist/index.html debe referenciar /src/main.js?v=N");
  assert.ok(stylesMatch, "dist/index.html debe referenciar /src/styles.css?v=N");
  assert.equal(mainMatch[1], stylesMatch[1], "main.js y styles.css deben compartir versión");
  assert.equal(mainMatch[1], assetVersion, "la versión de dist/index.html debe ser ASSET_VERSION");
  // Bloque 57: boot.js (primer pintado, en <head>) también lleva la versión única.
  const bootMatch = indexHtml.match(/src="\/src\/boot\.js\?v=(\d+)"/);
  assert.ok(bootMatch, "dist/index.html debe referenciar /src/boot.js?v=N");
  assert.equal(bootMatch[1], assetVersion, "boot.js debe llevar ASSET_VERSION");
  // Todas las hojas locales /src/**/*.css llevan la misma versión.
  const cssLinks = [...indexHtml.matchAll(/href="(\/src\/[^"]+?\.css\?v=(\d+))"/g)];
  assert.ok(cssLinks.length >= 2, "dist/index.html debe tener hojas /src/*.css versionadas");
  for (const [, url, version] of cssLinks) assert.equal(version, assetVersion, `${url} no lleva la versión única`);
});

test("Bloque 51: una muestra de dist/src lleva specifiers relativos versionados", () => {
  const samples = [
    // Entrada y panel de herramientas (la landing y las fichas leen de aquí).
    ["src/main.js", /from "\.\/[^"]+\.js\?v=/],
    ["src/tools/panel.js", relJs("catalog")],
    // Archivos del Bloque 50: su contenido debe llegar ya en la siguiente visita.
    ["src/diot/workspace.js", relJs("exporter")],
    ["src/workpapers/workspace.js", relJs("demo-data")],
    // Workers: la query no se hereda de import.meta.url, así que la URL
    // del worker lleva su propia versión.
    ["src/app/worker-bridge.js", new RegExp(`new URL\\("\\.\\./workers/cfdi-parser\\.worker\\.js\\?v=${v}", import\\.meta\\.url\\)`)],
    // Vendor: la URL del bundle lleva la versión; al cambiar el bundle,
    // el navegador lo vuelve a pedir.
    ["src/landing/cfdi-demo.js", new RegExp(`"/vendor/cfdi-parser\\.js\\?v=${v}"`)],
    ["src/reconciliation/parser.js", new RegExp(`"/vendor/reconciliation-xlsx\\.js\\?v=${v}"`)],
    ["src/tutor/document-reader.js", new RegExp(`"/vendor/pdf\\.worker\\.mjs\\?v=${v}"`)],
    ["src/cfdi/workspace.js", new RegExp(`import\\("/vendor/[^"]+\\.js\\?v=${v}"\\)`)],
  ];
  for (const [rel, pattern] of samples) {
    const file = path.join(dist, rel);
    assert.ok(existsSync(file), `falta ${rel} en dist/`);
    const text = readFileSync(file, "utf8");
    assert.match(text, pattern, `${rel} no lleva specifiers versionados con v=${assetVersion}`);
    // Cada specifier versionado de la muestra lleva exactamente la versión única.
    for (const found of text.matchAll(/(?:\.{1,2}\/[^'"]*\.m?js|\/vendor\/[^'"]*\.(?:js|mjs))\?v=(\d+)/g)) {
      assert.equal(found[1], assetVersion, `${rel} tiene ?v=${found[1]} distinto de ASSET_VERSION`);
    }
  }
  // Sin doble versionado en la entrada.
  const main = readFileSync(path.join(dist, "src/main.js"), "utf8");
  assert.doesNotMatch(main, /\?v=\d+\?v=/, "main.js tiene specifiers con doble versión");
});

test("Bloque 51: ningún specifier de src/ lleva ?v= (src/ queda limpio)", () => {
  // Node ESM no admite query strings en imports relativos de archivos;
  // el versionado se aplica solo en dist/, en tiempo de build. La única
  // aparición de "?v=" en src/ es un ID de vídeo de YouTube dentro de los
  // datos de conocimiento (src/knowledge-data.js), que no es un specifier.
  const specifierWithVersion = /['"](?:\.{1,2}\/[^'"]*\.m?js\?v=|\/vendor\/[^'"]*\.(?:js|mjs)\?v=)/;
  const offenders = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".js")) {
        if (specifierWithVersion.test(readFileSync(full, "utf8"))) offenders.push(path.relative(projectRoot, full));
      }
    }
  }
  walk(path.join(projectRoot, "src"));
  assert.deepEqual(offenders, [], "estos archivos de src/ tienen specifiers con ?v=");
});

test("Bloque 51: el bundle de document-reader versiona su workerSrc de pdf.js", () => {
  // El workerSrc vive dentro del bundle generado por esbuild, no solo en
  // src/tutor/document-reader.js: si el bundle no lo versionara, el worker
  // de PDF seguiría pidiéndose sin versión aunque el bundle cambiara.
  const bundle = readFileSync(path.join(dist, "vendor/document-reader.js"), "utf8");
  assert.match(bundle, new RegExp(`"/vendor/pdf\\.worker\\.mjs\\?v=${v}"`));
  assert.ok(statSync(path.join(dist, "vendor/pdf.worker.mjs")).isFile(), "falta dist/vendor/pdf.worker.mjs");
});
