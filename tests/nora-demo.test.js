import test, { beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  NORA_CAPABILITIES,
  NORA_DEMO_INTERVAL_MS,
  NORA_MASCOT_VIDEO_URL,
  initNoraDemoCaptions,
  noraDemoCaptionHTML,
  resetNoraDemoCaptions,
} from "../src/mascot/nora-mascot.js";

const mainSource = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const classroomSource = readFileSync(new URL("../src/classroom.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const tutorSource = readFileSync(new URL("../src/tutor/local-tutor.js", import.meta.url), "utf8");

beforeEach(() => resetNoraDemoCaptions());

// Mini-DOM suficiente para initNoraDemoCaptions: solo la API que usa el módulo.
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
  constructor({ isConnected = true } = {}) {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.hidden = false;
    this.textContent = "";
    this.isConnected = isConnected;
    this.attributes = {};
    this.listeners = {};
    this.items = [];
    this.dots = [];
    this.pauseButton = null;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type, event) { for (const handler of this.listeners[type] ?? []) handler(event); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  querySelector(selector) {
    return selector === "[data-nora-demo-pause]" ? this.pauseButton : null;
  }
  querySelectorAll(selector) {
    if (selector === "[data-nora-demo-item]") return this.items;
    if (selector === "[data-nora-demo-dot]") return this.dots;
    return [];
  }
}

class FakeRoot {
  constructor(captions) { this.captions = captions; }
  querySelectorAll(selector) {
    if (selector !== "[data-nora-demo]:not([data-nora-demo-init])") return [];
    return this.captions.filter((caption) => !("noraDemoInit" in caption.dataset));
  }
}

class FakeTimers {
  constructor() {
    this.callbacks = new Map();
    this.delays = new Map();
    this.cleared = [];
    this.nextId = 1;
  }
  setInterval(callback, ms) {
    const id = this.nextId++;
    this.callbacks.set(id, callback);
    this.delays.set(id, ms);
    return id;
  }
  clearInterval(id) {
    this.cleared.push(id);
    this.callbacks.delete(id);
  }
  tick() { for (const callback of [...this.callbacks.values()]) callback(); }
}

function fakeCaption() {
  const caption = new FakeElement();
  caption.items = Array.from({ length: NORA_CAPABILITIES.length }, () => new FakeElement());
  caption.items[0].classList.add("is-active");
  caption.items[0].hidden = false;
  for (const item of caption.items.slice(1)) item.hidden = true;
  caption.dots = Array.from({ length: NORA_CAPABILITIES.length }, () => new FakeElement());
  caption.dots[0].classList.add("is-active");
  caption.dots[0].setAttribute("aria-current", "true");
  caption.pauseButton = new FakeElement();
  caption.pauseButton.textContent = "❚❚";
  caption.pauseButton.setAttribute("aria-pressed", "false");
  return caption;
}

function activeIndex(caption) {
  return caption.items.findIndex((item) => item.classList.contains("is-active"));
}

const noMotion = () => ({ matches: false });
const reducedMotion = () => ({ matches: true });

test("las capacidades son 4, reales y con destino en la landing y en la app", () => {
  assert.equal(NORA_CAPABILITIES.length, 4);
  assert.deepEqual(
    NORA_CAPABILITIES.map((capability) => capability.id),
    ["ask", "cfdi", "calc", "course"],
  );
  for (const capability of NORA_CAPABILITIES) {
    assert.ok(capability.title.length > 0, `${capability.id}: título`);
    assert.ok(capability.text.length > 0, `${capability.id}: texto`);
    assert.ok(capability.linkLabel.length > 0, `${capability.id}: etiqueta del enlace`);
  }
  // Destinos de la landing: anclas que existen en el HTML público.
  for (const capability of NORA_CAPABILITIES) {
    const anchor = capability.href.replace(/^#/, "");
    assert.match(mainSource, new RegExp(`id="${anchor}"`), `${capability.id}: la landing tiene #${anchor}`);
  }
  // Destinos de la app: hashes del enrutador interno (VIEW_HASHES).
  const viewHashes = mainSource.match(/const VIEW_HASHES = new Map\(\[([\s\S]*?)\]\);/)?.[1] ?? "";
  for (const capability of NORA_CAPABILITIES) {
    const hash = capability.appHref.replace(/^#/, "");
    assert.match(viewHashes, new RegExp(`"${hash}"`), `${capability.id}: la app tiene el hash #${hash}`);
  }
  // Contenido real detrás de cada capacidad: el tutor local cubre los
  // temas que se anuncian y el curso es de 10 módulos / 40 horas.
  for (const topic of ["resico", "iva", "cfdi"]) {
    assert.match(tutorSource, new RegExp(`id: "${topic}"`), `el tutor local cubre ${topic}`);
  }
  assert.match(mainSource, /40 horas/, "el curso dura 40 horas");
  assert.match(mainSource, /diez módulos/, "el curso tiene diez módulos");
});

test("el hero muestra vídeo + descripción rotativa con puntos y pausa", () => {
  const html = noraDemoCaptionHTML({ variant: "hero", context: "landing" });
  assert.match(html, /data-testid="nora-demo"/);
  assert.match(html, /nora-demo--hero/);
  assert.doesNotMatch(html, /<video/, "la descripción es texto, no vídeo");
  for (const capability of NORA_CAPABILITIES) {
    assert.ok(html.includes(capability.title), `incluye ${capability.id}`);
    assert.ok(html.includes(`href="${capability.href}"`), `enlaza ${capability.href}`);
  }
  assert.equal(html.match(/data-nora-demo-item/g).length, 4);
  assert.equal(html.match(/data-nora-demo-dot/g).length, 4);
  assert.match(html, /data-nora-demo-pause[^>]*aria-pressed="false"/);
  assert.match(html, /aria-label="Pausar descripción"/);
  assert.match(html, /class="nora-demo-item is-active"[^>]*>/, "el primer elemento está activo");
  assert.equal(html.match(/data-nora-demo-item hidden/g).length, 3, "los otros tres están ocultos");
  assert.match(html, /aria-live="off"/, "la rotación no anuncia en lectores de pantalla");
});

test("la versión compacta es una línea y usa los hashes de la app", () => {
  const html = noraDemoCaptionHTML({ variant: "compact", context: "app" });
  assert.match(html, /nora-demo--compact/);
  assert.equal(html.match(/data-nora-demo-item/g).length, 4);
  assert.equal(html.match(/data-nora-demo-dot/g).length, 4);
  assert.ok(html.includes('href="#cfdi"'), "CFDI enlaza al analizador de la app");
  assert.ok(html.includes('href="#clases"'), "el curso enlaza a las clases de la app");
  assert.ok(/\.nora-demo--compact \.nora-demo-text \{\s*display:\s*none/.test(styles), "la compacta oculta el texto largo por CSS");
});

test("con movimiento reducido la descripción es estática y sin controles", () => {
  const hero = noraDemoCaptionHTML({ variant: "hero", context: "landing", reducedMotion: true });
  assert.match(hero, /is-still/);
  assert.match(hero, /<ul class="nora-demo-list">/);
  assert.equal(hero.match(/<li>/g).length, 4, "el hero lista las 4 capacidades");
  assert.doesNotMatch(hero, /data-nora-demo-dot/, "sin puntos");
  assert.doesNotMatch(hero, /data-nora-demo-pause/, "sin botón de pausa");
  assert.doesNotMatch(hero, /data-nora-demo-item/, "sin rotación");
  const compact = noraDemoCaptionHTML({ variant: "compact", context: "app", reducedMotion: true });
  assert.match(compact, /is-still/);
  assert.ok(compact.includes(NORA_CAPABILITIES[0].title), "la compacta muestra la primera capacidad");
  assert.doesNotMatch(compact, /data-nora-demo-dot/);
  assert.doesNotMatch(compact, /data-nora-demo-pause/);
});

test("la rotación avanza con el intervalo y se pausa con el botón y al pasar el cursor", () => {
  const caption = fakeCaption();
  const timers = new FakeTimers();
  initNoraDemoCaptions(new FakeRoot([caption]), {
    matchMedia: noMotion,
    setInterval: timers.setInterval.bind(timers),
    clearInterval: timers.clearInterval.bind(timers),
  });
  assert.equal(timers.callbacks.size, 1, "un solo temporizador global");
  assert.equal([...timers.delays.values()][0], NORA_DEMO_INTERVAL_MS);
  timers.tick();
  assert.equal(activeIndex(caption), 1, "avanza a la segunda capacidad");
  assert.equal(caption.items[0].hidden, true);
  assert.equal(caption.items[1].hidden, false);
  assert.equal(caption.dots[1].getAttribute("aria-current"), "true");
  // Pausa con el botón: el tick ya no avanza.
  caption.pauseButton.emit("click");
  assert.equal(caption.pauseButton.getAttribute("aria-pressed"), "true");
  assert.equal(caption.pauseButton.textContent, "▶");
  timers.tick();
  assert.equal(activeIndex(caption), 1, "pausado: no avanza");
  caption.pauseButton.emit("click");
  assert.equal(caption.pauseButton.getAttribute("aria-pressed"), "false");
  timers.tick();
  assert.equal(activeIndex(caption), 2, "al reanudar avanza");
  // Pausa al pasar el cursor por encima.
  caption.emit("mouseenter");
  timers.tick();
  assert.equal(activeIndex(caption), 2, "con el cursor encima no avanza");
  caption.emit("mouseleave");
  timers.tick();
  assert.equal(activeIndex(caption), 3, "al quitar el cursor avanza");
});

test("los puntos saltan a una capacidad concreta", () => {
  const caption = fakeCaption();
  const timers = new FakeTimers();
  initNoraDemoCaptions(new FakeRoot([caption]), {
    matchMedia: noMotion,
    setInterval: timers.setInterval.bind(timers),
    clearInterval: timers.clearInterval.bind(timers),
  });
  caption.dots[3].emit("click");
  assert.equal(activeIndex(caption), 3);
  assert.equal(caption.dots[3].getAttribute("aria-current"), "true");
  assert.equal(caption.dots[0].getAttribute("aria-current"), "false");
});

test("con movimiento reducido no se crea temporizador de rotación", () => {
  const caption = fakeCaption();
  const timers = new FakeTimers();
  initNoraDemoCaptions(new FakeRoot([caption]), {
    matchMedia: reducedMotion,
    setInterval: timers.setInterval.bind(timers),
    clearInterval: timers.clearInterval.bind(timers),
  });
  assert.equal(timers.callbacks.size, 0, "sin rotación");
});

test("una descripción desconectada se da de baja y detiene el temporizador", () => {
  const caption = fakeCaption();
  const timers = new FakeTimers();
  initNoraDemoCaptions(new FakeRoot([caption]), {
    matchMedia: noMotion,
    setInterval: timers.setInterval.bind(timers),
    clearInterval: timers.clearInterval.bind(timers),
  });
  const timerId = [...timers.callbacks.keys()][0];
  caption.isConnected = false;
  timers.tick();
  assert.equal(timers.callbacks.size, 0, "sin descripciones vivas no queda temporizador");
  assert.ok(timers.cleared.includes(timerId), "el temporizador se limpió");
});

test("la descripción está conectada en panel y clases, y la variante hero sigue disponible, sin tocar a Anam", () => {
  // El hero ya no renderiza la descripción: desde el vídeo promocional
  // (2026-11-18) su arte es promoVideoHTML(). La variante hero sigue
  // existiendo y renderiza la tarjeta grande; la descripción conectada
  // vive en el panel y en las clases, en variante compacta.
  assert.match(noraDemoCaptionHTML({ variant: "hero", context: "landing" }), /nora-demo--hero/, "la variante hero sigue disponible para la tarjeta grande");
  assert.match(mainSource, /noraDemoCaptionHTML\(\{ variant: "compact", context: "app"/, "panel con variante compacta");
  assert.match(mainSource, /initNoraDemoCaptions\(app\)/, "se inicializa al renderizar la app");
  assert.match(mainSource, /initNoraDemoCaptions\(nextPanel\)/, "se reinicializa al refrescar el panel");
  assert.match(classroomSource, /noraDemoCaptionHTML\(\{ variant: "compact", context: "app"/, "clases con variante compacta");
  assert.match(styles, /\.classroom-scene \.nora-demo--compact \{\s*grid-column:\s*1 \/ -1/, "la descripción de clases ocupa todo el ancho del grid");
  assert.match(styles, /\.nora-demo--hero/, "estilos de la variante hero");
  assert.doesNotMatch(mainSource, /noraDemoCaptionHTML\(\{[^}]*anam/i, "la descripción no toca el avatar Anam");
  assert.equal(NORA_MASCOT_VIDEO_URL, "/brand/nora-idle-3s.mp4", "se reutiliza el mismo vídeo de 3 s, sin generar uno nuevo");
});
