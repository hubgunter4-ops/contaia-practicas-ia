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
// está abierto.
//
// Función 1, Paso 2 — Registro de fuentes por parámetro: qué fuentes
// están admitidas en una sesión lo decide la configuración efectiva
// (`entradasAdmitidas`, de core/defaults.js, resuelta por
// core/resolve-config.js), no este archivo ni una lista cerrada aquí.
// `leerFuente` acepta la configuración efectiva en
// `opciones.config`: si el `tipo` de la fuente no está en
// `entradasAdmitidas`, la fuente no se lee y la salida es
// `{ files: [], errors }` con un error por archivo de entrada
// (código `ENTRADA_NO_ADMITIDA`, con el nombre del archivo, el tipo
// rechazado y la lista admitida). Es un rechazo por archivo, no un
// fallo general: no se lanza ninguna excepción y el resto de la carga
// (otras fuentes, otras llamadas) no se ve afectado. Sin `config` en
// las opciones no hay puerta: el comportamiento es el del Paso 1.
// Una `config` que no trae `entradasAdmitidas` como lista es
// `CONFIG_INVALIDA`: una configuración a medias nunca se interpreta
// en silencio. Por defecto solo ZIP está activa: no se habilita
// ninguna fuente nueva en este paso.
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

// ¿Está admitido este tipo de entrada en la configuración efectiva?
// `tipo` es el `tipo` de la fuente ("zip", "csv", ...); `config` es
// la configuración efectiva tal como la devuelve `resolvePagosConfig`
// (la Fase 3 la pasa con `sistema: PAGOS_DEFAULTS`, así que la clave
// siempre está). Devuelve `false` cuando el tipo no es un texto no
// vacío o no está en la lista. Lanza `PagosFuenteError` con código
// `CONFIG_INVALIDA` cuando la configuración no trae
// `entradasAdmitidas` como lista: una configuración a medias no se
// interpreta en silencio (ni como "todo admitido" ni como "nada
// admitido").
export function esEntradaAdmitida(tipo, config) {
  if (typeof tipo !== "string" || tipo.length === 0) return false;
  if (
    !config ||
    typeof config !== "object" ||
    !Array.isArray(config.entradasAdmitidas)
  ) {
    throw new PagosFuenteError(
      "CONFIG_INVALIDA",
      `La configuración efectiva debe traer \`entradasAdmitidas\` como ` +
        `una lista de tipos admitidos para decidir si la fuente "${tipo}" ` +
        `está admitida; sin esa lista el motor no lee ninguna fuente.`,
    );
  }
  return config.entradasAdmitidas.includes(tipo);
}

// Nombres de los archivos de entrada para un rechazo por archivo: la
// lista de entrada (cada elemento con su `name`, o `entrada ${i}` si
// no lo trae), un solo archivo con `name` (Blob/File), o el tipo de
// la fuente cuando la entrada no tiene nombre (un ZIP como bytes).
// Solo nombra, no lee nada.
function nombresDeEntrada(entrada, tipo) {
  if (Array.isArray(entrada)) {
    return entrada.map((archivo, i) =>
      typeof archivo?.name === "string" ? archivo.name : `entrada ${i}`,
    );
  }
  if (entrada && typeof entrada.name === "string") return [entrada.name];
  return [tipo];
}

// Punto único de entrada al motor para cualquier fuente: valida la
// fuente, comprueba el registro (si hay configuración efectiva) y la
// lee, y valida la forma de su salida. Los errores que lanza la
// propia fuente se propagan tal cual (un ZIP corrupto sigue siendo
// `PagosZipError`, no se envuelve en otro error).
//
// Registro (Función 1, Paso 2): con `opciones.config` (la
// configuración efectiva de la sesión), una fuente cuyo `tipo` no
// está en `entradasAdmitidas` no se lee: la salida es `{ files: [],
// errors }` con un error `ENTRADA_NO_ADMITIDA` por archivo de
// entrada, que nombra el archivo, el tipo rechazado y la lista
// admitida. No se lanza ninguna excepción: el rechazo es por archivo
// y el resto de la carga no se ve afectado. Sin `config` no hay
// puerta (comportamiento del Paso 1). `config` la consume la puerta;
// el resto de `opciones` pasa a la fuente tal cual.
export async function leerFuente(fuente, entrada, opciones = {}) {
  validarFuente(fuente);
  const config = opciones?.config;
  if (config !== null && config !== undefined) {
    if (!esEntradaAdmitida(fuente.tipo, config)) {
      const admitidas = config.entradasAdmitidas.join(", ") || "ninguna";
      const rechazo = {
        files: [],
        errors: nombresDeEntrada(entrada, fuente.tipo).map((name) => ({
          name,
          code: "ENTRADA_NO_ADMITIDA",
          message:
            `La fuente "${fuente.tipo}" no está admitida en la ` +
            `configuración efectiva (entradas admitidas: ${admitidas}): ` +
            `el archivo "${name}" no se leyó.`,
        })),
      };
      return validarSalidaFuente(rechazo, fuente.tipo);
    }
  }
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
