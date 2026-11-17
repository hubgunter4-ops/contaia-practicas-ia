import test from "node:test";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import {
  INTRO_VIDEO_POSTER_URL,
  INTRO_VIDEO_STORAGE_KEY,
  INTRO_VIDEO_URL,
  introVideoCardHTML,
  introVideoReopenButtonHTML,
  markIntroVideoSeen,
  resetIntroVideoSeenMemory,
  resolveIntroVideoVisible,
  shouldShowIntroVideo,
} from "../src/assistant/intro-video.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

function probe(file) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8" });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

// localStorage mínimo, con respaldo en Map, como el que usa el navegador.
function fakeStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    _map: map,
  };
}

// Storage roto (modo privado que lanza): getItem y setItem fallan.
const brokenStorage = {
  getItem() { throw new Error("storage no disponible"); },
  setItem() { throw new Error("storage no disponible"); },
};

test("la marca ausente muestra el vídeo; tras marcar visto no se muestra", () => {
  resetIntroVideoSeenMemory();
  const storage = fakeStorage();
  assert.equal(shouldShowIntroVideo(storage), true);
  assert.equal(resolveIntroVideoVisible({ storage }), true);
  markIntroVideoSeen(storage);
  assert.equal(storage.getItem(INTRO_VIDEO_STORAGE_KEY), "1");
  assert.equal(shouldShowIntroVideo(storage), false);
  assert.equal(resolveIntroVideoVisible({ storage }), false);
});

test("una recarga simulada con la misma marca no muestra el vídeo", () => {
  resetIntroVideoSeenMemory();
  const storage = fakeStorage();
  markIntroVideoSeen(storage);
  // Misma instancia de storage = misma marca persistida tras la recarga.
  const reloaded = fakeStorage(Object.fromEntries(storage._map));
  assert.equal(shouldShowIntroVideo(reloaded), false);
  assert.equal(resolveIntroVideoVisible({ storage: reloaded }), false);
});

test("el cierre marca visto: sin marca se muestra, tras el cierre ya no", () => {
  resetIntroVideoSeenMemory();
  const storage = fakeStorage();
  assert.equal(resolveIntroVideoVisible({ storage }), true);
  // Cerrar = marcar visto (el manejador de main.js llama a esto).
  markIntroVideoSeen(storage);
  assert.equal(resolveIntroVideoVisible({ storage }), false);
});

test("la reapertura bajo demanda muestra el vídeo sin borrar la marca", () => {
  resetIntroVideoSeenMemory();
  const storage = fakeStorage();
  markIntroVideoSeen(storage);
  assert.equal(shouldShowIntroVideo(storage), false);
  // Reabrir no borra la marca: la visibilidad viene de `reopened`.
  assert.equal(resolveIntroVideoVisible({ storage, reopened: true }), true);
  assert.equal(storage.getItem(INTRO_VIDEO_STORAGE_KEY), "1");
  // Y al cerrar esa reapertura la marca sigue ahí.
  markIntroVideoSeen(storage);
  assert.equal(storage.getItem(INTRO_VIDEO_STORAGE_KEY), "1");
  assert.equal(resolveIntroVideoVisible({ storage, reopened: false }), false);
});

test("el storage roto no rompe el montaje: fallback en memoria, una vez por carga", () => {
  resetIntroVideoSeenMemory();
  assert.doesNotThrow(() => shouldShowIntroVideo(brokenStorage));
  assert.equal(shouldShowIntroVideo(brokenStorage), true);
  assert.doesNotThrow(() => markIntroVideoSeen(brokenStorage));
  assert.equal(shouldShowIntroVideo(brokenStorage), false);
  // Sin storage (null) también usa el fallback en memoria.
  resetIntroVideoSeenMemory();
  assert.equal(shouldShowIntroVideo(null), true);
  assert.equal(shouldShowIntroVideo(undefined), true);
  markIntroVideoSeen(null);
  assert.equal(shouldShowIntroVideo(null), false);
});

test("el markup del vídeo tiene controles, sin autoplay, con póster y preload none", () => {
  const html = introVideoCardHTML();
  assert.match(html, /data-assistant-intro/);
  assert.match(html, /¿Cómo funciona el Asistente\?/);
  const video = html.match(/<video[^>]*>/);
  assert.ok(video, "la tarjeta incluye un <video>");
  const tag = video[0];
  assert.match(tag, /\bcontrols\b/);
  assert.match(tag, /preload="none"/);
  assert.match(tag, /\bplaysinline\b/);
  assert.match(tag, new RegExp(`poster="${INTRO_VIDEO_POSTER_URL.replaceAll("/", "\\/")}"`));
  assert.match(tag, new RegExp(`src="${INTRO_VIDEO_URL.replaceAll("/", "\\/")}"`));
  assert.doesNotMatch(tag, /\bautoplay\b/);
  assert.doesNotMatch(tag, /\bmuted\b/);
  assert.doesNotMatch(tag, /\bloop\b/);
  // Cierre por × y por "Entendido", ambos con la misma acción.
  assert.match(html, /data-action="assistant-intro-close"/);
  assert.match(html, /aria-label="Cerrar video de presentación"/);
  assert.match(html, />Entendido</);
  // El enlace de reapertura es discreto y no borra nada por sí mismo.
  const reopen = introVideoReopenButtonHTML();
  assert.match(reopen, /data-action="assistant-intro-reopen"/);
  assert.match(reopen, /Ver cómo funciona/);
});

test("main.js monta la tarjeta solo en el panel del Asistente y cablea las acciones", () => {
  const main = readFileSync(`${projectRoot}src/main.js`, "utf8");
  assert.match(main, /from "\.\/assistant\/intro-video\.js"/);
  assert.match(main, /resolveIntroVideoVisible\(\{ storage: progressStorage, reopened: state\.openAssistant\.introVideoReopened \}\)/);
  assert.match(main, /introVideoCardHTML\(\)/);
  assert.match(main, /introVideoReopenButtonHTML\(\)/);
  assert.match(main, /data-action="assistant-intro-close"/);
  assert.match(main, /data-action="assistant-intro-reopen"/);
  assert.match(main, /markIntroVideoSeen\(progressStorage\)/);
  // La reapertura es transitoria: al salir del panel se resetea.
  assert.match(main, /if \(state\.section !== "advisor"\) state\.openAssistant\.introVideoReopened = false;/);
  // La tarjeta vive dentro del panel del chat abierto, no en la burbuja.
  assert.match(main, /\$\{showIntroVideo \? introVideoCardHTML\(\) : ""\}/);
});

test("los activos existen con el formato acordado: 480×480, con audio AAC, ~15 s", () => {
  const videoPath = `${projectRoot}public/brand/asistente-video.mp4`;
  const posterPath = `${projectRoot}public/brand/asistente-video.webp`;
  assert.ok(existsSync(videoPath), "falta public/brand/asistente-video.mp4");
  assert.ok(existsSync(posterPath), "falta public/brand/asistente-video.webp");
  const videoSize = statSync(videoPath).size;
  assert.ok(videoSize > 100_000 && videoSize < 3_000_000, `tamaño inesperado del vídeo: ${videoSize} B`);
  assert.ok(statSync(posterPath).size > 1_000, "el póster es demasiado pequeño");
  const info = probe(videoPath);
  if (info) {
    const videoStream = info.streams.find((s) => s.codec_type === "video");
    const audioStream = info.streams.find((s) => s.codec_type === "audio");
    assert.equal(videoStream.width, 480);
    assert.equal(videoStream.height, 480);
    assert.equal(videoStream.codec_name, "h264");
    // La narración se conserva: hay pista de audio AAC.
    assert.ok(audioStream, "el vídeo optimizado perdió el audio");
    assert.equal(audioStream.codec_name, "aac");
    const duration = Number(info.format.duration);
    assert.ok(duration > 14 && duration < 16, `duración inesperada: ${duration} s`);
  }
  // El build los copia a dist/.
  assert.ok(existsSync(`${projectRoot}dist/brand/asistente-video.mp4`), "falta dist/brand/asistente-video.mp4; ejecuta npm run build:vercel");
  assert.ok(existsSync(`${projectRoot}dist/brand/asistente-video.webp`), "falta dist/brand/asistente-video.webp; ejecuta npm run build:vercel");
});
