// ContaIA · Mascota de Nora (Bloque 7).
// Nora rediseñada (paleta Confianza fiscal: marfil, jade y petróleo) como
// imagen fija y como bucle de vídeo de 3 s sin audio.
// - Estados animados: idle y thinking (mismo bucle + el texto de estado que
//   ya muestra el panel, p. ej. "Nora está pensando…").
// - explaining y celebrating usan solo la imagen fija: el vídeo solo existe
//   para el bucle en reposo.
// - El vídeo nunca se descarga antes de tiempo: se carga solo cuando la
//   mascota entra en el viewport (IntersectionObserver) y nunca si el
//   usuario prefiere movimiento reducido (entonces solo la imagen fija).
// - Si el vídeo falla, queda la imagen fija como fallback.
// El módulo es puro en la importación (sin acceso al DOM al cargar) para
// poder probarlo en Node.

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

// Activos (rutas públicas; el build copia public/ a dist/ y server.js
// sirve /brand/nora-* y /assets/nora/*).
export const NORA_MASCOT_VIDEO_URL = "/brand/nora-idle-3s.mp4";
export const NORA_MASCOT_POSTER_URL = "/assets/nora/nora-idle.webp";
export const NORA_MASCOT_ALT = "Nora, tutora de ContaIA";
// La imagen fija se recortó al personaje (sin el marfil vacío del máster
// de public/brand/nora-redesign.webp): 852 × 1396.
export const NORA_MASCOT_POSTER_WIDTH = 852;
export const NORA_MASCOT_POSTER_HEIGHT = 1396;
// Estados que usan el bucle de vídeo. El resto usa solo la imagen fija.
export const NORA_MASCOT_ANIMATED_STATES = Object.freeze(["idle", "thinking"]);
const NORA_MASCOT_KNOWN_STATES = Object.freeze(["idle", "thinking", "explaining", "celebrating"]);

export function shouldAnimateMascot(state, { reducedMotion = false } = {}) {
  return !reducedMotion && NORA_MASCOT_ANIMATED_STATES.includes(state);
}

// Renderiza la mascota. El <video> no lleva src inicial: lo pone
// initNoraMascots() cuando entra en viewport. La <img> es el póster y el
// fallback (si el vídeo no carga o no hay movimiento, solo se ve ella).
export function noraMascotHTML({ state = "idle", label = NORA_MASCOT_ALT, hidden = false } = {}) {
  const safeState = NORA_MASCOT_KNOWN_STATES.includes(state) ? state : "idle";
  const video = NORA_MASCOT_ANIMATED_STATES.includes(safeState)
    ? `<video class="nora-mascot-video" data-nora-mascot-video data-src="${NORA_MASCOT_VIDEO_URL}" poster="${NORA_MASCOT_POSTER_URL}" autoplay muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video>`
    : "";
  return `<span class="nora-mascot" data-nora-mascot data-mascot-state="${safeState}" data-testid="nora-mascot"${hidden ? " hidden" : ""}>${video}<img class="nora-mascot-poster" src="${NORA_MASCOT_POSTER_URL}" alt="${escapeHtml(label)}" width="${NORA_MASCOT_POSTER_WIDTH}" height="${NORA_MASCOT_POSTER_HEIGHT}" loading="lazy" decoding="async" data-nora-mascot-poster/></span>`;
}

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return typeof matchMediaImpl === "function" && matchMediaImpl("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function loadMascotVideo(mascot) {
  const video = mascot.querySelector?.("[data-nora-mascot-video]");
  if (!video || video.dataset?.mascotLoaded) return;
  const source = video.dataset?.src;
  if (!source) return;
  video.dataset.mascotLoaded = "true";
  video.src = source;
  const play = video.play?.();
  if (play && typeof play.catch === "function") play.catch(() => {});
}

// Conecta las mascotas ya renderizadas en `root` (Document o Element).
// Idempotente: cada mascota se inicializa una sola vez.
export function initNoraMascots(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const mascots = Array.from(root.querySelectorAll("[data-nora-mascot]:not([data-nora-mascot-init])"));
  for (const mascot of mascots) {
    mascot.dataset.noraMascotInit = "true";
    const video = mascot.querySelector?.("[data-nora-mascot-video]");
    if (!video) continue;
    video.addEventListener?.("loadeddata", () => mascot.classList?.add("is-ready"));
    video.addEventListener?.("error", () => mascot.classList?.add("has-error"));
    if (reducedMotion) {
      // Sin movimiento: solo la imagen fija, el vídeo no se descarga.
      mascot.classList?.add("is-still");
      continue;
    }
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer === "function") {
      const observer = new Observer((entries, instance) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          loadMascotVideo(mascot);
          instance.unobserve?.(entry.target);
        }
      }, { rootMargin: "200px" });
      observer.observe(mascot);
    } else {
      loadMascotVideo(mascot);
    }
  }
}
