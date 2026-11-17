import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

// Bloque 43: navegación y aula en web y móvil (vídeo del usuario, 2026-11-11).
// 1) El logo de la barra lleva a inicio. 2) Clases y Herramientas despliegan
// con JS (abren visibles, cierran fuera/Escape/elección, navegar funciona).
// 3) El aula y #nora no se desbordan en horizontal. 4) Sin pantalla en blanco
// al navegar entre secciones.

test("Bloque 43: el logo de la barra es un botón a inicio y la marca se ve en móvil", () => {
  assert.match(
    main,
    /<button type="button" class="topbar-brand" data-nav="home" aria-label="ContaIA, ir a inicio"><img class="topbar-brand-logo"/,
    "la barra debe llevar el logo como botón data-nav=home",
  );
  assert.match(
    main,
    /const nav = event\.target\.closest\("\[data-nav\]"\);\s*if \(nav\) \{\s*const destination = nav\.dataset\.nav;\s*if \(state\.section !== "lab" \|\| state\.current !== destination\) resetTutor\(destination\);\s*\/\/ Bloque 61: en escritorio no hay laboratorio; «home» y las\s*\/\/ prácticas van al centro de herramientas\.\s*state\.section = state\.desktop\.isDesktop \? "tools" : "lab";\s*state\.current = state\.desktop\.isDesktop \? "home" : destination;/,
    "el manejador del shell debe resolver data-nav hacia el panel principal",
  );
  assert.ok(
    !/\.breadcrumb \{ display: none; \}/.test(styles),
    "styles.css aún oculta .breadcrumb en móvil; la marca debe verse para ir a inicio",
  );
  assert.match(
    styles,
    /\.breadcrumb > i, \.breadcrumb > strong \{ display: none; \}/,
    "en móvil solo se ocultan el separador y la etiqueta, no la marca",
  );
  assert.match(
    styles,
    /\.topbar-brand \{[^}]*cursor: pointer/,
    "el botón de marca necesita estilo de botón (sin fondo ni borde)",
  );
  assert.match(
    styles,
    /\.topbar-brand-logo \{[^}]*width: 38px; height: 38px;/,
    "el logo de la barra debe caber en la barra de 59 px",
  );
});

test("Bloque 43: los desplegables escapan del recorte a 761–1000 px y se anclan con JS", () => {
  const marker = styles.indexOf("Bloque 43: a ≤1000 px las pestañas desplazan");
  assert.ok(marker >= 0, "falta el comentario del bloque 43 de desplegables fijos");
  const mediaAt = styles.lastIndexOf("@media (min-width: 761px) and (max-width: 1000px)", marker);
  assert.ok(mediaAt >= 0, "el respaldo fijo debe cubrir 761–1000 px");
  const slice = styles.slice(mediaAt, mediaAt + 800);
  assert.match(
    slice,
    /\.class-menu-popover \{[^}]*position: fixed/,
    "el desplegable de Clases debe ser fixed a 761–1000 px",
  );
  assert.match(
    slice,
    /\.tools-menu-popover \{[^}]*position: fixed/,
    "el desplegable de Herramientas debe ser fixed a 761–1000 px",
  );
  assert.match(main, /function anchorNavMenu\(menu\) \{/, "falta anchorNavMenu");
  assert.match(
    main,
    /const rect = summary\.getBoundingClientRect\(\);\s*const width = Math\.min\(popover\.offsetWidth/,
    "el anclaje debe medirse desde la pestaña",
  );
  assert.match(
    main,
    /popover\.style\.position = "fixed";/,
    "el anclaje debe fijar el desplegable bajo su pestaña",
  );
  assert.match(main, /bindNavMenus\(app\);/, "render() debe enlazar los menús tras cada repintado");
});

test("Bloque 43: los menús cierran con Escape, al tocar fuera y al elegir; elegir navega", () => {
  assert.match(
    main,
    /document\.addEventListener\("keydown", \(event\) => \{\s*if \(event\.key !== "Escape"\) return;/,
    "falta el cierre con Escape",
  );
  assert.match(
    main,
    /document\.addEventListener\("click", \(event\) => \{\s*const openMenu = document\.querySelector\(`\$\{NAV_MENU_SELECTOR\}\[open\]`\);\s*if \(!openMenu \|\| event\.target\.closest\?\.\(NAV_MENU_SELECTOR\)\) return;\s*closeNavMenus\(\);\s*\}, true\);/,
    "falta el cierre al tocar fuera (en captura, antes que la delegación)",
  );
  assert.match(
    main,
    /summary\?\.setAttribute\("aria-expanded", String\(menu\.open\)\)/,
    "el desplegable debe sincronizar aria-expanded al abrir y cerrar",
  );
  assert.match(
    main,
    /<summary class="section-tab[^>]*aria-expanded="false" aria-controls="section-classes"/,
    "el resumen de Clases debe nacer cerrado y apuntar a su desplegable",
  );
  assert.match(
    main,
    /<summary class="section-tab[^>]*aria-expanded="false" aria-controls="section-tools"/,
    "el resumen de Herramientas debe nacer cerrado",
  );
  // Elegir una clase desde la barra navegaba a nada: data-class-module solo
  // se resolvía dentro de la isla de aprendizaje.
  assert.match(
    main,
    /const classroomModule = event\.target\.closest\("\[data-class-module\]"\);\s*if \(classroomModule\) \{\s*const moduleId = classroomModule\.dataset\.classModule;\s*if \(!courseModules\.some\(\(\{ id \}\) => id === moduleId\)\) return;\s*\/\/ Bloque 61: en escritorio el menú de clases no se renderiza y\s*\/\/ elegir una clase va al centro de herramientas\.\s*if \(state\.desktop\.isDesktop\) \{\s*state\.section = "tools";\s*render\(\);\s*window\.scrollTo\(\{ top: 0, behavior: "smooth" \}\);\s*return;\s*\}\s*const continuingCurrentClass = moduleId === state\.activeModuleId;\s*state\.section = "course";/,
    "el manejador del shell debe resolver data-class-module hacia el curso",
  );
  assert.match(
    main,
    /state\.activeModuleId = moduleId;\s*state\.coursePhaseIndex = 0;\s*state\.highestUnlockedPhase = 0;/,
    "elegir otra clase debe reiniciar su fase y su progreso de sesión",
  );
});

test("Bloque 43: el aula no se desborda en horizontal (grids con mínimo cero)", () => {
  const heading1000 = styles.indexOf(".classroom-heading { grid-template-columns: minmax(0, 1fr);");
  assert.ok(heading1000 >= 0, "el encabezado del aula debe ser minmax(0, 1fr) a ≤1000 px");
  assert.match(
    styles,
    /\.classroom-course-progress \{ grid-template-columns: minmax\(0, 1fr\) auto;/,
    "el progreso del curso debe poder encoger su primera columna",
  );
  assert.match(
    styles,
    /\.classroom-course-progress > \* \{ min-width: 0; \}/,
    "cada hijo del progreso debe poder encogerse bajo su contenido",
  );
  assert.match(
    styles,
    /\.classroom-course-progress > :not\(span\):not\(b\) \{ grid-column: 1 \/ -1; \}/,
    "los párrafos y botones del progreso deben ocupar la fila completa",
  );
  assert.match(
    styles,
    /\.classroom-primary-route \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
    "la ruta principal del aula debe tener columna con mínimo cero",
  );
  assert.match(
    styles,
    /\.classroom-heading > div \{ min-width: 0; \}/,
    "las dos columnas del encabezado deben poder encogerse",
  );
  assert.match(
    styles,
    /\.app-shell \{ min-height: 100vh; overflow-x: clip; \}/,
    "red de seguridad: el shell de la app nunca desplaza en horizontal",
  );
  assert.ok(
    !/\.open-starters \{[^}]*flex-wrap: nowrap/.test(styles),
    "las ideas para iniciar no deben forzar una fila con scroll horizontal",
  );
});

test("Bloque 43: navegar no anima todo el shell (sin pantalla en blanco)", () => {
  const renderAt = main.indexOf("function render() {");
  assert.ok(renderAt >= 0, "falta render()");
  const slice = main.slice(renderAt, renderAt + 2200);
  assert.match(
    slice,
    /const page = app\.querySelector\("#contenido, \.auth-gate"\);/,
    "la animación de entrada solo se aplica a #contenido o .auth-gate",
  );
  assert.ok(
    !/\|\| app\.firstElementChild/.test(slice),
    "render() aún anima app.firstElementChild cuando no hay #contenido (pantalla en blanco)",
  );
  assert.match(
    slice,
    /Bloque 43: sin respaldo a app\.firstElementChild/,
    "el cambio debe quedar documentado en el código",
  );
});
