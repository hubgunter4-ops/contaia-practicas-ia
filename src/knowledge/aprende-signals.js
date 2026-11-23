// Señales de Aprende para personalización sin exponer datos personales
// Solo se usan: módulo activo, fase, ejercicios completados, errores típicos

export function summarizeLearningContext({ moduleId, coursePhase, completedModules = [], completedExercises = [], typicalErrors = [] } = {}) {
  return {
    moduleId: moduleId || null,
    coursePhase: coursePhase || null,
    completedCount: Array.isArray(completedModules) ? completedModules.length : 0,
    exercisesCount: Array.isArray(completedExercises) ? completedExercises.length : 0,
    typicalErrors: Array.isArray(typicalErrors) ? typicalErrors.slice(0, 5) : [],
    // Nunca incluir notas, textos libres ni datos personales
  };
}

export function boostByModule(results, moduleId) {
  if (!moduleId) return results;
  return results.map((r) => ({
    ...r,
    score: r.score + (r.ficha.related?.includes(moduleId) ? 2 : 0),
  })).sort((a, b) => b.score - a.score);
}

export function suggestReview({ completedModules = [], totalModules = 10 } = {}) {
  const done = new Set(completedModules);
  if (done.size === 0) return "Empieza por el módulo 1: qué es la IA y qué es un prompt.";
  if (done.size >= totalModules) return "Ya completaste el curso: repasa los errores típicos y el examen.";
  return `Llevas ${done.size} de ${totalModules} módulos. Continúa con el siguiente pendiente.`;
}
