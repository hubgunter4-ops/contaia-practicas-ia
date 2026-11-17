// ContaIA · Bloque 60: valida los códigos de un análisis CFDI contra los
// catálogos oficiales del SAT. Puro y síncrono para los catálogos pequeños;
// c_ClaveProdServ y c_ClaveUnidad solo se comprueban si quien llama pasa
// sus resolvers (cargados bajo demanda en ./sat-catalogs/big-catalogs.js).
// Un código ausente es una señal de revisión, no un dictamen: el catálogo
// integrado tiene fecha (ver SAT_CATALOGS_META) y el SAT lo actualiza.
import {
  isDeprecatedCatalogCode,
  isKnownCatalogCode,
  isValidTasaOCuota,
} from "../sat-catalogs/lookups.js";

const CATALOG_FIELD = {
  formaPago: "c_FormaPago",
  metodoPago: "c_MetodoPago",
  tipo: "c_TipoDeComprobante",
  moneda: "c_Moneda",
  usoCFDI: "c_UsoCFDI",
  regimenFiscalEmisor: "c_RegimenFiscal",
  regimenFiscalReceptor: "c_RegimenFiscal",
  exportacion: "c_Exportacion",
  tipoRelacion: "c_TipoRelacion",
  objetoImp: "c_ObjetoImp",
  impuesto: "c_Impuesto",
  factor: "c_TipoFactor",
};

function checkCode(findings, { scope, uuid, field, value, catalogKey }) {
  const code = String(value ?? "").trim();
  if (!code) return;
  const key = `${scope}|${field}|${code}`;
  const existing = findings.get(key);
  if (existing) { existing.occurrences += 1; return; }
  if (!isKnownCatalogCode(catalogKey, code)) {
    findings.set(key, {
      scope, uuid, field, value: code, occurrences: 1,
      message: `${fieldLabel(field)} ${code} no está en ${CATALOG_FIELD[field] || catalogKey}`,
    });
  } else if (isDeprecatedCatalogCode(catalogKey, code)) {
    findings.set(key, {
      scope, uuid, field, value: code, occurrences: 1, deprecated: true,
      message: `${fieldLabel(field)} ${code} está marcado obsoleto en ${CATALOG_FIELD[field] || catalogKey}`,
    });
  }
}

function fieldLabel(field) {
  return {
    formaPago: "FormaPago", metodoPago: "MetodoPago", tipo: "TipoDeComprobante",
    moneda: "Moneda", usoCFDI: "UsoCFDI", regimenFiscalEmisor: "Régimen fiscal del emisor",
    regimenFiscalReceptor: "Régimen fiscal del receptor", exportacion: "Exportación",
    tipoRelacion: "TipoRelacion", objetoImp: "ObjetoImp", impuesto: "Impuesto", factor: "TipoFactor",
  }[field] || field;
}

function checkTaxDetail(findings, { scope, uuid, detail }) {
  const tax = String(detail?.tax ?? "").trim();
  const factor = String(detail?.factor ?? "").trim();
  const rate = detail?.rate;
  const kind = detail?.kind === "retention" ? "retention" : "transfer";
  checkCode(findings, { scope, uuid, field: "impuesto", value: tax, catalogKey: "impuesto" });
  checkCode(findings, { scope, uuid, field: "factor", value: factor, catalogKey: "tipoFactor" });
  if (!tax || !factor || factor === "Exento") return;
  // El IVA a tasa lo cubre ya la alerta tax_rate_unsupported del parser
  // (tasas 0%/8%/16%); aquí no se duplica.
  if (tax === "002" && factor === "Tasa") return;
  const numericRate = Number(rate);
  if (!Number.isFinite(numericRate)) {
    const key = `${scope}|tasa|${tax}|${factor}|sin-tasa`;
    const existing = findings.get(key);
    if (existing) { existing.occurrences += 1; return; }
    findings.set(key, {
      scope, uuid, field: "tasa", value: "", occurrences: 1,
      message: `Tasa sin valor en c_TasaOCuota para ${tax} ${factor} (${kind === "transfer" ? "traslado" : "retención"})`,
    });
    return;
  }
  if (!isValidTasaOCuota({ impuesto: tax, factor, rate: numericRate, kind })) {
    const key = `${scope}|tasa|${tax}|${factor}|${numericRate}`;
    const existing = findings.get(key);
    if (existing) { existing.occurrences += 1; return; }
    findings.set(key, {
      scope, uuid, field: "tasa", value: String(numericRate), occurrences: 1,
      message: `Tasa ${numericRate} no válida en c_TasaOCuota para ${tax} ${factor} (${kind === "transfer" ? "traslado" : "retención"})`,
    });
  }
}

/**
 * Valida un análisis (facturas, pagos, conceptos) contra los catálogos.
 * resolvers opcionales: { describeClaveProdServ(code), describeClaveUnidad(code) }
 * (null = ese catálogo aún no está cargado y no se comprueba).
 * Devuelve hallazgos sin duplicar por (ámbito, campo, valor).
 */
export function validateAnalysisCatalogs(analysis, resolvers = {}) {
  const findings = new Map();
  const facturas = Array.isArray(analysis?.facturas) ? analysis.facturas : [];
  const pagos = Array.isArray(analysis?.pagos) ? analysis.pagos : [];
  const conceptos = Array.isArray(analysis?.conceptos) ? analysis.conceptos : [];

  for (const invoice of facturas) {
    const uuid = invoice?.uuid || "";
    checkCode(findings, { scope: "factura", uuid, field: "formaPago", value: invoice?.formaPagoCode, catalogKey: "formaPago" });
    checkCode(findings, { scope: "factura", uuid, field: "metodoPago", value: invoice?.metodoPago, catalogKey: "metodoPago" });
    checkCode(findings, { scope: "factura", uuid, field: "tipo", value: invoice?.tipo, catalogKey: "tipoComprobante" });
    checkCode(findings, { scope: "factura", uuid, field: "moneda", value: invoice?.moneda, catalogKey: "moneda" });
    checkCode(findings, { scope: "factura", uuid, field: "usoCFDI", value: invoice?.usoCFDI, catalogKey: "usoCfdi" });
    checkCode(findings, { scope: "factura", uuid, field: "regimenFiscalEmisor", value: invoice?.regimenFiscalEmisor, catalogKey: "regimenFiscal" });
    checkCode(findings, { scope: "factura", uuid, field: "regimenFiscalReceptor", value: invoice?.regimenFiscalReceptor, catalogKey: "regimenFiscal" });
    checkCode(findings, { scope: "factura", uuid, field: "exportacion", value: invoice?.exportacion, catalogKey: "exportacion" });
    for (const relation of Array.isArray(invoice?.cfdiRelations) ? invoice.cfdiRelations : []) {
      checkCode(findings, { scope: "factura", uuid, field: "tipoRelacion", value: relation?.type, catalogKey: "tipoRelacion" });
    }
    for (const code of Array.isArray(invoice?.taxObjectCodes) ? invoice.taxObjectCodes : []) {
      checkCode(findings, { scope: "factura", uuid, field: "objetoImp", value: code, catalogKey: "objetoImp" });
    }
    for (const detail of Array.isArray(invoice?.taxDetails) ? invoice.taxDetails : []) {
      checkTaxDetail(findings, { scope: "factura", uuid, detail });
    }
  }

  for (const payment of pagos) {
    const uuid = payment?.uuid || "";
    checkCode(findings, { scope: "pago", uuid, field: "formaPago", value: payment?.formaPagoCode, catalogKey: "formaPago" });
    checkCode(findings, { scope: "pago", uuid, field: "moneda", value: payment?.monedaPago, catalogKey: "moneda" });
    for (const detail of Array.isArray(payment?.taxDetails) ? payment.taxDetails : []) {
      checkTaxDetail(findings, { scope: "pago", uuid, detail });
    }
  }

  const describeProdServ = typeof resolvers.describeClaveProdServ === "function" ? resolvers.describeClaveProdServ : null;
  const describeUnidad = typeof resolvers.describeClaveUnidad === "function" ? resolvers.describeClaveUnidad : null;
  for (const concept of conceptos) {
    const uuid = concept?.uuid || "";
    if (describeProdServ) {
      const code = String(concept?.claveProdServ ?? "").trim();
      if (code) {
        const key = `concepto|claveProdServ|${code}`;
        if (!describeProdServ(code)) {
          const existing = findings.get(key);
          if (existing) existing.occurrences += 1;
          else findings.set(key, { scope: "concepto", uuid, field: "claveProdServ", value: code, occurrences: 1, message: `ClaveProdServ ${code} no está en c_ClaveProdServ` });
        }
      }
    }
    if (describeUnidad) {
      const code = String(concept?.unidad ?? "").trim();
      if (code) {
        const key = `concepto|claveUnidad|${code}`;
        if (!describeUnidad(code)) {
          const existing = findings.get(key);
          if (existing) existing.occurrences += 1;
          else findings.set(key, { scope: "concepto", uuid, field: "claveUnidad", value: code, occurrences: 1, message: `ClaveUnidad ${code} no está en c_ClaveUnidad` });
        }
      }
    }
  }

  return [...findings.values()];
}
