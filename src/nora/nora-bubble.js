// Bloque 25: burbuja flotante global de Nora.
//
// La burbuja es la única entrada flotante a Nora en las páginas donde no
// existe otra: landing, fichas /descripcion/*, páginas de información,
// registro y las secciones de herramientas (CFDI, Pólizas, Conciliación,
// DIOT, Libro diario, Herramientas). No se muestra en dos casos:
// - Sección "advisor": el chat ya está abierto a pantalla completa.
// - Secciones de Aprende (course, lab, study): el panel persistente de
//   Nora ya ocupa la esquina inferior derecha y colapsa a un avatar
//   circular de Nora (64 px) que abre el mismo chat; una burbuja encima
//   lo taparía. Es el mismo acompañamiento, sin duplicar botones.
// La burbuja nunca inicia Anam por sí sola: abre el chat normal con Nora
// y el botón "Conectar avatar Anam" sigue viviendo dentro de esa página.
// Módulo puro (sin DOM ni red) para poder probarlo en Node.

export const NORA_BUBBLE_IMAGE = "/assets/nora/nora-idle.webp";

// Misma pregunta que dejaba la tarjeta inline del CFDI (Bloque 24); la
// burbuja la reutiliza cuando hay un análisis en curso.
export const NORA_BUBBLE_CFDI_PROMPT = "Ayúdame a interpretar el resultado del análisis CFDI. Calcula cualquier diferencia que identifiques y dime qué debo revisar primero.";

// Secciones donde el panel lateral persistente de Nora ya está montado.
const SECTIONS_WITH_TUTOR_PANEL = new Set(["course", "lab", "study"]);

export function shouldShowNoraBubble(section) {
  if (!section) return true; // Páginas públicas: no hay panel de Nora.
  if (section === "advisor") return false; // El chat ya está abierto.
  return !SECTIONS_WITH_TUTOR_PANEL.has(section);
}

// Decide qué debe hacer el clic en la burbuja. El resumen CFDI que se
// prepara es el mismo `cfdi-summary-v1` depurado de siempre (conteos,
// importes y alertas; sin RFC, nombres, UUID, folios, archivo ni XML):
// la burbuja no relaja la regla DLP, solo cambia el punto de entrada.
export function resolveNoraBubbleAction({ loggedIn, section, hasCfdiAnalysis }) {
  if (!loggedIn) return "open-auth";
  if (section === "cfdi" && hasCfdiAnalysis) return "open-cfdi-context";
  return "open-advisor";
}

export function renderNoraBubble({ section = "", hasCfdiAnalysis = false } = {}) {
  if (!shouldShowNoraBubble(section)) return "";
  const withCfdiContext = section === "cfdi" && hasCfdiAnalysis;
  const label = withCfdiContext
    ? "Pedir apoyo a Nora sobre este análisis CFDI"
    : "Abrir chat con Nora";
  return `<button type="button" class="nora-bubble" data-action="nora-bubble" data-nora-bubble-context="${withCfdiContext ? "cfdi" : "chat"}" aria-label="${label}" title="Pregunta a Nora"><img src="${NORA_BUBBLE_IMAGE}" alt="" aria-hidden="true" loading="lazy"/><span class="sr-only">${label}</span></button>`;
}
