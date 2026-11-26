// ContaIA · Vigilante de arranque (boot watchdog).
//
// Problema que cubre: si el grafo de módulos de la app (/src/main.js y
// sus ~160 importaciones) no termina de cargar en el navegador — red
// móvil inestable, módulo en caché corrupto, estado del service worker
// en ese dispositivo — `render()` nunca corre y `#app` se queda con el
// HTML estático y el esqueleto de arranque (`.boot-skeleton`) para
// siempre, sin error visible y sin forma de reintentar. La app en sí no
// puede avisar, porque es ella la que no llegó a ejecutarse.
//
// Este script es clásico (no un módulo) y no depende de ningún otro
// archivo: se ejecuta aunque el grafo de módulos falle. Tras un margen
// generoso (15 s; la app sana monta en menos de 1 s, y en 3G el grafo
// puede tardar varios segundos) comprueba si la app montó; si no,
// sustituye SOLO el esqueleto por un aviso con un botón de reintento,
// quita `aria-busy` de #app y deja el contenido estático (completo y
// con estilos) legible.
//
// Si la app monta DESPUÉS (carga lenta que termina), `renderView()`
// sustituye todo el innerHTML de #app y el aviso desaparece solo: la
// intervención es reversible y nunca pelea con un montaje exitoso.
//
// No hace llamadas de red, no lee almacenamiento ni cookies, no toca
// la sesión ni importa ningún módulo. Todo va dentro de try/catch: si
// algo falla, no hace nada y nunca rompe la página.
//
// Vive en /src para que el servidor local lo sirva sin tocar la
// allowlist de server.js (la ruta genérica /src/* ya existe) y para
// que el build lo copie a dist/ como el resto de la app. La etiqueta
// <script> que lo carga no lleva ?v= (el build solo versiona main.js y
// las hojas CSS): es un archivo diminuto y estable, y una copia con
// hasta 4 h de antigüedad se comporta igual.

(function () {
  "use strict";

  // Margen para que la app monte en conexiones lentas. El grafo de
  // módulos son ~160 archivos; en 3G puede tardar varios segundos, así
  // que el margen es deliberadamente mayor que la nota de espera larga
  // del esqueleto (5 s): el aviso solo sale cuando la carga está
  // realmente trabada, no cuando va lenta.
  var BOOT_WATCHDOG_DELAY_MS = 15000;

  // La app montó cuando #app ya no está en estado de carga y tiene el
  // encabezado público o la cáscara de la app interna. Pedir las dos
  // cosas evita un falso positivo si render() quitó aria-busy pero
  // renderView() falló antes de sustituir el contenido.
  function isAppMounted(doc) {
    var app = doc.querySelector("#app");
    if (!app) return true; // Sin #app no hay nada que vigilar.
    if (app.hasAttribute("aria-busy")) return false;
    return Boolean(app.querySelector(".public-header") || app.querySelector(".app-shell"));
  }

  // Sustituye SOLO el esqueleto por el aviso de recuperación. Devuelve
  // false si no había esqueleto que sustituir (entonces no hay nada
  // engañoso que quitar y el contenido estático ya es legible).
  function showBootRecovery(doc, win) {
    var app = doc.querySelector("#app");
    if (!app) return false;
    var skeleton = app.querySelector(".boot-skeleton");
    if (!skeleton) return false;
    skeleton.outerHTML =
      '<div class="boot-recovery" role="alert" style="padding:16px;border:1px solid #e3e2d6;border-radius:12px;background:#faf9f3">' +
      "<p><strong>ContaIA no terminó de cargar en este navegador.</strong></p>" +
      "<p>El contenido de abajo sigue disponible. Si el problema persiste, reintenta la carga.</p>" +
      '<p><button type="button" data-boot-retry>Reintentar</button> <a href="#contenido">Ver el contenido</a></p>' +
      "</div>";
    try { app.removeAttribute("aria-busy"); } catch (error) { /* Sin #app no hay nada que limpiar. */ }
    return true;
  }

  function checkBoot(doc, win) {
    try {
      if (isAppMounted(doc)) return;
      showBootRecovery(doc, win);
    } catch (error) { /* El vigilante nunca rompe la página. */ }
  }

  function watchBoot(doc, win) {
    try {
      // El botón de reintento solo existe dentro del aviso; la
      // delegación en document lo cubre sin atarse a su momento de
      // aparición, y no estorba cuando la app monta (ahí no hay ningún
      // [data-boot-retry] en el DOM).
      doc.addEventListener("click", function (event) {
        var target = event && event.target && event.target.closest
          ? event.target.closest("[data-boot-retry]")
          : null;
        if (!target) return;
        try { win.location.reload(); } catch (error) { /* Sin recarga, el aviso sigue visible. */ }
      });
      var start = function () {
        try {
          win.setTimeout(function () { checkBoot(doc, win); }, BOOT_WATCHDOG_DELAY_MS);
        } catch (error) { /* Sin temporizador no hay vigilancia. */ }
      };
      if (doc.readyState === "interactive" || doc.readyState === "complete") start();
      else doc.addEventListener("DOMContentLoaded", start);
    } catch (error) { /* El vigilante nunca rompe la página. */ }
  }

  // Auto-arranque solo en el navegador.
  if (typeof window !== "undefined" && window.document) {
    watchBoot(window.document, window);
  }
})();
