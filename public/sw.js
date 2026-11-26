// ContaIA · Service worker de la PWA (Aprende y Herramientas).
//
// Estrategia:
// - install: precachea solo la cáscara de la app (HTML, entrada JS/CSS,
//   logo y los dos bundles de /vendor que el grafo de arranque necesita
//   — jszip y fast-xml-parser, resueltos por el importmap; sin ellos el
//   grafo no evalúa y la app no monta). Los archivos del curso se
//   cachean al usarse, como assets estáticos del mismo origen.
// - fetch: cache-first para assets estáticos del mismo origen
//   (/src/, /brand/, /vendor/, .js/.css/.png/.webp/.svg/.woff2) con
//   actualización en segundo plano; network-first para la navegación y
//   para todo lo demás, sin cachear nada.
// - NUNCA se cachea: /api/* (incluye /api/auth, /api/usage y
//   /api/tutor/*), /downloads/*, peticiones que no sean GET, respuestas
//   con credenciales, XML de CFDI (.xml o application/xml) ni nada que
//   lleve token/secret en la URL. La sesión (Supabase Auth) vive en el
//   navegador, no en la caché: sin conexión, Nora y Supabase no
//   funcionan; las herramientas locales (análisis CFDI, cálculos) sí,
//   porque el código ya está cacheado.
// - activate: borra las cachés viejas de ContaIA y recarga UNA vez las
//   pestañas abiertas a su misma URL: una pestaña restaurada no vuelve
//   a navegar sola, así que sin esa recarga seguiría mostrando el HTML
//   viejo (sin importmap) aunque el SW ya sea el nuevo.
//
// La caché se versiona por nombre (CACHE_NAME). Al cambiar la cáscara,
// subir la versión aquí: la caché vieja se elimina en activate. Un
// cambio de bytes en este archivo es lo que hace que el navegador
// detecte la actualización del SW (la comprobación de actualización
// además ya no espera al max-age de 4 h: /sw.js se sirve con
// max-age=0 en vercel.json).

const CACHE_NAME = "contaia-v3";
const SHELL_URLS = [
  "/",
  "/src/main.js",
  "/src/design-tokens.css",
  "/src/styles.css",
  "/src/tools/tools.css",
  "/vendor/jszip.js",
  "/vendor/fast-xml-parser.js",
  "/brand/contaia-logo-192.png",
  "/brand/contaia-logo-64.png",
  "/manifest.webmanifest",
];

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function isApiRequest(url) {
  return url.pathname === "/api" || url.pathname.startsWith("/api/");
}

function isDownloadRequest(url) {
  return url.pathname === "/downloads" || url.pathname.startsWith("/downloads/");
}

function isCfdiXml(url, response) {
  if (url.pathname.toLowerCase().endsWith(".xml")) return true;
  const contentType = response?.headers?.get("content-type") ?? "";
  return contentType.includes("xml");
}

function hasSecretInUrl(url) {
  const haystack = `${url.pathname}${url.search}`.toLowerCase();
  return haystack.includes("token") || haystack.includes("secret") || haystack.includes("password");
}

function isStaticAsset(url) {
  if (!isSameOrigin(url)) return false;
  if (url.pathname.startsWith("/src/") || url.pathname.startsWith("/brand/") || url.pathname.startsWith("/vendor/")) return true;
  return /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|woff|woff2|gif|mp4)$/i.test(url.pathname);
}

function isCacheableResponse(response) {
  return response && response.status === 200 && response.type === "basic";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
      // Las pestañas abiertas siguen mostrando el HTML que cargaron
      // (una pestaña restaurada no vuelve a navegar sola). Sin esta
      // recarga, el teléfono seguiría con el HTML viejo — sin importmap
      // y con el esqueleto atascado — aunque el SW ya sea el nuevo.
      // Es una sola recarga por actualización del SW: el SW nuevo ya
      // está instalado y la página recargada lo registra igual, así que
      // no hay bucle. Pierde el estado solo en memoria de la pestaña
      // (un borrador sin guardar en la página); la sesión de Supabase
      // y lo guardado en el servidor no se tocan.
      .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .then((clients) =>
        Promise.all(
          clients.map((client) => {
            try {
              return client.navigate(client.url);
            } catch {
              return null;
            }
          }),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // La red manda y nada se cachea: API, descargas, credenciales y XML.
  if (!isSameOrigin(url) || isApiRequest(url) || isDownloadRequest(url) || hasSecretInUrl(url)) return;

  // Navegación: red primero; sin conexión, la cáscara cacheada.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response) && !isCfdiXml(url, response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Assets estáticos del mismo origen: caché primero, con actualización
  // en segundo plano. Los assets versionados (?v=N) son URLs nuevas,
  // así que una entrada vieja nunca sirve contenido nuevo como viejo.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (isCacheableResponse(response) && !isCfdiXml(url, response)) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached ?? network;
      }),
    );
    return;
  }

  // Todo lo demás del mismo origen: red primero, sin cachear.
  event.respondWith(fetch(request));
});
