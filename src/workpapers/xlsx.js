// Exportador XLSX real para Papeles de trabajo (Fase 2, Bloque 50).
//
// Genera un .xlsx válido con SheetJS (la misma dependencia que ya usa el
// Analizador CFDI): las celdas de totales del Resumen llevan FÓRMULAS
// REALES (=SUM(Detalle!...), =B8+C8...) con su valor calculado en caché,
// así Excel y LibreOffice recalculan al abrir. No es un CSV renombrado:
// el archivo es un ZIP OOXML con hojas Resumen, Detalle y Procedencia.
//
// Los importes del motor viven en centavos enteros; en el XLSX se escriben
// en pesos con formato #,##0.00. Las fórmulas del motor son agnósticas a la
// unidad: suman las celdas del Detalle, así que en pesos cuadran igual que
// en centavos. Los conteos (papel de auditoría) se escriben como números
// enteros, sin dividir entre 100 (ver `valueKinds` de cada hoja).

const centsToPesos = (cents) => Number(BigInt(String(cents ?? "0"))) / 100;

function columnName(index) {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function summaryCellValue(valueCents, kind) {
  if (kind === "count") return Number(BigInt(String(valueCents ?? "0")));
  return centsToPesos(valueCents);
}

function detailCellValue(row, column) {
  const raw = row?.[column.key];
  if (column.kind === "money") return centsToPesos(raw);
  if (column.kind === "number") return Number(BigInt(String(raw ?? "0")));
  if (column.kind === "date") return String(raw || "").slice(0, 10);
  return raw === null || raw === undefined ? "" : String(raw);
}

function detailColumnWidth(column) {
  if (column.kind === "money") return 18;
  if (column.kind === "number") return 10;
  if (column.kind === "date") return 14;
  return 30;
}

export function buildWorkpaperWorkbookSpec(book) {
  const sheet = book?.sheet || {};
  const labels = sheet.valueLabels || { base: "Base", iva: "IVA", total: "Total" };
  const kinds = sheet.valueKinds || { base: "money", iva: "money", total: "money" };
  const columns = Array.isArray(sheet.detailColumns) ? sheet.detailColumns : [];
  const summaryRows = Array.isArray(sheet.summary) ? sheet.summary : [];
  const detailRows = Array.isArray(sheet.detail) ? sheet.detail : [];
  const provenance = Array.isArray(book?.provenance) ? book.provenance : [];
  const period = String(book?.periodId || "revision").replace(/[^a-z0-9_-]/gi, "-");
  const type = String(book?.type || "vat");

  const resumenHeader = ["Concepto", labels.base, labels.iva, labels.total, "Fórmula", "Verificación"];
  const resumenRows = summaryRows.map((row) => [
    row.concept,
    summaryCellValue(row.values?.base, kinds.base),
    summaryCellValue(row.values?.iva, kinds.iva),
    summaryCellValue(row.values?.total, kinds.total),
    row.formulas?.total || "",
    row.matches ? "✓ Cuadra" : "⚠ Revisar",
  ]);
  // Celdas con fórmula real: columnas B/C/D de cada fila del Resumen.
  const formulaCells = [];
  summaryRows.forEach((row, index) => {
    const sheetRow = index + 2;
    for (const [columnIndex, key] of [[1, "base"], [2, "iva"], [3, "total"]]) {
      const formula = row.formulas?.[key];
      if (typeof formula === "string" && formula.startsWith("=")) {
        formulaCells.push({
          address: `${columnName(columnIndex)}${sheetRow}`,
          formula: formula.slice(1),
          value: summaryCellValue(row.values?.[key], kinds[key]),
          numberFormat: kinds[key] === "money" ? "#,##0.00" : "0",
        });
      }
    }
  });

  const detailHeader = columns.map((column) => column.label);
  // El Detalle conserva la posición de cada fila (`sheetRow`, fila 2 en
  // adelante) con sus huecos entre bloques: las fórmulas del Resumen
  // apuntan a esos rangos y un Detalle consecutivo las rompería.
  const detailData = [];
  for (const row of detailRows) {
    const index = Math.max(0, (Number(row.sheetRow) || detailData.length + 2) - 2);
    detailData[index] = columns.map((column) => detailCellValue(row, column));
  }
  for (let index = 0; index < detailData.length; index += 1) {
    if (!detailData[index]) detailData[index] = columns.map(() => "");
  }
  const moneyColumns = new Set(columns.map((column, index) => (column.kind === "money" ? index : -1)).filter((index) => index >= 0));

  const provenanceHeader = ["Celda", "Fórmula", "Fuente", "Corte", "Comprobantes", "Regla", "Total"];
  const provenanceRows = provenance.map((item) => [
    item.cell, item.formula, item.source, item.cutoff || "—", item.count, item.rule, centsToPesos(item.totalCents),
  ]);

  const resumenMoneyColumns = new Set(
    [[1, kinds.base], [2, kinds.iva], [3, kinds.total]].filter(([, kind]) => kind === "money").map(([index]) => index),
  );

  return {
    fileName: `contaia-papel-${type}-${period}.xlsx`,
    generatedAt: new Date().toISOString(),
    sheets: [
      {
        name: "Resumen", headerRow: 1, widths: [44, 18, 18, 18, 48, 14],
        rows: [resumenHeader, ...resumenRows], formulaCells, moneyColumns: resumenMoneyColumns,
      },
      {
        name: "Detalle", headerRow: 1, widths: columns.map(detailColumnWidth),
        rows: [detailHeader, ...detailData], formulaCells: [], moneyColumns,
      },
      {
        name: "Procedencia", headerRow: 1, widths: [12, 48, 36, 14, 14, 26, 18],
        rows: [provenanceHeader, ...provenanceRows], formulaCells: [], moneyColumns: new Set([6]),
      },
    ],
  };
}

function decorateSheet(sheet, spec) {
  sheet["!cols"] = spec.widths.map((wch) => ({ wch }));
  if (spec.rows.length && spec.rows[0].length) {
    const lastColumn = columnName(spec.rows[0].length - 1);
    sheet["!autofilter"] = { ref: `A${spec.headerRow}:${lastColumn}${spec.rows.length}` };
    sheet["!freeze"] = { xSplit: 0, ySplit: spec.headerRow };
  }
  const header = spec.rows[spec.headerRow - 1] || [];
  header.forEach((_, index) => {
    const cell = sheet[`${columnName(index)}${spec.headerRow}`];
    if (cell) cell.s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "123B43" } } };
  });
  for (const formulaCell of spec.formulaCells || []) {
    sheet[formulaCell.address] = { t: "n", f: formulaCell.formula, v: formulaCell.value, z: formulaCell.numberFormat };
  }
  for (const [rowIndex, row] of spec.rows.entries()) {
    if (rowIndex === spec.headerRow - 1) continue;
    const sheetRow = rowIndex + 1;
    for (const columnIndex of spec.moneyColumns || []) {
      const address = `${columnName(columnIndex)}${sheetRow}`;
      const cell = sheet[address];
      if (cell && typeof cell.v === "number") cell.z = "#,##0.00";
    }
  }
}

export function buildWorkpaperWorkbook(xlsx, spec) {
  const utils = xlsx?.utils || xlsx?.default?.utils;
  if (!utils?.book_new || !utils?.aoa_to_sheet || !utils?.book_append_sheet) throw new Error("No se pudo iniciar el generador local de hojas de cálculo.");
  const workbook = utils.book_new();
  for (const sheetSpec of spec.sheets) {
    const sheet = utils.aoa_to_sheet(sheetSpec.rows);
    decorateSheet(sheet, sheetSpec);
    utils.book_append_sheet(workbook, sheet, sheetSpec.name);
  }
  workbook.Props = {
    Title: "ContaIA · Papel de trabajo",
    Subject: "Papel de trabajo local para revisión fiscal",
    Author: "ContaIA",
    Comments: "No es dictamen, declaración ni presentación ante el SAT.",
  };
  return workbook;
}

export function buildWorkpaperWorkbookDownload(xlsx, spec) {
  const write = xlsx?.write || xlsx?.default?.write;
  if (typeof write !== "function") throw new Error("No se pudo iniciar la descarga XLSX local.");
  const workbook = buildWorkpaperWorkbook(xlsx, spec);
  return write(workbook, { bookType: "xlsx", type: "array", compression: true });
}

export const __test = { centsToPesos, detailCellValue, summaryCellValue };
