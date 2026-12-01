// N1 — Carga de archivos en el chat de Nora: ZIP.
// Módulo puro `src/tablas-hibrido/pagos/nora-archivos.js` (tipos,
// validación, resumen y contexto del archivo) + intenciones de
// archivo del tutor local (`src/tutor/local-tutor.js`, vía
// `pagosContext.archivo`). El ZIP se parsea con el motor de Pagos
// (`cargarZipPagos`); aquí se prueba el contrato del módulo y del
// tutor, no el parseo (cubierto por la Fase 1). La subida vive en
// la isla (`procesarArchivoNora`); su cableado DOM se verifica en
// vivo, como en G1–G3.
import test from "node:test";
import assert from "node:assert/strict";
import {
  NORA_ARCHIVO_CONTEXTO_MAX_CHARS,
  TIPOS_ARCHIVO_NORA,
  contextoArchivoNora,
  crearArchivoNoraZip,
  esPreguntaArchivo,
  resumenArchivoNora,
  respuestaArchivoLocal,
  tipoArchivoNora,
  validarArchivoNora,
} from "../src/tablas-hibrido/pagos/nora-archivos.js";
import { createLocalTutor } from "../src/tutor/local-tutor.js";

// Reporte de parseo con la forma de `reporteParseoPagos` (isla):
// 16 archivos leídos, 15 complementos, 11 operaciones, 10
// documentos, 1 con error. Sin nombres de archivo: el resumen y
// el contexto nunca los llevan.
const reporteFixture = {
  complementos: 15,
  operaciones: 11,
  documentos: 10,
  archivosLeidos: 16,
  conError: [{ name: "mal.xml", code: "E", message: "XML no válido" }],
  noAplica: [],
};

function archivoZipFixture() {
  return crearArchivoNoraZip({ reporte: reporteFixture });
}

test("tipoArchivoNora decide por extensión, no por MIME del navegador", () => {
  assert.equal(tipoArchivoNora({ name: "pagos.zip" }), "zip");
  assert.equal(tipoArchivoNora({ name: "PAGOS.ZIP" }), "zip");
  assert.equal(tipoArchivoNora({ name: "tabla.xlsx" }), "xlsx");
  assert.equal(tipoArchivoNora({ name: "movimientos.csv" }), "csv");
  assert.equal(tipoArchivoNora({ name: "comprobante.pdf" }), "pdf");
  assert.equal(tipoArchivoNora({ name: "notas.txt" }), null);
  assert.equal(tipoArchivoNora({ name: "sin-extension" }), null);
  assert.equal(tipoArchivoNora({ name: "" }), null);
});

test("TIPOS_ARCHIVO_NORA admite solo ZIP, XLSX, PDF y CSV, con topes", () => {
  assert.deepEqual(Object.keys(TIPOS_ARCHIVO_NORA).sort(), ["csv", "pdf", "xlsx", "zip"]);
  // ZIP: tope del motor de Pagos (25 MB); el resto, 8 MB como el
  // lector de documentos del asistente.
  assert.equal(TIPOS_ARCHIVO_NORA.zip.maxBytes, 25 * 1024 * 1024);
  assert.equal(TIPOS_ARCHIVO_NORA.xlsx.maxBytes, 8 * 1024 * 1024);
  assert.equal(TIPOS_ARCHIVO_NORA.csv.maxBytes, 8 * 1024 * 1024);
  assert.equal(TIPOS_ARCHIVO_NORA.pdf.maxBytes, 8 * 1024 * 1024);
});

test("validarArchivoNora rechaza lo que no es ZIP/XLSX/PDF/CSV y el exceso de tamaño", () => {
  assert.equal(validarArchivoNora({ name: "pagos.zip", size: 1024 }).tipo, "zip");
  assert.equal(validarArchivoNora({ name: "tabla.xlsx", size: 1024 }).tipo, "xlsx");
  assert.equal(validarArchivoNora({ name: "movimientos.csv", size: 1024 }).tipo, "csv");
  assert.equal(validarArchivoNora({ name: "comprobante.pdf", size: 1024 }).tipo, "pdf");
  assert.throws(() => validarArchivoNora({ name: "notas.txt", size: 1024 }), /Formato no compatible/);
  assert.throws(() => validarArchivoNora({ name: "pagos.zip", size: 26 * 1024 * 1024 }), /supera el límite/);
  assert.throws(() => validarArchivoNora({ name: "tabla.xlsx", size: 9 * 1024 * 1024 }), /supera el límite/);
  assert.throws(() => validarArchivoNora({ name: "vacio.zip", size: 0 }), /vacío/);
  assert.throws(() => validarArchivoNora(null), /Selecciona un archivo/);
});

test("crearArchivoNoraZip resume el reporte sin nombres de archivo", () => {
  const archivo = archivoZipFixture();
  assert.equal(archivo.tipo, "zip");
  assert.equal(resumenArchivoNora(archivo), "ZIP cargado: 15 complementos, 11 operaciones, 10 documentos (16 archivos leídos, 1 con error).");
  assert.equal("nombre" in archivo, false);
  assert.equal(resumenArchivoNora(archivo).includes("mal.xml"), false);
});

test("contextoArchivoNora es un fragmento acotado, sin nombre de archivo", () => {
  const fragmento = contextoArchivoNora(archivoZipFixture());
  assert.equal(fragmento.tipo, "zip");
  assert.equal(fragmento.resumen, "ZIP cargado: 15 complementos, 11 operaciones, 10 documentos (16 archivos leídos, 1 con error).");
  assert.equal("nombre" in fragmento, false);
  assert.ok(JSON.stringify(fragmento).length <= NORA_ARCHIVO_CONTEXTO_MAX_CHARS);
  assert.equal(contextoArchivoNora(null), null);
  assert.equal(contextoArchivoNora({}), null);
  // Un ZIP sin conteos sigue siendo un fragmento válido (ceros),
  // no null: la carga ocurrió aunque no trajera complementos.
  assert.equal(contextoArchivoNora({ tipo: "zip" }).complementos, 0);
});

test("esPreguntaArchivo detecta preguntas sobre el archivo adjunto", () => {
  assert.equal(esPreguntaArchivo("¿qué trae el archivo que subí?"), true);
  assert.equal(esPreguntaArchivo("¿qué dice el pdf adjunto?"), true);
  assert.equal(esPreguntaArchivo("resume lo que cargué"), true);
  assert.equal(esPreguntaArchivo("¿qué facturas quedan con saldo en esta sesión?"), false);
  assert.equal(esPreguntaArchivo("¿qué es el CFDI?"), false);
});

test("respuestaArchivoLocal responde el ZIP desde su fragmento", () => {
  const fragmento = contextoArchivoNora(archivoZipFixture());
  const respuesta = respuestaArchivoLocal("¿qué trae el archivo que subí?", fragmento, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_zip");
  assert.match(respuesta.texto, /15 complementos, 11 operaciones, 10 documentos/);
  assert.match(respuesta.texto, /Prueba Paso 8/);
});

test("respuestaArchivoLocal dice que no hay archivo cuando no hay fragmento", () => {
  const respuesta = respuestaArchivoLocal("¿qué trae el archivo que subí?", null, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_vacio");
  assert.match(respuesta.texto, /No hay ningún archivo adjunto/);
  assert.equal(respuestaArchivoLocal("¿qué facturas quedan con saldo?", null, {}), null);
});

test("el tutor local responde la pregunta sobre el archivo antes que las ramas de Pagos", () => {
  const tutor = createLocalTutor();
  const pagosContext = {
    sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" },
    archivo: contextoArchivoNora(archivoZipFixture()),
  };
  const respuesta = tutor.answer("¿qué trae el archivo que subí?", { pagosContext });
  assert.equal(respuesta.intent, "pagos_archivo_zip");
  assert.match(respuesta.text, /15 complementos, 11 operaciones, 10 documentos/);
  // Sin archivo adjunto, la misma pregunta dice que no hay ninguno
  // (y no cae en la respuesta genérica de «sin pagos»).
  const sinArchivo = tutor.answer("¿qué trae el archivo que subí?", {
    pagosContext: { sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" } },
  });
  assert.equal(sinArchivo.intent, "pagos_archivo_vacio");
  assert.match(sinArchivo.text, /No hay ningún archivo adjunto/);
});

test("el tutor local no confunde una pregunta de saldo con una del archivo", () => {
  const tutor = createLocalTutor();
  const pagosContext = {
    sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" },
    archivo: contextoArchivoNora(archivoZipFixture()),
  };
  const respuesta = tutor.answer("¿qué facturas quedan con saldo en esta sesión?", { pagosContext });
  assert.notEqual(respuesta.intent, "pagos_archivo_zip");
});
