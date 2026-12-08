// ContaIA · Puente seguro de la pantalla de inicio (Fase 2).
//
// contextIsolation: true, nodeIntegration: false. La pantalla solo ve
// window.contaiaInicio; cada llamada va por ipcRenderer.invoke al
// proceso principal, que es el único que toca SQLite y el sistema de
// archivos. Nada de Node en el renderer.

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('contaiaInicio', {
  listContadores: () => ipcRenderer.invoke('inicio:list-contadores'),
  createContador: (data) => ipcRenderer.invoke('inicio:create-contador', data),
  verifyPin: (data) => ipcRenderer.invoke('inicio:verify-pin', data),
  listRfcs: (contadorId) => ipcRenderer.invoke('inicio:list-rfcs', contadorId),
  createRfc: (data) => ipcRenderer.invoke('inicio:create-rfc', data),
  listSesiones: (data) => ipcRenderer.invoke('inicio:list-sesiones', data),
  createSesion: (data) => ipcRenderer.invoke('inicio:create-sesion', data),
  getResume: () => ipcRenderer.invoke('inicio:get-resume'),
  enter: (data) => ipcRenderer.invoke('inicio:enter', data),
  saveViewState: (data) => ipcRenderer.invoke('inicio:save-view-state', data),
});
