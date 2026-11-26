// Fase 3 (fuera del plan) — Vigilante de arranque: si el grafo de
// módulos de la app no termina de cargar, #app se queda con el HTML
// estático y el esqueleto de arranque para siempre, sin error visible
// y sin forma de reintentar. El vigilante (public/../src/boot-watchdog.js,
// script clásico sin dependencias) debe rescatar ese estado: tras un
// margen, sustituye SOLO el esqueleto por un aviso con reintento.
//
// Estos tests son de caja negra: ejecutan el archivo real con
// `node:vm` sobre un DOM falso mínimo (solo lo que el vigilante usa:
// querySelector, hasAttribute/removeAttribute, outerHTML,
// addEventListener, setTimeout y location.reload). Ninguna cifra del
// fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "src/boot-watchdog.js"), "utf8");
const indexHtml = readFileSync(join(root, "public/index.html"), "utf8");

// Margen del vigilante: lo fija el archivo y este test lo pincha para
// no depender del valor concreto en las aserciones de comportamiento.
const GRACE_MS = 15000;

function runWatchdog({ mounted, skeleton = true, hasApp = true, readyState = "loading" } = {}) {
  const timers = [];
  const listeners = {};
  const reloads = [];
  const removedAttrs = [];
  const skeletonEl = skeleton
    ? {
        _outerHTMLSet: null,
        get outerHTML() { return ""; },
        set outerHTML(value) { this._outerHTMLSet = value; },
      }
    : null;
  const headerEl = mounted ? {} : null;
  const appEl = hasApp
    ? {
        _attrs: mounted ? {} : { "aria-busy": "" },
        hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this._attrs, name); },
        removeAttribute(name) { removedAttrs.push(name); delete this._attrs[name]; },
        querySelector(selector) {
          if (selector === ".boot-skeleton") return skeletonEl;
          if (selector === ".public-header") return headerEl;
          return null;
        },
      }
    : null;
  const doc = {
    readyState,
    querySelector(selector) { return selector === "#app" ? appEl : null; },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
  };
  const win = {
    document: doc,
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    location: { reload() { reloads.push(true); } },
  };
  vm.runInContext(source, vm.createContext({ window: win, document: doc }), { filename: "boot-watchdog.js" });
  const fireDomContentLoaded = () => { for (const fn of listeners.DOMContentLoaded ?? []) fn(); };
  const fireTimer = () => { for (const timer of timers) timer.fn(); };
  return { timers, listeners, reloads, removedAttrs, skeletonEl, fireDomContentLoaded, fireTimer };
}

test("no hace nada si la app montó: el esqueleto ya no está y no se toca nada", () => {
  const run = runWatchdog({ mounted: true });
  run.fireDomContentLoaded();
  assert.equal(run.timers.length, 1, "programa una sola comprobación");
  assert.equal(run.timers[0].ms, GRACE_MS, "el margen es de 15 s");
  assert.equal(run.skeletonEl._outerHTMLSet, null, "nada cambia antes del margen");
  run.fireTimer();
  assert.equal(run.skeletonEl._outerHTMLSet, null, "con la app montada no sustituye nada");
  assert.deepEqual(run.removedAttrs, [], "no quita atributos");
  assert.deepEqual(run.reloads, [], "no recarga");
});

test("si la app no montó, sustituye SOLO el esqueleto por el aviso con reintento", () => {
  const run = runWatchdog({ mounted: false });
  run.fireDomContentLoaded();
  assert.equal(run.skeletonEl._outerHTMLSet, null, "nada cambia antes del margen");
  run.fireTimer();
  const panel = run.skeletonEl._outerHTMLSet;
  assert.equal(typeof panel, "string", "el esqueleto se sustituye por el aviso");
  assert.match(panel, /Reintentar/, "el aviso ofrece reintentar");
  assert.match(panel, /data-boot-retry/, "el botón de reintento lleva su marcador");
  assert.match(panel, /role="alert"/, "el aviso es una alerta");
  assert.match(panel, /Ver el contenido/, "el aviso enlaza al contenido estático");
  assert.doesNotMatch(panel, /skeleton/, "el aviso no conserva el esqueleto");
  assert.deepEqual(run.removedAttrs, ["aria-busy"], "quita aria-busy de #app");
});

test("el botón Reintentar recarga la página; un clic fuera no hace nada", () => {
  const run = runWatchdog({ mounted: false });
  run.fireDomContentLoaded();
  run.fireTimer();
  assert.ok(run.skeletonEl._outerHTMLSet, "el aviso está visible");
  const click = run.listeners.click?.[0];
  assert.equal(typeof click, "function", "hay un listener de clic delegado");
  click({ target: { closest: () => null } });
  assert.deepEqual(run.reloads, [], "un clic fuera del botón no recarga");
  click({ target: { closest: (selector) => (selector === "[data-boot-retry]" ? {} : null) } });
  assert.deepEqual(run.reloads, [true], "el botón Reintentar recarga una vez");
});

test("arranca de inmediato si el documento ya pasó DOMContentLoaded", () => {
  const run = runWatchdog({ mounted: false, readyState: "interactive" });
  assert.equal(run.listeners.DOMContentLoaded?.length ?? 0, 0, "no espera un evento que ya pasó");
  assert.equal(run.timers.length, 1, "programa la comprobación al arrancar");
  run.fireTimer();
  assert.match(run.skeletonEl._outerHTMLSet ?? "", /Reintentar/);
});

test("no rompe sin #app ni sin esqueleto: no hay nada que rescatar", () => {
  const sinApp = runWatchdog({ mounted: false, hasApp: false });
  sinApp.fireDomContentLoaded();
  assert.doesNotThrow(() => sinApp.fireTimer(), "sin #app no lanza");
  const sinEsqueleto = runWatchdog({ mounted: false, skeleton: false });
  sinEsqueleto.fireDomContentLoaded();
  assert.doesNotThrow(() => sinEsqueleto.fireTimer(), "sin esqueleto no lanza");
  assert.deepEqual(sinEsqueleto.removedAttrs, [], "sin esqueleto no quita aria-busy");
});

test("sin window ni document el script no hace nada y no lanza", () => {
  assert.doesNotThrow(
    () => vm.runInContext(source, vm.createContext({}), { filename: "boot-watchdog.js" }),
    "fuera del navegador (p. ej. importado por error) no rompe",
  );
});

test("el vigilante es un script clásico autocontenido: sin imports, sin red", () => {
  assert.doesNotMatch(source, /^\s*import\s/m, "nada de imports ESM: debe correr aunque el grafo falle");
  assert.doesNotMatch(source, /^\s*export\s/m, "nada de exports: es un script clásico");
  assert.doesNotMatch(source, /fetch\s*\(/, "ninguna llamada de red");
  assert.doesNotMatch(source, /localStorage|sessionStorage/, "no toca almacenamiento");
});

test("index.html carga el vigilante antes que el módulo de la app", () => {
  assert.ok(
    indexHtml.includes('<script defer src="/src/boot-watchdog.js"></script>'),
    "la etiqueta del vigilante está en index.html",
  );
  assert.ok(
    indexHtml.indexOf("boot-watchdog.js") < indexHtml.indexOf('src="/src/main.js"'),
    "el vigilante se ejecuta antes que main.js",
  );
});
