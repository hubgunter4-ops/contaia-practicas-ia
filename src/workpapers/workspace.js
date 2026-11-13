import { renderNoraContextCard, renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { buildWorkpapersDemo, WORKPAPER_DEMO_PERIODS, WORKPAPER_DEMO_TYPES } from "./demo-data.js";
import { buildCfdiSourceSnapshot } from "../app/source-capabilities.js";
import { normalizeCfdiSnapshot, normalizePayments, describeCfdiSnapshot, isValidBusinessRfc, fingerprintForSnapshot } from "./sources.js";
import { applyVatRules } from "./rules.js";
import { buildVatSheet } from "./engine.js";
import { buildAuditSheet } from "./audit.js";
import { buildCashSheet } from "./cash.js";
import { buildWorkpaperWorkbookSpec, buildWorkpaperWorkbookDownload } from "./xlsx.js";
import { buildWorkpaperBook, confirmWorkpaperBook } from "./book.js";
import { saveWorkpaperBook, loadWorkpaperBook, clearWorkpaperBook } from "./store.js";
import { formatMinor } from "../journal/money.js";
import {
  cancelToolStateSaves, deleteToolState, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";

// Bloque 53 (Fase 3 de Papeles): el papel confirmado se guarda fuera de
// la sesión, en la cuenta del usuario. Una fila por usuario en
// `tool_states`; el libro solo trae agregados y referencias opacas,
// nunca XML ni extractos.
const WORKPAPERS_TOOL_KEY = "workpapers";
const WORKPAPERS_STATE_SCHEMA_VERSION = "contaia.workpapers.book.v1";

/** Programa el guardado del papel en el servidor (debounce de 1 s).
 *  Sin sesión no se programa nada; sin huella no hay nada que guardar. */
function scheduleWorkpaperBookServerSave(book) {
  if (!book?.fingerprint) return false;
  return scheduleToolStateSave(getToolStateClient(), {
    toolKey: WORKPAPERS_TOOL_KEY,
    userId: getToolStateUserId(),
    state: { fingerprint: book.fingerprint, book },
    schemaVersion: WORKPAPERS_STATE_SCHEMA_VERSION,
  });
}

// Pestañas de la demo (modo Práctica) y del papel real.
const PRACTICE_TABS = Object.freeze([
  Object.freeze({ id: "demo", label: "Flujo guiado" }),
  Object.freeze({ id: "sheet", label: "Hoja de cálculo" }),
  Object.freeze({ id: "provenance", label: "Procedencia" }),
  Object.freeze({ id: "plans", label: "Planes" }),
]);
const REAL_TABS = Object.freeze([
  Object.freeze({ id: "paper", label: "Papel" }),
  Object.freeze({ id: "provenance", label: "Procedencia" }),
]);
const STAGES = Object.freeze([
  Object.freeze({ id: "sources", label: "Fuentes" }),
  Object.freeze({ id: "rule", label: "Regla" }),
  Object.freeze({ id: "entry", label: "Póliza" }),
  Object.freeze({ id: "sheet", label: "Hoja" }),
  Object.freeze({ id: "save", label: "Confirmación" }),
]);
const REAL_TYPES = Object.freeze([
  Object.freeze({ id: "vat", label: "IVA y ventas", description: "Papel real en esta fase.", available: true }),
  Object.freeze({ id: "audit", label: "Revisión de pólizas", description: "Papel real en esta fase.", available: true }),
  Object.freeze({ id: "cash", label: "Cobros y pagos", description: "Papel real en esta fase.", available: true }),
]);

const emptyState = () => ({
  mode: "real",
  type: "vat",
  periodId: "2026-10",
  activeTab: "paper",
  stageIndex: 0,
  ruleState: "proposed",
  refreshCount: 0,
  saved: false,
  notice: "",
  // Papel real (fase 2).
  realPeriodId: "",
  realCurrency: "",
  businessRfc: "",
  rfcError: "",
  book: null,
  bookError: "",
  sourceSnapshot: null,
  sourceDescribed: null,
  handoffNotice: "",
  xlsxBusy: false,
});

export const workpapersState = emptyState();

// Capacidades que la isla recibe del shell (getAnalysis, consumeSourceHandoff).
let workpapersCapabilities = { getAnalysis: () => null, consumeSourceHandoff: () => null };
let workpapersSessionEpoch = 0;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
const money = (value) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
const moneyCents = (cents, currency = "MXN") => formatMinor(String(cents ?? "0"), currency);

export function resetWorkpapersWorkspace() {
  cancelToolStateSaves(WORKPAPERS_TOOL_KEY);
  Object.assign(workpapersState, emptyState());
  workpapersCapabilities = { getAnalysis: () => null, consumeSourceHandoff: () => null };
}

/**
 * Señal para el Monitor fiscal: advertencias del papel de trabajo real.
 * Sin papel construido devuelve null (la fuente no aporta nada). La demo
 * del modo "Práctica" no genera señales: es ficticia.
 */
export function collectWorkpapersMonitorSignals() {
  const book = workpapersState.book;
  if (!book) return null;
  return {
    status: book.status,
    warnings: (book.warnings ?? []).map((warning) => ({
      id: warning.id,
      severity: warning.severity,
      message: warning.message,
    })),
    periodId: book.periodId ?? null,
    type: book.type ?? null,
  };
}

function liveAnalysis() {
  try { return workpapersCapabilities.getAnalysis?.() || null; } catch { return null; }
}

function liveAnalysisFingerprint() {
  const analysis = liveAnalysis();
  if (!analysis || (!Array.isArray(analysis.facturas) || !analysis.facturas.length) && (!Array.isArray(analysis.pagos) || !analysis.pagos.length)) return null;
  return fingerprintForSnapshot({ analysis });
}

// Un papel guardado por la Fase 1 no trae las columnas, etiquetas ni
// métricas que la Fase 2 necesita para renderizar y exportar: se descarta
// y se reconstruye en un clic, sin mostrar ceros engañosos.
export function isRestorableWorkpaperBook(book) {
  return Boolean(book?.sheet?.valueLabels && Array.isArray(book.sheet?.detailColumns) && Array.isArray(book.sheet?.metrics));
}

function restoreBookFromSession() {
  const fingerprint = liveAnalysisFingerprint();
  if (!fingerprint) return false;
  const book = loadWorkpaperBook({ sessionEpoch: workpapersSessionEpoch, fingerprint });
  if (!book || !isRestorableWorkpaperBook(book)) return false;
  workpapersState.book = book;
  workpapersState.type = book.type || "vat";
  workpapersState.mode = "real";
  workpapersState.activeTab = "paper";
  return true;
}

/**
 * Bloque 53: restaura el papel guardado en el servidor, si lo hay.
 * Solo se aplica si el análisis CFDI vigente tiene la misma huella que
 * el papel guardado (las fuentes son las mismas); sin análisis vigente
 * no se puede verificar la procedencia y no se restaura nada. La isla
 * la llama al montar, después de `initWorkpapersWorkspace`, y repinta
 * si devuelve true. Nunca lanza.
 */
export async function restoreWorkpaperBookFromServer() {
  if (workpapersState.book) return false;
  const client = getToolStateClient();
  if (!client || !getToolStateUserId()) return false;
  const server = await loadNewerToolState(client, WORKPAPERS_TOOL_KEY, { localSavedAt: "", schemaVersion: WORKPAPERS_STATE_SCHEMA_VERSION });
  if (!server?.state?.book || !isRestorableWorkpaperBook(server.state.book)) return false;
  const fingerprint = liveAnalysisFingerprint();
  if (!fingerprint || server.state.fingerprint !== fingerprint) return false;
  workpapersState.book = server.state.book;
  workpapersState.type = server.state.book.type || "vat";
  workpapersState.mode = "real";
  workpapersState.activeTab = "paper";
  return true;
}

// Bloque 37: aplica un snapshot CFDI ya autorizado (desde el lease o
// desde la re-autorización en un clic). Es la única vía por la que el
// papel recibe fuentes: nunca se lee el análisis en silencio.
export function acceptWorkpapersCfdiHandoff(snapshot) {
  if (!snapshot?.analysis) return false;
  try {
    const described = describeCfdiSnapshot(snapshot);
    workpapersState.sourceSnapshot = snapshot;
    workpapersState.sourceDescribed = described;
    workpapersState.mode = "real";
    workpapersState.handoffNotice = `Análisis recibido desde CFDI: ${described.invoiceCount} comprobante(s). Captura tu RFC y elige el periodo para construir el papel.`;
    return true;
  } catch {
    workpapersState.bookError = "invalid";
    workpapersState.notice = "El análisis recibido no se pudo leer. Vuelve al Analizador CFDI y reautoriza las fuentes.";
    return false;
  }
}

function consumePendingHandoff() {
  let snapshot = null;
  try {
    snapshot = workpapersCapabilities.consumeSourceHandoff?.() || null;
  } catch {
    workpapersState.bookError = "expired";
    workpapersState.notice = "La capacidad de fuentes expiró (30 s, un solo uso). Vuelve al Analizador CFDI y pulsa «Usar en Papeles» de nuevo.";
    return;
  }
  if (!snapshot) return;
  acceptWorkpapersCfdiHandoff(snapshot);
}

export function initWorkpapersWorkspace({ sessionEpoch = 0, getAnalysis, consumeSourceHandoff } = {}) {
  workpapersSessionEpoch = sessionEpoch;
  if (typeof getAnalysis === "function") workpapersCapabilities.getAnalysis = getAnalysis;
  if (typeof consumeSourceHandoff === "function") workpapersCapabilities.consumeSourceHandoff = consumeSourceHandoff;
  if (workpapersState.book) return;
  if (restoreBookFromSession()) return;
  consumePendingHandoff();
}

function buildBookFromSnapshot(snapshot) {
  const rfc = String(workpapersState.businessRfc || "").trim().toUpperCase();
  if (!isValidBusinessRfc(rfc)) {
    workpapersState.rfcError = "Captura un RFC válido de 12 o 13 caracteres (ej. ABC010101ABC).";
    return false;
  }
  workpapersState.rfcError = "";
  const normalized = normalizeCfdiSnapshot(snapshot, { businessRfc: rfc });
  if (!normalized.ok) {
    workpapersState.notice = "No se pudo normalizar el análisis CFDI.";
    return false;
  }
  const periodId = workpapersState.realPeriodId || normalized.periods.at(-1)?.id || "all";
  const period = normalized.periods.find((item) => item.id === periodId);
  const cutoff = period ? period.cutoff : normalized.periods.at(-1)?.cutoff || "";
  const currency = workpapersState.realCurrency || (normalized.currencies.includes("MXN") ? "MXN" : normalized.currencies[0] || "MXN");
  const type = workpapersState.type === "audit" || workpapersState.type === "cash" ? workpapersState.type : "vat";
  const typeLabel = type === "audit" ? "auditoría" : type === "cash" ? "caja" : "IVA";
  const { rows, warnings, ruleStates: vatRuleStates } = applyVatRules(normalized.rows, { counts: normalized.counts });
  let sheetResult;
  let ruleStates = vatRuleStates;
  let sheetWarnings = warnings;
  if (type === "audit") {
    sheetResult = buildAuditSheet({ normalized, annotated: rows, periodId, cutoff, currency, businessRfc: rfc });
    if (sheetResult.ok) { ruleStates = sheetResult.ruleStates; sheetWarnings = sheetResult.warnings; }
  } else if (type === "cash") {
    const normalizedPayments = normalizePayments(snapshot, { businessRfc: rfc });
    if (!normalizedPayments.ok) {
      workpapersState.notice = "No se pudieron normalizar los complementos de pago.";
      return false;
    }
    const excludedCurrencyCount = normalizedPayments.rows.filter((row) => row.currency !== currency).length;
    sheetResult = buildCashSheet({ payments: normalizedPayments.rows, unclassified: normalizedPayments.unclassified, excludedCurrencyCount, periodId, cutoff, currency, businessRfc: rfc });
    if (sheetResult.ok) { ruleStates = sheetResult.ruleStates; sheetWarnings = sheetResult.warnings; }
  } else {
    sheetResult = buildVatSheet({ rows, periodId, cutoff, currency, businessRfc: rfc });
  }
  if (!sheetResult.ok) {
    workpapersState.notice = type === "cash"
      ? "No hay complementos de pago en ese periodo y moneda. Elige otro periodo."
      : type === "audit"
        ? "No se pudo construir el papel de auditoría para ese periodo."
        : "No hay comprobantes de IVA en ese periodo y moneda. Elige otro periodo.";
    return false;
  }
  const fingerprint = fingerprintForSnapshot(snapshot);
  const book = buildWorkpaperBook({
    type, periodId, cutoff, currency, businessRfc: rfc,
    sheet: sheetResult.sheet, totals: sheetResult.totals,
    warnings: [...sheetWarnings, ...(type === "vat" ? sheetResult.warnings : [])], ruleStates,
    sourceSummary: { counts: normalized.counts, periods: normalized.periods.length, sourceIds: Array.isArray(snapshot.sourceIds) ? snapshot.sourceIds.length : 0 },
    fingerprint,
  });
  saveWorkpaperBook(book, { sessionEpoch: workpapersSessionEpoch });
  scheduleWorkpaperBookServerSave(book);
  workpapersState.book = book;
  workpapersState.bookError = "";
  workpapersState.activeTab = "paper";
  workpapersState.notice = book.status === "needs_review"
    ? "Papel construido con advertencias: revísalas antes de confirmar; no se presentará como cerrado."
    : `Papel de ${typeLabel} construido. Revisa la hoja y su procedencia, y confirma cuando estés listo.`;
  return true;
}

function currentDemo() {
  return buildWorkpapersDemo(workpapersState.periodId);
}

function bookStatusLabel(book) {
  if (!book) return "Sin fuentes autorizadas";
  if (book.status === "ready") return "Papel confirmado · solo sesión";
  if (book.status === "needs_review") return `Revisión pendiente · ${book.warnings.length} advertencia(s)`;
  return "Papel construido · sin confirmar";
}

function renderModeSwitch() {
  const real = workpapersState.mode === "real";
  return `<div class="workpapers-mode-switch" role="group" aria-label="Modo de Papeles de trabajo"><button type="button" data-workpapers-mode="real" aria-pressed="${real}">Papel real</button><button type="button" data-workpapers-mode="practice" aria-pressed="${!real}">Práctica · demo</button></div>`;
}

function renderRealTypeSelector() {
  return `<div class="workpapers-type-strip" aria-label="Tipos de papel de trabajo">${REAL_TYPES.map((type) => `<button type="button" data-workpapers-type="${type.id}" ${workpapersState.type === type.id ? 'aria-pressed="true" class="is-selected"' : ""} ${type.available ? "" : 'aria-disabled="true"'}><b>${escapeHtml(type.label)}</b><span>${escapeHtml(type.description)}</span></button>`).join("")}</div>`;
}

function renderRealUnavailable({ described, expired }) {
  if (expired) {
    return `<section class="workpapers-unavailable" aria-label="Fuentes expiradas"><h2>La autorización expiró</h2><p>La capacidad de fuentes dura 30 segundos y se consume una sola vez. Vuelve al Analizador CFDI y pulsa «Usar en Papeles» para reautorizarla.</p><button type="button" class="button button-primary" data-section="cfdi">Volver al Analizador CFDI</button></section>`;
  }
  if (!described) {
    return `<section class="workpapers-unavailable" aria-label="Sin fuentes autorizadas"><h2>Sin fuentes autorizadas</h2><p>Para construir un papel necesitas autorizar tus CFDI. No se muestra ningún total hasta que elijas explícitamente las fuentes.</p><p>Analiza tus CFDI y usa «Usar en Papeles», o abre el analizador desde aquí.</p><button type="button" class="button button-primary" data-section="cfdi">Ir al Analizador CFDI</button></section>`;
  }
  return "";
}

function renderRealAuthorize(described) {
  const periods = described.periods;
  const selectedPeriod = workpapersState.realPeriodId || periods.at(-1)?.id || "all";
  const currencies = described.currencies;
  const selectedCurrency = workpapersState.realCurrency || (currencies.includes("MXN") ? "MXN" : currencies[0] || "MXN");
  const typeLabel = workpapersState.type === "audit" ? "auditoría" : workpapersState.type === "cash" ? "caja" : "IVA";
  return `<section class="workpapers-authorize" aria-labelledby="workpapers-authorize-title"><div class="workpapers-section-heading"><div><p class="eyebrow">FUENTES AUTORIZADAS · ACCIÓN EXPLÍCITA</p><h2 id="workpapers-authorize-title">Construye el papel de ${escapeHtml(typeLabel)}</h2><p>El papel se construye solo con los CFDI que autorices aquí. Sin tu confirmación no se lee ninguna fuente.</p></div></div>
  <dl class="workpapers-source-summary"><div><dt>Comprobantes</dt><dd>${described.invoiceCount.toLocaleString("es-MX")} (${described.typeCounts.I} ingreso(s) · ${described.typeCounts.E} egreso(s))</dd></div><div><dt>Complementos de pago</dt><dd>${described.paymentCount.toLocaleString("es-MX")} (se usan en el papel de caja)</dd></div><div><dt>Monedas</dt><dd>${currencies.map(escapeHtml).join(", ") || "—"}</dd></div><div><dt>Periodos</dt><dd>${periods.length ? periods.map((period) => escapeHtml(period.label)).join(" · ") : "Sin fecha en los comprobantes"}</dd></div></dl>
  ${workpapersState.handoffNotice ? `<p class="workpapers-inline-note" role="status">${escapeHtml(workpapersState.handoffNotice)}</p>` : ""}
  <form class="workpapers-authorize-form" data-workpapers-authorize-form>
    <label for="workpapers-business-rfc">RFC de tu comercio o empresa</label>
    <input id="workpapers-business-rfc" data-workpapers-rfc name="businessRfc" maxlength="13" autocomplete="off" value="${escapeHtml(workpapersState.businessRfc)}" placeholder="Ej. ABC010101ABC" required />
    ${workpapersState.rfcError ? `<p class="workpapers-field-error" role="alert">${escapeHtml(workpapersState.rfcError)}</p>` : `<small>Se usa solo para separar ventas (eres emisor) de compras (eres receptor). No se envía a Nora ni a ningún servidor.</small>`}
    <label for="workpapers-real-period">Periodo</label>
    <select id="workpapers-real-period" data-workpapers-real-period>${periods.map((period) => `<option value="${period.id}" ${period.id === selectedPeriod ? "selected" : ""}>${escapeHtml(period.label)} · corte ${escapeHtml(period.cutoff)}</option>`).join("")}<option value="all" ${selectedPeriod === "all" ? "selected" : ""}>Todo el análisis</option></select>
    ${currencies.length > 1 ? `<label for="workpapers-real-currency">Moneda del papel</label><select id="workpapers-real-currency" data-workpapers-real-currency>${currencies.map((currency) => `<option value="${currency}" ${currency === selectedCurrency ? "selected" : ""}>${escapeHtml(currency)}</option>`).join("")}</select><small>Un papel, una moneda: nunca se mezclan divisas en los totales.</small>` : ""}
    <button type="button" class="button button-primary" data-workpapers-action="build-book">Construir papel de ${escapeHtml(typeLabel)}</button>
  </form></section>`;
}

function renderRealWarnings(book) {
  if (!book.warnings.length) return `<p class="workpapers-inline-note">Sin advertencias: cada total tiene procedencia y cada fórmula coincide con su total.</p>`;
  return `<ul class="workpapers-warning-list">${book.warnings.map((warning) => `<li class="is-${warning.severity === "blocking" ? "blocking" : "review"}"><b>${warning.severity === "blocking" ? "Revisar antes de cerrar" : "Revisar"}</b><span>${escapeHtml(warning.message)}</span></li>`).join("")}</ul>`;
}

function renderRealBook(book) {
  const currency = book.currency;
  const confirmed = book.status === "ready";
  const typeLabel = book.type === "audit" ? "auditoría" : book.type === "cash" ? "caja" : "IVA";
  const typeEyebrow = book.type === "audit" ? "PAPEL REAL · AUDITORÍA · SOLO SESIÓN" : book.type === "cash" ? "PAPEL REAL · CAJA · SOLO SESIÓN" : "PAPEL REAL · IVA Y VENTAS · SOLO SESIÓN";
  const detailUnit = book.type === "audit" ? "hallazgo(s)" : book.type === "cash" ? "pago(s)" : "comprobante(s)";
  const detailHeading = book.type === "audit" ? "Detalle por hallazgo" : book.type === "cash" ? "Detalle por complemento de pago" : "Detalle por comprobante";
  const summaryNote = book.type === "audit"
    ? "Cada total se evaluó con el motor de fórmulas y coincide con su fórmula. Los casos suman hallazgos de revisión del análisis autorizado."
    : book.type === "cash"
      ? "Cada total se evaluó con el motor de fórmulas y coincide con su fórmula. El flujo neto es cobros − pagos, derivado de los complementos autorizados."
      : "Cada total se evaluó con el motor de fórmulas y coincide con su fórmula. El IVA neto es trasladado − acreditable, derivado de los CFDI autorizados.";
  const labels = book.sheet.valueLabels || { base: "Base", iva: "IVA", total: "Total" };
  const kinds = book.sheet.valueKinds || { base: "money", iva: "money", total: "money" };
  const columns = Array.isArray(book.sheet.detailColumns) ? book.sheet.detailColumns : [];
  const metrics = Array.isArray(book.sheet.metrics) ? book.sheet.metrics : [];
  const metricClasses = ["is-jade", "is-petroleum", "is-validation", "is-coral"];
  const formatSummaryValue = (value, kind) => kind === "count" ? Number(BigInt(String(value ?? "0"))).toLocaleString("es-MX") : moneyCents(value, currency);
  const formatMetric = (metric) => metric.isCount ? Number(BigInt(String(metric.valueCents ?? "0"))).toLocaleString("es-MX") : moneyCents(metric.valueCents, currency);
  const formatDetailCell = (row, column) => {
    const raw = row?.[column.key];
    if (column.kind === "money") return moneyCents(raw, currency);
    if (column.kind === "number") return Number(BigInt(String(raw ?? "0"))).toLocaleString("es-MX");
    if (column.kind === "date") return escapeHtml(String(raw || "").slice(0, 10));
    return escapeHtml(raw === null || raw === undefined || raw === "" ? "—" : String(raw));
  };
  const detailRows = book.sheet.detail.slice(0, 50);
  return `<section class="workpapers-book" aria-label="Papel de ${escapeHtml(typeLabel)} construido">
  <div class="workpapers-book-heading"><div><p class="eyebrow">${typeEyebrow}</p><h2>Papel de ${escapeHtml(typeLabel)} · ${escapeHtml(book.periodId === "all" ? "Todo el análisis" : book.periodId)} · ${escapeHtml(currency)}</h2><span>Corte ${escapeHtml(book.cutoff || "—")} · RFC ${escapeHtml(book.businessRfc)} · ${book.sheet.detail.length} ${detailUnit}</span></div><span class="workpapers-status-chip is-${book.status}">${escapeHtml(bookStatusLabel(book))}</span></div>
  <div class="workpapers-metric-grid">
    ${metrics.map((metric, index) => `<article class="${metricClasses[index % metricClasses.length]}"><span>${escapeHtml(metric.label)}</span><b>${formatMetric(metric)}</b><small>${escapeHtml(metric.hint || "")}</small></article>`).join("")}
  </div>
  <div class="workpapers-table-wrap"><table class="workpapers-sheet-table"><thead><tr><th scope="col">Concepto</th><th scope="col">${escapeHtml(labels.base)}</th><th scope="col">${escapeHtml(labels.iva)}</th><th scope="col">${escapeHtml(labels.total)}</th><th scope="col">Fórmula</th><th scope="col">Verificación</th></tr></thead><tbody>${book.sheet.summary.map((row) => `<tr><td>${escapeHtml(row.concept)}</td><td>${formatSummaryValue(row.values.base, kinds.base)}</td><td>${formatSummaryValue(row.values.iva, kinds.iva)}</td><td>${formatSummaryValue(row.values.total, kinds.total)}</td><td><code>${escapeHtml(row.formulas.total)}</code></td><td>${row.matches ? "✓ Cuadra" : "⚠ Revisar"}</td></tr>`).join("")}</tbody></table></div>
  <p class="workpapers-inline-note">${summaryNote}</p>
  <h3>${detailHeading}</h3>
  <div class="workpapers-table-wrap"><table class="workpapers-sheet-table"><thead><tr>${columns.map((column) => `<th scope="col">${escapeHtml(column.label)}</th>`).join("")}</tr></thead><tbody>${detailRows.map((row) => `<tr>${columns.map((column) => `<td>${formatDetailCell(row, column)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
  ${book.sheet.detail.length > 50 ? `<p class="workpapers-inline-note">Se muestran las primeras 50 filas de ${book.sheet.detail.length}.</p>` : ""}
  <h3>Reglas aplicadas</h3>
  <ul class="workpapers-rule-list">${book.ruleStates.map((rule) => `<li><b>${escapeHtml(rule.title)}</b><span>${escapeHtml(rule.version)} · Aplicada · ${rule.affectedCount} fila(s) afectada(s)</span></li>`).join("")}</ul>
  <h3>Advertencias</h3>
  ${renderRealWarnings(book)}
  <div class="workpapers-download-actions"><button type="button" class="button button-primary" data-workpapers-action="download-xlsx" ${workpapersState.xlsxBusy ? "disabled" : ""}>${workpapersState.xlsxBusy ? "Preparando XLSX…" : "Descargar XLSX con fórmulas"}</button><small>Archivo .xlsx válido: Resumen con fórmulas reales, Detalle y Procedencia. Se genera en este navegador; no es declaración ni presentación ante el SAT.</small></div>
  <div class="workpapers-confirm-card"><div><b>${confirmed ? "Papel confirmado" : book.status === "needs_review" ? "Revisión pendiente" : "Confirma el papel"}</b><small>${confirmed ? "Confirmado en esta sesión, sin advertencias abiertas. No se creó archivo ni se escribió en una contabilidad." : book.status === "needs_review" ? "Hay advertencias abiertas: puedes confirmar, pero el papel seguirá en Revisión pendiente hasta resolverlas." : "La confirmación solo vive en esta sesión; al cerrar el navegador el papel se pierde."}</small></div><button type="button" class="button button-primary" data-workpapers-action="confirm-book" ${confirmed ? "disabled" : ""}>${confirmed ? "Papel confirmado" : "Confirmar papel"}</button><button type="button" class="button button-quiet" data-workpapers-action="discard-book">Quitar papel de la sesión</button></div>
  </section>`;
}

function triggerWorkpaperXlsxDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  return true;
}

async function downloadWorkpaperXlsx(onUpdate) {
  if (!workpapersState.book || workpapersState.xlsxBusy) return;
  workpapersState.xlsxBusy = true;
  workpapersState.notice = "Preparando el XLSX en este navegador…";
  onUpdate();
  try {
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildWorkpaperWorkbookSpec(workpapersState.book);
    const bytes = buildWorkpaperWorkbookDownload(xlsx, spec);
    triggerWorkpaperXlsxDownload(bytes, spec.fileName);
    workpapersState.notice = `XLSX descargado localmente con ${spec.sheets.length} hojas y fórmulas reales. No es una declaración ni se envió al SAT.`;
  } catch (error) {
    workpapersState.notice = error instanceof Error ? error.message : "No se pudo generar el XLSX local.";
  } finally {
    workpapersState.xlsxBusy = false;
    onUpdate();
  }
}

function renderRealProvenance(book) {
  return `<section class="workpapers-provenance" aria-labelledby="workpapers-provenance-title"><div class="workpapers-section-heading"><div><p class="eyebrow">TRAZABILIDAD · PAPEL REAL</p><h2 id="workpapers-provenance-title">Cada total explica su procedencia</h2><p>Fuente autorizada, corte, regla, fórmula y conteo de registros por celda. Sin XML ni identificadores completos fuera del snapshot de sesión.</p></div></div><div class="workpapers-provenance-list">${book.provenance.map((item) => `<article><div class="workpapers-provenance-cell"><b>${escapeHtml(item.cell)}</b><code>${escapeHtml(item.formula)}</code></div><dl><div><dt>Fuente</dt><dd>${escapeHtml(item.source)}</dd></div><div><dt>Corte</dt><dd>${escapeHtml(item.cutoff || "—")}</dd></div><div><dt>Registros</dt><dd>${item.count.toLocaleString("es-MX")}</dd></div><div><dt>Regla</dt><dd>${escapeHtml(item.rule)}</dd></div><div><dt>Total</dt><dd>${moneyCents(item.totalCents, book.currency)}</dd></div></dl></article>`).join("")}</div></section>`;
}

function renderRealMode() {
  const book = workpapersState.book;
  const expired = workpapersState.bookError === "expired";
  let described = workpapersState.sourceDescribed;
  if (!described && !book) {
    const analysis = liveAnalysis();
    if (analysis && (analysis.facturas?.length || analysis.pagos?.length)) {
      try { described = describeCfdiSnapshot({ analysis }); } catch { described = null; }
    }
  }
  const statusLabel = bookStatusLabel(book);
  const typeLabel = workpapersState.type === "audit" ? "auditoría" : workpapersState.type === "cash" ? "caja" : "IVA";
  const guidance = renderToolGuidance({
    state: statusLabel,
    nextStep: book
      ? book.status === "ready" ? "El papel está confirmado; descárgalo en XLSX con fórmulas desde el papel." : "Revisa las advertencias y confirma el papel cuando estés listo."
      : described ? `Captura tu RFC, elige el periodo y construye el papel de ${typeLabel}.` : "Autoriza tus CFDI desde el analizador para construir el papel.",
    pending: book && book.status !== "ready" ? [`Revisar ${book.warnings.length} advertencia(s) abierta(s).`] : [],
    boundary: "Papel en tu cuenta con sesión (solo en esta pestaña sin sesión): se descarga en XLSX con fórmulas, no se contabiliza ni se presenta ante el SAT.",
    tone: book?.status === "ready" ? "ready" : "info",
  });
  const header = renderToolHeader({
    id: "workpapers",
    eyebrow: "CONTAIA HERRAMIENTAS · PAPEL REAL",
    title: "Papeles de trabajo IA",
    description: "Construye papeles de IVA, auditoría y caja con tus CFDI autorizados: cálculo en centavos, fórmulas evaluadas y procedencia por celda. Solo lectura; con sesión se guarda en tu cuenta.",
    statusLabel,
    statusKind: book?.status === "ready" ? "ready" : "info",
    className: "workpapers-header",
    actions: [{ label: "Volver a Herramientas", section: "tools", arrow: false }],
  });
  const tab = REAL_TABS.some(({ id }) => id === workpapersState.activeTab) ? workpapersState.activeTab : "paper";
  const tabContent = book
    ? tab === "provenance" ? renderRealProvenance(book) : renderRealBook(book)
    : expired || !described
      ? renderRealUnavailable({ described, expired })
      : renderRealAuthorize(described);
  return `<main id="contenido" class="content workpapers-page" data-workpapers-page tabindex="-1">${header}${guidance}
    <section class="workpapers-privacy-banner" aria-label="Alcance del papel real"><span aria-hidden="true">◉</span><p><b>Papel guardado en tu cuenta.</b> El cálculo se hace en tu navegador con los CFDI que autorices; no se envía XML ni extractos a ningún servidor. Con sesión iniciada, el papel confirmado se guarda en tu cuenta y sigue ahí al volver; sin sesión, solo vive en esta pestaña.</p></section>
    ${renderModeSwitch()}
    ${renderRealTypeSelector()}
    <nav class="workpapers-tabs" role="tablist" aria-label="Vistas del papel real">${REAL_TABS.map((item) => `<button type="button" role="tab" id="workpapers-tab-${item.id}" aria-selected="${tab === item.id}" aria-controls="workpapers-panel-${item.id}" tabindex="${tab === item.id ? "0" : "-1"}" data-workpapers-tab="${item.id}">${escapeHtml(item.label)}</button>`).join("")}</nav>
    <section class="workpapers-tab-panel" id="workpapers-panel-${tab}" role="tabpanel" aria-labelledby="workpapers-tab-${tab}">${tabContent}</section>
    ${workpapersState.notice ? `<p class="workpapers-notice" role="status">${escapeHtml(workpapersState.notice)}</p>` : ""}
    ${renderNoraContextCard({ eyebrow: "NORA · ORIENTACIÓN", title: "Conoce el alcance antes de usar fuentes reales", description: "Puedes consultar cómo revisar una regla o una diferencia. Abrir Nora desde aquí no adjunta datos, hojas ni procedencia de este papel.", actionLabel: "Preguntar a Nora", avatarState: "ready", className: "workpapers-nora-card" })}
    <footer class="workpapers-disclaimer"><b>Alcance de la fase 2.</b><p>Los papeles de IVA, auditoría y caja son reales, con exportación XLSX y guardado en tu cuenta cuando hay sesión. El papel no timbra, no cancela, no captura movimientos, no modifica contabilidad y no es una declaración ni un formato oficial.</p></footer>
  </main>`;
}

// --- Modo Práctica (demo ficticia, sin cambios de comportamiento) ---

function renderStageRail() {
  return `<ol class="workpapers-stage-rail" aria-label="Flujo demostrativo">${STAGES.map((stage, index) => {
    const isCurrent = index === workpapersState.stageIndex;
    const state = index < workpapersState.stageIndex ? "Completada" : isCurrent ? "Etapa actual" : "Por iniciar";
    const className = index < workpapersState.stageIndex ? "is-complete" : isCurrent ? "is-current" : "is-upcoming";
    return `<li class="${className}"><button type="button" data-workpapers-stage="${index}" ${isCurrent ? 'aria-current="step"' : ""} aria-label="${escapeHtml(stage.label)} · ${state}"><span class="workpapers-stage-index" aria-hidden="true">${index < workpapersState.stageIndex ? "✓" : index + 1}</span><span class="workpapers-stage-copy"><b>${escapeHtml(stage.label)}</b><small>${state}</small></span></button></li>`;
  }).join("")}</ol>`;
}

function renderSources(demo) {
  return `<div class="workpapers-source-grid">${demo.sources.map((source) => `<article class="workpapers-source-card"><div><span class="workpapers-source-mark" aria-hidden="true">${source.id === "cfdi" ? "⌁" : source.id === "reconciliation" ? "↔" : "≡"}</span><p>${escapeHtml(source.status)}</p></div><h3>${escapeHtml(source.title)}</h3><b>${source.count.toLocaleString("es-MX")} registros ficticios</b><small>${escapeHtml(source.detail)}</small></article>`).join("")}</div>`;
}

function renderEntry(demo) {
  const debit = demo.entry.lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = demo.entry.lines.reduce((sum, line) => sum + line.credit, 0);
  return `<div class="workpapers-entry-card"><div class="workpapers-entry-heading"><div><p class="eyebrow">VISTA PREVIA · SIN CONTABILIZAR</p><h3>${escapeHtml(demo.entry.title)}</h3><span>${escapeHtml(demo.entry.reference)} · ${escapeHtml(demo.entry.status)}</span></div><b class="workpapers-review-chip">Revisión humana</b></div><div class="workpapers-table-wrap"><table class="workpapers-entry-table"><thead><tr><th scope="col">Cuenta</th><th scope="col">Cargo</th><th scope="col">Abono</th></tr></thead><tbody>${demo.entry.lines.map((line) => `<tr><td>${escapeHtml(line.account)}</td><td>${line.debit ? money(line.debit) : "—"}</td><td>${line.credit ? money(line.credit) : "—"}</td></tr>`).join("")}</tbody><tfoot><tr><th>Total</th><td>${money(debit)}</td><td>${money(credit)}</td></tr></tfoot></table></div><p class="workpapers-inline-note">La demostración solo muestra una propuesta. No crea, modifica ni aprueba una póliza.</p></div>`;
}

function renderSheet(demo, { compact = false } = {}) {
  return `<section class="workpapers-sheet-card ${compact ? "is-compact" : ""}" aria-label="Vista previa de hoja de cálculo"><div class="workpapers-sheet-heading"><div><p class="eyebrow">LIBRO XLSX · DEMOSTRACIÓN</p><h3>${escapeHtml(demo.workbook.title)}</h3><span>${demo.workbook.sheets.map((sheet) => escapeHtml(sheet.name)).join(" · ")}</span></div><span class="workpapers-sheet-badge">Fórmulas visibles</span></div><div class="workpapers-table-wrap"><table class="workpapers-sheet-table"><thead><tr><th scope="col">Concepto</th><th scope="col">Fuente</th><th scope="col">Base</th><th scope="col">IVA</th><th scope="col">Total</th><th scope="col">Fórmula</th></tr></thead><tbody>${demo.workbook.rows.map((row) => `<tr><td>${escapeHtml(row.concept)}</td><td>${escapeHtml(row.source)}</td><td>${money(row.base)}</td><td>${money(row.tax)}</td><td>${money(row.total)}</td><td><code>${escapeHtml(row.formula)}</code></td></tr>`).join("")}</tbody></table></div><p class="workpapers-inline-note">La demo no descarga un XLSX real; el papel real (IVA, auditoría o caja) sí lo descarga con fórmulas reales.</p></section>`;
}

function renderProvenance(demo) {
  return `<section class="workpapers-provenance" aria-labelledby="workpapers-provenance-title"><div class="workpapers-section-heading"><div><p class="eyebrow">TRAZABILIDAD DEMOSTRATIVA</p><h2 id="workpapers-provenance-title">Cada total explica su procedencia</h2><p>La demo registra qué consultaría, con qué corte y qué fórmula mostraría. No contiene datos de una empresa.</p></div></div><div class="workpapers-provenance-list">${demo.provenance.map((item) => `<article><div class="workpapers-provenance-cell"><b>${escapeHtml(item.cell)}</b><code>${escapeHtml(item.formula)}</code></div><dl><div><dt>Fuente</dt><dd>${escapeHtml(item.source)}</dd></div><div><dt>Corte</dt><dd>${escapeHtml(item.cutoff)}</dd></div><div><dt>Registros</dt><dd>${item.count.toLocaleString("es-MX")} ficticios</dd></div><div><dt>Total</dt><dd>${escapeHtml(item.total)}</dd></div></dl><p>${escapeHtml(item.note)}</p></article>`).join("")}</div></section>`;
}

function renderPlans() {
  return `<section class="workpapers-plans" aria-labelledby="workpapers-plans-title"><div class="workpapers-section-heading"><div><p class="eyebrow">ALCANCE DE PRODUCTO · PROPUESTA</p><h2 id="workpapers-plans-title">Demo para conocer el flujo; Fase 2 para operar con volumen</h2><p>Estos límites describen la propuesta. En Fase 2 no hay cobros, créditos ni bloqueos.</p></div></div><div class="workpapers-plan-grid"><article><p>FREE</p><h3>Explora el formato</h3><ul><li>Demo con datos ficticios.</li><li>Un papel local en la propuesta.</li><li>Hasta 500 filas por ejecución futura.</li><li>Exportación XLSX con fórmulas en el papel real.</li></ul><b>Sin pagos en esta fase</b></article><article class="is-premium"><p>PREMIUM</p><h3>Repite y profundiza</h3><ul><li>Múltiples papeles y periodos.</li><li>Hasta 5,000 filas por ejecución futura.</li><li>Créditos IA separados del volumen local.</li></ul><b>En preparación</b></article></div></section>`;
}

function renderFlowPanel(demo) {
  const stage = workpapersState.stageIndex;
  const ruleAccepted = workpapersState.ruleState === "accepted";
  const ruleRejected = workpapersState.ruleState === "rejected";
  const panel = stage === 0
    ? `<div class="workpapers-flow-copy"><p class="eyebrow">01 · SELECCIÓN SIMULADA</p><h2>Elige qué fuentes consultar</h2><p>La demostración reúne snapshots ficticios de CFDI, conciliación y pólizas. Una entrega posterior solicitará autorización expresa antes de leer cualquier fuente local real.</p></div>${renderSources(demo)}`
    : stage === 1
      ? `<div class="workpapers-flow-copy"><p class="eyebrow">02 · PROPUESTA DE REGLA</p><h2>La IA explica; tú decides</h2><p>Esta regla está predefinida para la demo. No llama a Nora, no usa un modelo y no cambia la contabilidad.</p></div><article class="workpapers-rule-card"><div><span class="workpapers-rule-mark" aria-hidden="true">◇</span><p>REGLA DEMOSTRATIVA</p><h3>${escapeHtml(demo.rule.title)}</h3><dl><div><dt>Condición</dt><dd>${escapeHtml(demo.rule.condition)}</dd></div><div><dt>Agrupación</dt><dd>${escapeHtml(demo.rule.grouping)}</dd></div><div><dt>Salida</dt><dd>${escapeHtml(demo.rule.output)}</dd></div></dl><small>${escapeHtml(demo.rule.rationale)}</small></div><div class="workpapers-rule-actions"><span class="workpapers-rule-state ${ruleAccepted ? "is-accepted" : ruleRejected ? "is-rejected" : ""}">${ruleAccepted ? "Regla revisada para la demo" : ruleRejected ? "Regla descartada en la demo" : "Pendiente de tu revisión"}</span><button type="button" class="button button-primary" data-workpapers-action="accept-rule">Aceptar para continuar</button><button type="button" class="button button-quiet" data-workpapers-action="reject-rule">Descartar propuesta</button></div></article>`
      : stage === 2
        ? `<div class="workpapers-flow-copy"><p class="eyebrow">03 · VISTA DE PÓLIZA</p><h2>Revisa antes de guardar</h2><p>${ruleAccepted ? "La demo muestra el resultado de la regla que aceptaste. Sigue siendo un borrador ficticio." : "La póliza se muestra como ejemplo; acepta una regla en el paso anterior para simular la decisión."}</p></div>${renderEntry(demo)}`
        : stage === 3
          ? `<div class="workpapers-flow-copy"><p class="eyebrow">04 · LIBRO CON FÓRMULAS</p><h2>Visualiza el papel de trabajo</h2><p>Los encabezados, fórmulas y totales son visibles para su revisión. Cambiar el periodo actualiza los valores demostrativos.</p></div>${renderSheet(demo)}`
          : `<div class="workpapers-flow-copy"><p class="eyebrow">05 · CONFIRMACIÓN</p><h2>${workpapersState.saved ? "Papel de demostración listo" : "Confirma el papel de demostración"}</h2><p>${workpapersState.saved ? "La confirmación solo vive en esta isla y se borrará al salir. No se creó ningún archivo ni se escribió en una contabilidad." : "En una fase posterior, esta acción guardará el papel fuera de la sesión. La demo simula el resultado sin persistir información."}</p></div><div class="workpapers-save-card"><span aria-hidden="true">${workpapersState.saved ? "✓" : "↓"}</span><div><b>${workpapersState.saved ? "Confirmación de demostración" : "Guardado local simulado"}</b><small>Periodo ${escapeHtml(demo.period.label)} · datos ficticios · procedencia visible</small></div><button type="button" class="button button-primary" data-workpapers-action="save-paper" ${workpapersState.saved ? "disabled" : ""}>${workpapersState.saved ? "Demo confirmada" : "Confirmar demostración"}</button></div>`;
  const previous = stage > 0 ? `<button type="button" class="button button-quiet" data-workpapers-action="previous-stage">Anterior</button>` : "";
  const next = stage < STAGES.length - 1 ? `<button type="button" class="button button-primary" data-workpapers-action="next-stage">${stage === 0 ? "Ver regla" : stage === 1 ? "Ver póliza" : stage === 2 ? "Ver hoja" : "Ver confirmación"} <span aria-hidden="true">→</span></button>` : "";
  return `<section class="workpapers-flow-stage" aria-labelledby="workpapers-flow-title"><div class="workpapers-stage-title"><div><p class="eyebrow">DEMO INTERACTIVA · DATOS FICTICIOS</p><h2 id="workpapers-flow-title">${escapeHtml(STAGES[stage].label)} · ${stage + 1} de ${STAGES.length}</h2></div><span>Sin fuentes reales ni IA remota</span></div>${panel}<div class="workpapers-flow-actions">${previous}${next}</div></section>`;
}

function renderPracticeMode() {
  const demo = currentDemo();
  const tab = PRACTICE_TABS.some(({ id }) => id === workpapersState.activeTab) ? workpapersState.activeTab : "demo";
  const stageIndex = Math.max(0, Math.min(STAGES.length - 1, Number(workpapersState.stageIndex) || 0));
  const stage = STAGES[stageIndex];
  const tabLabel = PRACTICE_TABS.find(({ id }) => id === tab)?.label || "Flujo guiado";
  const statusLabel = tab === "demo" ? workpapersState.saved ? "Demo confirmada · solo sesión" : `Paso ${stageIndex + 1} de ${STAGES.length} · ${stage.label}` : `${tabLabel} · datos ficticios`;
  const guidance = renderToolGuidance({
    state: statusLabel,
    nextStep: tab !== "demo" ? "Explora el flujo guiado para recorrer una demostración completa." : workpapersState.saved ? "Continúa explorando la hoja y su procedencia; la confirmación se borra al salir." : stageIndex < STAGES.length - 1 ? `Continúa con la etapa «${STAGES[stageIndex + 1].label}» del recorrido.` : "Revisa la confirmación de demostración; no se creará un archivo ni se escribirá en una contabilidad.",
    pending: tab === "demo" && !workpapersState.saved && stageIndex < STAGES.length - 1 ? [`Recorrer la etapa «${STAGES[stageIndex + 1].label}» si deseas completar la demo.`] : [],
    boundary: "La demo usa cifras ficticias en memoria; no consulta fuentes reales, no usa IA remota y no persiste ni modifica contabilidad.",
    tone: workpapersState.saved ? "ready" : "info",
  });
  const header = renderToolHeader({
    id: "workpapers",
    eyebrow: "CONTAIA HERRAMIENTAS · DEMO INTERACTIVA",
    title: "Papeles de trabajo IA",
    description: "Explora cómo una hoja puede reunir fórmulas, totales y procedencia sin alterar la contabilidad. Esta versión usa exclusivamente datos ficticios.",
    statusLabel,
    statusKind: workpapersState.saved ? "ready" : "info",
    className: "workpapers-header",
    actions: [{ label: "Volver a Herramientas", section: "tools", arrow: false }],
  });
  const tabContent = tab === "sheet" ? renderSheet(demo) : tab === "provenance" ? renderProvenance(demo) : tab === "plans" ? renderPlans() : renderFlowPanel(demo);
  const maxTrend = Math.max(...demo.trend.map(({ value }) => value), 1);
  return `<main id="contenido" class="content workpapers-page" data-workpapers-page tabindex="-1">${header}${guidance}
    <section class="workpapers-privacy-banner" aria-label="Alcance de la demostración"><span aria-hidden="true">◉</span><p><b>Demo local y ficticia.</b> La demo no consulta CFDI, bancos, perfiles ni pólizas reales; no usa créditos, modelos, endpoints ni persistencia. Al salir, se borra cada selección y confirmación de esta demostración.</p></section>
    ${renderModeSwitch()}
    <section class="workpapers-dashboard" aria-label="Resumen demostrativo"><div class="workpapers-period-control"><div><p class="eyebrow">PERIODO DE DEMOSTRACIÓN</p><label for="workpapers-period">Corte y recálculo simulado</label><select id="workpapers-period" data-workpapers-period>${WORKPAPER_DEMO_PERIODS.map((period) => `<option value="${period.id}" ${period.id === demo.period.id ? "selected" : ""}>${escapeHtml(period.label)} · corte ${escapeHtml(period.cutoff)}</option>`).join("")}</select></div><div><span>Actualización ${workpapersState.refreshCount ? `simulada · ${workpapersState.refreshCount}` : "pendiente"}</span><button type="button" class="button button-quiet" data-workpapers-action="refresh">Actualizar datos demo</button></div></div><div class="workpapers-metric-grid">${demo.metrics.map((metric) => `<article class="is-${metric.tone}"><span>${escapeHtml(metric.label)}</span><b>${money(metric.value)}</b><small>Valor ficticio agregado</small></article>`).join("")}</div><div class="workpapers-trend" aria-label="Tendencia demostrativa de ventas"><div><p class="eyebrow">TENDENCIA · DEMO</p><h2>Actividad por periodo</h2><span>Sin proyección financiera ni datos reales</span></div><div class="workpapers-bars" aria-hidden="true">${demo.trend.map((item) => `<span style="--bar:${Math.max(18, Math.round(item.value / maxTrend * 100))}%"><i></i><b>${escapeHtml(item.label)}</b></span>`).join("")}</div></div></section>
    <nav class="workpapers-tabs" role="tablist" aria-label="Vistas de Papeles de trabajo IA">${PRACTICE_TABS.map((item) => `<button type="button" role="tab" id="workpapers-tab-${item.id}" aria-selected="${tab === item.id}" aria-controls="workpapers-panel-${item.id}" tabindex="${tab === item.id ? "0" : "-1"}" data-workpapers-tab="${item.id}">${escapeHtml(item.label)}</button>`).join("")}</nav>
    <section class="workpapers-tab-panel" id="workpapers-panel-${tab}" role="tabpanel" aria-labelledby="workpapers-tab-${tab}">${tab === "demo" ? renderStageRail() : ""}${tabContent}</section>
    ${workpapersState.notice ? `<p class="workpapers-notice" role="status">${escapeHtml(workpapersState.notice)}</p>` : ""}
    <section class="workpapers-template-strip" aria-label="Tipos de papel de trabajo futuros"><p class="eyebrow">PLANTILLAS PROPUESTAS</p>${WORKPAPER_DEMO_TYPES.map((type) => `<article><b>${escapeHtml(type.label)}</b><span>${escapeHtml(type.description)}</span></article>`).join("")}</section>
    ${renderNoraContextCard({ eyebrow: "NORA · ORIENTACIÓN", title: "Conoce el alcance antes de usar fuentes reales", description: "Puedes consultar cómo revisar una regla o una diferencia. Abrir Nora desde aquí no adjunta datos, hojas ni procedencia de esta demo.", actionLabel: "Preguntar a Nora", avatarState: "ready", className: "workpapers-nora-card" })}
    <footer class="workpapers-disclaimer"><b>Alcance de la demo.</b><p>El asistente de la demo organiza un ejemplo visual; no timbra, no cancela, no captura movimientos, no modifica contabilidad y no crea un archivo XLSX. El papel real ya tiene snapshots autorizados, motor de fórmulas, exportación XLSX y procedencia por celda; la asistencia IA controlada llega después.</p></footer>
  </main>`;
}

export function renderWorkpapersWorkspace() {
  return workpapersState.mode === "practice" ? renderPracticeMode() : renderRealMode();
}

export function bindWorkpapersWorkspace(host, { onUpdate = () => {}, cleanupScope } = {}) {
  if (!host?.addEventListener) throw new TypeError("Papeles de trabajo necesita un host DOM.");
  if (!cleanupScope?.addEventListener) throw new TypeError("Papeles de trabajo necesita CleanupScope.");
  const update = () => onUpdate();
  cleanupScope.addEventListener(host, "click", (event) => {
    const modeButton = event.target.closest?.("[data-workpapers-mode]");
    if (modeButton) {
      const mode = modeButton.dataset.workpapersMode;
      if (mode === "real" || mode === "practice") {
        workpapersState.mode = mode;
        workpapersState.activeTab = mode === "real" ? "paper" : "demo";
        workpapersState.notice = "";
        update();
      }
      return;
    }
    const typeButton = event.target.closest?.("[data-workpapers-type]");
    if (typeButton) {
      const type = typeButton.dataset.workpapersType;
      const available = REAL_TYPES.some((item) => item.id === type && item.available);
      if (available) {
        workpapersState.type = type;
        workpapersState.notice = "";
      } else {
        workpapersState.notice = "Ese tipo de papel está en preparación; en esta fase los papeles reales son IVA, auditoría y caja.";
      }
      update();
      return;
    }
    const stage = event.target.closest?.("[data-workpapers-stage]");
    if (stage) {
      const index = Number(stage.dataset.workpapersStage);
      if (Number.isInteger(index) && index >= 0 && index < STAGES.length) {
        workpapersState.stageIndex = index;
        workpapersState.activeTab = "demo";
        update();
      }
      return;
    }
    const tab = event.target.closest?.("[data-workpapers-tab]");
    if (tab) {
      const id = tab.dataset.workpapersTab;
      const tabs = workpapersState.mode === "real" ? REAL_TABS : PRACTICE_TABS;
      if (tabs.some((item) => item.id === id)) {
        workpapersState.activeTab = id;
        update();
      }
      return;
    }
    const action = event.target.closest?.("[data-workpapers-action]")?.dataset.workpapersAction;
    if (!action) return;
    if (action === "next-stage") workpapersState.stageIndex = Math.min(STAGES.length - 1, workpapersState.stageIndex + 1);
    else if (action === "previous-stage") workpapersState.stageIndex = Math.max(0, workpapersState.stageIndex - 1);
    else if (action === "accept-rule") {
      workpapersState.ruleState = "accepted";
      workpapersState.notice = "Regla demostrativa aceptada para esta sesión. No se modificó una fuente ni se aplicó un asiento.";
    } else if (action === "reject-rule") {
      workpapersState.ruleState = "rejected";
      workpapersState.notice = "Regla demostrativa descartada. Puedes volver a revisarla sin afectar datos.";
    } else if (action === "refresh") {
      workpapersState.refreshCount += 1;
      workpapersState.notice = `Periodo ${currentDemo().period.label} actualizado con valores ficticios. No se consultó una fuente real.`;
    } else if (action === "save-paper") {
      workpapersState.saved = true;
      workpapersState.notice = "Confirmación demostrativa lista en esta isla. No se creó ningún archivo ni se guardó información.";
    } else if (action === "download-xlsx") {
      void downloadWorkpaperXlsx(update);
    } else if (action === "build-book") {
      const snapshot = workpapersState.sourceSnapshot || snapshotFromLiveAnalysis();
      if (!snapshot) {
        workpapersState.notice = "No hay un análisis CFDI en esta sesión. Analiza tus CFDI primero.";
      } else {
        buildBookFromSnapshot(snapshot);
      }
    } else if (action === "confirm-book") {
      if (workpapersState.book) {
        const confirmed = confirmWorkpaperBook(workpapersState.book);
        saveWorkpaperBook(confirmed, { sessionEpoch: workpapersSessionEpoch });
        scheduleWorkpaperBookServerSave(confirmed);
        workpapersState.book = confirmed;
        workpapersState.notice = confirmed.status === "ready"
          ? "Papel confirmado y guardado en tu cuenta, sin advertencias abiertas."
          : "Papel confirmado con advertencias: sigue en Revisión pendiente hasta resolverlas.";
      }
    } else if (action === "discard-book") {
      clearWorkpaperBook();
      cancelToolStateSaves(WORKPAPERS_TOOL_KEY);
      void deleteToolState(getToolStateClient(), WORKPAPERS_TOOL_KEY);
      workpapersState.book = null;
      workpapersState.sourceSnapshot = null;
      workpapersState.sourceDescribed = null;
      workpapersState.notice = "Papel quitado de tu cuenta y de esta sesión. Puedes autorizar las fuentes de nuevo.";
    } else return;
    update();
  });
  cleanupScope.addEventListener(host, "change", (event) => {
    if (event.target.matches?.("[data-workpapers-period]")) {
      const periodId = event.target.value;
      if (!WORKPAPER_DEMO_PERIODS.some((period) => period.id === periodId)) return;
      workpapersState.periodId = periodId;
      workpapersState.saved = false;
      workpapersState.notice = `Periodo de demostración cambiado a ${currentDemo().period.label}. Las cifras siguen siendo ficticias.`;
      update();
      return;
    }
    if (event.target.matches?.("[data-workpapers-real-period]")) {
      workpapersState.realPeriodId = event.target.value;
      return;
    }
    if (event.target.matches?.("[data-workpapers-real-currency]")) {
      workpapersState.realCurrency = event.target.value;
    }
  });
  cleanupScope.addEventListener(host, "input", (event) => {
    if (event.target.matches?.("[data-workpapers-rfc]")) {
      workpapersState.businessRfc = String(event.target.value || "").trim().toUpperCase();
      workpapersState.rfcError = "";
    }
  });
}

function snapshotFromLiveAnalysis() {
  const analysis = liveAnalysis();
  if (!analysis || (!analysis.facturas?.length && !analysis.pagos?.length)) return null;
  try { return buildCfdiSourceSnapshot(analysis, "workpapers"); } catch { return null; }
}

export const __test = { PRACTICE_TABS, REAL_TABS, STAGES, emptyState, initWorkpapersWorkspace };
