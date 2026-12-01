// N1 — Carga de archivos en el chat de Nora (panel «Pídesela a Nora»
// del Creador de Pagos 2.0).
//
// Módulo puro: sin DOM y sin estado global. Todo lo que necesita lo
// recibe explícito (el archivo, el reporte de parseo, la pregunta),
// como el motor de la rejilla y `nora-propuestas.js`. La isla
// (`workspace.js`) lo cablea al panel de Nora; este módulo nunca toca
// el estado.
//
// Qué hace:
// - Validación de tipo y tamaño por formato (ZIP, Excel, PDF, CSV).
//   El tipo se decide por extensión (el MIME que da el navegador no
//   es fiable para .csv ni .xlsx); el tamaño por tipo.
// - Resumen legible del archivo adjunto (UI + tutor local) y su
//   fragmento de contexto para Nora (acotado, sin nombre de archivo:
//   como el panel del tutor en main.js, «el nombre no se comparte»).
// - Preguntas sobre el archivo adjunto para el tutor local
//   (`esPreguntaArchivo` / `respuestaArchivoLocal`): el ZIP responde
//   con su reporte de parseo; sin archivo, Nora dice que no hay
//   ninguno adjunto en la sesión. Las ramas de tabla (XLSX/CSV, N2)
//   y de PDF (N3) se añaden aquí mismo.
//
// Topes:
// - ZIP: el del motor (`PAGOS_ZIP_MAX_BYTES`, 25 MB; por XML 5 MB),
//   el mismo del botón «Subir ZIP de Pagos»: la carga por Nora
//   reutiliza `cargarZipPagos` y no diverge de él. El parseo es
//   local y no hace petición al servidor, así que el límite de
//   Vercel (4,5 MB por petición) no aplica al ZIP en sí; la ingesta
//   por URL firmada de ZIPs grandes sigue siendo el pendiente
//   documentado de la Fase 3 (no se improvisa aquí).
// - XLSX / CSV / PDF: 8 MB, el mismo tope de `MAX_DOCUMENT_FILE_BYTES`
//   (`src/tutor/document-reader.js`).
// - El fragmento de contexto lleva como máximo
//   `NORA_ARCHIVO_CONTEXTO_MAX_CHARS` caracteres: el contexto de
//   Pagos sigue con sus topes (12.000 crudo / 8.000 saneado en el
//   servidor).

import { PAGOS_ZIP_MAX_BYTES } from "./core/zip.js";

export const NORA_ARCHIVO_MAX_BYTES = 8 * 1024 * 1024;
export const NORA_ARCHIVO_CONTEXTO_MAX_CHARS = 2000;
export const NORA_ARCHIVO_TEXTO_MAX_CHARS = 1500;

export const TIPOS_ARCHIVO_NORA = Object.freeze({
  zip: Object.freeze({
    etiqueta: "ZIP de CFDIs",
    extensiones: Object.freeze(["zip"]),
    maxBytes: PAGOS_ZIP_MAX_BYTES,
  }),
  xlsx: Object.freeze({
    etiqueta: "Excel",
    extensiones: Object.freeze(["xlsx"]),
    maxBytes: NORA_ARCHIVO_MAX_BYTES,
  }),
  csv: Object.freeze({
    etiqueta: "CSV",
    extensiones: Object.freeze(["csv"]),
    maxBytes: NORA_ARCHIVO_MAX_BYTES,
  }),
  pdf: Object.freeze({
    etiqueta: "PDF",
    extensiones: Object.freeze(["pdf"]),
    maxBytes: NORA_ARCHIVO_MAX_BYTES,
  }),
});

export const NORA_ARCHIVO_FORMATOS_TEXTO = "ZIP, Excel (.xlsx), PDF y CSV";

// Tipo por extensión (minúsculas, último segmento tras el punto).
// Sin punto o con extensión desconocida, null: el MIME del navegador
// no decide (para .csv y .xlsx llega a mentir).
export function tipoArchivoNora(file) {
  const nombre = String(file?.name ?? "").toLowerCase();
  if (!nombre.includes(".")) return null;
  const extension = nombre.split(".").pop();
  for (const [tipo, definicion] of Object.entries(TIPOS_ARCHIVO_NORA)) {
    if (definicion.extensiones.includes(extension)) return tipo;
  }
  return null;
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(bytes >= 1024 * 1024 ? 1 : 2).replace(/\.0$/, "");
}

// Valida el archivo para Nora: forma, tipo y tamaño. Devuelve
// `{ tipo }` o lanza con el motivo legible para el panel.
export function validarArchivoNora(file) {
  if (!file || typeof file.name !== "string" || typeof file.size !== "number") {
    throw new TypeError("Selecciona un archivo para adjuntar a Nora.");
  }
  if (file.size <= 0) throw new Error("El archivo está vacío.");
  const tipo = tipoArchivoNora(file);
  if (!tipo) {
    throw new Error(`Formato no compatible. Nora acepta ${NORA_ARCHIVO_FORMATOS_TEXTO}.`);
  }
  const definicion = TIPOS_ARCHIVO_NORA[tipo];
  if (file.size > definicion.maxBytes) {
    throw new Error(
      `El archivo supera el límite de ${mb(definicion.maxBytes)} MB para ${definicion.etiqueta}.`,
    );
  }
  return { tipo };
}

// Estado del archivo ZIP adjunto a partir del reporte de parseo
// (`reporteParseoPagos`): solo los conteos, sin nombres de archivo
// (el contexto de Nora no lleva nombres de archivo).
export function crearArchivoNoraZip({ reporte } = {}) {
  const complementos = Number.isInteger(reporte?.complementos) ? reporte.complementos : 0;
  const operaciones = Number.isInteger(reporte?.operaciones) ? reporte.operaciones : 0;
  const documentos = Number.isInteger(reporte?.documentos) ? reporte.documentos : 0;
  const archivosLeidos = Number.isInteger(reporte?.archivosLeidos) ? reporte.archivosLeidos : 0;
  const conError = Array.isArray(reporte?.conError) ? reporte.conError.length : 0;
  const noAplica = Array.isArray(reporte?.noAplica) ? reporte.noAplica.length : 0;
  return {
    tipo: "zip",
    archivosLeidos,
    complementos,
    operaciones,
    documentos,
    conError,
    noAplica,
    cuadra: reporte?.cuadra === true,
  };
}

// Resumen legible del archivo adjunto (UI del panel y tutor local).
export function resumenArchivoNora(archivo) {
  if (!archivo || typeof archivo !== "object") return "";
  if (archivo.tipo === "zip") {
    const partes = [
      `${archivo.complementos ?? 0} complementos`,
      `${archivo.operaciones ?? 0} operaciones`,
      `${archivo.documentos ?? 0} documentos`,
    ];
    const colas = [];
    if (archivo.conError) colas.push(`${archivo.conError} con error`);
    if (archivo.noAplica) colas.push(`${archivo.noAplica} sin complemento de pagos`);
    return `ZIP cargado: ${partes.join(", ")} (${archivo.archivosLeidos ?? 0} archivos leídos${colas.length ? `, ${colas.join(", ")}` : ""}).`;
  }
  if (archivo.tipo === "xlsx" || archivo.tipo === "csv") {
    const tabla = archivo.tabla ?? null;
    if (!tabla) return `${TIPOS_ARCHIVO_NORA[archivo.tipo].etiqueta} adjunto.`;
    return `${TIPOS_ARCHIVO_NORA[archivo.tipo].etiqueta}: ${tabla.totalFilas ?? 0} filas × ${tabla.columnas?.length ?? 0} columnas${tabla.truncado ? " (recortado al tope)" : ""}.`;
  }
  if (archivo.tipo === "pdf") {
    const paginas = Number.isInteger(archivo.paginas) && archivo.paginas > 0 ? ` · ${archivo.paginas} páginas` : "";
    return `PDF adjunto${paginas}${archivo.truncado ? " · extracto limitado" : ""}.`;
  }
  return "Archivo adjunto.";
}

// Fragmento del archivo para el contexto de Pagos de Nora (local y
// remoto): acotado y sin nombre de archivo, sin cuentas bancarias,
// sin RFCs de complementos. El servidor lo sanea campo a campo
// (`sanitizeArchivoPagos`).
export function contextoArchivoNora(archivo) {
  if (!archivo || typeof archivo !== "object" || typeof archivo.tipo !== "string") return null;
  const base = {
    tipo: archivo.tipo,
    resumen: resumenArchivoNora(archivo).slice(0, 300),
  };
  if (archivo.tipo === "zip") {
    return {
      ...base,
      archivosLeidos: archivo.archivosLeidos ?? 0,
      complementos: archivo.complementos ?? 0,
      operaciones: archivo.operaciones ?? 0,
      documentos: archivo.documentos ?? 0,
      conError: archivo.conError ?? 0,
      noAplica: archivo.noAplica ?? 0,
    };
  }
  if ((archivo.tipo === "xlsx" || archivo.tipo === "csv") && archivo.tabla) {
    const tabla = archivo.tabla;
    return {
      ...base,
      columnas: (Array.isArray(tabla.columnas) ? tabla.columnas : []).slice(0, 20).map((columna) => String(columna).slice(0, 40)),
      filas: (Array.isArray(tabla.filas) ? tabla.filas : []).slice(0, 10).map((fila) =>
        (Array.isArray(fila) ? fila : []).slice(0, 20).map((celda) => String(celda ?? "").slice(0, 80)),
      ),
      totalFilas: tabla.totalFilas ?? 0,
      truncado: tabla.truncado === true,
    };
  }
  if (archivo.tipo === "pdf" && typeof archivo.extracto === "string" && archivo.extracto) {
    return { ...base, extracto: archivo.extracto.slice(0, NORA_ARCHIVO_TEXTO_MAX_CHARS) };
  }
  return base;
}

// ¿La pregunta es sobre el archivo adjunto? (no sobre la carga de la
// sesión: «qué trae el ZIP» sin archivo es una pregunta de archivo,
// «qué facturas quedan con saldo» no lo es).
const PATRON_PREGUNTA_ARCHIVO = /\barchivo\b|adjunt[oa]|lo que (sub[ií]|cargu[eé]|adjunt[eé])|el (pdf|excel|csv|zip)\b|la tabla (adjunta|que (sub[ií]|cargu[eé]))|el documento (adjunto|que (sub[ií]|cargu[eé]))/i;

export function esPreguntaArchivo(texto) {
  return PATRON_PREGUNTA_ARCHIVO.test(String(texto ?? ""));
}

// Respuesta local sobre el archivo adjunto (tutor local, modo
// híbrido). Devuelve null si la pregunta no es sobre el archivo;
// con archivo responde con su resumen y sus cifras; sin archivo lo
// dice sin inventar. Las ramas de tabla (N2) y PDF (N3) se añaden
// aquí mismo, sobre el mismo fragmento.
export function respuestaArchivoLocal(pregunta, archivo, { rfc = "", sesion = "" } = {}) {
  if (!esPreguntaArchivo(pregunta)) return null;
  const donde = rfc && sesion
    ? ` en la sesión «${sesion}» del RFC ${rfc}`
    : " en la sesión activa de Pagos 2.0";
  if (!archivo || typeof archivo !== "object") {
    return {
      texto: `No hay ningún archivo adjunto${donde}. Adjunta un ZIP, un Excel (.xlsx), un PDF o un CSV en el panel de Nora para preguntar sobre él.`,
      intent: "pagos_archivo_vacio",
    };
  }
  if (archivo.tipo === "zip") {
    return {
      texto: `El archivo adjunto${donde} es un ZIP: ${resumenArchivoNora(archivo)} Pregúntame por sus facturas, sus saldos o su resumen por forma de pago y te respondo con esos datos.`,
      intent: "pagos_archivo_zip",
    };
  }
  if (archivo.tipo === "xlsx" || archivo.tipo === "csv") {
    return {
      texto: `El archivo adjunto${donde} es una tabla: ${resumenArchivoNora(archivo)} Pregúntame qué dice, por una fila o por la suma de una columna, y te respondo con sus datos.`,
      intent: "pagos_archivo_tabla",
    };
  }
  if (archivo.tipo === "pdf") {
    return {
      texto: `El archivo adjunto${donde} es un PDF: ${resumenArchivoNora(archivo)} Pregúntame qué dice o por un dato concreto y te respondo con su texto.`,
      intent: "pagos_archivo_pdf",
    };
  }
  return {
    texto: `El archivo adjunto${donde}: ${resumenArchivoNora(archivo)}`,
    intent: "pagos_archivo",
  };
}
