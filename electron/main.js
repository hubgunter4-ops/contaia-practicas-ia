// ContaIA Escritorio · Bloque 61: proceso principal.
//
// La app es una carcasa: sirve el sitio ya construido (dist/) desde un
// servidor local en 127.0.0.1 y abre una ventana con él. El renderer
// no se modifica para ser escritorio: las llamadas /api/* van al proxy
// del servidor local, que las reenvía a contaia.site (configurable con
// CONTAIA_API_BASE). Sin licencia activada no se abre ninguna
// herramienta: la pantalla de activación (correo + llave, Bloque 62)
// valida contra el servidor; la llave se guarda cifrada con
// safeStorage y la validación se cachea con gracia offline de 7 días.
//
// Seguridad: contextIsolation activo, nodeIntegration apagado, renderer
// en sandbox; el preload solo expone la información de la app
// (versión y origen de la API) y el puente de licencia (estado,
// activación y desactivación por IPC; el renderer nunca ve la llave
// guardada ni toca safeStorage). Los enlaces externos se abren en el
// navegador del sistema, nunca en ventanas nuevas de la app. El
// servidor solo escucha en loopback.

import { app, BrowserWindow, ipcMain, safeStorage, screen, shell } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_ID, APP_NAME, DESKTOP_VERSION, resolveApiBase, resolveDesktopUrl } from "./config.js";
import { createDesktopServer, listenDesktopServer } from "./static-server.js";
import { clampBounds, loadWindowState, saveWindowState } from "./window-state.js";
import { createSecureStore } from "./secure-store.js";
import { createLicenseManager } from "./license.js";
// Beta (solo compilación beta): la bandera vive en beta.json junto a
// main.js (en el asar), apagada por defecto; solo el empaquetado beta
// la enciende. Ver electron/beta.js y BETA.md.
import { readBetaFlag } from "./beta.js";
// Bloque 63: navegación de confianza y validación del remitente IPC.
import { classifyNavigation, isTrustedSenderOrigin } from "./navigation.js";
import { isValidLicenseArgs } from "./license-args.cjs";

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

// Bloque 63: remitente de confianza para los IPC. Solo acepta mensajes
// cuyo frame cargó desde el origen local de la app; un iframe o sitio
// externo, un file:// o un senderFrame nulo se rechazan (fallo cerrado,
// sin detalles en el error). Segunda capa: will-navigate ya impide
// cargar orígenes externos en la ventana; esto cubre los IPC aunque el
// origen llegara a cambiar.
function trustedOrigins() {
  return [localBaseUrl, desktopUrlOverride].filter(Boolean);
}

function isTrustedSender(event) {
  return isTrustedSenderOrigin(event?.senderFrame?.url, trustedOrigins());
}

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function createWindow(isBetaBuild = false) {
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
    // Beta: el título marca la compilación beta (además del
    // distintivo BETA en la barra de la app).
    title: isBetaBuild ? `${APP_NAME} — BETA` : APP_NAME,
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
  // Bloque 63: la navegación dentro de la ventana solo permite el
  // origen local de la app (servidor en 127.0.0.1 o, en desarrollo, el
  // desktopUrlOverride). Lo externo http(s) se abre en el navegador del
  // sistema; cualquier otro esquema se deniega. Las navegaciones por
  // hash del SPA no disparan will-navigate y no se ven afectadas.
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const decision = classifyNavigation(url, [localBaseUrl, desktopUrlOverride]);
    if (decision === "allow") return;
    event.preventDefault();
    if (decision === "external") void shell.openExternal(url);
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

  // Beta (solo compilación beta): la bandera vive en beta.json junto
  // a main.js (en el asar) y está apagada por defecto; solo el
  // empaquetado beta la enciende. En beta la app abre las herramientas
  // sin pedir licencia (sin llamar a /api/license/validate al
  // arrancar) y muestra el marcador BETA. Todo lo demás queda
  // intacto (fuses, sandbox, contextIsolation, CSP, will-navigate,
  // validación del remitente IPC).
  const isBeta = readBetaFlag({ appPath: app.getAppPath(), readFileSync });
  if (isBeta) log("BETA: bypass de licencia activo (solo compilación beta; las herramientas abren sin licencia)");

  // El preload pide estos datos por IPC síncrono antes de exponerlos.
  // Bloque 63: solo se responde al remitente de confianza.
  ipcMain.on("contaia:desktop-info", (event) => {
    if (!isTrustedSender(event)) return;
    event.returnValue = { version: DESKTOP_VERSION, apiBase, isBeta };
  });

  // Bloque 62: licencia. La llave se guarda cifrada (secure-store.js,
  // AES-256-GCM con la llave en safeStorage) y la validación se cachea
  // con gracia offline de 7 días. Los argumentos se validan aquí: el
  // renderer nunca toca el sistema de archivos ni safeStorage.
  const licenseStore = createSecureStore({
    safeStorage,
    dir: app.getPath("userData"),
    logger: (message) => log(message),
  });
  const licenseManager = createLicenseManager({ store: licenseStore, apiBase });
  // Bloque 63: cada handler IPC exige remitente de confianza y el
  // rechazo es silencioso y genérico (misma forma que "sin licencia"
  // o "datos no válidos", sin filtrar detalles). La activación sigue
  // validando tipos y longitudes ADEMÁS del remitente.
  ipcMain.handle("contaia:license-status", (event) => {
    if (!isTrustedSender(event)) return { state: "inactive", email: "" };
    // Beta: la licencia se da por activa sin tocar el almacén ni la
    // red (no hay llamada a /api/license/validate al arrancar).
    if (isBeta) return { state: "active", email: "", plan: "beta", beta: true };
    return licenseManager.getStatus();
  });
  ipcMain.handle("contaia:license-activate", (event, email, key) => {
    if (!isTrustedSender(event)) return { ok: false, error: "Correo o llave no válidos." };
    if (!isValidLicenseArgs(email, key)) {
      return { ok: false, error: "Correo o llave no válidos." };
    }
    return licenseManager.activate(email, key);
  });
  ipcMain.handle("contaia:license-deactivate", (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: "No disponible." };
    return licenseManager.deactivate();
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
  createWindow(isBeta);
  app.on("window-all-closed", () => {
    app.quit();
  });
}

start().catch((error) => {
  log(`No se pudo arrancar: ${error?.message ?? error}`);
  app.quit();
});
