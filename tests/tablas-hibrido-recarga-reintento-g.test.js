// Reparación G — Recarga: con peticiones /api/tools LENTAS el perfil
// tardaba ~70 s–2 min en aparecer tras recargar (Paso 8,
// re-verificación con v109), aunque la primera carga completara sus
// perfiles a ~16 s.
//
// Causa (src/tools/workspace.js): el guarda de secuencia de la
// Reparación F descartaba el éxito de una carga cuando otra más nueva
// había ARRANCADO mientras volaba. Con T por recurso, cada peldaño de
// la cadena (2, 7, 17, 37, 67 s) descartaba el éxito anterior y el
// perfil solo podía aparecer en el peldaño cuyo hueco hasta el
// siguiente superara T. Además la carga vaciaba los perfiles al
// empezar cada intento (repintaba "Sin perfil fiscal") y solo avisaba
// tras las alertas y vencimientos (una segunda T en serie).
//
// La corrección: el éxito nunca se descarta por haber arrancado una
// carga más nueva — solo se descarta una carga más antigua que una
// que ya aplicó (su selección guardada puede ser anterior) —, no se
// vacían los perfiles al empezar un intento, se avisa en cuanto hay
// perfiles (antes de alerts/deadlines) y un fallo solo vacía y rearma
// cuando ninguna otra carga aplicó durante su vuelo. El reset
// (cierre de sesión o cambio de ámbito) invalida las cargas en vuelo
// del episodio anterior: sin eso, una carga lenta del usuario
// anterior reaparecería tras el cambio.
//
// Estos tests fijan, con la línea de tiempo real de una recarga y la
// cadena de producción, que el perfil se adopta en la primera carga
// y que el reset invalida lo anterior.

import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace, tablasHibridoState } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { __test as workspaceTest } from "../src/tools/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC = "XAXX010101000";
const PERFIL = { id: "perfil-paso8", legal_name: "Empresa Prueba Paso 8", rfc: RFC, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function capturingHost() {
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
    replaceChildren: function (...nodes) { this.innerHTML = nodes.length ? nodes.map(String).join("") : ""; },
    handlers,
  };
  return host;
}

function installFakes({ toolsDelayMs = 300 } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  const fakeClient = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { state: { selectedProfileId: PERFIL.id }, schema_version: "1", updated_at: new Date().toISOString() }, error: null }),
        }),
      }),
    }),
  };
  globalThis.window = { __contaiaAuth: { client: null, user: null } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    await sleep(toolsDelayMs);
    const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
    if (recurso === "profiles") return ok([{ ...PERFIL }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return {
    target, fakeClient,
    setClient() { globalThis.window.__contaiaAuth = { client: fakeClient, user: null }; },
    setUser() { globalThis.window.__contaiaAuth = { client: fakeClient, user: { ...USUARIO } }; },
  };
}

function registryConRetraso(importDelayMs) {
  let islandModule = null;
  return {
    has: (id) => id === "hibrido",
    load: async () => {
      await sleep(importDelayMs);
      if (!islandModule) islandModule = { mountIsland };
      return islandModule;
    },
  };
}

// Simula la recarga real (igual que el test F): primer render antes
// del cliente, initializeAuthClient lento, manejador de auth que
// carga perfiles al resolverse la sesión, y la cadena de reintentos
// de workspace.js corriendo sola.
async function simularRecargaReal({
  importDelayMs = 150, configDelayMs = 200, vendorDelayMs = 500, getSessionDelayMs = 100,
  toolsDelayMs = 300,
} = {}) {
  const fakes = installFakes({ toolsDelayMs });
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  saveTablasHibridoSession(storage, {
    template: "pagos", columns: [], period: "2026",
    clientId: PERFIL.id,
    pagos: {
      sesion: { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL.id, tipo: "sesion" },
      sesiones: { [PERFIL.id]: [{ id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL.id, tipo: "sesion" }] },
      pestana: "detalle", filtro: "todas", operacionDetalle: null,
      validacionesActivas: {},
      carga: { estado: "lista", procesados: 15, total: 15, modelo: { complementos: new Array(15).fill({}), operaciones: new Array(11).fill({}), documentos: new Array(10).fill({}) }, errores: [], error: "" },
    },
  });

  let manager = null;
  let host = null;
  const registry = registryConRetraso(importDelayMs);
  const refreshHibridoIsland = () => (manager ? manager.update() : false);
  fakes.target.addEventListener("contaia:tools-updated", () => { refreshHibridoIsland(); });
  fakes.target.addEventListener("contaia:auth-updated", (event) => {
    const user = event.detail?.user || null;
    if (!user) return;
    if (!toolsWorkspace.loaded) void loadToolsWorkspace();
    refreshHibridoIsland();
  });
  const syncHibridoIsland = async () => {
    const nextHost = capturingHost();
    if (manager && host === nextHost) return;
    const previous = manager;
    manager = null;
    host = nextHost;
    if (previous) {
      await previous.clearSession("host-replaced");
      previous.dispose();
    }
    const created = createIslandManager({
      host,
      registry,
      session: { storage, hasSession: true },
      capabilitiesFor: () => ({
        getFiscalProfiles: () => toolsWorkspace.profiles.map((p) => ({ id: p.id, name: p.legal_name, rfc: p.rfc, regimen: p.tax_regime })),
        getSelectedProfileId: () => toolsWorkspace.selectedProfileId,
        getCurrentUser: () => globalThis.window.__contaiaAuth?.user || null,
        getAccessToken: async () => TOKEN,
        fetchPagos: async () => ({ ok: false, status: 404, json: async () => ({}) }),
      }),
    });
    manager = created;
    if (!toolsWorkspace.loaded) {
      void loadToolsWorkspace().then(() => {
        if (manager === created) manager.update();
      });
    }
    try {
      await created.navigate("hibrido", { reason: "navigation" });
    } catch { /* montaje fallido */ }
  };

  void syncHibridoIsland();
  void (async () => {
    await sleep(configDelayMs);
    await sleep(vendorDelayMs);
    fakes.setClient();
    fakes.target.dispatchEvent(new CustomEvent("contaia:auth-updated", { detail: { user: null } }));
    await sleep(getSessionDelayMs);
    fakes.setUser();
    fakes.target.dispatchEvent(new CustomEvent("contaia:auth-updated", { detail: { user: { ...USUARIO } } }));
  })();

  return {
    host: () => host,
    adoptado: () => tablasHibridoState.clientId === PERFIL.id && tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
  };
}

async function limpiar() {
  workspaceTest.cancelarReintentoCargaPerfiles();
  workspaceTest.restablecerEscalonReintentoCargaMs();
  resetToolsWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.fetch;
  delete globalThis.sessionStorage;
}

// --- G1. Con /api/tools lento, el perfil se adopta en la primera carga ---

test("recarga G: con /api/tools lento (15 s por recurso), el perfil se adopta en la primera carga, no en el último peldaño", { timeout: 120000 }, async () => {
  // Con T = 15 s por recurso, una carga dura ~30 s (profiles 15 s +
  // alerts/deadlines 15 s en paralelo) y la primera carga completa sus
  // perfiles a ~16 s. Con el guarda de F, la adopción caía a ~45 s
  // (peldaño de 17 s, el primero cuyo hueco supera T) y en vivo, con
  // T mayor, a ~70 s–2 min. Con la corrección, la primera carga aplica
  // y la isla adopta a ~16 s: margen hasta 25 s por el repintado.
  const inicio = Date.now();
  const sim = await simularRecargaReal({ toolsDelayMs: 15000 });
  try {
    let adoptadoMs = null;
    const inicioEspera = Date.now();
    while (Date.now() - inicioEspera < 60000) {
      if (sim.adoptado()) { adoptadoMs = Date.now() - inicio; break; }
      await sleep(1000);
    }
    assert.ok(adoptadoMs !== null, "el perfil nunca se adoptó");
    assert.ok(adoptadoMs < 25000, `adopción a ${Math.round(adoptadoMs / 1000)} s: la cascada de descarte la empuja fuera de la primera carga`);
    const host = sim.host();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
    assert.ok(!host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  } finally {
    await limpiar();
  }
});

// --- G1b. El reset invalida las cargas en vuelo del episodio anterior ---

test("recarga G: una carga en vuelo del episodio anterior no aplica sus perfiles tras resetToolsWorkspace", async () => {
  const fakes = installFakes({ toolsDelayMs: 300 });
  fakes.setClient();
  fakes.setUser();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    const cargaVieja = loadToolsWorkspace();
    resetToolsWorkspace();
    await cargaVieja;
    await sleep(50);
    assert.deepEqual(toolsWorkspace.profiles, [], "la carga vieja no reaparece tras el reset");
    assert.equal(toolsWorkspace.loaded, false);
    // Y una carga nueva del episodio actual sí aplica.
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 1);
    assert.equal(toolsWorkspace.profiles[0].id, PERFIL.id);
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});
