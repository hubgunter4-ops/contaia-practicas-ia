// Reparación J — Recarga con v118: la ruta de carga SÍ corre al
// recargar (manejador de auth + montaje de la isla), y la maquinaria
// de I recupera cuando la ventana 429 rueda. Quedaban dos regímenes
// sin salida, ambos con el mismo síntoma en vivo (recarga: "Sin
// perfil fiscal" 10 min; navegación: el perfil aparece):
//
//   R-J3. profiles responde 200 con lista VACÍA mientras la selección
//       guardada nombra un perfil: loaded=true sin perfiles y SIN
//       ningún temporizador vivo. La app se asentaba en el vacío.
//       Fix: el refinado tardío ve la contradicción y rearma la
//       cadena para releer la lista.
//   R-J4. client.auth.getSession() COLGADO dentro de requestTools:
//       el tiempo límite de 20 s cubría solo el fetch, NO el
//       getSession previo. La carga se quedaba colgada en ese await
//       para siempre; el perro guardián arrancaba cargas nuevas que
//       también se colgaban ahí. Fix: getSession lleva el mismo
//       tiempo límite (conTiempoLimite en src/tools/client.js).
//
// Y dos regresiones de la maquinaria que ya funcionaba:
//   R-J1. 429 largo con Retry-After DINÁMICO (el servidor devuelve el
//       tiempo hasta que rueda la ventana): la espera reinicia la
//       cadena y la carga sale al rodar la ventana, con cargas
//       concurrentes (la forma de la recarga real).
//   R-J2. 429 sostenido (la ventana no rueda): la app mantiene
//       SIEMPRE un temporizador vivo y sigue reintentando; el usuario
//       ve "Sin perfil fiscal" sin feedback hasta que la ventana
//       rueda (régimen documentado, sin fix de código aquí).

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
  return {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren: function (...nodes) { this.innerHTML = nodes.length ? nodes.map(String).join("") : ""; },
  };
}

// ventana429Ms: las peticiones de profiles que arrancan antes de ese
// instante devuelven 429. retryAfterDinamico: el Retry-After es el
// tiempo real hasta que rueda la ventana (como el servidor), no un
// fijo. perfilesVaciosPrimerIntento: la primera lectura de profiles
// devuelve [] y las siguientes el perfil (lectura vacía transitoria).
// colgarGetSessionHastaMs: getSession duerme hasta ese instante
// desde el arranque del fake y luego resuelve normal.
function installFakes({ toolsDelayMs = 20, ventana429Ms = 0, retryAfterSegundos = 2, retryAfterDinamico = false, colgarSeleccion = false, perfilesVacios = false, perfilesVaciosPrimerIntento = false, colgarGetSessionHastaMs = 0 } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  let sesionLista = false;
  let peticionesProfiles = 0;
  let llamadasGetSession = 0;
  const inicio = Date.now();
  const ventanaFin = inicio + ventana429Ms;
  const fakeClient = {
    auth: {
      getSession: async () => {
        llamadasGetSession += 1;
        if (colgarGetSessionHastaMs > 0) {
          const restante = colgarGetSessionHastaMs - (Date.now() - inicio);
          if (restante > 0) await sleep(restante);
        }
        return sesionLista
          ? { data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null }
          : { data: { session: null }, error: null };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (colgarSeleccion) return new Promise(() => {});
            return { data: { state: { selectedProfileId: PERFIL.id }, schema_version: "1", updated_at: new Date().toISOString() }, error: null };
          },
        }),
      }),
    }),
  };
  globalThis.window = { __contaiaAuth: { client: null, user: null } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    const enVentana = ventana429Ms > 0 && Date.now() < ventanaFin;
    const retryAfter = retryAfterDinamico
      ? String(Math.max(1, Math.ceil((ventanaFin - Date.now()) / 1000)))
      : String(retryAfterSegundos);
    const headers = { get: (nombre) => (String(nombre).toLowerCase() === "retry-after" && recurso === "profiles" && enVentana ? retryAfter : null) };
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      if (enVentana) {
        return { ok: false, status: 429, headers, json: async () => ({ error: "Demasiadas peticiones desde esta conexión; espera unos minutos." }) };
      }
    }
    await sleep(toolsDelayMs);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") return ok(perfilesVacios || (perfilesVaciosPrimerIntento && peticionesProfiles === 1) ? [] : [{ ...PERFIL }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    target, fakeClient,
    peticionesProfiles: () => peticionesProfiles,
    llamadasGetSession: () => llamadasGetSession,
    setClient() { globalThis.window.__contaiaAuth = { client: fakeClient, user: null }; },
    setUser() {
      sesionLista = true;
      globalThis.window.__contaiaAuth = { client: fakeClient, user: { ...USUARIO } };
    },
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

// Simula la recarga real: primer render antes del cliente,
// initializeAuthClient lento, manejador de auth que carga perfiles al
// resolverse la sesión, y la cadena de reintentos corriendo sola.
async function simularRecargaReal({
  importDelayMs = 20, configDelayMs = 100, vendorDelayMs = 100, getSessionDelayMs = 150,
  toolsDelayMs = 20, ventana429Ms = 0, retryAfterSegundos = 2, retryAfterDinamico = false,
  escalonMs = [50, 100, 150, 200, 250], pausaReanudacionMs = 300, pausaColaLargaMs = 300,
} = {}) {
  const fakes = installFakes({ toolsDelayMs, ventana429Ms, retryAfterSegundos, retryAfterDinamico });
  workspaceTest.establecerEscalonReintentoCargaMs(escalonMs);
  workspaceTest.establecerPausaReanudacionCadenaMs(pausaReanudacionMs);
  workspaceTest.establecerPausaColaLargaMs(pausaColaLargaMs);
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
    fakes,
    host: () => host,
    adoptado: () => tablasHibridoState.clientId === PERFIL.id,
  };
}

async function esperarAdopcion(sim, timeoutMs = 20000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (sim.adoptado()) return true;
    await sleep(50);
  }
  return sim.adoptado();
}

async function esperarCondicion(condicion, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return true;
    await sleep(50);
  }
  return condicion();
}

async function limpiar() {
  workspaceTest.cancelarReintentoCargaPerfiles();
  workspaceTest.restablecerEscalonReintentoCargaMs();
  workspaceTest.restablecerPausaReanudacionCadenaMs();
  workspaceTest.restablecerPausaColaLargaMs();
  workspaceTest.restablecerTiempoLimiteCargaPerfilesMs();
  resetToolsWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.fetch;
  delete globalThis.sessionStorage;
}

// --- R-J1. 429 largo con Retry-After dinámico y cargas concurrentes ---

test("recarga J: ventana 429 de 6 s con Retry-After dinámico, el perfil se adopta solo al rodar la ventana", async () => {
  const sim = await simularRecargaReal({ ventana429Ms: 6000, retryAfterDinamico: true });
  try {
    await sleep(3000);
    assert.equal(sim.adoptado(), false, "dentro de la ventana aún no hay perfil");
    assert.equal(workspaceTest.limiteTasaPendiente(), true, "la espera por 429 debe estar armada");
    assert.equal(workspaceTest.reanudacionesCadena(), 0, "el 429 no debe gastar reanudaciones");
    assert.equal(await esperarAdopcion(sim, 15000), true, "el perfil debe adoptarse solo al rodar la ventana 429");
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});

// --- R-J2. 429 sostenido: la ventana no rueda ---

test("recarga J: ventana 429 que no rueda, la app mantiene siempre un temporizador vivo", async () => {
  const sim = await simularRecargaReal({ ventana429Ms: 3600000, retryAfterSegundos: 3 });
  try {
    await sleep(12000);
    assert.equal(sim.adoptado(), false, "con la ventana cerrada no hay perfil");
    assert.equal(toolsWorkspace.loaded, false);
    const algunTemporizador = workspaceTest.limiteTasaPendiente()
      || workspaceTest.reintentoCargaPendiente()
      || workspaceTest.reanudacionCadenaPendiente()
      || workspaceTest.colaLargaPendiente();
    assert.equal(algunTemporizador, true, "con la ventana cerrada debe quedar algún temporizador vivo (espera por 429 o cadena)");
    assert.ok(sim.fakes.peticionesProfiles() >= 3, "la app debe seguir reintentando mientras la ventana no rueda");
  } finally {
    await limpiar();
  }
});

// --- R-J3. Lista vacía con selección guardada: se rearma y se adopta ---

test("recarga J: primera lectura de profiles vacía con selección guardada, la cadena se rearma y el perfil se adopta al releer", async () => {
  const fakes = installFakes({ perfilesVaciosPrimerIntento: true, toolsDelayMs: 20 });
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(300);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "la primera lectura llegó vacía");
    // El refinado tardío ve la contradicción (selección guardada sin
    // perfil en la lista) y rearma la cadena antes de que la carga
    // devuelva: loaded vuelve a false con el peldaño pendiente.
    assert.equal(workspaceTest.reintentoCargaPendiente(), true, "el refinado tardío debe rearmar la cadena ante la lista vacía");
    assert.equal(
      await esperarCondicion(() => toolsWorkspace.profiles.length === 1 && toolsWorkspace.selectedProfileId === PERFIL.id, 5000),
      true,
      "al releer la lista el perfil guardado debe adoptarse solo",
    );
    assert.equal(toolsWorkspace.loaded, true);
    assert.ok(fakes.peticionesProfiles() >= 2, "la lista debe releerse tras la vacía");
  } finally {
    await limpiar();
  }
});

// --- R-J4. getSession colgado: falla al timeout y se adopta al despejar ---

test("recarga J: getSession colgado 1,5 s, la carga falla a los 200 ms y el perfil se adopta al despejar", async () => {
  const fakes = installFakes({ colgarGetSessionHastaMs: 1500, toolsDelayMs: 20 });
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(300);
  workspaceTest.establecerPausaColaLargaMs(300);
  workspaceTest.establecerTiempoLimiteCargaPerfilesMs(200);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    void loadToolsWorkspace();
    await sleep(800);
    assert.equal(toolsWorkspace.loaded, false, "con getSession colgado la carga aún no completa");
    assert.ok(fakes.llamadasGetSession() >= 2, "el perro guardián debe seguir disparando cargas");
    assert.equal(fakes.peticionesProfiles(), 0, "ninguna carga llega al fetch mientras getSession está colgado");
    assert.equal(
      await esperarCondicion(() => toolsWorkspace.loaded && toolsWorkspace.profiles.length === 1, 5000),
      true,
      "al despejar getSession el perfil debe adoptarse solo",
    );
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL.id);
    assert.ok(fakes.peticionesProfiles() >= 1, "al despejar, alguna carga debe llegar al fetch de profiles");
  } finally {
    await limpiar();
  }
});
