// ContaIA Escritorio · Bloque 61: puente entre la ventana y el proceso
// principal.
//
// contextIsolation está activo, nodeIntegration apagado y el renderer
// corre en sandbox: la página no ve Node. El único dato que se expone
// es la información de la app de escritorio (versión y origen de la
// API), que el proceso principal devuelve por IPC síncrono. No se
// expone ninguna función de sistema de archivos, shell ni red: el
// renderer solo carga el sitio local y llama a la API por el proxy del
// proceso principal.
//
// Es .cjs a propósito: el preload de un renderer en sandbox es el
// patrón probado con CommonJS (require("electron") está permitido en
// el preload aunque el resto de Node no lo esté).

const { contextBridge, ipcRenderer } = require("electron");
// Bloque 63: validación de los argumentos en el preload (primera
// capa) antes de enviarlos al proceso principal; main.js re-valida
// (segunda capa). El validador va INCRUSTADO aquí, no con require():
// con sandbox: true el preload no puede hacer require() de un módulo
// local relativo (el intento con ./license-args.cjs falla en la app
// empaquetada con "module not found", aunque el archivo esté en el
// asar). El criterio es el mismo que electron/license-args.cjs (el
// que usa main.js) y el test del Bloque 63 fija la paridad entre
// ambos. No se expone ipcRenderer entero ni ningún canal de guardado
// de archivos: la app no tiene ni necesita `guardarArchivo`.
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

const info = ipcRenderer.sendSync("contaia:desktop-info");
contextBridge.exposeInMainWorld("CONTAIA_DESKTOP", {
  isDesktop: true,
  version: typeof info?.version === "string" ? info.version : "",
  apiBase: typeof info?.apiBase === "string" ? info.apiBase : "",
  // Beta: el proceso principal dice si esta compilación es beta
  // (bandera de tiempo de construcción, apagada por defecto).
  isBeta: info?.isBeta === true,
  // Bloque 62: puente de licencia. El renderer solo pide el estado y
  // la activación; la llave guardada y safeStorage quedan en el
  // proceso principal y nunca se exponen aquí.
  license: {
    getStatus: () => ipcRenderer.invoke("contaia:license-status"),
    activate: (email, key) => {
      if (!isValidLicenseArgs(email, key)) {
        return Promise.resolve({ ok: false, error: "Correo o llave no válidos." });
      }
      return ipcRenderer.invoke("contaia:license-activate", email, key);
    },
    deactivate: () => ipcRenderer.invoke("contaia:license-deactivate"),
  },
});
