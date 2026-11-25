// Fase 1, Paso 10 — Congelar el modelo: las tres tablas quedan fijadas.
//
// Este test fija el modelo final tal como lo documenta
// src/tablas-hibrido/pagos/README.md ("Modelo congelado"). Si alguien
// añade, quita o renombra un campo, cambia un enlace o cambia el
// origen de un campo, este test falla a propósito: el cambio debe
// decidirse y documentarse en el mismo PR, no descubrirse en uso.
// No se añaden campos "para el futuro".
//
// La verificación inmediata del plan es la trazabilidad: cada campo
// del modelo se rastrea a un atributo del XML o a un derivado
// documentado; no hay campos huérfanos. El XML canónico de este
// archivo trae todos los atributos con valores distintos, incluidos
// los datos bancarios, para que cada campo tenga un origen visible.

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

// XML canónico: CFDI 4.0 + Pagos 2.0 con todos los atributos que el
// modelo extrae, con valores distintos por campo. Importes de
// ejemplo: ninguna cifra de la fixture del video aparece aquí ni en
// el código de producción.
const XML_CANONICO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-02-01T08:00:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="AAAAAAAA-1111-4222-8333-444444444444" FechaTimbrado="2026-02-01T08:01:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="2750.75"/>
      <pago20:Pago FechaPago="2026-01-28T12:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="2750.75" NumOperacion="OP-99" RfcEmisorCtaOrd="CCC010101CCC" NomBancoOrdExt="Banco Ejemplo" CtaOrdenante="1234567890" RfcEmisorCtaBen="DDD010101DDD" CtaBeneficiario="0987654321">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" Serie="F" Folio="777" MonedaDR="MXN" NumParcialidad="2" ImpSaldoAnt="3000.00" ImpPagado="2750.75" ImpSaldoInsoluto="249.25"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

// CFDI de ingreso (sin complemento de pagos): "no aplica", no error.
const XML_INGRESO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" Total="1160.00" TipoDeComprobante="I">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
</cfdi:Comprobante>`;

// El truncado del Paso 7: el mismo XML canónico cortado antes de
// cerrar el Complemento (XML mal formado).
const XML_TRUNCADO = XML_CANONICO.slice(
  0,
  XML_CANONICO.indexOf("</cfdi:Complemento>"),
);

function modeloCanonico() {
  return buildPagosModel(
    parsePagosLote([{ name: "pago-banco.xml", text: XML_CANONICO }]),
  );
}

// Las claves congeladas de cada fila, en orden alfabético: ni una
// más, ni una menos. Cambiar esta lista es cambiar el contrato.
const CLAVES_COMPLEMENTO = [
  "archivo",
  "fecha",
  "id",
  "operaciones",
  "rfcEmisor",
  "rfcReceptor",
  "total",
  "uuid",
];
const CLAVES_OPERACION = [
  "complementoId",
  "ctaBeneficiario",
  "ctaOrdenante",
  "documentos",
  "fechaPago",
  "formaPago",
  "id",
  "moneda",
  "monto",
  "nomBancoOrdExt",
  "numOperacion",
  "rfcEmisorCtaBen",
  "rfcEmisorCtaOrd",
];
const CLAVES_DOCUMENTO = [
  "estado",
  "folio",
  "id",
  "idDocumento",
  "impPagado",
  "impSaldoAnt",
  "impSaldoInsoluto",
  "monedaDR",
  "numParcialidad",
  "operacionId",
  "serie",
];

test("modelo congelado: el resultado trae exactamente las cinco claves del contrato", () => {
  const modelo = modeloCanonico();
  assert.deepEqual(Object.keys(modelo).sort(), [
    "complementos",
    "documentos",
    "errores",
    "noAplica",
    "operaciones",
  ]);
});

test("modelo congelado: cada fila trae exactamente sus claves, ni una más", () => {
  const modelo = modeloCanonico();
  assert.deepEqual(Object.keys(modelo.complementos[0]).sort(), CLAVES_COMPLEMENTO);
  assert.deepEqual(Object.keys(modelo.operaciones[0]).sort(), CLAVES_OPERACION);
  assert.deepEqual(Object.keys(modelo.documentos[0]).sort(), CLAVES_DOCUMENTO);
  assert.equal(CLAVES_COMPLEMENTO.length, 8);
  assert.equal(CLAVES_OPERACION.length, 13);
  assert.equal(CLAVES_DOCUMENTO.length, 11);
});

test("modelo congelado: las filas canónicas completas, con datos bancarios", () => {
  const modelo = modeloCanonico();
  assert.deepEqual(modelo.complementos[0], {
    id: 0,
    archivo: "pago-banco.xml",
    uuid: "AAAAAAAA-1111-4222-8333-444444444444",
    fecha: "2026-02-01T08:00:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: 2750.75,
    operaciones: [0],
  });
  assert.deepEqual(modelo.operaciones[0], {
    id: 0,
    complementoId: 0,
    fechaPago: "2026-01-28T12:00:00",
    formaPago: "03",
    moneda: "MXN",
    monto: 2750.75,
    numOperacion: "OP-99",
    rfcEmisorCtaOrd: "CCC010101CCC",
    nomBancoOrdExt: "Banco Ejemplo",
    ctaOrdenante: "1234567890",
    rfcEmisorCtaBen: "DDD010101DDD",
    ctaBeneficiario: "0987654321",
    documentos: [0],
  });
  assert.deepEqual(modelo.documentos[0], {
    id: 0,
    operacionId: 0,
    idDocumento: "11111111-2222-3333-4444-555555555555",
    serie: "F",
    folio: "777",
    monedaDR: "MXN",
    numParcialidad: 2,
    impSaldoAnt: 3000,
    impPagado: 2750.75,
    impSaldoInsoluto: 249.25,
    estado: "con saldo",
  });
});

test("modelo congelado: cada campo se rastrea a su atributo XML o a su derivado documentado", () => {
  const modelo = modeloCanonico();
  const complemento = modelo.complementos[0];
  const operacion = modelo.operaciones[0];
  const documento = modelo.documentos[0];
  // Complemento: del XML (timbre, comprobante, totales).
  assert.equal(complemento.uuid, "AAAAAAAA-1111-4222-8333-444444444444"); // TimbreFiscalDigital/@UUID
  assert.equal(complemento.fecha, "2026-02-01T08:00:00"); // Comprobante/@Fecha
  assert.equal(complemento.rfcEmisor, "AAA010101AAA"); // Comprobante/Emisor/@Rfc
  assert.equal(complemento.rfcReceptor, "BBB010101BBB"); // Comprobante/Receptor/@Rfc
  assert.equal(complemento.total, 2750.75); // Pagos/Totales/@MontoTotalPagos
  // Complemento: derivados documentados (Paso 8).
  assert.equal(complemento.id, 0);
  assert.equal(complemento.archivo, "pago-banco.xml");
  assert.deepEqual(complemento.operaciones, [0]);
  // Operación: del XML (nodo Pago).
  assert.equal(operacion.fechaPago, "2026-01-28T12:00:00"); // @FechaPago
  assert.equal(operacion.formaPago, "03"); // @FormaDePagoP
  assert.equal(operacion.moneda, "MXN"); // @MonedaP
  assert.equal(operacion.monto, 2750.75); // @Monto
  assert.equal(operacion.numOperacion, "OP-99"); // @NumOperacion
  assert.equal(operacion.rfcEmisorCtaOrd, "CCC010101CCC"); // @RfcEmisorCtaOrd
  assert.equal(operacion.nomBancoOrdExt, "Banco Ejemplo"); // @NomBancoOrdExt
  assert.equal(operacion.ctaOrdenante, "1234567890"); // @CtaOrdenante
  assert.equal(operacion.rfcEmisorCtaBen, "DDD010101DDD"); // @RfcEmisorCtaBen
  assert.equal(operacion.ctaBeneficiario, "0987654321"); // @CtaBeneficiario
  // Operación: derivados documentados (Paso 8).
  assert.equal(operacion.id, 0);
  assert.equal(operacion.complementoId, 0);
  assert.deepEqual(operacion.documentos, [0]);
  // Documento: del XML (nodo DoctoRelacionado).
  assert.equal(documento.idDocumento, "11111111-2222-3333-4444-555555555555"); // @IdDocumento
  assert.equal(documento.serie, "F"); // @Serie
  assert.equal(documento.folio, "777"); // @Folio
  assert.equal(documento.monedaDR, "MXN"); // @MonedaDR
  assert.equal(documento.numParcialidad, 2); // @NumParcialidad
  assert.equal(documento.impSaldoAnt, 3000); // @ImpSaldoAnt
  assert.equal(documento.impPagado, 2750.75); // @ImpPagado
  assert.equal(documento.impSaldoInsoluto, 249.25); // @ImpSaldoInsoluto, tal como viene
  // Documento: derivados documentados (Pasos 8 y 9).
  assert.equal(documento.id, 0);
  assert.equal(documento.operacionId, 0);
  // Único derivado con valor (Paso 9): insoluto 249.25 fuera de la
  // tolerancia de defaults.js es "con saldo".
  assert.equal(documento.estado, "con saldo");
});

test("modelo congelado: errores y noAplica tienen su forma exacta", () => {
  const modelo = buildPagosModel(
    parsePagosLote([
      { name: "pago-banco.xml", text: XML_CANONICO },
      { name: "malo.xml", text: XML_TRUNCADO },
      { name: "ingreso.xml", text: XML_INGRESO },
    ]),
  );
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.errores.length, 1);
  assert.deepEqual(Object.keys(modelo.errores[0]).sort(), [
    "code",
    "message",
    "name",
  ]);
  assert.equal(modelo.errores[0].name, "malo.xml");
  assert.equal(modelo.errores[0].code, "XML_MAL_FORMADO");
  assert.equal(typeof modelo.errores[0].message, "string");
  assert.deepEqual(modelo.noAplica, [
    { name: "ingreso.xml", motivo: "sin-complemento" },
  ]);
  assert.deepEqual(Object.keys(modelo.noAplica[0]).sort(), ["motivo", "name"]);
});

test("modelo congelado: el README documenta el modelo, sus campos y la correspondencia con el spec", async () => {
  const readmePath = fileURLToPath(
    new URL("../src/tablas-hibrido/pagos/README.md", import.meta.url),
  );
  const readme = await readFile(readmePath, "utf-8");
  for (const needle of [
    "Modelo congelado",
    "buildPagosModel",
    "complementos",
    "operaciones",
    "documentos",
    "errores",
    "noAplica",
    "contrato para las Fases 2 a 5",
    "liquidado",
    "con saldo",
    // Cada campo del modelo, tal como lo nombra el código.
    "uuid",
    "fecha",
    "rfcEmisor",
    "rfcReceptor",
    "total",
    "archivo",
    "fechaPago",
    "formaPago",
    "moneda",
    "monto",
    "numOperacion",
    "rfcEmisorCtaOrd",
    "nomBancoOrdExt",
    "ctaOrdenante",
    "rfcEmisorCtaBen",
    "ctaBeneficiario",
    "complementoId",
    "operacionId",
    "idDocumento",
    "serie",
    "folio",
    "monedaDR",
    "numParcialidad",
    "impSaldoAnt",
    "impPagado",
    "impSaldoInsoluto",
    "estado",
    // La correspondencia con los nombres del spec §6.
    "uuidPago",
    "emisorRfc",
    "receptorRfc",
    "fechaEmision",
    "rfcCtaOrd",
    "bancoOrd",
    "rfcCtaBen",
  ]) {
    assert.ok(readme.includes(needle), `el README debe mencionar ${needle}`);
  }
});
