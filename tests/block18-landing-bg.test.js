import test from "node:test";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  LANDING_BG_POSTER_URL,
  LANDING_BG_VIDEO_URL,
  initLandingBackground,
  landingBackgroundHTML,
} from "../src/landing/landing-bg.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const stylesCss = readFileSync(`${projectRoot}src/styles.css`, "utf8");
const mainJs = readFileSync(`${projectRoot}src/main.js`, "utf8");

// Mini-DOM suficiente para initLandingBackground: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideoElement {
  constructor() {
    this.dataset = { src: LANDING_BG_VIDEO_URL, poster: LANDING_BG_POSTER_URL };
    this.src = "";
    this.poster = "";
    this.classList = new FakeClassList();
    this.listeners = {};
    this.playCalls = 0;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
  play() { this.playCalls += 1; return Promise.resolve(); }
}

class FakeRoot {
  constructor(videos) { this.videos = videos; }
  querySelectorAll(selector) {
    if (selector !== "[data-landing-bg-video]:not([data-landing-bg-video-init])") return [];
    return this.videos.filter((video) => !("landingBgVideoInit" in video.dataset));
  }
}

const matchMediaNoReduce = () => ({ matches: false });
const matchMediaReduce = () => ({ matches: true });

test("el fondo de la landing es un vídeo mudo en bucle, sin src inicial", () => {
  const html = landingBackgroundHTML();
  assert.equal(LANDING_BG_VIDEO_URL, "/brand/landing-bg.mp4");
  assert.equal(LANDING_BG_POSTER_URL, "/brand/landing-bg.webp");
  assert.match(html, /<video[^>]*data-landing-bg-video[^>]*>/);
  assert.match(html, /\bautoplay\b/);
  assert.match(html, /\bmuted\b/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /\bplaysinline\b/);
  assert.match(html, /data-src="\/brand\/landing-bg\.mp4"/);
  assert.match(html, /data-poster="\/brand\/landing-bg\.webp"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /class="landing-bg-veil"/);
});

test("el vídeo de fondo existe, pesa menos de 1 MB y el póster es webp", () => {
  const videoPath = `${projectRoot}public/brand/landing-bg.mp4`;
  const posterPath = `${projectRoot}public/brand/landing-bg.webp`;
  assert.ok(existsSync(videoPath), "falta public/brand/landing-bg.mp4");
  assert.ok(statSync(videoPath).size < 1_000_000, `el vídeo pesa ${statSync(videoPath).size} B, debe pesar menos de 1 MB`);
  assert.ok(existsSync(posterPath), "falta public/brand/landing-bg.webp");
  const poster = readFileSync(posterPath);
  assert.equal(poster.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(poster.subarray(8, 12).toString("ascii"), "WEBP");
});

test("sin movimiento reducido, init pone src y póster y reproduce", () => {
  const element = new FakeVideoElement();
  initLandingBackground(new FakeRoot([element]), { matchMedia: matchMediaNoReduce });
  assert.equal(element.src, LANDING_BG_VIDEO_URL);
  assert.equal(element.poster, LANDING_BG_POSTER_URL);
  assert.equal(element.playCalls, 1);
  element.emit("canplay");
  assert.ok(element.classList.contains("is-ready"));
  assert.ok(!element.classList.contains("is-still"));
});

test("con movimiento reducido, init no descarga ni el vídeo ni el póster", () => {
  const element = new FakeVideoElement();
  initLandingBackground(new FakeRoot([element]), { matchMedia: matchMediaReduce });
  assert.equal(element.src, "");
  assert.equal(element.poster, "");
  assert.equal(element.playCalls, 0);
  assert.ok(element.classList.contains("is-still"));
  assert.ok(!element.classList.contains("is-ready"));
});

test("si el vídeo falla, queda marcado has-error y no se rompe nada", () => {
  const element = new FakeVideoElement();
  initLandingBackground(new FakeRoot([element]), { matchMedia: matchMediaNoReduce });
  element.emit("error");
  assert.ok(element.classList.contains("has-error"));
});

test("la landing incluye el fondo y lo inicializa al renderizar", () => {
  assert.match(mainJs, /landingBackgroundHTML\(\)/);
  assert.match(mainJs, /initLandingBackground\(app\)/);
  assert.match(mainJs, /from "\.\/landing\/landing-bg\.js"/);
});

test("el CSS fija el vídeo detrás del contenido y el fallback oscuro sigue presente", () => {
  assert.match(stylesCss, /\.landing-bg-video\s*\{[^}]*position:\s*fixed/);
  assert.match(stylesCss, /\.landing-bg-video\s*\{[^}]*object-fit:\s*cover/);
  assert.match(stylesCss, /\.landing-bg-video\.is-ready \+ \.landing-bg-veil\s*\{[^}]*opacity:\s*1/);
  assert.match(stylesCss, /\.public-landing--dark\s*>\s*\.public-header[^{]*\{[^}]*z-index:\s*1/);
  assert.match(stylesCss, /\.public-landing--dark\s*\{[^}]*#0a1f24/);
  assert.match(stylesCss, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.landing-bg-video[^}]*display:\s*none/);
});
