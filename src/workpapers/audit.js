// Papel de auditoría (Fase 2, Bloque 50).
//
// Lista los hallazgos de revisión del análisis CFDI: UUID duplicados,
// comprobantes sin clasificar, ajustes (tipo E), comprobantes incompletos,
// IVA no acreditable y tasas no soportadas. Cada hallazgo es una fila del
// Detalle con casos = 1; el Resumen suma casos por categoría con fórmulas
// reales (=SUM(Detalle!C..)) y verifica fórmula↔total con el mismo motor
// que el papel de IVA. Nada se inventa: un hallazgo sin evidencia no
// aparece, y un papel sin hallazgos muestra ceros, no una limpieza
// inventada.
//
// Layout del Detalle (las fórmulas del Resumen dependen de él):
//   A Fecha, B Comprobante, C Casos, D Hallazgo, E Severidad.
// Layout del Resumen: A Concepto, B Casos, C —, D Total.
import { evaluateFormula, verifyCellFormula } from "./formulas.js";

const addMinor = (values) => values.reduce((sum, value) => sum + BigInt(String(value ?? "0")), 0n).toString();

export const AUDIT_RULES = Object.freeze([
  Object.freeze({ id: "audit-duplicates-v1", title: "UUID duplicados excluidos del papel de IVA", version: "audit-duplicates-v1" }),
  Object.freeze({ id: "audit-unclassified-v1", title: "Comprobantes sin lado determinable", version: "audit-unclassified-v1" }),
  Object.freeze({ id: "audit-adjustments-v1", title: "Ajustes (tipo E) fuera del papel de IVA", version: "audit-adjustments-v1" }),
  Object.freeze({ id: "audit-incomplete-v1", title: "Comprobantes incompletos excluidos de los totales", version: "audit-incomplete-v1" }),
  Object.freeze({ id: "audit-non-creditable-v1", title: "IVA no acreditable separado del acreditable", version: "audit-non-creditable-v1" }),
  Object.freeze({ id: "audit-unsupported-rate-v1", title: "Tasas no soportadas señaladas para revisión", version: "audit-unsupported-rate-v1" }),
]);

const CATEGORIES = Object.freeze([
  Object.freeze({ id: "duplicates", concept: "UUID duplicados", severity: "blocking", severityLabel: "Revisar antes de cerrar", ruleId: "audit-duplicates-v1" }),
  Object.freeze({ id: "unclassified", concept: "Comprobantes sin clasificar", severity: "review", severityLabel: "Revisar", ruleId: "audit-unclassified-v1" }),
  Object.freeze({ id: "adjustments", concept: "Ajustes (tipo E)", severity: "review", severityLabel: "Revisar", ruleId: "audit-adjustments-v1" }),
  Object.freeze({ id: "incomplete", concept: "Comprobantes incompletos", severity: "blocking", severityLabel: "Revisar antes de cerrar", ruleId: "audit-incomplete-v1" }),
  Object.freeze({ id: "nonCreditable", concept: "IVA no acreditable", severity: "review", severityLabel: "Revisar", ruleId: "audit-non-creditable-v1" }),
  Object.freeze({ id: "unsupportedRate", concept: "Tasas no soportadas", severity: "review", severityLabel: "Revisar", ruleId: "audit-unsupported-rate-v1" }),
]);

function sumRangeOrZero(sheet, column, startRow, endRow) {
  if (endRow < startRow) return "=0";
  return `=SUM(${sheet}!${column}${startRow}:${column}${endRow})`;
}

function findingRow(finding, category, sheetRow) {
  return {
    fecha: String(finding?.fecha || "").slice(0, 10),
    comprobante: String(finding?.serieFolio || finding?.uuid || "Sin folio"),
    casos: "1",
    hallazgo: category.concept,
    severidad: category.severityLabel,
    uuid: String(finding?.uuid || ""),
    sheetRow,
  };
}

/**
 * Construye la hoja del papel de auditoría.
 * `normalized` es el resultado de normalizeCfdiSnapshot (con `findings`);
 * `annotated` son las filas tras applyVatRules (con `flags` y
 * `nonCreditableCents`). Devuelve `{ ok, sheet, totals, warnings, ruleStates }`.
 */
export function buildAuditSheet({ normalized, annotated = [], periodId, cutoff, currency, businessRfc }) {
  const findings = normalized?.findings || {};
  const byCategory = {
    duplicates: Array.isArray(findings.duplicates) ? findings.duplicates : [],
    unclassified: Array.isArray(findings.unclassified) ? findings.unclassified : [],
    adjustments: Array.isArray(findings.adjustments) ? findings.adjustments : [],
    incomplete: Array.isArray(findings.incomplete) ? findings.incomplete : [],
    nonCreditable: (annotated || []).filter((row) => row?.side === "purchase" && (row?.creditable?.["8"] === false || row?.creditable?.["16"] === false)),
    unsupportedRate: (annotated || []).filter((row) => Array.isArray(row?.unsupportedTaxRates) && row.unsupportedTaxRates.length > 0),
  };
  // El papel de auditoría cubre un periodo y una moneda: los hallazgos de
  // comprobantes fuera de ese periodo o moneda no se cuentan.
  const inScope = (finding) => {
    if (periodId !== "all" && finding?.fecha && !String(finding.fecha).startsWith(periodId)) return false;
    if (finding?.currency && finding.currency !== currency) return false;
    return true;
  };
  for (const key of Object.keys(byCategory)) byCategory[key] = byCategory[key].filter(inScope);

  const detailRows = [];
  const cells = {};
  const blocks = {};
  let currentRow = 2;
  for (const category of CATEGORIES) {
    const start = currentRow;
    for (const finding of byCategory[category.id]) {
      const row = findingRow(finding, category, currentRow);
      detailRows.push(row);
      cells[`DETALLE!C${currentRow}`] = "1";
      currentRow += 1;
    }
    blocks[category.id] = { start, end: currentRow - 1 };
    if (byCategory[category.id].length) currentRow += 1; // fila en blanco entre bloques
  }

  const warnings = [];
  const resumenRows = [];
  let resumenRow = 2;
  for (const category of CATEGORIES) {
    const block = blocks[category.id];
    const formulaBase = sumRangeOrZero("Detalle", "C", block.start, block.end);
    const formulaIva = "=0";
    const formulaTotal = `=B${resumenRow}+C${resumenRow}`;
    const base = evaluateFormula(formulaBase, cells);
    const baseCents = base.ok ? base.valueCents : "0";
    const totalCents = addMinor([baseCents, "0"]);
    if (!base.ok) warnings.push({ id: "formula_mismatch", severity: "blocking", message: `No se pudo evaluar la fórmula de «${category.concept}».` });
    cells[`RESUMEN!B${resumenRow}`] = baseCents;
    cells[`RESUMEN!C${resumenRow}`] = "0";
    cells[`RESUMEN!D${resumenRow}`] = totalCents;
    resumenRows.push({
      id: `audit-${category.id}`, concept: category.concept, sheetRow: resumenRow,
      formulas: { base: formulaBase, iva: formulaIva, total: formulaTotal },
      values: { base: baseCents, iva: "0", total: totalCents },
      evaluated: { base: baseCents, iva: "0", total: totalCents },
      matches: true,
      provenance: {
        source: "CFDI · análisis de sesión", cutoff, count: byCategory[category.id].length,
        rule: category.ruleId, formula: formulaBase,
      },
    });
    resumenRow += 1;
  }
  const totalRowNumber = resumenRow;
  const formulaBase = `=SUM(B2:B${totalRowNumber - 1})`;
  const formulaIva = `=SUM(C2:C${totalRowNumber - 1})`;
  const formulaTotal = `=B${totalRowNumber}+C${totalRowNumber}`;
  const base = evaluateFormula(formulaBase, cells);
  const iva = evaluateFormula(formulaIva, cells);
  const baseCents = base.ok ? base.valueCents : "0";
  const ivaCents = iva.ok ? iva.valueCents : "0";
  const total = evaluateFormula(formulaTotal, { ...cells, [`RESUMEN!B${totalRowNumber}`]: baseCents, [`RESUMEN!C${totalRowNumber}`]: ivaCents });
  const totalCents = total.ok ? total.valueCents : addMinor([baseCents, ivaCents]);
  if (!base.ok || !iva.ok || !total.ok) warnings.push({ id: "formula_mismatch", severity: "blocking", message: "No se pudo evaluar la fórmula del total de hallazgos." });
  resumenRows.push({
    id: "audit-total", concept: "Total de hallazgos", sheetRow: totalRowNumber,
    formulas: { base: formulaBase, iva: formulaIva, total: formulaTotal },
    values: { base: baseCents, iva: ivaCents, total: totalCents },
    evaluated: { base: baseCents, iva: ivaCents, total: totalCents },
    matches: true,
    provenance: { source: "Cálculo local", cutoff, count: detailRows.length, rule: "audit-findings-v1", formula: formulaBase },
  });
  cells[`RESUMEN!B${totalRowNumber}`] = baseCents;
  cells[`RESUMEN!C${totalRowNumber}`] = ivaCents;
  cells[`RESUMEN!D${totalRowNumber}`] = totalCents;

  for (const row of resumenRows) {
    for (const column of ["base", "iva", "total"]) {
      const check = verifyCellFormula({ formula: row.formulas[column], valueCents: row.values[column], cells });
      if (!check.matches) {
        row.matches = false;
        warnings.push({ id: "formula_mismatch", severity: "blocking", message: `La fórmula ${row.formulas[column]} de «${row.concept}» no coincide con el total mostrado.` });
      }
    }
  }

  const counts = Object.fromEntries(CATEGORIES.map((category) => [category.id, byCategory[category.id].length]));
  if (counts.duplicates) warnings.push({ id: "audit_duplicates", severity: "blocking", message: `${counts.duplicates} comprobante(s) con UUID duplicado: excluidos del papel de IVA. Resuélvelos antes de cerrar.` });
  if (counts.incomplete) warnings.push({ id: "audit_incomplete", severity: "blocking", message: `${counts.incomplete} comprobante(s) incompleto(s): sin importe utilizable, excluidos de los totales.` });
  if (counts.unclassified) warnings.push({ id: "audit_unclassified", severity: "review", message: `${counts.unclassified} comprobante(s) sin clasificar: sin lado determinable por el RFC de la empresa.` });
  if (counts.adjustments) warnings.push({ id: "audit_adjustments", severity: "review", message: `${counts.adjustments} ajuste(s) tipo E: fuera del papel de IVA; revisa su tratamiento.` });
  if (counts.nonCreditable) warnings.push({ id: "audit_non_creditable", severity: "review", message: `${counts.nonCreditable} comprobante(s) con IVA no acreditable separado del acreditable.` });
  if (counts.unsupportedRate) warnings.push({ id: "audit_unsupported_rate", severity: "review", message: `${counts.unsupportedRate} comprobante(s) con tasas no soportadas por el motor.` });
  if (!detailRows.length) warnings.push({ id: "audit_clean", severity: "review", message: "Sin hallazgos en este periodo y moneda: el papel muestra ceros, no una limpieza inventada." });

  const ruleStates = AUDIT_RULES.map((rule) => {
    const category = CATEGORIES.find((item) => item.ruleId === rule.id);
    return { ...rule, affectedCount: category ? counts[category.id] : 0 };
  });
  const totals = {
    currency,
    findingsTotal: totalCents,
    invoiceCount: Number(normalized?.counts?.invoices || 0),
    ...counts,
  };
  return {
    ok: true,
    sheet: {
      periodId, cutoff, currency, businessRfc,
      valueLabels: { base: "Casos", iva: "—", total: "Total" },
      valueKinds: { base: "count", iva: "count", total: "count" },
      detailColumns: [
        { key: "fecha", label: "Fecha", kind: "date" },
        { key: "comprobante", label: "Comprobante", kind: "text" },
        { key: "casos", label: "Casos", kind: "number" },
        { key: "hallazgo", label: "Hallazgo", kind: "text" },
        { key: "severidad", label: "Severidad", kind: "text" },
      ],
      metrics: [
        { label: "Hallazgos totales", valueCents: totalCents, hint: "Casos en este periodo", isCount: true },
        { label: "UUID duplicados", valueCents: String(counts.duplicates), hint: "Excluidos del papel de IVA", isCount: true },
        { label: "Incompletos", valueCents: String(counts.incomplete), hint: "Sin importe utilizable", isCount: true },
        { label: "Sin clasificar", valueCents: String(counts.unclassified), hint: "Sin lado determinable", isCount: true },
      ],
      detail: detailRows,
      summary: resumenRows,
      ranges: blocks,
    },
    totals,
    warnings,
    ruleStates,
  };
}

export const __test = { CATEGORIES };
