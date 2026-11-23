// Etapa 1 (D-02, D-06, F-01, N-02, N-03): pruebas de regresión.
//
// Patrón: `node:test` + `node:assert/strict`; las fuentes se leen como
// texto (como tests/block-herramientas-legibilidad.test.js) y los módulos
// puros se importan (como tests/progress-sync.test.js). Cada prueba debe
// fallar en main sin el arreglo y pasar con él.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeProgress } from "../src/progress.js";
import { skeletonList, skeletonModuleList, skeletonProgress, skeletonWrap } from "../src/skeleton.js";
import { FUNNEL_EVENTS, funnelFlagKey, recordFunnelEvent } from "../src/usage/funnel.js";
import { normalizeUsageEvent } from "../src/usage/usage.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf-8");

const mainJs = read("src/main.js");
const classroomJs = read("src/classroom.js");
const authClientJs = read("src/auth/client.js");
const panelJs = read("src/tools/panel.js");
const stylesCss = read("src/styles.css");
const authCss = read("src/auth/auth.css");
const skeletonJs = read("src/skeleton.js");
const funnelJs = read("src/usage/funnel.js");
const progressJs = read("src/progress.js");

// ---------------------------------------------------------------- D-02

test("D-02: el skeleton solo muestra la nota de espera larga con slowNote", () => {
  assert.match(skeletonWrap("<p>x</p>", { slowNote: true }), /skeleton-slow-note/);
  assert.match(skeletonWrap("<p>x</p>", { slowNote: true }), /Preparando tu espacio…/);
  assert.doesNotMatch(skeletonWrap("<p>x</p>"), /skeleton-slow-note/);
  assert.doesNotMatch(skeletonWrap("<p>x</p>", { slowNote: false }), /skeleton-slow-note/);
});

test("D-02: los helpers de skeleton propagan slowNote", () => {
  assert.match(skeletonList(2, { slowNote: true }), /skeleton-slow-note/);
  assert.match(skeletonModuleList(2, { slowNote: true }), /skeleton-slow-note/);
  assert.match(skeletonProgress({ slowNote: true }), /skeleton-slow-note/);
  assert.doesNotMatch(skeletonProgress(), /skeleton-slow-note/);
});

test("D-02: la nota lenta aparece a los 5 s y es visible con movimiento reducido", () => {
  assert.match(stylesCss, /\.skeleton-slow-note\s*\{[^}]*animation:[^;]*5s/);
  assert.match(stylesCss, /@media \(prefers-reduced-motion: reduce\) \{ \.skeleton-slow-note \{ opacity: 1; animation: none; \} \}/);
});

test("D-02: el aula muestra siluetas con nota lenta mientras se sincroniza el avance", () => {
  assert.match(mainJs, /if \(state\.progressLoading\) \{\s*return `<main id="contenido" class="content classroom-content"[^`]*skeletonProgress\(\{ slowNote: true \}\)/);
  assert.match(mainJs, /skeletonModuleList\(5, \{ slowNote: true \}\)/);
});

test("D-02: el panel de herramientas usa skeleton (no solo spinner) al cargar el perfil", () => {
  assert.match(panelJs, /skeletonWrap\(/);
  assert.match(panelJs, /slowNote: true/);
  assert.match(panelJs, /workspace\.loading && !workspace\.loaded/);
});

test("D-02: las puertas de acceso y registro muestran la nota lenta al conectar", () => {
  assert.match(authClientJs, /connecting \? `<p class="skeleton-slow-note" role="status">Preparando tu espacio…<\/p>` : ""/);
});

// ---------------------------------------------------------------- D-06

// WCAG: luminancia relativa y ratio de contraste (misma fórmula que la
// auditoría manual con /tmp/contrast.mjs).
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(fg, bg) {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

test("D-06: los pares corregidos cumplen WCAG AA (4.5:1 en texto normal)", () => {
  for (const [fg, bg] of [
    ["#6a5d4c", "#F5F4EC"], // tinta principal de apoyo sobre marfil
    ["#6a5d4c", "#FFFFFF"], // misma tinta sobre blanco
    ["#6a5d4c", "#f8f2e8"], // sobre el fondo claro del aula
    ["#0F6B58", "#FFFFFF"], // jade oscuro como texto sobre blanco
    ["#0F6B58", "#F5F4EC"], // jade oscuro sobre marfil
    ["#0F6B58", "#eef7f2"], // jade oscuro sobre verde pálido
    ["#5d7278", "#FFFFFF"], // gris azulado de auth sobre blanco
    ["#5f564a", "#FFFFFF"], // gris cálido sobre blanco
  ]) {
    assert.ok(contrast(fg, bg) >= 4.5, `${fg} sobre ${bg}: ${contrast(fg, bg).toFixed(2)}:1`);
  }
});

test("D-06: los grises claros corregidos ya no aparecen como color de texto", () => {
  for (const old of ["#8b8378", "#928778", "#867965", "#786f64", "#8b8172", "#737986", "#8d7656", "#a4947b", "#85745e"]) {
    assert.doesNotMatch(stylesCss, new RegExp(`(?<!border-)color: ${old}`, "i"), `sigue ${old} como color de texto en styles.css`);
  }
  for (const old of ["#6f8388", "#91a0a3", "#8b9b9e", "#968b7d", "#756d63"]) {
    assert.doesNotMatch(authCss, new RegExp(`color: ${old}`, "i"), `sigue ${old} en auth.css`);
  }
});

function ruleFor(css, selector) {
  const line = css.split("\n").find((row) => row.includes(selector));
  assert.ok(line, `no se encontró la regla ${selector}`);
  return line;
}

test("D-06: los textos de apoyo corregidos tienen al menos 14 px", () => {
  for (const selector of [".home-footnote", ".field-meta", ".module-status", ".feedback-checklist li", ".paper-note", ".notice-strip p", ".text-link", ".button-quiet", ".hero-footer"]) {
    assert.match(ruleFor(stylesCss, selector), /font-size: 14px/, `${selector} no está a 14px`);
  }
  for (const selector of [".auth-user", ".auth-button", ".auth-message", ".auth-recovery-link", ".auth-form-hint", ".auth-divider", ".auth-signup"]) {
    assert.match(ruleFor(authCss, selector), /font-size: (14px|\.875rem)/, `${selector} no está a 14px`);
  }
});

test("D-06: los focos de los campos de acceso y recuperación son visibles", () => {
  assert.match(authCss, /0 0 0 3px rgba\(21,94,117,\s*\.55\)/);
  assert.match(stylesCss, /0 0 0 3px rgba\(178,239,224,\s*\.6\)/);
});

// ---------------------------------------------------------------- F-01

test("F-01: normalizeProgress sincroniza las lecciones del aula y descarta ids inválidos", () => {
  const known = new Set(["modulo-01-apertura", "modulo-01-cierre", "modulo-02-sesion"]);
  const out = normalizeProgress({
    classroomLessons: ["modulo-01-apertura", "modulo-02-sesion", "otro-modulo", "MAL FORMADO", 42, "modulo-01-apertura"],
  }, new Set(), new Set(), known);
  assert.deepEqual(out.classroomLessons, ["modulo-01-apertura", "modulo-02-sesion"]);
});

test("F-01: sin campo de lecciones, el snapshot no toca el avance local (null)", () => {
  assert.equal(normalizeProgress({}).classroomLessons, null);
  assert.deepEqual(normalizeProgress({ classroomLessons: [] }).classroomLessons, []);
});

test("F-01: las notas y los textos del laboratorio no entran en el avance sincronizado", () => {
  const out = normalizeProgress({ classroomNotes: { a: "privado" }, classroomLabText: "borrador", classroomLessons: ["modulo-01-apertura"] });
  assert.ok(!("classroomNotes" in out));
  assert.ok(!("classroomLabText" in out));
  assert.ok(!("classroomLab" in out));
  assert.equal(progressJs.includes("classroomNotes"), false);
});

test("F-01: el avance se guarda en la cuenta y «Borrar avance local» pasa a «Reiniciar curso»", () => {
  assert.match(mainJs, /classroomLessons: Object\.keys\(state\.classroomDone\)/);
  assert.match(mainJs, /¿Quieres reiniciar el curso\? Se borrará tu avance en este dispositivo y en tu cuenta, y volverás a la primera clase\./);
  assert.match(mainJs, /AVANCE EN TU CUENTA/);
  assert.match(mainJs, /tu avance se guarda en tu cuenta y en este dispositivo/);
  assert.match(classroomJs, /Reiniciar curso/);
  assert.doesNotMatch(classroomJs, /Borrar avance local/);
  assert.match(classroomJs, /Tu avance se guarda en tu cuenta y en este dispositivo\./);
  assert.match(classroomJs, /ui\.cloudSync/);
  assert.match(mainJs, /cloudSync: Boolean\(currentUser\(\)\)/);
});

test("F-01: al restaurar, las lecciones de la cuenta se filtran por las lecciones conocidas", () => {
  assert.match(mainJs, /if \(restored\.classroomLessons !== null\)/);
  assert.match(mainJs, /flattenClassroomLessons\(courseModules, exercises\)/);
  assert.match(mainJs, /saveClassroomLessons\(\)/);
});

// ---------------------------------------------------------------- N-02

test("N-02: no queda botón de Google ni llamada a signInWithGoogle", () => {
  for (const source of [authClientJs, mainJs]) {
    assert.doesNotMatch(source, /signInWithGoogle/);
    assert.doesNotMatch(source, /auth-google/);
    assert.doesNotMatch(source, /Continuar con Google/);
  }
});

test("N-02: el registro enlaza la prueba del analizador sin registrarse", () => {
  assert.match(authClientJs, /Prueba el analizador con un ejemplo ficticio, sin registrarte/);
  assert.match(authClientJs, /href="\/#demo-cfdi"/);
});

test("N-02: la demo de la portada invita a crear la cuenta para analizar los propios CFDI", () => {
  assert.match(mainJs, /Crea tu cuenta para analizar tus propios CFDI y guardar tu historial/);
  assert.match(mainJs, /href="\/registro">Crea tu cuenta para analizar tus propios CFDI/);
});

// ---------------------------------------------------------------- N-03

test("N-03: los eventos del embudo son válidos para usage_events y no llevan datos personales", () => {
  const userId = "00000000-0000-4000-8000-000000000000";
  for (const { toolKey, action } of Object.values(FUNNEL_EVENTS)) {
    const normalized = normalizeUsageEvent({ userId, toolKey, action });
    assert.equal(normalized.tool_key, toolKey);
    assert.equal(normalized.action, action);
    assert.ok(!("email" in normalized) && !("rfc" in normalized), "el evento no debe llevar datos personales");
  }
});

test("N-03: cada evento del embudo se registra una sola vez por dispositivo", async () => {
  const storage = new Map();
  const fakeStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  const calls = [];
  const reporter = async (event) => { calls.push(event); return true; };
  await recordFunnelEvent({ eventKey: "signup_completed", storage: fakeStorage, reporter });
  await recordFunnelEvent({ eventKey: "signup_completed", storage: fakeStorage, reporter });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { toolKey: "auth", action: "signup_completed", quantity: 1 });
  assert.equal(fakeStorage.getItem(funnelFlagKey("signup_completed")), "1");
});

test("N-03: el registro y la primera lección llaman al embudo; el CFDI ya se medía", () => {
  assert.match(authClientJs, /recordFunnelEvent\(\{ eventKey: "signup_completed"/);
  assert.match(authClientJs, /recordFunnelEvent\(\{ eventKey: "email_confirmed"/);
  assert.match(mainJs, /recordFunnelEvent\(\{ eventKey: "lesson_started", storage: scopedStorage \}\)/);
  assert.match(read("src/cfdi/workspace.js"), /reportUsageEvent\(\{ toolKey: "cfdi", action: "analysis_saved"/);
});

test("N-03: los pasos no medibles quedan documentados, no fingidos", () => {
  assert.match(funnelJs, /Premium/);
  assert.match(funnelJs, /portada/);
  assert.match(funnelJs, /NO medible aquí/);
});
