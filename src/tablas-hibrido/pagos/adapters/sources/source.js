// Sección 0, Función 1, Paso 1 — Interfaz única de fuente.
//
// Toda fuente de datos de Pagos entra al motor por la misma puerta y con
// la misma forma: recibe su entrada cruda y devuelve una promesa con
// `{ files, errors }`, donde `files` es la lista (nombre + texto XML)
// que consume el motor — la misma que devuelve `extractXmlEntries` de
// core/zip.js — y `errors` lleva los fallos por entrada sin abortar a
// las demás (el reporte de parseo de la Fase 2, Paso 2 los consume).
// Añadir una fuente no toca el motor: el motor solo conoce esta forma.
//
// Una fuente es un objeto con dos miembros:
//   - `tipo`: texto no vacío que la identifica ("zip", "memoria", ...).
//   - `leer(entrada, opciones?)`: función que devuelve la promesa con
//     `{ files, errors }`.
// La comprobación es estructural a propósito: el conjunto de fuentes
// está abierto. Qué fuentes están admitidas en una sesión no lo decide
// este archivo: es el registro de la Función 1, Paso 2, que lee
// `entradasAdmitidas` de la configuración efectiva.
//
// Solo está implementada la fuente ZIP, que delega en `extractXmlEntries`
// (Fase 1, Paso 2) sin traducir nada: su salida es la salida de zip.js
// tal cual. Además hay una fuente en memoria, para los tests (y para
// cualquier llamador que ya tenga los XML leídos): su `leer` recibe la
// lista y la devuelve con la misma forma.
//
// NO se implementan PDF, CSV ni .xlsx en este paso, y no se busca ningún
// dato en la web ni en finanzas en vivo: en Pagos los datos son solo los
// documentos del contribuyente. Un fallo total del ZIP (no es ZIP, ZIP
// vacío, ZIP demasiado grande) se propaga como `PagosZipError`, igual
// que al llamar a `extractXmlEntries` directamente: solo los fallos por
// entrada viven en `errors`.
//
// Este archivo es la frontera de entrada del módulo, no lógica pura de
// `core/`: delega la lectura en `core/zip.js` y no toca el DOM, la red,
// `sessionStorage` ni Supabase.

import { extractXmlEntries } from "../../core/zip.js";

export class PagosFuenteError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PagosFuenteError";
    this.code = code;
  }
}

// ¿Cumple este objeto la interfaz de fuente? Comprobación estructural:
// `tipo` (texto no vacío) y `leer` (función). No se comprueba el `tipo`
// contra una lista cerrada: una fuente futura trae su propio `tipo`.
export function esFuentePagos(fuente) {
  return (
    !!fuente &&
    (typeof fuente === "object" || typeof fuente === "function") &&
    typeof fuente.tipo === "string" &&
    fuente.tipo.length > 0 &&
    typeof fuente.leer === "function"
  );
}

// Valida que una fuente cumpla la interfaz; si no, lanza
// `PagosFuenteError` con código `FUENTE_INVALIDA` y un mensaje que dice
// qué le falta. Devuelve `true` cuando la fuente es válida.
export function validarFuente(fuente) {
  if (
    !fuente ||
    (typeof fuente !== "object" && typeof fuente !== "function")
  ) {
    throw new PagosFuenteError(
      "FUENTE_INVALIDA",
      "La fuente debe ser un objeto con `tipo` y `leer`.",
    );
  }
  if (typeof fuente.tipo !== "string" || fuente.tipo.length === 0) {
    throw new PagosFuenteError(
      "FUENTE_INVALIDA",
      "La fuente debe tener un `tipo` (texto no vacío) que la identifique.",
    );
  }
  if (typeof fuente.leer !== "function") {
    throw new PagosFuenteError(
      "FUENTE_INVALIDA",
      `La fuente "${fuente.tipo}" no tiene una función \`leer\`.`,
    );
  }
  return true;
}

// Punto único de entrada al motor para cualquier fuente: valida la
// fuente, la lee y valida la forma de su salida. Los errores que lanza
// la propia fuente se propagan tal cual (un ZIP corrupto sigue siendo
// `PagosZipError`, no se envuelve en otro error).
export async function leerFuente(fuente, entrada, opciones = {}) {
  validarFuente(fuente);
  const salida = await fuente.leer(entrada, opciones);
  return validarSalidaFuente(salida, fuente.tipo);
}

// La salida de una fuente debe ser `{ files, errors }`: `files`, una
// lista de `{ name, text }` (textos); `errors`, una lista de
// `{ name, code, message }` (textos). Cualquier otra forma es
// `SALIDA_INVALIDA` con el defecto nombrado: una fuente que entregue su
// propia estructura es exactamente el error que este paso evita, así
// que no se acepta en silencio. Devuelve una envoltura nueva con
// exactamente esas dos claves.
function validarSalidaFuente(salida, tipo) {
  const quien = `La fuente "${tipo}"`;
  if (!salida || typeof salida !== "object" || Array.isArray(salida)) {
    throw new PagosFuenteError(
      "SALIDA_INVALIDA",
      `${quien} debe devolver un objeto { files, errors }.`,
    );
  }
  if (!Array.isArray(salida.files)) {
    throw new PagosFuenteError(
      "SALIDA_INVALIDA",
      `${quien} debe devolver \`files\` como una lista.`,
    );
  }
  for (let i = 0; i < salida.files.length; i += 1) {
    const archivo = salida.files[i];
    if (
      !archivo ||
      typeof archivo !== "object" ||
      typeof archivo.name !== "string" ||
      typeof archivo.text !== "string"
    ) {
      throw new PagosFuenteError(
        "SALIDA_INVALIDA",
        `${quien} devolvió un archivo en la posición ${i} sin \`name\` y \`text\` como texto.`,
      );
    }
  }
  if (!Array.isArray(salida.errors)) {
    throw new PagosFuenteError(
      "SALIDA_INVALIDA",
      `${quien} debe devolver \`errors\` como una lista.`,
    );
  }
  for (let i = 0; i < salida.errors.length; i += 1) {
    const error = salida.errors[i];
    if (
      !error ||
      typeof error !== "object" ||
      typeof error.name !== "string" ||
      typeof error.code !== "string" ||
      typeof error.message !== "string"
    ) {
      throw new PagosFuenteError(
        "SALIDA_INVALIDA",
        `${quien} devolvió un error en la posición ${i} sin \`name\`, \`code\` y \`message\` como texto.`,
      );
    }
  }
  return { files: salida.files, errors: salida.errors };
}

// Fuente ZIP: delega en `extractXmlEntries` (Fase 1, Paso 2) y devuelve
// su salida tal cual, sin traducir nada. `leer` recibe el archivo ZIP
// (Uint8Array, ArrayBuffer o Blob/File) y las mismas opciones de
// `extractXmlEntries` (`{ maxBytes, maxFileBytes }`).
export function crearFuenteZip() {
  return Object.freeze({
    tipo: "zip",
    async leer(entrada, opciones = {}) {
      return extractXmlEntries(entrada, opciones);
    },
  });
}

// Fuente en memoria, para los tests (y para cualquier llamador que ya
// tenga los XML leídos): su `leer` recibe la lista de archivos
// `[{ name, text }]` y la devuelve con la misma forma que la fuente
// ZIP (`{ files, errors: [] }`), copiando cada entrada para que mutar
// la salida no toque la lista de entrada. Un mal uso del llamador es
// `TypeError`, como en `parsePagosLote` y `zip.js`: la entrada debe ser
// una lista y cada entrada debe tener `name` y `text` como texto.
export function crearFuenteMemoria() {
  return Object.freeze({
    tipo: "memoria",
    async leer(archivos) {
      if (!Array.isArray(archivos)) {
        throw new TypeError(
          "La fuente en memoria espera una lista de archivos [{ name, text }].",
        );
      }
      const files = archivos.map((archivo, i) => {
        if (
          !archivo ||
          typeof archivo !== "object" ||
          typeof archivo.name !== "string" ||
          typeof archivo.text !== "string"
        ) {
          throw new TypeError(
            `La entrada ${i} de la fuente en memoria debe tener \`name\` y \`text\` como texto.`,
          );
        }
        return { name: archivo.name, text: archivo.text };
      });
      return { files, errors: [] };
    },
  });
}
