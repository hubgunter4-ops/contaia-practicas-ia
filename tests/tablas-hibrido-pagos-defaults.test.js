// Sección 0, Paso 4 — Parámetros con valores por defecto en un solo archivo.
//
// Este test fija core/defaults.js como la única fuente de verdad de los
// parámetros del motor: tolerancia monetaria única, validaciones activas
// (V1–V8), umbrales de anomalía, medida del gráfico del Resumen,
// entradas admitidas y límites de tamaño. Si alguien escribe uno de
// estos valores "a mano" en otro archivo del módulo, el test del grep
// falla a propósito: el cambio debe decidirse en defaults.js, no
// descubrirse en uso.
//
// La tolerancia no se escribe como literal en este archivo: se importa
// de defaults.js y su exactitud se comprueba contra 1 / 100, que es el
// mismo número en coma flotante. Los datos de prueba se construyen en
// el propio test, sin fixtures externos.

import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, sep } from "node:path";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import * as zip from "../src/tablas-hibrido/pagos/core/zip.js";

// Los parámetros que lista el plan (Sección 0, Paso 4): ni uno más,
// ni uno menos.
const PARAMETROS_DEL_PLAN = [
  "entradasAdmitidas",
  "limites",
  "resumenGraficoMedida",
  "tolerancia",
  "umbralesAnomalia",
  "validacionesActivas",
];

test("defaults.js: la tolerancia es exactamente la del spec, como número positivo", () => {
  assert.equal(typeof PAGOS_DEFAULTS.tolerancia, "number");
  assert.ok(PAGOS_DEFAULTS.tolerancia > 0);
  // Exactitud sin escribir el literal: 1 / 100 es el mismo número.
  assert.equal(PAGOS_DEFAULTS.tolerancia, 1 / 100);
});

test("defaults.js: existe una clave por cada parámetro listado en el plan", () => {
  assert.deepEqual(Object.keys(PAGOS_DEFAULTS).sort(), PARAMETROS_DEL_PLAN);
});

test("defaults.js: las validaciones V1–V8 están todas activas por defecto", () => {
  assert.deepEqual(Object.keys(PAGOS_DEFAULTS.validacionesActivas).sort(), [
    "V1",
    "V2",
    "V3",
    "V4",
    "V5",
    "V6",
    "V7",
    "V8",
  ]);
  for (const clave of ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"]) {
    assert.equal(PAGOS_DEFAULTS.validacionesActivas[clave], true);
  }
});

test("defaults.js: la medida del gráfico del Resumen es el importe", () => {
  assert.equal(PAGOS_DEFAULTS.resumenGraficoMedida, "importe");
});

test("defaults.js: la única entrada admitida es el ZIP", () => {
  assert.deepEqual([...PAGOS_DEFAULTS.entradasAdmitidas], ["zip"]);
});

test("defaults.js: los límites son los valores iniciales documentados", () => {
  assert.equal(PAGOS_DEFAULTS.limites.zipMaxBytes, 25 * 1024 * 1024);
  assert.equal(PAGOS_DEFAULTS.limites.xmlMaxBytes, 5 * 1024 * 1024);
});

test("defaults.js: zip.js reexporta los mismos límites con los mismos valores", () => {
  assert.equal(zip.PAGOS_ZIP_MAX_BYTES, PAGOS_DEFAULTS.limites.zipMaxBytes);
  assert.equal(zip.PAGOS_XML_MAX_BYTES, PAGOS_DEFAULTS.limites.xmlMaxBytes);
});

test("defaults.js: los valores por defecto están congelados, no se pueden reescribir", () => {
  assert.ok(Object.isFrozen(PAGOS_DEFAULTS));
  assert.ok(Object.isFrozen(PAGOS_DEFAULTS.validacionesActivas));
  assert.ok(Object.isFrozen(PAGOS_DEFAULTS.umbralesAnomalia));
  assert.ok(Object.isFrozen(PAGOS_DEFAULTS.entradasAdmitidas));
  assert.ok(Object.isFrozen(PAGOS_DEFAULTS.limites));
  assert.throws(() => {
    PAGOS_DEFAULTS.tolerancia = 999;
  }, TypeError);
});

test("defaults.js: los umbrales de anomalía son los valores iniciales documentados", () => {
  assert.deepEqual(Object.keys(PAGOS_DEFAULTS.umbralesAnomalia).sort(), [
    "montoMaximoPago",
    "saldoInsolutoNegativo",
  ]);
  // Sin umbral de importe por defecto: ningún pago se marca por importe
  // hasta que Manuel fije un valor con lotes reales.
  assert.equal(PAGOS_DEFAULTS.umbralesAnomalia.montoMaximoPago, null);
  assert.equal(PAGOS_DEFAULTS.umbralesAnomalia.saldoInsolutoNegativo, true);
});

test("defaults.js: la tolerancia solo aparece escrita en defaults.js", async () => {
  // La aguja sale del propio valor importado, no de un literal escrito
  // en este test: si otro archivo del módulo escribiera la tolerancia
  // "a mano", este test lo encuentra.
  const aguja = String(PAGOS_DEFAULTS.tolerancia);
  const moduloDir = fileURLToPath(
    new URL("../src/tablas-hibrido/pagos/", import.meta.url),
  );
  const archivos = (await readdir(moduloDir, { recursive: true, withFileTypes: true }))
    .filter((entrada) => entrada.isFile())
    // C1 — `datos/` queda fuera del escaneo: son tablas oficiales
    // transcritas (Anexo 24 RMF 2026), no código que pueda escribir
    // la tolerancia "a mano"; sus códigos SAT ("100.01", "101.01"…)
    // contienen la subcadena "0.01" sin ser una tolerancia.
    .filter((entrada) => !entrada.parentPath.includes(`${sep}datos${sep}`) && !entrada.parentPath.endsWith(`${sep}datos`))
    .map((entrada) => join(entrada.parentPath, entrada.name));
  const aciertos = [];
  for (const archivo of archivos) {
    if ((await readFile(archivo, "utf-8")).includes(aguja)) aciertos.push(archivo);
  }
  assert.deepEqual(aciertos, [join(moduloDir, "core", "defaults.js")]);
});
