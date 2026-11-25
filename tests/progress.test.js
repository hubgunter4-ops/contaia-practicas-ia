import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { courseExamUnlocked, createPortfolioMarkdown, LAST_MODULE_ID, loadProgress, PROGRESS_STORAGE_KEY, resolveContinueCard, saveProgress } from "../src/progress.js";

function memoryStorage(initial = null) {
  let value = initial;
  return {
    getItem(key) { return key === PROGRESS_STORAGE_KEY ? value : null; },
    setItem(key, next) { if (key === PROGRESS_STORAGE_KEY) value = next; },
  };
}

test("guarda y recupera solo módulos y prácticas completados", () => {
  const storage = memoryStorage();
  const progress = {
    completedModules: ["modulo-01"], completedExercises: ["prompt"], activeModuleId: "modulo-02",
    coursePhaseIndex: 2, highestUnlockedPhase: 3, practiceStepIndex: 1, updatedAt: "2026-10-24T00:00:00.000Z",
  };
  assert.equal(saveProgress(progress, storage), true);
  assert.deepEqual(loadProgress(storage), { ...progress, classroomLessons: null });
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY))), ["completedModules", "completedExercises", "activeModuleId", "coursePhaseIndex", "highestUnlockedPhase", "practiceStepIndex", "updatedAt", "classroomLessons"]);
});

test("elimina IDs desconocidos y duplicados al guardar y leer", () => {
  const storage = memoryStorage();
  assert.equal(saveProgress({ completedModules: ["modulo-01", "ghost", "modulo-01"], completedExercises: ["prompt", "ghost"] }, storage), true);
  assert.deepEqual(loadProgress(storage), {
    completedModules: ["modulo-01"], completedExercises: ["prompt"], activeModuleId: null,
    coursePhaseIndex: 0, highestUnlockedPhase: 0, practiceStepIndex: 0, updatedAt: "", classroomLessons: null,
  });
});

test("JSON corrupto produce progreso vacío y no detiene la aplicación", () => {
  assert.deepEqual(loadProgress(memoryStorage("{")), {
    completedModules: [], completedExercises: [], activeModuleId: null,
    coursePhaseIndex: 0, highestUnlockedPhase: 0, practiceStepIndex: 0, updatedAt: "", classroomLessons: null,
  });
});

test("un almacenamiento que lanza errores falla de forma controlada", () => {
  const broken = { getItem() { throw new Error("sin acceso"); }, setItem() { throw new Error("sin espacio"); } };
  assert.deepEqual(loadProgress(broken), {
    completedModules: [], completedExercises: [], activeModuleId: null,
    coursePhaseIndex: 0, highestUnlockedPhase: 0, practiceStepIndex: 0, updatedAt: "", classroomLessons: null,
  });
  assert.equal(saveProgress({ completedModules: ["modulo-01"], completedExercises: [] }, broken), false);
});

test("el portafolio incluye estados e IDs válidos, pero excluye texto y selecciones", () => {
  const privateText = "RESPUESTA_PRIVADA_NO_EXPORTAR";
  const markdown = createPortfolioMarkdown({
    completedModules: ["modulo-01", "unknown"],
    completedExercises: ["prompt"],
    answers: { prompt: privateText },
    selections: { isr: "opcion-privada" },
  }, courseModules, exercises, "2026-10-07T12:00:00.000Z");

  assert.match(markdown, /\[x\] Módulo 1: Qué es la IA y qué es un prompt/);
  assert.match(markdown, /\[x\] Redacta un prompt contable útil/);
  assert.match(markdown, /1 de 10 módulos/);
  assert.doesNotMatch(markdown, new RegExp(privateText));
  assert.doesNotMatch(markdown, /opcion-privada/);
});

test("Fase 4: sin progreso, la tarjeta continúa con el primer módulo y la primera práctica", () => {
  const card = resolveContinueCard({}, courseModules, exercises);
  assert.equal(card.isEmpty, true);
  assert.equal(card.isComplete, false);
  assert.deepEqual([card.completedModules, card.totalModules], [0, 10]);
  assert.deepEqual([card.completedExercises, card.totalExercises], [0, 9]);
  assert.equal(card.nextModule.id, "modulo-01");
  assert.equal(card.nextExercise.id, "prompt");
  assert.equal(Object.isFrozen(card), true);
});

test("Fase 4: con progreso parcial, el módulo activo incompleto manda y la práctica es la primera pendiente", () => {
  const card = resolveContinueCard({
    completedModules: ["modulo-01", "modulo-02"],
    completedExercises: ["prompt", "clasificacion"],
    activeModuleId: "modulo-03",
  }, courseModules, exercises);
  assert.equal(card.isEmpty, false);
  assert.equal(card.isComplete, false);
  assert.deepEqual([card.completedModules, card.totalModules], [2, 10]);
  assert.deepEqual([card.completedExercises, card.totalExercises], [2, 9]);
  assert.equal(card.nextModule.id, "modulo-03");
  assert.equal(card.nextExercise.id, "conciliacion");
});

test("Fase 4: si el módulo activo ya está completo, el siguiente es el primer módulo pendiente", () => {
  const card = resolveContinueCard({
    completedModules: ["modulo-01"],
    completedExercises: [],
    activeModuleId: "modulo-01",
  }, courseModules, exercises);
  assert.equal(card.nextModule.id, "modulo-02");
});

test("Fase 4: con todo completo, el módulo es el último para repasar y no hay práctica siguiente", () => {
  const card = resolveContinueCard({
    completedModules: courseModules.map((module) => module.id),
    completedExercises: exercises.map((exercise) => exercise.id),
    activeModuleId: "modulo-10",
  }, courseModules, exercises);
  assert.equal(card.isComplete, true);
  assert.equal(card.nextModule.id, "modulo-10");
  assert.equal(card.nextExercise, null);
});

test("Examen: solo se desbloquea al completar el último módulo con los 10 terminados", () => {
  assert.equal(LAST_MODULE_ID, "modulo-10");
  const all = courseModules.map((module) => module.id);
  assert.equal(courseExamUnlocked({ completedModules: all }, courseModules), true);
  // Sin el último módulo, aunque falte solo ese, no se abre.
  assert.equal(courseExamUnlocked({ completedModules: all.slice(0, 9) }, courseModules), false);
  // Solo el último módulo, sin los demás, no basta: el curso no está terminado.
  assert.equal(courseExamUnlocked({ completedModules: ["modulo-10"] }, courseModules), false);
  // Las prácticas no desbloquean el examen ni lo bloquean: solo cuentan los módulos.
  assert.equal(courseExamUnlocked({ completedModules: all, completedExercises: [] }, courseModules), true);
  assert.equal(courseExamUnlocked({ completedModules: [], completedExercises: exercises.map((e) => e.id) }, courseModules), false);
});

test("Fase 4: los IDs desconocidos no cuentan en la tarjeta de continuación", () => {
  const card = resolveContinueCard({
    completedModules: ["modulo-01", "fantasma"],
    completedExercises: ["prompt", "fantasma"],
    activeModuleId: "fantasma",
  }, courseModules, exercises);
  assert.deepEqual([card.completedModules, card.totalModules], [1, 10]);
  assert.deepEqual([card.completedExercises, card.totalExercises], [1, 9]);
  assert.equal(card.nextModule.id, "modulo-02");
});
