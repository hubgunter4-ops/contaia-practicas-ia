import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { renderClassroom } from "../src/classroom.js";
import {
  buildClassroomLessons, buildSrt, checkLabPieces, defaultClassroomLessonId,
  directVideoUrl, drivePreviewUrl, driveViewUrl, flattenClassroomLessons, DRIVE_FOLDER_URL,
  DRIVE_VIDEOS, INSTRUCTION_GUIDES, LAB_PIECES, LAB_URL, VIDEO_TRANSCRIPTS,
} from "../src/course-videos.js";

test("los videos de Drive existen para Módulos 1–4, con IDs válidos", () => {
  assert.deepEqual(Object.keys(DRIVE_VIDEOS).sort(), ["modulo-01", "modulo-02", "modulo-03", "modulo-04"]);
  for (const [moduleId, videos] of Object.entries(DRIVE_VIDEOS)) {
    assert.match(videos.apertura.driveId, /^[A-Za-z0-9_-]{20,}$/, moduleId);
    assert.equal(videos.apertura.durationSeconds, 60, moduleId);
    assert.ok(drivePreviewUrl(videos.apertura.driveId).includes("/preview"), moduleId);
    assert.ok(driveViewUrl(videos.apertura.driveId).includes("/view?usp=drivesdk"), moduleId);
    if (videos.cierre) {
      assert.match(videos.cierre.driveId, /^[A-Za-z0-9_-]{20,}$/, moduleId);
      assert.equal(videos.cierre.durationSeconds, 30, moduleId);
    }
  }
  // Módulo 4 solo tiene apertura: su cierre aún no está grabado.
  assert.equal(DRIVE_VIDEOS["modulo-04"].cierre ?? null, null);
  assert.ok(DRIVE_FOLDER_URL.includes("1ZRKka5eBQRzp6WhAD4hPHrJXdXzSNeWN"));
  assert.ok(LAB_URL.startsWith("https://"));
});

test("cada módulo tiene 5 lecciones en el orden del recorrido y 50 en total", () => {
  const all = flattenClassroomLessons(courseModules, exercises);
  assert.equal(all.length, 50);
  for (const module of courseModules) {
    const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
    const lessons = buildClassroomLessons(module, exercise);
    assert.deepEqual(lessons.map(({ kind }) => kind), ["apertura", "instrucciones", "sesion", "practica", "cierre"], module.id);
    assert.ok(lessons.every(({ id }) => id.startsWith(`${module.id}-`)), module.id);
  }
});

test("las lecciones sin video ni guion quedan bloqueadas sin inventar contenido", () => {
  for (const module of courseModules) {
    const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
    const lessons = buildClassroomLessons(module, exercise);
    const apertura = lessons.find(({ kind }) => kind === "apertura");
    const cierre = lessons.find(({ kind }) => kind === "cierre");
    const instrucciones = lessons.find(({ kind }) => kind === "instrucciones");
    const hasApertura = ["modulo-01", "modulo-02", "modulo-03", "modulo-04"].includes(module.id);
    const hasCierre = ["modulo-01", "modulo-02", "modulo-03"].includes(module.id);
    assert.equal(apertura.locked, !hasApertura, module.id);
    assert.equal(cierre.locked, !hasCierre, module.id);
    assert.equal(apertura.video?.driveId ?? null, hasApertura ? DRIVE_VIDEOS[module.id].apertura.driveId : null, module.id);
    assert.equal(cierre.video?.driveId ?? null, hasCierre ? DRIVE_VIDEOS[module.id].cierre.driveId : null, module.id);
    const hasGuide = ["modulo-01", "modulo-02", "modulo-03", "modulo-04"].includes(module.id);
    assert.equal(instrucciones.locked, !hasGuide, module.id);
    assert.equal(instrucciones.guide, hasGuide ? INSTRUCTION_GUIDES[module.id] : null, module.id);
    assert.equal(lessons.find(({ kind }) => kind === "sesion").locked, false, module.id);
    assert.equal(lessons.find(({ kind }) => kind === "practica").locked, false, module.id);
  }
  assert.deepEqual(Object.keys(INSTRUCTION_GUIDES).sort(), ["modulo-01", "modulo-02", "modulo-03", "modulo-04"]);
});

test("la lección por defecto de cada módulo es la primera disponible", () => {
  for (const module of courseModules) {
    const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
    const lessons = buildClassroomLessons(module, exercise);
    const expected = lessons.find((lesson) => !lesson.locked);
    assert.equal(defaultClassroomLessonId(module, exercise), expected.id, module.id);
  }
});

test("las transcripciones reales cubren apertura y cierre de Módulos 1–3", () => {
  assert.deepEqual(Object.keys(VIDEO_TRANSCRIPTS).sort(), [
    "modulo-01-apertura", "modulo-01-cierre",
    "modulo-02-apertura", "modulo-02-cierre",
    "modulo-03-apertura", "modulo-03-cierre",
  ]);
  for (const [key, cues] of Object.entries(VIDEO_TRANSCRIPTS)) {
    assert.ok(cues.length >= 3, key);
    assert.ok(cues.every((cue) => Number.isInteger(cue.start) && cue.start % 10 === 0 && cue.text.length > 10), key);
    assert.ok(!cues.some((cue) => cue.text.includes("Anam")), `${key} no debe mencionar a Anam`);
  }
  const srt = buildSrt(VIDEO_TRANSCRIPTS["modulo-01-apertura"], 60);
  assert.match(srt, /1\n00:00:00,000 --> 00:00:10,000\n/);
  assert.match(srt, /6\n00:00:50,000 --> 00:01:00,000\n/);
});

test("los guiones de instrucciones tienen 6 bloques de 10 s y no inventan M5–M10", () => {
  for (const [moduleId, guide] of Object.entries(INSTRUCTION_GUIDES)) {
    assert.equal(guide.steps.length, 6, moduleId);
    assert.equal(guide.durationSeconds, 60, moduleId);
    assert.ok(guide.evidence.length > 5, moduleId);
    assert.ok(!guide.steps.some((step) => step.includes("Anam")), moduleId);
  }
});

test("los videos reales de instrucciones existen para Módulos 1–4; M5–M10 siguen en preparación", () => {
  assert.equal(INSTRUCTION_GUIDES["modulo-01"].video?.driveId, "1PexoO011HQbgI3L4puCqJdNA4inahcQx");
  assert.equal(INSTRUCTION_GUIDES["modulo-02"].video?.driveId, "1knBpL-BppVujFeBxcXbiHfHTejUO8tuK");
  assert.equal(INSTRUCTION_GUIDES["modulo-03"].video?.driveId, "1WK_S__BTKI5mHK6AD2EO6yt8hKnuZvgJ");
  assert.equal(INSTRUCTION_GUIDES["modulo-04"].video?.driveId, "1N5t0PuYLqrxh-wg2T2v4xaDA2v2iN77i");
  assert.equal(INSTRUCTION_GUIDES["modulo-01"].video?.durationSeconds, 60);
  assert.equal(INSTRUCTION_GUIDES["modulo-02"].video?.durationSeconds, 60);
  assert.equal(INSTRUCTION_GUIDES["modulo-03"].video?.durationSeconds, 60);
  assert.equal(INSTRUCTION_GUIDES["modulo-04"].video?.durationSeconds, 60);
  assert.equal(INSTRUCTION_GUIDES["modulo-05"] ?? null, null);
  for (const module of courseModules) {
    const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
    const instrucciones = buildClassroomLessons(module, exercise).find(({ kind }) => kind === "instrucciones");
    const hasRealVideo = ["modulo-01", "modulo-02", "modulo-03", "modulo-04"].includes(module.id);
    assert.equal(instrucciones.video?.driveId ?? null, hasRealVideo ? INSTRUCTION_GUIDES[module.id].video.driveId : null, module.id);
    assert.equal(instrucciones.detail, hasRealVideo ? "Video · 1 min" : (INSTRUCTION_GUIDES[module.id] ? "Recorrido paso a paso · 1 min" : "Guion en preparación"), module.id);
    if (instrucciones.video) assert.ok(directVideoUrl(instrucciones.video.driveId).includes("drive.usercontent.google.com/download"), module.id);
  }
});

test("la URL directa de Drive sirve el MP4 crudo para el <video> nativo", () => {
  assert.equal(
    directVideoUrl("1PexoO011HQbgI3L4puCqJdNA4inahcQx"),
    "https://drive.usercontent.google.com/download?id=1PexoO011HQbgI3L4puCqJdNA4inahcQx&export=download",
  );
  assert.ok(directVideoUrl("abc123").startsWith("https://drive.usercontent.google.com/download?id=abc123&export=download"));
  assert.ok(!directVideoUrl("abc123").includes("/preview"));
  assert.notEqual(directVideoUrl("abc123"), drivePreviewUrl("abc123"));
  assert.notEqual(directVideoUrl("abc123"), driveViewUrl("abc123"));
});

test("la lección de instrucciones renderiza <video> nativo con la URL directa, sin iframe", () => {
  const fakeState = (activeModuleId) => ({
    activeModuleId,
    completedModules: new Set(),
    coursePhaseIndex: 0,
    practiceStepIndex: 0,
    highestUnlockedPhase: 0,
    storageWarning: "",
    tutor: { avatarState: "idle", voiceEnabled: false },
  });
  for (const [moduleId, driveId] of [
    ["modulo-01", "1PexoO011HQbgI3L4puCqJdNA4inahcQx"],
    ["modulo-04", "1N5t0PuYLqrxh-wg2T2v4xaDA2v2iN77i"],
  ]) {
    const html = renderClassroom({
      modules: courseModules, exercises,
      state: fakeState(moduleId),
      classroomUi: { lessonId: `${moduleId}-instrucciones`, videoOpen: true },
    });
    assert.ok(html.includes("<video"), moduleId);
    assert.ok(html.includes("data-classroom-ins-video"), moduleId);
    assert.ok(html.includes(directVideoUrl(driveId)), moduleId);
    assert.ok(html.includes("controls"), moduleId);
    assert.ok(!html.includes("<iframe"), `${moduleId} no usa iframe en instrucciones`);
    assert.ok(html.includes("Terminar y cerrar el video"), `${moduleId} conserva el cierre manual`);
  }
  // La apertura de M4 sigue con el iframe /preview de Drive, sin <video> nativo.
  const apertura = renderClassroom({
    modules: courseModules, exercises,
    state: fakeState("modulo-04"),
    classroomUi: { lessonId: "modulo-04-apertura", videoOpen: true },
  });
  assert.ok(apertura.includes("<iframe"), "M4 apertura usa iframe");
  assert.ok(apertura.includes(drivePreviewUrl("1A7iKAaoVQA8OzDgGaXq_dHEMp7VH7zml")), "M4 apertura con su ID");
  assert.ok(!apertura.includes("data-classroom-ins-video"), "M4 apertura sin video de instrucciones");
});

test("el laboratorio revisa las 5 piezas de una instrucción", () => {
  assert.equal(LAB_PIECES.length, 5);
  assert.deepEqual(LAB_PIECES.map(({ id }) => id), ["contexto", "datos", "tarea", "formato", "verificacion"]);
  const full = "En el contexto de una empresa ficticia, con los datos proporcionados, analiza los movimientos y devuelve una tabla. Verifica cada cifra y no inventes registros.";
  assert.deepEqual(checkLabPieces(full), { found: ["contexto", "datos", "tarea", "formato", "verificacion"], missing: [] });
  assert.deepEqual(checkLabPieces("Hola, ayúdame con esto.").missing.length, 5);
});
