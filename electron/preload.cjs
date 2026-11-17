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

const info = ipcRenderer.sendSync("contaia:desktop-info");
contextBridge.exposeInMainWorld("CONTAIA_DESKTOP", {
  isDesktop: true,
  version: typeof info?.version === "string" ? info.version : "",
  apiBase: typeof info?.apiBase === "string" ? info.apiBase : "",
});
