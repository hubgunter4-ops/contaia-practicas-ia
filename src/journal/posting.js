// ContaIA · Contabilizar y exportar (Fase 5a).
//
// Definición de "contabilizar" (decisión conservadora, a confirmar por
// el usuario — ver PLAN_CONSTRUCCION.md §8.2):
// "contabilizar" es una MARCA DE ESTADO explícita — `status: "posted"`
// con `postedAt` — que el usuario aplica a un borrador ya aprobado
// (Pólizas) o a un asiento ya guardado (Libro diario). Solo la acción
// explícita del usuario en el botón "Contabilizar" la escribe; ningún
// otro camino la genera: ni generar borradores, ni confirmar un asiento,
// ni cambiar las fuentes, ni aprobar. No crea un asiento en un ERP, no
// actualiza saldos, no se envía a ningún sistema y no valida ante el
// SAT. Es terminal como "approved": una póliza o asiento contabilizado
// no se sustituye al cambiar las fuentes ni se puede editar. No hay
// "descontabilizar" en esta versión: si la marca fue un error, se genera
// una nueva propuesta y se vuelve a aprobar y contabilizar.
// La exportación (XLSX con el patrón de audit-exporter.js, y CSV con
// el patrón de diot/exporter.js) solo incluye filas contabilizadas:
// lo que no tiene la marca no sale del navegador.

export const POSTED_STATUS = "posted";

/** true si el borrador o asiento ya tiene la marca de contabilizado. */
export function isPosted(item) {
  return item?.status === POSTED_STATUS;
}

/** Solo un borrador aprobado puede contabilizarse. */
export function canPostJournalDraft(draft) {
  return draft?.status === "approved";
}

/**
 * Marca un borrador aprobado como contabilizado. Devuelve
 * `{ ok: true, draft }` con un borrador nuevo (no muta el original) o
 * `{ ok: false, reason }` ("no_draft" | "not_approved").
 */
export function postJournalDraft(draft, { now = new Date() } = {}) {
  if (!draft || typeof draft !== "object") return { ok: false, reason: "no_draft" };
  if (draft.status !== "approved") return { ok: false, reason: "not_approved" };
  return { ok: true, draft: { ...draft, status: POSTED_STATUS, postedAt: now.toISOString() } };
}

/** Solo un asiento guardado puede contabilizarse. */
export function canPostLedgerEntry(entry) {
  return entry?.status === "saved";
}

/**
 * Marca un asiento guardado como contabilizado. Devuelve
 * `{ ok: true, entry }` con un asiento nuevo (no muta el original) o
 * `{ ok: false, reason }` ("no_entry" | "not_saved").
 */
export function postLedgerEntry(entry, { now = new Date() } = {}) {
  if (!entry || typeof entry !== "object") return { ok: false, reason: "no_entry" };
  if (entry.status !== "saved") return { ok: false, reason: "not_saved" };
  return { ok: true, entry: { ...entry, status: POSTED_STATUS, postedAt: now.toISOString() } };
}

/** Borradores con la marca, en el orden en que llegaron. */
export function postedJournalDrafts(drafts) {
  return (Array.isArray(drafts) ? drafts : []).filter((draft) => draft?.status === POSTED_STATUS);
}

/** Asientos guardados con la marca, en el orden en que llegaron. */
export function postedLedgerEntries(entries) {
  return (Array.isArray(entries) ? entries : []).filter((entry) => entry?.status === POSTED_STATUS);
}

// --- Exportación: valores decimales y CSV (mismo patrón que diot/exporter.js) ---

/** Centavos ("116000", escala 2) a texto decimal ("1160.00"). */
export function minorToDecimal(minor, scale = 2) {
  const digits = String(minor ?? "").replace(/^-/, "");
  if (!/^\d+$/.test(digits)) return "";
  const padded = digits.padStart(scale + 1, "0");
  return scale ? `${padded.slice(0, -scale)}.${padded.slice(-scale)}` : padded;
}

/** Celda CSV: entrecomilla si contiene `"`, `,` o salto de línea. */
export function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /["\n,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvRowsToText(rows) {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function journalLineRows(draft, accountLabel) {
  const lines = Array.isArray(draft?.lines) ? draft.lines : [];
  return lines.map((line) => {
    const amount = line?.amount?.minor ?? "";
    const decimal = minorToDecimal(amount);
    return [
      draft.draftId || "",
      draft.revision ?? "",
      draft.period || "",
      draft.businessRfc || "",
      draft.ruleId || "",
      accountLabel(line?.accountId || ""),
      line?.concept || "",
      line?.side === "debit" ? decimal : "",
      line?.side === "credit" ? decimal : "",
      draft.status || "",
      draft.postedAt || "",
    ];
  });
}

const JOURNAL_CSV_HEADERS = ["Borrador", "Revisión", "Periodo", "RFC", "Regla", "Cuenta", "Concepto", "Cargo", "Abono", "Estado", "Contabilizado el"];

/** CSV de pólizas contabilizadas (solo filas con la marca). */
export function buildPostedJournalCsv(drafts, { period = "", accountLabel = (accountId) => accountId } = {}) {
  const posted = postedJournalDrafts(drafts);
  const rows = [
    [`# ContaIA · Pólizas contabilizadas (marca local, no es un asiento en un ERP) · Periodo ${period || "sin periodo"}`],
    JOURNAL_CSV_HEADERS,
    ...posted.flatMap((draft) => journalLineRows(draft, accountLabel)),
  ];
  return { fileName: `contaia-polizas-contabilizadas-${period || "sin-periodo"}.csv`, content: csvRowsToText(rows), rowCount: posted.length };
}

const LEDGER_CSV_HEADERS = ["Folio", "Fecha", "Periodo", "Concepto", "Origen", "Cuenta", "Cargo", "Abono", "Estado", "Contabilizado el"];

function ledgerLineRows(entry, accountLabel) {
  const lines = Array.isArray(entry?.lines) ? entry.lines : [];
  return lines.map((line) => {
    // Las líneas del Libro guardan el importe como texto decimal
    // ("1160.00"); si el llamador aporta amountMinor en centavos se
    // convierte, si no se usa el texto tal cual.
    const decimal = line?.amountMinor !== undefined && line?.amountMinor !== null && line?.amountMinor !== ""
      ? minorToDecimal(line.amountMinor)
      : String(line?.amountText || "");
    return [
      entry.folio || "",
      entry.date || "",
      entry.period || "",
      line?.concept || entry.concept || "",
      entry.origin || "",
      accountLabel(line?.accountId || ""),
      line?.side === "debit" ? decimal : "",
      line?.side === "credit" ? decimal : "",
      entry.status || "",
      entry.postedAt || "",
    ];
  });
}

/** CSV de asientos contabilizados (solo filas con la marca). */
export function buildPostedLedgerCsv(entries, { period = "", accountLabel = (accountId) => accountId } = {}) {
  const posted = postedLedgerEntries(entries);
  const rows = [
    [`# ContaIA · Asientos contabilizados (marca local, no es un asiento en un ERP) · Periodo ${period || "sin periodo"}`],
    LEDGER_CSV_HEADERS,
    ...posted.flatMap((entry) => ledgerLineRows(entry, accountLabel)),
  ];
  return { fileName: `contaia-asientos-contabilizados-${period || "sin-periodo"}.csv`, content: csvRowsToText(rows), rowCount: posted.length };
}

// --- Exportación XLSX: especificaciones para buildAuditWorkbook* ---

function postedSummaryRows({ title, period, count, generatedAt }) {
  return [
    [title],
    ["Marca local de contabilizado: no crea un asiento en un ERP, no actualiza saldos y no valida ante el SAT."],
    [],
    ["Campo", "Valor", "Nota"],
    ["Generado", generatedAt, "Generado en este navegador"],
    ["Periodo", period || "Sin periodo", "Periodo de la exportación"],
    ["Contabilizadas", count, "Solo filas con la marca de contabilizado"],
  ];
}

function journalSheetRows(drafts, accountLabel) {
  const header = JOURNAL_CSV_HEADERS;
  const rows = postedJournalDrafts(drafts).flatMap((draft) => journalLineRows(draft, accountLabel));
  return { header, rows };
}

function ledgerSheetRows(entries, accountLabel) {
  const header = LEDGER_CSV_HEADERS;
  const rows = postedLedgerEntries(entries).flatMap((entry) => ledgerLineRows(entry, accountLabel));
  return { header, rows };
}

/** Especificación XLSX de pólizas contabilizadas (para buildAuditWorkbook). */
export function buildPostedJournalWorkbookSpec(drafts, { period = "", generatedAt = new Date().toISOString(), accountLabel = (accountId) => accountId } = {}) {
  const posted = postedJournalDrafts(drafts);
  const sheet = journalSheetRows(drafts, accountLabel);
  return {
    fileName: `contaia-polizas-contabilizadas-${period || "sin-periodo"}.xlsx`,
    generatedAt,
    sheets: [
      { name: "Resumen", headerRow: 4, widths: [28, 42, 74], rows: postedSummaryRows({ title: "ContaIA · Pólizas contabilizadas", period, count: posted.length, generatedAt }) },
      { name: "Pólizas", headerRow: 1, widths: [30, 10, 12, 16, 24, 30, 44, 16, 16, 14, 24], rows: [sheet.header, ...sheet.rows] },
    ],
  };
}

/** Especificación XLSX de asientos contabilizados (para buildAuditWorkbook). */
export function buildPostedLedgerWorkbookSpec(entries, { period = "", generatedAt = new Date().toISOString(), accountLabel = (accountId) => accountId } = {}) {
  const posted = postedLedgerEntries(entries);
  const sheet = ledgerSheetRows(entries, accountLabel);
  return {
    fileName: `contaia-asientos-contabilizados-${period || "sin-periodo"}.xlsx`,
    generatedAt,
    sheets: [
      { name: "Resumen", headerRow: 4, widths: [28, 42, 74], rows: postedSummaryRows({ title: "ContaIA · Asientos contabilizados", period, count: posted.length, generatedAt }) },
      { name: "Asientos", headerRow: 1, widths: [12, 12, 12, 44, 12, 30, 16, 16, 14, 24], rows: [sheet.header, ...sheet.rows] },
    ],
  };
}

export const __test = { journalLineRows, ledgerLineRows };
