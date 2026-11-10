import { noraDemoCaptionHTML, noraMascotHTML } from "./mascot/nora-mascot.js";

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

export function buildClassroomScene(module, phaseIndex = 0, practiceStepIndex = 0) {
  if (!module) throw new TypeError("Se requiere un módulo para construir la escena del aula.");
  const phase = CLASSROOM_PHASES[normalizePhaseIndex(phaseIndex)];
  const guide = module.guide ?? {};
  const foundation = module.teachFirst ?? {};
  const demonstration = module.demonstration ?? {};
  const concepts = Array.isArray(foundation.concepts) ? foundation.concepts : [];
  const steps = Array.isArray(guide.steps) ? guide.steps : [];
  const activeStepIndex = steps.length ? Math.min(Math.max(Number.isInteger(practiceStepIndex) ? practiceStepIndex : 0, 0), steps.length - 1) : 0;
  const activeStep = steps[activeStepIndex] ?? "Revisa el ejemplo ficticio y anota qué comprobarías.";
  let scene;

  if (phase.id === "activate") {
    scene = {
      id: phase.id,
      title: "Empecemos por una pregunta",
      lead: guide.opening || module.focus,
      calloutLabel: "OBJETIVO DE APRENDIZAJE",
      callout: module.outcome || module.focus,
      narration: `${guide.opening || module.focus} La meta es ${module.outcome || module.focus} Antes de avanzar, piensa o dime en voz alta qué sabes ya de ${module.title.toLowerCase()} y qué te gustaría poder hacer al terminar.`,
    };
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
      narration: `Para cerrar, prepara tú la evidencia de aprendizaje: ${guide.deliverable || module.outcome}. Dime en tus palabras qué aprendiste y qué revisarías antes de usarlo en un caso real. La clase solo se marca completa cuando tú lo confirmes. ${module.outcome || module.focus}`,
    };
  }

  return { ...scene, phase, phaseIndex: normalizePhaseIndex(phaseIndex) };
}

function renderSceneContent(scene, module) {
  const demonstration = scene.before || scene.after
    ? `<div class="classroom-demonstration" data-testid="module-demo-${escapeHtml(module.id)}"><article><span>ANTES</span><p>${escapeHtml(scene.before || "—")}</p></article><article><span>PROPUESTA DE REFERENCIA</span><p>${escapeHtml(scene.after || "—")}</p></article>${scene.why ? `<p class="classroom-demo-why"><b>Qué observar:</b> ${escapeHtml(scene.why)}</p>` : ""}</div>`
    : "";
  if (scene.id === "activate" || scene.id === "review" || scene.id === "close") {
    return `<div class="classroom-callout"><span>${escapeHtml(scene.calloutLabel)}</span><p>${escapeHtml(scene.callout)}</p></div>${scene.guardrail ? `<p class="classroom-guardrail"><b>Recuerda:</b> ${escapeHtml(scene.guardrail)}</p>` : ""}${scene.id === "review" ? demonstration : ""}`;
  }
  if (scene.id === "concept") {
    const concepts = scene.concepts.length
      ? `<ul class="classroom-concepts">${scene.concepts.map(([term, meaning]) => `<li><b>${escapeHtml(term)}</b><span>${escapeHtml(meaning)}</span></li>`).join("")}</ul>`
      : "";
    return `${concepts}<div class="classroom-example"><span>EJEMPLO SENCILLO</span><p>${escapeHtml(scene.example)}</p></div>${demonstration}`;
  }
  if (scene.id === "practice") {
    const material = module.context?.documents?.[0] || "el caso ficticio del módulo";
    const deliverable = module.guide?.deliverable || module.outcome || module.focus;
    const tool = module.toolkit?.[0];
    const toolHelp = tool ? `<p class="classroom-action-tool"><b>Opción para practicar:</b> ${escapeHtml(tool.name)} · ${escapeHtml(tool.activity)} <span>${escapeHtml(tool.guardrail)}</span></p>` : "";
    const finalInstruction = scene.stepIndex + 1 >= scene.stepCount;
    return `<section class="classroom-action-card" aria-labelledby="classroom-action-title"><p class="classroom-action-counter">ACCIÓN ${String(scene.stepIndex + 1).padStart(2, "0")} / ${String(scene.stepCount).padStart(2, "0")} · LA HACES TÚ</p><h4 id="classroom-action-title">Tu instrucción</h4><p class="classroom-action-instruction" data-testid="classroom-current-instruction">${escapeHtml(scene.activeStep)}</p><div class="classroom-action-how"><b>Cómo ejecutarla</b><ol><li>Abre una nota local o una herramienta que tú elijas.</li><li>Usa este material ficticio: ${escapeHtml(material)}</li><li>Haz la acción indicada y conserva el resultado contigo. Tu producto final será: ${escapeHtml(deliverable)}</li></ol>${toolHelp}</div><p class="classroom-action-hint">No uses datos reales. ContaIA no abre herramientas ni ejecuta la actividad por ti.</p><button type="button" class="classroom-advisor-open" data-action="tutor-open">Abrir asesoría para este paso ${module.context?.documents?.length ? "· consultar un documento" : ""}</button><button type="button" class="button button-primary classroom-action-done" data-action="classroom-practice-step-done">${finalInstruction ? "Terminé la práctica · ir a Revisión" : "Terminé esta acción · siguiente instrucción"} <span aria-hidden="true">→</span></button></section>`;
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
  const scene = buildClassroomScene(module, state.coursePhaseIndex, state.practiceStepIndex);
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
  const nextModule = modules[moduleIndex + 1];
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
  const liveActive = anam.status === "live";
  const liveConnecting = anam.status === "connecting";
  const liveStatus = anam.error || (liveActive ? "En vivo · el micrófono está activo." : liveConnecting ? "Conectando con Nora…" : "Al conectar, Anam procesará el audio para transcribirlo.");
  const liveButtonLabel = liveActive ? "Desconectar avatar" : liveConnecting ? "Conectando…" : "Conectar avatar en vivo";
  const nextClass = nextModule && scene.phaseIndex === CLASSROOM_PHASES.length - 1
    ? `<button type="button" class="classroom-next-class" data-class-module="${escapeHtml(nextModule.id)}">Continuar a la clase ${String(moduleIndex + 2).padStart(2, "0")} <span aria-hidden="true">→</span></button>`
    : "";

  return `<main id="contenido" class="content classroom-content" tabindex="-1">
    <header class="classroom-heading"><div><p class="eyebrow">AULA GUIADA · CON NORA</p><h1>Una acción<br/><em>a la vez.</em></h1><p>Nora te explica, te da una instrucción y espera. Tú ejecutas cada paso con el caso ficticio y decides cuándo continuar.</p></div><div class="classroom-course-progress"><span>CLASES COMPLETADAS</span><b>${completedCount}<small> / ${modules.length}</small></b><div class="progress-track" role="progressbar" aria-label="Clases completadas y fase actual" aria-valuenow="${completedCount}" aria-valuemin="0" aria-valuemax="${modules.length}"><span style="width:${percent}%"></span></div><p class="classroom-progress-explainer">Solo cuenta una clase cuando la confirmas en Cierre. La fase actual y el paso de práctica se conservan entre recargas.</p><p class="classroom-persistence-status" data-testid="classroom-persistence-status" role="status">${escapeHtml(state.storageWarning || "Las clases y la fase actual se guardan en este dispositivo hasta que borres el avance.")}</p><div class="classroom-primary-route" data-testid="classroom-primary-route"><span>RUTA ACTUAL · CLASE ${String(module.week).padStart(2, "0")} DE ${modules.length} · ${escapeHtml(scene.phase.label.toUpperCase())}</span><strong>${escapeHtml(module.title)}</strong><a class="button button-primary classroom-route-cta" href="#classroom-stage" aria-label="${routeActionLabel}: clase ${String(module.week).padStart(2, "0")}, ${escapeHtml(scene.phase.label)}, ${escapeHtml(module.title)}">${routeActionLabel} <span aria-hidden="true">→</span></a></div><button type="button" class="classroom-portfolio-link" data-action="download-portfolio">Descargar portafolio ↓</button><button type="button" class="classroom-clear-progress" data-action="clear-learning-progress">Borrar avance local</button></div></header>
    <div class="classroom-layout classroom-layout-live">
      <section id="classroom-stage" class="classroom-stage" data-testid="classroom-stage" tabindex="-1" aria-labelledby="classroom-module-title">
        <header class="classroom-stage-heading"><div><p class="eyebrow">CLASE ${String(module.week).padStart(2, "0")} · FASE ${String(scene.phaseIndex + 1).padStart(2, "0")} DE ${CLASSROOM_PHASES.length}</p><h2 id="classroom-module-title">${escapeHtml(module.title)}</h2></div><span class="classroom-outcome">${state.completedModules.has(module.id) ? "COMPLETADA ✓" : "EN CURSO"}</span></header>
        <nav class="classroom-phase-nav" aria-label="Fases de la clase">${phaseButtons}</nav><p class="classroom-phase-explainer" role="status">Fase ${scene.phaseIndex + 1} de ${CLASSROOM_PHASES.length}: <strong>${escapeHtml(scene.phase.label)}</strong>. Las fases se habilitan conforme avanzas; elegir una fase revisada no marca la clase como completada.</p>
        <section class="classroom-scene" data-scene="${escapeHtml(scene.id)}" aria-live="polite"><figure class="classroom-character ${state.tutor.avatarState === "explaining" && state.tutor.voiceEnabled ? "is-speaking" : ""} ${liveActive ? "is-live" : ""}" data-classroom-character role="img" aria-label="${escapeHtml(liveActive ? "Nora está impartiendo la clase en vivo." : avatarLabel)}"><div class="classroom-character-glow" aria-hidden="true"></div>${noraMascotHTML({ state: state.tutor.avatarState, hidden: liveActive })}<video id="nora-live-video" class="classroom-live-video" data-anam-video autoplay playsinline ${liveActive ? "" : "hidden"} aria-label="Video en vivo de Nora"></video><figcaption><span class="classroom-character-status" data-classroom-avatar-status>${escapeHtml(liveActive ? "Nora está en vivo." : avatarLabel)}</span><b>Nora · tutora de ContaIA</b></figcaption></figure><div class="classroom-scene-copy"><p class="classroom-scene-kicker">${escapeHtml(scene.phase.label.toUpperCase())}</p><h3>${escapeHtml(scene.title)}</h3><p class="classroom-scene-lead">${escapeHtml(scene.lead)}</p>${renderSceneContent(scene, module)}</div>${noraDemoCaptionHTML({ variant: "compact", context: "app", reducedMotion: prefersReducedMotion() })}</section>
        <div class="classroom-phase-controls" role="group" aria-label="Siguiente acción de la clase">${phasePrevious}${phaseNext}${nextClass}</div>
        <div class="classroom-stage-controls"><button type="button" class="classroom-live-button" data-action="anam-toggle" data-testid="anam-toggle" aria-pressed="${liveActive}" ${liveConnecting ? "disabled" : ""}>${escapeHtml(liveButtonLabel)} <span aria-hidden="true">${liveActive ? "Ⅱ" : liveConnecting ? "…" : "◉"}</span></button><span class="classroom-live-status" data-anam-status role="status" aria-live="polite">${escapeHtml(liveStatus)}</span><button type="button" class="classroom-narrate-button" data-action="classroom-narrate" data-classroom-voice-button ${(voiceSupported || liveActive) ? "" : "disabled"}><span data-classroom-voice-label>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Detener voz" : "Repetir consigna"}</span> <span aria-hidden="true" data-classroom-voice-icon>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Ⅱ" : "▶"}</span></button>${linkedExercise}</div>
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
