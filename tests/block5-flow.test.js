import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_AVAILABILITY, TOOL_DEFINITIONS, TOOL_FLOW_STEPS, nextToolInFlow } from "../src/tools/catalog.js";
import { renderToolsPanel } from "../src/tools/panel.js";

const tokens = readFileSync(new URL("../src/design-tokens.css", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const toolsCss = readFileSync(new URL("../src/tools/tools.css", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/app/platform-theme.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

const FLOW_ORDER = ["cfdi", "cfdi-ai", "pagos-tabla", "tablas-hibrido", "reconciliation", "accounting", "ledger", "diot", "workpapers", "payroll", "monitor"];

// Fase 1: el panel agrupa las tarjetas por objetivo (TOOL_GROUPS); el
// catálogo y su orden de flujo 1..7 no cambian. Documentos (1-2),
// Operaciones (3-4-7), Cumplimiento (5-7) y Reportes (2-6).
const PANEL_ORDER = ["cfdi", "cfdi-ai", "reconciliation", "accounting", "ledger", "payroll", "diot", "monitor", "pagos-tabla", "tablas-hibrido", "workpapers"];

test("Bloque 5: el catálogo presenta las herramientas en el orden del flujo 1..7", () => {
  assert.deepEqual(TOOL_DEFINITIONS.map((tool) => tool.id), FLOW_ORDER);
  assert.deepEqual(TOOL_DEFINITIONS.map((tool) => tool.flowStep), [1, 2, 2, 2, 3, 4, 4, 5, 6, 7, 7]);
  assert.deepEqual(TOOL_FLOW_STEPS.map((step) => step.step), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(TOOL_FLOW_STEPS.find((step) => step.step === 2)?.title, "Asistente IA CFDI y Tablas de complementos de pago y Creador de tablas híbrido");
  assert.deepEqual(TOOL_FLOW_STEPS.find((step) => step.step === 2)?.toolIds, ["cfdi-ai", "pagos-tabla", "tablas-hibrido"]);
  assert.equal(TOOL_FLOW_STEPS.find((step) => step.step === 4)?.title, "Pólizas sugeridas y Libro diario");
  assert.deepEqual(TOOL_FLOW_STEPS.find((step) => step.step === 4)?.toolIds, ["accounting", "ledger"]);
  assert.equal(TOOL_FLOW_STEPS.find((step) => step.step === 7)?.title, "Nómina y Monitor fiscal");
  assert.deepEqual(TOOL_FLOW_STEPS.find((step) => step.step === 7)?.toolIds, ["payroll", "monitor"]);
});

test("Bloque 5: el siguiente paso del flujo encadena 1..6 y el paso 7 no tiene siguiente", () => {
  assert.equal(nextToolInFlow("cfdi")?.id, "cfdi-ai");
  assert.equal(nextToolInFlow("cfdi-ai")?.id, "pagos-tabla");
  assert.equal(nextToolInFlow("pagos-tabla")?.id, "tablas-hibrido");
  assert.equal(nextToolInFlow("tablas-hibrido")?.id, "reconciliation");
  assert.equal(nextToolInFlow("reconciliation")?.id, "accounting");
  assert.equal(nextToolInFlow("accounting")?.id, "ledger");
  assert.equal(nextToolInFlow("ledger")?.id, "diot");
  assert.equal(nextToolInFlow("diot")?.id, "workpapers");
  assert.equal(nextToolInFlow("workpapers")?.id, "payroll");
  assert.equal(nextToolInFlow("payroll"), null);
  assert.equal(nextToolInFlow("monitor"), null);
  assert.equal(nextToolInFlow("inexistente"), null);
});

test("Bloque 5: las etiquetas de estado y el contador se mantienen correctos", () => {
  assert.equal(TOOL_AVAILABILITY.ready.label, "Listo");
  assert.equal(TOOL_AVAILABILITY["local-review"].label, "Revisión local");
  assert.equal(TOOL_AVAILABILITY.demo.label, "Demo");
  assert.equal(TOOL_AVAILABILITY.preparation.label, "En preparación");
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "ready").length, 2);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "local-review").length, 9);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "demo").length, 0);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "preparation").length, 0);
  const html = renderToolsPanel();
  assert.match(html, /2 Listo · 9 revisión local/);
  assert.match(html, /Listo/);
  assert.match(html, /Revisión local/);
  // Desde el Bloque 55 ninguna herramienta es Demo ni está en preparación:
  // el plan Free menciona «Demo local» en un medidor, pero ninguna tarjeta
  // lleva la insignia de Demo ni la de En preparación.
  assert.doesNotMatch(html, /is-demo/);
  assert.doesNotMatch(html, /is-preparation/);
});

test("Bloque 5: cada tarjeta muestra su paso del flujo y el enlace al siguiente", () => {
  const html = renderToolsPanel();
  const cards = [...html.matchAll(/<article class="tools-card[\s\S]*?<\/article>/g)].map(([card]) => card);
  assert.equal(cards.length, 11);
  assert.deepEqual(
    cards.map((card) => card.match(/data-tool-card="([a-z-]+)"/)?.[1]),
    PANEL_ORDER,
  );
  for (const card of cards) {
    const cardId = card.match(/data-tool-card="([a-z-]+)"/)?.[1];
    const step = TOOL_DEFINITIONS.find((tool) => tool.id === cardId).flowStep;
    assert.match(card, new RegExp(`Paso ${step} de 7`), `falta Paso ${step} en ${cardId}`);
    assert.match(card, new RegExp(`data-flow-step="${step}"`));
  }
  for (const [from, to] of [["cfdi", "cfdi-ai"], ["cfdi-ai", "pagos-tabla"], ["pagos-tabla", "tablas-hibrido"], ["tablas-hibrido", "reconciliation"], ["reconciliation", "accounting"], ["accounting", "ledger"], ["ledger", "diot"], ["diot", "workpapers"], ["workpapers", "payroll"]]) {
    const card = cards.find((item) => item.includes(`data-tool-card="${from}"`));
    assert.match(card, new RegExp(`Siguiente: [^<]*" data-tool-action="${to}"|data-tool-action="${to}"[^>]*>Siguiente:`), `falta siguiente ${from} → ${to}`);
  }
  for (const id of ["payroll", "monitor"]) {
    const card = cards.find((item) => item.includes(`data-tool-card="${id}"`));
    assert.doesNotMatch(card, /Siguiente:/);
  }
});

test("Bloque 5: la cabecera de flujo explica el recorrido en una línea", () => {
  const html = renderToolsPanel();
  assert.match(html, /Sigue el flujo, paso a paso/);
  assert.match(html, /El flujo empieza en tus CFDI y termina en el Monitor/);
  assert.match(html, /Nómina queda al final porque calcula el neto después de tener los comprobantes y las pólizas/);
  assert.match(html, /RECORRIDO RECOMENDADO/);
});

test("Bloque 5: cada tarjeta muestra su ficha técnica con fundamento legal", () => {
  const html = renderToolsPanel();
  const expected = {
    cfdi: "CFF Arts. 29 y 29-A",
    "cfdi-ai": "respuestas locales, revisión humana",
    reconciliation: "compara el signo cargo/abono; no conecta al banco",
    accounting: "Partida doble, NIF A-2; cargos = abonos en centavos",
    ledger: "Partida doble, NIF A-2; cargos = abonos en centavos",
    diot: "LIVA Art. 32, fracción VIII",
    workpapers: "Papel local en tu cuenta; IVA neto = trasladado − acreditable",
    payroll: "LISR Art. 96 (tarifa mensual 2026) y Art. 93; LSS Arts. 25, 28, 36, 106, 107, 147 y 168; decreto de subsidio para el empleo (DOF 31-12-2025)",
    monitor: "Señales locales en sesión: no se valida ante el SAT ni se presentan declaraciones",
    "pagos-tabla": "CFDI 4.0 complemento de pago (Pago20); hoja de trabajo local, revisión humana",
  };
  for (const [id, basis] of Object.entries(expected)) {
    const card = [...html.matchAll(/<article class="tools-card[\s\S]*?<\/article>/g)]
      .map(([item]) => item)
      .find((item) => item.includes(`data-tool-card="${id}"`));
    assert.ok(card, `falta tarjeta ${id}`);
    assert.ok(card.includes(basis), `falta fundamento en ${id}: ${basis}`);
    assert.match(card, /Ficha técnica/);
    assert.match(card, /Qué necesitas/);
    assert.match(card, /Qué verifica/);
    assert.match(card, /Qué NO hace/);
    assert.match(card, new RegExp(`data-testid="tool-tech-${id}"`));
  }
  // Cada ficha tiene pasos numerados 1-2-3.
  assert.equal((html.match(/<li><span>1\.<\/span>/g) || []).length, 11);
  assert.equal((html.match(/<li><span>3\.<\/span>/g) || []).length, 11);
});

test("Bloque 5: la ficha técnica no promete lo que los módulos no hacen", () => {
  const html = renderToolsPanel();
  assert.match(html, /No valida ante el SAT/);
  assert.match(html, /No conecta al banco ni valida pagos ante el SAT/);
  assert.match(html, /No contabiliza, no exporta pólizas, no genera reglas automáticamente, no contabiliza solo, no usa un modelo para decidir cuentas, no valida ante el SAT/);
  assert.match(html, /No contabiliza ni exporta asientos/);
  assert.match(html, /No presenta declaraciones ni valida el archivo ante el SAT/);
  assert.match(html, /No contabiliza\./);
  assert.match(html, /No timbra recibos, no genera CFDI de nómina/);
  assert.match(html, /No valida ante el SAT, no presenta declaraciones y no contabiliza; sin datos cargados muestra «Sin datos», no inventa alertas/);
  // P0 del Bloque 4 intactos: conciliación compara signo y CFDI sigue en 4.0.
  assert.match(html, /Ya puedes: cargar, mapear y revisar sugerencias, confirmar o rechazar cada candidata, guardar lo cargado en tu cuenta y descargar las decisiones en CSV; y cruzar los retiros del estado de cuenta con los complementos de pago \(tipo P\) en el tablero de Retiros, con confirmación y pase a Pólizas solo de lo confirmado\./);
  assert.match(html, /CFDI 4\.0/);
});

test("Bloque 5: los tokens Confianza fiscal existen y se cargan", () => {
  for (const [variable, value] of [
    ["--color-petrol", "#123B43"],
    ["--color-jade", "#16866F"],
    ["--color-ivory", "#F5F4EC"],
    ["--color-sand", "#E4E6D8"],
    ["--color-coral", "#E98268"],
    ["--color-amber", "#D9B84C"],
  ]) {
    assert.ok(tokens.includes(`${variable}: ${value}`), `falta ${variable}: ${value}`);
  }
  assert.match(tokens, /--font-sans: "Alegreya Sans"/);
  assert.match(tokens, /--font-mono: "DM Mono"/);
  assert.match(tokens, /--badge-ready-bg: #EAF5F0/);
  assert.match(tokens, /--badge-review-bg: #FBF6DF/);
  assert.match(tokens, /--badge-demo-bg: #FBEDE8/);
  assert.match(tokens, /--badge-preparation-bg: #F2F4EE/);
  assert.match(styles, /@import url\('\.\/design-tokens\.css'\);/);
  assert.ok(index.indexOf("/src/design-tokens.css") >= 0 && index.indexOf("/src/design-tokens.css") < index.indexOf("/src/styles.css"));
});

test("Bloque 5: un solo sistema visual en Herramientas y sin azul CFDI", () => {
  assert.doesNotMatch(theme, /#0b2a55|#1266c9|#145da8|#1a71cf|#f3f6fb/);
  assert.doesNotMatch(styles, /#171d34|#151d2d|#5b51c8|#aa91ff|#b2d96d/);
  assert.doesNotMatch(toolsCss, /#31262b|#b2d96d|#1d684f|#154c3b|#7fa8c4/);
  // Badges: Revisión local en amarillo, Demo en coral, En preparación neutro.
  assert.match(toolsCss, /\.tools-card-status\.is-local-review \{[^}]*background: var\(--badge-review-bg\)/);
  assert.match(toolsCss, /\.tools-card-status\.is-demo \{[^}]*background: var\(--badge-demo-bg\)/);
  assert.match(toolsCss, /\.tools-card\.is-local-review \{[^}]*border-top-color: var\(--fiscal-validation\)/);
  assert.match(toolsCss, /\.tools-card\.is-demo \{[^}]*border-top-color: var\(--fiscal-coral\)/);
  // La landing y Herramientas comparten el mismo fondo marfil.
  assert.match(styles, /\.public-landing \{[^}]*--landing-paper: #f5f4ec;/);
  assert.match(theme, /--tools-canvas:\s*#F5F4EC/);
});

test("Bloque 5: la landing muestra el recorrido en orden y el menú sigue el flujo", () => {
  assert.match(main, /renderPublicToolFlow\(\)/);
  assert.match(main, /TOOL_FLOW_STEPS\.map/);
  assert.match(main, /Siete pasos, once herramientas/);
  const dropdown = main.slice(main.indexOf('["tools", "ContaIA Herramientas"'), main.indexOf('].map(([section, label, icon])'));
  const order = ["cfdi", "advisor", "reconciliation", "journal", "ledger", "diot", "workpapers"];
  const positions = order.map((section) => dropdown.indexOf(`["${section}",`));
  assert.ok(positions.every((position) => position >= 0), "falta una sección en el desplegable");
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.match(dropdown, /\["advisor", "Pregunta a Nora"/);
});

test("Bloque 5: se respeta prefers-reduced-motion en los estilos nuevos", () => {
  assert.match(toolsCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.tools-card-next \{ transition: none !important; \}/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.public-primary-cta/);
});

test("Bloque 5: los hashes y rutas de herramientas no cambian", () => {
  assert.match(main, /\["cfdi", "cfdi"\], \["reconciliation", "conciliacion"\], \["journal", "polizas"\], \["ledger", "libro-diario"\]/);
  assert.match(main, /\["diot", "diot"\], \["workpapers", "papeles-trabajo"\], \["monitor", "monitor"\], \["payroll", "nomina"\], \["pagos", "tablas-pagos"\], \["hibrido", "tablas-hibrido"\], \["tools", "herramientas"\]/);
  assert.match(main, /\["advisor", "nora"\]/);
});
