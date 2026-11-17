// Alcance de escritorio (Bloque 61): la app de escritorio es SOLO las
// herramientas. El aula, la sección Aprende/clases, las lecciones y los
// videos de clases NO existen en el soft: quedan en la web
// (contaia.site y clases.contaia.site) y la app abre directamente en
// las herramientas. Este módulo concentra las decisiones para que el
// gating sea el mismo en el arranque, la barra, la navegación y los
// hashes; es puro (sin DOM ni red) para poder probarlo en Node.
//
// Las 9 herramientas son: Analizador CFDI, Nora (Asistente), Conciliación,
// Pólizas, Libro diario, DIOT, Papeles de trabajo y Monitor fiscal, más
// Nómina. La vista "tools" es el centro de herramientas (la portada de
// las 9). Las secciones excluidas son las del aula: "course" (aula y
// clases), "lab" (prácticas) y "study" (base de estudio).

// Secciones que la app de escritorio sí muestra.
export const DESKTOP_TOOL_SECTIONS = new Set([
  "tools",
  "cfdi",
  "advisor",
  "reconciliation",
  "journal",
  "ledger",
  "diot",
  "workpapers",
  "monitor",
  "payroll",
]);

// Secciones del aula: no existen en el soft.
export const DESKTOP_EXCLUDED_SECTIONS = new Set(["course", "lab", "study"]);

export function isDesktopToolSection(section) {
  return DESKTOP_TOOL_SECTIONS.has(section);
}

export function isDesktopExcludedSection(section) {
  return DESKTOP_EXCLUDED_SECTIONS.has(section);
}

// Sección efectiva en modo escritorio: una sección del aula se
// redirige a las herramientas; cualquier otra pasa tal cual. Un valor
// que no es texto también va a las herramientas (nunca a una vista
// desconocida).
export function desktopSectionFor(section) {
  if (typeof section !== "string" || !section) return "tools";
  return isDesktopExcludedSection(section) ? "tools" : section;
}

// Sección que abre una clase de herramienta en escritorio: la
// herramienta misma (su sección), no el aula. Si la sección no es una
// herramienta conocida, el centro de herramientas.
export function desktopToolClassSection(toolSection) {
  return isDesktopToolSection(toolSection) ? toolSection : "tools";
}
