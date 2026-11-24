// Fase 1, Paso 3 — Cerrar zip.js: su API queda congelada.
//
// Este test fija la superficie exportada de core/zip.js tal como la
// documenta src/tablas-hibrido/pagos/README.md. Si alguien añade,
// quita o renombra una exportación, cambia un límite o cambia la forma
// del error, este test falla a propósito: el cambio de API debe
// decidirse y documentarse en el mismo PR, no descubrirse en uso.
// No se añaden opciones ni parámetros nuevos "por si acaso".

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as zip from "../src/tablas-hibrido/pagos/core/zip.js";

// La API congelada: exactamente estas exportaciones, ni una más.
const FROZEN_EXPORTS = [
  "PAGOS_XML_MAX_BYTES",
  "PAGOS_ZIP_MAX_BYTES",
  "PagosZipError",
  "extractXmlEntries",
  "listZipEntries",
];

test("zip.js: la API exportada es exactamente la documentada en el README", () => {
  assert.deepEqual(Object.keys(zip).sort(), FROZEN_EXPORTS);
  assert.equal(typeof zip.listZipEntries, "function");
  assert.equal(typeof zip.extractXmlEntries, "function");
});

test("zip.js: los límites son los valores iniciales documentados", () => {
  assert.equal(zip.PAGOS_ZIP_MAX_BYTES, 25 * 1024 * 1024);
  assert.equal(zip.PAGOS_XML_MAX_BYTES, 5 * 1024 * 1024);
});

test("zip.js: PagosZipError conserva nombre y código", () => {
  const error = new zip.PagosZipError("NOT_A_ZIP", "no es un ZIP");
  assert.ok(error instanceof Error);
  assert.equal(error.name, "PagosZipError");
  assert.equal(error.code, "NOT_A_ZIP");
  assert.equal(error.message, "no es un ZIP");
});

test("zip.js: el README del módulo existe y documenta las dos funciones y los códigos", async () => {
  const readmePath = fileURLToPath(
    new URL("../src/tablas-hibrido/pagos/README.md", import.meta.url),
  );
  const readme = await readFile(readmePath, "utf-8");
  for (const needle of [
    "listZipEntries",
    "extractXmlEntries",
    "PagosZipError",
    "NOT_A_ZIP",
    "EMPTY_ZIP",
    "ZIP_TOO_LARGE",
    "XML_TOO_LARGE",
    "XML_NOT_FOUND",
  ]) {
    assert.ok(readme.includes(needle), `el README debe mencionar ${needle}`);
  }
});
