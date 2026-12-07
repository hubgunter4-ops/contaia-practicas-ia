// N3b — PDF con folios en el chat de Nora: propuesta «edicion» por
// folio.
//
// La N3 dejó el PDF solo para preguntar; la N3b extrae del texto
// los pares (folio, importe) y los empareja por folio contra los
// documentos de la sesión activa REUTILIZANDO `emparejarFilasTablaNora`
// (el texto se convierte en una tabla sintética Folio+Monto y el
// matcher de N2 hace el resto). Solo se proponen las celdas que
// CAMBIAN el valor vigente (contrato G3): un valor igual no es
// celda. Sin folios emparejables no hay propuesta parcial: el PDF
// queda adjunto para preguntar, como en la N3, y la Q&A no cambia.
//
// El PDF de la verificación en vivo (prueba-n3b.pdf,
// tests/fixtures/prueba-n3b.pdf) trae folios y montos reales del
// lote de prueba (tests/fixtures/pagos-demo.zip): A-1002 por
// $650.00 (propone: el monto vigente es 600), A-1004 por $490.00
// (sin cambios: el monto vigente es 490) y A-9999 por $100.00 (sin
// coincidencia). El prueba-n3.pdf de la N3 (Factura A-7777,
// $9,876.54) NO empareja con el lote y se queda intacto como
// prueba de preguntas.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  contextoArchivoNora,
  crearArchivoNoraPdf,
  emparejarPdfNora,
  extraerFoliosImportesPdf,
  respuestaArchivoLocal,
  tablaDesdeFoliosPdf,
} from "../src/tablas-hibrido/pagos/nora-archivos.js";
import {
  crearPropuestaRejilla,
  loteDesdePropuesta,
} from "../src/tablas-hibrido/pagos/nora-propuestas.js";
import {
  aplicarLoteRejilla,
  crearEstadoRejilla,
  deshacer,
  modeloEfectivoPagos,
} from "../src/tablas-hibrido/pagos/rejilla.js";
import {
  aplicarPropuestaRejilla,
  cargarZipPagos,
  deshacerPropuestaRejilla,
  filasDetallePagos,
  filasRegistroPagos,
  procesarArchivoPdfNora,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const PDF_BYTES = readFileSync(new URL("./fixtures/prueba-n3b.pdf", import.meta.url));

// El texto exacto de prueba-n3b.pdf (misma convención que la N3:
// el fixture de texto es el contenido del PDF de verificación en
// vivo).
const TEXTO_PRUEBA_N3B = [
  "INFORME DE PRUEBA N3b",
  "Factura A-1002 por $650.00",
  "Factura A-1004 por $490.00",
  "Factura A-9999 por $100.00",
  "Cliente: PRUEBA N3b",
  "Este es un PDF de prueba para Nora.",
].join("\n");

// Filas del modelo efectivo (como las de `filasDetallePagos` /
// `filasRegistroPagos`): la misma fixture que la N2.
const FILAS_DETALLE = [
  { id: 1, operacionId: 10, folio: "1002", serie: "A", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 },
  { id: 2, operacionId: 11, folio: "1004", serie: "A", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 900, impSaldoInsoluto: 100 },
];
const FILAS_REGISTRO = [
  { id: 10, monto: 600, nomBancoOrdExt: "Banco A", fechaPago: "2026-01-15", formaPago: "03" },
  { id: 11, monto: 900, nomBancoOrdExt: "Banco B", fechaPago: "2026-01-16", formaPago: "01" },
];
const POSICIONES = {
  detalle: new Map([[1, 1], [2, 2]]),
  registro: new Map([[10, 1], [11, 2]]),
};

function pdfFile({ name = "prueba-n3b.pdf", size = 1200 } = {}) {
  return { name, size, arrayBuffer: async () => new ArrayBuffer(8) };
}

function stubExtraerPdf(texto) {
  return async () => ({ text: texto, chars: texto.length, truncated: false, pageCount: 1 });
}

async function cargarLotePrueba() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "XAXX010101000" };
  const modelo = await cargarZipPagos(ZIP_BYTES, {});
  assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  assert.equal(modelo.complementos.length, 15);
  assert.equal(modelo.operaciones.length, 11);
  assert.equal(modelo.documentos.length, 10);
  return modelo;
}

test("extraerFoliosImportesPdf extrae folio+importe por folio, con $ y comas", () => {
  assert.deepEqual(extraerFoliosImportesPdf(TEXTO_PRUEBA_N3B), [
    { folio: "A-1002", importe: 650, linea: 1 },
    { folio: "A-1004", importe: 490, linea: 2 },
    { folio: "A-9999", importe: 100, linea: 3 },
  ]);
  assert.deepEqual(extraerFoliosImportesPdf("Factura A-7777 por $9,876.54"), [
    { folio: "A-7777", importe: 9876.54, linea: 0 },
  ]);
  assert.deepEqual(extraerFoliosImportesPdf(""), []);
  assert.deepEqual(extraerFoliosImportesPdf(null), []);
});

test("extraerFoliosImportesPdf: sin $ no hay importe; sin folio no hay par", () => {
  const texto = [
    "Factura A-1002 por 650.00",
    "Total: $7,703.45",
    "Factura B-2001 sin importe",
    "Página 2 de 3",
  ].join("\n");
  assert.deepEqual(extraerFoliosImportesPdf(texto), []);
});

test("extraerFoliosImportesPdf: el texto junto de extractDocumentText también empareja", () => {
  // `extractDocumentText` junta las líneas de cada página con
  // espacios: lo que separa un par del siguiente es el folio
  // siguiente, no el salto de línea.
  const junto = "[ Página 1 ]\nINFORME DE PRUEBA N3b Factura A-1002 por $650.00 Factura A-1004 por $490.00 Factura A-9999 por $100.00 Cliente: PRUEBA N3b";
  assert.deepEqual(
    extraerFoliosImportesPdf(junto).map(({ folio, importe }) => ({ folio, importe })),
    [
      { folio: "A-1002", importe: 650 },
      { folio: "A-1004", importe: 490 },
      { folio: "A-9999", importe: 100 },
    ],
  );
});

test("extraerFoliosImportesPdf: un folio sin importe detrás se salta", () => {
  // «Facturas A-1002 y A-1004 por $490.00»: el importe pertenece a
  // la segunda; la primera no se adivina.
  assert.deepEqual(
    extraerFoliosImportesPdf("Facturas A-1002 y A-1004 por $490.00").map(({ folio, importe }) => ({ folio, importe })),
    [{ folio: "A-1004", importe: 490 }],
  );
});

test("tablaDesdeFoliosPdf colapsa repetidos iguales y descarta importes distintos", () => {
  const tabla = tablaDesdeFoliosPdf([
    { folio: "A-1002", importe: 650, linea: 0 },
    { folio: "A-1002", importe: 650, linea: 1 },
    { folio: "a-1004", importe: 490, linea: 2 },
    { folio: "A-1004", importe: 500, linea: 3 },
    { folio: "A-1004", importe: 490, linea: 4 },
  ]);
  assert.deepEqual(tabla.columnas, ["Folio", "Monto"]);
  assert.deepEqual(tabla.filas, [["A-1002", 650]]);
  assert.deepEqual(tabla.descartados, [{ folio: "A-1004", motivo: "importes distintos en el PDF" }]);
  assert.deepEqual(tablaDesdeFoliosPdf([]), { columnas: ["Folio", "Monto"], filas: [], descartados: [] });
});

test("emparejarPdfNora propone solo los Montos que cambian, con su ref A1", () => {
  const pdf = crearArchivoNoraPdf({ texto: TEXTO_PRUEBA_N3B, paginas: 1 });
  const resultado = emparejarPdfNora(pdf, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.equal(resultado.motivo, "");
  assert.equal(resultado.pares.length, 3);
  assert.deepEqual(resultado.descartados, []);
  // OJO: en esta fixture N2 el monto vigente de A-1004 es 900, no
  // 490 (en el lote real sí es 490): aquí propone los dos folios.
  assert.equal(resultado.emparejamiento.emparejadas.length, 2, "A-1002 y A-1004 emparejan con cambios");
  assert.equal(resultado.emparejamiento.totalCeldas, 2, "el importe del PDF solo propone el Monto de la operación");
  assert.deepEqual(resultado.emparejamiento.sinEmparejar, [
    { indiceFila: 2, motivo: "sin coincidencia" },
  ]);
  assert.deepEqual(resultado.emparejamiento.emparejadas[0].celdas, [
    { ref: "D2", hoja: "Registro", tabla: "operaciones", id: 10, columna: 3, campo: "monto", anterior: 600, nuevo: 650 },
  ]);
  assert.deepEqual(resultado.emparejamiento.emparejadas[1].celdas, [
    { ref: "D3", hoja: "Registro", tabla: "operaciones", id: 11, columna: 3, campo: "monto", anterior: 900, nuevo: 490 },
  ]);
});

test("emparejarPdfNora: un valor igual no es celda (sin cambios)", () => {
  const pdf = crearArchivoNoraPdf({ texto: "Factura A-1004 por $900.00", paginas: 1 });
  const resultado = emparejarPdfNora(pdf, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.equal(resultado.emparejamiento.totalCeldas, 0);
  assert.deepEqual(resultado.emparejamiento.emparejadas, []);
  assert.deepEqual(resultado.emparejamiento.sinEmparejar, [{ indiceFila: 0, motivo: "sin cambios" }]);
});

test("emparejarPdfNora: sin pares no hay emparejamiento (sin-folios); el fragmento también vale", () => {
  const sinFolios = emparejarPdfNora(
    crearArchivoNoraPdf({ texto: "INFORME\nSin facturas aquí.\nTotal: $100.00", paginas: 1 }),
    { filasDetalle: FILAS_DETALLE, filasRegistro: FILAS_REGISTRO },
  );
  assert.equal(sinFolios.motivo, "sin-folios");
  assert.equal(sinFolios.emparejamiento, null);
  assert.deepEqual(sinFolios.pares, []);
  // El fragmento de contexto (`texto`) se acepta como el estado
  // (`extracto`): la isla y el tutor pasan por las dos formas.
  const desdeFragmento = emparejarPdfNora(
    contextoArchivoNora(crearArchivoNoraPdf({ texto: "Factura A-1002 por $650.00", paginas: 1 })),
    { filasDetalle: FILAS_DETALLE, filasRegistro: FILAS_REGISTRO, posiciones: POSICIONES },
  );
  assert.equal(desdeFragmento.emparejamiento.totalCeldas, 1);
});

test("emparejarPdfNora: folio ambiguo por importes distintos no propone nada", () => {
  const pdf = crearArchivoNoraPdf({
    texto: "Factura A-1002 por $650.00\nFactura A-1002 por $700.00",
    paginas: 1,
  });
  const resultado = emparejarPdfNora(pdf, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.deepEqual(resultado.descartados, [{ folio: "A-1002", motivo: "importes distintos en el PDF" }]);
  assert.equal(resultado.emparejamiento.totalCeldas, 0);
  assert.deepEqual(resultado.emparejamiento.emparejadas, []);
});

test("propuesta edicion del PDF: accionable, lote por bolsa y una sola entrada de deshacer", () => {
  const resultado = emparejarPdfNora(crearArchivoNoraPdf({ texto: "Factura A-1002 por $650.00", paginas: 1 }), {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  const celdas = resultado.emparejamiento.emparejadas.flatMap((pareja) => pareja.celdas);
  const propuesta = crearPropuestaRejilla({
    tipo: "edicion",
    titulo: "Aplicar el PDF adjunto",
    descripcion: "1 folio emparejado con la carga · 1 celda que cambia.",
    ambito: { hoja: "Detalle", tipo: "toda", etiqueta: "Detalle y Registro" },
    celdas,
  });
  assert.equal(propuesta.accionable, true);
  assert.equal(propuesta.estado, "pendiente");
  const lote = loteDesdePropuesta(propuesta);
  assert.deepEqual(lote.celdas, [{ bolsa: "operaciones", id: 10, campo: "monto", valor: 650 }]);
  const overlay = { documentos: {}, operaciones: {} };
  const estado = crearEstadoRejilla({ idsFila: [1, 2], overlay, hoja: "Detalle" });
  const aplicado = aplicarLoteRejilla(estado, lote, "Nora: Aplicar el PDF adjunto");
  assert.deepEqual(aplicado, { ok: true, celdas: 1, pins: 0, marcas: 0 });
  assert.equal(estado.deshacer.length, 1, "la celda entra en una sola entrada");
  assert.equal(overlay.operaciones[10].monto, 650);
  assert.equal(deshacer(estado).ok, true);
  assert.equal(overlay.operaciones[10], undefined);
});

test("isla: el PDF con folios deja la propuesta edicion; Aplicar y deshacer van por la pila compartida", async () => {
  const modelo = await cargarLotePrueba();
  try {
    const detalle = filasDetallePagos(modelo).find((fila) => fila.folio === "1002" && fila.serie === "A");
    assert.ok(detalle, "A-1002 está en el lote de prueba");
    const pdf = await procesarArchivoPdfNora(pdfFile(), { extraerTexto: stubExtraerPdf(TEXTO_PRUEBA_N3B) });
    assert.equal(pdf.tipo, "pdf");
    assert.equal(tablasHibridoState.pagosArchivoNora, pdf);
    assert.equal(tablasHibridoState.pagosArchivoError, "");
    const propuesta = tablasHibridoState.propuestaRejilla;
    assert.ok(propuesta, "el PDF con folios propone");
    assert.equal(propuesta.tipo, "edicion");
    assert.equal(propuesta.titulo, "Aplicar el PDF adjunto");
    assert.equal(propuesta.accionable, true);
    assert.equal(propuesta.estado, "pendiente");
    assert.equal(propuesta.celdas.length, 1);
    assert.deepEqual(
      (( { ref, ...resto } ) => resto)(propuesta.celdas[0]),
      { hoja: "Registro", tabla: "operaciones", id: detalle.operacionId, columna: 3, campo: "monto", anterior: 600, nuevo: 650 },
    );
    assert.match(propuesta.celdas[0].ref, /^D\d+$/, "la celda lleva su ref A1 en Registro");
    const anuncio = tablasHibridoState.assistant.messages.at(-1);
    assert.match(anuncio.text, /Adjunté el PDF: PDF adjunto · 1 páginas\./);
    assert.match(anuncio.text, /Emparejé 1 folio con la carga \(1 celda que cambia\): revisa la propuesta y aplica o descarta\./);
    assert.match(anuncio.text, /Sin aplicar: A-1004 \(sin cambios\), A-9999 \(sin coincidencia\)\./);
    const aplicado = aplicarPropuestaRejilla();
    assert.equal(aplicado.ok, true, "Aplicar aplica la propuesta del PDF");
    assert.equal(propuesta.estado, "aplicada");
    const efectivo = modeloEfectivoPagos(modelo, tablasHibridoState.pagosEdicionesRejilla);
    const operacion = filasRegistroPagos(efectivo).find((fila) => fila.id === detalle.operacionId);
    assert.equal(operacion.monto, 650, "el monto de la operación queda en 650");
    const deshecho = deshacerPropuestaRejilla();
    assert.equal(deshecho.ok, true, "Deshacer esta propuesta revierte el PDF");
    assert.equal(tablasHibridoState.propuestaRejilla, null);
    const restaurado = modeloEfectivoPagos(modelo, tablasHibridoState.pagosEdicionesRejilla);
    assert.equal(filasRegistroPagos(restaurado).find((fila) => fila.id === detalle.operacionId).monto, 600);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("isla: el PDF sin folios no propone y cae a preguntas, sin tocar la Q&A", async () => {
  await cargarLotePrueba();
  try {
    const pdf = await procesarArchivoPdfNora(pdfFile(), {
      extraerTexto: stubExtraerPdf("[ Página 1 ]\nPrimera página\n[ Página 2 ]\nSegunda página"),
    });
    assert.equal(pdf.tipo, "pdf");
    assert.equal(tablasHibridoState.propuestaRejilla, null, "sin folios no hay propuesta");
    const anuncio = tablasHibridoState.assistant.messages.at(-1);
    assert.match(anuncio.text, /no trae facturas con importe/);
    const respuesta = respuestaArchivoLocal("¿qué dice el pdf que adjunté?", contextoArchivoNora(pdf), {
      rfc: "XAXX010101000",
      sesion: "Prueba Paso 8",
    });
    assert.equal(respuesta.intent, "pagos_archivo_pdf");
    assert.match(respuesta.texto, /Primera página/);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("isla: el PDF con folios pero sin cambios no propone y lo dice claro", async () => {
  await cargarLotePrueba();
  try {
    await procesarArchivoPdfNora(pdfFile(), {
      extraerTexto: stubExtraerPdf("INFORME\nFactura A-1004 por $490.00\nCliente: PRUEBA N3b"),
    });
    assert.equal(tablasHibridoState.propuestaRejilla, null, "un valor igual no es propuesta");
    const anuncio = tablasHibridoState.assistant.messages.at(-1);
    assert.match(anuncio.text, /Ningún folio del PDF cambia la carga/);
    assert.match(anuncio.text, /Sin aplicar: A-1004 \(sin cambios\)\./);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("isla: sin carga lista el PDF con folios no propone (como la tabla N2)", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "XAXX010101000" };
    await procesarArchivoPdfNora(pdfFile(), { extraerTexto: stubExtraerPdf(TEXTO_PRUEBA_N3B) });
    assert.equal(tablasHibridoState.propuestaRejilla, null, "sin carga no hay contra qué emparejar");
    const anuncio = tablasHibridoState.assistant.messages.at(-1);
    assert.match(anuncio.text, /Pregúntame qué dice o por un dato concreto/);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("el PDF real prueba-n3b.pdf extrae el mismo texto que el fixture", async () => {
  // Se lee con pdfjs legacy directamente: `extractDocumentText`
  // fija `workerSrc` a /vendor/pdf.worker.mjs (ruta de navegador) y
  // en Node el worker ficticio no se resuelve; el lector en sí ya
  // está cubierto por la N3 con loader ficticio.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(PDF_BYTES.buffer.slice(PDF_BYTES.byteOffset, PDF_BYTES.byteOffset + PDF_BYTES.byteLength)),
    isEvalSupported: false,
  }).promise;
  try {
    assert.equal(pdf.numPages, 1);
    const contenido = await (await pdf.getPage(1)).getTextContent();
    const texto = contenido.items.map((item) => item.str).filter(Boolean).join(" ");
    for (const linea of TEXTO_PRUEBA_N3B.split("\n")) {
      assert.ok(texto.includes(linea), `el PDF real trae: ${linea}`);
    }
    assert.deepEqual(
      extraerFoliosImportesPdf(texto).map(({ folio, importe }) => ({ folio, importe })),
      [
        { folio: "A-1002", importe: 650 },
        { folio: "A-1004", importe: 490 },
        { folio: "A-9999", importe: 100 },
      ],
      "el texto junto del lector real también empareja los tres folios",
    );
  } finally {
    await pdf.destroy?.();
  }
});

test("Q&A del PDF sin regresión: la pregunta por el folio del PDF N3b cita su línea", () => {
  const fragmento = contextoArchivoNora(crearArchivoNoraPdf({ texto: TEXTO_PRUEBA_N3B, paginas: 1 }));
  const respuesta = respuestaArchivoLocal("¿qué dice el pdf de la factura A-1002?", fragmento, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_pdf");
  assert.match(respuesta.texto, /Factura A-1002 por \$650\.00/);
  const ausente = respuestaArchivoLocal("¿qué dice el pdf de la factura A-7777?", fragmento, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.match(ausente.texto, /no aparece la factura A-7777/);
});
