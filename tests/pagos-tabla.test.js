import assert from "node:assert/strict";
import test from "node:test";
import {
  PAYMENT_TABLE_COLUMNS,
  arithmeticDifference,
  buildNoraCreationPrompt,
  buildPaymentTableCsv,
  emptyPaymentRow,
  normalizePaymentRow,
  parseNoraTableResponse,
  paymentToTableRow,
  rowsFromAnalysis,
  rowStatus,
  summarizePaymentRows,
  validatePaymentRows,
} from "../src/pagos-tabla/table.js";
import { buildPaymentTableWorkbookSpec } from "../src/pagos-tabla/excel.js";
import { parsearXML } from "../src/cfdi/parser.js";

test("columnas coinciden con la lista de la foto, en orden", () => {
  assert.deepEqual(
    PAYMENT_TABLE_COLUMNS.map((column) => column.label),
    [
      "Fecha de emisión",
      "RFC del Emisor",
      "Razón Social del Emisor",
      "Fecha del pago",
      "Monto total",
      "Total trasladado Base IVA 16%",
      "Total trasladados Impuesto IVA 16%",
      "ID del documento",
      "Serie",
      "Folio",
      "No. de Parcialidad",
      "Importe Saldo anterior",
      "Importe pagado",
      "Importe Saldo Insoluto",
    ],
  );
});

test("paymentToTableRow mapea un pago del parser con Serie/Folio DR", () => {
  const row = paymentToTableRow({
    fechaEmision: "2026-01-15T10:00:00",
    rfcEmisor: "aaa010101aaa",
    nombreEmisor: "Ejemplo SA",
    fechaPago: "2026-01-16T09:00:00",
    montoPago: "1160.00",
    baseIVA16: 1000,
    iva16: 160,
    docRelacionado: "UUID-FACTURA-1",
    serieDR: "A",
    folioDR: "123",
    numParcialidad: "1",
    saldoAnterior: 1160,
    impPagado: 1160,
    saldoInsoluto: 0,
    uuid: "UUID-PAGO-1",
    moneda: "MXN",
  });
  assert.equal(row.fechaEmision, "2026-01-15");
  assert.equal(row.rfcEmisor, "AAA010101AAA");
  assert.equal(row.razonSocialEmisor, "Ejemplo SA");
  assert.equal(row.fechaPago, "2026-01-16");
  assert.equal(row.montoTotal, "1160.00");
  assert.equal(row.baseIVA16, "1000");
  assert.equal(row.impuestoIVA16, "160");
  assert.equal(row.idDocumento, "UUID-FACTURA-1");
  assert.equal(row.serie, "A");
  assert.equal(row.folio, "123");
  assert.equal(row.numParcialidad, "1");
  assert.equal(row.saldoAnterior, "1160");
  assert.equal(row.importePagado, "1160");
  assert.equal(row.saldoInsoluto, "0");
  assert.equal(row.uuidComplemento, "UUID-PAGO-1");
});

test("diferencia aritmética y estado", () => {
  const ok = { saldoAnterior: "1160", importePagado: "580", saldoInsoluto: "580" };
  assert.equal(arithmeticDifference(ok), 0);
  assert.equal(rowStatus(ok), "OK");
  const bad = { saldoAnterior: "1000", importePagado: "500", saldoInsoluto: "400" };
  assert.equal(arithmeticDifference(bad), 100);
  assert.equal(rowStatus(bad), "Revisar");
  assert.equal(arithmeticDifference({ saldoAnterior: "", importePagado: "1", saldoInsoluto: "1" }), null);
  assert.equal(rowStatus({ saldoAnterior: "", importePagado: "1", saldoInsoluto: "1" }), "Revisar");
});

test("rowsFromAnalysis y resumen con sumas", () => {
  const analysis = {
    pagos: [
      { fechaEmision: "2026-01-01", rfcEmisor: "AAA010101AAA", nombreEmisor: "A", fechaPago: "2026-01-02", montoPago: "100", baseIVA16: 86.21, iva16: 13.79, docRelacionado: "U1", serieDR: "A", folioDR: "1", numParcialidad: "1", saldoAnterior: 100, impPagado: 100, saldoInsoluto: 0, uuid: "P1", moneda: "MXN" },
      { fechaEmision: "2026-01-03", rfcEmisor: "BBB020202BBB", nombreEmisor: "B", fechaPago: "2026-01-04", montoPago: "200", baseIVA16: 172.41, iva16: 27.59, docRelacionado: "U2", serieDR: "B", folioDR: "2", numParcialidad: "1", saldoAnterior: 200, impPagado: 150, saldoInsoluto: 50, uuid: "P2", moneda: "MXN" },
    ],
  };
  const rows = rowsFromAnalysis(analysis);
  assert.equal(rows.length, 2);
  const summary = summarizePaymentRows(rows);
  assert.equal(summary.count, 2);
  assert.equal(summary.montoTotal, 300);
  assert.equal(summary.importePagado, 250);
  assert.equal(summary.saldoInsoluto, 50);
  assert.equal(summary.diferenciaTotal, 0);
  assert.equal(summary.withDifference, 0);
});

test("validatePaymentRows marca descuadres e importes inválidos", () => {
  const issues = validatePaymentRows([
    { ...emptyPaymentRow(), saldoAnterior: "1000", importePagado: "500", saldoInsoluto: "400", montoTotal: "abc" },
  ]);
  assert.equal(issues.length, 2);
  assert.match(issues[0].message, /no es un importe/);
  assert.match(issues[1].message, /diferencia/);
});

test("normalizePaymentRow limpia importes y fechas", () => {
  const row = normalizePaymentRow({ fechaEmision: "2026-01-15T10:00:00", montoTotal: "$1,160.00", rfcEmisor: " aaa010101aaa " });
  assert.equal(row.fechaEmision, "2026-01-15");
  assert.equal(row.montoTotal, "1160");
  assert.equal(row.rfcEmisor, "aaa010101aaa");
  assert.equal(row.moneda, "MXN");
});

test("CSV incluye encabezado exacto y diferencia calculada", () => {
  const csv = buildPaymentTableCsv([
    { ...emptyPaymentRow(), fechaEmision: "2026-01-15", rfcEmisor: "AAA010101AAA", razonSocialEmisor: "Ejemplo SA", fechaPago: "2026-01-15", montoTotal: "1160", baseIVA16: "1000", impuestoIVA16: "160", idDocumento: "U1", serie: "A", folio: "1", numParcialidad: "1", saldoAnterior: "1160", importePagado: "1160", saldoInsoluto: "0", uuidComplemento: "P1", moneda: "MXN" },
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
  assert.ok(lines[0].startsWith("Fecha de emisión,RFC del Emisor,"));
  assert.ok(lines[0].includes("Importe Saldo Insoluto"));
  assert.ok(lines[1].includes("0.00,OK"));
});

test("prompt de Nora pide JSON con las claves de la tabla", () => {
  const prompt = buildNoraCreationPrompt({ rowCount: 3, periodLabel: "2026-01" });
  assert.match(prompt, /Crea una tabla Excel de complementos de pago/);
  assert.match(prompt, /fechaEmision/);
  assert.match(prompt, /saldoInsoluto/);
  assert.match(prompt, /3 complemento/);
  assert.match(prompt, /No inventes importes/);
});

test("parseNoraTableResponse lee bloque JSON y CSV", () => {
  const json = parseNoraTableResponse('Aquí va:\n```json\n[{"fechaEmision":"2026-01-15","rfcEmisor":"AAA010101AAA","montoTotal":"100"}]\n```');
  assert.equal(json.source, "json");
  assert.equal(json.rows.length, 1);
  assert.equal(json.rows[0].montoTotal, "100");
  const csvText = [
    PAYMENT_TABLE_COLUMNS.map((column) => column.label).join(","),
    "2026-01-15,AAA010101AAA,Ejemplo SA,2026-01-15,100,86.21,13.79,U1,A,1,1,100,100,0",
  ].join("\n");
  const csv = parseNoraTableResponse(csvText);
  assert.equal(csv.source, "csv");
  assert.equal(csv.rows.length, 1);
  assert.equal(csv.rows[0].idDocumento, "U1");
  assert.equal(parseNoraTableResponse("sin tabla aquí"), null);
});

test("workbook spec trae hoja principal, resumen, instrucciones y fórmulas", () => {
  const rows = [
    { ...emptyPaymentRow(), fechaEmision: "2026-01-15", fechaPago: "2026-01-15", montoTotal: "1160", baseIVA16: "1000", impuestoIVA16: "160", saldoAnterior: "1160", importePagado: "1160", saldoInsoluto: "0" },
  ];
  const spec = buildPaymentTableWorkbookSpec(rows, { generatedAt: "2026-01-15T00:00:00.000Z" });
  assert.equal(spec.sheets.length, 3);
  assert.equal(spec.sheets[0].name, "Complementos de pago");
  assert.deepEqual(spec.sheets[0].rows[0].slice(0, 14), PAYMENT_TABLE_COLUMNS.map((column) => column.label));
  assert.equal(spec.sheets[0].rows.length, 3); // encabezado + dato + totales
  const formulas = spec.sheets[0].formulaCells;
  assert.ok(formulas.some((cell) => cell.address === "Q2" && cell.formula === "L2-M2-N2"));
  assert.ok(formulas.some((cell) => cell.address === "R2" && cell.formula.includes("OK")));
  assert.ok(formulas.some((cell) => cell.address === "E3" && cell.formula === "SUM(E2:E2)"));
  assert.equal(spec.sheets[1].name, "Resumen");
  assert.equal(spec.sheets[2].name, "Instrucciones");
  assert.match(spec.fileName, /contaia-complementos-pago-2026-01\.xlsx/);
});

test("workbook spec sin filas no rompe ni inventa totales", () => {
  const spec = buildPaymentTableWorkbookSpec([], { generatedAt: "2026-01-15T00:00:00.000Z" });
  assert.equal(spec.sheets[0].rows.length, 1);
  assert.equal(spec.sheets[0].formulaCells.length, 0);
  assert.equal(spec.sheets[0].totalsRowNumber, null);
});

test("parser captura Serie/Folio del documento relacionado y Totales del Pago", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="4.0" Serie="P" Folio="99" Fecha="2026-01-15T10:00:00" TipoDeComprobante="P" Moneda="MXN" Total="1160.00" Sello="sello">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Ejemplo SA de CV"/>
  <cfdi:Receptor Rfc="BBB020202BBB" Nombre="Cliente SA"/>
  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0"/></cfdi:Conceptos>
  <cfdi:Complemento>
    <pago20:Pagos>
      <pago20:Pago FechaPago="2026-01-16T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="1160.00">
        <pago20:DoctoRelacionado IdDocumento="UUID-FACTURA-1" Serie="A" Folio="123" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1160.00" ImpPagado="1160.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="02">
          <pago20:ImpuestosDR><pago20:TrasladosDR><pago20:TrasladoDR BaseDR="1000.00" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="0.160000" ImporteDR="160.00"/></pago20:TrasladosDR></pago20:ImpuestosDR>
        </pago20:DoctoRelacionado>
        <pago20:Totales MontoTotalPagado="1160.00" TotalTrasladadosBaseIVA16="1000.00" TotalTrasladadosImpuestoIVA16="160.00"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
  <cfdi:TimbreFiscalDigital UUID="UUID-PAGO-1"/>
</cfdi:Comprobante>`;
  const parsed = parsearXML(xml, "pago.xml");
  assert.equal(parsed.pagos.length, 1);
  const pago = parsed.pagos[0];
  assert.equal(pago.serieDR, "A");
  assert.equal(pago.folioDR, "123");
  assert.equal(pago.serieFolioDR, "A-123");
  assert.equal(pago.docRelacionado, "UUID-FACTURA-1");
  assert.equal(pago.numParcialidad, "1");
  assert.equal(pago.totalTrasladadosBaseIVA16, 1000);
  assert.equal(pago.totalTrasladadosImpuestoIVA16, 160);
  assert.equal(pago.montoTotalPagadoTotales, 1160);
  assert.equal(pago.totalesPago.montoTotalPagado, "1160.00");
  const row = paymentToTableRow(pago);
  assert.equal(row.serie, "A");
  assert.equal(row.folio, "123");
  assert.equal(row.baseIVA16, "1000");
  assert.equal(row.impuestoIVA16, "160");
});
