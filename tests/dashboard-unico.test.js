import test from "node:test";
import assert from "node:assert/strict";
import {
  DASHBOARD_HASH,
  DASHBOARD_SECTIONS,
  DASHBOARD_TABS,
  dashboardTabForSection,
  isDashboardSection,
  renderDashboardBar,
  resolveDashboardEntry,
  startDashboardSaveIndicator,
} from "../src/dashboard/dashboard.js";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";
import { breadcrumbPagos } from "../src/tablas-hibrido/workspace.js";
import {
  hasPendingToolStateSaves,
  scheduleToolStateSave,
} from "../src/app/tool-state-store.js";

// Dashboard único (rama preview): la barra y las pestañas son el modo del
// SPA real, no una página aparte. Las 11 herramientas del catálogo deben
// tener su pestaña, y cada pestaña debe abrir su sección real con el
// mecanismo de navegación que main.js ya entiende.

test("dashboard: las 11 herramientas del catálogo tienen pestaña", () => {
  const tools = DASHBOARD_TABS.map((tab) => tab.tool);
  for (const tool of TOOL_DEFINITIONS) {
    assert.ok(tools.includes(tool.id), `falta la pestaña de ${tool.id}`);
  }
  assert.equal(new Set(tools).size, tools.length, "pestañas duplicadas");
});

test("dashboard: cada pestaña abre su sección con data-section o data-tool-action", () => {
  // pagos, hibrido y payroll NO están en la lista blanca de data-section
  // de main.js: se abren con data-tool-action, como hace el panel.
  const porMecanismo = { section: 0, "tool-action": 0 };
  for (const tab of DASHBOARD_TABS) {
    assert.ok(["section", "tool-action"].includes(tab.navType), tab.tool);
    assert.ok(tab.navValue, tab.tool);
    assert.ok(isDashboardSection(tab.section), tab.tool);
    porMecanismo[tab.navType] += 1;
  }
  assert.deepEqual(porMecanismo, { section: 7, "tool-action": 5 });
  const hibrido = DASHBOARD_TABS.find((tab) => tab.tool === "tablas-hibrido");
  assert.equal(hibrido.navType, "tool-action");
  assert.equal(hibrido.navValue, "tablas-hibrido");
  assert.equal(hibrido.section, "hibrido");
});

test("dashboard: los pasos 1–7 cubren el flujo y el Monitor es resumen", () => {
  const pasos = [...new Set(DASHBOARD_TABS.map((tab) => tab.paso))].sort();
  assert.deepEqual(pasos, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(DASHBOARD_TABS.find((tab) => tab.tool === "cfdi").paso, 1);
  assert.equal(DASHBOARD_TABS.find((tab) => tab.tool === "monitor").paso, 7);
  assert.equal(dashboardTabForSection("monitor")?.tool, "monitor");
  assert.equal(dashboardTabForSection("course"), null);
});

test("dashboard: #dashboard enciende el modo y aterriza en CFDI si no hay herramienta", () => {
  assert.deepEqual(resolveDashboardEntry({ hash: "#dashboard", section: "course" }), { dashboardMode: true, section: "cfdi" });
  assert.deepEqual(resolveDashboardEntry({ hash: "dashboard", section: "journal" }), { dashboardMode: true, section: "journal" });
  assert.deepEqual(resolveDashboardEntry({ hash: "#cfdi", section: "cfdi" }), { dashboardMode: false, section: "cfdi" });
  assert.deepEqual(resolveDashboardEntry({ hash: "", section: "cfdi" }), { dashboardMode: false, section: "cfdi" });
  assert.equal(DASHBOARD_HASH, "dashboard");
  assert.ok(DASHBOARD_SECTIONS.includes("hibrido"));
  assert.ok(!DASHBOARD_SECTIONS.includes("course"));
});

test("dashboard: la barra muestra Usuario → RFC → Sesión reales, sin inventar niveles", () => {
  const completo = breadcrumbPagos({ usuario: "manuel@ejemplo.mx", rfc: "XAXX010101000", sesion: "Cobranza enero" });
  const html = renderDashboardBar({ breadcrumb: completo, saveState: "guardado", activeSection: "hibrido" });
  assert.match(html, /Usuario/);
  assert.match(html, /manuel@ejemplo\.mx/);
  assert.match(html, /XAXX010101000/);
  assert.match(html, /Cobranza enero/);
  assert.match(html, /Guardado/);
  assert.match(html, /data-action="dashboard-exit"/);
  assert.match(html, /Creador de Pagos 2\.0/);
  assert.match(html, /aria-current="page"/);

  const incompleto = breadcrumbPagos({ usuario: "manuel@ejemplo.mx", rfc: null, sesion: null });
  const htmlPendiente = renderDashboardBar({ breadcrumb: incompleto, saveState: "sin-sesion", activeSection: "cfdi" });
  assert.match(htmlPendiente, /pendiente/);
  assert.match(htmlPendiente, /Falta elegir el RFC o cliente/);
  assert.match(htmlPendiente, /Sin sesión: se guarda solo en este navegador/);
});

test("dashboard: la barra escapa valores del usuario", () => {
  const breadcrumb = breadcrumbPagos({ usuario: "<img src=x>", rfc: "XAXX010101000", sesion: "Cobranza" });
  const html = renderDashboardBar({ breadcrumb, saveState: "guardando", activeSection: "cfdi" });
  assert.doesNotMatch(html, /<img src=x>/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /Guardando…/);
});

test("dashboard: sin DOM, el indicador de guardado es un no-op", () => {
  const stop = startDashboardSaveIndicator(() => true);
  assert.equal(typeof stop, "function");
  stop();
});

test("dashboard: hasPendingToolStateSaves refleja el debounce de 1 s", async () => {
  const client = { from: () => ({ upsert: async () => ({ error: null }) }) };
  assert.equal(hasPendingToolStateSaves(), false);
  assert.equal(
    scheduleToolStateSave(client, { toolKey: "monitor", userId: "u1", state: {}, schemaVersion: "1" }, { debounceMs: 5 }),
    true,
  );
  assert.equal(hasPendingToolStateSaves(), true);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hasPendingToolStateSaves(), false);
});

// Cableado en main.js: la barra y la salida del tablero viven en el
// manejador de clics de la app (no en el de aprendizaje) y el modo se
// enciende por #dashboard y se apaga al salir de Herramientas.
import { readFileSync } from "node:fs";

const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const learningHandler = mainJs.slice(
  mainJs.indexOf("function handleLearningClick"),
  mainJs.indexOf("function handleLearningSubmit"),
);

test("dashboard: main.js cablea el modo tablero en el manejador de la app", () => {
  assert.match(mainJs, /dashboardMode: false/);
  assert.match(mainJs, /resolveDashboardEntry\(\{ hash, section: state\.section \}\)/);
  assert.match(mainJs, /state\.dashboardMode \? dashboardBarHTML\(\) : ""/);
  assert.match(mainJs, /data-dashboard-mode="true"/);
  assert.match(mainJs, /data-action='dashboard-exit'/);
  assert.match(mainJs, /syncDashboardSaveIndicator\(\)/);
  assert.match(mainJs, /else if \(state\.dashboardMode\) updateDashboardBar\(\)/);
  assert.match(mainJs, /if \(state\.dashboardMode && !isDashboardSection\(state\.section\)\) state\.dashboardMode = false/);
  // Regresión: la salida del tablero NO pertenece al manejador de
  // aprendizaje (ahí nunca llegaría el clic de la barra de Herramientas).
  assert.doesNotMatch(learningHandler, /dashboard-exit/);
  assert.doesNotMatch(learningHandler, /dashboardMode/);
});

test("dashboard: el CSS del tablero cubre escritorio y móvil", () => {
  const css = readFileSync(new URL("../src/dashboard/dashboard.css", import.meta.url), "utf8");
  assert.match(css, /\.dashboard-bar \{/);
  assert.match(css, /\.dashboard-tabs \{/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /overflow-x: auto/);
  const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(index, /href="\/src\/dashboard\/dashboard\.css"/);
});
