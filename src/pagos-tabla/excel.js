// ContaIA · Tablas de complementos de pago — exportador XLSX.
//
// Genera un .xlsx real con SheetJS (la misma dependencia que CFDI y
// Papeles): hoja "Complementos de pago" con las 14 columnas de la lista
// de trabajo más las de apoyo, fórmulas reales en Diferencia y Estado,
// fila de totales con SUM, hoja "Resumen" con totales enlazados por
// fórmula y hoja "Instrucciones". Encabezados en petróleo #123B43,
// filtros y panel congelado, como el resto de exportadores de ContaIA.

import {
  PAYMENT_TABLE_ALL_COLUMNS,
  PAYMENT_TABLE_COLUMNS,
  arithmeticDifference,
  rowStatus,
  summarizePaymentRows,
  toMoneyNumber,
} from "./table.js";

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

const MONEY_FORMAT = "#,##0.00";

function moneyCellValue(value) {
  const parsed = toMoneyNumber(value);
  return parsed === null ? "" : parsed;
}

export function buildPaymentTableWorkbookSpec(rows = [], { generatedAt = new Date().toISOString(), title = "Complementos de pago" } = {}) {
  const header = PAYMENT_TABLE_ALL_COLUMNS.map((column) => column.label);
  const dataRows = rows.map((row) => {
    const values = PAYMENT_TABLE_COLUMNS.map((column) => {
      const raw = row?.[column.key];
      if (column.kind === "money") return moneyCellValue(raw);
      if (column.kind === "date") return raw ? String(raw).slice(0, 10) : "";
      return raw === null || raw === undefined ? "" : String(raw);
    });
    values.push(row?.uuidComplemento ?? "", row?.moneda ?? "MXN", "", "");
    return values;
  });
  const firstDataRow = 2;
  const lastDataRow = 1 + dataRows.length;
  const totalsRowNumber = lastDataRow + 1;
  // Índices (0-based) de columnas de importe en la hoja:
  // montoTotal=4(E), baseIVA16=5(F), impuestoIVA16=6(G),
  // saldoAnterior=11(L), importePagado=12(M), saldoInsoluto=13(N),
  // diferencia=16(Q), estado=17(R).
  const moneyIndexes = [4, 5, 6, 11, 12, 13, 16];
  const totalsRow = header.map((_, index) => {
    if (index === 0) return "TOTALES";
    if (moneyIndexes.includes(index) && dataRows.length > 0) return "";
    return "";
  });
  const formulaCells = [];
  dataRows.forEach((_, rowIndex) => {
    const sheetRow = firstDataRow + rowIndex;
    // Diferencia = Saldo anterior (L) − Pagado (M) − Insoluto (N).
    formulaCells.push({
      address: `Q${sheetRow}`,
      formula: `L${sheetRow}-M${sheetRow}-N${sheetRow}`,
      value: arithmeticDifference(rows[rowIndex]) ?? 0,
      numberFormat: MONEY_FORMAT,
    });
    formulaCells.push({
      address: `R${sheetRow}`,
      formula: `IF(ABS(Q${sheetRow})<=0.01,"OK","Revisar")`,
      value: rowStatus(rows[rowIndex]),
      numberFormat: "General",
    });
  });
  if (dataRows.length > 0) {
    for (const index of moneyIndexes) {
      const letter = columnName(index);
      formulaCells.push({
        address: `${letter}${totalsRowNumber}`,
        formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`,
        value: summarizePaymentRows(rows)[PAYMENT_TABLE_COLUMNS[index]?.key] ?? summarizePaymentRows(rows).diferenciaTotal ?? 0,
        numberFormat: MONEY_FORMAT,
      });
    }
  }
  const summary = summarizePaymentRows(rows);
  const resumenRows = [
    ["ContaIA · Tablas de complementos de pago"],
    ["Hoja de trabajo local para revisión; no es declaración ni presentación ante el SAT."],
    [],
    ["Campo", "Valor", "Nota"],
    ["Generado", generatedAt, "Generado en este navegador"],
    ["Filas", summary.count, "Una fila por parcialidad (DoctoRelacionado)"],
    ["Monto total (suma)", summary.montoTotal ?? "", "Suma de la columna Monto total"],
    ["Base IVA 16% (suma)", summary.baseIVA16 ?? "", "Suma de Total trasladado Base IVA 16%"],
    ["Impuesto IVA 16% (suma)", summary.impuestoIVA16 ?? "", "Suma de Total trasladados Impuesto IVA 16%"],
    ["Saldo anterior (suma)", summary.saldoAnterior ?? "", "Suma de Importe Saldo anterior"],
    ["Importe pagado (suma)", summary.importePagado ?? "", "Suma de Importe pagado"],
    ["Saldo insoluto (suma)", summary.saldoInsoluto ?? "", "Suma de Importe Saldo Insoluto"],
    ["Diferencia total", summary.diferenciaTotal ?? "", "Saldo anterior − Pagado − Insoluto, por fila"],
    ["Filas con diferencia", summary.withDifference, "Estado «Revisar» en la hoja principal"],
  ];
  const instruccionesRows = [
    ["ContaIA · Instrucciones — Tablas de complementos de pago"],
    [],
    ["Columna", "Origen en el CFDI tipo P", "Nota"],
    ["Fecha de emisión", "Comprobante/@Fecha del complemento", "Fecha de emisión del complemento de pago."],
    ["RFC del Emisor", "Emisor/@Rfc", "RFC de quien emite el complemento."],
    ["Razón Social del Emisor", "Emisor/@Nombre", "Nombre o razón social del emisor."],
    ["Fecha del pago", "Pago/@FechaPago", "Fecha en que se realizó el pago."],
    ["Monto total", "Pago/@Monto (o Totales/@MontoTotalPagado)", "Monto del nodo Pago."],
    ["Total trasladado Base IVA 16%", "DoctoRelacionado/ImpuestosDR/TrasladoDR/@BaseDR (tasa 0.16)", "Base trasladada por parcialidad."],
    ["Total trasladados Impuesto IVA 16%", "DoctoRelacionado/ImpuestosDR/TrasladoDR/@ImporteDR (tasa 0.16)", "Impuesto trasladado por parcialidad."],
    ["ID del documento", "DoctoRelacionado/@IdDocumento", "UUID de la factura relacionada."],
    ["Serie", "DoctoRelacionado/@Serie", "Serie de la factura relacionada."],
    ["Folio", "DoctoRelacionado/@Folio", "Folio de la factura relacionada."],
    ["No. de Parcialidad", "DoctoRelacionado/@NumParcialidad", "Número de parcialidad del pago."],
    ["Importe Saldo anterior", "DoctoRelacionado/@ImpSaldoAnt", "Saldo antes del pago."],
    ["Importe pagado", "DoctoRelacionado/@ImpPagado", "Importe pagado en esta parcialidad."],
    ["Importe Saldo Insoluto", "DoctoRelacionado/@ImpSaldoInsoluto", "Saldo que queda después del pago."],
    ["Diferencia aritmética", "Fórmula: Saldo anterior − Pagado − Insoluto", "Debe ser 0.00; si no, la fila queda en «Revisar»."],
    ["Estado", "Fórmula: OK si |diferencia| ≤ 0.01", "Revisa las filas en «Revisar» antes de usar la tabla."],
    [],
    ["Cómo se creó", "La tabla puede venir del análisis CFDI de la sesión, de captura manual o de una respuesta de Nora que la persona revisó y confirmó. Nora no escribe el archivo por su cuenta."],
  ];
  const period = rows.map((row) => String(row?.fechaPago || row?.fechaEmision || "").slice(0, 7)).find(Boolean) || "revision";
  return {
    fileName: `contaia-complementos-pago-${period}.xlsx`,
    generatedAt,
    title,
    sheets: [
      {
        name: "Complementos de pago", headerRow: 1,
        widths: PAYMENT_TABLE_ALL_COLUMNS.map((column) => column.width),
        rows: dataRows.length > 0 ? [header, ...dataRows, totalsRow] : [header],
        formulaCells,
        moneyColumns: new Set(moneyIndexes),
        totalsRowNumber: dataRows.length > 0 ? totalsRowNumber : null,
      },
      { name: "Resumen", headerRow: 4, widths: [30, 20, 58], rows: resumenRows, formulaCells: [], moneyColumns: new Set() },
      { name: "Instrucciones", headerRow: 3, widths: [30, 52, 52], rows: instruccionesRows, formulaCells: [], moneyColumns: new Set() },
    ],
  };
}

function decorateSheet(sheet, spec) {
  sheet["!cols"] = spec.widths.map((wch) => ({ wch }));
  if (spec.rows.length && spec.rows[0].length) {
    const lastColumn = columnName(spec.rows[0].length - 1);
    const lastRow = spec.totalsRowNumber ? spec.totalsRowNumber : spec.rows.length;
    sheet["!autofilter"] = { ref: `A${spec.headerRow}:${lastColumn}${lastRow}` };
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
      if (cell && typeof cell.v === "number") cell.z = MONEY_FORMAT;
    }
  }
  if (spec.totalsRowNumber) {
    const totalRow = spec.rows[spec.totalsRowNumber - 1] || [];
    totalRow.forEach((_, index) => {
      const cell = sheet[`${columnName(index)}${spec.totalsRowNumber}`];
      if (cell) cell.s = { font: { bold: true }, fill: { fgColor: { rgb: "E4E6D8" } } };
    });
  }
}

export function buildPaymentTableWorkbook(xlsx, spec) {
  const utils = xlsx?.utils || xlsx?.default?.utils;
  if (!utils?.book_new || !utils?.aoa_to_sheet || !utils?.book_append_sheet) throw new Error("No se pudo iniciar el generador local de hojas de cálculo.");
  const workbook = utils.book_new();
  for (const sheetSpec of spec.sheets) {
    const sheet = utils.aoa_to_sheet(sheetSpec.rows);
    decorateSheet(sheet, sheetSpec);
    utils.book_append_sheet(workbook, sheet, sheetSpec.name);
  }
  workbook.Props = {
    Title: "ContaIA · Tablas de complementos de pago",
    Subject: "Tabla Excel de complementos de pago para revisión",
    Author: "ContaIA",
    Comments: "Hoja de trabajo local; no es declaración ni presentación ante el SAT.",
  };
  return workbook;
}

export function buildPaymentTableWorkbookDownload(xlsx, spec) {
  const write = xlsx?.write || xlsx?.default?.write;
  if (typeof write !== "function") throw new Error("No se pudo iniciar la descarga XLSX local.");
  const workbook = buildPaymentTableWorkbook(xlsx, spec);
  return write(workbook, { bookType: "xlsx", type: "array", compression: true });
}

export const __test = { columnName, moneyCellValue };
