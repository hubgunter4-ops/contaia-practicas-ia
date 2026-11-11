// ContaIA · Bloque 35: el demo en vivo de la portada es solo una
// demostración con datos sintéticos + un video de uso, sin vía de uso
// real. La sección ya no enlaza al analizador con archivos del usuario;
// el uso real vive solo dentro de la app (Herramientas, tras iniciar
// sesión). El video aún no existe: la sección queda apagada por la
// bandera CFDI_DEMO_VIDEO_ENABLED hasta que el usuario mande el video.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("Bloque 35: la sección de video está apagada por la bandera hasta que llegue el video", () => {
  assert.equal(CFDI_DEMO_VIDEO_ENABLED, false);
  assert.equal(CFDI_DEMO_VIDEO_SRC, "/brand/cfdi-demo-video.mp4");
  assert.equal(CFDI_DEMO_VIDEO_POSTER, "/brand/cfdi-demo-video.webp");
  assert.equal(cfdiDemoVideoHTML(), "");
  assert.equal(cfdiDemoVideoHTML({ enabled: false }), "");
});

test("Bloque 35: con la bandera en true el video se renderiza con controles y sin autoplay", () => {
  const html = cfdiDemoVideoHTML({ enabled: true });
  assert.match(html, /data-testid="cfdi-demo-video"/);
  assert.match(html, /Mira cómo se usa el analizador/);
  assert.match(html, /<video[^>]*controls/);
  assert.match(html, /<video[^>]*preload="none"/);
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
