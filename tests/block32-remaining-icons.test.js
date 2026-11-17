import test from "node:test";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  ACCOUNTING_ICON_GIF_URL,
  ACCOUNTING_ICON_POSTER_URL,
  ACCOUNTING_ICON_STILL_URL,
  ACCOUNTING_ICON_VIDEO_URL,
  DIOT_ICON_GIF_URL,
  DIOT_ICON_POSTER_URL,
  DIOT_ICON_STILL_URL,
  DIOT_ICON_VIDEO_URL,
  MONITOR_ICON_GIF_URL,
  MONITOR_ICON_POSTER_URL,
  MONITOR_ICON_STILL_URL,
  MONITOR_ICON_VIDEO_URL,
  PAYROLL_ICON_GIF_URL,
  PAYROLL_ICON_POSTER_URL,
  PAYROLL_ICON_STILL_URL,
  PAYROLL_ICON_VIDEO_URL,
  RECONCILIATION_ICON_GIF_URL,
  RECONCILIATION_ICON_POSTER_URL,
  RECONCILIATION_ICON_STILL_URL,
  RECONCILIATION_ICON_VIDEO_URL,
  WORKPAPERS_ICON_GIF_URL,
  WORKPAPERS_ICON_POSTER_URL,
  WORKPAPERS_ICON_STILL_URL,
  WORKPAPERS_ICON_VIDEO_URL,
  TOOL_GIF_ICONS,
  TOOL_GIF_ICON_IDS,
  TOOL_GIF_STILL_ICONS,
  TOOL_VIDEO_ICONS,
  TOOL_VIDEO_ICON_IDS,
  initToolVideoIcons,
  toolAnimatedIconHTML,
  toolPanelIconHTML,
} from "../src/landing/tool-icons.js";
import { renderToolsPanel, renderToolFeatureSheet } from "../src/tools/panel.js";
import { toolByDescriptionSlug } from "../src/tools/catalog.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

// Los 6 iconos restantes (Bloque 32): mismo patrón que el cubo, el orbe
// y el libro — micro vídeo en la landing, GIF animado en el panel.
// Papeles, Nómina y Monitor no tenían imagen fija (Bloque 17): su icono
// era el SVG de líneas; su póster/fallback del GIF es el cuadro del
// propio vídeo (webp). Nómina ya es revisión local (Bloque 55);
// solo cambió su icono.
const ICONS = [
  { id: "reconciliation", slug: "conciliacion", file: "conciliacion", video: RECONCILIATION_ICON_VIDEO_URL, poster: RECONCILIATION_ICON_POSTER_URL, gif: RECONCILIATION_ICON_GIF_URL, still: RECONCILIATION_ICON_STILL_URL, flowClass: "tool-anim-swap" },
  { id: "accounting", slug: "polizas", file: "polizas", video: ACCOUNTING_ICON_VIDEO_URL, poster: ACCOUNTING_ICON_POSTER_URL, gif: ACCOUNTING_ICON_GIF_URL, still: ACCOUNTING_ICON_STILL_URL, flowClass: "tool-anim-balance" },
  { id: "diot", slug: "diot", file: "diot", video: DIOT_ICON_VIDEO_URL, poster: DIOT_ICON_POSTER_URL, gif: DIOT_ICON_GIF_URL, still: DIOT_ICON_STILL_URL, flowClass: "tool-anim-fill" },
  { id: "workpapers", slug: "papeles-trabajo", file: "papeles", video: WORKPAPERS_ICON_VIDEO_URL, poster: WORKPAPERS_ICON_POSTER_URL, gif: WORKPAPERS_ICON_GIF_URL, still: WORKPAPERS_ICON_STILL_URL, flowClass: "tool-anim-stack" },
  { id: "payroll", slug: "nomina", file: "nomina", video: PAYROLL_ICON_VIDEO_URL, poster: PAYROLL_ICON_POSTER_URL, gif: PAYROLL_ICON_GIF_URL, still: PAYROLL_ICON_STILL_URL, flowClass: "tool-anim-ring" },
  { id: "monitor", slug: "monitor", file: "monitor", video: MONITOR_ICON_VIDEO_URL, poster: MONITOR_ICON_POSTER_URL, gif: MONITOR_ICON_GIF_URL, still: MONITOR_ICON_STILL_URL, flowClass: "tool-anim-ring" },
];

const ALL_VIDEO_IDS = ["accounting", "cfdi", "cfdi-ai", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"];
const ALL_GIF_IDS = ["accounting", "cfdi-ai", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"];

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

test("la landing usa el micro vídeo para los 6, con el mismo patrón que el cubo, el orbe y el libro", () => {
  for (const icon of ICONS) {
    const html = toolAnimatedIconHTML(icon.id);
    assert.match(html, new RegExp(`data-testid="tool-animated-icon-${icon.id}"`), `${icon.id}: testid`);
    assert.match(html, /<video[^>]*data-tool-video/, `${icon.id}: lleva vídeo`);
    assert.match(html, new RegExp(`data-src="${icon.video.replaceAll("/", "\\/")}"`), `${icon.id}: URL del vídeo`);
    assert.match(html, new RegExp(`poster="${icon.poster.replaceAll("/", "\\/")}"`), `${icon.id}: póster`);
    assert.match(html, /autoplay/, `${icon.id}: autoplay`);
    assert.match(html, /muted/, `${icon.id}: muted`);
    assert.match(html, /\bloop\b/, `${icon.id}: loop`);
    assert.match(html, /playsinline/, `${icon.id}: playsinline`);
    assert.match(html, /preload="none"/, `${icon.id}: sin precarga`);
    assert.match(html, /aria-hidden="true"/, `${icon.id}: decorativo`);
    assert.doesNotMatch(html, /<video[^>]*\ssrc="/, `${icon.id}: sin src inicial`);
    assert.doesNotMatch(html, /controls/, `${icon.id}: sin controles`);
    assert.doesNotMatch(html, /pausa|pause/i, `${icon.id}: sin pausa`);
    assert.doesNotMatch(html, /<button/, `${icon.id}: sin botón`);
    // El póster fijo y el SVG original quedan como fallback.
    assert.match(html, new RegExp(`<img[^>]*src="${icon.poster.replaceAll("/", "\\/")}"`), `${icon.id}: póster visible`);
    assert.match(html, new RegExp(icon.flowClass), `${icon.id}: SVG de fallback con su animación`);
    assert.match(html, /tool-anim-video-fallback/, `${icon.id}: fallback`);
    assert.doesNotMatch(html, /data-tool-image-icon/, `${icon.id}: ya no es imagen fija`);
  }
  // Las 9 herramientas del flujo usan vídeo en la landing.
  assert.deepEqual([...TOOL_VIDEO_ICON_IDS].sort(), ALL_VIDEO_IDS);
  for (const icon of ICONS) {
    assert.equal(TOOL_VIDEO_ICONS[icon.id].video, icon.video, `${icon.id}: vídeo en el mapa`);
    assert.equal(TOOL_VIDEO_ICONS[icon.id].poster, icon.poster, `${icon.id}: póster en el mapa`);
  }
  // Nómina ya es revisión local (Bloque 55): su SVG de fallback conserva
  // el anillo de pulso suave, sin la variante en preparación.
  assert.doesNotMatch(toolAnimatedIconHTML("payroll"), /tool-anim-icon--preparation/);
  assert.match(toolAnimatedIconHTML("payroll"), /tool-anim-ring/);
});

test("los 6 vídeos existen, son 480×480 y no llevan audio", (t) => {
  for (const icon of ICONS) {
    const videoPath = `${projectRoot}public${icon.video}`;
    const posterPath = `${projectRoot}public${icon.poster}`;
    assert.ok(existsSync(videoPath), `falta public/brand/${icon.file}-icon.mp4`);
    assert.ok(existsSync(posterPath), `falta public/brand/${icon.file}-icon.webp`);
    assert.ok(statSync(videoPath).size < 1_000_000, `el vídeo de ${icon.id} pesa ${statSync(videoPath).size} B, debe ser < 1 MB`);
    assert.ok(statSync(posterPath).size < 100_000, `el póster de ${icon.id} debe ser ligero`);
    const info = probe(videoPath);
    if (!info) { t.skip("ffprobe no disponible en este entorno"); return; }
    const video = info.streams.filter((stream) => stream.codec_type === "video");
    const audio = info.streams.filter((stream) => stream.codec_type === "audio");
    assert.equal(video.length, 1, `${icon.id}: una sola pista de vídeo`);
    assert.equal(audio.length, 0, `${icon.id}: sin pista de audio`);
    assert.equal(video[0].width, 480, `${icon.id}: ancho 480`);
    assert.equal(video[0].height, 480, `${icon.id}: alto 480`);
    const posterInfo = probe(posterPath);
    if (!posterInfo) { t.skip("ffprobe no disponible para el póster"); return; }
    assert.equal(posterInfo.streams[0].width, 480, `${icon.id}: póster 480`);
    assert.equal(posterInfo.streams[0].height, 480, `${icon.id}: póster 480`);
  }
});

test("los 6 GIF animados existen, tienen más de un cuadro y están en bucle", () => {
  const expectedGifs = {
    "cfdi-ai": "/brand/asistente-icon.gif",
    ledger: "/brand/libro-diario-icon.gif",
    reconciliation: RECONCILIATION_ICON_GIF_URL,
    accounting: ACCOUNTING_ICON_GIF_URL,
    diot: DIOT_ICON_GIF_URL,
    workpapers: WORKPAPERS_ICON_GIF_URL,
    payroll: PAYROLL_ICON_GIF_URL,
    monitor: MONITOR_ICON_GIF_URL,
  };
  assert.deepEqual({ ...TOOL_GIF_ICONS }, expectedGifs);
  assert.deepEqual([...TOOL_GIF_ICON_IDS].sort(), ALL_GIF_IDS);
  for (const icon of ICONS) {
    const gifPath = `${projectRoot}public${icon.gif}`;
    assert.ok(existsSync(gifPath), `falta public/brand/${icon.file}-icon.gif`);
    const bytes = readFileSync(gifPath);
    assert.equal(bytes.subarray(0, 6).toString("ascii"), "GIF89a", `${icon.id}: debe ser un GIF89a`);
    assert.ok(bytes.includes(Buffer.from("NETSCAPE2.0", "ascii")), `${icon.id}: debe llevar la extensión de bucle Netscape`);
    const frames = countGifFrames(bytes);
    assert.ok(frames > 1, `${icon.id}: el GIF debe tener más de un cuadro, tiene ${frames}`);
    assert.ok(statSync(gifPath).size < 1_000_000, `${icon.id}: el GIF pesa ${statSync(gifPath).size} B, debe ser < 1 MB`);
    assert.equal(TOOL_GIF_ICONS[icon.id], icon.gif, `${icon.id}: GIF en el mapa`);
    assert.equal(TOOL_GIF_STILL_ICONS[icon.id], icon.still, `${icon.id}: fijo en el mapa`);
  }
});

test("el panel de Herramientas usa el GIF animado para los 6, con la imagen fija o el póster como respaldo", () => {
  for (const icon of ICONS) {
    const html = toolPanelIconHTML(icon.id);
    assert.match(html, new RegExp(`data-testid="tool-animated-icon-${icon.id}"`), `${icon.id}: testid`);
    assert.match(html, /data-tool-gif-icon/, `${icon.id}: marcador GIF`);
    assert.match(html, /data-tool-image-icon/, `${icon.id}: marcador de imagen`);
    assert.match(html, /<img[^>]*data-tool-image/, `${icon.id}: lleva img diferida`);
    assert.match(html, new RegExp(`data-src="${icon.gif.replaceAll("/", "\\/")}"`), `${icon.id}: URL del GIF`);
    assert.doesNotMatch(html, /<img[^>]*data-tool-image[^>]*\ssrc="/, `${icon.id}: sin src inicial`);
    assert.doesNotMatch(html, /<video/, `${icon.id}: el panel no usa el vídeo`);
    // La imagen fija original (o el póster webp si no tenía) queda visible.
    assert.match(html, new RegExp(`<img[^>]*src="${icon.still.replaceAll("/", "\\/")}"`), `${icon.id}: respaldo visible`);
    // Sin loading="lazy" (regresión del Bloque 17).
    assert.doesNotMatch(html, /loading="lazy"/, `${icon.id}: sin lazy`);
  }
  const panel = renderToolsPanel();
  for (const icon of ICONS) {
    const card = panel.split(`data-tool-card="${icon.id}"`)[1].split("data-tool-card=")[0];
    assert.match(card, /data-tool-gif-icon/, `${icon.id}: tarjeta con GIF`);
    assert.match(card, new RegExp(`data-src="${icon.gif.replaceAll("/", "\\/")}"`), `${icon.id}: GIF en la tarjeta`);
    assert.doesNotMatch(card, /data-tool-video-icon/, `${icon.id}: la tarjeta no usa vídeo`);
  }
});

test("las fichas públicas no muestran icono: no heredan los GIF del panel", () => {
  for (const icon of ICONS) {
    const tool = toolByDescriptionSlug(icon.slug);
    assert.ok(tool, `el catálogo debe tener la ficha ${icon.slug}`);
    const sheet = renderToolFeatureSheet(tool);
    assert.doesNotMatch(sheet, /data-tool-gif-icon/, `${icon.id}: la ficha no lleva GIF`);
    assert.doesNotMatch(sheet, new RegExp(`tool-animated-icon-${icon.id}`), `${icon.id}: la ficha no lleva el icono`);
    assert.doesNotMatch(sheet, new RegExp(`${icon.file}-icon\\.gif`), `${icon.id}: la ficha no cita el GIF`);
  }
});

test("server.js sirve los vídeos, pósters, GIF y fijos de los 6", () => {
  const server = readFileSync(`${projectRoot}server.js`, "utf8");
  for (const icon of ICONS) {
    for (const ext of ["mp4", "webp", "gif"]) {
      assert.match(server, new RegExp(`${icon.file}-icon\\\\.${ext}`), `server.js debe servir ${icon.file}-icon.${ext}`);
    }
    // El fijo: .jpg para Conciliación, Pólizas y DIOT; .webp (póster) para
    // Papeles, Nómina y Monitor.
    assert.match(server, new RegExp(icon.still.split("/").pop().replaceAll(".", "\\\\.")), `server.js debe servir ${icon.still}`);
  }
  assert.match(server, /"\.gif": "image\/gif"/);
});

test("el póster de la DIOT es el cuadro de 4,6 s, con el texto completo", (t) => {
  // El vídeo de la DIOT empieza con un zoom sobre el documento % y el
  // texto "DIOT / Declaración Informativa de IVA" solo se ve completo
  // a partir de ~3,9 s; por eso el póster no se tomó a 2,6 s como los
  // demás, sino a 4,6 s (ver src/landing/tool-icons.js). Se comprueba
  // comparando el póster con los cuadros del vídeo optimizado a 4,6 s
  // y a 2,6 s: debe coincidir con el primero y no con el segundo.
  const posterPath = `${projectRoot}public${DIOT_ICON_POSTER_URL}`;
  assert.ok(existsSync(posterPath), "falta el póster de la DIOT");
  assert.ok(statSync(posterPath).size < 100_000, "el póster de la DIOT debe ser ligero");
  function rawFrame(input, seconds) {
    return execFileSync("ffmpeg", ["-v", "error", "-ss", String(seconds), "-i", input, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 10 * 1024 * 1024 });
  }
  function meanAbsDiff(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }
  let poster;
  let frame46;
  let frame26;
  try {
    poster = execFileSync("ffmpeg", ["-v", "error", "-i", posterPath, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 10 * 1024 * 1024 });
    frame46 = rawFrame(`${projectRoot}public${DIOT_ICON_VIDEO_URL}`, 4.6);
    frame26 = rawFrame(`${projectRoot}public${DIOT_ICON_VIDEO_URL}`, 2.6);
  } catch {
    t.skip("ffmpeg no disponible en este entorno");
    return;
  }
  assert.ok(meanAbsDiff(poster, frame46) < 20, `el póster debe ser el cuadro a 4,6 s (diferencia media ${meanAbsDiff(poster, frame46).toFixed(1)})`);
  assert.ok(meanAbsDiff(poster, frame26) > 20, `el póster no debe ser el cuadro a 2,6 s (diferencia media ${meanAbsDiff(poster, frame26).toFixed(1)})`);
  assert.ok(meanAbsDiff(poster, frame46) < meanAbsDiff(poster, frame26), "el póster debe parecerse más al cuadro a 4,6 s que al de 2,6 s");
});

// Mini-DOM suficiente para initToolVideoIcons (mismo patrón que el Bloque 13).
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: MONITOR_ICON_VIDEO_URL };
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

test("con movimiento reducido no se descarga el vídeo del Monitor y queda el póster", () => {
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

test("el vídeo del Monitor se carga solo al entrar en viewport y marca is-ready", () => {
  const icon = new FakeIcon();
  const root = new FakeRoot([icon]);
  initToolVideoIcons(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(icon.video.src, "", "antes del viewport no se descarga");
  FakeObserver.last.triggerIntersecting(icon);
  assert.equal(icon.video.src, MONITOR_ICON_VIDEO_URL);
  assert.equal(icon.video.playCalls, 1);
  icon.video.emit("loadeddata");
  assert.ok(icon.classList.contains("is-ready"));
});
