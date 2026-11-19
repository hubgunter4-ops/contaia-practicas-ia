// ContaIA · Video promocional de la portada (2 min, sin avatar).
// Reemplaza el carrusel del bot en el hero: se reproduce UNA vez al
// hacer scroll hasta él, con pausa y volumen (controles nativos).
// - El archivo vive en public/brand/promo-video.mp4 (mismo origen):
//   Drive ya no permite incrustar sus vídeos en otras páginas
//   (Cross-Origin-Resource-Policy: same-site) y el navegador lo
//   rechazaba con 0:00, así que el vídeo se sirve desde contaia.site,
//   igual que public/brand/cfdi-demo-video.mp4.
// - Autoplay con sonido: los navegadores lo bloquean sin interacción
//   previa. Se intenta con sonido; si el navegador lo rechaza, se
//   reproduce silenciado y aparece el botón "Activar sonido".
// - Una sola reproducción: al terminar se marca como visto y ya no
//   se reanuda solo; si el usuario pausa, tampoco se reanuda solo.
// - Con prefers-reduced-motion (o sin IntersectionObserver) no hay
//   autoplay: el usuario pulsa reproducir.
// El módulo es puro en la importación (sin acceso al DOM al cargar)
// para poder probarlo en Node, igual que src/landing/reveal.js.

export const PROMO_VIDEO_URL = "/brand/promo-video.mp4";
// Duración real del v2 sin subtítulos (116 s: los fundidos de 0,4 s
// entre bloques recortan los 120 s nominales).
export const PROMO_VIDEO_DURATION_SECONDS = 116;

export function promoVideoHTML() {
  return `<figure class="promo-video" data-promo-video data-testid="promo-video"><video class="promo-video-player" data-promo-video-player src="${PROMO_VIDEO_URL}" controls playsinline preload="metadata" aria-label="Video promocional de ContaIA: dos maneras de avanzar, analizador CFDI, Aprende y registro"></video><button type="button" class="promo-video-unmute" data-promo-video-unmute hidden>🔊 Activar sonido</button><figcaption class="promo-video-caption">ContaIA en 2 minutos: el analizador, Aprende y cómo crear tu cuenta.</figcaption></figure>`;
}

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return typeof matchMediaImpl === "function" && matchMediaImpl("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Intenta reproducir con sonido; si el navegador bloquea el autoplay,
// reproduce silenciado y muestra el botón para activar el sonido.
function tryPlayOnce(figure, video, unmuteButton) {
  if (!video || typeof video.play !== "function") return;
  let attempt;
  try {
    attempt = video.play();
  } catch {
    return;
  }
  if (!attempt || typeof attempt.catch !== "function") return;
  attempt.catch(() => {
    try {
      video.muted = true;
    } catch {
      /* Sin control de silencio. */
    }
    if (unmuteButton) unmuteButton.hidden = false;
    let mutedAttempt;
    try {
      mutedAttempt = video.play();
    } catch {
      return;
    }
    if (mutedAttempt && typeof mutedAttempt.catch === "function") {
      mutedAttempt.catch(() => {});
    }
  });
}

// Conecta los vídeos promocionales ya renderizados en `root`.
// Idempotente: cada vídeo se inicializa una sola vez. El estado vive
// en el dataset de la figura, no en variables globales.
export function initPromoVideo(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const figures = Array.from(root.querySelectorAll("[data-promo-video]:not([data-promo-video-init])"));
  for (const figure of figures) {
    figure.dataset.promoVideoInit = "true";
    const video = figure.querySelector?.("[data-promo-video-player]") ?? null;
    const unmuteButton = figure.querySelector?.("[data-promo-video-unmute]") ?? null;
    if (!video) continue;
    video.addEventListener?.("ended", () => {
      figure.dataset.promoPlayed = "true";
      if (unmuteButton) unmuteButton.hidden = true;
    });
    video.addEventListener?.("pause", () => {
      if (!video.ended) figure.dataset.promoUserPaused = "true";
    });
    video.addEventListener?.("play", () => {
      figure.dataset.promoUserPaused = "false";
    });
    unmuteButton?.addEventListener?.("click", () => {
      try {
        video.muted = false;
        video.volume = 1;
      } catch {
        /* Sin control de volumen. */
      }
      unmuteButton.hidden = true;
      tryPlayOnce(figure, video, unmuteButton);
    });
    if (prefersReducedMotion(matchMediaImpl)) continue;
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer !== "function") continue;
    const observer = new Observer((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (figure.dataset.promoPlayed === "true") continue;
        if (figure.dataset.promoUserPaused === "true") continue;
        // Sin dejar de observar: si el primer intento falló (autoplay
        // bloqueado incluso silenciado), un regreso posterior reintenta;
        // si el usuario pausó, el flag lo protege de reanudarse solo.
        tryPlayOnce(figure, video, unmuteButton);
      }
    }, { threshold: 0.5 });
    observer.observe(figure);
  }
}
