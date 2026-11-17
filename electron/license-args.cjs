// ContaIA Escritorio · Bloque 63: validación de los argumentos de
// licencia, compartida por el preload (primera capa) y el proceso
// principal (segunda capa, en main.js).
//
// Mismo criterio en las dos capas: correo y llave deben ser strings
// no vacíos dentro de los límites del proceso principal (correo ≤254,
// llave ≤64). Es .cjs a propósito: el preload es CommonJS y lo carga
// con require(); main.js (ESM) lo importa por su exportación nombrada.

function isValidLicenseArgs(email, key) {
  return (
    typeof email === "string" &&
    typeof key === "string" &&
    email.length > 0 &&
    email.length <= 254 &&
    key.length > 0 &&
    key.length <= 64
  );
}

module.exports = { isValidLicenseArgs };
