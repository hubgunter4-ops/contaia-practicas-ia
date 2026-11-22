import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  PWA_CACHE_NAME,
  PWA_MANIFEST_URL,
  PWA_START_URL,
  PWA_SW_SCOPE,
  PWA_SW_URL,
  installButtonHTML,
  iosInstallHintHTML,
  isIOSDevice,
  registerServiceWorker,
  resolvePwaInstallState,
  shouldRegisterServiceWorker,
} from "../src/app/pwa.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (relative) => readFileSync(path.join(root, relative), "utf8");

/** Dimensiones de un PNG desde su cabecera IHDR (sin dependencias). */
function pngSize(relative) {
  const buffer = readFileSync(path.join(root, relative));
  assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${relative} no es un PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const manifest = JSON.parse(readText("public/manifest.webmanifest"));

test("el manifiesto es válido y apunta solo a Herramientas", () => {
  assert.equal(manifest.name, "ContaIA Herramientas");
  assert.equal(manifest.short_name, "ContaIA");
  assert.equal(manifest.start_url, PWA_START_URL);
  assert.equal(manifest.start_url, "/#herramientas");
  assert.equal(manifest.id, "/#herramientas");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#123B43");
  assert.equal(manifest.background_color, "#F5F4EC");
  assert.equal(manifest.lang, "es-MX");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable" && icon.sizes === "512x512"));
});

test("todos los iconos del manifiesto existen y miden lo declarado", () => {
  for (const icon of manifest.icons) {
    const relative = icon.src.replace(/^\//, "");
    assert.ok(existsSync(path.join(root, "public", icon.src.replace(/^\//, ""))), `falta el icono ${icon.src}`);
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.deepEqual(pngSize(`public/${relative}`), { width, height }, icon.src);
  }
});

test("index.html enlaza el manifiesto y declara capacidad de app", () => {
  const html = readText("public/index.html");
  assert.match(html, new RegExp(`<link rel="manifest" href="${PWA_MANIFEST_URL.replace(/\//g, "\\/")}"`));
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /mobile-web-app-capable/);
});

test("el service worker existe, versiona su caché y nunca cachea API, descargas, tokens ni XML", () => {
  const sw = readText("public/sw.js");
  assert.match(sw, new RegExp(`CACHE_NAME = "${PWA_CACHE_NAME}"`));
  assert.match(sw, /\/api/);
  assert.match(sw, /\/downloads/);
  assert.match(sw, /\.xml/);
  assert.match(sw, /token/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  // La cáscara precacheada es solo herramientas: nada de cursos.
  assert.doesNotMatch(sw, /course\.js/);
  assert.doesNotMatch(sw, /classroom/);
  assert.doesNotMatch(sw, /docs\/curso/);
  assert.doesNotMatch(sw, /knowledge-data/);
  assert.match(sw, /"\/"/);
  assert.match(sw, /"\/src\/main\.js"/);
});

test("isIOSDevice detecta iPhone/iPad y no otros", () => {
  assert.equal(isIOSDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), true);
  assert.equal(isIOSDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), true);
  assert.equal(isIOSDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), false);
  assert.equal(isIOSDevice(""), false);
  assert.equal(isIOSDevice(), false);
});

test("shouldRegisterServiceWorker exige contexto seguro o localhost", () => {
  assert.equal(shouldRegisterServiceWorker({ secureContext: true, serviceWorkerInNavigator: true, hostname: "contaia.site" }), true);
  assert.equal(shouldRegisterServiceWorker({ secureContext: true, serviceWorkerInNavigator: true, hostname: "localhost" }), true);
  assert.equal(shouldRegisterServiceWorker({ secureContext: false, serviceWorkerInNavigator: true, hostname: "localhost" }), true);
  assert.equal(shouldRegisterServiceWorker({ secureContext: false, serviceWorkerInNavigator: true, hostname: "127.0.0.1" }), true);
  assert.equal(shouldRegisterServiceWorker({ secureContext: false, serviceWorkerInNavigator: true, hostname: "192.168.1.10" }), false);
  assert.equal(shouldRegisterServiceWorker({ secureContext: true, serviceWorkerInNavigator: false, hostname: "contaia.site" }), false);
  assert.equal(shouldRegisterServiceWorker({}), false);
});

test("resolvePwaInstallState: botón solo con prompt, pista solo en iOS, nada ya instalada", () => {
  assert.deepEqual(resolvePwaInstallState({ hasPrompt: true }), { canInstall: true, showIosHint: false, isStandalone: false });
  assert.deepEqual(resolvePwaInstallState({ hasPrompt: true, isStandalone: true }), { canInstall: false, showIosHint: false, isStandalone: true });
  assert.deepEqual(resolvePwaInstallState({ isIOS: true }), { canInstall: false, showIosHint: true, isStandalone: false });
  assert.deepEqual(resolvePwaInstallState({ isIOS: true, isStandalone: true }), { canInstall: false, showIosHint: false, isStandalone: true });
  assert.deepEqual(resolvePwaInstallState({}), { canInstall: false, showIosHint: false, isStandalone: false });
  assert.ok(Object.isFrozen(resolvePwaInstallState({ hasPrompt: true })));
});

test("installButtonHTML solo muestra el botón con prompt; la pista iOS solo en iOS", () => {
  const html = installButtonHTML(resolvePwaInstallState({ hasPrompt: true }));
  assert.match(html, /Instalar app/);
  assert.match(html, /data-action="pwa-install"/);
  assert.equal(installButtonHTML(resolvePwaInstallState({})), "");
  assert.equal(installButtonHTML(resolvePwaInstallState({ isIOS: true })), "");
  assert.match(iosInstallHintHTML(resolvePwaInstallState({ isIOS: true })), /Añadir a pantalla de inicio/);
  assert.equal(iosInstallHintHTML(resolvePwaInstallState({})), "");
});

test("registerServiceWorker registra en /sw.js con alcance / y nunca lanza", async () => {
  let calledWith = null;
  const fake = {
    serviceWorker: {
      register: async (url, options) => {
        calledWith = { url, options };
        return { scope: "/" };
      },
    },
  };
  assert.deepEqual(await registerServiceWorker(fake), { scope: "/" });
  assert.deepEqual(calledWith, { url: PWA_SW_URL, options: { scope: PWA_SW_SCOPE } });
  assert.equal(await registerServiceWorker({ serviceWorker: { register: async () => { throw new Error("no"); } } }), null);
  assert.equal(await registerServiceWorker({}), null);
  assert.equal(await registerServiceWorker(null), null);
});
