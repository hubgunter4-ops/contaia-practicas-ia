import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { buildClassroomScene, CLASSROOM_PHASES, renderClassroom } from "../src/classroom.js";
import { problemTitleFor } from "../src/classroom/moments.js";
import {
  COURSE_ACTS, COURSE_PHASES, REENTRY_AFTER_MS, actForModuleId, actProgress,
  currentAct, nextStepFor, shouldShowReentry,
} from "../src/classroom/acts.js";

const HOUR = 60 * 60 * 1000;
const hoursAgo = (hours) => new Date(Date.now() - hours * HOUR).toISOString();

const fakeState = ({
  moduleId = "modulo-01", phaseIndex = 0, highest = 0, footprints = {},
  completed = [], progressUpdatedAt = "", reentryDismissed = false,
} = {}) => ({
  activeModuleId: moduleId,
  coursePhaseIndex: phaseIndex,
  highestUnlockedPhase: highest,
  practiceStepIndex: 0,
  completedModules: new Set(completed),
  classroomFootprints: footprints,
  classroomConceptChoice: null,
  classroomErrorChoice: null,
  progressUpdatedAt,
  classroomReentryDismissed: reentryDismissed,
  tutor: { avatarState: "idle", voiceEnabled: false },
  storageWarning: "",
});

const render = (options) => renderClassroom({
  modules: courseModules,
  exercises,
  state: fakeState(options),
  onboarding: "",
  glossary: "",
  assetPath: (file) => `/assets/nora/${file}`,
  avatarLabel: "Nora está lista.",
  voiceSupported: false,
  anam: { status: "idle", error: "" },
});

test("los 3 actos agrupan los 10 módulos reales, una sola vez y en orden", () => {
  assert.equal(COURSE_ACTS.length, 3);
  assert.deepEqual(COURSE_ACTS.map(({ id }) => id), ["sobrevivir", "operar", "dominar"]);
  assert.deepEqual(COURSE_ACTS.map(({ label }) => label), ["Sobrevivir", "Operar", "Dominar"]);
  const grouped = COURSE_ACTS.flatMap((act) => act.moduleIds);
  assert.deepEqual(grouped, courseModules.map(({ id }) => id));
  assert.equal(new Set(grouped).size, 10);
  for (const act of COURSE_ACTS) {
    assert.ok(act.milestone.length > 20, `${act.id} necesita un hito nombrable`);
    assert.ok(act.identity.length > 5, `${act.id} necesita una frase de identidad`);
    assert.ok(act.deliverable.length > 5, `${act.id} necesita un producto de salida`);
  }
});

test("cada acto cierra con un producto real del alumno, tomado de los deliverable de sus módulos", () => {
  // Acto I: la plantilla revisada (02) y el checklist de privacidad (03).
  assert.match(COURSE_ACTS[0].milestone, /plantilla de prompt revisada/);
  assert.match(COURSE_ACTS[0].milestone, /checklist de privacidad/);
  assert.match(COURSE_ACTS[0].identity, /Ya sé pedirle a la IA y proteger mis datos/);
  // Acto II: clasificar (04), conciliar (05), revisar (06), reportar (07).
  assert.match(COURSE_ACTS[1].milestone, /conciliación documentada/);
  assert.match(COURSE_ACTS[1].milestone, /reporte ejecutivo/);
  assert.match(COURSE_ACTS[1].identity, /Llevo mi contabilidad, no la persigo/);
  // Acto III: anomalía (08) y flujo gobernado del integrador (10).
  assert.match(COURSE_ACTS[2].milestone, /anomalía documentada/);
  assert.match(COURSE_ACTS[2].milestone, /flujo gobernado/);
  assert.match(COURSE_ACTS[2].identity, /Puedo cobrar por esto/);
  for (const act of COURSE_ACTS) {
    for (const moduleId of act.moduleIds) {
      const module = courseModules.find((candidate) => candidate.id === moduleId);
      assert.ok(module, `${moduleId} existe en el curso`);
      assert.ok(module.guide?.deliverable, `${moduleId} tiene un producto de salida`);
    }
  }
});

test("actForModuleId, actProgress y currentAct siguen el avance real", () => {
  assert.equal(actForModuleId("modulo-01").id, "sobrevivir");
  assert.equal(actForModuleId("modulo-04").id, "operar");
  assert.equal(actForModuleId("modulo-08").id, "dominar");
  assert.equal(actForModuleId("modulo-99"), null);
  const none = new Set();
  assert.deepEqual(actProgress(COURSE_ACTS[0], none), { completed: 0, total: 3, remainingIds: ["modulo-01", "modulo-02", "modulo-03"], complete: false });
  const two = new Set(["modulo-01", "modulo-02"]);
  assert.deepEqual(actProgress(COURSE_ACTS[0], two).remainingIds, ["modulo-03"]);
  assert.equal(actProgress(COURSE_ACTS[0], new Set(["modulo-01", "modulo-02", "modulo-03"])).complete, true);
  assert.equal(currentAct(courseModules, none, "modulo-01").id, "sobrevivir");
  assert.equal(currentAct(courseModules, new Set(["modulo-01", "modulo-02", "modulo-03"]), "modulo-04").id, "operar");
  assert.equal(currentAct(courseModules, new Set(courseModules.map(({ id }) => id)), "modulo-10").id, "dominar");
});

test("las fases de acts.js no se desvían de las fases del aula", () => {
  // Guardia contra la deriva: acts.js duplica las etiquetas para no
  // importar classroom.js (ciclo); si cambian en un lado, este test lo
  // detecta.
  assert.deepEqual(
    COURSE_PHASES.map(({ id }) => id),
    CLASSROOM_PHASES.map(({ id }) => id),
  );
  assert.deepEqual(
    COURSE_PHASES.map(({ label }) => label),
    CLASSROOM_PHASES.map(({ label }) => label),
  );
});

test("nextStepFor da siempre un paso de 10 minutos, con la acción de la fase", () => {
  const base = { activeModuleId: "modulo-04", completedModules: new Set(["modulo-01", "modulo-02", "modulo-03"]) };
  const activate = nextStepFor(courseModules, { ...base, coursePhaseIndex: 0 });
  assert.equal(activate.moduleId, "modulo-04");
  assert.equal(activate.phaseLabel, "Activación");
  assert.equal(activate.minutes, 10);
  assert.match(activate.action, /pregunta guía/);
  assert.equal(activate.resumed, true);
  const concept = nextStepFor(courseModules, { ...base, coursePhaseIndex: 1 });
  assert.equal(concept.phaseLabel, "Concepto");
  assert.match(concept.action, /cuál de las dos peticiones/);
  const practice = nextStepFor(courseModules, { ...base, coursePhaseIndex: 2, practiceStepIndex: 1 });
  assert.equal(practice.phaseLabel, "Práctica guiada");
  assert.match(practice.action, /paso 2 de 3/);
  assert.ok(practice.action.includes(courseModules[3].guide.steps[1]));
  const review = nextStepFor(courseModules, { ...base, coursePhaseIndex: 3 });
  assert.match(review.action, /error típico/);
  const close = nextStepFor(courseModules, { ...base, coursePhaseIndex: 4 });
  assert.match(close.action, /huella/);
  // Clase activa ya completada: el paso apunta a la siguiente sin completar.
  const next = nextStepFor(courseModules, { activeModuleId: "modulo-03", coursePhaseIndex: 4, completedModules: new Set(["modulo-01", "modulo-02", "modulo-03"]) });
  assert.equal(next.moduleId, "modulo-04");
  assert.equal(next.resumed, false);
  // Todo completo: repasar la última, sin inventar una clase nueva.
  const allDone = nextStepFor(courseModules, { activeModuleId: "modulo-10", completedModules: new Set(courseModules.map(({ id }) => id)) });
  assert.equal(allDone.moduleId, "modulo-10");
  assert.equal(allDone.resumed, false);
});

test("shouldShowReentry solo tras más de 24 h con avance guardado", () => {
  assert.equal(REENTRY_AFTER_MS, 24 * HOUR);
  assert.equal(shouldShowReentry({ updatedAt: "", completedCount: 3 }), false);
  assert.equal(shouldShowReentry({ updatedAt: "no es una fecha", completedCount: 3 }), false);
  assert.equal(shouldShowReentry({ updatedAt: hoursAgo(1), completedCount: 3, coursePhaseIndex: 2 }), false);
  assert.equal(shouldShowReentry({ updatedAt: hoursAgo(23), completedCount: 3 }), false);
  assert.equal(shouldShowReentry({ updatedAt: hoursAgo(25), completedCount: 1 }), true);
  assert.equal(shouldShowReentry({ updatedAt: hoursAgo(25), completedCount: 0, coursePhaseIndex: 2 }), true);
  assert.equal(shouldShowReentry({ updatedAt: hoursAgo(25), completedCount: 0, coursePhaseIndex: 0 }), false);
});

test("problemTitleFor: títulos-problema aprobados de 02 y 03, nada inventado para el resto", () => {
  assert.deepEqual(problemTitleFor("modulo-02"), {
    problemTitle: "\"Haz un prompt mejor\" no es una instrucción",
    problemSubtitle: "Diseño de instrucciones contables: contexto, datos, tarea, formato, restricciones y verificación.",
  });
  assert.deepEqual(problemTitleFor("modulo-03"), {
    problemTitle: "La herramienta te pide la nómina. ¿Se la das?",
    problemSubtitle: "Herramientas, privacidad y uso seguro: qué datos nunca se comparten.",
  });
  // La 01 vive en su guion completo, no en este mapa.
  assert.equal(problemTitleFor("modulo-01"), null);
  for (const module of courseModules.slice(3)) {
    assert.equal(problemTitleFor(module.id), null, `${module.id} sigue con su título técnico`);
  }
});

test("la portada muestra el acto en curso, su hito y lo que falta", () => {
  const html = render({});
  assert.match(html, /data-testid="classroom-act-cover"/);
  assert.match(html, /ACTO 01 DE 03 · SOBREVIVIR/);
  assert.match(html, /Ya sé pedirle a la IA y proteger mis datos/);
  assert.match(html, /plantilla de prompt revisada con criterios visibles/);
  assert.match(html, /Te faltan 3 de 3 clases/);
  // Las clases del acto con su título-problema donde existe guion o
  // título aprobado, y su estado.
  assert.match(html, /Le pediste ayuda a la IA/);
  assert.match(html, /Haz un prompt mejor/);
  assert.match(html, /La herramienta te pide la nómina/);
  // Los otros actos se muestran compactos, con su hito.
  assert.match(html, /ACTO 02 · OPERAR/);
  assert.match(html, /ACTO 03 · DOMINAR/);
  assert.match(html, /Llevo mi contabilidad, no la persigo/);
  assert.match(html, /Puedo cobrar por esto/);
});

test("la portada avanza de acto cuando se completan las clases del anterior", () => {
  const html = render({ completed: ["modulo-01", "modulo-02", "modulo-03"], moduleId: "modulo-04" });
  assert.match(html, /ACTO 02 DE 03 · OPERAR/);
  assert.match(html, /Un mes de práctica cerrado/);
  assert.match(html, /Te faltan 4 de 4 clases/);
  assert.match(html, /Preparación de datos y clasificación/);
  const done = render({ completed: courseModules.map(({ id }) => id), moduleId: "modulo-10" });
  assert.match(done, /ACTO 03 DE 03 · DOMINAR/);
  assert.match(done, /Acto completado/);
});

test("el encabezado de la clase 02 usa su título-problema aprobado", () => {
  const html = render({ moduleId: "modulo-02" });
  assert.match(html, /<h2 id="classroom-module-title">&quot;Haz un prompt mejor&quot; no es una instrucción<\/h2>/);
  assert.match(html, /Diseño de instrucciones contables: contexto, datos, tarea, formato, restricciones y verificación/);
  const third = render({ moduleId: "modulo-03" });
  assert.match(third, /La herramienta te pide la nómina\. ¿Se la das\?/);
  const fourth = render({ moduleId: "modulo-04" });
  assert.match(fourth, /<h2 id="classroom-module-title">Preparación de datos y clasificación<\/h2>/);
});

test("la reentrada aparece tras días fuera, con dónde se quedó, huella y paso de 10 minutos", () => {
  const footprints = {
    "modulo-01": { footprint: "Ahora sé explicar qué es un prompt.", openQuestion: "¿Qué partes tiene que tener un prompt?", savedAt: hoursAgo(72) },
  };
  const html = render({
    moduleId: "modulo-02", phaseIndex: 0, completed: ["modulo-01"],
    progressUpdatedAt: hoursAgo(72), footprints,
  });
  assert.match(html, /data-testid="classroom-reentry"/);
  assert.match(html, /VOLVISTE · SIN PRISA/);
  assert.match(html, /Te quedaste en la clase 02 · &quot;Haz un prompt mejor&quot; no es una instrucción, fase Activación/);
  assert.match(html, /Tu última huella.*Ahora sé explicar qué es un prompt/);
  assert.match(html, /Tu siguiente paso, 10 minutos:/);
  assert.match(html, /pregunta guía/);
  assert.match(html, /data-action="classroom-reentry-continue"/);
  assert.match(html, /data-action="classroom-reentry-dismiss"/);
  // Sin huella en la sesión, la tarjeta sigue mostrando dónde se quedó
  // y el siguiente paso, sin inventar una huella.
  const noFootprint = render({
    moduleId: "modulo-04", phaseIndex: 2, completed: ["modulo-01", "modulo-02", "modulo-03"],
    progressUpdatedAt: hoursAgo(72),
  });
  assert.match(noFootprint, /Te quedaste en la clase 04/);
  assert.match(noFootprint, /fase Práctica guiada/);
  assert.doesNotMatch(noFootprint, /Tu última huella/);
  assert.match(noFootprint, /Haz el paso 1 de 3:/);
});

test("la reentrada no aparece sin avance, con avance reciente o si ya se descartó", () => {
  assert.doesNotMatch(render({ progressUpdatedAt: hoursAgo(72) }), /data-testid="classroom-reentry"/);
  assert.doesNotMatch(render({ completed: ["modulo-01"], progressUpdatedAt: hoursAgo(1) }), /data-testid="classroom-reentry"/);
  assert.doesNotMatch(render({ completed: ["modulo-01"], progressUpdatedAt: hoursAgo(72), reentryDismissed: true }), /data-testid="classroom-reentry"/);
  // Sin culpa: nunca se cuentan los días de ausencia.
  const html = render({ completed: ["modulo-01"], progressUpdatedAt: hoursAgo(72) });
  assert.doesNotMatch(html, /llevas \d+ días|hace \d+ días sin|te ausentaste/i);
});

test("la escena de clase no expone duraciones y el guion piloto sigue intacto", () => {
  const noDuration = /\b\d+\s*(?:horas?|h|minutos?|min)\b/i;
  for (const module of courseModules) {
    for (let phase = 0; phase < CLASSROOM_PHASES.length; phase++) {
      const scene = buildClassroomScene(module, phase, 0, {});
      assert.doesNotMatch(scene.narration, noDuration, `${module.id} fase ${phase} no expone duraciones`);
    }
  }
  const html = render({ moduleId: "modulo-01" });
  assert.match(html, /Le pediste ayuda a la IA/);
});
