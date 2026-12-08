import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { createJournalCatalog, validateCatalog, accountMap, isAccountEligible } from "./catalog.js";
import {
  MAX_PROPOSALS_PER_REQUEST,
  buildRuleProposal,
  clearRuleGeneratorState,
  confirmProposal,
  createRuleMetrics,
  getRuleGeneratorStorage,
  loadRuleGeneratorState,
  patternKeyForInvoice,
  recordRuleDecision,
  recordRuleGenerated,
  saveRuleGeneratorState,
  summarizeRuleMetrics,
} from "./rule-generator.js";
import { buildMonthClose } from "./month-close.js";
import { buildJournalTotals } from "./totals.js";
import { buildJournalSources, sourceKindLabel } from "./sources.js";
import { cloneJournalRules, generateJournalDraft, ruleMap } from "./rules.js";
import { formatMinor } from "./money.js";
import { validateJournalDraft } from "./validation.js";
import { JOURNAL_ACCOUNT_ROLES, PAYMENT_FORM_LABELS, emptyLifecycleAccounts } from "./cfdi-policy.js";
import { generateLifecycleDrafts, mergeLifecycleDrafts, suggestPaymentPolicies } from "./journal-events.js";
import { stableSnapshotKey } from "./cfdi-lifecycle.js";
import { defaultConfigOpenCategories, missingLifecycleAccountsByCategory, renderLifecycleConfiguration } from "./lifecycle-panel.js";
import { buildCfdiAudit, filterAuditFindings } from "./audit-engine.js";
import { createAuditFilters, DEFAULT_AUDIT_FILTERS, describeAuditScope, filterAuditSources } from "./audit-filters.js";
import { buildAuditReportSpec, buildAuditWorkbookDownload } from "./audit-exporter.js";
import { POSTED_STATUS, buildPostedJournalCsv, buildPostedJournalWorkbookSpec, canPostJournalDraft, postJournalDraft, postedJournalDrafts } from "./posting.js";
import { appendJournalDraftToLedger } from "../ledger/journal-entry.js";

const INITIAL_ASSISTANT_MESSAGE = "Puedo explicar la plantilla, el catálogo o el motivo de un descuadre. Abrir esta ayuda no comparte tus fuentes; envía solo la duda que escribas explícitamente.";

function createCompanyLocalId() {
  try { return `company-${crypto.randomUUID()}`; } catch { return `company-local-${Date.now()}`; }
}

function emptyState() {
  return {
    companyLocalId: createCompanyLocalId(), companyName: "", period: "", companySide: "unknown", cashDirection: "unknown", currency: "MXN",
    profileId: "", profileName: "", profileRfc: "", profileWorkspaces: {},
    activeTab: "drafts", selectedRuleId: "invoice-sale-example", selectedSourceIds: [], sources: [], sourcesFingerprint: "", bankFileName: "", handoffAnalysis: null, handoffSourceIds: [], handoffNotice: "", handoffBankRows: [], handoffBankSourceIds: [], handoffBankNotice: "",
    generationMode: "lifecycle", businessRfc: "", lifecycleAccounts: emptyLifecycleAccounts(), lifecycleConfigured: false,
    // Fase 3 · Acordeones de Configuración abiertos (ids de categoría).
    // null = sin elegir: al renderizar se deriva el primer incompleto.
    // Solo UI en memoria: NO se incluye en snapshotProfileWorkspace (al
    // cambiar de perfil vuelve al defecto).
    configOpenCategories: null,
    catalog: createJournalCatalog(), rules: cloneJournalRules(), drafts: [], activeDraftId: "", notice: "", error: "", catalogError: "", ruleError: "",
    ruleGenerator: { proposals: [], blocked: [], confirmedRules: [], metrics: createRuleMetrics(), loaded: false, notice: "", error: "" },
    creditNoteApplications: {}, auditFilters: createAuditFilters(), auditDecisions: {}, auditActiveFindingId: "", auditExportBusy: false, auditExportNotice: "", auditExportError: false,
    assistant: { open: false, pending: false, error: "", draft: "", requestId: 0, abortController: null, messages: [{ role: "assistant", text: INITIAL_ASSISTANT_MESSAGE }] },
  };
}

export const journalState = emptyState();

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
const sourceAmount = (source) => source?.amount ? formatMinor(source.amount, source.amount.currency) : "Importe pendiente";
const ruleLabels = { issuer: "emisor", receiver: "receptor" };

export function resetJournalWorkspace() {
  journalState.assistant.abortController?.abort();
  const next = emptyState();
  Object.assign(journalState, next);
}

// Puntos 3 y 4 · Espacio de trabajo por perfil fiscal. Todo lo que se ve
// en Pólizas (borradores, reglas confirmadas, auditoría, notas de
// crédito, periodo y cuentas) pertenece a un perfil: al cambiar de perfil
// se guarda el espacio actual y se restaura el del perfil nuevo. El
// espacio vive dentro de la fila "journal" de tool_states, así sobrevive
// a recarga y a cambio de dispositivo; sessionStorage queda solo como
// respaldo para el trabajo sin perfil.
const MAX_PROFILE_WORKSPACES = 6;
const PROFILE_WORKSPACE_KEY = (profileId) => String(profileId || "manual");

function snapshotProfileWorkspace() {
  const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
  return {
    savedAt: new Date().toISOString(),
    businessRfc: journalState.businessRfc,
    companyName: journalState.companyName,
    companyLocalId: journalState.companyLocalId,
    period: journalState.period,
    companySide: journalState.companySide,
    cashDirection: journalState.cashDirection,
    lifecycleAccounts: clone(journalState.lifecycleAccounts),
    lifecycleConfigured: journalState.lifecycleConfigured,
    catalog: clone(journalState.catalog),
    rules: clone(journalState.rules),
    drafts: clone(journalState.drafts),
    activeDraftId: journalState.activeDraftId,
    confirmedRules: clone(journalState.ruleGenerator.confirmedRules),
    ruleMetrics: clone(journalState.ruleGenerator.metrics),
    creditNoteApplications: clone(journalState.creditNoteApplications),
    auditDecisions: clone(journalState.auditDecisions),
  };
}

function stashProfileWorkspace() {
  const key = PROFILE_WORKSPACE_KEY(journalState.profileId);
  journalState.profileWorkspaces[key] = snapshotProfileWorkspace();
  const entries = Object.entries(journalState.profileWorkspaces);
  if (entries.length <= MAX_PROFILE_WORKSPACES) return;
  entries.sort((a, b) => String(a[1]?.savedAt || "").localeCompare(String(b[1]?.savedAt || "")));
  for (const [profileId] of entries.slice(0, entries.length - MAX_PROFILE_WORKSPACES)) {
    delete journalState.profileWorkspaces[profileId];
  }
}

function restoreProfileWorkspace(profileId) {
  const snapshot = journalState.profileWorkspaces?.[PROFILE_WORKSPACE_KEY(profileId)];
  if (!snapshot || typeof snapshot !== "object") return false;
  const clone = (value, fallback) => value === undefined || value === null ? fallback : JSON.parse(JSON.stringify(value));
  journalState.businessRfc = String(snapshot.businessRfc || "");
  journalState.companyName = String(snapshot.companyName || "");
  journalState.companyLocalId = String(snapshot.companyLocalId || journalState.companyLocalId);
  journalState.period = String(snapshot.period || "");
  journalState.companySide = String(snapshot.companySide || "unknown");
  journalState.cashDirection = String(snapshot.cashDirection || "unknown");
  journalState.lifecycleAccounts = clone(snapshot.lifecycleAccounts, emptyLifecycleAccounts());
  journalState.lifecycleConfigured = Boolean(snapshot.lifecycleConfigured);
  journalState.catalog = clone(snapshot.catalog, createJournalCatalog());
  journalState.rules = clone(snapshot.rules, cloneJournalRules());
  journalState.drafts = clone(snapshot.drafts, []);
  journalState.activeDraftId = String(snapshot.activeDraftId || "");
  journalState.ruleGenerator.confirmedRules = clone(snapshot.confirmedRules, []);
  journalState.ruleGenerator.metrics = { ...createRuleMetrics(), ...(snapshot.ruleMetrics || {}) };
  journalState.ruleGenerator.loaded = true;
  journalState.creditNoteApplications = clone(snapshot.creditNoteApplications, {});
  journalState.auditDecisions = clone(snapshot.auditDecisions, {});
  // Fase 3 · Los acordeones abiertos son solo UI en memoria: al
  // restaurar un perfil vuelven al defecto (primer incompleto).
  journalState.configOpenCategories = null;
  return true;
}

function freshProfileWorkspace(profile) {
  // Perfil nuevo: se empieza limpio; los borradores y reglas del perfil
  // anterior no se mezclan. El catálogo se conserva (las cuentas del
  // catálogo son de la sesión), pero las cuentas de configuración del
  // motor NO: son por empresa y sesión, y heredarlas mezclaría valores
  // entre perfiles (Fase 3, paso 8 del plan). Al volver al perfil
  // anterior se restauran desde su espacio guardado.
  journalState.drafts = [];
  journalState.activeDraftId = "";
  journalState.ruleGenerator.confirmedRules = [];
  journalState.ruleGenerator.metrics = createRuleMetrics();
  journalState.ruleGenerator.loaded = true;
  journalState.creditNoteApplications = {};
  journalState.auditDecisions = {};
  journalState.lifecycleAccounts = emptyLifecycleAccounts();
  journalState.lifecycleConfigured = false;
  journalState.period = "";
  journalState.businessRfc = String(profile?.rfc || "").trim().toUpperCase();
  journalState.companyName = String(profile?.name || "");
  journalState.companyLocalId = profile?.id ? `company-${profile.id}` : createCompanyLocalId();
  journalState.catalog.companyLocalId = journalState.companyLocalId;
  // Fase 3 · Perfil nuevo: los acordeones abiertos vuelven al defecto.
  journalState.configOpenCategories = null;
}

// Cambia el perfil fiscal activo en Pólizas: guarda el espacio actual y
// restaura el del perfil nuevo (o empieza limpio si no tiene). Devuelve
// true si cambió el perfil. No dispara render: quien llama pinta después.
export function applyFiscalProfile(profile) {
  const nextId = String(profile?.id || "");
  if (nextId && nextId === journalState.profileId) {
    journalState.profileName = String(profile.name || journalState.profileName);
    journalState.profileRfc = String(profile.rfc || journalState.profileRfc).trim().toUpperCase();
    return false;
  }
  stashProfileWorkspace();
  journalState.profileId = nextId;
  journalState.profileName = String(profile?.name || "");
  journalState.profileRfc = String(profile?.rfc || "").trim().toUpperCase();
  if (nextId) {
    if (!restoreProfileWorkspace(nextId)) freshProfileWorkspace(profile);
  } else if (!restoreProfileWorkspace("manual")) {
    journalState.businessRfc = "";
    journalState.companyLocalId = createCompanyLocalId();
    // Fase 3 · Sin perfil guardado tampoco se heredan acordeones abiertos.
    journalState.configOpenCategories = null;
  }
  journalState.selectedSourceIds = [];
  journalState.activeTab = "drafts";
  journalState.notice = nextId
    ? `Trabajando con ${journalState.profileName || "el perfil seleccionado"}${journalState.profileRfc ? ` (${journalState.profileRfc})` : ""}.`
    : "";
  journalState.error = "";
  return true;
}

// La isla llama a esto en cada pintado con el perfil seleccionado en
// Herramientas (persistido en la nube desde el PR #25). Sin perfil, no
// toca el trabajo manual actual.
export function syncFiscalProfile(profile) {
  if (!profile?.id) return false;
  return applyFiscalProfile(profile);
}

export function acceptCfdiHandoff(snapshot) {
  if (!snapshot?.analysis || snapshot.target !== "journal" || !Array.isArray(snapshot.sourceIds)) return false;
  journalState.handoffAnalysis = snapshot.analysis;
  journalState.handoffSourceIds = [...snapshot.sourceIds];
  journalState.handoffNotice = `${snapshot.sourceIds.length} fuente(s) CFDI entregada(s) por acción explícita. Selecciona las que formarán esta revisión.`;
  journalState.sourcesFingerprint = "";
  journalState.selectedSourceIds = [];
  supersedeUnapprovedDrafts();
  journalState.activeTab = "drafts";
  return true;
}

export function acceptBankHandoff(snapshot) {
  if (!snapshot?.bankRows || snapshot.target !== "journal" || !Array.isArray(snapshot.sourceIds)) return false;
  journalState.handoffBankRows = snapshot.bankRows;
  journalState.handoffBankSourceIds = [...snapshot.sourceIds];
  journalState.handoffBankNotice = `${snapshot.sourceIds.length} movimiento(s) bancario(s) entregado(s) por acción explícita. Selecciona la evidencia que formará esta revisión.`;
  journalState.sourcesFingerprint = "";
  journalState.selectedSourceIds = [];
  supersedeUnapprovedDrafts();
  journalState.activeTab = "drafts";
  return true;
}

function supersedeUnapprovedDrafts() {
  let superseded = 0;
  for (const draft of journalState.drafts) {
    // Fase 5a: una póliza contabilizada es terminal como una aprobada:
    // no se sustituye al cambiar las fuentes.
    if (draft.status !== "approved" && draft.status !== POSTED_STATUS && draft.status !== "rejected" && draft.status !== "superseded") {
      draft.status = "superseded";
      superseded += 1;
    }
  }
  return superseded;
}

function syncSources({ analysis = null, bankRows = [], bankFileName = "" } = {}) {
  const nextSources = buildJournalSources({ analysis, bankRows, bankFileName });
  const fingerprint = stableSnapshotKey(nextSources);
  if (fingerprint === journalState.sourcesFingerprint) return;
  const validIds = new Set(nextSources.map((source) => source.sourceId));
  journalState.sources = nextSources;
  journalState.sourcesFingerprint = fingerprint;
  journalState.bankFileName = bankFileName;
  journalState.selectedSourceIds = journalState.selectedSourceIds.filter((sourceId) => validIds.has(sourceId));
  journalState.ruleGenerator.proposals = [];
  journalState.ruleGenerator.blocked = [];
  journalState.creditNoteApplications = Object.fromEntries(Object.entries(journalState.creditNoteApplications).filter(([sourceId]) => validIds.has(sourceId)));
  const supersededCount = supersedeUnapprovedDrafts();
  const approvedCount = journalState.drafts.filter((draft) => draft.status === "approved" || draft.status === POSTED_STATUS).length;
  if (supersededCount || approvedCount) {
    journalState.notice = "Las fuentes cambiaron. "
      + (supersededCount ? `${supersededCount} borrador(es) sin aprobar quedó(aron) como sustituido(s). ` : "")
      + (approvedCount ? "Se conservaron los snapshots aprobados y contabilizados. " : "")
      + "Genera nuevas propuestas para revisar el lote actual.";
  }
  journalState.assistant.abortController?.abort();
  journalState.assistant = { ...emptyState().assistant, requestId: journalState.assistant.requestId + 1 };
  if (!journalState.drafts.some((draft) => draft.draftId === journalState.activeDraftId)) journalState.activeDraftId = journalState.drafts[0]?.draftId || "";
}

function selectedSources() {
  const selected = new Set(journalState.selectedSourceIds);
  return journalState.sources.filter((source) => selected.has(source.sourceId));
}

function ensureRuleGeneratorLoaded() {
  const rg = journalState.ruleGenerator;
  if (rg.loaded) return;
  // Punto 3: las reglas confirmadas viven por perfil fiscal en la nube
  // (fila "journal" de tool_states); sessionStorage queda como respaldo
  // para el trabajo sin perfil.
  const snapshot = journalState.profileId
    ? journalState.profileWorkspaces?.[PROFILE_WORKSPACE_KEY(journalState.profileId)]
    : null;
  if (snapshot?.confirmedRules) {
    rg.confirmedRules = JSON.parse(JSON.stringify(snapshot.confirmedRules));
    rg.metrics = { ...createRuleMetrics(), ...(snapshot.ruleMetrics || {}) };
    rg.loaded = true;
    return;
  }
  const stored = loadRuleGeneratorState(getRuleGeneratorStorage(), journalState.companyLocalId);
  rg.confirmedRules = stored.confirmedRules;
  rg.metrics = stored.metrics;
  rg.loaded = true;
}

function persistRuleGenerator() {
  saveRuleGeneratorState(getRuleGeneratorStorage(), journalState.companyLocalId, {
    confirmedRules: journalState.ruleGenerator.confirmedRules,
    metrics: journalState.ruleGenerator.metrics,
  });
  // Punto 3: además de sessionStorage, la regla confirmada se guarda en
  // el espacio del perfil fiscal activo (persiste en la nube con el resto
  // del trabajo de ese perfil).
  if (journalState.profileId) stashProfileWorkspace();
}

// Solo a petición explícita: nada en este archivo genera propuestas al
// cargar un análisis ni al montar el workspace. Solo este botón.
function generateRuleProposals(onUpdate) {
  const rg = journalState.ruleGenerator;
  const selectedInvoices = selectedSources().filter((source) => source.kind === "invoice" && source.cfdi);
  if (!selectedInvoices.length) {
    rg.error = "Selecciona al menos una factura CFDI para generar una regla.";
    onUpdate();
    return;
  }
  const batch = journalState.sources.filter((source) => source.kind === "invoice" && source.cfdi).map((source) => source.cfdi);
  const seen = new Set();
  const proposals = [];
  const blocked = [];
  let capped = false;
  for (const source of selectedInvoices) {
    const key = patternKeyForInvoice(source.cfdi);
    if (seen.has(key)) continue;
    seen.add(key);
    if (proposals.length + blocked.length >= MAX_PROPOSALS_PER_REQUEST) { capped = true; break; }
    const result = buildRuleProposal({
      invoices: batch,
      target: source.cfdi,
      catalog: journalState.catalog,
      confirmedRules: rg.confirmedRules,
      businessRfc: journalState.businessRfc,
      companySide: journalState.companySide,
    });
    if (result.blocked) blocked.push(result);
    else proposals.push(result.proposal);
  }
  rg.proposals = proposals;
  rg.blocked = blocked;
  rg.metrics = recordRuleGenerated(rg.metrics, proposals.length);
  rg.error = "";
  rg.notice = proposals.length
    ? `${proposals.length} propuesta(s) generada(s) por tu petición. Revísalas y confirma solo las que correspondan.`
    : "No se generó ninguna propuesta con las facturas seleccionadas; revisa los motivos abajo.";
  if (capped) rg.notice += ` Solo se muestran las primeras ${MAX_PROPOSALS_PER_REQUEST}.`;
  persistRuleGenerator();
  onUpdate();
}

function accountOptions(selected = "") {
  return `<option value="" ${selected ? "" : "selected"}>Sin cuenta configurada</option>` + journalState.catalog.accounts.map((account) => `<option value="${escapeHtml(account.accountId)}" ${account.accountId === selected ? "selected" : ""} ${!account.active || !account.imputable ? "disabled" : ""}>${escapeHtml(account.codeText)} · ${escapeHtml(account.name)}${account.active ? "" : " · inactiva"}</option>`).join("");
}

// Punto 2: origen visible de cada fuente (UUID del CFDI o movimiento bancario).
function sourceOriginText(source) {
  if (!source) return "";
  if (source.kind === "bank_movement") {
    const row = source.evidence?.rowNumber ? `Fila ${source.evidence.rowNumber}` : "";
    const ref = source.evidence?.reference ? `Ref. ${source.evidence.reference}` : "";
    return ["Movimiento bancario", row, ref].filter(Boolean).join(" · ");
  }
  const uuid = String(source.cfdi?.uuid || "").trim();
  return uuid ? `CFDI ${uuid}` : "Sin folio fiscal visible";
}

function renderSourceCard(source) {
  const selected = journalState.selectedSourceIds.includes(source.sourceId);
  const warning = source.warnings?.length ? `<small class="journal-source-warning">${escapeHtml(source.warnings[0])}</small>` : "";
  return `<label class="journal-source-card ${selected ? "is-selected" : ""} ${source.warnings?.length ? "has-warning" : ""}"><input type="checkbox" data-journal-source="${escapeHtml(source.sourceId)}" ${selected ? "checked" : ""}/><span class="journal-source-check" aria-hidden="true">${selected ? "✓" : ""}</span><span class="journal-source-copy"><b>${escapeHtml(source.label)}</b><small>${escapeHtml(sourceKindLabel(source.kind))} · ${escapeHtml(source.date)} · ${escapeHtml(sourceAmount(source))}</small><small>${escapeHtml(source.evidence?.source || "Fuente local")}${source.evidence?.reference ? ` · Ref. ${escapeHtml(source.evidence.reference)}` : ""}</small><small class="journal-source-origin">${escapeHtml(sourceOriginText(source))}</small>${warning}</span></label>`;
}

// Punto 2: sugerencias de póliza de pago para complementos P confirmados.
function renderPaymentSuggestions() {
  const suggestions = suggestPaymentPolicies({ sources: journalState.sources, drafts: journalState.drafts });
  if (!suggestions.length) return "";
  return `<section class="journal-payment-suggestions" aria-labelledby="journal-payment-suggestions-title"><div class="journal-section-heading"><div><p class="eyebrow">PÓLIZAS DE PAGO SUGERIDAS</p><h2 id="journal-payment-suggestions-title">Complementos de pago sin póliza</h2><p>Cada complemento cancela la cuenta por cobrar (o por pagar) de su factura a crédito. Revisa la sugerencia y genera la póliza; nada se contabiliza solo.</p></div></div><ul class="journal-payment-suggestion-list">${suggestions.map((suggestion) => `<li><div><b>${escapeHtml(suggestion.paymentLabel)} · ${escapeHtml(formatMinor(suggestion.amount, suggestion.amount.currency))}</b><small>Factura ${escapeHtml(suggestion.invoiceLabel)} · CFDI ${escapeHtml(suggestion.invoiceUuid)}</small><small>${escapeHtml(suggestion.reason)}${suggestion.bankMatched ? ` Movimiento: ${escapeHtml(suggestion.bankLabel)}.` : ""}</small></div><button type="button" class="button button-primary" data-journal-generate-payment data-payment-source="${escapeHtml(suggestion.paymentSourceId)}" data-invoice-source="${escapeHtml(suggestion.invoiceSourceId)}">Generar póliza de pago</button></li>`).join("")}</ul></section>`;
}

function renderSourceSelector() {
  const counts = journalState.sources.reduce((result, source) => { result[source.kind] = (result[source.kind] || 0) + 1; return result; }, {});
  return `<section class="journal-source-stage" aria-labelledby="journal-sources-title"><div class="journal-section-heading"><div><p class="eyebrow">01 · EVIDENCIA LOCAL</p><h2 id="journal-sources-title">Selecciona las fuentes de esta revisión</h2><p>Elige CFDI o movimientos concretos. Una fuente seleccionada no se modifica ni se envía al asistente.</p></div><span class="journal-count-pill">${journalState.selectedSourceIds.length} seleccionada(s) · ${journalState.sources.length} disponible(s)</span></div>${journalState.handoffNotice ? `<p class="journal-inline-note" role="status">${escapeHtml(journalState.handoffNotice)}</p>` : ""}
    ${journalState.sources.length ? `<div class="journal-source-toolbar"><span>${counts.invoice || 0} factura(s) · ${counts.payment || 0} pago(s)${counts.bank_movement ? ` · ${counts.bank_movement} movimiento(s)` : ""}</span><button type="button" class="button button-quiet" data-journal-clear-selection ${journalState.selectedSourceIds.length ? "" : "disabled"}>Limpiar selección</button></div><div class="journal-source-grid">${journalState.sources.map(renderSourceCard).join("")}</div>` : `<div class="journal-empty-source"><b>No hay fuentes seleccionables en esta sesión.</b><p>Analiza CFDI localmente o carga y compara un extracto en Conciliación bancaria. El catálogo y las reglas pueden revisarse sin fuentes.</p><div class="island-empty-actions"><button type="button" class="button button-primary" data-section="cfdi">Abrir Analizador CFDI <span aria-hidden="true">→</span></button><button type="button" class="button button-quiet" data-section="reconciliation">Abrir Conciliación</button></div></div>`}
  </section>`;
}

function renderRuleSelector() {
  const rule = ruleMap(journalState.rules).get(journalState.selectedRuleId) || journalState.rules[0];
  if (!rule) return "";
  const sourceHint = rule.sourceKinds.map((kind) => sourceKindLabel(kind)).join(" + ");
  return `<section class="journal-rule-stage" aria-labelledby="journal-rule-title"><div class="journal-section-heading"><div><p class="eyebrow">02 · REGLA DECLARATIVA</p><h2 id="journal-rule-title">Define la plantilla de borrador</h2><p>La regla solo propone cuentas; no ejecuta código, no aplica impuestos y no contabiliza.</p></div><span class="journal-rule-version">v${Number(rule.version) || 1}</span></div><label class="journal-field"><span>Regla activa para esta generación</span><select data-journal-rule><option value="">Selecciona una regla</option>${journalState.rules.map((item) => `<option value="${escapeHtml(item.ruleId)}" ${item.ruleId === rule.ruleId ? "selected" : ""} ${item.enabled === false ? "disabled" : ""}>${escapeHtml(item.title)}${item.enabled === false ? " · desactivada" : ""}</option>`).join("")}</select></label><div class="journal-rule-description"><b>${escapeHtml(rule.title)}</b><span>${escapeHtml(rule.description)}</span><small>Fuentes requeridas: ${escapeHtml(sourceHint)} · papel: ${escapeHtml(ruleLabels[rule.requiredCompanySide] || "confirmación explícita")}</small></div><div class="journal-form-grid"><label class="journal-field"><span>Papel de la empresa</span><select data-journal-company-side><option value="unknown" ${journalState.companySide === "unknown" ? "selected" : ""}>No confirmado</option><option value="issuer" ${journalState.companySide === "issuer" ? "selected" : ""}>Emisor</option><option value="receiver" ${journalState.companySide === "receiver" ? "selected" : ""}>Receptor</option></select></label><label class="journal-field"><span>Movimiento bancario</span><select data-journal-cash-direction><option value="unknown" ${journalState.cashDirection === "unknown" ? "selected" : ""}>No aplica / no confirmado</option><option value="incoming" ${journalState.cashDirection === "incoming" ? "selected" : ""}>Ingreso</option><option value="outgoing" ${journalState.cashDirection === "outgoing" ? "selected" : ""}>Egreso</option></select></label><label class="journal-field"><span>Periodo de revisión</span><input type="month" data-journal-period value="${escapeHtml(journalState.period)}"/></label></div><p class="journal-inline-note">Confirma empresa, periodo y dirección según la evidencia. El motor no infiere estos valores desde RFC, signo o tipo I/E/P.</p></section>`;
}

function statusLabel(status) {
  return ({ review: "Requiere revisión", ready: "Listo para aprobar", approved: "Aprobada localmente", posted: "Contabilizada localmente", rejected: "Rechazada", superseded: "Sustituida" })[status] || "Borrador";
}

function statusClass(status) { return ({ review: "is-review", ready: "is-ready", approved: "is-approved", posted: "is-posted", rejected: "is-rejected", superseded: "is-superseded" })[status] || "is-draft"; }

function getValidation(draft) {
  const validation = validateJournalDraft(draft, (draft.status === "approved" || draft.status === POSTED_STATUS) && draft.catalogSnapshot ? draft.catalogSnapshot : journalState.catalog);
  if (draft.eventKey && draft.status !== "approved" && draft.status !== POSTED_STATUS) {
    if (draft.businessRfc !== journalState.businessRfc.trim().toUpperCase() || draft.period !== journalState.period
      || stableSnapshotKey(draft.accountsSnapshot) !== stableSnapshotKey(journalState.lifecycleAccounts)
      || draft.catalogVersion !== journalState.catalog.version) {
      validation.errors.push("El contexto o las cuentas cambiaron; vuelve a generar la propuesta antes de aprobar.");
      validation.canApprove = false;
      validation.status = "review";
    }
  }
  if (["rejected", "superseded", "approved", POSTED_STATUS].includes(draft.status)) validation.canApprove = false;
  return validation;
}

function renderDraftList() {
  if (!journalState.drafts.length) return `<div class="journal-empty-drafts"><span aria-hidden="true">P</span><h3>Aún no hay borradores</h3><p>Selecciona fuentes, elige una regla y genera una propuesta local para revisarla aquí.</p></div>`;
  return `<div class="journal-draft-list" aria-label="Borradores locales">${journalState.drafts.map((draft) => { const validation = getValidation(draft); const effective = ["approved", POSTED_STATUS, "rejected", "superseded"].includes(draft.status) ? draft.status : validation.status; return `<button type="button" class="journal-draft-item ${draft.draftId === journalState.activeDraftId ? "is-active" : ""}" data-journal-draft="${escapeHtml(draft.draftId)}"><span class="journal-draft-icon" aria-hidden="true">${effective === "approved" || effective === POSTED_STATUS ? "✓" : effective === "ready" ? "!" : "P"}</span><span><b>Revisión ${draft.revision}</b><small>${escapeHtml(draft.sources?.map((source) => source.label).join(" · ") || "Sin fuentes")}</small><em class="journal-status ${statusClass(["approved", POSTED_STATUS].includes(draft.status) ? draft.status : effective)}">${statusLabel(["approved", POSTED_STATUS].includes(draft.status) ? draft.status : effective)}</em></span></button>`; }).join("")}</div>`;
}

function renderDraftDetail() {
  const draft = journalState.drafts.find((item) => item.draftId === journalState.activeDraftId);
  if (!draft) return `<div class="journal-detail-empty"><p>Selecciona un borrador para ver sus partidas y validaciones.</p></div>`;
  const validation = getValidation(draft);
  const effectiveStatus = ["approved", POSTED_STATUS, "rejected", "superseded"].includes(draft.status) ? draft.status : validation.status;
  const isTerminal = draft.status === "approved" || draft.status === POSTED_STATUS || draft.status === "superseded";
  const errors = validation.errors.length ? `<div class="journal-validation journal-validation--error" role="alert"><b>Bloqueos de aprobación</b><ul>${validation.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : "";
  const warnings = validation.warnings.length ? `<div class="journal-validation journal-validation--warning"><b>Advertencias de revisión</b><ul>${validation.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul><label class="journal-acknowledge"><input type="checkbox" data-journal-ack ${draft.warningsAcknowledged ? "checked" : ""} ${isTerminal ? "disabled" : ""}/> Confirmo que revisé estas advertencias antes de aprobar.</label></div>` : "";
  const totals = validation.totalsByCurrency.length ? `<div class="journal-totals">${validation.totalsByCurrency.map((total) => `<div><span>Total cargos</span><b>${escapeHtml(formatMinor({ minor: total.debit, scale: 2 }, total.currency))}</b></div><div><span>Total abonos</span><b>${escapeHtml(formatMinor({ minor: total.credit, scale: 2 }, total.currency))}</b></div><div class="${total.difference === "0" ? "is-balanced" : "is-unbalanced"}"><span>Diferencia</span><b>${escapeHtml(formatMinor({ minor: total.difference, scale: 2 }, total.currency))}</b></div>`).join("")}</div>` : "";
  const disclaimer = draft.status === POSTED_STATUS
    ? `Contabilizar creó el asiento ${escapeHtml(draft.ledgerFolio || "correspondiente")} en Libro diario. Nada se envía a un sistema externo.`
    : "La aprobación solo confirma esta revisión en esta pestaña. No crea un asiento, no actualiza saldos y no se envía a un sistema externo.";
  return `<article class="journal-draft-detail" aria-labelledby="journal-detail-title"><div class="journal-detail-heading"><div><p class="eyebrow">03 · REVISIÓN HUMANA · REVISIÓN ${draft.revision}</p><h3 id="journal-detail-title">${escapeHtml(draft.sources?.map((source) => source.label).join(" + ") || "Borrador local")}</h3><p>Regla ${escapeHtml(draft.ruleId)} · ${escapeHtml(draft.businessRfc || "Empresa local")} · ${escapeHtml(draft.period || "Periodo pendiente")} · ${escapeHtml(draft.eventKind || "Plantilla manual")}</p></div><span class="journal-status ${statusClass(effectiveStatus)}">${statusLabel(effectiveStatus)}</span></div><div class="journal-evidence-strip">${(draft.sources || []).map((source) => { const full = journalState.sources.find((item) => item.sourceId === source.sourceId); const origin = sourceOriginText(full); return `<span>${escapeHtml(source.label)} · ${escapeHtml(source.eventKind)}${origin ? ` · ${escapeHtml(origin)}` : ""}</span>`; }).join("")}</div><div class="journal-lines-wrap"><table class="journal-lines"><thead><tr><th>Cuenta</th><th>Concepto</th><th>Cargo</th><th>Abono</th></tr></thead><tbody>${draft.lines.map((line, index) => `<tr><td><select data-journal-line-account data-draft-id="${escapeHtml(draft.draftId)}" data-line-index="${index}" ${isTerminal ? "disabled" : ""}>${accountOptions(line.accountId)}</select></td><td>${escapeHtml(line.concept)}</td><td>${line.side === "debit" ? escapeHtml(line.amount ? formatMinor(line.amount, line.amount.currency) : "—") : "—"}</td><td>${line.side === "credit" ? escapeHtml(line.amount ? formatMinor(line.amount, line.amount.currency) : "—") : "—"}</td></tr>`).join("")}</tbody></table></div>${totals}${errors}${warnings}<div class="journal-detail-actions">${draft.status === POSTED_STATUS ? `<span class="journal-approved-note">Contabilizada el ${escapeHtml(new Date(draft.postedAt).toLocaleString("es-MX"))}${draft.ledgerFolio ? ` · Asiento ${escapeHtml(draft.ledgerFolio)} en Libro diario.` : " · Su asiento quedó en Libro diario."}</span><button type="button" class="button button-quiet" data-section="ledger">Ver asiento en Libro diario</button>` : draft.status === "approved" ? `<span class="journal-approved-note">Aprobada localmente el ${escapeHtml(new Date(draft.approvedAt).toLocaleString("es-MX"))}. No se contabilizó.</span><button type="button" class="button button-primary" data-journal-post data-draft-id="${escapeHtml(draft.draftId)}">Contabilizar</button>` : draft.status === "superseded" ? `<span class="journal-superseded-note">Borrador sustituido al cambiar las fuentes. Genera una nueva propuesta a partir de las fuentes actuales.</span>` : `<button type="button" class="button button-primary" data-journal-approve data-draft-id="${escapeHtml(draft.draftId)}" ${validation.canApprove ? "" : "disabled"}>${effectiveStatus === "ready" ? "Aprobar esta revisión" : "Resolver bloqueos para aprobar"}</button><button type="button" class="button button-quiet" data-journal-reject data-draft-id="${escapeHtml(draft.draftId)}">Rechazar borrador</button>`}</div><p class="journal-detail-disclaimer">${disclaimer}</p></article>`;
}

function renderRuleProposal(proposal) {
  const accounts = accountMap(journalState.catalog);
  const accountLabel = (accountId) => {
    const account = accounts.get(accountId);
    return account ? `${account.codeText} · ${account.name}` : accountId;
  };
  const linesHtml = proposal.lines.map((line) => `<tr><td>${line.side === "debit" ? "Cargo" : "Abono"}</td><td>${escapeHtml(accountLabel(line.accountId))}</td><td>${escapeHtml(line.label)}</td><td>${escapeHtml(formatMinor({ minor: line.amountCents, scale: 2 }, proposal.currency))}</td></tr>`).join("");
  const candidatesHtml = proposal.ambiguous
    ? `<p class="journal-inline-error" role="alert">Dos cuentas empatan para este patrón; la herramienta no elige sola. Elige la cuenta de Cargo y Abono en los desplegables antes de confirmar.</p><p class="journal-inline-note">Candidatas con puntaje cercano: ${[...proposal.candidates.debit, ...proposal.candidates.credit].map((entry) => `${escapeHtml(accountLabel(entry.accountId))} (${entry.score})`).join(" · ")}</p>`
    : "";
  return `<form class="journal-rule-proposal" data-rule-proposal-form="${escapeHtml(proposal.proposalId)}"><div class="journal-rule-proposal-head"><div><span>PROPUESTA · SOLO A PETICIÓN</span><h3>${escapeHtml(proposal.patternLabel)}</h3><p>Confianza ${proposal.confidence}% · Cobertura ${proposal.coverage}% del lote (${proposal.coverageCount} de ${proposal.batchCount}) · Cuadra en centavos: Cargo ${escapeHtml(formatMinor({ minor: proposal.debitTotalCents, scale: 2 }, proposal.currency))} = Abono ${escapeHtml(formatMinor({ minor: proposal.creditTotalCents, scale: 2 }, proposal.currency))}</p></div><span class="journal-status ${proposal.ambiguous ? "is-review" : "is-ready"}">${proposal.ambiguous ? "Ambigua · elige la cuenta" : "Lista para confirmar"}</span></div>${proposal.basedOnConfirmedRule ? `<p class="journal-inline-note">Basada en una regla ya confirmada para este patrón · reutilizada ${proposal.reuseCount} vez/veces.</p>` : ""}${candidatesHtml}<table class="journal-rule-lines"><thead><tr><th>Lado</th><th>Cuenta</th><th>Concepto</th><th>Importe</th></tr></thead><tbody>${linesHtml}</tbody></table><div class="journal-form-grid"><label class="journal-field"><span>Cuenta de Cargo</span><select name="debitAccount">${accountOptions(proposal.debitAccountId)}</select></label><label class="journal-field"><span>Cuenta de Abono</span><select name="creditAccount">${accountOptions(proposal.creditAccountId)}</select></label></div><label class="journal-field"><span>Motivo opcional</span><input name="reason" maxlength="200" placeholder="Por qué confirmas o rechazas esta regla…"/></label><div class="journal-detail-actions"><button type="submit" name="action" value="confirm" class="button button-primary">Confirmar regla</button><button type="submit" name="action" value="reject" class="button button-quiet">Rechazar</button></div></form>`;
}

function renderRuleGeneratorSection() {
  const rg = journalState.ruleGenerator;
  const selectedInvoices = selectedSources().filter((source) => source.kind === "invoice" && source.cfdi);
  const stats = summarizeRuleMetrics(rg.metrics);
  const matchingRules = [];
  for (const source of selectedInvoices) {
    const key = patternKeyForInvoice(source.cfdi);
    const rule = rg.confirmedRules.find((entry) => entry.patternKey === key);
    if (rule && !matchingRules.some((entry) => entry.patternKey === key)) matchingRules.push(rule);
  }
  return `<section class="journal-rule-generator" aria-labelledby="journal-rule-generator-title"><div class="journal-section-heading"><div><p class="eyebrow">REGLAS DE CONTABILIZACIÓN · SOLO A PETICIÓN</p><h2 id="journal-rule-generator-title">Genera reglas cuando tú lo pides</h2><p>Una regla propone qué cuenta va al Debe y cuál al Haber para CFDI del mismo patrón. Solo se genera al pulsar «Generar regla»; nunca al cargar un análisis. Cada propuesta exige tu confirmación y nada se contabiliza solo.</p></div><button type="button" class="button button-primary" data-rule-generate ${selectedInvoices.length ? "" : "disabled"}>Generar regla</button></div><p class="journal-inline-note">Facturas seleccionadas: ${selectedInvoices.length}. Se genera una propuesta por patrón distinto (máx. ${MAX_PROPOSALS_PER_REQUEST}).</p>${matchingRules.length ? `<p class="journal-inline-note" role="status">Regla confirmada disponible para ${matchingRules.length} patrón(es) seleccionado(s): ${matchingRules.map((rule) => escapeHtml(rule.patternLabel)).join(" · ")}. Al generar, la propuesta usará esas cuentas.</p>` : ""}${rg.error ? `<p class="journal-inline-error" role="alert">${escapeHtml(rg.error)}</p>` : ""}${rg.notice ? `<p class="journal-inline-note" role="status">${escapeHtml(rg.notice)}</p>` : ""}${rg.blocked.map((entry) => `<p class="journal-inline-error" role="alert">${escapeHtml(entry.message)}</p>`).join("")}${rg.proposals.map(renderRuleProposal).join("")}<div class="journal-rule-stats" aria-label="Estadísticas de reglas de esta sesión"><span>Propuestas: <b>${stats.generated}</b></span><span>Confirmadas: <b>${stats.confirmed}</b></span><span>Editadas: <b>${stats.edited}</b></span><span>Rechazadas: <b>${stats.rejected}</b></span><span>Aceptación: <b>${stats.acceptanceRate === null ? "—" : `${stats.acceptanceRate}%`}</b></span><span>Precisión primera sugerencia: <b>${stats.firstSuggestionAccuracy === null ? "—" : `${stats.firstSuggestionAccuracy}%`}</b></span><span>Reutilizaciones: <b>${stats.reuseTotal}</b></span></div>${rg.confirmedRules.length ? `<div class="journal-rule-confirmed"><h3>${journalState.profileId ? "Reglas confirmadas para este perfil fiscal" : "Reglas confirmadas en esta sesión"}</h3>${rg.confirmedRules.map((rule) => `<article class="journal-rule-confirmed-card"><b>${escapeHtml(rule.patternLabel)}</b><span>${escapeHtml(rule.debitAccountId)} → ${escapeHtml(rule.creditAccountId)} · reutilizada ${rule.reuseCount} vez/veces · ${escapeHtml(rule.companySide === "issuer" ? "emisor" : "receptor")}</span></article>`).join("")}</div>` : `<p class="journal-inline-note">Aún no hay reglas confirmadas ${journalState.profileId ? "para este perfil fiscal" : "en esta sesión"}.</p>`}<p class="journal-detail-disclaimer">${journalState.profileId ? "No valida ante el SAT, no emite dictámenes. Las reglas confirmadas se guardan en tu cuenta para este perfil fiscal. El motor es local y por reglas, sin modelo." : "No valida ante el SAT, no emite dictámenes y todo queda solo en esta sesión. El motor es local y por reglas, sin modelo."}</p></section>`;
}

// Fase 2 · Primera pestaña: la pestaña Fuentes contiene solo la
// evidencia de esta revisión: el bloque de selección de fuentes (con su
// contador y sus dos salidas: Analizador CFDI y Conciliación) y el modo
// de generación junto a las fuentes que alimenta. Fuera de esta pestaña
// ya no aparece ningún control de fuentes. Fase 3 · Revisar y aprobar
// muestra renderDraftsTab() sin la configuración del motor y
// Configuración muestra renderConfigTab() con los 4 acordeones.
// Fase 2 · Avisos de error y nota: se muestran en las tres pestañas
// principales (antes vivían en renderDraftsTab, que las tres
// renderizaban). Así, p. ej., la confirmación de «Limpiar selección»
// se ve en Fuentes, donde ocurre la acción.
function renderJournalNotices() {
  return `${journalState.error ? `<p class="journal-inline-error" role="alert">${escapeHtml(journalState.error)}</p>` : ""}${journalState.notice ? `<p class="journal-inline-note" role="status">${escapeHtml(journalState.notice)}</p>` : ""}`;
}

function renderSourcesTab() {
  const modeSelector = `<label class="journal-field journal-generation-mode"><span>Modo de generación</span><select data-journal-generation-mode><option value="lifecycle" ${journalState.generationMode === "lifecycle" ? "selected" : ""}>Ciclo CFDI · PUE, PPD y complementos</option><option value="manual" ${journalState.generationMode === "manual" ? "selected" : ""}>Plantillas manuales de revisión</option></select></label>`;
  return `${renderJournalNotices()}${renderSourceSelector()}${modeSelector}`;
}

// Fase 3 · Acordeones abiertos de Configuración: lo elegido por el
// usuario, o el primer incompleto si aún no eligió (null).
function openConfigCategories() {
  return journalState.configOpenCategories ?? defaultConfigOpenCategories(journalState.lifecycleAccounts);
}

// Fase 3 · La pestaña Configuración es la única que muestra la
// configuración del motor (19 cuentas en 4 acordeones) o el selector
// de regla en modo manual. Revisar y aprobar ya no la muestra.
function renderConfigTab() {
  return `${renderJournalNotices()}${journalState.generationMode === "lifecycle" ? renderLifecycleConfiguration(journalState, openConfigCategories()) : renderRuleSelector()}`;
}

// Fase 3 · Alterna un acordeón de Configuración. Función pura para
// tests: si ya estaba abierto se cierra; si no, se abre (en viewport
// angosto cierra los demás, en escritorio se permite más de uno).
export function toggleConfigCategoryOpen(open, id, singleOpen) {
  const current = Array.isArray(open) ? open : [];
  if (current.includes(id)) return current.filter((entry) => entry !== id);
  return singleOpen ? [id] : [...current, id];
}

// Fase 5 · Revisar y aprobar ya NO muestra el generador de reglas:
// el bloque «Genera reglas cuando tú lo pides» vive solo en la
// pestaña Reglas (renderRulesTab). Borradores, configuración y
// exportaciones siguen intactos.
function renderDraftsTab() {
  const notices = renderJournalNotices();
  const postedCount = postedJournalDrafts(journalState.drafts).length;
  return `${notices}${renderMissingAccountsNotice()}<section class="journal-review-stage" aria-labelledby="journal-review-title"><div class="journal-section-heading"><div><p class="eyebrow">03 · BORRADORES LOCALES</p><h2 id="journal-review-title">Revisa antes de aprobar</h2></div><div class="journal-review-actions"><button type="button" class="button button-primary" data-journal-generate ${journalState.selectedSourceIds.length ? "" : "disabled"}>${journalState.generationMode === "lifecycle" ? "Generar pólizas del ciclo CFDI" : "Generar borrador"}</button><button type="button" class="button button-quiet" data-journal-export-posted-xlsx ${postedCount ? "" : "disabled"}>Exportar contabilizadas (XLSX)</button><button type="button" class="button button-quiet" data-journal-export-posted-csv ${postedCount ? "" : "disabled"}>Exportar contabilizadas (CSV)</button></div></div><p class="journal-inline-note">${postedCount ? `${postedCount} póliza(s) contabilizada(s), cada una con su asiento en Libro diario, lista(s) para exportar.` : "Aún no hay pólizas contabilizadas: aprueba un borrador y pulsa «Contabilizar» para crear su asiento en Libro diario."}</p>${renderPaymentSuggestions()}<div class="journal-review-layout"><div>${renderDraftList()}</div><div>${renderDraftDetail()}</div></div></section>`;
}

// Fase 4 · Aviso con enlace cuando faltan cuentas del ciclo CFDI:
// una línea por categoría incompleta («Faltan n cuentas en
// [categoría]») con botón «Ir a Configuración» que abre esa
// categoría. Aviso, nunca bloqueo silencioso: Generar sigue
// disponible. En modo manual las 19 cuentas no aplican (ahí manda el
// selector de regla) y no se muestra nada; tampoco cuando todo está
// completo.
export function renderMissingAccountsNotice() {
  if (journalState.generationMode !== "lifecycle") return "";
  const missing = missingLifecycleAccountsByCategory(journalState.lifecycleAccounts);
  if (!missing.length) return "";
  const lines = missing.map((entry) => {
    const text = entry.missing === 1
      ? `Falta 1 cuenta en ${entry.title}`
      : `Faltan ${entry.missing} cuentas en ${entry.title}`;
    return `<p><span>${escapeHtml(text)}</span> <button type="button" class="button button-quiet" data-journal-goto-config-category="${escapeHtml(entry.id)}">Ir a Configuración</button></p>`;
  }).join("");
  return `<div class="journal-missing-accounts" role="status">${lines}</div>`;
}

function renderMonthCloseTab() {
  const period = journalState.period;
  const close = buildMonthClose({
    sources: journalState.sources,
    drafts: journalState.drafts,
    period,
    creditNoteApplications: journalState.creditNoteApplications,
  });
  const totals = buildJournalTotals({
    drafts: journalState.drafts,
    sources: journalState.sources,
    period,
    catalog: journalState.catalog,
  });
  const jumpButton = (item) => {
    if (item.action.type === "section") return `<button type="button" class="button button-quiet" data-section="${escapeHtml(item.action.section)}">${escapeHtml(item.action.label)}</button>`;
    if (item.action.type === "tab") return `<button type="button" class="button button-quiet" data-journal-tab="${escapeHtml(item.action.tab)}">${escapeHtml(item.action.label)}</button>`;
    return `<button type="button" class="button button-quiet" data-journal-goto-draft="${escapeHtml(item.action.draftId)}">${escapeHtml(item.action.label)}</button>`;
  };
  const itemLine = (item) => `<li><div><b>${escapeHtml(item.title)}</b><small>${item.amount ? `${escapeHtml(formatMinor(item.amount, item.amount.currency))} · ` : ""}${escapeHtml(item.date || item.detail || "")}${item.uuid ? ` · CFDI ${escapeHtml(item.uuid)}` : ""}</small></div>${jumpButton(item)}</li>`;
  return `<section class="journal-close-stage" aria-labelledby="journal-close-title"><div class="journal-section-heading"><div><p class="eyebrow">06 · CIERRE DEL MES</p><h2 id="journal-close-title">Cierre del mes</h2><p>Lo pendiente del periodo y los totales con su origen. Nada se contabiliza desde aquí: cada ítem te lleva a su herramienta para resolverlo.</p></div></div>
  <div class="journal-form-grid"><label class="journal-field"><span>Periodo del cierre</span><input type="month" data-journal-period value="${escapeHtml(period)}"/></label></div>
  ${!period ? `<p class="journal-inline-note">Elige el mes para ver su cierre: pendientes y totales de ese periodo.</p>` : `
  <h3>Totales del periodo ${escapeHtml(period)}</h3>
  ${totals.countedDraftCount ? `
  <div class="journal-totals-block">
    <h4>Por moneda · Debe = Haber en centavos</h4>
    ${totals.currencies.map((entry) => `<p class="journal-close-balance ${entry.balanced ? "is-balanced" : "is-unbalanced"}">Cargos ${escapeHtml(formatMinor({ minor: entry.debitMinor, scale: 2 }, entry.currency))} · Abonos ${escapeHtml(formatMinor({ minor: entry.creditMinor, scale: 2 }, entry.currency))} · Diferencia ${escapeHtml(formatMinor({ minor: entry.differenceMinor, scale: 2 }, entry.currency))} · ${escapeHtml(entry.currency)} · ${entry.balanced ? "Cuadra" : "No cuadra"} · ${escapeHtml(entry.origin)}</p>`).join("")}
    ${totals.multiCurrency ? `<p class="journal-inline-note">Hay más de una moneda: los totales no se suman entre sí; cada moneda cuadra por separado.</p>` : ""}
    <h4>Por cuenta</h4>
    <table class="journal-lines"><thead><tr><th>Cuenta</th><th>Cargos</th><th>Abonos</th><th>Origen</th></tr></thead><tbody>${totals.accounts.map((entry) => `<tr><td>${escapeHtml(entry.accountLabel)}</td><td>${escapeHtml(formatMinor({ minor: entry.debitMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(formatMinor({ minor: entry.creditMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(entry.origin)}</td></tr>`).join("")}</tbody></table>
    ${totals.vat.length ? `<h4>IVA por tasa</h4><table class="journal-lines"><thead><tr><th>Tasa</th><th>Base</th><th>IVA</th><th>Origen</th></tr></thead><tbody>${totals.vat.map((entry) => `<tr><td>${escapeHtml(entry.rateLabel)}</td><td>${escapeHtml(formatMinor({ minor: entry.baseMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(formatMinor({ minor: entry.vatMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(entry.origin)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${totals.retentions.length ? `<h4>Retenciones</h4><table class="journal-lines"><thead><tr><th>Impuesto</th><th>Base</th><th>Retenido</th><th>Origen</th></tr></thead><tbody>${totals.retentions.map((entry) => `<tr><td>${escapeHtml(entry.tax)}</td><td>${escapeHtml(formatMinor({ minor: entry.baseMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(formatMinor({ minor: entry.amountMinor, scale: 2 }, entry.currency))}</td><td>${escapeHtml(entry.origin)}</td></tr>`).join("")}</tbody></table>` : ""}
  </div>` : `<p class="journal-inline-note">Aún no hay pólizas aprobadas ni contabilizadas en este periodo: los totales aparecen cuando apruebes la primera.</p>`}
  <h3>Pendientes · ${close.pendingCount}</h3>
  ${close.pendingCount ? close.groups.filter((group) => group.items.length).map((group) => `<div class="journal-close-group"><h4>${escapeHtml(group.title)} · ${group.items.length}</h4><ul class="journal-payment-suggestion-list">${group.items.map(itemLine).join("")}</ul></div>`).join("") : `<p class="journal-inline-note">Nada pendiente en este periodo: todas las facturas tienen póliza, no hay PPD sin complemento ni notas sin aplicar, y no quedan borradores sin aprobar ni pólizas sin contabilizar.</p>`}
  `}</section>`;
}

function auditDecisionState() {
  return {
    ...journalState.auditDecisions,
    ...Object.fromEntries(Object.entries(journalState.creditNoteApplications).map(([sourceId, decision]) => [`credit:${sourceId}`, decision])),
  };
}

function buildAuditView(kind = "global") {
  const available = selectedSources().filter((source) => source.cfdi);
  const filters = kind === "partial" ? journalState.auditFilters : DEFAULT_AUDIT_FILTERS;
  const scoped = kind === "partial" ? filterAuditSources(available, filters, journalState.businessRfc) : available;
  return {
    sources: scoped,
    audit: buildCfdiAudit({ sources: journalState.sources, scopeSourceIds: scoped.map((source) => source.sourceId), availableSourceIds: available.map((source) => source.sourceId), businessRfc: journalState.businessRfc, period: journalState.period, drafts: journalState.drafts, decisions: auditDecisionState() }),
  };
}

/**
 * Señal para el Monitor fiscal: hallazgos abiertos de la auditoría de
 * Pólizas. Sin fuentes cargadas devuelve null (la fuente no aporta nada).
 */
export function collectJournalMonitorSignals() {
  const { audit } = buildAuditView("global");
  if (!audit || audit.status === "empty") return null;
  const openFindings = (audit.findings ?? []).filter((finding) => (finding.status ?? "open") === "open");
  return {
    findings: openFindings.map((finding) => ({
      code: finding.code,
      severity: finding.severity,
      message: finding.message,
      recommendedAction: finding.recommendedAction ?? null,
    })),
    openCount: audit.summary?.openCount ?? openFindings.length,
  };
}

function auditSeverityLabel(severity) {
  return ({ blocking: "Bloqueo", high: "Alto", review: "Revisión", info: "Información" })[severity] || "Revisión";
}

function auditStatusLabel(status) {
  return ({ open: "Abierto", acknowledged: "Reconocido", not_applicable: "No aplicable", excluded: "Excluido", out_of_scope: "Fuera de alcance" })[status] || "Abierto";
}

function renderAuditFindingRows(audit, filters = DEFAULT_AUDIT_FILTERS) {
  const findings = filterAuditFindings(audit.findings, filters);
  if (!findings.length) return `<div class="journal-audit-empty"><b>No hay hallazgos para este alcance y filtros.</b><p>${audit.scope.sourceCount ? "Esto no equivale a validación SAT ni a una conclusión de cumplimiento." : "Selecciona fuentes y confirma el contexto para iniciar una revisión."}</p></div>`;
  return `<div class="journal-audit-findings" aria-label="Hallazgos de auditoría">${findings.map((entry) => `<article class="journal-audit-finding is-${escapeHtml(entry.severity)} ${entry.findingId === journalState.auditActiveFindingId ? "is-active" : ""}"><div><span class="journal-audit-severity">${escapeHtml(auditSeverityLabel(entry.severity))}</span><span class="journal-audit-code">${escapeHtml(entry.code)}</span><span class="journal-audit-status">${escapeHtml(auditStatusLabel(entry.status))}</span></div><b>${escapeHtml(entry.message)}</b><p>${escapeHtml(entry.source.label)} · ${escapeHtml(entry.source.date || "fecha pendiente")} · ${escapeHtml(entry.source.currency || "moneda pendiente")}</p><button type="button" class="button button-quiet" data-journal-finding="${escapeHtml(entry.findingId)}">Ver evidencia</button></article>`).join("")}</div>`;
}

function renderFindingDetail(audit) {
  const finding = audit.findings.find((entry) => entry.findingId === journalState.auditActiveFindingId);
  if (!finding) return `<div class="journal-audit-detail-empty"><b>Selecciona un hallazgo para ver la evidencia.</b><p>Reconocer una advertencia no modifica el XML ni concluye su estado fiscal.</p></div>`;
  const selectedStatus = journalState.auditDecisions[finding.findingId]?.status || finding.status || "open";
  const selectedNote = journalState.auditDecisions[finding.findingId]?.note || finding.decisionNote || "";
  const related = finding.related?.length ? `<ul>${finding.related.map((entry) => `<li>${escapeHtml(entry.label)} · ${escapeHtml(entry.uuid || "UUID pendiente")}</li>`).join("")}</ul>` : `<p>Sin documento relacionado visible en este alcance.</p>`;
  return `<article class="journal-finding-detail" aria-labelledby="journal-finding-detail-title"><div class="journal-detail-heading"><div><p class="eyebrow">EVIDENCIA LOCAL · ${escapeHtml(finding.code)}</p><h3 id="journal-finding-detail-title">${escapeHtml(finding.message)}</h3><p><span class="journal-status is-${escapeHtml(finding.severity)}">${escapeHtml(auditSeverityLabel(finding.severity))}</span> · ${escapeHtml(auditStatusLabel(finding.status))}</p></div></div><dl class="journal-finding-evidence"><div><dt>Documento</dt><dd>${escapeHtml(finding.source.label)} · ${escapeHtml(finding.source.uuid || "UUID pendiente")}</dd></div><div><dt>Observado</dt><dd>${escapeHtml(finding.observed || "No disponible")}</dd></div><div><dt>Esperado</dt><dd>${escapeHtml(finding.expected || "Revisión humana")}</dd></div><div><dt>Origen</dt><dd>${escapeHtml(finding.evidenceRefs?.map((entry) => `${entry.origin}${entry.reference ? ` · ${entry.reference}` : ""}`).join(" | ") || "Fuente local")}</dd></div></dl><div class="journal-finding-related"><b>Documentos y ocurrencias relacionadas</b>${related}</div><p class="journal-finding-action"><b>Acción sugerida:</b> ${escapeHtml(finding.recommendedAction)}</p><form class="journal-finding-decision" data-audit-decision-form data-finding-id="${escapeHtml(finding.findingId)}" data-source-id="${escapeHtml(finding.source.sourceId)}"><label class="journal-field"><span>Decisión humana local</span><select name="status"><option value="acknowledged" ${selectedStatus === "acknowledged" ? "selected" : ""}>Reconocer advertencia</option><option value="not_applicable" ${selectedStatus === "not_applicable" ? "selected" : ""}>Marcar no aplicable</option><option value="excluded" ${selectedStatus === "excluded" ? "selected" : ""}>Excluir de esta preparación</option></select></label><label class="journal-field"><span>Motivo de la decisión</span><textarea name="note" maxlength="500" required placeholder="Explica la revisión local antes de guardar…">${escapeHtml(selectedNote)}</textarea></label><button type="submit" class="button button-primary">Guardar decisión local</button></form><p class="journal-detail-disclaimer">Una decisión local no corrige la fuente, no consulta al SAT y no aprueba una póliza bloqueada.</p></article>`;
}

function renderAuditSummary(audit) {
  const severity = audit.summary.bySeverity || {};
  const coverage = audit.summary.coverage || {};
  return `<div class="journal-audit-summary"><article><span>Fuentes</span><b>${audit.scope.sourceCount}</b><small>${audit.scope.documentCount} documentos · ${audit.scope.paymentCount} pagos</small></article><article class="is-blocking"><span>Bloqueos</span><b>${severity.blocking || 0}</b><small>Hallazgos abiertos</small></article><article class="is-review"><span>Revisiones</span><b>${(severity.high || 0) + (severity.review || 0)}</b><small>${audit.summary.outOfScopeCount || 0} fuera de alcance</small></article><article><span>Cobertura local</span><b>${coverage.recognized + coverage.liquidated + coverage.adjusted}</b><small>${coverage.invoices || 0} I · ${coverage.ppdInvoices || 0} PPD · ${coverage.adjustments || 0} E</small></article></div>`;
}

function renderGlobalAuditTab() {
  const { audit } = buildAuditView("global");
  const isEmpty = audit.status === "empty";
  return `<section class="journal-audit-stage" aria-labelledby="journal-global-audit-title"><div class="journal-section-heading"><div><p class="eyebrow">04 · AUDITORÍA GLOBAL · LOCAL</p><h2 id="journal-global-audit-title">Revisión de ciclo CFDI</h2><p>Alcance: ${escapeHtml(`${audit.scope.sourceCount} fuentes · ${audit.scope.documentCount} documentos · ${audit.scope.paymentCount} pagos · ${audit.scope.adjustmentCount} ajustes`)}.</p></div><div class="journal-audit-actions"><button type="button" class="button button-quiet" data-audit-refresh>Reconstruir auditoría</button><button type="button" class="button button-primary" data-audit-export ${isEmpty || journalState.auditExportBusy ? "disabled" : ""}>${journalState.auditExportBusy ? "Preparando reporte…" : "Descargar reporte de revisión"}</button></div></div><p class="journal-audit-policy">Política: ${escapeHtml(audit.policy.label)} · ${escapeHtml(audit.policy.version)}. ${escapeHtml(audit.policy.disclaimer)}</p>${journalState.auditExportNotice ? `<p class="journal-inline-${journalState.auditExportError ? "error" : "note"}" role="status">${escapeHtml(journalState.auditExportNotice)}</p>` : ""}${isEmpty ? `<div class="journal-audit-empty"><b>No hay fuentes seleccionadas.</b><p>Selecciona CFDI en Borradores, confirma RFC y periodo; una auditoría vacía nunca se presenta como «0 incidencias».</p><div class="island-empty-actions"><button type="button" class="button button-primary" data-journal-tab="sources">Ir a Fuentes <span aria-hidden="true">→</span></button></div></div>` : `${renderAuditSummary(audit)}<div class="journal-audit-layout"><div>${renderAuditFindingRows(audit)}</div><div>${renderFindingDetail(audit)}</div></div>`}</section>`;
}

function renderPartialAuditTab() {
  const filters = journalState.auditFilters;
  const { audit, sources } = buildAuditView("partial");
  return `<section class="journal-audit-stage" aria-labelledby="journal-partial-audit-title"><div class="journal-section-heading"><div><p class="eyebrow">05 · AUDITORÍA PARCIAL · LOCAL</p><h2 id="journal-partial-audit-title">Filtra sin alterar la auditoría global</h2><p>Alcance parcial: ${escapeHtml(describeAuditScope(sources, filters))}.</p></div><button type="button" class="button button-quiet" data-audit-reset>Restablecer filtros</button></div><form class="journal-audit-filter-form" data-audit-filter-form><div class="journal-form-grid"><label class="journal-field"><span>Periodo</span><input type="month" name="period" value="${escapeHtml(filters.period)}"/></label><label class="journal-field"><span>Papel</span><select name="role"><option value="all">Todos</option><option value="issuer" ${filters.role === "issuer" ? "selected" : ""}>Empresa emisora</option><option value="receiver" ${filters.role === "receiver" ? "selected" : ""}>Empresa receptora</option></select></label><label class="journal-field"><span>Tipo CFDI</span><select name="type"><option value="all">Todos</option>${["I", "E", "P"].map((type) => `<option value="${type}" ${filters.type === type ? "selected" : ""}>${type}</option>`).join("")}</select></label><label class="journal-field"><span>Método</span><select name="method"><option value="all">Todos</option><option value="PUE" ${filters.method === "PUE" ? "selected" : ""}>PUE</option><option value="PPD" ${filters.method === "PPD" ? "selected" : ""}>PPD</option></select></label><label class="journal-field"><span>Moneda</span><select name="currency"><option value="all">Todas</option><option value="MXN" ${filters.currency === "MXN" ? "selected" : ""}>MXN</option></select></label><label class="journal-field"><span>Tercero / RFC</span><input name="party" maxlength="13" value="${escapeHtml(filters.party)}" placeholder="RFC exacto"/></label><label class="journal-field"><span>Relación</span><select name="relation"><option value="all">Todas</option><option value="with_payment" ${filters.relation === "with_payment" ? "selected" : ""}>Con complemento</option><option value="ppd_without_payment" ${filters.relation === "ppd_without_payment" ? "selected" : ""}>PPD sin complemento local</option><option value="credit_note" ${filters.relation === "credit_note" ? "selected" : ""}>Notas de crédito</option><option value="payment" ${filters.relation === "payment" ? "selected" : ""}>Complementos de pago</option></select></label><label class="journal-field"><span>Severidad</span><select name="severity"><option value="all">Todas</option>${["blocking", "high", "review", "info"].map((severity) => `<option value="${severity}" ${filters.severity === severity ? "selected" : ""}>${auditSeverityLabel(severity)}</option>`).join("")}</select></label><label class="journal-field"><span>Estado</span><select name="status"><option value="all">Todos</option>${["open", "acknowledged", "not_applicable", "excluded", "out_of_scope"].map((status) => `<option value="${status}" ${filters.status === status ? "selected" : ""}>${auditStatusLabel(status)}</option>`).join("")}</select></label></div><button type="submit" class="button button-primary">Aplicar filtros</button></form>${audit.status === "empty" ? `<div class="journal-audit-empty"><b>No hay fuentes seleccionadas dentro de este filtro.</b><p>El resultado parcial no cambia el resultado global ni los borradores existentes.</p><div class="island-empty-actions"><button type="button" class="button button-primary" data-journal-tab="sources">Ir a Fuentes <span aria-hidden="true">→</span></button></div></div>` : `${renderAuditSummary(audit)}<div class="journal-audit-layout"><div>${renderAuditFindingRows(audit, filters)}</div><div>${renderFindingDetail(audit)}</div></div>`}</section>`;
}

function renderCreditNotesTab() {
  const notes = journalState.sources.filter((source) => source.cfdi?.tipo === "E");
  const selectedCount = notes.filter((source) => journalState.selectedSourceIds.includes(source.sourceId)).length;
  return `<section class="journal-adjustment-stage" aria-labelledby="journal-adjustment-title"><div class="journal-section-heading"><div><p class="eyebrow">03B · AJUSTES · CFDI E</p><h2 id="journal-adjustment-title">Notas de crédito con aplicación humana</h2><p>Una nota de crédito es un ajuste; nunca se convierte automáticamente en efectivo, transferencia, condonación ni complemento de pago.</p></div><button type="button" class="button button-primary" data-journal-generate-adjustments ${selectedCount ? "" : "disabled"}>Generar ajustes seleccionados</button></div>${notes.length ? `<div class="journal-credit-notes">${notes.map((source) => { const item = source.cfdi; const selected = journalState.selectedSourceIds.includes(source.sourceId); const decision = journalState.creditNoteApplications[source.sourceId] || {}; const relations = (item.cfdiRelations || []).flatMap((relation) => relation.uuids || []); return `<article class="journal-credit-note ${selected ? "is-selected" : ""}"><div class="journal-credit-note-head"><div><span>CFDI E · ${escapeHtml(item.tipoRelacion || "relación pendiente")}</span><h3>${escapeHtml(source.label)}</h3><p>${escapeHtml(item.rawAmounts?.total || "importe pendiente")} ${escapeHtml(item.moneda || "")} · Relaciona: ${escapeHtml(relations.join(", ") || "sin UUID relacionado")}</p></div><span class="journal-status ${selected ? "is-review" : "is-draft"}">${selected ? "Seleccionada" : "Fuera de preparación"}</span></div>${selected ? `<form data-credit-note-form data-source-id="${escapeHtml(source.sourceId)}"><div class="journal-form-grid"><label class="journal-field"><span>Tipo de ajuste</span><input value="Nota de crédito · relación ${escapeHtml(item.tipoRelacion || "pendiente")}" disabled/></label><label class="journal-field"><span>Aplicación obligatoria</span><select name="application"><option value="">Selecciona una aplicación</option><option value="reduce_balance" ${decision.application === "reduce_balance" ? "selected" : ""}>Reducir saldo de cliente/proveedor</option><option value="refund" ${decision.application === "refund" ? "selected" : ""}>Devolución confirmada localmente</option><option value="compensation" ${decision.application === "compensation" ? "selected" : ""}>Compensación confirmada localmente</option></select></label></div><label class="journal-field"><span>Nota de revisión local</span><textarea name="note" maxlength="500" placeholder="Describe la evidencia; no se envía ni modifica el CFDI…">${escapeHtml(decision.note || "")}</textarea></label><button type="submit" class="button button-primary">Guardar decisión local</button></form>` : `<p class="journal-inline-note">Selecciona esta nota y su CFDI relacionado en Borradores antes de definir la aplicación. Si la relación está fuera de la selección, la auditoría lo mostrará como fuera de alcance.</p>`}</article>`; }).join("")}</div>` : `<div class="journal-audit-empty"><b>No hay CFDI E disponibles en esta sesión.</b><p>Las notas de crédito aparecerán aquí al analizar XML locales de tipo E.</p></div>`}<p class="journal-detail-disclaimer">La decisión se guarda en tu cuenta. Si el saldo no es determinable, el motor mantiene el ajuste en revisión y no lo contabiliza.</p></section>`;
}

function renderCatalogTab() {
  const catalogErrors = validateCatalog(journalState.catalog);
  return `<section class="journal-config-stage" aria-labelledby="journal-catalog-title"><div class="journal-section-heading"><div><p class="eyebrow">CATÁLOGO LOCAL · EMPRESA</p><h2 id="journal-catalog-title">Cuentas de esta sesión</h2><p>Los códigos son internos y ficticios; no representan el catálogo oficial del SAT.</p></div><span class="journal-count-pill">v${journalState.catalog.version} · ${journalState.catalog.accounts.length} cuentas</span></div>${catalogErrors.length ? `<div class="journal-validation journal-validation--error" role="alert"><b>Catálogo con errores</b><ul>${catalogErrors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : ""}<div class="journal-account-table"><table><thead><tr><th>Código</th><th>Nombre</th><th>Naturaleza</th><th>Moneda</th><th>Recibe partidas</th><th>Estado</th></tr></thead><tbody>${journalState.catalog.accounts.map((account) => `<tr><td><b>${escapeHtml(account.codeText)}</b></td><td>${escapeHtml(account.name)}</td><td>${escapeHtml(account.nature)}</td><td>${escapeHtml(account.currencyCode || "Sin definir")}</td><td>${account.imputable ? "Sí" : "No"}</td><td><button type="button" class="journal-account-toggle ${account.active ? "is-active" : ""}" data-journal-account-toggle="${escapeHtml(account.accountId)}">${account.active ? "Activa" : "Inactiva"}</button></td></tr>`).join("")}</tbody></table></div><form class="journal-account-form" data-journal-account-form><h3>Agregar cuenta local</h3><div class="journal-form-grid"><label class="journal-field"><span>Código</span><input name="codeText" maxlength="40" required placeholder="601-SERVICIOS"/></label><label class="journal-field"><span>Nombre</span><input name="name" maxlength="120" required placeholder="Servicios"/></label><label class="journal-field"><span>Naturaleza</span><select name="nature"><option value="deudora">Deudora</option><option value="acreedora">Acreedora</option></select></label><label class="journal-field"><span>Moneda</span><input name="currencyCode" maxlength="3" value="MXN" pattern="[A-Za-z]{3}" required/></label></div><button type="submit" class="button button-primary">Agregar a esta sesión</button>${journalState.catalogError ? `<p class="journal-inline-error" role="alert">${escapeHtml(journalState.catalogError)}</p>` : ""}</form></section>`;
}

// Fase 5 · La pestaña Reglas es el ÚNICO lugar del generador de
// reglas («Genera reglas cuando tú lo pides», con su botón Generar
// regla y sus contadores: propuestas, confirmadas, editadas,
// rechazadas, aceptación y reutilizaciones), seguido de las plantillas
// editables que ya vivían aquí. La regla de oro no cambia: una regla
// se genera solo a petición, nunca al cargar un análisis, y nada se
// contabiliza solo. El conteo de reglas confirmadas de la barra
// resumen es el mismo que muestra esta pestaña.
function renderRulesTab() {
  return `${renderRuleGeneratorSection()}<section class="journal-config-stage" aria-labelledby="journal-rules-title"><div class="journal-section-heading"><div><p class="eyebrow">REGLAS DECLARATIVAS · SIN CÓDIGO</p><h2 id="journal-rules-title">Plantillas editables</h2><p>Editar una cuenta afecta nuevas generaciones; no reescribe un snapshot aprobado.</p></div><span class="journal-count-pill">${journalState.rules.length} reglas</span></div>${journalState.ruleError ? `<p class="journal-inline-error" role="alert">${escapeHtml(journalState.ruleError)}</p>` : ""}<div class="journal-rules-list">${journalState.rules.map((rule) => `<article class="journal-rule-card ${rule.enabled === false ? "is-disabled" : ""}"><div class="journal-rule-card-head"><div><b>${escapeHtml(rule.title)}</b><span>${escapeHtml(rule.description)}</span><small>Fuentes: ${rule.sourceKinds.map(sourceKindLabel).join(" + ")} · v${rule.version}</small></div><label class="journal-rule-enabled"><input type="checkbox" data-journal-rule-enabled="${escapeHtml(rule.ruleId)}" ${rule.enabled === false ? "" : "checked"}/> Activa</label></div><div class="journal-rule-lines">${rule.lines.map((line, index) => `<label class="journal-field"><span>${line.side === "debit" ? "Cargo" : "Abono"} · línea ${index + 1}</span><select data-journal-rule-account data-rule-id="${escapeHtml(rule.ruleId)}" data-line-index="${index}">${accountOptions(line.accountId)}</select></label>`).join("")}</div></article>`).join("")}</div></section>`;
}

function renderAssistantPanel() {
  const assistant = journalState.assistant;
  return `<section class="journal-assistant ${assistant.open ? "is-open" : ""}" aria-label="Nora dentro de Pólizas sugeridas"><button type="button" class="journal-assistant-toggle" data-journal-assistant-toggle aria-expanded="${assistant.open}" aria-controls="journal-assistant-body"><span class="journal-assistant-avatar" aria-hidden="true">N</span><span><b>Nora · Asistente</b><small>Ayuda contextual · no comparte tus fuentes al abrir</small></span><span aria-hidden="true">${assistant.open ? "−" : "+"}</span></button>${assistant.open ? `<div id="journal-assistant-body" class="journal-assistant-body"><div class="journal-assistant-privacy">Puedes preguntar sobre reglas, cuentas o descuadres. Esta ayuda no recibe CFDI, movimientos, catálogo ni borradores automáticamente.</div><div class="journal-assistant-messages" aria-live="polite">${assistant.messages.slice(-8).map((message, index, list) => `<p class="journal-assistant-message ${message.role === "user" ? "is-user" : ""}"><b>${message.role === "user" ? "Tú" : "Nora"}</b><span ${assistant.pending && index === list.length - 1 && message.role === "assistant" ? "data-journal-assistant-stream" : ""}>${escapeHtml(message.text)}</span></p>`).join("")}</div>${assistant.error ? `<p class="journal-inline-error" role="alert">${escapeHtml(assistant.error)}</p>` : ""}<form data-journal-assistant-form><label class="journal-assistant-input"><span class="sr-only">Pregunta a Nora</span><textarea name="message" maxlength="2000" rows="2" placeholder="Escribe una duda sin pegar datos identificables…" ${assistant.pending ? "disabled" : ""}>${escapeHtml(assistant.draft)}</textarea></label><div class="journal-assistant-actions"><button type="submit" class="button button-primary" ${assistant.pending ? "disabled" : ""}>${assistant.pending ? "Nora está respondiendo…" : "Enviar consulta"}</button>${assistant.pending ? `<button type="button" class="button button-quiet" data-journal-assistant-cancel>Detener</button>` : ""}</div></form><p class="journal-assistant-disclaimer">La respuesta orienta; no cambia reglas, partidas, estados ni aprobaciones. No hay adjuntos ni voz en este panel.</p></div>` : ""}</section>`;
}

// Fase 1 · La estructura: pestañas principales del flujo de pólizas y
// vistas secundarias que ya existían. Desde la Fase 2, Fuentes tiene su
// propio contenido (renderSourcesTab()). Desde la Fase 3, Configuración
// tiene el suyo (renderConfigTab(): motor en 4 acordeones o selector de
// regla) y Revisar y aprobar muestra solo borradores
// (renderDraftsTab()). El aviso de cuentas faltantes de la Fase 4 va en
// Revisar y aprobar. Desde la Fase 5, el generador de reglas vive solo
// en la pestaña Reglas (renderRulesTab()), junto a las plantillas
// editables; ninguna otra pestaña lo arrastra.
const MAIN_JOURNAL_TABS = [["sources", "1 · Fuentes"], ["review", "2 · Revisar y aprobar"], ["config", "3 · Configuración"]];
const SECONDARY_JOURNAL_TABS = [["rules", "Reglas"], ["adjustments", "Notas de crédito"], ["close", "Cierre del mes"], ["audit-global", "Auditoría global"], ["audit-partial", "Auditoría parcial"], ["catalog", "Catálogo"]];

// Fase 1 · Cuentas configuradas de 19: 13 roles + 6 formas de pago con
// valor no vacío en lifecycleAccounts. Se cuenta sobre los valores, no
// sobre el booleano lifecycleConfigured (que hoy nunca es true).
export function countConfiguredLifecycleAccounts(accounts = journalState.lifecycleAccounts) {
  const roles = Object.keys(JOURNAL_ACCOUNT_ROLES).filter((key) => accounts?.[key]);
  const banks = Object.keys(PAYMENT_FORM_LABELS).filter((code) => accounts?.paymentForms?.[code]);
  return roles.length + banks.length;
}

export function lifecycleAccountsTotal() {
  return Object.keys(JOURNAL_ACCOUNT_ROLES).length + Object.keys(PAYMENT_FORM_LABELS).length;
}

// Fase 1 · Pestaña principal por contexto, para el id heredado "drafts"
// (pestaña por defecto, perfil nuevo, handoffs, sesión guardada): el
// plan define los dos primeros casos; los dos últimos son la
// interpretación documentada (el plan no los define).
// 0 fuentes → Fuentes; hay borradores → Revisar y aprobar; hay fuentes
// pero ninguna seleccionada → Fuentes; fuentes seleccionadas sin
// borradores → Configuración.
export function defaultMainTab() {
  if (!journalState.sources.length) return "sources";
  if (journalState.drafts.length) return "review";
  if (!journalState.selectedSourceIds.length) return "sources";
  return "config";
}

// Fase 1 · Resuelve el id de pestaña en tiempo de render: "drafts" (o
// un id desconocido) se resuelve por contexto; los demás pasan tal cual.
export function resolveJournalTab(tab) {
  const known = [...MAIN_JOURNAL_TABS.map(([id]) => id), ...SECONDARY_JOURNAL_TABS.map(([id]) => id)];
  if (!tab || tab === "drafts" || !known.includes(tab)) return defaultMainTab();
  return tab;
}

// Fase 1 · Barra resumen fija: los 4 contadores se alimentan del estado
// que ya existe (sin un segundo estado) + el siguiente paso de la guía,
// única fuente de verdad. Puerta de salida en el estado de referencia:
// «Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0».
function renderJournalSummaryBar(nextStep) {
  return `<section class="journal-summary-bar" aria-label="Resumen de la sesión"><p class="journal-summary-counters"><span>Fuentes <b>${journalState.selectedSourceIds.length}</b></span><span aria-hidden="true"> · </span><span>Cuentas <b>${countConfiguredLifecycleAccounts()}/${lifecycleAccountsTotal()}</b></span><span aria-hidden="true"> · </span><span>Borradores <b>${journalState.drafts.length}</b></span><span aria-hidden="true"> · </span><span>Reglas <b>${journalState.ruleGenerator.confirmedRules.length}</b></span></p><p class="journal-summary-next"><b>Siguiente paso:</b> ${escapeHtml(nextStep)}</p></section>`;
}

export function renderJournalWorkspace({ analysis = null, bankRows = [], bankFileName = "" } = {}) {
  syncSources({ analysis: analysis || journalState.handoffAnalysis, bankRows: journalState.handoffBankRows.length ? journalState.handoffBankRows : bankRows, bankFileName: journalState.handoffBankRows.length ? "Selección bancaria local" : bankFileName });
  ensureRuleGeneratorLoaded();
  const sourceCount = journalState.sources.length;
  const draftCount = journalState.drafts.length;
  const hasSelection = journalState.selectedSourceIds.length > 0;
  const statusLabel = !sourceCount ? "Fuentes pendientes" : draftCount ? `${draftCount} borrador(es) · revisión` : hasSelection ? "Listo para generar propuesta" : "Fuentes disponibles · selección pendiente";
  const statusTone = draftCount ? "attention" : sourceCount && hasSelection ? "ready" : sourceCount ? "pending" : "info";
  // Fase 1 · el siguiente paso es la única fuente de verdad: lo usan la
  // guía y la barra resumen, para que nunca difieran.
  const nextStep = !sourceCount ? "Carga o comparte CFDI desde el Analizador, o agrega movimientos desde Conciliación; después selecciona las fuentes." : !draftCount ? "Confirma periodo, papel de la empresa y regla; selecciona las fuentes para generar una propuesta." : "Abre cada borrador, verifica evidencia, saldos y advertencias; aprueba localmente solo si corresponde.";
  const guidance = renderToolGuidance({
    state: statusLabel,
    nextStep,
    pending: !sourceCount ? ["Añadir una fuente local de CFDI o movimiento bancario."] : !hasSelection && !draftCount ? ["Seleccionar al menos una fuente en Fuentes."] : draftCount ? [`Revisar ${draftCount} borrador(es); ninguno se contabiliza automáticamente.`] : [],
    boundary: "Las propuestas son borradores locales; la aprobación no contabiliza, no sustituye auditoría certificada ni asesoría profesional.",
    tone: statusTone,
  });
  const header = renderToolHeader({ id: "accounting-journal", eyebrow: "CONTAIA HERRAMIENTAS · CONTABILIDAD Y AUDITORÍA LOCAL", title: "Pólizas contables sugeridas", description: "Reconstruye factura, pago y ajuste desde fuentes seleccionadas; la auditoría CFDI local muestra evidencia y pendientes. Revisa antes de aprobar; nada se contabiliza automáticamente.", statusLabel, statusKind: draftCount ? "attention" : sourceCount ? "ready" : "info", className: "journal-header", actions: [{ label: "Volver a Herramientas", section: "tools", arrow: false }] });
  // Fase 1 · el id heredado "drafts" se resuelve por contexto en tiempo
  // de render (resolveJournalTab). Fase 2 · Fuentes ya tiene su propio
  // contenido (renderSourcesTab()). Fase 3 · Configuración tiene el suyo
  // (renderConfigTab()); Revisar y aprobar muestra renderDraftsTab()
  // sin la configuración del motor. Fase 5 · el generador de reglas
  // vive solo en Reglas (renderRulesTab()).
  const resolvedTab = resolveJournalTab(journalState.activeTab);
  const tabs = [...MAIN_JOURNAL_TABS, ...SECONDARY_JOURNAL_TABS];
  const activeContent = resolvedTab === "sources" ? renderSourcesTab() : resolvedTab === "config" ? renderConfigTab() : resolvedTab === "catalog" ? renderCatalogTab() : resolvedTab === "rules" ? renderRulesTab() : resolvedTab === "adjustments" ? renderCreditNotesTab() : resolvedTab === "close" ? renderMonthCloseTab() : resolvedTab === "audit-global" ? renderGlobalAuditTab() : resolvedTab === "audit-partial" ? renderPartialAuditTab() : renderDraftsTab();
  // Punto 4: arriba siempre se ve en qué cliente/RFC y periodo se
  // trabaja. Con perfil fiscal, el nombre y el RFC vienen del perfil y
  // no se editan aquí; sin perfil, el trabajo es manual y local.
  const contextBar = journalState.profileId
    ? `<section class="journal-context-bar" aria-label="Contexto de la revisión"><div class="journal-context-profile"><span>Cliente</span><b>${escapeHtml(journalState.profileName || "Perfil fiscal")}</b><span>RFC ${escapeHtml(journalState.profileRfc || "pendiente")}</span><span>Periodo ${escapeHtml(journalState.period || "sin elegir")}</span></div><button type="button" class="button button-quiet" data-section="tools">Cambiar perfil</button></section>`
    : `<section class="journal-context-bar" aria-label="Contexto de la revisión"><label class="journal-field"><span>Empresa</span><input data-journal-company value="${escapeHtml(journalState.companyName)}" maxlength="160" placeholder="Empresa local"/></label><div class="journal-context-profile"><span>Sin perfil fiscal seleccionado</span><span>El trabajo se guarda solo en este dispositivo.</span></div><button type="button" class="button button-quiet" data-section="tools">Elegir perfil fiscal</button></section>`;
  return `<main id="contenido" class="content journal-page" data-journal-page tabindex="-1">${header}${guidance}<section class="journal-privacy-banner" aria-label="Privacidad de las pólizas"><span aria-hidden="true">◉</span><p><b>Trabajo guardado en tu cuenta.</b> CFDI, movimientos, catálogo, hallazgos y borradores no se envían a Nora al abrirla. La aprobación significa «aprobada localmente; no contabilizada».</p></section>${contextBar}${renderJournalSummaryBar(nextStep)}<nav class="journal-tabs" aria-label="Secciones de pólizas y auditoría">${tabs.map(([id, label]) => `<button type="button" class="${resolvedTab === id ? "is-active" : ""}" data-journal-tab="${id}" aria-current="${resolvedTab === id ? "page" : "false"}">${label}</button>`).join("")}</nav>${activeContent}${renderAssistantPanel()}<footer class="journal-disclaimer"><b>Alcance de esta entrega</b><p>Las plantillas y los reportes son locales y revisables. No constituyen determinación fiscal ni auditoría certificada, libro mayor, contabilidad electrónica ni asesoría profesional.</p></footer></main>`;
}

function updateDraft(draft, onUpdate) {
  const index = journalState.drafts.findIndex((item) => item.draftId === draft.draftId);
  if (index >= 0) journalState.drafts[index] = draft;
  onUpdate();
}

// Punto 1: origen de la póliza para el asiento de Libro diario: UUID de
// cada CFDI de origen, etiqueta para el concepto y fecha del documento.
function resolveDraftLedgerOrigin(draft) {
  const sourceUuids = [];
  const sourceLabels = [];
  let date = "";
  for (const sourceId of draft?.sourceRefs || []) {
    const source = journalState.sources.find((item) => item.sourceId === sourceId);
    if (!source) continue;
    const uuid = String(source.cfdi?.uuid || "").trim();
    if (uuid && !sourceUuids.includes(uuid)) sourceUuids.push(uuid);
    if (source.label && !sourceLabels.includes(source.label)) sourceLabels.push(source.label);
    if (!date && /^\d{4}-\d{2}-\d{2}$/.test(String(source.date || ""))) date = source.date;
  }
  return { sourceUuids, sourceLabels, date };
}

function generateDraft(onUpdate) {
  if (journalState.generationMode === "lifecycle") {
    const generated = generateLifecycleDrafts({ sources: journalState.sources,
      selectedSourceIds: journalState.selectedSourceIds, businessRfc: journalState.businessRfc,
      companyLocalId: journalState.companyLocalId, period: journalState.period,
      accounts: journalState.lifecycleAccounts, catalog: journalState.catalog,
      creditNoteApplications: journalState.creditNoteApplications });
    journalState.drafts = mergeLifecycleDrafts(journalState.drafts, generated);
    journalState.activeDraftId = generated[0]?.draftId || journalState.activeDraftId;
    journalState.error = generated.length ? "" : "Selecciona facturas o complementos CFDI; los movimientos bancarios no generan otro evento en este modo.";
    journalState.notice = generated.length ? "Propuestas del ciclo generadas en memoria. Repetir no duplica el evento ni reescribe aprobaciones. Los bancos seleccionados no se suman como ventas/pagos adicionales." : "";
    onUpdate();
    return;
  }
  const rule = ruleMap(journalState.rules).get(journalState.selectedRuleId);
  if (!rule) {
    journalState.error = "Selecciona una regla declarativa antes de generar.";
    onUpdate();
    return;
  }
  if (rule.enabled === false) {
    journalState.error = "La regla está desactivada en este catálogo local.";
    onUpdate();
    return;
  }
  const draft = generateJournalDraft({
    rule,
    selectedSources: selectedSources(),
    companyLocalId: journalState.companyLocalId,
    companySide: journalState.companySide,
    cashDirection: journalState.cashDirection,
    period: journalState.period,
    manualTemplate: true,
  });
  journalState.drafts.push(draft);
  journalState.activeDraftId = draft.draftId;
  journalState.error = "";
  journalState.notice = "Borrador creado en memoria. Todavía requiere revisión y aprobación expresa.";
  onUpdate();
}

async function downloadAuditReport(onUpdate) {
  const { audit } = buildAuditView("global");
  if (!audit.scope.sourceCount) {
    journalState.auditExportError = true;
    journalState.auditExportNotice = "Selecciona fuentes antes de descargar un reporte de revisión.";
    onUpdate();
    return;
  }
  journalState.auditExportBusy = true;
  journalState.auditExportError = false;
  journalState.auditExportNotice = "Preparando el libro de revisión en este navegador…";
  onUpdate();
  try {
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildAuditReportSpec(audit);
    const bytes = buildAuditWorkbookDownload(xlsx, spec);
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = spec.fileName; link.hidden = true;
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    journalState.auditExportNotice = "Reporte XLSX descargado localmente. Incluye UUID, hallazgos y evidencia del alcance seleccionado.";
  } catch (error) {
    journalState.auditExportError = true;
    journalState.auditExportNotice = `No se pudo crear el reporte local: ${error instanceof Error ? error.message : "error desconocido"}`;
  } finally {
    journalState.auditExportBusy = false;
    onUpdate();
  }
}

function postedAccountLabel(accountId) {
  const account = accountMap(journalState.catalog).get(accountId);
  return account ? `${account.codeText} · ${account.name}` : accountId;
}

function downloadLocalTextFile({ content, type, fileName }) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = fileName; link.hidden = true;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Fase 5a: exporta solo las pólizas con la marca de contabilizado.
// XLSX con el patrón de audit-exporter.js; CSV con el patrón de
// diot/exporter.js. Nada sale del navegador.
async function downloadPostedJournalReport(onUpdate, format = "xlsx") {
  const posted = postedJournalDrafts(journalState.drafts);
  if (!posted.length) {
    journalState.notice = "No hay pólizas contabilizadas para exportar. Aprueba un borrador y pulsa «Contabilizar» primero.";
    onUpdate();
    return;
  }
  try {
    if (format === "csv") {
      const csv = buildPostedJournalCsv(journalState.drafts, { period: journalState.period, accountLabel: postedAccountLabel });
      downloadLocalTextFile({ content: csv.content, type: "text/csv;charset=utf-8", fileName: csv.fileName });
      journalState.notice = `CSV descargado localmente: ${csv.rowCount} póliza(s) contabilizada(s).`;
      onUpdate();
      return;
    }
    const xlsx = await import("/vendor/reconciliation-xlsx.js");
    const spec = buildPostedJournalWorkbookSpec(journalState.drafts, { period: journalState.period, accountLabel: postedAccountLabel });
    const bytes = buildAuditWorkbookDownload(xlsx, spec);
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = spec.fileName; link.hidden = true;
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    journalState.notice = `XLSX descargado localmente: ${posted.length} póliza(s) contabilizada(s).`;
  } catch (error) {
    journalState.error = `No se pudo crear la exportación local: ${error instanceof Error ? error.message : "error desconocido"}`;
  } finally {
    onUpdate();
  }
}

export function bindJournalWorkspace(app, { onUpdate = () => {}, onAssistantSend = () => {}, onAssistantCancel = () => {}, cleanupScope = null } = {}) {
  const addListener = (type, handler) => cleanupScope?.addEventListener ? cleanupScope.addEventListener(app, type, handler) : app.addEventListener(type, handler);
  const clearAssistantContext = () => {
    const previousId = journalState.assistant.requestId;
    journalState.assistant.abortController?.abort();
    journalState.assistant = { ...emptyState().assistant, requestId: previousId + 1 };
    app.querySelector?.("#journal-assistant-body")?.remove();
    app.querySelector?.("[data-journal-assistant-toggle]")?.setAttribute("aria-expanded", "false");
  };
  const refreshReview = () => {
    const review = app.querySelector?.(".journal-review-layout");
    if (review) review.innerHTML = `<div>${renderDraftList()}</div><div>${renderDraftDetail()}</div>`;
  };
  addListener("change", (event) => {
    if (event.target.matches("[data-journal-generation-mode]")) {
      journalState.generationMode = event.target.value === "manual" ? "manual" : "lifecycle";
      journalState.error = "";
      onUpdate(); return;
    }
    if (event.target.matches("[data-journal-business-rfc]")) {
      // Punto 4: con perfil fiscal el RFC viene del perfil y el campo
      // está deshabilitado; si llega un cambio, se ignora para no
      // mezclar el trabajo de dos clientes.
      if (journalState.profileId) { event.target.value = journalState.businessRfc; return; }
      const rfc = event.target.value.trim().toUpperCase();
      if (rfc !== journalState.businessRfc) {
        const hadCompany = Boolean(journalState.businessRfc);
        journalState.businessRfc = rfc;
        journalState.companyLocalId = createCompanyLocalId();
        journalState.drafts = [];
        journalState.activeDraftId = "";
        journalState.selectedSourceIds = [];
        journalState.creditNoteApplications = {};
        journalState.auditDecisions = {};
        journalState.auditActiveFindingId = "";
        journalState.ruleGenerator = { proposals: [], blocked: [], confirmedRules: [], metrics: createRuleMetrics(), loaded: true, notice: "", error: "" };
        clearRuleGeneratorState(getRuleGeneratorStorage());
        if (hadCompany) {
          journalState.catalog = createJournalCatalog(journalState.companyLocalId);
          journalState.rules = cloneJournalRules();
        }
        journalState.catalog.companyLocalId = journalState.companyLocalId;
        journalState.lifecycleAccounts = emptyLifecycleAccounts();
        journalState.lifecycleConfigured = false;
        // Fase 3 · Al cambiar de empresa se vacían las cuentas y los
        // acordeones abiertos vuelven al defecto.
        journalState.configOpenCategories = null;
        clearAssistantContext();
        app.querySelectorAll?.("[data-journal-source]").forEach((input) => { input.checked = false; input.closest(".journal-source-card")?.classList.remove("is-selected"); });
        app.querySelectorAll?.("[data-journal-lifecycle-account]").forEach((input) => { input.innerHTML = accountOptions(); input.value = ""; });
        refreshReview();
      }
      return;
    }
    const accountRole = event.target.closest?.("[data-journal-lifecycle-account]");
    if (accountRole) {
      const role = accountRole.dataset.journalLifecycleAccount;
      if (role.startsWith("payment:")) journalState.lifecycleAccounts.paymentForms[role.slice(8)] = accountRole.value;
      else if (Object.hasOwn(journalState.lifecycleAccounts, role)) journalState.lifecycleAccounts[role] = accountRole.value;
      journalState.lifecycleConfigured = false;
      clearAssistantContext();
      onUpdate(); return;
    }
    const source = event.target.closest?.("[data-journal-source]");
    if (source) {
      const sourceId = source.dataset.journalSource;
      journalState.selectedSourceIds = source.checked ? [...new Set([...journalState.selectedSourceIds, sourceId])] : journalState.selectedSourceIds.filter((id) => id !== sourceId);
      onUpdate();
      return;
    }
    if (event.target.matches("[data-journal-tab]")) { journalState.activeTab = event.target.dataset.journalTab; onUpdate(); return; }
    // Punto 5: salto desde el cierre del mes a un borrador concreto.
    const gotoDraft = event.target.closest("[data-journal-goto-draft]");
    if (gotoDraft) {
      journalState.activeTab = "drafts";
      journalState.activeDraftId = gotoDraft.dataset.journalGotoDraft || "";
      onUpdate();
      return;
    }
    if (event.target.matches("[data-journal-rule]")) { journalState.selectedRuleId = event.target.value; onUpdate(); return; }
    if (event.target.matches("[data-journal-company-side]")) { journalState.companySide = event.target.value; onUpdate(); return; }
    if (event.target.matches("[data-journal-cash-direction]")) { journalState.cashDirection = event.target.value; onUpdate(); return; }
    if (event.target.matches("[data-journal-period]")) { journalState.period = event.target.value; clearAssistantContext(); refreshReview(); return; }
    if (event.target.matches("[data-journal-company]")) { journalState.companyName = event.target.value; return; }
    if (event.target.matches("[data-journal-ack]")) {
      const draftId = event.target.closest("[data-journal-draft]")?.dataset.journalDraft || journalState.activeDraftId;
      const draft = journalState.drafts.find((item) => item.draftId === draftId);
      if (draft && draft.status !== "approved" && draft.status !== POSTED_STATUS) { draft.warningsAcknowledged = event.target.checked; updateDraft(draft, onUpdate); }
      return;
    }
    if (event.target.matches("[data-journal-line-account]")) {
      const draft = journalState.drafts.find((item) => item.draftId === event.target.dataset.draftId);
      const line = draft?.lines?.[Number(event.target.dataset.lineIndex)];
      if (line && draft.status !== "approved" && draft.status !== POSTED_STATUS) { line.accountId = event.target.value; draft.warningsAcknowledged = false; updateDraft(draft, onUpdate); }
      return;
    }
    if (event.target.matches("[data-journal-rule-account]")) {
      const rule = journalState.rules.find((item) => item.ruleId === event.target.dataset.ruleId);
      const line = rule?.lines?.[Number(event.target.dataset.lineIndex)];
      if (line) { line.accountId = event.target.value; rule.version += 1; journalState.ruleError = ""; onUpdate(); }
      return;
    }
    if (event.target.matches("[data-journal-rule-enabled]")) {
      const rule = journalState.rules.find((item) => item.ruleId === event.target.dataset.journalRuleEnabled);
      if (rule) { rule.enabled = event.target.checked; rule.version += 1; onUpdate(); }
    }
  });
  addListener("click", (event) => {
    // Fase 3 · Acordeón de Configuración: alterna la categoría y
    // re-renderiza; en viewport angosto abrir una cierra las demás.
    // Va antes del manejador genérico de pestaña.
    const configCategory = event.target.closest?.("[data-journal-config-category]");
    if (configCategory) {
      const id = configCategory.dataset.journalConfigCategory || "";
      const singleOpen = typeof window !== "undefined" && window.matchMedia?.("(max-width: 760px)").matches;
      journalState.configOpenCategories = toggleConfigCategoryOpen(openConfigCategories(), id, singleOpen);
      onUpdate(); return;
    }
    // Fase 4 · Enlace del aviso de cuentas faltantes: abre
    // Configuración con ese acordeón abierto y los demás cerrados.
    // Va antes del manejador genérico de pestaña.
    const gotoConfigCategory = event.target.closest?.("[data-journal-goto-config-category]");
    if (gotoConfigCategory) {
      const id = gotoConfigCategory.dataset.journalGotoConfigCategory || "";
      journalState.activeTab = "config";
      journalState.configOpenCategories = [id];
      onUpdate(); return;
    }
    const tab = event.target.closest("[data-journal-tab]");
    if (tab) { journalState.activeTab = tab.dataset.journalTab || "drafts"; journalState.auditActiveFindingId = ""; onUpdate(); return; }
    if (event.target.closest("[data-journal-clear-selection]")) { journalState.selectedSourceIds = []; journalState.notice = "Selección vaciada localmente; las fuentes originales no se eliminaron."; onUpdate(); return; }
    if (event.target.closest("[data-journal-generate]")) { generateDraft(onUpdate); return; }
    // Punto 2: la sugerencia de póliza de pago selecciona el complemento
    // y su factura PPD y genera la póliza del ciclo CFDI.
    const generatePayment = event.target.closest("[data-journal-generate-payment]");
    if (generatePayment) {
      const paymentSourceId = generatePayment.dataset.paymentSource || "";
      const invoiceSourceId = generatePayment.dataset.invoiceSource || "";
      const selected = [paymentSourceId, invoiceSourceId].filter(Boolean);
      journalState.generationMode = "lifecycle";
      journalState.activeTab = "drafts";
      journalState.selectedSourceIds = [...new Set([...journalState.selectedSourceIds, ...selected])];
      generateDraft(onUpdate);
      return;
    }
    if (event.target.closest("[data-rule-generate]")) { generateRuleProposals(onUpdate); return; }
    if (event.target.closest("[data-journal-generate-adjustments]")) { journalState.generationMode = "lifecycle"; journalState.activeTab = "drafts"; generateDraft(onUpdate); return; }
    if (event.target.closest("[data-audit-refresh]")) { journalState.auditExportNotice = "Auditoría reconstruida a partir de las fuentes de esta sesión."; journalState.auditExportError = false; onUpdate(); return; }
    if (event.target.closest("[data-audit-reset]")) { journalState.auditFilters = createAuditFilters(); journalState.auditActiveFindingId = ""; onUpdate(); return; }
    if (event.target.closest("[data-audit-export]")) { void downloadAuditReport(onUpdate); return; }
    const finding = event.target.closest("[data-journal-finding]");
    if (finding) { journalState.auditActiveFindingId = finding.dataset.journalFinding || ""; onUpdate(); return; }
    const draftButton = event.target.closest("button.journal-draft-item[data-journal-draft]");
    if (draftButton) { journalState.activeDraftId = draftButton.dataset.journalDraft; onUpdate(); return; }
    const accountToggle = event.target.closest("[data-journal-account-toggle]");
    if (accountToggle) { const account = journalState.catalog.accounts.find((item) => item.accountId === accountToggle.dataset.journalAccountToggle); if (account) { account.active = !account.active; journalState.catalog.version += 1; onUpdate(); } return; }
    if (event.target.closest("[data-journal-assistant-toggle]")) { journalState.assistant.open = !journalState.assistant.open; onUpdate(); return; }
    if (event.target.closest("[data-journal-assistant-cancel]")) { onAssistantCancel(); return; }
    const approve = event.target.closest("[data-journal-approve]");
    if (approve) {
      const draft = journalState.drafts.find((item) => item.draftId === approve.dataset.draftId);
      if (!draft) return;
      const validation = getValidation(draft);
      if (!validation.canApprove) { journalState.error = "Resuelve los bloqueos y reconoce las advertencias antes de aprobar."; onUpdate(); return; }
      draft.status = "approved"; draft.approvedAt = new Date().toISOString(); journalState.notice = "Revisión aprobada localmente. No se creó un asiento ni se actualizaron saldos."; onUpdate(); return;
    }
    // Punto 1: contabilizar crea el asiento en Libro diario con las
    // mismas cuentas y el mismo cuadre en centavos. Si no cuadra, la
    // póliza sigue aprobada y se muestra el motivo en lenguaje llano.
    const post = event.target.closest("[data-journal-post]");
    if (post) {
      const draft = journalState.drafts.find((item) => item.draftId === post.dataset.draftId);
      if (!draft) return;
      if (!canPostJournalDraft(draft)) { journalState.error = "Solo un borrador aprobado puede contabilizarse."; onUpdate(); return; }
      const origin = resolveDraftLedgerOrigin(draft);
      const delivered = appendJournalDraftToLedger(draft, { catalog: journalState.catalog, date: origin.date, sourceUuids: origin.sourceUuids, sourceLabels: origin.sourceLabels });
      if (!delivered.ok) {
        journalState.error = delivered.reason === "unbalanced"
          ? "Esta póliza no cuadra en centavos, así que no se creó el asiento en Libro diario. Revisa las partidas y vuelve a intentarlo."
          : "No se pudo crear el asiento en Libro diario. La póliza sigue aprobada; vuelve a intentarlo.";
        onUpdate(); return;
      }
      const result = postJournalDraft(draft);
      if (!result.ok) { journalState.error = "El asiento se creó en Libro diario, pero no se pudo marcar la póliza como contabilizada."; onUpdate(); return; }
      result.draft.ledgerFolio = delivered.entry.folio;
      updateDraft(result.draft, onUpdate);
      journalState.notice = `Póliza contabilizada y asiento ${delivered.entry.folio} creado en Libro diario.`;
      onUpdate();
      return;
    }
    if (event.target.closest("[data-journal-export-posted-xlsx]")) { void downloadPostedJournalReport(onUpdate, "xlsx"); return; }
    if (event.target.closest("[data-journal-export-posted-csv]")) { void downloadPostedJournalReport(onUpdate, "csv"); return; }
    const reject = event.target.closest("[data-journal-reject]");
    if (reject) { const draft = journalState.drafts.find((item) => item.draftId === reject.dataset.draftId); if (draft && draft.status !== "approved") { draft.status = "rejected"; draft.rejectedAt = new Date().toISOString(); journalState.notice = "Borrador marcado como rechazado."; onUpdate(); } }
  });
  addListener("submit", (event) => {
    const ruleProposalForm = event.target.closest("[data-rule-proposal-form]");
    if (ruleProposalForm) {
      event.preventDefault();
      const proposalId = ruleProposalForm.dataset.ruleProposalForm || "";
      const proposal = journalState.ruleGenerator.proposals.find((entry) => entry.proposalId === proposalId);
      if (!proposal) return;
      const data = new FormData(ruleProposalForm);
      const action = String(data.get("action") || "");
      const reason = String(data.get("reason") || "").trim().slice(0, 200);
      if (action === "reject") {
        journalState.ruleGenerator.metrics = recordRuleDecision(journalState.ruleGenerator.metrics, { outcome: "rejected" });
        journalState.ruleGenerator.proposals = journalState.ruleGenerator.proposals.filter((entry) => entry.proposalId !== proposalId);
        journalState.ruleGenerator.notice = "Propuesta rechazada. No se guardó ninguna regla.";
        persistRuleGenerator();
        onUpdate();
        return;
      }
      if (action !== "confirm") return;
      const debitAccountId = String(data.get("debitAccount") || "");
      const creditAccountId = String(data.get("creditAccount") || "");
      const catalogAccounts = accountMap(journalState.catalog);
      const debitAccount = catalogAccounts.get(debitAccountId);
      const creditAccount = catalogAccounts.get(creditAccountId);
      if (!debitAccount || !creditAccount || !isAccountEligible(debitAccount) || !isAccountEligible(creditAccount)) {
        journalState.ruleGenerator.error = "Elige cuentas activas del catálogo para Cargo y Abono antes de confirmar.";
        onUpdate();
        return;
      }
      const unchanged = debitAccountId === proposal.debitAccountId && creditAccountId === proposal.creditAccountId;
      const { rules, rule, reused } = confirmProposal(journalState.ruleGenerator.confirmedRules, proposal, { debitAccountId, creditAccountId, reason });
      journalState.ruleGenerator.confirmedRules = rules;
      journalState.ruleGenerator.metrics = recordRuleDecision(journalState.ruleGenerator.metrics, { outcome: unchanged ? "confirmed" : "edited", firstSuggestionKept: unchanged, reused });
      journalState.ruleGenerator.proposals = journalState.ruleGenerator.proposals.filter((entry) => entry.proposalId !== proposalId);
      journalState.ruleGenerator.error = "";
      journalState.ruleGenerator.notice = reused
        ? `Regla confirmada sin cambios. Reutilización n.º ${rule.reuseCount} para este patrón.`
        : unchanged
          ? `Regla confirmada para este patrón. Se sugerirá en CFDI futuros del mismo patrón ${journalState.profileId ? "para este perfil fiscal" : "dentro de la sesión"}.`
          : "Regla confirmada con cuentas editadas. La versión editada es la que se guardó para este patrón.";
      persistRuleGenerator();
      onUpdate();
      return;
    }
    const auditFilters = event.target.closest("[data-audit-filter-form]");
    if (auditFilters) {
      event.preventDefault();
      const data = new FormData(auditFilters);
      journalState.auditFilters = createAuditFilters(Object.fromEntries([...Object.keys(DEFAULT_AUDIT_FILTERS)].map((key) => [key, String(data.get(key) || "").trim()])));
      journalState.auditActiveFindingId = "";
      onUpdate();
      return;
    }
    const creditNoteForm = event.target.closest("[data-credit-note-form]");
    if (creditNoteForm) {
      event.preventDefault();
      const sourceId = creditNoteForm.dataset.sourceId || "";
      if (!journalState.selectedSourceIds.includes(sourceId)) { journalState.error = "Selecciona la nota de crédito antes de guardar una aplicación."; onUpdate(); return; }
      const data = new FormData(creditNoteForm);
      journalState.creditNoteApplications[sourceId] = { application: String(data.get("application") || ""), note: String(data.get("note") || "").trim(), savedAt: new Date().toISOString() };
      journalState.notice = "Aplicación de nota de crédito guardada en tu cuenta. Genera el ajuste y revísalo antes de aprobar.";
      onUpdate();
      return;
    }
    const auditDecision = event.target.closest("[data-audit-decision-form]");
    if (auditDecision) {
      event.preventDefault();
      const data = new FormData(auditDecision);
      const findingId = auditDecision.dataset.findingId || "";
      const sourceId = auditDecision.dataset.sourceId || "";
      const note = String(data.get("note") || "").trim();
      if (!findingId || !note) { journalState.error = "Escribe un motivo antes de guardar una decisión de auditoría."; onUpdate(); return; }
      const activeAudit = buildAuditView(journalState.activeTab === "audit-partial" ? "partial" : "global").audit;
      const activeFinding = activeAudit.findings.find((entry) => entry.findingId === findingId);
      if (activeFinding?.severity === "blocking") { journalState.error = "Un hallazgo blocking permanece abierto; excluye la fuente o resuelve la evidencia antes de continuar."; onUpdate(); return; }
      const status = String(data.get("status") || "acknowledged");
      journalState.auditDecisions[findingId] = { status, note, savedAt: new Date().toISOString() };
      if (status === "excluded" && sourceId) {
        journalState.selectedSourceIds = journalState.selectedSourceIds.filter((id) => id !== sourceId);
        delete journalState.creditNoteApplications[sourceId];
        journalState.auditActiveFindingId = "";
        journalState.notice = "Fuente excluida de esta preparación local con el motivo indicado. No se borró ni se modificó el CFDI.";
      } else {
        journalState.notice = "Decisión de auditoría guardada en tu cuenta; no cambia la fuente ni aprueba pólizas.";
      }
      onUpdate();
      return;
    }
    const accountForm = event.target.closest("[data-journal-account-form]");
    if (accountForm) {
      event.preventDefault();
      const data = new FormData(accountForm);
      const codeText = String(data.get("codeText") || "").trim();
      const name = String(data.get("name") || "").trim();
      const currencyCode = String(data.get("currencyCode") || "").trim().toUpperCase();
      if (!codeText || !name || journalState.catalog.accounts.some((account) => account.codeText === codeText)) { journalState.catalogError = "El código es obligatorio y no puede repetirse."; onUpdate(); return; }
      journalState.catalog.accounts.push({ accountId: codeText, codeText, name, nature: String(data.get("nature") || "deudora"), parentAccountId: "", active: true, imputable: true, currencyCode });
      journalState.catalog.version += 1; journalState.catalogError = ""; journalState.notice = "Cuenta añadida solo a esta sesión."; onUpdate(); return;
    }
    const assistantForm = event.target.closest("[data-journal-assistant-form]");
    if (assistantForm) {
      event.preventDefault();
      const input = assistantForm.querySelector("[name='message']");
      const message = String(input?.value || "").trim();
      if (!message || journalState.assistant.pending) return;
      journalState.assistant.draft = "";
      onAssistantSend(message);
    }
  });
}

