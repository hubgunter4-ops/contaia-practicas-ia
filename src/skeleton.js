// Skeletons reutilizables de ContaIA (Bloque 3).
//
// Solo devuelven HTML: bloques genéricos (líneas, tarjetas, círculos) sin
// cifras ni textos inventados. No hacen llamadas de red ni leen el DOM, así
// que se pueden probar con `node --test` sin navegador.
//
// Accesibilidad: cada skeleton va dentro de `skeletonWrap()`, que marca el
// contenedor con `aria-busy="true"` y esconde las formas con
// `aria-hidden="true"` (más un texto "Cargando…" solo para lector de
// pantalla). Al resolver la carga, el código que renderiza sustituye el
// innerHTML del contenedor por el contenido real: no quedan skeletons
// huérfanos. La animación se apaga con `prefers-reduced-motion` en CSS
// (ver `.skeleton` en src/styles.css).

const line = (width = "100%") =>
  `<span class="skeleton skeleton-line" style="--sk-w:${width}"></span>`;

const circle = (size = 40) =>
  `<span class="skeleton skeleton-circle" style="--sk-size:${size}px"></span>`;

const block = (height = 72) =>
  `<span class="skeleton skeleton-block" style="--sk-h:${height}px"></span>`;

/** Contenedor de carga: aria-busy en el contenedor, formas ocultas a SR. */
export function skeletonWrap(inner, { slowNote = false } = {}) {
  return `<div class="skeleton-wrap" aria-busy="true" data-testid="skeleton"><span class="sr-only">Cargando…</span><div class="skeleton-shapes" aria-hidden="true">${inner}</div>${slowNote ? skeletonSlowNote() : ""}</div>`;
}

/**
 * Nota de espera larga (D-02): solo se ve si la carga sigue tras 5 s.
 * La visibilidad la controla el CSS (`.skeleton-slow-note`): aparece con
 * un retraso de 5 s y es visible de inmediato con
 * `prefers-reduced-motion`. Nunca sustituye al contenido ni al error: el
 * código que renderiza sustituye todo el contenedor al resolver.
 */
export function skeletonSlowNote() {
  return `<p class="skeleton-slow-note" role="status">Preparando tu espacio…</p>`;
}

/** Fila genérica de lista: círculo + dos líneas (módulos, historial, etc.). */
export function skeletonList(count = 5, options = {}) {
  const rows = Array.from({ length: Math.max(1, count) }, () =>
    `<div class="skeleton-row">${circle(36)}<div class="skeleton-stack">${line("55%")}${line("85%")}</div></div>`).join("");
  return skeletonWrap(`<div class="skeleton-list">${rows}</div>`, options);
}

/** Alias semántico: lista de módulos del curso / aula. */
export function skeletonModuleList(count = 5, options = {}) {
  return skeletonList(count, options);
}

/** Tarjetas genéricas (fichas de la base de estudio). */
export function skeletonStudyList(count = 3, options = {}) {
  const cards = Array.from({ length: Math.max(1, count) }, () =>
    `<div class="skeleton-card">${line("35%")}${line("70%")}${line("95%")}${line("60%")}</div>`).join("");
  return skeletonWrap(`<div class="skeleton-cards">${cards}</div>`, options);
}

/** Hero de arranque: título, líneas de texto y botón. */
export function skeletonHero() {
  return skeletonWrap(heroInner());
}

function heroInner() {
  return `<div class="skeleton-hero">${line("70%")}${line("45%")}${line("90%")}${line("80%")}<span class="skeleton skeleton-cta"></span></div>`;
}

/** Landing completa: hero + tarjetas Aprende/Herramientas + FAQ. */
export function skeletonLanding() {
  const cards = `<div class="skeleton-cards">${`<div class="skeleton-card">${line("40%")}${line("75%")}${line("90%")}</div>`.repeat(2)}</div>`;
  const faq = `<div class="skeleton-stack">${line("60%")}${line("85%")}${line("55%")}${line("80%")}</div>`;
  return skeletonWrap(`<div class="skeleton-landing">${heroInner()}${cards}${faq}</div>`);
}

/** Burbuja de chat de Nora mientras responde (mensaje streaming vacío). */
export function skeletonChatBubble() {
  return skeletonWrap(chatBubbleInner());
}

function chatBubbleInner() {
  return `<div class="skeleton-bubble">${circle(36)}<div class="skeleton-stack">${line("65%")}${line("90%")}${line("45%")}</div></div>`;
}

/** Panel de Nora mientras `configState === "loading"`. */
export function skeletonTutorPanel() {
  return skeletonWrap(`<div class="skeleton-tutor"><div class="skeleton-row">${circle(44)}<div class="skeleton-stack">${line("40%")}${line("65%")}</div></div>${chatBubbleInner()}${chatBubbleInner()}</div>`);
}

/** Tabla de resultados: filas con varias columnas genéricas. */
export function skeletonTable(count = 4) {
  return skeletonWrap(tableInner(count));
}

function tableInner(count = 4) {
  const rows = Array.from({ length: Math.max(1, count) }, () =>
    `<div class="skeleton-table-row">${line("30%")}${line("45%")}${line("20%")}</div>`).join("");
  return `<div class="skeleton-table">${rows}</div>`;
}

/** Resultados CFDI: tarjetas resumen + tabla. */
export function skeletonCfdiResults() {
  const cards = `<div class="skeleton-summary">${block(64)}${block(64)}${block(64)}</div>`;
  return skeletonWrap(`<div class="skeleton-cfdi">${cards}${tableInner(4)}</div>`);
}

/** Progreso del curso en la home: track + ruta de módulos. */
export function skeletonProgress(options = {}) {
  return skeletonWrap(`<div class="skeleton-progress"><div class="skeleton-stack">${line("35%")}${line("25%")}</div><span class="skeleton skeleton-track"></span><div class="skeleton-list">${Array.from({ length: 4 }, () =>
    `<div class="skeleton-row">${circle(28)}<div class="skeleton-stack">${line("50%")}</div></div>`).join("")}</div></div>`, options);
}
