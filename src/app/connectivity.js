// ContaIA · Bloque 61: conectividad y modo escritorio (renderer).
//
// Módulo puro (sin DOM ni red directa, salvo los valores que se le
// pasan) para poder probarlo en Node. Lo usan main.js (banner de estado
// y chip de escritorio), el inicio de sesión (auth/client.js) y la
// validación de CFDI ante el SAT (cfdi/workspace.js) para no intentar
// llamadas al servidor sin conexión ni fallar en silencio.
//
// Estados: "online" (hay red y el servidor responde), "offline" (el
// navegador dice que no hay red) y "unreachable" (hay red, pero
// contaia.site no responde). Las herramientas locales (analizar CFDI,
// Conciliación, Pólizas, Libro diario, DIOT, Papeles, Nómina, Monitor
// y el tutor local de Nora) funcionan en los tres; solo las funciones
// que dependen del servidor necesitan internet.

// Origen del servidor; el proxy de la app de escritorio lo respeta y
// el navegador lo usa tal cual en la web.
export const DEFAULT_API_BASE = "https://contaia.site";

export const OFFLINE_MESSAGE = "Sin conexión a internet: esta función necesita conexión con contaia.site.";
export const SERVER_UNREACHABLE_MESSAGE = "No se puede contactar con contaia.site: revisa la conexión e inténtalo de nuevo.";
export const OFFLINE_BANNER_TEXT = "Sin conexión a internet. Las herramientas locales funcionan, pero Nora en línea, el inicio de sesión y la validación de CFDI ante el SAT necesitan internet.";
export const UNREACHABLE_BANNER_TEXT = "Hay conexión, pero contaia.site no responde. Las herramientas locales funcionan; las funciones del servidor volverán cuando responda.";

// Funciones que dependen del servidor, con su mensaje honesto.
export const SERVER_FEATURES = Object.freeze({
  "nora-gateway": "Nora en línea necesita internet; mientras tanto responde el tutor local, sin modelo.",
  auth: "El inicio de sesión necesita internet.",
  "cfdi-validate": "La validación de CFDI ante el SAT necesita internet.",
  "persistence-sync": "Los cambios se guardan en este equipo y se sincronizarán con tu cuenta cuando vuelva la conexión.",
});

export function serverFeatureMessage(feature) {
  return SERVER_FEATURES[feature] ?? OFFLINE_MESSAGE;
}

// Información de la app de escritorio que expone el preload
// (window.CONTAIA_DESKTOP). En la web no existe y devuelve null.
export function getDesktopInfo(env = globalThis) {
  const info = env?.CONTAIA_DESKTOP;
  if (!info || typeof info !== "object" || info.isDesktop !== true) return null;
  return {
    isDesktop: true,
    version: typeof info.version === "string" ? info.version : "",
    apiBase: typeof info.apiBase === "string" && info.apiBase ? info.apiBase : DEFAULT_API_BASE,
    // Beta: el preload dice si esta compilación es beta (bandera de
    // tiempo de construcción, apagada por defecto); en la web no
    // existe y es false.
    isBeta: info.isBeta === true,
  };
}

export function isDesktopEnvironment(env = globalThis) {
  return getDesktopInfo(env) !== null;
}

// Clasifica el estado a partir de dos señales: lo que dice el
// navegador (navigator.onLine) y lo que dice la comprobación real
// (GET /api/health). `healthOk` es null cuando aún no se ha comprobado
// (al arrancar): si el navegador dice que hay red, se asume online
// hasta que la comprobación diga lo contrario.
export function classifyConnectivity({ navigatorOnline, healthOk } = {}) {
  if (navigatorOnline === false) return "offline";
  if (healthOk === false) return "unreachable";
  return "online";
}

export function isOnlineConnectivity(status) {
  return status === "online";
}

export function connectivityBannerText(status) {
  if (status === "offline") return OFFLINE_BANNER_TEXT;
  if (status === "unreachable") return UNREACHABLE_BANNER_TEXT;
  return "";
}
