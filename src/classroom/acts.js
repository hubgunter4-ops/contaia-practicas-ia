// ContaIA · Los 3 actos de identidad del curso (Bloque D / 40).
//
// El plan (§04) reagrupa los 10 módulos en 3 actos de identidad —
// Sobrevivir, Operar y Dominar — cada uno con un hito de salida que el
// alumno puede mostrar. El orden técnico de los módulos no se toca; lo
// que cambia es su agrupación, su nombre público y su hito.
//
// El mapeo del plan no corresponde al temario vigente (sus etiquetas —
// Fundamentos y e.firma, RESICO, CFDI 4.0, IVA, Pólizas y Libro diario,
// DIOT, Papeles de trabajo, Sueldos y nómina, Declaración anual — no
// son módulos reales). Como en el Bloque A, se ajusta el mapeo, no la
// idea: cada acto agrupa módulos reales consecutivos y cierra con un
// producto real del alumno, tomado de los `deliverable` de sus módulos
// en `src/course.js`, nunca solo con teoría acumulada.
//
// Acto I (01–03, fundamentos): el hito y la frase son los ajustados y
// confirmados en el Bloque A. Acto II (04–07, el mes de práctica):
// clasificar, conciliar, revisar y reportar. Acto III (08–10, el
// cierre): documentar una anomalía y entregar el flujo gobernado del
// proyecto integrador, listo para revisión profesional.

/**
 * Umbral de reentrada: volver tras más de 24 h sin actuar es «volver
 * tras días fuera». Es el mismo umbral que la frase de resistencia de
 * regreso del Bloque C; vive aquí para no importar el tutor.
 */
export const REENTRY_AFTER_MS = 24 * 60 * 60 * 1000;

/** Las 5 fases, en el mismo orden que CLASSROOM_PHASES (classroom.js). */
export const COURSE_PHASES = Object.freeze([
  Object.freeze({ id: "activate", label: "Activación" }),
  Object.freeze({ id: "concept", label: "Concepto" }),
  Object.freeze({ id: "practice", label: "Práctica guiada" }),
  Object.freeze({ id: "review", label: "Revisión" }),
  Object.freeze({ id: "close", label: "Cierre" }),
]);

export const COURSE_ACTS = Object.freeze([
  Object.freeze({
    id: "sobrevivir",
    number: 1,
    label: "Sobrevivir",
    moduleIds: Object.freeze(["modulo-01", "modulo-02", "modulo-03"]),
    milestone: "Tu primera plantilla de prompt revisada con criterios visibles y tu checklist de privacidad antes de compartir nada.",
    identity: "Ya sé pedirle a la IA y proteger mis datos.",
    deliverable: "Plantilla de prompt revisada y checklist de privacidad",
  }),
  Object.freeze({
    id: "operar",
    number: 2,
    label: "Operar",
    moduleIds: Object.freeze(["modulo-04", "modulo-05", "modulo-06", "modulo-07"]),
    milestone: "Un mes de práctica cerrado: datos ordenados y clasificados, conciliación documentada, revisión con hipótesis y reporte ejecutivo de una página.",
    identity: "Llevo mi contabilidad, no la persigo.",
    deliverable: "Mes cerrado: clasificación, conciliación, revisión y reporte",
  }),
  Object.freeze({
    id: "dominar",
    number: 3,
    label: "Dominar",
    moduleIds: Object.freeze(["modulo-08", "modulo-09", "modulo-10"]),
    milestone: "Tu cierre de práctica: una anomalía documentada con su evidencia pendiente y tu flujo gobernado con resumen ejecutivo, listos para revisión profesional.",
    identity: "Puedo cobrar por esto.",
    deliverable: "Ficha de anomalía y flujo gobernado con resumen ejecutivo",
  }),
]);

/** Acto al que pertenece un módulo, o null si no está en ningún acto. */
export function actForModuleId(moduleId) {
  return COURSE_ACTS.find((act) => act.moduleIds.includes(moduleId)) ?? null;
}

/** Avance de un acto: cuántas de sus clases están completadas. */
export function actProgress(act, completedModules) {
  const completed = act.moduleIds.filter((id) => completedModules?.has?.(id));
  return {
    completed: completed.length,
    total: act.moduleIds.length,
    remainingIds: act.moduleIds.filter((id) => !completedModules?.has?.(id)),
    complete: completed.length === act.moduleIds.length,
  };
}

/**
 * Acto en curso: el de la siguiente clase sin completar; si todas están
 * completadas, el último acto (el alumno repasa). Nunca lanza.
 */
export function currentAct(modules, completedModules, activeModuleId) {
  const next = (modules ?? []).find((module) => !completedModules?.has?.(module.id));
  const targetId = next?.id ?? activeModuleId ?? modules?.at?.(-1)?.id;
  return actForModuleId(targetId) ?? COURSE_ACTS.at(-1);
}

// Acciones de 10 minutos por fase: el siguiente paso concreto que el
// alumno puede hacer al volver. Son las acciones de la plantilla (no
// contenido nuevo): en la práctica, el paso real de la guía del módulo.
const NEXT_STEP_BY_PHASE = Object.freeze({
  activate: "Empieza la clase: responde la pregunta guía con lo que ya sabes y anota qué te gustaría poder hacer al terminar.",
  concept: "Elige cuál de las dos peticiones dice qué observar y con qué datos.",
  review: "Desarma el error típico: encuentra qué fila está mal y por qué se comete.",
  close: "Escribe tu huella en una línea y confirma la clase completada.",
});

function clampPhaseIndex(index) {
  const parsed = Number.isInteger(index) ? index : 0;
  return Math.min(Math.max(parsed, 0), COURSE_PHASES.length - 1);
}

/**
 * Siguiente paso de 10 minutos al volver: dónde se quedó el alumno y
 * qué hacer ahora. `resumed` es false cuando la clase activa ya está
 * completada y el paso apunta a la siguiente sin completar. Siempre
 * devuelve un paso (la última clase para repasar cuando todo está
 * completo). Nunca lanza.
 */
export function nextStepFor(modules, { activeModuleId, coursePhaseIndex = 0, practiceStepIndex = 0, completedModules } = {}) {
  const list = Array.isArray(modules) ? modules : [];
  const active = list.find((module) => module.id === activeModuleId) ?? list[0];
  if (!active) return null;
  const resumed = !completedModules?.has?.(active.id);
  const target = resumed
    ? active
    : (list.find((module) => !completedModules?.has?.(module.id)) ?? list.at(-1));
  const phaseIndex = resumed ? clampPhaseIndex(coursePhaseIndex) : 0;
  const phase = COURSE_PHASES[phaseIndex];
  const steps = Array.isArray(target.guide?.steps) ? target.guide.steps : [];
  const stepIndex = steps.length ? Math.min(Math.max(Number.isInteger(practiceStepIndex) ? practiceStepIndex : 0, 0), steps.length - 1) : 0;
  const action = phase.id === "practice"
    ? (steps.length ? `Haz el paso ${stepIndex + 1} de ${steps.length}: ${steps[stepIndex]}` : "Haz el primer paso de la práctica con tu material ficticio.")
    : NEXT_STEP_BY_PHASE[phase.id];
  return {
    moduleId: target.id,
    moduleTitle: target.title,
    moduleWeek: target.week,
    phaseId: phase.id,
    phaseLabel: phase.label,
    action,
    minutes: 10,
    resumed,
  };
}

/**
 * ¿Mostrar la pantalla de reentrada? Solo cuando hay avance guardado
 * (una clase completada o una fase en curso) y la última acción
 * guardada fue hace más de 24 h. Sin `updatedAt` válido, nunca.
 */
export function shouldShowReentry({ updatedAt, completedCount = 0, coursePhaseIndex = 0, now = Date.now() } = {}) {
  if (typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))) return false;
  if (now - Date.parse(updatedAt) <= REENTRY_AFTER_MS) return false;
  return completedCount > 0 || coursePhaseIndex > 0;
}
