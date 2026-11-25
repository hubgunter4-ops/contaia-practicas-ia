// Bloque 33: vídeo explicativo del Asistente IA CFDI, solo la primera vez.
// La marca vive en localStorage (NO en sessionStorage: la sesión se borra
// al cerrar sesión o la pestaña y el vídeo reaparecería en cada inicio de
// sesión). Todo acceso al storage va en try/catch: si no está disponible
// (modo privado), el fallback en memoria lo muestra como mucho una vez por
// carga de página, nunca en bucle.

export const INTRO_VIDEO_STORAGE_KEY = "contaia.asistente-video-visto";
export const INTRO_VIDEO_URL = "/brand/asistente-video.mp4";
export const INTRO_VIDEO_POSTER_URL = "/brand/asistente-video.webp";
const SEEN_VALUE = "1";

// Fallback en memoria, solo para cuando el storage no está disponible o
// lanza. No se persiste: dura una carga de página.
let memorySeen = false;

function readSeen(storage) {
  // La memoria solo se consulta cuando el storage no está disponible o
  // lanza; con un storage sano la marca es solo la de localStorage, para
  // que un "visto" en memoria no contamine otras comprobaciones.
  if (!storage || typeof storage.getItem !== "function") return memorySeen;
  try {
    return storage.getItem(INTRO_VIDEO_STORAGE_KEY) === SEEN_VALUE;
  } catch {
    return memorySeen;
  }
}

export function shouldShowIntroVideo(storage) {
  return !readSeen(storage);
}

export function markIntroVideoSeen(storage) {
  memorySeen = true;
  if (!storage || typeof storage.setItem !== "function") return;
  try {
    storage.setItem(INTRO_VIDEO_STORAGE_KEY, SEEN_VALUE);
  } catch {
    // La marca ya quedó en memoria; no se vuelve a mostrar en esta carga.
  }
}

// Solo para tests: el fallback en memoria no tiene otra forma de limpiarse.
export function resetIntroVideoSeenMemory() {
  memorySeen = false;
}

// Decisión pura de visibilidad al montar el panel: la reapertura bajo
// demanda (`reopened`) muestra el vídeo aunque la marca ya exista.
export function resolveIntroVideoVisible({ storage, reopened = false } = {}) {
  return reopened || shouldShowIntroVideo(storage);
}

export function introVideoCardHTML() {
  return `<section class="assistant-intro-video" data-assistant-intro aria-label="Vídeo de presentación del Asistente">
    <header class="assistant-intro-header"><div><p class="eyebrow">ASISTENTE IA CFDI · PRESENTACIÓN</p><h3>¿Cómo funciona el Asistente?</h3></div><button type="button" class="assistant-intro-close" data-action="assistant-intro-close" aria-label="Cerrar video de presentación">✕</button></header>
    <video class="assistant-intro-media" src="${INTRO_VIDEO_URL}" poster="${INTRO_VIDEO_POSTER_URL}" controls preload="none" playsinline aria-label="Vídeo explicativo del Asistente IA CFDI: qué verifica y qué no hace"></video>
    <p class="assistant-intro-note">15 segundos · con narración. Pulsa reproducir cuando quieras verlo.</p>
    <button type="button" class="button button-primary assistant-intro-dismiss" data-action="assistant-intro-close">Entendido</button>
  </section>`;
}

export function introVideoReopenButtonHTML() {
  return `<button type="button" class="tutor-control assistant-intro-reopen" data-action="assistant-intro-reopen">Ver cómo funciona</button>`;
}
