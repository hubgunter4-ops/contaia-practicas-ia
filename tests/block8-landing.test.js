import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";
import { toolAnimatedIconHTML, TOOL_ANIMATED_ICON_IDS, TOOL_ANIMATED_ICON_PREPARATION_IDS } from "../src/landing/tool-icons.js";
import { initPublicReveal } from "../src/landing/reveal.js";
import { runCfdiDemo, cfdiDemoResultHTML, SAMPLE_CFDI_XML } from "../src/landing/cfdi-demo.js";
import { cfdiParserBundleUrl } from "./cfdi-demo-bundle-helper.js";

const tokens = readFileSync(new URL("../src/design-tokens.css", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

const FLOW_IDS = ["cfdi", "cfdi-ai", "reconciliation", "accounting", "ledger", "diot", "workpapers", "payroll", "monitor"];

// --- Iconos animados por herramienta ("videoframes") ---

test("Bloque 8: cada herramienta del flujo tiene su icono animado", () => {
  assert.deepEqual([...TOOL_ANIMATED_ICON_IDS], FLOW_IDS);
  for (const id of FLOW_IDS) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, new RegExp(`data-testid="tool-animated-icon-${id}"`), `falta icono ${id}`);
    assert.match(html, /aria-hidden="true"/, `el icono ${id} debe ser decorativo`);
    assert.match(html, /<svg[^>]*class="tool-anim-icon/, `el icono ${id} no es SVG animado`);
    assert.match(html, /tool-anim-/, `el icono ${id} no tiene animación`);
  }
  assert.equal(toolAnimatedIconHTML("inexistente"), "");
});

test("Bloque 8: Nómina ya es revisión local: sin variante en preparación, sin prometer flujo", () => {
  assert.deepEqual([...TOOL_ANIMATED_ICON_PREPARATION_IDS], []);
  for (const id of ["payroll"]) {
    const html = toolAnimatedIconHTML(id);
    assert.doesNotMatch(html, /tool-anim-icon--preparation/, `${id} ya no se marca en preparación`);
    assert.doesNotMatch(html, /tool-anim-(scan|draw|swap|balance|fill|stack)/, `${id} no debe animar un flujo`);
    assert.match(html, /tool-anim-ring/, `${id} conserva solo el pulso suave`);
  }
  // Las operativas sí animan su flujo: escaneo, balanza, filas, apilado.
  assert.match(toolAnimatedIconHTML("cfdi"), /tool-anim-scan/);
  assert.match(toolAnimatedIconHTML("accounting"), /tool-anim-balance/);
  assert.match(toolAnimatedIconHTML("ledger"), /tool-anim-book/);
  assert.match(toolAnimatedIconHTML("ledger"), /tool-anim-balance-ledger/);
  assert.match(toolAnimatedIconHTML("diot"), /tool-anim-fill/);
  assert.match(toolAnimatedIconHTML("workpapers"), /tool-anim-stack/);
});

// --- Reveal al hacer scroll ---

function fakeElement() {
  const classes = new Set();
  return {
    dataset: {},
    classList: { add: (name) => classes.add(name), has: (name) => classes.has(name) },
    _classes: classes,
  };
}

function fakeRoot(elements) {
  return {
    documentElement: { classList: { add: () => {} } },
    querySelectorAll: (selector) => (selector.includes("[data-reveal]") ? elements : []),
  };
}

test("Bloque 8: el reveal muestra las secciones al entrar en el viewport", () => {
  const first = fakeElement();
  const second = fakeElement();
  let observerCallback;
  class FakeObserver {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    unobserve() {}
  }
  initPublicReveal(fakeRoot([first, second]), {
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: FakeObserver,
  });
  assert.equal(first.classList.has("is-visible"), false);
  observerCallback([{ isIntersecting: true, target: first }], { unobserve: () => {} });
  assert.equal(first.classList.has("is-visible"), true);
  assert.equal(second.classList.has("is-visible"), false);
});

test("Bloque 8: con movimiento reducido o sin observador, todo queda visible", () => {
  const element = fakeElement();
  initPublicReveal(fakeRoot([element]), {
    matchMedia: () => ({ matches: true }),
    IntersectionObserver: class { constructor() { throw new Error("no debe usarse"); } },
  });
  assert.equal(element.classList.has("is-visible"), true);

  const other = fakeElement();
  initPublicReveal(fakeRoot([other]), {
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: undefined,
  });
  assert.equal(other.classList.has("is-visible"), true);
});

// --- Demo CFDI en vivo ---

test("Bloque 8: la demo ejecuta el analizador real sobre el ejemplo ficticio", async () => {
  assert.match(SAMPLE_CFDI_XML, /Version="4\.0"/);
  assert.match(SAMPLE_CFDI_XML, /AAA010101AAA/);
  const analysis = await runCfdiDemo({ parserUrl: await cfdiParserBundleUrl() });
  assert.equal(analysis.summary.invoiceCount, 1);
  assert.equal(analysis.summary.totalsByCurrency[0].invoiced, 1160);
  assert.equal(analysis.facturas[0].iva16, 160);
  assert.equal(analysis.facturas[0].serieFolio, "A-7");
  assert.deepEqual(analysis.summary.alerts, []);
  const html = cfdiDemoResultHTML(analysis);
  assert.match(html, /data-testid="cfdi-demo-result"/);
  assert.match(html, /\$1,160\.00/);
  assert.match(html, /Sin alertas en este ejemplo/);
  assert.match(html, /datos ficticios/);
  assert.equal(cfdiDemoResultHTML(null), "");
});

// --- Landing oscura en main.js y CSS ---

test("Bloque 8: la landing es oscura, con serif grande, vídeo promocional en el hero y Nora en el panel", () => {
  assert.match(main, /public-landing--dark/);
  // El hero ya no lleva la mascota: desde el vídeo promocional (2026-11-18)
  // el arte del hero es promoVideoHTML(); la mascota de Nora vive en el
  // panel de la tutora, con el estado del avatar.
  assert.match(main, /\$\{promoVideoHTML\(\)\}/);
  assert.match(main, /noraMascotHTML\(\{ state: state\.tutor\.avatarState \}\)/);
  assert.match(main, /data-action="cfdi-demo-run"/);
  assert.match(main, /Analizar ejemplo ficticio/);
  assert.match(main, /renderPublicToolCounts\(\)/);
  assert.match(main, /Qué hace ContaIA/);
  assert.match(main, /Qué NO hace/);
  assert.match(main, /initPublicReveal\(app\)/);
  assert.match(main, /runPublicCfdiDemo/);
  assert.match(main, /import\("\.\/landing\/cfdi-demo\.js"\)/);
  assert.doesNotMatch(main, /Comprar|MXN\/mes|\$129|\$179|\$249/);
  assert.match(tokens, /--font-serif: Georgia/);
  assert.match(styles, /\.public-landing--dark \{[^}]*background:[^;]*#0a1f24/);
  assert.match(styles, /\.public-landing--dark \.public-hero h1 \{[^}]*font-family: var\(--font-serif\)/);
  assert.match(styles, /\.public-landing--dark \.public-hero h1 \{[^}]*font-size: clamp\(52px, 8vw, 96px\)/);
  assert.doesNotMatch(styles, /\.public-landing--dark \{[^}]*background:[^;]*#000;/);
});

test("Bloque 8: el flujo 1..7 son secciones grandes con ficha, icono y siguiente", () => {
  assert.match(main, /TOOL_FLOW_STEPS\.map/);
  assert.match(main, /toolAnimatedIconHTML\(tool\.id\)/);
  assert.match(main, /renderToolTechSheet\(tool\)/);
  assert.match(main, /nextToolInFlow\(tool\.id\)/);
  assert.match(main, /Siguiente herramienta: /);
  assert.match(main, /data-testid="public-flow-/);
  assert.match(main, /Ver ficha completa/);
  assert.match(main, /Es el último paso del flujo/);
  // La ficha técnica sigue viniendo del catálogo, sin textos duplicados.
  assert.match(main, /renderToolTechSheet\(tool\)/);
  assert.doesNotMatch(main, /CFF Arts\. 29 y 29-A; datos y resultados/);
});

test("Bloque 8: reveal e iconos se apagan con movimiento reducido", () => {
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.js-reveal \.public-landing--dark \[data-reveal\] \{ opacity: 1; transform: none; filter: none; transition: none; \}/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.tool-anim-icon \* \{ animation: none !important; \}/);
  assert.match(styles, /@keyframes tool-scan/);
  assert.match(styles, /@keyframes tool-balance/);
  assert.match(styles, /@keyframes tool-fill/);
});

test("Bloque 8: las rutas y la landing clara de /descripcion no cambian", () => {
  assert.match(main, /renderPublicFeaturePage\(featureId\)/);
  assert.match(main, /class="public-landing public-feature-page"/);
  assert.doesNotMatch(main, /class="public-landing public-landing--dark public-feature-page"/);
  assert.match(styles, /\.public-landing \{[^}]*--landing-paper: #f5f4ec;/);
});
