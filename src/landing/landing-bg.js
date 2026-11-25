// ContaIA · Fondo de vídeo de la landing oscura (Bloque 18).
// Aurora oscura teal/cian con partículas, subida por el usuario.
// public/brand/landing-bg.mp4: 1280×720, 5.2 s, h264, CRF 28, sin
// audio, faststart (234.680 B). El bucle lleva un crossfade de 0.8 s
// (igual que el icono de CFDI del Bloque 13) porque el vídeo original
// se oscurece al final: la luminancia media pasa de 27.4 (primer
// cuadro) a 17.1 (último); tras el crossfade el último cuadro queda
// en 25.7, casi igual que el primero, y el salto del bucle no se nota.
// El póster (public/brand/landing-bg.webp, cuadro a 2.6 s) se pone por
// JS al mismo tiempo que el src, para que con movimiento reducido no
// se descargue ni el vídeo ni el póster.
// El vídeo es fijo y cubre toda la landing (position: fixed,
// object-fit: cover, detrás del contenido); el #0A1F24 actual queda
// como fondo de respaldo detrás y se ve si el vídeo falla o no se
// carga. Una capa de oscurecimiento sutil (.landing-bg-veil) aparece
// solo cuando el vídeo ya puede reproducirse, para que el texto se
// siga leyendo igual de bien. Con prefers-reduced-motion el vídeo no
// se descarga ni se reproduce y la landing queda exactamente como
// antes (fondo oscuro sólido). El módulo es puro (sin acceso al DOM)
// para poder probarlo en Node.

export const LANDING_BG_VIDEO_URL = "/brand/landing-bg.mp4";
export const LANDING_BG_POSTER_URL = "/brand/landing-bg.webp";

export function landingBackgroundHTML() {
  // Sin src inicial: lo pone initLandingBackground() salvo con
  // movimiento reducido. El velo va justo después del vídeo para que
  // la regla CSS .landing-bg-video.is-ready + .landing-bg-veil lo
  // muestre solo cuando el vídeo ya está listo.
  return `<video class="landing-bg-video" data-landing-bg-video data-testid="landing-bg-video" aria-hidden="true" tabindex="-1" autoplay muted loop playsinline preload="none" data-src="${LANDING_BG_VIDEO_URL}" data-poster="${LANDING_BG_POSTER_URL}"></video><div class="landing-bg-veil" data-landing-bg-veil aria-hidden="true"></div>`;
}

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return matchMediaImpl?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

export function initLandingBackground(root = globalThis.document, { matchMedia: matchMediaImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const videos = Array.from(root.querySelectorAll("[data-landing-bg-video]:not([data-landing-bg-video-init])"));
  for (const video of videos) {
    video.dataset.landingBgVideoInit = "true";
    video.addEventListener?.("canplay", () => video.classList?.add("is-ready"));
    video.addEventListener?.("error", () => video.classList?.add("has-error"));
    if (reducedMotion) {
      // Sin movimiento: no se descarga ni el vídeo ni el póster; la
      // landing se queda con su fondo oscuro sólido actual.
      video.classList?.add("is-still");
      continue;
    }
    if (video.dataset.src) video.src = video.dataset.src;
    if (video.dataset.poster) video.poster = video.dataset.poster;
    try {
      const result = video.play?.();
      if (result?.catch) result.catch(() => {});
    } catch {
      // Autoplay bloqueado: el vídeo queda en pausa sobre el fondo oscuro.
    }
  }
}
