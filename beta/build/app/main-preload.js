// ContaIA · Puente seguro de la ventana principal del .exe (Fase 2).
//
// Solo lectura de la sesión activa: la app web (dist/) pregunta qué
// sesión está activa para filtrar sus vistas (Fase 3). No expone
// Node, ni fs, ni SQLite al renderer web.

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('contaiaSesion', {
  getActiva: () => ipcRenderer.invoke('sesion:get-activa'),
  saveViewState: (data) => ipcRenderer.invoke('inicio:save-view-state', data),
  // Fase 3 (3.5): guarda la vista y reabre la pantalla de inicio.
  cambiarSesion: (vista) => ipcRenderer.invoke('sesion:cambiar', vista),
  // Fase 4: fuerza una subida de la cola y consulta cuántos
  // cambios locales quedan por respaldar. Nunca expone el token.
  sincronizar: () => ipcRenderer.invoke('sync:ahora'),
  estadoSync: () => ipcRenderer.invoke('sync:estado'),
});
