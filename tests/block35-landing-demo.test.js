// ContaIA · Bloque 35: el demo en vivo de la portada es solo una
// demostración con datos sintéticos + un video de uso, sin vía de uso
// real. La sección ya no enlaza al analizador con archivos del usuario;
// el uso real vive solo dentro de la app (Herramientas, tras iniciar
// sesión). El video ya existe: screenrecord con Playwright del espacio
// con el analizador real y datos sintéticos, con narración en español;
// la bandera CFDI_DEMO_VIDEO_ENABLED está en true.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import {
  CFDI_DEMO_VIDEO_ENABLED,
  CFDI_DEMO_VIDEO_POSTER,
  CFDI_DEMO_VIDEO_SRC,
  cfdiDemoResultHTML,
  cfdiDemoVideoHTML,
  runCfdiDemo,
} from "../src/landing/cfdi-demo.js";
import { cfdiParserBundleUrl } from "./cfdi-demo-bundle-helper.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

// La sección del demo en vivo, recortada del fuente de main.js.
function demoSection() {
  const start = main.indexOf('<section id="demo-cfdi"');
  assert.notEqual(start, -1, "la sección #demo-cfdi debe existir en main.js");
  const end = main.indexOf("</section>", start);
  assert.notEqual(end, -1, "la sección #demo-cfdi debe cerrarse");
  return main.slice(start, end);
}

test("Bloque 35: la portada no ofrece ninguna vía de uso real del analizador", () => {
  const section = demoSection();
  // Sin enlace ni botón que abra el analizador con archivos del usuario.
  assert.doesNotMatch(section, /Abrir el analizador con tus archivos/);
  assert.doesNotMatch(section, /href="#cfdi"/);
  assert.doesNotMatch(section, /\/registro\?destino=cfdi/);
  assert.doesNotMatch(section, /\/descripcion\/cfdi/);
  assert.doesNotMatch(section, /data-action="cfdi-open"/);
  // La demo sintética sigue: botón y hueco del resultado.
  assert.match(section, /Analizar ejemplo ficticio/);
  assert.match(section, /data-action="cfdi-demo-run"/);
  assert.match(section, /data-cfdi-demo-result/);
  // El texto dice que es una demostración y que el uso real es dentro
  // de Herramientas tras iniciar sesión, sin enlazar a la app.
  assert.match(section, /Una demostración con un CFDI 4\.0 ficticio/);
  assert.match(section, /Nada se envía al servidor/);
  assert.match(section, /El analizador con tus archivos se usa dentro de Herramientas, tras iniciar sesión/);
  // La sección de video está cableada (apagada por la bandera).
  assert.match(main, /\$\{cfdiDemoVideoHTML\(\)\}/);
});

test("Bloque 35: la demo sintética sigue dando el mismo resultado", async () => {
  const analysis = await runCfdiDemo({ parserUrl: await cfdiParserBundleUrl() });
  assert.equal(analysis.summary.invoiceCount, 1);
  assert.equal(analysis.summary.totalsByCurrency[0].invoiced, 1160);
  assert.equal(analysis.facturas[0].iva16, 160);
  assert.equal(analysis.facturas[0].serieFolio, "A-7");
  assert.deepEqual(analysis.summary.alerts, []);
  const html = cfdiDemoResultHTML(analysis);
  assert.match(html, /\$1,160\.00/);
  assert.match(html, /IVA 16%/);
  assert.match(html, /Sin alertas en este ejemplo/);
});

test("Bloque 35: la sección de video está activa y sus activos existen", () => {
  assert.equal(CFDI_DEMO_VIDEO_ENABLED, true);
  assert.equal(CFDI_DEMO_VIDEO_SRC, "/brand/cfdi-demo-video.mp4");
  assert.equal(CFDI_DEMO_VIDEO_POSTER, "/brand/cfdi-demo-video.webp");
  // Con la bandera en true la sección se renderiza; en false sigue sin
  // renderizar nada (la bandera sigue siendo el interruptor).
  assert.match(cfdiDemoVideoHTML(), /data-testid="cfdi-demo-video"/);
  assert.equal(cfdiDemoVideoHTML({ enabled: false }), "");
  // Activos reales en public/brand/: mp4 (ftyp) y webp (RIFF/WEBP),
  // con tamaños razonables para un video de ~15 s a 480×480.
  const mp4Path = new URL("../public/brand/cfdi-demo-video.mp4", import.meta.url);
  const webpPath = new URL("../public/brand/cfdi-demo-video.webp", import.meta.url);
  assert.ok(existsSync(mp4Path), "falta public/brand/cfdi-demo-video.mp4");
  assert.ok(existsSync(webpPath), "falta public/brand/cfdi-demo-video.webp");
  const mp4 = readFileSync(mp4Path);
  assert.equal(mp4.subarray(4, 8).toString("latin1"), "ftyp");
  assert.ok(statSync(mp4Path).size > 100_000 && statSync(mp4Path).size < 2_000_000);
  const webp = readFileSync(webpPath);
  assert.equal(webp.subarray(0, 4).toString("latin1"), "RIFF");
  assert.equal(webp.subarray(8, 12).toString("latin1"), "WEBP");
  assert.ok(statSync(webpPath).size > 5_000);
});

test("Bloque 35: con la bandera en true el video se renderiza con controles, sin autoplay y con la duración visible desde el inicio", () => {
  const html = cfdiDemoVideoHTML({ enabled: true });
  assert.match(html, /data-testid="cfdi-demo-video"/);
  assert.match(html, /Mira cómo se usa el analizador/);
  assert.match(html, /<video[^>]*controls/);
  assert.match(html, /<video[^>]*preload="metadata"/);
  assert.doesNotMatch(html, /preload="none"/);
  assert.match(html, /<video[^>]*playsinline/);
  assert.match(html, /poster="\/brand\/cfdi-demo-video\.webp"/);
  assert.match(html, /<source src="\/brand\/cfdi-demo-video\.mp4" type="video\/mp4"/);
  assert.doesNotMatch(html, /autoplay/);
  assert.match(styles, /\.public-landing--dark \.public-demo-video-el \{/);
});

test("Bloque 35: server.js ya sirve las rutas del video para cuando llegue", () => {
  assert.match(server, /cfdi-demo-video\\.mp4/);
  assert.match(server, /cfdi-demo-video\\.webp/);
});
