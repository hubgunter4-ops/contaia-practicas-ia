// Reparación E — Recarga: si las cargas de perfiles de arranque
// fallan, el Creador no se queda en "Sin perfil fiscal" para siempre
// (Paso 8, re-verificación con v107).
//
// Con la v107, tras recargar, el perfil y la sesión se perdían de
// forma determinista (dos recargas, 15 s de espera) aunque por
// navegación interna todo se adoptaba bien. La causa no era el
// orden del montaje frente a la carga — con las cargas funcionando,
// la isla adopta el perfil y la sesión en todas las combinaciones
// de tiempos — sino que NO HABÍA REINTENTO: todas las cargas de
// perfiles de la recarga ocurren en la ventana de arranque (el
// primer render corre antes de initializeAuthClient, los reintentos
// del manejador de auth y de syncHibridoIsland corren mientras la
// sesión se resuelve o el token se renueva) y si todas fallan, la
// app quedaba quieta con loaded=false y la isla montada en "Sin
// perfil fiscal" para siempre, aunque la sesión fuera válida y una
// carga posterior (navegar a Herramientas) funcionara.
//
// La corrección (src/tools/workspace.js): cuando la carga de
// perfiles falla, se programa UN reintento con 2 s de retraso, solo
// si los perfiles siguen sin cargar. A los 2 s la sesión ya está
// resuelta y la carga tiene las mismas condiciones que la de
// Herramientas. Acotado: un reintento por episodio de fallo (sin
// bucle si el fallo persiste) y se resetea al cargar con éxito.
//
// Estos tests fijan: el reintento se programa al fallar y carga al
// resolverse la sesión; el reintento no se repite si también falla;
// y el caso real de extremo a extremo (recarga con las cargas de
// arranque fallidas: la isla adopta el perfil y la sesión tras el
// reintento, con la subida habilitada).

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

// Servidor falso de /api/tools: mientras `estado.falla` es true, la
// petición falla (ventana de arranque: cliente sin resolver, token
// en renovación, 429 o red móvil lenta). Cuando se apaga, responde.
function installFakes({ fetchDelayMs = 40, estado } = {}) {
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
  globalThis.fetch = async (url, options = {}) => {
    const u = String(url);
    if (estado?.falla) throw new Error("fallo transitorio de arranque");
    await sleep(fetchDelayMs);
    const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
    if (u.startsWith("/api/tools")) {
      const q = new URLSearchParams(u.split("?")[1] || "");
      if (q.get("resource") === "profiles") return ok([{ ...PERFIL }]);
      if (q.get("resource") === "alerts") return ok([]);
      if (q.get("resource") === "deadlines") return ok([]);
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return {
    target,
    fakeClient,
    setAuth() { globalThis.window.__contaiaAuth = { client: fakeClient, user: { ...USUARIO } }; },
  };
}

function registryConRetraso(importDelayMs) {
  let islandModule = null;
  return {
    has: (id) => id === "hibrido",
    load: async (id) => {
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
    await sleep(10);
  }
  throw new Error(mensaje);
}

// --- 1. El reintento del cargador: falla, se programa, carga al resolverse ---

test("reintento de perfiles: tras fallar la carga, un reintento carga los perfiles cuando la sesión ya está resuelta", async () => {
  const estado = { falla: true };
  installFakes({ estado });
  try {
    resetToolsWorkspace();
    workspaceTest.cancelarReintentoCargaPerfiles();
    globalThis.window.__contaiaAuth = { client: installFakesCliente(), user: { ...USUARIO } };

    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, false, "la carga debió fallar con la ventana de fallo");
    assert.equal(toolsWorkspace.profiles.length, 0);
    assert.equal(workspaceTest.reintentoCargaPendiente(), true, "el fallo debió programar el reintento");

    // La sesión se resuelve: el reintento (2 s) carga los perfiles.
    estado.falla = false;
    await esperarCondicion(
      () => toolsWorkspace.loaded === true,
      "el reintento no cargó los perfiles",
      workspaceTest.retrasoReintentoCargaMs() + 2000,
    );
    assert.equal(toolsWorkspace.profiles.length, 1);
    assert.equal(toolsWorkspace.profiles[0].id, PERFIL.id);
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL.id);
  } finally {
    workspaceTest.cancelarReintentoCargaPerfiles();
    resetToolsWorkspace();
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.fetch;
  }
});

// El cliente falso compartido por el test del cargador.
function installFakesCliente() {
  return {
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
}

// --- 2. La cadena es acotada: tras agotar los peldaños no se programa otro (sin bucle) ---
//
// Reparación F: el contrato del PR #149 cambió — el reintento ya no es
// de un solo disparo. Tras fallar un intento, la cadena arma el
// siguiente peldaño; solo al agotarse la cadena no queda otro
// pendiente. Con cadena corta (solo para este test) se comprueba el
// tope sin esperar ~67 s.

test("reintento de perfiles: la cadena es acotada — tras agotar los peldaños no se programa otro", async () => {
  const estado = { falla: true };
  installFakes({ estado });
  // Cadena corta solo para este test: 3 peldaños de 100 ms.
  workspaceTest.establecerEscalonReintentoCargaMs([100, 100, 100]);
  try {
    resetToolsWorkspace();
    workspaceTest.cancelarReintentoCargaPerfiles();
    globalThis.window.__contaiaAuth = { client: installFakesCliente(), user: { ...USUARIO } };

    await loadToolsWorkspace();
    assert.equal(workspaceTest.reintentoCargaPendiente(), true, "el primer fallo debió programar el reintento");
    // La cadena avanza por sus peldaños aunque cada intento falle...
    await sleep(150);
    assert.equal(workspaceTest.reintentoCargaPendiente(), true, "tras fallar el primer intento debe quedar el siguiente peldaño");
    // ...y al agotarse no queda otro pendiente: sin bucle.
    await sleep(500);
    assert.equal(toolsWorkspace.loaded, false, "con el fallo persistente no debió cargar");
    assert.equal(workspaceTest.reintentoCargaPendiente(), false, "tras agotar la cadena no debe quedar otro pendiente");
    await sleep(400);
    assert.equal(workspaceTest.reintentoCargaPendiente(), false, "no debe reintentar en bucle");
  } finally {
    workspaceTest.cancelarReintentoCargaPerfiles();
    workspaceTest.restablecerEscalonReintentoCargaMs();
    resetToolsWorkspace();
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.fetch;
  }
});

// --- 3. Extremo a extremo: recarga con las cargas de arranque fallidas ---

async function simularRecarga({ importDelayMs = 150, fetchDelayMs = 40, fallaArranque = false } = {}) {
  const estado = { falla: fallaArranque };
  const fakes = installFakes({ fetchDelayMs, estado });
  const log = [];
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  // Borrador local previo con sesión y carga (como en el teléfono).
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
  const refreshHibridoIsland = () => {
    const ok = manager ? manager.update() : false;
    log.push(`refreshHibridoIsland -> update=${ok}`);
    return ok;
  };
  fakes.target.addEventListener("contaia:tools-updated", () => { refreshHibridoIsland(); });
  // syncHibridoIsland de main.js (simplificado: siempre sección hibrido).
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
  const render = () => { void syncHibridoIsland(); };

  // Arranque: la sesión se resuelve (manejador contaia:auth-updated,
  // dos carreras) y cada render monta la isla. Las cargas de arranque
  // fallan mientras `estado.falla` es true.
  fakes.setAuth();
  void loadToolsWorkspace();
  render();
  await sleep(10);
  void loadToolsWorkspace();
  render();
  return { estado, log, host: () => host };
}

test("recarga con cargas de arranque fallidas: el reintento adopta el perfil y la sesión, con la subida habilitada", async () => {
  const { estado, host: getHost } = await simularRecarga({ fallaArranque: true });
  try {
    // Al montar, los perfiles aún no llegaron: la isla está vacía.
    await sleep(400);
    assert.equal(toolsWorkspace.loaded, false, "con la ventana de fallo las cargas de arranque debieron fallar");
    assert.equal(tablasHibridoState.clientId, "", "sin perfiles la isla no adopta cliente");
    // La sesión se resuelve: el reintento carga los perfiles y la
    // isla los adopta con la sesión del borrador.
    estado.falla = false;
    await esperarCondicion(
      () => tablasHibridoState.clientId === PERFIL.id && tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
      "el reintento no adoptó el perfil ni la sesión",
      workspaceTest.retrasoReintentoCargaMs() + 3000,
    );
    const host = getHost();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
    assert.ok(!host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  } finally {
    workspaceTest.cancelarReintentoCargaPerfiles();
    resetToolsWorkspace();
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.fetch;
    delete globalThis.sessionStorage;
  }
});

test("recarga sin fallo: la isla adopta el perfil y la sesión al montar", async () => {
  const { host: getHost } = await simularRecarga({ fallaArranque: false });
  try {
    await esperarCondicion(
      () => tablasHibridoState.clientId === PERFIL.id && tablasHibridoState.pagosSesion?.nombre === "Prueba Paso 8",
      "la isla no adoptó el perfil ni la sesión",
      5000,
    );
    const host = getHost();
    assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
    assert.doesNotMatch(host.innerHTML, /Sesión: pendiente/);
    assert.ok(!host.innerHTML.includes("data-th-pagos-subir disabled"), "con sesión activa la subida está habilitada");
  } finally {
    workspaceTest.cancelarReintentoCargaPerfiles();
    resetToolsWorkspace();
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.fetch;
    delete globalThis.sessionStorage;
  }
});
