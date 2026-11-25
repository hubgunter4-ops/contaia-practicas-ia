// Bloque 42: /registro y /recuperar-contrasena atascados en «Conectando…».
// Causa raíz (main.js): el primer render() del arranque dibuja las puertas
// deshabilitadas y la notificación de `initializeAuthClient()` se tragaba
// en el manejador de `contaia:auth-updated` (rama sin cáscara del Bloque 37)
// sin repintar. Además, un fallo de inicio dejaba las puertas bloqueadas
// sin explicación. Aquí: puertas habilitadas al estar listo el cliente,
// error visible + reintento si el inicio falla, y el logo animado en el
// modal con su disco marfil (añadido del logo del mismo bloque).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brandLogoHTML } from "../src/brand/logo.js";

const loadClient = (tag) => import(`../src/auth/client.js?block42-${tag}`);

const stubBrowser = () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousFetch = globalThis.fetch;
  globalThis.window = {};
  globalThis.document = { dispatchEvent() {} };
  return () => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previousFetch;
  };
};

const resetAuth = (client) => {
  client.authState.ready = false;
  client.authState.busy = false;
  client.authState.message = "";
  client.authState.error = false;
  client.authState.initError = "";
  client.authState.publicGateRenderedReady = false;
  client.authState.open = false;
  client.authState.identifier = "";
  client.authState.captchaSitekey = "";
  client.authState.captchaToken = "";
  delete globalThis.window.__contaiaAuth;
};

test("la puerta de registro está deshabilitada antes de que el cliente esté listo", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("gate-disabled");
    resetAuth(client);
    const html = client.renderRegistrationGate();
    assert.match(html, /disabled/);
    assert.match(html, /Conectando…/);
  } finally { restore(); }
});

test("la puerta de registro se habilita cuando el cliente está listo", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("gate-enabled");
    resetAuth(client);
    client.authState.ready = true;
    globalThis.window.__contaiaAuth = { client: {}, user: null };
    const html = client.renderRegistrationGate();
    assert.doesNotMatch(html, /disabled/);
    assert.match(html, /Crear cuenta/);
    assert.doesNotMatch(html, /Conectando…/);
  } finally { restore(); }
});

test("si la config no se lee, el inicio registra el fallo y la puerta muestra error + reintento", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("init-config-fails");
    resetAuth(client);
    globalThis.fetch = async () => ({ ok: false });
    await assert.rejects(client.initializeAuthClient());
    assert.equal(client.authState.ready, true);
    assert.match(client.authState.initError, /configuración de acceso/);
    const html = client.renderRegistrationGate();
    assert.match(html, /No se pudo leer la configuración de acceso/);
    assert.match(html, /data-action="auth-retry-init"/);
    assert.match(html, /Sin conexión/);
    assert.match(client.authInitErrorHTML(), /Reintentar conexión/);
  } finally { restore(); }
});

test("si la config dice que el acceso no está habilitado, la puerta muestra error + reintento", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("init-disabled");
    resetAuth(client);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ enabled: false }) });
    const result = await client.initializeAuthClient();
    assert.equal(result, null);
    assert.match(client.authState.initError, /no está disponible/);
    assert.match(client.renderRegistrationGate(), /data-action="auth-retry-init"/);
  } finally { restore(); }
});

test("si la clave pública no tiene el formato esperado, el inicio registra el fallo", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("init-bad-key");
    resetAuth(client);
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ enabled: true, url: "https://fakeproj.supabase.co", publishableKey: "no-es-una-clave" }),
    });
    await assert.rejects(client.initializeAuthClient());
    assert.match(client.authState.initError, /formato esperado/);
  } finally { restore(); }
});

test("el reintento resetea el estado y vuelve a intentar el inicio", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("init-retry");
    resetAuth(client);
    globalThis.fetch = async () => ({ ok: false });
    await assert.rejects(client.initializeAuthClient());
    assert.notEqual(client.authState.initError, "");
    const retry = client.retryAuthInit();
    // El reseteo es síncrono, antes de que el nuevo intento termine.
    assert.equal(client.authState.ready, false);
    assert.equal(client.authState.initError, "");
    assert.equal(client.authState.publicGateRenderedReady, false);
    await assert.rejects(retry);
    assert.notEqual(client.authState.initError, "");
  } finally { restore(); }
});

test("el modal de inicio de sesión lleva el logo animado nuevo", async () => {
  const restore = stubBrowser();
  try {
    const client = await loadClient("modal-logo");
    resetAuth(client);
    client.authState.open = true;
    globalThis.window.__contaiaAuth = { client: {}, user: null };
    const html = client.renderAuthPanel();
    assert.match(html, /data-brand-logo-icon/);
    assert.match(html, /contaia-logo\.mp4/);
    assert.match(html, /auth-panel-brand/);
  } finally { restore(); }
});

test("el markup del logo lleva loop (el vídeo sigue en bucle pasados 5,2 s)", () => {
  const html = brandLogoHTML();
  assert.match(html, /<video[^>]*\bloop\b/);
  assert.match(html, /<video[^>]*\bautoplay\b/);
  assert.match(html, /<video[^>]*\bmuted\b/);
  assert.match(html, /<video[^>]*\bplaysinline\b/);
});

test("el logo tiene disco marfil detrás del emblema para leerse sobre fondo oscuro", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const rule = css.match(/^\.brand-logo \{[^}]*\}/m);
  assert.ok(rule, "falta la regla .brand-logo");
  assert.match(rule[0], /background: #F5F4EC/);
  assert.match(rule[0], /border-radius: 50%/);
});

test("main.js repinta las puertas en la transición a listo y cablea el reintento", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /publicGateRenderedReady/);
  assert.match(main, /\/registro", "\/recuperar-contrasena", "\/confirmar-correo"/);
  assert.match(main, /action\.dataset\.action === "auth-retry-init"/);
  assert.match(main, /retryAuthInit/);
  assert.match(main, /authInitErrorHTML\(\)/);
  const clientSrc = readFileSync(new URL("../src/auth/client.js", import.meta.url), "utf8");
  assert.match(clientSrc, /data-action="auth-retry-init"/);
});
