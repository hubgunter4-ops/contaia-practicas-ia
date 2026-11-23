// ContaIA · Libro diario (Bloque 9).
// Lógica pura del creador manual de asientos de diario, sin acceso al DOM
// para poder probarla en Node. Reutiliza el motor de validación de Pólizas
// (validateJournalDraft) y el catálogo de cuentas: un asiento de diario es
// un borrador de póliza con origen manual o con referencia CFDI, y la
// aprobación exige cargos = abonos en centavos, igual que en Pólizas.
// Todo queda en sesión: confirmar solo guarda el borrador en memoria.
// Fase 5a: "contabilizar" es una marca de estado explícita ("posted")
// sobre un asiento guardado — ver src/journal/posting.js — y la
// exportación solo incluye asientos con esa marca.
import { createJournalCatalog } from "../journal/catalog.js";
import { addMinor, decimalToMinor, formatMinor, subtractMinor } from "../journal/money.js";
import { validateJournalDraft } from "../journal/validation.js";
import { postLedgerEntry as markLedgerEntryPosted } from "../journal/posting.js";

export const LEDGER_CURRENCY = "MXN";
export const LEDGER_ORIGIN_MANUAL = "manual";
export const LEDGER_ORIGIN_CFDI = "cfdi";
export const LEDGER_MAX_LINES = 10;

const CFDI_WARNING =
  "Asiento manual con referencia CFDI: no sustituye el ciclo PUE/PPD/REP; revisa el periodo y el papel de la empresa antes de confirmar.";

function createCompanyLocalId() {
  try { return `company-${crypto.randomUUID()}`; } catch { return `company-local-${Date.now()}`; }
}

function currentPeriod(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function currentDate(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function folioFor(number) {
  return `LD-${String(number).padStart(4, "0")}`;
}

function blankLine(index, side = index === 0 ? "debit" : "credit") {
  return { lineId: `line-${index}-${Date.now().toString(36)}`, accountId: "", side, amountText: "", concept: "" };
}

export function emptyEntry({ folio, date, period, origin = LEDGER_ORIGIN_MANUAL } = {}) {
  return {
    folio: folio || "LD-0001",
    date: date || "",
    concept: "",
    period: period || "",
    origin,
    sourceRefs: [],
    sourceLabels: [],
    lines: [blankLine(1, "debit"), blankLine(2, "credit")],
  };
}

export function createLedgerState({ now = new Date() } = {}) {
  const period = currentPeriod(now);
  return {
    step: 1,
    origin: LEDGER_ORIGIN_MANUAL,
    companySide: "unknown",
    period,
    companyLocalId: createCompanyLocalId(),
    catalog: createJournalCatalog(),
    entry: emptyEntry({ folio: folioFor(1), date: currentDate(now), period }),
    savedEntries: [],
    nextFolio: 2,
    cfdiSources: [],
    cfdiNotice: "",
    selectedCfdiSourceId: "",
    error: "",
    notice: "",
    warningsAcknowledged: false,
    // H-04: los bloqueos de validación solo se muestran en la guía cuando
    // el usuario ya editó algo o llegó a Revisión/Confirmación. Un asiento
    // nuevo no nace con los errores a la vista.
    validationShown: false,
  };
}

// Importe de una línea como centavos (string) o null si no es un decimal
// positivo válido con máximo dos decimales.
export function lineAmountMinor(line) {
  const parsed = decimalToMinor(line?.amountText, { scale: 2 });
  if (!parsed || parsed.minor.startsWith("-")) return null;
  return parsed.minor;
}

// Totales en centavos de las líneas con importe válido.
export function ledgerTotals(lines) {
  const debit = [];
  const credit = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    const minor = lineAmountMinor(line);
    if (minor === null || !["debit", "credit"].includes(line.side)) continue;
    (line.side === "debit" ? debit : credit).push(minor);
  }
  const debitTotal = addMinor(debit);
  const creditTotal = addMinor(credit);
  return { debit: debitTotal, credit: creditTotal, difference: subtractMinor(debitTotal, creditTotal) };
}

export function formatLedgerMinor(minor, currency = LEDGER_CURRENCY) {
  return formatMinor({ minor: String(minor ?? "0"), scale: 2 }, currency);
}

// Texto decimal ("1160.00") a partir de centavos ("116000", escala 2).
export function minorToDecimalText(minor, scale = 2) {
  const digits = String(minor ?? "").replace(/^-/, "");
  if (!/^\d+$/.test(digits)) return "";
  const padded = digits.padStart(scale + 1, "0");
  return scale ? `${padded.slice(0, -scale)}.${padded.slice(-scale)}` : padded;
}

// Cuentas T: por cuenta, cargos, abonos y saldo (lado del saldo).
export function tAccounts(lines, catalog) {
  const accounts = new Map((catalog?.accounts || []).map((account) => [account.accountId, account]));
  const grouped = new Map();
  for (const line of Array.isArray(lines) ? lines : []) {
    const minor = lineAmountMinor(line);
    if (!line?.accountId || minor === null || !["debit", "credit"].includes(line.side)) continue;
    const account = accounts.get(line.accountId);
    if (!account) continue;
    const current = grouped.get(line.accountId) || { accountId: line.accountId, codeText: account.codeText, name: account.name, debit: "0", credit: "0" };
    current[line.side] = addMinor([current[line.side], minor]);
    grouped.set(line.accountId, current);
  }
  return [...grouped.values()].map((entry) => {
    const balance = subtractMinor(entry.debit, entry.credit);
    const side = balance === "0" ? "balanced" : BigInt(balance) > 0n ? "debit" : "credit";
    return { ...entry, balance, balanceSide: side };
  });
}

// Prefill de líneas desde una factura CFDI (fuente de buildJournalSources):
// la misma correspondencia de cuentas que las plantillas de Pólizas
// (Clientes contra Ventas si la empresa emite; Gastos contra Proveedores
// si la recibe), con el total de la factura. Es una sugerencia editable:
// el usuario confirma cada línea y el asiento es manual.
export function prefillFromInvoice(source, companySide = "unknown") {
  if (!source?.amount?.minor) return null;
  const amountText = minorToDecimalText(source.amount.minor, source.amount.scale ?? 2);
  if (!amountText) return null;
  const concept = source.label || "Factura CFDI";
  const date = String(source.date || "").slice(0, 10);
  const lines = companySide === "receiver"
    ? [
        { accountId: "501-GASTOS", side: "debit", amountText, concept },
        { accountId: "201-PROVEEDORES", side: "credit", amountText, concept },
      ]
    : [
        { accountId: "105-CLIENTES", side: "debit", amountText, concept },
        { accountId: "401-VENTAS", side: "credit", amountText, concept },
      ];
  return {
    concept,
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    period: /^\d{4}-\d{2}$/.test(date.slice(0, 7)) ? date.slice(0, 7) : "",
    lines: lines.map((line, index) => ({ ...line, lineId: `line-prefill-${index + 1}` })),
  };
}

// Forma de borrador de póliza que entiende validateJournalDraft.
export function buildJournalDraft(entry, state) {
  return {
    draftId: entry.folio,
    companyLocalId: state.companyLocalId,
    period: entry.period,
    errors: [],
    warnings: entry.origin === LEDGER_ORIGIN_CFDI ? [CFDI_WARNING] : [],
    warningsAcknowledged: state.warningsAcknowledged === true,
    sourceRefs: [...(entry.sourceRefs || [])],
    lines: (entry.lines || []).map((line, index) => {
      const minor = lineAmountMinor(line);
      return {
        lineId: line.lineId || `line-${index + 1}`,
        accountId: line.accountId,
        side: line.side,
        amount: minor === null ? null : { minor, scale: 2, currency: LEDGER_CURRENCY },
        concept: line.concept || entry.concept || `Partida ${index + 1}`,
      };
    }),
  };
}

// Validación del asiento con el motor de Pólizas + reglas propias del
// creador (fecha, concepto y folio). Devuelve la validación completa.
export function validateLedgerEntry(state) {
  const entry = state.entry;
  const entryErrors = [];
  if (!entry?.folio) entryErrors.push("El asiento necesita un folio.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(entry?.date || ""))) entryErrors.push("Confirma la fecha del asiento (AAAA-MM-DD).");
  if (!String(entry?.concept || "").trim()) entryErrors.push("Escribe el concepto del asiento antes de confirmar.");
  const draft = buildJournalDraft(entry, state);
  const validation = validateJournalDraft(draft, state.catalog);
  return {
    ...validation,
    entryErrors,
    errors: [...entryErrors, ...validation.errors],
    canApprove: entryErrors.length === 0 && validation.canApprove,
    status: entryErrors.length || validation.errors.length ? "review" : validation.status,
  };
}

// Requisitos por paso del asistente (para habilitar "Siguiente").
export function stepRequirements(state) {
  const entry = state.entry;
  const linesReady = (entry?.lines || []).filter((line) => line.accountId && lineAmountMinor(line) !== null).length;
  return {
    1: state.origin === LEDGER_ORIGIN_MANUAL
      || (state.selectedCfdiSourceId && state.companySide !== "unknown"),
    2: linesReady >= 2,
    3: true,
    4: validateLedgerEntry(state).canApprove,
  };
}

export function canGoToStep(state, step) {
  const requirements = stepRequirements(state);
  for (let current = 1; current < step; current += 1) {
    if (!requirements[current]) return false;
  }
  return step >= 1 && step <= 4;
}

// Confirma el asiento: lo guarda en la lista de borradores de la sesión
// y prepara un asiento nuevo. No contabiliza ni persiste fuera de sesión.
export function confirmEntry(state, { now = new Date() } = {}) {
  const validation = validateLedgerEntry(state);
  if (!validation.canApprove) return { ok: false, errors: validation.errors };
  const entry = state.entry;
  const totals = ledgerTotals(entry.lines);
  const saved = {
    ...entry,
    lines: entry.lines.map((line) => ({ ...line })),
    status: "saved",
    savedAt: now.toISOString(),
    totals,
  };
  state.savedEntries = [...state.savedEntries, saved];
  const folio = folioFor(state.nextFolio);
  state.nextFolio += 1;
  state.entry = emptyEntry({ folio, date: currentDate(now), period: state.period, origin: state.origin });
  state.step = 1;
  state.warningsAcknowledged = false;
  // H-04: el asiento nuevo empieza sin bloqueos a la vista.
  state.validationShown = false;
  state.notice = `Asiento ${saved.folio} guardado en tu cuenta. No se contabilizó.`;
  return { ok: true, entry: saved };
}

// Fase 5a: contabiliza un asiento guardado, por folio. Solo la acción
// explícita del usuario lo marca; confirmar, generar o cambiar las
// fuentes nunca lo hacen. Devuelve `{ ok: true, entry }` o
// `{ ok: false, reason }` ("not_found" | "not_saved").
export function postLedgerEntry(state, folio, { now = new Date() } = {}) {
  const index = state.savedEntries.findIndex((entry) => entry.folio === folio);
  if (index < 0) return { ok: false, reason: "not_found" };
  const result = markLedgerEntryPosted(state.savedEntries[index], { now });
  if (!result.ok) return result;
  state.savedEntries = [...state.savedEntries.slice(0, index), result.entry, ...state.savedEntries.slice(index + 1)];
  state.notice = `Asiento ${folio} marcado como contabilizado localmente. No se creó un asiento en un ERP.`;
  return { ok: true, entry: result.entry };
}

export function resetLedgerState(state) {
  const next = createLedgerState();
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, next);
}
