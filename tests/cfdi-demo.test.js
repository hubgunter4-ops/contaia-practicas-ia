// Tests de la demo CFDI en vivo de la landing (fix del Bloque 8).
//
// Causa raíz del fallo en producción: runCfdiDemo() importaba el fuente
// crudo ../cfdi/parser.js, que tiene imports desnudos ("jszip" y, vía
// xml-dom.js, "fast-xml-parser") que el navegador no puede resolver sin
// import map (la app no tiene ninguno). En Node el import funcionaba por
// node_modules, así que el test del Bloque 8 pasaba y la demo fallaba en
// vivo con "No se pudo analizar el ejemplo en este navegador".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runCfdiDemo, cfdiDemoResultHTML, SAMPLE_CFDI_XML } from "../src/landing/cfdi-demo.js";
import { cfdiParserBundleUrl } from "./cfdi-demo-bundle-helper.js";

const demoSource = readFileSync(new URL("../src/landing/cfdi-demo.js", import.meta.url), "utf8");

// Regresión: la demo no debe importar el parser crudo (falla en el
// navegador) y debe cargar el bundle del vendor, como el worker CFDI.
test("Fix demo CFDI: el parser se carga desde el bundle del vendor, no del fuente crudo", () => {
  assert.doesNotMatch(demoSource, /from\s+["']\.\.\/cfdi\/parser\.js["']/, "no debe importar el fuente crudo");
  assert.doesNotMatch(demoSource, /import\(["']\.\.\/cfdi\/parser\.js["']\)/, "no debe importar el fuente crudo");
  assert.match(demoSource, /\/vendor\/cfdi-parser\.js/, "debe cargar el bundle del vendor");
  // El ejemplo se entrega como File real (nombre, tamaño en bytes,
  // text() y arrayBuffer()), igual que el worker CFDI, no como objeto
  // simulado con size en caracteres.
  assert.match(demoSource, /new File\(\[SAMPLE_CFDI_XML\]/, "debe construir un File real");
});

// Integración: la demo corre sobre el parser empaquetado como lo sirve
// el navegador (sin imports desnudos) y devuelve los totales reales del
// ejemplo ficticio, calculados por el analizador, no escritos a mano.
test("Fix demo CFDI: runCfdiDemo funciona con el parser empaquetado como en el navegador", async () => {
  const parserUrl = await cfdiParserBundleUrl();
  const analysis = await runCfdiDemo({ parserUrl });
  assert.equal(analysis.summary.invoiceCount, 1);
  assert.equal(analysis.summary.totalsByCurrency[0].invoiced, 1160);
  assert.equal(analysis.facturas[0].iva16, 160);
  assert.equal(analysis.facturas[0].serieFolio, "A-7");
  assert.deepEqual(analysis.summary.alerts, []);
  const html = cfdiDemoResultHTML(analysis);
  assert.match(html, /\$1,160\.00/);
  assert.match(html, /Sin alertas en este ejemplo/);
});
