// Fase 1, Paso 1 — Leer el ZIP y listar su contenido.
//
// Los ZIP de prueba se construyen aquí mismo, byte a byte (cabecera
// local + directorio central + EOCD), sin fixtures externos y sin leer
// ningún archivo del disco. Ninguna cifra de la fixture del video
// aparece aquí: solo tamaños de los contenidos construidos en el test.

import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import {
  PAGOS_ZIP_MAX_BYTES,
  PagosZipError,
  listZipEntries,
} from "../src/tablas-hibrido/pagos/core/zip.js";

const encoder = new TextEncoder();

// CRC-32 (polinomio IEEE) para las cabeceras del ZIP de prueba.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  return [value & 0xff, (value >> 8) & 0xff];
}

function u32(value) {
  return [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
}

// Construye un ZIP mínimo en memoria.
// entries: [{ name, content: string | Uint8Array, method?: 0 | 8 }]
// method 0 = almacenado, 8 = deflate (comprimido con zlib).
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const raw = typeof entry.content === "string" ? encoder.encode(entry.content) : entry.content;
    const method = entry.method ?? 0;
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    localParts.push(
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(method),
      ...u16(0), ...u16(0), ...u32(crc), ...u32(data.length), ...u32(raw.length),
      ...u16(name.length), ...u16(0), ...name, ...data,
    );
    centralParts.push(
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(method),
      ...u16(0), ...u16(0), ...u32(crc), ...u32(data.length), ...u32(raw.length),
      ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset), ...name,
    );
    offset += 30 + name.length + data.length;
  }
  const cdStart = offset;
  const cdSize = centralParts.length;
  return new Uint8Array([
    ...localParts,
    ...centralParts,
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length),
    ...u32(cdSize), ...u32(cdStart), ...u16(0),
  ]);
}

// ZIP válido con cero entradas: solo el registro EOCD.
function buildEmptyZip() {
  return new Uint8Array([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
    ...u32(0), ...u32(0), ...u16(0),
  ]);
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

test("pagos zip: lista las entradas de un ZIP válido con nombre y tamaño", async () => {
  const zip = buildZip([
    { name: "a.xml", content: "<x/>" },
    { name: "carpeta/b.xml", content: "hola" },
  ]);
  assert.deepEqual(await listZipEntries(zip), [
    { name: "a.xml", size: 4 },
    { name: "carpeta/b.xml", size: 4 },
  ]);
});

test("pagos zip: lista una entrada comprimida con su tamaño sin comprimir, sin descomprimirla", async () => {
  const content = "a".repeat(1000);
  const zip = buildZip([{ name: "grande.xml", content, method: 8 }]);
  assert.deepEqual(await listZipEntries(zip), [{ name: "grande.xml", size: 1000 }]);
});

test("pagos zip: acepta ArrayBuffer y Blob/File como entrada", async () => {
  const zip = buildZip([{ name: "a.xml", content: "<x/>" }]);
  assert.deepEqual(await listZipEntries(zip.buffer), [{ name: "a.xml", size: 4 }]);
  assert.deepEqual(await listZipEntries(new Blob([zip])), [{ name: "a.xml", size: 4 }]);
});

test("pagos zip: rechaza un archivo de texto renombrado a .zip con NOT_A_ZIP", async () => {
  const notAZip = encoder.encode("esto no es un zip, solo texto plano");
  await assertZipError(listZipEntries(notAZip), "NOT_A_ZIP");
});

test("pagos zip: rechaza una entrada vacía (0 bytes) con NOT_A_ZIP", async () => {
  await assertZipError(listZipEntries(new Uint8Array(0)), "NOT_A_ZIP");
});

test("pagos zip: rechaza un ZIP vacío con EMPTY_ZIP", async () => {
  await assertZipError(listZipEntries(buildEmptyZip()), "EMPTY_ZIP");
});

test("pagos zip: rechaza un ZIP que supera el tamaño máximo con ZIP_TOO_LARGE", async () => {
  const zip = buildZip([{ name: "a.xml", content: "<x/>" }]);
  await assertZipError(listZipEntries(zip, { maxBytes: 10 }), "ZIP_TOO_LARGE");
  // El límite por defecto es el valor inicial del spec: 25 MB.
  assert.equal(PAGOS_ZIP_MAX_BYTES, 25 * 1024 * 1024);
});
