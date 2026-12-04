// N3 — PDF adjunto en el chat de Nora: extracción de texto con el
// lector de documentos, estado del PDF, fragmento de contexto para
// razonar sobre él (sin proponer ediciones de rejilla: un PDF no es
// una tabla) y su cableado en la isla (`procesarArchivoPdfNora`).
//
// El fragmento lleva el texto como `texto`: es la clave que el
// saneador del servidor (`sanitizeArchivoPagos`) deja pasar y la
// que su instrucción lee ("su texto").

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  NORA_ARCHIVO_TEXTO_MAX_CHARS,
  contextoArchivoNora,
  crearArchivoNoraPdf,
  esPreguntaArchivo,
  resumenArchivoNora,
  respuestaArchivoLocal,
  tipoArchivoNora,
  validarArchivoNora,
} from "../src/tablas-hibrido/pagos/nora-archivos.js";
import { extractDocumentText, MAX_DOCUMENT_FILE_BYTES } from "../src/tutor/document-reader.js";
import { createLocalTutor } from "../src/tutor/local-tutor.js";
import {
  procesarArchivoNora,
  procesarArchivoPdfNora,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const workspace = readFileSync(new URL("../src/tablas-hibrido/workspace.js", import.meta.url), "utf8");

// Loader pdfjs ficticio (como en document-reader.test.js): una línea
// por página, sin worker real.
function fakePdfjsLoader(paginas = ["Primera página", "Segunda página"]) {
  return async () => ({
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: paginas.length,
        getPage: async (numero) => ({
          getTextContent: async () => ({ items: [{ str: paginas[numero - 1] }] }),
        }),
        destroy: async () => {},
      }),
    }),
  });
}

function pdfFile({ name = "informe.pdf", size = 1200 } = {}) {
  return { name, size, arrayBuffer: async () => new ArrayBuffer(8) };
}

// Extracción ficticia para la isla: el mismo texto que daría el
// lector con el loader de arriba, sin cargar pdfjs (la isla carga
// el bundle /vendor en producción; en los tests se inyecta).
function stubExtraerPdf() {
  return async () => ({
    text: "[ Página 1 ]\nPrimera página\n[ Página 2 ]\nSegunda página",
    chars: 60,
    truncated: false,
    pageCount: 2,
  });
}

function pdfFixture() {
  return crearArchivoNoraPdf({
    texto: "Saldo insoluto: $1,500.00. Forma de pago: transferencia.",
    paginas: 2,
    truncado: false,
  });
}

// El PDF de la verificación en vivo (prueba-n3.pdf): varias líneas
// con factura, monto, cliente y saldo, para probar que el tutor
// local cita el texto y no solo los metadatos del adjunto.
function pdfInformeFixture() {
  return crearArchivoNoraPdf({
    texto: "INFORME DE PRUEBA N3\nFactura A-7777 por $9,876.54\nCliente: PRUEBA N3\nSaldo insoluto: $1,500.00\nEste es un PDF de prueba para Nora.",
    paginas: 1,
    truncado: false,
  });
}

test("validarArchivoNora acepta PDF (mayúsculas incluidas) con el tope de 8 MB", () => {
  assert.equal(tipoArchivoNora({ name: "INFORME.PDF" }), "pdf");
  assert.equal(tipoArchivoNora({ name: "informe.pdf" }), "pdf");
  assert.deepEqual(validarArchivoNora({ name: "informe.pdf", size: 1200 }), { tipo: "pdf" });
  assert.throws(
    () => validarArchivoNora({ name: "informe.pdf", size: MAX_DOCUMENT_FILE_BYTES + 1 }),
    /supera el límite de 8 MB/,
  );
  assert.throws(() => validarArchivoNora({ name: "informe.docx", size: 100 }), /Formato no compatible/);
});

test("crearArchivoNoraPdf guarda extracto, páginas y truncado; sin texto no hay estado", () => {
  const pdf = pdfFixture();
  assert.equal(pdf.tipo, "pdf");
  assert.match(pdf.extracto, /Saldo insoluto: \$1,500\.00/);
  assert.equal(pdf.paginas, 2);
  assert.equal(pdf.truncado, false);
  const sinPaginas = crearArchivoNoraPdf({ texto: "algo", paginas: 0, truncado: true });
  assert.equal(sinPaginas.paginas, null);
  assert.equal(sinPaginas.truncado, true);
  assert.throws(() => crearArchivoNoraPdf({ texto: "   " }), /no contiene texto legible/);
  assert.throws(() => crearArchivoNoraPdf({}), /no contiene texto legible/);
});

test("resumenArchivoNora describe el PDF con sus páginas y si el extracto va limitado", () => {
  assert.equal(resumenArchivoNora(pdfFixture()), "PDF adjunto · 2 páginas.");
  const truncado = crearArchivoNoraPdf({ texto: "algo", paginas: 5, truncado: true });
  assert.equal(resumenArchivoNora(truncado), "PDF adjunto · 5 páginas · extracto limitado.");
  const sinPaginas = crearArchivoNoraPdf({ texto: "algo" });
  assert.equal(resumenArchivoNora(sinPaginas), "PDF adjunto.");
});

test("contextoArchivoNora lleva el texto del PDF como `texto`, acotado a 1500 caracteres", () => {
  const fragmento = contextoArchivoNora(pdfFixture());
  assert.equal(fragmento.tipo, "pdf");
  assert.equal(fragmento.texto, "Saldo insoluto: $1,500.00. Forma de pago: transferencia.");
  assert.equal(fragmento.paginas, 2, "el resumen local necesita el conteo de páginas");
  assert.equal(fragmento.truncado, false);
  assert.equal("extracto" in fragmento, false, "con `extracto` el texto no llegaría al servidor");
  assert.equal("tabla" in fragmento, false, "un PDF no es una tabla");
  const largo = crearArchivoNoraPdf({ texto: "x".repeat(NORA_ARCHIVO_TEXTO_MAX_CHARS + 500), paginas: 1 });
  assert.equal(contextoArchivoNora(largo).texto.length, NORA_ARCHIVO_TEXTO_MAX_CHARS);
  assert.match(resumenArchivoNora(pdfFixture()), /PDF adjunto/);
});

test("respuestaArchivoLocal responde el PDF desde su fragmento", () => {
  const fragmento = contextoArchivoNora(pdfFixture());
  const respuesta = respuestaArchivoLocal("¿qué dice el pdf que adjunté?", fragmento, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_pdf");
  assert.match(respuesta.texto, /PDF adjunto · 2 páginas/);
  // Reparación en vivo (AV 149): la respuesta cita el texto, no
  // solo los metadatos del adjunto.
  assert.match(respuesta.texto, /Saldo insoluto: \$1,500\.00/);
  assert.equal(esPreguntaArchivo("¿qué dice el pdf que adjunté?"), true);
  assert.equal(esPreguntaArchivo("¿qué facturas quedan con saldo?"), false);
  const tutor = createLocalTutor();
  const delTutor = tutor.answer("¿qué dice el pdf que adjunté?", {
    pagosContext: {
      sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" },
      archivo: fragmento,
    },
  });
  assert.equal(delTutor.intent, "pagos_archivo_pdf");
  assert.match(delTutor.text, /Saldo insoluto: \$1,500\.00/);
});

// Reparación en vivo (AV 149): la pregunta genérica cita el texto
// del PDF y la pregunta por un dato concreto cita su línea, sin
// inventar lo que el texto no trae.
test("respuestaArchivoLocal cita el texto del PDF: contenido, folio y saldo", () => {
  const fragmento = contextoArchivoNora(pdfInformeFixture());
  const donde = { rfc: "XAXX010101000", sesion: "Prueba Paso 8" };
  const generica = respuestaArchivoLocal("¿qué dice el pdf que adjunté?", fragmento, donde);
  assert.equal(generica.intent, "pagos_archivo_pdf");
  assert.match(generica.texto, /Factura A-7777 por \$9,876\.54/);
  assert.match(generica.texto, /Saldo insoluto: \$1,500\.00/);
  const saldo = respuestaArchivoLocal("¿cuál es el saldo insoluto del pdf?", fragmento, donde);
  assert.match(saldo.texto, /\$1,500\.00/);
  assert.doesNotMatch(saldo.texto, /A-7777/, "la pregunta por el saldo no cita la factura");
  const folio = respuestaArchivoLocal("¿qué dice el pdf de la factura A-7777?", fragmento, donde);
  assert.match(folio.texto, /Factura A-7777 por \$9,876\.54/);
  const ausente = respuestaArchivoLocal("¿qué RFC trae el pdf?", fragmento, donde);
  assert.match(ausente.texto, /no aparece/);
  assert.doesNotMatch(ausente.texto, /A-7777/, "lo ausente no se inventa ni se cita");
});

test("respuestaArchivoLocal cita el texto aunque llegue el estado crudo (extracto)", () => {
  const respuesta = respuestaArchivoLocal("¿qué dice el pdf que adjunté?", pdfInformeFixture(), {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_pdf");
  assert.match(respuesta.texto, /Cliente: PRUEBA N3/);
});

test("tutor local: la pregunta por el PDF devuelve su contenido (regresión AV 149)", () => {
  const tutor = createLocalTutor();
  const respuesta = tutor.answer("¿qué dice el pdf que adjunté?", {
    pagosContext: {
      sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" },
      archivo: contextoArchivoNora(pdfInformeFixture()),
    },
  });
  assert.equal(respuesta.intent, "pagos_archivo_pdf");
  assert.match(respuesta.text, /Factura A-7777 por \$9,876\.54/);
  assert.match(respuesta.text, /Saldo insoluto: \$1,500\.00/);
});

test("cadena N3: extraer el PDF, crear el estado y dejar su texto en el contexto", async () => {
  const lectura = await extractDocumentText(pdfFile(), { pdfjsLoader: fakePdfjsLoader() });
  assert.match(lectura.text, /Primera página/);
  assert.match(lectura.text, /Segunda página/);
  assert.equal(lectura.pageCount, 2);
  const pdf = crearArchivoNoraPdf({ texto: lectura.text, paginas: lectura.pageCount, truncado: lectura.truncated });
  const fragmento = contextoArchivoNora(pdf);
  assert.match(fragmento.texto, /Primera página/);
  assert.match(fragmento.texto, /Segunda página/);
});

test("procesarArchivoPdfNora adjunta el PDF, limpia el error y lo anuncia sin proponer ediciones", async () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "XAXX010101000" };
  const pdf = await procesarArchivoPdfNora(pdfFile(), { extraerTexto: stubExtraerPdf() });
  assert.equal(pdf.tipo, "pdf");
  assert.equal(tablasHibridoState.pagosArchivoNora, pdf);
  assert.equal(tablasHibridoState.pagosArchivoError, "");
  assert.equal(tablasHibridoState.propuestaRejilla, null, "un PDF no propone ediciones de rejilla");
  const anuncio = tablasHibridoState.assistant.messages.at(-1);
  assert.equal(anuncio.role, "assistant");
  assert.match(anuncio.text, /Adjunté el PDF: PDF adjunto · 2 páginas\./);
  resetTablasHibridoWorkspace();
});

test("procesarArchivoNora: sin sesión no hace nada; si la lectura falla deja el error y no adjunta", async () => {
  resetTablasHibridoWorkspace();
  assert.equal(await procesarArchivoNora(pdfFile(), { extraerTexto: stubExtraerPdf() }), null, "sin sesión no hay adjunto");
  assert.equal(tablasHibridoState.pagosArchivoNora, null);
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "XAXX010101000" };
  const roto = await procesarArchivoPdfNora(pdfFile(), {
    extraerTexto: async () => { throw new Error("pdf roto"); },
  });
  assert.equal(roto, null);
  assert.equal(tablasHibridoState.pagosArchivoNora, null);
  assert.match(tablasHibridoState.pagosArchivoError, /pdf roto/);
  resetTablasHibridoWorkspace();
});

test("procesarArchivoNora enruta el PDF a su rama y el panel lo admite en el `accept`", async () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "XAXX010101000" };
  const pdf = await procesarArchivoNora(pdfFile(), { extraerTexto: stubExtraerPdf() });
  assert.equal(pdf?.tipo, "pdf");
  assert.equal(tablasHibridoState.pagosArchivoNora, pdf);
  assert.match(workspace, /accept="\.zip,\.xlsx,\.csv,\.pdf,/);
  assert.match(workspace, /application\/pdf/);
  assert.match(workspace, /ZIP · Excel · PDF · CSV/);
  resetTablasHibridoWorkspace();
});
