// ContaIA · Bloque 60: catálogos del SAT en el analizador de CFDI.
// (a) Un XML válido (10101504/H87, forma 03, uso G03, regímenes 626/605,
//     IVA 16%) muestra en la vista las descripciones oficiales del SAT
//     (forma de pago, moneda, uso, regímenes, producto y unidad) y no
//     produce la alerta de catálogo.
// (b) Un XML con códigos fuera de catálogo (forma 77, producto 99999999,
//     unidad ZZZ, IEPS 16%) produce la alerta catalog_code_unknown con
//     el detalle de cada código y los conceptos marcan «no encontrado».
// El login usa el cliente Supabase falso del Bloque 57, sin red ni
// sesión real; el análisis corre en el Web Worker local.
import { test, expect } from "@playwright/test";

const validXml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="1160.00" Moneda="MXN" TipoDeComprobante="I" FormaPago="03" MetodoPago="PUE" Exportacion="01">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local" RegimenFiscal="626"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local" RegimenFiscal="605" UsoCFDI="G03"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="10101504" Cantidad="1" ClaveUnidad="H87" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="11111111-1111-4111-8111-111111111111"/></cfdi:Complemento>
</cfdi:Comprobante>`;

const invalidXml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="7" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="1160.00" Moneda="MXN" TipoDeComprobante="I" FormaPago="77" MetodoPago="PUE" Exportacion="01">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local" RegimenFiscal="626"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local" RegimenFiscal="605" UsoCFDI="G03"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="99999999" Cantidad="1" ClaveUnidad="ZZZ" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/><cfdi:Traslado Base="1000.00" Impuesto="003" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="22222222-2222-4222-8222-222222222222"/></cfdi:Complemento>
</cfdi:Comprobante>`;

async function mountCfdi(page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(async () => {
    const { bindCfdiWorkspace, cfdiState, renderCfdiWorkspace, resetCfdiWorkspace } = await import("/src/cfdi/workspace.js");
    resetCfdiWorkspace();
    document.body.innerHTML = '<div class="app-shell app-shell--fiscal"><div class="main-shell main-shell-live"><div id="cfdi-worker-host"></div></div></div>';
    const root = document.querySelector("#cfdi-worker-host");
    const render = () => { root.innerHTML = renderCfdiWorkspace(); };
    bindCfdiWorkspace(root, { onUpdate: render });
    cfdiState.status = "empty";
    render();
  });
}

async function analyzeXml(page, xml, name) {
  await mountCfdi(page);
  await page.locator("[data-cfdi-files]").setInputFiles({ name, mimeType: "application/xml", buffer: Buffer.from(xml) });
  await expect(page.getByText("1 archivo(s) seleccionado(s)")).toBeVisible();
  await page.locator("[data-cfdi-analyze-batch]").click();
  await expect(page.locator(".cfdi-progress.is-ready")).toContainText("1 archivo(s) leídos");
  await expect(page.locator(".cfdi-metrics")).toContainText("Facturas");
}

test("Bloque 60 (a): un XML válido muestra las descripciones oficiales del SAT y no alerta", async ({ page }) => {
  await analyzeXml(page, validXml, "factura-valida.xml");
  const results = page.locator(".cfdi-results");
  await expect(results).toContainText("Transferencia electrónica de fondos");
  await expect(results).toContainText("Peso Mexicano");
  await expect(results).toContainText("Gastos en general");
  await expect(results).toContainText("Régimen Simplificado de Confianza");
  await expect(page.locator(".cfdi-alert", { hasText: "Código fuera de los catálogos oficiales del SAT" })).toHaveCount(0);
  await page.locator('[data-cfdi-tab="concepts"]').click();
  // Los catálogos enormes se cargan bajo demanda; la descripción aparece
  // cuando el módulo llega al navegador.
  await expect(page.locator(".cfdi-tab-panel")).toContainText("Visón", { timeout: 30000 });
  await expect(page.locator(".cfdi-tab-panel")).toContainText("Pieza", { timeout: 30000 });
});

test("Bloque 60 (b): códigos fuera de catálogo avisan claro, no se aceptan en silencio", async ({ page }) => {
  await analyzeXml(page, invalidXml, "factura-invalida.xml");
  const alert = page.locator(".cfdi-alert", { hasText: "Código fuera de los catálogos oficiales del SAT" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("FormaPago 77 no está en c_FormaPago");
  await expect(alert).toContainText("Tasa 0.16 no válida en c_TasaOCuota para 003 Tasa (traslado)");
  await page.locator('[data-cfdi-tab="concepts"]').click();
  await expect(page.locator(".cfdi-tab-panel")).toContainText("código no encontrado en c_ClaveProdServ", { timeout: 30000 });
  await expect(page.locator(".cfdi-tab-panel")).toContainText("código no encontrado en c_ClaveUnidad", { timeout: 30000 });
  // Al recalcular con los catálogos enormes, la alerta suma los conceptos.
  await expect(alert).toContainText("ClaveProdServ 99999999 no está en c_ClaveProdServ", { timeout: 30000 });
});
