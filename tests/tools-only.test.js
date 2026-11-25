import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToolsPanel } from "../src/tools/panel.js";
import { renderToolShell } from "../src/tools/tool-shell.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));

// Aprende restaurado en la web (2026-11-22): se revierte la decisión 3
// ("solo herramientas") solo para la app web. Las secciones de
// aprendizaje (course/lab/study) vuelven a ser alcanzables por ruta,
// hash, clic y vista guardada. El instalador de escritorio sigue siendo
// solo herramientas; eso vive en src/downloads/downloads.js, no aquí.
// El código del curso nunca se borró, solo estaba inaccesible por routing.

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `falta ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, `falta ${endMarker} tras ${startMarker}`);
  return source.slice(start, end);
}

test("aprende restaurado: no hay redirección de curso a Herramientas", () => {
  assert.doesNotMatch(main, /resolveToolsOnlySection/, "queda el resolutor solo-herramientas");
  assert.doesNotMatch(main, /COURSE_SECTIONS/, "queda el conjunto de secciones de curso redirigidas");
  assert.doesNotMatch(main, /Solo herramientas/, "queda un comentario solo-herramientas en main.js");
  assert.match(main, /section: "course",/, "la sección inicial vuelve a ser Aprende, no Herramientas");
});

test("aprende restaurado: la vista guardada y el hash asignan la sección tal cual", () => {
  const restoreAt = main.indexOf("function restoreViewState(");
  assert.ok(restoreAt >= 0, "falta restoreViewState");
  assert.match(
    main.slice(restoreAt, restoreAt + 600),
    /state\.section = saved\.section;/,
    "una vista guardada de curso debe restaurarse como curso",
  );
  const urlAt = main.indexOf("function restoreViewFromUrl()");
  assert.ok(urlAt >= 0, "falta restoreViewFromUrl");
  assert.match(
    main.slice(urlAt, urlAt + 600),
    /state\.section = section;/,
    "un hash de curso al arrancar debe resolver al curso",
  );
  const syncAt = main.indexOf("function syncViewFromUrl()");
  assert.ok(syncAt >= 0, "falta syncViewFromUrl");
  const syncSlice = main.slice(syncAt, syncAt + 800);
  assert.match(syncSlice, /if \(!section \|\| section === state\.section\) return;/);
  assert.doesNotMatch(syncSlice, /#herramientas/);
});

test("aprende restaurado: el destino público curso vuelve al curso", () => {
  assert.match(
    main,
    /destination === "curso" \? "course" : "tools"/,
    "el destino curso (/descripcion/curso, ?destino=curso) debe resolver a course",
  );
  assert.match(
    main,
    /state\.publicDestinationApplied === "curso" \? "course"/,
    "al cambiar de usuario el destino curso se conserva como curso",
  );
  assert.match(main, /state\.section = "course";/);
});

test("aprende restaurado: la barra y la navegación móvil ofrecen Aprende, Clases y Estudio", () => {
  const topbar = sliceBetween(main, "function topbar() {", "function renderHomeLearningDashboard()");
  assert.match(topbar, /ContaIA Aprende/);
  assert.match(topbar, /Clases/);
  assert.match(topbar, /Laboratorio práctico/);
  assert.match(topbar, /Base de estudio/);
  assert.match(topbar, /PRÁCTICA Y ESTUDIO/);
  assert.match(topbar, /data-section="course"/);
  // El Laboratorio práctico no lleva data-section literal en el fuente:
  // entra en la barra por el arreglo del menú de Herramientas y se
  // renderiza como data-section="${section}".
  assert.match(topbar, /\["lab", "Laboratorio práctico"/, "el menú debe ofrecer el Laboratorio práctico");
  // Igual que el laboratorio: la Base de estudio entra por el mismo arreglo.
  assert.match(topbar, /\["study", "Base de estudio"/, "el menú debe ofrecer la Base de estudio");
  assert.match(topbar, /aria-controls="section-classes"/, "vuelve el desplegable de Clases");
  for (const label of ["ContaIA Herramientas", "Analizador CFDI", "Pregunta a Nora", "Conciliación bancaria", "Pólizas sugeridas", "Libro diario", "DIOT asistida", "Papeles de trabajo IA", "Monitor fiscal", "Descargas"]) {
    assert.ok(topbar.includes(label), `el menú debe seguir ofreciendo ${label}`);
  }
  const mobile = sliceBetween(main, "function mobileNavigation() {", "function topbar() {");
  assert.match(mobile, /Aprende/);
  assert.match(mobile, /Estudio/);
  assert.match(mobile, /data-section="course"/);
  assert.match(mobile, /data-section="study"/);
  assert.match(mobile, /data-nav="home"/, "Inicio vuelve a la barra móvil");
});

test("aprende restaurado: los clics a secciones de curso llegan al curso", () => {
  const shellAt = main.indexOf('app.addEventListener("click"');
  assert.ok(shellAt >= 0, "falta el manejador de clics del shell");
  const shell = main.slice(shellAt);
  assert.match(
    shell,
    /state\.section = \["course", "lab", "study", "advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "tools", "downloads"\]\.includes\(section\.dataset\.section\) \? section\.dataset\.section : "course";/,
    "data-section con curso debe asignarse tal cual y lo desconocido cae en Aprende",
  );
  assert.doesNotMatch(main, /state\.section = resolveToolsOnlySection/);
});

test("aprende restaurado: el panel de Herramientas vuelve a enlazar a la Base de estudio", () => {
  const panelHtml = renderToolsPanel();
  // La tarjeta de estudio lleva el rótulo en mayúsculas ("BASE DE ESTUDIO"),
  // como el resto de eyebrows del panel.
  assert.match(panelHtml, /BASE DE ESTUDIO/);
  assert.match(panelHtml, /data-section="study"/);
  assert.match(panelHtml, /Leer archivos de apoyo/, "la tarjeta de documentos con Nora sigue");
  assert.match(panelHtml, /data-section="advisor"/, "Nora sigue accesible desde el panel");

  const shellHtml = renderToolShell({ toolId: "cfdi", statusLabel: "Análisis listo", workspaceHtml: "<p>TRABAJO</p>" });
  assert.doesNotMatch(shellHtml, /Repasa en la Base de estudio/, "el shell sigue sin enlazar a estudio por defecto; studyLink es opt-in");
  const optInHtml = renderToolShell({ toolId: "cfdi", statusLabel: "Análisis listo", workspaceHtml: "<p>TRABAJO</p>", studyLink: true });
  assert.match(optInHtml, /Repasa en la Base de estudio/, "studyLink explícito sigue funcionando");
});

test("aprende restaurado: la PWA arranca en Aprende", () => {
  assert.equal(manifest.start_url, "/#clases");
  assert.equal(manifest.id, "/#clases");
  assert.equal(manifest.name, "ContaIA");
  assert.doesNotMatch(manifest.description, /Solo herramientas, sin cursos/);
});
