// Lee un archivo de texto normalizando los saltos de línea a LF.
//
// En Windows el checkout convierte LF en CRLF y los regex con \n
// literales fallarían al comparar contra el contenido del archivo.
// Normalizar aquí hace los tests independientes del sistema de
// finales de línea del checkout (véase .gitattributes, que además
// fuerza LF en el checkout).
import { readFileSync } from "node:fs";

export function readText(target) {
  return readFileSync(target, "utf8").replace(/\r\n/g, "\n");
}
