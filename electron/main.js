// ContaIA Escritorio · Bloque 61: proceso principal.
//
// La app es una carcasa: sirve el sitio ya construido (dist/) desde un
// servidor local en 127.0.0.1 y abre una ventana con él. El renderer
// no se modifica para ser escritorio: las llamadas /api/* van al proxy
// del servidor local, que las reenvía a contaia.site (configurable con
// CONTAIA_API_BASE). Sin licencia en este bloque: la app corre el sitio
// tal cual; la licencia (llave por correo, validación contra el
// servidor, emisión vía webhook de Stripe → Supabase) es el bloque
// siguiente.
//
// Seguridad: contextIsolation activo, nodeIntegration apagado, renderer
// en sandbox; el preload solo expone la información de la app
// (versión y origen de la API). Los enlaces externos se abren en el
// navegador del sistema, nunca en ventanas nuevas de la app. El
// servidor solo escucha en loopback.

import { app, BrowserWindow, ipcMain, screen, shell } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_ID, APP_NAME, DESKTOP_VERSION, resolveApiBase, resolveDesktopUrl } from "./config.js";
import { createDesktopServer, listenDesktopServer } from "./static-server.js";
import { clampBounds, loadWindowState, saveWindowState } from "./window-state.js";

// Dónde está el sitio construido (dist/):
// - En desarrollo, la app corre desde electron/ y dist/ está en la raíz
//   del repo (../dist).
// - Instalada, main.js está en la raíz del asar y dist/ va dentro del
//   asar (app.asar/dist).
// Se prueba primero dentro de la ruta de la app (asar) y luego fuera;
// así el mismo código sirve en los dos casos.
function resolveDistRoot() {
  const appPath = app.getAppPath();
  const inside = path.join(appPath, "dist");
  if (existsSync(inside)) return inside;
  return path.resolve(appPath, "..", "dist");
}

const apiBase = resolveApiBase();
const desktopUrlOverride = resolveDesktopUrl();

function log(message) {
  process.stdout.write(`[contaia-desktop] ${message}\n`);
}

let mainWindow = null;
let localBaseUrl = "";

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function createWindow() {
  const bounds = clampBounds(
    loadWindowState(() => {
      try {
        return readFileSync(windowStatePath(), "utf8");
      } catch {
        return "";
      }
    }),
    screen.getAllDisplays(),
  );
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 600,
    title: APP_NAME,
    backgroundColor: "#f5f4ec",
    show: false,
    webPreferences: {
      preload: path.join(path.dirname(fileURLToPath(import.meta.url)), "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    log("Ventana lista");
  });
  mainWindow.on("close", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    saveWindowState(
      (text) => {
        try {
          writeFileSync(windowStatePath(), text, "utf8");
        } catch (error) {
          log(`No se pudo guardar el estado de la ventana: ${error?.message ?? error}`);
        }
      },
      mainWindow.getBounds(),
    );
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  // Los enlaces externos se abren en el navegador del sistema; la app
  // no abre ventanas nuevas (ni popups ni diálogos web).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  const target = desktopUrlOverride || localBaseUrl;
  log(`Cargando ${target}`);
  void mainWindow.loadURL(target);
}

async function start() {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);

  // El preload pide estos datos por IPC síncrono antes de exponerlos.
  ipcMain.on("contaia:desktop-info", (event) => {
    event.returnValue = { version: DESKTOP_VERSION, apiBase };
  });

  if (!desktopUrlOverride) {
    const server = createDesktopServer({
      distRoot: resolveDistRoot(),
      apiBase,
      logger: (message) => log(message),
    });
    localBaseUrl = await listenDesktopServer(server);
    log(`Servidor local en ${localBaseUrl} (API en ${apiBase})`);
  } else {
    log(`Modo desarrollo: cargando ${desktopUrlOverride} (API en ${apiBase})`);
  }

  await app.whenReady();
  createWindow();
  app.on("window-all-closed", () => {
    app.quit();
  });
}

start().catch((error) => {
  log(`No se pudo arrancar: ${error?.message ?? error}`);
  app.quit();
});
