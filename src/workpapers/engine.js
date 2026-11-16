/**
 * WorkpaperEngine: autoridad de cálculo del papel de IVA.
 *
 * Todo en centavos enteros (strings BigInt). El IVA neto se deriva siempre
 * como trasladado − acreditable; nunca es un valor fijo.
 *
 * Estructura de la hoja (una moneda por libro):
 *   Detalle: una fila por comprobante (ventas y luego compras), con base e
 *     IVA por tasa (0/8/16%) y una columna de IVA no acreditable.
 *   Resumen: ventas y compras por tasa, IVA trasladado, IVA acreditable,
 *     IVA neto y totales; cada celda con fórmula evaluada y verificada.
 */

import { evaluateFormula, verifyCellFormula } from "./formulas.js";

const RATES = ["0", "8", "16"];
const DETAIL_COLUMNS = { base0: "C", iva0: "D", base8: "E", iva8: "F", base16: "G", iva16: "H", total: "I", nonCreditable: "J" };

function addMinor(values) {
  return values.reduce((sum, value) => sum + BigInt(String(value ?? "0")), 0n).toString();
}

function subtractMinor(left, right) {
  return (BigInt(String(left ?? "0")) - BigInt(String(right ?? "0"))).toString();
}

function sumRangeOrZero(sheet, column, startRow, endRow) {
  if (endRow < startRow) return "=0";
  return `=SUM(${sheet}!${column}${startRow}:${column}${endRow})`;
}

function detailRowValues(row) {
  const nonCreditable = ["8", "16"]
    .filter((rate) => row.creditable?.[rate] === false)
    .map((rate) => row.ivaByRate[rate]);
  return {
    base0: row.baseByRate["0"], iva0: row.ivaByRate["0"],
    base8: row.baseByRate["8"], iva8: row.creditable?.["8"] === false ? "0" : row.ivaByRate["8"],
    base16: row.baseByRate["16"], iva16: row.creditable?.["16"] === false ? "0" : row.ivaByRate["16"],
    total: row.totalCents,
    nonCreditable: addMinor(nonCreditable),
  };
}

/**
 * Construye la hoja del papel de IVA para un periodo y una moneda.
 * `rows` ya pasaron por `applyVatRules` (filas anotadas con `creditable`).
 * Devuelve `{ ok: true, sheet, totals, warnings }` o `{ ok: false, error }`.
 */
export function buildVatSheet({ rows, periodId, cutoff, currency, businessRfc }) {
  const selected = (rows || []).filter((row) => row.currency === currency && (periodId === "all" || row.periodId === periodId));
  if (!selected.length) return { ok: false, error: "sin_filas" };
  const sales = selected.filter((row) => row.side === "sale").sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const purchases = selected.filter((row) => row.side === "purchase").sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const detailRows = [];
  const cells = {};
  let currentRow = 2;
  const salesStart = currentRow;
  for (const row of sales) {
    const values = detailRowValues(row);
    detailRows.push({ ...row, sheetRow: currentRow, values });
    for (const [key, column] of Object.entries(DETAIL_COLUMNS)) cells[`DETALLE!${column}${currentRow}`] = values[key];
    currentRow += 1;
  }
  const salesEnd = currentRow - 1;
  currentRow += 1; // fila en blanco entre bloques
  const purchasesStart = currentRow;
  for (const row of purchases) {
    const values = detailRowValues(row);
    detailRows.push({ ...row, sheetRow: currentRow, values });
    for (const [key, column] of Object.entries(DETAIL_COLUMNS)) cells[`DETALLE!${column}${currentRow}`] = values[key];
    currentRow += 1;
  }
  const purchasesEnd = currentRow - 1;

  const rateColumn = { 0: { base: "C", iva: "D" }, 8: { base: "E", iva: "F" }, 16: { base: "G", iva: "H" } };
  const resumenDefs = [
    { id: "sales-16", concept: "Ventas gravadas 16%", side: "sale", rate: "16" },
    { id: "sales-8", concept: "Ventas gravadas 8%", side: "sale", rate: "8" },
    { id: "sales-0", concept: "Ventas tasa 0%", side: "sale", rate: "0" },
    { id: "purchases-16", concept: "Compras gravadas 16%", side: "purchase", rate: "16" },
    { id: "purchases-8", concept: "Compras gravadas 8%", side: "purchase", rate: "8" },
    { id: "purchases-0", concept: "Compras tasa 0%", side: "purchase", rate: "0" },
  ];
  const resumenRows = [];
  const warnings = [];
  let resumenRow = 2;
  for (const def of resumenDefs) {
    const columns = rateColumn[def.rate];
    const start = def.side === "sale" ? salesStart : purchasesStart;
    const end = def.side === "sale" ? salesEnd : purchasesEnd;
    const baseFormula = sumRangeOrZero("Detalle", columns.base, start, end);
    const ivaFormula = sumRangeOrZero("Detalle", columns.iva, start, end);
    const totalFormula = `=B${resumenRow}+C${resumenRow}`;
    const base = evaluateFormula(baseFormula, cells);
    const iva = evaluateFormula(ivaFormula, cells);
    const baseCents = base.ok ? base.valueCents : "0";
    const ivaCents = iva.ok ? iva.valueCents : "0";
    const totalCents = addMinor([baseCents, ivaCents]);
    if (!base.ok || !iva.ok) warnings.push({ id: "formula_mismatch", severity: "blocking", message: `No se pudo evaluar la fórmula de «${def.concept}».` });
    cells[`RESUMEN!B${resumenRow}`] = baseCents;
    cells[`RESUMEN!C${resumenRow}`] = ivaCents;
    cells[`RESUMEN!D${resumenRow}`] = totalCents;
    resumenRows.push({
      id: def.id, concept: def.concept, sheetRow: resumenRow, side: def.side, rate: def.rate,
      formulas: { base: baseFormula, iva: ivaFormula, total: totalFormula },
      values: { base: baseCents, iva: ivaCents, total: totalCents },
      evaluated: { base: baseCents, iva: ivaCents, total: totalCents },
      matches: true,
      provenance: {
        source: "CFDI · análisis de sesión", cutoff, count: def.side === "sale" ? sales.length : purchases.length,
        rule: "vat-rate-split-v1", formula: `${baseFormula} · ${ivaFormula}`,
      },
    });
    resumenRow += 1;
  }

  const aggregateRow = (id, concept, formulaBase, formulaIva, formulaTotal, provenanceFormula) => {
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
      provenance: { source: "Cálculo local", cutoff, count: selected.length, rule: "vat-rate-split-v1", formula: provenanceFormula },
    };
    cells[`RESUMEN!B${resumenRow}`] = baseCents;
    cells[`RESUMEN!C${resumenRow}`] = ivaCents;
    cells[`RESUMEN!D${resumenRow}`] = totalCents;
    resumenRows.push(row);
    resumenRow += 1;
    return row;
  };

  // Filas 8 y 9: IVA trasladado (C2:C4) e IVA acreditable (C5:C7).
  aggregateRow("output-vat", "IVA trasladado", "=SUM(B2:B4)", "=SUM(C2:C4)", "=B8+C8", "SUM de IVA de ventas por tasa");
  aggregateRow("input-vat", "IVA acreditable", "=SUM(B5:B7)", "=SUM(C5:C7)", "=B9+C9", "SUM de IVA acreditable de compras por tasa");
  // Fila 10: IVA neto = trasladado − acreditable (derivado, nunca fijo).
  const netRow = aggregateRow("net-vat", "IVA neto", "=0", "=C8-C9", "=B10+C10", "IVA trasladado − IVA acreditable");
  // Filas 11 y 12: totales de ventas y compras.
  aggregateRow("total-sales", "Total ventas", "=SUM(B2:B4)", "=SUM(C2:C4)", "=SUM(D2:D4)", "SUM de ventas por tasa");
  aggregateRow("total-purchases", "Total compras", "=SUM(B5:B7)", "=SUM(C5:C7)", "=SUM(D5:D7)", "SUM de compras por tasa");

  // Verificación final fórmula↔total en cada celda del Resumen.
  for (const row of resumenRows) {
    for (const column of ["base", "iva", "total"]) {
      const check = verifyCellFormula({ formula: row.formulas[column], valueCents: row.values[column], cells });
      if (!check.matches) {
        row.matches = false;
        warnings.push({ id: "formula_mismatch", severity: "blocking", message: `La fórmula ${row.formulas[column]} de «${row.concept}» no coincide con el total mostrado.` });
      }
    }
  }

  const outputVat = resumenRows.find((row) => row.id === "output-vat").values.iva;
  const inputVat = resumenRows.find((row) => row.id === "input-vat").values.iva;
  const netVat = netRow.values.iva;
  const totals = {
    currency,
    outputVat,
    inputVat,
    netVat,
    salesTotal: resumenRows.find((row) => row.id === "total-sales").values.total,
    purchasesTotal: resumenRows.find((row) => row.id === "total-purchases").values.total,
    salesBase: addMinor(resumenRows.filter((row) => row.side === "sale").map((row) => row.values.base)),
    purchasesBase: addMinor(resumenRows.filter((row) => row.side === "purchase").map((row) => row.values.base)),
    ieps: addMinor(selected.map((row) => row.iepsCents || "0")),
    ivaRetenido: addMinor(selected.map((row) => row.ivaRetenidoCents || "0")),
    invoiceCount: selected.length,
    salesCount: sales.length,
    purchasesCount: purchases.length,
  };
  // Defensa en profundidad: el IVA neto del libro es trasladado − acreditable.
  if (netVat !== subtractMinor(outputVat, inputVat)) {
    warnings.push({ id: "formula_mismatch", severity: "blocking", message: "El IVA neto no coincide con trasladado − acreditable." });
  }

  return {
    ok: true,
    sheet: {
      periodId, cutoff, currency, businessRfc,
      // Etiquetas y columnas que comparten la tabla de la UI y el XLSX.
      // El orden de `detailColumns` es el layout del Detalle: A Fecha,
      // B Comprobante, C Base 0%, D IVA 0%, E Base 8%, F IVA 8%, G Base 16%,
      // H IVA 16%, I Total, J IVA no acreditable, K Lado (solo lectura).
      valueLabels: { base: "Base", iva: "IVA", total: "Total" },
      valueKinds: { base: "money", iva: "money", total: "money" },
      detailColumns: [
        { key: "fecha", label: "Fecha", kind: "date" },
        { key: "serieFolio", label: "Comprobante", kind: "text" },
        { key: "base0Cents", label: "Base 0%", kind: "money" },
        { key: "iva0Cents", label: "IVA 0%", kind: "money" },
        { key: "base8Cents", label: "Base 8%", kind: "money" },
        { key: "iva8Cents", label: "IVA 8%", kind: "money" },
        { key: "base16Cents", label: "Base 16%", kind: "money" },
        { key: "iva16Cents", label: "IVA 16%", kind: "money" },
        { key: "totalCents", label: "Total", kind: "money" },
        { key: "nonCreditableCents", label: "IVA no acreditable", kind: "money" },
        { key: "sideLabel", label: "Lado", kind: "text" },
      ],
      metrics: [
        { label: "IVA trasladado", valueCents: outputVat, hint: "Ventas · IVA cobrado" },
        { label: "IVA acreditable", valueCents: inputVat, hint: "Compras · IVA acreditable" },
        { label: "IVA neto", valueCents: netVat, hint: "Trasladado − acreditable" },
        { label: "Total ventas", valueCents: resumenRows.find((row) => row.id === "total-sales").values.total, hint: `${sales.length} venta(s) · ${purchases.length} compra(s)` },
      ],
      detail: detailRows.map((row) => ({
        fecha: row.fecha, serieFolio: row.serieFolio, side: row.side, sheetRow: row.sheetRow,
        baseByRate: row.baseByRate, ivaByRate: { 0: row.values.iva0, 8: row.values.iva8, 16: row.values.iva16 },
        totalCents: row.totalCents, nonCreditableCents: row.values.nonCreditable, uuid: row.uuid,
        base0Cents: row.values.base0, iva0Cents: row.values.iva0,
        base8Cents: row.values.base8, iva8Cents: row.values.iva8,
        base16Cents: row.values.base16, iva16Cents: row.values.iva16,
        sideLabel: row.side === "sale" ? "Venta" : "Compra",
      })),
      summary: resumenRows,
      ranges: { salesStart, salesEnd, purchasesStart, purchasesEnd },
    },
    totals,
    warnings,
  };
}

export const __test = { RATES };
