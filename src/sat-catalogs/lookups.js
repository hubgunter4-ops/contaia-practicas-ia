// ContaIA · Bloque 60: consultas sobre los catálogos del SAT.
// Datos en ./catalogs.js (generados por scripts/extract-sat-catalogs.mjs).
// Puro y síncrono: los catálogos pequeños viven en memoria; los enormes
// (c_ClaveProdServ, c_ClaveUnidad) se resuelven en ./big-catalogs.js.
import { SAT_CATALOGS, TASA_O_CUOTA } from "./catalogs.js";

const byCode = new Map();
function entriesOf(key) {
  if (!byCode.has(key)) {
    const catalog = SAT_CATALOGS[key];
    if (!catalog) throw new Error(`Catálogo del SAT desconocido: ${key}`);
    byCode.set(key, new Map(catalog.entries.map((entry) => [entry.code, entry])));
  }
  return byCode.get(key);
}

/** Descripción oficial de un código, o null si no está en el catálogo. */
export function describeCatalog(key, code) {
  const entry = entriesOf(key).get(String(code ?? "").trim());
  return entry ? entry.description : null;
}

/** true si el código existe en el catálogo (aunque esté marcado obsoleto). */
export function isKnownCatalogCode(key, code) {
  return entriesOf(key).has(String(code ?? "").trim());
}

/** true si el código existe y el SAT lo marca obsoleto/retirado. */
export function isDeprecatedCatalogCode(key, code) {
  return entriesOf(key).get(String(code ?? "").trim())?.deprecated === true;
}

/** "03 - Transferencia electrónica de fondos"; el código solo si no existe. */
export function formatCatalogCode(key, code) {
  const trimmed = String(code ?? "").trim();
  if (!trimmed) return "";
  const description = describeCatalog(key, trimmed);
  return description ? `${trimmed} - ${description}` : trimmed;
}

export const describeFormaPago = (code) => describeCatalog("formaPago", code);
export const describeMetodoPago = (code) => describeCatalog("metodoPago", code);
export const describeTipoComprobante = (code) => describeCatalog("tipoComprobante", code);
export const describeMoneda = (code) => describeCatalog("moneda", code);
export const describeImpuesto = (code) => describeCatalog("impuesto", code);
export const describeTipoFactor = (code) => describeCatalog("tipoFactor", code);
export const describeUsoCfdi = (code) => describeCatalog("usoCfdi", code);
export const describeRegimenFiscal = (code) => describeCatalog("regimenFiscal", code);
export const describeTipoRelacion = (code) => describeCatalog("tipoRelacion", code);
export const describeObjetoImp = (code) => describeCatalog("objetoImp", code);
export const describeExportacion = (code) => describeCatalog("exportacion", code);
export const describePais = (code) => describeCatalog("pais", code);

/**
 * ¿La tasa/cuota es válida según c_TasaOCuota para ese impuesto y factor?
 * kind: "transfer" (Traslado) o "retention" (Retención). Las filas "Fijo"
 * exigen el valor exacto; las "Rango" aceptan cualquier valor dentro de
 * [min, max]. Un factor "Exento" no lleva tasa: se valida aparte.
 * Devuelve true si la combinación está en el catálogo.
 */
export function isValidTasaOCuota({ impuesto, factor, rate, kind }) {
  const tax = String(impuesto ?? "").trim();
  const numericRate = Number(rate);
  if (!tax || !factor || !Number.isFinite(numericRate)) return false;
  return TASA_O_CUOTA.some((row) => {
    if (row.impuesto !== tax || row.factor !== factor) return false;
    if (kind === "transfer" && !row.traslado) return false;
    if (kind === "retention" && !row.retencion) return false;
    if (row.kind === "Fijo") return numericRate === (row.max ?? null);
    if (row.kind === "Rango") {
      const min = row.min ?? 0;
      const max = row.max ?? Number.POSITIVE_INFINITY;
      return numericRate >= min - Number.EPSILON && numericRate <= max + Number.EPSILON;
    }
    return false;
  });
}
