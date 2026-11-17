import test from "node:test";
import { fileURLToPath } from "node:url";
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

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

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

test("las 9 herramientas usan su micro vídeo en la landing (Bloque 32: los 6 restantes también)", () => {
  // Bloque 17: Conciliación, Pólizas y DIOT usaban las imágenes neón
  // del usuario. Bloque 30: el Asistente usa su micro vídeo. Bloque 31:
  // el Libro diario usa su micro vídeo. Bloque 32: los 6 restantes
  // (Conciliación, Pólizas, DIOT, Papeles, Nómina y Monitor) también
  // usan su micro vídeo; ya no queda ningún icono con imagen fija ni
  // SVG plano en la landing.
  for (const id of ["reconciliation", "accounting", "diot", "workpapers", "payroll", "monitor"]) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, /data-tool-video-icon/, `${id}: ahora usa vídeo`);
    assert.doesNotMatch(html, /data-tool-image-icon/, `${id}: ya no es imagen fija`);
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

test("el panel de herramientas usa el vídeo para CFDI y el GIF para las 8 restantes", () => {
  const html = renderToolsPanel();
  const cfdiCard = html.split('data-tool-card="cfdi"')[1].split("data-tool-card=")[0];
  assert.match(cfdiCard, /data-tool-video-icon/);
  assert.match(cfdiCard, new RegExp(`data-src="${CFDI_ICON_VIDEO_URL.replaceAll("/", "\\/")}"`));
  // Bloque 32: las 8 restantes usan su GIF animado en el panel
  // (Bloques 30 y 31 ya lo hacían para el Asistente y el Libro diario).
  for (const [id, gif] of [["cfdi-ai", "asistente"], ["ledger", "libro-diario"], ["reconciliation", "conciliacion"], ["accounting", "polizas"], ["diot", "diot"], ["workpapers", "papeles"], ["payroll", "nomina"], ["monitor", "monitor"]]) {
    const card = html.split(`data-tool-card="${id}"`)[1].split("data-tool-card=")[0];
    assert.match(card, /data-tool-gif-icon/, `${id}: tarjeta con GIF`);
    assert.match(card, new RegExp(`data-src="/brand/${gif}-icon\\.gif"`), `${id}: GIF en la tarjeta`);
    assert.doesNotMatch(card, /data-tool-video-icon/, `${id}: la tarjeta no usa vídeo`);
  }
  // El icono "folder" de los documentos sigue siendo SVG de línea.
  assert.match(html, /tools-ui-icon--folder/);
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
