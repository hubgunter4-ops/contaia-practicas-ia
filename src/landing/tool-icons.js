// ContaIA · Iconos animados de herramientas (Bloque 8, vídeo CFDI en el Bloque 13,
// imágenes neón del usuario en el Bloque 17, vídeo del Asistente en el Bloque 30,
// vídeo del Libro diario en el Bloque 31).
// Cada herramienta del flujo 1..7 lleva su icono en bucle corto, como
// "videoframe": SVG inline con animación CSS ligera, sin vídeos ni
// librerías nuevas — salvo el CFDI, que usa el micro vídeo del cubo de
// cristal neón que subió el usuario (Bloque 13: public/brand/cfdi-icon.mp4,
// 480×480, sin audio, con crossfade para que el bucle no tenga un corte
// brusco; el SVG de escaneo queda como fallback si el vídeo falla), el
// Asistente, que en la landing usa el micro vídeo del orbe neón que subió
// el usuario (Bloque 30: public/brand/asistente-icon.mp4, mismo patrón
// que el cubo; en el panel de Herramientas usa un GIF animado generado
// desde ese vídeo, public/brand/asistente-icon.gif), el Libro diario,
// que en la landing usa el micro vídeo del libro neón que subió el
// usuario (Bloque 31: public/brand/libro-diario-icon.mp4, mismo patrón;
// en el panel usa un GIF animado generado desde ese vídeo,
// public/brand/libro-diario-icon.gif), y 3 herramientas
// que usan las imágenes neón que subió el usuario (Bloque 17:
// public/brand/*-icon.jpg; el SVG original queda como fallback si la
// imagen falla).
// Nómina y Monitor fiscal usan la variante "en preparación": pulso suave
// y anillo punteado, sin prometer flujo (no hay check, ni balanza
// equilibrada, ni filas que se llenan).
// Todos son decorativos (aria-hidden) y se quedan estáticos con
// prefers-reduced-motion (regla en src/styles.css). El vídeo de CFDI y
// las imágenes neón solo se descargan cuando entran en el viewport
// (initToolVideoIcons / initToolImageIcons, mismo patrón que la mascota
// de Nora) y nunca con movimiento reducido.
// El módulo es puro (sin acceso al DOM) para poder probarlo en Node.

const ICON_WRAPPER = (id, inner, extraClass = "") =>
  `<svg class="tool-anim-icon tool-anim-icon--${id}${extraClass ? ` ${extraClass}` : ""}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="tool-animated-icon-${id}" focusable="false">${inner}</svg>`;

const ICONS = Object.freeze({
  // CFDI: documento que se escanea (línea que baja) y check que se dibuja.
  cfdi: `<rect x="14" y="8" width="36" height="48" rx="4"/><path d="M22 20h20M22 28h20M22 36h12"/><line class="tool-anim-scan" x1="14" y1="14" x2="50" y2="14"/><path class="tool-anim-draw" d="m24 46 4 4 8-9"/>`,
  // Asistente / Nora: chispas que laten alrededor de un núcleo.
  "cfdi-ai": `<circle cx="32" cy="32" r="7"/><path class="tool-anim-spark" d="M32 8v6M32 50v6M8 32h6M50 32h6"/><path class="tool-anim-spark tool-anim-spark--late" d="M15 15l4 4M45 45l4 4M49 15l-4 4M19 45l-4 4"/><circle class="tool-anim-orbit" cx="32" cy="32" r="16"/>`,
  // Conciliación: dos flechas que se acercan y encajan en el centro.
  reconciliation: `<path class="tool-anim-swap tool-anim-swap--left" d="M6 22h26l-6-6"/><path class="tool-anim-swap tool-anim-swap--right" d="M58 42H32l6 6"/><circle class="tool-anim-swap-dot" cx="32" cy="32" r="3.4"/>`,
  // Pólizas: balanza que oscila hasta equilibrarse.
  accounting: `<path d="M32 10v44M20 54h24"/><g class="tool-anim-balance"><path d="M14 18h36"/><path d="M14 18l-5 12a5.5 5.5 0 0 0 10 0zM50 18l-5 12a5.5 5.5 0 0 0 10 0z"/></g>`,
  // Libro diario (Bloque 9): el libro se abre y la balanza se equilibra.
  ledger: `<g class="tool-anim-balance-ledger"><path d="M32 6v8M20 14h24"/><path d="M20 14l-4.5 9a5 5 0 0 0 9 0zM44 14l-4.5 9a5 5 0 0 0 9 0z"/></g><g class="tool-anim-book"><path d="M12 28c6-3.4 13-3.4 20 0 7-3.4 14-3.4 20 0v24c-6-3.4-13-3.4-20 0-7-3.4-14-3.4-20 0z"/><path d="M32 28v24M19 35h8M19 41h8M37 35h8M37 41h8"/></g>`,
  // DIOT: tabla cuyas filas se rellenan una tras otra.
  diot: `<rect x="10" y="12" width="44" height="40" rx="4"/><path d="M10 22h44M10 32h44M10 42h44"/><rect class="tool-anim-fill" x="14" y="25" width="14" height="4" rx="2"/><rect class="tool-anim-fill tool-anim-fill--late" x="14" y="35" width="20" height="4" rx="2"/><rect class="tool-anim-fill tool-anim-fill--later" x="14" y="45" width="10" height="4" rx="2"/>`,
  // Papeles: hojas que se apilan y se abren en abanico.
  workpapers: `<g class="tool-anim-stack"><rect x="20" y="14" width="26" height="36" rx="3"/><path d="M26 24h14M26 31h14M26 38h9"/></g><rect class="tool-anim-stack tool-anim-stack--back" x="14" y="18" width="26" height="36" rx="3"/><rect class="tool-anim-stack tool-anim-stack--front" x="26" y="10" width="26" height="36" rx="3"/>`,
  // Nómina (en preparación): persona con anillo punteado de pulso suave.
  payroll: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><circle cx="32" cy="26" r="8"/><path d="M16 52a16 16 0 0 1 32 0"/>`,
  // Monitor (en preparación): escudo con anillo punteado de pulso suave.
  monitor: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><path d="M32 14l14 5v11c0 10-6 16-14 20-8-4-14-10-14-20V19z"/>`,
});

export const TOOL_ANIMATED_ICON_IDS = Object.freeze(Object.keys(ICONS));

// En preparación: sin animación de flujo, solo pulso suave.
export const TOOL_ANIMATED_ICON_PREPARATION_IDS = Object.freeze(["payroll"]);

// Iconos como micro vídeo (Bloque 13: CFDI; Bloque 30: Asistente): el
// vídeo no lleva src inicial: lo pone initToolVideoIcons() cuando entra
// en viewport. La <img> es el póster y el fallback visual; el SVG de
// la herramienta queda como último fallback si el vídeo falla.
export const CFDI_ICON_VIDEO_URL = "/brand/cfdi-icon.mp4";
export const CFDI_ICON_POSTER_URL = "/brand/cfdi-icon.webp";
export const ASSISTANT_ICON_VIDEO_URL = "/brand/asistente-icon.mp4";
export const ASSISTANT_ICON_POSTER_URL = "/brand/asistente-icon.webp";
export const ASSISTANT_ICON_GIF_URL = "/brand/asistente-icon.gif";
// La imagen fija original del usuario (Bloque 17) queda como póster
// y fallback del GIF animado del panel.
export const ASSISTANT_ICON_STILL_URL = "/brand/asistente-icon.jpg";
export const LEDGER_ICON_VIDEO_URL = "/brand/libro-diario-icon.mp4";
export const LEDGER_ICON_POSTER_URL = "/brand/libro-diario-icon.webp";
export const LEDGER_ICON_GIF_URL = "/brand/libro-diario-icon.gif";
// La imagen fija original del usuario (Bloque 17) queda como póster
// y fallback del GIF animado del panel.
export const LEDGER_ICON_STILL_URL = "/brand/libro-diario-icon.jpg";

export const TOOL_VIDEO_ICONS = Object.freeze({
  cfdi: { video: CFDI_ICON_VIDEO_URL, poster: CFDI_ICON_POSTER_URL },
  "cfdi-ai": { video: ASSISTANT_ICON_VIDEO_URL, poster: ASSISTANT_ICON_POSTER_URL },
  ledger: { video: LEDGER_ICON_VIDEO_URL, poster: LEDGER_ICON_POSTER_URL },
});

export const TOOL_VIDEO_ICON_IDS = Object.freeze(Object.keys(TOOL_VIDEO_ICONS));

// Iconos neón del usuario (Bloque 17): imágenes fijas en public/brand/.
// OJO: los archivos llegaron con extensión .gif, pero los 5 son JPEG
// de un solo cuadro (verificado con `file` y PIL: JFIF, 1 frame, sin
// animación). Por eso se guardan como .jpg y el icono es una imagen
// fija, no un GIF animado; si el usuario sube después GIFs animados
// reales, basta con sustituir estos archivos por los animados y el
// marcado (img con data-src) ya los reproduciría en bucle.
// Bloque 30: el Asistente salió de esta lista — en la landing usa su
// micro vídeo y en el panel su GIF animado (ver TOOL_GIF_ICONS).
// Bloque 31: el Libro diario también salió — mismo patrón que el Asistente.
export const TOOL_IMAGE_ICONS = Object.freeze({
  reconciliation: "/brand/conciliacion-icon.jpg",
  accounting: "/brand/polizas-icon.jpg",
  diot: "/brand/diot-icon.jpg",
});

export const TOOL_IMAGE_ICON_IDS = Object.freeze(Object.keys(TOOL_IMAGE_ICONS));

// GIF animado del Asistente para el panel de Herramientas (Bloque 30):
// el archivo que subió el usuario como "GIF" era en realidad un JPEG
// de un solo cuadro (como los 5 del Bloque 17), así que el GIF animado
// se generó desde su vídeo (128×128, 10 fps, 53 cuadros, en bucle).
// Se sirve con el mismo marcado de imagen diferida que las imágenes
// neón: carga perezosa por viewport, nada con movimiento reducido y
// la imagen fija original como póster/fallback.
// GIF animado del Libro diario para el panel (Bloque 31): mismo patrón
// y mismo origen (el "GIF" subido también era un JPEG de un solo
// cuadro; el animado se generó desde su vídeo, 128×128, 10 fps,
// 57 cuadros, en bucle). Sustituido en 2026-11-11 por la nueva versión
// del vídeo (libro con tabla FECHA / DEBE / HABER); la primera versión
// tenía 54 cuadros.
export const TOOL_GIF_ICONS = Object.freeze({
  "cfdi-ai": ASSISTANT_ICON_GIF_URL,
  ledger: LEDGER_ICON_GIF_URL,
});

// Imagen fija original de cada GIF (Bloque 17): póster/fallback del
// GIF animado en el panel.
export const TOOL_GIF_STILL_ICONS = Object.freeze({
  "cfdi-ai": ASSISTANT_ICON_STILL_URL,
  ledger: LEDGER_ICON_STILL_URL,
});

export const TOOL_GIF_ICON_IDS = Object.freeze(Object.keys(TOOL_GIF_ICONS));

function toolImageIconHTML(toolId) {
  const url = TOOL_IMAGE_ICONS[toolId];
  // La <img> no lleva src inicial: lo pone initToolImageIcons() cuando
  // entra en viewport. Sin src no se descarga nada; antes de cargar se
  // ve el SVG original como fallback, y también si la imagen falla.
  return `<span class="tool-anim-image" data-tool-image-icon data-testid="tool-animated-icon-${toolId}" aria-hidden="true"><img class="tool-anim-image-el" data-tool-image data-src="${url}" alt="" decoding="async"/>${ICON_WRAPPER(toolId, ICONS[toolId], "tool-anim-image-fallback")}</span>`;
}

function toolGifIconHTML(toolId) {
  const url = TOOL_GIF_ICONS[toolId];
  const still = TOOL_GIF_STILL_ICONS[toolId];
  // Igual que toolImageIconHTML, pero el GIF animado: la <img> no lleva
  // src inicial (la pone initToolImageIcons al entrar en viewport) y el
  // póster/fallback es la imagen fija original del usuario, no el SVG.
  // Sin loading="lazy" (regresión del Bloque 17: la <img> nace con
  // display:none y con lazy Chrome nunca la descargaría).
  return `<span class="tool-anim-image" data-tool-image-icon data-tool-gif-icon data-testid="tool-animated-icon-${toolId}" aria-hidden="true"><img class="tool-anim-image-el" data-tool-image data-src="${url}" alt="" decoding="async"/><img class="tool-anim-image-fallback" src="${still}" alt="" decoding="async"/></span>`;
}

function toolVideoIconHTML(toolId) {
  const { video, poster } = TOOL_VIDEO_ICONS[toolId];
  return `<span class="tool-anim-video" data-tool-video-icon data-testid="tool-animated-icon-${toolId}" aria-hidden="true"><video class="tool-anim-video-el" data-tool-video data-src="${video}" poster="${poster}" autoplay muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video><img class="tool-anim-video-poster" src="${poster}" alt="" loading="lazy" decoding="async" data-tool-video-poster/>${ICON_WRAPPER(toolId, ICONS[toolId], "tool-anim-video-fallback")}</span>`;
}

export function toolAnimatedIconHTML(toolId) {
  if (TOOL_VIDEO_ICONS[toolId]) return toolVideoIconHTML(toolId);
  if (TOOL_IMAGE_ICONS[toolId]) return toolImageIconHTML(toolId);
  const inner = ICONS[toolId];
  if (!inner) return "";
  const extraClass = TOOL_ANIMATED_ICON_PREPARATION_IDS.includes(toolId)
    ? "tool-anim-icon--preparation"
    : "";
  return ICON_WRAPPER(toolId, inner, extraClass);
}

// Icono para el panel de Herramientas (dentro de la app): igual que la
// landing, salvo el Asistente y el Libro diario, que aquí usan su GIF
// animado en vez del micro vídeo (Bloques 30 y 31). La ficha pública
// /descripcion/libro-diario no usa este renderizador (no muestra icono),
// así que no hereda el GIF (verificado en el Bloque 31).
export function toolPanelIconHTML(toolId) {
  if (TOOL_GIF_ICONS[toolId]) return toolGifIconHTML(toolId);
  return toolAnimatedIconHTML(toolId);
}

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return typeof matchMediaImpl === "function" && matchMediaImpl("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function loadToolVideo(icon) {
  const video = icon.querySelector?.("[data-tool-video]");
  if (!video || video.dataset?.toolVideoLoaded) return;
  const source = video.dataset?.src;
  if (!source) return;
  video.dataset.toolVideoLoaded = "true";
  video.src = source;
  const play = video.play?.();
  if (play && typeof play.catch === "function") play.catch(() => {});
}

function loadToolImage(icon) {
  const img = icon.querySelector?.("[data-tool-image]");
  if (!img || img.dataset?.toolImageLoaded) return;
  const source = img.dataset?.src;
  if (!source) return;
  img.dataset.toolImageLoaded = "true";
  img.src = source;
}

// Conecta los iconos de imagen ya renderizados en `root` (mismo patrón
// que initToolVideoIcons): carga diferida por viewport, sin descarga con
// movimiento reducido (queda el SVG original) y fallback al SVG si la
// imagen falla. Idempotente: cada icono se inicializa una sola vez.
export function initToolImageIcons(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const icons = Array.from(root.querySelectorAll("[data-tool-image-icon]:not([data-tool-image-icon-init])"));
  for (const icon of icons) {
    icon.dataset.toolImageIconInit = "true";
    const img = icon.querySelector?.("[data-tool-image]");
    if (!img) continue;
    img.addEventListener?.("load", () => icon.classList?.add("is-ready"));
    img.addEventListener?.("error", () => icon.classList?.add("has-error"));
    if (reducedMotion) {
      // Sin movimiento: solo el SVG original, la imagen no se descarga.
      icon.classList?.add("is-still");
      continue;
    }
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer === "function") {
      const observer = new Observer((entries, instance) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          loadToolImage(icon);
          instance.unobserve?.(entry.target);
        }
      }, { rootMargin: "200px" });
      observer.observe(icon);
    } else {
      loadToolImage(icon);
    }
  }
}

// Conecta los iconos de vídeo ya renderizados en `root` (mismo patrón
// que initNoraMascots): carga diferida por viewport, sin descarga con
// movimiento reducido (queda el póster) y fallback al SVG si el vídeo
// falla. Idempotente: cada icono se inicializa una sola vez.
export function initToolVideoIcons(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const icons = Array.from(root.querySelectorAll("[data-tool-video-icon]:not([data-tool-video-icon-init])"));
  for (const icon of icons) {
    icon.dataset.toolVideoIconInit = "true";
    const video = icon.querySelector?.("[data-tool-video]");
    if (!video) continue;
    video.addEventListener?.("loadeddata", () => icon.classList?.add("is-ready"));
    video.addEventListener?.("error", () => icon.classList?.add("has-error"));
    if (reducedMotion) {
      // Sin movimiento: solo el póster, el vídeo no se descarga.
      icon.classList?.add("is-still");
      continue;
    }
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer === "function") {
      const observer = new Observer((entries, instance) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          loadToolVideo(icon);
          instance.unobserve?.(entry.target);
        }
      }, { rootMargin: "200px" });
      observer.observe(icon);
    } else {
      loadToolVideo(icon);
    }
  }
}
