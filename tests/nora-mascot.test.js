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
  shouldAnimateMascot,
} from "../src/mascot/nora-mascot.js";

// Mini-DOM suficiente para initNoraMascots: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: NORA_MASCOT_VIDEO_URL };
    this.src = "";
    this.hidden = false;
    this.listeners = {};
    this.playCalls = 0;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
  play() { this.playCalls += 1; return Promise.resolve(); }
}

class FakeMascot {
  constructor({ withVideo = true } = {}) {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.hidden = false;
    this.video = withVideo ? new FakeVideo() : null;
  }
  querySelector(selector) {
    return selector === "[data-nora-mascot-video]" ? this.video : null;
  }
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

test("la mascota en reposo renderiza vídeo en bucle con póster y alt", () => {
  const html = noraMascotHTML({ state: "idle" });
  assert.match(html, /data-testid="nora-mascot"/);
  assert.match(html, /<video[^>]*data-nora-mascot-video/);
  assert.match(html, new RegExp(`data-src="${NORA_MASCOT_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /playsinline/);
  assert.match(html, /preload="none"/);
  assert.match(html, new RegExp(`poster="${NORA_MASCOT_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`alt="${NORA_MASCOT_ALT}"`));
  assert.match(html, /loading="lazy"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
});

test("pensando usa el mismo bucle; explicando y celebrando solo imagen fija", () => {
  assert.match(noraMascotHTML({ state: "thinking" }), /data-nora-mascot-video/);
  for (const state of ["explaining", "celebrating"]) {
    const html = noraMascotHTML({ state });
    assert.doesNotMatch(html, /<video/, `${state}: no debe llevar vídeo`);
    assert.match(html, /nora-mascot-poster/, `${state}: debe llevar la imagen fija`);
  }
  assert.deepEqual([...NORA_MASCOT_ANIMATED_STATES].sort(), ["idle", "thinking"]);
});

test("shouldAnimateMascot respeta el estado y el movimiento reducido", () => {
  assert.equal(shouldAnimateMascot("idle"), true);
  assert.equal(shouldAnimateMascot("thinking"), true);
  assert.equal(shouldAnimateMascot("explaining"), false);
  assert.equal(shouldAnimateMascot("celebrating"), false);
  assert.equal(shouldAnimateMascot("idle", { reducedMotion: true }), false);
  assert.equal(shouldAnimateMascot("thinking", { reducedMotion: true }), false);
});

test("con movimiento reducido no se descarga el vídeo y queda solo la imagen", () => {
  const mascot = new FakeMascot();
  initNoraMascots(new FakeRoot([mascot]), { matchMedia: reducedMotion });
  assert.equal(mascot.video.src, "");
  assert.equal(mascot.video.playCalls, 0);
  assert.equal(mascot.classList.contains("is-still"), true);
});

test("el vídeo solo se carga al entrar en viewport y se marca listo al cargar", () => {
  const mascot = new FakeMascot();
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

test("si el vídeo falla, queda la imagen fija (has-error) y no se reintenta", () => {
  const direct = new FakeMascot();
  initNoraMascots(new FakeRoot([direct]), { matchMedia: noMotion, IntersectionObserver: undefined });
  assert.equal(direct.video.src, NORA_MASCOT_VIDEO_URL);
  direct.video.emit("error");
  assert.equal(direct.classList.contains("has-error"), true);
});

test("init es idempotente: una mascota no se inicializa dos veces", () => {
  const mascot = new FakeMascot();
  const root = new FakeRoot([mascot]);
  initNoraMascots(root, { matchMedia: noMotion, IntersectionObserver: undefined });
  initNoraMascots(root, { matchMedia: noMotion, IntersectionObserver: undefined });
  assert.equal(mascot.video.playCalls, 1);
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
});
