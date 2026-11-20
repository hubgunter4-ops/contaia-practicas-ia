// ContaIA · PWA instalable (solo herramientas, sin cursos).
//
// Módulo casi puro: la lógica de decisión (¿se registra el service
// worker? ¿se muestra el botón de instalar? ¿es iOS?) no toca el DOM
// ni la red, así se puede probar con node --test. main.js aporta el
// navegador real (navigator, window) y el estado del prompt.
//
// Flujo en el navegador:
// 1. main.js llama a initPwa() al arrancar: si shouldRegisterServiceWorker
//    es true, registra /sw.js (alcance "/") y escucha beforeinstallprompt.
// 2. Cuando el navegador ofrece instalar (Chrome/Edge en Android y
//    escritorio), se guarda el evento y aparece el botón «Instalar app»
//    (data-action="pwa-install") en la barra superior. Sin evento no hay
//    botón: nunca se promete una instalación que el navegador no ofrece.
// 3. En iPhone/iPad (Safari no dispara beforeinstallprompt) se muestra
//    en su lugar la pista «Compartir → Añadir a pantalla de inicio».
// 4. La app instalada abre en /#herramientas (Herramientas) con sesión;
//    sin sesión abre la landing, como en el navegador.

export const PWA_MANIFEST_URL = "/manifest.webmanifest";
export const PWA_SW_URL = "/sw.js";
export const PWA_SW_SCOPE = "/";
export const PWA_START_URL = "/#herramientas";
export const PWA_CACHE_NAME = "contaia-herramientas-v1";

const IOS_PATTERN = /(iphone|ipad|ipod)/i;

/** iPhone/iPad por user agent (Safari no ofrece beforeinstallprompt). */
export function isIOSDevice(userAgent = "") {
  return IOS_PATTERN.test(String(userAgent ?? ""));
}

/**
 * ¿Se registra el service worker? Solo en contexto seguro (https o
 * localhost) y si el navegador lo soporta. En http sin localhost no se
 * registra: un SW en http no es instalable ni seguro.
 */
export function shouldRegisterServiceWorker({ secureContext = false, serviceWorkerInNavigator = false, hostname = "" } = {}) {
  if (!serviceWorkerInNavigator) return false;
  if (!secureContext) return hostname === "localhost" || hostname === "127.0.0.1";
  return true;
}

/**
 * Estado del botón de instalar, congelado.
 * - canInstall: el navegador ofreció instalar (hay beforeinstallprompt
 *   guardado) y la app no está ya instalada.
 * - showIosHint: iPhone/iPad sin instalar (nunca hay prompt ahí).
 */
export function resolvePwaInstallState({ hasPrompt = false, isStandalone = false, isIOS = false } = {}) {
  if (isStandalone) {
    return Object.freeze({ canInstall: false, showIosHint: false, isStandalone: true });
  }
  if (hasPrompt) {
    return Object.freeze({ canInstall: true, showIosHint: false, isStandalone: false });
  }
  return Object.freeze({ canInstall: false, showIosHint: Boolean(isIOS), isStandalone: false });
}

/** Botón «Instalar app» (solo cuando el navegador ofrece instalar). */
export function installButtonHTML(state) {
  if (!state?.canInstall) return "";
  return `<button class="button button-quiet pwa-install-button" type="button" data-action="pwa-install">Instalar app</button>`;
}

/** Pista de instalación para iOS, sin botón de prompt (no existe ahí). */
export function iosInstallHintHTML(state) {
  if (!state?.showIosHint) return "";
  return `<span class="pwa-ios-hint" role="note">En iPhone o iPad: Compartir → Añadir a pantalla de inicio</span>`;
}

/**
 * Registra el service worker con un navigator inyectable (para probar
 * sin navegador). Devuelve la registration o null si no se pudo.
 * Nunca lanza: un SW que falla no debe romper el arranque de la app.
 */
export async function registerServiceWorker(navigatorLike) {
  try {
    if (!navigatorLike?.serviceWorker?.register) return null;
    return await navigatorLike.serviceWorker.register(PWA_SW_URL, { scope: PWA_SW_SCOPE });
  } catch {
    return null;
  }
}
