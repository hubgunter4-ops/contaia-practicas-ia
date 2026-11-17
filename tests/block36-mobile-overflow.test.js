import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const authCss = readFileSync(new URL("../src/auth/auth.css", import.meta.url), "utf8");
const platformTheme = readFileSync(new URL("../src/app/platform-theme.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const client = readFileSync(new URL("../src/auth/client.js", import.meta.url), "utf8");

function blockAt(css, mediaQuery, startMarker) {
  const at = css.indexOf(mediaQuery);
  assert.ok(at >= 0, `falta ${mediaQuery}`);
  const start = startMarker ? css.indexOf(startMarker, at) : at;
  assert.ok(start >= 0, `falta ${startMarker} tras ${mediaQuery}`);
  const end = css.indexOf("}", css.indexOf("{", start));
  return css.slice(start, end);
}

test("Bloque 36: la barra superior colapsa en dos filas a 1000 px o menos", () => {
  const marker = styles.indexOf("Bloque 36: la barra superior colapsa");
  assert.ok(marker >= 0, "falta el comentario del bloque 36 de la barra superior");
  const mediaAt = styles.lastIndexOf("@media (max-width: 1000px)", marker);
  assert.ok(mediaAt >= 0, "el arreglo de la barra debe vivir en @media (max-width: 1000px)");
  const slice = styles.slice(mediaAt, mediaAt + 1100);
  assert.match(slice, /\.topbar \{[^}]*flex-wrap: wrap/, "la barra debe envolver en dos filas");
  assert.match(
    slice,
    /\.topbar \.section-tabs \{[^}]*order: 2;[^}]*overflow-x: auto/,
    "las pestañas van en su propia fila con desplazamiento interno",
  );
  assert.match(slice, /\.topbar \.topbar-right \{[^}]*margin-left: auto/, "la sesión se queda en la primera fila");
  assert.match(slice, /\.topbar \.breadcrumb \{[^}]*min-width: 0/, "las migas pueden encogerse sin empujar la fila");
  assert.match(
    platformTheme,
    /\.app-shell--fiscal:has\(\.tools-page\) \.topbar \{ height: auto; \}/,
    "la barra fiscal de Herramientas debe crecer a 1000 px",
  );
  assert.match(
    platformTheme,
    /\.app-shell--fiscal:has\(\.tool-shell-header\):not\(:has\(\.tools-page\)\) \.topbar \{ height: auto; \}/,
    "la barra fiscal de herramientas debe crecer a 1000 px",
  );
  assert.match(
    platformTheme,
    /\.app-shell--platform:not\(\.app-shell--fiscal\) \.topbar \{ height: auto; \}/,
    "la barra de plataforma debe crecer a 1000 px",
  );
});

test("Bloque 36: la sesión nunca se oculta en móvil (correo ni Cerrar sesión)", () => {
  assert.ok(!/\.topbar-right \{ display: none; \}/.test(styles), "styles.css aún oculta .topbar-right");
  assert.ok(!/\.auth-user \{ display: none; \}/.test(authCss), "auth.css aún oculta .auth-user");
  assert.match(authCss, /\.auth-user \{ max-width: 32vw; \}/, "el correo se recorta con puntos suspensivos en estrecho");
  assert.match(
    styles,
    /\.topbar-right \.progress-mini \{ display: none; \}/,
    "en estrecho se oculta solo el progreso, no la sesión",
  );
});

test("Bloque 36: el encabezado del Asistente envuelve en vez de desbordar", () => {
  const heading = blockAt(styles, ".open-assistant-heading {", ".open-assistant-heading {");
  assert.match(heading, /flex-wrap: wrap/, "el encabezado debe envolver título y tarjeta de jurisdicción");
  assert.match(
    styles,
    /\.open-assistant-heading > div \{[^}]*min-width: 0;[^}]*flex: 1 1 auto;/,
    "la columna del título puede encogerse",
  );
});

test("Bloque 36: el estado de Herramientas envuelve su texto en estrecho", () => {
  const rule = platformTheme.match(
    /\.app-shell--fiscal:has\(\.tools-page\) \.tool-shell-status \{[^}]*\}/,
  );
  assert.ok(rule, "falta la regla del estado en la página Herramientas");
  assert.match(rule[0], /white-space: normal/, "el estado no debe ser nowrap en Herramientas");
});

test("Bloque 36: los ítems del menú Herramientas son legibles en vistas fiscales", () => {
  const rule = platformTheme.match(
    /\.app-shell--fiscal:has\(\.tool-shell-header\):not\(:has\(\.tools-page\)\) \.tools-menu-popover \.section-tab \{[^}]*\}/,
  );
  assert.ok(rule, "falta la anulación de color del desplegable en vistas fiscales");
  assert.match(rule[0], /color: var\(--tools-ink\)/, "el ítem inactivo debe ser tinta oscura sobre fondo blanco");
  assert.doesNotMatch(rule[0], /#CFE3D6/, "no debe heredar el menta claro de la barra oscura");
});

test("Bloque 36: una pérdida transitoria de sesión no desmonta la app al instante", () => {
  assert.ok(main.includes("let pendingAuthLossTimer = null;"), "falta el temporizador de gracia");
  assert.match(
    main,
    /if \(!event\.detail\?\.user && !event\.detail\?\.explicitSignOut && app\.querySelector\("\.app-shell"\)\)/,
    "la gracia solo aplica con la cáscara montada y sin cierre explícito",
  );
  // Bloque 57: la gracia ya no mira solo el usuario en memoria; a los
  // 1,5 s verifica la sesión contra el proveedor antes de darla por
  // perdida (ver verifyAuthLossBeforeSignOut).
  assert.match(main, /pendingAuthLossTimer = null;\s*\/\/ Bloque 57:[\s\S]*?void verifyAuthLossBeforeSignOut\(\);/, "a los 1,5 s se verifica la sesión antes de darla por perdida");
  assert.match(main, /async function verifyAuthLossBeforeSignOut\(\) \{\s*if \(currentUser\(\)\) return;\s*const recoveredUser = await recoverSessionIfAlive\(window\.__contaiaAuth\?\.client\);/, "la verificación mira el usuario en memoria y consulta al proveedor");
  assert.match(
    main,
    /new CustomEvent\("contaia:auth-updated", \{ detail: \{ user: null, explicitSignOut: true \} \}\)/,
    "vencida la gracia, la pérdida se aplica con el flujo completo",
  );
  assert.match(client, /function notify\(extraDetail = \{\}\)/, "notify acepta detalle extra");
  assert.match(client, /notify\(\{ explicitSignOut: true \}\)/, "el cierre explícito marca explicitSignOut");
});

test("Bloque 36: red de seguridad contra contenido real más ancho que el viewport", () => {
  assert.match(
    styles,
    /\.app-shell \.content :is\(img, video, iframe\) \{ max-width: 100%; \}/,
    "los medios no pueden superar el ancho del contenido",
  );
  assert.match(
    styles,
    /\.app-shell \.content pre \{ max-width: 100%; overflow-x: auto; \}/,
    "el texto preformateado desplaza dentro de su caja",
  );
  assert.match(
    styles,
    /\.classroom-stage, \.open-chat-log \{ overflow-wrap: break-word; \}/,
    "las palabras largas se parten en aula y chat",
  );
  assert.match(
    styles,
    // Bloque 43: el mínimo cero cubre las dos columnas del encabezado, no
    // solo la primera.
    /\.classroom-heading > div \{ min-width: 0; \}/,
    "el encabezado del aula puede encogerse",
  );
});
