import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  VERSION_CHECK_INTERVAL_MS,
  comprobarVersionNueva,
  hayVersionNueva,
  versionBannerHTML,
  versionDesplegadaDesdeHtml,
  versionEjecutada,
} from "../src/app/version-check.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

// --- Módulo puro -----------------------------------------------------------

test("versionEjecutada lee ?v=N de la URL del módulo de entrada", () => {
  assert.equal(versionEjecutada("https://contaia.site/src/main.js?v=140"), 140);
  assert.equal(versionEjecutada("https://contaia.site/src/main.js?v=141"), 141);
  assert.equal(versionEjecutada("/src/main.js?v=51"), 51);
  assert.equal(versionEjecutada("https://contaia.site/src/main.js"), null);
  assert.equal(versionEjecutada("https://contaia.site/src/main.js?v=abc"), null);
  assert.equal(versionEjecutada("https://contaia.site/src/main.js?v=0"), null);
  assert.equal(versionEjecutada(""), null);
  assert.equal(versionEjecutada(), null);
  assert.equal(versionEjecutada(null), null);
});

test("versionDesplegadaDesdeHtml lee /src/main.js?v=N del HTML vivo", () => {
  const html = '<script type="module" src="/src/main.js?v=141"></script><link href="/src/styles.css?v=141">';
  assert.equal(versionDesplegadaDesdeHtml(html), 141);
  assert.equal(versionDesplegadaDesdeHtml("<html></html>"), null);
  assert.equal(versionDesplegadaDesdeHtml(""), null);
  assert.equal(versionDesplegadaDesdeHtml(), null);
  // Solo la entrada manda: una hoja versionada sin la entrada no es versión.
  assert.equal(versionDesplegadaDesdeHtml('<link href="/src/styles.css?v=141">'), null);
});

test("hayVersionNueva solo cuando la desplegada es mayor y las dos se conocen", () => {
  assert.equal(hayVersionNueva({ ejecutada: 139, desplegada: 140 }), true);
  assert.equal(hayVersionNueva({ ejecutada: 140, desplegada: 140 }), false);
  assert.equal(hayVersionNueva({ ejecutada: 141, desplegada: 140 }), false);
  assert.equal(hayVersionNueva({ ejecutada: null, desplegada: 140 }), false);
  assert.equal(hayVersionNueva({ ejecutada: 139, desplegada: null }), false);
  assert.equal(hayVersionNueva({}), false);
  assert.equal(hayVersionNueva(), false);
});

test("comprobarVersionNueva detecta la versión nueva desde el HTML vivo", async () => {
  const html = '<script type="module" src="/src/main.js?v=140"></script>';
  assert.deepEqual(
    await comprobarVersionNueva({ urlEntrada: "https://contaia.site/src/main.js?v=139", fetchHtml: async () => html }),
    { ejecutada: 139, desplegada: 140, hayNueva: true },
  );
  assert.deepEqual(
    await comprobarVersionNueva({ urlEntrada: "https://contaia.site/src/main.js?v=140", fetchHtml: async () => html }),
    { ejecutada: 140, desplegada: 140, hayNueva: false },
  );
});

test("comprobarVersionNueva nunca lanza: sin red o sin versión no hay aviso", async () => {
  assert.deepEqual(
    await comprobarVersionNueva({ urlEntrada: "https://contaia.site/src/main.js?v=139", fetchHtml: async () => { throw new Error("sin red"); } }),
    { ejecutada: 139, desplegada: null, hayNueva: false },
  );
  assert.deepEqual(
    await comprobarVersionNueva({ urlEntrada: "https://contaia.site/src/main.js?v=139", fetchHtml: async () => "<html></html>" }),
    { ejecutada: 139, desplegada: null, hayNueva: false },
  );
  assert.deepEqual(
    await comprobarVersionNueva({ urlEntrada: "https://contaia.site/src/main.js", fetchHtml: async () => '<script src="/src/main.js?v=140"></script>' }),
    { ejecutada: null, desplegada: 140, hayNueva: false },
  );
});

// --- Regresión del fallo en vivo (AV 140) ----------------------------------
// La sesión de verificación cargó la página con el despliegue AV 139
// (panel de Nora solo ZIP) y siguió en esa sesión cuando producción ya
// era AV 140 (panel con ZIP · Excel · CSV). El código N2 era correcto;
// lo que faltaba era detectar que la sesión corría código viejo.

test("regresión: una sesión con código AV 139 detecta el despliegue AV 140", async () => {
  const { hayNueva } = await comprobarVersionNueva({
    urlEntrada: "https://contaia.site/src/main.js?v=139",
    fetchHtml: async () => '<script type="module" src="/src/main.js?v=140"></script>',
  });
  assert.equal(hayNueva, true);
  const html = versionBannerHTML();
  assert.match(html, /Hay una versión nueva de ContaIA/);
  assert.match(html, /data-version-banner/);
  assert.match(html, /data-action="version-reload"/);
  assert.match(html, /Recargar ahora/);
});

test("el aviso se revisa cada 5 minutos", () => {
  assert.equal(VERSION_CHECK_INTERVAL_MS, 5 * 60 * 1000);
});

// --- Cableado en main.js (aserciones sobre la fuente) ----------------------

test("main.js importa el chequeo de versión y lo arranca junto a la PWA", () => {
  assert.match(main, /import \{ comprobarVersionNueva, versionBannerHTML, VERSION_CHECK_INTERVAL_MS \} from "\.\/app\/version-check\.js";/);
  assert.match(main, /async function initVersionCheck\(\) \{/);
  assert.match(main, /void initVersionCheck\(\);/);
});

test("el estado guarda si hay versión nueva y el aviso vive en la cáscara", () => {
  assert.match(main, /versionNueva: false,/);
  const usos = main.match(/versionBannerHTML\(\)/g) || [];
  assert.ok(usos.length >= 4, `el aviso debe montarse en las 4 ramas de renderView (hay ${usos.length} usos)`);
});

test("el chequeo corre al arrancar, cada 5 minutos y al volver a la pestaña", () => {
  assert.match(main, /await comprobarVersionNueva\(\{ urlEntrada: import\.meta\.url \}\)/);
  assert.match(main, /window\.setInterval\(\(\) => \{ void revisar\(\); \}, VERSION_CHECK_INTERVAL_MS\);/);
  assert.match(main, /document\.addEventListener\("visibilitychange", \(\) => \{\n    if \(!document\.hidden\) void revisar\(\);/);
});

test("el botón del aviso recarga la página", () => {
  assert.match(main, /const versionReload = event\.target\.closest\?\.\("\[data-action='version-reload'\]"\);/);
  assert.match(main, /if \(versionReload\) \{\n    location\.reload\(\);/);
});

test("el aviso tiene estilos fijos en la parte superior", () => {
  assert.match(styles, /\.version-banner \{ position: fixed; top: 0;/);
  assert.match(styles, /\.version-banner button/);
});
