/**
 * Adaptadores de snapshot → filas normalizadas para Papeles de trabajo.
 *
 * El snapshot llega del handoff de CFDI (`buildCfdiSourceSnapshot`, target
 * "workpapers") o del análisis en vivo. Nunca contiene XML crudo: el builder
 * ya filtra los campos (`source-capabilities.js`) y aquí se vuelve a verificar
 * que no haya claves prohibidas antes de normalizar.
 *
 * Conversión a centavos: se parsea el decimal como texto (sin pasar por
 * float) y se redondea al centavo solo cuando el valor trae más de 2
 * decimales con peso real; los artefactos de float (p. ej. 160.00000000000003)
 * se absorben sin advertencia.
 */

const FORBIDDEN_KEYS = new Set(["xml", "rawxml", "rawXml", "file", "blob", "arraybuffer", "arrayBuffer", "sourcePath", "localPath"]);
const RFC_PATTERN = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function isValidBusinessRfc(value) {
  return RFC_PATTERN.test(String(value ?? "").trim().toUpperCase());
}

export function normalizeBusinessRfc(value) {
  const rfc = String(value ?? "").trim().toUpperCase();
  return isValidBusinessRfc(rfc) ? rfc : "";
}

/** Convierte un importe decimal a centavos enteros (string). */
export function decimalToCents(value) {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value).trim().replace(/,/g, "");
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fraction = match[3] || "";
  const firstTwo = (fraction + "00").slice(0, 2);
  let cents = whole * 100n + BigInt(firstTwo);
  const rest = fraction.slice(2);
  let rounded = false;
  if (rest && /[1-9]/.test(rest)) {
    // Hay precisión por debajo del centavo: redondear mitad hacia arriba.
    // Solo se marca redondeo si el valor en centavos cambió respecto al truncado
    // (los artefactos de float como 160.00000000000003 se absorben sin aviso).
    const truncated = whole * 100n + BigInt(firstTwo);
    if (Number(rest[0]) >= 5) cents += 1n;
    rounded = cents !== truncated;
  }
  return { cents: (sign * cents).toString(), rounded };
}

function assertNoForbiddenKeys(value, path = "snapshot", seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) { value.forEach((entry, index) => assertNoForbiddenKeys(entry, `${path}[${index}]`, seen)); return; }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new TypeError(`El snapshot contiene una propiedad no permitida: ${path}.${key}`);
    assertNoForbiddenKeys(child, `${path}.${key}`, seen);
  }
}

function monthOf(fecha) {
  const match = /^(\d{4})-(\d{2})/.exec(String(fecha || ""));
  return match ? `${match[1]}-${match[2]}` : "";
}

function monthLabel(periodId) {
  const [year, month] = String(periodId || "").split("-");
  const names = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const index = Number(month) - 1;
  if (!year || index < 0 || index > 11) return periodId;
  return `${names[index]} ${year}`;
}

function lastDayOfMonth(periodId) {
  const [year, month] = String(periodId || "").split("-").map(Number);
  if (!year || !month) return "";
  const last = new Date(Date.UTC(year, month, 0));
  return `${String(last.getUTCDate()).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

/**
 * Describe un snapshot CFDI sin clasificar por RFC: periodos y monedas
 * presentes, conteos por tipo y huella. Sirve para la pantalla de
 * autorización de fuentes antes de capturar el RFC de la empresa.
 */
export function describeCfdiSnapshot(snapshot) {
  assertNoForbiddenKeys(snapshot);
  const invoices = Array.isArray(snapshot?.analysis?.facturas) ? snapshot.analysis.facturas : [];
  const payments = Array.isArray(snapshot?.analysis?.pagos) ? snapshot.analysis.pagos : [];
  const periods = new Map();
  const currencies = new Set();
  let typeI = 0;
  let typeE = 0;
  let typeP = 0;
  for (const invoice of invoices) {
    const periodId = monthOf(invoice?.fecha);
    const currency = String(invoice?.moneda || "").trim().toUpperCase() || "MXN";
    currencies.add(currency);
    if (periodId) {
      const entry = periods.get(periodId) || { id: periodId, label: monthLabel(periodId), cutoff: lastDayOfMonth(periodId), count: 0 };
      entry.count += 1;
      periods.set(periodId, entry);
    }
    const tipo = String(invoice?.tipo || "").trim().toUpperCase();
    if (tipo === "I") typeI += 1;
    else if (tipo === "E") typeE += 1;
    else if (tipo === "P") typeP += 1;
  }
  return {
    invoiceCount: invoices.length,
    paymentCount: payments.length,
    typeCounts: { I: typeI, E: typeE, P: typeP },
    periods: [...periods.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
    currencies: [...currencies].sort(),
  };
}

/**
 * Normaliza las facturas de un snapshot CFDI para el papel de IVA.
 * Devuelve filas con importes en centavos, lado (venta/compra) según el RFC
 * de la empresa, periodos y monedas presentes, y advertencias de calidad.
 * Las filas incompletas (importe faltante o no numérico) se excluyen de los
 * totales y se listan aparte; nunca se rellenan con ceros.
 */
export function normalizeCfdiSnapshot(snapshot, { businessRfc }) {
  const described = describeCfdiSnapshot(snapshot);
  const rfc = normalizeBusinessRfc(businessRfc);
  if (!rfc) return { ok: false, error: "falta_rfc_empresa", ...described };
  const invoices = Array.isArray(snapshot?.analysis?.facturas) ? snapshot.analysis.facturas : [];
  const payments = Array.isArray(snapshot?.analysis?.pagos) ? snapshot.analysis.pagos : [];
  const sourceIds = Array.isArray(snapshot?.sourceIds) ? [...snapshot.sourceIds] : [];

  const rows = [];
  const incompleteRows = [];
  // Hallazgos de revisión (Fase 2, papel de auditoría): las filas que no
  // entran en los totales se listan con su identidad, nunca se rellenan.
  const findings = { duplicates: [], unclassified: [], adjustments: [], incomplete: incompleteRows };
  const seenUuids = new Set();
  let duplicateCount = 0;
  let unclassifiedCount = 0;
  let adjustmentCount = 0;
  let roundedCount = 0;

  for (const [index, invoice] of invoices.entries()) {
    const uuid = String(invoice?.uuid || "").trim().toLowerCase();
    const periodId = monthOf(invoice?.fecha);
    const currency = String(invoice?.moneda || "").trim().toUpperCase() || "MXN";
    const findingIdentity = { uuid, serieFolio: String(invoice?.serieFolio || ""), fecha: String(invoice?.fecha || ""), currency };
    if (uuid) {
      if (seenUuids.has(uuid)) { duplicateCount += 1; findings.duplicates.push(findingIdentity); continue; }
      seenUuids.add(uuid);
    }
    const tipo = String(invoice?.tipo || "").trim().toUpperCase();
    if (tipo === "E") { adjustmentCount += 1; findings.adjustments.push(findingIdentity); continue; }
    if (tipo !== "I") { unclassifiedCount += 1; findings.unclassified.push({ ...findingIdentity, reason: "tipo_no_I" }); continue; }
    const emitterMatches = String(invoice?.rfcEmisor || "").trim().toUpperCase() === rfc;
    const receiverMatches = String(invoice?.rfcReceptor || "").trim().toUpperCase() === rfc;
    let side = null;
    if (emitterMatches && !receiverMatches) side = "sale";
    else if (receiverMatches && !emitterMatches) side = "purchase";
    else { unclassifiedCount += 1; findings.unclassified.push({ ...findingIdentity, reason: "lado_no_determinable" }); continue; }

    const baseByRate = { 0: "0", 8: "0", 16: "0" };
    const ivaByRate = { 0: "0", 8: "0", 16: "0" };
    const missing = [];
    let rounded = false;
    for (const rate of ["0", "8", "16"]) {
      const base = decimalToCents(invoice?.[`baseIva${rate}`] ?? 0);
      const iva = decimalToCents(invoice?.[`iva${rate}`] ?? 0);
      if (!base || !iva) { missing.push(`iva${rate}`); continue; }
      if (base.rounded || iva.rounded) rounded = true;
      baseByRate[rate] = base.cents;
      ivaByRate[rate] = iva.cents;
    }
    const total = decimalToCents(invoice?.total);
    const subtotal = decimalToCents(invoice?.subtotal);
    if (!total) missing.push("total");
    if (missing.length) {
      incompleteRows.push({ uuid, serieFolio: invoice?.serieFolio || "", fecha: invoice?.fecha || "", side, missing });
      continue;
    }
    if (total.rounded || subtotal?.rounded) rounded = true;
    if (rounded) roundedCount += 1;
    const taxBaseKnown = invoice?.taxBaseKnown || {};
    const unsupportedTaxRates = Array.isArray(invoice?.unsupportedTaxRates) ? [...invoice.unsupportedTaxRates] : [];
    const taxObjectCodes = Array.isArray(invoice?.taxObjectCodes) ? [...invoice.taxObjectCodes] : [];
    rows.push({
      sourceId: sourceIds[index] || `cfdi-factura:${index}`,
      uuid,
      serieFolio: String(invoice?.serieFolio || ""),
      fecha: String(invoice?.fecha || ""),
      periodId,
      currency,
      side,
      metodoPago: String(invoice?.metodoPago || ""),
      formaPagoCode: String(invoice?.formaPagoCode || ""),
      baseByRate,
      ivaByRate,
      totalCents: total.cents,
      subtotalCents: subtotal ? subtotal.cents : null,
      iepsCents: (decimalToCents(invoice?.ieps ?? 0) || { cents: "0" }).cents,
      taxBaseKnown: { zero: taxBaseKnown.zero !== false, eight: taxBaseKnown.eight !== false, sixteen: taxBaseKnown.sixteen !== false },
      unsupportedTaxRates,
      taxObjectCodes,
      ivaRetenidoCents: (decimalToCents(invoice?.ivaRetenido ?? 0) || { cents: "0" }).cents,
    });
  }

  const sortedPeriods = described.periods;
  return {
    ok: true,
    businessRfc: rfc,
    rows,
    incompleteRows,
    findings,
    periods: sortedPeriods,
    currencies: described.currencies,
    counts: {
      invoices: invoices.length,
      payments: payments.length,
      rows: rows.length,
      sales: rows.filter((row) => row.side === "sale").length,
      purchases: rows.filter((row) => row.side === "purchase").length,
      duplicates: duplicateCount,
      unclassified: unclassifiedCount,
      adjustments: adjustmentCount,
      incomplete: incompleteRows.length,
      rounded: roundedCount,
    },
  };
}

/** Huella estable de un análisis para invalidar un papel guardado. */
export function fingerprintForSnapshot(snapshot) {
  const invoices = Array.isArray(snapshot?.analysis?.facturas) ? snapshot.analysis.facturas : [];
  const payments = Array.isArray(snapshot?.analysis?.pagos) ? snapshot.analysis.pagos : [];
  const totals = invoices.map((item) => String(item?.total ?? "")).join(",");
  const uuids = invoices.map((item) => String(item?.uuid ?? "")).join(",");
  // Los pagos también invalidan el papel: el papel de caja depende de ellos.
  const paymentKeys = payments.map((item) => `${item?.uuid || ""}:${item?.docRelacionado || ""}:${item?.impPagado ?? ""}`).join(",");
  let hash = 2166136261;
  for (const character of `${invoices.length}|${uuids}|${totals}|${payments.length}|${paymentKeys}`) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

/**
 * Normaliza los complementos de pago (REP) de un snapshot para el papel de
 * caja. El lado se determina por el RFC de la empresa: emisor del REP =
 * quien cobra (cobro), receptor del REP = quien paga (pago). Los pagos sin
 * lado determinable se listan aparte y no entran en los totales.
 */
export function normalizePayments(snapshot, { businessRfc }) {
  const rfc = normalizeBusinessRfc(businessRfc);
  if (!rfc) return { ok: false, error: "falta_rfc_empresa", rows: [], unclassified: [], excludedCurrencies: [] };
  const payments = Array.isArray(snapshot?.analysis?.pagos) ? snapshot.analysis.pagos : [];
  const rows = [];
  const unclassified = [];
  const excludedCurrencies = [];
  for (const [index, payment] of payments.entries()) {
    const emitterMatches = String(payment?.rfcEmisor || "").trim().toUpperCase() === rfc;
    const receiverMatches = String(payment?.rfcReceptor || "").trim().toUpperCase() === rfc;
    let side = null;
    if (emitterMatches && !receiverMatches) side = "inflow";
    else if (receiverMatches && !emitterMatches) side = "outflow";
    const importe = decimalToCents(payment?.impPagado ?? 0);
    const saldo = decimalToCents(payment?.saldoInsoluto ?? 0);
    const identity = {
      uuid: String(payment?.uuid || "").trim(),
      docRelacionado: String(payment?.docRelacionado || "").trim(),
      fecha: String(payment?.fechaPago || payment?.fecha || "").slice(0, 10),
      formaPago: String(payment?.formaPago || ""),
      currency: String(payment?.moneda || "").trim().toUpperCase() || "MXN",
      importeCents: importe ? importe.cents : "0",
      saldoInsolutoCents: saldo ? saldo.cents : "0",
      matched: payment?.relationStatus === "matched",
    };
    if (!side) { unclassified.push(identity); continue; }
    rows.push({ ...identity, side, sourceId: `cfdi-pago:${index}` });
  }
  return { ok: true, rows, unclassified, counts: { payments: payments.length, rows: rows.length, unclassified: unclassified.length } };
}

export const __test = { monthOf, monthLabel, lastDayOfMonth };
