import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

// --- Titular real, sin vídeo ---

test("Bloque 12: el titular sigue siendo texto real con su contenido exacto", () => {
  const match = main.match(/<h1 id="public-title">([\s\S]*?)<\/h1>/);
  assert.ok(match, "falta el h1 del hero");
  // Bloque 61: el titular tiene dos variantes (escritorio y web), ambas
  // texto real con su contenido exacto.
  const titles = [...match[1].matchAll(/`([^`]+)`/g)].map(([, text]) => text.replace(/<[^>]+>/g, ""));
  assert.deepEqual(titles, ["Tus herramientas en tu escritorio.", "Dos maneras de avanzar con ContaIA."]);
  assert.doesNotMatch(match[1], /<video|<img/, "el titular no debe ser imagen ni vídeo");
  assert.doesNotMatch(main, /hero-title-neon[\s\S]{0,400}<video/, "el efecto del título no usa vídeo");
});

// --- Marco neón animado cian → violeta ---

test("Bloque 12: el titular lleva el marco neón animado cian → violeta", () => {
  assert.match(main, /class="hero-title-neon" data-testid="hero-title-neon"/, "falta el marco del título");
  assert.match(styles, /\.hero-title-neon::before/, "falta el borde neón del marco");
  assert.match(
    styles,
    /conic-gradient\(from var\(--neon-angle\), var\(--landing-neon-cyan\), var\(--landing-neon-violet\)/,
    "el borde debe ser un gradiente cónico cian → violeta",
  );
  assert.match(styles, /--landing-neon-cyan: #22d3ee/, "el cian neón debe ser #22d3ee");
  assert.match(styles, /--landing-neon-violet: #a78bfa/, "el violeta neón debe ser #a78bfa");
  assert.match(styles, /@property --neon-angle/, "falta @property para rotar el ángulo");
  assert.match(styles, /@keyframes hero-neon-rotate/, "falta la animación de rotación del borde");
  assert.match(styles, /animation: hero-neon-rotate 6s linear infinite/, "el borde debe recorrer en bucle");
  // El marco es solo borde: el centro deja ver el fondo oscuro del hero.
  assert.match(styles, /mask-composite: exclude/, "el centro del marco debe quedar transparente");
});

// --- Barrido luminoso sobre las palabras clave ---

test("Bloque 12: las palabras clave tienen barrido neón en ciclo", () => {
  assert.match(main, /<span class="hero-title-word">Dos maneras<\/span>/, "falta resaltar «Dos maneras»");
  assert.match(main, /<span class="hero-title-word hero-title-word--late">ContaIA<\/span>/, "falta resaltar «ContaIA»");
  assert.match(styles, /\.hero-title-word \{[^}]*background-clip: text/, "el barrido debe recortar el gradiente al texto");
  assert.match(styles, /@keyframes hero-neon-sweep/, "falta la animación de barrido");
  assert.match(styles, /animation: hero-neon-sweep 5s ease-in-out infinite/, "el barrido debe ir en ciclo");
  assert.match(styles, /\.hero-title-word--late \{[^}]*animation-delay: 2\.5s/, "las palabras deben barrerse en turnos");
});

// --- Control de pausa ---

test("Bloque 12: hay control para pausar la animación del título", () => {
  assert.match(main, /data-action="hero-title-neon-toggle"/, "falta el botón de pausa");
  assert.match(main, /aria-pressed="false" aria-label="Pausar la animación neón del título"/, "el botón debe anunciar su estado");
  assert.match(main, /classList\.toggle\("is-paused"\)/, "el control debe alternar la pausa");
  assert.match(
    styles,
    /\.hero-title-neon\.is-paused::before[^}]*animation-play-state: paused/,
    "en pausa el borde debe congelarse",
  );
  assert.match(
    styles,
    /\.hero-title-neon\.is-paused \.hero-title-word \{[^}]*animation-play-state: paused/,
    "en pausa el barrido debe congelarse",
  );
});

// --- Movimiento reducido ---

test("Bloque 12: con movimiento reducido el titular queda estático con borde tenue", () => {
  const lastReduced = styles.slice(styles.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(lastReduced, /\.hero-title-neon/, "falta el bloque de movimiento reducido para el título");
  assert.match(
    lastReduced,
    /\.hero-title-neon::before, \.hero-title-neon::after \{ animation: none !important; \}/,
    "el borde no debe animarse",
  );
  assert.match(lastReduced, /\.hero-title-neon::before \{ opacity: \.55; \}/, "el borde fijo debe ser tenue");
  assert.match(
    lastReduced,
    /\.hero-title-neon \.hero-title-word \{ animation: none !important; background: none; color: inherit; \}/,
    "las palabras quedan en color plano, sin barrido",
  );
});
