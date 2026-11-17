// ContaIA · Bloque 63: bloqueo de navegación no deseada y remitente
// de confianza en los IPC.
//
// La ventana solo navega dentro del origen local de la app (servidor
// en 127.0.0.1 o, en desarrollo, CONTAIA_DESKTOP_URL). Lo externo
// http(s) se desvía al navegador del sistema y cualquier otro esquema
// se deniega. Los IPC solo aceptan remitentes cuyo frame cargó desde
// ese mismo origen (segunda capa tras will-navigate).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyNavigation, isTrustedSenderOrigin } from "../electron/navigation.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronDir = path.join(repoRoot, "electron");
const LOCAL = ["http://127.0.0.1:54321"];
const DEV = ["http://localhost:3000"];

test("navegación: el origen local y el de desarrollo están permitidos", () => {
  assert.equal(classifyNavigation("http://127.0.0.1:54321/", LOCAL), "allow");
  assert.equal(classifyNavigation("http://127.0.0.1:54321/polizas", LOCAL), "allow");
  assert.equal(classifyNavigation("http://127.0.0.1:54321/api/health", LOCAL), "allow");
  assert.equal(classifyNavigation("http://localhost:3000/herramientas", DEV), "allow");
});

test("navegación: el origen se compara sin la ruta (una URL con ruta en la lista no ensancha el permiso)", () => {
  assert.equal(classifyNavigation("http://127.0.0.1:54321/cualquiera", ["http://127.0.0.1:54321/base"]), "allow");
  assert.equal(classifyNavigation("http://127.0.0.1:9999/", LOCAL), "external", "otro puerto es otro origen");
  assert.equal(classifyNavigation("https://127.0.0.1:54321/", LOCAL), "external", "otro esquema es otro origen");
});

test("navegación: lo externo http(s) se desvía al navegador del sistema", () => {
  assert.equal(classifyNavigation("https://contaia.site/", LOCAL), "external");
  assert.equal(classifyNavigation("http://ejemplo.com/", LOCAL), "external");
  assert.equal(classifyNavigation("https://drive.google.com/file/d/x/preview", LOCAL), "external");
});

test("navegación: cualquier otro esquema o URL rota se deniega", () => {
  assert.equal(classifyNavigation("file:///etc/passwd", LOCAL), "deny");
  assert.equal(classifyNavigation("file://127.0.0.1/etc/passwd", LOCAL), "deny");
  assert.equal(classifyNavigation("javascript:alert(1)", LOCAL), "deny");
  assert.equal(classifyNavigation("data:text/html,<h1>x</h1>", LOCAL), "deny");
  assert.equal(classifyNavigation("about:blank", LOCAL), "deny");
  assert.equal(classifyNavigation("no es una url", LOCAL), "deny");
  assert.equal(classifyNavigation("", LOCAL), "deny");
});

test("ipc: solo el remitente local es de confianza", () => {
  assert.equal(isTrustedSenderOrigin("http://127.0.0.1:54321/", LOCAL), true);
  assert.equal(isTrustedSenderOrigin("http://127.0.0.1:54321/polizas", LOCAL), true);
  assert.equal(isTrustedSenderOrigin("http://localhost:3000/", DEV), true);
  assert.equal(isTrustedSenderOrigin("https://contaia.site/", LOCAL), false);
  assert.equal(isTrustedSenderOrigin("https://127.0.0.1:54321/", LOCAL), false);
  assert.equal(isTrustedSenderOrigin("file:///app.asar/dist/index.html", LOCAL), false);
  assert.equal(isTrustedSenderOrigin("about:blank", LOCAL), false);
  assert.equal(isTrustedSenderOrigin("", LOCAL), false);
  assert.equal(isTrustedSenderOrigin(null, LOCAL), false);
  assert.equal(isTrustedSenderOrigin(undefined, LOCAL), false);
});

test("ipc: main.js cablea will-navigate y la validación de remitente sin duplicar setWindowOpenHandler", () => {
  const mainJs = readFileSync(path.join(electronDir, "main.js"), "utf8");
  assert.ok(mainJs.includes('webContents.on("will-navigate"'), "falta el handler will-navigate");
  assert.ok(mainJs.includes("classifyNavigation"), "will-navigate debe usar classifyNavigation");
  assert.ok(mainJs.includes("isTrustedSender"), "los IPC deben validar el remitente");
  assert.equal(
    (mainJs.match(/setWindowOpenHandler/g) || []).length,
    1,
    "setWindowOpenHandler debe existir una sola vez (no duplicarlo)",
  );
  for (const channel of [
    "contaia:desktop-info",
    "contaia:license-status",
    "contaia:license-activate",
    "contaia:license-deactivate",
  ]) {
    const at = mainJs.indexOf(channel);
    assert.ok(at > -1, `falta el handler ${channel}`);
    const handler = mainJs.slice(at, at + 600);
    assert.ok(handler.includes("isTrustedSender"), `${channel} debe validar el remitente`);
  }
});
