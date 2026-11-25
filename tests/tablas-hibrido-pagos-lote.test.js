// Fase 1, Paso 7 — Errores por archivo, nunca fallo general.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.

import test from "node:test";
import assert from "node:assert/strict";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre, con un pago y un documento.
function xmlPago(uuid, total) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-01-15T10:30:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-01-15T10:31:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${total}"/>
      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="${total}">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="${total}" ImpPagado="${total}" ImpSaldoInsoluto="0.00"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

// CFDI de ingreso (sin complemento de pagos): parsea bien, pero
// "no aplica" — no es un error.
const XML_INGRESO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" Total="1160.00" TipoDeComprobante="I">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
</cfdi:Comprobante>`;

const UUID_1 = "A1B2C3D4-E5F6-4789-ABCD-EF0123456789";
const UUID_2 = "B2C3D4E5-F6A7-4890-BCDE-F01234567890";
const UUID_3 = "C3D4E5F6-A7B8-4901-CDEF-012345678901";

// El truncado del plan: el mismo XML de pago cortado antes de
// cerrar el Complemento (XML mal formado).
const XML_TRUNCADO = xmlPago(UUID_1, "1500.00").slice(
  0,
  xmlPago(UUID_1, "1500.00").indexOf("</cfdi:Complemento>"),
);

test("lote: tres XML buenos y uno truncado dan tres resultados y un error localizado", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00") },
    { name: "pago-2.xml", text: xmlPago(UUID_2, "2500.00") },
    { name: "malo.xml", text: XML_TRUNCADO },
    { name: "pago-3.xml", text: xmlPago(UUID_3, "800.25") },
  ]);
  assert.equal(resultados.length, 3);
  assert.deepEqual(
    resultados.map((r) => r.name),
    ["pago-1.xml", "pago-2.xml", "pago-3.xml"],
  );
  assert.equal(resultados[0].uuid, UUID_1);
  assert.equal(resultados[0].total, 1500);
  assert.equal(resultados[1].uuid, UUID_2);
  assert.equal(resultados[2].total, 800.25);
  assert.equal(errores.length, 1);
  assert.equal(errores[0].name, "malo.xml");
  assert.equal(errores[0].code, "XML_MAL_FORMADO");
});

test("lote: el error dice qué archivo y por qué (nombre, código y motivo)", () => {
  const { errores } = parsePagosLote([{ name: "malo.xml", text: XML_TRUNCADO }]);
  assert.equal(errores.length, 1);
  assert.equal(errores[0].name, "malo.xml");
  assert.equal(errores[0].code, "XML_MAL_FORMADO");
  assert.equal(typeof errores[0].message, "string");
  assert.ok(errores[0].message.length > 0);
});

test("lote: con todos los archivos malos el lote tampoco lanza", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "malo-1.xml", text: XML_TRUNCADO },
    { name: "malo-2.xml", text: "<cfdi:Comprobante" },
  ]);
  assert.deepEqual(resultados, []);
  assert.deepEqual(
    errores.map((e) => e.name),
    ["malo-1.xml", "malo-2.xml"],
  );
  assert.ok(errores.every((e) => e.code === "XML_MAL_FORMADO"));
});

test("lote: un CFDI sin complemento es 'no aplica' y va a resultados, no a errores", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "ingreso.xml", text: XML_INGRESO },
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00") },
  ]);
  assert.equal(resultados.length, 2);
  assert.deepEqual(resultados[0], {
    name: "ingreso.xml",
    aplica: false,
    motivo: "sin-complemento",
  });
  assert.equal(resultados[1].aplica, true);
  assert.deepEqual(errores, []);
});

test("lote: un XML que no es CFDI va a resultados con motivo no-cfdi", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "nota.xml", text: "<nota><texto>Hola</texto></nota>" },
  ]);
  assert.deepEqual(resultados, [{ name: "nota.xml", aplica: false, motivo: "no-cfdi" }]);
  assert.deepEqual(errores, []);
});

test("lote: el orden de resultados y errores es el de entrada", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00") },
    { name: "malo.xml", text: XML_TRUNCADO },
    { name: "pago-2.xml", text: xmlPago(UUID_2, "2500.00") },
  ]);
  assert.deepEqual(
    resultados.map((r) => r.name),
    ["pago-1.xml", "pago-2.xml"],
  );
  assert.deepEqual(
    errores.map((e) => e.name),
    ["malo.xml"],
  );
});

test("lote: un lote vacío da resultados y errores vacíos, sin lanzar", () => {
  assert.deepEqual(parsePagosLote([]), { resultados: [], errores: [] });
});

test("lote: la entrada que no es una lista lanza TypeError", () => {
  assert.throws(() => parsePagosLote(null), TypeError);
  assert.throws(() => parsePagosLote({}), TypeError);
  assert.throws(() => parsePagosLote("texto"), TypeError);
});

test("lote: un texto que no es string es un error por archivo, no un fallo del lote", () => {
  const { resultados, errores } = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00") },
    { name: "roto.xml", text: 42 },
  ]);
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].name, "pago-1.xml");
  assert.equal(errores.length, 1);
  assert.equal(errores[0].name, "roto.xml");
  assert.equal(errores[0].code, "ENTRADA_INVALIDA");
  assert.ok(errores[0].message.length > 0);
});

test("lote: un archivo sin nombre se reporta con nombre vacío, sin inventar uno", () => {
  const { resultados, errores } = parsePagosLote([{ text: xmlPago(UUID_1, "1500.00") }]);
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].name, "");
  assert.equal(resultados[0].uuid, UUID_1);
  assert.deepEqual(errores, []);
});
