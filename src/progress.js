import { courseModules } from "./course.js";
import { exercises } from "./exercises.js";

export const PROGRESS_STORAGE_KEY = "contaia.progress.v1";

// Regla del examen: el examen solo aparece cuando se termina el curso,
// y el cambio que lo desbloquea es marcar como completado el último
// módulo (modulo-10). No lo desbloquea completar un módulo anterior ni
// una práctica: solo se registra el cambio del último módulo, y solo
// cuenta si los otros 9 módulos también están completados.
export const LAST_MODULE_ID = "modulo-10";

export function courseExamUnlocked(progress, moduleList = courseModules) {
  const sanitized = normalizeProgress(
    progress,
    new Set(moduleList.map((module) => module.id)),
    new Set(),
  );
  const completed = new Set(sanitized.completedModules);
  if (!completed.has(LAST_MODULE_ID)) return false;
  return moduleList.length > 0 && moduleList.every((module) => completed.has(module.id));
}

const validModuleIds = new Set(courseModules.map((module) => module.id));
const validExerciseIds = new Set(exercises.map((exercise) => exercise.id));
const emptyProgress = () => ({
  completedModules: [], completedExercises: [], activeModuleId: null,
  coursePhaseIndex: 0, highestUnlockedPhase: 0, practiceStepIndex: 0, updatedAt: "",
  // F-01: lecciones del aula marcadas como hechas (ids `${modulo}-apertura`,
  // `-instrucciones`, `-sesion`, `-practica`, `-cierre`). Las notas y los
  // textos del laboratorio NO se sincronizan: quedan solo en el dispositivo.
  // `null` significa "sin información" (snapshot anterior al cambio): al
  // restaurar no se tocan las lecciones guardadas localmente. `[]` es un
  // avance explícitamente vacío (por ejemplo, tras reiniciar el curso).
  classroomLessons: null,
});

function cleanIds(values, allowedIds) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((id) => typeof id === "string" && allowedIds.has(id)))];
}

// Ids de lección del aula: kebab-case corto, sin espacios ni caracteres de
// control. Cuando se pasa el conjunto de lecciones conocidas, solo se
// aceptan sus ids; sin él, solo se valida el formato. `null`/`undefined`
// se conservan como `null` ("sin información") para no borrar las
// lecciones locales de snapshots anteriores al cambio.
function cleanClassroomLessons(values, allowedIds = null) {
  if (values === undefined || values === null) return null;
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((id) => typeof id === "string"
    && /^[a-z0-9][a-z0-9-]{0,119}$/.test(id)
    && (!allowedIds || allowedIds.has(id))))];
}

export function normalizeProgress(progress, moduleIds = validModuleIds, exerciseIds = validExerciseIds, classroomLessonIds = null) {
  const source = progress && typeof progress === "object" ? progress : {};
  const activeModuleId = typeof source.activeModuleId === "string" && moduleIds.has(source.activeModuleId) ? source.activeModuleId : null;
  const integerOrZero = (value) => Number.isInteger(value) && value >= 0 ? value : 0;
  const coursePhaseIndex = Math.min(integerOrZero(source.coursePhaseIndex), 4);
  const highestUnlockedPhase = Math.min(Math.max(integerOrZero(source.highestUnlockedPhase), coursePhaseIndex), 4);
  return {
    completedModules: cleanIds(source.completedModules, moduleIds),
    completedExercises: cleanIds(source.completedExercises, exerciseIds),
    activeModuleId,
    coursePhaseIndex,
    highestUnlockedPhase,
    practiceStepIndex: integerOrZero(source.practiceStepIndex),
    updatedAt: typeof source.updatedAt === "string" && Number.isFinite(Date.parse(source.updatedAt)) ? source.updatedAt : "",
    classroomLessons: cleanClassroomLessons(source.classroomLessons, classroomLessonIds),
  };
}

// Fase 4 — "Continúa donde lo dejaste": resuelve la siguiente parada de
// la ruta (módulo y práctica) a partir del progreso real. Solo usa
// módulos y prácticas ya registrados: los ids desconocidos se descartan
// en normalizeProgress. Sin progreso, el siguiente módulo es el primero
// y la siguiente práctica es la primera; con todo completo, el módulo
// es el último (para repasar) y no hay práctica siguiente.
export function resolveContinueCard(progress, moduleList = courseModules, exerciseList = exercises) {
  const sanitized = normalizeProgress(
    progress,
    new Set(moduleList.map((module) => module.id)),
    new Set(exerciseList.map((exercise) => exercise.id)),
  );
  const completedModuleIds = new Set(sanitized.completedModules);
  const completedExerciseIds = new Set(sanitized.completedExercises);
  const activeModule = moduleList.find((module) => module.id === sanitized.activeModuleId);
  const nextModule = (activeModule && !completedModuleIds.has(activeModule.id) ? activeModule : null)
    ?? moduleList.find((module) => !completedModuleIds.has(module.id))
    ?? moduleList.at(-1) ?? null;
  const nextExercise = exerciseList.find((exercise) => !completedExerciseIds.has(exercise.id)) ?? null;
  const isEmpty = sanitized.completedModules.length === 0 && sanitized.completedExercises.length === 0 && !sanitized.activeModuleId;
  const isComplete = moduleList.length > 0 && moduleList.every((module) => completedModuleIds.has(module.id))
    && exerciseList.length > 0 && exerciseList.every((exercise) => completedExerciseIds.has(exercise.id));
  return Object.freeze({
    completedModules: sanitized.completedModules.length,
    totalModules: moduleList.length,
    completedExercises: sanitized.completedExercises.length,
    totalExercises: exerciseList.length,
    nextModule: nextModule ? Object.freeze({ id: nextModule.id, week: nextModule.week, title: nextModule.title }) : null,
    nextExercise: nextExercise ? Object.freeze({ id: nextExercise.id, title: nextExercise.title }) : null,
    isEmpty,
    isComplete,
  });
}

export function loadProgress(storage) {
  try {
    const serialized = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!serialized) return emptyProgress();
    return normalizeProgress(JSON.parse(serialized));
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(progress, storage) {
  const sanitized = normalizeProgress(progress);
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export function createPortfolioMarkdown(progress, modules, practiceExercises, generatedAt = new Date()) {
  const moduleIds = new Set(modules.map((module) => module.id));
  const exerciseIds = new Set(practiceExercises.map((exercise) => exercise.id));
  const sanitized = normalizeProgress(progress, moduleIds, exerciseIds);
  const date = generatedAt instanceof Date ? generatedAt : new Date(generatedAt);
  const dateLabel = Number.isNaN(date.valueOf()) ? String(generatedAt) : date.toISOString();
  const completedModules = new Set(sanitized.completedModules);
  const completedExercises = new Set(sanitized.completedExercises);
  const moduleRows = modules.map((module) => `- [${completedModules.has(module.id) ? "x" : " "}] Módulo ${module.week}: ${module.title}`).join("\n");
  const exerciseRows = practiceExercises.map((exercise) => `- [${completedExercises.has(exercise.id) ? "x" : " "}] ${exercise.title}`).join("\n");

  return [
    "# Portafolio de avance — Laboratorio ContaIA",
    "",
    `Generado: ${dateLabel}`,
    "",
    "## Módulos del curso",
    moduleRows,
    "",
    "## Prácticas del laboratorio",
    exerciseRows,
    "",
    `Avance: ${completedModules.size} de ${modules.length} módulos y ${completedExercises.size} de ${practiceExercises.length} prácticas completados.`,
    "",
  ].join("\n");
}
