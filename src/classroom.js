import { noraDemoCaptionHTML, noraMascotHTML } from "./mascot/nora-mascot.js";
import { CLASSROOM_MOMENTS, CLASSROOM_PHASE_ORDER, firstMomentNumberForPhase, momentsForPhase, momentStatus, problemTitleFor, restructuredScriptFor } from "./classroom/moments.js";
import { COURSE_ACTS, actProgress, currentAct, nextStepFor, shouldShowReentry } from "./classroom/acts.js";
import { latestFootprint } from "./classroom/footprints.js";
// Bloque C (39): Nora pregunta antes de mostrar en la práctica y nombra
// la resistencia al volver tras días (frase de «returning»).
import { isReturningAfterDays, questionBeforeShowForStep, resistancePhraseFor } from "./tutor/nora-coaching.js";

// Movimiento reducido (Bloque 11): la descripción de Nora es estática.
// Protegido para Node (los tests importan este módulo sin matchMedia).
const prefersReducedMotion = () => {
  try {
    return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

export const CLASSROOM_PHASES = Object.freeze([
  Object.freeze({ id: "activate", label: "Activación", short: "Conectar" }),
  Object.freeze({ id: "concept", label: "Concepto", short: "Aprender" }),
  Object.freeze({ id: "practice", label: "Práctica guiada", short: "Intentar" }),
  Object.freeze({ id: "review", label: "Revisión", short: "Verificar" }),
  Object.freeze({ id: "close", label: "Cierre", short: "Registrar" }),
]);

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

function normalizePhaseIndex(index) {
  const parsed = Number.isInteger(index) ? index : 0;
  return Math.min(Math.max(parsed, 0), CLASSROOM_PHASES.length - 1);
}

export function buildClassroomScene(module, phaseIndex = 0, practiceStepIndex = 0, context = {}) {
  if (!module) throw new TypeError("Se requiere un módulo para construir la escena del aula.");
  const phase = CLASSROOM_PHASES[normalizePhaseIndex(phaseIndex)];
  // Bloque B (38): cada fase aloja uno o dos de los 6 momentos de la
  // plantilla; el guion reestructurado (solo la clase piloto 01) aporta
  // título-problema, Síntoma, Falta, Error productivo y Huella.
  const script = context.script ?? null;
  const moments = momentsForPhase(phase.id);
  const guide = module.guide ?? {};
  const foundation = module.teachFirst ?? {};
  const demonstration = module.demonstration ?? {};
  const concepts = Array.isArray(foundation.concepts) ? foundation.concepts : [];
  const steps = Array.isArray(guide.steps) ? guide.steps : [];
  const activeStepIndex = steps.length ? Math.min(Math.max(Number.isInteger(practiceStepIndex) ? practiceStepIndex : 0, 0), steps.length - 1) : 0;
  const activeStep = steps[activeStepIndex] ?? "Revisa el ejemplo ficticio y anota qué comprobarías.";
  let scene;

  if (phase.id === "activate") {
    scene = script ? {
      id: phase.id,
      title: "El Síntoma",
      lead: script.symptom[0],
      symptom: script.symptom,
      resistance: script.resistance,
      falta: script.falta,
      calloutLabel: "OBJETIVO DE APRENDIZAJE",
      callout: module.outcome || module.focus,
      narration: `${script.symptom.join(" ")} ${script.resistance} La meta es ${module.outcome || module.focus}`,
    } : {
      id: phase.id,
      title: "Empecemos por una pregunta",
      lead: guide.opening || module.focus,
      calloutLabel: "OBJETIVO DE APRENDIZAJE",
      callout: module.outcome || module.focus,
      narration: `${guide.opening || module.focus} La meta es ${module.outcome || module.focus} Antes de avanzar, piensa o dime en voz alta qué sabes ya de ${module.title.toLowerCase()} y qué te gustaría poder hacer al terminar.`,
    };
    scene.previousFootprint = context.previousFootprint ?? null;
    scene.previousOpenQuestion = context.previousOpenQuestion ?? "";
    // Bloque C (39): volver tras días no es empezar de cero; la frase
    // de resistencia se muestra solo cuando la huella anterior tiene
    // más de 24 horas.
    scene.returningAfterDays = isReturningAfterDays(context.previousFootprint?.savedAt);
  } else if (phase.id === "concept") {
    scene = {
      id: phase.id,
      title: "Una idea, un ejemplo y algo que comprobar",
      lead: foundation.why || module.focus,
      concepts,
      example: foundation.example || demonstration.after || "Trabaja solo con la información ficticia del ejercicio.",
      before: demonstration.before,
      after: demonstration.after,
      why: demonstration.why,
      // Bloque B: regla de ritmo — ningún bloque de exposición supera
      // los 12 minutos sin que el alumno actúe. La micro-acción es
      // elegir cuál de las dos peticiones dice qué observar y con qué
      // datos; la retroalimentación usa el porqué de la demostración.
      choiceQuestion: "¿Cuál de estas dos peticiones le dice a la IA qué observar y con qué datos?",
      choiceOptions: [
        { id: "before", label: demonstration.before || "una petición ambigua" },
        { id: "after", label: demonstration.after || module.outcome },
      ],
      choiceFeedback: demonstration.why || "revisar la evidencia antes de aceptar el resultado",
      conceptChoice: context.conceptChoice ?? null,
      gapEcho: script?.falta?.hueco ?? "",
      narration: `${foundation.why || module.focus} Vamos por partes. ${concepts.map(([term, meaning]) => `${term}: ${meaning}`).join(" ")} Ejemplo sencillo: ${foundation.example || demonstration.after || module.outcome} Observa este cambio. Antes: ${demonstration.before || "una petición ambigua"}. Propuesta: ${demonstration.after || module.outcome}. Lo importante es: ${demonstration.why || "revisar la evidencia antes de aceptar el resultado"}. La meta de aprendizaje es ${module.outcome || module.focus}`,
    };
  } else if (phase.id === "practice") {
    scene = {
      id: phase.id,
      title: "Ahora lo intentas tú",
      lead: "Nora da una instrucción por vez. Tú haces el trabajo en tu material ficticio y confirmas cuando termines; Nora no ejecuta acciones por ti.",
      steps,
      activeStep,
      stepIndex: activeStepIndex,
      stepCount: Math.max(steps.length, 1),
      // Bloque C (39): Nora pregunta antes de mostrar. La pregunta es
      // la guionizada del paso en la piloto; en el resto, la forma
      // genérica, que también pregunta primero.
      askFirst: questionBeforeShowForStep(activeStep, module.id),
      before: demonstration.before,
      after: demonstration.after,
      why: demonstration.why,
      material: module.context?.documents?.[0] || "el caso ficticio del módulo",
      deliverable: guide.deliverable || module.outcome || module.focus,
      narration: `Vamos a practicar. Instrucción ${activeStepIndex + 1} de ${Math.max(steps.length, 1)}: ${activeStep} Empieza con este material: ${module.context?.documents?.[0] || "el caso ficticio del módulo"}. Haz solo esta acción tú; el producto final será ${guide.deliverable || module.outcome || module.focus}. Cuando termines, di «Listo» o confirma en la pantalla y te daré la siguiente instrucción. No voy a ejecutar la tarea por ti. ${demonstration.why || "Si falta información, déjala como pendiente en lugar de adivinar."}`,
    };
  } else if (phase.id === "review") {
    scene = {
      id: phase.id,
      title: "Verifica antes de aceptar una respuesta",
      lead: guide.checkpoint || "¿Qué dato puedes comprobar y qué sigue siendo una hipótesis?",
      calloutLabel: "PREGUNTA DE CONTROL",
      callout: guide.checkpoint || module.outcome,
      guardrail: module.context?.protect || demonstration.why || "Distingue los hechos comprobados de los supuestos y solicita revisión humana cuando falte evidencia.",
      before: demonstration.before,
      after: demonstration.after,
      why: demonstration.why,
      // Bloque B: momento de Error productivo. En la piloto, el error
      // típico guionizado (la tabla que devolvió la IA) con su porqué y
      // su señal; en el resto, la demostración del módulo enmarcada
      // como el error que suele salir cuando se pide sin plantilla.
      productiveError: script?.productiveError
        ? { ...script.productiveError, pilot: true, errorChoice: context.errorChoice ?? null }
        : { pilot: false, before: demonstration.before, after: demonstration.after, why: demonstration.why },
      narration: `Ahora revisa tu resultado. ${guide.checkpoint || module.outcome} Compáralo con la evidencia disponible y separa lo que comprobaste de lo que todavía es una hipótesis. ${module.context?.protect || demonstration.why || "Si falta evidencia, registra la duda y no la completes por intuición."}`,
    };
  } else {
    scene = {
      id: phase.id,
      title: "Cierra con una evidencia de aprendizaje",
      lead: guide.deliverable || module.outcome,
      calloutLabel: "PRODUCTO DE SALIDA",
      callout: guide.deliverable || module.outcome,
      summary: module.outcome || module.focus,
      // Bloque B: momento de La Huella. El guion literal del cierre
      // (sin duraciones: el guion aprobado dice «hace 80 minutos» y la
      // sesión real dura 180; ver BLOCK38.md) y la huella escrita con
      // su pregunta abierta, persistentes en la sesión.
      closingScript: script?.closing ?? null,
      footprintPrompt: script?.footprintPrompt ?? "Escríbelo en una línea, con tus palabras: ¿qué sabes hacer ahora que al empezar la clase no sabías?",
      footprintExample: script?.footprintExample ?? module.outcome,
      openQuestion: script?.openQuestion ?? "",
      nextModuleTitle: context.nextModuleTitle ?? "",
      footprint: context.footprint ?? null,
      narration: `Para cerrar, prepara tú la evidencia de aprendizaje: ${guide.deliverable || module.outcome}. Dime en tus palabras qué aprendiste y qué revisarías antes de usarlo en un caso real. La clase solo se marca completa cuando tú lo confirmes. ${module.outcome || module.focus}`,
    };
  }

  return { ...scene, phase, phaseIndex: normalizePhaseIndex(phaseIndex), moments };
}

// Bloque D (40): título-problema de una clase — del guion completo en
// la piloto 01, del título aprobado en 02 y 03, o null cuando la clase
// aún usa su título técnico.
function problemFor(module) {
  const script = restructuredScriptFor(module.id);
  if (script) return { problemTitle: script.problemTitle, problemSubtitle: script.problemSubtitle };
  return problemTitleFor(module.id);
}

// Bloque D (40): portada por actos. Aprende abre con el acto en
// curso, su hito de salida y lo que falta para alcanzarlo; los módulos
// viven dentro del acto, no como lista plana de 10. Los otros actos se
// muestran compactos (sus clases se abren desde el menú de Clases).
function renderActCover(modules, state) {
  const act = currentAct(modules, state.completedModules, state.activeModuleId);
  if (!act) return "";
  const progress = actProgress(act, state.completedModules);
  const percent = progress.total ? Math.round((progress.completed / progress.total) * 100) : 0;
  const nextModule = progress.remainingIds.length
    ? modules.find((module) => module.id === progress.remainingIds[0])
    : null;
  const remainingText = progress.complete
    ? "Acto completado: puedes repasar cualquier clase."
    : `Te faltan ${progress.remainingIds.length} de ${progress.total} clases · siguiente: ${escapeHtml(nextModule ? (problemFor(nextModule)?.problemTitle ?? nextModule.title) : "")}`;
  const actModuleItems = act.moduleIds.map((moduleId) => {
    const module = modules.find((candidate) => candidate.id === moduleId);
    if (!module) return "";
    const complete = state.completedModules.has(module.id);
    const isActive = module.id === state.activeModuleId;
    const status = complete ? "Completada ✓" : isActive ? "En curso" : "Pendiente";
    return `<li><button type="button" class="classroom-act-module ${isActive ? "is-active" : ""} ${complete ? "is-complete" : ""}" data-class-module="${escapeHtml(module.id)}" aria-current="${isActive ? "step" : "false"}"><span>${String(module.week).padStart(2, "0")}</span><b>${escapeHtml(problemFor(module)?.problemTitle ?? module.title)}</b><small>${status}</small></button></li>`;
  }).join("");
  const otherActs = COURSE_ACTS.filter((candidate) => candidate.id !== act.id).map((other) => {
    const otherProgress = actProgress(other, state.completedModules);
    return `<p class="classroom-other-act"><b>ACTO ${String(other.number).padStart(2, "0")} · ${escapeHtml(other.label.toUpperCase())}</b> — ${escapeHtml(other.milestone)} <span>(${otherProgress.completed} de ${otherProgress.total} clases)</span><br/><em>${escapeHtml(other.identity)}</em></p>`;
  }).join("");
  return `<section class="classroom-act-cover" aria-label="Acto en curso" data-testid="classroom-act-cover"><p class="eyebrow">ACTO ${String(act.number).padStart(2, "0")} DE 03 · ${escapeHtml(act.label.toUpperCase())}</p><h2>${escapeHtml(act.label)}</h2><p class="classroom-act-identity">«${escapeHtml(act.identity)}»</p><div class="classroom-act-milestone"><span>HITO DE SALIDA</span><p>${escapeHtml(act.milestone)}</p><p>${escapeHtml(remainingText)}</p><div class="progress-track" role="progressbar" aria-label="Clases del acto completadas" aria-valuenow="${progress.completed}" aria-valuemin="0" aria-valuemax="${progress.total}"><span style="width:${percent}%"></span></div></div><ol class="classroom-act-modules" aria-label="Clases del acto">${actModuleItems}</ol><details class="classroom-other-acts"><summary>Los otros actos</summary>${otherActs}</details></section>`;
}

// Bloque D (40): pantalla de reentrada. Quien vuelve tras días fuera
// no regresa a «donde iba», sino a una pantalla breve: dónde se quedó,
// qué huella dejó escrita (solo si sigue en esta sesión) y cuál es el
// siguiente paso de 10 minutos. Sin culpa por haber faltado, sin días
// contados, sin comparación. Se descarta en esta vista; no bloquea.
function renderReentry(modules, state, latest) {
  if (state.classroomReentryDismissed) return "";
  if (!shouldShowReentry({
    updatedAt: state.progressUpdatedAt ?? "",
    completedCount: state.completedModules.size,
    coursePhaseIndex: state.coursePhaseIndex,
  })) return "";
  const step = nextStepFor(modules, {
    activeModuleId: state.activeModuleId,
    coursePhaseIndex: state.coursePhaseIndex,
    practiceStepIndex: state.practiceStepIndex ?? 0,
    completedModules: state.completedModules,
  });
  if (!step) return "";
  const latestModule = latest ? modules.find(({ id }) => id === latest.moduleId) : null;
  const stepModule = modules.find(({ id }) => id === step.moduleId) ?? null;
  const stepTitle = stepModule ? (problemFor(stepModule)?.problemTitle ?? step.moduleTitle) : step.moduleTitle;
  const whereLine = step.resumed
    ? `Te quedaste en la clase ${String(step.moduleWeek).padStart(2, "0")} · ${escapeHtml(stepTitle)}, fase ${escapeHtml(step.phaseLabel)}.`
    : `Tu siguiente clase es la ${String(step.moduleWeek).padStart(2, "0")} · ${escapeHtml(stepTitle)}.`;
  const footprintLine = latest && latestModule
    ? `<p><b>Tu última huella</b> (clase ${String(latestModule.week).padStart(2, "0")}): “${escapeHtml(latest.entry.footprint)}”</p>`
    : "";
  return `<section class="classroom-reentry" data-testid="classroom-reentry" role="status"><p class="classroom-reentry-kicker">VOLVISTE · SIN PRISA</p><p>${whereLine}</p>${footprintLine}<p><b>Tu siguiente paso, ${step.minutes} minutos:</b> ${escapeHtml(step.action)}</p><div class="classroom-reentry-actions"><button type="button" class="button button-primary" data-action="classroom-reentry-continue">Seguir donde iba <span aria-hidden="true">→</span></button><button type="button" class="button button-quiet" data-action="classroom-reentry-dismiss">Ver el acto</button></div></section>`;
}

function renderRetomaBlock(scene) {
  if (!scene.previousFootprint) return "";
  // Bloque C (39): al volver tras días, Nora nombra la resistencia sin
  // juzgar antes de retomar la huella.
  const returning = scene.returningAfterDays
    ? `<p class="classroom-resistance">${escapeHtml(resistancePhraseFor("returning"))}</p>`
    : "";
  return `<div class="classroom-retoma" data-testid="classroom-retoma" role="status">${returning}<span>LA CLASE ANTERIOR DEJASTE</span><p>“${escapeHtml(scene.previousFootprint.footprint)}”</p>${scene.previousOpenQuestion ? `<p><b>Pregunta abierta que quedó:</b> ${escapeHtml(scene.previousOpenQuestion)}</p>` : ""}</div>`;
}

function renderFaltaBlock(falta) {
  const rows = falta.rows.map((row) => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.concept)}</td><td class="amount-cell">${escapeHtml(row.amount)}</td></tr>`).join("");
  return `<section class="classroom-mini-case" aria-label="Mini-caso de La Falta"><p class="classroom-mini-case-kicker">LA FALTA · INTÉNTALO ANTES DE SEGUIR</p><div class="classroom-table-scroll"><table><caption>Gastos de la semana · Comercial Ficticia del Centro (ficticio)</caption><thead><tr><th>FECHA</th><th>CONCEPTO</th><th>IMPORTE</th></tr></thead><tbody>${rows}</tbody></table></div><p class="classroom-mini-case-consigna"><b>Nora te pregunta:</b> ${escapeHtml(falta.consigna)}</p><p class="classroom-mini-case-note">Hazlo en tu herramienta y vuelve: el hueco que sientas se nombra en el Concepto.</p></section>`;
}

function renderConceptChoice(scene) {
  const chosen = scene.conceptChoice ?? null;
  const feedback = chosen === "after"
    ? `<p role="status"><b>Exacto.</b> La propuesta dice qué aprender, qué observar y con qué datos puede usar la herramienta. ${escapeHtml(scene.choiceFeedback)}</p>`
    : chosen === "before"
      ? `<p role="status"><b>Esa es la petición ambigua:</b> no dice qué aprender, qué observar ni con qué datos trabajar. La propuesta sí. ${escapeHtml(scene.choiceFeedback)}</p>`
      : "";
  const options = scene.choiceOptions.map((option) => `<button type="button" class="classroom-choice-button ${chosen === option.id ? "is-selected" : ""}" data-action="classroom-concept-choice" data-choice="${escapeHtml(option.id)}" aria-pressed="${chosen === option.id}"><span>${option.id === "before" ? "ANTES" : "PROPUESTA"}</span>${escapeHtml(option.label)}</button>`).join("");
  return `<section class="classroom-micro-action" aria-label="Micro-acción del concepto"><p><b>Antes de seguir, elige:</b> ${escapeHtml(scene.choiceQuestion)}</p><div class="classroom-choice-row">${options}</div>${feedback}</section>`;
}

function renderProductiveError(scene, module) {
  const error = scene.productiveError;
  if (!error) return "";
  if (error.pilot) {
    const rows = error.rows.map((row) => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.concept)}</td><td class="amount-cell">${escapeHtml(row.amount)}</td><td>${escapeHtml(row.classification)}</td><td><button type="button" class="classroom-error-pick" data-action="classroom-error-choice" data-choice="${escapeHtml(row.id)}" aria-pressed="${error.errorChoice === row.id}">Esta fila está mal</button></td></tr>`).join("");
    const chosen = error.rows.find((row) => row.id === error.errorChoice) ?? null;
    const feedback = chosen
      ? `<div class="classroom-error-feedback" role="status"><p><b>${chosen.kind === "error" ? "Exacto." : chosen.kind === "supuesto" ? "Ese también es un supuesto." : "Esa es plausible."}</b> ${escapeHtml(chosen.note)}</p>${chosen.id !== error.correctRowId ? `<p>El error que distorsiona el resultado es la suscripción mensual clasificada como activo fijo.</p>` : ""}<p><b>Por qué se comete:</b> ${escapeHtml(error.why)}</p><p><b>La señal para detectarlo solo:</b> ${escapeHtml(error.signal)}</p>${scene.after ? `<p><b>La propuesta de referencia:</b> ${escapeHtml(scene.after)}</p>` : ""}</div>`
      : "";
    return `<section class="classroom-error" aria-label="Error productivo"><p class="classroom-error-kicker">ERROR PRODUCTIVO · COMETIDO A PROPÓSITO</p><p>${escapeHtml(error.intro)}</p><div class="classroom-table-scroll"><table><caption>La tabla que devolvió la IA con «analiza esto»</caption><thead><tr><th>FECHA</th><th>CONCEPTO</th><th>IMPORTE</th><th>CLASIFICACIÓN</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p><b>${escapeHtml(error.question)}</b></p>${feedback}</section>`;
  }
  const demonstration = error.before || error.after
    ? `<div class="classroom-demonstration" data-testid="module-demo-${escapeHtml(module.id)}"><article><span>ANTES</span><p>${escapeHtml(error.before || "—")}</p></article><article><span>PROPUESTA DE REFERENCIA</span><p>${escapeHtml(error.after || "—")}</p></article>${error.why ? `<p class="classroom-demo-why"><b>Qué observar:</b> ${escapeHtml(error.why)}</p>` : ""}</div>`
    : "";
  return `<section class="classroom-error" aria-label="Error productivo"><p class="classroom-error-kicker">ERROR PRODUCTIVO · LO QUE SUELE SALIR MAL</p><p>Esto es lo que devuelve una petición sin plantilla. No es falta de capacidad: es falta de instrucción. Desármalo con el porqué, no solo con la corrección.</p>${demonstration}</section>`;
}

function renderFootprintBlock(scene, module) {
  const saved = scene.footprint;
  const openQuestion = saved?.openQuestion || scene.openQuestion || "";
  const nextLine = openQuestion
    ? `<p><b>Pregunta abierta para la próxima clase:</b> ${escapeHtml(openQuestion)}</p>`
    : scene.nextModuleTitle
      ? `<p><b>La próxima clase:</b> ${escapeHtml(scene.nextModuleTitle)}. Tu huella de hoy se retoma al abrirla.</p>`
      : "";
  if (saved) {
    return `<section class="classroom-footprint" aria-label="Huella guardada"><p class="classroom-footprint-kicker">TU HUELLA · GUARDADA EN ESTA SESIÓN</p><p>“${escapeHtml(saved.footprint)}”</p>${nextLine}<p class="classroom-footprint-note">Tu huella y la pregunta abierta viven solo en esta sesión; se borran al cerrar sesión.</p></section>`;
  }
  return `<section class="classroom-footprint" aria-label="Escribe tu huella"><p class="classroom-footprint-kicker">LA HUELLA · ESCRÍBELA EN UNA LÍNEA</p><p>${escapeHtml(scene.footprintPrompt)}</p><label class="sr-only" for="classroom-footprint-input">Tu huella de esta clase</label><textarea id="classroom-footprint-input" data-classroom-footprint-input data-testid="classroom-footprint-input" rows="2" maxlength="500" placeholder="Por ejemplo: ${escapeHtml(scene.footprintExample)}"></textarea><div class="classroom-footprint-actions"><span>Solo en esta sesión · máx. 500 caracteres.</span><button type="button" class="button button-primary" data-action="classroom-save-footprint">Guardar huella</button></div>${nextLine}</section>`;
}

function renderSceneContent(scene, module) {
  const demonstration = scene.before || scene.after
    ? `<div class="classroom-demonstration" data-testid="module-demo-${escapeHtml(module.id)}"><article><span>ANTES</span><p>${escapeHtml(scene.before || "—")}</p></article><article><span>PROPUESTA DE REFERENCIA</span><p>${escapeHtml(scene.after || "—")}</p></article>${scene.why ? `<p class="classroom-demo-why"><b>Qué observar:</b> ${escapeHtml(scene.why)}</p>` : ""}</div>`
    : "";
  if (scene.id === "activate") {
    const symptom = Array.isArray(scene.symptom)
      ? scene.symptom.slice(1).map((paragraph) => `<p class="classroom-symptom">${escapeHtml(paragraph)}</p>`).join("") + (scene.resistance ? `<p class="classroom-resistance">${escapeHtml(scene.resistance)}</p>` : "")
      : "";
    const falta = scene.falta ? renderFaltaBlock(scene.falta) : "";
    return `${renderRetomaBlock(scene)}${symptom}<div class="classroom-callout"><span>${escapeHtml(scene.calloutLabel)}</span><p>${escapeHtml(scene.callout)}</p></div>${falta}`;
  }
  if (scene.id === "review") {
    return `<div class="classroom-callout"><span>${escapeHtml(scene.calloutLabel)}</span><p>${escapeHtml(scene.callout)}</p></div>${scene.guardrail ? `<p class="classroom-guardrail"><b>Recuerda:</b> ${escapeHtml(scene.guardrail)}</p>` : ""}${renderProductiveError(scene, module)}`;
  }
  if (scene.id === "close") {
    const closing = Array.isArray(scene.closingScript)
      ? scene.closingScript.map((paragraph) => `<p class="classroom-symptom">${escapeHtml(paragraph)}</p>`).join("")
      : "";
    return `${closing}<div class="classroom-callout"><span>${escapeHtml(scene.calloutLabel)}</span><p>${escapeHtml(scene.callout)}</p></div>${scene.guardrail ? `<p class="classroom-guardrail"><b>Recuerda:</b> ${escapeHtml(scene.guardrail)}</p>` : ""}${renderFootprintBlock(scene, module)}`;
  }
  if (scene.id === "concept") {
    const concepts = scene.concepts.length
      ? `<ul class="classroom-concepts">${scene.concepts.map(([term, meaning]) => `<li><b>${escapeHtml(term)}</b><span>${escapeHtml(meaning)}</span></li>`).join("")}</ul>`
      : "";
    const gapEcho = scene.gapEcho ? `<p class="classroom-gap-echo"><b>Lo que te faltó:</b> ${escapeHtml(scene.gapEcho)}</p>` : "";
    return `${gapEcho}${concepts}<div class="classroom-example"><span>EJEMPLO SENCILLO</span><p>${escapeHtml(scene.example)}</p></div>${demonstration}${renderConceptChoice(scene)}`;
  }
  if (scene.id === "practice") {
    const material = module.context?.documents?.[0] || "el caso ficticio del módulo";
    const deliverable = module.guide?.deliverable || module.outcome || module.focus;
    const tool = module.toolkit?.[0];
    const toolHelp = tool ? `<p class="classroom-action-tool"><b>Opción para practicar:</b> ${escapeHtml(tool.name)} · ${escapeHtml(tool.activity)} <span>${escapeHtml(tool.guardrail)}</span></p>` : "";
    const finalInstruction = scene.stepIndex + 1 >= scene.stepCount;
    // Bloque C (39): la pregunta va antes que la instrucción: Nora
    // pide primero la respuesta del alumno y muestra la suya después.
    const askFirst = scene.askFirst
      ? `<div class="classroom-ask-first" data-testid="classroom-ask-first"><p class="classroom-ask-first-kicker">NORA TE PREGUNTA PRIMERO</p><p>${escapeHtml(scene.askFirst.question)}</p><p class="classroom-ask-first-note">Inténtalo tú y cuéntale qué te salió en la asesoría; ella muestra la suya después.</p></div>`
      : "";
    return `${askFirst}<section class="classroom-action-card" aria-labelledby="classroom-action-title"><p class="classroom-action-counter">ACCIÓN ${String(scene.stepIndex + 1).padStart(2, "0")} / ${String(scene.stepCount).padStart(2, "0")} · LA HACES TÚ</p><h4 id="classroom-action-title">Tu instrucción</h4><p class="classroom-action-instruction" data-testid="classroom-current-instruction">${escapeHtml(scene.activeStep)}</p><div class="classroom-action-how"><b>Cómo ejecutarla</b><ol><li>Abre una nota local o una herramienta que tú elijas.</li><li>Usa este material ficticio: ${escapeHtml(material)}</li><li>Haz la acción indicada y conserva el resultado contigo. Tu producto final será: ${escapeHtml(deliverable)}</li></ol>${toolHelp}</div><p class="classroom-action-hint">No uses datos reales. ContaIA no abre herramientas ni ejecuta la actividad por ti.</p><button type="button" class="classroom-advisor-open" data-action="tutor-open">Abrir asesoría para este paso ${module.context?.documents?.length ? "· consultar un documento" : ""}</button><button type="button" class="button button-primary classroom-action-done" data-action="classroom-practice-step-done">${finalInstruction ? "Terminé la práctica · ir a Revisión" : "Terminé esta acción · siguiente instrucción"} <span aria-hidden="true">→</span></button></section>`;
  }
  return `<p class="classroom-guardrail">${escapeHtml(module.focus)}</p>`;
}

function renderResources(module) {
  const context = module.context;
  const docs = context?.documents?.length
    ? `<div><b>Material de referencia</b><ul>${context.documents.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`
    : "";
  const fields = context?.mustContain?.length
    ? `<div><b>Para preparar tu caso</b><ul>${context.mustContain.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`
    : "";
  const tools = (module.toolkit ?? []).map((tool) => `<article class="classroom-tool"><div><a href="${escapeHtml(tool.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(tool.name)} ↗</a><span>${escapeHtml(tool.role)}</span></div><p><b>Práctica:</b> ${escapeHtml(tool.activity)}</p><p><b>Límite:</b> ${escapeHtml(tool.guardrail)}</p></article>`).join("");
  const material = module.materialPath
    ? `<a class="classroom-material-link" href="${escapeHtml(module.materialPath)}" download>Descargar material de la clase <span aria-hidden="true">↓</span></a>`
    : `<p class="classroom-material-pending">El paquete didáctico detallado de esta clase está en preparación.</p>`;
  return `<details class="classroom-resources"><summary>Material y herramientas de apoyo <span aria-hidden="true">＋</span></summary><div class="classroom-resource-body">${docs || fields ? `<div class="classroom-resource-grid">${docs}${fields}</div>` : ""}${context?.format ? `<p><b>Formato sugerido:</b> ${escapeHtml(context.format)}</p>` : ""}${context?.protect ? `<p class="classroom-privacy"><b>Privacidad:</b> ${escapeHtml(context.protect)}</p>` : ""}${tools ? `<div class="classroom-tools"><b>Herramientas opcionales</b>${tools}</div>` : ""}${material}</div></details>`;
}

export function renderClassroom({ modules, exercises, state, onboarding = "", glossary = "", assetPath = (file) => file, avatarLabel = "Nora está lista.", voiceSupported = false, anam = { status: "idle", error: "" } }) {
  const moduleIndex = Math.max(0, modules.findIndex(({ id }) => id === state.activeModuleId));
  const module = modules[moduleIndex] ?? modules[0];
  // Bloque B (38): la plantilla de 6 momentos y, solo en la piloto, el
  // guion aprobado; la huella y la pregunta abierta se retoman de la
  // clase anterior y la huella guardada se muestra en el progreso.
  const script = restructuredScriptFor(module.id);
  // Bloque D (40): el título-problema se muestra donde ya existe
  // guion aprobado (piloto 01) o título aprobado (02 y 03); el resto
  // usa su título técnico.
  const problem = problemFor(module);
  const displayTitle = problem?.problemTitle ?? module.title;
  const footprints = state.classroomFootprints || {};
  const footprint = footprints[module.id] ?? null;
  const prevModule = modules[moduleIndex - 1] ?? null;
  const previousFootprint = prevModule ? (footprints[prevModule.id] ?? null) : null;
  const previousOpenQuestion = previousFootprint?.openQuestion || "";
  const conceptChoice = state.classroomConceptChoice?.moduleId === module.id ? state.classroomConceptChoice.choice : null;
  const errorChoice = state.classroomErrorChoice?.moduleId === module.id ? state.classroomErrorChoice.choice : null;
  const nextModule = modules[moduleIndex + 1] ?? null;
  const scene = buildClassroomScene(module, state.coursePhaseIndex, state.practiceStepIndex, {
    script, footprint, previousFootprint, previousOpenQuestion, conceptChoice, errorChoice,
    nextModuleTitle: nextModule?.title ?? "",
  });
  const latest = latestFootprint(footprints);
  const latestModule = latest ? modules.find(({ id }) => id === latest.moduleId) : null;
  const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
  const completedCount = state.completedModules.size;
  const percent = Math.round((completedCount / modules.length) * 100);
  const highestUnlockedPhase = state.highestUnlockedPhase ?? 0;
  const currentModuleComplete = state.completedModules.has(module.id);
  const routeActionLabel = currentModuleComplete ? "Revisar clase" : "Continuar clase";
  const phaseButtons = CLASSROOM_PHASES.map((phase, index) => {
    const status = index === scene.phaseIndex ? "Fase actual" : index < scene.phaseIndex ? "Fase revisada" : index <= highestUnlockedPhase ? "Disponible" : "Pendiente";
    return `<button type="button" class="classroom-phase-button ${scene.phaseIndex === index ? "is-active" : ""} ${scene.phaseIndex > index ? "is-past" : ""}" data-class-phase="${index}" aria-label="Fase ${index + 1}: ${escapeHtml(phase.label)} · ${status}" title="${status}" aria-current="${scene.phaseIndex === index ? "step" : "false"}" ${index > highestUnlockedPhase ? "disabled" : ""}><span>${String(index + 1).padStart(2, "0")}</span><b>${escapeHtml(phase.label)}</b></button>`;
  }).join("");
  const phasePrevious = scene.phaseIndex > 0
    ? `<button type="button" class="classroom-step-control" data-class-phase="${scene.phaseIndex - 1}">← ${escapeHtml(CLASSROOM_PHASES[scene.phaseIndex - 1].short)}</button>`
    : `<span class="classroom-control-spacer"></span>`;
  const phaseNext = scene.phaseIndex === 2
    ? ""
    : scene.phaseIndex < CLASSROOM_PHASES.length - 1
      ? `<button type="button" class="button button-primary classroom-phase-next" data-action="classroom-next-phase">${scene.phaseIndex === 0 ? "Listo · ver el concepto" : scene.phaseIndex === 1 ? "Ya revisé el ejemplo · iniciar práctica" : "Ya verifiqué · ir al cierre"} <span aria-hidden="true">→</span></button>`
      : `<button type="button" class="button button-primary" data-action="classroom-complete" data-module-id="${escapeHtml(module.id)}">${state.completedModules.has(module.id) ? "Clase completada ✓" : "Confirmar clase completada"}</button>`;
  const linkedExercise = exercise
    ? `<button type="button" class="classroom-practice-link" data-nav="${escapeHtml(exercise.id)}">Abrir práctica: ${escapeHtml(exercise.title)} <span aria-hidden="true">↗</span></button>`
    : "";
  const sessionLive = anam.status === "live";
  const liveConnecting = anam.status === "connecting";
  // Bloque 56: si el panel flotante del Asistente está abierto, el vídeo
  // de Anam vive ahí y el aula no renderiza su propio <video> (un solo
  // `nora-live-video` en el DOM; el botón sigue controlando la sesión).
  const videoInPanel = Boolean(anam.panelOpen);
  const liveActive = sessionLive && !videoInPanel;
  const liveStatus = anam.error || (videoInPanel && sessionLive ? "En vivo · el video está en el panel flotante de Nora." : liveActive ? "En vivo · el micrófono está activo." : liveConnecting ? "Conectando con Nora…" : "Al conectar, Anam procesará el audio para transcribirlo.");
  const liveButtonLabel = sessionLive ? "Desconectar avatar" : liveConnecting ? "Conectando…" : anam.error ? "Reintentar conexión" : "Conectar avatar en vivo";
  const nextClass = nextModule && scene.phaseIndex === CLASSROOM_PHASES.length - 1
    ? `<button type="button" class="classroom-next-class" data-class-module="${escapeHtml(nextModule.id)}">Continuar a la clase ${String(moduleIndex + 2).padStart(2, "0")} <span aria-hidden="true">→</span></button>`
    : "";

  const momentItems = CLASSROOM_MOMENTS.map((moment, index) => {
    const status = momentStatus(moment, scene.phaseIndex);
    const phaseLabel = CLASSROOM_PHASES[CLASSROOM_PHASE_ORDER.indexOf(moment.phaseId)]?.label ?? "";
    return `<li class="classroom-moment is-${status}" aria-current="${status === "current" ? "step" : "false"}"><span>${String(index + 1).padStart(2, "0")}</span><b>${escapeHtml(moment.label)}</b><small>${moment.minutes} min · ${escapeHtml(phaseLabel)}</small></li>`;
  }).join("");
  const latestFootprintBlock = latest && latestModule
    ? `<div class="classroom-latest-footprint" data-testid="classroom-latest-footprint"><span>TU ÚLTIMA HUELLA · CLASE ${String(latestModule.week).padStart(2, "0")}</span><p>“${escapeHtml(latest.entry.footprint)}”</p></div>`
    : "";
  const firstMomentNumber = firstMomentNumberForPhase(scene.phase.id);
  const momentKicker = scene.moments.map((moment) => moment.label.toUpperCase()).join(" · ");

  return `<main id="contenido" class="content classroom-content" tabindex="-1">
    ${renderReentry(modules, state, latest)}
    <header class="classroom-heading"><div><p class="eyebrow">AULA GUIADA · CON NORA</p><h1>Una acción<br/><em>a la vez.</em></h1><p>Nora te explica, te da una instrucción y espera. Tú ejecutas cada paso con el caso ficticio y decides cuándo continuar.</p></div><div class="classroom-course-progress"><span>CLASES COMPLETADAS</span><b>${completedCount}<small> / ${modules.length}</small></b><div class="progress-track" role="progressbar" aria-label="Clases completadas y fase actual" aria-valuenow="${completedCount}" aria-valuemin="0" aria-valuemax="${modules.length}"><span style="width:${percent}%"></span></div><p class="classroom-progress-explainer">Solo cuenta una clase cuando la confirmas en Cierre. La fase actual y el paso de práctica se conservan entre recargas.</p>${latestFootprintBlock}<p class="classroom-persistence-status" data-testid="classroom-persistence-status" role="status">${escapeHtml(state.storageWarning || "Las clases y la fase actual se guardan en este dispositivo hasta que borres el avance.")}</p><div class="classroom-primary-route" data-testid="classroom-primary-route"><span>RUTA ACTUAL · CLASE ${String(module.week).padStart(2, "0")} DE ${modules.length} · ${escapeHtml(scene.phase.label.toUpperCase())}</span><strong>${escapeHtml(displayTitle)}</strong><a class="button button-primary classroom-route-cta" href="#classroom-stage" aria-label="${routeActionLabel}: clase ${String(module.week).padStart(2, "0")}, ${escapeHtml(scene.phase.label)}, ${escapeHtml(displayTitle)}">${routeActionLabel} <span aria-hidden="true">→</span></a></div><button type="button" class="classroom-portfolio-link" data-action="download-portfolio">Descargar portafolio ↓</button><button type="button" class="classroom-clear-progress" data-action="clear-learning-progress">Borrar avance local</button></div></header>
    ${renderActCover(modules, state)}
    <div class="classroom-layout classroom-layout-live">
      <section id="classroom-stage" class="classroom-stage" data-testid="classroom-stage" tabindex="-1" aria-labelledby="classroom-module-title">
        <header class="classroom-stage-heading"><div><p class="eyebrow">CLASE ${String(module.week).padStart(2, "0")} · FASE ${String(scene.phaseIndex + 1).padStart(2, "0")} DE ${CLASSROOM_PHASES.length} · MOMENTO ${String(firstMomentNumber).padStart(2, "0")} DE 06</p><h2 id="classroom-module-title">${escapeHtml(displayTitle)}</h2>${problem ? `<p class="classroom-problem-subtitle">${escapeHtml(problem.problemSubtitle)}</p>` : ""}</div><span class="classroom-outcome">${state.completedModules.has(module.id) ? "COMPLETADA ✓" : "EN CURSO"}</span></header>
        <nav class="classroom-phase-nav" aria-label="Fases de la clase">${phaseButtons}</nav><ol class="classroom-moments" aria-label="Momentos de la clase">${momentItems}</ol><p class="classroom-phase-explainer" role="status">Fase ${scene.phaseIndex + 1} de ${CLASSROOM_PHASES.length}: <strong>${escapeHtml(scene.phase.label)}</strong>. Las fases se habilitan conforme avanzas; elegir una fase revisada no marca la clase como completada.</p>
        <section class="classroom-scene" data-scene="${escapeHtml(scene.id)}" aria-live="polite"><figure class="classroom-character ${state.tutor.avatarState === "explaining" && state.tutor.voiceEnabled ? "is-speaking" : ""} ${liveActive ? "is-live" : ""}" data-classroom-character role="img" aria-label="${escapeHtml(liveActive ? "Nora está impartiendo la clase en vivo." : avatarLabel)}"><div class="classroom-character-glow" aria-hidden="true"></div>${noraMascotHTML({ state: state.tutor.avatarState, hidden: liveActive })}${videoInPanel ? "" : `<video id="nora-live-video" class="classroom-live-video" data-anam-video autoplay playsinline ${liveActive ? "" : "hidden"} aria-label="Video en vivo de Nora"></video>`}<figcaption><span class="classroom-character-status" data-classroom-avatar-status>${escapeHtml(liveActive ? "Nora está en vivo." : avatarLabel)}</span><b>Nora · tutora de ContaIA</b></figcaption></figure><div class="classroom-scene-copy"><p class="classroom-scene-kicker">${escapeHtml(momentKicker)}</p><h3>${escapeHtml(scene.title)}</h3><p class="classroom-scene-lead">${escapeHtml(scene.lead)}</p>${renderSceneContent(scene, module)}</div>${noraDemoCaptionHTML({ variant: "compact", context: "app", reducedMotion: prefersReducedMotion() })}</section>
        <div class="classroom-phase-controls" role="group" aria-label="Siguiente acción de la clase">${phasePrevious}${phaseNext}${nextClass}</div>
        <div class="classroom-stage-controls"><button type="button" class="classroom-live-button" data-action="anam-toggle" data-testid="anam-toggle" aria-pressed="${sessionLive}" ${liveConnecting ? "disabled" : ""}>${escapeHtml(liveButtonLabel)} <span aria-hidden="true">${sessionLive ? "Ⅱ" : liveConnecting ? "…" : "◉"}</span></button><span class="classroom-live-status${anam.error ? " is-error" : ""}" data-anam-status role="${anam.error ? "alert" : "status"}" aria-live="polite">${anam.error ? "⚠ " : ""}${escapeHtml(liveStatus)}</span><button type="button" class="classroom-narrate-button" data-action="classroom-narrate" data-classroom-voice-button ${(voiceSupported || liveActive) ? "" : "disabled"}><span data-classroom-voice-label>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Detener voz" : "Repetir consigna"}</span> <span aria-hidden="true" data-classroom-voice-icon>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Ⅱ" : "▶"}</span></button>${linkedExercise}</div>
        <p class="classroom-live-privacy">Nora dicta la consigna; tú realizas cada acción. El micrófono se usa para conversación en vivo. No se envían tus notas ni el progreso guardado.</p>
        ${renderResources(module)}
        <p class="classroom-storage-note" role="status">${escapeHtml(state.storageWarning || "Tu progreso de clases y prácticas se guarda localmente; el chat y tus respuestas no se almacenan.")}</p>
      </section>
    </div>
    ${onboarding}
    ${glossary}
    <p class="course-disclaimer"><strong>Alcance educativo.</strong> Los casos del laboratorio son ficticios. Los módulos fiscales no determinan obligaciones ni sustituyen la revisión de fuentes vigentes y de una persona profesional calificada.</p>
  </main>`;
}
