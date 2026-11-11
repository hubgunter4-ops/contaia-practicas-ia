import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { buildClassroomScene, CLASSROOM_PHASES, renderClassroom } from "../src/classroom.js";
import {
  CLASSROOM_MOMENTS, CLASSROOM_PHASE_ORDER, firstMomentNumberForPhase,
  momentsForPhase, momentStatus, restructuredScriptFor,
} from "../src/classroom/moments.js";
import {
  CLASSROOM_FOOTPRINT_MAX_CHARS, clearClassroomFootprints, footprintFor,
  latestFootprint, loadClassroomFootprints, sanitizeFootprintText,
  saveClassroomFootprint,
} from "../src/classroom/footprints.js";

const NO_DURATION = /\b\d+\s*(?:horas?|h|minutos?|min)\b/i;

const memoryStorage = () => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, value); },
    removeItem: (key) => { store.delete(key); },
  };
};

const fakeState = ({ moduleId = "modulo-01", phaseIndex = 0, highest = 0, footprints = {}, conceptChoice = null, errorChoice = null } = {}) => ({
  activeModuleId: moduleId,
  coursePhaseIndex: phaseIndex,
  highestUnlockedPhase: highest,
  practiceStepIndex: 0,
  completedModules: new Set(),
  classroomFootprints: footprints,
  classroomConceptChoice: conceptChoice,
  classroomErrorChoice: errorChoice,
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

test("los 6 momentos cubren las 5 fases y suman los 180 minutos de la sesión", () => {
  assert.equal(CLASSROOM_MOMENTS.length, 6);
  assert.deepEqual(CLASSROOM_MOMENTS.map(({ id }) => id), ["symptom", "gap", "concept", "practice", "error", "footprint"]);
  assert.deepEqual(CLASSROOM_PHASE_ORDER, ["activate", "concept", "practice", "review", "close"]);
  for (const phase of CLASSROOM_PHASES) {
    assert.ok(momentsForPhase(phase.id).length >= 1, `la fase ${phase.id} debe alojar al menos un momento`);
  }
  assert.equal(CLASSROOM_MOMENTS.reduce((total, moment) => total + moment.minutes, 0), 180);
  // El arco de 80 minutos del plan se conserva como mínimo dentro de
  // los momentos: Síntoma 5, Falta 7 de 10, Concepto 18 de 35,
  // Práctica 28 de 80, Error 12 de 40, Huella 10 de 10.
  assert.ok(CLASSROOM_MOMENTS.every(({ minutes }) => minutes >= 5));
  assert.equal(firstMomentNumberForPhase("activate"), 1);
  assert.equal(firstMomentNumberForPhase("concept"), 3);
  assert.equal(firstMomentNumberForPhase("practice"), 4);
  assert.equal(firstMomentNumberForPhase("review"), 5);
  assert.equal(firstMomentNumberForPhase("close"), 6);
  assert.equal(momentStatus(CLASSROOM_MOMENTS[0], 0), "current");
  assert.equal(momentStatus(CLASSROOM_MOMENTS[2], 0), "pending");
  assert.equal(momentStatus(CLASSROOM_MOMENTS[0], 2), "past");
});

test("solo la clase piloto 01 tiene guion reestructurado cableado", () => {
  const script = restructuredScriptFor("modulo-01");
  assert.ok(script);
  assert.match(script.problemTitle, /¿Cómo sabes si es verdad\?/);
  assert.ok(script.problemSubtitle.includes("IA generativa"));
  assert.equal(script.symptom.length, 2);
  assert.match(script.symptom[0], /Comercial Ficticia del Centro/);
  assert.equal(script.falta.rows.length, 3);
  assert.deepEqual(script.falta.rows.map((row) => row.amount), ["$450.00", "$320.00", "$1,200.00"]);
  assert.ok(script.falta.hueco.includes("propuesta que se revisa"));
  assert.equal(script.productiveError.correctRowId, "suscripcion");
  assert.equal(script.productiveError.rows.find((row) => row.id === "suscripcion").kind, "error");
  assert.ok(script.productiveError.signal.includes("no está terminada aunque se vea terminada"));
  assert.ok(script.openQuestion.includes("revisar por otra persona"));
  for (const module of courseModules.slice(1)) {
    assert.equal(restructuredScriptFor(module.id), null, `${module.id} queda con la plantilla, sin guion nuevo`);
  }
});

test("la huella se sanea: recorte, tope de 500 caracteres y sin caracteres de control", () => {
  assert.equal(sanitizeFootprintText("  Ahora sé pedir bien.  "), "Ahora sé pedir bien.");
  assert.equal(sanitizeFootprintText("   "), "");
  assert.equal(sanitizeFootprintText("a".repeat(600)).length, CLASSROOM_FOOTPRINT_MAX_CHARS);
  assert.equal(sanitizeFootprintText("línea\u0001con\u0007control"), "línea con control");
  assert.equal(sanitizeFootprintText(null), "");
});

test("la huella persiste en la sesión por módulo y por ámbito, y se borra", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadClassroomFootprints(storage, { scope: "user-1" }), {});
  const saved = saveClassroomFootprint(storage, { moduleId: "modulo-01", footprint: "Ahora sé explicar qué es un prompt.", openQuestion: "¿Qué partes tiene un prompt?", scope: "user-1" });
  assert.equal(saved.ok, true);
  const loaded = loadClassroomFootprints(storage, { scope: "user-1" });
  assert.equal(loaded["modulo-01"].footprint, "Ahora sé explicar qué es un prompt.");
  assert.equal(loaded["modulo-01"].openQuestion, "¿Qué partes tiene un prompt?");
  assert.ok(loaded["modulo-01"].savedAt);
  assert.equal(footprintFor("modulo-01", loaded).footprint, "Ahora sé explicar qué es un prompt.");
  assert.equal(footprintFor("modulo-02", loaded), null);
  // Otro usuario no ve la huella.
  assert.deepEqual(loadClassroomFootprints(storage, { scope: "user-2" }), {});
  // Guardar con otro ámbito no mezcla: descarta el resto anterior.
  saveClassroomFootprint(storage, { moduleId: "modulo-02", footprint: "Segunda huella.", scope: "user-2" });
  assert.deepEqual(Object.keys(loadClassroomFootprints(storage, { scope: "user-2" })), ["modulo-02"]);
  assert.equal(saveClassroomFootprint(storage, { moduleId: "modulo-01", footprint: "   ", scope: "user-1" }).ok, false);
  assert.equal(clearClassroomFootprints(storage), true);
  assert.deepEqual(loadClassroomFootprints(storage, { scope: "user-2" }), {});
  assert.equal(latestFootprint({}), null);
  const two = {
    "modulo-01": { footprint: "Primera.", openQuestion: "", savedAt: "2026-11-11T10:00:00.000Z" },
    "modulo-02": { footprint: "Segunda.", openQuestion: "", savedAt: "2026-11-11T11:00:00.000Z" },
  };
  assert.equal(latestFootprint(two).moduleId, "modulo-02");
});

test("cada escena lleva sus momentos y ninguna expone duraciones", () => {
  for (const module of courseModules) {
    for (let phaseIndex = 0; phaseIndex < CLASSROOM_PHASES.length; phaseIndex += 1) {
      const scene = buildClassroomScene(module, phaseIndex);
      assert.ok(scene.moments.length >= 1, `${module.id} fase ${phaseIndex} debe tener momentos`);
      assert.ok(scene.moments.every((moment) => moment.phaseId === CLASSROOM_PHASES[phaseIndex].id));
      assert.equal(NO_DURATION.test(`${scene.title} ${scene.lead} ${scene.narration}`), false, `${module.id} fase ${phaseIndex} no debe exponer duraciones en la escena`);
    }
  }
});

test("la piloto 01 abre con El Síntoma y La Falta con sus datos ficticios", () => {
  const module = courseModules[0];
  const scene = buildClassroomScene(module, 0, 0, { script: restructuredScriptFor(module.id) });
  assert.deepEqual(scene.moments.map(({ id }) => id), ["symptom", "gap"]);
  assert.equal(scene.title, "El Síntoma");
  assert.match(scene.lead, /once de la noche/);
  assert.equal(scene.falta.rows.length, 3);
  assert.match(scene.narration, /La meta es/);
  assert.match(scene.narration, /no es descuido/);
});

test("el Concepto trae la micro-acción antes/después y el eco de La Falta", () => {
  const module = courseModules[0];
  const scene = buildClassroomScene(module, 1, 0, { script: restructuredScriptFor(module.id) });
  assert.deepEqual(scene.moments.map(({ id }) => id), ["concept"]);
  assert.ok(scene.choiceQuestion.includes("qué observar"));
  assert.deepEqual(scene.choiceOptions.map(({ id }) => id), ["before", "after"]);
  assert.equal(scene.choiceOptions[0].label, module.demonstration.before);
  assert.equal(scene.choiceOptions[1].label, module.demonstration.after);
  assert.ok(scene.gapEcho.includes("propuesta que se revisa"));
  assert.equal(scene.conceptChoice, null);
  const chosen = buildClassroomScene(module, 1, 0, { script: restructuredScriptFor(module.id), conceptChoice: "after" });
  assert.equal(chosen.conceptChoice, "after");
});

test("la Revisión trae el Error productivo guionizado solo en la piloto", () => {
  const pilot = buildClassroomScene(courseModules[0], 3, 0, { script: restructuredScriptFor("modulo-01") });
  assert.deepEqual(pilot.moments.map(({ id }) => id), ["error"]);
  assert.equal(pilot.productiveError.pilot, true);
  assert.equal(pilot.productiveError.correctRowId, "suscripcion");
  assert.ok(pilot.productiveError.why.includes("se ve terminada"));
  const other = buildClassroomScene(courseModules[1], 3);
  assert.equal(other.productiveError.pilot, false);
  assert.equal(other.productiveError.before, courseModules[1].demonstration.before);
  assert.equal(other.productiveError.after, courseModules[1].demonstration.after);
});

test("el Cierre trae la huella, la pregunta abierta y el guion sin duraciones", () => {
  const module = courseModules[0];
  const scene = buildClassroomScene(module, 4, 0, { script: restructuredScriptFor(module.id), nextModuleTitle: courseModules[1].title });
  assert.deepEqual(scene.moments.map(({ id }) => id), ["footprint"]);
  assert.ok(scene.footprintPrompt.includes("una línea"));
  assert.ok(scene.openQuestion.includes("revisar por otra persona"));
  assert.equal(scene.nextModuleTitle, courseModules[1].title);
  assert.equal(NO_DURATION.test(scene.closingScript.join(" ")), false, "el guion del cierre no debe afirmar una duración falsa");
  assert.equal(scene.footprint, null);
  const other = buildClassroomScene(courseModules[1], 4);
  assert.equal(other.openQuestion, "");
  assert.equal(other.footprintPrompt.includes("una línea"), true);
});

test("el aula piloto muestra la tira de 6 momentos, el título-problema y La Falta", () => {
  const html = render({ moduleId: "modulo-01", phaseIndex: 0, highest: 0 });
  assert.match(html, /classroom-moments/);
  assert.equal((html.match(/classroom-moment is-/g) || []).length, 6);
  assert.match(html, /Le pediste ayuda a la IA/);
  assert.match(html, /Qué es la IA generativa y qué es un prompt/);
  assert.match(html, /Papelería para la oficina/);
  assert.match(html, /\$1,200\.00/);
  assert.match(html, /LA FALTA/);
  assert.match(html, /MOMENTO 01 DE 06/);
});

test("el Concepto muestra la micro-acción y su retroalimentación al elegir", () => {
  const html = render({ moduleId: "modulo-01", phaseIndex: 1, highest: 1 });
  assert.match(html, /¿Cuál de estas dos peticiones le dice a la IA qué observar/);
  assert.match(html, /data-action="classroom-concept-choice" data-choice="before"/);
  assert.match(html, /data-action="classroom-concept-choice" data-choice="after"/);
  assert.doesNotMatch(html, /Exacto\./);
  const chosen = render({ moduleId: "modulo-01", phaseIndex: 1, highest: 1, conceptChoice: { moduleId: "modulo-01", choice: "after" } });
  assert.match(chosen, /Exacto\./);
  const wrong = render({ moduleId: "modulo-01", phaseIndex: 1, highest: 1, conceptChoice: { moduleId: "modulo-01", choice: "before" } });
  assert.match(wrong, /petición ambigua/);
});

test("la Revisión muestra el Error productivo y su disección al elegir la fila", () => {
  const html = render({ moduleId: "modulo-01", phaseIndex: 3, highest: 3 });
  assert.match(html, /ERROR PRODUCTIVO/);
  assert.match(html, /Activo fijo · software/);
  assert.match(html, /data-action="classroom-error-choice" data-choice="suscripcion"/);
  assert.doesNotMatch(html, /Por qué se comete:/);
  const chosen = render({ moduleId: "modulo-01", phaseIndex: 3, highest: 3, errorChoice: { moduleId: "modulo-01", choice: "suscripcion" } });
  assert.match(chosen, /Exacto\./);
  assert.match(chosen, /Por qué se comete:/);
  assert.match(chosen, /La señal para detectarlo solo:/);
  const other = render({ moduleId: "modulo-02", phaseIndex: 3, highest: 3 });
  assert.match(other, /ERROR PRODUCTIVO/);
  assert.match(other, /Haz un prompt mejor\./);
});

test("el Cierre muestra el formulario de huella y, al guardarla, la huella y la pregunta", () => {
  const html = render({ moduleId: "modulo-01", phaseIndex: 4, highest: 4 });
  assert.match(html, /data-testid="classroom-footprint-input"/);
  assert.match(html, /data-action="classroom-save-footprint"/);
  assert.match(html, /Guardar huella/);
  assert.match(html, /¿Qué partes tiene que tener un prompt/);
  const saved = render({
    moduleId: "modulo-01",
    phaseIndex: 4,
    highest: 4,
    footprints: { "modulo-01": { footprint: "Ahora sé explicar qué es un prompt.", openQuestion: "¿Qué partes tiene un prompt?", savedAt: "2026-11-11T10:00:00.000Z" } },
  });
  assert.match(saved, /Ahora sé explicar qué es un prompt\./);
  assert.match(saved, /GUARDADA EN ESTA SESIÓN/);
  assert.doesNotMatch(saved, /data-testid="classroom-footprint-input"/);
});

test("la huella se retoma al abrir la siguiente clase y se ve en el progreso", () => {
  const footprints = { "modulo-01": { footprint: "Ahora sé explicar qué es un prompt.", openQuestion: "¿Qué partes tiene un prompt?", savedAt: "2026-11-11T10:00:00.000Z" } };
  const next = render({ moduleId: "modulo-02", phaseIndex: 0, highest: 0, footprints });
  assert.match(next, /data-testid="classroom-retoma"/);
  assert.match(next, /Ahora sé explicar qué es un prompt\./);
  assert.match(next, /¿Qué partes tiene un prompt\?/);
  assert.match(next, /data-testid="classroom-latest-footprint"/);
  assert.match(next, /TU ÚLTIMA HUELLA · CLASE 01/);
  const first = render({ moduleId: "modulo-01", phaseIndex: 0, highest: 0, footprints });
  assert.doesNotMatch(first, /data-testid="classroom-retoma"/);
  assert.match(first, /TU ÚLTIMA HUELLA · CLASE 01/);
});

test("las clases 02 y 03 usan la plantilla de 6 momentos (Bloque D: la 02 muestra su título-problema aprobado)", () => {
  const html = render({ moduleId: "modulo-02", phaseIndex: 0, highest: 0 });
  assert.match(html, /Diseño de instrucciones contables/);
  // Bloque D (40): la 02 ya muestra su título-problema aprobado en el
  // encabezado del escenario; el título de la 01 solo aparece en la
  // portada del acto, como elemento de su lista de clases.
  assert.match(html, /<h2 id="classroom-module-title">&quot;Haz un prompt mejor&quot; no es una instrucción<\/h2>/);
  assert.match(html, /classroom-act-cover/);
  assert.match(html, /classroom-moments/);
  assert.match(html, /MOMENTO 01 DE 06/);
  const close = render({ moduleId: "modulo-03", phaseIndex: 4, highest: 4 });
  assert.match(close, /La próxima clase:/);
  assert.match(close, /data-testid="classroom-footprint-input"/);
});
