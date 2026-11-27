// Sección 0, Función 7, Paso 8 — Contrato de exportación del motor.
//
// `crearContratoExportacion(modelo, config)` declara qué necesita la
// exportación (el modelo, la configuración efectiva y el catálogo de
// fórmulas) sin generar ningún archivo: la generación es la Fase 4.
// El test de contrato construye el objeto de exportación desde el
// fixture en memoria y comprueba que contiene las cuatro hojas
// declaradas (Resumen, Detalle, Registro, Catálogo) como intención,
// aunque aún no se escriban.
//
// Los números esperados se leen SIEMPRE de
// tests/fixtures/pagos-demo.esperado.json: este test no escribe
// ninguna cifra del video como valor esperado.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import { resolvePagosConfig } from "../src/tablas-hibrido/pagos/core/resolve-config.js";
import { aplicarAlcance } from "../src/tablas-hibrido/pagos/core/scope.js";
import {
  FORMATO_EXPORTACION,
  FORMATOS_EXCLUIDOS,
  HOJAS_EXPORTACION,
  crearContratoExportacion,
} from "../src/tablas-hibrido/pagos/adapters/export-contract.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture, en memoria.
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

function configEfectiva() {
  return resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
}

async function contratoDelFixture() {
  return crearContratoExportacion(await modeloDelFixture(), configEfectiva());
}

test("contrato: declara las cuatro hojas en el orden del spec §8", async () => {
  const contrato = await contratoDelFixture();
  assert.deepEqual(
    contrato.hojas.map((hoja) => hoja.nombre),
    [
      "Resumen_Ejecutivo",
      "Detalle_DoctosRelacionados",
      "Registro_Pagos_CFD",
      "Catalogo_Escenarios",
    ],
  );
});

test("contrato: cada hoja trae su vista, su fuente y si lleva fórmulas", async () => {
  const contrato = await contratoDelFixture();
  assert.deepEqual(contrato.hojas, [
    {
      nombre: "Resumen_Ejecutivo",
      vista: "resumen",
      fuente: "agregado",
      formulas: true,
    },
    {
      nombre: "Detalle_DoctosRelacionados",
      vista: "detalle",
      fuente: "documentos",
      formulas: true,
    },
    {
      nombre: "Registro_Pagos_CFD",
      vista: "registro",
      fuente: "operaciones",
      formulas: true,
    },
    {
      nombre: "Catalogo_Escenarios",
      vista: "catalogo",
      fuente: "estatica",
      formulas: false,
    },
  ]);
});

test("contrato: las hojas son intención, no contenido: nada generado", async () => {
  const contrato = await contratoDelFixture();
  assert.equal(contrato.archivo, null);
  assert.equal(contrato.bytes, undefined);
  assert.equal(contrato.buffer, undefined);
  for (const hoja of contrato.hojas) {
    assert.equal(hoja.filas, undefined);
    assert.equal(hoja.contenido, undefined);
  }
});

test("contrato: formato xlsx y Slides fuera de alcance", async () => {
  const contrato = await contratoDelFixture();
  assert.equal(contrato.formato, "xlsx");
  assert.equal(FORMATO_EXPORTACION, "xlsx");
  assert.deepEqual(FORMATOS_EXCLUIDOS, ["slides"]);
  assert.ok(!FORMATOS_EXCLUIDOS.includes(contrato.formato));
});

test("contrato: el modelo es el del fixture, con sus tres tablas", async () => {
  const contrato = await contratoDelFixture();
  assert.equal(contrato.modelo.complementos.length, ESPERADO.complementos);
  assert.equal(contrato.modelo.operaciones.length, ESPERADO.operaciones);
  assert.equal(contrato.modelo.documentos.length, ESPERADO.documentos);
  assert.deepEqual(contrato.modelo.errores, []);
  assert.deepEqual(contrato.modelo.noAplica, []);
});

test("contrato: el modelo va por referencia y no se muta al contratar", async () => {
  const modelo = await modeloDelFixture();
  const antes = JSON.stringify(modelo);
  const contrato = crearContratoExportacion(modelo, configEfectiva());
  assert.equal(contrato.modelo, modelo);
  assert.equal(JSON.stringify(modelo), antes);
});

test("contrato: la configuración efectiva va copiada, no compartida", async () => {
  const config = configEfectiva();
  const contrato = crearContratoExportacion(await modeloDelFixture(), config);
  assert.deepEqual(contrato.config, config);
  assert.notEqual(contrato.config, config);
  contrato.config.tolerancia = 9;
  assert.equal(config.tolerancia, PAGOS_DEFAULTS.tolerancia);
});

test("contrato: dos contratos no comparten la configuración", async () => {
  const modelo = await modeloDelFixture();
  const config = configEfectiva();
  const primero = crearContratoExportacion(modelo, config);
  const segundo = crearContratoExportacion(modelo, config);
  primero.config.tolerancia = 9;
  assert.equal(segundo.config.tolerancia, PAGOS_DEFAULTS.tolerancia);
  assert.equal(config.tolerancia, PAGOS_DEFAULTS.tolerancia);
});

test("contrato: el catálogo de fórmulas va dentro y funciona", async () => {
  const contrato = await contratoDelFixture();
  assert.deepEqual(Object.keys(contrato.formulas).sort(), [
    "contarSi",
    "contarSiConjunto",
    "porcentaje",
    "promedio",
    "resta",
    "si",
    "suma",
    "sumarSi",
    "sumarSiConjunto",
  ]);
  assert.equal(contrato.formulas.suma("A2:A12"), "=SUM(A2:A12)");
  assert.equal(
    contrato.formulas.contarSi("Registro!C2:C12", "03"),
    '=COUNTIF(Registro!C2:C12,"03")',
  );
  assert.equal(
    contrato.formulas.contarSiConjunto("Registro!B2:B12", "03", "Registro!C2:C12", "MXN"),
    '=COUNTIFS(Registro!B2:B12,"03",Registro!C2:C12,"MXN")',
  );
  assert.equal(
    contrato.formulas.sumarSiConjunto("Registro!D2:D12", "Registro!B2:B12", "03", "Registro!C2:C12", "MXN"),
    '=SUMIFS(Registro!D2:D12,Registro!B2:B12,"03",Registro!C2:C12,"MXN")',
  );
  assert.equal(contrato.formulas.porcentaje("B2", "B7"), "=B2/B7*100");
  assert.equal(contrato.formulas.resta("D3", "E3"), "=D3-E3");
});

test("contrato: el objeto y sus declaraciones están congelados", async () => {
  const contrato = await contratoDelFixture();
  assert.ok(Object.isFrozen(contrato));
  assert.ok(Object.isFrozen(HOJAS_EXPORTACION));
  assert.ok(Object.isFrozen(FORMATOS_EXCLUIDOS));
  assert.ok(contrato.hojas.every((hoja) => Object.isFrozen(hoja)));
  assert.ok(Object.isFrozen(contrato.formulas));
  assert.equal(contrato.hojas, HOJAS_EXPORTACION);
});

test("contrato: modelo vacío da contrato con hojas y modelo vacío, sin error", () => {
  const vacio = {
    complementos: [],
    operaciones: [],
    documentos: [],
    errores: [],
    noAplica: [],
  };
  const contrato = crearContratoExportacion(vacio, configEfectiva());
  assert.equal(contrato.hojas.length, 4);
  assert.deepEqual(contrato.modelo.complementos, []);
  assert.equal(contrato.archivo, null);
});

test("contrato: un alcance aplicado antes llega como modelo recortado", async () => {
  const modelo = await modeloDelFixture();
  const primerDocumento = modelo.documentos[0];
  const recorte = aplicarAlcance(modelo, {
    tipo: "factura",
    idDocumento: primerDocumento.idDocumento,
  });
  assert.ok(recorte.documentos.length < modelo.documentos.length);
  const contrato = crearContratoExportacion(recorte, configEfectiva());
  assert.deepEqual(
    contrato.hojas.map((hoja) => hoja.nombre),
    [
      "Resumen_Ejecutivo",
      "Detalle_DoctosRelacionados",
      "Registro_Pagos_CFD",
      "Catalogo_Escenarios",
    ],
  );
  assert.equal(contrato.modelo.documentos.length, recorte.documentos.length);
  assert.equal(contrato.archivo, null);
});

test("contrato: rechaza un modelo que no es el modelo", () => {
  const config = configEfectiva();
  for (const invalido of [
    null,
    undefined,
    "modelo",
    42,
    true,
    [],
    { complementos: [] },
    { complementos: [], operaciones: [], documentos: "no" },
    {
      complementos: [],
      operaciones: [],
      documentos: [],
      errores: "no",
    },
  ]) {
    assert.throws(() => crearContratoExportacion(invalido, config), TypeError);
  }
});

test("contrato: rechaza una configuración que no es un objeto", async () => {
  const modelo = await modeloDelFixture();
  for (const invalida of [null, undefined, "config", 42, true, []]) {
    assert.throws(
      () => crearContratoExportacion(modelo, invalida),
      TypeError,
    );
  }
});

test("contrato: rechaza una configuración sin tolerancia", async () => {
  const modelo = await modeloDelFixture();
  const sinTolerancia = configEfectiva();
  delete sinTolerancia.tolerancia;
  assert.throws(
    () => crearContratoExportacion(modelo, sinTolerancia),
    /tolerancia/,
  );
});

test("contrato: rechaza una tolerancia que no es un número finito", async () => {
  const modelo = await modeloDelFixture();
  for (const tolerancia of ["0.01", NaN, Infinity, null]) {
    const config = { ...configEfectiva(), tolerancia };
    assert.throws(
      () => crearContratoExportacion(modelo, config),
      /tolerancia/,
    );
  }
});

test("contrato: rechaza una configuración sin resumenGraficoMedida", async () => {
  const modelo = await modeloDelFixture();
  const sinMedida = configEfectiva();
  delete sinMedida.resumenGraficoMedida;
  assert.throws(
    () => crearContratoExportacion(modelo, sinMedida),
    /resumenGraficoMedida/,
  );
  for (const medida of ["", 42]) {
    const config = { ...configEfectiva(), resumenGraficoMedida: medida };
    assert.throws(
      () => crearContratoExportacion(modelo, config),
      /resumenGraficoMedida/,
    );
  }
});
