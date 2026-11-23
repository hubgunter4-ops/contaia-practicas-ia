// ContaIA · Tablas de complementos de pago — núcleo de la tabla.
//
// Creador de tablas Excel para complementos de pago (CFDI tipo P) con las
// columnas exactas de la lista de trabajo de Aurea (foto 2026-11-23):
// Fecha de emisión, RFC y razón social del emisor, fecha del pago, monto
// total, base e impuesto IVA 16% trasladados, IdDocumento con Serie y
// Folio, número de parcialidad, saldo anterior, importe pagado y saldo
// insoluto.
//
// La tabla se puede llenar de tres formas, siempre revisable antes de
// exportar: (1) desde el análisis CFDI de la sesión (pagos ya parseados),
// (2) a mano, fila por fila, y (3) desde una respuesta de Nora (JSON o CSV
// que la persona revisa y confirma; Nora nunca escribe el archivo por su
// cuenta). Los importes viven en pesos con dos decimales; la diferencia
// aritmética (saldo anterior − pagado − insoluto) se calcula aquí y en
// Excel con fórmula real.

export const PAYMENT_TABLE_COLUMNS = Object.freeze([
  Object.freeze({ key: "fechaEmision", label: "Fecha de emisión", kind: "date", width: 18 }),
  Object.freeze({ key: "rfcEmisor", label: "RFC del Emisor", kind: "text", width: 18 }),
  Object.freeze({ key: "razonSocialEmisor", label: "Razón Social del Emisor", kind: "text", width: 32 }),
  Object.freeze({ key: "fechaPago", label: "Fecha del pago", kind: "date", width: 18 }),
  Object.freeze({ key: "montoTotal", label: "Monto total", kind: "money", width: 16 }),
  Object.freeze({ key: "baseIVA16", label: "Total trasladado Base IVA 16%", kind: "money", width: 20 }),
  Object.freeze({ key: "impuestoIVA16", label: "Total trasladados Impuesto IVA 16%", kind: "money", width: 22 }),
  Object.freeze({ key: "idDocumento", label: "ID del documento", kind: "text", width: 38 }),
  Object.freeze({ key: "serie", label: "Serie", kind: "text", width: 12 }),
  Object.freeze({ key: "folio", label: "Folio", kind: "text", width: 14 }),
  Object.freeze({ key: "numParcialidad", label: "No. de Parcialidad", kind: "number", width: 14 }),
  Object.freeze({ key: "saldoAnterior", label: "Importe Saldo anterior", kind: "money", width: 18 }),
  Object.freeze({ key: "importePagado", label: "Importe pagado", kind: "money", width: 16 }),
  Object.freeze({ key: "saldoInsoluto", label: "Importe Saldo Insoluto", kind: "money", width: 18 }),
]);

// Columnas de apoyo que se agregan al final en el Excel (no sustituyen a
// las de arriba): identifican el complemento y verifican la aritmética.
export const PAYMENT_TABLE_HELPER_COLUMNS = Object.freeze([
  Object.freeze({ key: "uuidComplemento", label: "UUID del complemento", kind: "text", width: 38 }),
  Object.freeze({ key: "moneda", label: "Moneda", kind: "text", width: 10 }),
  Object.freeze({ key: "diferencia", label: "Diferencia aritmética", kind: "money", width: 18 }),
  Object.freeze({ key: "estado", label: "Estado", kind: "text", width: 12 }),
]);

export const PAYMENT_TABLE_ALL_COLUMNS = Object.freeze([...PAYMENT_TABLE_COLUMNS, ...PAYMENT_TABLE_HELPER_COLUMNS]);

const round2 = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

export function toMoneyNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? round2(parsed) : null;
}

export function toDateText(value) {
  if (!value) return "";
  const text = String(value).trim();
  // "2026-01-15T10:30:00" → "2026-01-15"; ya en formato fecha se conserva.
  return text.slice(0, 10);
}

export function arithmeticDifference(row) {
  const prior = toMoneyNumber(row?.saldoAnterior);
  const paid = toMoneyNumber(row?.importePagado);
  const remaining = toMoneyNumber(row?.saldoInsoluto);
  if (prior === null || paid === null || remaining === null) return null;
  return round2(prior - paid - remaining);
}

export function rowStatus(row) {
  const difference = arithmeticDifference(row);
  if (difference === null) return "Revisar";
  return Math.abs(difference) <= 0.01 ? "OK" : "Revisar";
}

export function emptyPaymentRow() {
  return {
    fechaEmision: "", rfcEmisor: "", razonSocialEmisor: "", fechaPago: "",
    montoTotal: "", baseIVA16: "", impuestoIVA16: "",
    idDocumento: "", serie: "", folio: "", numParcialidad: "",
    saldoAnterior: "", importePagado: "", saldoInsoluto: "",
    uuidComplemento: "", moneda: "MXN",
  };
}

/** Convierte un pago del análisis CFDI (parser) en una fila de la tabla. */
export function paymentToTableRow(payment = {}) {
  const base = payment.baseIVA16 ?? payment.totalTrasladadosBaseIVA16 ?? null;
  const impuesto = payment.iva16 ?? payment.totalTrasladadosImpuestoIVA16 ?? null;
  const monto = payment.montoPago !== null && payment.montoPago !== undefined && String(payment.montoPago).trim() !== ""
    ? payment.montoPago
    : (payment.montoTotalPagadoTotales ?? "");
  return {
    fechaEmision: toDateText(payment.fechaEmision || payment.fecha || ""),
    rfcEmisor: String(payment.rfcEmisor || "").trim().toUpperCase(),
    razonSocialEmisor: String(payment.nombreEmisor || payment.emisor || "").trim(),
    fechaPago: toDateText(payment.fechaPago || ""),
    montoTotal: monto === null || monto === undefined ? "" : String(monto),
    baseIVA16: base === null || base === undefined ? "" : String(base),
    impuestoIVA16: impuesto === null || impuesto === undefined ? "" : String(impuesto),
    idDocumento: String(payment.docRelacionado || "").trim(),
    serie: String(payment.serieDR || "").trim(),
    folio: String(payment.folioDR || "").trim(),
    numParcialidad: payment.numParcialidad === null || payment.numParcialidad === undefined ? "" : String(payment.numParcialidad),
    saldoAnterior: payment.saldoAnterior === null || payment.saldoAnterior === undefined ? "" : String(payment.saldoAnterior),
    importePagado: payment.impPagado === null || payment.impPagado === undefined ? "" : String(payment.impPagado),
    saldoInsoluto: payment.saldoInsoluto === null || payment.saldoInsoluto === undefined ? "" : String(payment.saldoInsoluto),
    uuidComplemento: String(payment.uuid || "").trim(),
    moneda: String(payment.moneda || payment.monedaPago || "MXN").trim() || "MXN",
  };
}

/** Filas desde un análisis CFDI de la sesión (analysis.pagos). */
export function rowsFromAnalysis(analysis) {
  const pagos = Array.isArray(analysis?.pagos) ? analysis.pagos : [];
  return pagos.map(paymentToTableRow);
}

/** Normaliza una fila capturada a mano o venida de Nora: recorta textos,
 *  deja los importes como texto numérico limpio y completa faltantes. */
export function normalizePaymentRow(input = {}) {
  const row = emptyPaymentRow();
  for (const column of PAYMENT_TABLE_COLUMNS) {
    const raw = input?.[column.key];
    if (raw === null || raw === undefined) continue;
    if (column.kind === "money") {
      const parsed = toMoneyNumber(raw);
      row[column.key] = parsed === null ? String(raw).trim() : String(parsed);
    } else if (column.kind === "date") {
      row[column.key] = toDateText(raw);
    } else if (column.kind === "number") {
      row[column.key] = String(raw).trim();
    } else {
      row[column.key] = String(raw).trim();
    }
  }
  row.uuidComplemento = String(input?.uuidComplemento || "").trim();
  row.moneda = String(input?.moneda || "MXN").trim() || "MXN";
  return row;
}

export function validatePaymentRows(rows = []) {
  const issues = [];
  rows.forEach((row, index) => {
    const line = index + 1;
    for (const key of ["montoTotal", "baseIVA16", "impuestoIVA16", "saldoAnterior", "importePagado", "saldoInsoluto"]) {
      const value = row?.[key];
      if (value !== "" && value !== null && value !== undefined && toMoneyNumber(value) === null) {
        issues.push({ row: line, message: `Fila ${line}: «${key}» no es un importe válido.` });
      }
    }
    const difference = arithmeticDifference(row);
    if (difference !== null && Math.abs(difference) > 0.01) {
      issues.push({ row: line, message: `Fila ${line}: la diferencia aritmética es ${difference.toFixed(2)} (saldo anterior − pagado − insoluto).` });
    }
  });
  return issues;
}

export function summarizePaymentRows(rows = []) {
  const sum = (key) => {
    let total = 0;
    let seen = false;
    for (const row of rows) {
      const value = toMoneyNumber(row?.[key]);
      if (value !== null) { total += value; seen = true; }
    }
    return seen ? round2(total) : null;
  };
  const differences = rows.map(arithmeticDifference).filter((value) => value !== null);
  return {
    count: rows.length,
    montoTotal: sum("montoTotal"),
    baseIVA16: sum("baseIVA16"),
    impuestoIVA16: sum("impuestoIVA16"),
    saldoAnterior: sum("saldoAnterior"),
    importePagado: sum("importePagado"),
    saldoInsoluto: sum("saldoInsoluto"),
    diferenciaTotal: differences.length ? round2(differences.reduce((acc, value) => acc + value, 0)) : null,
    withDifference: rows.filter((row) => Math.abs(arithmeticDifference(row) ?? 0) > 0.01).length,
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV con BOM para que Excel lo abra bien en español. */
export function buildPaymentTableCsv(rows = []) {
  const header = PAYMENT_TABLE_ALL_COLUMNS.map((column) => csvCell(column.label));
  const lines = rows.map((row) => {
    const difference = arithmeticDifference(row);
    const values = PAYMENT_TABLE_COLUMNS.map((column) => {
      const raw = row?.[column.key];
      if (column.kind === "money") {
        const parsed = toMoneyNumber(raw);
        return parsed === null ? "" : parsed.toFixed(2);
      }
      return raw ?? "";
    });
    values.push(row?.uuidComplemento ?? "", row?.moneda ?? "MXN", difference === null ? "" : difference.toFixed(2), rowStatus(row));
    return values.map(csvCell).join(",");
  });
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}`;
}

/** Prompt listo para enviar a Nora cuando la persona pide la creación. */
export function buildNoraCreationPrompt({ rowCount = 0, periodLabel = "" } = {}) {
  const columns = PAYMENT_TABLE_COLUMNS.map((column) => column.label).join(", ");
  const context = rowCount > 0
    ? `En esta sesión hay ${rowCount} complemento(s) de pago analizado(s)${periodLabel ? ` (${periodLabel})` : ""}.`
    : "No hay complementos analizados en esta sesión; crea la tabla vacía con ejemplos ficticios claramente marcados.";
  return [
    "Crea una tabla Excel de complementos de pago (CFDI tipo P) con estas columnas, en este orden:",
    columns + ".",
    context,
    "Devuelve las filas en un bloque JSON con esta forma exacta (un arreglo de objetos con claves fechaEmision, rfcEmisor, razonSocialEmisor, fechaPago, montoTotal, baseIVA16, impuestoIVA16, idDocumento, serie, folio, numParcialidad, saldoAnterior, importePagado, saldoInsoluto):",
    "```json",
    '[{"fechaEmision":"2026-01-15","rfcEmisor":"AAA010101AAA","razonSocialEmisor":"Ejemplo SA de CV","fechaPago":"2026-01-15","montoTotal":"1160.00","baseIVA16":"1000.00","impuestoIVA16":"160.00","idDocumento":"UUID-DE-LA-FACTURA","serie":"A","folio":"123","numParcialidad":"1","saldoAnterior":"1160.00","importePagado":"1160.00","saldoInsoluto":"0.00"}]',
    "```",
    "No inventes importes: usa solo los datos proporcionados en esta sesión. Si faltan datos, deja el campo vacío y dilo. La persona revisará la tabla antes de exportarla.",
  ].join("\n");
}

/**
 * Extrae filas de una respuesta de Nora: busca un bloque ```json con un
 * arreglo, o líneas CSV con el encabezado de la tabla. Devuelve
 * { rows, source } o null si no hay nada aprovechable. Nunca lanza.
 */
export function parseNoraTableResponse(text = "") {
  const source = String(text || "");
  if (!source.trim()) return null;
  // 1) Bloque JSON.
  const jsonMatch = source.match(/```json\s*([\s\S]*?)```/i) || source.match(/```\s*([\s\S]*?)```/);
  const jsonText = jsonMatch ? jsonMatch[1].trim() : "";
  if (jsonText.startsWith("[")) {
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed) && parsed.length) {
        const rows = parsed.map(normalizePaymentRow).filter((row) => Object.values(row).some((value) => String(value).trim() !== ""));
        if (rows.length) return { rows, source: "json" };
      }
    } catch { /* sigue con CSV */ }
  }
  // 2) CSV: encabezado con al menos 6 de las etiquetas conocidas.
  const labels = PAYMENT_TABLE_COLUMNS.map((column) => column.label.toLowerCase());
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    const cells = splitCsvLine(lines[index]);
    if (!cells) continue;
    const lowered = cells.map((cell) => cell.trim().toLowerCase());
    const matches = labels.filter((label) => lowered.includes(label)).length;
    if (matches < 6) continue;
    const headerIndex = new Map();
    lowered.forEach((cell, cellIndex) => {
      const column = PAYMENT_TABLE_COLUMNS.find((item) => item.label.toLowerCase() === cell);
      if (column) headerIndex.set(column.key, cellIndex);
    });
    const rows = [];
    for (let rowIndex = index + 1; rowIndex < lines.length; rowIndex += 1) {
      const rowCells = splitCsvLine(lines[rowIndex]);
      if (!rowCells || rowCells.length < 3) continue;
      const raw = {};
      for (const [key, cellIndex] of headerIndex.entries()) raw[key] = rowCells[cellIndex] ?? "";
      const normalized = normalizePaymentRow(raw);
      if (Object.values(normalized).some((value) => String(value).trim() !== "")) rows.push(normalized);
    }
    if (rows.length) return { rows, source: "csv" };
  }
  return null;
}

function splitCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') { current += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else current += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") { cells.push(current); current = ""; }
    else current += character;
  }
  cells.push(current);
  return cells;
}

export const __test = { round2, splitCsvLine };
