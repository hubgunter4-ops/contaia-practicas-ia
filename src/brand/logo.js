// ContaIA · Logo de marca animado (Bloque 41).
// El usuario subió un logo nuevo (balanza de la justicia + flecha verde
// ascendente + escudo azul marino) y pidió sustituir la «C» teal por este
// emblema, con animación 3D, GIF de 5,2 s y 480×480 px.
// El emblema estático (sin el texto «CONTAIA HERRAMIENTAS FISCALES», que
// ya vive en la UI junto al logo) es public/brand/contaia-logo.png
// (512×512, RGBA, fondo transparente), con sus variantes 64 y 192 px
// para favicon y apple-touch-icon. El vídeo animado es el mismo emblema
// con rotación 3D suave (480×480, sin audio, 5,2 s, crossfade de bucle
// de 0,8 s, como los iconos de los Bloques 30–32). El GIF pedido
// (480×480, 5,2 s, en bucle) existe como entregable, pero la UI usa el
// mp4: el GIF pesa 3,5 MB frente a 192 KB del vídeo para un logo que se
// muestra a 38–44 px. El módulo es puro (sin acceso al DOM) para poder
// probarlo en Node. Mismo patrón que initToolVideoIcons: el <video> no
// lleva src inicial; lo pone initBrandLogos() cuando entra en viewport.
// Antes de cargar se ve el póster; si el vídeo falla o con movimiento
// reducido, queda la imagen fija PNG con transparencia.

export const BRAND_LOGO_VIDEO_URL = "/brand/contaia-logo.mp4";
export const BRAND_LOGO_POSTER_URL = "/brand/contaia-logo.webp";
export const BRAND_LOGO_GIF_URL = "/brand/contaia-logo.gif";
export const BRAND_LOGO_STILL_URL = "/brand/contaia-logo.png";

export function brandLogoHTML() {
  return `<span class="brand-logo" data-brand-logo-icon aria-hidden="true"><video class="brand-logo-video" data-brand-logo-video data-src="${BRAND_LOGO_VIDEO_URL}" poster="${BRAND_LOGO_POSTER_URL}" autoplay muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video><img class="brand-logo-poster" src="${BRAND_LOGO_POSTER_URL}" alt="" decoding="async" data-brand-logo-poster/><img class="brand-logo-still" src="${BRAND_LOGO_STILL_URL}" alt="" decoding="async" data-brand-logo-still/></span>`;
}

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return typeof matchMediaImpl === "function" && matchMediaImpl("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function loadBrandLogoVideo(logo) {
  const video = logo.querySelector?.("[data-brand-logo-video]");
  if (!video || video.dataset?.brandLogoVideoLoaded) return;
  const source = video.dataset?.src;
  if (!source) return;
  video.dataset.brandLogoVideoLoaded = "true";
  video.src = source;
  const play = video.play?.();
  if (play && typeof play.catch === "function") play.catch(() => {});
}

// Conecta los logos de marca ya renderizados en `root` (mismo patrón
// que initToolVideoIcons): carga diferida por viewport, sin descarga con
// movimiento reducido (queda la imagen fija) y fallback a la imagen fija
// si el vídeo falla. Idempotente: cada logo se inicializa una sola vez.
export function initBrandLogos(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const logos = Array.from(root.querySelectorAll("[data-brand-logo-icon]:not([data-brand-logo-icon-init])"));
  for (const logo of logos) {
    logo.dataset.brandLogoIconInit = "true";
    const video = logo.querySelector?.("[data-brand-logo-video]");
    if (!video) continue;
    video.addEventListener?.("loadeddata", () => logo.classList?.add("is-ready"));
    video.addEventListener?.("error", () => logo.classList?.add("has-error"));
    if (reducedMotion) {
      // Sin movimiento: solo la imagen fija, el vídeo no se descarga.
      logo.classList?.add("is-still");
      continue;
    }
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer === "function") {
      const observer = new Observer((entries, instance) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          loadBrandLogoVideo(logo);
          instance.unobserve?.(entry.target);
        }
      }, { rootMargin: "200px" });
      observer.observe(logo);
    } else {
      loadBrandLogoVideo(logo);
    }
  }
}
