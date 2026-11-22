import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToolsPanel } from "../src/tools/panel.js";
import { renderToolShell } from "../src/tools/tool-shell.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));

// Solo herramientas (decisión 3, 2026-11-19): el despliegue no expone el
// curso. Las secciones de aprendizaje (course/lab/study) se redirigen a
// Herramientas en cada punto de entrada y la navegación no las enlaza.
// El código del curso sigue en el bundle como código muerto (sin borrar),
// pero ninguna ruta, hash, clic ni vista guardada puede llegar a él.

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `falta ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, `falta ${endMarker} tras ${startMarker}`);
  return source.slice(start, end);
}

test("solo herramientas: el resolutor mapea las secciones de curso a Herramientas", () => {
  assert.match(main, /const COURSE_SECTIONS = new Set\(\["course", "lab", "study"\]\);/);
  assert.match(
    main,
    /function resolveToolsOnlySection\(section\) \{\s*return COURSE_SECTIONS\.has\(section\) \? "tools" : section;\s*\}/,
    "el resolutor debe devolver tools para course/lab/study y la sección tal cual en el resto",
  );
  assert.match(main, /section: "tools",/, "la sección inicial es Herramientas, no el curso");
});

test("solo herramientas: ningún punto de entrada asigna una sección de curso", () => {
  assert.doesNotMatch(main, /state\.section = "course"/, "queda una asignación al curso");
  assert.doesNotMatch(main, /state\.section = "lab"/, "queda una asignación a prácticas");
  assert.doesNotMatch(main, /state\.section = "study"/, "queda una asignación a estudio");
  assert.doesNotMatch(main, /destination === "curso" \? "course"/, "el destino curso aún resuelve al curso");
  assert.match(
    main,
    /toolByDescriptionSlug\(destination\)\?\.section \?\? "tools"/,
    "el destino público (incluido curso) cae en Herramientas",
  );
  assert.match(
    main,
    /state\.publicDestinationApplied === "curso" \? "tools"/,
    "al cambiar de usuario el destino curso se conserva como Herramientas",
  );
});

test("solo herramientas: la vista guardada, el hash y el cierre del asistente redirigen", () => {
  const restoreAt = main.indexOf("function restoreViewState(");
  assert.ok(restoreAt >= 0, "falta restoreViewState");
  assert.match(
    main.slice(restoreAt, restoreAt + 600),
    /state\.section = resolveToolsOnlySection\(saved\.section\);/,
    "una vista guardada de curso debe volver a Herramientas",
  );
  const urlAt = main.indexOf("function restoreViewFromUrl()");
  assert.ok(urlAt >= 0, "falta restoreViewFromUrl");
  assert.match(
    main.slice(urlAt, urlAt + 600),
    /state\.section = resolveToolsOnlySection\(section\);/,
    "un hash de curso al arrancar debe resolver a Herramientas",
  );
  const syncAt = main.indexOf("function syncViewFromUrl()");
  assert.ok(syncAt >= 0, "falta syncViewFromUrl");
  const syncSlice = main.slice(syncAt, syncAt + 1200);
  assert.match(syncSlice, /const resolved = resolveToolsOnlySection\(section\);/);
  assert.match(
    syncSlice,
    /window\.history\.replaceState\(null, "", "\/#herramientas"\);/,
    "un hash de curso debe normalizarse a #herramientas",
  );
  assert.match(
    main,
    /const target = resolveToolsOnlySection\(state\.openAssistant\.returnSection/,
    "cerrar el asistente no debe volver a una sección de curso guardada",
  );
});

test("solo herramientas: renderView es el punto de control único", () => {
  assert.match(
    main,
    /state\.section = resolveToolsOnlySection\(state\.section\);/,
    "renderView debe normalizar la sección antes de pintar",
  );
  const viewAt = main.indexOf("function renderView()");
  assert.ok(viewAt >= 0, "falta renderView");
  assert.ok(
    main.indexOf("state.section = resolveToolsOnlySection(state.section);", viewAt) < main.indexOf("const exercise = state.section", viewAt),
    "la normalización debe ocurrir antes de elegir el contenido",
  );
});

test("solo herramientas: los hashes antiguos de curso siguen existiendo y resuelven a Herramientas", () => {
  for (const hash of ["clases", "practicas", "estudio"]) {
    assert.match(main, new RegExp(`\\["course", "${hash}"\\]|\\["lab", "${hash}"\\]|\\["study", "${hash}"\\]`), `VIEW_HASHES debe conservar #${hash} para no romper enlaces antiguos`);
  }
  assert.match(main, /\["tools", "herramientas"\]/, "VIEW_HASHES conserva #herramientas");
});

test("solo herramientas: la barra no enlaza a Aprende, Clases, prácticas ni estudio", () => {
  const topbar = sliceBetween(main, "function topbar() {", "function renderHomeLearningDashboard()");
  assert.doesNotMatch(topbar, /Aprende/, "la barra aún menciona Aprende");
  assert.doesNotMatch(topbar, /Clases/, "la barra aún ofrece Clases");
  assert.doesNotMatch(topbar, /Laboratorio práctico/, "el menú aún ofrece el laboratorio");
  assert.doesNotMatch(topbar, /Base de estudio/, "el menú aún ofrece la Base de estudio");
  assert.doesNotMatch(topbar, /PRÁCTICA Y ESTUDIO/, "el menú aún agrupa práctica y estudio");
  assert.doesNotMatch(topbar, /data-section="course"/);
  assert.doesNotMatch(topbar, /data-section="lab"/);
  assert.doesNotMatch(topbar, /data-section="study"/);
  assert.doesNotMatch(topbar, /aria-controls="section-classes"/, "ya no hay desplegable de Clases");
  for (const label of ["ContaIA Herramientas", "Analizador CFDI", "Pregunta a Nora", "Conciliación bancaria", "Pólizas sugeridas", "Libro diario", "DIOT asistida", "Papeles de trabajo IA", "Monitor fiscal", "Descargas"]) {
    assert.ok(topbar.includes(label), `el menú debe seguir ofreciendo ${label}`);
  }
  assert.match(topbar, /aria-controls="section-tools"/, "el desplegable de Herramientas sigue existiendo");
});

test("solo herramientas: la navegación móvil no ofrece Aprende ni Estudio", () => {
  const mobile = sliceBetween(main, "function mobileNavigation() {", "function topbar() {");
  assert.doesNotMatch(mobile, /Aprende/);
  assert.doesNotMatch(mobile, /Estudio/);
  assert.doesNotMatch(mobile, /data-section="course"/);
  assert.doesNotMatch(mobile, /data-section="study"/);
  assert.doesNotMatch(mobile, /data-nav="home"/, "Inicio es redundante con Herramientas en móvil");
  assert.match(mobile, /data-section="tools"/);
  assert.match(mobile, /data-section="advisor"/);
});

test("solo herramientas: los clics a secciones de curso caen en Herramientas", () => {
  const shellAt = main.indexOf('app.addEventListener("click"');
  assert.ok(shellAt >= 0, "falta el manejador de clics del shell");
  const shell = main.slice(shellAt);
  assert.match(
    shell,
    /state\.section = resolveToolsOnlySection\(\["course", "lab", "study", "advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "tools", "downloads"\]\.includes\(section\.dataset\.section\) \? section\.dataset\.section : "tools"\);/,
    "data-section con curso debe resolverse a Herramientas y lo desconocido también",
  );
  for (const toolSection of ["cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor"]) {
    assert.match(shell, new RegExp(`state\\.section = "${toolSection}";`), `la acción de ${toolSection} debe seguir navegando a su herramienta`);
  }
});

test("solo herramientas: el panel y el shell de herramientas no enlazan a estudio", () => {
  const panelHtml = renderToolsPanel();
  assert.doesNotMatch(panelHtml, /Base de estudio/);
  assert.doesNotMatch(panelHtml, /data-section="study"/);
  assert.match(panelHtml, /Leer archivos de apoyo/, "la tarjeta de documentos con Nora sigue");
  assert.match(panelHtml, /data-section="advisor"/, "Nora sigue accesible desde el panel");

  const shellHtml = renderToolShell({ toolId: "cfdi", statusLabel: "Análisis listo", workspaceHtml: "<p>TRABAJO</p>" });
  assert.doesNotMatch(shellHtml, /Repasa en la Base de estudio/);
  assert.doesNotMatch(shellHtml, /data-section="study"/);
  const optInHtml = renderToolShell({ toolId: "cfdi", statusLabel: "Análisis listo", workspaceHtml: "<p>TRABAJO</p>", studyLink: true });
  assert.match(optInHtml, /Repasa en la Base de estudio/, "studyLink explícito sigue siendo opt-in para un despliegue con curso");
});

test("solo herramientas: la PWA sigue arrancando en /#herramientas", () => {
  assert.equal(manifest.start_url, "/#herramientas");
  assert.equal(manifest.id, "/#herramientas");
  assert.match(manifest.description, /Solo herramientas, sin cursos/);
});
