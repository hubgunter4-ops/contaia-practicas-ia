// ContaIA · Tablas de complementos de pago — espacio de trabajo.
//
// Creador de tablas Excel para complementos de pago (CFDI tipo P) con las
// columnas de la lista de Aurea. Tres orígenes, siempre revisables antes
// de exportar: (1) el análisis CFDI de la sesión, (2) captura manual fila
// por fila y (3) una respuesta de Nora que la persona confirma. La
// exportación genera un .xlsx real con fórmulas (diferencia y totales) y
// un CSV de respaldo; todo se crea en el navegador, sin enviar XML.

import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { downloadLocalArtifact } from "../diot/exporter.js";
import {
  PAYMENT_TABLE_COLUMNS,
  arithmeticDifference,
  buildNoraCreationPrompt,
  buildPaymentTableCsv,
  emptyPaymentRow,
  normalizePaymentRow,
  parseNoraTableResponse,
  rowStatus,
  rowsFromAnalysis,
  summarizePaymentRows,
  validatePaymentRows,
} from "./table.js";
import { buildPaymentTableWorkbookDownload, buildPaymentTableWorkbookSpec } from "./excel.js";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

const INITIAL_ASSISTANT_MESSAGE = "Pídeme que cree la tabla de complementos de pago: pulsa «Pedir a Nora que cree la tabla» y te preparo el texto de la solicitud. Yo no escribo el archivo por mi cuenta: te devuelvo las filas en JSON y tú las revisas aquí antes de descargar el Excel.";

function emptyState() {
  return {
    rows: [],
    title: "",
    source: "empty",
    notice: "",
    error: "",
    exportBusy: false,
    savedAt: "",
    assistant: {
      open: false,
      pending: false,
      error: "",
      draft: "",
      requestId: 0,
      abortController: null,
      messages: [{ role: "assistant", text: INITIAL_ASSISTANT_MESSAGE }],
    },
  };
}

export const pagosTablaState = emptyState();

export function resetPagosTablaWorkspace() {
  const next = emptyState();
  // Conserva el contador de solicitudes para no reutilizar ids.
  const requestId = pagosTablaState.assistant?.requestId || 0;
  pagosTablaState.assistant?.abortController?.abort();
  Object.assign(pagosTablaState, next);
  pagosTablaState.assistant.requestId = requestId;
}

export function applySavedPagosTablaState(state, saved) {
  if (!saved || typeof saved !== "object") return false;
  const rows = Array.isArray(saved.rows) ? saved.rows.map(normalizePaymentRow) : [];
  pagosTablaState.rows = rows;
  pagosTablaState.title = String(saved.title || "").slice(0, 120);
  pagosTablaState.source = ["cfdi", "manual", "nora", "empty"].includes(String(saved.source || "")) ? String(saved.source) : "empty";
  pagosTablaState.savedAt = typeof saved.savedAt === "string" ? saved.savedAt : "";
  pagosTablaState.notice = rows.length ? "Borrador restaurado." : "";
  pagosTablaState.error = "";
  return true;
}

export function loadRowsFromAnalysis(analysis) {
  const rows = rowsFromAnalysis(analysis);
  if (!rows.length) {
    pagosTablaState.error = "No hay complementos de pago en el análisis de esta sesión. Analiza primero un CFDI tipo P en la herramienta CFDI.";
    pagosTablaState.notice = "";
    return false;
  }
  pagosTablaState.rows = rows;
  pagosTablaState.source = "cfdi";
  pagosTablaState.error = "";
  pagosTablaState.notice = `Tabla generada desde ${rows.length} complemento(s) analizado(s) en esta sesión. Revisa las filas antes de descargar.`;
  return true;
}

export function addEmptyRow() {
  pagosTablaState.rows = [...pagosTablaState.rows, emptyPaymentRow()];
  if (pagosTablaState.source === "empty") pagosTablaState.source = "manual";
  pagosTablaState.notice = "";
  pagosTablaState.error = "";
}

export function removeRow(index) {
  if (!Number.isInteger(index) || index < 0 || index >= pagosTablaState.rows.length) return;
  pagosTablaState.rows = pagosTablaState.rows.filter((_, i) => i !== index);
  pagosTablaState.notice = "Fila eliminada.";
}

export function clearRows() {
  pagosTablaState.rows = [];
  pagosTablaState.source = "empty";
  pagosTablaState.notice = "Tabla vaciada.";
  pagosTablaState.error = "";
}

export function updateRowCell(index, key, value) {
  if (!Number.isInteger(index) || !pagosTablaState.rows[index]) return;
  pagosTablaState.rows[index] = { ...pagosTablaState.rows[index], [key]: value };
  if (pagosTablaState.source === "empty") pagosTablaState.source = "manual";
}

export function loadNoraRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return false;
  pagosTablaState.rows = rows.map(normalizePaymentRow);
  pagosTablaState.source = "nora";
  pagosTablaState.error = "";
  pagosTablaState.notice = `Tabla cargada desde la respuesta de Nora (${rows.length} fila(s)). Revisa cada dato antes de descargar el Excel.`;
  return true;
}

export function lastNoraTable() {
  const messages = pagosTablaState.assistant?.messages || [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role !== "assistant") continue;
    const parsed = parseNoraTableResponse(messages[index].text);
    if (parsed) return parsed;
  }
  return null;
}

function formatMoney(value) {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderSummary() {
  const summary = summarizePaymentRows(pagosTablaState.rows);
  const cards = [
    ["Filas", String(summary.count)],
    ["Monto total", formatMoney(summary.montoTotal)],
    ["Base IVA 16%", formatMoney(summary.baseIVA16)],
    ["Impuesto IVA 16%", formatMoney(summary.impuestoIVA16)],
    ["Pagado", formatMoney(summary.importePagado)],
    ["Insoluto", formatMoney(summary.saldoInsoluto)],
    ["Con diferencia", String(summary.withDifference)],
  ];
  return `<div class="pagos-tabla-kpis" role="group" aria-label="Resumen de la tabla">
    ${cards.map(([label, value]) => `<div class="pagos-tabla-kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}
  </div>`;
}

function renderRow(row, index) {
  const difference = arithmeticDifference(row);
  const status = rowStatus(row);
  const inputs = PAYMENT_TABLE_COLUMNS.map((column) => {
    const value = row?.[column.key] ?? "";
    const inputType = column.kind === "date" ? "date" : column.kind === "money" || column.kind === "number" ? "text" : "text";
    const inputMode = column.kind === "money" || column.kind === "number" ? ' inputmode="decimal"' : "";
    return `<td><input type="${inputType}"${inputMode} data-pagos-cell="${escapeHtml(column.key)}" data-pagos-row="${index}" value="${escapeHtml(value)}" aria-label="${escapeHtml(column.label)} fila ${index + 1}" /></td>`;
  }).join("");
  return `<tr class="${status === "Revisar" ? "is-review" : ""}">
    ${inputs}
    <td><input type="text" data-pagos-cell="uuidComplemento" data-pagos-row="${index}" value="${escapeHtml(row?.uuidComplemento ?? "")}" aria-label="UUID del complemento fila ${index + 1}" /></td>
    <td><input type="text" data-pagos-cell="moneda" data-pagos-row="${index}" value="${escapeHtml(row?.moneda ?? "MXN")}" aria-label="Moneda fila ${index + 1}" /></td>
    <td class="pagos-tabla-diff">${difference === null ? "—" : escapeHtml(difference.toFixed(2))}</td>
    <td><span class="pagos-tabla-status is-${status === "OK" ? "ok" : "review"}">${escapeHtml(status)}</span></td>
    <td><button type="button" class="button button-quiet" data-pagos-remove="${index}" aria-label="Quitar fila ${index + 1}">Quitar</button></td>
  </tr>`;
}

function renderAssistantPanel() {
  const assistant = pagosTablaState.assistant;
  const noraTable = lastNoraTable();
  return `<section class="pagos-tabla-assistant ${assistant.open ? "is-open" : ""}" aria-label="Nora dentro de Tablas de complementos de pago">
    <button type="button" class="pagos-tabla-assistant-toggle" data-pagos-assistant-toggle aria-expanded="${assistant.open}" aria-controls="pagos-tabla-assistant-body">
      <span class="pagos-tabla-assistant-avatar" aria-hidden="true">N</span>
      <span><b>Nora · Asistente</b><small>Ayuda contextual · no comparte tus fuentes al abrir</small></span>
      <span aria-hidden="true">${assistant.open ? "−" : "+"}</span>
    </button>
    ${assistant.open ? `<div id="pagos-tabla-assistant-body" class="pagos-tabla-assistant-body">
      <div class="pagos-tabla-assistant-privacy">Puedes pedirle a Nora que cree la tabla: te devuelve las filas en JSON y tú las revisas aquí antes de descargar. Esta ayuda no recibe CFDI, XML ni archivos automáticamente.</div>
      <div class="pagos-tabla-assistant-messages" aria-live="polite">
        ${assistant.messages.slice(-8).map((message, index, list) => `<p class="pagos-tabla-assistant-message ${message.role === "user" ? "is-user" : ""}"><b>${message.role === "user" ? "Tú" : "Nora"}</b><span ${assistant.pending && index === list.length - 1 && message.role === "assistant" ? "data-pagos-assistant-stream" : ""}>${escapeHtml(message.text)}</span></p>`).join("")}
      </div>
      ${noraTable ? `<div class="pagos-tabla-nora-load"><p>Nora devolvió una tabla (${noraTable.rows.length} fila(s), ${noraTable.source === "json" ? "JSON" : "CSV"}). Revísala y cárgala en la tabla para editarla antes de exportar.</p><button type="button" class="button button-primary" data-pagos-load-nora>Cargar respuesta de Nora en la tabla</button></div>` : ""}
      ${assistant.error ? `<p class="pagos-tabla-issue is-error" role="alert">${escapeHtml(assistant.error)}</p>` : ""}
      <form data-pagos-assistant-form>
        <label class="pagos-tabla-field"><span class="sr-only">Pregunta a Nora</span><textarea name="message" maxlength="4000" rows="3" placeholder="Escribe una duda sin pegar datos identificables…" ${assistant.pending ? "disabled" : ""}>${escapeHtml(assistant.draft)}</textarea></label>
        <div class="pagos-tabla-assistant-actions">
          <button type="submit" class="button button-primary" ${assistant.pending ? "disabled" : ""}>${assistant.pending ? "Nora está respondiendo…" : "Enviar consulta"}</button>
          ${assistant.pending ? `<button type="button" class="button button-quiet" data-pagos-assistant-cancel>Detener</button>` : ""}
        </div>
      </form>
      <p class="pagos-tabla-assistant-disclaimer">La respuesta orienta; no cambia filas, importes ni archivos. No hay adjuntos ni voz en este panel.</p>
    </div>` : ""}
  </section>`;
}

export function renderPagosTablaWorkspace({ analysis = null, hasSession = false } = {}) {
  const rows = pagosTablaState.rows;
  const hasAnalysisPagos = Array.isArray(analysis?.pagos) && analysis.pagos.length > 0;
  const analysisCount = hasAnalysisPagos ? analysis.pagos.length : 0;
  const saveLine = hasSession
    ? "El borrador se guarda en tu cuenta y se conserva al volver a entrar."
    : "Sin sesión: el borrador solo vive en esta pestaña.";
  const issues = validatePaymentRows(rows);
  const sourceLabel = pagosTablaState.source === "cfdi" ? "desde CFDI analizado" : pagosTablaState.source === "nora" ? "desde Nora (confirmada)" : pagosTablaState.source === "manual" ? "captura manual" : "sin filas";
  return `<main id="contenido" class="content pagos-tabla-page" data-pagos-tabla-page tabindex="-1">
    ${renderToolHeader({
      id: "pagos-tabla",
      eyebrow: "PASO 2 · COMPLEMENTOS",
      title: "Tablas de complementos de pago",
      description: "Crea la tabla Excel de complementos de pago (CFDI tipo P) con las columnas de tu lista: emisión, emisor, pago, IVA 16%, documento relacionado con serie y folio, parcialidad y saldos. Genera desde el análisis CFDI, captura a mano o pídele a Nora que la cree.",
      statusLabel: rows.length ? `${rows.length} fila(s) · ${sourceLabel}` : "Sin filas",
      statusKind: rows.length ? (issues.length ? "attention" : "ready") : "info",
      actions: [{ label: "Volver a Herramientas", section: "tools" }],
      titleId: "pagos-tabla-title",
    })}
    ${renderToolGuidance({
      state: rows.length ? `${rows.length} fila(s) en la tabla` : "Tabla vacía",
      nextStep: rows.length ? "Revisa diferencias y descarga el Excel; las filas en «Revisar» tienen descuadre aritmético." : hasAnalysisPagos ? "Genera la tabla desde el análisis CFDI de esta sesión o captura filas a mano." : "Analiza un CFDI tipo P en CFDI, captura filas a mano o pídele a Nora que cree la tabla.",
      pending: ["La tabla es local: revísala antes de usarla", "Nora propone filas; tú confirmas antes de exportar"],
      boundary: `Hoja de trabajo local en tu navegador. No es declaración ni presentación ante el SAT. ${saveLine}`,
      tone: rows.length ? (issues.length ? "attention" : "ready") : "info",
    })}
    <section class="pagos-tabla-workspace" aria-label="Creador de tablas de complementos de pago">
      <div class="pagos-tabla-toolbar">
        <button type="button" class="button button-primary" data-pagos-from-cfdi ${hasAnalysisPagos ? "" : "disabled"}>Generar desde CFDI analizado${hasAnalysisPagos ? ` (${analysisCount})` : ""}</button>
        <button type="button" class="button button-quiet" data-pagos-add-row>Agregar fila</button>
        <button type="button" class="button button-quiet" data-pagos-ask-nora>Pedir a Nora que cree la tabla</button>
        <button type="button" class="button button-quiet" data-pagos-clear ${rows.length ? "" : "disabled"}>Vaciar tabla</button>
      </div>
      ${pagosTablaState.error ? `<p class="pagos-tabla-issue is-error" role="alert">${escapeHtml(pagosTablaState.error)}</p>` : ""}
      ${pagosTablaState.notice ? `<p class="pagos-tabla-issue is-notice" role="status">${escapeHtml(pagosTablaState.notice)}</p>` : ""}
      ${issues.length ? `<div class="pagos-tabla-issues" role="status"><p><b>Revisa antes de exportar</b></p><ul>${issues.slice(0, 8).map((issue) => `<li>${escapeHtml(issue.message)}</li>`).join("")}</ul></div>` : ""}
      ${renderSummary()}
      ${rows.length === 0 ? `<div class="pagos-tabla-empty"><strong>Sin filas todavía.</strong><p>Genera la tabla desde el análisis CFDI de esta sesión, agrega filas a mano o pídele a Nora que la cree. Las columnas son exactamente las de tu lista: Fecha de emisión, RFC y razón social del emisor, fecha del pago, monto total, base e impuesto IVA 16%, IdDocumento con Serie y Folio, No. de Parcialidad, saldo anterior, pagado e insoluto.</p></div>` : `
      <div class="pagos-tabla-table-wrap">
        <table class="pagos-tabla-table">
          <thead><tr>${PAYMENT_TABLE_COLUMNS.map((column) => `<th scope="col">${escapeHtml(column.label)}</th>`).join("")}<th scope="col">UUID del complemento</th><th scope="col">Moneda</th><th scope="col">Diferencia</th><th scope="col">Estado</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
          <tbody>${rows.map(renderRow).join("")}</tbody>
        </table>
      </div>`}
      <div class="pagos-tabla-actions">
        <button type="button" class="button button-primary" data-pagos-export-xlsx ${rows.length && !pagosTablaState.exportBusy ? "" : "disabled"}>${pagosTablaState.exportBusy ? "Preparando Excel…" : "Descargar Excel (.xlsx)"} <span aria-hidden="true">↓</span></button>
        <button type="button" class="button button-quiet" data-pagos-export-csv ${rows.length ? "" : "disabled"}>Descargar CSV</button>
      </div>
      <p class="pagos-tabla-save-line">${escapeHtml(saveLine)}${pagosTablaState.savedAt ? ` Último borrador guardado: ${escapeHtml(pagosTablaState.savedAt)}.` : ""}</p>
    </section>
    ${renderAssistantPanel()}
    <footer class="pagos-tabla-disclaimer"><b>Alcance de esta herramienta</b><p>La tabla se arma en tu navegador desde el análisis CFDI local, captura manual o una respuesta de Nora que confirmas. El Excel trae fórmulas reales (diferencia y totales) para revisión; no es declaración, envío ni acuse del SAT. Verifica siempre los importes contra el XML.</p></footer>
  </main>`;
}

async function downloadWorkbook(onUpdate) {
  if (!pagosTablaState.rows.length || pagosTablaState.exportBusy) return;
  pagosTablaState.exportBusy = true;
  pagosTablaState.notice = "Preparando el Excel en tu computadora…";
  pagosTablaState.error = "";
  onUpdate();
  try {
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildPaymentTableWorkbookSpec(pagosTablaState.rows, { title: pagosTablaState.title || "Complementos de pago" });
    const bytes = buildPaymentTableWorkbookDownload(xlsx, spec);
    downloadLocalArtifact({ content: bytes, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", filename: spec.fileName });
    pagosTablaState.notice = `Excel descargado con ${pagosTablaState.rows.length} fila(s) y fórmulas de diferencia y totales. No es una declaración ni se envió al SAT.`;
  } catch (error) {
    pagosTablaState.error = error instanceof Error ? error.message : "No se pudo generar el Excel local.";
  } finally {
    pagosTablaState.exportBusy = false;
    onUpdate();
  }
}

export function bindPagosTablaWorkspace(host, { onUpdate = () => {}, onAssistantSend = () => {}, onAssistantCancel = () => {}, cleanupScope = null, getAnalysis = () => null } = {}) {
  const listen = (type, handler) => cleanupScope?.addEventListener(host, type, handler) || host.addEventListener(type, handler);
  listen("input", (event) => {
    const cell = event.target.closest?.("[data-pagos-cell]");
    if (cell) {
      const index = Number(cell.dataset.pagosRow);
      updateRowCell(index, cell.dataset.pagosCell, cell.value);
      // Actualiza diferencia/estado en vivo sin re-render completo para no perder el foco.
      const rowElement = cell.closest("tr");
      if (rowElement) {
        const row = pagosTablaState.rows[index];
        const difference = arithmeticDifference(row);
        const diffCell = rowElement.querySelector(".pagos-tabla-diff");
        if (diffCell) diffCell.textContent = difference === null ? "—" : difference.toFixed(2);
        const statusCell = rowElement.querySelector(".pagos-tabla-status");
        if (statusCell) {
          const status = rowStatus(row);
          statusCell.textContent = status;
          statusCell.className = `pagos-tabla-status is-${status === "OK" ? "ok" : "review"}`;
          rowElement.classList.toggle("is-review", status !== "OK");
        }
      }
      return;
    }
    const textarea = event.target.closest?.("[data-pagos-assistant-form] textarea");
    if (textarea) pagosTablaState.assistant.draft = textarea.value;
  });
  listen("change", (event) => {
    if (event.target.closest?.("[data-pagos-cell]")) onUpdate();
  });
  listen("click", (event) => {
    if (event.target.closest("[data-pagos-from-cfdi]")) {
      loadRowsFromAnalysis(getAnalysis());
      onUpdate();
      return;
    }
    if (event.target.closest("[data-pagos-add-row]")) { addEmptyRow(); onUpdate(); return; }
    if (event.target.closest("[data-pagos-clear]")) { clearRows(); onUpdate(); return; }
    const remove = event.target.closest("[data-pagos-remove]");
    if (remove) { removeRow(Number(remove.dataset.pagosRemove)); onUpdate(); return; }
    if (event.target.closest("[data-pagos-ask-nora]")) {
      const analysis = getAnalysis();
      const count = Array.isArray(analysis?.pagos) ? analysis.pagos.length : 0;
      const period = (analysis?.pagos || []).map((pago) => String(pago?.fechaPago || pago?.fechaEmision || "").slice(0, 7)).find(Boolean) || "";
      pagosTablaState.assistant.open = true;
      pagosTablaState.assistant.draft = buildNoraCreationPrompt({ rowCount: count, periodLabel: period });
      pagosTablaState.notice = "Solicitud preparada para Nora: revísala y envíala en el panel de abajo.";
      onUpdate();
      return;
    }
    if (event.target.closest("[data-pagos-load-nora]")) {
      const parsed = lastNoraTable();
      if (parsed) loadNoraRows(parsed.rows);
      else pagosTablaState.error = "La última respuesta de Nora no trae una tabla en JSON o CSV.";
      onUpdate();
      return;
    }
    if (event.target.closest("[data-pagos-assistant-toggle]")) { pagosTablaState.assistant.open = !pagosTablaState.assistant.open; onUpdate(); return; }
    if (event.target.closest("[data-pagos-assistant-cancel]")) { onAssistantCancel(); return; }
    if (event.target.closest("[data-pagos-export-xlsx]")) { void downloadWorkbook(onUpdate); return; }
    if (event.target.closest("[data-pagos-export-csv]")) {
      if (pagosTablaState.rows.length) {
        downloadLocalArtifact({ content: buildPaymentTableCsv(pagosTablaState.rows), type: "text/csv;charset=utf-8", filename: "contaia-complementos-pago.csv" });
        pagosTablaState.notice = "CSV descargado. El Excel (.xlsx) trae fórmulas y totales; el CSV es respaldo.";
        onUpdate();
      }
      return;
    }
  });
  listen("submit", (event) => {
    const form = event.target.closest("[data-pagos-assistant-form]");
    if (!form) return;
    event.preventDefault();
    const input = form.querySelector("[name='message']");
    const message = String(input?.value || "").trim();
    if (!message || pagosTablaState.assistant.pending) return;
    pagosTablaState.assistant.draft = "";
    pagosTablaState.assistant.messages = [...pagosTablaState.assistant.messages, { role: "user", text: message }, { role: "assistant", text: "" }];
    onAssistantSend(message);
    onUpdate();
  });
}

export const __test = { renderSummary, renderRow, formatMoney };
