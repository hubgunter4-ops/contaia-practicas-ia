// Fase 1, Paso 1 — Leer el ZIP y listar su contenido (sin descomprimir).
//
// Crea el módulo Pagos (src/tablas-hibrido/pagos/) con su primer archivo:
// core/zip.js. Solo lista las entradas del ZIP (nombre y tamaño sin
// comprimir) leyendo el directorio central; no descomprime ningún
// contenido, no filtra por extensión y no interpreta ningún XML: eso es
// el Paso 2 (extracción) y parser.js, respectivamente.
//
// Sin dependencias: el listado se hace con DataView sobre el directorio
// central del ZIP. JSZip (dependencia ya declarada del repo) no expone
// el tamaño de una entrada sin descomprimirla — solo vive en su campo
// privado `_data.uncompressedSize` — así que usarlo aquí obligaría a
// apoyarse en un interno o a descomprimir, justo lo que este paso
// prohíbe. La extracción del Paso 2 sí usará JSZip, como pide el spec
// (§7 paso 2).
//
// Errores con código propio (cada uno distinto, nunca una excepción sin
// capturar del lector):
//   NOT_A_ZIP    — el archivo no es un ZIP válido (sin registro EOCD,
//                  directorio central truncado o corrupto, multidisco).
//   EMPTY_ZIP    — ZIP válido pero sin ninguna entrada.
//   ZIP_TOO_LARGE — el archivo supera el tamaño máximo admitido.
//
// El límite de tamaño es el valor inicial del spec (§7 paso 1, 25 MB;
// decisión abierta 1 del spec: a confirmar con lotes reales de Manuel).
// Vive aquí como constante exportada hasta que la Sección 0 Paso 4
// cree defaults.js; en ese momento se mueve allí y zip.js lo recibe
// por parámetro, sin cambiar su API.

export const PAGOS_ZIP_MAX_BYTES = 25 * 1024 * 1024;

export class PagosZipError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PagosZipError";
    this.code = code;
  }
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const EOCD_RECORD_SIZE = 22;
const EOCD_MAX_COMMENT_SIZE = 0xffff;
const CENTRAL_HEADER_SIZE = 46;

/**
 * Lista las entradas de un ZIP sin descomprimir su contenido.
 *
 * @param {Uint8Array | ArrayBuffer | Blob} input el archivo ZIP.
 * @param {{ maxBytes?: number }} [options] maxBytes: tamaño máximo
 *   admitido en bytes (por defecto PAGOS_ZIP_MAX_BYTES).
 * @returns {Promise<Array<{ name: string, size: number }>>} una entrada
 *   por registro del directorio central, en el orden del ZIP. `size` es
 *   el tamaño sin comprimir declarado en el directorio central. Las
 *   carpetas (nombres terminados en `/`) se listan tal cual: filtrarlas
 *   es trabajo del Paso 2, no de este.
 * @throws {PagosZipError} NOT_A_ZIP, EMPTY_ZIP o ZIP_TOO_LARGE.
 * @throws {TypeError} si la entrada no es Uint8Array, ArrayBuffer ni Blob.
 */
export async function listZipEntries(input, options = {}) {
  const maxBytes = options.maxBytes ?? PAGOS_ZIP_MAX_BYTES;
  const bytes = await toBytes(input);

  if (bytes.length > maxBytes) {
    throw new PagosZipError(
      "ZIP_TOO_LARGE",
      `El ZIP pesa ${bytes.length} bytes y supera el máximo de ${maxBytes} bytes.`,
    );
  }

  const eocd = findEndOfCentralDirectory(bytes);
  if (!eocd) {
    throw new PagosZipError(
      "NOT_A_ZIP",
      "El archivo no es un ZIP válido: no se encontró el registro de fin de directorio central.",
    );
  }
  if (eocd.diskNumber !== 0 || eocd.cdStartDisk !== 0) {
    throw new PagosZipError(
      "NOT_A_ZIP",
      "ZIP multidisco no admitido: el ZIP debe ser de un solo archivo.",
    );
  }
  if (eocd.totalEntries === 0) {
    throw new PagosZipError("EMPTY_ZIP", "El ZIP está vacío: no contiene ninguna entrada.");
  }

  return parseCentralDirectory(bytes, eocd);
}

async function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (input && typeof input.arrayBuffer === "function") {
    return new Uint8Array(await input.arrayBuffer());
  }
  throw new TypeError(
    "listZipEntries espera un Uint8Array, un ArrayBuffer o un Blob/File.",
  );
}

// Busca el registro EOCD (End Of Central Directory) desde el final del
// archivo. El comentario del EOCD puede tener hasta 64 KiB, así que el
// registro puede no estar en los últimos 22 bytes exactos.
function findEndOfCentralDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scanStart = Math.max(0, bytes.length - (EOCD_RECORD_SIZE + EOCD_MAX_COMMENT_SIZE));
  for (let offset = bytes.length - EOCD_RECORD_SIZE; offset >= scanStart; offset -= 1) {
    if (view.getUint32(offset, true) !== EOCD_SIGNATURE) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + EOCD_RECORD_SIZE + commentLength !== bytes.length) continue;
    return {
      diskNumber: view.getUint16(offset + 4, true),
      cdStartDisk: view.getUint16(offset + 6, true),
      totalEntries: view.getUint16(offset + 10, true),
      cdSize: view.getUint32(offset + 12, true),
      cdOffset: view.getUint32(offset + 16, true),
    };
  }
  return null;
}

function parseCentralDirectory(bytes, eocd) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8");
  const entries = [];
  let offset = eocd.cdOffset;
  const cdEnd = eocd.cdOffset + eocd.cdSize;

  for (let i = 0; i < eocd.totalEntries; i += 1) {
    if (offset + CENTRAL_HEADER_SIZE > bytes.length || offset + CENTRAL_HEADER_SIZE > cdEnd) {
      throw new PagosZipError(
        "NOT_A_ZIP",
        "El ZIP está truncado: el directorio central termina antes de lo declarado.",
      );
    }
    if (view.getUint32(offset, true) !== CENTRAL_HEADER_SIGNATURE) {
      throw new PagosZipError(
        "NOT_A_ZIP",
        "El ZIP está corrupto: el directorio central no tiene la firma esperada.",
      );
    }
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const nameStart = offset + CENTRAL_HEADER_SIZE;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.length) {
      throw new PagosZipError(
        "NOT_A_ZIP",
        "El ZIP está truncado: un nombre de entrada sale del archivo.",
      );
    }
    entries.push({ name: decoder.decode(bytes.subarray(nameStart, nameEnd)), size });
    offset = nameEnd + extraLength + commentLength;
  }
  return entries;
}
