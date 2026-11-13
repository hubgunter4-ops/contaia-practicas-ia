// Papel de caja (Fase 2, Bloque 50).
//
// Cobros y pagos de los complementos de pago (REP) del análisis CFDI. El
// lado se determina por el RFC de la empresa (normalizePayments): emisor
// del REP = quien cobra (cobro), receptor del REP = quien paga (pago).
// El flujo neto es cobros − pagos, derivado; el saldo insoluto pendiente
// es la suma de los saldos insolutos de los complementos. Los pagos sin
// factura relacionada se señalan para revisión, no se inventa su
// contraparte. Las facturas sin complemento de pago no aparecen aquí:
// este papel solo cubre cobros y pagos registrados en complementos.
//
// Layout del Detalle (las fórmulas del Resumen dependen de él):
//   A Fecha, B Documento relacionado, C Importe, D Saldo insoluto,
//   E Tipo, F Forma de pago.
// Layout del Resumen: A Concepto, B Importe, C Flujo, D Total.
import { evaluateFormula, verifyCellFormula } from "./formulas.js";

const addMinor = (values) => values.reduce((sum, value) => sum + BigInt(String(value ?? "0")), 0n).toString();

export const CASH_RULES = Object.freeze([
  Object.freeze({ id: "cash-side-v1", title: "Cobro o pago por el RFC de la empresa en el complemento", version: "cash-side-v1" }),
  Object.freeze({ id: "cash-matched-v1", title: "Pagos sin factura relacionada señalados para revisión", version: "cash-matched-v1" }),
  Object.freeze({ id: "cash-currency-v1", title: "Un papel, una moneda: nunca se mezclan divisas", version: "cash-currency-v1" }),
]);

function sumRangeOrZero(sheet, column, startRow, endRow) {
  if (endRow < startRow) return "=0";
  return `=SUM(${sheet}!${column}${startRow}:${column}${endRow})`;
}

/**
 * Construye la hoja del papel de caja.
 * `payments` es el resultado de normalizePayments; `unclassified` son los
 * pagos sin lado determinable y `excludedCurrencyCount` los pagos en otra
 * moneda que quedaron fuera de este papel. Devuelve
 * `{ ok, sheet, totals, warnings, ruleStates }`.
 */
export function buildCashSheet({ payments, unclassified = [], excludedCurrencyCount = 0, periodId, cutoff, currency, businessRfc }) {
  const normalized = payments || [];
  const selected = normalized.filter((row) => row.currency === currency && (periodId === "all" || String(row.fecha || "").startsWith(periodId)));
  if (!selected.length) return { ok: false, error: "sin_filas" };
  const inflows = selected.filter((row) => row.side === "inflow").sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const outflows = selected.filter((row) => row.side === "outflow").sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const detailRows = [];
  const cells = {};
  let currentRow = 2;
  const inflowStart = currentRow;
  for (const row of inflows) {
    detailRows.push({
      fecha: String(row.fecha || "").slice(0, 10), documento: row.docRelacionado || row.uuid || "Sin documento",
      importeCents: row.importeCents, saldoInsolutoCents: row.saldoInsolutoCents,
      tipo: "Cobro", formaPago: row.formaPago || "Sin forma de pago", matched: row.matched, uuid: row.uuid, sheetRow: currentRow,
    });
    cells[`DETALLE!C${currentRow}`] = row.importeCents;
    cells[`DETALLE!D${currentRow}`] = row.saldoInsolutoCents;
    currentRow += 1;
  }
  const inflowEnd = currentRow - 1;
  if (inflows.length) currentRow += 1; // fila en blanco entre bloques
  const outflowStart = currentRow;
  for (const row of outflows) {
    detailRows.push({
      fecha: String(row.fecha || "").slice(0, 10), documento: row.docRelacionado || row.uuid || "Sin documento",
      importeCents: row.importeCents, saldoInsolutoCents: row.saldoInsolutoCents,
      tipo: "Pago", formaPago: row.formaPago || "Sin forma de pago", matched: row.matched, uuid: row.uuid, sheetRow: currentRow,
    });
    cells[`DETALLE!C${currentRow}`] = row.importeCents;
    cells[`DETALLE!D${currentRow}`] = row.saldoInsolutoCents;
    currentRow += 1;
  }
  const outflowEnd = currentRow - 1;

  const warnings = [];
  const resumenRows = [];
  let resumenRow = 2;
  const summaryRow = (id, concept, formulaBase, formulaIva, formulaTotal, provenance) => {
    const base = evaluateFormula(formulaBase, cells);
    const iva = evaluateFormula(formulaIva, cells);
    const baseCents = base.ok ? base.valueCents : "0";
    const ivaCents = iva.ok ? iva.valueCents : "0";
    const total = evaluateFormula(formulaTotal, { ...cells, [`RESUMEN!B${resumenRow}`]: baseCents, [`RESUMEN!C${resumenRow}`]: ivaCents });
    const totalCents = total.ok ? total.valueCents : addMinor([baseCents, ivaCents]);
    if (!base.ok || !iva.ok || !total.ok) warnings.push({ id: "formula_mismatch", severity: "blocking", message: `No se pudo evaluar la fórmula de «${concept}».` });
    const row = {
      id, concept, sheetRow: resumenRow,
      formulas: { base: formulaBase, iva: formulaIva, total: formulaTotal },
      values: { base: baseCents, iva: ivaCents, total: totalCents },
      evaluated: { base: baseCents, iva: ivaCents, total: totalCents },
      matches: true,
      provenance: { source: "Complementos de pago · análisis de sesión", cutoff, count: selected.length, rule: "cash-side-v1", formula: `${formulaBase} · ${formulaIva}` },
      ...provenance,
    };
    cells[`RESUMEN!B${resumenRow}`] = baseCents;
    cells[`RESUMEN!C${resumenRow}`] = ivaCents;
    cells[`RESUMEN!D${resumenRow}`] = totalCents;
    resumenRows.push(row);
    resumenRow += 1;
    return row;
  };

  const inflowRow = summaryRow("cash-inflow", "Cobros (complementos de pago)", sumRangeOrZero("Detalle", "C", inflowStart, inflowEnd), "=0", `=B${resumenRow}+C${resumenRow}`);
  const outflowRow = summaryRow("cash-outflow", "Pagos (complementos de pago)", sumRangeOrZero("Detalle", "C", outflowStart, outflowEnd), "=0", `=B${resumenRow}+C${resumenRow}`);
  // Flujo neto = cobros − pagos, en la columna de flujo (total de cada bloque).
  const netRow = summaryRow("cash-net", "Flujo neto", "=0", `=D${inflowRow.sheetRow}-D${outflowRow.sheetRow}`, `=B${resumenRow}+C${resumenRow}`);
  const sumExpr = (start, end) => (end < start ? "0" : `SUM(Detalle!D${start}:D${end})`);
  const pendingBase = `=${sumExpr(inflowStart, inflowEnd)}+${sumExpr(outflowStart, outflowEnd)}`;
  summaryRow("cash-pending", "Saldo insoluto pendiente", pendingBase, "=0", `=B${resumenRow}+C${resumenRow}`);

  for (const row of resumenRows) {
    for (const column of ["base", "iva", "total"]) {
      const check = verifyCellFormula({ formula: row.formulas[column], valueCents: row.values[column], cells });
      if (!check.matches) {
        row.matches = false;
        warnings.push({ id: "formula_mismatch", severity: "blocking", message: `La fórmula ${row.formulas[column]} de «${row.concept}» no coincide con el total mostrado.` });
      }
    }
  }

  const unmatched = selected.filter((row) => !row.matched);
  if (unmatched.length) warnings.push({ id: "cash_unmatched", severity: "review", message: `${unmatched.length} pago(s) sin factura relacionada en esta sesión: el importe se cuenta, la contraparte queda pendiente de revisión.` });
  if (unclassified.length) warnings.push({ id: "cash_unclassified", severity: "review", message: `${unclassified.length} pago(s) sin lado determinable por el RFC de la empresa: excluidos de los totales.` });
  if (excludedCurrencyCount) warnings.push({ id: "cash_currency", severity: "review", message: `${excludedCurrencyCount} pago(s) en otra moneda quedaron fuera de este papel (${currency}).` });

  const inflowTotal = inflowRow.values.total;
  const outflowTotal = outflowRow.values.total;
  const netFlow = netRow.values.iva;
  const pendingBalance = resumenRows.find((row) => row.id === "cash-pending").values.total;
  // Defensa en profundidad: el flujo neto es cobros − pagos.
  if (netFlow !== addMinor([inflowTotal, `-${outflowTotal}`])) {
    warnings.push({ id: "formula_mismatch", severity: "blocking", message: "El flujo neto no coincide con cobros − pagos." });
  }

  const ruleStates = CASH_RULES.map((rule) => ({
    ...rule,
    affectedCount: rule.id === "cash-side-v1" ? selected.length : rule.id === "cash-matched-v1" ? unmatched.length : selected.length,
  }));
  const totals = {
    currency,
    inflowTotal, outflowTotal, netFlow, pendingBalance,
    paymentCount: selected.length, inflowCount: inflows.length, outflowCount: outflows.length,
  };
  return {
    ok: true,
    sheet: {
      periodId, cutoff, currency, businessRfc,
      valueLabels: { base: "Importe", iva: "Flujo", total: "Total" },
      valueKinds: { base: "money", iva: "money", total: "money" },
      detailColumns: [
        { key: "fecha", label: "Fecha", kind: "date" },
        { key: "documento", label: "Documento relacionado", kind: "text" },
        { key: "importeCents", label: "Importe", kind: "money" },
        { key: "saldoInsolutoCents", label: "Saldo insoluto", kind: "money" },
        { key: "tipo", label: "Tipo", kind: "text" },
        { key: "formaPago", label: "Forma de pago", kind: "text" },
      ],
      metrics: [
        { label: "Cobros", valueCents: inflowTotal, hint: `${inflows.length} complemento(s) de pago` },
        { label: "Pagos", valueCents: outflowTotal, hint: `${outflows.length} complemento(s) de pago` },
        { label: "Flujo neto", valueCents: netFlow, hint: "Cobros − pagos" },
        { label: "Saldo insoluto", valueCents: pendingBalance, hint: "Pendiente por cobrar o pagar" },
      ],
      detail: detailRows,
      summary: resumenRows,
      ranges: { inflowStart, inflowEnd, outflowStart, outflowEnd },
    },
    totals,
    warnings,
    ruleStates,
  };
}

export const __test = { CASH_RULES };
