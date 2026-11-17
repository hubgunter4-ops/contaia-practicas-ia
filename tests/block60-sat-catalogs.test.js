// ContaIA · Bloque 60: catálogos oficiales del SAT en el analizador y Pólizas.
// Cubre: conteos y descripciones de los catálogos pequeños, validación de
// c_TasaOCuota (incluye los casos IVA 10% e IEPS 16%, ambos inválidos),
// carga perezosa de c_ClaveProdServ / c_ClaveUnidad, extracción de los
// campos nuevos en el parser y la alerta catalog_code_unknown.
import test from "node:test";
import assert from "node:assert/strict";
import { parseFiles } from "../src/cfdi/parser.js";
import { buildCfdiAnalysis } from "../src/cfdi/analysis.js";
import { validateAnalysisCatalogs } from "../src/cfdi/catalog-validation.js";
import { SAT_CATALOGS, TASA_O_CUOTA } from "../src/sat-catalogs/catalogs.js";
import {
  describeCatalog,
  formatCatalogCode,
  isDeprecatedCatalogCode,
  isKnownCatalogCode,
  isValidTasaOCuota,
} from "../src/sat-catalogs/lookups.js";
import {
  describeClaveProdServ,
  describeClaveUnidad,
  loadBigCatalogs,
  loadClaveProdServ,
  loadClaveUnidad,
  searchClaveProdServ,
} from "../src/sat-catalogs/big-catalogs.js";
import { filterAuditSources } from "../src/journal/audit-filters.js";

const makeXml = ({ formaPago = "03", claveProdServ = "10101504", claveUnidad = "H87", ieps = null } = {}) => {
  const iepsNode = ieps ? `<cfdi:Traslado Base="1000.00" Impuesto="003" TipoFactor="Tasa" TasaOCuota="${ieps}" Importe="160.00"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="1160.00" Moneda="MXN" TipoDeComprobante="I" FormaPago="${formaPago}" MetodoPago="PUE" Exportacion="01">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local" RegimenFiscal="626"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local" RegimenFiscal="605" UsoCFDI="G03"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="${claveProdServ}" Cantidad="1" ClaveUnidad="${claveUnidad}" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/>${iepsNode}</cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="11111111-1111-4111-8111-111111111111"/></cfdi:Complemento>
</cfdi:Comprobante>`;
};

const fileLike = (xml, name = "factura-local.xml") => ({ name, size: 100, async text() { return xml; } });

test("Bloque 60: los catálogos pequeños traen los conteos oficiales del paquete @cfdi/catalogos v4.0.17", () => {
  assert.equal(SAT_CATALOGS.formaPago.entries.length, 22);
  assert.equal(SAT_CATALOGS.metodoPago.entries.length, 2);
  assert.equal(SAT_CATALOGS.tipoComprobante.entries.length, 5);
  assert.equal(SAT_CATALOGS.impuesto.entries.length, 3);
  assert.equal(SAT_CATALOGS.tipoFactor.entries.length, 3);
  assert.equal(SAT_CATALOGS.moneda.entries.length, 183);
  assert.equal(SAT_CATALOGS.pais.entries.length, 250);
  assert.equal(SAT_CATALOGS.regimenFiscal.entries.length, 23);
  assert.equal(SAT_CATALOGS.usoCfdi.entries.length, 25);
  assert.equal(SAT_CATALOGS.tipoRelacion.entries.length, 9);
  assert.equal(SAT_CATALOGS.objetoImp.entries.length, 8);
  assert.equal(SAT_CATALOGS.exportacion.entries.length, 4);
  assert.equal(TASA_O_CUOTA.length, 19);
});

test("Bloque 60: las descripciones oficiales de los códigos que usan las herramientas", () => {
  assert.equal(describeCatalog("formaPago", "03"), "Transferencia electrónica de fondos");
  assert.equal(describeCatalog("formaPago", "01"), "Efectivo");
  assert.equal(describeCatalog("metodoPago", "PUE"), "Pago en una sola exhibición");
  assert.equal(describeCatalog("metodoPago", "PPD"), "Pago en parcialidades o diferido");
  assert.equal(describeCatalog("tipoComprobante", "I"), "Ingreso");
  assert.equal(describeCatalog("tipoComprobante", "P"), "Pago");
  assert.equal(describeCatalog("moneda", "MXN"), "Peso Mexicano");
  assert.equal(describeCatalog("usoCfdi", "G03"), "Gastos en general.");
  assert.equal(describeCatalog("regimenFiscal", "626"), "Régimen Simplificado de Confianza");
  assert.equal(describeCatalog("regimenFiscal", "605"), "Sueldos y Salarios e Ingresos Asimilados a Salarios");
  assert.equal(describeCatalog("impuesto", "002"), "IVA");
  assert.equal(describeCatalog("impuesto", "003"), "IEPS");
  assert.equal(describeCatalog("exportacion", "01"), "No aplica");
  assert.equal(formatCatalogCode("formaPago", "03"), "03 - Transferencia electrónica de fondos");
  assert.equal(formatCatalogCode("formaPago", "77"), "77");
  assert.equal(formatCatalogCode("formaPago", ""), "");
});

test("Bloque 60: un código fuera de catálogo no existe y uno obsoleto se distingue", () => {
  assert.equal(isKnownCatalogCode("formaPago", "77"), false);
  assert.equal(isKnownCatalogCode("moneda", "ZZZ"), false);
  // "XXX" sí existe en c_Moneda (sin moneda / no aplica), así que no sirve
  // como ejemplo de código desconocido.
  assert.equal(isKnownCatalogCode("formaPago", "03"), true);
  assert.equal(isDeprecatedCatalogCode("regimenFiscal", "630"), true);
  assert.equal(isDeprecatedCatalogCode("regimenFiscal", "626"), false);
  assert.equal(isDeprecatedCatalogCode("tipoRelacion", "09"), true);
});

test("Bloque 60: c_TasaOCuota valida tasas fijas y rangos, y rechaza IVA 10% e IEPS 16%", () => {
  assert.equal(isValidTasaOCuota({ impuesto: "002", factor: "Tasa", rate: 0.16, kind: "transfer" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "002", factor: "Tasa", rate: 0.08, kind: "transfer" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "002", factor: "Tasa", rate: 0, kind: "transfer" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "002", factor: "Tasa", rate: 0.10, kind: "transfer" }), false);
  assert.equal(isValidTasaOCuota({ impuesto: "003", factor: "Tasa", rate: 0.16, kind: "transfer" }), false);
  assert.equal(isValidTasaOCuota({ impuesto: "003", factor: "Tasa", rate: 0.265, kind: "transfer" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "003", factor: "Cuota", rate: 55.0852, kind: "transfer" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "003", factor: "Cuota", rate: 60, kind: "transfer" }), false);
  assert.equal(isValidTasaOCuota({ impuesto: "001", factor: "Tasa", rate: 0.35, kind: "retention" }), true);
  assert.equal(isValidTasaOCuota({ impuesto: "001", factor: "Tasa", rate: 0.36, kind: "retention" }), false);
  assert.equal(isValidTasaOCuota({ impuesto: "002", factor: "Tasa", rate: 0.16, kind: "retention" }), true);
});

test("Bloque 60: c_ClaveProdServ trae 52.513 entradas y c_ClaveUnidad 2.418, con búsqueda", async () => {
  const { prodServ, unidad } = await loadBigCatalogs();
  assert.equal(prodServ.size, 52513);
  assert.equal(unidad.size, 2418);
  assert.equal(describeClaveProdServ(prodServ, "10101504"), "Visón");
  assert.equal(describeClaveProdServ(prodServ, "01010101"), "No existe en el catálogo");
  assert.equal(describeClaveProdServ(prodServ, "90101501"), "Restaurantes");
  assert.equal(describeClaveProdServ(prodServ, "99999999"), null);
  assert.equal(describeClaveUnidad(unidad, "H87"), "Pieza");
  assert.equal(describeClaveUnidad(unidad, "E48"), "Unidad de servicio");
  assert.equal(describeClaveUnidad(unidad, "ZZZ"), null);
  const byCode = searchClaveProdServ(prodServ, "101015");
  assert.ok(byCode.length > 0 && byCode.every((item) => item.code.startsWith("101015")));
  const byWord = searchClaveProdServ(prodServ, "Visón");
  assert.ok(byWord.some((item) => item.code === "10101504"));
  assert.deepEqual(searchClaveProdServ(prodServ, ""), []);
  // La segunda carga reutiliza la caché (mismo Mapa, sin reimportar).
  assert.equal(await loadClaveProdServ(), prodServ);
  assert.equal(await loadClaveUnidad(), unidad);
});

test("Bloque 60: el parser extrae UsoCFDI, regímenes fiscales y Exportación, y describe la forma de pago con el catálogo", async () => {
  const parsed = await parseFiles([fileLike(makeXml())]);
  assert.equal(parsed.facturas.length, 1);
  const invoice = parsed.facturas[0];
  assert.equal(invoice.usoCFDI, "G03");
  assert.equal(invoice.regimenFiscalEmisor, "626");
  assert.equal(invoice.regimenFiscalReceptor, "605");
  assert.equal(invoice.exportacion, "01");
  assert.equal(invoice.formaPago, "03 - Transferencia electrónica de fondos");
  assert.equal(invoice.formaPagoCode, "03");
});

test("Bloque 60: un análisis válido no produce hallazgos de catálogo", async () => {
  const parsed = await parseFiles([fileLike(makeXml())]);
  const { prodServ, unidad } = await loadBigCatalogs();
  const findings = validateAnalysisCatalogs(buildCfdiAnalysis(parsed), {
    describeClaveProdServ: (code) => describeClaveProdServ(prodServ, code),
    describeClaveUnidad: (code) => describeClaveUnidad(unidad, code),
  });
  assert.deepEqual(findings, []);
  const alert = buildCfdiAnalysis(parsed).summary.alerts.find((item) => item.code === "catalog_code_unknown");
  assert.equal(alert, undefined);
});

test("Bloque 60: códigos fuera de catálogo y tasa IEPS inválida producen la alerta catalog_code_unknown con detalle", async () => {
  const parsed = await parseFiles([fileLike(makeXml({ formaPago: "77", claveProdServ: "99999999", claveUnidad: "ZZZ", ieps: "0.160000" }))]);
  const analysis = buildCfdiAnalysis(parsed);
  const alert = analysis.summary.alerts.find((item) => item.code === "catalog_code_unknown");
  assert.ok(alert, "la alerta de catálogo debe existir");
  assert.equal(alert.severity, "review");
  assert.ok(alert.details.some((detail) => detail.includes("FormaPago 77 no está en c_FormaPago")));
  assert.ok(alert.details.some((detail) => detail.includes("Tasa 0.16 no válida en c_TasaOCuota para 003 Tasa (traslado)")));
  // Sin los catálogos enormes cargados, los conceptos no se comprueban:
  // al pasarlos, aparecen también los hallazgos de ClaveProdServ/Unidad.
  const { prodServ, unidad } = await loadBigCatalogs();
  const findings = validateAnalysisCatalogs(analysis, {
    describeClaveProdServ: (code) => describeClaveProdServ(prodServ, code),
    describeClaveUnidad: (code) => describeClaveUnidad(unidad, code),
  });
  assert.ok(findings.some((finding) => finding.message.includes("ClaveProdServ 99999999 no está en c_ClaveProdServ")));
  assert.ok(findings.some((finding) => finding.message.includes("ClaveUnidad ZZZ no está en c_ClaveUnidad")));
  // El mismo código repetido en dos facturas se agrupa en un hallazgo.
  const duplicated = validateAnalysisCatalogs({ facturas: [analysis.facturas[0], analysis.facturas[0]], pagos: [], conceptos: [] });
  const formaPagoFinding = duplicated.find((finding) => finding.field === "formaPago");
  assert.equal(formaPagoFinding.occurrences, 2);
});

test("Bloque 60: el filtro de auditoría de Pólizas sigue siendo agnóstico al valor y acepta monedas distintas de MXN", () => {
  const sources = [
    { kind: "invoice", cfdi: { tipo: "I", metodoPago: "PUE", moneda: "USD", fecha: "2026-09-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", uuid: "aaaaaaaa-1111-4111-8111-111111111111" } },
    { kind: "invoice", cfdi: { tipo: "I", metodoPago: "PPD", moneda: "MXN", fecha: "2026-09-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", uuid: "bbbbbbbb-2222-4222-8222-222222222222" } },
  ];
  assert.equal(filterAuditSources(sources, { currency: "USD" }).length, 1);
  assert.equal(filterAuditSources(sources, { currency: "MXN" }).length, 1);
  assert.equal(filterAuditSources(sources, { currency: "all" }).length, 2);
  assert.equal(filterAuditSources(sources, { method: "PUE" }).length, 1);
});
