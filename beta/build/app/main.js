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
//
// Fase 2 — capa de inicio + SQLite local:
// Al abrir, el .exe NO va directo al tablero: primero muestra la
// pantalla de inicio (beta/build/app/start.html, servida como
// contaia://inicio/start.html) con Contador -> RFC -> Sesión. Solo
// cuando se entra a una sesión se abre la ventana principal con el
// tablero; sin sesión activa no se muestra ningún número, ni ceros.
// La sesión activa vive en el catálogo SQLite y la base por RFC se
// crea al primer uso con las migraciones embebidas (local-db.js).
// El driver SQLite de producción es better-sqlite3 (sqlite-driver.js);
// si no está instalado, el .exe lo dice y no arranca a medias.
import { app, BrowserWindow, dialog, ipcMain, protocol } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveDataPath, ensureDataPath } from './data-path.js';
import {
  normalizeRfc,
  isValidRfc,
  isValidNombre,
  isValidPin,
  hashPin,
  verifyPin,
  canCreateContador,
  canCreateRfc,
  isSessionNameTaken,
  catalogDbPath,
  rfcDbPath,
  resolveResume,
} from './start-state.js';
import { openCatalog, openRfcDb } from './local-db.js';
import { openBetterSqliteDb } from './sqlite-driver.js';
import { createDailyBackup, pruneBackups } from './backup.js';
import { syncOnce, syncEstado, SYNC_API_BASE_DEFAULT, INTERVALO_SYNC_MS } from './sync-client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// beta/build/app/main.js -> ../../.. = raíz del repo.
const DIST_DIR = path.resolve(__dirname, '..', '..', '..', 'dist');
const INDEX_PATH = path.join(DIST_DIR, 'index.html');
// La pantalla de inicio vive junto al proceso principal.
const START_DIR = __dirname;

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

// Estado de la sesión activa en este arranque (nunca se persiste
// fuera del catálogo SQLite). Sin esto, no hay tablero.
let dataPath = null;
let catalog = null;
let activeSession = null;
let entered = false;
// Ventana de inicio vigente (Fase 3): cambia al reabrirla con
// `sesion:cambiar`; el handler de `inicio:enter` la usa por referencia.
let currentStartWindow = null;
// Temporizador de la subida en segundo plano (Fase 4): solo vive
// mientras hay sesión activa; sin sesión no hay nada que subir.
let syncTimer = null;
const rfcStores = new Map();

function rfcStoreKey(contadorId, rfc) {
  return `${contadorId}/${rfc}`;
}

async function getRfcStore(contadorId, rfc) {
  const key = rfcStoreKey(contadorId, rfc);
  if (!rfcStores.has(key)) {
    const dbPath = rfcDbPath(dataPath, contadorId, rfc);
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = await openBetterSqliteDb(dbPath);
    rfcStores.set(key, openRfcDb(db));
  }
  return rfcStores.get(key);
}

function fail(message) {
  throw new Error(message);
}

// Fase 4 — subida en segundo plano de la cola de la sesión activa.
// El token es el del contador, guardado en el catálogo al
// vincularlo; sin token, syncOnce no hace ninguna petición y la
// cola espera. Sin internet pasa lo mismo: la cola espera intacta
// y el .exe sigue trabajando igual. Los fallos de sync nunca
// tumban la app: se tragan aquí y quedan en la cola.
async function ejecutarSyncAhora() {
  if (!activeSession || !catalog) return { estado: 'sin-sesion', subidos: 0, duplicados: 0, pendientes: 0, sinRuta: 0, errores: [] };
  const store = await getRfcStore(activeSession.contadorId, activeSession.rfc);
  return syncOnce({
    store,
    sesion: activeSession,
    apiBase: SYNC_API_BASE_DEFAULT,
    getToken: () => catalog.getSyncToken(activeSession.contadorId),
  });
}

function iniciarSyncPeriodico() {
  detenerSyncPeriodico();
  // Un intento al entrar y luego cada 5 minutos, siempre en
  // segundo plano y sin bloquear la ventana.
  ejecutarSyncAhora().catch(() => {});
  syncTimer = setInterval(() => {
    ejecutarSyncAhora().catch(() => {});
  }, INTERVALO_SYNC_MS);
}

function detenerSyncPeriodico() {
  if (syncTimer !== null) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}

function createStartWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    title: 'ContaIA — Inicio',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(START_DIR, 'start-preload.js'),
    },
  });
  win.loadURL(`${CONTAIA_SCHEME}://inicio/start.html`);
  win.on('closed', () => {
    // Sin entrar a una sesión no hay tablero: cerrar el inicio
    // cierra el programa (puerta de la Fase 2).
    if (!entered) app.quit();
  });
  return win;
}

function createMainWindow(startWindow) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'ContaIA',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(START_DIR, 'main-preload.js'),
    },
  });

  if (!fs.existsSync(INDEX_PATH)) {
    dialog.showErrorBox(
      'ContaIA — dist/ no encontrado',
      `No se encontró ${INDEX_PATH}.\nGenera el sitio primero con "npm run build:vercel".`
    );
    app.quit();
    return null;
  }

  win.loadURL(`${CONTAIA_SCHEME}://app/index.html`);
  if (startWindow && !startWindow.isDestroyed()) startWindow.close();
  return win;
}

function registerStartIpc(startWindow) {
  ipcMain.handle('inicio:list-contadores', () => catalog.listContadores());

  ipcMain.handle('inicio:create-contador', (_event, data) => {
    const nombre = typeof data?.nombre === 'string' ? data.nombre.trim() : '';
    if (!isValidNombre(nombre)) fail('El nombre del contador no puede estar vacío.');
    if (!isValidPin(data?.pin ?? null)) fail('El PIN debe ser de 4 dígitos o quedar vacío.');
    const check = canCreateContador(catalog.listContadores().length);
    if (!check.ok) fail(check.message);
    return catalog.createContador({
      nombre,
      pinHash: data?.pin ? hashPin(data.pin) : null,
    });
  });

  ipcMain.handle('inicio:verify-pin', (_event, data) => {
    const contador = catalog.getContador(data?.contadorId);
    if (!contador) fail('Contador no encontrado.');
    if (!contador.pin_hash) return true;
    return verifyPin(data?.pin ?? '', contador.pin_hash);
  });

  ipcMain.handle('inicio:list-rfcs', (_event, contadorId) => catalog.listRfcs(contadorId));

  ipcMain.handle('inicio:create-rfc', async (_event, data) => {
    const rfc = normalizeRfc(data?.rfc);
    if (!isValidRfc(rfc)) fail('RFC no válido: 12 o 13 caracteres con el patrón SAT.');
    const razonSocial = typeof data?.razonSocial === 'string' ? data.razonSocial.trim() : '';
    if (!isValidNombre(razonSocial)) fail('La razón social no puede estar vacía.');
    const existing = catalog.listRfcs(data?.contadorId);
    if (existing.some((row) => row.rfc === rfc)) fail('Ese RFC ya existe para este contador.');
    const check = canCreateRfc(existing.length);
    if (!check.ok) fail(check.message);
    const row = catalog.createRfc(data.contadorId, { rfc, razonSocial });
    // La base por RFC se crea al primer uso, con sus migraciones.
    await getRfcStore(data.contadorId, rfc);
    return row;
  });

  ipcMain.handle('inicio:list-sesiones', async (_event, data) => {
    const store = await getRfcStore(data?.contadorId, normalizeRfc(data?.rfc));
    return store.listSesiones(data.contadorId, normalizeRfc(data.rfc));
  });

  ipcMain.handle('inicio:create-sesion', async (_event, data) => {
    const nombre = typeof data?.nombre === 'string' ? data.nombre.trim() : '';
    const periodo = typeof data?.periodo === 'string' ? data.periodo.trim() : '';
    if (!isValidNombre(nombre)) fail('El nombre de la sesión no puede estar vacío.');
    if (periodo === '') fail('El periodo no puede estar vacío.');
    const store = await getRfcStore(data.contadorId, normalizeRfc(data.rfc));
    const sesiones = store.listSesiones(data.contadorId, normalizeRfc(data.rfc));
    if (isSessionNameTaken(sesiones, nombre)) {
      fail('Ya existe una sesión con ese nombre para este RFC.');
    }
    return store.createSesion({
      usuarioRef: data.contadorId,
      rfc: normalizeRfc(data.rfc),
      nombre,
      periodo,
    });
  });

  ipcMain.handle('inicio:get-resume', async () => {
    const contadores = catalog.listContadores();
    for (const contador of contadores) {
      const sesionActiva = catalog.getActiveSession(contador.id);
      if (!sesionActiva) continue;
      const dbPath = rfcDbPath(dataPath, contador.id, sesionActiva.rfc);
      if (!fs.existsSync(dbPath)) continue;
      const store = await getRfcStore(contador.id, sesionActiva.rfc);
      const sesiones = store.listSesiones(contador.id, sesionActiva.rfc);
      const resume = resolveResume({
        contadores: [{ ...contador, rfcs: [{ rfc: sesionActiva.rfc, sesiones }] }],
        sesionActiva: { contador_id: contador.id, rfc: sesionActiva.rfc, sesion_id: sesionActiva.sesion_id },
      });
      if (resume) return resume;
    }
    return null;
  });

  ipcMain.handle('inicio:enter', async (_event, data) => {
    const store = await getRfcStore(data?.contadorId, normalizeRfc(data?.rfc));
    const sesion = store.getSesion(data?.sesionId);
    if (!sesion) fail('Sesión no encontrada.');
    catalog.setActiveSession({ contadorId: data.contadorId, rfc: normalizeRfc(data.rfc), sesionId: sesion.id });
    // Fase 3 (3.1): el breadcrumb del tablero necesita el nombre visible
    // del contador, no solo su id.
    const contador = catalog.getContador(data.contadorId);
    activeSession = {
      contadorId: data.contadorId,
      contadorNombre: contador?.nombre ?? null,
      rfc: normalizeRfc(data.rfc),
      sesionId: sesion.id,
      sesion,
    };
    // Respaldo diario de la base del RFC al entrar (paso 2.6).
    const rfcDir = path.dirname(rfcDbPath(dataPath, data.contadorId, normalizeRfc(data.rfc)));
    createDailyBackup(rfcDir);
    pruneBackups(rfcDir);
    entered = true;
    // Fase 4: al entrar, la empresa del RFC activo se asegura en
    // la base local y se encola para el respaldo (la ruta de
    // empresas exige que el RFC exista en el servidor antes que
    // la sesión). La subida arranca en segundo plano.
    const razonSocial = catalog.listRfcs(data.contadorId).find((row) => row.rfc === normalizeRfc(data.rfc));
    if (razonSocial) {
      store.ensureEmpresa({
        rfc: normalizeRfc(data.rfc),
        razonSocial: razonSocial.razon_social,
        usuarioRef: data.contadorId,
        sesionId: sesion.id,
      });
    }
    iniciarSyncPeriodico();
    createMainWindow(currentStartWindow);
    return activeSession;
  });

  ipcMain.handle('inicio:save-view-state', (_event, data) => {
    if (!activeSession) fail('Sin sesión activa no se guarda el estado de la vista.');
    return catalog.saveViewState({
      contadorId: activeSession.contadorId,
      rfc: activeSession.rfc,
      sesionId: activeSession.sesionId,
      vista: data?.vista ?? {},
    });
  });

  // Fase 3 (3.5): cambiar de sesión con autoguardado. Guarda el estado
  // de la vista de la sesión actual, cierra esa sesión en memoria y
  // reabre la pantalla de inicio; la sesión guardada en el catálogo
  // queda como "Continuar donde quedaste". Cerrar el inicio sin entrar
  // cierra el programa (entered = false).
  ipcMain.handle('sesion:cambiar', async (event, vista) => {
    if (!activeSession) fail('Sin sesión activa no hay nada que cambiar.');
    if (vista && typeof vista === 'object') {
      catalog.saveViewState({
        contadorId: activeSession.contadorId,
        rfc: activeSession.rfc,
        sesionId: activeSession.sesionId,
        vista,
      });
    }
    // Fase 4: sin sesión activa no hay subida en segundo plano.
    detenerSyncPeriodico();
    activeSession = null;
    entered = false;
    currentStartWindow = createStartWindow();
    const mainWindow = BrowserWindow.fromWebContents(event.sender);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return true;
  });

  ipcMain.handle('sesion:get-activa', () => activeSession);

  // Fase 4 — sync manual y estado de la cola, solo con sesión
  // activa. El renderer (dist/) los usa para mostrar el estado
  // del respaldo y forzar una subida; nunca ve la cola de otra
  // sesión ni el token.
  ipcMain.handle('sync:ahora', async () => {
    if (!activeSession) fail('Sin sesión activa no hay nada que sincronizar.');
    return ejecutarSyncAhora();
  });

  ipcMain.handle('sync:estado', async () => {
    if (!activeSession) return { pendientes: 0 };
    const store = await getRfcStore(activeSession.contadorId, activeSession.rfc);
    return syncEstado(store, activeSession);
  });
}

app.whenReady().then(async () => {
  // Servir dist/ y la pantalla de inicio con el protocolo contaia://
  // para que las rutas absolutas de los assets (/src/..., /vendor/...)
  // resuelvan dentro de la app.
  protocol.handle(CONTAIA_SCHEME, async (request) => {
    const url = new URL(request.url);
    const host = url.hostname;
    // contaia://inicio/* -> beta/build/app (pantalla de inicio).
    // contaia://app/* -> dist/ (la app web).
    const baseDir = host === 'inicio' ? START_DIR : DIST_DIR;
    let relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (relative === '') relative = host === 'inicio' ? 'start.html' : 'index.html';
    if (host === 'inicio' && !/\.(html|js|css)$/.test(relative)) {
      return new Response('Not found', { status: 403 });
    }
    const filePath = path.normalize(path.join(baseDir, relative));
    if (!filePath.startsWith(baseDir)) {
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
  const resolved = resolveDataPath({
    appDataDir: app.getPath('appData'),
    userDataDir: app.getPath('userData'),
  });
  dataPath = resolved.dataPath;
  ensureDataPath(dataPath);
  // eslint-disable-next-line no-console
  console.log(`ContaIA — carpeta de datos (${resolved.source}): ${dataPath}`);

  // Catálogo SQLite (Fase 2): si better-sqlite3 no está instalado, el
  // .exe no arranca a medias: lo dice y se cierra.
  try {
    const db = await openBetterSqliteDb(catalogDbPath(dataPath));
    catalog = openCatalog(db);
  } catch (error) {
    dialog.showErrorBox(
      'ContaIA — no se pudo abrir la base local',
      `${error.message}\n\nLa base local es obligatoria: sin ella el .exe no puede guardar contadores, RFC ni sesiones.`
    );
    app.quit();
    return;
  }

  const startWindow = createStartWindow();
  currentStartWindow = startWindow;
  registerStartIpc(startWindow);
});

app.on('window-all-closed', () => {
  app.quit();
});
