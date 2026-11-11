/**
 * Reglas predefinidas y versionadas para el papel de IVA.
 *
 * Las reglas son derivaciones deterministas, no juicios: se aplican siempre
 * y quedan registradas con su versión, su alcance y cuántas filas afectaron.
 * La revisión humana es la confirmación explícita del papel completo
 * (`book.js`): un papel con advertencias abiertas nunca se presenta como
 * cerrado, aunque se confirme.
 */

export const VAT_RULES = Object.freeze([
  Object.freeze({
    id: "vat-rate-split-v1",
    version: "vat-rate-split-v1",
    title: "Separar por tasa de IVA (0%, 8% y 16%)",
    description: "Cada factura aporta su base e IVA por tasa; las tasas no soportadas no se suman al IVA acreditable ni al trasladado.",
  }),
  Object.freeze({
    id: "vat-non-creditable-v1",
    version: "vat-non-creditable-v1",
    title: "Detectar IVA no acreditable en compras",
    description: "Una compra con IVA pero sin base conocida, o con objeto de impuesto distinto de 02, no suma al IVA acreditable y se lista aparte.",
  }),
  Object.freeze({
    id: "vat-duplicate-uuid-v1",
    version: "vat-duplicate-uuid-v1",
    title: "Marcar UUID duplicados",
    description: "Un mismo UUID contado dos veces se incluye una sola vez en los totales; las repeticiones se advierten.",
  }),
  Object.freeze({
    id: "vat-type-e-v1",
    version: "vat-type-e-v1",
    title: "Tratar notas de crédito (tipo E) como ajustes",
    description: "Los CFDI tipo E no se convierten automáticamente en ventas ni compras nuevas; se listan como ajustes pendientes de revisión.",
  }),
  Object.freeze({
    id: "vat-unclassified-v1",
    version: "vat-unclassified-v1",
    title: "Excluir lo no atribuible al RFC de la empresa",
    description: "Una factura donde la empresa no es emisor ni receptor no se atribuye a ventas ni a compras; se cuenta aparte.",
  }),
]);

function addMinor(values) {
  return values.reduce((sum, value) => sum + BigInt(String(value ?? "0")), 0n).toString();
}

/**
 * Aplica las reglas de IVA a las filas normalizadas (`sources.js`).
 * Devuelve las filas anotadas (con `creditable` por tasa en compras),
 * las advertencias y el estado de cada regla.
 *
 * `warnings`: `{ id, severity: "review" | "blocking", message, count }`.
 * Una advertencia `blocking` (tasa no soportada) deja el papel en
 * `needs_review` y exige revisión antes de confirmar como cerrado.
 */
export function applyVatRules(rows, { counts = {} } = {}) {
  const warnings = [];
  const ruleStates = [];
  const annotated = (rows || []).map((row) => {
    const creditable = { 0: true, 8: true, 16: true };
    if (row.side === "purchase") {
      const noObjeto = Array.isArray(row.taxObjectCodes) && row.taxObjectCodes.length > 0
        && row.taxObjectCodes.every((code) => String(code) !== "02");
      for (const rate of ["8", "16"]) {
        const hasIva = BigInt(row.ivaByRate[rate] || "0") !== 0n;
        const baseKnown = rate === "8" ? row.taxBaseKnown?.eight !== false : row.taxBaseKnown?.sixteen !== false;
        if (hasIva && (!baseKnown || noObjeto)) creditable[rate] = false;
      }
    }
    return { ...row, creditable };
  });

  const nonCreditable = annotated.filter((row) => row.side === "purchase" && (row.creditable["8"] === false || row.creditable["16"] === false));
  if (nonCreditable.length) {
    const amount = addMinor(nonCreditable.flatMap((row) => ["8", "16"].filter((rate) => !row.creditable[rate]).map((rate) => row.ivaByRate[rate])));
    warnings.push({ id: "vat-non-creditable", severity: "review", count: nonCreditable.length, message: `${nonCreditable.length} compra(s) con IVA no acreditable (${formatCentsShort(amount)}), excluido del IVA acreditable.` });
  }

  const unsupported = (rows || []).filter((row) => Array.isArray(row.unsupportedTaxRates) && row.unsupportedTaxRates.length > 0);
  if (unsupported.length) {
    warnings.push({ id: "vat-unsupported-rate", severity: "blocking", count: unsupported.length, message: `${unsupported.length} comprobante(s) con tasa de IVA no soportada (${[...new Set(unsupported.flatMap((row) => row.unsupportedTaxRates))].join(", ")}); su IVA no se suma a ningún total.` });
  }

  const duplicates = Number(counts.duplicates || 0);
  if (duplicates > 0) {
    warnings.push({ id: "vat-duplicate-uuid", severity: "review", count: duplicates, message: `${duplicates} UUID(s) duplicado(s) en el análisis; cada uno se contó una sola vez.` });
  }
  const unclassified = Number(counts.unclassified || 0);
  if (unclassified > 0) {
    warnings.push({ id: "vat-unclassified", severity: "review", count: unclassified, message: `${unclassified} comprobante(s) no atribuibles al RFC de la empresa; no entraron a ventas ni a compras.` });
  }
  const adjustments = Number(counts.adjustments || 0);
  if (adjustments > 0) {
    warnings.push({ id: "vat-type-e", severity: "review", count: adjustments, message: `${adjustments} nota(s) de crédito (tipo E) tratadas como ajustes; no se restaron automáticamente de ventas ni compras.` });
  }
  const incomplete = Number(counts.incomplete || 0);
  if (incomplete > 0) {
    warnings.push({ id: "vat-incomplete-rows", severity: "review", count: incomplete, message: `${incomplete} comprobante(s) con importes incompletos; no entraron a los totales.` });
  }
  const rounded = Number(counts.rounded || 0);
  if (rounded > 0) {
    warnings.push({ id: "vat-rounded", severity: "review", count: rounded, message: `${rounded} comprobante(s) con importes de más de 2 decimales, redondeados al centavo.` });
  }

  for (const rule of VAT_RULES) {
    const affected = rule.id === "vat-non-creditable-v1" ? nonCreditable.length
      : rule.id === "vat-duplicate-uuid-v1" ? duplicates
      : rule.id === "vat-type-e-v1" ? adjustments
      : rule.id === "vat-unclassified-v1" ? unclassified
      : rule.id === "vat-rate-split-v1" ? annotated.length : 0;
    ruleStates.push({ id: rule.id, version: rule.version, title: rule.title, status: "applied", affectedCount: affected });
  }
  return { rows: annotated, warnings, ruleStates };
}

function formatCentsShort(cents) {
  const value = BigInt(String(cents || "0"));
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(3, "0");
  return `${sign}$${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export const __test = { VAT_RULES };
