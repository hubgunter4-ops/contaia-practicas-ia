// Fase 1, Paso 4 — Parsear el complemento y el timbre.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.

import test from "node:test";
import assert from "node:assert/strict";
import { parseComplementoPago } from "../src/tablas-hibrido/pagos/core/parser.js";

// XML de pago realista anonimizado: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. El nodo Pago se extrae desde el
// Paso 5; su DoctoRelacionado se extrae desde el Paso 6.
const XML_PAGO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="P" Folio="101" Fecha="2026-01-15T10:30:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="A1B2C3D4-E5F6-4789-ABCD-EF0123456789" FechaTimbrado="2026-01-15T10:31:00" RfcProvCertif="AAA010101AAA" SelloCFD="abc" NoCertificadoSAT="123" SelloSAT="xyz"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="1500.00"/>
      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="1500.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1500.00" ImpPagado="1500.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

// CFDI de ingreso (sin complemento de pagos): mismo comprobante 4.0,
// sin nodo Complemento.
const XML_INGRESO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="A" Folio="55" Fecha="2026-01-10T08:00:00" SubTotal="1000.00" Moneda="MXN" Total="1160.00" TipoDeComprobante="I" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="G03"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Servicio" ValorUnitario="1000.00" Importe="1000.00" ObjetoImp="02"/>
  </cfdi:Conceptos>
</cfdi:Comprobante>`;

// El pago del XML de prueba: transferencia sin datos bancarios
// (el Paso 5 los deja en null, nunca un error).
const PAGO_XML_PAGO = {
  fechaPago: "2026-01-14T09:00:00",
  formaPago: "03",
  moneda: "MXN",
  monto: 1500,
  numOperacion: null,
  rfcEmisorCtaOrd: null,
  nomBancoOrdExt: null,
  ctaOrdenante: null,
  rfcEmisorCtaBen: null,
  ctaBeneficiario: null,
  documentos: [
    {
      idDocumento: "11111111-2222-3333-4444-555555555555",
      serie: null,
      folio: null,
      monedaDR: "MXN",
      numParcialidad: 1,
      impSaldoAnt: 1500,
      impPagado: 1500,
      impSaldoInsoluto: 0,
    },
  ],
};

test("parser: un XML de pago da sus cinco campos del complemento", () => {
  assert.deepEqual(parseComplementoPago(XML_PAGO), {
    aplica: true,
    uuid: "A1B2C3D4-E5F6-4789-ABCD-EF0123456789",
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: 1500,
    pagos: [PAGO_XML_PAGO],
  });
});

test("parser: un CFDI de ingreso (sin complemento) es 'no aplica', no un error", () => {
  assert.deepEqual(parseComplementoPago(XML_INGRESO), {
    aplica: false,
    motivo: "sin-complemento",
  });
});

test("parser: un XML que no es un CFDI es 'no aplica' con motivo no-cfdi", () => {
  assert.deepEqual(parseComplementoPago("<nota><texto>Hola</texto></nota>"), {
    aplica: false,
    motivo: "no-cfdi",
  });
});

test("parser: los prefijos distintos de otro PAC parsean igual (resolución por URI)", () => {
  // Mismo XML, prefijos cfdi:/pago20:/tfd: cambiados por c:/pg:/tf::
  // (los tags y las declaraciones xmlns:cfdi=, xmlns:pago20= y
  // xmlns:tfd=; ojo: el replace de "cfdi:" no toca "xmlns:cfdi="
  // porque ahí no hay dos puntos después de cfdi, así que las
  // declaraciones se renombran aparte). Los URIs no cambian, así que
  // el resultado no debe cambiar.
  const xmlOtroPac = XML_PAGO.replaceAll("cfdi:", "c:")
    .replaceAll("pago20:", "pg:")
    .replaceAll("tfd:", "tf:")
    .replace('xmlns:cfdi=', 'xmlns:c=')
    .replace('xmlns:pago20=', 'xmlns:pg=')
    .replace('xmlns:tfd=', 'xmlns:tf=');
  assert.deepEqual(parseComplementoPago(xmlOtroPac), {
    aplica: true,
    uuid: "A1B2C3D4-E5F6-4789-ABCD-EF0123456789",
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: 1500,
    pagos: [PAGO_XML_PAGO],
  });
});

test("parser: un CFDI con solo Pagos 1.0 es 'no aplica' (sin Pagos 2.0)", () => {
  const xmlPagos10 = XML_PAGO.replace(
    'xmlns:pago20="http://www.sat.gob.mx/Pagos20"',
    'xmlns:pago10="http://www.sat.gob.mx/Pagos"',
  ).replaceAll("pago20:", "pago10:");
  assert.deepEqual(parseComplementoPago(xmlPagos10), {
    aplica: false,
    motivo: "sin-complemento",
  });
});

test("parser: sin nodo Totales el total queda en null y el resto sale", () => {
  const xmlSinTotales = XML_PAGO.replace(
    '      <pago20:Totales MontoTotalPagos="1500.00"/>\n',
    "",
  );
  assert.deepEqual(parseComplementoPago(xmlSinTotales), {
    aplica: true,
    uuid: "A1B2C3D4-E5F6-4789-ABCD-EF0123456789",
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: null,
    pagos: [PAGO_XML_PAGO],
  });
});

test("parser: sin timbre el UUID queda en null y el resto sale", () => {
  const xmlSinTimbre = XML_PAGO.replace(
    /    <tfd:TimbreFiscalDigital[^/]*\/>\n/,
    "",
  );
  assert.deepEqual(parseComplementoPago(xmlSinTimbre), {
    aplica: true,
    uuid: null,
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: 1500,
    pagos: [PAGO_XML_PAGO],
  });
});

test("parser: un XML mal formado lanza (el Paso 7 lo envolverá por archivo)", () => {
  const xmlTruncado = XML_PAGO.slice(0, XML_PAGO.indexOf("</cfdi:Complemento>"));
  assert.throws(() => parseComplementoPago(xmlTruncado), Error);
});

test("parser: la entrada que no es un string es TypeError", () => {
  assert.throws(() => parseComplementoPago(null), TypeError);
  assert.throws(() => parseComplementoPago(42), TypeError);
});

test("parser: un CFDI 3.3 no es un CFDI 4.0 y es 'no aplica'", () => {
  const xml33 = XML_PAGO.replace(
    'xmlns:cfdi="http://www.sat.gob.mx/cfd/4"',
    'xmlns:cfdi="http://www.sat.gob.mx/cfd/3"',
  );
  assert.deepEqual(parseComplementoPago(xml33), {
    aplica: false,
    motivo: "no-cfdi",
  });
});
