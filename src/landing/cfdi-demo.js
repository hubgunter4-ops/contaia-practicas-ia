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
//
// El parser se carga desde el bundle del vendor (/vendor/cfdi-parser.js,
// generado por scripts/build-site.js con esbuild): el fuente crudo
// src/cfdi/parser.js NO se puede importar en el navegador porque tiene
// imports desnudos ("jszip" y, vía xml-dom.js, "fast-xml-parser") que el
// navegador no resuelve sin import map (la app no tiene ninguno); ese
// import fallaba en producción aunque en Node funcionaba por
// node_modules. El análisis (../cfdi/analysis.js) sí se importa por
// ruta relativa: su cadena (relations.js) no tiene imports desnudos.
// parserUrl es inyectable solo para los tests en Node, donde la ruta
// absoluta /vendor no existe como archivo.
const CFDI_PARSER_VENDOR_URL = "/vendor/cfdi-parser.js";

export async function runCfdiDemo({ parserUrl = CFDI_PARSER_VENDOR_URL } = {}) {
  const { parseFiles } = await import(parserUrl);
  const { buildCfdiAnalysis } = await import("../cfdi/analysis.js");
  const file = new File([SAMPLE_CFDI_XML], SAMPLE_CFDI_FILE_NAME, { type: "text/xml" });
  const parsed = await parseFiles([file]);
  return buildCfdiAnalysis(parsed);
}

// Bandera del video de uso (Bloque 35): el video aún no existe — el
// usuario lo mandará después, como hizo con el video del Asistente
// (Bloque 33). Con la bandera en false no se renderiza nada de la
// sección de video; al llegar el activo se pone en true y se suben
// public/brand/cfdi-demo-video.mp4 y .webp (rutas ya en server.js).
// Especificación esperada: h264 + AAC con narración, ~15 s,
// optimizado a 480×480 como el video del Asistente. NO reutilizar
// el video del Asistente ni ningún otro activo.
export const CFDI_DEMO_VIDEO_ENABLED = false;
export const CFDI_DEMO_VIDEO_SRC = "/brand/cfdi-demo-video.mp4";
export const CFDI_DEMO_VIDEO_POSTER = "/brand/cfdi-demo-video.webp";

// Sección "Mira cómo se usa el analizador": video con controles, sin
// autoplay, preload none y playsinline. Apagada por la bandera hasta
// que el video llegue; no renderiza nada mientras tanto.
export function cfdiDemoVideoHTML({ enabled = CFDI_DEMO_VIDEO_ENABLED } = {}) {
  if (!enabled) return "";
  return `<div class="public-demo-video" data-testid="cfdi-demo-video" data-reveal>
    <h3 id="public-demo-video-title">Mira cómo se usa el analizador</h3>
    <p class="public-demo-video-copy">Un recorrido corto, con datos ficticios, de qué se analiza y qué se revisa.</p>
    <video class="public-demo-video-el" controls preload="none" playsinline poster="${CFDI_DEMO_VIDEO_POSTER}" aria-label="Video: cómo se usa el analizador CFDI">
      <source src="${CFDI_DEMO_VIDEO_SRC}" type="video/mp4" />
      Tu navegador no puede reproducir este video.
    </video>
  </div>`;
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
