import test from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  TOOL_ANIMATED_ICON_IDS,
  TOOL_IMAGE_ICONS,
  TOOL_IMAGE_ICON_IDS,
  initToolImageIcons,
  toolAnimatedIconHTML,
} from "../src/landing/tool-icons.js";
import { renderToolsPanel } from "../src/tools/panel.js";

const projectRoot = new URL("..", import.meta.url).pathname;

// Correspondencia GIF (en realidad JPEG fijo, ver BLOCK17.md) → herramienta.
// Bloque 30: el Asistente salió de esta lista — en la landing usa su
// micro vídeo y en el panel su GIF animado (ver block30-assistant-icon).
// Bloque 31: el Libro diario también salió — mismo patrón (ver
// block31-ledger-icon).
const EXPECTED = {
  reconciliation: "/brand/conciliacion-icon.jpg",
  accounting: "/brand/polizas-icon.jpg",
  diot: "/brand/diot-icon.jpg",
};

// Mini-DOM suficiente para initToolImageIcons: solo la API que usa el módulo.
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeImg {
  constructor() {
    this.dataset = { src: "/brand/diot-icon.jpg" };
    this.src = "";
    this.listeners = {};
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
}

class FakeIcon {
  constructor() {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.img = new FakeImg();
  }
  querySelector(selector) {
    return selector === "[data-tool-image]" ? this.img : null;
  }
}

class FakeRoot {
  constructor(icons) { this.icons = icons; }
  querySelectorAll(selector) {
    if (selector !== "[data-tool-image-icon]:not([data-tool-image-icon-init])") return [];
    return this.icons.filter((icon) => !("toolImageIconInit" in icon.dataset));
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

test("cada una de las 3 herramientas usa su imagen neón correcta", () => {
  assert.deepEqual({ ...TOOL_IMAGE_ICONS }, EXPECTED);
  assert.deepEqual([...TOOL_IMAGE_ICON_IDS].sort(), Object.keys(EXPECTED).sort());
  for (const [id, url] of Object.entries(EXPECTED)) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, new RegExp(`data-testid="tool-animated-icon-${id}"`), `${id}: testid`);
    assert.match(html, /data-tool-image-icon/, `${id}: marcador de imagen`);
    assert.match(html, /<img[^>]*data-tool-image/, `${id}: lleva img diferida`);
    assert.match(html, new RegExp(`data-src="${url.replaceAll("/", "\\/")}"`), `${id}: URL correcta`);
    assert.match(html, /aria-hidden="true"/, `${id}: decorativo`);
    assert.doesNotMatch(html, /<img[^>]*\ssrc="/, `${id}: sin src inicial`);
    assert.doesNotMatch(html, /<video/, `${id}: no es vídeo`);
    // El SVG original queda como fallback dentro del mismo marcado.
    assert.match(html, /tool-anim-image-fallback/, `${id}: fallback SVG`);
  }
});

test("el CFDI, el Asistente y el Libro diario siguen con su vídeo, y Papeles, Nómina y Monitor siguen con SVG", () => {
  const cfdi = toolAnimatedIconHTML("cfdi");
  assert.match(cfdi, /data-tool-video-icon/);
  assert.doesNotMatch(cfdi, /data-tool-image-icon/);
  // Bloque 30: el Asistente usa su micro vídeo en la landing, no la imagen.
  const assistant = toolAnimatedIconHTML("cfdi-ai");
  assert.match(assistant, /data-tool-video-icon/);
  assert.match(assistant, /asistente-icon\.mp4/);
  assert.doesNotMatch(assistant, /data-tool-image-icon/);
  // Bloque 31: el Libro diario usa su micro vídeo en la landing, no la imagen.
  const ledger = toolAnimatedIconHTML("ledger");
  assert.match(ledger, /data-tool-video-icon/);
  assert.match(ledger, /libro-diario-icon\.mp4/);
  assert.doesNotMatch(ledger, /data-tool-image-icon/);
  for (const id of ["workpapers", "payroll", "monitor"]) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, /^<svg/, `${id}: sigue siendo SVG`);
    assert.doesNotMatch(html, /data-tool-image-icon/, `${id}: sin imagen`);
    assert.doesNotMatch(html, /data-tool-video-icon/, `${id}: sin vídeo`);
  }
  // El resto de ids del catálogo sigue existiendo.
  assert.deepEqual([...TOOL_ANIMATED_ICON_IDS].sort(), ["accounting", "cfdi", "cfdi-ai", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"]);
});

test("las imágenes existen en public/brand, son JPEG de un solo cuadro y pesan poco", () => {
  for (const url of Object.values(EXPECTED)) {
    const path = `${projectRoot}public${url}`;
    assert.ok(existsSync(path), `falta public${url}`);
    const bytes = readFileSync(path);
    // Magia JPEG (FF D8 FF): los archivos llegaron como .gif pero son JPEG.
    assert.equal(bytes[0], 0xff, `${url}: debe empezar por FF`);
    assert.equal(bytes[1], 0xd8, `${url}: debe empezar por FF D8`);
    assert.ok(statSync(path).size < 100_000, `${url}: debe pesar menos de 100 KB`);
  }
});

test("server.js sirve las 3 imágenes desde /brand/", () => {
  const server = readFileSync(`${projectRoot}server.js`, "utf8");
  for (const url of Object.values(EXPECTED)) {
    // El nombre aparece escapado en la regex de server.js (\.jpg):
    // el patrón debe coincidir con la barra invertida literal.
    const name = url.split("/").pop().replaceAll(".", "\\\\.");
    assert.match(server, new RegExp(name), `server.js debe servir ${url}`);
  }
});

test("el panel de herramientas usa las imágenes en las 3 tarjetas y el GIF para el Asistente y el Libro diario", () => {
  const html = renderToolsPanel();
  for (const [id, url] of Object.entries(EXPECTED)) {
    const card = html.split(`data-tool-card="${id}"`)[1].split("data-tool-card=")[0];
    assert.match(card, /data-tool-image-icon/, `${id}: tarjeta con imagen`);
    assert.match(card, new RegExp(`data-src="${url.replaceAll("/", "\\/")}"`), `${id}: URL en la tarjeta`);
  }
  // Bloque 30: el Asistente usa su GIF animado en el panel, no el vídeo.
  const assistantCard = html.split('data-tool-card="cfdi-ai"')[1].split("data-tool-card=")[0];
  assert.match(assistantCard, /data-tool-gif-icon/);
  assert.match(assistantCard, /data-src="\/brand\/asistente-icon\.gif"/);
  assert.match(assistantCard, /src="\/brand\/asistente-icon\.jpg"/);
  assert.doesNotMatch(assistantCard, /data-tool-video-icon/);
  // Bloque 31: el Libro diario usa su GIF animado en el panel, no el vídeo.
  const ledgerCard = html.split('data-tool-card="ledger"')[1].split("data-tool-card=")[0];
  assert.match(ledgerCard, /data-tool-gif-icon/);
  assert.match(ledgerCard, /data-src="\/brand\/libro-diario-icon\.gif"/);
  assert.match(ledgerCard, /src="\/brand\/libro-diario-icon\.jpg"/);
  assert.doesNotMatch(ledgerCard, /data-tool-video-icon/);
  // CFDI sigue con vídeo; Papeles, Nómina y Monitor, con SVG de línea.
  assert.match(html, /data-tool-video-icon/);
  assert.match(html, /tools-ui-icon--workpapers/);
  assert.match(html, /tools-ui-icon--payroll/);
  assert.match(html, /tools-ui-icon--monitor/);
  assert.match(html, /tools-ui-icon--folder/);
});

test("main.js conecta los iconos de imagen al renderizar", () => {
  const main = readFileSync(`${projectRoot}src/main.js`, "utf8");
  assert.match(main, /initToolImageIcons\(app\)/);
  assert.match(main, /initToolImageIcons/);
});

test("la imagen se carga solo al entrar en viewport y marca is-ready", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolImageIcons(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(icon.img.src, "", "antes del viewport no se descarga");
  FakeObserver.last.triggerIntersecting(icon);
  assert.equal(icon.img.src, "/brand/diot-icon.jpg");
  icon.img.emit("load");
  assert.ok(icon.classList.contains("is-ready"));
});

test("con movimiento reducido no se descarga la imagen y queda el SVG", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  let observed = 0;
  class CountingObserver extends FakeObserver {
    observe(target) { observed += 1; super.observe(target); }
  }
  initToolImageIcons(root, { matchMedia: reducedMotion, IntersectionObserver: CountingObserver });
  assert.equal(icon.img.src, "");
  assert.equal(observed, 0);
  assert.ok(icon.classList.contains("is-still"));
});

test("si la imagen falla, el icono marca has-error y muestra el SVG", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolImageIcons(root, { matchMedia: noMotion });
  assert.equal(icon.img.src, "/brand/diot-icon.jpg");
  icon.img.emit("error");
  assert.ok(icon.classList.contains("has-error"));
});

test("los estilos del icono de imagen existen", () => {
  const styles = readFileSync(`${projectRoot}src/styles.css`, "utf8");
  assert.match(styles, /\.tool-anim-image \{/);
  assert.match(styles, /\.tool-anim-image\.is-ready \.tool-anim-image-el \{ display: block; \}/);
  assert.match(styles, /\.tool-anim-image-fallback \{ display: block; width: 100%; height: 100%; \}/);
  assert.match(styles, /\.tool-anim-image\.is-ready \.tool-anim-image-fallback \{ display: none; \}/);
  const toolsCss = readFileSync(`${projectRoot}src/tools/tools.css`, "utf8");
  assert.match(toolsCss, /\.tools-card-icon \.tool-anim-image/);
});

test("la imagen del icono NO lleva loading=lazy: con display:none el navegador nunca la descargaria", () => {
  // Regresion del fallo en vivo del Bloque 17: la <img> nace con
  // display:none (hasta .is-ready) y con loading="lazy" Chrome nunca la
  // descarga, asi que el evento load no llega, is-ready nunca se pone y
  // el SVG de respaldo queda visible para siempre. La carga diferida ya
  // la hace initToolImageIcons() con IntersectionObserver, asi que la
  // <img> no debe llevar loading="lazy".
  for (const toolId of TOOL_IMAGE_ICON_IDS) {
    const html = toolAnimatedIconHTML(toolId);
    assert.ok(html.includes('data-tool-image'), toolId);
    assert.ok(!html.includes('loading="lazy"'), toolId);
  }
});
