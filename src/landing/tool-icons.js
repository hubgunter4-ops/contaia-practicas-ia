// ContaIA · Iconos animados de herramientas (Bloque 8).
// Cada herramienta del flujo 1..7 lleva su icono en bucle corto, como
// "videoframe": SVG inline con animación CSS ligera, sin vídeos ni
// librerías nuevas. Nómina y Monitor fiscal usan la variante
// "en preparación": pulso suave y anillo punteado, sin prometer flujo
// (no hay check, ni balanza equilibrada, ni filas que se llenan).
// Todos son decorativos (aria-hidden) y se quedan estáticos con
// prefers-reduced-motion (regla en src/styles.css).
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
  // Nómina (en preparación): persona con anillo punteado de pulso suave.
  payroll: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><circle cx="32" cy="26" r="8"/><path d="M16 52a16 16 0 0 1 32 0"/>`,
  // Monitor (en preparación): escudo con anillo punteado de pulso suave.
  monitor: `<circle class="tool-anim-ring" cx="32" cy="32" r="24"/><path d="M32 14l14 5v11c0 10-6 16-14 20-8-4-14-10-14-20V19z"/>`,
});

export const TOOL_ANIMATED_ICON_IDS = Object.freeze(Object.keys(ICONS));

// En preparación: sin animación de flujo, solo pulso suave.
export const TOOL_ANIMATED_ICON_PREPARATION_IDS = Object.freeze(["payroll", "monitor"]);

export function toolAnimatedIconHTML(toolId) {
  const inner = ICONS[toolId];
  if (!inner) return "";
  const extraClass = TOOL_ANIMATED_ICON_PREPARATION_IDS.includes(toolId)
    ? "tool-anim-icon--preparation"
    : "";
  return ICON_WRAPPER(toolId, inner, extraClass);
}
