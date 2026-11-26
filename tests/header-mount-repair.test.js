// Reparación del montaje (header en esqueleto): la app no montaba
// porque el grafo estático de src/main.js importa dos especificadores
// bare que el navegador NO resuelve sin importmap — "jszip"
// (src/tablas-hibrido/pagos/core/zip.js, src/cfdi/parser.js) y
// "fast-xml-parser" (src/cfdi/xml-dom.js). Un solo specifier sin
// resolver aborta TODO el grafo: main.js nunca ejecuta, render()
// nunca corre y el encabezado queda en esqueleto para siempre, sin
// error visible en la página (el error solo va a la consola).
// En Node los bare se resuelven por node_modules y en jsdom con el
// bundle real también, así que ni los tests ni el barrido por curl lo
// vieron: hacía falta mirar el grafo con las reglas del navegador.
//
// La reparación (tres piezas, ninguna toca src/):
//   1. scripts/build-site.js genera dos bundles en /vendor
//      (jszip.js, fast-xml-parser.js) con exactamente las
//      exportaciones que el grafo usa.
//   2. public/index.html lleva un importmap en <head> que los
//      resuelve (sin ?v=, para que el hash CSP sea estable).
//   3. vercel.json añade el hash sha256 del importmap a script-src
//      (sin él, la CSP bloquearía el script en línea) y sirve /sw.js
//      con max-age=0, y public/sw.js sube a contaia-v3 y recarga una
//      vez las pestañas abiertas para que tomen el HTML nuevo.
//
// Estos tests son la guardia de regresión: si un paso futuro añade
// otro bare al grafo, el test "cada bare del grafo está en el
// importmap" falla antes de que llegue a producción. Ninguna cifra
// del fixture del video aparece aquí (el ZIP solo se usa para
// comprobar que JSZip.loadAsync abre un archivo real).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const indexHtml = readFileSync(join(root, "public/index.html"), "utf8");
const vercelJson = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
const buildSite = readFileSync(join(root, "scripts/build-site.js"), "utf8");
const swJs = readFileSync(join(root, "public/sw.js"), "utf8");

function extraerImportmap(html) {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, "public/index.html debe llevar un <script type=\"importmap\">");
  return { contenido: m[1], mapa: JSON.parse(m[1]) };
}

const { contenido: contenidoImportmap, mapa: importmap } = extraerImportmap(indexHtml);

function esBare(specifier) {
  return !specifier.startsWith(".") && !specifier.startsWith("/") && !/^[a-z][a-z0-9+.-]*:/i.test(specifier);
}

const SPECIFIER_RE = /(?:import\s+(?:[^'"]*?\s+from\s+)?|export\s+(?:[^'"]*?\s+from\s+)?|import\s*\(\s*)['"]([^'"]+)['"]/g;

function specifiersDeArchivo(ruta) {
  const texto = readFileSync(ruta, "utf8");
  const encontrados = new Set();
  for (const m of texto.matchAll(SPECIFIER_RE)) encontrados.add(m[1]);
  return encontrados;
}

// El grafo que el navegador carga: entradas de esbuild bajo src/.
// (Los archivos bajo node_modules son dependencias transitivas que
// esbuild ya resolvió dentro de los bundles: el navegador nunca los ve.)
async function archivosDelGrafo() {
  const resultado = await build({
    entryPoints: [join(root, "src/main.js")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    nodePaths: [join(root, "node_modules")],
    external: ["/vendor/*"],
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  return Object.keys(resultado.metafile.inputs)
    .filter((entrada) => !entrada.includes("node_modules/"))
    .map((entrada) => resolve(root, entrada));
}

async function bareDelGrafo() {
  const bare = new Set();
  for (const archivo of await archivosDelGrafo()) {
    for (const specifier of specifiersDeArchivo(archivo)) {
      if (esBare(specifier)) bare.add(specifier);
    }
  }
  return bare;
}

test("importmap: existe, es JSON válido y mapea los dos bare del grafo", async () => {
  const bare = await bareDelGrafo();
  assert.deepEqual([...bare].sort(), ["fast-xml-parser", "jszip"]);
  assert.deepEqual(Object.keys(importmap.imports).sort(), [...bare].sort());
  assert.equal(importmap.imports["jszip"], "/vendor/jszip.js");
  assert.equal(importmap.imports["fast-xml-parser"], "/vendor/fast-xml-parser.js");
  // Sin ?v=: el hash CSP se calcula sobre estos bytes exactos y el SW
  // actualiza los bundles en segundo plano.
  for (const url of Object.values(importmap.imports)) {
    assert.ok(!url.includes("?"), `el importmap no lleva ?v=: ${url}`);
  }
});

test("importmap: va en <head> y antes de cualquier script de módulo", () => {
  const head = indexHtml.slice(0, indexHtml.indexOf("</head>"));
  assert.ok(head.includes('<script type="importmap">'), "el importmap va dentro de <head>");
  assert.ok(!head.includes('type="module"'), "ningún módulo se carga antes del importmap");
  assert.ok(indexHtml.indexOf('type="importmap"') < indexHtml.indexOf("/src/main.js"), "el importmap precede a main.js");
});

test("CSP: script-src lleva el hash sha256 exacto del importmap", () => {
  const csp = vercelJson.headers
    .find((regla) => regla.source === "/(.*)")
    .headers.find((h) => h.key === "Content-Security-Policy").value;
  const esperado = `'sha256-${createHash("sha256").update(contenidoImportmap, "utf8").digest("base64")}'`;
  assert.ok(csp.includes(esperado), `script-src debe llevar ${esperado}`);
});

test("CSP: el módulo de seguridad lleva el mismo hash (vercel.json y headers.js no pueden divergir)", async () => {
  const { CONTENT_SECURITY_POLICY } = await import("../src/security/headers.js");
  const esperado = `'sha256-${createHash("sha256").update(contenidoImportmap, "utf8").digest("base64")}'`;
  assert.ok(CONTENT_SECURITY_POLICY.includes(esperado), `headers.js debe llevar ${esperado}`);
  assert.ok(CONTENT_SECURITY_POLICY.includes("'self'"), "headers.js mantiene 'self' en script-src");
});

test("vercel.json: /sw.js se sirve con max-age=0 (la actualización del SW no espera 4 h)", () => {
  const regla = vercelJson.headers.find((r) => r.source === "/sw.js");
  assert.ok(regla, "falta la regla de cabeceras para /sw.js");
  const cache = regla.headers.find((h) => h.key === "Cache-Control");
  assert.ok(cache && cache.value.includes("max-age=0"), "Cache-Control de /sw.js debe llevar max-age=0");
});

test("service worker: versión v3, cáscara con los bundles y recarga de pestañas en activate", () => {
  assert.ok(swJs.includes('const CACHE_NAME = "contaia-v3"'), "CACHE_NAME debe ser contaia-v3");
  assert.ok(!swJs.includes('const CACHE_NAME = "contaia-v2"'), "no debe quedar rastro de contaia-v2");
  assert.ok(swJs.includes('"/vendor/jszip.js"'), "la cáscara debe precachear /vendor/jszip.js");
  assert.ok(swJs.includes('"/vendor/fast-xml-parser.js"'), "la cáscara debe precachear /vendor/fast-xml-parser.js");
  assert.ok(swJs.includes("skipWaiting()"), "install debe seguir llamando a skipWaiting()");
  assert.ok(swJs.includes("clients.claim()"), "activate debe seguir llamando a clients.claim()");
  assert.ok(swJs.includes("client.navigate(client.url)"), "activate debe recargar las pestañas abiertas a su misma URL");
  assert.ok(swJs.includes('matchAll({ type: "window"'), "la recarga debe cubrir las pestañas (window clients)");
});

test("build: cada URL del importmap la genera un entry de build-site.js", () => {
  assert.ok(buildSite.includes('export { default } from "jszip"'), "falta el entry de jszip en build-site.js");
  assert.ok(buildSite.includes('outfile: path.join(vendor, "jszip.js")'), "falta el outfile de jszip.js");
  assert.ok(buildSite.includes('export { XMLParser, XMLValidator } from "fast-xml-parser"'), "falta el entry de fast-xml-parser en build-site.js");
  assert.ok(buildSite.includes('outfile: path.join(vendor, "fast-xml-parser.js")'), "falta el outfile de fast-xml-parser.js");
});

test("build real: los dos bundles existen, exportan lo que el grafo usa y el grafo de dist/ resuelve con reglas de navegador", async () => {
  execFileSync(process.execPath, ["scripts/build-site.js"], { cwd: root, timeout: 120000, stdio: "pipe" });
  const dist = join(root, "dist");
  const jszipPath = join(dist, "vendor/jszip.js");
  const fxpPath = join(dist, "vendor/fast-xml-parser.js");
  assert.ok(existsSync(jszipPath), "el build debe generar dist/vendor/jszip.js");
  assert.ok(existsSync(fxpPath), "el build debe generar dist/vendor/fast-xml-parser.js");

  const { default: JSZip } = await import(pathToFileURL(jszipPath).href);
  assert.equal(typeof JSZip, "function", "el bundle jszip debe exportar JSZip como default");
  assert.equal(typeof JSZip.loadAsync, "function", "JSZip.loadAsync debe existir");
  const zip = await JSZip.loadAsync(readFileSync(join(root, "tests/fixtures/pagos-demo.zip")));
  assert.ok(Object.keys(zip.files).length > 0, "JSZip debe abrir un ZIP real");

  const fxp = await import(pathToFileURL(fxpPath).href);
  assert.equal(typeof fxp.XMLParser, "function", "el bundle debe exportar XMLParser");
  assert.equal(typeof fxp.XMLValidator.validate, "function", "el bundle debe exportar XMLValidator.validate");
  assert.equal(fxp.XMLValidator.validate("<a/>"), true);
  assert.equal(new fxp.XMLParser({ ignoreAttributes: false }).parse("<a b=\"1\"/>").a["@_b"], "1");

  // El importmap sobrevive al build (versionDistIndex no lo toca) y
  // sigue sin ?v=.
  const distIndex = readFileSync(join(dist, "index.html"), "utf8");
  const { mapa: mapaDist } = extraerImportmap(distIndex);
  assert.deepEqual(mapaDist.imports, importmap.imports);
  assert.ok(/contaia-v3/.test(readFileSync(join(dist, "sw.js"), "utf8")), "dist/sw.js debe llevar contaia-v3");

  // Auditoría con reglas de navegador sobre el grafo ya construido:
  // relativo -> el archivo debe existir en dist/; /vendor/* -> debe
  // existir en dist/; bare -> debe estar en el importmap y su bundle
  // debe existir en dist/. Un solo import sin resolver es el fallo
  // que dejaba el encabezado en esqueleto.
  const sinResolver = [];
  const visitados = new Set();
  const cola = [join(dist, "src/main.js")];
  while (cola.length > 0) {
    const archivo = cola.shift();
    if (visitados.has(archivo)) continue;
    visitados.add(archivo);
    if (!existsSync(archivo)) {
      sinResolver.push(`falta el archivo ${archivo}`);
      continue;
    }
    for (let specifier of specifiersDeArchivo(archivo)) {
      specifier = specifier.split("?")[0];
      if (esBare(specifier)) {
        const url = importmap.imports[specifier];
        if (!url) sinResolver.push(`${archivo}: bare sin resolver "${specifier}"`);
        else if (!existsSync(join(dist, url))) sinResolver.push(`${archivo}: bundle del importmap no existe: ${url}`);
      } else if (specifier.startsWith("/")) {
        // /vendor/* es un bundle preconstruido: basta con que exista;
        // su contenido ya se verifica importándolo arriba.
        if (!existsSync(join(dist, specifier))) sinResolver.push(`${archivo}: no existe ${specifier}`);
      } else {
        const destino = resolve(dirname(archivo), specifier);
        if (!existsSync(destino)) sinResolver.push(`${archivo}: no existe ${specifier}`);
        else if (destino.endsWith(".js") || destino.endsWith(".mjs")) cola.push(destino);
      }
    }
  }
  assert.ok(visitados.size > 100, `el grafo auditado debe ser grande (fueron ${visitados.size} módulos)`);
  assert.deepEqual(sinResolver, [], `imports sin resolver con reglas de navegador: ${sinResolver.join("; ")}`);
});
