// Fase 2: el shell compone encabezado, resumen, área de trabajo,
// resultados/historial, guía, tarjeta de Nora, siguiente paso y enlace a
// la Base de estudio a partir del catálogo. No hace llamadas de red ni
// muta estado: recibe HTML ya obtenido por el controlador de cada
// herramienta y solo lo ordena. Las etiquetas, descripciones y CTAs
// salen de src/tools/catalog.js (toolShellHeader); cada espacio puede
// sobrescribir eyebrow, title o description cuando su vista lo necesita.
import { nextToolInFlow, toolById, toolShellHeader } from "./catalog.js";
import { noraToolContext } from "../tutor/context.js";
import { currentToolsTheme, toolsThemeToggleLabel } from "../app/tools-theme.js";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
const NORA_AVATAR_STATES = Object.freeze({ ready: "idle", explaining: "explaining", thinking: "thinking", celebrating: "celebrating" });

function renderAction(action, index) {
  if (!action?.label) return "";
  const dataAttribute = action.section
    ? `data-section="${escapeHtml(action.section)}"`
    : action.toolsUi
      ? `data-tools-ui="${escapeHtml(action.toolsUi)}"`
      : action.cfdiAction === "choose-files"
        ? 'data-cfdi-action="choose-files"'
        : "";
  if (!dataAttribute) return "";
  const variant = action.primary ? "button-primary" : "button-quiet";
  return `<button type="button" class="button ${variant} tool-shell-action" ${action.disabled ? "disabled" : ""} ${dataAttribute}>${escapeHtml(action.label)}${action.arrow === false ? "" : ' <span aria-hidden="true">→</span>'}</button>`;
}

export function renderToolHeader({
  id,
  eyebrow,
  title,
  description,
  statusLabel,
  statusKind = "info",
  actions = [],
  className = "",
  headingLevel = 1,
  titleId = "",
}) {
  const safeKind = /^[a-z-]+$/.test(statusKind) ? statusKind : "info";
  const safeClass = className.split(/\s+/).filter((value) => /^[a-z0-9_-]+$/i.test(value)).join(" ");
  const safeHeadingLevel = Number.isInteger(headingLevel) && headingLevel >= 1 && headingLevel <= 6 ? headingLevel : 1;
  const safeTitleId = /^[a-z][a-z0-9_-]*$/i.test(titleId) ? ` id="${escapeHtml(titleId)}"` : "";
  const headingTag = `h${safeHeadingLevel}`;
  const actionMarkup = actions.map(renderAction).join("");
  // Fase 5e: interruptor de modo oscuro (solo Herramientas, opt-in).
  // Lo maneja el clic global de main.js; la etiqueta refleja el tema
  // vigente y se sincroniza en todos los botones al cambiar.
  const toolsTheme = currentToolsTheme();
  const themeToggle = `<button type="button" class="button button-quiet tool-shell-action" data-tools-theme-toggle aria-pressed="${toolsTheme === "dark" ? "true" : "false"}">${escapeHtml(toolsThemeToggleLabel(toolsTheme))}</button>`;
  return `<header class="tool-shell-header ${safeClass}" data-tool-shell="${escapeHtml(id)}" data-island-frame="header">
    <div class="tool-shell-copy island-frame-copy">
      <p class="tool-shell-eyebrow">${escapeHtml(eyebrow)}</p>
      <${headingTag}${safeTitleId}>${escapeHtml(title)}</${headingTag}>
      <p class="tool-shell-description">${escapeHtml(description)}</p>
    </div>
    <div class="tool-shell-actions island-frame-actions">
      ${statusLabel ? `<span class="tool-shell-status island-frame-status is-${safeKind}" data-island-status="${safeKind}"><span aria-hidden="true">${safeKind === "ready" ? "✓" : safeKind === "error" ? "×" : safeKind === "attention" ? "!" : safeKind === "pending" ? "…" : "i"}</span>${escapeHtml(statusLabel)}</span>` : ""}
      ${actionMarkup.replaceAll("tool-shell-action", "tool-shell-action island-frame-action")}
      ${themeToggle}
    </div>
  </header>`;
}

export function renderToolGuidance({ state, nextStep, pending = [], boundary, tone = "info" }) {
  const pendingItems = Array.isArray(pending) ? pending.filter(Boolean) : [];
  const safeTone = ["info", "ready", "pending", "attention", "error"].includes(tone) ? tone : "info";
  const stateMark = { info: "i", ready: "✓", pending: "…", attention: "!", error: "×" }[safeTone];
  return `<aside class="tool-guidance" data-guidance-state="${safeTone}" role="status" aria-live="polite" aria-atomic="true" aria-label="Estado y siguiente paso">
    <div class="tool-guidance-item tool-guidance-state is-${safeTone}"><span>Estado actual</span><b><i aria-hidden="true">${stateMark}</i>${escapeHtml(state)}</b></div>
    <div class="tool-guidance-item"><span>Siguiente paso</span><p>${escapeHtml(nextStep)}</p></div>
    <div class="tool-guidance-item tool-guidance-pending"><span>Pendiente</span>${pendingItems.length ? `<ul>${pendingItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<p><i aria-hidden="true">✓</i> Sin bloqueos conocidos; conserva la revisión humana.</p>`}</div>
    <div class="tool-guidance-item tool-guidance-boundary"><span><i aria-hidden="true">ⓘ</i> Alcance y privacidad</span><p>${escapeHtml(boundary)}</p></div>
  </aside>`;
}

export function renderNoraContextCard({
  eyebrow = "NORA · AYUDA CONTEXTUAL",
  title,
  description,
  actionLabel = "Abrir Nora",
  section = "advisor",
  cfdiAction = "",
  avatarState = "ready",
  className = "",
}) {
  const safeClass = className.split(/\s+/).filter((value) => /^[a-z0-9_-]+$/i.test(value)).join(" ");
  const avatarAsset = NORA_AVATAR_STATES[avatarState] || NORA_AVATAR_STATES.ready;
  const actionMarkup = cfdiAction === "ask-nora"
    ? `<button type="button" class="nora-context-action" data-cfdi-ask-nora>${escapeHtml(actionLabel)} <span aria-hidden="true">↗</span></button>`
    : `<button type="button" class="nora-context-action" data-section="${escapeHtml(section)}">${escapeHtml(actionLabel)} <span aria-hidden="true">↗</span></button>`;
  return `<aside class="nora-context-card ${safeClass}" aria-label="Ayuda contextual de Nora">
    <img class="nora-context-avatar" src="/assets/nora/nora-${avatarAsset}.webp" alt="" aria-hidden="true" loading="lazy"/>
    <div class="nora-context-copy"><p>${escapeHtml(eyebrow)}</p><h2>${escapeHtml(title)}</h2><span>${escapeHtml(description)}</span></div>
    ${actionMarkup}
  </aside>`;
}

export function renderToolShell({
  toolId = "",
  header = {},
  statusLabel = "",
  statusKind = "info",
  actions = null,
  className = "",
  headingLevel = 1,
  titleId = "",
  summaryHtml = "",
  workspaceHtml = "",
  resultsHtml = "",
  historyHtml = "",
  guidance = null,
  nora = {},
  noraData = {},
  nextStep = null,
  // Solo herramientas (decisión 3): el enlace a la Base de estudio no se
  // muestra por defecto; la opción queda como opt-in explícito para un
  // despliegue que sí incluya el curso.
  studyLink = false,
} = {}) {
  const tool = toolId ? toolById(toolId) : null;
  const base = tool ? toolShellHeader(toolId) : { eyebrow: "", title: "", description: "", actionLabel: "" };
  const shellId = tool?.id ?? header.id ?? "tool";
  const mergedHeader = {
    eyebrow: header.eyebrow ?? base.eyebrow,
    title: header.title ?? base.title,
    description: header.description ?? base.description,
  };
  const headerHtml = renderToolHeader({
    id: shellId,
    eyebrow: mergedHeader.eyebrow,
    title: mergedHeader.title,
    description: mergedHeader.description,
    statusLabel,
    statusKind,
    actions: actions ?? [{ label: "Volver a Herramientas", section: "tools", arrow: false }],
    className,
    headingLevel,
    titleId,
  });
  const guidanceHtml = guidance ? renderToolGuidance(guidance) : "";
  // La tarjeta de Nora es parte del shell por defecto (Fase 4: el texto
  // cambia según la herramienta y los datos disponibles en `noraData`);
  // un espacio la omite con `nora: false`.
  const noraDefaults = tool ? noraToolContext(toolId, noraData) : null;
  const noraHtml = nora === false
    ? ""
    : renderNoraContextCard({
        eyebrow: nora.eyebrow ?? "NORA · AYUDA CONTEXTUAL",
        title: nora.title ?? noraDefaults?.title ?? "Nora te acompaña con contexto",
        description: nora.description ?? noraDefaults?.description ?? "Pregunta sobre el uso de esta herramienta o pide orientación educativa. Abrir el asistente no comparte tus datos ni tus archivos.",
        actionLabel: nora.actionLabel ?? "Abrir Nora",
        section: nora.section ?? "advisor",
        cfdiAction: nora.cfdiAction ?? "",
        avatarState: nora.avatarState ?? "ready",
        className: nora.className ?? "",
      });
  const nextTool = tool ? nextToolInFlow(toolId) : null;
  let nextStepHtml = "";
  if (nextStep !== false) {
    if (typeof nextStep === "string" && nextStep) {
      nextStepHtml = `<p class="tool-shell-next"><b>Siguiente paso:</b> ${escapeHtml(nextStep)}</p>`;
    } else if (nextTool) {
      nextStepHtml = `<button type="button" class="tools-card-next tool-shell-next" data-tool-action="${escapeHtml(nextTool.id)}" aria-label="Siguiente paso: ${escapeHtml(nextTool.title)}">Siguiente: ${escapeHtml(nextTool.title)} <span aria-hidden="true">→</span></button>`;
    } else if (tool) {
      nextStepHtml = `<p class="tool-shell-next">Es el último paso del flujo recomendado.</p>`;
    }
  }
  const studyHtml = studyLink
    ? `<button type="button" class="button button-quiet tool-shell-study" data-section="study">Repasa en la Base de estudio <span aria-hidden="true">→</span></button>`
    : "";
  const footHtml = nextStepHtml || studyHtml
    ? `<footer class="tool-shell-foot">${nextStepHtml}${studyHtml}</footer>`
    : "";
  return `<div class="tool-shell" data-tool-shell-root="${escapeHtml(shellId)}">${headerHtml}${summaryHtml ? `<div class="tool-shell-summary">${summaryHtml}</div>` : ""}${workspaceHtml}${resultsHtml ? `<section class="tool-shell-results" aria-label="Resultados">${resultsHtml}</section>` : ""}${historyHtml ? `<section class="tool-shell-history" aria-label="Historial">${historyHtml}</section>` : ""}${guidanceHtml}${noraHtml}${footHtml}</div>`;
}
