import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCfdiAnalysis, buildNoraCfdiContext } from "../src/cfdi/analysis.js";
import { cfdiState, renderCfdiWorkspace, resetCfdiWorkspace } from "../src/cfdi/workspace.js";
import { NORA_BUBBLE_CFDI_PROMPT, renderNoraBubble, resolveNoraBubbleAction, shouldShowNoraBubble } from "../src/nora/nora-bubble.js";

const cfdiCss = readFileSync(new URL("../src/cfdi/cfdi.css", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

function analysisFixture() {
  return buildCfdiAnalysis({
    facturas: [
      { uuid: "invoice-1", tipo: "I", fecha: "2026-10-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN", total: 1160, taxRates: ["16"], baseIva16: 1000, iva16: 160 },
      { uuid: "invoice-2", tipo: "I", fecha: "2026-10-02", rfcEmisor: "AAA010101AAA", rfcReceptor: "CCC010101CCC", moneda: "MXN", total: 580, taxRates: ["0"], baseIva0: 580, iva0: 0 },
    ],
    pagos: [],
    conceptos: [],
  });
}

// --- Burbuja: visibilidad y destino -------------------------------------

test("la burbuja se muestra en páginas públicas y herramientas, no donde ya hay chat de Nora", () => {
  assert.equal(shouldShowNoraBubble(""), true);
  assert.equal(shouldShowNoraBubble(undefined), true);
  for (const section of ["cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "tools"]) {
    assert.equal(shouldShowNoraBubble(section), true, section);
  }
  assert.equal(shouldShowNoraBubble("advisor"), false);
  for (const section of ["course", "lab", "study"]) {
    assert.equal(shouldShowNoraBubble(section), false, section);
  }
  // Bloque 56: con el panel flotante abierto no hay burbuja.
  assert.equal(shouldShowNoraBubble("cfdi", { assistantOpen: true }), false);
  assert.equal(shouldShowNoraBubble("", { assistantOpen: true }), false);
});

test("la burbuja es un botón con la imagen fija de Nora, sin vídeo ni bucle", () => {
  const html = renderNoraBubble();
  assert.match(html, /class="nora-bubble"/);
  assert.match(html, /data-action="nora-bubble"/);
  assert.match(html, /aria-label="Abrir chat con Nora"/);
  assert.match(html, /src="\/assets\/nora\/nora-idle\.webp"/);
  assert.doesNotMatch(html, /<video|<source|loop/);
  assert.equal(renderNoraBubble({ section: "advisor" }), "");
  assert.equal(renderNoraBubble({ section: "course" }), "");
});

test("en el analizador con análisis en curso la burbuja ofrece el acompañamiento CFDI", () => {
  const html = renderNoraBubble({ section: "cfdi", hasCfdiAnalysis: true });
  assert.match(html, /data-nora-bubble-context="cfdi"/);
  assert.match(html, /aria-label="Pedir apoyo a Nora sobre este análisis CFDI"/);
  const plain = renderNoraBubble({ section: "cfdi", hasCfdiAnalysis: false });
  assert.match(plain, /data-nora-bubble-context="chat"/);
  assert.match(plain, /aria-label="Abrir chat con Nora"/);
});

test("el destino del clic depende de sesión y análisis, sin inventar otro chat", () => {
  assert.equal(resolveNoraBubbleAction({ loggedIn: false, section: "cfdi", hasCfdiAnalysis: true }), "open-auth");
  assert.equal(resolveNoraBubbleAction({ loggedIn: false, section: "", hasCfdiAnalysis: false }), "open-auth");
  // Bloque 56: con sesión, la burbuja abre el panel flotante en el mismo
  // lugar, sin navegar (el contexto CFDI lo prepara el manejador).
  assert.equal(resolveNoraBubbleAction({ loggedIn: true, section: "cfdi", hasCfdiAnalysis: true }), "open-panel");
  assert.equal(resolveNoraBubbleAction({ loggedIn: true, section: "cfdi", hasCfdiAnalysis: false }), "open-panel");
  assert.equal(resolveNoraBubbleAction({ loggedIn: true, section: "diot", hasCfdiAnalysis: false }), "open-panel");
  assert.equal(resolveNoraBubbleAction({ loggedIn: true, section: "diot", assistantOpen: true }), "none");
  assert.match(NORA_BUBBLE_CFDI_PROMPT, /interpretar el resultado del análisis CFDI/);
});

// --- Resultado CFDI: sin tarjeta inline, con el resto intacto -------------

test("el resultado del CFDI ya no incluye la tarjeta inline de Nora", () => {
  try {
    resetCfdiWorkspace();
    cfdiState.analysis = analysisFixture();
    cfdiState.status = "ready";
    const html = renderCfdiWorkspace();
    assert.doesNotMatch(html, /cfdi-nora-handoff/);
    assert.doesNotMatch(html, /ACOMPAÑAMIENTO CFDI/);
    assert.doesNotMatch(html, /Pedir apoyo a Nora/);
    assert.doesNotMatch(html, /data-cfdi-ask-nora/);
    // El resto del resultado sigue intacto.
    assert.match(html, /cfdi-workbook-export/);
    assert.match(html, /cfdi-source-handoff/);
    assert.match(html, /Alcance del análisis/);
    assert.match(html, /Quitar resultado de esta sesión/);
  } finally {
    resetCfdiWorkspace();
  }
});

test("el resumen que prepararía la burbuja no contiene identificadores (DLP)", () => {
  const context = buildNoraCfdiContext(analysisFixture());
  assert.equal(context.schemaVersion, "cfdi-summary-v1");
  assert.equal(context.status, "analyzed");
  const encoded = JSON.stringify(context);
  for (const privateValue of ["AAA010101AAA", "BBB010101BBB", "CCC010101CCC", "invoice-1", "invoice-2"]) {
    assert.equal(encoded.includes(privateValue), false, privateValue);
  }
});

// --- CSS: tamaños, contraste y pie ---------------------------------------

test("el resultado del CFDI ya no usa tamaños de 7-9 px", () => {
  assert.doesNotMatch(cfdiCss, /font-size: [789]px/);
  assert.doesNotMatch(cfdiCss, /font: [789]px/);
  assert.match(cfdiCss, /\.cfdi-section-title h2 \{[^}]*font-size: 18px/);
  assert.match(cfdiCss, /\.cfdi-disclaimer p \{[^}]*font-size: 12px/);
});

test("las tarjetas oscuras pasan al tema claro en el shell fiscal", () => {
  assert.match(cfdiCss, /\.app-shell--fiscal \.cfdi-page \.cfdi-workbook-export \{[^}]*background: linear-gradient\(110deg, #edf6ef, #f5f8f2\)/);
  assert.match(cfdiCss, /\.app-shell--fiscal \.cfdi-page \.cfdi-source-handoff \{[^}]*background: linear-gradient\(110deg, #edf6ef, #f5f8f2\)/);
  assert.match(cfdiCss, /\.app-shell--fiscal \.cfdi-page \.cfdi-workbook-export \.cfdi-section-title h2 \{[^}]*color: var\(--fiscal-petroleum\)/);
  assert.match(cfdiCss, /\.app-shell--fiscal \.cfdi-page \.cfdi-source-handoff > p,\n\.app-shell--fiscal \.cfdi-page \.cfdi-source-handoff > small \{[^}]*color: var\(--fiscal-muted\)/);
});

test("el pie ALCANCE DEL ANÁLISIS se ajusta al ancho visible y no quedan reglas de la tarjeta Nora", () => {
  assert.match(cfdiCss, /\.cfdi-page \.cfdi-disclaimer \{[^}]*overflow-wrap: break-word/);
  assert.match(cfdiCss, /\.cfdi-disclaimer p \{[^}]*max-width: 80ch/);
  assert.match(cfdiCss, /\.cfdi-disclaimer p \{[^}]*overflow-wrap: break-word/);
  assert.match(cfdiCss, /\.cfdi-page \.cfdi-results > \* \{[^}]*min-width: 0/);
  assert.doesNotMatch(cfdiCss, /cfdi-nora-handoff/);
});

// --- Burbuja: CSS global y cableado en main.js ----------------------------

test("la burbuja flota abajo a la derecha, respeta movimiento reducido y es enfocable", () => {
  assert.match(styles, /\.nora-bubble \{[^}]*position: fixed/);
  assert.match(styles, /\.nora-bubble \{[^}]*z-index: 60/);
  assert.match(styles, /\.nora-bubble:focus-visible \{[^}]*outline: 3px solid/);
  assert.match(styles, /@media \(max-width: 760px\) \{\n  \.nora-bubble \{[^}]*bottom: calc\(var\(--mobile-nav-height/);
  assert.match(styles, /\.nora-bubble \{ transition: none; \}/);
  assert.match(styles, /\.nora-bubble:hover \{ transform: none; \}/);
  assert.doesNotMatch(styles, /\.nora-bubble[^{]*\{[^}]*animation:/);
});

test("main.js monta la burbuja en páginas públicas y en la app, y cablea su clic", () => {
  assert.match(main, /import \{[^}]*renderNoraBubble[^}]*\} from "\.\/nora\/nora-bubble\.js"/);
  assert.match(main, /import \{ buildNoraCfdiContext \} from "\.\/cfdi\/analysis\.js"/);
  assert.match(main, /renderPublicLanding\(\)\) \+ renderNoraBubble\(\{ assistantOpen: isAssistantPanelOpen\(\) \}\) \+ renderFloatingAssistant\(\)/);
  assert.match(main, /renderNoraBubble\(\{ section: state\.section, hasCfdiAnalysis: state\.section === "cfdi" && Boolean\(cfdiState\.analysis\), assistantOpen: isAssistantPanelOpen\(\) \}\)/);
  assert.match(main, /action\.dataset\.action === "nora-bubble"/);
  assert.match(main, /handleCfdiAskNora\(buildNoraCfdiContext\(cfdiState\.analysis\), NORA_BUBBLE_CFDI_PROMPT\)/);
  assert.match(main, /state\.openAssistant\.returnSection = state\.section;/);
  assert.match(main, /data-action="open-assistant-close"/);
  assert.match(main, /action\.dataset\.action === "open-assistant-close"/);
});
