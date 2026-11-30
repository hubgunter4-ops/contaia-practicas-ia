// Reparación P — P1: la isla visible quedaba huérfana en la recarga.
//
// En vivo v131 (2026-11-30): la recarga dejaba «Sin perfil fiscal»
// ~10 min con la cadena muerta y silencio total en Vercel, aunque la
// ráfaga trajo los perfiles (200). La cadena no moría: loaded=true con
// los perfiles en el almacén. Moría el REPINTADO: render() sustituye
// app.innerHTML y recrea el host en cada llamada, así que el
// sincronizador destruye el gestor anterior y vuelve a montar; el
// `await clearSession("host-replaced")` dejaba el puntero a null y, en
// esa ventana, el manejador de auth llamaba a render() y luego a
// refreshHibridoIsland(), que al ver el gestor a null volvía a llamar a
// render(): un segundo sync creaba un segundo gestor sobre el host nuevo
// y el primero, al reanudarse, sobrescribía el puntero con un gestor
// montado en el host ya desprendido. Los update() iban al host
// desprendido y la isla visible no se repintaba jamás. Solo una
// navegación, que vuelve a montar todo, la recuperaba. El syncId
// existía pero se incrementaba DESPUÉS del await y no se leía nunca.
//
// El fix vive en src/app/sincronizar-isla-hibrido.js (extraído de
// main.js, que no es importable en Node): el id se toma ANTES del await
// y al reanudarse se comprueba, junto con que el host capturado siga
// siendo el vivo. Estos tests manejan el sincronizador REAL con el
// manager REAL, la isla REAL y el workspace de herramientas REAL,
// reproduciendo el régimen de la recarga (arranque + evento de auth).
import test from "node:test";
import assert from "node:assert/strict";
import { crearSincronizadorIslaHibrido } from "../src/app/sincronizar-isla-hibrido.js";
import { createIslandManager } from "../src/app/island-manager.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  loadToolsWorkspace,
  toolsWorkspace,
  resetToolsWorkspace,
  __test as workspaceTest,
} from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace } from "../src/tablas-hibrido/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function fakeHost() {
  return {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren() { this.innerHTML = ""; },
  };
}

// Espera con condición (no un sueño fijo): el host debe mostrar el
// perfil en cuanto la carga complete.
async function esperarCondicion(condicion, { limiteMs = 5000 } = {}) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    if (condicion()) return true;
    await sleep(25);
  }
  return condicion();
}

function instalarFakesP1() {
  let hostVivo = null;
  const listeners = new Map();
  const documento = {
    addEventListener: (tipo, fn) => {
      if (!listeners.has(tipo)) listeners.set(tipo, []);
      listeners.get(tipo).push(fn);
    },
    removeEventListener: () => {},
    dispatchEvent: (evento) => {
      for (const fn of listeners.get(evento?.type) || []) fn(evento);
      return true;
    },
    querySelector: (sel) => (sel === "[data-hibrido-island-host]" ? hostVivo : null),
  };
  globalThis.document = documento;
  const fakeClient = {
    auth: {
      getSession: async () => {
        await sleep(5);
        return { data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            await sleep(5);
            return {
              data: { state: { selectedProfileId: PERFIL_X.id }, schema_version: "1", updated_at: new Date().toISOString() },
              error: null,
            };
          },
        }),
      }),
    }),
  };
  globalThis.window = { __contaiaAuth: { client: fakeClient, user: { ...USUARIO } } };
  const almacenamiento = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (almacenamiento.has(k) ? almacenamiento.get(k) : null),
    setItem: (k, v) => almacenamiento.set(k, String(v)),
    removeItem: (k) => almacenamiento.delete(k),
  };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    // Los perfiles tardan (la ráfaga de la recarga): el montaje pinta
    // antes de que lleguen, como en vivo.
    if (recurso === "profiles") await sleep(200);
    else await sleep(5);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") return ok([{ ...PERFIL_X }, { ...PERFIL_A }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  let seccion = "hibrido";
  const sincronizador = crearSincronizadorIslaHibrido({
    consultarHost: () => documento.querySelector("[data-hibrido-island-host]"),
    seccion: () => seccion,
    crearGestor: (host) => createIslandManager({
      host,
      registry: {
        has: (id) => id === "hibrido",
        load: async (id) => {
          if (id !== "hibrido") throw new Error(`isla desconocida: ${id}`);
          return { mountIsland };
        },
      },
      session: { storage: globalThis.sessionStorage, hasSession: true },
      capabilitiesFor: () => ({
        getAnalysis: () => null,
        getJournalDrafts: () => [],
        getLedgerEntries: () => [],
        getReconciliationResults: () => [],
        getFiscalProfiles: () => toolsWorkspace.profiles.map((p) => ({
          id: p.id, name: p.legal_name, rfc: p.rfc, regimen: p.tax_regime,
        })),
        getSelectedProfileId: () => toolsWorkspace.selectedProfileId,
        getCurrentUser: () => ({ ...USUARIO }),
        getAccountLabel: (id) => id,
        getAccessToken: async () => "",
        fetchPagos: async () => ({ ok: false, status: 404, json: async () => ({}) }),
        onAssistantSend: () => {},
        onAssistantCancel: () => {},
      }),
    }),
    perfilesCargados: () => toolsWorkspace.loaded,
    cargarPerfiles: loadToolsWorkspace,
    alFallarMontaje: (host) => { host.innerHTML = "<p>error de montaje</p>"; },
    repintar: () => render(),
  });
  // El aviso tools-updated (main.js: el listener repinta la isla).
  documento.addEventListener("contaia:tools-updated", () => {
    sincronizador.refrescar();
  });
  function render() {
    // Como renderView() en main.js: app.innerHTML se sustituye y el
    // host se recrea en cada render().
    hostVivo = fakeHost();
    void sincronizador.sincronizar();
  }
  // Manejador de auth (main.js): recarga perfiles, renderiza y repinta.
  function onAuthUpdated() {
    if (!toolsWorkspace.loaded) void loadToolsWorkspace();
    render();
    sincronizador.refrescar();
  }
  return {
    sincronizador,
    render,
    onAuthUpdated,
    hostVisible: () => hostVivo,
    cambiarSeccion: (nueva) => { seccion = nueva; },
    limpiar: async () => {
      seccion = "tools";
      await sincronizador.sincronizar();
      resetTablasHibridoWorkspace();
      resetToolsWorkspace();
      workspaceTest.cancelarReintentoCargaPerfiles();
      delete globalThis.document;
      delete globalThis.window;
      delete globalThis.fetch;
      delete globalThis.sessionStorage;
    },
  };
}

// --- P1a. La recarga: el host visible muestra el perfil cuando la
// carga completa, aunque el montaje pintara antes sin perfiles. ---
// Con el algoritmo viejo este test falla: el host se queda en «Sin
// perfil fiscal» con loaded=true y 2 perfiles en el almacén (la isla
// huérfana; ver /tmp/p1-repro.mjs, ALGORITMO=viejo).

test("recarga P: tras la recarga el host visible muestra el perfil cuando la carga completa", async () => {
  const entorno = instalarFakesP1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    entorno.render();
    await sleep(10);
    entorno.onAuthUpdated();
    const llego = await esperarCondicion(() => (entorno.hostVisible()?.innerHTML || "").includes(RFC_X));
    assert.equal(toolsWorkspace.loaded, true, "la carga completa");
    assert.equal(toolsWorkspace.profiles.length, 2, "los perfiles quedan en el almacén");
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL_X.id, "la selección queda aplicada");
    assert.ok(llego, "el host visible muestra el RFC del perfil tras la carga (no se queda huérfano)");
    assert.ok(
      !(entorno.hostVisible()?.innerHTML || "").includes("Sin perfil fiscal"),
      "el host visible ya no muestra «Sin perfil fiscal»",
    );
  } finally {
    await entorno.limpiar();
  }
});

// --- P1b. La navegación (la vía de recuperación de v131) vuelve a
// montar la isla y la pinta con los perfiles ya en el almacén. ---

test("recarga P: salir de la sección y volver vuelve a montar la isla con el perfil", async () => {
  const entorno = instalarFakesP1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    entorno.render();
    await sleep(10);
    entorno.onAuthUpdated();
    assert.ok(
      await esperarCondicion(() => (entorno.hostVisible()?.innerHTML || "").includes(RFC_X)),
      "primero la recarga deja el perfil visible",
    );
    // Aprende → Herramientas: salir destruye la isla y volver monta
    // de nuevo, con los perfiles ya cargados (sin pedirlos otra vez).
    entorno.cambiarSeccion("tools");
    await entorno.sincronizador.sincronizar();
    entorno.cambiarSeccion("hibrido");
    entorno.render();
    assert.ok(
      await esperarCondicion(() => (entorno.hostVisible()?.innerHTML || "").includes(RFC_X)),
      "al volver, el remontaje pinta el perfil desde el almacén",
    );
  } finally {
    await entorno.limpiar();
  }
});
