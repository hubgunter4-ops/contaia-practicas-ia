// Reparación O — O1: un repintado que lanza no puede matar la carga
// de perfiles.
// En vivo v129 (2026-11-29): la ráfaga de la recarga traía los
// perfiles (200) y «Sin perfil fiscal» duraba ~10 min con silencio
// total en Vercel: la cadena no reintentaba y la UI no se repintaba.
// La cadena no muere por lista vacía (los repros A/F muestran que
// reintenta) ni por getSession colgado (la ráfaga sí hizo 16 fetches):
// muere porque la carga EXITOSA saltaba al catch. notify() es un
// dispatchEvent sin try/catch: un listener que lanza (el repintado
// de la isla en main.js -> refreshHibridoIsland -> update ->
// render) propaga el throw al camino de éxito de cargarPerfiles,
// donde la guarda G bloquea el reintento (la carga ya aplicó) y la
// cadena queda muerta con loaded=true, los perfiles en el almacén
// y la UI sin repintar. El fix contiene el aviso (notify) y el
// repintado (render de la isla): un throw se registra y se sigue,
// y el próximo aviso lo reintenta.
//
import test from "node:test";
import assert from "node:assert/strict";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace, __test as workspaceTest } from "../src/tools/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function instalarFakesO1({ listenerLanza = true } = {}) {
  // Documento falso con semántica de navegador: dispatchEvent invoca
  // a los listeners en orden y propaga el throw del primero que
  // lanza (así lo hace el navegador; el EventTarget de Node, en
  // cambio, re-lanza el error en un nextTick aunque el llamador lo
  // atrape, y rompería el test aunque el fix funcione).
  const listeners = new Map();
  const target = {
    addEventListener: (tipo, fn) => {
      if (!listeners.has(tipo)) listeners.set(tipo, []);
      listeners.get(tipo).push(fn);
    },
    removeEventListener: () => {},
    dispatchEvent: (evento) => {
      for (const fn of listeners.get(evento?.type) || []) fn(evento);
      return true;
    },
  };
  globalThis.document = target;
  let rendersCompletados = 0;
  let lanzamientos = 0;
  let lanzar = listenerLanza;
  // El listener es el repintado de la isla: lanza cuando ya hay
  // perfiles en el almacén (al pintarlos) y completa bien antes.
  target.addEventListener("contaia:tools-updated", () => {
    if (toolsWorkspace.profiles.length > 0 && lanzar) {
      lanzamientos += 1;
      throw new Error("render de la isla roto (simulado)");
    }
    rendersCompletados += 1;
  });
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
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    await sleep(10);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") return ok([{ ...PERFIL_X }, { ...PERFIL_A }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    rendersCompletados: () => rendersCompletados,
    lanzamientos: () => lanzamientos,
    dejarDeLanzar: () => { lanzar = false; },
  };
}

function acortarTiemposO1() {
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(200);
  workspaceTest.establecerPausaColaLargaMs(200);
  workspaceTest.establecerTiempoLimiteCargaPerfilesMs(500);
}

async function limpiarO1() {
  workspaceTest.cancelarReintentoCargaPerfiles();
  workspaceTest.restablecerEscalonReintentoCargaMs();
  workspaceTest.restablecerPausaReanudacionCadenaMs();
  workspaceTest.restablecerPausaColaLargaMs();
  workspaceTest.restablecerTiempoLimiteCargaPerfilesMs();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.fetch;
}

// --- O1a. El aviso contenido: la carga exitosa no rechaza aunque el
// listener lance, y el repintado se recupera en el próximo aviso. ---

test("recarga O: un listener que lanza no rompe la carga exitosa de perfiles", async () => {
  const fakes = instalarFakesO1();
  acortarTiemposO1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    // Con el código anterior esta carga RECHAZA (el throw del
    // listener salta al catch de cargarPerfiles) y la cadena muere.
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, true, "la carga exitosa asienta aunque el listener lance");
    assert.equal(toolsWorkspace.profiles.length, 2, "los perfiles quedan en el almacén");
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL_X.id, "la selección queda aplicada");
    assert.ok(fakes.lanzamientos() >= 1, "el listener lanzó al menos una vez durante la carga");
    assert.equal(
      workspaceTest.reintentoCargaPendiente(),
      false,
      "la cadena no se rearma por un fallo del aviso: el éxito manda",
    );
    // El repintado se recupera en el próximo aviso: el listener deja
    // de lanzar y la siguiente carga lo completa.
    const antes = fakes.rendersCompletados();
    fakes.dejarDeLanzar();
    await loadToolsWorkspace();
    assert.ok(
      fakes.rendersCompletados() > antes,
      "tras el fallo del aviso, el próximo aviso repinta la UI",
    );
    assert.equal(toolsWorkspace.loaded, true);
    assert.equal(toolsWorkspace.profiles.length, 2);
  } finally {
    await limpiarO1();
  }
});

// --- O1b. El repintado contenido: un update() con el render roto no
// lanza fuera de la isla y el HTML anterior se conserva hasta que el
// próximo update() lo reintenta. ---

function fakeHost() {
  return {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren: function () { this.innerHTML = ""; },
  };
}

test("recarga O: un repintado roto no lanza fuera de update() y se reintenta", async () => {
  const host = fakeHost();
  // El montaje arranca sin perfiles («Sin perfil fiscal»): el
  // repintado que se rompe es el que trae los perfiles después.
  const capabilities = {
    getFiscalProfiles: () => [],
    getSelectedProfileId: () => "",
    getCurrentUser: () => ({ ...USUARIO }),
  };
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities });
  const htmlMontaje = host.innerHTML;
  assert.ok(htmlMontaje.length > 0, "el montaje pinta");
  assert.ok(!htmlMontaje.includes(RFC_X), "el montaje sin perfiles no muestra el RFC");
  try {
    // El repintado se rompe (la capacidad lanza al leer los perfiles).
    capabilities.getFiscalProfiles = () => { throw new Error("lectura de perfiles rota (simulada)"); };
    assert.doesNotThrow(
      () => instance.update(),
      "un render roto no debe lanzar fuera de update() (mataría el aviso tools-updated)",
    );
    assert.equal(host.innerHTML, htmlMontaje, "el HTML anterior se conserva mientras el repintado falla");
    // Al arreglarse la capacidad, el próximo update() repinta.
    capabilities.getFiscalProfiles = () => [{ id: PERFIL_X.id, name: PERFIL_X.legal_name, rfc: RFC_X, regimen: "601" }];
    capabilities.getSelectedProfileId = () => PERFIL_X.id;
    instance.update();
    assert.notEqual(host.innerHTML, htmlMontaje, "el próximo update() repinta tras el fallo");
    assert.ok(host.innerHTML.includes(RFC_X), "el repintado muestra el RFC del perfil");
  } finally {
    await instance.destroy("navigation");
  }
});
