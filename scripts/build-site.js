import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");

// Bloque 51: versión única de assets. Un solo lugar (ASSET_VERSION, en la
// raíz del repo): se sube el número cada vez que cambie un asset servido
// (un módulo /src/**/*.js, una hoja /src/**/*.css o un bundle /vendor/*).
// El build aplica ?v=<VERSION> solo en dist/; src/ queda limpio porque
// Node ESM no admite query strings en imports relativos de archivos y
// npm test se rompería (los tests importan directamente desde src/).
// El HTML se sirve con max-age=0, así que la URL versionada llega en la
// siguiente visita y es un fallo de caché en todos los niveles: quien
// visitó el sitio recientemente ya no ve los archivos viejos de 4 h.
// Esa ventana de 4 h la define vercel.json (Cache-Control de /src/* y
// /vendor/*); sin ella el navegador revalidaba el grafo entero en cada
// visita y la portada tardaba varios segundos en montar.
const assetVersion = readFileSync(path.join(root, "ASSET_VERSION"), "utf8").trim();
if (!/^\d+$/.test(assetVersion)) {
  throw new Error(`ASSET_VERSION inválido: ${JSON.stringify(assetVersion)} (se espera un entero)`);
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const directory of ["public", "src", "data", "docs"]) {
  const source = path.join(root, directory);
  if (existsSync(source)) cpSync(source, path.join(output, directory === "public" ? "" : directory), { recursive: true });
}
const vendor = path.join(output, "vendor");
mkdirSync(vendor, { recursive: true });
await build({
  stdin: {
    contents: 'export { createClient, AnamEvent } from "@anam-ai/js-sdk";\n',
    resolveDir: root,
    sourcefile: "anam-sdk-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "anam-sdk.js"),
  logLevel: "warning",
});
await build({
  stdin: {
    contents: 'export { extractDocumentText } from "./src/tutor/document-reader.js";\n',
    resolveDir: root,
    sourcefile: "document-reader-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "document-reader.js"),
  logLevel: "warning",
});
await build({
  stdin: {
    contents: 'export { parseFiles, parsearXML, enriquecerPagosConFacturas, parserLimits } from "./src/cfdi/parser.js";\n',
    resolveDir: root,
    sourcefile: "cfdi-parser-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "cfdi-parser.js"),
  logLevel: "warning",
});
await build({
  stdin: {
    contents: 'export { createClient } from "@supabase/supabase-js";\n',
    resolveDir: root,
    sourcefile: "supabase-client-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "supabase.js"),
  logLevel: "warning",
});
await build({
  stdin: {
    contents: 'export { read, write, utils } from "xlsx";\n',
    resolveDir: root,
    sourcefile: "reconciliation-xlsx-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "reconciliation-xlsx.js"),
  logLevel: "warning",
});
// Reparación del montaje (header en esqueleto): el grafo estático de
// src/main.js importa dos especificadores bare que el navegador NO
// resuelve sin importmap — "jszip" (src/tablas-hibrido/pagos/core/zip.js
// y src/cfdi/parser.js) y "fast-xml-parser" (src/cfdi/xml-dom.js) — y
// un solo specifier sin resolver aborta TODO el grafo: main.js nunca
// ejecuta y render() nunca corre (el esqueleto se queda para siempre).
// El mismo fallo ya estaba documentado en src/landing/cfdi-demo.js
// para el parser CFDI, que por eso se carga desde /vendor. Aquí se
// sigue ese mismo precedente: dos bundles autocontenidos en /vendor
// con exactamente las exportaciones que el grafo usa (JSZip como
// default; XMLParser y XMLValidator por nombre), y public/index.html
// lleva el importmap que los resuelve. NO se cambia ningún import en
// src/: en Node los bare se resuelven por node_modules y los tests
// importan directamente desde src/, así que tocarlos rompería el
// servidor (src/pagos/server.js usa el motor Fase 1 en Node) y la
// suite. Los bundles no llevan ?v= en el importmap (ver
// public/index.html): el hash CSP del mapa se calcula sobre sus bytes
// exactos y el SW los actualiza en segundo plano.
await build({
  stdin: {
    contents: 'export { default } from "jszip";\n',
    resolveDir: root,
    sourcefile: "jszip-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "jszip.js"),
  logLevel: "warning",
});
await build({
  stdin: {
    contents: 'export { XMLParser, XMLValidator } from "fast-xml-parser";\n',
    resolveDir: root,
    sourcefile: "fast-xml-parser-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: path.join(vendor, "fast-xml-parser.js"),
  logLevel: "warning",
});
cpSync(fileURLToPath(import.meta.resolve("pdfjs-dist/build/pdf.worker.mjs")), path.join(vendor, "pdf.worker.mjs"));

// --- Versionado de assets en dist/ (Bloque 51) ---
// Un specifier local es una ruta relativa .js/.mjs (./x.js, ../x.js) o una
// ruta absoluta de vendor (/vendor/x.js, /vendor/x.mjs). Los specifiers
// bare (jszip, xlsx, pdfjs-dist/...) y las URLs externas NO se tocan.
// Se versionan solo en posiciones de código: import/export estático
// (from "..."), import() dinámico, new URL("...", import.meta.url) —los
// workers se cargan así y la query NO se hereda de import.meta.url— y
// asignaciones de constantes de URL de vendor (CFDI_PARSER_VENDOR_URL,
// XLSX_VENDOR_URL, workerSrc de pdf.js). Un specifier que ya lleve query
// no se vuelve a versionar.
const LOCAL_SPECIFIER = String.raw`(?:\.{1,2}/[^'"]+\.m?js|/vendor/[^'"]+\.(?:js|mjs))`;
const JS_SPECIFIER_PATTERNS = [
  new RegExp(String.raw`(from\s+['"])(${LOCAL_SPECIFIER})(['"])`, "g"),
  new RegExp(String.raw`(import\s*\(\s*['"])(${LOCAL_SPECIFIER})(['"])`, "g"),
  new RegExp(String.raw`(new\s+URL\s*\(\s*['"])(${LOCAL_SPECIFIER})(['"])`, "g"),
  new RegExp(String.raw`(?<![=!])(=\s*['"])(${LOCAL_SPECIFIER})(['"])`, "g"),
];

function withVersion(specifier) {
  return specifier.includes("?") ? specifier : `${specifier}?v=${assetVersion}`;
}

function versionJsText(text) {
  let out = text;
  for (const pattern of JS_SPECIFIER_PATTERNS) {
    out = out.replace(pattern, (_match, prefix, specifier, suffix) => `${prefix}${withVersion(specifier)}${suffix}`);
  }
  return out;
}

function versionDistJs(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) versionDistJs(full);
    else if (entry.isFile() && entry.name.endsWith(".js")) {
      const text = readFileSync(full, "utf8");
      const versioned = versionJsText(text);
      if (versioned !== text) writeFileSync(full, versioned);
    }
  }
}

// Los bundles de /vendor son autocontenidos, salvo una referencia: el
// bundle de document-reader.js lleva dentro el workerSrc de pdf.js
// ("/vendor/pdf.worker.mjs"). Se versiona esa cadena para que el worker
// también se renueve cuando cambie el contenido del vendor.
const VENDOR_STRING = /(['"])(\/vendor\/[^'"]+\.(?:js|mjs))\1/g;
function versionVendorText(text) {
  return text.replace(VENDOR_STRING, (_match, quote, specifier) => `${quote}${withVersion(specifier)}${quote}`);
}

for (const entry of readdirSync(vendor, { withFileTypes: true })) {
  if (!entry.isFile() || !/\.(?:js|mjs)$/.test(entry.name)) continue;
  const full = path.join(vendor, entry.name);
  const text = readFileSync(full, "utf8");
  const versioned = versionVendorText(text);
  if (versioned !== text) writeFileSync(full, versioned);
}

function versionDistIndex() {
  const indexPath = path.join(output, "index.html");
  let html = readFileSync(indexPath, "utf8");
  // Todas las hojas locales /src/**/*.css con la misma versión (la
  // principal sustituye el ?v=48 fijo del Bloque 49) y la entrada
  // /src/main.js. No se tocan /analytics.js, /tutor-config.js, el CDN ni
  // los iconos.
  html = html.replace(/(href="\/src\/[^"]+?\.css)(\?v=\d+)?(")/g, (_m, prefix, _old, suffix) => `${prefix}?v=${assetVersion}${suffix}`);
  html = html.replace(/(src="\/src\/main\.js)(\?v=\d+)?(")/g, (_m, prefix, _old, suffix) => `${prefix}?v=${assetVersion}${suffix}`);
  writeFileSync(indexPath, html);
}

versionDistJs(path.join(output, "src"));
versionDistIndex();
console.log(`Sitio estático preparado en ${path.relative(root, output)} (assets v${assetVersion}).`);
