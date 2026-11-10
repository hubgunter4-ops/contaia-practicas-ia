// ContaIA · Demo en vivo del analizador CFDI en la landing (Bloque 8).
// "Probar con un ejemplo ficticio" ejecuta el analizador real
// (parseFiles + buildCfdiAnalysis) sobre un CFDI 4.0 ficticio, en el
// navegador, sin registro y sin enviar nada al servidor. Los resultados
// que se muestran son los que calcula el analizador, no valores escritos
// a mano: si el analizador cambiara, la demo cambiaría con él.
// El parser y el análisis se importan de forma diferida (import()),
// así que no pesan en la primera carga de la landing.

// Ejemplo ficticio: Serie A, Folio 7, servicio local de $1,000.00 +
// IVA 16% ($160.00) = $1,160.00 MXN. RFCs genéricos de prueba
// (AAA010101AAA / BBB010101BBB), UUID ficticio.
export const SAMPLE_CFDI_XML = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="1160.00" Moneda="MXN" TipoDeComprobante="I" FormaPago="03" MetodoPago="PUE">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="10101504" Cantidad="1" ClaveUnidad="H87" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="11111111-1111-4111-8111-111111111111"/></cfdi:Complemento>
</cfdi:Comprobante>`;

export const SAMPLE_CFDI_FILE_NAME = "ejemplo-ficticio.xml";

const money = (value) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(value ?? 0);

// Ejecuta el analizador real sobre el ejemplo ficticio y devuelve
// el análisis completo (facturas, totales por moneda y alertas).
export async function runCfdiDemo() {
  const { parseFiles } = await import("../cfdi/parser.js");
  const { buildCfdiAnalysis } = await import("../cfdi/analysis.js");
  const parsed = await parseFiles([{
    name: SAMPLE_CFDI_FILE_NAME,
    size: SAMPLE_CFDI_XML.length,
    async text() { return SAMPLE_CFDI_XML; },
  }]);
  return buildCfdiAnalysis(parsed);
}

// Resumen del análisis para la landing: totales reales del ejemplo
// (facturas, importe, IVA 16% y alertas). Nada inventado.
export function cfdiDemoResultHTML(analysis) {
  const summary = analysis?.summary;
  if (!summary) return "";
  const invoice = analysis.facturas?.[0];
  const totals = summary.totalsByCurrency?.[0];
  const alerts = Array.isArray(summary.alerts) ? summary.alerts : [];
  return `<div class="public-demo-result" data-testid="cfdi-demo-result" role="status">
    <p class="public-demo-result-title">Resultado del ejemplo ficticio</p>
    <dl class="public-demo-result-list">
      <div><dt>Comprobantes</dt><dd>${summary.invoiceCount} factura CFDI 4.0</dd></div>
      <div><dt>Serie y folio</dt><dd>${invoice?.serieFolio ?? "—"}</dd></div>
      <div><dt>Total facturado</dt><dd>${money(totals?.invoiced)} ${totals?.currency ?? ""}</dd></div>
      <div><dt>IVA 16%</dt><dd>${money(invoice?.iva16)}</dd></div>
      <div><dt>Alertas</dt><dd>${alerts.length ? `${alerts.length} para revisar` : "Sin alertas en este ejemplo"}</dd></div>
    </dl>
    <p class="public-demo-result-note">Calculado por el mismo analizador de Herramientas, en tu navegador. El ejemplo usa datos ficticios (RFC AAA010101AAA).</p>
  </div>`;
}
