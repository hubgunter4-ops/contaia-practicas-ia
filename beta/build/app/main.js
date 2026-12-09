// ContaIA · Proceso principal de Electron (beta de escritorio).
//
// Abre una ventana que carga el dist/ local producido por
// `npm run build:vercel` (scripts/build-site.js -> dist/index.html).
// Sin URL externa por defecto: el .exe nunca abre contaia.site en vivo,
// así que no parece funcionar offline cuando no lo hace.
//
// Nota para la Fase 1: dist/index.html referencia assets con rutas
// absolutas (/src/..., /vendor/...), que bajo file:// no resuelven.
// Antes de empaquetar el instalador real hay que servir dist/ con un
// protocolo de archivo propio o reescribir esas rutas; esta Fase 0
// solo ancla el proceso principal y la carga local.
const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// beta/build/app/main.js -> ../../.. = raíz del repo.
const DIST_DIR = path.resolve(__dirname, '..', '..', '..', 'dist');
const INDEX_PATH = path.join(DIST_DIR, 'index.html');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'ContaIA',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (!fs.existsSync(INDEX_PATH)) {
    dialog.showErrorBox(
      'ContaIA — dist/ no encontrado',
      `No se encontró ${INDEX_PATH}.\nGenera el sitio primero con "npm run build:vercel".`
    );
    app.quit();
    return;
  }

  win.loadFile(INDEX_PATH);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});
