import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/app/platform-theme.css", import.meta.url), "utf8");
const toolsCss = readFileSync(new URL("../src/tools/tools.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const reveal = readFileSync(new URL("../src/landing/reveal.js", import.meta.url), "utf8");

// Animaciones de scroll, botones y tarjetas (reporte de Aurea, 2026-11-22):
// el reveal solo tenía regla para la landing oscura, las tres reglas de
// movimiento reducido del tema apagaban botones y tarjetas, y el avatar
// de Nora había perdido su flotación en reposo.

test("el reveal de scroll vale en todas las secciones, no solo en la landing oscura", () => {
  // initPublicReveal observa todos los [data-reveal] (también la ficha
  // técnica de Herramientas), pero el CSS solo cubría la landing oscura.
  assert.match(reveal, /querySelectorAll\("\[data-reveal\]/);
  assert.match(styles, /\.js-reveal \.public-landing--dark \[data-reveal\] \{[^}]*opacity: 0/, "la landing oscura conserva su reveal");
  assert.match(styles, /\.js-reveal \[data-reveal\] \{[^}]*opacity: 0/, "el reveal general existe");
  assert.match(styles, /\.js-reveal \[data-reveal\]\.is-visible \{[^}]*opacity: 1/, "el reveal general se asienta");
  const reduced = styles.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g) ?? [];
  const revealReduced = reduced.find((block) => block.includes(".js-reveal [data-reveal]"));
  assert.ok(revealReduced, "con movimiento reducido el reveal general queda visible");
  assert.match(revealReduced, /\.js-reveal \[data-reveal\] \{[^}]*opacity: 1; transform: none; filter: none; transition: none;/);
});

test("con movimiento reducido los botones y las tarjetas conservan su respuesta", () => {
  const blocks = theme.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g) ?? [];
  assert.equal(blocks.length, 3, "el tema tiene tres reglas de movimiento reducido");
  for (const block of blocks) {
    assert.match(block, /:not\(button\)/, "los botones quedan fuera del apagado");
    assert.match(block, /:not\(a\)/, "los enlaces quedan fuera del apagado");
    assert.match(block, /:not\(input\)/, "los controles quedan fuera del apagado");
    assert.match(block, /:not\(\.tools-card\)/, "las tarjetas quedan fuera del apagado");
    assert.doesNotMatch(block, /\*,\n/, "no queda un apagado genérico `*` sin excepciones");
    assert.match(block, /animation: none !important; transition: none !important;/, "el resto del shell sigue sin movimiento");
  }
  // Las tarjetas y sus acciones conservan la transición de hover.
  assert.match(toolsCss, /\.tools-card \{[^}]*transition: border-color \.18s ease, transform \.18s ease, box-shadow \.18s ease;/);
  assert.match(theme, /\.tools-card-action:hover/);
});

test("el avatar de Nora vuelve a flotar en reposo y se apaga con movimiento reducido", () => {
  assert.match(styles, /@keyframes nora-float \{[\s\S]*?translateY\(-3px\)/, "existe nora-float");
  assert.match(styles, /\.tutor-avatar-idle img \{[^}]*animation: nora-float 6s ease-in-out infinite;/, "el avatar en reposo flota");
  const reduced = styles.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g) ?? [];
  const tutorReduced = reduced.find((block) => block.includes(".tutor-avatar img"));
  assert.ok(tutorReduced, "existe el bloque de movimiento reducido del panel");
  assert.match(tutorReduced, /\.tutor-avatar img \{[^}]*animation: none !important;/, "con movimiento reducido no flota");
});

test("el arreglo de scroll del PR #20 sigue intacto: Abrir clase baja al aula", () => {
  const marker = main.indexOf("Bloque 43: lo mismo vale para data-class-module");
  assert.ok(marker >= 0, "falta la réplica del shell para data-class-module (Bloque 43)");
  const end = main.indexOf('const section = event.target.closest("[data-section]");', marker);
  const slice = main.slice(marker, end);
  assert.match(slice, /document\.querySelector\("#classroom-stage"\)\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/);
  assert.doesNotMatch(slice, /window\.scrollTo\(\{ top: 0/);
});
