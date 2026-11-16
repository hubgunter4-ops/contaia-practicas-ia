import { noraDemoCaptionHTML, noraMascotHTML } from "./mascot/nora-mascot.js";
import {
  buildClassroomLessons, checkLabPieces, defaultClassroomLessonId, drivePreviewUrl, driveViewUrl,
  formatTranscriptTime, flattenClassroomLessons, DRIVE_FOLDER_URL, INSTRUCTION_GUIDES, LAB_PIECES,
  LAB_URL, VIDEO_TRANSCRIPTS,
} from "./course-videos.js";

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

function defaultClassroomUi() {
  return {
    lessonId: "", tab: "transcripcion", wsSection: "instructions",
    videoOpen: false, insElapsed: 0, insPlaying: false, insFinished: false,
    done: {}, notes: {}, labText: {}, labReview: null,
  };
}

function classroomLessonDurationLabel(video) {
  return video.durationSeconds >= 60 ? "1:00" : "0:30";
}

function renderVideoStage(module, lesson, videoOpen) {
  const video = lesson.video;
  const player = videoOpen
    ? `<iframe class="classroom-video-frame" src="${drivePreviewUrl(video.driveId)}" title="${escapeHtml(lesson.title)} · ${escapeHtml(module.title)}" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`
    : `<button type="button" class="classroom-video-poster" data-action="classroom-play-video" aria-label="Reproducir ${escapeHtml(lesson.title)}"><span class="classroom-video-poster-kicker">${escapeHtml(video.label.toUpperCase())} · CON NORA</span><span class="classroom-video-poster-title">${escapeHtml(module.title)}</span><span class="classroom-video-play" aria-hidden="true">▶</span><span class="classroom-video-duration">${classroomLessonDurationLabel(video)}</span></button>`;
  return `<div class="classroom-video">${player}</div>`;
}

function renderPrepCard(title, reason, evidence) {
  return `<div class="classroom-prep-card" role="status"><span class="classroom-prep-lock" aria-hidden="true">🔒</span><h4>${escapeHtml(title)}</h4><p>${escapeHtml(reason)}</p>${evidence ? `<p class="classroom-prep-evidence"><b>Evidencia del módulo:</b> ${escapeHtml(evidence)}</p>` : ""}</div>`;
}

function renderInsPlayer(module, lesson, ui) {
  const guide = lesson.guide;
  if (ui.insFinished) {
    return `<div class="classroom-ins-done" role="status"><p><b>Video de instrucciones cerrado.</b> Ya tienes los pasos de “${escapeHtml(guide.title)}”.</p><p>Nora está lista en el chat para tus dudas.</p><div class="classroom-ins-done-actions"><button type="button" class="button button-primary" data-action="classroom-goto-practice">Ir a la práctica del módulo <span aria-hidden="true">→</span></button><button type="button" class="button button-quiet" data-action="classroom-ins-replay">Ver el video otra vez</button></div></div>`;
  }
  const elapsed = Math.min(Math.max(Number(ui.insElapsed) || 0, 0), guide.durationSeconds);
  const activeStep = Math.min(Math.floor(elapsed / 10), guide.steps.length - 1);
  const percent = Math.round((elapsed / guide.durationSeconds) * 100);
  const steps = guide.steps.map((step, index) => `<li class="${index === activeStep ? "is-active" : ""} ${index < activeStep ? "is-past" : ""}" data-ins-step="${index}"><span>${formatTranscriptTime(index * 10)}</span><p>${escapeHtml(step)}</p></li>`).join("");
  return `<div class="classroom-ins-player" data-ins-player><p class="classroom-ins-kicker">VIDEO DE INSTRUCCIONES · ${escapeHtml(guide.practice.toUpperCase())} · CON NORA</p><h4>${escapeHtml(guide.title)}</h4><ol class="classroom-ins-steps">${steps}</ol><div class="classroom-ins-progress" role="progressbar" aria-label="Avance del video de instrucciones" aria-valuenow="${Math.floor(elapsed)}" aria-valuemin="0" aria-valuemax="${guide.durationSeconds}"><span data-ins-bar style="width:${percent}%"></span></div><p class="classroom-ins-time"><span data-ins-time>${formatTranscriptTime(elapsed)}</span> / ${formatTranscriptTime(guide.durationSeconds)}</p><div class="classroom-ins-controls"><button type="button" class="button button-primary" data-action="classroom-ins-toggle">${ui.insPlaying ? "Pausar" : "Reproducir"} <span aria-hidden="true">${ui.insPlaying ? "Ⅱ" : "▶"}</span></button><button type="button" class="button button-quiet" data-action="classroom-ins-finish">Terminar y cerrar el video</button></div><p class="classroom-ins-note">Recorrido en página con el guion en borrador; se sustituirá por el video de instrucciones de Nora cuando esté grabado.</p></div>`;
}

function renderLabPieces(labText, review) {
  const pieces = checkLabPieces(labText);
  return `<ul class="classroom-lab-pieces">${LAB_PIECES.map((piece) => {
    const found = pieces.found.includes(piece.id);
    return `<li class="${found ? "is-met" : "is-missing"}" data-lab-piece="${escapeHtml(piece.id)}"><span aria-hidden="true">${found ? "✓" : "○"}</span><div><b>${escapeHtml(piece.label)}</b><span>${escapeHtml(piece.hint)}</span></div></li>`;
  }).join("")}</ul>${review ? `<p class="classroom-lab-review" role="status">${review.found.length === LAB_PIECES.length ? "✓ Tu instrucción tiene las 5 piezas. Revísala una vez más antes de usarla." : `Tienes ${review.found.length} de 5 piezas. Faltan: ${review.missing.map((id) => LAB_PIECES.find((piece) => piece.id === id)?.label ?? id).join(", ")}.`}</p>` : ""}`;
}

function renderLabStage(module, exercise, ui) {
  const labText = ui.labText[module.id] ?? "";
  const review = ui.labReview && ui.labReview.moduleId === module.id ? ui.labReview : null;
  const instructionsDone = Boolean(ui.done[`${module.id}-instrucciones`]);
  const practiceDone = Boolean(ui.done[`${module.id}-practica`]);
  const route = [
    { label: "Mira las instrucciones", state: instructionsDone ? "done" : "todo" },
    { label: "Ingresa tus instrucciones", state: "active" },
    { label: "Revísalas con Nora", state: review ? "done" : "todo" },
    { label: "Entrega tu evidencia", state: practiceDone ? "done" : "todo" },
  ];
  return `<section class="classroom-lab" aria-labelledby="classroom-lab-title">
    <p class="classroom-lab-kicker">APRENDIZAJE GUIADO · MODO LABORATORIO</p>
    <h4 id="classroom-lab-title">Práctica: ${escapeHtml(exercise?.title || "Práctica de laboratorio")}</h4>
    <ol class="classroom-lab-route">${route.map((stop, index) => `<li class="is-${stop.state}"><span>${String(index + 1).padStart(2, "0")}</span>${escapeHtml(stop.label)}</li>`).join("")}</ol>
    <div class="classroom-lab-grid">
      <div class="classroom-lab-card"><label for="labPrompt"><b>Ingresa tus instrucciones</b><span>Escribe tu prompt de práctica para este módulo. Nora revisa que tenga las 5 piezas.</span></label><textarea id="labPrompt" data-lab-instructions data-module-id="${escapeHtml(module.id)}" rows="6" maxlength="1600" placeholder="Escribe aquí tus instrucciones para esta práctica…">${escapeHtml(labText)}</textarea>${renderLabPieces(labText, review)}<button type="button" class="button button-primary" data-action="classroom-lab-review">Revisar con Nora <span aria-hidden="true">→</span></button><a class="classroom-lab-external" href="${LAB_URL}" target="_blank" rel="noopener noreferrer">Resolver en el Laboratorio ContaIA ↗</a><p class="classroom-action-hint">No uses datos reales. ContaIA no abre herramientas ni ejecuta la actividad por ti.</p></div>
      <div class="classroom-lab-card classroom-lab-assistant"><p class="classroom-lab-assistant-kicker">NORA · TUTORA</p><p><b>Te reviso las instrucciones pieza por pieza.</b></p><p>Escribe tus instrucciones y pulsa «Revisar con Nora». Te diré qué piezas tienes y cuáles faltan; para dudas, pregúntame en el chat.</p><div class="classroom-lab-quick"><button type="button" data-action="classroom-lab-ask" data-question="¿Cómo empiezo esta práctica?">¿Cómo empiezo?</button><button type="button" data-action="classroom-lab-ask" data-question="¿Qué evidencia entrego en este módulo?">¿Qué evidencia entrego?</button><button type="button" data-action="classroom-lab-ask" data-question="Explícame este tema de forma sencilla.">Explícame en sencillo</button></div></div>
    </div>
    <p class="classroom-lab-evidence"><b>Evidencia:</b> ${escapeHtml(module.guide?.deliverable || module.outcome || module.focus)}</p>
  </section>`;
}

function renderLessonStage(module, lesson, exercise, scene, ui, renderSession) {
  if (lesson.kind === "apertura" || lesson.kind === "cierre") {
    if (!lesson.video) return renderPrepCard(lesson.kind === "apertura" ? "Video de apertura en preparación" : "Video de cierre en preparación", "El video de este módulo todavía no está grabado.", module.guide?.deliverable || module.outcome);
    return renderVideoStage(module, lesson, ui.videoOpen);
  }
  if (lesson.kind === "instrucciones") {
    if (!lesson.guide) return renderPrepCard("Guion en preparación", "El video de instrucciones de este módulo todavía no tiene guion aprobado.", module.guide?.deliverable || module.outcome);
    return renderInsPlayer(module, lesson, ui);
  }
  if (lesson.kind === "practica") return renderLabStage(module, exercise, ui);
  return renderSession(scene, module);
}

function renderWorkspace(module, lesson, exercise, ui) {
  const guide = lesson.guide ?? INSTRUCTION_GUIDES[module.id] ?? null;
  const labText = ui.labText[module.id] ?? "";
  const practiceDone = Boolean(ui.done[`${module.id}-practica`]);
  const wsSection = ui.wsSection || "instructions";
  const sectionButtons = [["instructions", "Instructions"], ["evidence", "Evidencia a entregar"], ["criteria", "Criterios de revisión"]].map(([id, label]) => `<button type="button" class="${wsSection === id ? "is-active" : ""}" data-classroom-ws-section="${id}" aria-pressed="${wsSection === id}">${label}</button>`).join("");
  let sectionBody = "";
  if (wsSection === "evidence") {
    sectionBody = `<p><b>Evidencia a entregar</b></p><p>${escapeHtml(module.guide?.deliverable || module.outcome || module.focus)}</p>`;
  } else if (wsSection === "criteria") {
    const rubric = exercise?.rubric ?? [];
    sectionBody = rubric.length
      ? `<p><b>Criterios de revisión</b></p><ol>${rubric.map((criterion) => `<li>${escapeHtml(criterion.label)}</li>`).join("")}</ol>`
      : `<p><b>Criterios de revisión</b></p><p>${escapeHtml(module.guide?.checkpoint || module.outcome || module.focus)}</p>`;
  } else {
    const steps = guide ? guide.steps : (module.guide?.steps ?? []);
    sectionBody = `<p><b>${escapeHtml(guide ? guide.title : "Pasos de la práctica")}</b></p><ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>${guide ? `<button type="button" class="classroom-ws-video-link" data-classroom-lesson="${escapeHtml(`${module.id}-instrucciones`)}">Ver video de instrucciones ▶</button>` : ""}`;
  }
  return `<section class="classroom-workspace" aria-labelledby="classroom-workspace-title">
    <header class="classroom-workspace-heading"><div><p class="eyebrow">MODO LABORATORIO · APRENDIZAJE GUIADO</p><h3 id="classroom-workspace-title">Laboratorio de este módulo</h3></div><button type="button" class="button button-primary" data-action="classroom-lab-open">Entrar al laboratorio de este módulo <span aria-hidden="true">→</span></button></header>
    <div class="classroom-workspace-grid">
      <div class="classroom-ws-nora"><p class="classroom-ws-kicker">NORA · TUTORA</p><p><b>Escribe tu prompt de práctica</b></p><textarea data-lab-instructions data-module-id="${escapeHtml(module.id)}" rows="5" maxlength="1600" placeholder="Escribe aquí tus instrucciones para esta práctica…" aria-label="Escribe tu prompt de práctica">${escapeHtml(labText)}</textarea><a class="classroom-lab-external" href="${LAB_URL}" target="_blank" rel="noopener noreferrer">Abrir el Laboratorio ContaIA ↗</a><p class="classroom-ws-chips" aria-label="Piezas de la instrucción">${LAB_PIECES.map((piece) => `<span>${escapeHtml(piece.label)}</span>`).join("")}</p></div>
      <div class="classroom-ws-instructions"><div class="classroom-ws-tabs" role="group" aria-label="Secciones de instrucciones">${sectionButtons}</div><p class="classroom-ws-progress">${practiceDone ? "1 of 1 completed" : "0 of 1 completed"}</p><div class="classroom-ws-body">${sectionBody}</div></div>
    </div>
  </section>`;
}

function lessonTranscriptCues(module, lesson) {
  if ((lesson.kind === "apertura" || lesson.kind === "cierre") && lesson.video) {
    return VIDEO_TRANSCRIPTS[lesson.id] ?? null;
  }
  if (lesson.kind === "instrucciones" && lesson.guide) {
    return lesson.guide.steps.map((step, index) => ({ start: index * 10, text: step }));
  }
  if (lesson.kind === "practica" && INSTRUCTION_GUIDES[module.id]) {
    return INSTRUCTION_GUIDES[module.id].steps.map((step, index) => ({ start: index * 10, text: step }));
  }
  return null;
}

function renderTabs(module, lesson, exercise, ui) {
  const tab = ui.tab || "transcripcion";
  const cues = lessonTranscriptCues(module, lesson);
  const transcript = cues
    ? `<ol class="classroom-transcript">${cues.map((cue) => `<li><span>${formatTranscriptTime(cue.start)}</span><p>${escapeHtml(cue.text)}</p></li>`).join("")}</ol>`
    : `<p class="classroom-tab-empty">Esta lección no tiene transcripción. ${lesson.kind === "sesion" ? "La sesión guiada se sigue por las 5 fases." : "El contenido está en preparación."}</p>`;
  const note = ui.notes[lesson.id] ?? "";
  const files = [];
  if (lesson.video) {
    files.push(`<li><b>Video · ${escapeHtml(lesson.title)}</b><span>${escapeHtml(classroomLessonDurationLabel(lesson.video))} · Drive</span><span class="classroom-file-actions"><a href="${driveViewUrl(lesson.video.driveId)}" target="_blank" rel="noopener noreferrer">Ver ↗</a><button type="button" data-action="classroom-download-srt" data-lesson-id="${escapeHtml(lesson.id)}">Descargar .srt ↓</button></span></li>`);
  }
  if (module.materialPath) {
    files.push(`<li><b>Material de la clase</b><span>Guía del módulo</span><span class="classroom-file-actions"><a href="${escapeHtml(module.materialPath)}">Abrir ↗</a></span></li>`);
  }
  files.push(`<li><b>Laboratorio ContaIA</b><span>Prácticas del curso</span><span class="classroom-file-actions"><a href="${LAB_URL}" target="_blank" rel="noopener noreferrer">Abrir ↗</a></span></li>`);
  files.push(`<li><b>Carpeta de videos en Drive</b><span>Videos guiados · Módulos 1–3</span><span class="classroom-file-actions"><a href="${DRIVE_FOLDER_URL}" target="_blank" rel="noopener noreferrer">Abrir ↗</a></span></li>`);
  const tabs = [["transcripcion", "Transcripción"], ["notas", "Notas"], ["archivos", "Archivos"]].map(([id, label]) => `<button type="button" role="tab" id="classroom-tab-${id}" aria-selected="${tab === id}" aria-controls="classroom-panel-${id}" data-classroom-tab="${id}">${label}</button>`).join("");
  return `<section class="classroom-tabs" aria-label="Material de la lección"><div class="classroom-tab-list" role="tablist">${tabs}</div>
    <div class="classroom-tab-panel" role="tabpanel" id="classroom-panel-transcripcion" aria-labelledby="classroom-tab-transcripcion" ${tab === "transcripcion" ? "" : "hidden"}>${transcript}</div>
    <div class="classroom-tab-panel" role="tabpanel" id="classroom-panel-notas" aria-labelledby="classroom-tab-notas" ${tab === "notas" ? "" : "hidden"}><label for="classroom-note"><b>Tu nota de esta lección</b></label><textarea id="classroom-note" data-classroom-note data-lesson-id="${escapeHtml(lesson.id)}" rows="6" maxlength="2000" placeholder="Escribe una idea, duda o ejemplo para repasar…">${escapeHtml(note)}</textarea><p class="classroom-note-meta">Se guarda solo en este dispositivo; no se envía a ningún servidor.</p></div>
    <div class="classroom-tab-panel" role="tabpanel" id="classroom-panel-archivos" aria-labelledby="classroom-tab-archivos" ${tab === "archivos" ? "" : "hidden"}><ul class="classroom-files">${files.join("")}</ul></div>
  </section>`;
}

function renderCoursePanel(modules, exercises, module, currentLesson, ui) {
  const totalLessons = modules.length * 5;
  const doneCount = Object.keys(ui.done || {}).filter((id) => ui.done[id]).length;
  const percent = Math.round((doneCount / totalLessons) * 100);
  const items = modules.map((item) => {
    const itemExercise = exercises.find(({ id }) => item.exerciseIds?.includes(id));
    const itemLessons = buildClassroomLessons(item, itemExercise);
    const itemDone = itemLessons.filter((lesson) => ui.done[lesson.id]).length;
    const isActive = item.id === module.id;
    const lessons = itemLessons.map((lesson) => {
      const isCurrent = lesson.id === currentLesson.id;
      const isDone = Boolean(ui.done[lesson.id]);
      const status = lesson.locked ? "🔒" : isDone ? "✓" : isCurrent ? "▶" : "";
      const statusLabel = lesson.locked ? lesson.lockReason : isDone ? "Completada" : isCurrent ? "Lección actual" : "";
      return `<li><button type="button" class="classroom-lesson-button ${isCurrent ? "is-active" : ""} ${isDone ? "is-done" : ""}" data-classroom-lesson="${escapeHtml(lesson.id)}" ${lesson.locked ? "disabled" : ""} aria-label="${escapeHtml(lesson.title)} · ${escapeHtml(lesson.detail)}${statusLabel ? ` · ${escapeHtml(statusLabel)}` : ""}"><span class="classroom-lesson-kind">${escapeHtml(lesson.kind === "sesion" ? "Sesión" : lesson.kind === "practica" ? "Práctica" : lesson.kind === "instrucciones" ? "Instrucciones" : lesson.kind === "apertura" ? "Apertura" : "Cierre")}</span><span class="classroom-lesson-text"><b>${escapeHtml(lesson.title)}</b><span>${escapeHtml(lesson.detail)}${lesson.kind === "practica" ? " · Aprendizaje guiado" : ""}${lesson.locked ? ` · ${escapeHtml(lesson.lockReason)}` : ""}</span></span><span class="classroom-lesson-mark" aria-hidden="true">${status}</span></button></li>`;
    }).join("");
    return `<details class="classroom-panel-module" ${isActive ? "open" : ""}><summary><span class="classroom-panel-week">MÓDULO ${String(item.week).padStart(2, "0")} · SEMANA ${String(item.week).padStart(2, "0")}</span><b>${escapeHtml(item.title)}</b><span class="classroom-panel-count">${itemDone}/5</span></summary><ul class="classroom-panel-lessons">${lessons}</ul></details>`;
  }).join("");
  return `<aside class="classroom-course-panel" aria-label="Contenido del curso">
    <div class="classroom-panel-heading"><p class="eyebrow">CONTENIDO DEL CURSO</p><p><b>El objetivo de hoy:</b> ${escapeHtml(module.outcome || module.focus)}</p><div class="classroom-panel-progress"><span>${doneCount} de ${totalLessons} lecciones completadas</span><div class="progress-track" role="progressbar" aria-label="Lecciones completadas" aria-valuenow="${doneCount}" aria-valuemin="0" aria-valuemax="${totalLessons}"><span style="width:${percent}%"></span></div></div></div>
    ${items}
    <p class="classroom-panel-foot">Módulos 4–10: videos en preparación. Las sesiones guiadas y las prácticas ya están disponibles.</p>
  </aside>`;
}

export function renderClassroom({ modules, exercises, state, onboarding = "", glossary = "", assetPath = (file) => file, avatarLabel = "Nora está lista.", voiceSupported = false, anam = { status: "idle", error: "" }, classroomUi = {} }) {
  const ui = { ...defaultClassroomUi(), ...classroomUi, done: classroomUi.done ?? {}, notes: classroomUi.notes ?? {}, labText: classroomUi.labText ?? {} };
  const moduleIndex = Math.max(0, modules.findIndex(({ id }) => id === state.activeModuleId));
  const module = modules[moduleIndex] ?? modules[0];
  const scene = buildClassroomScene(module, state.coursePhaseIndex, state.practiceStepIndex);
  const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
  const completedCount = state.completedModules.size;
  const percent = Math.round((completedCount / modules.length) * 100);
  const highestUnlockedPhase = state.highestUnlockedPhase ?? 0;
  const currentModuleComplete = state.completedModules.has(module.id);
  const routeActionLabel = currentModuleComplete ? "Revisar clase" : "Continuar clase";
  const lessons = buildClassroomLessons(module, exercise);
  const defaultLessonId = defaultClassroomLessonId(module, exercise);
  const currentLesson = lessons.find((lesson) => lesson.id === ui.lessonId && !lesson.locked) ?? lessons.find((lesson) => lesson.id === defaultLessonId) ?? lessons[2];
  const allAvailable = flattenClassroomLessons(modules, exercises).filter(({ lesson }) => !lesson.locked);
  const currentAvailableIndex = Math.max(0, allAvailable.findIndex(({ lesson }) => lesson.id === currentLesson.id));
  const previousAvailable = allAvailable[currentAvailableIndex - 1];
  const nextAvailable = allAvailable[currentAvailableIndex + 1];
  const lessonDone = Boolean(ui.done[currentLesson.id]);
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
  const lessonKindLabel = { apertura: "Apertura", instrucciones: "Instrucciones", sesion: "Sesión guiada", practica: "Práctica", cierre: "Cierre" }[currentLesson.kind] || "Lección";

  const renderSession = (sessionScene, sessionModule) => `<nav class="classroom-phase-nav" aria-label="Fases de la clase">${phaseButtons}</nav><p class="classroom-phase-explainer" role="status">Fase ${sessionScene.phaseIndex + 1} de ${CLASSROOM_PHASES.length}: <strong>${escapeHtml(sessionScene.phase.label)}</strong>. Las fases se habilitan conforme avanzas; elegir una fase revisada no marca la clase como completada.</p>
    <section class="classroom-scene" data-scene="${escapeHtml(sessionScene.id)}" aria-live="polite"><figure class="classroom-character ${state.tutor.avatarState === "explaining" && state.tutor.voiceEnabled ? "is-speaking" : ""} ${liveActive ? "is-live" : ""}" data-classroom-character role="img" aria-label="${escapeHtml(liveActive ? "Nora está impartiendo la clase en vivo." : avatarLabel)}"><div class="classroom-character-glow" aria-hidden="true"></div>${noraMascotHTML({ state: state.tutor.avatarState, hidden: liveActive })}<video id="nora-live-video" class="classroom-live-video" data-anam-video autoplay playsinline ${liveActive ? "" : "hidden"} aria-label="Video en vivo de Nora"></video><figcaption><span class="classroom-character-status" data-classroom-avatar-status>${escapeHtml(liveActive ? "Nora está en vivo." : avatarLabel)}</span><b>Nora · tutora de ContaIA</b></figcaption></figure><div class="classroom-scene-copy"><p class="classroom-scene-kicker">${escapeHtml(sessionScene.phase.label.toUpperCase())}</p><h3>${escapeHtml(sessionScene.title)}</h3><p class="classroom-scene-lead">${escapeHtml(sessionScene.lead)}</p>${renderSceneContent(sessionScene, sessionModule)}</div>${noraDemoCaptionHTML({ variant: "compact", context: "app", reducedMotion: prefersReducedMotion() })}</section>
    <div class="classroom-phase-controls" role="group" aria-label="Siguiente acción de la clase">${phasePrevious}${phaseNext}${nextClass}</div>
    <div class="classroom-stage-controls"><button type="button" class="classroom-live-button" data-action="anam-toggle" data-testid="anam-toggle" aria-pressed="${liveActive}" ${liveConnecting ? "disabled" : ""}>${escapeHtml(liveButtonLabel)} <span aria-hidden="true">${liveActive ? "Ⅱ" : liveConnecting ? "…" : "◉"}</span></button><span class="classroom-live-status" data-anam-status role="status" aria-live="polite">${escapeHtml(liveStatus)}</span><button type="button" class="classroom-narrate-button" data-action="classroom-narrate" data-classroom-voice-button ${(voiceSupported || liveActive) ? "" : "disabled"}><span data-classroom-voice-label>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Detener voz" : "Repetir consigna"}</span> <span aria-hidden="true" data-classroom-voice-icon>${state.tutor.voiceEnabled && state.tutor.avatarState === "explaining" ? "Ⅱ" : "▶"}</span></button>${linkedExercise}</div>
    <p class="classroom-live-privacy">Nora dicta la consigna; tú realizas cada acción. El micrófono se usa para conversación en vivo. No se envían tus notas ni el progreso guardado.</p>`;

  return `<main id="contenido" class="content classroom-content" tabindex="-1">
    <header class="classroom-heading"><div><p class="eyebrow">AULA GUIADA · CON NORA</p><h1>Una acción<br/><em>a la vez.</em></h1><p>Nora te explica, te da una instrucción y espera. Tú ejecutas cada paso con el caso ficticio y decides cuándo continuar.</p></div><div class="classroom-course-progress"><span>CLASES COMPLETADAS</span><b>${completedCount}<small> / ${modules.length}</small></b><div class="progress-track" role="progressbar" aria-label="Clases completadas y fase actual" aria-valuenow="${completedCount}" aria-valuemin="0" aria-valuemax="${modules.length}"><span style="width:${percent}%"></span></div><p class="classroom-progress-explainer">Solo cuenta una clase cuando la confirmas en Cierre. La fase actual y el paso de práctica se conservan entre recargas.</p><p class="classroom-persistence-status" data-testid="classroom-persistence-status" role="status">${escapeHtml(state.storageWarning || "Las clases y la fase actual se guardan en este dispositivo hasta que borres el avance.")}</p><div class="classroom-primary-route" data-testid="classroom-primary-route"><span>RUTA ACTUAL · CLASE ${String(module.week).padStart(2, "0")} DE ${modules.length} · ${escapeHtml(lessonKindLabel.toUpperCase())}</span><strong>${escapeHtml(module.title)}</strong><a class="button button-primary classroom-route-cta" href="#classroom-stage" aria-label="${routeActionLabel}: clase ${String(module.week).padStart(2, "0")}, ${escapeHtml(lessonKindLabel)}, ${escapeHtml(module.title)}">${routeActionLabel} <span aria-hidden="true">→</span></a></div><button type="button" class="classroom-portfolio-link" data-action="download-portfolio">Descargar portafolio ↓</button><button type="button" class="classroom-clear-progress" data-action="clear-learning-progress">Borrar avance local</button></div></header>
    <div class="classroom-layout classroom-layout-live classroom-layout-course">
      <section id="classroom-stage" class="classroom-stage" data-testid="classroom-stage" tabindex="-1" aria-labelledby="classroom-module-title">
        <header class="classroom-stage-heading"><div><p class="eyebrow">CLASE ${String(module.week).padStart(2, "0")} · ${escapeHtml(lessonKindLabel.toUpperCase())}${currentLesson.kind === "sesion" ? ` · FASE ${String(scene.phaseIndex + 1).padStart(2, "0")} DE ${CLASSROOM_PHASES.length}` : ""}</p><h2 id="classroom-module-title">${escapeHtml(module.title)}</h2></div><span class="classroom-outcome">${state.completedModules.has(module.id) ? "COMPLETADA ✓" : "EN CURSO"}</span></header>
        ${renderLessonStage(module, currentLesson, exercise, scene, ui, renderSession)}
        <div class="classroom-lesson-title"><div><h3>${escapeHtml(currentLesson.title)}</h3><p>Módulo ${String(module.week).padStart(2, "0")} · ${escapeHtml(currentLesson.detail)}</p></div><button type="button" class="classroom-save-note" data-action="classroom-save-note">✎ Guardar nota</button></div>
        <details class="classroom-deep" open><summary>✦ Profundiza en este tema</summary><div class="classroom-deep-chips"><button type="button" data-action="classroom-deep-practice">Quiero preguntas de práctica</button><button type="button" data-action="classroom-deep-simple">Explica este tema de forma sencilla</button></div></details>
        <div class="classroom-lesson-nav" role="group" aria-label="Navegación entre lecciones">${previousAvailable ? `<button type="button" data-classroom-lesson="${escapeHtml(previousAvailable.lesson.id)}">← ${escapeHtml(previousAvailable.lesson.title)}</button>` : `<span></span>`}<button type="button" class="classroom-lesson-done ${lessonDone ? "is-done" : ""}" data-action="classroom-lesson-done" data-lesson-id="${escapeHtml(currentLesson.id)}">${lessonDone ? "Lección completada ✓" : "Marcar como completa"}</button>${nextAvailable ? `<button type="button" data-classroom-lesson="${escapeHtml(nextAvailable.lesson.id)}">${escapeHtml(nextAvailable.lesson.title)} →</button>` : `<span></span>`}</div>
        ${renderResources(module)}
        ${renderWorkspace(module, currentLesson, exercise, ui)}
        ${renderTabs(module, currentLesson, exercise, ui)}
        <p class="classroom-storage-note" role="status">${escapeHtml(state.storageWarning || "Tu progreso de clases y prácticas se guarda localmente; el chat y tus respuestas no se almacenan.")}</p>
      </section>
      ${renderCoursePanel(modules, exercises, module, currentLesson, ui)}
    </div>
    ${onboarding}
    ${glossary}
    <p class="course-disclaimer"><strong>Alcance educativo.</strong> Los casos del laboratorio son ficticios. Los módulos fiscales no determinan obligaciones ni sustituyen la revisión de fuentes vigentes y de una persona profesional calificada.</p>
  </main>`;
}
