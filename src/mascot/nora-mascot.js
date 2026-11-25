// ContaIA · Mascota de Nora (Bloques 7 y 19).
// Nora rediseñada (paleta Confianza fiscal: marfil, jade y petróleo) como
// imagen fija y como clip de vídeo de 3 s sin audio.
// - Bloque 19: Nora está quieta por defecto. El vídeo ya NO es un bucle:
//   se reproduce UNA vez por reacción y vuelve a la imagen fija. El estilo
//   es el del vídeo de referencia del usuario (robotito blanco con detalles
//   teal, cara de pantalla y antena, que saluda con la mano una sola vez y
//   luego se queda quieto, con un cambio sutil de expresión): gestos
//   cortos, amables y únicos, después quietud total.
// - Estados con vídeo (una sola reproducción): thinking, explaining,
//   celebrating y greeting. idle, listening, attention y review usan solo
//   la imagen fija, con un gesto CSS breve de una sola vez (escucha:
//   inclinación; atención: empujoncito; revisar: negación con la cabeza).
//   El vídeo de referencia NO se usa como asset: sigue siendo el clip de
//   3 s existente y/o micro-animaciones CSS.
// - El vídeo nunca se descarga antes de tiempo: se carga solo cuando la
//   mascota entra en el viewport y su estado es un estado de vídeo, o
//   cuando el usuario toca a Nora (saludo). Nunca si el usuario prefiere
//   movimiento reducido (entonces solo la imagen fija).
// - Si el vídeo falla, queda la imagen fija como fallback.
// - Tocar a Nora dispara el evento "contaia:nora-greet" (lo escucha la
//   app en src/main.js, que pone el estado "greeting" y programa el
//   regreso a reposo). La mascota no toca el estado de la app directamente.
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
// Estados cuyo vídeo se reproduce una sola vez (Bloque 19). El resto usa
// solo la imagen fija, con un gesto CSS breve cuando lo tiene.
export const NORA_MASCOT_ANIMATED_STATES = Object.freeze(["thinking", "explaining", "celebrating", "greeting"]);
const NORA_MASCOT_KNOWN_STATES = Object.freeze(["idle", "thinking", "explaining", "celebrating", "listening", "greeting", "attention", "review"]);

export function shouldAnimateMascot(state, { reducedMotion = false } = {}) {
  return !reducedMotion && NORA_MASCOT_ANIMATED_STATES.includes(state);
}

// Renderiza la mascota. El <video> no lleva src inicial: lo pone
// initNoraMascots() cuando entra en viewport (solo en estados de vídeo)
// o playMascotVideoOnce() cuando el usuario toca a Nora. No lleva `loop`:
// se reproduce una vez y vuelve a la imagen fija. La <img> es el póster y
// el fallback (si el vídeo no carga o no hay movimiento, solo se ve ella).
// La clase `nora-mascot--<estado>` dispara el gesto CSS breve del estado.
export function noraMascotHTML({ state = "idle", label = NORA_MASCOT_ALT, hidden = false } = {}) {
  const safeState = NORA_MASCOT_KNOWN_STATES.includes(state) ? state : "idle";
  return `<span class="nora-mascot nora-mascot--${safeState}" data-nora-mascot data-mascot-state="${safeState}" data-testid="nora-mascot"${hidden ? " hidden" : ""}><video class="nora-mascot-video" data-nora-mascot-video data-src="${NORA_MASCOT_VIDEO_URL}" poster="${NORA_MASCOT_POSTER_URL}" autoplay muted playsinline preload="none" aria-hidden="true" tabindex="-1"></video><img class="nora-mascot-poster" src="${NORA_MASCOT_POSTER_URL}" alt="${escapeHtml(label)}" width="${NORA_MASCOT_POSTER_WIDTH}" height="${NORA_MASCOT_POSTER_HEIGHT}" loading="lazy" decoding="async" data-nora-mascot-poster/></span>`;
}

// Micro vídeo demostrativo (Bloque 11): la mascota ya no es solo un
// avatar — el clip de 3 s (Bloque 19: una sola reproducción por reacción,
// nunca en bucle) va acompañado de una descripción rotativa de lo que se
// puede hacer con Nora. El texto es HTML real (no va quemado
// en el vídeo) y cada capacidad enlaza a su herramienta o sección.
// - `href` es el destino en la landing pública; `appHref`, el hash de la
//   app interna. Ambas rutas existen de verdad (ver tests/nora-demo.test.js).
// - Con movimiento reducido la descripción es estática (lista en el hero,
//   primera capacidad en la versión compacta) y el vídeo no se descarga
//   (lo garantiza initNoraMascots, igual que en el Bloque 7).
// - La rotación es un único temporizador global que avanza todas las
//   descripciones visibles y se detiene solo cuando ya no queda ninguna
//   conectada al documento; así no quedan intervalos huérfanos cuando el
//   panel del tutor se re-renderiza.
export const NORA_DEMO_INTERVAL_MS = 5000;
export const NORA_CAPABILITIES = Object.freeze([
  {
    id: "ask",
    title: "Pregunta por RESICO, IVA o CFDI",
    text: "Nora responde con fundamento y te pide el dato que falta.",
    href: "#nora",
    appHref: "#nora",
    linkLabel: "Preguntar a Nora",
  },
  {
    id: "cfdi",
    title: "Analiza un CFDI en tu navegador",
    text: "Sube un XML o ZIP y revisa totales, IVA y alertas.",
    href: "#demo-cfdi",
    appHref: "#cfdi",
    linkLabel: "Probar el analizador",
  },
  {
    id: "calc",
    title: "Calcula IVA e ISR",
    text: "ISR RESICO, IVA 16% y 8%, e ISR de sueldos, al momento.",
    href: "#nora",
    appHref: "#nora",
    linkLabel: "Calcular con Nora",
  },
  {
    id: "course",
    title: "Practica con el curso",
    text: "10 módulos y 40 horas de IA aplicada a la contaduría.",
    href: "#aprende",
    appHref: "#clases",
    linkLabel: "Ver el curso",
  },
]);

// Descripción rotativa de Nora. `variant: "hero"` es la tarjeta grande
// bajo el vídeo del hero; `variant: "compact"` es una línea (título +
// enlace; el texto largo se oculta por CSS) para el panel y las clases.
// Con `reducedMotion` no hay rotación: el hero muestra la lista completa
// y la compacta, solo la primera capacidad.
export function noraDemoCaptionHTML({ variant = "compact", context = "app", reducedMotion = false } = {}) {
  const safeVariant = variant === "hero" ? "hero" : "compact";
  const linkFor = (capability) => context === "landing" ? capability.href : capability.appHref;
  const link = (capability) => `<a href="${escapeHtml(linkFor(capability))}">${escapeHtml(capability.linkLabel)} <span aria-hidden="true">→</span></a>`;
  if (reducedMotion) {
    if (safeVariant === "hero") {
      return `<div class="nora-demo nora-demo--hero is-still" data-nora-demo data-testid="nora-demo" aria-live="off" aria-label="Qué puedes hacer con Nora"><ul class="nora-demo-list">${NORA_CAPABILITIES.map((capability) => `<li><b>${escapeHtml(capability.title)}</b> ${escapeHtml(capability.text)} ${link(capability)}</li>`).join("")}</ul></div>`;
    }
    const first = NORA_CAPABILITIES[0];
    return `<p class="nora-demo nora-demo--compact is-still" data-nora-demo data-testid="nora-demo" aria-live="off" aria-label="Qué puedes hacer con Nora"><b>${escapeHtml(first.title)}</b> ${link(first)}</p>`;
  }
  const items = NORA_CAPABILITIES.map((capability, index) => `<p class="nora-demo-item${index === 0 ? " is-active" : ""}" data-nora-demo-item${index === 0 ? "" : " hidden"}><b>${escapeHtml(capability.title)}</b> <span class="nora-demo-text">${escapeHtml(capability.text)}</span> ${link(capability)}</p>`).join("");
  const dots = NORA_CAPABILITIES.map((capability, index) => `<button type="button" class="nora-demo-dot${index === 0 ? " is-active" : ""}" data-nora-demo-dot aria-current="${index === 0 ? "true" : "false"}" aria-label="Ver: ${escapeHtml(capability.title)}"></button>`).join("");
  return `<div class="nora-demo nora-demo--${safeVariant}" data-nora-demo data-testid="nora-demo" aria-live="off" aria-label="Qué puedes hacer con Nora">${items}<div class="nora-demo-controls"><div class="nora-demo-dots">${dots}</div><button type="button" class="nora-demo-pause" data-nora-demo-pause aria-pressed="false" aria-label="Pausar descripción">❚❚</button></div></div>`;
}

const demoCaptions = new Map();
let demoTickTimer = null;

function isDocumentHidden() {
  try {
    return globalThis.document?.hidden ?? false;
  } catch {
    return false;
  }
}

function showDemoItem(caption, index) {
  const state = demoCaptions.get(caption);
  if (!state || state.items.length === 0) return;
  const count = state.items.length;
  const next = ((index % count) + count) % count;
  state.index = next;
  state.items.forEach((item, i) => {
    const active = i === next;
    item.classList?.toggle?.("is-active", active);
    if ("hidden" in item) item.hidden = !active;
  });
  state.dots.forEach((dot, i) => {
    const active = i === next;
    dot.classList?.toggle?.("is-active", active);
    dot.setAttribute?.("aria-current", String(active));
  });
}

function setDemoPaused(caption, paused) {
  const state = demoCaptions.get(caption);
  if (!state) return;
  state.userPaused = paused;
  caption.classList?.toggle?.("is-paused", paused);
  state.pauseButton?.setAttribute?.("aria-pressed", String(paused));
  state.pauseButton?.setAttribute?.("aria-label", paused ? "Reanudar descripción" : "Pausar descripción");
  if (state.pauseButton) state.pauseButton.textContent = paused ? "▶" : "❚❚";
}

function tickDemoCaptions(clearTimer) {
  for (const [caption, state] of [...demoCaptions]) {
    // La descripción ya no está en el documento (p. ej. el panel del
    // tutor se re-renderizó): se da de baja sin dejar intervalos vivos.
    if (caption.isConnected === false) {
      demoCaptions.delete(caption);
      continue;
    }
    if (state.userPaused || state.hoverPaused || isDocumentHidden()) continue;
    showDemoItem(caption, state.index + 1);
  }
  if (demoCaptions.size === 0 && demoTickTimer !== null) {
    try { clearTimer?.(demoTickTimer); } catch { /* Sin temporizador que limpiar. */ }
    demoTickTimer = null;
  }
}

// Conecta las descripciones rotativas ya renderizadas en `root`.
// Idempotente: cada descripción se inicializa una sola vez. La rotación
// se pausa al pasar el cursor por encima y con el botón de pausa; con
// movimiento reducido no se crea temporizador (descripción estática).
export function initNoraDemoCaptions(root = globalThis.document, { matchMedia: matchMediaImpl, intervalMs = NORA_DEMO_INTERVAL_MS, setInterval: setIntervalImpl, clearInterval: clearIntervalImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const captions = Array.from(root.querySelectorAll("[data-nora-demo]:not([data-nora-demo-init])"));
  for (const caption of captions) {
    caption.dataset.noraDemoInit = "true";
    if (reducedMotion || caption.classList?.contains?.("is-still")) continue;
    const items = Array.from(caption.querySelectorAll?.("[data-nora-demo-item]") ?? []);
    const dots = Array.from(caption.querySelectorAll?.("[data-nora-demo-dot]") ?? []);
    const pauseButton = caption.querySelector?.("[data-nora-demo-pause]") ?? null;
    if (items.length === 0) continue;
    const state = { items, dots, pauseButton, index: 0, userPaused: false, hoverPaused: false };
    demoCaptions.set(caption, state);
    caption.addEventListener?.("mouseenter", () => { state.hoverPaused = true; });
    caption.addEventListener?.("mouseleave", () => { state.hoverPaused = false; });
    pauseButton?.addEventListener?.("click", () => setDemoPaused(caption, !state.userPaused));
    dots.forEach((dot, index) => dot.addEventListener?.("click", () => showDemoItem(caption, index)));
  }
  const setTimer = setIntervalImpl ?? globalThis.setInterval;
  const clearTimer = clearIntervalImpl ?? globalThis.clearInterval;
  if (demoCaptions.size > 0 && demoTickTimer === null && typeof setTimer === "function") {
    demoTickTimer = setTimer(() => tickDemoCaptions(clearTimer), intervalMs);
  }
}

// Solo para tests: limpia el registro y detiene el temporizador global.
export function resetNoraDemoCaptions() {
  try {
    if (demoTickTimer !== null) globalThis.clearInterval?.(demoTickTimer);
  } catch { /* Sin temporizador que limpiar. */ }
  demoTickTimer = null;
  demoCaptions.clear();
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
  if (!video || video.dataset?.mascotLoaded) return false;
  const source = video.dataset?.src;
  if (!source) return false;
  video.dataset.mascotLoaded = "true";
  video.src = source;
  return true;
}

// Reproduce el clip una sola vez en la mascota indicada (saludo al tocar
// a Nora o vídeo de un estado de vídeo en clases). No hace nada con
// movimiento reducido o sin vídeo. Si el vídeo ya se había cargado,
// vuelve a reproducirlo desde el principio.
export function playMascotVideoOnce(mascot, { matchMedia: matchMediaImpl } = {}) {
  if (!mascot || prefersReducedMotion(matchMediaImpl)) return false;
  const video = mascot.querySelector?.("[data-nora-mascot-video]");
  if (!video) return false;
  loadMascotVideo(mascot);
  video.hidden = false;
  mascot.classList?.remove?.("is-done");
  try { video.currentTime = 0; } catch { /* Sin control de tiempo. */ }
  const play = video.play?.();
  if (play && typeof play.catch === "function") play.catch(() => {});
  return true;
}

// Sincroniza el vídeo con el estado actual de la mascota (lee
// data-mascot-state). Reproduce una sola vez por estado: si el vídeo ya
// sonó para este estado, no se repite; al salir de un estado de vídeo se
// olvida, para que un regreso posterior vuelva a sonar una vez.
export function syncMascotVideo(mascot, { matchMedia: matchMediaImpl } = {}) {
  if (!mascot) return false;
  const state = mascot.dataset?.mascotState || "idle";
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  if (reducedMotion || !shouldAnimateMascot(state, { reducedMotion })) {
    if (mascot.dataset) delete mascot.dataset.mascotVideoPlayedFor;
    return false;
  }
  if (mascot.dataset?.mascotVideoPlayedFor === state) return false;
  if (mascot.dataset) mascot.dataset.mascotVideoPlayedFor = state;
  return playMascotVideoOnce(mascot, { matchMedia: matchMediaImpl });
}

// Conecta las mascotas ya renderizadas en `root` (Document o Element).
// Idempotente: cada mascota se inicializa una sola vez.
// - En reposo no se descarga el vídeo: solo la imagen fija.
// - En un estado de vídeo, el vídeo se carga al entrar en viewport y se
//   reproduce una vez; al terminar vuelve a la imagen fija (is-done).
// - Tocar a Nora en reposo dispara "contaia:nora-greet" para que la app
//   ponga el saludo (una sola vez) y vuelva a reposo. Con movimiento
//   reducido el toque no hace nada.
export function initNoraMascots(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const mascots = Array.from(root.querySelectorAll("[data-nora-mascot]:not([data-nora-mascot-init])"));
  for (const mascot of mascots) {
    mascot.dataset.noraMascotInit = "true";
    const video = mascot.querySelector?.("[data-nora-mascot-video]");
    if (video) {
      video.addEventListener?.("loadeddata", () => mascot.classList?.add("is-ready"));
      video.addEventListener?.("error", () => mascot.classList?.add("has-error"));
      video.addEventListener?.("ended", () => {
        mascot.classList?.add("is-done");
        mascot.classList?.remove?.("is-ready");
      });
    }
    mascot.addEventListener?.("click", () => {
      if (prefersReducedMotion(matchMediaImpl)) return;
      if (mascot.dataset?.mascotState !== "idle") return;
      try {
        globalThis.document?.dispatchEvent?.(new CustomEvent("contaia:nora-greet"));
      } catch { /* Sin documento: no hay saludo. */ }
    });
    if (!video) continue;
    if (reducedMotion) {
      // Sin movimiento: solo la imagen fija, el vídeo no se descarga.
      mascot.classList?.add("is-still");
      continue;
    }
    if (!shouldAnimateMascot(mascot.dataset?.mascotState || "idle", { reducedMotion })) continue;
    const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
    if (typeof Observer === "function") {
      const observer = new Observer((entries, instance) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          syncMascotVideo(mascot, { matchMedia: matchMediaImpl });
          instance.unobserve?.(entry.target);
        }
      }, { rootMargin: "200px" });
      observer.observe(mascot);
    } else {
      syncMascotVideo(mascot, { matchMedia: matchMediaImpl });
    }
  }
}
