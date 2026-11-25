import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { classifyCfdiFolder, parseFiles } from "../src/cfdi/parser.js";
import { buildCfdiAnalysis } from "../src/cfdi/analysis.js";
import { buildCfdiWorkbookSpec } from "../src/cfdi/exporter.js";
import { cfdiState, renderCfdiWorkspace } from "../src/cfdi/workspace.js";

// ZIP CFDI y clasificación por carpeta (reporte de Aurea, 2026-11-22):
// el ZIP se procesaba, pero cada XML perdía su carpeta de origen (solo
// quedaba el nombre base) y no había ninguna clasificación por carpeta:
// ni en la lista, ni en la descarga. Los archivos no-XML del ZIP se
// ignoraban en silencio.

const makeXml = ({ uuid, folio = "7", total = "1160.00" } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="${folio}" Fecha="2026-09-01T10:00:00" SubTotal="1000.00" Total="${total}" Moneda="MXN" TipoDeComprobante="I" FormaPago="03" MetodoPago="PUE">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Emisor local"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="Receptor local"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="10101504" Cantidad="1" ClaveUnidad="H87" Descripcion="Servicio local" ValorUnitario="1000.00" Importe="1000.00"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="160.00"><cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="160.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital UUID="${uuid}"/></cfdi:Complemento>
</cfdi:Comprobante>`;

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const UUID_C = "33333333-3333-4333-8333-333333333333";

async function makeZipFile(entries) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(entries)) zip.file(path, content);
  const buffer = await zip.generateAsync({ type: "arraybuffer" });
  return { name: "comprobantes.zip", size: buffer.byteLength, async arrayBuffer() { return buffer; } };
}

function resetCfdiState() {
  Object.assign(cfdiState, {
    analysis: null, fileCount: 0, queuedFiles: [], queueMessage: "", status: "empty",
    error: "", activeTab: "overview", savedRuns: [], historyBusy: false,
    configStatus: "disabled", configMessage: "", user: null,
  });
}

test("la clasificación por carpeta distingue emitidos, recibidos, periodo y RFC", () => {
  assert.deepEqual(classifyCfdiFolder("Emitidos/2026-01/factura.xml"), {
    sourceFolder: "Emitidos/2026-01", side: "emitido", period: "2026-01", rfcFolder: "", label: "Emitidos · 2026-01",
  });
  assert.equal(classifyCfdiFolder("Recibidos/factura.xml").side, "recibido");
  assert.equal(classifyCfdiFolder("Recibidos/factura.xml").label, "Recibidos");
  assert.equal(classifyCfdiFolder("AAA010101AAA/factura.xml").rfcFolder, "AAA010101AAA");
  assert.equal(classifyCfdiFolder("Ventas/2026_02/factura.xml").side, "emitido");
  assert.equal(classifyCfdiFolder("Ventas/2026_02/factura.xml").period, "2026-02");
  assert.equal(classifyCfdiFolder("Compras/factura.xml").side, "recibido");
  assert.deepEqual(classifyCfdiFolder("factura.xml"), {
    sourceFolder: "", side: null, period: "", rfcFolder: "", label: "Sin carpeta",
  });
  assert.equal(classifyCfdiFolder("").label, "Sin carpeta");
});

test("un ZIP con carpetas anidadas conserva la carpeta de origen de cada XML", async () => {
  const file = await makeZipFile({
    "Emitidos/2026-01/factura-a.xml": makeXml({ uuid: UUID_A, folio: "7" }),
    "Recibidos/factura-b.xml": makeXml({ uuid: UUID_B, folio: "8" }),
    "factura-c.xml": makeXml({ uuid: UUID_C, folio: "9" }),
  });
  const result = await parseFiles([file]);
  assert.equal(result.facturas.length, 3);
  const byUuid = new Map(result.facturas.map((invoice) => [invoice.uuid, invoice]));
  assert.equal(byUuid.get(UUID_A).sourceFolder, "Emitidos/2026-01");
  assert.equal(byUuid.get(UUID_A).sourcePath, "Emitidos/2026-01/factura-a.xml");
  assert.equal(byUuid.get(UUID_A).folderClassification.side, "emitido");
  assert.equal(byUuid.get(UUID_A).folderClassification.period, "2026-01");
  assert.equal(byUuid.get(UUID_B).sourceFolder, "Recibidos");
  assert.equal(byUuid.get(UUID_B).folderClassification.side, "recibido");
  assert.equal(byUuid.get(UUID_C).sourceFolder, "");
  assert.equal(byUuid.get(UUID_C).folderClassification.label, "Sin carpeta");
  assert.deepEqual([...(result.zipSummary?.folders ?? [])].sort(), ["Emitidos/2026-01", "Recibidos"]);
});

test("dos XML con el mismo nombre en carpetas distintas no se confunden", async () => {
  const file = await makeZipFile({
    "Emitidos/factura.xml": makeXml({ uuid: UUID_A, folio: "7" }),
    "Recibidos/factura.xml": makeXml({ uuid: UUID_B, folio: "8" }),
  });
  const result = await parseFiles([file]);
  assert.equal(result.facturas.length, 2);
  assert.deepEqual(result.facturas.map((invoice) => invoice.sourceFolder).sort(), ["Emitidos", "Recibidos"]);
  assert.notEqual(result.facturas[0].uuid, result.facturas[1].uuid);
});

test("los archivos no-XML del ZIP se omiten y se reportan, sin romper el análisis", async () => {
  const file = await makeZipFile({
    "Emitidos/factura-a.xml": makeXml({ uuid: UUID_A, folio: "7" }),
    "Emitidos/notas.txt": "pendiente de revisar",
    "Emitidos/foto.png": "binario",
    "._factura-a.xml": makeXml({ uuid: UUID_B, folio: "8" }),
    "Emitidos/2026-01/": null,
  });
  const result = await parseFiles([file]);
  assert.equal(result.facturas.length, 1);
  assert.equal(result.facturas[0].uuid, UUID_A);
  assert.ok((result.zipSummary?.skippedEntries ?? []).includes("Emitidos/notas.txt"));
  assert.ok((result.zipSummary?.skippedEntries ?? []).includes("Emitidos/foto.png"));
  assert.ok((result.zipSummary?.skippedEntries ?? []).includes("._factura-a.xml"));
  assert.ok((result.zipSummary?.skippedCount ?? 0) >= 3);
});

test("un ZIP sin XML explica que no hay comprobantes que analizar", async () => {
  const file = await makeZipFile({ "notas.txt": "nada que ver" });
  await assert.rejects(() => parseFiles([file]), /No se encontraron archivos XML/);
});

test("la lista de facturas muestra la carpeta de origen y su clasificación", async () => {
  const file = await makeZipFile({
    "Emitidos/2026-01/factura-a.xml": makeXml({ uuid: UUID_A, folio: "7" }),
  });
  const parsed = await parseFiles([file]);
  try {
    resetCfdiState();
    cfdiState.analysis = buildCfdiAnalysis(parsed);
    cfdiState.status = "ready";
    cfdiState.activeTab = "invoices";
    const html = renderCfdiWorkspace();
    assert.match(html, /Carpeta de origen/);
    assert.match(html, /Emitidos\/2026-01/);
    assert.match(html, /Emitidos · 2026-01/);
  } finally {
    resetCfdiState();
  }
});

test("la descarga conserva carpeta de origen y clasificación por comprobante", async () => {
  const file = await makeZipFile({
    "Emitidos/2026-01/factura-a.xml": makeXml({ uuid: UUID_A, folio: "7" }),
    "Recibidos/factura-b.xml": makeXml({ uuid: UUID_B, folio: "8" }),
  });
  const parsed = await parseFiles([file]);
  const analysis = buildCfdiAnalysis(parsed);
  const spec = buildCfdiWorkbookSpec({ analysis, generatedAt: "2026-09-30T12:00:00.000Z" });
  const sheet = spec.sheets.find((item) => item.name === "Comprobantes");
  assert.ok(sheet.rows[0].includes("Carpeta de origen"));
  assert.ok(sheet.rows[0].includes("Clasificación por carpeta"));
  const rowA = sheet.rows.find((row) => row[0] === UUID_A);
  assert.equal(rowA.at(-2), "Emitidos/2026-01");
  assert.equal(rowA.at(-1), "Emitidos · 2026-01");
  const rowB = sheet.rows.find((row) => row[0] === UUID_B);
  assert.equal(rowB.at(-2), "Recibidos");
  assert.equal(rowB.at(-1), "Recibidos");
  const summary = spec.sheets.find((item) => item.name === "Resumen");
  assert.ok(JSON.stringify(summary.rows).includes("Carpetas de origen"));
  assert.ok(JSON.stringify(summary.rows).includes("Emitidos/2026-01"));
  assert.ok(JSON.stringify(summary.rows).includes("Clasificados por carpeta"));
});
