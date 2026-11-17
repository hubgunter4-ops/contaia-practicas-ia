// ContaIA · Bloque 15: cada ficha técnica, descripción y tarjeta de
// la landing tiene su propia animación ante scroll, con difuminado
// (opacidad + blur) y salto suave (overshoot leve al asentarse).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToolTechSheet } from "../src/tools/panel.js";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const styles = readFileSync(`${root}/src/styles.css`, "utf8");
const main = readFileSync(`${root}/src/main.js`, "utf8");
const panel = readFileSync(`${root}/src/tools/panel.js`, "utf8");

// --- 1. Salto suave (bounce) + difuminado en el CSS ---

test("Bloque 15: el reveal salta suave al asentarse además de difuminarse", () => {
  // La transición de transform usa una curva con overshoot leve
  // (y2 > 1): el elemento pasa un poco de su posición final y se
  // asienta. Opacidad y blur siguen con ease normal.
  assert.match(
    styles,
    /\.js-reveal \.public-landing--dark \[data-reveal\] \{[^}]*transition: opacity \.8s ease, transform \.8s cubic-bezier\(\.34, 1\.56, \.64, 1\), filter \.8s ease;[^}]*\}/,
    "la transición de transform debe llevar overshoot leve (1.56)",
  );
  // El overshoot es sutil: no es un rebote exagerado (y2 cercano a 1.5).
  const curve = styles.match(/transform \.8s cubic-bezier\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/);
  assert.ok(curve, "debe existir la curva del reveal");
  assert.ok(Number(curve[2]) > 1 && Number(curve[2]) < 2, "el overshoot debe ser leve (1 < y2 < 2)");
  // Estado oculto: difuminado (opacidad + blur + desplazamiento).
  assert.match(styles, /\.js-reveal \.public-landing--dark \[data-reveal\] \{[^}]*opacity: 0;[^}]*filter: blur\(10px\);[^}]*\}/);
  // Estado visible: nítido y sin desplazamiento.
  assert.match(styles, /\.js-reveal \.public-landing--dark \[data-reveal\]\.is-visible \{[^}]*opacity: 1;[^}]*transform: none;[^}]*filter: blur\(0\);[^}]*\}/);
});

test("Bloque 15: con movimiento reducido no hay salto ni difuminado", () => {
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.js-reveal \.public-landing--dark \[data-reveal\] \{ opacity: 1; transform: none; filter: none; transition: none; \}/);
  // Sin JavaScript nada queda oculto: la regla solo vive bajo .js-reveal.
  assert.doesNotMatch(styles, /(?<!\.js-reveal )\.public-landing--dark \[data-reveal\] \{[^}]*opacity: 0/);
});

// --- 2. Cada ficha técnica tiene su propio reveal por fila ---

test("Bloque 15: cada fila de la ficha técnica se anima por separado", () => {
  // Título + 5 filas, cada una con su propio data-reveal escalonado.
  assert.match(panel, /<p class="tools-card-tech-title" data-reveal>Ficha técnica<\/p>/);
  assert.match(panel, /<div data-reveal data-reveal-delay="60"><dt>Fundamento<\/dt>/);
  assert.match(panel, /<div data-reveal data-reveal-delay="120"><dt>Qué necesitas<\/dt>/);
  assert.match(panel, /<div data-reveal data-reveal-delay="180"><dt>Pasos<\/dt>/);
  assert.match(panel, /<div data-reveal data-reveal-delay="240"><dt>Qué verifica<\/dt>/);
  assert.match(panel, /<div data-reveal data-reveal-delay="300"><dt>Qué NO hace<\/dt>/);
  // Los retardos quedan dentro del rango que reveal.js recorta (0–400 ms).
  const delays = [...panel.matchAll(/data-reveal-delay="(\d+)"/g)].map((m) => Number(m[1]));
  assert.ok(delays.every((d) => d >= 0 && d <= 400), "los retardos deben estar entre 0 y 400 ms");
  // La ficha real (no solo el fuente) trae los 6 reveals y su contenido intacto.
  const sheet = renderToolTechSheet(TOOL_DEFINITIONS[0]);
  // data-reveal-delay también contiene "data-reveal": contar solo el
  // atributo en sí (seguido de espacio o de cierre de etiqueta).
  assert.equal((sheet.match(/data-reveal(?=[\s>])/g) || []).length, 6, "título + 5 filas con reveal");
  assert.ok(sheet.includes("CFF Arts. 29 y 29-A"), "el fundamento sigue intacto");
  // Bloque 47: el CFDI sí valida el estado ante el SAT; lo que NO hace
  // es validar los importes ni emitir dictámenes.
  assert.ok(sheet.includes("No emite dictámenes"), "el 'Qué NO hace' sigue intacto");
  assert.ok(sheet.includes("confirma el estado del folio"), "el matiz honesto de la validación sigue intacto");
});

// --- 3. Cada descripción y tarjeta de la landing tiene su reveal ---

test("Bloque 15: cada paso del flujo anima icono, título, descripción y detalle por separado", () => {
  assert.match(main, /<span class="public-flow-icon" aria-hidden="true" data-reveal>/);
  assert.match(main, /<p class="public-flow-eyebrow" data-reveal data-reveal-delay="60">/);
  assert.match(main, /<h3 id="public-flow-title-.*?" data-reveal data-reveal-delay="120">/);
  assert.match(main, /<p data-reveal data-reveal-delay="160"><span class="tools-card-step">Paso /);
  assert.match(main, /<p class="public-flow-copy" data-reveal data-reveal-delay="200">/);
  assert.match(main, /<small class="public-flow-detail" data-reveal data-reveal-delay="240">/);
  // Cabecera del flujo: epígrafe, título y descripción, cada uno con su reveal.
  assert.match(main, /<p class="public-lead-eyebrow" data-reveal>RECORRIDO RECOMENDADO<\/p>/);
  assert.match(main, /<h2 id="public-flow-title" data-reveal data-reveal-delay="80">Siete pasos, nueve herramientas<\/h2>/);
  assert.match(main, /<p class="public-flow-copy" data-reveal data-reveal-delay="160">Nueve herramientas en siete pasos/);
  // La cadena "Siguiente herramienta" y la ficha del catálogo siguen intactas.
  assert.match(main, /Siguiente herramienta: /);
  assert.match(main, /renderToolTechSheet\(tool\)/);
  assert.match(main, /nextToolInFlow\(tool\.id\)/);
});

test("Bloque 15: hero, registro, productos y demo animan cada parte por separado", () => {
  // Hero: kicker, título, descripción, acciones y arte de Nora.
  assert.match(main, /<p class="public-kicker" data-reveal>/);
  assert.match(main, /<div class="hero-title-neon" data-testid="hero-title-neon" data-reveal data-reveal-delay="80">/);
  assert.match(main, /<p class="public-lede" data-reveal data-reveal-delay="160">/);
  assert.match(main, /<div class="public-hero-actions" data-reveal data-reveal-delay="240">/);
  assert.match(main, /<div class="public-hero-art" data-reveal data-reveal-delay="200">/);
  // Registro: copia y formulario por separado.
  assert.match(main, /<div class="public-signup-copy" data-reveal>/);
  assert.match(main, /<div data-reveal data-reveal-delay="120">\$\{renderInterestForm\(\{ desktop \}\)\}<\/div>/);
  // Productos: cada tarjeta por separado, escalonadas.
  assert.match(main, /<article id="herramientas" class="public-card public-card-cfdi public-product-card" data-reveal>/);
  assert.match(main, /<article id="aprende" class="public-card public-card-course public-product-card" data-reveal data-reveal-delay="120">/);
  // Demo: epígrafe, título, descripción, botón, resultado y video
  // (Bloque 35: sin enlace de uso real desde la portada).
  assert.match(main, /<p class="public-lead-eyebrow" data-reveal>PRUÉBALO SIN REGISTRO<\/p>/);
  assert.match(main, /<h2 id="public-demo-title" data-reveal data-reveal-delay="80">El analizador, en vivo<\/h2>/);
  assert.match(main, /<p class="public-demo-copy" data-reveal data-reveal-delay="160">/);
  assert.match(main, /<button class="public-primary-cta" type="button" data-action="cfdi-demo-run" data-reveal data-reveal-delay="240">/);
  assert.match(main, /<div data-cfdi-demo-result aria-live="polite" data-reveal data-reveal-delay="280">/);
  assert.match(main, /\$\{cfdiDemoVideoHTML\(\)\}/);
  assert.doesNotMatch(main, /Abrir el analizador con tus archivos/);
});

test("Bloque 15: confianza, avisos, recordatorio y cada pregunta frecuente se animan por separado", () => {
  // Confianza: epígrafe, título, contador y cada columna.
  assert.match(main, /<p class="public-lead-eyebrow" data-reveal>CONFIANZA FISCAL<\/p>/);
  assert.match(main, /<h2 id="public-trust-title" data-reveal data-reveal-delay="80">Lo que hace, y lo que no hace<\/h2>/);
  assert.match(main, /<p class="public-trust-count" data-reveal data-reveal-delay="160">/);
  assert.match(main, /<div data-reveal data-reveal-delay="200"><h3>Qué hace ContaIA<\/h3>/);
  assert.match(main, /<div data-reveal data-reveal-delay="280"><h3>Qué NO hace<\/h3>/);
  // Apartados de texto: soporte, privacidad y aviso.
  assert.match(main, /<p class="public-product-support" id="nora" data-reveal>/);
  assert.match(main, /<p class="public-privacy-note" data-reveal>/);
  assert.match(main, /<aside class="public-disclaimer" role="note" aria-label="Aviso importante" data-reveal>/);
  // Recordatorio: texto y botón por separado.
  assert.match(main, /<p data-reveal><b>¿Ya sabes por dónde empezar\?<\/b>/);
  assert.match(main, /<a class="public-primary-cta" href="#crear-cuenta" data-reveal data-reveal-delay="120">/);
  // FAQ: cabecera y cada una de las 5 preguntas, escalonadas.
  assert.match(main, /<div class="public-faq-heading" data-reveal>/);
  const faqItems = [...main.matchAll(/<details class="public-faq-item" data-reveal( data-reveal-delay="(\d+)")?>/g)];
  assert.equal(faqItems.length, 5, "las 5 preguntas frecuentes llevan su propio reveal");
  const faqDelays = faqItems.map((m) => (m[2] === undefined ? 0 : Number(m[2])));
  assert.deepEqual(faqDelays, [0, 80, 160, 240, 320], "las preguntas se escalonan de 80 en 80 ms");
  // Pie de página: SIN reveal. Es el último elemento de la página y el
  // observer usa rootMargin inferior de -8%: al llegar al final del
  // scroll el pie queda entero bajo la zona de intersección y nunca se
  // revelaría (en vivo quedó invisible tras el Bloque 15). El pie es
  // cromo de navegación y siempre debe verse.
  assert.match(main, /<footer class="public-footer">/);
  assert.doesNotMatch(main, /<footer class="public-footer" data-reveal>/);
});
