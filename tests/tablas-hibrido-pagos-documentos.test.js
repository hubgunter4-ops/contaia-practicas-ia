// Fase 1, Paso 6 — Extraer cada DoctoRelacionado de cada pago.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.
//
// Regla del plan (Paso 6): los ocho campos del documento se extraen
// tal como vienen en el XML, sin recalcular el insoluto. Si el XML
// trae un insoluto mal, hay que verlo y marcarlo en la Fase 2
// (validación V1: Ant - Pagado = Insoluto), no esconderlo en el
// parser.

import test from "node:test";
import assert from "node:assert/strict";
import { parseComplementoPago } from "../src/tablas-hibrido/pagos/core/parser.js";

// Esqueleto de CFDI 4.0 + Pagos 2.0 + timbre, con los nodos Pago que
// reciba.
function complementoConPagos(pagosXml, totales = "1500.50") {
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="P" Folio="101" Fecha="2026-01-15T10:30:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="A1B2C3D4-E5F6-4789-ABCD-EF0123456789" FechaTimbrado="2026-01-15T10:31:00" RfcProvCertif="AAA010101AAA" SelloCFD="abc" NoCertificadoSAT="123" SelloSAT="xyz"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${totales}"/>
${pagosXml}
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

test("parser: un pago que liquida dos facturas da dos documentos con sus tres importes exactos", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="2800.25">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" Serie="A" Folio="1024" MonedaDR="MXN" NumParcialidad="2" ImpSaldoAnt="5000.00" ImpPagado="2000.00" ImpSaldoInsoluto="3000.00" ObjetoImpDR="01"/>
        <pago20:DoctoRelacionado IdDocumento="22222222-3333-4444-5555-666666666666" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="800.25" ImpPagado="800.25" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "2800.25"));
  assert.equal(resultado.aplica, true);
  assert.deepEqual(resultado.pagos[0].documentos, [
    {
      idDocumento: "11111111-2222-3333-4444-555555555555",
      serie: "A",
      folio: "1024",
      monedaDR: "MXN",
      numParcialidad: 2,
      impSaldoAnt: 5000,
      impPagado: 2000,
      impSaldoInsoluto: 3000,
    },
    {
      idDocumento: "22222222-3333-4444-5555-666666666666",
      serie: null,
      folio: null,
      monedaDR: "MXN",
      numParcialidad: 1,
      impSaldoAnt: 800.25,
      impPagado: 800.25,
      impSaldoInsoluto: 0,
    },
  ]);
});

test("parser: el insoluto se extrae tal como viene, sin recalcularlo (la V1 lo marcará en Fase 2)", () => {
  // Ant 1000 - Pagado 400 = 600, pero el XML trae 999: el parser
  // debe mostrar 999, no esconder el error recalculando a 600.
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="400.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1000.00" ImpPagado="400.00" ImpSaldoInsoluto="999.00" ObjetoImpDR="01"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "400.00"));
  assert.equal(resultado.pagos[0].documentos[0].impSaldoInsoluto, 999);
  assert.equal(resultado.pagos[0].documentos[0].impSaldoAnt, 1000);
  assert.equal(resultado.pagos[0].documentos[0].impPagado, 400);
});

test("parser: el orden de los documentos es el del XML", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="350.00">
        <pago20:DoctoRelacionado IdDocumento="AAAAAAAA-1111-2222-3333-444444444444" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="100.00" ImpPagado="100.00" ImpSaldoInsoluto="0.00"/>
        <pago20:DoctoRelacionado IdDocumento="BBBBBBBB-1111-2222-3333-444444444444" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="250.00" ImpPagado="250.00" ImpSaldoInsoluto="0.00"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "350.00"));
  assert.deepEqual(
    resultado.pagos[0].documentos.map((docto) => docto.idDocumento),
    ["AAAAAAAA-1111-2222-3333-444444444444", "BBBBBBBB-1111-2222-3333-444444444444"],
  );
});

test("parser: un pago sin documentos trae una lista vacía, no un error", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="01" MonedaP="MXN" Monto="50.00"/>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "50.00"));
  assert.equal(resultado.aplica, true);
  assert.deepEqual(resultado.pagos[0].documentos, []);
});

test("parser: un documento con solo IdDocumento da el resto en null", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="10.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "10.00"));
  assert.deepEqual(resultado.pagos[0].documentos, [
    {
      idDocumento: "11111111-2222-3333-4444-555555555555",
      serie: null,
      folio: null,
      monedaDR: null,
      numParcialidad: null,
      impSaldoAnt: null,
      impPagado: null,
      impSaldoInsoluto: null,
    },
  ]);
});

test("parser: un importe ausente o no numérico queda en null y el documento sale igual", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="10.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="100.00" ImpPagado="no-numero"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "10.00"));
  assert.equal(resultado.pagos[0].documentos.length, 1);
  assert.equal(resultado.pagos[0].documentos[0].impSaldoAnt, 100);
  assert.equal(resultado.pagos[0].documentos[0].impPagado, null);
  assert.equal(resultado.pagos[0].documentos[0].impSaldoInsoluto, null);
});

test("parser: los documentos de pagos distintos no se mezclan", () => {
  const pagoA = `      <pago20:Pago FechaPago="2026-01-12T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="100.00">
        <pago20:DoctoRelacionado IdDocumento="AAAAAAAA-1111-2222-3333-444444444444" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="100.00" ImpPagado="100.00" ImpSaldoInsoluto="0.00"/>
      </pago20:Pago>`;
  const pagoB = `      <pago20:Pago FechaPago="2026-01-13T09:00:00" FormaDePagoP="02" MonedaP="MXN" Monto="200.00">
        <pago20:DoctoRelacionado IdDocumento="BBBBBBBB-1111-2222-3333-444444444444" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="200.00" ImpPagado="200.00" ImpSaldoInsoluto="0.00"/>
        <pago20:DoctoRelacionado IdDocumento="CCCCCCCC-1111-2222-3333-444444444444" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="50.00" ImpPagado="0.00" ImpSaldoInsoluto="50.00"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(`${pagoA}\n${pagoB}`, "300.00"));
  assert.equal(resultado.pagos.length, 2);
  assert.equal(resultado.pagos[0].documentos.length, 1);
  assert.equal(resultado.pagos[0].documentos[0].idDocumento, "AAAAAAAA-1111-2222-3333-444444444444");
  assert.equal(resultado.pagos[1].documentos.length, 2);
  assert.equal(resultado.pagos[1].documentos[1].idDocumento, "CCCCCCCC-1111-2222-3333-444444444444");
});

test("parser: la MonedaDR se extrae tal cual, aunque no sea MXN", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="USD" Monto="10.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="USD" NumParcialidad="1" ImpSaldoAnt="10.00" ImpPagado="10.00" ImpSaldoInsoluto="0.00"/>
      </pago20:Pago>`;
  const resultado = parseComplementoPago(complementoConPagos(pago, "10.00"));
  assert.equal(resultado.pagos[0].documentos[0].monedaDR, "USD");
  assert.equal(resultado.pagos[0].moneda, "USD");
});

test("parser: los prefijos distintos de otro PAC parsean los documentos igual", () => {
  const pago = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="1200.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1200.00" ImpPagado="1200.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>`;
  const xmlOtroPac = complementoConPagos(pago, "1200.00")
    .replaceAll("cfdi:", "c:")
    .replaceAll("pago20:", "pg:")
    .replaceAll("tfd:", "tf:")
    .replace("xmlns:cfdi=", "xmlns:c=")
    .replace("xmlns:pago20=", "xmlns:pg=")
    .replace("xmlns:tfd=", "xmlns:tf=");
  const resultado = parseComplementoPago(xmlOtroPac);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.pagos[0].documentos.length, 1);
  assert.equal(resultado.pagos[0].documentos[0].idDocumento, "11111111-2222-3333-4444-555555555555");
  assert.equal(resultado.pagos[0].documentos[0].impSaldoInsoluto, 0);
});

test("parser: un 'no aplica' no trae clave pagos y por tanto tampoco documentos", () => {
  const xmlIngreso = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" SubTotal="1000.00" Moneda="MXN" Total="1160.00" TipoDeComprobante="I" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="G03"/>
</cfdi:Comprobante>`;
  const resultado = parseComplementoPago(xmlIngreso);
  assert.deepEqual(resultado, { aplica: false, motivo: "sin-complemento" });
  assert.ok(!("pagos" in resultado));
});
