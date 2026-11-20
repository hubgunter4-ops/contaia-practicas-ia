import test from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  ASSISTANT_ICON_GIF_URL,
  ASSISTANT_ICON_POSTER_URL,
  ASSISTANT_ICON_STILL_URL,
  ASSISTANT_ICON_VIDEO_URL,
  TOOL_GIF_ICONS,
  TOOL_GIF_ICON_IDS,
  TOOL_VIDEO_ICONS,
  TOOL_VIDEO_ICON_IDS,
  initToolVideoIcons,
  toolAnimatedIconHTML,
  toolPanelIconHTML,
} from "../src/landing/tool-icons.js";
import { renderToolsPanel, renderToolFeatureSheet } from "../src/tools/panel.js";
import { toolByDescriptionSlug } from "../src/tools/catalog.js";

const projectRoot = new URL("..", import.meta.url).pathname;

// ffprobe está disponible en el entorno de desarrollo; si no lo está,
// las comprobaciones de dimensiones/códecs se saltan en vez de fallar.
function probe(file) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", file], { encoding: "utf8" });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function countGifFrames(bytes) {
  // Cada cuadro de un GIF lleva un bloque Graphic Control Extension
  // (0x21 0xF9). Contar sus apariciones es contar cuadros.
  let count = 0;
  for (let i = 0; i + 1 < bytes.length; i += 1) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) count += 1;
  }
  return count;
}

test("la landing usa el micro vídeo del orbe para el Asistente, con el mismo patrón que el cubo de CFDI", () => {
  const html = toolAnimatedIconHTML("cfdi-ai");
  assert.match(html, /data-testid="tool-animated-icon-cfdi-ai"/);
  assert.match(html, /<video[^>]*data-tool-video/);
  assert.match(html, new RegExp(`data-src="${ASSISTANT_ICON_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`poster="${ASSISTANT_ICON_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /playsinline/);
  assert.match(html, /preload="none"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
  assert.doesNotMatch(html, /controls/);
  assert.doesNotMatch(html, /pausa|pause/i);
  assert.doesNotMatch(html, /<button/);
  // El póster fijo y el SVG del orbe quedan como fallback.
  assert.match(html, new RegExp(`<img[^>]*src="${ASSISTANT_ICON_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /tool-anim-spark/);
  assert.match(html, /tool-anim-video-fallback/);
  // El CFDI sigue con su vídeo y los demás iconos no cambian.
  assert.match(toolAnimatedIconHTML("cfdi"), /cfdi-icon\.mp4/);
  assert.deepEqual([...TOOL_VIDEO_ICON_IDS].sort(), ["accounting", "cfdi", "cfdi-ai", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"]);
  assert.equal(TOOL_VIDEO_ICONS["cfdi-ai"].video, ASSISTANT_ICON_VIDEO_URL);
  assert.equal(TOOL_VIDEO_ICONS["cfdi-ai"].poster, ASSISTANT_ICON_POSTER_URL);
});

test("el icono de vídeo del Asistente es redondo como la burbuja de Nora, y solo él", () => {
  const html = toolAnimatedIconHTML("cfdi-ai");
  assert.match(html, /class="tool-anim-video tool-anim-video--round"/);
  // El comportamiento de vídeo no cambia: autoplay, muted, loop, playsinline y póster/fallback.
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /playsinline/);
  assert.match(html, /tool-anim-video-poster/);
  assert.match(html, /tool-anim-video-fallback/);
  // Las otras 8 herramientas no llevan la variante redonda.
  for (const id of TOOL_VIDEO_ICON_IDS) {
    if (id === "cfdi-ai") continue;
    assert.doesNotMatch(toolAnimatedIconHTML(id), /tool-anim-video--round/, `${id} no debe ser redondo`);
  }
  // El CSS recorta vídeo, póster y fallback en círculo 1:1.
  const styles = readFileSync(`${projectRoot}src/styles.css`, "utf8");
  assert.match(styles, /\.tool-anim-video--round \{ aspect-ratio: 1 \/ 1; border-radius: 50%; \}/);
  assert.match(styles, /\.tool-anim-video--round \.tool-anim-video-el, \.tool-anim-video--round \.tool-anim-video-poster, \.tool-anim-video--round \.tool-anim-video-fallback \{ width: 100%; height: 100%; object-fit: cover; \}/);
  // El héroe grande del flujo (la ficha de la herramienta en la landing)
  // usa el mismo renderizador, así que el átomo grande también es
  // redondo, y su marco pasa a círculo para no dejar esquinas visibles.
  const main = readFileSync(`${projectRoot}src/main.js`, "utf8");
  assert.match(main, /class="public-flow-icon"[^>]*>\$\{toolAnimatedIconHTML\(tool\.id\)\}/);
  assert.match(styles, /\.public-landing--dark \.public-flow-icon:has\(\.tool-anim-video--round\) \{ border-radius: 50%; \}/);
});

test("el GIF del panel del Asistente es redondo como la burbuja de Nora, y solo él", () => {
  const html = toolPanelIconHTML("cfdi-ai");
  assert.match(html, /class="tool-anim-image tool-anim-image--round"/);
  // El comportamiento del GIF no cambia: data-src diferido, imagen fija
  // como póster/fallback, sin vídeo y sin loading="lazy".
  assert.match(html, /data-tool-gif-icon/);
  assert.match(html, /data-tool-image-icon/);
  assert.match(html, new RegExp(`data-src="${ASSISTANT_ICON_GIF_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`<img[^>]*src="${ASSISTANT_ICON_STILL_URL.replaceAll("/", "\\/")}"`));
  assert.doesNotMatch(html, /<video/, "el panel no usa el vídeo para el Asistente");
  assert.doesNotMatch(html, /loading="lazy"/);
  // Las otras 7 herramientas con GIF no llevan la variante redonda.
  for (const id of TOOL_GIF_ICON_IDS) {
    if (id === "cfdi-ai") continue;
    assert.doesNotMatch(toolPanelIconHTML(id), /tool-anim-image--round/, `${id} no debe ser redondo`);
  }
  // El CSS recorta GIF e imagen fija en círculo 1:1.
  const styles = readFileSync(`${projectRoot}src/styles.css`, "utf8");
  assert.match(styles, /\.tool-anim-image--round \{ aspect-ratio: 1 \/ 1; border-radius: 50%; \}/);
  assert.match(styles, /\.tool-anim-image--round \.tool-anim-image-el, \.tool-anim-image--round \.tool-anim-image-fallback \{ width: 100%; height: 100%; object-fit: cover; \}/);
  // La tarjeta del panel usa el GIF y su marco pasa a círculo para no
  // dejar esquinas visibles alrededor del GIF redondo.
  const panel = renderToolsPanel();
  const card = panel.split('data-tool-card="cfdi-ai"')[1].split("data-tool-card=")[0];
  assert.match(card, /tool-anim-image--round/);
  assert.match(card, /data-tool-gif-icon/);
  const toolsCss = readFileSync(`${projectRoot}src/tools/tools.css`, "utf8");
  assert.match(toolsCss, /\.tools-card\[data-tool-card="cfdi-ai"\] \.tools-card-icon \{ border-radius: 50%; \}/);
  assert.match(toolsCss, /\.tools-module-summary-icon:has\(\.tool-anim-image--round\), \.tools-overview-icon:has\(\.tool-anim-image--round\) \{ border-radius: 50%; \}/);
});

test("el vídeo del Asistente existe, es 480×480 y no lleva audio", (t) => {
  const videoPath = `${projectRoot}public${ASSISTANT_ICON_VIDEO_URL}`;
  const posterPath = `${projectRoot}public${ASSISTANT_ICON_POSTER_URL}`;
  assert.ok(existsSync(videoPath), "falta public/brand/asistente-icon.mp4");
  assert.ok(existsSync(posterPath), "falta public/brand/asistente-icon.webp");
  const videoBytes = statSync(videoPath).size;
  assert.ok(videoBytes < 1_000_000, `el vídeo pesa ${videoBytes} B, debe ser < 1 MB`);
  assert.ok(statSync(posterPath).size < 100_000, "el póster debe ser ligero");
  const info = probe(videoPath);
  if (!info) { t.skip("ffprobe no disponible en este entorno"); return; }
  const video = info.streams.filter((stream) => stream.codec_type === "video");
  const audio = info.streams.filter((stream) => stream.codec_type === "audio");
  assert.equal(video.length, 1, "el vídeo debe tener una sola pista de vídeo");
  assert.equal(audio.length, 0, "el vídeo no debe llevar pista de audio");
  assert.equal(video[0].width, 480);
  assert.equal(video[0].height, 480);
  const posterInfo = probe(posterPath);
  if (!posterInfo) { t.skip("ffprobe no disponible para el póster"); return; }
  assert.equal(posterInfo.streams[0].width, 480);
  assert.equal(posterInfo.streams[0].height, 480);
});

test("el GIF animado del panel existe, tiene más de un cuadro y está en bucle", () => {
  const gifPath = `${projectRoot}public${ASSISTANT_ICON_GIF_URL}`;
  assert.ok(existsSync(gifPath), "falta public/brand/asistente-icon.gif");
  const bytes = readFileSync(gifPath);
  assert.equal(bytes.subarray(0, 6).toString("ascii"), "GIF89a", "debe ser un GIF89a");
  assert.ok(bytes.includes(Buffer.from("NETSCAPE2.0", "ascii")), "debe llevar la extensión de bucle Netscape");
  const frames = countGifFrames(bytes);
  assert.ok(frames > 1, `el GIF debe tener más de un cuadro, tiene ${frames}`);
  assert.ok(statSync(gifPath).size < 1_000_000, `el GIF pesa ${statSync(gifPath).size} B, debe ser < 1 MB`);
  assert.deepEqual({ ...TOOL_GIF_ICONS }, { "cfdi-ai": ASSISTANT_ICON_GIF_URL, ledger: "/brand/libro-diario-icon.gif", reconciliation: "/brand/conciliacion-icon.gif", accounting: "/brand/polizas-icon.gif", diot: "/brand/diot-icon.gif", workpapers: "/brand/papeles-icon.gif", payroll: "/brand/nomina-icon.gif", monitor: "/brand/monitor-icon.gif" });
  assert.deepEqual([...TOOL_GIF_ICON_IDS].sort(), ["accounting", "cfdi-ai", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"]);
});

test("el panel de Herramientas usa el GIF animado para el Asistente, con la imagen fija como póster", () => {
  const html = toolPanelIconHTML("cfdi-ai");
  assert.match(html, /data-testid="tool-animated-icon-cfdi-ai"/);
  assert.match(html, /data-tool-gif-icon/);
  assert.match(html, /data-tool-image-icon/);
  assert.match(html, /<img[^>]*data-tool-image/);
  assert.match(html, new RegExp(`data-src="${ASSISTANT_ICON_GIF_URL.replaceAll("/", "\\/")}"`));
  assert.doesNotMatch(html, /<img[^>]*data-tool-image[^>]*\ssrc="/);
  assert.doesNotMatch(html, /<video/, "el panel no usa el vídeo para el Asistente");
  // La imagen fija original queda como póster/fallback visible.
  assert.match(html, new RegExp(`<img[^>]*src="${ASSISTANT_ICON_STILL_URL.replaceAll("/", "\\/")}"`));
  // Sin loading="lazy" (regresión del Bloque 17).
  assert.doesNotMatch(html, /loading="lazy"/);
  // El resto de herramientas del panel no cambia.
  assert.match(toolPanelIconHTML("cfdi"), /data-tool-video-icon/);
  assert.match(toolPanelIconHTML("diot"), /data-tool-gif-icon/);
  assert.match(toolPanelIconHTML("workpapers"), /data-tool-gif-icon/);

  const panel = renderToolsPanel();
  const card = panel.split('data-tool-card="cfdi-ai"')[1].split("data-tool-card=")[0];
  assert.match(card, /data-tool-gif-icon/);
  assert.match(card, new RegExp(`data-src="${ASSISTANT_ICON_GIF_URL.replaceAll("/", "\\/")}"`));
  assert.doesNotMatch(card, /data-tool-video-icon/);
});

test("la ficha pública del Asistente no muestra icono: no hereda el GIF del panel", () => {
  const tool = toolByDescriptionSlug("asistente");
  assert.ok(tool, "el catálogo debe tener la ficha del Asistente");
  const sheet = renderToolFeatureSheet(tool);
  assert.doesNotMatch(sheet, /data-tool-gif-icon/);
  assert.doesNotMatch(sheet, /tool-animated-icon-cfdi-ai/);
  assert.doesNotMatch(sheet, /asistente-icon\.gif/);
});

test("server.js sirve el vídeo, el póster, el GIF y la imagen fija del Asistente", () => {
  const server = readFileSync(`${projectRoot}server.js`, "utf8");
  assert.match(server, /asistente-icon\\.mp4/);
  assert.match(server, /asistente-icon\\.webp/);
  assert.match(server, /asistente-icon\\.gif/);
  assert.match(server, /asistente-icon\\.jpg/);
  assert.match(server, /"\.gif": "image\/gif"/);
});

// Mini-DOM suficiente para initToolVideoIcons (mismo patrón que el Bloque 13).
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: ASSISTANT_ICON_VIDEO_URL };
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

test("con movimiento reducido no se descarga el vídeo del Asistente y queda el póster", () => {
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

test("el vídeo del Asistente se carga solo al entrar en viewport y marca is-ready", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolVideoIcons(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(icon.video.src, "", "antes del viewport no se descarga");
  FakeObserver.last.triggerIntersecting(icon);
  assert.equal(icon.video.src, ASSISTANT_ICON_VIDEO_URL);
  assert.equal(icon.video.playCalls, 1);
  icon.video.emit("loadeddata");
  assert.ok(icon.classList.contains("is-ready"));
});
