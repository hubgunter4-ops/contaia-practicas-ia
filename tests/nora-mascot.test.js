import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  NORA_MASCOT_ALT,
  NORA_MASCOT_ANIMATED_STATES,
  NORA_MASCOT_POSTER_URL,
  NORA_MASCOT_VIDEO_URL,
  initNoraMascots,
  noraMascotHTML,
  playMascotVideoOnce,
  shouldAnimateMascot,
  syncMascotVideo,
} from "../src/mascot/nora-mascot.js";

// Mini-DOM suficiente para initNoraMascots: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  remove(value) { this.items.delete(value); }
  toggle(value, force) {
    if (force === undefined) {
      if (this.items.has(value)) this.items.delete(value);
      else this.items.add(value);
    } else if (force) this.items.add(value);
    else this.items.delete(value);
  }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: NORA_MASCOT_VIDEO_URL };
    this.src = "";
    this.hidden = false;
    this.currentTime = 0;
    this.listeners = {};
    this.playCalls = 0;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
  play() { this.playCalls += 1; return Promise.resolve(); }
}

class FakeMascot {
  constructor({ state = "thinking", withVideo = true } = {}) {
    this.dataset = { mascotState: state };
    this.classList = new FakeClassList();
    this.hidden = false;
    this.video = withVideo ? new FakeVideo() : null;
    this.listeners = {};
  }
  querySelector(selector) {
    return selector === "[data-nora-mascot-video]" ? this.video : null;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
}

class FakeRoot {
  constructor(mascots) { this.mascots = mascots; }
  querySelectorAll(selector) {
    if (selector !== "[data-nora-mascot]:not([data-nora-mascot-init])") return [];
    return this.mascots.filter((mascot) => !("noraMascotInit" in mascot.dataset));
  }
}

const noMotion = () => ({ matches: false });
const reducedMotion = () => ({ matches: true });

test("Bloque 19: en reposo la mascota es una imagen fija; el vídeo no lleva loop y no tiene src", () => {
  const html = noraMascotHTML({ state: "idle" });
  assert.match(html, /data-testid="nora-mascot"/);
  assert.match(html, /<video[^>]*data-nora-mascot-video/);
  assert.match(html, new RegExp(`data-src="${NORA_MASCOT_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.doesNotMatch(html, /\bloop\b/, "el vídeo ya no es un bucle");
  assert.match(html, /playsinline/);
  assert.match(html, /preload="none"/);
  assert.match(html, new RegExp(`poster="${NORA_MASCOT_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`alt="${NORA_MASCOT_ALT}"`));
  assert.match(html, /loading="lazy"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
  for (const state of ["thinking", "explaining", "celebrating", "greeting", "listening", "attention", "review"]) {
    assert.doesNotMatch(noraMascotHTML({ state }), /\bloop\b/, `${state}: sin loop`);
  }
});

test("Bloque 19: el vídeo suena una sola vez en thinking/explaining/celebrating/greeting; el resto es imagen fija", () => {
  assert.deepEqual([...NORA_MASCOT_ANIMATED_STATES].sort(), ["celebrating", "explaining", "greeting", "thinking"]);
  for (const state of ["thinking", "explaining", "celebrating", "greeting"]) {
    assert.match(noraMascotHTML({ state }), new RegExp(`nora-mascot--${state}`), `${state}: clase de gesto`);
  }
  for (const state of ["listening", "attention", "review"]) {
    assert.match(noraMascotHTML({ state }), new RegExp(`nora-mascot--${state}`), `${state}: clase de gesto`);
  }
  assert.match(noraMascotHTML({ state: "desconocido" }), /nora-mascot--idle/, "estado desconocido cae a reposo");
});

test("shouldAnimateMascot respeta el estado y el movimiento reducido", () => {
  assert.equal(shouldAnimateMascot("idle"), false);
  assert.equal(shouldAnimateMascot("thinking"), true);
  assert.equal(shouldAnimateMascot("explaining"), true);
  assert.equal(shouldAnimateMascot("celebrating"), true);
  assert.equal(shouldAnimateMascot("greeting"), true);
  assert.equal(shouldAnimateMascot("listening"), false);
  assert.equal(shouldAnimateMascot("attention"), false);
  assert.equal(shouldAnimateMascot("review"), false);
  assert.equal(shouldAnimateMascot("thinking", { reducedMotion: true }), false);
  assert.equal(shouldAnimateMascot("greeting", { reducedMotion: true }), false);
});

test("con movimiento reducido no se descarga el vídeo y queda solo la imagen", () => {
  const mascot = new FakeMascot({ state: "thinking" });
  initNoraMascots(new FakeRoot([mascot]), { matchMedia: reducedMotion });
  assert.equal(mascot.video.src, "");
  assert.equal(mascot.video.playCalls, 0);
  assert.equal(mascot.classList.contains("is-still"), true);
});

test("en reposo el vídeo no se descarga aunque entre en viewport", () => {
  const mascot = new FakeMascot({ state: "idle" });
  let observed = 0;
  class FakeObserver {
    constructor() {}
    observe() { observed += 1; }
    unobserve() {}
  }
  initNoraMascots(new FakeRoot([mascot]), { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(observed, 0, "en reposo no se observa ni se carga");
  assert.equal(mascot.video.src, "");
  assert.equal(mascot.video.playCalls, 0);
});

test("el vídeo solo se carga al entrar en viewport y se marca listo al cargar", () => {
  const mascot = new FakeMascot({ state: "thinking" });
  let observerCallback;
  class FakeObserver {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    unobserve() {}
  }
  initNoraMascots(new FakeRoot([mascot]), { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(mascot.video.src, "", "antes de entrar en viewport no se descarga");
  observerCallback([{ isIntersecting: true, target: mascot }], { unobserve() {} });
  assert.equal(mascot.video.src, NORA_MASCOT_VIDEO_URL);
  assert.equal(mascot.video.playCalls, 1);
  mascot.video.emit("loadeddata");
  assert.equal(mascot.classList.contains("is-ready"), true);
});

test("al terminar, el vídeo vuelve a la imagen fija (is-done) y no se repite solo", () => {
  const mascot = new FakeMascot({ state: "explaining" });
  initNoraMascots(new FakeRoot([mascot]), { matchMedia: noMotion, IntersectionObserver: undefined });
  assert.equal(mascot.video.playCalls, 1);
  mascot.video.emit("loadeddata");
  assert.equal(mascot.classList.contains("is-ready"), true);
  mascot.video.emit("ended");
  assert.equal(mascot.classList.contains("is-done"), true);
  assert.equal(mascot.classList.contains("is-ready"), false);
});

test("si el vídeo falla, queda la imagen fija (has-error) y no se reintenta", () => {
  const direct = new FakeMascot({ state: "thinking" });
  initNoraMascots(new FakeRoot([direct]), { matchMedia: noMotion, IntersectionObserver: undefined });
  assert.equal(direct.video.src, NORA_MASCOT_VIDEO_URL);
  direct.video.emit("error");
  assert.equal(direct.classList.contains("has-error"), true);
});

test("init es idempotente: una mascota no se inicializa dos veces", () => {
  const mascot = new FakeMascot({ state: "thinking" });
  const root = new FakeRoot([mascot]);
  initNoraMascots(root, { matchMedia: noMotion, IntersectionObserver: undefined });
  initNoraMascots(root, { matchMedia: noMotion, IntersectionObserver: undefined });
  assert.equal(mascot.video.playCalls, 1);
});

test("syncMascotVideo suena una sola vez por estado y se olvida al salir de él", () => {
  const mascot = new FakeMascot({ state: "thinking" });
  assert.equal(syncMascotVideo(mascot, { matchMedia: noMotion }), true);
  assert.equal(mascot.video.playCalls, 1);
  assert.equal(syncMascotVideo(mascot, { matchMedia: noMotion }), false, "mismo estado: no se repite");
  assert.equal(mascot.video.playCalls, 1);
  mascot.dataset.mascotState = "idle";
  assert.equal(syncMascotVideo(mascot, { matchMedia: noMotion }), false, "reposo: no suena y se olvida");
  assert.equal("mascotVideoPlayedFor" in mascot.dataset, false);
  mascot.dataset.mascotState = "thinking";
  assert.equal(syncMascotVideo(mascot, { matchMedia: noMotion }), true, "regreso a thinking: suena otra vez");
  assert.equal(mascot.video.playCalls, 2);
});

test("playMascotVideoOnce reproduce desde el principio y no hace nada con movimiento reducido", () => {
  const mascot = new FakeMascot({ state: "idle" });
  mascot.video.currentTime = 2.5;
  assert.equal(playMascotVideoOnce(mascot, { matchMedia: noMotion }), true);
  assert.equal(mascot.video.src, NORA_MASCOT_VIDEO_URL);
  assert.equal(mascot.video.currentTime, 0);
  assert.equal(mascot.video.playCalls, 1);
  assert.equal(playMascotVideoOnce(mascot, { matchMedia: noMotion }), true, "un toque nuevo vuelve a saludar");
  assert.equal(mascot.video.playCalls, 2);
  const still = new FakeMascot({ state: "idle" });
  assert.equal(playMascotVideoOnce(still, { matchMedia: reducedMotion }), false);
  assert.equal(still.video.src, "");
  assert.equal(still.video.playCalls, 0);
});

test("tocar a Nora en reposo pide el saludo; en otro estado o con movimiento reducido no", () => {
  const previousDocument = globalThis.document;
  const events = [];
  globalThis.document = { dispatchEvent(event) { events.push(event.type); } };
  try {
    const idle = new FakeMascot({ state: "idle" });
    initNoraMascots(new FakeRoot([idle]), { matchMedia: noMotion, IntersectionObserver: undefined });
    idle.emit("click");
    assert.deepEqual(events, ["contaia:nora-greet"]);
    idle.emit("click");
    assert.deepEqual(events, ["contaia:nora-greet", "contaia:nora-greet"]);

    const busy = new FakeMascot({ state: "thinking" });
    initNoraMascots(new FakeRoot([busy]), { matchMedia: noMotion, IntersectionObserver: undefined });
    busy.emit("click");
    assert.deepEqual(events, ["contaia:nora-greet", "contaia:nora-greet"], "pensando: el toque no interrumpe");

    const still = new FakeMascot({ state: "idle" });
    initNoraMascots(new FakeRoot([still]), { matchMedia: reducedMotion, IntersectionObserver: undefined });
    still.emit("click");
    assert.deepEqual(events, ["contaia:nora-greet", "contaia:nora-greet"], "movimiento reducido: sin saludo");
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("en clases la imagen fija define la caja en flujo y nunca se recorta", () => {
  const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const classroomPosterRules = styles.match(/\.classroom-character \.nora-mascot-poster \{[^}]*\}/g) ?? [];
  const inFlowRule = classroomPosterRules.find((rule) => /position:\s*relative/.test(rule));
  assert.ok(inFlowRule, "existe la regla de la imagen fija en flujo en clases");
  assert.match(inFlowRule, /height:\s*auto/, "la altura sale de la propia imagen");
  assert.ok(
    classroomPosterRules.some((rule) => /object-fit:\s*contain/.test(rule)),
    "la imagen se ve completa, sin recorte",
  );
  assert.ok(
    /\.nora-mascot\.is-ready \.nora-mascot-poster \{[^}]*visibility:\s*hidden/.test(styles),
    "con vídeo listo la imagen se oculta sin colapsar la caja",
  );
  assert.ok(
    /\.nora-mascot\.is-done \.nora-mascot-video \{[^}]*display:\s*none/.test(styles),
    "al terminar el vídeo vuelve a la imagen fija",
  );
});
