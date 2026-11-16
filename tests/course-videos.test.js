import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import {
  buildClassroomLessons, buildSrt, checkLabPieces, defaultClassroomLessonId,
  drivePreviewUrl, driveViewUrl, flattenClassroomLessons, DRIVE_FOLDER_URL,
  DRIVE_VIDEOS, INSTRUCTION_GUIDES, LAB_PIECES, LAB_URL, VIDEO_TRANSCRIPTS,
} from "../src/course-videos.js";

test("los videos de Drive existen solo para Módulos 1–3, con IDs válidos", () => {
  assert.deepEqual(Object.keys(DRIVE_VIDEOS).sort(), ["modulo-01", "modulo-02", "modulo-03"]);
  for (const [moduleId, videos] of Object.entries(DRIVE_VIDEOS)) {
    assert.match(videos.apertura.driveId, /^[A-Za-z0-9_-]{20,}$/, moduleId);
    assert.match(videos.cierre.driveId, /^[A-Za-z0-9_-]{20,}$/, moduleId);
    assert.equal(videos.apertura.durationSeconds, 60, moduleId);
    assert.equal(videos.cierre.durationSeconds, 30, moduleId);
    assert.ok(drivePreviewUrl(videos.apertura.driveId).includes("/preview"), moduleId);
    assert.ok(driveViewUrl(videos.apertura.driveId).includes("/view?usp=drivesdk"), moduleId);
  }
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
    const hasVideo = ["modulo-01", "modulo-02", "modulo-03"].includes(module.id);
    assert.equal(apertura.locked, !hasVideo, module.id);
    assert.equal(cierre.locked, !hasVideo, module.id);
    assert.equal(apertura.video?.driveId ?? null, hasVideo ? DRIVE_VIDEOS[module.id].apertura.driveId : null, module.id);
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

test("el laboratorio revisa las 5 piezas de una instrucción", () => {
  assert.equal(LAB_PIECES.length, 5);
  assert.deepEqual(LAB_PIECES.map(({ id }) => id), ["contexto", "datos", "tarea", "formato", "verificacion"]);
  const full = "En el contexto de una empresa ficticia, con los datos proporcionados, analiza los movimientos y devuelve una tabla. Verifica cada cifra y no inventes registros.";
  assert.deepEqual(checkLabPieces(full), { found: ["contexto", "datos", "tarea", "formato", "verificacion"], missing: [] });
  assert.deepEqual(checkLabPieces("Hola, ayúdame con esto.").missing.length, 5);
});
