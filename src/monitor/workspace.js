import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { readMonitorSignals } from "./signals.js";
import {
  MONITOR_SEVERITY_LABELS,
  MONITOR_SOURCES,
  collectMonitorAlerts,
  summarizeMonitor,
  summarizeMonitorSources,
  upcomingDueDates,
} from "./aggregator.js";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;",
}[character]));

export const MONITOR_TODAY_LABEL = "Hoy";

export function resetMonitorWorkspace() {
  monitorState.severityFilter = "all";
  monitorState.sourceFilter = "all";
}

export const monitorState = {
  severityFilter: "all",
  sourceFilter: "all",
};

function dueDateLabel(due) {
  if (due.daysUntil === 0) return MONITOR_TODAY_LABEL;
  if (due.daysUntil === 1) return "Mañana";
  return `en ${due.daysUntil} días`;
}

function formatRecordedAt(recordedAt) {
  if (!recordedAt) return "";
  const date = new Date(recordedAt);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function renderKpiCard({ label, value, tone = "" }) {
  return `<div class="monitor-kpi${tone ? ` is-${tone}` : ""}"><span>${escapeHtml(label)}</span><strong>${value}</strong></div>`;
}

function renderSourceStatus({ source, label, toolLabel, section, hasData, recordedAt, alertCount }) {
  const status = !hasData
    ? { className: "is-empty", text: "Sin datos: todavía no se cargó nada en esta herramienta." }
    : alertCount > 0
      ? { className: "is-alert", text: `${alertCount} alerta${alertCount === 1 ? "" : "s"} abierta${alertCount === 1 ? "" : "s"} · registrado ${formatRecordedAt(recordedAt)}` }
      : { className: "is-ok", text: `Sin alertas · registrado ${formatRecordedAt(recordedAt)}` };
  return `<li class="monitor-source ${status.className}">
    <div><strong>${escapeHtml(label)}</strong><span>${escapeHtml(status.text)}</span></div>
    <button type="button" class="button button-quiet" data-section="${escapeHtml(section)}">Abrir ${escapeHtml(toolLabel)}</button>
  </li>`;
}

function renderAlert(alert) {
  const source = MONITOR_SOURCES[alert.source];
  return `<li class="monitor-alert is-${escapeHtml(alert.severity)}">
    <div class="monitor-alert-head">
      <span class="monitor-severity">${escapeHtml(MONITOR_SEVERITY_LABELS[alert.severity] ?? alert.severity)}</span>
      <span class="monitor-source-badge">${escapeHtml(source?.label ?? alert.source)}</span>
      ${alert.count > 1 ? `<span class="monitor-count">× ${alert.count}</span>` : ""}
      ${alert.recordedAt ? `<span class="monitor-recorded">${escapeHtml(formatRecordedAt(alert.recordedAt))}</span>` : ""}
    </div>
    <strong>${escapeHtml(alert.title)}</strong>
    <p>${escapeHtml(alert.detail)}</p>
    <button type="button" class="button button-quiet" data-section="${escapeHtml(source?.section ?? "tools")}">Abrir ${escapeHtml(source?.toolLabel ?? "Herramientas")}</button>
  </li>`;
}

export function renderMonitorWorkspace() {
  const signals = readMonitorSignals();
  const alerts = collectMonitorAlerts(signals);
  const summary = summarizeMonitor(alerts);
  const sources = summarizeMonitorSources(signals, alerts);
  const dueDates = upcomingDueDates();
  const hasData = sources.some((source) => source.hasData);
  const filtered = alerts.filter((alert) =>
    (monitorState.severityFilter === "all" || alert.severity === monitorState.severityFilter)
    && (monitorState.sourceFilter === "all" || alert.source === monitorState.sourceFilter));

  const statusLabel = !hasData
    ? "Sin datos en esta sesión"
    : summary.total === 0
      ? "Sin alertas abiertas"
      : `${summary.total} alerta${summary.total === 1 ? "" : "s"} abierta${summary.total === 1 ? "" : "s"}`;
  const statusKind = !hasData ? "pending" : summary.bySeverity.blocking > 0 ? "error" : summary.total > 0 ? "attention" : "ready";
  const nextStep = !hasData
    ? "Carga datos en alguna herramienta (analiza un CFDI, prepara una DIOT, revisa Pólizas o Conciliación) y las alertas aparecerán aquí."
    : summary.bySeverity.blocking > 0
      ? "Hay alertas bloqueantes: revisa primero las que impiden descargar o cerrar."
      : summary.total > 0
        ? "Revisa cada alerta en su herramienta de origen y decide qué hacer."
        : "Sin alertas abiertas: las herramientas que cargaste no tienen pendientes que mostrar.";
  const pendingItems = !hasData
    ? ["Ninguna herramienta ha registrado señales en esta sesión."]
    : sources
      .filter((source) => source.alertCount > 0)
      .map((source) => `${source.alertCount} alerta${source.alertCount === 1 ? "" : "s"} en ${source.label}.`);

  const dueSoon = dueDates.filter((due) => due.daysUntil <= 30).length;

  // H-03: el workspace vive dentro de `<main class="content">`, como
  // Pólizas y CFDI: las reglas de `.tool-guidance` en platform-theme.css
  // solo aplican bajo `.content`. Sin ese envoltorio el bloque de estado
  // salía como texto plano y pegado al borde.
  return `<main id="contenido" class="content" data-monitor-page tabindex="-1"><section class="monitor-page">
    <div class="monitor-header">${renderToolHeader({
      eyebrow: "PASO 7 · REVISIÓN LOCAL",
      title: "Monitor fiscal",
      description: "Alertas y vencimientos reales de esta sesión, reunidos en una sola vista.",
      statusLabel,
      statusKind,
      actions: [{ label: "Abrir Herramientas", section: "tools" }],
      titleId: "monitor-title",
    })}</div>
    ${renderToolGuidance({
      state: "revisión local",
      nextStep,
      pending: pendingItems,
      boundary: "El Monitor agrega señales locales de esta sesión. No valida ante el SAT, no presenta declaraciones y no contabiliza. Con sesión iniciada, las alertas se guardan fuera de la sesión y se restauran al volver.",
    })}
    <div class="monitor-kpis" role="group" aria-label="Contadores por severidad">
      ${renderKpiCard({ label: "Bloqueantes", value: summary.bySeverity.blocking, tone: "blocking" })}
      ${renderKpiCard({ label: "Alta", value: summary.bySeverity.high, tone: "high" })}
      ${renderKpiCard({ label: "A revisar", value: summary.bySeverity.review, tone: "review" })}
      ${renderKpiCard({ label: "Informativas", value: summary.bySeverity.info, tone: "info" })}
      ${renderKpiCard({ label: "Vencimientos próximos (30 días)", value: dueSoon })}
    </div>
    <div class="monitor-filters">
      <label class="monitor-field"><span>Severidad</span><select data-monitor-filter="severity">
        <option value="all"${monitorState.severityFilter === "all" ? " selected" : ""}>Todas</option>
        ${Object.entries(MONITOR_SEVERITY_LABELS).map(([value, label]) => `<option value="${value}"${monitorState.severityFilter === value ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}
      </select></label>
      <label class="monitor-field"><span>Origen</span><select data-monitor-filter="source">
        <option value="all"${monitorState.sourceFilter === "all" ? " selected" : ""}>Todos</option>
        ${Object.entries(MONITOR_SOURCES).map(([value, source]) => `<option value="${value}"${monitorState.sourceFilter === value ? " selected" : ""}>${escapeHtml(source.label)}</option>`).join("")}
      </select></label>
      <button type="button" class="button button-quiet" data-monitor-refresh>Actualizar</button>
    </div>
    ${!hasData ? `<div class="monitor-empty">
      <strong>Sin datos todavía.</strong>
      <p>El Monitor no inventa alertas: muestra solo las señales reales que ya cargaste en esta sesión. Analiza un CFDI, prepara una DIOT, revisa Pólizas o Conciliación, o confirma un papel de trabajo, y sus alertas aparecerán aquí cuando vuelvas.</p>
    </div>` : ""}
    ${hasData && alerts.length === 0 ? `<div class="monitor-empty">
      <strong>Sin alertas abiertas.</strong>
      <p>Las herramientas cargadas en esta sesión no tienen pendientes que mostrar.</p>
    </div>` : ""}
    ${hasData && alerts.length > 0 ? (filtered.length > 0
      ? `<ul class="monitor-alerts">${filtered.map(renderAlert).join("")}</ul>`
      : `<div class="monitor-empty"><strong>Sin alertas para este filtro.</strong><p>Cambia la severidad o el origen para ver otras alertas.</p></div>`)
      : ""}
    <section class="monitor-section" aria-labelledby="monitor-due-title">
      <h2 id="monitor-due-title">Vencimientos del calendario fiscal</h2>
      <p class="monitor-section-note">Fechas generales del calendario fiscal. Si el día cae en día inhábil, la fecha se recorre al siguiente día hábil. Verifica fechas y obligaciones en el portal del SAT.</p>
      <ul class="monitor-due-list">${dueDates.map((due) => `<li class="monitor-due${due.daysUntil <= 30 ? " is-soon" : ""}">
        <div><strong>${escapeHtml(due.label)}</strong><span>${escapeHtml(due.detail)}</span></div>
        <div class="monitor-due-date"><strong>${escapeHtml(due.date)}</strong><span>${escapeHtml(dueDateLabel(due))}</span></div>
        ${due.targetSection ? `<button type="button" class="button button-quiet" data-section="${escapeHtml(due.targetSection)}">Ir a la herramienta</button>` : ""}
      </li>`).join("")}</ul>
    </section>
    <section class="monitor-section" aria-labelledby="monitor-sources-title">
      <h2 id="monitor-sources-title">Fuentes de esta sesión</h2>
      <p class="monitor-section-note">Cada fuente registra sus señales al salir de su herramienta. Al cerrar sesión, todas se borran.</p>
      <ul class="monitor-sources">${sources.map(renderSourceStatus).join("")}</ul>
    </section>
  </section></main>`;
}

export function bindMonitorWorkspace(host, { onUpdate = () => {}, cleanupScope } = {}) {
  if (!host?.addEventListener) throw new TypeError("El Monitor fiscal necesita un host DOM.");
  if (!cleanupScope?.addEventListener) throw new TypeError("El Monitor fiscal necesita CleanupScope.");
  // Delegación en el host: el contenido se re-renderiza con innerHTML y los
  // listeners directos se perderían; los delegados sobreviven.
  const update = () => onUpdate();
  cleanupScope.addEventListener(host, "click", (event) => {
    if (event.target.closest?.("[data-monitor-refresh]")) update();
  });
  cleanupScope.addEventListener(host, "change", (event) => {
    const select = event.target.closest?.("[data-monitor-filter]");
    if (!select) return;
    const field = select.dataset.monitorFilter;
    if (field === "severity") monitorState.severityFilter = select.value;
    else if (field === "source") monitorState.sourceFilter = select.value;
    update();
  });
}

export const __test = {
  dueDateLabel,
  formatRecordedAt,
  renderKpiCard,
  renderSourceStatus,
  renderAlert,
};
