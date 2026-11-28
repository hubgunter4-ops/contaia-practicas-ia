// Reparación F — Recarga: la cadena de reintentos con backoff y
// perro guardián restaura el perfil tras recargar (Paso 8,
// re-verificación con v108).
//
// Con la v108, tras recargar, el perfil y la sesión se perdían de
// forma determinista (tres recargas, 15-16 s de espera) aunque un
// inicio de sesión nuevo por formulario SÍ cargaba todo. El repro
// con los módulos reales (ver tests/zz-repro-recarga-f.test.js,
// borrado antes de entregar) mostró que el reintento ÚNICO del
// PR #149 no bastaba:
//   · El primer fallo de cada recarga es el esperado "sin cliente"
//     (el primer render corre antes de initializeAuthClient) y ESE
//     fallo ya consumía el único reintento.
//   · El guarda de secuencia (loadSequence) puede descartar una
//     carga que SÍ tuvo éxito cuando el reintento arranca otra
//     mientras vuela: la única carga que puede aplicar los perfiles
//     es la del reintento, y si esa falla una vez (red móvil) o se
//     queda colgada (la petición no resuelve nunca y el catch no
//     corre), la app queda con loaded=false, sin reintento pendiente
//     y sin ningún otro disparador: "Sin perfil fiscal" para siempre,
//     aunque la sesión sea válida.
// La corrección (src/tools/workspace.js): el reintento ya no es de
// un solo disparo, es una cadena acotada con backoff (2 s, 5 s,
// 10 s, 20 s, 30 s; intentos a ~2 s, ~7 s, ~17 s, ~37 s y ~67 s) y
// cada intento arma el siguiente como perro guardián: si la carga
// de ese intento sigue sin resolver (lenta o colgada) cuando llega
// el siguiente peldaño, arranca otra carga que la sustituye por el
// guarda de secuencia. El éxito cancela la cadena; el cierre de
// sesión la cancela; agotada la cadena no hay bucle.
//
// Estos tests fijan, con la línea de tiempo real de una recarga
// (primer render antes del cliente, cliente que se resuelve tarde,
// manejador de auth que carga al resolverse la sesión): el solape
// con fallo del reintento se recupera, el fallo de la primera carga
// post-cliente se recupera, la petición colgada se recupera por el
// perro guardián, y con los tiempos de producción (cadena real) la
// recarga lenta con un fallo transitorio también se recupera.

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

// `fallarLlamada` decide por petición a /api/tools si esa petición
// falla. `colgarLlamada` decide si no resuelve nunca.
function installFakes({ toolsDelayMs = 300, fallarLlamada = null, colgarLlamada = null } = {}) {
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
    if (colgarLlamada?.(recurso)) return new Promise(() => {}); // no resuelve nunca
    await sleep(toolsDelayMs);
    if (fallarLlamada?.(recurso)) throw new Error("fallo transitorio de red");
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

async function esperarCondicion(condicion, mensaje, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return;
    await sleep(25);
  }
  throw new Error(mensaje);
}

// Simula la recarga real (ver el repro scratch): primer render antes
// del cliente, initializeAuthClient lento (config + vendor + getSession),
// manejador de auth que carga perfiles al resolverse la sesión, y la
// cadena de reintentos de workspace.js corriendo sola.
async function simularRecargaReal({
  importDelayMs = 150, configDelayMs = 200, vendorDelayMs = 500, getSessionDelayMs = 100,
  toolsDelayMs = 300, fallarLlamada = null, colgarLlamada = null, escalonMs = null,
} = {}) {
  const fakes = installFakes({ toolsDelayMs, fallarLlamada, colgarLlamada });
  if (escalonMs) workspaceTest.establecerEscalonReintentoCargaMs(escalonMs);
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
      validacionesActivas: {}, carga: { estado: "lista", procesados: 15, total: 15, modelo: { complementos: new Array(15).fill({}), operaciones: new Array(11).fill({}), documentos: new Array(10).fill({}) }, errores: [], error: "" },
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

  // Arranque real: primer render ANTES de initializeAuthClient.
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

// --- F1. Solape + fallo del reintento: la cadena se recupera ---

test("recarga F: el solape descarta la carga buena y el reintento falla, la cadena adopta el perfil y la sesión", async () => {
  // La 1ª petición de profiles es la del manejador (OK pero
  // descartada por el guarda de secuencia al arrancar el reintento
  // mientras vuela); la 2ª es la del reintento (FALLO). Con el
  // reintento único del PR #149 esto quedaba en "Sin perfil fiscal"
  // para siempre; con la cadena, el siguiente peldaño carga.
  let perfilesVistos = 0;
  const sim = await simularRecargaReal({
    importDelayMs: 150, configDelayMs: 200, vendorDelayMs: 600, getSessionDelayMs: 100, toolsDelayMs: 1500,
    escalonMs: [2000, 1000],
    fallarLlamada: (recurso) => recurso === "profiles" && ++perfilesVistos === 2,
  });
  try {
    await esperarCondicion(
      () => sim.adoptado(),
      "la cadena no adoptó el perfil ni la sesión tras el fallo del reintento",
      6000,
    );
    const host = sim.host();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
    assert.ok(!host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  } finally {
    await limpiar();
  }
});

// --- F2. Lenta + fallo de la primera carga post-cliente ---

test("recarga F: recarga lenta de móvil y fallo de la primera carga post-cliente, la cadena adopta el perfil y la sesión", async () => {
  // El reintento de los 2 s se consume sin cliente (vendor 2,5 s);
  // la carga del manejador (3,6 s) falla en su petición de profiles.
  // Con el reintento único esto quedaba atascado; con la cadena, el
  // siguiente peldaño carga.
  let perfilesVistos = 0;
  const sim = await simularRecargaReal({
    importDelayMs: 800, configDelayMs: 800, vendorDelayMs: 2500, getSessionDelayMs: 300, toolsDelayMs: 1500,
    escalonMs: [2000, 1000, 1000, 1000],
    fallarLlamada: (recurso) => recurso === "profiles" && ++perfilesVistos === 1,
  });
  try {
    await esperarCondicion(
      () => sim.adoptado(),
      "la cadena no adoptó el perfil ni la sesión tras el fallo post-cliente",
      7000,
    );
    const host = sim.host();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
  } finally {
    await limpiar();
  }
});

// --- F3. Petición colgada: el perro guardián la sustituye ---

test("recarga F: la petición de profiles se queda colgada, el perro guardián arranca otra carga y adopta el perfil y la sesión", async () => {
  // Lenta: el reintento de los 2 s se consume sin cliente; la carga
  // del manejador (3,6 s) se cuelga en su petición de profiles (el
  // catch no corre, así que sin perro guardián no habría reintento).
  // El siguiente peldaño arranca otra carga que la sustituye por el
  // guarda de secuencia y adopta.
  let perfilesVistos = 0;
  const sim = await simularRecargaReal({
    importDelayMs: 800, configDelayMs: 800, vendorDelayMs: 2500, getSessionDelayMs: 300, toolsDelayMs: 1500,
    escalonMs: [2000, 1000, 1000, 1000],
    colgarLlamada: (recurso) => recurso === "profiles" && ++perfilesVistos === 1,
  });
  try {
    await esperarCondicion(
      () => sim.adoptado(),
      "el perro guardián no adoptó el perfil ni la sesión tras la petición colgada",
      8000,
    );
    const host = sim.host();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
  } finally {
    await limpiar();
  }
});

// --- F4. El éxito cancela la cadena ---

test("recarga F: si la carga sale bien no queda ningún reintento pendiente", async () => {
  const sim = await simularRecargaReal({
    importDelayMs: 150, configDelayMs: 200, vendorDelayMs: 500, getSessionDelayMs: 100, toolsDelayMs: 300,
  });
  try {
    await esperarCondicion(
      () => sim.adoptado(),
      "la isla no adoptó el perfil ni la sesión",
      5000,
    );
    assert.equal(workspaceTest.reintentoCargaPendiente(), false, "con la carga en verde no debe quedar reintento pendiente");
  } finally {
    await limpiar();
  }
});

// --- F5. Cadena real (producción): recarga lenta con un fallo transitorio ---

test("recarga F: con la cadena de producción, la recarga lenta con un fallo transitorio adopta el perfil y la sesión", async () => {
  // Igual que F2 pero con la cadena real [2 s, 5 s, 10 s, 20 s, 30 s]:
  // el peldaño de los 7 s carga tras el fallo de la carga del
  // manejador.
  let perfilesVistos = 0;
  const sim = await simularRecargaReal({
    importDelayMs: 800, configDelayMs: 800, vendorDelayMs: 2500, getSessionDelayMs: 300, toolsDelayMs: 1500,
    fallarLlamada: (recurso) => recurso === "profiles" && ++perfilesVistos === 1,
  });
  try {
    await esperarCondicion(
      () => sim.adoptado(),
      "la cadena de producción no adoptó el perfil ni la sesión",
      11000,
    );
    const host = sim.host();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
    assert.ok(!host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  } finally {
    await limpiar();
  }
});
