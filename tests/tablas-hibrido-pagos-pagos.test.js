// Fase 1, Paso 5 — Extraer cada subnodo Pago.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.

import test from "node:test";
import assert from "node:assert/strict";
import { parseComplementoPago } from "../src/tablas-hibrido/pagos/core/parser.js";

// Esqueleto de CFDI 4.0 + Pagos 2.0 + timbre, con los nodos Pago que
// reciba: los DoctoRelacionado se extraen desde el Paso 6, cada uno
// con sus ocho campos tal como vienen en el XML.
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

// Pago completo: transferencia con todos los datos bancarios.
const PAGO_TRANSFERENCIA = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="1200.00" NumOperacion="OP-1" RfcEmisorCtaOrd="AAA010101AAA" NomBancoOrdExt="BANCO EJEMPLO" CtaOrdenante="1234567890" RfcEmisorCtaBen="BBB010101BBB" CtaBeneficiario="0987654321">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1200.00" ImpPagado="1200.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>`;

// Pago en efectivo, sin ningún dato bancario: el caso más común, no
// el borde. No debe perderse el pago entero por faltar el banco.
const PAGO_EFECTIVO = `      <pago20:Pago FechaPago="2026-01-14T10:00:00" FormaDePagoP="01" MonedaP="MXN" Monto="300.50">
        <pago20:DoctoRelacionado IdDocumento="22222222-3333-4444-5555-666666666666" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="300.50" ImpPagado="300.50" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>`;

// Campos bancarios vacíos: la forma que toma un pago sin banco.
const CAMPOS_BANCARIOS_VACIOS = {
  numOperacion: null,
  rfcEmisorCtaOrd: null,
  nomBancoOrdExt: null,
  ctaOrdenante: null,
  rfcEmisorCtaBen: null,
  ctaBeneficiario: null,
};

test("parser: un complemento con dos pagos, uno sin banco, da dos pagos con sus montos", () => {
  const resultado = parseComplementoPago(
    complementoConPagos(`${PAGO_TRANSFERENCIA}\n${PAGO_EFECTIVO}`),
  );
  assert.equal(resultado.aplica, true);
  assert.deepEqual(resultado.pagos, [
    {
      fechaPago: "2026-01-14T09:00:00",
      formaPago: "03",
      moneda: "MXN",
      monto: 1200,
      numOperacion: "OP-1",
      rfcEmisorCtaOrd: "AAA010101AAA",
      nomBancoOrdExt: "BANCO EJEMPLO",
      ctaOrdenante: "1234567890",
      rfcEmisorCtaBen: "BBB010101BBB",
      ctaBeneficiario: "0987654321",
      documentos: [
        {
          idDocumento: "11111111-2222-3333-4444-555555555555",
          serie: null,
          folio: null,
          monedaDR: "MXN",
          numParcialidad: 1,
          impSaldoAnt: 1200,
          impPagado: 1200,
          impSaldoInsoluto: 0,
        },
      ],
    },
    {
      fechaPago: "2026-01-14T10:00:00",
      formaPago: "01",
      moneda: "MXN",
      monto: 300.5,
      ...CAMPOS_BANCARIOS_VACIOS,
      documentos: [
        {
          idDocumento: "22222222-3333-4444-5555-666666666666",
          serie: null,
          folio: null,
          monedaDR: "MXN",
          numParcialidad: 1,
          impSaldoAnt: 300.5,
          impPagado: 300.5,
          impSaldoInsoluto: 0,
        },
      ],
    },
  ]);
});

test("parser: un pago en efectivo sin banco no se pierde (es el caso común)", () => {
  const resultado = parseComplementoPago(complementoConPagos(PAGO_EFECTIVO, "300.50"));
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.pagos.length, 1);
  assert.equal(resultado.pagos[0].formaPago, "01");
  assert.equal(resultado.pagos[0].monto, 300.5);
  assert.equal(resultado.pagos[0].ctaOrdenante, null);
  assert.equal(resultado.pagos[0].nomBancoOrdExt, null);
});

test("parser: el orden de los pagos es el del XML", () => {
  const pagoA = `      <pago20:Pago FechaPago="2026-01-12T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="100.00"/>`;
  const pagoB = `      <pago20:Pago FechaPago="2026-01-13T09:00:00" FormaDePagoP="02" MonedaP="MXN" Monto="200.00"/>`;
  const pagoC = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="01" MonedaP="MXN" Monto="50.00"/>`;
  const resultado = parseComplementoPago(
    complementoConPagos(`${pagoA}\n${pagoB}\n${pagoC}`, "350.00"),
  );
  assert.deepEqual(
    resultado.pagos.map((pago) => pago.monto),
    [100, 200, 50],
  );
  assert.deepEqual(
    resultado.pagos.map((pago) => pago.formaPago),
    ["03", "02", "01"],
  );
});

test("parser: un Monto ausente o no numérico queda en null y el pago sale igual", () => {
  const sinMonto = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN"/>`;
  const montoMalo = `      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="no-numero"/>`;
  const resultado = parseComplementoPago(
    complementoConPagos(`${sinMonto}\n${montoMalo}`, "0.00"),
  );
  assert.equal(resultado.pagos.length, 2);
  assert.equal(resultado.pagos[0].monto, null);
  assert.equal(resultado.pagos[1].monto, null);
  assert.equal(resultado.pagos[0].fechaPago, "2026-01-14T09:00:00");
});

test("parser: un pago sin fecha, forma ni moneda da esos campos en null sin lanzar", () => {
  const pagoVacio = `      <pago20:Pago Monto="10.00"/>`;
  const resultado = parseComplementoPago(complementoConPagos(pagoVacio, "10.00"));
  assert.deepEqual(resultado.pagos, [
    {
      fechaPago: null,
      formaPago: null,
      moneda: null,
      monto: 10,
      ...CAMPOS_BANCARIOS_VACIOS,
      documentos: [],
    },
  ]);
});

test("parser: un complemento sin nodos Pago da una lista vacía, no un error", () => {
  const resultado = parseComplementoPago(complementoConPagos("", "0.00"));
  assert.equal(resultado.aplica, true);
  assert.deepEqual(resultado.pagos, []);
});

test("parser: los prefijos distintos de otro PAC parsean los pagos igual", () => {
  const xmlOtroPac = complementoConPagos(`${PAGO_TRANSFERENCIA}\n${PAGO_EFECTIVO}`)
    .replaceAll("cfdi:", "c:")
    .replaceAll("pago20:", "pg:")
    .replaceAll("tfd:", "tf:")
    .replace("xmlns:cfdi=", "xmlns:c=")
    .replace("xmlns:pago20=", "xmlns:pg=")
    .replace("xmlns:tfd=", "xmlns:tf=");
  const resultado = parseComplementoPago(xmlOtroPac);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.pagos.length, 2);
  assert.equal(resultado.pagos[0].monto, 1200);
  assert.equal(resultado.pagos[0].ctaOrdenante, "1234567890");
  assert.equal(resultado.pagos[1].formaPago, "01");
  assert.equal(resultado.pagos[1].monto, 300.5);
});

test("parser: un 'no aplica' no trae clave pagos", () => {
  const xmlIngreso = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" SubTotal="1000.00" Moneda="MXN" Total="1160.00" TipoDeComprobante="I" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="G03"/>
</cfdi:Comprobante>`;
  const resultado = parseComplementoPago(xmlIngreso);
  assert.deepEqual(resultado, { aplica: false, motivo: "sin-complemento" });
  assert.ok(!("pagos" in resultado));
});
