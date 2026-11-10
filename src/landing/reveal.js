// ContaIA · Reveal al hacer scroll (Bloque 8, estilo Resend).
// Las secciones de la landing oscura aparecen al entrar en el viewport
// (IntersectionObserver, margen inferior para adelantar la entrada).
// Con prefers-reduced-motion, sin IntersectionObserver o sin soporte,
// todo queda visible de inmediato: nunca se oculta contenido.
// El módulo es puro en la importación (sin acceso al DOM al cargar)
// para poder probarlo en Node, igual que src/mascot/nora-mascot.js.

function prefersReducedMotion(matchMediaImpl = globalThis.matchMedia) {
  try {
    return typeof matchMediaImpl === "function" && matchMediaImpl("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function revealAll(root) {
  for (const element of root.querySelectorAll("[data-reveal]:not(.is-visible)")) {
    element.classList?.add("is-visible");
  }
}

// Conecta los [data-reveal] ya renderizados en `root` (Document o Element).
// Idempotente: cada sección se observa una sola vez.
export function initPublicReveal(root = globalThis.document, { matchMedia: matchMediaImpl, IntersectionObserver: ObserverImpl } = {}) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  // La clase js-reveal activa el estado oculto en CSS: sin JS, nada
  // queda oculto y la landing se ve completa.
  const scope = root.documentElement ?? root;
  scope.classList?.add("js-reveal");
  const reducedMotion = prefersReducedMotion(matchMediaImpl);
  const pending = Array.from(root.querySelectorAll("[data-reveal]:not([data-reveal-init])"));
  for (const element of pending) element.dataset.revealInit = "true";
  if (reducedMotion || !pending.length) {
    revealAll(root);
    return;
  }
  const Observer = ObserverImpl ?? globalThis.IntersectionObserver;
  if (typeof Observer !== "function") {
    revealAll(root);
    return;
  }
  const observer = new Observer((entries, instance) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList?.add("is-visible");
      instance.unobserve?.(entry.target);
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  for (const element of pending) observer.observe(element);
}
