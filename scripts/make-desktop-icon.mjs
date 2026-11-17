// ContaIA Escritorio · Bloque 61: genera electron/icon.ico a partir del
// logo PNG (public/brand/contaia-logo-192.png) y copia ese PNG como
// electron/icon.png para Linux.
//
// Un .ico puede llevar un PNG dentro (formato válido desde Windows
// Vista): cabecera ICO + una entrada que apunta a los bytes del PNG.
// Sin ImageMagick ni dependencias: solo Node.
//
// Uso: node scripts/make-desktop-icon.mjs
// Salida: electron/icon.ico (192x192) y electron/icon.png.

import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public", "brand", "contaia-logo-192.png");
const icoTarget = path.join(root, "electron", "icon.ico");
const pngTarget = path.join(root, "electron", "icon.png");

const png = readFileSync(source);
// La cabecera PNG trae el tamaño en los bytes 16-23 (ancho y alto,
// big-endian, en el chunk IHDR).
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
if (width !== height || width === 0 || width > 255) {
  throw new Error(`El logo debe ser cuadrado y de 1-255 px por lado (es ${width}x${height})`);
}

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reservado
header.writeUInt16LE(1, 2); // tipo: icono
header.writeUInt16LE(1, 4); // una imagen
const entry = Buffer.alloc(16);
entry.writeUInt8(width, 0);
entry.writeUInt8(height, 1);
entry.writeUInt8(0, 2); // paleta
entry.writeUInt8(0, 3); // reservado
entry.writeUInt16LE(1, 4); // planos
entry.writeUInt16LE(32, 6); // bits por píxel
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(header.length + entry.length, 12); // offset de la imagen

writeFileSync(icoTarget, Buffer.concat([header, entry, png]));
copyFileSync(source, pngTarget);
console.log(`Icono de escritorio: ${path.relative(root, icoTarget)} y ${path.relative(root, pngTarget)} (${width}x${height})`);
