import test from "node:test";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  BRAND_LOGO_GIF_URL,
  BRAND_LOGO_POSTER_URL,
  BRAND_LOGO_STILL_URL,
  BRAND_LOGO_VIDEO_URL,
  brandLogoHTML,
  initBrandLogos,
} from "../src/brand/logo.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const brand = (name) => `${projectRoot}public/brand/${name}`;

// ffprobe está disponible en el entorno de desarrollo; si no lo está,
// las comprobaciones de dimensiones/códecs se saltan en vez de fallar.
function probe(file) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8" });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function gifInfo(bytes) {
  // Cada cuadro lleva un bloque Graphic Control Extension (0x21 0xF9).
  let frames = 0;
  for (let i = 0; i + 1 < bytes.length; i += 1) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) frames += 1;
  }
  // La duración total se lee de los retardos de cuadro (centésimas).
  let totalCs = 0;
  for (let i = 0; i + 6 < bytes.length; i += 1) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
      totalCs += bytes[i + 4] | (bytes[i + 5] << 8);
    }
  }
  return { frames, seconds: totalCs / 100 };
}

function pngSize(bytes) {
  // IHDR: ancho (16..19) y alto (20..23) big-endian, profundidad (24), tipo de color (25).
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24],
    colorType: bytes[25],
  };
}

test("el logo de marca usa el micro vídeo del emblema nuevo, con el mismo patrón que los iconos", () => {
  const html = brandLogoHTML();
  assert.match(html, /data-brand-logo-icon/);
  assert.match(html, /<video[^>]*data-brand-logo-video/);
  assert.match(html, new RegExp(`data-src="${BRAND_LOGO_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`poster="${BRAND_LOGO_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, /autoplay/);
  assert.match(html, /muted/);
  assert.match(html, /\bloop\b/);
  assert.match(html, /playsinline/);
  assert.match(html, /preload="none"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /<video[^>]*\ssrc="/);
  assert.doesNotMatch(html, /controls/);
  // El póster webp y la imagen fija PNG quedan como fallback.
  assert.match(html, new RegExp(`<img[^>]*src="${BRAND_LOGO_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(html, new RegExp(`<img[^>]*src="${BRAND_LOGO_STILL_URL.replaceAll("/", "\\/")}"`));
  assert.doesNotMatch(html, /CONTAIA HERRAMIENTAS FISCALES/);
});

test("el emblema estático es el nuevo (balanza y escudo), 512×512 RGBA con transparencia", () => {
  const bytes = readFileSync(brand("contaia-logo.png"));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const { width, height, bitDepth, colorType } = pngSize(bytes);
  assert.deepEqual([width, height, bitDepth, colorType], [512, 512, 8, 6]);
  // Las esquinas deben ser transparentes (el fondo blanco quedó fuera).
  try {
    const out = execFileSync("python3", ["-c",
      "from PIL import Image; im = Image.open('public/brand/contaia-logo.png'); "
      + "print(im.getpixel((0, 0))[3], im.getpixel((511, 0))[3], im.getpixel((256, 100))[3], im.getpixel((256, 300))[3])"],
    { encoding: "utf8", cwd: projectRoot });
    const [a, b, c, d] = out.trim().split(/\s+/).map(Number);
    assert.equal(a, 0, "la esquina superior izquierda debe ser transparente");
    assert.equal(b, 0, "la esquina superior derecha debe ser transparente");
    assert.equal(c, 255, "la parte superior del emblema debe ser opaca");
    assert.equal(d, 255, "el centro del emblema debe ser opaco");
  } catch (error) {
    const text = `${error?.stderr ?? ""} ${error?.message ?? ""}`;
    if (!/No module named|ModuleNotFoundError/.test(text)) throw error;
    // Sin Python/PIL: se salta la comprobación del canal alfa.
  }
  for (const [name, size] of [["contaia-logo-64.png", 64], ["contaia-logo-192.png", 192]]) {
    const variant = pngSize(readFileSync(brand(name)));
    assert.deepEqual([variant.width, variant.height, variant.colorType], [size, size, 6]);
  }
});

test("el vídeo del logo es 480×480, 5,2 s, sin audio y ligero", () => {
  const info = probe(brand("contaia-logo.mp4"));
  if (!info) { test.skip("sin ffprobe para verificar el vídeo del logo"); return; }
  const video = info.streams.find((stream) => stream.codec_type === "video");
  assert.ok(video, "el mp4 debe tener pista de vídeo");
  assert.equal(video.codec_name, "h264");
  assert.deepEqual([video.width, video.height], [480, 480]);
  assert.ok(!info.streams.some((stream) => stream.codec_type === "audio"), "el mp4 no debe tener audio");
  const duration = Number(info.format.duration);
  assert.ok(duration >= 5.0 && duration <= 5.4, `la duración debe ser ≈5,2 s, es ${duration}`);
  assert.ok(statSync(brand("contaia-logo.mp4")).size < 300_000, "el mp4 debe pesar < 300 KB");
  const poster = probe(brand("contaia-logo.webp"));
  if (poster) {
    const image = poster.streams[0];
    assert.deepEqual([image.width, image.height], [480, 480]);
  }
});

test("el GIF pedido es 480×480, 5,2 s en bucle y con cuadros reales", () => {
  const bytes = readFileSync(brand("contaia-logo.gif"));
  assert.equal(bytes.subarray(0, 6).toString("ascii"), "GIF89a");
  assert.equal(bytes.readUInt16LE(6), 480);
  assert.equal(bytes.readUInt16LE(8), 480);
  const { frames, seconds } = gifInfo(bytes);
  assert.ok(frames >= 30, `el GIF debe tener cuadros reales, tiene ${frames}`);
  assert.ok(seconds >= 5.0 && seconds <= 5.6, `el GIF debe durar ≈5,2 s, dura ${seconds}`);
  assert.ok(statSync(brand("contaia-logo.gif")).size < 4_000_000, "el GIF debe pesar < 4 MB");
  // La UI usa el mp4 (192 KB) y no el GIF (3,5 MB): mismo contenido, 18× menos peso.
  assert.ok(statSync(brand("contaia-logo.mp4")).size < statSync(brand("contaia-logo.gif")).size / 10,
    "el mp4 debe pesar menos de la décima parte que el GIF");
});

test("server.js sirve el vídeo, el póster, el GIF y la imagen fija del logo nuevo", () => {
  const server = readFileSync(`${projectRoot}server.js`, "utf8");
  assert.match(server, /contaia-logo\\\.mp4/);
  assert.match(server, /contaia-logo\\\.webp/);
  assert.match(server, /contaia-logo\\\.gif/);
  assert.match(server, /contaia-logo\(\?:-\(\?:64\|192\)\)\?\\\.png/);
  assert.match(server, /"\.gif": "image\/gif"/);
});

test("la cabecera pública y las puertas de auth usan el logo animado, no la «C» antigua", () => {
  const main = readFileSync(`${projectRoot}src/main.js`, "utf8");
  assert.equal((main.match(/\$\{brandLogoHTML\(\)\}/g) ?? []).length, 3, "la cabecera debe usar brandLogoHTML() en sus 3 variantes");
  assert.doesNotMatch(main, /src="\/brand\/contaia-logo\.png"/);
  assert.match(main, /initBrandLogos\(app\)/);
  const client = readFileSync(`${projectRoot}src/auth/client.js`, "utf8");
  // Bloque 42: 4 usos — las 3 puertas de auth más el diálogo modal.
  assert.equal((client.match(/\$\{brandLogoHTML\(\)\}/g) ?? []).length, 4, "las puertas de auth y el modal deben usar brandLogoHTML()");
  assert.doesNotMatch(client, /src="\/brand\/contaia-logo\.png"/);
  assert.ok(existsSync(brand("contaia-logo-home.jpg")), "la imagen del héroe debe existir");
});

// Mini-DOM suficiente para initBrandLogos (mismo patrón que el Bloque 30).
class FakeClassList {
  constructor() { this.items = new Set(); }
  add(value) { this.items.add(value); }
  contains(value) { return this.items.has(value); }
}

class FakeVideo {
  constructor() {
    this.dataset = { src: BRAND_LOGO_VIDEO_URL };
    this.src = "";
    this.listeners = {};
    this.playCalls = 0;
  }
  addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
  emit(type) { for (const handler of this.listeners[type] ?? []) handler(); }
  play() { this.playCalls += 1; return Promise.resolve(); }
}

class FakeLogo {
  constructor() {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.video = new FakeVideo();
  }
  querySelector(selector) {
    return selector === "[data-brand-logo-video]" ? this.video : null;
  }
}

class FakeRoot {
  constructor(logos) { this.logos = logos; }
  querySelectorAll(selector) {
    if (selector !== "[data-brand-logo-icon]:not([data-brand-logo-icon-init])") return [];
    return this.logos.filter((logo) => !("brandLogoIconInit" in logo.dataset));
  }
}

class FakeObserver {
  constructor(callback) { FakeObserver.last = this; this.callback = callback; this.observed = []; }
  observe(target) { this.observed.push(target); }
  unobserve(target) { this.observed = this.observed.filter((item) => item !== target); }
  triggerIntersecting(target) { this.callback([{ isIntersecting: true, target }], this); }
}

const reducedMotion = () => ({ matches: true });
const noMotion = () => ({ matches: false });

test("con movimiento reducido el logo queda estático y el vídeo no se descarga", () => {
  const logo = new FakeLogo();
  const root = new FakeRoot([logo]);
  initBrandLogos(root, { matchMedia: reducedMotion, IntersectionObserver: FakeObserver });
  assert.ok(logo.classList.contains("is-still"));
  assert.equal(logo.video.src, "");
  assert.equal(logo.video.playCalls, 0);
});

test("en viewport el logo carga el vídeo y al estar listo muestra la animación", () => {
  const logo = new FakeLogo();
  const root = new FakeRoot([logo]);
  initBrandLogos(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  assert.equal(logo.video.src, "", "antes de entrar en viewport no hay descarga");
  FakeObserver.last.triggerIntersecting(logo);
  assert.equal(logo.video.src, BRAND_LOGO_VIDEO_URL);
  assert.equal(logo.video.playCalls, 1);
  logo.video.emit("loadeddata");
  assert.ok(logo.classList.contains("is-ready"));
});

test("si el vídeo falla, el logo muestra la imagen fija", () => {
  const logo = new FakeLogo();
  const root = new FakeRoot([logo]);
  initBrandLogos(root, { matchMedia: noMotion, IntersectionObserver: FakeObserver });
  FakeObserver.last.triggerIntersecting(logo);
  logo.video.emit("error");
  assert.ok(logo.classList.contains("has-error"));
});
