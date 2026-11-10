// ContaIA · Bloque 14: difuminado al hacer scroll, pasos centrados e
// iconos de herramientas más grandes en la landing (y en el panel).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { initPublicReveal } from "../src/landing/reveal.js";
import { toolAnimatedIconHTML, CFDI_ICON_VIDEO_URL } from "../src/landing/tool-icons.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const styles = readFileSync(`${root}/src/styles.css`, "utf8");
const toolsCss = readFileSync(`${root}/src/tools/tools.css`, "utf8");
const main = readFileSync(`${root}/src/main.js`, "utf8");
const reveal = readFileSync(`${root}/src/landing/reveal.js`, "utf8");

// --- 1. Difuminado al hacer scroll ---

test("Bloque 14: el reveal difumina (opacidad + blur) al aparecer", () => {
  // Estado oculto: transparente, desplazado y desenfocado; la
  // transición disipa el blur junto con la opacidad. Bloque 15: la
  // transición de transform lleva un salto suave (overshoot leve).
  assert.match(styles, /\.js-reveal \.public-landing--dark \[data-reveal\] \{[^}]*opacity: 0;[^}]*transform: translateY\(24px\) scale\(\.985\);[^}]*filter: blur\(10px\);[^}]*transition:[^;]*transform \.8s cubic-bezier\(\.34, 1\.56, \.64, 1\)[^;]*filter \.8s ease;[^}]*\}/);
  // Estado visible: nítido.
  assert.match(styles, /\.js-reveal \.public-landing--dark \[data-reveal\]\.is-visible \{[^}]*opacity: 1;[^}]*transform: none;[^}]*filter: blur\(0\);[^}]*\}/);
  // Sin JavaScript nada queda oculto: la regla solo vive bajo .js-reveal.
  assert.doesNotMatch(styles, /(?<!\.js-reveal )\.public-landing--dark \[data-reveal\] \{[^}]*opacity: 0/);
});

test("Bloque 14: con movimiento reducido el difuminado se apaga y todo es visible", () => {
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.js-reveal \.public-landing--dark \[data-reveal\] \{ opacity: 1; transform: none; filter: none; transition: none; \}/);
});

function fakeElement(delay) {
  const classes = new Set();
  return {
    dataset: delay === undefined ? {} : { revealDelay: delay },
    style: {},
    classList: { add: (name) => classes.add(name), has: (name) => classes.has(name) },
    _classes: classes,
  };
}

function fakeRoot(elements) {
  return {
    documentElement: { classList: { add: () => {} } },
    querySelectorAll: (selector) => (selector.includes("[data-reveal]") ? elements : []),
  };
}

test("Bloque 14: data-reveal-delay escalona la aparición y se recorta a 0–400 ms", () => {
  const plain = fakeElement();
  const delayed = fakeElement("200");
  const clamped = fakeElement("900");
  const invalid = fakeElement("nope");
  initPublicReveal(fakeRoot([plain, delayed, clamped, invalid]), {
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: class { constructor() {} observe() {} unobserve() {} },
  });
  assert.equal(plain.style.transitionDelay, undefined);
  assert.equal(delayed.style.transitionDelay, "200ms");
  assert.equal(clamped.style.transitionDelay, "400ms");
  assert.equal(invalid.style.transitionDelay, undefined);
  assert.match(reveal, /revealDelay/);
});

test("Bloque 14: la ficha y las acciones de cada paso se difuminan por separado al hacer scroll", () => {
  // Bloque 15: la cabecera del paso ya no es un solo reveal — cada
  // elemento (icono, epígrafe, título, insignias, descripción y
  // detalle) lleva su propio reveal escalonado; la ficha y las
  // acciones, también, para que texto y opciones no aparezcan todos
  // a la vez.
  assert.match(main, /<span class="public-flow-icon" aria-hidden="true" data-reveal>/);
  assert.match(main, /<p class="public-flow-eyebrow" data-reveal data-reveal-delay="60">/);
  assert.match(main, /<h3 id="public-flow-title-.*?" data-reveal data-reveal-delay="120">/);
  assert.match(main, /<p class="public-flow-copy" data-reveal data-reveal-delay="200">/);
  assert.match(main, /<small class="public-flow-detail" data-reveal data-reveal-delay="240">/);
  assert.match(main, /<div data-reveal data-reveal-delay="120">\$\{renderToolTechSheet\(tool\)\}<\/div>/);
  assert.match(main, /<div class="public-flow-actions" data-reveal data-reveal-delay="200">/);
  // La cadena "Siguiente herramienta" y la ficha del catálogo siguen intactas.
  assert.match(main, /Siguiente herramienta: /);
  assert.match(main, /renderToolTechSheet\(tool\)/);
  assert.match(main, /nextToolInFlow\(tool\.id\)/);
});

// --- 2. Pasos centrados ---

test("Bloque 14: las secciones del flujo quedan centradas", () => {
  assert.match(styles, /\.public-landing--dark \.public-flow-section \{[^}]*text-align: center;/);
  assert.match(styles, /\.public-landing--dark \.public-flow-step-head \{[^}]*max-width: 720px; margin: 0 auto; text-align: center;/);
  assert.match(styles, /\.public-landing--dark \.public-flow-icon \{[^}]*margin: 0 auto 24px;/);
  assert.match(styles, /\.public-landing--dark \.public-flow-section \.public-flow-copy \{[^}]*margin: 12px auto 0;[^}]*text-align: center;/);
  assert.match(styles, /\.public-landing--dark \.public-flow-actions \{[^}]*justify-content: center;/);
  // La ficha técnica se centra como bloque pero mantiene el texto a la
  // izquierda (es una tabla de datos).
  assert.match(styles, /\.public-landing--dark \.public-flow-section \.tools-card-tech \{[^}]*max-width: 720px; margin-left: auto; margin-right: auto; text-align: left;/);
});

// --- 3. Iconos de herramientas más grandes ---

test("Bloque 14: el logo de cada herramienta es más grande en la landing", () => {
  // Recuadro del icono: de 72 px a 120 px; el SVG, de 40 px a 84 px.
  assert.match(styles, /\.public-landing--dark \.public-flow-icon \{[^}]*width: 120px; height: 120px;/);
  assert.match(styles, /\.public-landing--dark \.public-flow-icon \.tool-anim-icon \{ width: 84px; height: 84px; \}/);
  // En móvil baja a 96 px / 64 px para no desbordar ni empujar el texto.
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*?\.public-landing--dark \.public-flow-icon \{ width: 96px; height: 96px;/);
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*?\.public-landing--dark \.public-flow-icon \.tool-anim-icon \{ width: 64px; height: 64px; \}/);
});

test("Bloque 14: el logo de cada herramienta es más grande en el panel in-app", () => {
  // Recuadro de la tarjeta: de 39/40 px a 64 px; el icono, de 22 px a 36 px.
  assert.match(toolsCss, /\.tools-card-icon \{ width: 64px; height: 64px;/);
  assert.match(toolsCss, /\.app-shell--fiscal \.tools-card-icon \{ width: 64px; height: 64px;/);
  assert.match(toolsCss, /\.tools-card\[data-tool-card="cfdi"\] \.tools-ui-icon \{ width: 36px; height: 36px; \}/);
  // En móvil el panel baja a 48 px / 28 px.
  assert.match(toolsCss, /@media \(max-width: 760px\) \{[\s\S]*?\.tools-card-icon, \.app-shell--fiscal \.tools-card-icon \{ width: 48px; height: 48px; \}/);
});

test("Bloque 14: el vídeo de CFDI sigue en bucle, sin controles, y llena el recuadro grande", () => {
  const html = toolAnimatedIconHTML("cfdi");
  assert.match(html, /autoplay muted loop playsinline/);
  assert.doesNotMatch(html, /controls/);
  assert.match(html, new RegExp(CFDI_ICON_VIDEO_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // El vídeo y el póster llenan el 100% del recuadro, sea cual sea su tamaño.
  assert.match(styles, /\.tool-anim-video-el, \.tool-anim-video-poster \{[^}]*width: 100%; height: 100%; object-fit: cover;/);
  // El resto de iconos siguen siendo SVG animados.
  assert.match(toolAnimatedIconHTML("accounting"), /tool-anim-balance/);
  assert.match(toolAnimatedIconHTML("diot"), /tool-anim-fill/);
});
