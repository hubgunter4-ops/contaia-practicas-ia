import test from "node:test";
import assert from "node:assert/strict";
import { renderToolGuidance, renderToolShell } from "../src/tools/tool-shell.js";
import { toolShellHeader, toolShortLabel } from "../src/tools/catalog.js";
import { renderCfdiWorkspace, resetCfdiWorkspace } from "../src/cfdi/workspace.js";
import { renderDiotWorkspace, resetDiotWorkspace } from "../src/diot/workspace.js";
import { renderJournalWorkspace, resetJournalWorkspace } from "../src/journal/workspace.js";
import { renderReconciliationWorkspace, resetReconciliationWorkspace } from "../src/reconciliation/workspace.js";
import { renderWorkpapersWorkspace, resetWorkpapersWorkspace, workpapersState } from "../src/workpapers/workspace.js";

test("la guía común anuncia estado, siguiente paso, pendientes y límites con HTML escapado", () => {
  const html = renderToolGuidance({
    state: "<estado>",
    nextStep: "Siguiente paso seguro",
    pending: ["Falta revisión"],
    boundary: "No reemplaza la revisión humana.",
    tone: "error",
  });
  assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(html, /data-guidance-state="error"/);
  assert.match(html, /<i aria-hidden="true">×<\/i>/);
  assert.match(html, /&lt;estado&gt;/);
  assert.match(html, /Siguiente paso seguro/);
  assert.match(html, /Falta revisión/);
  assert.match(html, /No reemplaza la revisión humana/);
  assert.doesNotMatch(html, /<estado>/);
});

test("las cinco herramientas muestran progreso y límites contextuales", () => {
  resetCfdiWorkspace();
  resetDiotWorkspace();
  resetJournalWorkspace();
  resetReconciliationWorkspace();
  resetWorkpapersWorkspace();
  workpapersState.mode = "practice";

  const pages = [
    renderCfdiWorkspace(),
    renderDiotWorkspace(),
    renderJournalWorkspace(),
    renderReconciliationWorkspace(),
    renderWorkpapersWorkspace(),
  ];
  for (const html of pages) {
    assert.match(html, /class="tool-guidance"/);
    assert.match(html, /Estado actual/);
    assert.match(html, /Siguiente paso/);
    assert.match(html, /Alcance/);
  }

  assert.match(pages[0], /Volver a Herramientas/);
  assert.match(pages[1], /paso 01 de 5/);
  assert.match(pages[1], /class="is-active" data-diot-step=/);
  assert.match(pages[1], /Por iniciar/);
  assert.match(pages[2], /Fuentes pendientes/);
  assert.match(pages[3], /Archivo pendiente/);
  assert.match(pages[4], /Paso 1 de 5/);
  assert.match(pages[4], /workpapers-stage-copy/);
  assert.match(pages[4], /Alcance y privacidad/);
});

test("Fase 2: el shell compone encabezado del catálogo, guía, Nora y siguiente paso, sin estudio", () => {
  const html = renderToolShell({
    toolId: "cfdi",
    statusLabel: "Análisis listo",
    statusKind: "ready",
    workspaceHtml: "<p>ÁREA DE TRABAJO</p>",
    guidance: { state: "Análisis listo", nextStep: "Revisa las alertas.", pending: [], boundary: "Límite.", tone: "info" },
  });
  assert.match(html, /data-tool-shell-root="cfdi"/);
  assert.match(html, /PASO 1 · COMPROBANTES/);
  assert.match(html, /<h1[^>]*>CFDI 4\.0<\/h1>/);
  assert.match(html, /Importa XML o ZIP, revisa el lote y analiza comprobantes localmente/);
  assert.match(html, /ÁREA DE TRABAJO/);
  assert.match(html, /Revisa las alertas\./);
  assert.match(html, /Nora te acompaña en CFDI 4\.0/);
  assert.match(html, /data-tool-action="cfdi-ai"/);
  assert.match(html, /Siguiente: Asistente IA CFDI/);
  // Solo herramientas (decisión 3): el shell ya no enlaza a la Base de
  // estudio por defecto; studyLink es opt-in explícito.
  assert.doesNotMatch(html, /data-section="study"/);
  assert.doesNotMatch(html, /Repasa en la Base de estudio/);
  assert.doesNotMatch(html, /tool-shell-results/);
  assert.doesNotMatch(html, /tool-shell-history/);
});

test("Fase 2: el shell solo muestra resultados e historial cuando existen", () => {
  const html = renderToolShell({
    toolId: "diot",
    statusLabel: "En preparación",
    workspaceHtml: "<p>TRABAJO</p>",
    resultsHtml: "<p>RESULTADOS</p>",
    historyHtml: "<p>HISTORIAL</p>",
    nextStep: false,
    studyLink: false,
  });
  assert.match(html, /<section class="tool-shell-results" aria-label="Resultados">/);
  assert.match(html, /RESULTADOS/);
  assert.match(html, /<section class="tool-shell-history" aria-label="Historial">/);
  assert.match(html, /HISTORIAL/);
  assert.doesNotMatch(html, /tool-shell-foot/);
});

test("Fase 2: el shell respeta el encabezado propio del espacio y escapa su texto", () => {
  const html = renderToolShell({
    header: { id: "espacio-propio", eyebrow: "ESPACIO", title: "<Título propio>", description: "Descripción propia." },
    statusLabel: "Listo",
    workspaceHtml: "<p>TRABAJO</p>",
    nextStep: false,
    studyLink: false,
  });
  assert.match(html, /data-tool-shell-root="espacio-propio"/);
  assert.match(html, /&lt;Título propio&gt;/);
  assert.doesNotMatch(html, /<Título propio>/);
  assert.doesNotMatch(html, /CFDI 4\.0/);
});

test("Fase 2: el último paso del flujo no inventa un siguiente", () => {
  const html = renderToolShell({ toolId: "monitor", statusLabel: "Sin datos", workspaceHtml: "<p>TRABAJO</p>" });
  assert.match(html, /Es el último paso del flujo recomendado\./);
  assert.doesNotMatch(html, /data-tool-action=/);
});

test("Fase 2: las etiquetas cortas y el encabezado salen del catálogo", () => {
  assert.equal(toolShortLabel("accounting"), "Contabilidad");
  assert.equal(toolShortLabel("cfdi"), "CFDI");
  assert.equal(toolShortLabel("cfdi-ai"), "Asistente IA CFDI");
  assert.equal(toolShortLabel("inexistente"), null);
  assert.deepEqual(toolShellHeader("diot"), {
    eyebrow: "PASO 5 · IVA",
    title: "DIOT",
    description: "Prepara localmente operaciones con terceros e IVA desde CFDI seleccionados y descarga el archivo oficial en formato del SAT para presentarlo en su portal.",
    actionLabel: "Abrir preparación local",
  });
  assert.equal(toolShellHeader("inexistente"), null);
});

test("Fase 3: el workspace CFDI vive dentro del shell, con su guía tras el área de trabajo", () => {
  resetCfdiWorkspace();
  const html = renderCfdiWorkspace();
  const shellAt = html.indexOf('data-tool-shell-root="cfdi"');
  const workspaceAt = html.indexOf('aria-label="Carga y análisis de CFDI"');
  const guidanceAt = html.indexOf('class="tool-guidance"');
  assert.ok(shellAt >= 0, "falta el shell de CFDI");
  assert.ok(workspaceAt > shellAt, "el área de trabajo debe ir dentro del shell");
  assert.ok(guidanceAt > workspaceAt, "la guía va tras el área de trabajo, en el orden canónico del shell");
  assert.match(html, /Analiza tus comprobantes\./);
  assert.match(html, /Añade uno o varios archivos/);
  assert.match(html, /el XML no se envía a Nora ni a Supabase/);
  assert.match(html, /data-tool-action="cfdi-ai"/);
  assert.match(html, /Siguiente: Asistente IA CFDI/);
  // Solo herramientas (decisión 3): el workspace CFDI ya no enlaza a la
  // Base de estudio.
  assert.doesNotMatch(html, /Repasa en la Base de estudio/);
  // Fase 4: la tarjeta de Nora del shell está al pie, tras la guía, y
  // su texto es el contextual de CFDI sin análisis (la página arranca
  // sin análisis); la ayuda dentro de los resultados sigue siendo el
  // asistente local de CFDI.
  const noraAt = html.indexOf("nora-context-card");
  assert.ok(noraAt > guidanceAt, "la tarjeta de Nora del shell va tras la guía");
  assert.match(html, /Nora te acompaña en CFDI 4\.0/);
  assert.match(html, /Analiza un lote de CFDI para preguntar a Nora por sus alertas y pagos\./);
  // La revisión del lote y el historial privado siguen dentro del área.
  assert.match(html, /cfdi-upload-card/);
  assert.match(html, /Historial privado/);
});

test("Fase 4: el shell resuelve el texto de Nora según la herramienta y sus datos", () => {
  const withoutAnalysis = renderToolShell({ toolId: "cfdi-ai", workspaceHtml: "<p>TRABAJO</p>" });
  assert.match(withoutAnalysis, /Nora te acompaña en Asistente IA CFDI/);
  assert.match(withoutAnalysis, /Analiza primero un CFDI para que Nora pueda explicarte sus alertas y pagos\./);
  const withAnalysis = renderToolShell({ toolId: "cfdi-ai", workspaceHtml: "<p>TRABAJO</p>", noraData: { hasAnalysis: true } });
  assert.match(withAnalysis, /Pregunta por las alertas y los pagos del análisis local/);
  assert.doesNotMatch(withAnalysis, /Analiza primero un CFDI/);
  const unknown = renderToolShell({ toolId: "inexistente", workspaceHtml: "<p>TRABAJO</p>" });
  assert.match(unknown, /Nora te acompaña con contexto/);
  assert.match(unknown, /Abrir el asistente no comparte tus datos ni tus archivos/);
  const explicit = renderToolShell({ toolId: "cfdi-ai", workspaceHtml: "<p>TRABAJO</p>", noraData: { hasAnalysis: true }, nora: { title: "Título propio", description: "Descripción propia." } });
  assert.match(explicit, /Título propio/);
  assert.match(explicit, /Descripción propia\./);
});
