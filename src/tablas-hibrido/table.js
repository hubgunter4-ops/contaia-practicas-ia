// Creador de tablas híbrido — núcleo puro (sin DOM, sin red).
// Puerto del Space v3 (~/workspace/space-versions/creador-de-tablas-hibrido/v3/tree/index.html)
// adaptado a datos reales: cada plantilla toma sus filas de una fuente real de
// ContaIA (análisis CFDI, Conciliación, Pólizas, Libro diario) y el gating de
// botones se calcula sobre los campos realmente presentes en esa fuente.
// Sin datos de una fuente → filas vacías; nunca se inventan datos.

export const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function r2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

// ---------- Campos (FIELDS del Space, adaptados a filas canónicas) ----------
// Fila canónica: {cliente, mes, fecha, emisor, receptor, uuid, concepto,
// cuenta, formaPago, subtotal, iva, total, banco, debe, haber, saldoCorrido,
// origin}. Todo nullable salvo donde aplica; `origin` etiqueta la fuente
// ("cfdi" | "conciliacion" | "polizas" | "libro").

export const FIELDS = Object.freeze({
  fecha: Object.freeze({ label: "Fecha", kind: "date", get: (r) => r.fecha }),
  emisor: Object.freeze({ label: "RFC emisor", kind: "rfc", get: (r) => r.emisor }),
  receptor: Object.freeze({ label: "RFC receptor", kind: "rfc", get: (r) => r.receptor }),
  uuid: Object.freeze({ label: "UUID", kind: "uuid", get: (r) => r.uuid }),
  concepto: Object.freeze({ label: "Concepto", kind: "text", get: (r) => r.concepto }),
  cuenta: Object.freeze({ label: "Cuenta", kind: "text", get: (r) => r.cuenta }),
  formaPago: Object.freeze({ label: "Forma de pago", kind: "text", get: (r) => r.formaPago }),
  subtotal: Object.freeze({ label: "Subtotal", kind: "money", sum: true, get: (r) => r.subtotal }),
  iva: Object.freeze({ label: "IVA", kind: "money", sum: true, get: (r) => r.iva }),
  total: Object.freeze({ label: "Total", kind: "money", sum: true, get: (r) => r.total }),
  banco: Object.freeze({ label: "Banco", kind: "money", sum: true, get: (r) => r.banco }),
  diferencia: Object.freeze({
    label: "Diferencia", kind: "money", sum: true,
    get: (r) => (r.banco != null && r.total != null ? r2(r.banco - r.total) : null),
  }),
  debe: Object.freeze({
    label: "Debe", kind: "money", sum: true,
    get: (r) => r.debe ?? r.total,
  }),
  haber: Object.freeze({
    label: "Haber", kind: "money", sum: true,
    get: (r) => r.haber ?? (r.subtotal != null && r.iva != null ? r2(r.subtotal + r.iva) : null),
  }),
  saldo: Object.freeze({
    label: "Saldo", kind: "money", saldo: true,
    get: (r) => r.saldoCorrido ?? r.total,
  }),
  var_rfc: Object.freeze({ label: "RFC cliente", kind: "rfc", variable: "{{RFC}}", get: (_r, c) => c?.rfc || "" }),
  var_cliente: Object.freeze({ label: "Cliente", kind: "text", variable: "{{CLIENTE}}", get: (_r, c) => c?.name || "" }),
  var_regimen: Object.freeze({ label: "Régimen", kind: "text", variable: "{{REGIMEN}}", get: (_r, c) => c?.regimen || "" }),
  var_periodo: Object.freeze({ label: "Periodo", kind: "text", variable: "{{PERIODO}}", get: (_r, _c, p) => p || "" }),
});

export function cellValue(key, row, ctx, clientCtx = {}, periodLabel = "") {
  const field = FIELDS[key];
  if (!field) return "";
  if (field.saldo) {
    if (row.saldoCorrido != null) return row.saldoCorrido;
    const base = row.total ?? 0;
    const next = r2((ctx.saldo ?? 0) + base);
    ctx.saldo = next;
    return next;
  }
  return field.get(row, clientCtx, periodLabel);
}

// ---------- Plantillas retiradas (Fase 6, Paso 9) ----------

// Fase 6, Paso 9 — Las plantillas CFDI, Conciliación, Pólizas, Libro
// diario y En blanco se borraron: TEMPLATES, TPL_NAMES,
// TEMPLATES_OFRECIDAS, AVISO_PLANTILLAS_RETIRADAS,
// HERRAMIENTA_ORIGEN_POR_PLANTILLA, avisoBorradorRetirado,
// TPL_SUBTITLES, EXAMPLE_REQUIRES y EXAMPLES ya no existen. El
// Creador abre directo en Pagos 2.0; el único registro de campos que
// queda es TPL_REQUIRES.pagos.
export const AVISO_LIBRO_DERIVADO = "El libro diario ahora se genera solo, desde tus pagos, y se consulta por RFC y sesión dentro de Pagos 2.0";

// Campos requeridos para la fuente Pagos: fecha y formaPago y monto
// del pago, emisor y receptor y uuid del complemento, en el
// vocabulario canónico de la fila (el que comparten TPL_REQUIRES,
// uploadedFields y matchesUploaded). Correspondencia con el spec §6
// (vocabulario del modelo): fechaPago es fecha, monto es total,
// uuidPago es uuid (el modelo congelado en el Paso 10 usa `uuid`; el
// renombrado a nombres del spec sigue pendiente de Manuel). Los campos
// de documento (idDocumento, numParcialidad, impSaldoAnt, impPagado,
// impSaldoInsoluto) son del modelo, no de la fila canónica: la fuente
// los aporta en sus tablas y la Fase 2 los expone en Detalle.
export const TPL_REQUIRES = Object.freeze({
  pagos: Object.freeze(["fecha", "emisor", "receptor", "uuid", "formaPago", "total"]),
});

// Campos que puede mostrar la hoja de origen, en orden canónico. En el Space
// la hoja era fija (SHEET_COLS CFDI); aquí es dinámica porque cada fuente
// trae campos distintos (un diario no tiene UUID ni banco).
export const SHEET_FIELD_ORDER = Object.freeze([
  "fecha", "emisor", "receptor", "uuid", "concepto", "cuenta", "formaPago",
  "subtotal", "iva", "total", "banco", "diferencia", "debe", "haber", "saldo",
]);

const UPLOADED_RAW_KEYS = Object.freeze([
  "fecha", "emisor", "receptor", "uuid", "concepto", "cuenta", "formaPago",
  "subtotal", "iva", "total", "banco", "debe", "haber", "saldoCorrido",
]);

// Campos presentes en las filas (o derivables). En el Space UPLOADED_FIELDS
// era estático desde SHEET_COLS; aquí es dinámico desde las filas activas,
// porque las filas ya no vienen de una hoja fija sino de fuentes reales.
export function uploadedFields(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const present = (key) => list.some((row) => row?.[key] != null && row[key] !== "");
  const uploaded = {};
  for (const key of UPLOADED_RAW_KEYS) {
    if (present(key)) uploaded[key] = true;
  }
  if (uploaded.banco && uploaded.total) uploaded.diferencia = true;
  if (uploaded.total || uploaded.debe) uploaded.debe = true;
  if ((uploaded.subtotal && uploaded.iva) || uploaded.haber) uploaded.haber = true;
  if (uploaded.total || uploaded.saldoCorrido) uploaded.saldo = true;
  return uploaded;
}

export function matchesUploaded(keys = [], uploaded = {}) {
  return keys.every((key) => Boolean(uploaded[key]) || Boolean(FIELDS[key]?.variable));
}

export function sheetCols(rows = []) {
  const uploaded = uploadedFields(rows);
  return SHEET_FIELD_ORDER.filter((key) => uploaded[key]);
}

// ---------- Periodo ----------

const MONTH_NAMES = Object.freeze([
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]);

export function monthLabel(mes) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(mes || ""));
  if (!match) return "";
  const month = MONTH_NAMES[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : "";
}

export function periodOptions(rows = []) {
  const years = new Set();
  const months = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (/^\d{4}-\d{2}$/.test(row?.mes || "")) {
      months.add(row.mes);
      years.add(row.mes.slice(0, 4));
    }
  }
  const year = [...years].sort().pop() || new Date().getFullYear().toString();
  const options = [{ value: "all", label: `Ejercicio ${year}` }];
  for (const mes of [...months].sort().reverse()) {
    options.push({ value: mes, label: monthLabel(mes) });
  }
  return options;
}

export function periodLabelFor(rows = [], periodValue = "all") {
  const options = periodOptions(rows);
  const found = options.find((option) => option.value === periodValue);
  return found ? found.label : options[0].label;
}

export function filterRowsByPeriod(rows = [], periodValue = "all") {
  const list = Array.isArray(rows) ? rows : [];
  if (periodValue === "all") return list;
  return list.filter((row) => row?.mes === periodValue);
}

// ---------- Totales y validaciones (puerto del Space con guardas null) ----------

export function computeTotals(rows = [], cols = [], clientCtx = {}, periodLabel = "") {
  const list = Array.isArray(rows) ? rows : [];
  const ctx = {};
  const totals = {};
  for (const key of cols) {
    if (FIELDS[key]?.sum) {
      totals[key] = r2(list.reduce((acc, row) => acc + (cellValue(key, row, ctx, clientCtx, periodLabel) || 0), 0));
    }
  }
  const debe = FIELDS.debe ? r2(list.reduce((acc, row) => acc + (FIELDS.debe.get(row) || 0), 0)) : 0;
  const haber = FIELDS.haber ? r2(list.reduce((acc, row) => acc + (FIELDS.haber.get(row) || 0), 0)) : 0;
  return { ...totals, _descuadre: r2(debe - haber) };
}

export function computeValidations(rows = [], cols = [], clientCtx = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const has = (key) => cols.includes(key);
  const validations = [];

  if (has("emisor") || has("receptor") || has("var_rfc")) {
    const ok = list.length > 0 && list.every((row) =>
      RFC_RE.test(row.emisor || "") && RFC_RE.test(row.receptor || "") && RFC_RE.test(clientCtx?.rfc || ""));
    validations.push({
      ok,
      na: list.length === 0,
      title: "RFC con formato válido",
      detail: ok
        ? "Emisor, receptor y RFC del cliente cumplen el formato."
        : "Revisa RFC de emisor, receptor y cliente.",
    });
  }

  if (has("iva")) {
    const bad = list.filter((row) =>
      row.subtotal != null && row.iva != null && Math.abs(row.iva - r2(row.subtotal * 0.16)) > 0.51);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "IVA = 16% del subtotal",
      detail: bad.length
        ? `${bad.length} fila(s) con IVA distinto del 16%.`
        : "IVA calculado al 16% en todas las filas.",
    });
  }

  if (has("subtotal") && has("iva") && has("total")) {
    const bad = list.filter((row) =>
      row.subtotal != null && row.iva != null && row.total != null
      && Math.abs(r2(row.subtotal + row.iva) - row.total) > 0.51);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "Subtotal + IVA = Total",
      detail: bad.length
        ? `${bad.length} fila(s) no cuadran subtotal + IVA.`
        : "Subtotal más IVA igual al total.",
    });
  }

  if (has("debe") || has("haber")) {
    const debe = list.reduce((acc, row) => acc + (FIELDS.debe.get(row) || 0), 0);
    const haber = list.reduce((acc, row) => acc + (FIELDS.haber.get(row) || 0), 0);
    const ok = Math.abs(debe - haber) <= 0.005;
    validations.push({
      ok,
      na: list.length === 0,
      title: "Debe = Haber",
      detail: ok
        ? `Debe y Haber cuadran en ${money(debe)}.`
        : `Descuadre de ${money(Math.abs(debe - haber))} entre Debe y Haber.`,
    });
  }

  if (has("uuid")) {
    const seen = new Set();
    let dupes = 0;
    for (const row of list) {
      const uuid = row.uuid || "";
      if (!uuid) continue;
      if (seen.has(uuid)) dupes += 1;
      seen.add(uuid);
    }
    validations.push({
      ok: dupes === 0,
      na: list.length === 0,
      title: "UUID sin duplicados",
      detail: dupes
        ? `${dupes} UUID repetido(s).`
        : "Sin UUID duplicados en la tabla.",
    });
  }

  if (has("diferencia")) {
    const bad = list.filter((row) =>
      row.banco != null && row.total != null && Math.abs(row.banco - row.total) > 0.005);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "Conciliación sin diferencias",
      detail: bad.length
        ? `${bad.length} fila(s) con diferencia banco vs CFDI.`
        : "Banco y CFDI coinciden en todas las filas.",
    });
  }

  return validations;
}

export function money(n) {
  const value = Number(n) || 0;
  return value.toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtCell(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return money(value);
  return String(value);
}

// ---------- Exportación (AOA + CSV; XLSX en excel.js) ----------

export const INTERNAL_TITLE_TEMPLATE = "Tabla de {{CLIENTE}} · RFC {{RFC}} · {{PERIODO}}";

export function resolveTitle(template, clientCtx = {}, periodLabel = "") {
  return INTERNAL_TITLE_TEMPLATE
    .replaceAll("{{CLIENTE}}", clientCtx?.name || "Cliente")
    .replaceAll("{{RFC}}", clientCtx?.rfc || "sin RFC")
    .replaceAll("{{PERIODO}}", periodLabel || "");
}

export function buildTableAoa(rows = [], cols = [], clientCtx = {}, periodLabel = "") {
  const list = Array.isArray(rows) ? rows : [];
  const ctx = {};
  const aoa = [[resolveTitle("x", clientCtx, periodLabel)]];
  aoa.push(cols.map((key) => FIELDS[key].label));
  for (const row of list) {
    aoa.push(cols.map((key) => cellValue(key, row, ctx, clientCtx, periodLabel)));
  }
  const totals = computeTotals(list, cols, clientCtx, periodLabel);
  const totalsRow = cols.map((key, index) => {
    if (index === 0) return "TOTALES";
    return FIELDS[key]?.sum ? totals[key] : "";
  });
  aoa.push(totalsRow);
  return { aoa, totals };
}

export function buildTableCsv(aoa = []) {
  const lines = aoa.map((row) => row.map((cell) => {
    const text = cell == null ? "" : String(cell);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(","));
  return "﻿" + lines.join("\n");
}

export function fileBase(template = "vacia", clientCtx = {}, periodLabel = "") {
  const rfc = clientCtx?.rfc || "sin-rfc";
  const period = String(periodLabel || "ejercicio").replace(/\s+/g, "-");
  return `tabla-${template}-${rfc}-${period}`;
}

