import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const theme = readFileSync(new URL("../src/app/platform-theme.css", import.meta.url), "utf8");
const panel = readFileSync(new URL("../src/tools/panel.js", import.meta.url), "utf8");
const toolsCss = readFileSync(new URL("../src/tools/tools.css", import.meta.url), "utf8");
const cfdi = readFileSync(new URL("../src/cfdi/workspace.js", import.meta.url), "utf8");
const journal = readFileSync(new URL("../src/journal/workspace.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../src/tools/catalog.js", import.meta.url), "utf8");

// Contraste WCAG entre dos hex: 1,2:1 era el menta claro sobre blanco.
function contrast(hexA, hexB) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [lighter, darker] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test("menú Herramientas en el aula: ítems en tinta oscura sobre fondo blanco", () => {
  // El Bloque 36 corrigió la anulación en las demás cáscaras; en el aula
  // faltaba y los ítems quedaban en menta claro (#CFE3D6, ~1,2:1).
  assert.match(
    theme,
    /\.app-shell--platform:not\(\.app-shell--fiscal\):has\(\.classroom-content\) \.tools-menu-popover \.section-tab,[\s\S]{0,400}color: var\(--tools-ink\)/,
  );
  assert.match(theme, /--tools-ink:\s*#123B43/);
  assert.ok(contrast("#123B43", "#ffffff") >= 7, "la tinta sobre blanco debe superar 7:1");
  assert.ok(contrast("#CFE3D6", "#ffffff") < 1.5, "el menta claro sobre blanco no es legible");
});

test("Analizador CFDI: la barra superior es oscura desde que se entra", () => {
  // El CFDI monta su contenido por isla asíncrona; antes de que llegue
  // .tool-shell-header la barra caía en el fondo blanco de styles.css.
  // El host de la isla existe desde el primer pintado.
  assert.match(
    theme,
    /\.app-shell--fiscal:has\(\[data-cfdi-island-host\]\) \.topbar \{[^}]*background: var\(--tools-navy\)/,
  );
  assert.match(
    theme,
    /\.app-shell--fiscal:has\(\[data-cfdi-island-host\]\) \.section-tab \{[^}]*color: #CFE3D6/,
  );
});

test("CFDI: sin lenguaje técnico a la vista del usuario (D-04)", () => {
  // Lo técnico solo vive tras "Detalles técnicos y privacidad": fuera de
  // ese desplegable no debe verse ningún término de la lista.
  const details = cfdi.match(/<details class="cfdi-tech-details">[\s\S]*?<\/details>/);
  assert.ok(details, "existe el enlace de detalles técnicos y privacidad");
  assert.match(details[0], /Web Worker/);
  assert.match(details[0], /RLS/);
  assert.match(details[0], /router determinista/);
  assert.match(details[0], /planner remoto/);
  assert.match(details[0], /cfdi\.summary/);
  const visible = cfdi.replace(/<details class="cfdi-tech-details">[\s\S]*?<\/details>/, "");
  assert.doesNotMatch(visible, /router determinista/i);
  assert.doesNotMatch(visible, /planner remoto/i);
  assert.doesNotMatch(visible, /web worker/i);
  assert.doesNotMatch(visible, /RLS/);
  assert.doesNotMatch(visible, /SUPABASE/);
  assert.doesNotMatch(visible, /LOCAL-FIRST/);
  assert.doesNotMatch(visible, /ARTEFACTO TRAZABLE/);
  assert.doesNotMatch(visible, /Modo local/);
  assert.match(cfdi, /resumen numérico con conteos/);
  assert.match(cfdi, /Tus XML no salen de tu computadora/);
  assert.match(cfdi, /Solo tú puedes ver tu historial/);
  assert.match(cfdi, /Nora responde con reglas fiscales y, si hace falta, con IA/);
  assert.match(cfdi, /Detalles técnicos y privacidad/);
});

test("panel de Herramientas: sin lenguaje técnico a la vista del usuario", () => {
  assert.doesNotMatch(panel, /Local-first/);
  assert.doesNotMatch(panel, /local-first/);
  assert.doesNotMatch(panel, /planner remoto/);
  assert.doesNotMatch(panel, /políticas RLS/);
  assert.match(panel, /En tu navegador · después del análisis/);
  assert.match(panel, /solo tu cuenta puede consultarlo/);
  assert.doesNotMatch(catalog, /Router local · planner/);
  assert.match(catalog, /Análisis en tu navegador · revisión humana/);
});

test("pólizas: sin identificador interno ni empresa sin nombre a la vista", () => {
  assert.doesNotMatch(journal, /ID local opaco/);
  assert.doesNotMatch(journal, /Empresa local sin nombre/);
  assert.match(journal, /placeholder="Empresa local"/);
});

test("chat de Nora: el selector no muestra proveedores ni modos internos", () => {
  assert.doesNotMatch(main, />Modo <select/);
  assert.doesNotMatch(main, /Modo<select/);
  assert.doesNotMatch(main, /provider\.label/);
  assert.doesNotMatch(main, /local-first están listos/);
  assert.match(main, /Nora responde con reglas fiscales y, si hace falta, con IA <select/);
  assert.match(main, /En este navegador/);
});

test("carga del perfil fiscal: hay un indicador de carga visible", () => {
  assert.match(panel, /<span class="tools-spinner" aria-hidden="true"><\/span>/);
  assert.match(panel, /Cargando perfil fiscal…/);
  // D-02 (Etapa 1): la línea de estado con solo spinner pasa a skeleton de
  // la tira de perfil, con nota de espera larga si la carga sigue tras 5 s.
  assert.doesNotMatch(panel, /Conectando con tu espacio privado…/);
  assert.match(panel, /workspace\.loading && !workspace\.loaded/);
  assert.match(panel, /skeletonWrap\(/);
  assert.match(panel, /slowNote: true/);
  assert.match(toolsCss, /\.tools-spinner \{[^}]*animation: tools-spin/);
  assert.match(toolsCss, /@keyframes tools-spin/);
  assert.match(toolsCss, /prefers-reduced-motion: reduce\) \{[^}]*\.tools-spinner \{[^}]*animation: none/);
});
