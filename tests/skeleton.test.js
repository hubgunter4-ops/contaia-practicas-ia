import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  skeletonCfdiResults,
  skeletonChatBubble,
  skeletonHero,
  skeletonLanding,
  skeletonList,
  skeletonModuleList,
  skeletonProgress,
  skeletonStudyList,
  skeletonTable,
  skeletonTutorPanel,
  skeletonWrap,
} from "../src/skeleton.js";

const builders = {
  skeletonHero, skeletonLanding, skeletonList, skeletonModuleList,
  skeletonStudyList, skeletonChatBubble, skeletonTutorPanel,
  skeletonCfdiResults, skeletonTable, skeletonProgress,
};

test("cada skeleton lleva contenedor aria-busy y formas aria-hidden", () => {
  for (const [name, build] of Object.entries(builders)) {
    const html = build();
    assert.match(html, /aria-busy="true"/, `${name}: falta aria-busy`);
    assert.match(html, /data-testid="skeleton"/, `${name}: falta data-testid`);
    assert.match(html, /aria-hidden="true"/, `${name}: falta aria-hidden`);
    assert.match(html, /class="[^"]*skeleton[^"]*"/, `${name}: falta clase skeleton`);
    assert.match(html, /Cargando…/, `${name}: falta texto para lector de pantalla`);
  }
});

test("los skeletons compuestos tienen un solo contenedor aria-busy (sin anidar)", () => {
  for (const build of [skeletonLanding, skeletonTutorPanel, skeletonCfdiResults]) {
    const count = (build().match(/aria-busy="true"/g) || []).length;
    assert.equal(count, 1, `aria-busy repetido: ${count}`);
  }
});

test("landing: hero, tarjetas Aprende/Herramientas y FAQ", () => {
  const html = skeletonLanding();
  assert.match(html, /skeleton-hero/);
  assert.equal((html.match(/class="skeleton-card"/g) || []).length, 2, "dos tarjetas");
  assert.match(html, /skeleton-cta/);
});

test("listas: skeletonList(n) da n filas y skeletonStudyList(3) da 3 tarjetas", () => {
  assert.equal((skeletonList(5).match(/class="skeleton-row"/g) || []).length, 5);
  assert.equal((skeletonList(2).match(/class="skeleton-row"/g) || []).length, 2);
  assert.equal((skeletonModuleList().match(/class="skeleton-row"/g) || []).length, 5);
  assert.equal((skeletonStudyList(3).match(/class="skeleton-card"/g) || []).length, 3);
  assert.equal((skeletonStudyList(1).match(/class="skeleton-card"/g) || []).length, 1);
});

test("Nora: burbuja con avatar y líneas; panel con cabecera y burbujas", () => {
  const bubble = skeletonChatBubble();
  assert.match(bubble, /skeleton-circle/);
  assert.match(bubble, /skeleton-bubble/);
  assert.ok((bubble.match(/skeleton-line/g) || []).length >= 2, "la burbuja lleva varias líneas");
  const panel = skeletonTutorPanel();
  assert.match(panel, /skeleton-tutor/);
  assert.equal((panel.match(/class="skeleton-bubble"/g) || []).length, 2, "dos burbujas en el panel");
});

test("CFDI: resumen de tarjetas y tabla de resultados", () => {
  const html = skeletonCfdiResults();
  assert.match(html, /skeleton-summary/);
  assert.equal((html.match(/class="skeleton skeleton-block"/g) || []).length, 3, "tres tarjetas resumen");
  assert.match(html, /skeleton-table/);
  assert.equal((skeletonTable(4).match(/class="skeleton-table-row"/g) || []).length, 4);
});

test("progreso del curso: track y ruta de módulos", () => {
  const html = skeletonProgress();
  assert.match(html, /skeleton-track/);
  assert.equal((html.match(/class="skeleton-row"/g) || []).length, 4, "cuatro pasos de ruta");
});

test("los skeletons no inventan datos: sin cifras, importes ni términos fiscales", () => {
  const all = Object.values(builders).map((build) => build()).join("\n");
  // Solo el texto visible (sin etiquetas ni nombres de clase como skeleton-cfdi).
  const text = all.replace(/<[^>]*>/g, "");
  assert.doesNotMatch(text, /\$\s?\d/, "sin importes");
  assert.doesNotMatch(text, /\d+[.,]\d{2}/, "sin cifras con decimales");
  assert.doesNotMatch(text, /RESICO|IVA|CFDI|SAT/i, "sin términos fiscales");
  assert.doesNotMatch(text, /Completado|Pendiente|En curso/, "sin estados inventados");
});

test("CSS: base .skeleton con shimmer y apagado con prefers-reduced-motion", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.skeleton\s*\{[^}]*animation:\s*skeleton-shimmer/);
  assert.match(css, /@keyframes skeleton-shimmer/);
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.skeleton\s*\{[^}]*animation:\s*none/s);
  assert.ok(reduced, "prefers-reduced-motion debe apagar la animación del skeleton");
});

test("arranque: #app con aria-busy y skeleton estático en index.html", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /<div id="app" aria-busy="true">/);
  assert.match(html, /boot-skeleton" aria-hidden="true"/);
  assert.match(html, /class="skeleton skeleton-line"/);
});

test("skeletonWrap envuelve contenido arbitrario con aria-busy", () => {
  const html = skeletonWrap("<p>contenido</p>");
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /contenido/);
});
