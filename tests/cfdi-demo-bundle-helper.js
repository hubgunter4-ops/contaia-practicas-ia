// Ayuda para los tests de la demo CFDI: empaqueta el parser con esbuild
// (la misma entrada que scripts/build-site.js usa para
// /vendor/cfdi-parser.js) y devuelve su URL de archivo. En el navegador
// la demo carga /vendor/cfdi-parser.js; en Node esa ruta absoluta no
// existe, así que los tests pasan la URL del bundle generado aquí.
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

let cachedUrl;
export async function cfdiParserBundleUrl() {
  if (!cachedUrl) {
    const dir = mkdtempSync(join(tmpdir(), "contaia-cfdi-demo-"));
    const outfile = join(dir, "cfdi-parser.mjs");
    await build({
      stdin: {
        contents: 'export { parseFiles } from "./src/cfdi/parser.js";\n',
        resolveDir: root,
        sourcefile: "cfdi-parser-entry.js",
        loader: "js",
      },
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2022",
      outfile,
      logLevel: "warning",
    });
    cachedUrl = pathToFileURL(outfile).href;
  }
  return cachedUrl;
}
