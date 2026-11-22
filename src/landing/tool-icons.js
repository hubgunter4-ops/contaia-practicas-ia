// ContaIA · Iconos animados de herramientas (Bloque 8, vídeo CFDI en el Bloque 13,
// imágenes neón del usuario en el Bloque 17, vídeo del Asistente en el Bloque 30,
// vídeo del Libro diario en el Bloque 31, vídeos de los 6 restantes en el Bloque 32).
// Cada herramienta del flujo 1..7 lleva su icono en bucle corto, como
// "videoframe": las 9 usan en la landing el micro vídeo que subió el
// usuario (480×480, sin audio, con crossfade de 0,8 s para que el bucle
// no tenga un corte brusco; el SVG original queda como fallback si el
// vídeo falla) y en el panel de Herramientas un GIF animado generado
// desde ese vídeo (128×128, 10 fps, en bucle); la imagen fija original
// del usuario (Bloque 17: public/brand/*-icon.jpg) queda como
// póster/fallback del GIF, y para Papeles, Nómina y Monitor —que no
// tenían imagen fija— el póster es el cuadro del propio vídeo
// (public/brand/*-icon.webp).
// Nómina ya es revisión local (Bloque 55): calcula el neto mensual con
// ISR, subsidio e IMSS. Su SVG de fallback conserva el anillo de pulso
// suave (persona), sin prometer un flujo: no hay check, ni balanza
// equilibrada, ni filas que se llenan.
// Todos son decorativos (aria-hidden) y se quedan estáticos con
// prefers-reduced-motion (regla en src/styles.css). Los vídeos y los
// GIF solo se descargan cuando entran en el viewport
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
  // Nómina: persona con anillo de pulso suave.
  payroll: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><circle cx="32" cy="26" r="8"/><path d="M16 52a16 16 0 0 1 32 0"/>`,
  // Monitor: escudo con anillo de pulso suave.
  monitor: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><path d="M32 14l14 5v11c0 10-6 16-14 20-8-4-14-10-14-20V19z"/>`,
});

export const TOOL_ANIMATED_ICON_IDS = Object.freeze(Object.keys(ICONS));

// En preparación: sin animación de flujo, solo pulso suave. Desde el
// Bloque 55 ninguna herramienta está en preparación, así que la lista
// está vacía; se conserva por compatibilidad.
export const TOOL_ANIMATED_ICON_PREPARATION_IDS = Object.freeze([]);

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

// Bloque 32: micro vídeos de los 6 iconos restantes, mismo patrón que
// el cubo, el orbe y el libro (sin audio, 480×480, crossfade de bucle
// de 0,8 s; GIF animado generado desde el vídeo para el panel).
export const RECONCILIATION_ICON_VIDEO_URL = "/brand/conciliacion-icon.mp4";
export const RECONCILIATION_ICON_POSTER_URL = "/brand/conciliacion-icon.webp";
export const RECONCILIATION_ICON_GIF_URL = "/brand/conciliacion-icon.gif";
// La imagen fija original del usuario (Bloque 17) queda como póster
// y fallback del GIF animado del panel.
export const RECONCILIATION_ICON_STILL_URL = "/brand/conciliacion-icon.jpg";
export const ACCOUNTING_ICON_VIDEO_URL = "/brand/polizas-icon.mp4";
export const ACCOUNTING_ICON_POSTER_URL = "/brand/polizas-icon.webp";
export const ACCOUNTING_ICON_GIF_URL = "/brand/polizas-icon.gif";
// La imagen fija original del usuario (Bloque 17) queda como póster
// y fallback del GIF animado del panel.
export const ACCOUNTING_ICON_STILL_URL = "/brand/polizas-icon.jpg";
export const DIOT_ICON_VIDEO_URL = "/brand/diot-icon.mp4";
export const DIOT_ICON_POSTER_URL = "/brand/diot-icon.webp";
export const DIOT_ICON_GIF_URL = "/brand/diot-icon.gif";
// La imagen fija original del usuario (Bloque 17) queda como póster
// y fallback del GIF animado del panel. El póster del vídeo se tomó a
// 4,6 s (no a 2,6 s como los demás): el vídeo empieza con un zoom sobre
// el documento % y el texto "DIOT / Declaración Informativa de IVA"
// solo se ve completo a partir de ~3,9 s. Se tomó del vídeo original,
// no del optimizado: a 4,6 s el optimizado ya está dentro del crossfade
// de bucle y el cuadro sale con el inicio fundido encima.
export const DIOT_ICON_STILL_URL = "/brand/diot-icon.jpg";
export const WORKPAPERS_ICON_VIDEO_URL = "/brand/papeles-icon.mp4";
export const WORKPAPERS_ICON_POSTER_URL = "/brand/papeles-icon.webp";
export const WORKPAPERS_ICON_GIF_URL = "/brand/papeles-icon.gif";
// Papeles no tenía imagen fija (Bloque 17): su icono era el SVG de
// líneas. El póster/fallback del GIF es el cuadro del propio vídeo.
export const WORKPAPERS_ICON_STILL_URL = "/brand/papeles-icon.webp";
export const PAYROLL_ICON_VIDEO_URL = "/brand/nomina-icon.mp4";
export const PAYROLL_ICON_POSTER_URL = "/brand/nomina-icon.webp";
export const PAYROLL_ICON_GIF_URL = "/brand/nomina-icon.gif";
// Nómina no tenía imagen fija (Bloque 17): su icono era el SVG de
// líneas. El póster/fallback del GIF es el cuadro del propio vídeo.
export const PAYROLL_ICON_STILL_URL = "/brand/nomina-icon.webp";
export const MONITOR_ICON_VIDEO_URL = "/brand/monitor-icon.mp4";
export const MONITOR_ICON_POSTER_URL = "/brand/monitor-icon.webp";
export const MONITOR_ICON_GIF_URL = "/brand/monitor-icon.gif";
// Monitor no tenía imagen fija (Bloque 17): su icono era el SVG de
// líneas. El póster/fallback del GIF es el cuadro del propio vídeo.
export const MONITOR_ICON_STILL_URL = "/brand/monitor-icon.webp";

export const TOOL_VIDEO_ICONS = Object.freeze({
  cfdi: { video: CFDI_ICON_VIDEO_URL, poster: CFDI_ICON_POSTER_URL },
  "cfdi-ai": { video: ASSISTANT_ICON_VIDEO_URL, poster: ASSISTANT_ICON_POSTER_URL },
  ledger: { video: LEDGER_ICON_VIDEO_URL, poster: LEDGER_ICON_POSTER_URL },
  reconciliation: { video: RECONCILIATION_ICON_VIDEO_URL, poster: RECONCILIATION_ICON_POSTER_URL },
  accounting: { video: ACCOUNTING_ICON_VIDEO_URL, poster: ACCOUNTING_ICON_POSTER_URL },
  diot: { video: DIOT_ICON_VIDEO_URL, poster: DIOT_ICON_POSTER_URL },
  workpapers: { video: WORKPAPERS_ICON_VIDEO_URL, poster: WORKPAPERS_ICON_POSTER_URL },
  payroll: { video: PAYROLL_ICON_VIDEO_URL, poster: PAYROLL_ICON_POSTER_URL },
  monitor: { video: MONITOR_ICON_VIDEO_URL, poster: MONITOR_ICON_POSTER_URL },
});

export const TOOL_VIDEO_ICON_IDS = Object.freeze(Object.keys(TOOL_VIDEO_ICONS));

// Iconos neón del usuario (Bloque 17): imágenes fijas en public/brand/.
// OJO: los archivos llegaron con extensión .gif, pero los 5 son JPEG
// de un solo cuadro (verificado con `file` y PIL: JFIF, 1 frame, sin
// animación). En el Bloque 32 las 3 que quedaban (Conciliación, Pólizas
// y DIOT) pasaron a micro vídeo en la landing y GIF animado en el panel,
// como el Asistente (Bloque 30) y el Libro diario (Bloque 31); sus
// imágenes fijas quedan como póster/fallback del GIF (ver
// TOOL_GIF_STILL_ICONS). La lista queda vacía, pero se conservan el
// export y toolImageIconHTML por si una herramienta futura vuelve a
// usar una imagen fija.
export const TOOL_IMAGE_ICONS = Object.freeze({});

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
// GIF animados de los 6 restantes para el panel (Bloque 32): mismo
// patrón, generados desde sus vídeos (128×128, 10 fps, en bucle).
// Conciliación, Pólizas y DIOT usan su imagen fija original como
// póster/fallback; Papeles, Nómina y Monitor no tenían imagen fija,
// así que su póster/fallback es el cuadro del propio vídeo (webp).
export const TOOL_GIF_ICONS = Object.freeze({
  "cfdi-ai": ASSISTANT_ICON_GIF_URL,
  ledger: LEDGER_ICON_GIF_URL,
  reconciliation: RECONCILIATION_ICON_GIF_URL,
  accounting: ACCOUNTING_ICON_GIF_URL,
  diot: DIOT_ICON_GIF_URL,
  workpapers: WORKPAPERS_ICON_GIF_URL,
  payroll: PAYROLL_ICON_GIF_URL,
  monitor: MONITOR_ICON_GIF_URL,
});

// Imagen fija de cada GIF: póster/fallback del GIF animado en el panel.
// Conciliación, Pólizas y DIOT conservan su imagen fija del Bloque 17;
// Papeles, Nómina y Monitor usan el póster webp de su vídeo.
export const TOOL_GIF_STILL_ICONS = Object.freeze({
  "cfdi-ai": ASSISTANT_ICON_STILL_URL,
  ledger: LEDGER_ICON_STILL_URL,
  reconciliation: RECONCILIATION_ICON_STILL_URL,
  accounting: ACCOUNTING_ICON_STILL_URL,
  diot: DIOT_ICON_STILL_URL,
  workpapers: WORKPAPERS_ICON_STILL_URL,
  payroll: PAYROLL_ICON_STILL_URL,
  monitor: MONITOR_ICON_STILL_URL,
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
  // Solo el Asistente (cfdi-ai) es redondo, como la burbuja circular de
  // Nora (igual que el vídeo en toolVideoIconHTML): el GIF y la imagen
  // fija son cuadrados con el átomo centrado, así que el recorte circular
  // (ver .tool-anim-image--round en src/styles.css) no lo descentra.
  // Las otras 7 herramientas con GIF conservan su marco.
  const round = toolId === "cfdi-ai" ? " tool-anim-image--round" : "";
  return `<span class="tool-anim-image${round}" data-tool-image-icon data-tool-gif-icon data-testid="tool-animated-icon-${toolId}" aria-hidden="true"><img class="tool-anim-image-el" data-tool-image data-src="${url}" alt="" decoding="async"/><img class="tool-anim-image-fallback" src="${still}" alt="" decoding="async"/></span>`;
}

function toolVideoIconHTML(toolId) {
  const { video, poster } = TOOL_VIDEO_ICONS[toolId];
  // Ninguna herramienta está en preparación desde el Bloque 55: la
  // variante solo se aplica a los ids de TOOL_ANIMATED_ICON_PREPARATION_IDS
  // (lista vacía); el SVG de Nómina conserva su anillo de pulso suave
  // (tool-anim-ring) como dibujo, sin la clase de variante.
  const preparation = TOOL_ANIMATED_ICON_PREPARATION_IDS.includes(toolId)
    ? " tool-anim-icon--preparation"
    : "";
  // Solo el Asistente (cfdi-ai) es redondo, como la burbuja circular de
  // Nora: el vídeo es cuadrado (480×480) con el átomo centrado, así que
  // el recorte circular (ver .tool-anim-video--round en src/styles.css)
  // no lo descentra. Las otras 8 herramientas conservan su marco.
  const round = toolId === "cfdi-ai" ? " tool-anim-video--round" : "";
  return `<span class="tool-anim-video${round}" data-tool-video-icon data-testid="tool-animated-icon-${toolId}" aria-hidden="true"><video class="tool-anim-video-el" data-tool-video data-src="${video}" poster="${poster}" autoplay muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video><img class="tool-anim-video-poster" src="${poster}" alt="" loading="lazy" decoding="async" data-tool-video-poster/>${ICON_WRAPPER(toolId, ICONS[toolId], `tool-anim-video-fallback${preparation}`)}</span>`;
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
// landing, salvo que aquí las 8 herramientas con GIF usan su GIF animado
// en vez del micro vídeo (Bloques 30, 31 y 32); solo el CFDI usa el
// vídeo también en el panel. La ficha pública /descripcion/* no usa
// este renderizador (no muestra icono), así que no hereda los GIF
// (verificado en los Bloques 30 y 31).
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
