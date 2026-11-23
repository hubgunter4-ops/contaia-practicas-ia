// ContaIA · Libro diario (Bloque 9).
// Asistente visual en 4 pasos para crear asientos de diario: (1) origen
// manual o desde un CFDI analizado, (2) líneas de debe y haber con cuentas
// del catálogo, (3) revisión con barra Debe/Haber en vivo y cuentas T,
// (4) confirmación y guardado del borrador en sesión. Todo local: la
// confirmación no contabiliza, no exporta y no persiste fuera de la pestaña.
// La validación es el motor de Pólizas (cargos = abonos en centavos).
import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { buildJournalSources } from "../journal/sources.js";
import { formatMinor } from "../journal/money.js";
import {
  LEDGER_CURRENCY,
  LEDGER_MAX_LINES,
  LEDGER_ORIGIN_CFDI,
  LEDGER_ORIGIN_MANUAL,
  canGoToStep,
  confirmEntry,
  createLedgerState,
  formatLedgerMinor,
  ledgerTotals,
  lineAmountMinor,
  postLedgerEntry,
  prefillFromInvoice,
  stepRequirements,
  tAccounts,
  validateLedgerEntry,
} from "./ledger.js";
import { buildAuditWorkbookDownload } from "../journal/audit-exporter.js";
import { buildPostedLedgerCsv, buildPostedLedgerWorkbookSpec, postedLedgerEntries } from "../journal/posting.js";

function createCompanyLocalId() {
  try { return `company-${crypto.randomUUID()}`; } catch { return `company-local-${Date.now()}`; }
}

export const ledgerState = createLedgerState();

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));

export function resetLedgerWorkspace() {
  const next = createLedgerState();
  next.companyLocalId = ledgerState.companyLocalId || createCompanyLocalId();
  for (const key of Object.keys(ledgerState)) delete ledgerState[key];
  Object.assign(ledgerState, next);
}

export function acceptLedgerCfdiHandoff(snapshot) {
  if (!snapshot?.analysis || snapshot.target !== "ledger" || !Array.isArray(snapshot.sourceIds)) return false;
  ledgerState.cfdiSources = buildJournalSources({ analysis: snapshot.analysis }).filter((source) => source.kind === "invoice");
  ledgerState.cfdiNotice = `${snapshot.sourceIds.length} fuente(s) CFDI entregada(s) por acción explícita. Elige la factura de referencia del asiento.`;
  ledgerState.selectedCfdiSourceId = "";
  return true;
}

function accountOptions(selected = "") {
  return `<option value="" ${selected ? "" : "selected"}>Elige una cuenta</option>` + ledgerState.catalog.accounts.map((account) => `<option value="${escapeHtml(account.accountId)}" ${account.accountId === selected ? "selected" : ""} ${!account.active || !account.imputable ? "disabled" : ""}>${escapeHtml(account.codeText)} · ${escapeHtml(account.name)}${account.active ? "" : " · inactiva"}</option>`).join("");
}

function renderStepper() {
  const labels = ["Origen", "Líneas", "Revisión", "Confirmación"];
  const requirements = stepRequirements(ledgerState);
  return `<ol class="ledger-stepper" aria-label="Pasos del creador de libro diario">${labels.map((label, index) => {
    const step = index + 1;
    const state = step === ledgerState.step ? "is-current" : requirements[step] ? "is-done" : "is-todo";
    return `<li class="${state}"><button type="button" data-ledger-step="${step}" ${canGoToStep(ledgerState, step) ? "" : "disabled"} aria-current="${step === ledgerState.step ? "step" : "false"}"><span aria-hidden="true">${step}</span>${escapeHtml(label)}</button></li>`;
  }).join("")}</ol>`;
}

function renderBalanceBar() {
  const totals = ledgerTotals(ledgerState.entry.lines);
  const balanced = totals.difference === "0" && totals.debit !== "0";
  const debit = BigInt(totals.debit);
  const credit = BigInt(totals.credit);
  const max = debit > credit ? debit : credit;
  const debitWidth = max === 0n ? 0 : Number((debit * 100n) / max);
  const creditWidth = max === 0n ? 0 : Number((credit * 100n) / max);
  return `<div class="ledger-balance ${balanced ? "is-balanced" : "is-unbalanced"}" data-ledger-balance role="status" aria-live="polite">
    <div><span>Total cargos</span><b data-ledger-total-debit>${escapeHtml(formatLedgerMinor(totals.debit))}</b></div>
    <div class="ledger-balance-bar" aria-hidden="true"><span class="ledger-balance-debit" data-ledger-bar-debit style="width:${debitWidth}%"></span><span class="ledger-balance-credit" data-ledger-bar-credit style="width:${creditWidth}%"></span></div>
    <div><span>Total abonos</span><b data-ledger-total-credit>${escapeHtml(formatLedgerMinor(totals.credit))}</b></div>
    <div><span>Diferencia</span><b data-ledger-total-difference>${escapeHtml(formatLedgerMinor(totals.difference))}</b></div>
    <p>${balanced ? "El asiento cuadra: cargos = abonos en centavos." : "El asiento aún no cuadra: agrega o ajusta líneas hasta que la diferencia sea $0.00."}</p>
  </div>`;
}

function renderOriginStep(hasSavedAnalysis = false) {
  const entry = ledgerState.entry;
  const origin = ledgerState.origin;
  const cfdiCards = ledgerState.cfdiSources.length
    ? `<div class="ledger-source-grid">${ledgerState.cfdiSources.map((source) => {
        const selected = ledgerState.selectedCfdiSourceId === source.sourceId;
        return `<label class="ledger-source-card ${selected ? "is-selected" : ""}"><input type="radio" name="ledger-cfdi-source" value="${escapeHtml(source.sourceId)}" data-ledger-cfdi-source ${selected ? "checked" : ""}/><span class="ledger-source-check" aria-hidden="true">${selected ? "✓" : ""}</span><span><b>${escapeHtml(source.label)}</b><small>${escapeHtml(source.date)} · ${escapeHtml(source.amount ? formatMinor(source.amount, source.amount.currency) : "Importe pendiente")}</small><small>${escapeHtml(source.evidence?.source || "Fuente local")}</small></span></label>`;
      }).join("")}</div>`
    : `<div class="ledger-empty-source"><b>No hay facturas CFDI en esta sesión.</b><p>Analiza CFDI localmente y entrégalos aquí con acción explícita, o crea el asiento a mano.</p><div class="island-empty-actions"><button type="button" class="button button-primary" data-section="cfdi">Abrir Analizador CFDI <span aria-hidden="true">→</span></button>${hasSavedAnalysis ? `<button type="button" class="button button-quiet" data-use-saved-analysis>Usar el análisis CFDI guardado</button>` : ""}</div>${hasSavedAnalysis ? `<p class="journal-inline-note">Hay un análisis CFDI guardado en esta sesión: un clic lo autoriza aquí, sin volver a subir archivos.</p>` : ""}</div>`;
  return `<section class="ledger-step-panel" aria-labelledby="ledger-origin-title">
    <div class="journal-section-heading"><div><p class="eyebrow">01 · ORIGEN DEL ASIENTO</p><h2 id="ledger-origin-title">¿De dónde sale este asiento?</h2><p>Manual, o con una factura CFDI como referencia: la factura sugiere las líneas y tú las confirmas una por una.</p></div></div>
    <div class="ledger-origin-choice" role="radiogroup" aria-label="Origen del asiento">
      <label class="ledger-origin-card ${origin === LEDGER_ORIGIN_MANUAL ? "is-selected" : ""}"><input type="radio" name="ledger-origin" value="${LEDGER_ORIGIN_MANUAL}" data-ledger-origin ${origin === LEDGER_ORIGIN_MANUAL ? "checked" : ""}/><b>A mano</b><span>Fecha, concepto y líneas libres con el catálogo.</span></label>
      <label class="ledger-origin-card ${origin === LEDGER_ORIGIN_CFDI ? "is-selected" : ""}"><input type="radio" name="ledger-origin" value="${LEDGER_ORIGIN_CFDI}" data-ledger-origin ${origin === LEDGER_ORIGIN_CFDI ? "checked" : ""}/><b>Desde un CFDI</b><span>La factura sugiere Clientes/Ventas o Gastos/Proveedores.</span></label>
    </div>
    ${ledgerState.cfdiNotice ? `<p class="journal-inline-note" role="status">${escapeHtml(ledgerState.cfdiNotice)}</p>` : ""}
    ${origin === LEDGER_ORIGIN_CFDI ? cfdiCards : ""}
    ${origin === LEDGER_ORIGIN_CFDI && ledgerState.cfdiSources.length ? `<label class="journal-field"><span>Papel de la empresa en esta factura</span><select data-ledger-company-side><option value="unknown" ${ledgerState.companySide === "unknown" ? "selected" : ""}>No confirmado</option><option value="issuer" ${ledgerState.companySide === "issuer" ? "selected" : ""}>Emisor (vendí)</option><option value="receiver" ${ledgerState.companySide === "receiver" ? "selected" : ""}>Receptor (compré)</option></select></label><p class="journal-inline-note">El papel decide las cuentas sugeridas: emisor → Clientes contra Ventas; receptor → Gastos contra Proveedores. El importe es el total de la factura.</p>` : ""}
    <div class="journal-form-grid">
      <label class="journal-field"><span>Fecha del asiento</span><input type="date" data-ledger-date value="${escapeHtml(entry.date)}"/></label>
      <label class="journal-field"><span>Periodo de revisión</span><input type="month" data-ledger-period value="${escapeHtml(entry.period)}"/></label>
      <label class="journal-field"><span>Concepto</span><input data-ledger-concept maxlength="120" value="${escapeHtml(entry.concept)}" placeholder="Ej. Venta de servicios, septiembre"/></label>
    </div>
  </section>`;
}

function renderLinesStep() {
  const entry = ledgerState.entry;
  return `<section class="ledger-step-panel" aria-labelledby="ledger-lines-title">
    <div class="journal-section-heading"><div><p class="eyebrow">02 · LÍNEAS DEBE Y HABER</p><h2 id="ledger-lines-title">Agrega las partidas del asiento</h2><p>Elige la cuenta, el lado y el importe de cada línea. La barra de abajo se mueve en vivo: el asiento solo se confirma cuando cargos = abonos.</p></div><button type="button" class="button button-quiet" data-ledger-add-line ${entry.lines.length >= LEDGER_MAX_LINES ? "disabled" : ""}>Agregar línea</button></div>
    <div class="ledger-lines" aria-label="Líneas del asiento">
      ${entry.lines.map((line, index) => `<div class="ledger-line" data-ledger-line="${index}">
        <label class="journal-field"><span>Cuenta</span><select data-ledger-line-account data-line-index="${index}">${accountOptions(line.accountId)}</select></label>
        <label class="journal-field"><span>Lado</span><select data-ledger-line-side data-line-index="${index}"><option value="debit" ${line.side === "debit" ? "selected" : ""}>Cargo</option><option value="credit" ${line.side === "credit" ? "selected" : ""}>Abono</option></select></label>
        <label class="journal-field"><span>Importe (MXN)</span><input data-ledger-line-amount data-line-index="${index}" inputmode="decimal" autocomplete="off" value="${escapeHtml(line.amountText)}" placeholder="0.00"/></label>
        <label class="journal-field"><span>Concepto de la línea</span><input data-ledger-line-concept data-line-index="${index}" maxlength="120" value="${escapeHtml(line.concept)}" placeholder="Opcional"/></label>
        <button type="button" class="button button-quiet ledger-line-remove" data-ledger-remove-line data-line-index="${index}" ${entry.lines.length <= 2 ? "disabled" : ""} aria-label="Quitar línea ${index + 1}">Quitar</button>
      </div>`).join("")}
    </div>
    ${renderBalanceBar()}
  </section>`;
}

function renderTAccounts() {
  const accounts = tAccounts(ledgerState.entry.lines, ledgerState.catalog);
  if (!accounts.length) return `<p class="journal-inline-note">Agrega líneas con cuenta e importe para ver las cuentas T.</p>`;
  return `<div class="ledger-taccounts" aria-label="Cuentas T del asiento">${accounts.map((account) => `<article class="ledger-taccount"><h4>${escapeHtml(account.codeText)} · ${escapeHtml(account.name)}</h4><div class="ledger-taccount-sides"><div><span>Debe</span><b>${escapeHtml(formatLedgerMinor(account.debit))}</b></div><div><span>Haber</span><b>${escapeHtml(formatLedgerMinor(account.credit))}</b></div></div><p>Saldo ${account.balanceSide === "debit" ? "deudor" : account.balanceSide === "credit" ? "acreedor" : "en cero"}: <b>${escapeHtml(formatLedgerMinor(account.balance))}</b></p></article>`).join("")}</div>`;
}

function renderJournalPage() {
  const entry = ledgerState.entry;
  const totals = ledgerTotals(entry.lines);
  const rows = entry.lines.filter((line) => line.accountId).map((line) => {
    const account = ledgerState.catalog.accounts.find((item) => item.accountId === line.accountId);
    const minor = lineAmountMinor(line);
    return `<tr><td>${escapeHtml(entry.date || "—")}</td><td>${escapeHtml(account ? `${account.codeText} · ${account.name}` : "Sin cuenta")}</td><td>${escapeHtml(line.concept || entry.concept || "—")}</td><td>${line.side === "debit" ? escapeHtml(minor === null ? "—" : formatLedgerMinor(minor)) : "—"}</td><td>${line.side === "credit" ? escapeHtml(minor === null ? "—" : formatLedgerMinor(minor)) : "—"}</td></tr>`;
  }).join("");
  return `<table class="ledger-journal-page"><caption>Asiento ${escapeHtml(entry.folio)} · ${escapeHtml(entry.date || "fecha pendiente")} · ${escapeHtml(entry.concept || "sin concepto")}</caption><thead><tr><th>Fecha</th><th>Cuenta</th><th>Concepto</th><th>Cargo</th><th>Abono</th></tr></thead><tbody>${rows || `<tr><td colspan="5">Sin líneas con cuenta todavía.</td></tr>`}</tbody><tfoot><tr><td colspan="3">Totales del asiento</td><td>${escapeHtml(formatLedgerMinor(totals.debit))}</td><td>${escapeHtml(formatLedgerMinor(totals.credit))}</td></tr></tfoot></table>`;
}

function renderReviewStep() {
  const validation = validateLedgerEntry(ledgerState);
  const errors = validation.errors.length ? `<div class="journal-validation journal-validation--error" role="alert"><b>Bloqueos de confirmación</b><ul>${validation.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : "";
  const warnings = validation.warnings.length ? `<div class="journal-validation journal-validation--warning"><b>Advertencias de revisión</b><ul>${validation.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul><label class="journal-acknowledge"><input type="checkbox" data-ledger-ack ${ledgerState.warningsAcknowledged ? "checked" : ""}/> Confirmo que revisé estas advertencias antes de confirmar.</label></div>` : "";
  return `<section class="ledger-step-panel" aria-labelledby="ledger-review-title">
    <div class="journal-section-heading"><div><p class="eyebrow">03 · REVISIÓN VISUAL</p><h2 id="ledger-review-title">Revisa el asiento antes de confirmar</h2><p>La balanza, las cuentas T y la página de diario muestran lo mismo: si algo no cuadra, vuelve al paso 2 y corrige la línea.</p></div></div>
    ${renderBalanceBar()}
    ${errors}${warnings}
    <h3 class="ledger-subheading">Cuentas T</h3>
    ${renderTAccounts()}
    <h3 class="ledger-subheading">Página de diario</h3>
    ${renderJournalPage()}
  </section>`;
}

function renderConfirmStep() {
  const entry = ledgerState.entry;
  const validation = validateLedgerEntry(ledgerState);
  const totals = ledgerTotals(entry.lines);
  return `<section class="ledger-step-panel" aria-labelledby="ledger-confirm-title">
    <div class="journal-section-heading"><div><p class="eyebrow">04 · CONFIRMACIÓN EN SESIÓN</p><h2 id="ledger-confirm-title">Confirma y guarda el borrador</h2><p>Guardar solo conserva el asiento en esta pestaña. No crea un asiento contable, no actualiza saldos y no se envía a ningún sistema.</p></div></div>
    <dl class="ledger-summary">
      <div><dt>Folio</dt><dd>${escapeHtml(entry.folio)}</dd></div>
      <div><dt>Fecha</dt><dd>${escapeHtml(entry.date || "—")}</dd></div>
      <div><dt>Periodo</dt><dd>${escapeHtml(entry.period || "—")}</dd></div>
      <div><dt>Concepto</dt><dd>${escapeHtml(entry.concept || "—")}</dd></div>
      <div><dt>Origen</dt><dd>${escapeHtml(entry.origin === LEDGER_ORIGIN_CFDI ? "Factura CFDI (referencia)" : "Manual")}</dd></div>
      <div><dt>Líneas</dt><dd>${entry.lines.length} partidas</dd></div>
      <div><dt>Total cargos</dt><dd>${escapeHtml(formatLedgerMinor(totals.debit))}</dd></div>
      <div><dt>Total abonos</dt><dd>${escapeHtml(formatLedgerMinor(totals.credit))}</dd></div>
    </dl>
    ${validation.errors.length ? `<div class="journal-validation journal-validation--error" role="alert"><b>Bloqueos de confirmación</b><ul>${validation.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : ""}
    ${validation.warnings.length && !ledgerState.warningsAcknowledged ? `<p class="journal-inline-error" role="alert">Reconoce las advertencias del paso 3 antes de confirmar.</p>` : ""}
    <div class="ledger-confirm-actions"><button type="button" class="button button-primary" data-ledger-confirm ${validation.canApprove ? "" : "disabled"}>${validation.canApprove ? "Guardar borrador en tu cuenta" : "Resolver bloqueos para guardar"}</button></div>
    <p class="journal-detail-disclaimer">El borrador se guarda en tu cuenta y se conserva al volver a entrar. La exportación solo incluye asientos contabilizados.</p>
  </section>`;
}

function renderSavedEntries() {
  if (!ledgerState.savedEntries.length) return "";
  const postedCount = postedLedgerEntries(ledgerState.savedEntries).length;
  return `<section class="ledger-saved" aria-labelledby="ledger-saved-title"><div class="journal-section-heading"><div><p class="eyebrow">BORRADORES GUARDADOS · EN TU CUENTA</p><h2 id="ledger-saved-title">Asientos guardados en tu cuenta</h2></div><span class="journal-count-pill">${ledgerState.savedEntries.length} guardado(s) · ${postedCount} contabilizado(s)</span></div>
  <div class="ledger-saved-actions"><button type="button" class="button button-quiet" data-ledger-export-posted-xlsx ${postedCount ? "" : "disabled"}>Exportar contabilizados (XLSX)</button><button type="button" class="button button-quiet" data-ledger-export-posted-csv ${postedCount ? "" : "disabled"}>Exportar contabilizados (CSV)</button></div>
  <div class="ledger-saved-list">${ledgerState.savedEntries.map((entry) => `<article class="ledger-saved-item"><div><b>${escapeHtml(entry.folio)}</b><span>${escapeHtml(entry.date || "—")} · ${escapeHtml(entry.concept || "Sin concepto")}</span><small>${escapeHtml(entry.journalDraftId ? "Desde Pólizas" : entry.origin === LEDGER_ORIGIN_CFDI ? "Desde CFDI" : "Manual")} · ${entry.lines.length} partidas${entry.journalDraftId && entry.sourceRefs?.length ? ` · CFDI ${escapeHtml(entry.sourceRefs.join(", "))}` : ""}</small></div><div class="ledger-saved-totals"><span>Cargos ${escapeHtml(formatLedgerMinor(entry.totals.debit))}</span><span>Abonos ${escapeHtml(formatLedgerMinor(entry.totals.credit))}</span>${entry.status === "posted" ? `<em class="journal-status is-posted">Contabilizado localmente${entry.postedAt ? ` · ${escapeHtml(new Date(entry.postedAt).toLocaleString("es-MX"))}` : ""}</em>` : `<em class="journal-status is-approved">Guardado en tu cuenta</em><button type="button" class="button button-primary" data-ledger-post data-folio="${escapeHtml(entry.folio)}">Contabilizar</button>`}</div></article>`).join("")}</div></section>`;
}

// Fase 5a: exporta solo los asientos con la marca de contabilizado.
async function downloadPostedLedgerReport(onUpdate, format = "xlsx") {
  const posted = postedLedgerEntries(ledgerState.savedEntries);
  if (!posted.length) {
    ledgerState.notice = "No hay asientos contabilizados para exportar. Guarda un asiento y pulsa «Contabilizar» primero.";
    onUpdate();
    return;
  }
  const accountLabel = (accountId) => {
    const account = (ledgerState.catalog?.accounts || []).find((item) => item.accountId === accountId);
    return account ? `${account.codeText} · ${account.name}` : accountId;
  };
  try {
    if (format === "csv") {
      const csv = buildPostedLedgerCsv(ledgerState.savedEntries, { period: ledgerState.period, accountLabel });
      const blob = new Blob([csv.content], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = csv.fileName; link.hidden = true;
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      ledgerState.notice = `CSV descargado localmente: ${csv.rowCount} asiento(s) contabilizado(s).`;
      onUpdate();
      return;
    }
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildPostedLedgerWorkbookSpec(ledgerState.savedEntries, { period: ledgerState.period, accountLabel });
    const bytes = buildAuditWorkbookDownload(xlsx, spec);
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = spec.fileName; link.hidden = true;
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    ledgerState.notice = `XLSX descargado localmente: ${posted.length} asiento(s) contabilizado(s).`;
  } catch (error) {
    ledgerState.error = `No se pudo crear la exportación local: ${error instanceof Error ? error.message : "error desconocido"}`;
  } finally {
    onUpdate();
  }
}

function stepPanel(hasSavedAnalysis = false) {
  if (ledgerState.step === 1) return renderOriginStep(hasSavedAnalysis);
  if (ledgerState.step === 2) return renderLinesStep();
  if (ledgerState.step === 3) return renderReviewStep();
  return renderConfirmStep();
}

function stepNav() {
  const requirements = stepRequirements(ledgerState);
  const back = ledgerState.step > 1 ? `<button type="button" class="button button-quiet" data-ledger-back>← Volver</button>` : "";
  const next = ledgerState.step < 4 ? `<button type="button" class="button button-primary" data-ledger-next ${requirements[ledgerState.step] ? "" : "disabled"}>${ledgerState.step === 3 ? "Ir a confirmar" : "Siguiente paso"} →</button>` : "";
  return `<div class="ledger-step-nav">${back}${next}</div>`;
}

export function renderLedgerWorkspace({ hasSavedAnalysis = false } = {}) {
  const validation = validateLedgerEntry(ledgerState);
  const statusLabel = ledgerState.savedEntries.length
    ? `${ledgerState.savedEntries.length} borrador(es) guardado(s) en sesión`
    : validation.canApprove ? "Asiento cuadrado, listo para confirmar" : "Asiento en revisión";
  const statusKind = validation.canApprove ? "ready" : "info";
  // H-03: el workspace vive dentro de `<main class="content">`, como
  // Pólizas y CFDI: las reglas de `.tool-guidance` en platform-theme.css
  // solo aplican bajo `.content`. Sin ese envoltorio el bloque de estado
  // salía como texto plano y pegado al borde.
  // H-04: los bloqueos solo se muestran en la guía cuando el usuario ya
  // editó algo (`validationShown`) o llegó a Revisión/Confirmación
  // (pasos 3-4, donde los bloqueos ya se listan en el propio paso).
  const showValidation = ledgerState.validationShown || ledgerState.step >= 3;
  return `<main id="contenido" class="content" data-ledger-page tabindex="-1">${renderToolHeader({
    id: "ledger",
    eyebrow: "LIBRO DIARIO · CREACIÓN VISUAL",
    title: "Crea asientos de diario, línea por línea",
    description: "Elige el origen, agrega partidas de debe y haber, revisa la balanza y las cuentas T, y guarda el borrador en tu cuenta. La validación es la misma de Pólizas: cargos = abonos en centavos.",
    statusLabel,
    statusKind,
    className: "tools-module-header",
    headingLevel: 1,
    titleId: "ledger-title",
  })}
  ${renderToolGuidance({
    state: `Paso ${ledgerState.step} de 4 · ${["Origen", "Líneas", "Revisión", "Confirmación"][ledgerState.step - 1]}`,
    nextStep: ledgerState.step === 1 ? "Elige el origen y los datos del asiento." : ledgerState.step === 2 ? "Agrega líneas hasta que cargos = abonos." : ledgerState.step === 3 ? "Revisa la balanza, las cuentas T y la página de diario." : "Confirma para guardar el borrador en tu cuenta.",
    pending: showValidation ? validation.errors : [],
    boundary: "Todo ocurre en tu navegador. Contabilizar es solo una marca local sobre un asiento guardado; la exportación solo incluye asientos contabilizados. Con sesión se guarda en tu cuenta.",
    tone: showValidation && validation.errors.length ? "attention" : "ready",
  })}
  ${ledgerState.error ? `<p class="journal-inline-error" role="alert">${escapeHtml(ledgerState.error)}</p>` : ""}
  ${ledgerState.notice ? `<p class="journal-inline-note" role="status">${escapeHtml(ledgerState.notice)}</p>` : ""}
  <div class="ledger-wizard">
    ${renderStepper()}
    ${stepPanel(hasSavedAnalysis)}
    ${stepNav()}
  </div>
  ${renderSavedEntries()}</main>`;
}

function refreshBalanceBar(host) {
  const totals = ledgerTotals(ledgerState.entry.lines);
  const balanced = totals.difference === "0" && totals.debit !== "0";
  for (const bar of host.querySelectorAll("[data-ledger-balance]")) {
    bar.classList.toggle("is-balanced", balanced);
    bar.classList.toggle("is-unbalanced", !balanced);
    const debit = bar.querySelector("[data-ledger-total-debit]");
    if (debit) debit.textContent = formatLedgerMinor(totals.debit);
    const credit = bar.querySelector("[data-ledger-total-credit]");
    if (credit) credit.textContent = formatLedgerMinor(totals.credit);
    const difference = bar.querySelector("[data-ledger-total-difference]");
    if (difference) difference.textContent = formatLedgerMinor(totals.difference);
    const note = bar.querySelector("p");
    if (note) note.textContent = balanced ? "El asiento cuadra: cargos = abonos en centavos." : "El asiento aún no cuadra: agrega o ajusta líneas hasta que la diferencia sea $0.00.";
    const max = BigInt(totals.debit) > BigInt(totals.credit) ? BigInt(totals.debit) : BigInt(totals.credit);
    const debitBar = bar.querySelector("[data-ledger-bar-debit]");
    if (debitBar) debitBar.style.width = max === 0n ? "0%" : `${Number((BigInt(totals.debit) * 100n) / max)}%`;
    const creditBar = bar.querySelector("[data-ledger-bar-credit]");
    if (creditBar) creditBar.style.width = max === 0n ? "0%" : `${Number((BigInt(totals.credit) * 100n) / max)}%`;
  }
  const confirm = host.querySelector("[data-ledger-confirm]");
  if (confirm) confirm.disabled = !validateLedgerEntry(ledgerState).canApprove;
}

export function bindLedgerWorkspace(host, { onUpdate = () => {}, onUseSavedAnalysis = () => {}, cleanupScope = null } = {}) {
  const addListener = (type, handler) => cleanupScope?.addEventListener ? cleanupScope.addEventListener(host, type, handler) : host.addEventListener(type, handler);

  addListener("input", (event) => {
    // H-04: cualquier edición del asiento habilita la muestra de bloqueos.
    ledgerState.validationShown = true;
    const amount = event.target.closest?.("[data-ledger-line-amount]");
    if (amount) {
      const line = ledgerState.entry.lines[Number(amount.dataset.lineIndex)];
      if (line) { line.amountText = amount.value; ledgerState.warningsAcknowledged = false; refreshBalanceBar(host); }
      return;
    }
    const concept = event.target.closest?.("[data-ledger-concept]");
    if (concept) { ledgerState.entry.concept = concept.value; return; }
    const lineConcept = event.target.closest?.("[data-ledger-line-concept]");
    if (lineConcept) {
      const line = ledgerState.entry.lines[Number(lineConcept.dataset.lineIndex)];
      if (line) line.concept = lineConcept.value;
    }
  });

  addListener("change", (event) => {
    // H-04: cualquier edición del asiento habilita la muestra de bloqueos.
    ledgerState.validationShown = true;
    if (event.target.matches("[data-ledger-origin]")) {
      ledgerState.origin = event.target.value === LEDGER_ORIGIN_CFDI ? LEDGER_ORIGIN_CFDI : LEDGER_ORIGIN_MANUAL;
      ledgerState.entry.origin = ledgerState.origin;
      ledgerState.error = "";
      onUpdate();
      return;
    }
    if (event.target.matches("[data-ledger-cfdi-source]")) {
      const source = ledgerState.cfdiSources.find((item) => item.sourceId === event.target.value);
      if (!source) return;
      ledgerState.selectedCfdiSourceId = source.sourceId;
      const prefill = prefillFromInvoice(source, ledgerState.companySide);
      if (prefill) {
        ledgerState.entry.concept = prefill.concept;
        if (prefill.date) ledgerState.entry.date = prefill.date;
        if (prefill.period) { ledgerState.entry.period = prefill.period; ledgerState.period = prefill.period; }
        ledgerState.entry.lines = prefill.lines.map((line, index) => ({ ...line, lineId: `line-${index + 1}` }));
        ledgerState.entry.sourceRefs = [source.sourceId];
        ledgerState.entry.sourceLabels = [source.label];
        ledgerState.entry.origin = LEDGER_ORIGIN_CFDI;
        ledgerState.notice = "Líneas sugeridas desde la factura: revísalas en el paso 2 antes de confirmar.";
      }
      onUpdate();
      return;
    }
    if (event.target.matches("[data-ledger-company-side]")) {
      ledgerState.companySide = event.target.value;
      const source = ledgerState.cfdiSources.find((item) => item.sourceId === ledgerState.selectedCfdiSourceId);
      if (source) {
        const prefill = prefillFromInvoice(source, ledgerState.companySide);
        if (prefill) {
          ledgerState.entry.lines = prefill.lines.map((line, index) => ({ ...line, lineId: `line-${index + 1}` }));
          ledgerState.entry.concept = prefill.concept;
        }
      }
      onUpdate();
      return;
    }
    if (event.target.matches("[data-ledger-date]")) { ledgerState.entry.date = event.target.value; onUpdate(); return; }
    if (event.target.matches("[data-ledger-period]")) {
      ledgerState.entry.period = event.target.value;
      ledgerState.period = event.target.value;
      onUpdate();
      return;
    }
    if (event.target.matches("[data-ledger-concept]")) { ledgerState.entry.concept = event.target.value; onUpdate(); return; }
    if (event.target.matches("[data-ledger-line-account]")) {
      const line = ledgerState.entry.lines[Number(event.target.dataset.lineIndex)];
      if (line) { line.accountId = event.target.value; ledgerState.warningsAcknowledged = false; onUpdate(); }
      return;
    }
    if (event.target.matches("[data-ledger-line-side]")) {
      const line = ledgerState.entry.lines[Number(event.target.dataset.lineIndex)];
      if (line) { line.side = event.target.value; ledgerState.warningsAcknowledged = false; onUpdate(); }
      return;
    }
    if (event.target.matches("[data-ledger-line-amount]")) {
      const line = ledgerState.entry.lines[Number(event.target.dataset.lineIndex)];
      if (line) { line.amountText = event.target.value; ledgerState.warningsAcknowledged = false; onUpdate(); }
      return;
    }
    if (event.target.matches("[data-ledger-line-concept]")) {
      const line = ledgerState.entry.lines[Number(event.target.dataset.lineIndex)];
      if (line) { line.concept = event.target.value; onUpdate(); }
      return;
    }
    if (event.target.matches("[data-ledger-ack]")) {
      ledgerState.warningsAcknowledged = event.target.checked;
      onUpdate();
    }
  });

  addListener("click", (event) => {
    // Bloque 37: re-autorización en un clic desde el análisis guardado
    // (el lease de 30 s ya caducó o nunca se pidió). Nada silencioso:
    // el usuario pulsa y el shell emite y consume un lease nuevo.
    if (event.target.closest("[data-use-saved-analysis]")) {
      onUseSavedAnalysis();
      return;
    }
    const stepButton = event.target.closest("[data-ledger-step]");
    if (stepButton) {
      const step = Number(stepButton.dataset.ledgerStep);
      if (canGoToStep(ledgerState, step)) { ledgerState.step = step; onUpdate(); }
      return;
    }
    if (event.target.closest("[data-ledger-next]")) {
      if (stepRequirements(ledgerState)[ledgerState.step] && ledgerState.step < 4) { ledgerState.step += 1; ledgerState.error = ""; onUpdate(); }
      return;
    }
    if (event.target.closest("[data-ledger-back]")) {
      if (ledgerState.step > 1) { ledgerState.step -= 1; onUpdate(); }
      return;
    }
    if (event.target.closest("[data-ledger-add-line]")) {
      if (ledgerState.entry.lines.length >= LEDGER_MAX_LINES) return;
      ledgerState.entry.lines = [...ledgerState.entry.lines, { lineId: `line-${Date.now().toString(36)}`, accountId: "", side: "debit", amountText: "", concept: "" }];
      onUpdate();
      return;
    }
    const remove = event.target.closest("[data-ledger-remove-line]");
    if (remove) {
      if (ledgerState.entry.lines.length <= 2) return;
      ledgerState.entry.lines = ledgerState.entry.lines.filter((_, index) => index !== Number(remove.dataset.lineIndex));
      ledgerState.warningsAcknowledged = false;
      onUpdate();
      return;
    }
    if (event.target.closest("[data-ledger-confirm]")) {
      const result = confirmEntry(ledgerState);
      if (!result.ok) { ledgerState.error = `No se puede guardar: ${result.errors[0] || "revisa los bloqueos."}`; onUpdate(); return; }
      onUpdate();
      return;
    }
    // Fase 5a: contabilizar solo desde guardado, por acción explícita.
    const post = event.target.closest("[data-ledger-post]");
    if (post) {
      const result = postLedgerEntry(ledgerState, post.dataset.folio);
      if (!result.ok) { ledgerState.error = "Solo un asiento guardado puede contabilizarse."; onUpdate(); return; }
      onUpdate();
      return;
    }
    if (event.target.closest("[data-ledger-export-posted-xlsx]")) { void downloadPostedLedgerReport(onUpdate, "xlsx"); return; }
    if (event.target.closest("[data-ledger-export-posted-csv]")) { void downloadPostedLedgerReport(onUpdate, "csv"); return; }
  });
}
