// Sección 0, Función 4, Paso 5 — Normalizador común de entrada.
//
// Los valores de prueba son sintéticos e inventados (RFC genéricos
// AAA010101AAA / BBB010101BBB, UUID inventados, importes de
// ejemplo): ninguna cifra de la fixture del video aparece aquí ni
// en el código de producción. Los XML de prueba se construyen aquí
// mismo como texto, sin fixtures externos, como en el test del
// parser.

import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizarClave,
  normalizarEntrada,
  normalizarFecha,
  normalizarImporte,
  normalizarLote,
  redondearADosDecimales,
} from "../src/tablas-hibrido/pagos/core/normalize.js";
import { parseComplementoPago } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

// ---------------------------------------------------------------- normalizarImporte

test("normalizarImporte: quita el separador de miles y deja dos decimales", () => {
  assert.equal(normalizarImporte("1,234.56"), 1234.56);
  assert.equal(normalizarImporte("1,234,567.89"), 1234567.89);
  assert.equal(normalizarImporte("1,234"), 1234);
  assert.equal(normalizarImporte("1234.56"), 1234.56);
  assert.equal(normalizarImporte("  1,234.56  "), 1234.56);
});

test("normalizarImporte: redondea mitad hacia afuera de cero", () => {
  assert.equal(normalizarImporte("100.005"), 100.01);
  assert.equal(normalizarImporte("100.004"), 100);
  assert.equal(normalizarImporte("-1.005"), -1.01);
  assert.equal(normalizarImporte("999.995"), 1000);
  assert.equal(normalizarImporte("0.125"), 0.13);
  assert.equal(normalizarImporte("0.124"), 0.12);
});

test("normalizarImporte: el cero es cero, nunca null ni -0", () => {
  assert.equal(normalizarImporte("0"), 0);
  assert.equal(normalizarImporte("0.00"), 0);
  assert.equal(normalizarImporte("-0.00"), 0);
  assert.equal(Object.is(normalizarImporte("-0.00"), -0), false);
  assert.equal(normalizarImporte(0), 0);
});

test("normalizarImporte: sin dato no se inventa un valor", () => {
  assert.equal(normalizarImporte(null), null);
  assert.equal(normalizarImporte(undefined), null);
  assert.equal(normalizarImporte(""), null);
  assert.equal(normalizarImporte("   "), null);
  assert.equal(normalizarImporte("abc"), null);
  assert.equal(normalizarImporte("12,34"), null);
  assert.equal(normalizarImporte("1 234.56"), null);
  assert.equal(normalizarImporte("1.2.3"), null);
  assert.equal(normalizarImporte(Number.NaN), null);
  assert.equal(normalizarImporte(Number.POSITIVE_INFINITY), null);
  assert.equal(normalizarImporte(true), null);
});

test("normalizarImporte: un número se redondea sin el artefacto del flotante", () => {
  assert.equal(normalizarImporte(1234.56), 1234.56);
  assert.equal(normalizarImporte(1.005), 1.01);
  assert.equal(normalizarImporte(0.1 + 0.2), 0.3);
  assert.equal(normalizarImporte(1500), 1500);
});

// ---------------------------------------------------------------- redondearADosDecimales

test("redondearADosDecimales: la regla del motor, mitad hacia afuera de cero", () => {
  assert.equal(redondearADosDecimales(1.005), 1.01);
  assert.equal(redondearADosDecimales(2.675), 2.68);
  assert.equal(redondearADosDecimales(0.125), 0.13);
  assert.equal(redondearADosDecimales(-0.125), -0.13);
  assert.equal(redondearADosDecimales(100.004), 100);
  assert.equal(redondearADosDecimales(999.995), 1000);
  assert.equal(redondearADosDecimales(0), 0);
});

test("redondearADosDecimales: mal uso del llamador es TypeError", () => {
  assert.throws(() => redondearADosDecimales("1.005"), TypeError);
  assert.throws(() => redondearADosDecimales(Number.NaN), TypeError);
  assert.throws(() => redondearADosDecimales(Number.POSITIVE_INFINITY), TypeError);
  assert.throws(() => redondearADosDecimales(null), TypeError);
});

// ---------------------------------------------------------------- normalizarFecha

test("normalizarFecha: la fecha ISO con hora queda tal cual", () => {
  assert.equal(normalizarFecha("2026-01-15T10:30:00"), "2026-01-15T10:30:00");
  assert.equal(normalizarFecha("2026-01-15T10:30:00Z"), "2026-01-15T10:30:00Z");
  assert.equal(
    normalizarFecha("2026-01-15T10:30:00-06:00"),
    "2026-01-15T10:30:00-06:00",
  );
  assert.equal(normalizarFecha("2026-01-15"), "2026-01-15");
});

test("normalizarFecha: fecha con hora separada por espacio pasa a ISO con T", () => {
  assert.equal(normalizarFecha("2026-01-15 10:30:00"), "2026-01-15T10:30:00");
  assert.equal(normalizarFecha("2026-01-15 10:30"), "2026-01-15T10:30");
});

test("normalizarFecha: día/mes/año con barras pasa a ISO", () => {
  assert.equal(normalizarFecha("15/01/2026"), "2026-01-15");
  assert.equal(normalizarFecha("15/01/2026 10:30:00"), "2026-01-15T10:30:00");
  assert.equal(normalizarFecha("5/1/2026"), "2026-01-05");
  assert.equal(normalizarFecha("2026/01/15"), "2026-01-15");
});

test("normalizarFecha: sin dato o fecha ilegible es null, nunca un invento", () => {
  assert.equal(normalizarFecha(null), null);
  assert.equal(normalizarFecha(undefined), null);
  assert.equal(normalizarFecha(""), null);
  assert.equal(normalizarFecha("   "), null);
  assert.equal(normalizarFecha("no-fecha"), null);
  assert.equal(normalizarFecha("2026-02-30"), null);
  assert.equal(normalizarFecha("2026-13-01"), null);
  assert.equal(normalizarFecha("2026-01-15T25:00:00"), null);
  assert.equal(normalizarFecha("32/01/2026"), null);
  assert.equal(normalizarFecha(20260115), null);
});

test("normalizarFecha: el 29 de febrero solo vale en bisiesto", () => {
  assert.equal(normalizarFecha("2024-02-29"), "2024-02-29");
  assert.equal(normalizarFecha("2026-02-29"), null);
  assert.equal(normalizarFecha("29/02/2024"), "2024-02-29");
});

// ---------------------------------------------------------------- normalizarClave

test("normalizarClave: claves de catálogo sin espacios", () => {
  assert.equal(normalizarClave(" 03 "), "03");
  assert.equal(normalizarClave("MXN"), "MXN");
  assert.equal(normalizarClave(" mxn "), "mxn");
  assert.equal(normalizarClave(null), null);
  assert.equal(normalizarClave(undefined), null);
  assert.equal(normalizarClave(""), null);
  assert.equal(normalizarClave("   "), null);
});

// ---------------------------------------------------------------- normalizarEntrada

// Una entrada ya parseada con los formatos crudos de una fila de
// CSV: miles con comas, fecha con espacio, claves con espacios y un
// campo opcional ausente (sin banco).
const ENTRADA_CSV = {
  aplica: true,
  uuid: "A1B2C3D4-E5F6-4789-ABCD-EF0123456789",
  fecha: "2026-01-15 10:30:00",
  rfcEmisor: "AAA010101AAA",
  rfcReceptor: "BBB010101BBB",
  total: "1,500.00",
  pagos: [
    {
      fechaPago: "2026-01-14 09:00:00",
      formaPago: " 03 ",
      moneda: "MXN",
      monto: "1,500.00",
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
          impSaldoAnt: "1,500.00",
          impPagado: "1,500.00",
          impSaldoInsoluto: "0.00",
        },
      ],
    },
  ],
};

const ENTRADA_CSV_NORMALIZADA = {
  aplica: true,
  uuid: "A1B2C3D4-E5F6-4789-ABCD-EF0123456789",
  fecha: "2026-01-15T10:30:00",
  rfcEmisor: "AAA010101AAA",
  rfcReceptor: "BBB010101BBB",
  total: 1500,
  pagos: [
    {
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
    },
  ],
};

test("normalizarEntrada: convierte la entrada cruda a la forma normalizada", () => {
  assert.deepEqual(normalizarEntrada(ENTRADA_CSV), ENTRADA_CSV_NORMALIZADA);
});

test("normalizarEntrada: no muta la entrada que recibe", () => {
  const antes = structuredClone(ENTRADA_CSV);
  normalizarEntrada(ENTRADA_CSV);
  assert.deepEqual(ENTRADA_CSV, antes);
});

test("normalizarEntrada: un resultado 'no aplica' pasa tal cual, copiado", () => {
  const noAplica = { aplica: false, motivo: "sin-complemento" };
  const normalizado = normalizarEntrada(noAplica);
  assert.deepEqual(normalizado, { aplica: false, motivo: "sin-complemento" });
  assert.notEqual(normalizado, noAplica);
});

test("normalizarEntrada: campo opcional ausente queda en null, importe en cero queda en 0", () => {
  const entrada = {
    aplica: true,
    uuid: null,
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: "0.00",
    pagos: [
      {
        fechaPago: null,
        formaPago: null,
        moneda: null,
        monto: "0.00",
        numOperacion: null,
        rfcEmisorCtaOrd: null,
        nomBancoOrdExt: null,
        ctaOrdenante: null,
        rfcEmisorCtaBen: null,
        ctaBeneficiario: null,
        documentos: [],
      },
    ],
  };
  const normalizado = normalizarEntrada(entrada);
  assert.equal(normalizado.total, 0);
  assert.equal(normalizado.pagos[0].monto, 0);
  assert.equal(normalizado.pagos[0].fechaPago, null);
  assert.equal(normalizado.pagos[0].rfcEmisorCtaOrd, null);
});

test("normalizarEntrada: mal uso del llamador es TypeError", () => {
  assert.throws(() => normalizarEntrada(null), TypeError);
  assert.throws(() => normalizarEntrada({}), TypeError);
  assert.throws(() => normalizarEntrada({ aplica: "si" }), TypeError);
});

// ---------------------------------------------------------------- normalizarLote

test("normalizarLote: normaliza cada resultado y deja los errores tal cual", () => {
  const lote = {
    resultados: [
      { name: "a.xml", ...ENTRADA_CSV },
      { name: "b.xml", aplica: false, motivo: "no-cfdi" },
    ],
    errores: [{ name: "c.xml", code: "XML_MAL_FORMADO", message: "vacío" }],
  };
  const normalizado = normalizarLote(lote);
  assert.deepEqual(normalizado.resultados[0], {
    name: "a.xml",
    ...ENTRADA_CSV_NORMALIZADA,
  });
  assert.deepEqual(normalizado.resultados[1], {
    name: "b.xml",
    aplica: false,
    motivo: "no-cfdi",
  });
  assert.deepEqual(normalizado.errores, lote.errores);
  assert.notEqual(normalizado.errores, lote.errores);
  assert.notEqual(normalizado.resultados, lote.resultados);
});

test("normalizarLote: mal uso del llamador es TypeError", () => {
  assert.throws(() => normalizarLote(null), TypeError);
  assert.throws(() => normalizarLote({}), TypeError);
  assert.throws(() => normalizarLote({ resultados: [], errores: "no" }), TypeError);
});

// ---------------------------------------------------------------- criterio del paso

// El XML equivalente a la fila de CSV de arriba: mismo comprobante,
// mismos importes limpios, mismas fechas en ISO. El modelo que sale
// del XML y el que sale de la fila normalizada deben ser el mismo.
const XML_EQUIVALENTE = `<?xml version="1.0" encoding="UTF-8"?>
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

test("criterio del paso: la fila de CSV normalizada da el mismo modelo que su XML equivalente", () => {
  const modeloXml = buildPagosModel({
    resultados: [{ name: "pago.xml", ...parseComplementoPago(XML_EQUIVALENTE) }],
    errores: [],
  });
  const modeloCsv = buildPagosModel({
    resultados: [{ name: "pago.xml", ...normalizarEntrada(ENTRADA_CSV) }],
    errores: [],
  });
  assert.deepEqual(modeloCsv, modeloXml);
  assert.equal(modeloCsv.complementos[0].total, 1500);
  assert.equal(modeloCsv.operaciones[0].monto, 1500);
  assert.equal(modeloCsv.documentos[0].estado, "liquidado");
});

// ---------------------------------------------------------------- la corrección del parser

// Antes de este paso, el parser leía "1,234.56" con parseFloat y
// daba 1 en silencio: el mismo importe daba distinto según entrara
// por ZIP o por CSV. Desde este paso el parser normaliza con
// normalize.js, así que el XML con miles da el importe correcto.
const XML_CON_MILES = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="P" Folio="101" Fecha="2026-01-15 10:30:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="A1B2C3D4-E5F6-4789-ABCD-EF0123456789" FechaTimbrado="2026-01-15T10:31:00" RfcProvCertif="AAA010101AAA" SelloCFD="abc" NoCertificadoSAT="123" SelloSAT="xyz"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="1,234.56"/>
      <pago20:Pago FechaPago="2026-01-14 09:00:00" FormaDePagoP=" 03 " MonedaP="MXN" Monto="1,234.56">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1,234.56" ImpPagado="1,234.56" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

test("parser: un importe con separador de miles ya no se lee como 1", () => {
  const parseado = parseComplementoPago(XML_CON_MILES);
  assert.equal(parseado.aplica, true);
  assert.equal(parseado.fecha, "2026-01-15T10:30:00");
  assert.equal(parseado.total, 1234.56);
  assert.equal(parseado.pagos[0].monto, 1234.56);
  assert.equal(parseado.pagos[0].fechaPago, "2026-01-14T09:00:00");
  assert.equal(parseado.pagos[0].formaPago, "03");
  assert.equal(parseado.pagos[0].documentos[0].impSaldoAnt, 1234.56);
  assert.equal(parseado.pagos[0].documentos[0].impPagado, 1234.56);
  assert.equal(parseado.pagos[0].documentos[0].impSaldoInsoluto, 0);
});

test("parser: un importe con tres decimales se redondea a dos en el parseo", () => {
  const xml = XML_EQUIVALENTE.replaceAll('Monto="1500.00"', 'Monto="1500.005"').replaceAll(
    'MontoTotalPagos="1500.00"',
    'MontoTotalPagos="1500.005"',
  );
  const parseado = parseComplementoPago(xml);
  assert.equal(parseado.total, 1500.01);
  assert.equal(parseado.pagos[0].monto, 1500.01);
});
