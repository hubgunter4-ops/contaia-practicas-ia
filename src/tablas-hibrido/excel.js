// Creador de tablas híbrido — exportación XLSX con SheetJS (mismo enfoque que
// src/pagos-tabla/excel.js). La hoja lleva fórmulas vivas de totales (SUMA por
// columna), no valores pegados.

import { FIELDS } from "./table.js";

const PETROL = "123B43";
export const MONEY_FORMAT = "#,##0.00";

function columnName(index) {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function cellValueForXlsx(value) {
  return typeof value === "number" ? value : value;
}

export function buildTablasHibridoWorkbookSpec({ aoa = [], cols = [], template = "vacia", title = "", generatedAt = new Date() } = {}) {
  // Fase 6, Paso 9 — Ya no hay plantillas ni nombres de plantilla: la
  // hoja se llama "Tabla" (el nombre venía de TPL_NAMES).
  const templateName = "Tabla";
  const widths = cols.map((key) => {
    if (key === "uuid") return 38;
    if (FIELDS[key]?.kind === "money") return 15;
    return 20;
  });
  const firstDataRow = 3; // fila 1: título, fila 2: encabezado
  const lastDataRow = 2 + Math.max(0, aoa.length - 3);
  const totalsRow = aoa.length;
  const formulaRow = aoa.map((row, rowIndex) => {
    if (rowIndex !== totalsRow - 1) return row.map(cellValueForXlsx);
    return row.map((cell, colIndex) => {
      const key = cols[colIndex];
      if (FIELDS[key]?.sum) {
        const letter = columnName(colIndex);
        return { f: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})` };
      }
      return cellValueForXlsx(cell);
    });
  });
  return {
    title,
    templateName,
    generatedAt: generatedAt instanceof Date ? generatedAt.toISOString() : String(generatedAt),
    widths,
    sheets: [
      {
        name: templateName,
        rows: formulaRow,
        cols: widths.map((wch) => ({ wch })),
        headerRow: 2,
        titleRow: 1,
        moneyFormat: MONEY_FORMAT,
      },
    ],
    fileName: "tabla-hibrido.xlsx",
  };
}

function decorateSheet(worksheet, sheet) {
  const headerRow = sheet.headerRow || 2;
  const titleRow = sheet.titleRow || 1;
  const colCount = sheet.cols?.length || 0;
  const lastColLetter = columnName(Math.max(0, colCount - 1));
// Fase 4, Paso 11 — `sheet.merges` (combinaciones de la fila de
// temas de la ventana de Excel) se añaden a `!merges` junto con la
// combinación del título: antes se sobrescribían y solo quedaba el
// título. Sin merges en la especificación, el libro queda igual que
// antes.
  worksheet["!merges"] = [
    { s: { r: titleRow - 1, c: 0 }, e: { r: titleRow - 1, c: Math.max(0, colCount - 1) } },
    ...((sheet.merges ?? []).filter((merge) => merge && merge.s && merge.e)),
  ];
  const titleCell = worksheet[`A${titleRow}`];
  if (titleCell) {
    titleCell.s = {
      font: { bold: true, sz: 13, color: { rgb: PETROL } },
      alignment: { vertical: "center" },
    };
  }
  for (let col = 0; col < colCount; col += 1) {
    const cell = worksheet[`${columnName(col)}${headerRow}`];
    if (cell) {
      cell.s = {
        font: { bold: true, color: { rgb: "FFFFFF" } },
        fill: { patternType: "solid", fgColor: { rgb: PETROL } },
        alignment: { vertical: "center", wrapText: true },
      };
    }
  }
  worksheet["!autofilter"] = { ref: `A${headerRow}:${lastColLetter}${headerRow}` };
  worksheet["!freeze"] = { xSplit: 0, ySplit: headerRow };
  worksheet["!cols"] = sheet.cols || [];
}

// Fase 4, Paso 6 — Una hoja puede declarar sus columnas de
// moneda (`moneyCols`, índices de base cero): solo esas columnas
// llevan el formato de importe. Sin la lista se mantiene el
// comportamiento anterior (todas las celdas numéricas o con
// fórmula), para que la exportación de una sola hoja no cambie. La
// lista existe porque las hojas del libro de Pagos mezclan números
// que no son importes (la Parcialidad de Detalle, los conteos del
// Resumen) con importes: sin ella, una parcialidad se vería
// "1.00".
// Fase 4, Paso 9 — Y una hoja puede declarar celdas sueltas de
// moneda (`moneyCells`, pares [fila, columna] en índices de base
// cero sobre `rows`): solo esas celdas llevan el formato. La
// necesita el Resumen, que mezcla conteos e importes en la misma
// columna Valor: la columna entera no se puede formatear (los
// conteos se verían "15.00") y celda a celda sí (el total pagado
// y los importes de la distribución llevan el formato; los
// conteos y los porcentajes, no). Como `moneyCols`, solo se aplica
// a celdas con número o con fórmula.
function applyMoneyFormats(worksheet, sheet) {
  const rows = sheet.rows || [];
  const colCount = sheet.cols?.length || 0;
  const moneyCols = Array.isArray(sheet.moneyCols) ? new Set(sheet.moneyCols) : null;
  rows.forEach((row, rowIndex) => {
    const excelRow = rowIndex + 1;
    for (let col = 0; col < colCount; col += 1) {
      if (moneyCols !== null && !moneyCols.has(col)) continue;
      const cell = worksheet[`${columnName(col)}${excelRow}`];
      if (!cell) continue;
      const value = row[col];
      if (typeof value === "number" || (value && typeof value === "object" && "f" in value)) {
        cell.z = sheet.moneyFormat || MONEY_FORMAT;
      }
    }
  });
  if (Array.isArray(sheet.moneyCells)) {
    for (const [rowIndex, col] of sheet.moneyCells) {
      const cell = worksheet[`${columnName(col)}${rowIndex + 1}`];
      if (!cell) continue;
      const value = rows[rowIndex]?.[col];
      if (typeof value === "number" || (value && typeof value === "object" && "f" in value)) {
        cell.z = sheet.moneyFormat || MONEY_FORMAT;
      }
    }
  }
}

// Fase 4, Paso 6 — El libro multi-hoja: la especificación trae
// sus hojas ya construidas (el libro de Pagos trae cuatro, en
// orden fijo) y el escritor las acepta tal cual. Una
// especificación sin hojas, con una hoja sin nombre o con dos
// hojas del mismo nombre es un error de uso del llamador
// (TypeError), no un libro vacío o roto que Excel tenga que
// reparar al abrirlo: la especificación de una sola hoja que
// construye `buildTablasHibridoWorkbookSpec` sigue pasando igual.
export function buildTablasHibridoWorkbook(xlsx, spec) {
  if (!spec || !Array.isArray(spec.sheets) || spec.sheets.length === 0) {
    throw new TypeError(
      "buildTablasHibridoWorkbook espera una especificación con al menos una hoja (spec.sheets como lista no vacía).",
    );
  }
  const nombres = new Set();
  for (const sheet of spec.sheets) {
    if (!sheet || typeof sheet.name !== "string" || sheet.name === "") {
      throw new TypeError(
        "buildTablasHibridoWorkbook espera cada hoja con un nombre no vacío.",
      );
    }
    if (nombres.has(sheet.name)) {
      throw new TypeError(
        `buildTablasHibridoWorkbook espera nombres de hoja únicos: "${sheet.name}" está repetido.`,
      );
    }
    nombres.add(sheet.name);
  }
  const workbook = xlsx.utils.book_new();
  for (const sheet of spec.sheets || []) {
    const worksheet = xlsx.utils.aoa_to_sheet(sheet.rows || []);
    decorateSheet(worksheet, sheet);
    applyMoneyFormats(worksheet, sheet);
    xlsx.utils.book_append_sheet(workbook, worksheet, sheet.name);
  }
  return workbook;
}

export function buildTablasHibridoWorkbookDownload(xlsx, spec) {
  const workbook = buildTablasHibridoWorkbook(xlsx, spec);
  const bytes = xlsx.write(workbook, { bookType: "xlsx", type: "array" });
  return { bytes, fileName: spec.fileName || "tabla-hibrido.xlsx" };
}

export const __test = {
  columnName,
  cellValueForXlsx,
};
