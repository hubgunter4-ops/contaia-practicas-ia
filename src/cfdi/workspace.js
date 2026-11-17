import { buildCfdiAnalysis, buildCfdiTaxReport, buildStoredAnalysis } from "./analysis.js";
import { validateAnalysisCatalogs } from "./catalog-validation.js";
import {
  describeClaveProdServ as describeClaveProdServLoaded,
  describeClaveUnidad as describeClaveUnidadLoaded,
  loadBigCatalogs,
} from "../sat-catalogs/big-catalogs.js";
import { describeCatalog, formatCatalogCode } from "../sat-catalogs/lookups.js";
import { isValidBusinessRfc } from "./ai/cfdi-tools.js";
import { buildCfdiWorkbookDownload, buildCfdiWorkbookSpec } from "./exporter.js";
import { createWorkerBridge, SessionExpiredError } from "../app/worker-bridge.js";
import { setAuthClient, updateAuthUser } from "../auth/client.js";
import { MAX_BATCH_FILES, addCfdiFilesToQueue, formatCfdiFileSize, reviewCfdiQueue } from "./upload-queue.js";
import { clearMonitorSignals } from "../monitor/signals.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
import { clearCfdiAnalysisSession, loadCfdiAnalysisSession, saveCfdiAnalysisSession } from "./session-persistence.js";
import {
  SAT_BATCH_DELAY_MS,
  clearSatValidations,
  loadSatValidations,
  renderSatValidationCell,
  saveSatValidations,
  satValidationKey,
  selloFin,
} from "./sat-validation.js";
import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { reportUsageEvent } from "../usage/client.js";
import { skeletonCfdiResults, skeletonList } from "../skeleton.js";
import { OFFLINE_MESSAGE } from "../app/connectivity.js";

export const cfdiState = {
  initialized: false, configStatus: "loading", configMessage: "Conectando con el almacenamiento privado…",
  client: null, user: null, authBusy: false, email: "", authMessage: "", authError: false,
  analysis: null, fileCount: 0, queuedFiles: [], queueMessage: "", status: "empty", processingStep: 0, error: "", activeTab: "overview", pendingRequest: "", taxReportOpen: false, taxReport: null, taxReportBusinessRfc: "", exportBusy: false, exportNotice: "", exportError: false,
  restoredFromSession: false, restoredAt: "", sessionTooLarge: false,
  // Bloque 47: validación ante el SAT. `satValidations` es el caché por
  // UUID (solo resultados reales; los errores no se guardan). `satBatch`
  // lleva el progreso del lote; `satNotice` es el aviso del lote.
  satValidations: {}, satValidating: {}, satBatch: { busy: false, done: 0, total: 0 }, satNotice: "", satNoticeError: false,
  savedRuns: [], historyBusy: false, saveBusy: false, operationMessage: "", operationError: false, confirmationNotice: "",
  aiQuery: "", aiBusy: false, aiResult: null, aiError: "", aiRequestId: 0, aiConfirmOpen: false, aiConfirmChecked: false, aiExplainBusy: false, aiExplainError: "",
  aiRfcQuery: "", aiRfcValue: "", aiRfcError: "",
  // Bloque 60: catálogos enormes del SAT (c_ClaveProdServ, c_ClaveUnidad)
  // cargados bajo demanda. `catalogData` guarda los Mapas resueltos o
  // null mientras no se han descargado; el catálogo completo en errores
  // de conceptos se añade al reanalizar en esta vista.
  catalogData: null, catalogDataError: "",
};

let cfdiParseEpoch = 0;
let activeCfdiParseController = null;
const cfdiParserBridge = createWorkerBridge({ epochProvider: () => cfdiParseEpoch });
let cfdiIslandMounted = false;
let cfdiInitializationPromise = null;

// Bloque 60: carga bajo demanda de los catálogos enormes del SAT
// (c_ClaveProdServ y c_ClaveUnidad). Solo se descargan cuando hay un
// análisis con conceptos; al terminar se vuelve a pintar la vista y la
// alerta de catálogo se recalcula incluyendo los conceptos que no están
// en el catálogo vigente. Los catálogos pequeños ya viven en el paquete.
let catalogDataPromise = null;
function ensureCatalogData() {
  const analysis = cfdiState.analysis;
  if (!analysis || !Array.isArray(analysis.conceptos) || !analysis.conceptos.length) return;
  if (cfdiState.catalogData || catalogDataPromise) return;
  catalogDataPromise = loadBigCatalogs().then((data) => {
    cfdiState.catalogData = data;
    cfdiState.catalogDataError = "";
    const findings = validateAnalysisCatalogs(analysis, {
      describeClaveProdServ: (code) => describeClaveProdServLoaded(data.prodServ, code),
      describeClaveUnidad: (code) => describeClaveUnidadLoaded(data.unidad, code),
    });
    const existing = (Array.isArray(analysis.summary?.alerts) ? analysis.summary.alerts : []).filter((alert) => alert.code !== "catalog_code_unknown");
    if (findings.length) {
      existing.push({
        code: "catalog_code_unknown",
        count: findings.reduce((sum, finding) => sum + finding.occurrences, 0),
        severity: "review",
        details: findings.slice(0, 5).map((finding) => finding.message),
      });
    }
    analysis.summary.alerts = existing;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
    return data;
  }).catch((error) => {
    cfdiState.catalogDataError = error instanceof Error ? error.message : "No se pudo cargar el catálogo del SAT.";
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
    return null;
  }).finally(() => { catalogDataPromise = null; });
}

export function activateCfdiIsland() {
  cfdiIslandMounted = true;
}

export function disposeCfdiIsland() {
  cfdiIslandMounted = false;
  resetCfdiWorkspace();
  cfdiState.savedRuns = [];
  cfdiState.historyBusy = false;
  cfdiState.saveBusy = false;
  cfdiState.operationMessage = "";
  cfdiState.operationError = false;
}

export function resetCfdiWorkspace({ clearStored = false } = {}) {
  cfdiParseEpoch += 1;
  activeCfdiParseController?.abort("workspace-reset");
  activeCfdiParseController = null;
  cfdiParserBridge.cancelAll("workspace-reset");
  cfdiState.analysis = null;
  cfdiState.queuedFiles = [];
  cfdiState.queueMessage = "";
  cfdiState.fileCount = 0;
  cfdiState.status = "empty";
  cfdiState.processingStep = 0;
  cfdiState.error = "";
  cfdiState.confirmationNotice = "";
  cfdiState.pendingRequest = "";
  cfdiState.taxReport = null;
  cfdiState.taxReportOpen = false;
  cfdiState.taxReportBusinessRfc = "";
  cfdiState.exportBusy = false;
  cfdiState.exportNotice = "";
  cfdiState.exportError = false;
  cfdiState.restoredFromSession = false;
  cfdiState.restoredAt = "";
  cfdiState.sessionTooLarge = false;
  // Bloque 47: el reseteo limpia el estado de validación en memoria y
  // cancela un lote en curso. El caché de la sesión solo se borra con
  // el borrado explícito ("Quitar resultado") o al cerrar sesión o
  // cambiar de usuario (ver clearSatValidations en main.js).
  satBatchToken += 1;
  cfdiState.satValidations = {};
  cfdiState.satValidating = {};
  cfdiState.satBatch = { busy: false, done: 0, total: 0 };
  cfdiState.satNotice = "";
  cfdiState.satNoticeError = false;
  // Bloque 37: el reseteo al navegar NO borra lo guardado en la sesión
  // (eso es justo lo que permite volver sin volver a subir archivos).
  // Solo el borrado explícito ("Quitar resultado") y el cierre de sesión
  // o cambio de usuario limpian el almacén de la sesión.
  if (clearStored) {
    clearCfdiAnalysisSession(getSessionStorage());
    clearSatValidations(getSessionStorage());
  }
  resetCfdiAiState();
}

/**
 * Restaura el análisis guardado en esta sesión, si existe y pertenece al
 * usuario activo. Idempotente: si ya hay un análisis en memoria, no hace
 * nada. Devuelve true cuando restauró.
 */
export function restoreCfdiSessionAnalysis() {
  if (cfdiState.analysis) return false;
  const storage = getSessionStorage();
  const restored = loadCfdiAnalysisSession(storage, { scope: readSessionScope(storage) });
  if (!restored) return false;
  cfdiState.analysis = restored.analysis;
  cfdiState.fileCount = restored.fileCount;
  cfdiState.status = "ready";
  cfdiState.error = "";
  cfdiState.restoredFromSession = true;
  cfdiState.restoredAt = restored.savedAt;
  cfdiState.sessionTooLarge = false;
  // Bloque 47: las validaciones ante el SAT de esta sesión vuelven con
  // el análisis (el sello completo no se guardó; solo sus últimos 8
  // caracteres, que es lo que necesita un Reintentar).
  loadSatValidationsIntoState();
  cfdiState.operationMessage = "Análisis restaurado de esta sesión local.";
  cfdiState.operationError = false;
  return true;
}

/** Guarda el análisis vigente en la sesión (solo-sesión, nunca Supabase). */
function persistCfdiAnalysisSession() {
  const storage = getSessionStorage();
  const result = saveCfdiAnalysisSession(storage, {
    analysis: cfdiState.analysis,
    fileCount: cfdiState.fileCount,
    scope: readSessionScope(storage),
  });
  cfdiState.sessionTooLarge = result.ok === false && result.reason === "too_large";
  if (cfdiState.sessionTooLarge) {
    cfdiState.operationMessage = "El análisis es demasiado grande para conservarse al recargar (límite de sesión ~2 MB). Seguirá disponible mientras no recargues ni cambies de página.";
    cfdiState.operationError = false;
  }
  return result;
}

// Bloque 47: validación ante el SAT -------------------------------------
// El caché vive en sessionStorage con el mismo ámbito por usuario que el
// análisis (Bloque 37): un UUID ya validado en esta sesión no se vuelve
// a consultar salvo Reintentar. El token del lote cancela un lote en
// curso cuando se resetea el espacio o empieza otro lote.
let satBatchToken = 0;

function loadSatValidationsIntoState() {
  cfdiState.satValidations = loadSatValidations(getSessionStorage(), readSessionScope(getSessionStorage()));
}

function persistSatValidations() {
  saveSatValidations(getSessionStorage(), { validations: cfdiState.satValidations, scope: readSessionScope(getSessionStorage()) });
}

function satValidationFor(invoice) {
  return cfdiState.satValidations[satValidationKey(invoice?.uuid)] || null;
}

function satValidationPayload(invoice) {
  const body = {
    uuid: String(invoice?.uuid || "").trim().toLowerCase(),
    rfcEmisor: String(invoice?.rfcEmisor || "").trim().toUpperCase(),
    rfcReceptor: String(invoice?.rfcReceptor || "").trim().toUpperCase(),
    total: Number(invoice?.total),
  };
  if (invoice?.sello) body.sello = invoice.sello;
  else if (invoice?.selloFin) body.selloFin = invoice.selloFin;
  return body;
}

/**
 * Valida un CFDI ante el SAT. Sin `force`, usa el caché de la sesión.
 * Nunca lanza: cualquier fallo queda como estado "sin_respuesta" en
 * memoria (no se cachea) y el aviso del lote explica qué pasó.
 */
async function validateInvoiceWithSat(invoice, { force = false, onUpdate = () => {} } = {}) {
  const key = satValidationKey(invoice?.uuid);
  if (!key || cfdiState.satValidating[key]) return null;
  if (!force && satValidationFor(invoice)) return satValidationFor(invoice);
  if (!selloFin(invoice?.sello) && !invoice?.selloFin) return null;
  // Bloque 61: sin conexión no se llama al SAT; el aviso del lote lo
  // dice y el lote no lo sobrescribe (solo escribe si está vacío).
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    cfdiState.satNotice = OFFLINE_MESSAGE;
    cfdiState.satNoticeError = true;
    onUpdate();
    return null;
  }
  cfdiState.satValidating = { ...cfdiState.satValidating, [key]: true };
  onUpdate();
  try {
    const response = await fetch("/api/cfdi/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(satValidationPayload(invoice)),
    });
    let payload = {};
    try { payload = await response.json(); } catch { payload = {}; }
    if (response.status === 429) {
      cfdiState.satNotice = "Demasiadas validaciones ante el SAT desde esta conexión; espera unos minutos y vuelve a intentar.";
      cfdiState.satNoticeError = true;
      return null;
    }
    if (!response.ok) {
      const message = payload?.message || payload?.error || "El servicio del SAT no respondió.";
      cfdiState.satValidations = {
        ...cfdiState.satValidations,
        [key]: { uuid: key, estado: "sin_respuesta", codigoEstatus: "", esCancelable: "", estatusCancelacion: "", validacionEfos: "", consultadoEn: "", error: String(message) },
      };
      return cfdiState.satValidations[key];
    }
    const result = {
      uuid: key,
      estado: payload.estado || null,
      codigoEstatus: payload.codigoEstatus || "",
      esCancelable: payload.esCancelable || "",
      estatusCancelacion: payload.estatusCancelacion || "",
      validacionEfos: payload.validacionEfos || "",
      consultadoEn: payload.consultadoEn || new Date().toISOString(),
    };
    if (!["Vigente", "Cancelado", "No encontrado"].includes(result.estado)) {
      cfdiState.satValidations = { ...cfdiState.satValidations, [key]: { ...result, estado: "sin_respuesta" } };
      return cfdiState.satValidations[key];
    }
    cfdiState.satValidations = { ...cfdiState.satValidations, [key]: result };
    persistSatValidations();
    return result;
  } catch {
    cfdiState.satValidations = {
      ...cfdiState.satValidations,
      [key]: { uuid: key, estado: "sin_respuesta", codigoEstatus: "", esCancelable: "", estatusCancelacion: "", validacionEfos: "", consultadoEn: "" },
    };
    return cfdiState.satValidations[key];
  } finally {
    const { [key]: _done, ...rest } = cfdiState.satValidating;
    cfdiState.satValidating = rest;
    onUpdate();
  }
}

/**
 * Valida el lote de uno en uno, con pausa entre llamadas. Solo los
 * CFDI sin resultado y con sello; como máximo 25 por corrida, porque
 * el límite del endpoint es 30 cada 10 minutos por IP. Muestra el
 * progreso y, si quedan pendientes, avisa que se puede repetir.
 */
async function validateBatchWithSat(onUpdate = () => {}) {
  if (cfdiState.satBatch.busy || !cfdiState.analysis?.facturas?.length) return;
  const token = ++satBatchToken;
  const pending = cfdiState.analysis.facturas.filter((invoice) => !satValidationFor(invoice) && (selloFin(invoice?.sello) || invoice?.selloFin));
  const batch = pending.slice(0, 25);
  cfdiState.satBatch = { busy: true, done: 0, total: batch.length };
  cfdiState.satNotice = "";
  cfdiState.satNoticeError = false;
  onUpdate();
  for (const invoice of batch) {
    if (token !== satBatchToken) return;
    await validateInvoiceWithSat(invoice, { onUpdate });
    if (token !== satBatchToken) return;
    cfdiState.satBatch = { busy: true, done: cfdiState.satBatch.done + 1, total: batch.length };
    onUpdate();
    if (invoice !== batch[batch.length - 1]) await new Promise((resolve) => setTimeout(resolve, SAT_BATCH_DELAY_MS));
  }
  if (token !== satBatchToken) return;
  cfdiState.satBatch = { busy: false, done: batch.length, total: batch.length };
  if (pending.length > batch.length) {
    cfdiState.satNotice = `Se validaron ${batch.length} de ${pending.length} pendientes en esta corrida (límite 30 cada 10 minutos). Pulsa «Validar lote» de nuevo para seguir.`;
    cfdiState.satNoticeError = false;
  } else if (!cfdiState.satNotice) {
    cfdiState.satNotice = batch.length ? `Lote validado ante el SAT: ${batch.length} comprobante(s).` : "No había comprobantes pendientes de validar con sello.";
    cfdiState.satNoticeError = false;
  }
  onUpdate();
}

/**
 * Señal para el Monitor fiscal: alertas reales del último análisis CFDI.
 * Sin análisis cargado devuelve null (la fuente no aporta nada).
 */
export function collectCfdiMonitorSignals() {
  const analysis = cfdiState.analysis;
  if (!analysis?.summary) return null;
  return {
    alerts: (analysis.summary.alerts ?? []).map((alert) => ({
      code: alert.code,
      count: alert.count,
      severity: alert.severity,
    })),
    invoiceCount: analysis.summary.invoiceCount ?? 0,
    paymentCount: analysis.summary.paymentCount ?? 0,
  };
}

function resetCfdiAiState() {
  cfdiState.aiRequestId += 1;
  cfdiState.aiQuery = "";
  cfdiState.aiBusy = false;
  cfdiState.aiResult = null;
  cfdiState.aiError = "";
  cfdiState.aiConfirmOpen = false;
  cfdiState.aiConfirmChecked = false;
  cfdiState.aiExplainBusy = false;
  cfdiState.aiExplainError = "";
  cfdiState.aiRfcQuery = "";
  cfdiState.aiRfcValue = "";
  cfdiState.aiRfcError = "";
}

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
function renderBatchReview() {
  const review = reviewCfdiQueue(cfdiState.queuedFiles);
  if (!review.items.length) return "";
  const processing = cfdiState.status === "processing";
  return `<section class="cfdi-batch-review" aria-labelledby="cfdi-batch-title"><div class="cfdi-batch-review-head"><div><span>02 · REVISIÓN DEL LOTE</span><h3 id="cfdi-batch-title">${review.items.length} archivo(s) seleccionado(s)</h3><p>Peso total seleccionado: ${formatCfdiFileSize(review.totalBytes)}. El ZIP se valida también al extraerlo.</p></div><button type="button" data-cfdi-clear-queue ${processing ? "disabled" : ""}>Vaciar lote</button></div><ul class="cfdi-batch-files" aria-label="Archivos seleccionados para el lote">${review.items.map(({ file, index, valid, format, reason }) => `<li class="cfdi-batch-file${valid ? "" : " is-invalid"}"><div><b class="cfdi-batch-file-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name || "Archivo sin nombre")}</b><small>${format} · ${formatCfdiFileSize(file.size)}</small></div><span class="cfdi-batch-file-status${valid ? "" : " is-invalid"}">${valid ? "Listo para analizar" : escapeHtml(reason)}</span><button type="button" class="cfdi-batch-file-remove" data-cfdi-remove-file="${index}" aria-label="Quitar ${escapeHtml(file.name || "archivo sin nombre")} del lote" ${processing ? "disabled" : ""}>Quitar</button></li>`).join("")}</ul>${cfdiState.queueMessage ? `<p class="cfdi-batch-message" role="alert">${escapeHtml(cfdiState.queueMessage)}</p>` : ""}<div class="cfdi-batch-actions"><p>Los nombres y el XML permanecen en esta pestaña; no se envían al servidor ni se guardan en el historial.</p><button type="button" class="cfdi-batch-analyze" data-cfdi-analyze-batch ${!review.canAnalyze || processing ? "disabled" : ""}>${processing ? "Analizando lote…" : `Analizar lote (${review.items.length})`}</button></div></section>`;
}
const formatMoney = (amount, currency = "Sin moneda indicada") => {
  if (amount === null || amount === undefined || amount === "") return "—";
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";
  if (!/^[A-Z]{3}$/.test(currency)) return `${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(value)} · ${currency === "Sin moneda indicada" ? "moneda no indicada" : escapeHtml(currency)}`;
  try { return new Intl.NumberFormat("es-MX", { style: "currency", currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${value.toFixed(2)} ${escapeHtml(currency)}`; }
};
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value).slice(0, 10) : new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" }).format(date);
};
const abbreviate = (value) => value ? `${escapeHtml(String(value).slice(0, 8))}…` : "Sin UUID";

function summaryCards(analysis) {
  const summary = analysis.summary;
  return `<div class="cfdi-metrics" aria-label="Resumen del análisis">
    <article><span>Facturas</span><b>${summary.invoiceCount}</b><small>Ingreso y egreso</small></article>
    <article><span>Pagos relacionados</span><b>${summary.matchedPayments} / ${summary.paymentCount}</b><small>${summary.unmatchedPayments} sin vínculo cargado</small></article>
    <article><span>Conceptos</span><b>${summary.conceptCount}</b><small>Detalle extraído del XML</small></article>
    <article class="${summary.alerts.length ? "has-alert" : "is-ok"}"><span>Revisiones sugeridas</span><b>${summary.alerts.reduce((sum, alert) => sum + alert.count, 0)}</b><small>${summary.alerts.length ? "No equivalen a un dictamen" : "Sin alertas de regla básicas"}</small></article>
  </div>`;
}

function renderTaxCurrency(row) {
  const rateMoney = (value, count, known = true) => count ? (known ? formatMoney(value, row.currency) : "No disponible") : "No identificada";
  const taxMoney = (value, count) => count ? formatMoney(value, row.currency) : "No identificado";
  const iepsRows = Object.entries(row.iepsBreakdown || {});
  return `<article class="cfdi-tax-currency"><div class="cfdi-tax-currency-head"><b>${escapeHtml(row.currency)}</b><small>${row.invoiceCount} comprobante(s)</small></div><div class="cfdi-tax-rate-grid"><div><span>IVA 0% · base</span><strong>${rateMoney(row.baseIva0, row.zeroRateInvoices, row.baseIva0Known)}</strong><small>${row.zeroRateInvoices} con tasa explícita</small></div>${row.eightRateInvoices ? `<div><span>IVA 8% · base</span><strong>${rateMoney(row.baseIva8, row.eightRateInvoices, row.baseIva8Known)}</strong><small>${row.eightRateInvoices} con tasa explícita</small></div><div><span>IVA trasladado 8%</span><strong>${taxMoney(row.iva8, row.eightRateInvoices)}</strong><small>Tasa fronteriza del 8%</small></div>` : ""}<div><span>IVA 16% · base</span><strong>${rateMoney(row.baseIva16, row.sixteenRateInvoices, row.baseIva16Known)}</strong><small>${row.sixteenRateInvoices} con tasa explícita</small></div><div><span>IVA trasladado 16%</span><strong>${taxMoney(row.iva16, row.sixteenRateInvoices)}</strong><small>La tasa 0% no genera IVA trasladado</small></div><div><span>IEPS total</span><strong>${taxMoney(row.ieps, iepsRows.length)}</strong><small>${iepsRows.length ? "Desglose disponible abajo" : "Sin IEPS explícito"}</small></div></div>${iepsRows.length ? `<details class="cfdi-ieps-breakdown"><summary>Desglosar IEPS por tasa o cuota</summary><ul>${iepsRows.map(([label, amount]) => `<li><span>${escapeHtml(label)}</span><strong>${formatMoney(amount, row.currency)}</strong></li>`).join("")}</ul></details>` : ""}</article>`;
}

function renderTaxSide(title, description, side) {
  return `<section class="cfdi-tax-side"><div class="cfdi-section-title"><div><span>RFC ${title === "Ventas" ? "EMISOR" : "RECEPTOR"}</span><h3>${title}</h3></div><small>${escapeHtml(description)}</small></div>${side.byCurrency.length ? `<div class="cfdi-tax-currencies">${side.byCurrency.map(renderTaxCurrency).join("")}</div>` : `<div class="cfdi-empty-state"><b>No se encontraron ${title.toLowerCase()} con el RFC indicado.</b><p>Confirma que los CFDI seleccionados contienen el RFC de tu comercio/empresa como ${title === "Ventas" ? "emisor" : "receptor"}.</p></div>`}</section>`;
}

function renderTaxReport(analysis) {
  if (!cfdiState.taxReportOpen) return `<section class="cfdi-tax-cta" aria-label="Generar reporte de ventas y compras"><div><span>LECTURA PARA COMERCIO / EMPRESA</span><b>Ventas y compras por tasa</b><p>Identifica IVA 0%, IVA 8%, IVA 16% e IEPS desde el RFC que indiques, sin asumir si la empresa es emisor o receptor.</p></div><button type="button" data-cfdi-open-tax-report>Generar ventas y compras · 0% / 8% / 16% + IEPS</button></section>`;
  const report = cfdiState.taxReport;
  return `<section class="cfdi-tax-report" aria-labelledby="cfdi-tax-report-title"><div class="cfdi-section-title"><div><span>COMERCIO / EMPRESA · REPORTE LOCAL</span><h2 id="cfdi-tax-report-title">Ventas y compras por impuestos</h2></div><button type="button" class="cfdi-tax-close" data-cfdi-close-tax-report>Cerrar</button></div><p class="cfdi-tax-explanation">El RFC se usa solo en esta pestaña: ventas = RFC emisor; compras = RFC receptor. Los CFDI tipo E se mantienen como ajustes del conjunto y no se convierten automáticamente en ventas nuevas. IVA 0% no equivale a exento. No se mezclan monedas.</p><form class="cfdi-tax-form" data-cfdi-tax-report><label for="cfdi-business-rfc">RFC de tu comercio o empresa</label><div><input id="cfdi-business-rfc" data-cfdi-business-rfc name="businessRfc" maxlength="13" autocomplete="off" value="${escapeHtml(cfdiState.taxReportBusinessRfc)}" placeholder="Ej. ABC010101ABC" required/><button type="submit">Generar reporte local</button></div><small>No se envía a Nora ni se agrega a una solicitud remota por esta acción.</small></form>${report ? `<p class="cfdi-tax-status" role="status">Reporte generado con ${report.sales.invoiceCount + report.purchases.invoiceCount} comprobante(s) clasificado(s). ${report.unclassifiedCount ? `${report.unclassifiedCount} quedó(aron) fuera por no coincidir con emisor/receptor.` : "Todos los comprobantes coincidieron con una de las dos vistas."}</p><div class="cfdi-tax-sides">${renderTaxSide("Ventas", "La empresa aparece como emisor", report.sales)}${renderTaxSide("Compras", "La empresa aparece como receptor", report.purchases)}</div>` : `<div class="cfdi-tax-empty"><b>Falta contexto de empresa</b><p>Captura el RFC del comercio/empresa para separar ventas y compras. Sin ese dato, ContaIA no atribuye el papel fiscal por intuición.</p></div>`}</section>`;
}

function renderWorkbookExport(analysis) {
  const buttonLabel = cfdiState.exportBusy ? "Preparando libro local…" : "Descargar hoja fiscal avanzada (.xlsx)";
  return `<section class="cfdi-workbook-export" aria-labelledby="cfdi-workbook-title"><div class="cfdi-section-title"><div><span>EXPORTACIÓN LOCAL · XLSX</span><h2 id="cfdi-workbook-title">Hoja de cálculo fiscal avanzada</h2><p>Organiza el análisis en pestañas separadas para revisión y trabajo posterior.</p></div><span class="cfdi-workbook-badge">${cfdiState.exportBusy ? "Preparando" : "7 hojas"}</span></div><div class="cfdi-workbook-grid"><div><b>Incluye</b><span>Resumen · comprobantes · ventas · compras · impuestos · pagos · conceptos</span></div><div><b>Origen</b><span>Datos extraídos y cálculos de esta sesión; sin XML incrustado</span></div><div><b>Alcance</b><span>Hoja de trabajo local; no es declaración, envío ni acuse del SAT</span></div></div><div class="cfdi-workbook-actions"><button type="button" class="button button-primary" data-cfdi-export-xlsx ${cfdiState.exportBusy ? "disabled" : ""}>${buttonLabel} <span aria-hidden="true">↓</span></button><small>La descarga se genera en este navegador. ${cfdiState.taxReportBusinessRfc ? `Ventas y compras usan el RFC ${escapeHtml(cfdiState.taxReportBusinessRfc)}.` : "Sin RFC de empresa, las hojas Ventas y Compras quedarán sin atribución."}</small></div>${cfdiState.exportNotice ? `<p class="cfdi-workbook-message ${cfdiState.exportError ? "is-error" : "is-success"}" role="status">${escapeHtml(cfdiState.exportNotice)}</p>` : ""}</section>`;
}

const cfdiAiQuickQueries = [
  ["summary", "Ver resumen", "Dame un resumen del análisis"],
  ["alerts", "Ver alertas", "Muéstrame las alertas del análisis"],
  ["payments", "Revisar pagos", "Revisa los pagos y complementos"],
  ["next-step", "Siguiente paso", "¿Qué debo hacer ahora?"],
];

const cfdiAiIntentPrompts = Object.freeze({
  "cfdi.alerts": "Muéstrame las alertas del análisis",
  "cfdi.payment_review": "Revisa los pagos y complementos",
  "cfdi.tax_report": "Separa ventas y compras por IVA",
  "cfdi.summary": "Dame un resumen del análisis",
  "cfdi.next_step": "¿Qué debo hacer ahora?",
  "cfdi.explain_result": "Explica este resultado",
});

export function cfdiAiChoicePrompt(intentId) {
  return cfdiAiIntentPrompts[intentId] || "";
}

function renderCfdiAiArtifact(result) {
  const artifact = result?.artifact;
  if (!artifact) {
    const warnings = result?.evidence?.warnings || [];
    return warnings.length ? `<ul class="cfdi-ai-warnings">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : `<p class="cfdi-ai-empty">Elige una consulta local para revisar este análisis.</p>`;
  }
  if (artifact.schemaVersion === "cfdi-summary-result-v1") {
    const counts = artifact.counts || {};
    return `<dl class="cfdi-ai-stat-grid"><div><dt>Facturas</dt><dd>${counts.invoices ?? 0}</dd></div><div><dt>Pagos</dt><dd>${counts.payments ?? 0}</dd></div><div><dt>Relacionados</dt><dd>${counts.matchedPayments ?? 0}</dd></div><div><dt>Alertas</dt><dd>${artifact.quality?.alerts ?? 0}</dd></div></dl>`;
  }
  if (artifact.schemaVersion === "cfdi-alert-summary-v1") {
    const labels = { duplicate_uuid: "UUID de factura repetido", payment_without_invoice: "Pago sin factura relacionada", payment_balance_difference: "Diferencia de saldo en pago", payment_exceeds_invoice: "Pago mayor al total de factura", estimated_tax_unmatched: "IVA estimado sin factura vinculada", payment_tax_missing: "Impuestos de complemento no disponibles", amount_missing: "Importe original faltante" };
    return artifact.alerts?.length ? `<ul class="cfdi-ai-alert-list">${artifact.alerts.map((alert) => `<li><b>${escapeHtml(labels[alert.code] || "Resultado para revisar")}</b><span>${alert.count} registro(s) · ${alert.severity === "caution" ? "atención" : "revisión"}</span></li>`).join("")}</ul>` : `<p class="cfdi-ai-empty">No se encontraron alertas en las comprobaciones disponibles.</p>`;
  }
  if (artifact.schemaVersion === "cfdi-payment-links-v1") {
    return `<dl class="cfdi-ai-stat-grid"><div><dt>Relacionados</dt><dd>${artifact.matched}</dd></div><div><dt>Sin vínculo</dt><dd>${artifact.unmatched}</dd></div><div><dt>Diferencias</dt><dd>${artifact.balanceDifferences}</dd></div><div><dt>Referencias faltantes</dt><dd>${artifact.missingInvoiceReferences}</dd></div></dl>`;
  }
  if (artifact.schemaVersion === "cfdi-tax-report-v1") {
    return `<dl class="cfdi-ai-stat-grid"><div><dt>Ventas</dt><dd>${artifact.sales?.invoiceCount ?? 0}</dd></div><div><dt>Compras</dt><dd>${artifact.purchases?.invoiceCount ?? 0}</dd></div><div><dt>Sin atribución</dt><dd>${artifact.unclassifiedCount ?? 0}</dd></div></dl><p class="cfdi-ai-note">El reporte conserva la separación por RFC indicada localmente y requiere revisión humana.</p>`;
  }
  if (artifact.schemaVersion === "cfdi-next-step-v1") return `<p class="cfdi-ai-next-step"><b>${escapeHtml(artifact.label || "Revisa el resultado local.")}</b></p>`;
  if (artifact.schemaVersion === "cfdi-explanation-v1") {
    return `<ul class="cfdi-ai-explanation">${(artifact.lines || []).map((line) => `<li>${escapeHtml(line?.text || "")}</li>`).join("")}</ul>${artifact.alerts?.length ? `<p class="cfdi-ai-note">Revisa cada alerta en la vista correspondiente antes de exportar o preparar otra herramienta.</p>` : ""}`;
  }
  return `<p class="cfdi-ai-empty">El resultado local no tiene una vista resumida disponible.</p>`;
}

function renderCfdiAiResult() {
  const result = cfdiState.aiResult;
  if (!result) return "";
  const statusCopy = {
    completed: "Resultado listo para revisión.",
    needs_review: "Resultado listo; requiere revisión humana.",
    needs_input: "Falta una decisión o dato para continuar.",
    cancelled: "La operación fue cancelada y los datos temporales se limpiaron.",
    failed: "No se pudo completar la consulta local.",
  }[result.status] || "Consulta local procesada.";
  const localActions = (result.nextActions || []).filter(({ id }) => ["open_alerts", "open_payments", "generate_tax_report", "export_local", "open_cfdi"].includes(id));
  const canExplain = Boolean(result.artifact) && ["completed", "needs_review"].includes(result.status);
  const explainAction = canExplain ? `<button type="button" class="button button-primary" data-cfdi-ai-explain ${cfdiState.aiExplainBusy ? "disabled" : ""}>Pedir explicación segura a Nora</button>` : "";
  const ambiguousChoices = result.intent?.id === "ambiguous" && (result.nextActions || []).length
    ? `<div class="cfdi-ai-choices" role="group" aria-label="Elige una consulta"><p>Tu pregunta coincide con más de una consulta. Elige una:</p><div>${(result.nextActions || []).map(({ id, label }) => `<button type="button" class="button button-quiet" data-cfdi-ai-choice="${escapeHtml(id)}">${escapeHtml(label)}</button>`).join("")}</div></div>`
    : "";
  const rfcForm = result.missingInput === "businessRfc"
    ? `<form class="cfdi-ai-rfc-form" data-cfdi-ai-rfc-form><label for="cfdi-ai-business-rfc">RFC de tu comercio o empresa</label><div><input id="cfdi-ai-business-rfc" name="businessRfc" maxlength="13" autocomplete="off" value="${escapeHtml(cfdiState.aiRfcValue)}" placeholder="Ej. ABC010101ABC" required/><button type="submit" class="button button-primary">Generar reporte con este RFC</button></div><small>El RFC se usa solo en este navegador para separar ventas y compras. No se envía a Nora. Si el análisis ya trae un único emisor o receptor, se usa ese RFC sin preguntar.</small>${cfdiState.aiRfcError ? `<p class="cfdi-ai-error" role="alert">${escapeHtml(cfdiState.aiRfcError)}</p>` : ""}</form>`
    : "";
  return `<section class="cfdi-ai-result" aria-labelledby="cfdi-ai-result-title" aria-live="polite"><div class="cfdi-ai-result-head"><div><span>ARTEFACTO TRAZABLE · ${escapeHtml(result.intent?.id || "consulta")}</span><h3 id="cfdi-ai-result-title">${escapeHtml(statusCopy)}</h3></div><button type="button" class="cfdi-ai-clear" data-cfdi-ai-clear>Limpiar resultado</button></div><p class="cfdi-ai-evidence">${escapeHtml(result.evidence?.calculation || "Router determinista local")} · revisión humana requerida · sin cambiar el análisis original.</p>${result.error ? `<p class="cfdi-ai-error" role="alert">${escapeHtml(result.error.message || "Error local")}</p>` : renderCfdiAiArtifact(result)}${ambiguousChoices}${rfcForm}${localActions.length || explainAction ? `<div class="cfdi-ai-actions">${explainAction}${localActions.map(({ id, label }) => `<button type="button" class="button button-quiet" data-cfdi-ai-action="${escapeHtml(id)}">${escapeHtml(label)}</button>`).join("")}</div>` : ""}${cfdiState.aiConfirmOpen ? renderCfdiAiConfirmation() : ""}</section>`;
}

function renderCfdiAiConfirmation() {
  return `<section class="cfdi-ai-confirm" aria-labelledby="cfdi-ai-confirm-title"><div><span>PRIMERA CONFIRMACIÓN · RESUMEN DEPURADO</span><h4 id="cfdi-ai-confirm-title">¿Quieres preparar esta explicación con Nora?</h4><p>Solo se compartirá un resumen numérico <b>cfdi-summary-v1</b> con conteos, revisiones, monedas y diferencias agregadas. No se compartirán XML, archivos, RFC, UUID, folios, nombres ni movimientos originales.</p></div><ul><li>El análisis local permanece intacto.</li><li>Nora no recalcula desde el XML.</li><li>El envío todavía no ocurre: se abrirá el Asistente de Nora para que revises el borrador y pulses Enviar.</li></ul><form data-cfdi-ai-explain-form><label class="cfdi-ai-consent"><input type="checkbox" name="confirmSafeContext" ${cfdiState.aiConfirmChecked ? "checked" : ""} ${cfdiState.aiExplainBusy ? "disabled" : ""}/><span>Confirmo compartir únicamente este resumen depurado con Nora.</span></label><div class="cfdi-ai-form-actions"><button type="button" class="button button-quiet" data-cfdi-ai-cancel ${cfdiState.aiExplainBusy ? "disabled" : ""}>Cancelar</button><button type="submit" class="button button-primary" ${!cfdiState.aiConfirmChecked || cfdiState.aiExplainBusy ? "disabled" : ""}>${cfdiState.aiExplainBusy ? "Preparando…" : "Continuar con Nora"}</button></div>${cfdiState.aiExplainError ? `<p class="cfdi-ai-error" role="alert">${escapeHtml(cfdiState.aiExplainError)}</p>` : ""}</form></section>`;
}

function renderCfdiAiAvailability() {
  const ready = Boolean(cfdiState.analysis);
  return `<section class="cfdi-ai-availability ${ready ? "is-ready" : "is-pending"}" aria-labelledby="cfdi-ai-availability-title"><div class="cfdi-ai-availability-copy"><span>ASISTENTE IA CFDI · LOCAL-FIRST</span><h2 id="cfdi-ai-availability-title">Asistente IA para CFDI</h2><p>${ready ? "Consulta alertas, pagos y siguientes pasos sobre este análisis. El cálculo permanece en tu navegador." : "Después de analizar un lote podrás consultar alertas, pagos y siguientes pasos sin enviar XML ni el análisis completo."}</p></div><div class="cfdi-ai-availability-action"><span class="cfdi-ai-availability-state">${ready ? "Listo para consultar" : "Disponible después del análisis"}</span>${ready ? `<button type="button" class="button button-primary" data-cfdi-ai-scroll>Ir a la consulta <span aria-hidden="true">↓</span></button>` : `<small>Primero carga y analiza un lote local.</small>`}</div></section>`;
}

function renderCfdiLocalAssistant() {
  const submitLabel = cfdiState.aiBusy ? "Revisando localmente…" : "Consultar análisis";
  return `<section class="cfdi-ai-query" aria-labelledby="cfdi-ai-title"><div class="cfdi-section-title"><div><span>ASISTENTE IA CFDI · CONSULTA LOCAL</span><h2 id="cfdi-ai-title">Revisa el análisis con una pregunta</h2><p>El router determinista ejecuta reglas ya calculadas en este navegador. El planner remoto solo recibe una pregunta depurada cuando la consulta no está cubierta por las reglas locales.</p></div><span class="cfdi-ai-badge">LOCAL-FIRST</span></div><div class="cfdi-ai-quick-actions" aria-label="Consultas rápidas">${cfdiAiQuickQueries.map(([id, label, prompt]) => `<button type="button" class="button button-quiet" data-cfdi-ai-quick="${escapeHtml(prompt)}" data-cfdi-ai-quick-id="${id}" ${cfdiState.aiBusy ? "disabled" : ""}>${escapeHtml(label)}</button>`).join("")}</div><form class="cfdi-ai-form" data-cfdi-ai-form><label for="cfdi-ai-message">Consulta permitida</label><textarea id="cfdi-ai-message" name="message" rows="2" maxlength="2000" placeholder="Ej. Muéstrame las alertas del análisis" ${cfdiState.aiBusy ? "disabled" : ""}>${escapeHtml(cfdiState.aiQuery)}</textarea><div class="cfdi-ai-form-actions"><small>Las respuestas son señales de revisión, no un dictamen fiscal.</small><button type="submit" class="button button-primary" ${cfdiState.aiBusy ? "disabled" : ""}>${submitLabel}</button></div>${cfdiState.aiError ? `<p class="cfdi-ai-error" role="alert">${escapeHtml(cfdiState.aiError)}</p>` : ""}</form>${cfdiState.aiBusy ? `<p class="cfdi-ai-progress" role="status">Revisando el análisis local…</p>` : ""}${renderCfdiAiResult()}</section>`;
}

function renderSourceHandoff() {
  return `<section class="cfdi-source-handoff" aria-labelledby="cfdi-handoff-title"><div class="cfdi-section-title"><div><span>CONTINUAR CON ACCIÓN EXPLÍCITA</span><h2 id="cfdi-handoff-title">Usar esta lectura en otra herramienta</h2></div><span class="cfdi-workbook-badge">1 acción</span></div><p>Elige un destino para entregar una copia mínima y temporal de los CFDI seleccionados. No se comparte XML ni se publica un evento con importes; el destino debe consumir la capacidad una sola vez.</p><div class="cfdi-workbook-actions"><button type="button" class="button button-primary" data-cfdi-handoff="journal">Usar en Pólizas sugeridas</button><button type="button" class="button button-quiet" data-cfdi-handoff="ledger">Usar en Libro diario</button><button type="button" class="button button-quiet" data-cfdi-handoff="diot">Preparar DIOT asistida</button><button type="button" class="button button-quiet" data-cfdi-handoff="workpapers">Usar en Papeles</button></div><small>La acción requiere tu confirmación; si cambias de sesión antes de consumirla, la capacidad expira.</small></section>`;
}

function renderCurrencyTotals(analysis) {
  if (!analysis.summary.totalsByCurrency.length) return "";
  // Bloque 60: nombre oficial de la moneda (c_Moneda).
  return `<section class="cfdi-total-block" aria-label="Totales agrupados por moneda"><div class="cfdi-section-title"><div><span>LECTURA DE CONJUNTO</span><h2>Importes por moneda</h2></div><small>No se suman monedas distintas</small></div><div class="cfdi-currency-grid">${analysis.summary.totalsByCurrency.map((total) => `<article><b>${escapeHtml(total.currency)}${describeCatalog("moneda", total.currency) ? ` · ${escapeHtml(describeCatalog("moneda", total.currency))}` : ""}</b><div><span>Facturado</span><strong>${formatMoney(total.invoiced, total.currency)}</strong></div><div><span>Pagado</span><strong>${formatMoney(total.paid, total.currency)}</strong></div><div><span>Saldo pendiente reportado</span><strong>${formatMoney(total.remaining, total.currency)}</strong></div></article>`).join("")}</div></section>`;
}

function renderAlerts(analysis) {
  const labels = {
    duplicate_uuid: "UUID de factura repetido en los archivos cargados",
    payment_without_invoice: "Pago sin factura relacionada dentro de la selección",
    payment_balance_difference: "Saldo anterior − importe pagado − saldo insoluto no cuadra",
    payment_exceeds_invoice: "Importe pagado mayor al total de la factura relacionada",
    estimated_tax_unmatched: "Estimación de IVA al 16% aplicada a pago sin factura vinculada",
    payment_tax_missing: "Complemento sin desglose DR original: no se estimaron impuestos",
    amount_missing: "Importes originales faltantes: no se sustituyeron por cero",
    catalog_code_unknown: "Código fuera de los catálogos oficiales del SAT",
  };
  if (!analysis.summary.alerts.length) return `<div class="cfdi-empty-state cfdi-success"><b>Sin alertas básicas</b><p>El parser no detectó diferencias en las comprobaciones disponibles. Esto no valida la autenticidad ni el cumplimiento fiscal del CFDI.</p></div>`;
  return `<section class="cfdi-alert-list" aria-label="Alertas para revisión"><div class="cfdi-section-title"><div><span>CRITERIO · NO DICTAMEN</span><h2>Conviene revisar</h2></div></div>${analysis.summary.alerts.map((alert) => `<article class="cfdi-alert cfdi-alert-${alert.severity}"><i aria-hidden="true">!</i><div><b>${escapeHtml(labels[alert.code] || "Resultado para revisar")}</b><p>${alert.count} registro(s). Confirma documentos y reglas aplicables antes de concluir.</p>${Array.isArray(alert.details) && alert.details.length ? `<ul class="cfdi-alert-details">${alert.details.map((detail) => `<li>${escapeHtml(detail)}</li>`).join("")}</ul>` : ""}</div></article>`).join("")}</section>`;
}

function renderSatToolbar(analysis) {
  const pending = analysis.facturas.filter((invoice) => !satValidationFor(invoice) && (selloFin(invoice?.sello) || invoice?.selloFin)).length;
  const validated = analysis.facturas.length - analysis.facturas.filter((invoice) => !satValidationFor(invoice)).length;
  const batch = cfdiState.satBatch;
  const progress = batch.busy ? `<p class="cfdi-sat-progress" role="status">Validando lote ante el SAT: ${batch.done} de ${batch.total}…</p>` : "";
  const notice = cfdiState.satNotice ? `<p class="cfdi-sat-notice ${cfdiState.satNoticeError ? "is-error" : ""}" role="status">${escapeHtml(cfdiState.satNotice)}</p>` : "";
  return `<div class="cfdi-sat-toolbar" aria-label="Validación ante el SAT"><div><span>VALIDACIÓN ANTE EL SAT · SERVICIO PÚBLICO</span><b>Confirma si cada folio está vigente o cancelado.</b><p>La consulta confirma que el folio fue autorizado y su estado actual, no que los importes estén bien. ${validated ? `${validated} de ${analysis.facturas.length} ya validados en esta sesión.` : ""}</p></div><button type="button" class="button button-primary" data-cfdi-sat-validate-batch ${batch.busy || !pending ? "disabled" : ""}>${batch.busy ? "Validando lote…" : pending ? `Validar lote ante el SAT (${pending})` : "Lote validado"}</button>${progress}${notice}</div>`;
}

function renderInvoices(analysis) {
  if (!analysis.facturas.length) return `<div class="cfdi-empty-state"><b>No hay facturas de ingreso/egreso en esta carga.</b><p>El lote puede contener únicamente CFDI de pago.</p></div>`;
  return `${renderSatToolbar(analysis)}<div class="cfdi-table-wrap"><table class="cfdi-table"><thead><tr><th>UUID / folio</th><th>Emisor</th><th>Receptor</th><th>Fecha</th><th>Tipo</th><th>Moneda</th><th class="numeric">Total</th><th>Validación SAT</th></tr></thead><tbody>${analysis.facturas.map((invoice) => {
    // Bloque 60: descripción oficial de cada código (c_TipoDeComprobante,
    // c_Moneda, c_FormaPago, c_MetodoPago, c_UsoCFDI, c_RegimenFiscal,
    // c_Exportacion). Un código fuera de catálogo se deja visible y lo
    // señala la alerta catalog_code_unknown.
    const tipoDescription = describeCatalog("tipoComprobante", invoice.tipo);
    const monedaDescription = describeCatalog("moneda", invoice.moneda);
    const usoDescription = invoice.usoCFDI ? describeCatalog("usoCfdi", invoice.usoCFDI) : null;
    const regimenEmisor = invoice.regimenFiscalEmisor ? describeCatalog("regimenFiscal", invoice.regimenFiscalEmisor) : null;
    const regimenReceptor = invoice.regimenFiscalReceptor ? describeCatalog("regimenFiscal", invoice.regimenFiscalReceptor) : null;
    const exportacionDescription = invoice.exportacion && invoice.exportacion !== "01" ? describeCatalog("exportacion", invoice.exportacion) : null;
    const emisorLine = `${escapeHtml(invoice.nombreEmisor || invoice.emisor || "—")}<small>${escapeHtml(invoice.rfcEmisor || "")}${regimenEmisor ? ` · ${escapeHtml(invoice.regimenFiscalEmisor)} ${escapeHtml(regimenEmisor)}` : (invoice.regimenFiscalEmisor ? ` · régimen ${escapeHtml(invoice.regimenFiscalEmisor)} no está en c_RegimenFiscal` : "")}</small>`;
    const receptorLine = `${escapeHtml(invoice.nombreReceptor || invoice.receptor || "—")}<small>${escapeHtml(invoice.rfcReceptor || "")}${regimenReceptor ? ` · ${escapeHtml(invoice.regimenFiscalReceptor)} ${escapeHtml(regimenReceptor)}` : (invoice.regimenFiscalReceptor ? ` · régimen ${escapeHtml(invoice.regimenFiscalReceptor)} no está en c_RegimenFiscal` : "")}${usoDescription ? ` · Uso: ${escapeHtml(invoice.usoCFDI)} ${escapeHtml(usoDescription)}` : (invoice.usoCFDI ? ` · Uso: ${escapeHtml(invoice.usoCFDI)} no está en c_UsoCFDI` : "")}</small>`;
    const tipoLine = `${invoice.tipo === "E" ? "Egreso" : "Ingreso"}${tipoDescription ? `<small>${escapeHtml(tipoDescription)}</small>` : ""}`;
    const monedaLine = `${escapeHtml(invoice.moneda || "—")}${monedaDescription ? `<small>${escapeHtml(monedaDescription)}</small>` : ""}`;
    const totalLine = `${formatMoney(invoice.total, invoice.moneda)}<small>${escapeHtml(formatCatalogCode("formaPago", invoice.formaPagoCode) || "Sin forma de pago")}${invoice.metodoPago ? ` · ${escapeHtml(formatCatalogCode("metodoPago", invoice.metodoPago))}` : ""}${exportacionDescription ? ` · Exportación: ${escapeHtml(invoice.exportacion)} ${escapeHtml(exportacionDescription)}` : ""}</small>`;
    return `<tr><td><b>${abbreviate(invoice.uuid)}</b><small>${escapeHtml(invoice.serieFolio || "Sin folio")}</small></td><td>${emisorLine}</td><td>${receptorLine}</td><td>${escapeHtml(formatDate(invoice.fecha))}</td><td>${tipoLine}</td><td>${monedaLine}</td><td class="numeric">${totalLine}</td><td>${renderSatValidationCell({ invoice, validation: satValidationFor(invoice), validating: Boolean(cfdiState.satValidating[satValidationKey(invoice.uuid)]), batchBusy: cfdiState.satBatch.busy })}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function renderPayments(analysis) {
  if (!analysis.pagos.length) return `<div class="cfdi-empty-state"><b>No se encontraron complementos de pago.</b><p>Los CFDI de pago (tipo P) aparecerán aquí al cargar XML que los contengan.</p></div>`;
  return `<div class="cfdi-table-wrap"><table class="cfdi-table"><thead><tr><th>Documento relacionado</th><th>Fecha de pago</th><th>Saldo anterior</th><th>Pagado</th><th>Saldo insoluto</th><th>Relación / nota</th></tr></thead><tbody>${analysis.pagos.map((payment) => {
    const currency = payment.moneda || "MXN";
    const difference = Math.round((Number(payment.saldoAnterior) - Number(payment.impPagado) - Number(payment.saldoInsoluto)) * 100) / 100;
    const note = `${payment.relationStatus === "matched" ? "Factura encontrada" : payment.relationStatus === "ambiguous" ? "Relación ambigua" : "Sin factura cargada"}${payment.taxEvidenceStatus === "missing" ? " · impuestos no disponibles" : ""}`;
    // Bloque 60: forma de pago y moneda del complemento, con su
    // descripción oficial (c_FormaPago, c_Moneda).
    const formaPagoLine = payment.formaPagoCode ? formatCatalogCode("formaPago", payment.formaPagoCode) : "";
    const monedaPagoDescription = payment.monedaPago ? describeCatalog("moneda", payment.monedaPago) : null;
    const paymentLine = [formaPagoLine, payment.monedaPago ? `${payment.monedaPago}${monedaPagoDescription ? ` ${monedaPagoDescription}` : " no está en c_Moneda"}` : ""].filter(Boolean).join(" · ");
    return `<tr><td><b>${abbreviate(payment.docRelacionado)}</b></td><td>${escapeHtml(formatDate(payment.fechaPago))}</td><td class="numeric">${formatMoney(payment.saldoAnterior, currency)}</td><td class="numeric">${formatMoney(payment.impPagado, currency)}</td><td class="numeric">${formatMoney(payment.saldoInsoluto, currency)}</td><td><span class="cfdi-status-tag ${payment.relationStatus === "matched" ? "is-linked" : "is-review"}">${escapeHtml(note)}</span>${paymentLine ? `<small>${escapeHtml(paymentLine)}</small>` : ""}${Math.abs(difference) > 0.01 ? `<small>Diferencia aritmética: ${formatMoney(difference, currency)}</small>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function renderConcepts(analysis) {
  if (!analysis.conceptos.length) return `<div class="cfdi-empty-state"><b>No hay conceptos extraídos.</b><p>El detalle aparece cuando se cargan comprobantes de ingreso o egreso.</p></div>`;
  // Bloque 60: un análisis restaurado (sesión o guardado) también necesita
  // los catálogos enormes para describir y validar sus conceptos.
  ensureCatalogData();
  const catalogData = cfdiState.catalogData;
  const conceptRows = analysis.conceptos.map((item) => {
    const prodServDescription = catalogData ? describeClaveProdServLoaded(catalogData.prodServ, item.claveProdServ) : null;
    const unidadName = catalogData ? describeClaveUnidadLoaded(catalogData.unidad, item.unidad) : null;
    const claveLine = catalogData
      ? `${escapeHtml(item.claveProdServ || "—")}${prodServDescription ? ` · ${escapeHtml(prodServDescription)}` : " · código no encontrado en c_ClaveProdServ"}`
      : `${escapeHtml(item.claveProdServ || "—")}<small>Cargando catálogo del SAT…</small>`;
    const unidadLine = item.unidad
      ? (catalogData
        ? `${escapeHtml(item.unidad)}${unidadName ? ` · ${escapeHtml(unidadName)}` : " · código no encontrado en c_ClaveUnidad"}`
        : `${escapeHtml(item.unidad)}<small>Cargando catálogo del SAT…</small>`)
      : "—";
    return `<tr><td>${escapeHtml(item.descripcion || "Sin descripción")}<small>${escapeHtml(item.serieFolio || "")}</small></td><td>${escapeHtml(item.emisor || "—")}</td><td>${claveLine}<small>${unidadLine}</small></td><td>${Number(item.cantidad || 0).toLocaleString("es-MX")}</td><td class="numeric">${formatMoney(item.importe, item.moneda)}</td><td class="numeric">${formatMoney(item.iva16, item.moneda)}</td><td class="numeric">${formatMoney(item.ieps, item.moneda)}</td></tr>`;
  }).join("");
  return `<div class="cfdi-table-wrap"><table class="cfdi-table"><thead><tr><th>Concepto</th><th>Emisor</th><th>Clave SAT</th><th>Cantidad</th><th>Importe</th><th>IVA 16%</th><th>IEPS</th></tr></thead><tbody>${conceptRows}</tbody></table></div>${cfdiState.catalogDataError ? `<p class="cfdi-notice cfdi-notice-error">No se pudo cargar el catálogo del SAT (${escapeHtml(cfdiState.catalogDataError)}). Las claves se muestran sin descripción.</p>` : ""}`;
}

function renderHistory() {
  if (!cfdiState.user) return `<div class="cfdi-history-empty">Inicia sesión para consultar tus análisis guardados. El análisis local no requiere cuenta.</div>`;
  if (cfdiState.historyBusy) return skeletonList(3);
  if (!cfdiState.savedRuns.length) return `<div class="cfdi-history-empty">Todavía no hay análisis guardados en esta cuenta.</div>`;
  return `<div class="cfdi-history-list">${cfdiState.savedRuns.map((run) => `<article><div><b>${escapeHtml(run.title)}</b><small>${escapeHtml(formatDate(run.created_at))} · ${run.analysis_data?.summary?.invoiceCount ?? 0} facturas · ${run.analysis_data?.summary?.paymentCount ?? 0} pagos</small></div><button type="button" data-cfdi-load="${escapeHtml(run.id)}">Abrir</button><button type="button" data-cfdi-delete="${escapeHtml(run.id)}" aria-label="Eliminar ${escapeHtml(run.title)}">Eliminar</button></article>`).join("")}</div>`;
}

function renderStoragePanel() {
  const signedIn = Boolean(cfdiState.user);
  const configNotice = cfdiState.configStatus === "ready"
    ? `<p class="cfdi-db-status is-ready" role="status">${signedIn ? "Conectada · historial privado de tu cuenta" : "Supabase listo · inicia sesión para guardar"}</p>`
    : `<p class="cfdi-db-status is-offline" role="status">${escapeHtml(cfdiState.configMessage)} El análisis en el navegador continúa disponible.</p>`;
  const auth = cfdiState.configStatus === "loading" && !signedIn ? skeletonList(2)
    : signedIn
    ? `<div class="cfdi-auth-row"><span>Sesión privada activa</span><button type="button" data-cfdi-signout>Cerrar sesión</button></div>`
    : `<form class="cfdi-auth-form" data-cfdi-auth><label for="cfdi-email">Correo para enlace de acceso</label><div><input id="cfdi-email" type="email" autocomplete="email" required maxlength="254" value="${escapeHtml(cfdiState.email)}" placeholder="tu@correo.com" ${cfdiState.configStatus !== "ready" || cfdiState.authBusy ? "disabled" : ""}/><button type="submit" ${cfdiState.configStatus !== "ready" || cfdiState.authBusy ? "disabled" : ""}>${cfdiState.authBusy ? "Enviando…" : "Enviar enlace"}</button></div><small>El acceso se solicita solo al pulsar. No guardes XML: el historial conserva resultados normalizados.</small>${cfdiState.authMessage ? `<p class="${cfdiState.authError ? "cfdi-error" : "cfdi-success-text"}" role="status">${escapeHtml(cfdiState.authMessage)}</p>` : ""}</form>`;
  const save = cfdiState.analysis ? `<form class="cfdi-save-form" data-cfdi-save><label for="cfdi-run-title">Nombre de este análisis</label><input id="cfdi-run-title" name="title" maxlength="120" value="Análisis CFDI" required ${!signedIn || cfdiState.saveBusy ? "disabled" : ""}/><label class="cfdi-consent"><input name="acknowledge" type="checkbox" required ${!signedIn || cfdiState.saveBusy ? "disabled" : ""}/><span>Entiendo que el resultado puede incluir RFC, nombres, UUID y folios. Se guardará en mi cuenta privada; el XML y el nombre local del archivo no se almacenan.</span></label><button type="submit" ${!signedIn || cfdiState.saveBusy ? "disabled" : ""}>${cfdiState.saveBusy ? "Guardando…" : "Guardar resultado en Supabase"}</button></form>` : `<p class="cfdi-history-empty">Carga y analiza archivos antes de guardar un resultado.</p>`;
  return `<section class="cfdi-storage" aria-labelledby="cfdi-storage-title"><div class="cfdi-section-title"><div><span>SUPABASE · ACCESO PERSONAL</span><h2 id="cfdi-storage-title">Historial privado</h2></div><span class="cfdi-lock" aria-label="Acceso restringido">RLS</span></div>${configNotice}${auth}${save}${cfdiState.operationMessage ? `<p class="${cfdiState.operationError ? "cfdi-error" : "cfdi-success-text"}" role="status">${escapeHtml(cfdiState.operationMessage)}</p>` : ""}<div class="cfdi-history-head"><b>Tus análisis</b><button type="button" data-cfdi-refresh ${!signedIn || cfdiState.historyBusy ? "disabled" : ""}>Actualizar</button></div>${renderHistory()}</section>`;
}

function renderProcessingStatus() {
  const steps = ["Leyendo XML", "Clasificando comprobantes", "Preparando alertas"];
  const active = Math.max(0, Math.min(steps.length - 1, cfdiState.processingStep || 0));
  return `<div class="cfdi-processing" role="status" aria-live="polite" aria-label="Progreso del análisis CFDI"><div class="cfdi-processing-head"><span>ANÁLISIS LOCAL</span><b>${escapeHtml(steps[active])}…</b></div><ol>${steps.map((label, index) => `<li class="${index < active ? "is-complete" : index === active ? "is-active" : ""}"><span aria-hidden="true">${index < active ? "✓" : String(index + 1).padStart(2, "0")}</span><b>${label}</b></li>`).join("")}</ol>${skeletonCfdiResults()}</div>`;
}

export function renderCfdiWorkspace() {
  const analysis = cfdiState.analysis;
  const currentTab = cfdiState.activeTab;
  const body = !analysis
    ? `<div class="cfdi-empty-state cfdi-empty-large"><span aria-hidden="true">XML</span><b>${cfdiState.queuedFiles.length ? "Lote listo para analizar" : "El análisis empieza aquí"}</b><p>${cfdiState.queuedFiles.length ? "Confirma la revisión del lote para analizarlo localmente; los resultados aparecerán aquí." : "Selecciona CFDI en XML o un ZIP con varios comprobantes. La extracción y las relaciones se calculan en este navegador."}</p></div>`
    : `<section class="cfdi-results" aria-label="Resultados del análisis">${summaryCards(analysis)}${renderCfdiLocalAssistant()}${renderTaxReport(analysis)}${renderWorkbookExport(analysis)}${renderSourceHandoff()}${renderCurrencyTotals(analysis)}${renderAlerts(analysis)}<nav class="cfdi-result-tabs" aria-label="Vistas del resultado">${[["overview", "Resumen"], ["invoices", `Facturas (${analysis.facturas.length})`], ["payments", `Pagos (${analysis.pagos.length})`], ["concepts", `Conceptos (${analysis.conceptos.length})`]].map(([id, label]) => `<button type="button" data-cfdi-tab="${id}" class="${currentTab === id ? "is-active" : ""}" aria-current="${currentTab === id ? "page" : "false"}">${label}</button>`).join("")}</nav><section class="cfdi-tab-panel" aria-live="polite">${currentTab === "overview" ? `<div class="cfdi-overview-grid">${renderInvoices(analysis)}${renderPayments(analysis)}</div>` : currentTab === "invoices" ? renderInvoices(analysis) : currentTab === "payments" ? renderPayments(analysis) : renderConcepts(analysis)}</section><button type="button" class="cfdi-reset" data-cfdi-reset>Quitar resultado de esta sesión</button></section>`;
  const pending = cfdiState.pendingRequest ? `<aside class="cfdi-origin-request"><div><span>DERIVADO DESDE EL ASISTENTE DE NORA</span><p>${escapeHtml(cfdiState.pendingRequest)}</p></div><button type="button" data-cfdi-dismiss-request aria-label="Quitar solicitud de origen">×</button></aside>` : "";
  const restoredLabel = cfdiState.restoredFromSession && cfdiState.restoredAt
    ? (() => { try { return new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(cfdiState.restoredAt)); } catch { return ""; } })()
    : "";
  const readyLine = cfdiState.restoredFromSession
    ? `Análisis restaurado de esta sesión · ${cfdiState.fileCount} archivo(s) · guardado ${escapeHtml(restoredLabel)}.`
    : `Último análisis listo · ${cfdiState.fileCount} archivo(s) leídos en este navegador.`;
  const status = cfdiState.confirmationNotice ? `<p class="cfdi-operation-confirmation" role="status">${escapeHtml(cfdiState.confirmationNotice)}</p>` : cfdiState.status === "processing" ? renderProcessingStatus() : cfdiState.error ? `<div class="cfdi-parse-error" role="alert"><div><b>No se pudo completar el análisis</b><p>${escapeHtml(cfdiState.error)}</p></div><button type="button" data-cfdi-ask-error>Pedir ayuda a Nora</button></div>` : cfdiState.status === "ready" ? `<p class="cfdi-progress is-ready" role="status">${readyLine} <button type="button" class="cfdi-load-more" data-cfdi-load-more>Cargar otros archivos</button></p>` : "";
  const statusLabel = cfdiState.status === "processing" ? "Analizando localmente" : cfdiState.error ? "Requiere revisión" : cfdiState.analysis ? "Análisis listo" : cfdiState.queuedFiles.length ? "Lote en revisión" : "Disponible · análisis local";
  const statusKind = cfdiState.error ? "attention" : cfdiState.status === "processing" ? "pending" : "ready";
  const nextStep = cfdiState.status === "processing" ? "Espera a que termine el análisis en este navegador." : cfdiState.error ? "Corrige el problema indicado y vuelve a seleccionar el archivo si hace falta." : cfdiState.analysis ? "Revisa alertas, relaciones y estimaciones antes de guardar o compartir un resumen." : cfdiState.queuedFiles.length ? "Revisa el lote y confirma el análisis local." : "Selecciona XML o ZIP para comenzar la revisión.";
  const pendingItems = cfdiState.status === "processing" ? ["El análisis está en curso."] : cfdiState.error ? ["Revisar el error antes de reintentar."] : cfdiState.analysis ? ["Las alertas requieren validación humana; no equivalen a una revisión del SAT."] : cfdiState.queuedFiles.length ? ["Confirmar la revisión del lote para iniciar el análisis."] : ["Añadir al menos un archivo XML o ZIP."];
  const guidanceTone = cfdiState.error ? "error" : cfdiState.status === "processing" ? "pending" : cfdiState.analysis ? "attention" : "info";
  const guidance = renderToolGuidance({ state: statusLabel, nextStep, pending: pendingItems, boundary: "El análisis ocurre en este navegador; la validación ante el SAT confirma el estado del folio, no los importes, y no sustituye un dictamen profesional.", tone: guidanceTone });
  const toolHeader = renderToolHeader({
    id: "cfdi",
    eyebrow: "DOCUMENTOS FISCALES · CFDI 4.0",
    title: "Analiza tus comprobantes.",
    description: "Importa XML o ZIP, revisa el lote y analiza localmente antes de decidir qué hacer. El archivo original no se sube.",
    statusLabel,
    statusKind,
    className: "cfdi-hero",
    actions: [{ label: "Volver a Herramientas", section: "tools", arrow: false }, { label: cfdiState.status === "processing" ? "Analizando…" : "Seleccionar XML o ZIP", primary: true, cfdiAction: "choose-files", disabled: cfdiState.status === "processing" }],
  });
  return `<main id="contenido" class="content cfdi-page" data-cfdi-page tabindex="-1">${toolHeader}${guidance}${pending}${renderCfdiAiAvailability()}<section class="cfdi-workspace" aria-label="Carga y análisis de CFDI"><div class="cfdi-workspace-main"><section class="cfdi-upload-card" aria-labelledby="cfdi-upload-title"><div class="cfdi-upload-heading"><div><span>01 · CARGA CONTROLADA</span><h2 id="cfdi-upload-title">Añade uno o varios archivos</h2></div><span class="cfdi-format-pill">.XML · .ZIP</span></div><label class="cfdi-dropzone" for="cfdi-files" data-cfdi-drop><input id="cfdi-files" type="file" data-cfdi-files multiple ${cfdiState.status === "processing" ? "disabled" : ""} accept=".xml,.zip,application/xml,text/xml,application/zip"/><span class="cfdi-upload-icon" aria-hidden="true">↑</span><b>${cfdiState.status === "processing" ? "Procesando localmente…" : cfdiState.queuedFiles.length ? "Añade más archivos al lote" : "Selecciona o arrastra XML / ZIP"}</b><small>Hasta ${MAX_BATCH_FILES.toLocaleString("es-MX")} archivos por lote · XML de hasta 5 MB · ZIP de hasta 100 MB · 1 GB XML extraídos</small></label><p class="cfdi-file-count" data-cfdi-file-count>${cfdiState.queuedFiles.length ? `${cfdiState.queuedFiles.length} archivo(s) en revisión; el análisis comienza al confirmar.` : cfdiState.fileCount ? `${cfdiState.fileCount} archivo(s) procesados en memoria` : "Los nombres solo se muestran durante la revisión; no se conservan al guardar."}</p>${renderBatchReview()}${status}<p class="cfdi-privacy-note"><b>Privacidad:</b> el XML no se envía a Nora ni a Supabase. Guardar el resultado es opcional y puede conservar RFC, nombres, UUID y folios solo en tu cuenta privada.</p></section>${analysis ? body : `<section class="cfdi-preflight">${body}</section>`}</div><aside class="cfdi-storage-column">${renderStoragePanel()}</aside></section><footer class="cfdi-disclaimer"><b>Alcance del análisis</b><p>La lógica de extracción y prorrateo replica el parser de PDFC. Un pago sin factura cargada puede mostrar una estimación de IVA al 16%; se marca como estimación. Las alertas son comprobaciones aritméticas y de relación, no un dictamen profesional. La validación ante el SAT, cuando la pides para un CFDI, confirma que el folio fue autorizado y su estado actual (Vigente o Cancelado), no que los importes estén bien.</p></footer></main>`;
}

async function loadSupabaseClient(signal) {
  let client = window.__contaiaAuth?.client;
  if (!client) {
    const response = await fetch("/api/cfdi/config", { headers: { Accept: "application/json" }, cache: "no-store", signal });
    if (!response.ok) throw new Error("No se pudo leer la configuración de historial.");
    const config = await response.json();
    if (!config.enabled) {
      cfdiState.configStatus = "disabled";
      cfdiState.configMessage = "Historial no configurado. Define SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY; el análisis local sigue disponible.";
      return;
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || "") || typeof config.publishableKey !== "string" || !config.publishableKey.startsWith("sb_publishable_")) {
      throw new Error("La configuración pública de Supabase no tiene el formato esperado.");
    }
    const { createClient } = await import("/vendor/supabase.js");
    client = createClient(config.url, config.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  cfdiState.client = client;
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  cfdiState.user = data.session?.user ?? null;
  setAuthClient(client, cfdiState.user);
  cfdiState.configStatus = "ready";
  cfdiState.configMessage = "";
  client.auth.onAuthStateChange((_event, session) => {
    cfdiState.user = session?.user ?? null;
    updateAuthUser(cfdiState.user);
    cfdiState.authMessage = session ? "Acceso privado activo." : "";
    if (cfdiIslandMounted) void loadHistory();
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  });
}

export async function initializeCfdiWorkspace({ signal, hydrate = false } = {}) {
  // Bloque 37: si hay un análisis guardado en esta sesión, se restaura
  // antes de montar la vista para que `getAnalysis()` lo devuelva en
  // todas las herramientas desde el primer render.
  restoreCfdiSessionAnalysis();
  if (!cfdiState.initialized) {
    cfdiState.initialized = true;
    cfdiInitializationPromise = (async () => {
      try { await loadSupabaseClient(signal); }
      catch (error) {
        if (signal?.aborted || error?.name === "AbortError") return;
        cfdiState.configStatus = "error";
        cfdiState.configMessage = "No fue posible conectar con el historial privado. El análisis local sigue disponible.";
        setAuthClient(null, null);
      } finally {
        document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
      }
    })();
  }
  if (cfdiInitializationPromise) await cfdiInitializationPromise;
  if (signal?.aborted) throw signal.reason || new DOMException("Inicialización cancelada", "AbortError");
  if (hydrate && cfdiIslandMounted && cfdiState.user) await loadHistory();
}

async function loadHistory() {
  if (!cfdiIslandMounted || !cfdiState.client || !cfdiState.user) { cfdiState.savedRuns = []; return; }
  cfdiState.historyBusy = true;
  document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  try {
    const { data, error } = await cfdiState.client.from("cfdi_analysis_runs").select("id,title,created_at,analysis_data").order("created_at", { ascending: false }).limit(20);
    if (error) throw error;
    cfdiState.savedRuns = Array.isArray(data) ? data : [];
  } catch {
    cfdiState.operationError = true;
    cfdiState.operationMessage = "No se pudo leer el historial. Revisa el acceso de la cuenta y la migración RLS.";
  } finally {
    cfdiState.historyBusy = false;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  }
}

async function buildCfdiWorkerFiles(files, signal) {
  const payload = [];
  for (const file of files) {
    if (signal?.aborted) throw signal.reason || new Error("Análisis cancelado.");
    if (typeof file?.arrayBuffer !== "function") throw new Error("El navegador no puede transferir este archivo al análisis local.");
    const buffer = await file.arrayBuffer();
    payload.push({ name: String(file.name || "comprobante.xml"), size: Number(file.size) || buffer.byteLength, buffer });
  }
  return payload;
}

async function analyzeFiles(files) {
  if (cfdiState.status === "processing") return;
  cfdiParseEpoch += 1;
  const parseEpoch = cfdiParseEpoch;
  activeCfdiParseController?.abort("new-analysis");
  cfdiParserBridge.cancelAll("new-analysis");
  const controller = new AbortController();
  activeCfdiParseController = controller;
  cfdiState.status = "processing";
  cfdiState.processingStep = 0;
  cfdiState.error = "";
  cfdiState.operationMessage = "";
  cfdiState.taxReport = null;
  cfdiState.taxReportOpen = false;
  cfdiState.taxReportBusinessRfc = "";
  cfdiState.exportNotice = "";
  cfdiState.exportError = false;
  resetCfdiAiState();
  document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  try {
    const workerFiles = await buildCfdiWorkerFiles(files, controller.signal);
    const parsed = await cfdiParserBridge.run("cfdi", { files: workerFiles }, {
      signal: controller.signal,
      sessionEpoch: parseEpoch,
      transfer: workerFiles.map(({ buffer }) => buffer),
    });
    if (parseEpoch !== cfdiParseEpoch) return;
    cfdiState.processingStep = 1;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
    cfdiState.analysis = buildCfdiAnalysis(parsed);
    // Bloque 60: si hay conceptos, descarga en segundo plano los
    // catálogos enormes para describirlos y validarlos.
    ensureCatalogData();
    cfdiState.processingStep = 2;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
    await new Promise((resolve) => setTimeout(resolve, 140));
    cfdiState.queuedFiles = [];
    cfdiState.queueMessage = "";
    cfdiState.fileCount = files.length;
    cfdiState.activeTab = "overview";
    cfdiState.status = "ready";
    cfdiState.processingStep = 0;
    cfdiState.restoredFromSession = false;
    cfdiState.restoredAt = "";
    cfdiState.operationMessage = "El XML fue analizado localmente en un Web Worker y no se ha guardado.";
    cfdiState.operationError = false;
    // Bloque 37: el análisis queda guardado solo en esta sesión para
    // poder cambiar de página y volver sin volver a subir los archivos.
    persistCfdiAnalysisSession();
    // Bloque 47: si algún UUID de este lote ya se validó en esta sesión,
    // su resultado vuelve a mostrarse sin consultar de nuevo al SAT.
    loadSatValidationsIntoState();
  } catch (error) {
    if (controller.signal.aborted || error instanceof SessionExpiredError || error?.name === "AbortError") return;
    cfdiState.analysis = null;
    cfdiState.fileCount = 0;
    cfdiState.status = "error";
    cfdiState.error = error instanceof Error ? error.message : "El archivo no pudo analizarse.";
    cfdiState.exportNotice = "";
  }
  if (parseEpoch === cfdiParseEpoch) document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  if (activeCfdiParseController === controller) activeCfdiParseController = null;
}

function stageCfdiFiles(files) {
  if (cfdiState.status === "processing") return;
  const incoming = Array.from(files || []);
  if (!incoming.length) return;
  cfdiState.confirmationNotice = "";
  const result = addCfdiFilesToQueue(cfdiState.queuedFiles, incoming);
  cfdiState.queuedFiles = result.files;
  cfdiState.queueMessage = result.skipped
    ? `${result.skipped} archivo(s) no se añadieron: el límite es de ${MAX_BATCH_FILES.toLocaleString("es-MX")} por lote. Analiza el lote actual y selecciona los restantes después.`
    : "";
  if (cfdiState.status === "error") {
    cfdiState.status = cfdiState.analysis ? "ready" : "empty";
    cfdiState.error = "";
  }
  document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
}

async function authenticate(form) {
  const email = String(new FormData(form).get("email") || "").trim();
  cfdiState.email = email;
  cfdiState.authBusy = true;
  cfdiState.authMessage = "";
  cfdiState.authError = false;
  document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  try {
    const { error } = await cfdiState.client.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/` } });
    if (error) throw error;
    cfdiState.authMessage = "Si el correo puede recibir acceso, Supabase enviará un enlace. Vuelve aquí para completar el ingreso.";
  } catch {
    cfdiState.authError = true;
    cfdiState.authMessage = "No se pudo solicitar el enlace. Revisa el proveedor de correo y los Redirect URLs de Supabase.";
  } finally {
    cfdiState.authBusy = false;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  }
}

async function saveAnalysis(form) {
  if (!cfdiState.client || !cfdiState.user || !cfdiState.analysis) return;
  const formData = new FormData(form);
  if (formData.get("acknowledge") !== "on") {
    cfdiState.operationError = true;
    cfdiState.operationMessage = "Confirma el aviso de privacidad antes de guardar.";
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
    return;
  }
  cfdiState.saveBusy = true;
  cfdiState.operationMessage = "";
  cfdiState.operationError = false;
  document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  try {
    const analysisData = buildStoredAnalysis(cfdiState.analysis);
    const title = String(formData.get("title") || "Análisis CFDI").trim().slice(0, 120) || "Análisis CFDI";
    const { error } = await cfdiState.client.from("cfdi_analysis_runs").insert({ title, schema_version: "pdfc-compatible-1", analysis_data: analysisData });
    if (error) throw error;
    cfdiState.operationMessage = "Resultado guardado en el historial privado. El XML no se conservó.";
    // Bloque 46: medición del piloto (fire-and-forget: nunca bloquea ni
    // rompe el guardado). Solo cuenta archivos guardados, sin contenido.
    void reportUsageEvent({ toolKey: "cfdi", action: "analysis_saved", quantity: Math.max(1, cfdiState.fileCount || 1) });
    await loadHistory();
  } catch {
    cfdiState.operationError = true;
    cfdiState.operationMessage = "No se pudo guardar. Verifica que la migración esté aplicada y que tu sesión tenga permiso RLS.";
  } finally {
    cfdiState.saveBusy = false;
    document.dispatchEvent(new CustomEvent("contaia:cfdi-updated"));
  }
}

function triggerWorkbookDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  return true;
}

async function downloadAdvancedWorkbook(onUpdate) {
  if (!cfdiState.analysis || cfdiState.exportBusy) return;
  cfdiState.exportBusy = true;
  cfdiState.exportNotice = "Preparando el libro en este navegador…";
  cfdiState.exportError = false;
  onUpdate();
  try {
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildCfdiWorkbookSpec({ analysis: cfdiState.analysis, taxReport: cfdiState.taxReport, businessRfc: cfdiState.taxReportBusinessRfc });
    const bytes = buildCfdiWorkbookDownload(xlsx, spec);
    triggerWorkbookDownload(bytes, spec.fileName);
    cfdiState.exportNotice = `Libro descargado localmente con ${spec.sheets.length} hojas. No es una declaración ni se envió al SAT.`;
  } catch (error) {
    cfdiState.exportError = true;
    cfdiState.exportNotice = error instanceof Error ? error.message : "No se pudo generar el libro XLSX local.";
  } finally {
    cfdiState.exportBusy = false;
    onUpdate();
  }
}

async function runLocalAiQuery(message, onUpdate, onRunLocalAi, toolInput = {}) {
  const query = String(message || "").trim().replace(/\s+/g, " ");
  if (!query) {
    cfdiState.aiError = "Escribe una consulta para revisar el análisis.";
    onUpdate();
    return;
  }
  if (cfdiState.aiBusy) return;
  const requestId = ++cfdiState.aiRequestId;
  cfdiState.aiQuery = query;
  cfdiState.aiBusy = true;
  cfdiState.aiResult = null;
  cfdiState.aiError = "";
  cfdiState.aiRfcError = "";
  onUpdate();
  if (typeof onRunLocalAi !== "function") {
    cfdiState.aiBusy = false;
    cfdiState.aiError = "La consulta local no está conectada a esta isla.";
    onUpdate();
    return;
  }
  try {
    const result = await onRunLocalAi({
      message: query,
      analysisRef: "analysis:current",
      mode: "plan_and_local",
      explicitUserAction: true,
      ...(Object.keys(toolInput).length ? { toolInput } : {}),
    });
    if (requestId !== cfdiState.aiRequestId) return;
    cfdiState.aiResult = result || null;
    if (result?.missingInput === "businessRfc") {
      cfdiState.aiRfcQuery = query;
      cfdiState.aiRfcError = result.error?.code === "business_rfc_invalid" ? String(result.error.message || "") : "";
    } else {
      cfdiState.aiRfcQuery = "";
      cfdiState.aiRfcError = "";
    }
  } catch (error) {
    if (requestId !== cfdiState.aiRequestId) return;
    cfdiState.aiResult = null;
    cfdiState.aiError = error instanceof Error ? error.message : "No se pudo completar la consulta local.";
  } finally {
    if (requestId === cfdiState.aiRequestId) {
      cfdiState.aiBusy = false;
      onUpdate();
    }
  }
}

async function runSafeExplanation(onUpdate, onExplainSafe) {
  if (!cfdiState.aiConfirmChecked || cfdiState.aiExplainBusy) return;
  const requestId = ++cfdiState.aiRequestId;
  cfdiState.aiExplainBusy = true;
  cfdiState.aiExplainError = "";
  onUpdate();
  if (typeof onExplainSafe !== "function") {
    cfdiState.aiExplainBusy = false;
    cfdiState.aiExplainError = "La explicación segura no está conectada a esta isla.";
    onUpdate();
    return;
  }
  try {
    const result = await onExplainSafe({
      message: "Ayúdame a interpretar este resultado del análisis CFDI y dime qué debo revisar primero. No cambies el cálculo local.",
      analysisRef: "analysis:current",
      mode: "explain_safe_summary",
      destination: "nora-advisor",
      explicitUserAction: true,
    });
    if (requestId !== cfdiState.aiRequestId) return;
    if (!result || result.status !== "completed") {
      cfdiState.aiExplainError = result?.error?.message || "La explicación no está disponible; conserva el resultado local y revisa sus alertas.";
      cfdiState.aiExplainBusy = false;
      onUpdate();
    } else {
      cfdiState.aiConfirmOpen = false;
      cfdiState.aiConfirmChecked = false;
      cfdiState.aiExplainBusy = false;
      cfdiState.aiExplainError = "";
      onUpdate();
    }
  } catch (error) {
    if (requestId !== cfdiState.aiRequestId) return;
    cfdiState.aiExplainBusy = false;
    cfdiState.aiExplainError = error instanceof Error ? error.message : "La explicación no está disponible; conserva el resultado local.";
    onUpdate();
  }
}

export function bindCfdiWorkspace(app, { onUpdate = () => {}, onAskNora = () => {}, onHandoffSources = () => {}, onRunLocalAi = null, onExplainSafe = null, cleanupScope = null } = {}) {
  const listenerController = cleanupScope?.addAbortController();
  const listenerOptions = listenerController ? { signal: listenerController.signal } : undefined;
  document.addEventListener("contaia:cfdi-updated", onUpdate, listenerOptions);
  app.addEventListener("change", (event) => {
    if (event.target.matches("[data-cfdi-files]")) {
      const files = Array.from(event.target.files || []);
      event.target.value = "";
      if (files.length) stageCfdiFiles(files);
      return;
    }
    if (event.target.matches('[name="confirmSafeContext"]')) {
      cfdiState.aiConfirmChecked = event.target.checked;
      onUpdate();
    }
  }, listenerOptions);
  app.addEventListener("dragover", (event) => {
    if (!event.target.closest("[data-cfdi-drop]")) return;
    event.preventDefault();
    event.target.closest("[data-cfdi-drop]").classList.add("is-dragging");
  }, listenerOptions);
  app.addEventListener("dragleave", (event) => event.target.closest?.("[data-cfdi-drop]")?.classList.remove("is-dragging"), listenerOptions);
  app.addEventListener("drop", (event) => {
    const drop = event.target.closest?.("[data-cfdi-drop]");
    if (!drop) return;
    event.preventDefault();
    drop.classList.remove("is-dragging");
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length) stageCfdiFiles(files);
  }, listenerOptions);
  app.addEventListener("click", async (event) => {
    if (event.target.closest('[data-cfdi-action="choose-files"]')) {
      const fileInput = app.querySelector("[data-cfdi-files]");
      if (cfdiState.status !== "processing" && fileInput && !fileInput.disabled) fileInput.click();
      return;
    }
    if (event.target.closest("[data-cfdi-ai-scroll]")) {
      const assistant = app.querySelector(".cfdi-ai-query");
      assistant?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      assistant?.querySelector("textarea")?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest("[data-cfdi-open-tax-report]")) { cfdiState.taxReportOpen = true; onUpdate(); return; }
    if (event.target.closest("[data-cfdi-close-tax-report]")) { cfdiState.taxReportOpen = false; cfdiState.taxReport = null; onUpdate(); return; }
    if (event.target.closest("[data-cfdi-export-xlsx]")) { void downloadAdvancedWorkbook(onUpdate); return; }
    // Bloque 47: validación ante el SAT. Un clic por CFDI, o el lote
    // completo de uno en uno. La demo pública de la landing no usa este
    // espacio, así que el botón no aparece ahí (solo analizador real).
    const satValidate = event.target.closest("[data-cfdi-sat-validate]");
    if (satValidate) {
      const invoice = cfdiState.analysis?.facturas?.find((item) => satValidationKey(item.uuid) === satValidate.dataset.cfdiSatValidate);
      if (invoice) void validateInvoiceWithSat(invoice, { onUpdate });
      return;
    }
    const satRetry = event.target.closest("[data-cfdi-sat-retry]");
    if (satRetry) {
      const invoice = cfdiState.analysis?.facturas?.find((item) => satValidationKey(item.uuid) === satRetry.dataset.cfdiSatRetry);
      if (invoice) void validateInvoiceWithSat(invoice, { force: true, onUpdate });
      return;
    }
    if (event.target.closest("[data-cfdi-sat-validate-batch]")) { void validateBatchWithSat(onUpdate); return; }
    const quickAi = event.target.closest("[data-cfdi-ai-quick]");
    if (quickAi) { void runLocalAiQuery(quickAi.dataset.cfdiAiQuick, onUpdate, onRunLocalAi); return; }
    const aiChoice = event.target.closest("[data-cfdi-ai-choice]");
    if (aiChoice) {
      const prompt = cfdiAiChoicePrompt(aiChoice.dataset.cfdiAiChoice);
      if (prompt) void runLocalAiQuery(prompt, onUpdate, onRunLocalAi);
      return;
    }
    if (event.target.closest("[data-cfdi-ai-clear]")) { resetCfdiAiState(); onUpdate(); return; }
    if (event.target.closest("[data-cfdi-ai-explain]")) { cfdiState.aiConfirmOpen = true; cfdiState.aiConfirmChecked = false; cfdiState.aiExplainError = ""; onUpdate(); return; }
    if (event.target.closest("[data-cfdi-ai-cancel]")) { cfdiState.aiConfirmOpen = false; cfdiState.aiConfirmChecked = false; cfdiState.aiExplainError = ""; onUpdate(); return; }
    const aiAction = event.target.closest("[data-cfdi-ai-action]");
    if (aiAction) {
      const action = aiAction.dataset.cfdiAiAction;
      if (action === "open_alerts") cfdiState.activeTab = "overview";
      if (action === "open_payments") cfdiState.activeTab = "payments";
      if (action === "generate_tax_report") cfdiState.taxReportOpen = true;
      if (action === "export_local") void downloadAdvancedWorkbook(onUpdate);
      if (action === "open_cfdi") {
        const uploadCard = app.querySelector(".cfdi-upload-card");
        uploadCard?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        app.querySelector("[data-cfdi-files]")?.focus?.({ preventScroll: true });
      }
      if (action !== "export_local") onUpdate();
      return;
    }
    const handoff = event.target.closest("[data-cfdi-handoff]");
    if (handoff) { onHandoffSources(handoff.dataset.cfdiHandoff); return; }
    const analyzeBatch = event.target.closest("[data-cfdi-analyze-batch]");
    if (analyzeBatch) {
      const review = reviewCfdiQueue(cfdiState.queuedFiles);
      if (cfdiState.status !== "processing" && review.canAnalyze) void analyzeFiles([...cfdiState.queuedFiles]);
      return;
    }
    const removeQueuedFile = event.target.closest("[data-cfdi-remove-file]");
    if (removeQueuedFile) {
      const index = Number(removeQueuedFile.dataset.cfdiRemoveFile);
      if (cfdiState.status !== "processing" && Number.isInteger(index) && index >= 0) {
        cfdiState.queuedFiles = cfdiState.queuedFiles.filter((_, fileIndex) => fileIndex !== index);
        cfdiState.queueMessage = cfdiState.queuedFiles.length ? cfdiState.queueMessage : "";
        if (cfdiState.status === "error") { cfdiState.status = cfdiState.analysis ? "ready" : "empty"; cfdiState.error = ""; }
        onUpdate();
      }
      return;
    }
    if (event.target.closest("[data-cfdi-clear-queue]")) {
      if (cfdiState.status !== "processing") {
        cfdiState.queuedFiles = [];
        cfdiState.queueMessage = "";
        if (cfdiState.status === "error") { cfdiState.status = cfdiState.analysis ? "ready" : "empty"; cfdiState.error = ""; }
        onUpdate();
      }
      return;
    }
    const tab = event.target.closest("[data-cfdi-tab]");
    if (tab) { cfdiState.activeTab = tab.dataset.cfdiTab; onUpdate(); return; }
    if (event.target.closest("[data-cfdi-reset]")) {
      resetCfdiWorkspace({ clearStored: true }); clearMonitorSignals("cfdi"); cfdiState.operationMessage = ""; cfdiState.confirmationNotice = "Resultado CFDI retirado de esta sesión local."; onUpdate(); return;
    }
    if (event.target.closest("[data-cfdi-load-more]")) {
      const uploadCard = app.querySelector(".cfdi-upload-card");
      uploadCard?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      app.querySelector("[data-cfdi-files]")?.focus?.({ preventScroll: true });
      return;
    }
    if (event.target.closest("[data-cfdi-dismiss-request]")) { cfdiState.pendingRequest = ""; onUpdate(); return; }
    if (event.target.closest("[data-cfdi-ask-error]")) {
      onAskNora({ schemaVersion: "cfdi-summary-v1", status: "parse_error", errorCode: "local_parse_failed" }, "No pude analizar este XML. Ayúdame a revisar causas comunes y qué comprobar en el archivo, sin pedir que lo envíe al chat.");
      return;
    }
    if (event.target.closest("[data-cfdi-refresh]")) { await loadHistory(); return; }
    const signout = event.target.closest("[data-cfdi-signout]");
    if (signout) { await cfdiState.client?.auth.signOut(); cfdiState.user = null; cfdiState.savedRuns = []; cfdiState.operationMessage = "Sesión cerrada."; onUpdate(); return; }
    const load = event.target.closest("[data-cfdi-load]");
    if (load) {
      try {
        const { data, error } = await cfdiState.client.from("cfdi_analysis_runs").select("analysis_data").eq("id", load.dataset.cfdiLoad).maybeSingle();
        if (error || !data?.analysis_data) throw error || new Error("not found");
        cfdiState.analysis = data.analysis_data;
        cfdiState.fileCount = 0;
        cfdiState.status = "ready";
        cfdiState.restoredFromSession = false;
        cfdiState.restoredAt = "";
        cfdiState.taxReport = null;
        cfdiState.taxReportOpen = false;
        cfdiState.taxReportBusinessRfc = "";
        cfdiState.exportNotice = "";
        cfdiState.exportError = false;
        resetCfdiAiState();
        cfdiState.operationMessage = "Análisis recuperado de tu historial. El XML original no está guardado.";
        cfdiState.operationError = false;
        persistCfdiAnalysisSession();
        // Bloque 47: las validaciones ante el SAT de esta sesión vuelven
        // con el análisis (el sello completo no se guardó; Reintentar usa
        // los últimos 8 caracteres).
        loadSatValidationsIntoState();
      } catch {
        cfdiState.operationMessage = "No se pudo abrir este análisis con la cuenta actual.";
        cfdiState.operationError = true;
      }
      onUpdate(); return;
    }
    const remove = event.target.closest("[data-cfdi-delete]");
    if (remove) {
      if (!window.confirm("¿Eliminar este resultado guardado de tu historial privado?")) return;
      const { error } = await cfdiState.client.from("cfdi_analysis_runs").delete().eq("id", remove.dataset.cfdiDelete);
      cfdiState.operationError = Boolean(error);
      cfdiState.operationMessage = error ? "No se pudo eliminar el resultado." : "Resultado eliminado del historial privado.";
      await loadHistory(); onUpdate();
    }
  }, listenerOptions);
  app.addEventListener("input", (event) => {
    if (event.target.matches("#cfdi-email")) cfdiState.email = event.target.value;
    if (event.target.matches("#cfdi-ai-message")) cfdiState.aiQuery = event.target.value;
    if (event.target.matches("#cfdi-ai-business-rfc")) cfdiState.aiRfcValue = event.target.value;
  }, listenerOptions);
  app.addEventListener("submit", (event) => {
    const rfcForm = event.target.closest("[data-cfdi-ai-rfc-form]");
    if (rfcForm) {
      event.preventDefault();
      const businessRfc = String(new FormData(rfcForm).get("businessRfc") || "").trim().toUpperCase();
      cfdiState.aiRfcValue = businessRfc;
      if (!isValidBusinessRfc(businessRfc)) {
        cfdiState.aiRfcError = "El RFC debe tener 12 o 13 caracteres con el formato habitual (letras, fecha y homoclave).";
        onUpdate();
        return;
      }
      cfdiState.aiRfcError = "";
      void runLocalAiQuery(cfdiState.aiRfcQuery || cfdiState.aiQuery, onUpdate, onRunLocalAi, { businessRfc });
      return;
    }
    const explainForm = event.target.closest("[data-cfdi-ai-explain-form]");
    if (explainForm) {
      event.preventDefault();
      void runSafeExplanation(onUpdate, onExplainSafe);
      return;
    }
    const aiForm = event.target.closest("[data-cfdi-ai-form]");
    if (aiForm) {
      event.preventDefault();
      void runLocalAiQuery(new FormData(aiForm).get("message"), onUpdate, onRunLocalAi);
      return;
    }
    const taxForm = event.target.closest("[data-cfdi-tax-report]");
    if (taxForm) {
      event.preventDefault();
      const businessRfc = String(new FormData(taxForm).get("businessRfc") || "").trim().toUpperCase();
      cfdiState.taxReportBusinessRfc = businessRfc;
      cfdiState.taxReport = buildCfdiTaxReport(cfdiState.analysis, businessRfc);
      cfdiState.exportNotice = "";
      cfdiState.exportError = false;
      onUpdate();
      return;
    }
    const authForm = event.target.closest("[data-cfdi-auth]");
    if (authForm) { event.preventDefault(); if (cfdiState.client) void authenticate(authForm); return; }
    const saveForm = event.target.closest("[data-cfdi-save]");
    if (saveForm) { event.preventDefault(); void saveAnalysis(saveForm); }
  }, listenerOptions);
}
