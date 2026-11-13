// Bloque 25: burbuja flotante global de Nora.
//
// La burbuja es la única entrada flotante a Nora en las páginas donde no
// existe otra: landing, fichas /descripcion/*, páginas de información,
// registro y las secciones de herramientas (CFDI, Pólizas, Conciliación,
// DIOT, Libro diario, Herramientas). No se muestra en tres casos:
// - El asistente ya está abierto (panel flotante o página completa).
// - Sección "advisor": el chat ya está abierto a pantalla completa.
// - Secciones de Aprende (course, lab, study): el panel persistente de
//   Nora ya ocupa la esquina inferior derecha y colapsa a un avatar
//   circular de Nora (64 px) que abre el mismo chat; una burbuja encima
//   lo taparía. Es el mismo acompañamiento, sin duplicar botones.
//
// Bloque 56: pulsar la burbuja ya no navega a la página completa del
// Asistente: abre el panel flotante en el mismo lugar (acción
// «open-panel»). La página completa sigue existiendo y se alcanza por la
// pestaña «Nora» y los enlaces data-section="advisor". La burbuja nunca
// inicia Anam por sí sola: abre el chat normal con Nora y el botón
// "Conectar avatar Anam" sigue viviendo dentro del panel (y de la página
// completa).
// Módulo puro (sin DOM ni red) para poder probarlo en Node.

export const NORA_BUBBLE_IMAGE = "/assets/nora/nora-idle.webp";

// Misma pregunta que dejaba la tarjeta inline del CFDI (Bloque 24); la
// burbuja la reutiliza cuando hay un análisis en curso.
export const NORA_BUBBLE_CFDI_PROMPT = "Ayúdame a interpretar el resultado del análisis CFDI. Calcula cualquier diferencia que identifiques y dime qué debo revisar primero.";

// Secciones donde el panel lateral persistente de Nora ya está montado.
const SECTIONS_WITH_TUTOR_PANEL = new Set(["course", "lab", "study"]);

export function shouldShowNoraBubble(section, { assistantOpen = false } = {}) {
  if (assistantOpen) return false; // El chat ya está abierto.
  if (!section) return true; // Páginas públicas: no hay panel de Nora.
  if (section === "advisor") return false; // El chat ya está abierto.
  return !SECTIONS_WITH_TUTOR_PANEL.has(section);
}

// Decide qué debe hacer el clic en la burbuja. El resumen CFDI que se
// prepara es el mismo `cfdi-summary-v1` depurado de siempre (conteos,
// importes y alertas; sin RFC, nombres, UUID, folios, archivo ni XML):
// la burbuja no relaja la regla DLP, solo cambia el punto de entrada.
// Quien no inició sesión va al diálogo de acceso; quien sí, abre el
// panel flotante en el mismo lugar, sin navegación.
export function resolveNoraBubbleAction({ loggedIn, section, hasCfdiAnalysis, assistantOpen = false } = {}) {
  if (assistantOpen) return "none";
  if (!loggedIn) return "open-auth";
  return "open-panel";
}

export function renderNoraBubble({ section = "", hasCfdiAnalysis = false, assistantOpen = false } = {}) {
  if (!shouldShowNoraBubble(section, { assistantOpen })) return "";
  const withCfdiContext = section === "cfdi" && hasCfdiAnalysis;
  const label = withCfdiContext
    ? "Pedir apoyo a Nora sobre este análisis CFDI"
    : "Abrir chat con Nora";
  return `<button type="button" class="nora-bubble" data-action="nora-bubble" data-nora-bubble-context="${withCfdiContext ? "cfdi" : "chat"}" aria-label="${label}" title="Pregunta a Nora"><img src="${NORA_BUBBLE_IMAGE}" alt="" aria-hidden="true" loading="lazy"/><span class="sr-only">${label}</span></button>`;
}
