// ContaIA · Reveal al hacer scroll (Bloque 8, estilo Resend; Bloque 14:
// difuminado real al aparecer).
// Las secciones de la landing oscura aparecen al entrar en el viewport
// (IntersectionObserver, margen inferior para adelantar la entrada) con
// un fundido que se va aclarando: opacidad + desenfoque que se disipan
// (el blur vive en CSS; aquí solo se añade la clase .is-visible).
// Con prefers-reduced-motion, sin IntersectionObserver o sin soporte,
// todo queda visible de inmediato: nunca se oculta contenido.
// data-reveal-delay="ms" (0–400) escalona la aparición de un elemento
// dentro de su sección (ficha, acciones) para que texto y opciones no
// aparezcan todos a la vez.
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
  for (const element of pending) {
    element.dataset.revealInit = "true";
    // Escalona la aparición (Bloque 14): solo si el elemento trae
    // data-reveal-delay; valores fuera de 0–400 ms se recortan.
    const delay = Number.parseInt(element.dataset?.revealDelay ?? "", 10);
    if (Number.isFinite(delay) && element.style) {
      element.style.transitionDelay = `${Math.min(400, Math.max(0, delay))}ms`;
    }
  }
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
