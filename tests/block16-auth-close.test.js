// ContaIA · Bloque 16: el botón Cerrar (×) del diálogo de inicio de
// sesión cierra de verdad, y Escape también.
// Causa: la × está DENTRO del panel ([data-auth-panel]) y la condición
// anterior solo cerraba fuera del panel, así que la × quedaba excluida
// siempre; Escape solo cerraba el menú de navegación público.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAuthCloseClick } from "../src/auth/client.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const main = readFileSync(`${root}/src/main.js`, "utf8");
const client = readFileSync(`${root}/src/auth/client.js`, "utf8");

// --- Nodos falsos con closest() que camina por la cadena de padres ---
// Estructura real del diálogo (src/auth/client.js, renderAuthPanel):
//   <div class="auth-backdrop" data-action="auth-close">
//     <section class="auth-panel" data-auth-panel>
//       <button class="auth-close" data-action="auth-close">×</button>
//       <form data-auth-form>…</form>
//     </section>
//   </div>
function fakeNode({ classes = [], actions = [], inPanel = false, parent = null } = {}) {
  return {
    classes,
    actions,
    inPanel,
    parent,
    closest(selector) {
      let current = this;
      while (current) {
        if (selector === "[data-action='auth-close']" && current.actions.includes("auth-close")) return current;
        if (selector === "[data-auth-panel]" && current.inPanel) return current;
        if (selector === ".auth-close" && current.classes.includes("auth-close")) return current;
        current = current.parent;
      }
      return null;
    },
  };
}

const backdrop = fakeNode({ actions: ["auth-close"] });
const panel = fakeNode({ inPanel: true, parent: backdrop });
const closeButton = fakeNode({ classes: ["auth-close"], actions: ["auth-close"], inPanel: true, parent: panel });
const form = fakeNode({ inPanel: true, parent: panel });

// --- 1. La decisión de cierre ---

test("Bloque 16: el clic en la × cierra aunque esté dentro del panel", () => {
  assert.equal(isAuthCloseClick(closeButton), true, "la × debe cerrar");
  // Un hijo dentro del botón (por ejemplo, un icono) también cierra.
  const closeChild = fakeNode({ parent: closeButton });
  assert.equal(isAuthCloseClick(closeChild), true, "un hijo de la × debe cerrar");
});

test("Bloque 16: el clic en el fondo (fuera del panel) sigue cerrando", () => {
  assert.equal(isAuthCloseClick(backdrop), true, "el fondo debe cerrar");
});

test("Bloque 16: un clic dentro del formulario no cierra el diálogo", () => {
  const input = fakeNode({ inPanel: true, parent: form });
  assert.equal(isAuthCloseClick(input), false, "el campo del formulario no debe cerrar");
  const link = fakeNode({ inPanel: true, parent: panel });
  assert.equal(isAuthCloseClick(link), false, "un enlace dentro del panel no debe cerrar");
  const formItself = fakeNode({ inPanel: true, parent: panel });
  assert.equal(isAuthCloseClick(formItself), false, "el formulario no debe cerrar");
});

test("Bloque 16: un clic fuera del diálogo no cierra nada", () => {
  const outside = fakeNode({});
  assert.equal(isAuthCloseClick(outside), false);
  assert.equal(isAuthCloseClick(null), false);
  assert.equal(isAuthCloseClick(undefined), false);
  assert.equal(isAuthCloseClick({}), false, "sin closest() no debe cerrar");
});

// --- 2. El cableado en main.js ---

test("Bloque 16: el clic del diálogo usa isAuthCloseClick y cierra con foco", () => {
  assert.match(main, /if \(isAuthCloseClick\(event\.target\)\) \{\s*closeAuthDialog\(\);\s*return;\s*\}/);
  // La condición vieja (cerrar solo fuera del panel) ya no existe.
  assert.doesNotMatch(
    main,
    /event\.target\.closest\("\[data-action='auth-close'\]"\) && !event\.target\.closest\("\[data-auth-panel\]"\)/,
    "la condición que excluía siempre a la × debe haber desaparecido",
  );
  // closeAuthDialog cierra el estado y devuelve el foco a "Iniciar sesión".
  assert.match(
    main,
    /function closeAuthDialog\(\) \{\s*authState\.open = false;\s*render\(\);\s*document\.querySelector\("\[data-action='auth-toggle'\]"\)\?\.focus\(\{ preventScroll: true \}\);?\s*\}/,
  );
});

test("Bloque 16: Escape cierra el diálogo y devuelve el foco", () => {
  const keydown = main.match(/app\.addEventListener\("keydown", \(event\) => \{[\s\S]*?\n\}\);/);
  assert.ok(keydown, "debe existir el manejador keydown de la app");
  assert.match(keydown[0], /if \(event\.key !== "Escape"\) return;/);
  // Escape con el diálogo abierto lo cierra antes que el menú de navegación.
  const escapeAuth = keydown[0].indexOf("if (authState.open)");
  const escapeNav = keydown[0].indexOf('querySelector(".public-header-menu-open")');
  assert.ok(escapeAuth > -1, "Escape debe comprobar el diálogo abierto");
  assert.ok(escapeAuth < escapeNav, "el diálogo se cierra antes que el menú");
  assert.match(keydown[0], /if \(authState\.open\) \{\s*closeAuthDialog\(\);\s*return;\s*\}/);
});

// --- 3. El marcado no cambia: la × sigue dentro del panel ---

test("Bloque 16: la × sigue dentro del panel con data-action auth-close", () => {
  assert.match(
    client,
    /<section class="auth-panel"[^>]*data-auth-panel><button type="button" class="auth-close" data-action="auth-close" aria-label="Cerrar">×<\/button>/,
    "el marcado del diálogo no cambia, solo la lógica de cierre",
  );
  assert.match(client, /export function isAuthCloseClick\(target\) \{/);
});
