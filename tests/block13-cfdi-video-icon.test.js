import test from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  CFDI_ICON_POSTER_URL,
  CFDI_ICON_VIDEO_URL,
  TOOL_ANIMATED_ICON_IDS,
  initToolVideoIcons,
  toolAnimatedIconHTML,
} from "../src/landing/tool-icons.js";
import { renderToolsPanel } from "../src/tools/panel.js";

const projectRoot = new URL("..", import.meta.url).pathname;

// Mini-DOM suficiente para initToolVideoIcons: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: CFDI_ICON_VIDEO_URL };
    this.src = "";
    this.listeners = {};
    this.playCalls = 0;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
  play() { this.playCalls += 1; return Promise.resolve(); }
}

class FakeIcon {
  constructor() {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.video = new FakeVideo();
  }
  querySelector(selector) {
    return selector === "[data-tool-video]" ? this.video : null;
  }
}

class FakeRoot {
  constructor(icons) { this.icons = icons; }
  querySelectorAll(selector) {
    if (selector !== "[data-tool-video-icon]:not([data-tool-video-icon-init])") return [];
    return this.icons.filter((icon) => !("toolVideoIconInit" in icon.dataset));
  }
}

class FakeObserver {
  constructor(callback) { FakeObserver.last = this; this.callback = callback; this.observed = []; }
  observe(target) { this.observed.push(target); }
  unobserve(target) { this.observed = this.observed.filter((item) => item !== target); }
  triggerIntersecting(target) {
    this.callback([{ isIntersecting: true, target }], this);
  }
}

const noMotion = () => ({ matches: false });
const reducedMotion = () => ({ matches: true });

test("el icono de CFDI es el micro vídeo en bucle, sin controles ni pausa", () => {
  const html = toolAnimatedIconHTML("cfdi");
  assert.match(html, /data-testid="tool-animated-icon-cfdi"/);
  assert.match(html, /<video[^>]*data-tool-video/);
  assert.match(html, new RegExp(`data-src="${CFDI_ICON_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`poster="${CFDI_ICON_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /playsinline/);
  assert.match(html, /preload="none"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
  // Bucle continuo y sin opciones de parada: ningún control visible.
  assert.doesNotMatch(html, /controls/);
  assert.doesNotMatch(html, /pausa|pause/i);
  assert.doesNotMatch(html, /<button/);
  // El póster fijo y el SVG de escaneo quedan como fallback.
  assert.match(html, new RegExp(`<img[^>]*src="${CFDI_ICON_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /tool-anim-scan/);
  assert.match(html, /tool-anim-video-fallback/);
});

test("el resto de iconos sigue siendo SVG animado, sin vídeo (Bloque 17: 3 usan imagen; Bloque 30: el Asistente usa vídeo; Bloque 31: el Libro diario usa vídeo)", () => {
  // Bloque 17: Conciliación, Pólizas y DIOT usan las
  // imágenes neón del usuario; solo Papeles, Nómina y Monitor quedan
  // como SVG animado. Bloque 30: el Asistente usa su micro vídeo.
  // Bloque 31: el Libro diario usa su micro vídeo.
  for (const id of ["workpapers", "payroll", "monitor"]) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, /^<svg/, `${id}: sigue siendo SVG`);
    assert.doesNotMatch(html, /<video/, `${id}: no debe llevar vídeo`);
    assert.doesNotMatch(html, /data-tool-video/, `${id}: no debe llevar vídeo`);
    assert.doesNotMatch(html, /data-tool-image/, `${id}: no debe llevar imagen`);
  }
  for (const id of ["reconciliation", "accounting", "diot"]) {
    assert.match(toolAnimatedIconHTML(id), /data-tool-image-icon/, `${id}: ahora usa imagen`);
  }
  assert.match(toolAnimatedIconHTML("cfdi-ai"), /data-tool-video-icon/, "cfdi-ai: ahora usa vídeo");
  assert.match(toolAnimatedIconHTML("ledger"), /data-tool-video-icon/, "ledger: ahora usa vídeo");
});

test("los activos del icono existen y el vídeo pesa menos de 1 MB", () => {
  const videoPath = `${projectRoot}public${CFDI_ICON_VIDEO_URL}`;
  const posterPath = `${projectRoot}public${CFDI_ICON_POSTER_URL}`;
  assert.ok(existsSync(videoPath), "falta public/brand/cfdi-icon.mp4");
  assert.ok(existsSync(posterPath), "falta public/brand/cfdi-icon.webp");
  const videoBytes = statSync(videoPath).size;
  assert.ok(videoBytes < 1_000_000, `el vídeo pesa ${videoBytes} B, debe ser < 1 MB`);
  assert.ok(statSync(posterPath).size < 100_000, "el póster debe ser ligero");
});

test("server.js sirve el vídeo y el póster de CFDI desde /brand/", () => {
  const server = readFileSync(`${projectRoot}server.js`, "utf8");
  assert.match(server, /cfdi-icon\\.mp4/);
  assert.match(server, /cfdi-icon\\.webp/);
});

test("el panel de herramientas usa el vídeo para CFDI y SVG para el resto", () => {
  const html = renderToolsPanel();
  const cfdiCard = html.split('data-tool-card="cfdi"')[1].split("data-tool-card=")[0];
  assert.match(cfdiCard, /data-tool-video-icon/);
  assert.match(cfdiCard, new RegExp(`data-src="${CFDI_ICON_VIDEO_URL.replaceAll("/", "\\/")}"`));
  // Bloque 17: Pólizas y DIOT ya no usan el SVG de línea en el panel,
  // sino su imagen neón; Papeles sigue con SVG de línea.
  assert.match(html, /data-testid="tool-animated-icon-accounting"/);
  assert.match(html, /data-testid="tool-animated-icon-diot"/);
  assert.match(html, /tools-ui-icon--workpapers/);
});

test("main.js conecta los iconos de vídeo al renderizar", () => {
  const main = readFileSync(`${projectRoot}src/main.js`, "utf8");
  assert.match(main, /initToolVideoIcons\(app\)/);
  assert.match(main, /initToolVideoIcons/);
});

test("el icono se carga solo al entrar en viewport y marca is-ready", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolVideoIcons(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(icon.video.src, "", "antes del viewport no se descarga");
  FakeObserver.last.triggerIntersecting(icon);
  assert.equal(icon.video.src, CFDI_ICON_VIDEO_URL);
  assert.equal(icon.video.playCalls, 1);
  icon.video.emit("loadeddata");
  assert.ok(icon.classList.contains("is-ready"));
});

test("con movimiento reducido no se descarga el vídeo y queda el póster", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  let observed = 0;
  class CountingObserver extends FakeObserver {
    observe(target) { observed += 1; super.observe(target); }
  }
  initToolVideoIcons(root, { matchMedia: reducedMotion, IntersectionObserver: CountingObserver });
  assert.equal(icon.video.src, "");
  assert.equal(observed, 0);
  assert.ok(icon.classList.contains("is-still"));
});

test("si el vídeo falla, el icono marca has-error y muestra el SVG", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolVideoIcons(root, { matchMedia: noMotion });
  assert.equal(icon.video.src, CFDI_ICON_VIDEO_URL);
  icon.video.emit("error");
  assert.ok(icon.classList.contains("has-error"));
});

test("los estilos del icono de vídeo existen y no hay control de pausa", () => {
  const styles = readFileSync(`${projectRoot}src/styles.css`, "utf8");
  assert.match(styles, /\.tool-anim-video \{/);
  assert.match(styles, /\.tool-anim-video\.is-ready \.tool-anim-video-el \{ display: block; \}/);
  assert.match(styles, /\.tool-anim-video\.has-error \.tool-anim-video-fallback \{ display: block; \}/);
  assert.doesNotMatch(styles, /tool-video-pause/);
  const toolsCss = readFileSync(`${projectRoot}src/tools/tools.css`, "utf8");
  assert.match(toolsCss, /\.tools-card-icon \.tool-anim-video/);
});
