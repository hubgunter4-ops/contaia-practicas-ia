import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  PROMO_VIDEO_DURATION_SECONDS,
  PROMO_VIDEO_URL,
  initPromoVideo,
  promoVideoHTML,
} from "../src/landing/promo-video.js";

const mainSource = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const indexSource = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

// Mini-DOM suficiente para initPromoVideo: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  remove(value) { this.items.delete(value); }
  toggle(value, force) {
    const next = force === undefined ? !this.items.has(value) : Boolean(force);
    if (next) this.items.add(value);
    else this.items.delete(value);
    return next;
  }
  contains(value) { return this.items.has(value); }
}

class FakeElement {
  constructor() {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.hidden = false;
    this.textContent = "";
    this.isConnected = true;
    this.listeners = {};
    this.children = {};
  }
  querySelector(selector) {
    return this.children[selector] ?? null;
  }
  querySelectorAll() { return []; }
  addEventListener(type, handler) {
    (this.listeners[type] ??= []).push(handler);
  }
  emit(type, event = {}) {
    for (const handler of this.listeners[type] ?? []) handler(event);
  }
}

class FakeVideo extends FakeElement {
  constructor({ playRejects = false } = {}) {
    super();
    this.playRejects = playRejects;
    this.playCalls = 0;
    this.muted = false;
    this.volume = 1;
    this.ended = false;
    this.paused = true;
  }
  play() {
    this.playCalls += 1;
    this.paused = false;
    if (this.playRejects) return Promise.reject(new Error("autoplay bloqueado"));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emit("pause");
  }
}

class FakeObserver {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.observed = [];
    FakeObserver.created.push(this);
  }
  observe(target) { this.observed.push(target); }
  unobserve(target) { this.observed = this.observed.filter((item) => item !== target); }
  disconnect() { this.observed = []; }
  trigger(isIntersecting = true) {
    this.callback(this.observed.map((target) => ({ target, isIntersecting })), this);
  }
}
FakeObserver.created = [];

function setup({ playRejects = false, reducedMotion = false } = {}) {
  FakeObserver.created = [];
  const figure = new FakeElement();
  const video = new FakeVideo({ playRejects });
  const unmuteButton = new FakeElement();
  unmuteButton.hidden = true;
  figure.children["[data-promo-video-player]"] = video;
  figure.children["[data-promo-video-unmute]"] = unmuteButton;
  const root = new FakeElement();
  root.querySelectorAll = () => [figure];
  const matchMedia = () => ({ matches: reducedMotion });
  initPromoVideo(root, { matchMedia, IntersectionObserver: FakeObserver });
  return { figure, video, unmuteButton, root };
}

test("el HTML del vídeo promocional trae la URL local, controles y botón de sonido oculto", () => {
  const html = promoVideoHTML();
  assert.equal(PROMO_VIDEO_URL, "/brand/promo-video.mp4", "el vídeo se sirve desde el mismo origen");
  assert.ok(html.includes(PROMO_VIDEO_URL), "usa la URL local");
  assert.match(html, /<video[^>]*controls/, "controles nativos (pausa y volumen)");
  assert.match(html, /playsinline/, "reproduce dentro de la página en móvil");
  assert.match(html, /preload="metadata"/, "no descarga el vídeo antes de tiempo");
  assert.match(html, /data-testid="promo-video"/, "identificador para tests");
  assert.match(html, /data-promo-video-unmute[^>]*hidden/, "el botón de sonido empieza oculto");
  assert.doesNotMatch(html, /loop/, "no se repite en bucle");
  assert.doesNotMatch(html, /autoplay/, "no arranca solo al cargar");
  assert.equal(PROMO_VIDEO_DURATION_SECONDS, 116, "duración real del v2 sin subtítulos");
});

test("al hacer scroll hasta el vídeo se reproduce una sola vez", async () => {
  const { figure, video } = setup();
  assert.equal(FakeObserver.created.length, 1, "crea un observador");
  assert.equal(FakeObserver.created[0].options.threshold, 0.5, "se dispara a la mitad visible");
  FakeObserver.created[0].trigger(true);
  await Promise.resolve();
  assert.equal(video.playCalls, 1, "reproduce al entrar en viewport");
  video.ended = true;
  video.emit("ended");
  assert.equal(figure.dataset.promoPlayed, "true", "marca como visto al terminar");
  FakeObserver.created[0].trigger(true);
  await Promise.resolve();
  assert.equal(video.playCalls, 1, "no vuelve a reproducirse tras terminar");
});

test("si el usuario pausa, el scroll no lo reanuda solo", async () => {
  const { video } = setup();
  FakeObserver.created[0].trigger(true);
  await Promise.resolve();
  assert.equal(video.playCalls, 1);
  video.pause();
  FakeObserver.created[0].trigger(true);
  await Promise.resolve();
  assert.equal(video.playCalls, 1, "la pausa del usuario se respeta");
});

test("si el navegador bloquea el autoplay con sonido, arranca silenciado y ofrece activar el sonido", async () => {
  const { video, unmuteButton } = setup({ playRejects: true });
  FakeObserver.created[0].trigger(true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(video.muted, true, "reintenta silenciado");
  assert.equal(unmuteButton.hidden, false, "muestra el botón de sonido");
  video.playRejects = false;
  unmuteButton.emit("click");
  await Promise.resolve();
  assert.equal(video.muted, false, "el botón quita el silencio");
  assert.equal(video.volume, 1, "el botón restaura el volumen");
  assert.equal(unmuteButton.hidden, true, "el botón se oculta tras activarse");
});

test("con movimiento reducido no hay autoplay al hacer scroll", async () => {
  const { video } = setup({ reducedMotion: true });
  assert.equal(FakeObserver.created.length, 0, "no crea observador");
  assert.equal(video.playCalls, 0, "no reproduce solo");
});

test("la landing monta el vídeo promocional en el hero y lo inicializa", () => {
  assert.match(mainSource, /<div class="public-hero-art" data-reveal data-reveal-delay="200">\$\{promoVideoHTML\(\)\}<\/div>/, "el hero muestra el vídeo promocional");
  assert.match(mainSource, /initPromoVideo\(app\);/, "render() inicializa el vídeo promocional");
  assert.match(mainSource, /from "\.\/landing\/promo-video\.js"/, "main.js importa el módulo");
  assert.match(indexSource, /<link rel="stylesheet" href="\/src\/landing\/promo-video\.css" \/>/, "la página carga los estilos del vídeo");
});
