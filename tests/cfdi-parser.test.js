import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { parseFiles } from "../src/cfdi/parser.js";
import { buildCfdiAnalysis } from "../src/cfdi/analysis.js";

const makeXml = ({ version = "4.0", rate = "0.160000", base = "1000.00", iva = "160.00", total = "1160.00" } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="${version}" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="${total}" Moneda="MXN" TipoDeComprobante="I" FormaPago="03" MetodoPago="PUE">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="10101504" Cantidad="1" ClaveUnidad="H87" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="${base}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${rate}" Importe="${iva}"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${iva}"><cfdi:Traslados><cfdi:Traslado Base="${base}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${rate}" Importe="${iva}"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="11111111-1111-4111-8111-111111111111"/></cfdi:Complemento>
</cfdi:Comprobante>`;

const invoiceXml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="1160.00" Moneda="MXN" TipoDeComprobante="I" FormaPago="03" MetodoPago="PUE">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="10101504" Cantidad="1" ClaveUnidad="H87" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="11111111-1111-4111-8111-111111111111"/></cfdi:Complemento>
</cfdi:Comprobante>`;

test("rechaza un XML CFDI 3.3 con un error explícito de versión", async () => {
  const fileLike = { name: "factura-33.xml", size: 100, async text() { return makeXml({ version: "3.3" }); } };
  await assert.rejects(() => parseFiles([fileLike]), /versión 3\.3, solo se admite CFDI 4\.0/);
});

test("rechaza un XML sin versión con un error explícito", async () => {
  const xml = makeXml().replace(' Version="4.0"', "");
  const fileLike = { name: "factura-sin-version.xml", size: 100, async text() { return xml; } };
  await assert.rejects(() => parseFiles([fileLike]), /versión sin versión, solo se admite CFDI 4\.0/);
});

test("un XML 4.0 al 8% reporta base e IVA 8% correctos", async () => {
  const fileLike = { name: "factura-8.xml", size: 100, async text() { return makeXml({ rate: "0.080000", iva: "80.00", total: "1080.00" }); } };
  const result = await parseFiles([fileLike]);
  assert.equal(result.facturas.length, 1);
  assert.equal(result.facturas[0].baseIva8, 1000);
  assert.equal(result.facturas[0].iva8, 80);
  assert.equal(result.facturas[0].iva16, 0);
  assert.ok(result.facturas[0].taxRates.includes("8"));
});

test("una tasa de IVA desconocida genera la alerta tax_rate_unsupported", async () => {
  const fileLike = { name: "factura-10.xml", size: 100, async text() { return makeXml({ rate: "0.100000", iva: "100.00", total: "1100.00" }); } };
  const parsed = await parseFiles([fileLike]);
  assert.deepEqual(parsed.facturas[0].unsupportedTaxRates, ["10%"]);
  const analysis = buildCfdiAnalysis(parsed);
  const alert = analysis.summary.alerts.find((item) => item.code === "tax_rate_unsupported");
  assert.ok(alert);
  assert.equal(alert.count, 1);
  assert.deepEqual(alert.rates, ["10%"]);
});

test("analiza un ZIP recibido como objeto File-like con arrayBuffer", async () => {
  const zip = new JSZip();
  zip.file("factura-local.xml", invoiceXml);
  const buffer = await zip.generateAsync({ type: "arraybuffer" });
  const fileLike = {
    name: "comprobantes.zip",
    size: buffer.byteLength,
    async arrayBuffer() { return buffer; },
  };

  const result = await parseFiles([fileLike]);

  assert.equal(result.facturas.length, 1);
  assert.equal(result.facturas[0].uuid, "11111111-1111-4111-8111-111111111111");
});

test("el parser extrae el sello y sus últimos 8 caracteres para validar ante el SAT (Bloque 47)", async () => {
  const sello = "aB3dEfGhIjKlMnOpQrStUvWxYz0123456789+/==";
  const xml = makeXml().replace(' TipoDeComprobante="I"', ` Sello="${sello}" TipoDeComprobante="I"`);
  const fileLike = { name: "factura-sello.xml", size: 100, async text() { return xml; } };
  const result = await parseFiles([fileLike]);
  assert.equal(result.facturas[0].sello, sello);
  assert.equal(result.facturas[0].selloFin, sello.slice(-8));

  const withoutSello = await parseFiles([{ name: "factura-sin-sello.xml", size: 100, async text() { return makeXml(); } }]);
  assert.equal(withoutSello.facturas[0].sello, "");
  assert.equal(withoutSello.facturas[0].selloFin, "");
});
