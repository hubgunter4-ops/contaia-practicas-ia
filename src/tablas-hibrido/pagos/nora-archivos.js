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
//   y de PDF (N3) se añaden aquí mismo. La N3b (PDF con folios)
//   convierte el texto del PDF en propuesta «edicion» por folio
//   (`emparejarPdfNora`), reutilizando el matcher de N2.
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
import { normalizarImporte } from "./core/normalize.js";
import { referenciaA1 } from "./nora-propuestas.js";

export const NORA_ARCHIVO_MAX_BYTES = 8 * 1024 * 1024;
export const NORA_ARCHIVO_CONTEXTO_MAX_CHARS = 2000;
export const NORA_ARCHIVO_TEXTO_MAX_CHARS = 1500;
// N2 — La tabla adjunta (XLSX/CSV) guarda como mucho 500 filas en
// memoria; más allá se marca `truncado` (el lector ya topa en
// 5.000). El fragmento de contexto lleva solo las 10 primeras.
export const NORA_ARCHIVO_TABLA_MAX_FILAS = 500;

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

// N2 — Tabla adjunta (XLSX/CSV): estado y emparejamiento.
//
// La tabla llega como `rawRows` del lector de `src/reconciliation/
// parser.js` (`readBankFile`): la primera fila son los encabezados
// y las demás son las filas, con los valores tal como vienen (números
// en XLSX, cadenas en CSV). El estado guarda las columnas y las
// filas como arreglos (no objetos) y topa en
// `NORA_ARCHIVO_TABLA_MAX_FILAS`; el fragmento de contexto (más
// abajo) las convierte a objetos por fila, que es la forma que el
// saneador del servidor ya acepta.
//
// El emparejamiento es solo por folio (+ serie y parcialidad cuando
// la tabla y el documento las tienen): un folio que casa con más de
// un documento sin desempate queda sin emparejar (ambiguo) — nunca
// se adivina. Las celdas propuestas siguen el contrato de G3
// `{ ref, hoja, tabla, id, columna, campo, anterior, nuevo }` y
// solo se proponen las que CAMBIAN el valor vigente del modelo
// efectivo (con las ediciones ya aplicadas): un valor igual no es
// celda. Columnas editables: Detalle 3 = impSaldoAnt, Detalle 4 =
// impPagado, Registro 3 = monto, Registro 5 = nomBancoOrdExt
// (las mismas de `campoVigenteRejillaActiva`).

// Alias de encabezado por rol (normalizados: minúsculas, sin
// acentos, un solo espacio). El primero que casa gana; sin columna
// de folio no hay emparejamiento posible.
export const COLUMNAS_TABLA_NORA = Object.freeze({
  folio: Object.freeze(["folio", "folio fiscal", "documento", "docto", "factura", "no documento", "num documento", "numero documento", "serie folio", "serie-folio"]),
  serie: Object.freeze(["serie"]),
  parcialidad: Object.freeze(["parcialidad", "parc", "num parcialidad", "num de parcialidad", "numero parcialidad", "numero de parcialidad", "pago"]),
  saldoAnt: Object.freeze(["saldo anterior", "saldo ant", "impsaldoant", "saldo inicial", "saldo"]),
  pagado: Object.freeze(["pagado", "imppagado", "monto pagado", "importe pagado", "pago aplicado"]),
  monto: Object.freeze(["monto", "importe", "total", "monto pago", "importe pago", "monto operacion", "importe operacion"]),
  banco: Object.freeze(["banco", "nombancoordext", "banco ordenante", "banco ord", "banco emisor"]),
});

function normalizarEncabezadoTabla(valor) {
  return String(valor ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/[^a-z0-9]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

export function detectarColumnasTabla(columnas) {
  const lista = (Array.isArray(columnas) ? columnas : []).map(normalizarEncabezadoTabla);
  const salida = {};
  for (const [rol, alias] of Object.entries(COLUMNAS_TABLA_NORA)) {
    salida[rol] = -1;
    for (const nombre of alias) {
      const indice = lista.indexOf(nombre);
      if (indice !== -1) {
        salida[rol] = indice;
        break;
      }
    }
  }
  return salida;
}

// Estado de la tabla adjunta a partir de `rawRows` (primera fila =
// encabezados). Las filas totalmente vacías se saltan; las celdas
// se recortan (cadenas) y los valores quedan tal cual.
export function crearArchivoNoraTabla({ tipo, rawRows, hoja = "" } = {}) {
  if (!Array.isArray(rawRows) || rawRows.length < 2) {
    throw new Error("La tabla necesita al menos una fila de encabezados y una fila de datos.");
  }
  const columnas = (Array.isArray(rawRows[0]) ? rawRows[0] : []).map((celda) =>
    typeof celda === "string" ? celda.trim() : celda === null || celda === undefined ? "" : String(celda),
  );
  if (columnas.length < 2) {
    throw new Error("La tabla necesita al menos dos columnas.");
  }
  const filas = [];
  for (const filaCruda of rawRows.slice(1)) {
    if (!Array.isArray(filaCruda)) continue;
    const fila = columnas.map((_, indice) => {
      const valor = filaCruda[indice];
      return typeof valor === "string" ? valor.trim() : valor ?? "";
    });
    if (fila.every((celda) => celda === "" || celda === null || celda === undefined)) continue;
    filas.push(fila);
  }
  if (filas.length === 0) {
    throw new Error("La tabla no trae filas con datos.");
  }
  const truncado = filas.length > NORA_ARCHIVO_TABLA_MAX_FILAS;
  return {
    tipo,
    hoja: typeof hoja === "string" ? hoja : "",
    tabla: {
      columnas,
      filas: truncado ? filas.slice(0, NORA_ARCHIVO_TABLA_MAX_FILAS) : filas,
      totalFilas: filas.length,
      truncado,
    },
  };
}

// N3 — PDF adjunto: estado a partir del texto extraído por
// `extractDocumentText` (`src/tutor/document-reader.js`, tope
// 8 MB y 14.000 caracteres). El texto se guarda íntegro en
// `extracto`; el fragmento de contexto (más abajo) lo acota a
// `NORA_ARCHIVO_TEXTO_MAX_CHARS`. Un PDF no es una tabla: su texto
// queda para preguntar sobre él (N3); con folios e importes, la
// N3b lo convierte además en propuesta «edicion» por folio
// (`emparejarPdfNora`), sin tocar la rama de preguntas.
export function crearArchivoNoraPdf({ texto = "", paginas = null, truncado = false } = {}) {
  const extracto = String(texto ?? "").trim();
  if (!extracto) {
    throw new Error("El PDF no contiene texto legible.");
  }
  return {
    tipo: "pdf",
    extracto,
    paginas: Number.isInteger(paginas) && paginas > 0 ? paginas : null,
    truncado: truncado === true,
  };
}

// Normaliza un folio de la tabla para compararlo con el del
// documento: mayúsculas, sin espacios. Un folio "A-1002" en una
// sola columna se parte en serie + folio cuando la tabla no trae
// columna de serie.
function folioTablaNora(valor, conSerie) {
  const texto = String(valor ?? "").trim().toUpperCase();
  if (texto === "") return { serie: "", folio: "" };
  if (!conSerie) {
    const partes = texto.match(/^([A-Z0-9]+)-(.+)$/);
    if (partes) return { serie: partes[1], folio: partes[2].trim() };
  }
  return { serie: "", folio: texto };
}

function folioIgualNora(a, b) {
  const textoA = String(a ?? "").trim().toUpperCase();
  const textoB = String(b ?? "").trim().toUpperCase();
  return textoA !== "" && textoA === textoB;
}

function importeCeldaTablaNora(valor) {
  if (typeof valor === "number") return normalizarImporte(valor);
  if (typeof valor !== "string") return null;
  // La presentación ("$1,234.56") se limpia antes del normalizador
  // compartido, que es el que valida el importe.
  const limpio = valor.trim().replace(/^\$\s?/, "").replace(/^\s*MXN\s*/i, "");
  return normalizarImporte(limpio);
}

// Empareja las filas de la tabla con los documentos del modelo
// efectivo (`filasDetalle` / `filasRegistro` de
// `filasDetallePagos` / `filasRegistroPagos`) y construye las celdas
// de la propuesta. `posiciones` es el mapa de citas
// (`posicionesCitaEfectivoPagos`); sin él, `ref` queda en null y la
// propuesta sigue siendo aplicable (el lote no usa `ref`).
export function emparejarFilasTablaNora(
  tabla,
  { filasDetalle = [], filasRegistro = [], posiciones = null } = {},
) {
  // Acepta el estado del archivo (`{ tipo, tabla }`) o la tabla
  // misma (`{ columnas, filas }`).
  const tablaReal = tabla?.tabla ?? tabla;
  const columnas = detectarColumnasTabla(tablaReal?.columnas);
  const vacio = { columnas, emparejadas: [], sinEmparejar: [], totalCeldas: 0, motivo: "" };
  if (columnas.folio === -1) return { ...vacio, motivo: "sin-columna-folio" };
  if (
    columnas.saldoAnt === -1 &&
    columnas.pagado === -1 &&
    columnas.monto === -1 &&
    columnas.banco === -1
  ) {
    return { ...vacio, motivo: "sin-columnas-editables" };
  }
  const operacionesPorId = new Map(
    (Array.isArray(filasRegistro) ? filasRegistro : []).map((fila) => [fila.id, fila]),
  );
  const emparejadas = [];
  const sinEmparejar = [];
  const filas = Array.isArray(tablaReal?.filas) ? tablaReal.filas : [];
  filas.forEach((fila, indiceFila) => {
    const celda = (rol) => (columnas[rol] === -1 ? "" : fila[columnas[rol]] ?? "");
    const { serie, folio } = folioTablaNora(celda("folio"), columnas.serie !== -1);
    const serieFila = columnas.serie === -1 ? "" : String(celda("serie") ?? "").trim().toUpperCase();
    const parcialidadFila = Number.parseInt(String(celda("parcialidad") ?? "").trim(), 10);
    const parcialidad = Number.isInteger(parcialidadFila) ? parcialidadFila : null;
    if (folio === "") {
      sinEmparejar.push({ indiceFila, motivo: "sin folio" });
      return;
    }
    const candidatos = (Array.isArray(filasDetalle) ? filasDetalle : []).filter((documento) => {
      if (!folioIgualNora(documento.folio, folio)) return false;
      const serieDocumento = String(documento.serie ?? "").trim().toUpperCase();
      const serieComparar = serieFila !== "" ? serieFila : serie;
      if (serieComparar !== "" && serieDocumento !== "" && serieComparar !== serieDocumento) return false;
      if (
        parcialidad !== null &&
        Number.isInteger(documento.numParcialidad) &&
        documento.numParcialidad !== parcialidad
      ) {
        return false;
      }
      return true;
    });
    if (candidatos.length === 0) {
      sinEmparejar.push({ indiceFila, motivo: "sin coincidencia" });
      return;
    }
    if (candidatos.length > 1) {
      sinEmparejar.push({ indiceFila, motivo: "ambiguo" });
      return;
    }
    const documento = candidatos[0];
    const celdas = [];
    // Los importes se comparan ya normalizados (el vigente puede
    // venir como número del modelo o como cadena del overlay): un
    // "1000" vigente y un "1,000.00" de la tabla son el mismo valor
    // y no generan celda.
    const agregarCelda = ({ hoja, tabla: bolsa, id, columna, campo, anterior, nuevo }) => {
      if (nuevo === null || nuevo === undefined || nuevo === "") return;
      if (String(anterior ?? "") === String(nuevo)) return;
      celdas.push({
        ref: referenciaA1({ hoja, tabla: bolsa, id, columna }, posiciones),
        hoja,
        tabla: bolsa,
        id,
        columna,
        campo,
        anterior: anterior === null || anterior === undefined ? "" : anterior,
        nuevo,
      });
    };
    agregarCelda({
      hoja: "Detalle",
      tabla: "documentos",
      id: documento.id,
      columna: 3,
      campo: "impSaldoAnt",
      anterior: importeCeldaTablaNora(documento.impSaldoAnt),
      nuevo: importeCeldaTablaNora(celda("saldoAnt")),
    });
    agregarCelda({
      hoja: "Detalle",
      tabla: "documentos",
      id: documento.id,
      columna: 4,
      campo: "impPagado",
      anterior: importeCeldaTablaNora(documento.impPagado),
      nuevo: importeCeldaTablaNora(celda("pagado")),
    });
    const operacion = operacionesPorId.get(documento.operacionId);
    if (operacion) {
      agregarCelda({
        hoja: "Registro",
        tabla: "operaciones",
        id: operacion.id,
        columna: 3,
        campo: "monto",
        anterior: importeCeldaTablaNora(operacion.monto),
        nuevo: importeCeldaTablaNora(celda("monto")),
      });
      const banco = String(celda("banco") ?? "").trim().slice(0, 200);
      agregarCelda({
        hoja: "Registro",
        tabla: "operaciones",
        id: operacion.id,
        columna: 5,
        campo: "nomBancoOrdExt",
        anterior: operacion.nomBancoOrdExt,
        nuevo: banco === "" ? null : banco,
      });
    }
    if (celdas.length === 0) {
      sinEmparejar.push({ indiceFila, motivo: "sin cambios" });
      return;
    }
    emparejadas.push({ indiceFila, documentoId: documento.id, operacionId: documento.operacionId, folio, celdas });
  });
  return {
    columnas,
    emparejadas,
    sinEmparejar,
    totalCeldas: emparejadas.reduce((total, pareja) => total + pareja.celdas.length, 0),
    motivo: "",
  };
}

// N3b — PDF con folios: propuesta «edicion» por folio.
//
// La N3 dejó el PDF solo para preguntar: un informe en PDF que
// lista facturas con su importe no podía corregir la rejilla. La
// N3b extrae del texto los pares (folio, importe) y
// los empareja por folio contra los documentos de la sesión activa
// REUTILIZANDO `emparejarFilasTablaNora`: el texto se convierte en
// una tabla sintética de dos columnas (Folio, Monto) y el matcher
// hace el resto, con sus mismas reglas — sin columna de folio no
// hay emparejamiento, un folio ambiguo no se adivina y solo se
// proponen las celdas que CAMBIAN el valor vigente (un valor igual
// no es celda, contrato G3).
//
// El importe del PDF se propone SOLO como Monto de la operación
// (Registro 3): es el importe pagado por ese folio, y el reparto
// por documento (impPagado) no lo dice el PDF y nunca se adivina.
// Un folio que aparece dos veces con el mismo importe cuenta una
// sola vez; con importes distintos se descarta como ambiguo y se
// lista sin aplicar. La rama de preguntas del PDF (N3,
// `responderPdfLocal`) no se toca: sin folios emparejables el PDF
// sigue siendo solo para preguntar.

// Folio tipo A-1002 (la misma forma que la rama de preguntas) y un
// importe con signo $: sin $ el número podría ser una fecha, una
// cantidad o un número de página, y no se toma.
const PATRON_FOLIO_PDF = /([A-Za-z]{1,4}-\d{2,6})/g;
const PATRON_IMPORTE_PDF = /\$\s*([\d,]+(?:\.\d{1,2})?)/;

// Extrae los pares (folio, importe) del texto del PDF: un par por
// folio, con el primer importe con $ que sigue al folio, antes del
// siguiente folio (o a 120 caracteres). El texto extraído por
// `extractDocumentText` junta las líneas de cada página con
// espacios, así que no se puede confiar en los saltos de línea:
// lo que separa un par del siguiente es el folio siguiente, no la
// línea. Un folio sin importe detrás, o con un importe que no
// normaliza, se salta, sin inventar nada. `linea` es la línea
// (0-based) donde aparece el folio, solo para ubicarlo.
export function extraerFoliosImportesPdf(texto) {
  const textoPlano = String(texto ?? "");
  const folios = [...textoPlano.matchAll(PATRON_FOLIO_PDF)];
  const pares = [];
  folios.forEach((coincidencia, indice) => {
    const inicio = coincidencia.index + coincidencia[0].length;
    // La ventana termina en el siguiente folio, en el salto de
    // línea o a 120 caracteres: un importe de otra línea (por
    // ejemplo el total del informe) nunca se atribuye a este folio.
    const finLinea = textoPlano.indexOf("\n", inicio);
    const siguienteFolio = indice + 1 < folios.length ? folios[indice + 1].index : inicio + 120;
    const fin = Math.min(
      inicio + 120,
      siguienteFolio,
      finLinea === -1 ? inicio + 120 : finLinea,
    );
    const ventana = textoPlano.slice(inicio, fin);
    const importeTexto = ventana.match(PATRON_IMPORTE_PDF)?.[1];
    if (!importeTexto) return;
    const importe = normalizarImporte(importeTexto);
    if (importe === null) return;
    const linea = textoPlano.slice(0, coincidencia.index).split("\n").length - 1;
    pares.push({ folio: coincidencia[1], importe, linea });
  });
  return pares;
}

// La tabla sintética que alimenta al matcher de N2: dos columnas
// (Folio, Monto). Los folios repetidos con el mismo importe
// colapsan en una fila; con importes distintos se descartan como
// ambiguos y se listan en `descartados`, nunca se adivinan.
export function tablaDesdeFoliosPdf(pares) {
  const vistos = new Map();
  const descartados = [];
  const descartadosSet = new Set();
  for (const par of Array.isArray(pares) ? pares : []) {
    const clave = String(par?.folio ?? "").trim().toUpperCase();
    if (clave === "" || typeof par?.importe !== "number" || !Number.isFinite(par.importe)) continue;
    if (descartadosSet.has(clave)) continue;
    const visto = vistos.get(clave);
    if (!visto) {
      vistos.set(clave, par);
      continue;
    }
    if (visto.importe === par.importe) continue;
    vistos.delete(clave);
    descartadosSet.add(clave);
    descartados.push({ folio: par.folio, motivo: "importes distintos en el PDF" });
  }
  return {
    columnas: ["Folio", "Monto"],
    filas: [...vistos.values()].map((par) => [par.folio, par.importe]),
    descartados,
  };
}

// Empareja el PDF con el modelo efectivo reutilizando el matcher
// de N2. Acepta el estado del PDF (`{ extracto }`) o su fragmento
// de contexto (`{ texto }`). Devuelve los pares extraídos, la
// tabla sintética, los descartados por ambigüedad y el resultado
// del matcher (null cuando el PDF no trae ningún par folio+importe:
// `motivo` es entonces "sin-folios" y la isla cae a la rama de
// preguntas sin cambiar su comportamiento).
export function emparejarPdfNora(pdf, { filasDetalle = [], filasRegistro = [], posiciones = null } = {}) {
  const texto = String(pdf?.extracto ?? pdf?.texto ?? "");
  const pares = extraerFoliosImportesPdf(texto);
  if (pares.length === 0) {
    return {
      pares,
      tabla: { columnas: ["Folio", "Monto"], filas: [], descartados: [] },
      descartados: [],
      emparejamiento: null,
      motivo: "sin-folios",
    };
  }
  const tabla = tablaDesdeFoliosPdf(pares);
  const emparejamiento = emparejarFilasTablaNora(tabla, { filasDetalle, filasRegistro, posiciones });
  return { pares, tabla, descartados: tabla.descartados, emparejamiento, motivo: "" };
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
    if (Array.isArray(tabla)) {
      // Fragmento de contexto: la tabla ya es el arreglo de objetos
      // por fila y los conteos viajan en totalFilas (el tutor local
      // responde desde el fragmento, no desde el estado).
      const columnas = tabla.length > 0 ? Object.keys(tabla[0]).length : 0;
      return `${TIPOS_ARCHIVO_NORA[archivo.tipo].etiqueta}: ${archivo.totalFilas ?? tabla.length} filas × ${columnas} columnas${archivo.truncado ? " (recortado al tope)" : ""}.`;
    }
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
    // La tabla viaja como objetos por fila (claves = encabezados),
    // que es la forma que el saneador del servidor ya acepta
    // (`sanitizeArchivoPagos`): la forma anterior (columnas +
    // filas como arreglos) nunca llegaba al servidor.
    const columnas = (Array.isArray(tabla.columnas) ? tabla.columnas : [])
      .slice(0, 20)
      .map((columna) => String(columna).slice(0, 40));
    const filas = (Array.isArray(tabla.filas) ? tabla.filas : [])
      .slice(0, 10)
      .map((fila) => {
        const objeto = {};
        (Array.isArray(fila) ? fila : []).slice(0, 20).forEach((celda, indice) => {
          const clave = columnas[indice] ?? `columna_${indice + 1}`;
          if (typeof celda === "number" && Number.isFinite(celda)) objeto[clave] = celda;
          else if (celda !== "" && celda !== null && celda !== undefined) {
            objeto[clave] = String(celda).slice(0, 200);
          }
        });
        return objeto;
      });
    return {
      ...base,
      tabla: filas,
      totalFilas: tabla.totalFilas ?? 0,
      truncado: tabla.truncado === true,
    };
  }
  if (archivo.tipo === "pdf" && typeof archivo.extracto === "string" && archivo.extracto) {
    // N3 — El texto viaja como `texto`: es la clave que el
    // saneador del servidor (`sanitizeArchivoPagos`) deja pasar y
    // la que su instrucción lee ("su texto"); con `extracto` el
    // texto se quedaría fuera del contexto remoto. Las páginas y
    // el truncado viajan también (como `totalFilas` en la tabla)
    // para que el resumen local no pierda el conteo: el servidor
    // ignora los campos que no sanea.
    return {
      ...base,
      texto: archivo.extracto.slice(0, NORA_ARCHIVO_TEXTO_MAX_CHARS),
      paginas: Number.isInteger(archivo.paginas) && archivo.paginas > 0 ? archivo.paginas : null,
      truncado: archivo.truncado === true,
    };
  }
  return base;
}

// ¿La pregunta es sobre el archivo adjunto? (no sobre la carga de la
// sesión: «qué trae el ZIP» sin archivo es una pregunta de archivo,
// «qué facturas quedan con saldo» no lo es).
const PATRON_PREGUNTA_ARCHIVO = /\barchivo\b|adjunt[oaé]|lo que (sub[ií]|cargu[eé]|adjunt[eé])|el (pdf|excel|csv|zip)\b|la tabla (adjunta|que (sub[ií]|cargu[eé]|adjunt[eé]))|el documento (adjunto|que (sub[ií]|cargu[eé]|adjunt[eé]))/i;

export function esPreguntaArchivo(texto) {
  return PATRON_PREGUNTA_ARCHIVO.test(String(texto ?? ""));
}

// N3 — Reparación en vivo (AV 149): la rama PDF del tutor local
// devolvía solo los metadatos del adjunto («PDF adjunto · N
// páginas. Pregúntame qué dice…») y nunca citaba el texto
// extraído, así que cada pregunta —«¿qué dice el pdf que
// adjunté?» incluida— devolvía la misma respuesta enlatada. El
// texto sí llega: `procesarArchivoPdfNora` lo guarda en `extracto`
// y `contextoArchivoNora` lo pasa como `texto` al fragmento que
// recibe el tutor local. Esta rama responde con ese texto: si la
// pregunta pide el contenido, cita el principio; si pide un dato
// concreto, cita las líneas que lo contienen; si el texto no trae
// ese dato, lo dice sin inventar. Sin texto legible vuelve a la
// respuesta de metadatos.

// Palabras de la pregunta que no buscan nada en el texto (la
// pregunta misma, no su tema): se ignoran al emparejar líneas.
const PALABRAS_VACIAS_PDF = new Set([
  "adjunta", "adjunto", "adjunte", "al", "archivo", "con", "contenido",
  "cual", "cuanto", "cuanta", "dato", "datos", "de", "del", "dice",
  "dime", "dame", "el", "en", "es", "esta", "este", "esto", "hay",
  "la", "las", "le", "lo", "los", "me", "mis", "no", "pdf", "por",
  "pregunta", "que", "se", "si", "son", "sobre", "su", "sus",
  "trae", "tiene", "un", "una", "unos", "y",
]);

function normalizarPdf(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function lineasPdf(archivo) {
  const texto = String(archivo?.texto ?? archivo?.extracto ?? "").trim();
  if (!texto) return [];
  return texto.split(/\r?\n+/).map((linea) => linea.trim()).filter(Boolean);
}

function citarLineasPdf(lineas, maximo = 5) {
  return lineas.slice(0, maximo).map((linea) => linea.slice(0, 200)).join("\n");
}

// Responde con el texto extraído del PDF. Devuelve null si no hay
// texto legible (entonces la rama PDF vuelve a los metadatos).
function responderPdfLocal(pregunta, archivo, donde) {
  const lineas = lineasPdf(archivo);
  if (!lineas.length) return null;
  const resumen = resumenArchivoNora(archivo);
  const textoPregunta = normalizarPdf(pregunta);
  // 1) La pregunta nombra un folio concreto: solo las líneas que
  // lo contienen responden (una factura, no todo el PDF).
  const folio = String(pregunta ?? "").match(/([A-Za-z]{1,4}-\d{2,6})/)?.[1];
  if (folio) {
    const clave = normalizarPdf(folio);
    const halladas = lineas.filter((linea) => normalizarPdf(linea).includes(clave));
    if (halladas.length) {
      return { texto: `Del PDF adjunto${donde} (${resumen}):\n${citarLineasPdf(halladas)}`, intent: "pagos_archivo_pdf" };
    }
    return { texto: `En el texto del PDF adjunto${donde} (${resumen}) no aparece la factura ${folio}.`, intent: "pagos_archivo_pdf" };
  }
  // 2) Palabras con contenido de la pregunta: las líneas que
  // contienen alguna responden; «saldo» busca también «insoluto»
  // y «monto»/«importe»/«total» buscan también el signo $.
  const palabras = textoPregunta.split(/[^a-z0-9$]+/).filter((palabra) => palabra.length >= 3 && !PALABRAS_VACIAS_PDF.has(palabra));
  const terminos = new Set(palabras);
  if (terminos.has("saldo")) terminos.add("insoluto");
  if (terminos.has("insoluto")) terminos.add("saldo");
  if (terminos.has("monto") || terminos.has("importe") || terminos.has("total")) terminos.add("$");
  const halladas = lineas.filter((linea) => {
    const normalizada = normalizarPdf(linea);
    return [...terminos].some((termino) => normalizada.includes(termino));
  });
  if (halladas.length) {
    return { texto: `Del PDF adjunto${donde} (${resumen}):\n${citarLineasPdf(halladas)}`, intent: "pagos_archivo_pdf" };
  }
  // 3) Pregunta genérica («¿qué dice el pdf?», «resúmelo») o sin
  // palabra que buscar: se cita el principio del texto. El patrón
  // genérico no incluye «qué trae»: «¿qué RFC trae el pdf?» es una
  // pregunta concreta, no genérica.
  if (!palabras.length || /que dice|de que trata|resum|lee el|revisa el|que hay en el/.test(textoPregunta)) {
    const principio = lineas.join("\n").slice(0, 1200);
    return { texto: `El PDF adjunto${donde} (${resumen}) dice:\n${principio}`, intent: "pagos_archivo_pdf" };
  }
  // 4) Pregunta concreta sin respuesta en el texto: se dice sin
  // inventar.
  return { texto: `En el texto del PDF adjunto${donde} (${resumen}) no aparece eso. Pregúntame qué dice el PDF para ver su contenido.`, intent: "pagos_archivo_pdf" };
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
    const conTexto = responderPdfLocal(pregunta, archivo, donde);
    if (conTexto) return conTexto;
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
