import test from "node:test";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  TOOL_ANIMATED_ICON_IDS,
  TOOL_GIF_ICON_IDS,
  TOOL_IMAGE_ICONS,
  TOOL_IMAGE_ICON_IDS,
  initToolImageIcons,
  toolAnimatedIconHTML,
  toolPanelIconHTML,
} from "../src/landing/tool-icons.js";
import { renderToolsPanel } from "../src/tools/panel.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

// Correspondencia GIF (en realidad JPEG fijo, ver BLOCK17.md) → herramienta.
// Bloque 30: el Asistente salió de esta lista — en la landing usa su
// micro vídeo y en el panel su GIF animado (ver block30-assistant-icon).
// Bloque 31: el Libro diario también salió — mismo patrón (ver
// block31-ledger-icon). Bloque 32: las 3 que quedaban (Conciliación,
// Pólizas y DIOT) también salieron — mismo patrón (ver
// block32-remaining-icons). Las imágenes fijas quedan como póster
// y fallback del GIF en el panel (ver TOOL_GIF_STILL_ICONS).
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

test("Bloque 32: ya no queda ninguna herramienta con imagen fija en la landing", () => {
  assert.deepEqual({ ...TOOL_IMAGE_ICONS }, {});
  assert.deepEqual([...TOOL_IMAGE_ICON_IDS], []);
  for (const [id, url] of Object.entries(EXPECTED)) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, /data-tool-video-icon/, `${id}: ahora usa vídeo en la landing`);
    assert.doesNotMatch(html, /data-tool-image-icon/, `${id}: ya no es imagen fija`);
    // La imagen fija sigue existiendo como póster/fallback del GIF del panel.
    const panelHtml = toolPanelIconHTML(id);
    assert.match(panelHtml, new RegExp(`<img[^>]*src="${url.replaceAll("/", "\\/")}"`), `${id}: la fija queda en el panel`);
  }
});

test("el CFDI, el Asistente, el Libro diario y los 6 restantes usan su vídeo en la landing", () => {
  for (const [id, file] of [["cfdi", "cfdi"], ["cfdi-ai", "asistente"], ["ledger", "libro-diario"], ["reconciliation", "conciliacion"], ["accounting", "polizas"], ["diot", "diot"], ["workpapers", "papeles"], ["payroll", "nomina"], ["monitor", "monitor"]]) {
    const html = toolAnimatedIconHTML(id);
    assert.match(html, /data-tool-video-icon/, `${id}: usa vídeo`);
    assert.match(html, new RegExp(`${file}-icon\\.mp4`), `${id}: vídeo correcto`);
    assert.doesNotMatch(html, /data-tool-image-icon/, `${id}: sin imagen fija`);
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

test("el panel de herramientas usa el GIF animado en las 8 tarjetas con GIF (Bloque 32)", () => {
  const html = renderToolsPanel();
  for (const [id, still] of Object.entries(EXPECTED)) {
    const card = html.split(`data-tool-card="${id}"`)[1].split("data-tool-card=")[0];
    assert.match(card, /data-tool-gif-icon/, `${id}: tarjeta con GIF`);
    assert.match(card, new RegExp(`data-src="${still.replaceAll(".jpg", ".gif").replaceAll("/", "\\/")}"`), `${id}: GIF en la tarjeta`);
    assert.match(card, new RegExp(`src="${still.replaceAll("/", "\\/")}"`), `${id}: fija como respaldo`);
    assert.doesNotMatch(card, /data-tool-video-icon/, `${id}: la tarjeta no usa vídeo`);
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
  // Bloque 32: Papeles, Nómina y Monitor usan su GIF animado en el
  // panel, con el póster webp como respaldo (no tenían imagen fija).
  for (const [id, file] of [["workpapers", "papeles"], ["payroll", "nomina"], ["monitor", "monitor"]]) {
    const card = html.split(`data-tool-card="${id}"`)[1].split("data-tool-card=")[0];
    assert.match(card, /data-tool-gif-icon/, `${id}: tarjeta con GIF`);
    assert.match(card, new RegExp(`data-src="/brand/${file}-icon\\.gif"`), `${id}: GIF en la tarjeta`);
    assert.match(card, new RegExp(`src="/brand/${file}-icon\\.webp"`), `${id}: póster como respaldo`);
    assert.doesNotMatch(card, /data-tool-video-icon/, `${id}: la tarjeta no usa vídeo`);
  }
  // CFDI sigue con vídeo; el icono "folder" sigue siendo SVG de línea.
  assert.match(html, /data-tool-video-icon/);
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

test("el GIF del panel NO lleva loading=lazy: con display:none el navegador nunca lo descargaria", () => {
  // Regresion del fallo en vivo del Bloque 17: la <img> nace con
  // display:none (hasta .is-ready) y con loading="lazy" Chrome nunca la
  // descarga, asi que el evento load no llega, is-ready nunca se pone y
  // el SVG de respaldo queda visible para siempre. La carga diferida ya
  // la hace initToolImageIcons() con IntersectionObserver, asi que la
  // <img> no debe llevar loading="lazy".
  for (const toolId of TOOL_GIF_ICON_IDS) {
    const html = toolPanelIconHTML(toolId);
    assert.ok(html.includes('data-tool-image'), toolId);
    assert.ok(!html.includes('loading="lazy"'), toolId);
  }
});
