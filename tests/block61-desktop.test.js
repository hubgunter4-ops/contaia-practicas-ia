// ContaIA · Bloque 61: app de escritorio con Electron (carcasa).
// Cubre solo lo que corre en Node: la configuración (origen de la API
// y URL de desarrollo), la clasificación de conectividad y los mensajes
// honestos, el estado de la ventana y la resolución de rutas del
// servidor local (estático vs proxy /api/*). El arranque real de la
// app y el empaquetado se verifican a mano (BLOCK61.md) y el
// instalador de Windows se construye en CI.
import test from "node:test";
import assert from "node:assert/strict";
import {
  APP_ID,
  APP_NAME,
  DEFAULT_API_BASE,
  DESKTOP_VERSION,
  resolveApiBase,
  resolveDesktopUrl,
} from "../electron/config.js";
import {
  DEFAULT_API_BASE as CONNECTIVITY_API_BASE,
  OFFLINE_MESSAGE,
  SERVER_UNREACHABLE_MESSAGE,
  classifyConnectivity,
  connectivityBannerText,
  getDesktopInfo,
  isDesktopEnvironment,
  isOnlineConnectivity,
  serverFeatureMessage,
} from "../src/app/connectivity.js";
import {
  DEFAULT_BOUNDS,
  clampBounds,
  loadWindowState,
  saveWindowState,
} from "../electron/window-state.js";
import { resolveDesktopPath, resolveDesktopRedirect, shouldProxyApi } from "../electron/static-server.js";
import { CONTENT_SECURITY_POLICY as DESKTOP_CSP } from "../electron/security-headers.js";
import { CONTENT_SECURITY_POLICY as WEB_CSP } from "../src/security/headers.js";
import {
  DESKTOP_EXCLUDED_SECTIONS,
  DESKTOP_TOOL_SECTIONS,
  desktopSectionFor,
  desktopToolClassSection,
  isDesktopExcludedSection,
  isDesktopToolSection,
} from "../src/app/desktop-scope.js";
import { renderInterestForm } from "../src/landing/signup-form.js";

test("alcance de escritorio: las secciones del aula se redirigen a las herramientas", () => {
  // Las 9 herramientas + el centro: cfdi, advisor (Nora), conciliación,
  // pólizas, libro diario, DIOT, papeles, monitor y nómina.
  for (const section of ["tools", "cfdi", "advisor", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "payroll"]) {
    assert.equal(isDesktopToolSection(section), true, section);
    assert.equal(desktopSectionFor(section), section, section);
  }
  assert.equal(DESKTOP_TOOL_SECTIONS.size, 10);
  // El aula: course (aula y clases), lab (prácticas) y study (estudio).
  for (const section of ["course", "lab", "study"]) {
    assert.equal(isDesktopExcludedSection(section), true, section);
    assert.equal(desktopSectionFor(section), "tools", section);
  }
  assert.equal(DESKTOP_EXCLUDED_SECTIONS.size, 3);
  // Un valor que no es texto nunca abre una vista desconocida.
  assert.equal(desktopSectionFor(""), "tools");
  assert.equal(desktopSectionFor(null), "tools");
  assert.equal(desktopSectionFor(undefined), "tools");
});

test("alcance de escritorio: una clase de herramienta abre la herramienta misma", () => {
  assert.equal(desktopToolClassSection("cfdi"), "cfdi");
  assert.equal(desktopToolClassSection("payroll"), "payroll");
  assert.equal(desktopToolClassSection("monitor"), "monitor");
  assert.equal(desktopToolClassSection("course"), "tools");
  assert.equal(desktopToolClassSection(""), "tools");
  assert.equal(desktopToolClassSection(null), "tools");
});

test("formulario de interés: en escritorio no ofrece la ruta Aprende", () => {
  const web = renderInterestForm();
  assert.match(web, /value="curso"/);
  assert.match(web, /ContaIA Aprende/);
  const desktop = renderInterestForm({ desktop: true });
  assert.doesNotMatch(desktop, /value="curso"/);
  assert.doesNotMatch(desktop, /ContaIA Aprende/);
  assert.match(desktop, /value="cfdi"/);
  assert.match(desktop, /value="asistente"/);
});

test("la CSP del servidor de escritorio es idéntica a la de la web", () => {
  // electron/security-headers.js es una copia de
  // src/security/headers.js (el import relativo escaparía del asar en
  // la app instalada). Si cambia la CSP en la web, este test obliga a
  // cambiarla también en el escritorio.
  assert.equal(DESKTOP_CSP, WEB_CSP);
});

test("la versión de escritorio es 0.2.1 y la identidad es contaia.site", () => {
  // Bloque 63: 0.2.1 (fuses, MSIX, will-navigate, CSP meta, blindaje IPC).
  assert.equal(DESKTOP_VERSION, "0.2.1");
  assert.equal(APP_ID, "site.contaia.desktop");
  assert.equal(APP_NAME, "ContaIA");
  assert.equal(DEFAULT_API_BASE, "https://contaia.site");
  assert.equal(CONNECTIVITY_API_BASE, "https://contaia.site");
});

test("resolveApiBase: predeterminado, variable local y valores inválidos", () => {
  assert.equal(resolveApiBase({}), "https://contaia.site");
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "https://staging.contaia.site/" }), "https://staging.contaia.site");
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "http://localhost:3000" }), "http://localhost:3000");
  // Sin esquema, con ruta, con otro protocolo o vacío: se ignora y se
  // usa el predeterminado; el arranque nunca se rompe por la variable.
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "contaia.site" }), "https://contaia.site");
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "https://contaia.site/api" }), "https://contaia.site");
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "file:///tmp" }), "https://contaia.site");
  assert.equal(resolveApiBase({ CONTAIA_API_BASE: "  " }), "https://contaia.site");
});

test("resolveDesktopUrl: solo http(s) y solo para desarrollo", () => {
  assert.equal(resolveDesktopUrl({}), "");
  assert.equal(resolveDesktopUrl({ CONTAIA_DESKTOP_URL: "http://localhost:3000" }), "http://localhost:3000");
  assert.equal(resolveDesktopUrl({ CONTAIA_DESKTOP_URL: "file:///tmp/index.html" }), "");
  assert.equal(resolveDesktopUrl({ CONTAIA_DESKTOP_URL: "localhost:3000" }), "");
});

test("classifyConnectivity: offline manda, luego el servidor, luego online", () => {
  assert.equal(classifyConnectivity({ navigatorOnline: false, healthOk: true }), "offline");
  assert.equal(classifyConnectivity({ navigatorOnline: false, healthOk: false }), "offline");
  assert.equal(classifyConnectivity({ navigatorOnline: true, healthOk: false }), "unreachable");
  assert.equal(classifyConnectivity({ navigatorOnline: true, healthOk: true }), "online");
  // Sin comprobación aún (al arrancar): si el navegador dice que hay
  // red, se asume online hasta que la comprobación diga lo contrario.
  assert.equal(classifyConnectivity({ navigatorOnline: true, healthOk: null }), "online");
  assert.equal(classifyConnectivity({ navigatorOnline: undefined, healthOk: undefined }), "online");
  assert.equal(isOnlineConnectivity("online"), true);
  assert.equal(isOnlineConnectivity("offline"), false);
  assert.equal(isOnlineConnectivity("unreachable"), false);
});

test("los mensajes de conectividad son honestos y en español", () => {
  assert.match(OFFLINE_MESSAGE, /Sin conexión a internet/);
  assert.match(OFFLINE_MESSAGE, /contaia\.site/);
  assert.match(SERVER_UNREACHABLE_MESSAGE, /No se puede contactar con contaia\.site/);
  assert.equal(connectivityBannerText("online"), "");
  assert.match(connectivityBannerText("offline"), /herramientas locales funcionan/);
  assert.match(connectivityBannerText("unreachable"), /herramientas locales funcionan/);
  assert.match(serverFeatureMessage("auth"), /inicio de sesión necesita internet/);
  assert.match(serverFeatureMessage("cfdi-validate"), /validación de CFDI ante el SAT necesita internet/);
  assert.match(serverFeatureMessage("nora-gateway"), /tutor local/);
  assert.match(serverFeatureMessage("persistence-sync"), /se sincronizarán/);
});

test("getDesktopInfo: solo existe cuando el preload expuso el puente", () => {
  assert.equal(getDesktopInfo({}), null);
  assert.equal(getDesktopInfo({ CONTAIA_DESKTOP: { isDesktop: false } }), null);
  assert.equal(isDesktopEnvironment({}), false);
  assert.deepEqual(getDesktopInfo({ CONTAIA_DESKTOP: { isDesktop: true, version: "0.2.0", apiBase: "https://contaia.site" } }), {
    isDesktop: true,
    version: "0.2.0",
    apiBase: "https://contaia.site",
    // Beta: sin isBeta en el puente, es false (build de release).
    isBeta: false,
  });
  assert.equal(isDesktopEnvironment({ CONTAIA_DESKTOP: { isDesktop: true } }), true);
  // Sin apiBase, se usa el predeterminado.
  assert.equal(getDesktopInfo({ CONTAIA_DESKTOP: { isDesktop: true } }).apiBase, "https://contaia.site");
});

const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }];

test("clampBounds: límites sanos y visibles pasan; el resto vuelve al predeterminado", () => {
  assert.deepEqual(clampBounds({ x: 100, y: 100, width: 1280, height: 800 }, displays), { x: 100, y: 100, width: 1280, height: 800 });
  assert.deepEqual(clampBounds({ width: 1280, height: 800 }, displays), { width: 1280, height: 800 });
  // Fuera de todas las pantallas (monitor desconectado): predeterminado.
  assert.deepEqual(clampBounds({ x: 5000, y: 0, width: 1280, height: 800 }, displays), { ...DEFAULT_BOUNDS });
  // Demasiado pequeña, sin tamaño o basura: predeterminado.
  assert.deepEqual(clampBounds({ x: 0, y: 0, width: 100, height: 100 }, displays), { ...DEFAULT_BOUNDS });
  assert.deepEqual(clampBounds(null, displays), { ...DEFAULT_BOUNDS });
  assert.deepEqual(clampBounds("1280x800", displays), { ...DEFAULT_BOUNDS });
  assert.deepEqual(clampBounds({ x: 0, y: 0, width: Number.NaN, height: 800 }, displays), { ...DEFAULT_BOUNDS });
});

test("loadWindowState / saveWindowState: toleran archivo ausente o corrupto", () => {
  assert.deepEqual(loadWindowState(() => ""), { ...DEFAULT_BOUNDS });
  assert.deepEqual(loadWindowState(() => { throw new Error("sin archivo"); }), { ...DEFAULT_BOUNDS });
  assert.deepEqual(loadWindowState(() => "esto no es json"), { ...DEFAULT_BOUNDS });
  assert.deepEqual(loadWindowState(() => JSON.stringify({ bounds: { x: 50, y: 50, width: 1200, height: 800 } })), { x: 50, y: 50, width: 1200, height: 800 });
  let written = "";
  assert.equal(saveWindowState((text) => { written = text; }, { x: 10, y: 20, width: 1280, height: 800 }), true);
  assert.deepEqual(JSON.parse(written), { bounds: { x: 10, y: 20, width: 1280, height: 800 } });
  assert.equal(saveWindowState(() => { throw new Error("disco lleno"); }, { width: 1280, height: 800 }), false);
  assert.equal(saveWindowState(() => {}, null), false);
});

test("shouldProxyApi: solo /api/* va al servidor", () => {
  assert.equal(shouldProxyApi("/api/health"), true);
  assert.equal(shouldProxyApi("/api/cfdi/validar"), true);
  assert.equal(shouldProxyApi("/api"), true);
  assert.equal(shouldProxyApi("/"), false);
  assert.equal(shouldProxyApi("/src/main.js"), false);
  assert.equal(shouldProxyApi("/api-docs"), false);
});

test("resolveDesktopRedirect: las dos redirecciones permanentes de vercel.json", () => {
  assert.equal(resolveDesktopRedirect("/descripcion/asistente-ia"), "/descripcion/asistente");
  assert.equal(resolveDesktopRedirect("/descripcion/papeles"), "/descripcion/papeles-trabajo");
  assert.equal(resolveDesktopRedirect("/descripcion/cfdi"), "");
  assert.equal(resolveDesktopRedirect("/no-existe"), "");
});

test("resolveDesktopPath: rutas públicas a dist/, API y escapes fuera", () => {
  assert.equal(resolveDesktopPath("/"), "index.html");
  assert.equal(resolveDesktopPath("/registro"), "index.html");
  assert.equal(resolveDesktopPath("/descripcion/cfdi"), "index.html");
  assert.equal(resolveDesktopPath("/descripcion/cfdi/"), "index.html");
  assert.equal(resolveDesktopPath("/descripcion/no-existe"), "");
  assert.equal(resolveDesktopPath("/src/main.js"), "src/main.js");
  assert.equal(resolveDesktopPath("/src/sat-catalogs/catalogs.js"), "src/sat-catalogs/catalogs.js");
  assert.equal(resolveDesktopPath("/vendor/cfdi-parser.js"), "vendor/cfdi-parser.js");
  assert.equal(resolveDesktopPath("/brand/contaia-logo-64.png"), "brand/contaia-logo-64.png");
  assert.equal(resolveDesktopPath("/tutor-config.js"), "tutor-config.js");
  assert.equal(resolveDesktopPath("/favicon.svg"), "favicon.svg");
  // Alcance (Bloque 61): la app es solo herramientas — las lecciones
  // del curso y los vídeos de clases NO se sirven en escritorio,
  // aunque existan en dist/ para la web.
  assert.equal(resolveDesktopPath("/docs/curso/modulo-01/README.md"), "");
  assert.equal(resolveDesktopPath("/videos/clase-01.mp4"), "");
  assert.equal(resolveDesktopPath("/api/health"), "");
  assert.equal(resolveDesktopPath("/api/cfdi/validar"), "");
  assert.equal(resolveDesktopPath("/no-existe"), "");
  assert.equal(resolveDesktopPath("/polizas"), "");
  assert.equal(resolveDesktopPath("/herramientas"), "");
  assert.equal(resolveDesktopPath("/descripcion/asistente-ia"), "");
  assert.equal(resolveDesktopPath("/descripcion/papeles"), "");
  // Intentos de salir de dist/: se rechazan.
  assert.equal(resolveDesktopPath("/src/../../package.json"), "");
  assert.equal(resolveDesktopPath("/%2e%2e/%2e%2e/package.json"), "");
  assert.equal(resolveDesktopPath("//etc/passwd"), "");
});
