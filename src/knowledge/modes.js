// Separación de modos de Nora: educativo (Aprende) vs herramientas (clientes reales)

export const NORA_MODES = Object.freeze(["educativo", "herramientas"]);
export const TOOLS_SECTIONS = Object.freeze(["cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "payroll", "tools", "downloads", "pagos"]);
export const APRENDE_SECTIONS = Object.freeze(["course", "lab", "study"]);

export function resolveNoraMode({ section = "", context = {}, returnSection = "" } = {}) {
  // Aprende siempre es educativo
  if (APRENDE_SECTIONS.includes(section)) return "educativo";
  if (APRENDE_SECTIONS.includes(context?.section)) return "educativo";
  // Modo explícito tiene prioridad si es válido
  if (context?.mode === "herramientas" || context?.mode === "educativo") return context.mode;
  if (context?.origin === "herramientas") return "herramientas";
  if (context?.origin === "aprende") return "educativo";
  if (context?.toolKey || context?.fiscalProfileId) return "herramientas";
  // Advisor: depende de dónde viene
  if (section === "advisor") {
    if (TOOLS_SECTIONS.includes(returnSection)) return "herramientas";
    if (APRENDE_SECTIONS.includes(returnSection)) return "educativo";
    // Sin origen claro: si hay perfil fiscal o herramienta, herramientas; si no, educativo abierto
    if (context?.fiscalProfileId || context?.toolKey) return "herramientas";
    return "educativo";
  }
  // Secciones de herramientas directas
  if (TOOLS_SECTIONS.includes(section)) return "herramientas";
  return "educativo";
}

export function modeConfig(mode) {
  if (mode === "herramientas") {
    return {
      mode: "herramientas",
      label: "Nora · Herramientas",
      description: "Apoyo operativo para trabajo con clientes reales. Requiere revisión humana.",
      coaching: false,
      allowDraft: true,
      requireHumanReview: true,
      kbMode: "herramientas",
      systemSuffix: " Estás en modo Herramientas para clientes reales: da pasos concretos, calcula totales y diferencias de inmediato, cita fundamento y vigencia, marca revisión humana requerida, pide régimen/ejercicio/periodo/moneda si falta, y deriva a un contador en ejercicio cuando el caso supera lo educativo. No afirmes fraude por anomalías.",
    };
  }
  return {
    mode: "educativo",
    label: "Nora · Aprende",
    description: "Tutora del curso con datos ficticios. Aprende con preguntas y práctica guiada.",
    coaching: true,
    allowDraft: true,
    requireHumanReview: false,
    kbMode: "educativo",
    systemSuffix: " Estás en modo educativo (Aprende): usa solo datos ficticios, pregunta antes de mostrar en práctica, corrige en 3 capas, y pide verificación de fuentes vigentes. No proceses datos reales.",
  };
}

export function isEducationalContext(context = {}) {
  return resolveNoraMode({ section: context.section, context }) === "educativo";
}
