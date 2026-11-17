// ContaIA Escritorio · Bloque 61: servidor local de la app de escritorio.
//
// El proceso principal levanta este servidor en 127.0.0.1 (puerto
// efímero) y la ventana carga desde ahí, no desde file://: así las
// rutas relativas del sitio (/src/…, /vendor/…, /brand/…) y los módulos
// ES funcionan exactamente igual que en la web, incluida la caché con
// ?v=<ASSET_VERSION>.
//
// Dos caminos, y solo dos:
// - /api/* → proxy al servidor de ContaIA (por defecto
//   https://contaia.site, configurable con CONTAIA_API_BASE). El
//   renderer sigue usando rutas relativas /api/* y el sitio no cambia;
//   el proxy evita el CORS que tendrían las llamadas directas desde
//   127.0.0.1. La respuesta se transmite en streaming (el tutor emite
//   eventos SSE) y nunca se guarda en disco.
// - El resto → archivos de dist/ (el build de `npm run build:vercel`).
//   La tabla de rutas es una copia explícita de los "rewrites" y
//   "redirects" de vercel.json: si se añade una ruta pública nueva en
//   la web, hay que añadirla aquí también.
//   Alcance (Bloque 61): la app es solo herramientas — NO se sirven las
//   lecciones del curso (/docs/curso/) ni vídeos de clases: el aula no
//   existe en el soft, aunque esos archivos sigan en dist/ para la web.
//
// Seguridad: solo escucha en loopback (127.0.0.1), nunca en 0.0.0.0;
// las cabeceras son las mismas de src/security/headers.js (la CSP
// permite 'self' —el origen local— más Supabase, Anam y captcha, como
// en la web); no se sirve nada fuera de dist/ (se rechaza cualquier
// .. que escape de la raíz).

import { createServer } from "node:http";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { applySecurityHeaders } from "./security-headers.js";

export const API_PROXY_TIMEOUT_MS = 30000;
export const DESKTOP_HOST = "127.0.0.1";

// Rutas de una sola página: sirven dist/index.html (la app decide la
// vista por la ruta). Misma lista que server.js (menos las que no
// existen en dist/).
const SPA_ROUTES = new Set([
  "/",
  "/registro",
  "/confirmar-correo",
  "/recuperar-contrasena",
  "/privacidad",
  "/terminos",
  "/cookies",
  "/contacto",
  "/ayuda",
]);

const DESCRIPTION_ROUTES = new Set([
  "cfdi",
  "asistente",
  "anam",
  "curso",
  "conciliacion",
  "polizas",
  "libro-diario",
  "diot",
  "papeles-trabajo",
  "nomina",
  "monitor",
]);

// Redirecciones permanentes de la web (vercel.json "redirects"): la
// app responde igual que el sitio (308 con Location), en vez de 404.
const DESKTOP_REDIRECTS = new Map([
  ["/descripcion/asistente-ia", "/descripcion/asistente"],
  ["/descripcion/papeles", "/descripcion/papeles-trabajo"],
]);

// Devuelve el destino de la redirección permanente de una ruta, o ""
// si no hay redirección. Función pura para probarla en Node.
export function resolveDesktopRedirect(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return "";
  }
  return DESKTOP_REDIRECTS.get(decoded) ?? "";
}

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};

// true si la petición es de API (va al proxy, nunca a disco).
export function shouldProxyApi(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

// Resuelve la ruta URL a un archivo dentro de distRoot.
// Devuelve la ruta relativa ("" = no servir: API, ruta desconocida o
// intento de salir de distRoot). Función pura para probarla en Node.
export function resolveDesktopPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return "";
  }
  if (decoded !== "/" && decoded.includes("//")) return "";
  let relative = "";
  if (SPA_ROUTES.has(decoded)) relative = "index.html";
  else if (/^\/descripcion\/([^/]+)\/?$/.test(decoded) && DESCRIPTION_ROUTES.has(decoded.replace(/^\/descripcion\/|\/$/g, ""))) relative = "index.html";
  else if (decoded === "/favicon.svg" || decoded === "/robots.txt" || decoded === "/sitemap.xml" || decoded === "/manus-routes.json" || decoded === "/licencia-exito.html") relative = decoded.slice(1);
  else if (decoded === "/tutor-config.js" || decoded === "/analytics.js" || decoded === "/licencia-exito.js") relative = decoded.slice(1);
  else if (/^\/brand\/[^/]+$/.test(decoded)) relative = decoded.slice(1);
  else if (/^\/vendor\/[^/]+$/.test(decoded)) relative = decoded.slice(1);
  else if (decoded.startsWith("/assets/")) relative = decoded.slice(1);
  else if (/^\/(src|data)\//.test(decoded)) relative = decoded.slice(1);
  else return "";
  // La ruta devuelta es relativa con separadores "/" (contrato de la
  // función y de quien la consume con path.resolve, que acepta "/"
  // también en Windows). path.normalize solo se usa para colapsar
  // "." y ".."; en Windows devolvería "src\main.js" y rompería
  // las comparaciones y el uso como ruta URL.
  const normalized = path.normalize(relative).replaceAll("\\", "/");
  if (normalized === ".." || normalized.startsWith("../") || normalized.startsWith("/") || path.isAbsolute(normalized)) return "";
  return normalized;
}

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function proxyApi(request, response, apiBase) {
  const target = new URL(request.url ?? "/", apiBase);
  const isHttps = target.protocol === "https:";
  const headers = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (HOP_BY_HOP.has(name.toLowerCase())) continue;
    if (value !== undefined) headers[name] = value;
  }
  const proxyRequest = (isHttps ? httpsRequest : httpRequest)(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      method: request.method,
      path: `${target.pathname}${target.search}`,
      headers,
      timeout: API_PROXY_TIMEOUT_MS,
    },
    (proxyResponse) => {
      const responseHeaders = {};
      for (const [name, value] of Object.entries(proxyResponse.headers)) {
        if (HOP_BY_HOP.has(name.toLowerCase())) continue;
        if (value !== undefined) responseHeaders[name] = value;
      }
      applySecurityHeaders(response);
      response.writeHead(proxyResponse.statusCode ?? 502, responseHeaders);
      proxyResponse.pipe(response);
    },
  );
  proxyRequest.on("timeout", () => {
    proxyRequest.destroy(new Error("Tiempo de espera agotado con contaia.site"));
  });
  proxyRequest.on("error", () => {
    if (response.headersSent) {
      response.end();
      return;
    }
    applySecurityHeaders(response);
    response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "api_unreachable", message: "No se pudo contactar con contaia.site. Revisa la conexión a internet." }));
  });
  request.pipe(proxyRequest);
}

function parseRange(range, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const suffixLength = match[1] ? null : Number(match[2]);
  const start = match[1] ? Number(match[1]) : Math.max(size - suffixLength, 0);
  const end = match[1] ? (match[2] ? Number(match[2]) : size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || end >= size) return null;
  return { start, end };
}

export function createDesktopServer({ distRoot, apiBase, logger = () => {} }) {
  const root = path.resolve(distRoot);
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    if (shouldProxyApi(pathname)) {
      proxyApi(request, response, apiBase);
      return;
    }
    const redirect = resolveDesktopRedirect(pathname);
    if (redirect) {
      applySecurityHeaders(response);
      response.writeHead(308, { Location: redirect });
      response.end();
      return;
    }
    const relative = resolveDesktopPath(pathname);
    if (!relative || !["GET", "HEAD"].includes(request.method ?? "GET")) {
      applySecurityHeaders(response);
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      response.end("No encontrado");
      return;
    }
    const filePath = path.resolve(root, relative);
    if (!filePath.startsWith(`${root}${path.sep}`) && filePath !== root) {
      applySecurityHeaders(response);
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("No encontrado");
      return;
    }
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) throw new Error("No es un archivo");
      const ext = path.extname(filePath);
      const headers = {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": ext === ".mp4" || [".png", ".jpg", ".webp", ".gif"].includes(ext) ? "public, max-age=86400" : "no-cache",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
      };
      applySecurityHeaders(response);
      if (ext === ".mp4" && request.headers.range) {
        const range = parseRange(request.headers.range, fileStat.size);
        if (!range) {
          response.writeHead(416, { ...headers, "Content-Range": `bytes */${fileStat.size}` });
          response.end();
          return;
        }
        response.writeHead(206, { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${fileStat.size}`, "Content-Length": range.end - range.start + 1 });
        if (request.method === "HEAD") response.end();
        else createReadStream(filePath, { start: range.start, end: range.end }).pipe(response);
        return;
      }
      response.writeHead(200, { ...headers, "Content-Length": fileStat.size });
      if (request.method === "HEAD") response.end();
      else createReadStream(filePath).pipe(response);
    } catch (error) {
      logger(`Escritorio: no se pudo servir ${pathname}: ${error?.message ?? error}`);
      if (response.headersSent) {
        response.end();
        return;
      }
      applySecurityHeaders(response);
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("No encontrado");
    }
  });
  return server;
}

// Arranca el servidor en 127.0.0.1 con puerto efímero y resuelve con
// la URL base (http://127.0.0.1:<puerto>/).
export function listenDesktopServer(server) {
  return new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, DESKTOP_HOST, () => {
      const address = server.address();
      resolveListen(`http://${DESKTOP_HOST}:${address.port}/`);
    });
  });
}
