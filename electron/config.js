// ContaIA Escritorio · Bloque 61: configuración de la app de escritorio.
//
// Módulo puro (sin Electron ni DOM) para poder probarlo en Node.
// La versión de la app de escritorio vive en electron/package.json
// (0.1.0, primer build) y NO en ASSET_VERSION, que es solo de los
// assets web. Aquí solo van las constantes que el proceso principal y
// el preload necesitan compartir.

// Versión de la app de escritorio. Debe coincidir con
// electron/package.json; el test del Bloque 61 lo fija.
// 0.2.0 (Bloque 62): licencias + almacén cifrado + firma de Windows.
// 0.2.1 (Bloque 63): fuses, MSIX, will-navigate, CSP meta y blindaje IPC.
export const DESKTOP_VERSION = "0.2.1";
export const APP_ID = "site.contaia.desktop";
export const APP_NAME = "ContaIA";

// Origen del servidor de ContaIA: todas las llamadas /api/* del
// renderer se proxifican a este origen desde el servidor local del
// proceso principal (el renderer sigue usando rutas relativas /api/*
// y el sitio no cambia). Configurable por variable local
// CONTAIA_API_BASE; sin ella, contaia.site.
export const DEFAULT_API_BASE = "https://contaia.site";

// Variable local para apuntar la ventana a otra URL en desarrollo
// (por ejemplo http://localhost:3000 con `npm run dev`); sin ella, la
// app sirve dist/ desde su propio servidor local.
export const DESKTOP_URL_ENV = "CONTAIA_DESKTOP_URL";
export const API_BASE_ENV = "CONTAIA_API_BASE";

function normalizeBase(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return "";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "";
  return url.origin;
}

// Origen de la API para el proceso principal. Un valor inválido
// (vacío, sin http(s), con ruta) se ignora y se usa el predeterminado,
// nunca se rompe el arranque por una variable mal escrita.
export function resolveApiBase(env = process.env) {
  return normalizeBase(env?.[API_BASE_ENV]) || DEFAULT_API_BASE;
}

// URL que carga la ventana en modo desarrollo. Solo http(s); cualquier
// otro valor se ignora y la app sirve dist/ en local.
export function resolveDesktopUrl(env = process.env) {
  return normalizeBase(env?.[DESKTOP_URL_ENV]) || "";
}
