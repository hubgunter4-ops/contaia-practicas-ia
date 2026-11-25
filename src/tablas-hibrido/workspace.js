import { toolById } from "../tools/catalog.js";
import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { downloadLocalArtifact } from "../diot/exporter.js";
import {
  EXAMPLES,
  EXAMPLE_REQUIRES,
  FIELDS,
  TEMPLATES,
  TPL_NAMES,
  TPL_REQUIRES,
  TPL_SUBTITLES,
  buildNoraProposalPrompt,
  buildTableAoa,
  buildTableCsv,
  cellValue,
  computeTotals,
  computeValidations,
  fileBase,
  filterRowsByPeriod,
  fmtCell,
  matchesUploaded,
  money,
  noraPropose,
  parseNoraProposal,
  periodLabelFor,
  periodOptions,
  resolveTitle,
  sheetCols,
  uploadedFields,
} from "./table.js";
import { buildTablasHibridoWorkbookDownload, buildTablasHibridoWorkbookSpec } from "./excel.js";

export const tablasHibridoState = {
  template: "cfdi",
  columns: [...TEMPLATES.cfdi],
  period: "all",
  clientId: "",
  sel: null,
  noraUsed: false,
  noraText: "",
  pendingProposal: null,
  parsedAssistantCount: 0,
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
    messages: [],
  },
};

export function resetTablasHibridoWorkspace() {
  tablasHibridoState.template = "cfdi";
  tablasHibridoState.columns = [...TEMPLATES.cfdi];
  tablasHibridoState.period = "all";
  tablasHibridoState.clientId = "";
  tablasHibridoState.sel = null;
  tablasHibridoState.noraUsed = false;
  tablasHibridoState.noraText = "";
  tablasHibridoState.pendingProposal = null;
  tablasHibridoState.parsedAssistantCount = 0;
  tablasHibridoState.notice = "";
  tablasHibridoState.error = "";
  tablasHibridoState.exportBusy = false;
  tablasHibridoState.savedAt = "";
  tablasHibridoState.assistant = {
    open: false,
    pending: false,
    error: "",
    draft: "",
    requestId: 0,
    abortController: null,
    messages: [],
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function columnLetter(index) {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function deriveTablasHibrido(ctx = {}) {
  const sourceRows = ctx.sourceRows || { cfdi: [], conciliacion: [], polizas: [], libro: [] };
  const profiles = Array.isArray(ctx.profiles) ? ctx.profiles : [];
  const clientId = tablasHibridoState.clientId || ctx.selectedProfileId || profiles[0]?.id || "";
  const profile = profiles.find((item) => item.id === clientId) || null;
  const clientCtx = profile
    ? { name: profile.name || "", rfc: profile.rfc || "", regimen: profile.regimen || "" }
    : { name: "", rfc: "", regimen: "" };
  const template = tablasHibridoState.template;
  const activeRows = template === "vacia" ? [] : (sourceRows[template] || []);
  const uploaded = uploadedFields(activeRows);
  const uploadedByTemplate = {};
  for (const tpl of Object.keys(TEMPLATES)) {
    uploadedByTemplate[tpl] = uploadedFields(sourceRows[tpl] || []);
  }
  // Fase 1, Paso 12 — Pagos se registra por el mecanismo común, con el
  // mismo patrón que las demás fuentes: uploadedFields sobre su fila de
  // sourceRows, al completar una carga. No está en TEMPLATES, así que el
  // toolbar no cambia (no es plantilla del selector todavía: eso es la
  // Fase 6). Sin carga de Pagos, sourceRows.pagos no existe y queda {}.
  uploadedByTemplate.pagos = uploadedFields(sourceRows.pagos || []);
  const filteredRows = filterRowsByPeriod(activeRows, tablasHibridoState.period);
  const periodLabel = periodLabelFor(activeRows, tablasHibridoState.period);
  const periodOpts = periodOptions(activeRows);
  return {
    sourceRows,
    profiles,
    clientId,
    profile,
    clientCtx,
    template,
    activeRows,
    uploaded,
    uploadedByTemplate,
    filteredRows,
    periodLabel,
    periodOpts,
  };
}

// Validez de una propuesta de Nora: se valida contra la fuente de la
// plantilla DESTINO, no contra la fuente de la plantilla activa. Antes se
// usaba derived.uploaded (solo la plantilla activa), así que pedir Pólizas,
// Conciliación o Libro estando en CFDI fallaba siempre aunque existieran
// los datos de destino (P0-2).
// Una columna propuesta es aceptable si está presente en la fuente destino
// o si es una columna declarada por la propia plantilla: las plantillas se
// aplican con sus columnas aunque la fuente no traiga datos para alguna
// (por ejemplo, UUID en Pólizas; los borradores nunca traen UUID y la tabla
// lo muestra vacío, igual que al aplicar la plantilla desde el toolbar).
// Las columnas que no están ni en la fuente destino ni en la plantilla
// siguen siendo inválidas, y sin datos de destino la propuesta es inválida
// porque TPL_REQUIRES[proposal.tpl] no se cumple.
export function isNoraProposalValid(proposal, derived = {}) {
  if (!proposal || !Object.hasOwn(TEMPLATES, proposal.tpl)) return false;
  const target = derived?.uploadedByTemplate?.[proposal.tpl] || {};
  if (!matchesUploaded(TPL_REQUIRES[proposal.tpl], target)) return false;
  const templateCols = new Set(TEMPLATES[proposal.tpl]);
  return (proposal.cols || []).every(
    (key) => templateCols.has(key) || Boolean(target[key]),
  );
}

function detectKind(value) {
  if (value == null || value === "") return "text";
  if (typeof value === "number") return "money";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return "date";
  if (/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(text)) return "rfc";
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(text)) return "uuid";
  return "text";
}

const KIND_LABELS = Object.freeze({
  date: "Fecha detectada",
  rfc: "RFC detectado",
  uuid: "UUID detectado",
  money: "Monto detectado",
  text: "Texto detectado",
});

function syncPendingProposal(derived) {
  const messages = tablasHibridoState.assistant.messages || [];
  if (messages.length === tablasHibridoState.parsedAssistantCount) return;
  tablasHibridoState.parsedAssistantCount = messages.length;
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return;
  const proposal = parseNoraProposal(last.text || "");
  if (!proposal) return;
  const valid = isNoraProposalValid(proposal, derived);
  tablasHibridoState.pendingProposal = { ...proposal, valid };
}

function renderToolbar(derived) {
  const { profiles, clientId, profile, periodOpts, uploadedByTemplate } = derived;
  const clientOptions = profiles.length
    ? profiles.map((item) => `<option value="${escapeHtml(item.id)}"${item.id === clientId ? " selected" : ""}>${escapeHtml(item.name || item.rfc || "Perfil")}</option>`).join("")
    : `<option value="">Sin perfil fiscal</option>`;
  const clientMeta = profile
    ? `RFC ${escapeHtml(profile.rfc || "—")} · Régimen ${escapeHtml(profile.regimen || "—")}`
    : "Sin perfil fiscal: la tabla sigue disponible; el título y el RFC del cliente quedan vacíos.";
  const periodOptionsHtml = periodOpts.map((option) =>
    `<option value="${escapeHtml(option.value)}"${option.value === tablasHibridoState.period ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("");
  const templateButtons = Object.keys(TEMPLATES).map((tpl) => {
    const visible = tpl === "vacia" || matchesUploaded(TPL_REQUIRES[tpl], uploadedByTemplate[tpl] || {});
    if (!visible) return "";
    const active = tablasHibridoState.template === tpl ? " is-active" : "";
    return `<button type="button" class="th-tpl${active}" data-th-tpl="${escapeHtml(tpl)}"><strong>${escapeHtml(TPL_NAMES[tpl])}</strong><small>${escapeHtml(TPL_SUBTITLES[tpl])}</small></button>`;
  }).join("");
  return `
    <div class="th-toolbar">
      <label class="th-field">Cliente activo
        <select data-th-client>${clientOptions}</select>
      </label>
      <button type="button" class="th-btn th-btn-small" data-th-add-profile>＋ Añadir perfil</button>
      <span class="th-client-meta">${clientMeta}</span>
      <label class="th-field">Periodo
        <select data-th-period>${periodOptionsHtml}</select>
      </label>
      <div class="th-templates" role="group" aria-label="Plantillas">${templateButtons}</div>
    </div>`;
}

function renderSheet(derived) {
  const { activeRows } = derived;
  const cols = sheetCols(activeRows);
  const sel = tablasHibridoState.sel;
  const ctx = {};
  const headerCells = cols.map((key, index) =>
    `<th data-th-col="${index}">${escapeHtml(FIELDS[key].label)}</th>`).join("");
  const bodyRows = activeRows.map((row, r) => {
    const cells = cols.map((key, c) => {
      let cls = "";
      if (sel) {
        const r1 = Math.min(sel.r1, sel.r2);
        const r2 = Math.max(sel.r1, sel.r2);
        const c1 = Math.min(sel.c1, sel.c2);
        const c2 = Math.max(sel.c1, sel.c2);
        if (r >= r1 && r <= r2 && c >= c1 && c <= c2) cls = " is-selected";
        if (r === r1 || r === r2 || c === c1 || c === c2) {
          if (r >= r1 && r <= r2 && c >= c1 && c <= c2) cls += " is-edge";
        }
      }
      const value = cellValue(key, row, ctx, derived.clientCtx, derived.periodLabel);
      return `<td class="${cls.trim()}" data-r="${r}" data-c="${c}">${escapeHtml(fmtCell(value))}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const empty = activeRows.length === 0
    ? `<p class="th-empty">Sin datos de esta fuente: la tabla queda editable y vacía.</p>`
    : "";
  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Hoja de origen</h2><span class="th-badge">clic o arrastra para seleccionar</span></div>
      ${empty}
      <div class="th-grid-scroll" data-th-sheet-scroll>
        <table class="th-sheet" data-th-sheet>
          <thead><tr>${headerCells}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
      <div class="th-selbar" data-th-selbar>${renderSelbar(derived)}</div>
    </div>`;
}

function renderSelbar(derived) {
  const sel = tablasHibridoState.sel;
  if (!sel) return `<span class="th-selbar-empty">Sin selección</span>`;
  const cols = sheetCols(derived.activeRows);
  const r1 = Math.min(sel.r1, sel.r2);
  const r2 = Math.max(sel.r1, sel.r2);
  const c1 = Math.min(sel.c1, sel.c2);
  const c2 = Math.max(sel.c1, sel.c2);
  const range = `${columnLetter(c1)}${r1 + 1}:${columnLetter(c2)}${r2 + 1}`;
  const kinds = new Set();
  const ctx = {};
  for (let r = r1; r <= r2; r += 1) {
    for (let c = c1; c <= c2; c += 1) {
      const key = cols[c];
      if (!key) continue;
      kinds.add(detectKind(cellValue(key, derived.activeRows[r], ctx, derived.clientCtx, derived.periodLabel)));
    }
  }
  const chips = [...kinds].map((kind) => `<span class="th-chip">${KIND_LABELS[kind]}</span>`).join("");
  return `
    <span class="th-range">${range} · ${c2 - c1 + 1} col × ${r2 - r1 + 1} filas</span>
    ${chips}
    <span class="th-selbar-actions">
      <button type="button" class="th-btn th-btn-small" data-th-sel-to-cols>Convertir selección en columnas</button>
      <button type="button" class="th-btn th-btn-small th-btn-ghost" data-th-sel-clear>Limpiar</button>
    </span>`;
}

function renderNoraPanel(derived) {
  const { uploaded } = derived;
  const proposal = tablasHibridoState.pendingProposal;
  let proposalHtml = "";
  if (proposal) {
    if (proposal.valid) {
      const colsLabel = proposal.cols.map((key) => FIELDS[key].label).join(", ");
      const whyItems = (proposal.why || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
      proposalHtml = `
        <div class="th-proposal">
          <p><strong>Propuesta de Nora</strong></p>
          <p>Plantilla: ${escapeHtml(TPL_NAMES[proposal.tpl] || proposal.tpl)} · ${proposal.cols.length} columnas: ${escapeHtml(colsLabel)}</p>
          ${whyItems ? `<ul>${whyItems}</ul>` : ""}
          <div class="th-proposal-actions">
            <button type="button" class="th-btn" data-th-nora-apply>Aplicar propuesta</button>
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-dismiss>Descartar</button>
          </div>
        </div>`;
    } else {
      proposalHtml = `
        <div class="th-proposal">
          <p>La propuesta no coincide con los campos de la fuente de esa plantilla; ajusta tu mensaje o selecciona columnas en la hoja.</p>
          <div class="th-proposal-actions">
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-dismiss>Descartar</button>
          </div>
        </div>`;
    }
  }
  const examples = EXAMPLES.map((example) => {
    const visible = matchesUploaded(EXAMPLE_REQUIRES[example.id], uploaded);
    if (!visible) return "";
    return `<button type="button" class="th-example" data-th-example="${escapeHtml(example.id)}">${escapeHtml(example.label)}</button>`;
  }).join("");
  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Pídesela a Nora</h2></div>
      <form class="th-nora-form" data-th-nora-form>
        <input type="text" data-th-nora-input placeholder="Ej.: arma una tabla de pagos de noviembre con RFC, fecha y monto" value="${escapeHtml(tablasHibridoState.noraText)}" autocomplete="off">
        <button type="submit" class="th-btn" data-th-nora-go>Proponer tabla</button>
      </form>
      <div class="th-examples">${examples}</div>
      ${proposalHtml}
    </div>`;
}

function renderLivePanel(derived) {
  const { filteredRows, clientCtx, periodLabel } = derived;
  const cols = tablasHibridoState.columns;
  const ctx = {};
  const totals = computeTotals(filteredRows, cols, clientCtx, periodLabel);
  const validations = computeValidations(filteredRows, cols, clientCtx);
  const title = resolveTitle(derived.template, clientCtx, periodLabel);
  const meta = `${clientCtx.name || "Cliente"} · RFC ${clientCtx.rfc || "sin RFC"} · ${TPL_NAMES[derived.template] || derived.template} · ${filteredRows.length} fila(s) · ${periodLabel}`;

  const colsBar = cols.length
    ? cols.map((key) =>
      `<span class="th-col-chip">${escapeHtml(FIELDS[key].label)}<button type="button" data-th-del-col="${escapeHtml(key)}" aria-label="Quitar columna ${escapeHtml(FIELDS[key].label)}">×</button></span>`).join("")
    : `<span class="th-col-empty">Sin columnas: convierte una selección de la hoja o aplica la propuesta de Nora.</span>`;

  const headCells = cols.map((key) => `<th>${escapeHtml(FIELDS[key].label)}</th>`).join("");
  const bodyRows = filteredRows.map((row) => {
    const cells = cols.map((key) => {
      const value = cellValue(key, row, ctx, clientCtx, periodLabel);
      return `<td>${escapeHtml(fmtCell(value))}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const totalsRow = cols.map((key, index) => {
    if (index === 0) return `<td>TOTALES</td>`;
    return FIELDS[key]?.sum ? `<td>${escapeHtml(fmtCell(totals[key]))}</td>` : `<td></td>`;
  }).join("");

  const validationsHtml = validations.map((item) => {
    const mark = item.na ? "—" : (item.ok ? "✓" : "✕");
    const cls = item.na ? " is-na" : (item.ok ? " is-ok" : " is-bad");
    return `<li class="th-validation${cls}"><span>${mark}</span><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div></li>`;
  }).join("");

  const passed = validations.filter((item) => !item.na && item.ok).length;
  const applicable = validations.filter((item) => !item.na).length;
  const steps = [
    { label: "Cliente y RFC", state: clientCtx.rfc ? "done" : "partial" },
    { label: "Plantilla o propuesta", state: (derived.template || tablasHibridoState.noraUsed) ? "done" : "todo" },
    { label: `Columnas (${cols.length})`, state: cols.length ? "done" : "todo" },
    { label: `Filas (${filteredRows.length})`, state: filteredRows.length ? "done" : "todo" },
    { label: `Validaciones ${passed}/${applicable}`, state: applicable === 0 ? "partial" : (passed === applicable ? "done" : "todo") },
    { label: "Lista para exportar", state: (cols.length && filteredRows.length) ? "done" : "todo" },
  ];
  const score = steps.reduce((acc, step) => acc + (step.state === "done" ? 1 : step.state === "partial" ? 0.5 : 0), 0);
  const pct = Math.round((score / steps.length) * 100);
  const stepsHtml = steps.map((step) =>
    `<li class="th-step is-${step.state}">${escapeHtml(step.label)}</li>`).join("");
  const liveLabel = pct === 100 ? "tabla completa" : "actualizándose";

  const totalsBits = [];
  for (const key of ["subtotal", "iva", "total", "debe", "haber"]) {
    if (cols.includes(key)) totalsBits.push(`${FIELDS[key].label}: ${money(totals[key] || 0)}`);
  }
  if (cols.includes("debe") || cols.includes("haber")) {
    totalsBits.push(`Descuadre Debe−Haber: ${money(totals._descuadre || 0)}`);
  }
  if (cols.includes("diferencia")) {
    totalsBits.push(`Diferencia total: ${money(totals.diferencia || 0)}`);
  }

  const showExport = cols.length > 0 && filteredRows.length > 0;
  const exportHtml = showExport
    ? `<div class="th-export">
        <button type="button" class="th-btn th-btn-coral" data-th-export-xlsx${tablasHibridoState.exportBusy ? " disabled" : ""}>Exportar a Excel (.xlsx)</button>
        <button type="button" class="th-btn th-btn-ghost" data-th-export-csv${tablasHibridoState.exportBusy ? " disabled" : ""}>Descargar CSV</button>
      </div>
      <p class="th-note">El .xlsx lleva fórmulas vivas de totales (SUMA), no valores pegados.</p>`
    : "";

  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Armado en vivo</h2><span class="th-live"><i></i> ${liveLabel}</span></div>
      <div class="th-progress"><div class="th-progress-bar" style="width:${pct}%"></div></div>
      <ol class="th-steps">${stepsHtml}</ol>
      <div class="th-cols" data-th-cols>${colsBar}</div>
      <div class="th-preview-title">${escapeHtml(title)}</div>
      <div class="th-preview-meta">${escapeHtml(meta)}</div>
      <div class="th-preview-scroll">
        <table class="th-preview">
          <thead><tr>${headCells}</tr></thead>
          <tbody>${bodyRows}</tbody>
          <tfoot><tr>${totalsRow}</tr></tfoot>
        </table>
      </div>
      ${totalsBits.length ? `<div class="th-totals">${totalsBits.map((bit) => `<span>${escapeHtml(bit)}</span>`).join("")}</div>` : ""}
      <ul class="th-validations">${validationsHtml}</ul>
      ${exportHtml}
    </div>`;
}

export function renderTablasHibridoWorkspace(ctx = {}) {
  const tool = toolById("tablas-hibrido");
  const derived = deriveTablasHibrido(ctx);
  syncPendingProposal(derived);
  const notice = tablasHibridoState.notice
    ? `<p class="th-issue is-notice">${escapeHtml(tablasHibridoState.notice)}</p>`
    : "";
  const error = tablasHibridoState.error
    ? `<p class="th-issue is-error">${escapeHtml(tablasHibridoState.error)}</p>`
    : "";
  return `
    <section class="tablas-hibrido" data-tablas-hibrido>
      ${renderToolHeader(tool, {
        hasSession: Boolean(ctx.hasSession),
        backHref: "#herramientas",
        saveLabel: tablasHibridoState.savedAt ? `Guardado ${escapeHtml(tablasHibridoState.savedAt)}` : "Guardado automático",
      })}
      ${renderToolGuidance(tool)}
      ${notice}
      ${error}
      ${renderToolbar(derived)}
      <div class="th-layout">
        <div class="th-stack">${renderSheet(derived)}</div>
        <div class="th-stack">${renderNoraPanel(derived)}${renderLivePanel(derived)}</div>
      </div>
      <p class="th-footer">Prototipo del Creador de tablas de ContaIA · Los datos de la hoja son de demostración y se reemplazan con los CFDI reales de cada cliente.</p>
    </section>`;
}

export function bindTablasHibridoWorkspace(host, {
  onUpdate,
  onAssistantSend,
  onAssistantCancel,
  onAddFiscalProfile,
  onSelectFiscalProfile,
  cleanupScope,
  getContext = () => ({}),
} = {}) {
  if (!host || typeof host.querySelector !== "function") return () => {};
  const disposers = [];
  const add = (target, type, handler, options) => {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, handler, options);
    disposers.push(() => target.removeEventListener(type, handler, options));
  };
  let dragging = false;

  const propose = (text) => {
    const derived = deriveTablasHibrido(getContext());
    const value = String(text || "").trim();
    if (!value) return;
    tablasHibridoState.noraText = value;
    if (typeof onAssistantSend === "function") {
      const prompt = buildNoraProposalPrompt({
        text: value,
        availableFields: Object.keys(derived.uploaded),
        rowCount: derived.activeRows.length,
        periodLabel: derived.periodLabel,
      });
      onAssistantSend(prompt);
    } else {
      const proposal = noraPropose(value, derived.periodLabel);
      const valid = isNoraProposalValid(proposal, derived);
      tablasHibridoState.pendingProposal = { ...proposal, valid };
    }
    onUpdate?.();
  };

  add(host, "click", (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;
    // Añadir perfil: abre el formulario fiscal de Herramientas (la isla
    // no crea perfiles por sí misma; la creación y el guardado viven en
    // src/tools/workspace.js y se persisten en el servidor).
    if (target.closest("[data-th-add-profile]")) {
      if (typeof onAddFiscalProfile === "function") onAddFiscalProfile();
      return;
    }
    const tplButton = target.closest("[data-th-tpl]");
    if (tplButton) {
      const tpl = tplButton.getAttribute("data-th-tpl");
      if (tpl && Object.hasOwn(TEMPLATES, tpl)) {
        tablasHibridoState.template = tpl;
        tablasHibridoState.columns = [...TEMPLATES[tpl]];
        tablasHibridoState.sel = null;
        tablasHibridoState.noraUsed = false;
        tablasHibridoState.pendingProposal = null;
        onUpdate?.();
      }
      return;
    }
    const delCol = target.closest("[data-th-del-col]");
    if (delCol) {
      const key = delCol.getAttribute("data-th-del-col");
      tablasHibridoState.columns = tablasHibridoState.columns.filter((col) => col !== key);
      onUpdate?.();
      return;
    }
    const selToCols = target.closest("[data-th-sel-to-cols]");
    if (selToCols) {
      const derived = deriveTablasHibrido(getContext());
      const cols = sheetCols(derived.activeRows);
      const sel = tablasHibridoState.sel;
      if (sel && cols.length) {
        const c1 = Math.min(sel.c1, sel.c2);
        const c2 = Math.max(sel.c1, sel.c2);
        tablasHibridoState.columns = [...new Set(cols.slice(c1, c2 + 1))];
        tablasHibridoState.sel = null;
        tablasHibridoState.noraUsed = false;
        onUpdate?.();
      }
      return;
    }
    if (target.closest("[data-th-sel-clear]")) {
      tablasHibridoState.sel = null;
      onUpdate?.();
      return;
    }
    const example = target.closest("[data-th-example]");
    if (example) {
      const exampleId = example.getAttribute("data-th-example");
      const found = EXAMPLES.find((item) => item.id === exampleId);
      if (found) propose(found.label);
      return;
    }
    if (target.closest("[data-th-nora-apply]")) {
      const proposal = tablasHibridoState.pendingProposal;
      if (proposal?.valid) {
        tablasHibridoState.template = proposal.tpl;
        tablasHibridoState.columns = [...proposal.cols];
        tablasHibridoState.noraUsed = true;
        tablasHibridoState.pendingProposal = null;
        onUpdate?.();
      }
      return;
    }
    if (target.closest("[data-th-nora-dismiss]")) {
      tablasHibridoState.pendingProposal = null;
      onUpdate?.();
      return;
    }
    if (target.closest("[data-th-export-xlsx]")) {
      void exportXlsx();
      return;
    }
    if (target.closest("[data-th-export-csv]")) {
      exportCsv();
    }
  });

  add(host, "submit", (event) => {
    const form = event.target instanceof Element ? event.target.closest("[data-th-nora-form]") : null;
    if (!form) return;
    event.preventDefault();
    const input = host.querySelector("[data-th-nora-input]");
    propose(input?.value || "");
  });

  add(host, "input", (event) => {
    const input = event.target instanceof Element ? event.target.closest("[data-th-nora-input]") : null;
    if (input) tablasHibridoState.noraText = input.value;
  });

  add(host, "change", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.matches("[data-th-client]")) {
      tablasHibridoState.clientId = target.value || "";
      // La elección del cliente también es la selección global del
      // perfil fiscal: se propaga para que quede guardada en la nube y
      // la sigan las demás herramientas (y este mismo borrador al volver).
      if (typeof onSelectFiscalProfile === "function") onSelectFiscalProfile(tablasHibridoState.clientId);
      onUpdate?.();
      return;
    }
    if (target.matches("[data-th-period]")) {
      tablasHibridoState.period = target.value || "all";
      onUpdate?.();
      return;
    }
  });

  add(host, "pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const headerCell = target.closest("[data-th-col]");
    if (headerCell) {
      const derived = deriveTablasHibrido(getContext());
      const col = Number(headerCell.getAttribute("data-th-col"));
      const rows = derived.activeRows.length;
      if (Number.isInteger(col) && rows > 0) {
        tablasHibridoState.sel = { r1: 0, c1: col, r2: rows - 1, c2: col };
        onUpdate?.();
      }
      return;
    }
    const cell = target.closest("[data-r][data-c]");
    if (!cell) return;
    const r = Number(cell.getAttribute("data-r"));
    const c = Number(cell.getAttribute("data-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    dragging = true;
    tablasHibridoState.sel = { r1: r, c1: c, r2: r, c2: c };
    onUpdate?.();
  });

  add(host, "pointerover", (event) => {
    if (!dragging) return;
    const target = event.target instanceof Element ? event.target : null;
    const cell = target?.closest("[data-r][data-c]");
    if (!cell) return;
    const r = Number(cell.getAttribute("data-r"));
    const c = Number(cell.getAttribute("data-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    const sel = tablasHibridoState.sel;
    if (!sel) return;
    if (sel.r2 === r && sel.c2 === c) return;
    tablasHibridoState.sel = { r1: sel.r1, c1: sel.c1, r2: r, c2: c };
    onUpdate?.();
  });

  add(host, "pointerup", () => {
    dragging = false;
  });

  async function exportXlsx() {
    if (tablasHibridoState.exportBusy) return;
    const derived = deriveTablasHibrido(getContext());
    if (!tablasHibridoState.columns.length || !derived.filteredRows.length) return;
    tablasHibridoState.exportBusy = true;
    tablasHibridoState.error = "";
    onUpdate?.();
    try {
      const { aoa } = buildTableAoa(derived.filteredRows, tablasHibridoState.columns, derived.clientCtx, derived.periodLabel);
      const spec = buildTablasHibridoWorkbookSpec({
        aoa,
        cols: tablasHibridoState.columns,
        template: tablasHibridoState.template,
        title: resolveTitle(tablasHibridoState.template, derived.clientCtx, derived.periodLabel),
      });
      spec.fileName = `${fileBase(tablasHibridoState.template, derived.clientCtx, derived.periodLabel)}.xlsx`;
      const xlsx = await import("/vendor/reconciliation-xlsx.js");
      const { bytes, fileName } = buildTablasHibridoWorkbookDownload(xlsx, spec);
      downloadLocalArtifact({
        content: bytes,
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename: fileName,
      });
      tablasHibridoState.notice = "Excel descargado con fórmulas vivas de totales (SUMA).";
    } catch (error) {
      tablasHibridoState.error = error instanceof Error ? error.message : "No se pudo generar el Excel.";
    } finally {
      tablasHibridoState.exportBusy = false;
      onUpdate?.();
    }
  }

  function exportCsv() {
    const derived = deriveTablasHibrido(getContext());
    if (!tablasHibridoState.columns.length || !derived.filteredRows.length) return;
    const { aoa } = buildTableAoa(derived.filteredRows, tablasHibridoState.columns, derived.clientCtx, derived.periodLabel);
    const csv = buildTableCsv(aoa);
    downloadLocalArtifact({
      content: csv,
      type: "text/csv;charset=utf-8",
      filename: `${fileBase(tablasHibridoState.template, derived.clientCtx, derived.periodLabel)}.csv`,
    });
    tablasHibridoState.notice = "CSV descargado.";
    onUpdate?.();
  }

  const cleanup = () => {
    dragging = false;
    for (const dispose of disposers.splice(0)) dispose();
  };
  cleanupScope?.add?.(cleanup);
  return cleanup;
}
