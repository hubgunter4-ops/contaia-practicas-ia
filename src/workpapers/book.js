/**
 * Modelo `workpaper-book-v1`: el libro de trabajo como objeto serializable.
 *
 * Un libro reúne: metadatos (tipo, periodo, corte, moneda, RFC), la hoja
 * calculada por el motor (Resumen + Detalle con fórmulas evaluadas), la
 * procedencia por celda, las reglas aplicadas y sus advertencias, y el
 * estado de revisión. Solo lectura: nunca contabiliza, timbra ni presenta.
 *
 * Estados del libro:
 *   draft        construido, sin advertencias, sin confirmar
 *   needs_review construido con advertencias abiertas (o confirmado con ellas)
 *   ready        confirmado sin advertencias abiertas
 * Un libro confirmado con advertencias sigue en `needs_review`: nunca se
 * presenta como cerrado mientras haya algo pendiente de revisión.
 */

export const WORKPAPER_BOOK_VERSION = "workpaper-book-v1";

function bookId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  return `wp:${uuid || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;
}

export function computeBookStatus({ warnings, confirmed, confirmedWithWarnings }) {
  if (confirmed && (!warnings || warnings.length === 0)) return "ready";
  if (warnings && warnings.length > 0) return "needs_review";
  if (confirmedWithWarnings) return "needs_review";
  return "draft";
}

export function buildWorkpaperBook({ type = "vat", period, periodId, cutoff, currency, businessRfc, sheet, totals, warnings = [], ruleStates = [], sourceSummary = {}, fingerprint = "" }) {
  const allWarnings = [...warnings];
  const status = computeBookStatus({ warnings: allWarnings, confirmed: false });
  const now = new Date().toISOString();
  return Object.freeze({
    schemaVersion: WORKPAPER_BOOK_VERSION,
    id: bookId(),
    type,
    period: period || periodId,
    periodId,
    cutoff,
    currency,
    businessRfc,
    status,
    confirmed: false,
    confirmedWithWarnings: false,
    confirmedAt: null,
    createdAt: now,
    updatedAt: now,
    fingerprint,
    sheet,
    totals,
    warnings: allWarnings,
    ruleStates,
    sourceSummary,
    provenance: (sheet?.summary || []).map((row) => ({
      cell: `Resumen!D${row.sheetRow}`,
      formula: row.formulas.total,
      source: row.provenance.source,
      cutoff: row.provenance.cutoff,
      count: row.provenance.count,
      rule: row.provenance.rule,
      totalCents: row.values.total,
    })),
  });
}

export function confirmWorkpaperBook(book) {
  if (!book || typeof book !== "object") return book;
  const hasWarnings = Array.isArray(book.warnings) && book.warnings.length > 0;
  return Object.freeze({
    ...book,
    confirmed: true,
    confirmedWithWarnings: hasWarnings,
    confirmedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: hasWarnings ? "needs_review" : "ready",
  });
}

export function serializeWorkpaperBook(book) {
  return JSON.stringify(book);
}

export function parseWorkpaperBook(text) {
  let parsed = null;
  try { parsed = JSON.parse(String(text ?? "")); } catch { return null; }
  if (!parsed || parsed.schemaVersion !== WORKPAPER_BOOK_VERSION || typeof parsed.id !== "string") return null;
  if (!parsed.sheet || !parsed.totals || !Array.isArray(parsed.warnings)) return null;
  return parsed;
}

export const __test = { WORKPAPER_BOOK_VERSION };
