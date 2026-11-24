// Fase 1, Paso 2 — Extraer solo los XML, con límite por archivo.
//
// Los ZIP de prueba se construyen aquí mismo con JSZip (la misma
// dependencia que usa la extracción), sin fixtures externos y sin leer
// ningún archivo del disco. Ninguna cifra de la fixture del video
// aparece aquí: solo tamaños de los contenidos construidos en el test.

import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  PAGOS_XML_MAX_BYTES,
  PAGOS_ZIP_MAX_BYTES,
  PagosZipError,
  extractXmlEntries,
} from "../src/tablas-hibrido/pagos/core/zip.js";

const encoder = new TextEncoder();

// Construye un ZIP en memoria con JSZip.
// files: { nombre: contenido } (el contenido es texto).
// options: { compression?: "STORE" | "DEFLATE", folders?: string[] }
async function buildZip(files, options = {}) {
  const zip = new JSZip();
  for (const folder of options.folders ?? []) zip.folder(folder);
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({
    type: "uint8array",
    compression: options.compression ?? "STORE",
  });
}

async function assertZipError(promise, code) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof PagosZipError, `se esperaba PagosZipError, llegó ${error}`);
    assert.equal(error.code, code);
    assert.ok(error.message.length > 0, "el error debe explicar el motivo");
    return;
  }
  assert.fail(`se esperaba el error ${code} y no se lanzó ninguno`);
}

test("pagos extract: ZIP mixto trae el .xml válido, ignora el .txt y reporta el grande (verificación del plan)", async () => {
  const zip = await buildZip({
    "a.xml": "<pago>válido</pago>",
    "notas.txt": "esto no es XML",
    "grande.xml": "x".repeat(100),
  });
  const { files, errors } = await extractXmlEntries(zip, { maxFileBytes: 30 });
  assert.deepEqual(files, [{ name: "a.xml", text: "<pago>válido</pago>" }]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].name, "grande.xml");
  assert.equal(errors[0].code, "XML_TOO_LARGE");
  assert.ok(errors[0].message.length > 0, "el error debe explicar el motivo");
});

test("pagos extract: ignora carpetas, __MACOSX y no-XML; extrae el .xml anidado", async () => {
  const zip = await buildZip(
    {
      "carpeta/pago.xml": "<pago>1</pago>",
      "carpeta/leeme.txt": "ignorado",
      "__MACOSX/._pago.xml": "basura del Finder",
      "._pago.xml": "basura del Finder",
    },
    { folders: ["carpeta", "__MACOSX"] },
  );
  const { files, errors } = await extractXmlEntries(zip);
  assert.deepEqual(files, [{ name: "carpeta/pago.xml", text: "<pago>1</pago>" }]);
  assert.deepEqual(errors, []);
});

test("pagos extract: la extensión .xml no distingue mayúsculas", async () => {
  const zip = await buildZip({ "PAGO.XML": "<pago>mayúsculas</pago>" });
  const { files, errors } = await extractXmlEntries(zip);
  assert.deepEqual(files, [{ name: "PAGO.XML", text: "<pago>mayúsculas</pago>" }]);
  assert.deepEqual(errors, []);
});

test("pagos extract: extrae un .xml comprimido con deflate con su texto exacto", async () => {
  const content = "<pago>" + "á".repeat(1000) + "</pago>";
  const zip = await buildZip({ "comprimido.xml": content }, { compression: "DEFLATE" });
  const { files, errors } = await extractXmlEntries(zip);
  assert.deepEqual(files, [{ name: "comprimido.xml", text: content }]);
  assert.deepEqual(errors, []);
});

test("pagos extract: acepta ArrayBuffer y Blob/File como entrada", async () => {
  const zip = await buildZip({ "a.xml": "<x/>" });
  assert.deepEqual(await extractXmlEntries(zip.buffer), {
    files: [{ name: "a.xml", text: "<x/>" }],
    errors: [],
  });
  assert.deepEqual(await extractXmlEntries(new Blob([zip])), {
    files: [{ name: "a.xml", text: "<x/>" }],
    errors: [],
  });
});

test("pagos extract: un archivo de texto renombrado a .zip es un fallo total NOT_A_ZIP", async () => {
  const notAZip = encoder.encode("esto no es un zip, solo texto plano");
  await assertZipError(extractXmlEntries(notAZip), "NOT_A_ZIP");
});

test("pagos extract: un ZIP vacío es un fallo total EMPTY_ZIP", async () => {
  const empty = await new JSZip().generateAsync({ type: "uint8array" });
  await assertZipError(extractXmlEntries(empty), "EMPTY_ZIP");
});

test("pagos extract: un ZIP que supera el tamaño máximo es un fallo total ZIP_TOO_LARGE", async () => {
  const zip = await buildZip({ "a.xml": "<x/>" });
  await assertZipError(extractXmlEntries(zip, { maxBytes: 10 }), "ZIP_TOO_LARGE");
});

test("pagos extract: dos entradas grandes no abortan la carga: ambas se reportan y la válida se extrae", async () => {
  const zip = await buildZip({
    "bueno.xml": "<pago>ok</pago>",
    "grande1.xml": "x".repeat(100),
    "grande2.xml": "y".repeat(100),
  });
  const { files, errors } = await extractXmlEntries(zip, { maxFileBytes: 20 });
  assert.deepEqual(files, [{ name: "bueno.xml", text: "<pago>ok</pago>" }]);
  assert.deepEqual(
    errors.map((e) => e.name),
    ["grande1.xml", "grande2.xml"],
  );
  assert.ok(errors.every((e) => e.code === "XML_TOO_LARGE"));
});

test("pagos extract: el límite por archivo por defecto es 5 MB y el del ZIP sigue en 25 MB", async () => {
  assert.equal(PAGOS_XML_MAX_BYTES, 5 * 1024 * 1024);
  assert.equal(PAGOS_ZIP_MAX_BYTES, 25 * 1024 * 1024);
  const zip = await buildZip({ "a.xml": "<x/>" });
  // 4 bytes < 5 MB: se extrae sin tocar el límite.
  assert.deepEqual(await extractXmlEntries(zip), {
    files: [{ name: "a.xml", text: "<x/>" }],
    errors: [],
  });
});
