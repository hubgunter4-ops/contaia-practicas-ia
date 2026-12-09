// ContaIA · Proceso principal de Electron (beta de escritorio).
//
// Abre una ventana que carga el dist/ local producido por
// `npm run build:vercel` (scripts/build-site.js -> dist/index.html).
// Sin URL externa por defecto: el .exe nunca abre contaia.site en vivo,
// así que no parece funcionar offline cuando no lo hace.
//
// ESM: el package.json del repo tiene "type": "module" y Electron 28+
// carga el proceso principal con el cargador ESM de Node, así que este
// archivo usa import (no require): la versión de la Fase 0 usaba
// require('electron') y se rompía al arrancar con "require is not
// defined in ES module scope". Corregido en la Fase 1.
//
// Fase 1 — el dist/ se sirve con un protocolo propio (contaia://):
// dist/index.html referencia assets con rutas absolutas (/src/...,
// /vendor/...), que bajo file:// no resuelven (hallazgo de la Fase 0).
// Con el protocolo, /src/main.js resuelve a contaia://app/src/main.js
// y el manejador lo sirve desde dist/src/main.js. Requiere Electron 25+
// (protocol.handle).
//
// La carpeta de datos (Fase 1, pasos 1.3–1.4) la resuelve
// beta/build/app/data-path.js: lee el puntero config.json que escribió
// el instalador Inno Setup y, si no existe, usa %APPDATA%\ContaIA\.
// El .exe crea la carpeta si falta y nunca borra datos existentes.
import { app, BrowserWindow, dialog, protocol } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveDataPath, ensureDataPath } from './data-path.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// beta/build/app/main.js -> ../../.. = raíz del repo.
const DIST_DIR = path.resolve(__dirname, '..', '..', '..', 'dist');
const INDEX_PATH = path.join(DIST_DIR, 'index.html');

const CONTAIA_SCHEME = 'contaia';

protocol.registerSchemesAsPrivileged([
  {
    scheme: CONTAIA_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf',
};

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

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

  win.loadURL(`${CONTAIA_SCHEME}://app/index.html`);
}

app.whenReady().then(() => {
  // Servir dist/ con el protocolo contaia:// para que las rutas absolutas
  // de los assets (/src/..., /vendor/...) resuelvan dentro de la app.
  protocol.handle(CONTAIA_SCHEME, async (request) => {
    const url = new URL(request.url);
    let relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (relative === '') relative = 'index.html';
    const filePath = path.normalize(path.join(DIST_DIR, relative));
    if (!filePath.startsWith(DIST_DIR)) {
      return new Response('Not found', { status: 403 });
    }
    try {
      const data = await fs.promises.readFile(filePath);
      return new Response(data, { headers: { 'content-type': mimeFor(filePath) } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  // Carpeta de datos de la Fase 1: la elegida en el instalador (puntero
  // config.json) o la carpeta por defecto. Se crea si falta; los datos
  // existentes nunca se tocan.
  const { dataPath, source } = resolveDataPath({
    appDataDir: app.getPath('appData'),
    userDataDir: app.getPath('userData'),
  });
  ensureDataPath(dataPath);
  // eslint-disable-next-line no-console
  console.log(`ContaIA — carpeta de datos (${source}): ${dataPath}`);

  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
