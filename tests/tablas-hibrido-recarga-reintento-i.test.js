// Reparación I — Recarga: la app ya no se queda sin reintento vivo
// (Paso 8, re-verificación con v116).
//
// Con v116, tras recargar, el perfil no aparecía ni a +360 s, mientras
// que navegar a Herramientas y volver SÍ lo restauraba. El repro
// (tests/zz-repro-recarga-i.test.js, borrado antes de entregar) aisló
// con los módulos reales tres regímenes, todos con el mismo síntoma y
// todos fuera del alcance de H (cadena + 3 reanudaciones ≈ 6 min):
//   R1. La ventana 429 (10 min) es más larga que el presupuesto: el
//       cliente ignoraba el Retry-After y quemaba los peldaños.
//   R2. La lectura de la selección guardada se cuelga DESPUÉS de que
//       lleguen los perfiles pero ANTES de loaded=true: los perfiles ya
//       están en el store y la isla no los ve.
//   R3b. Un evento sin usuario tardío hace que el temporizador de
//       pérdida declare una pérdida falsa: el reset cancela la cadena y
//       la guarda de secuencia descarta la carga en vuelo. Además, un
//       reset DURANTE la espera de la selección dejaba loaded=true con
//       la lista vacía (el mismo hueco del `await savedSelection` de
//       v116), lo que apagaba todos los disparadores de recarga.
//
// La corrección (src/tools/workspace.js, src/tools/client.js,
// src/auth/verificar-sesion.js, src/main.js):
//   (a) el 429 se ESPERA con su Retry-After, sin gastar presupuesto;
//   (b) los perfiles se aplican sin esperar la selección (carrera de
//       500 ms y refinado tardío), con revalidación tras la espera;
//   (c) la petición de perfiles lleva tiempo límite (20 s);
//   (d) agotado el presupuesto, una cola larga reintenta cada 60 s
//       mientras falten los perfiles y haya sesión;
//   (e) antes de declarar la pérdida de sesión se verifica en vivo
//       (verificarSesionViva) que la sesión no siga viva.
//
// Estos tests fijan, con la línea de tiempo real de una recarga, que la
// ventana 429 ya no atasca la app, que la selección colgada no bloquea
// los perfiles, que la cola larga recupera paradas más largas que el
// presupuesto, que el timeout hace fallar rápido una petición colgada,
// que un reset durante la espera no corrompe el estado, que el cierre
// cancela la espera por 429 (la cola larga queda como red de
// recuperación, pero sin usuario no dispara cargas — Reparación L),
// y que la verificación de sesión distingue sesión viva de sesión
// perdida.

import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace, tablasHibridoState } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { verificarSesionViva } from "../src/auth/verificar-sesion.js";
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
// instante devuelven 429 con Retry-After (segundos simulados).
// colgarSeleccion: maybeSingle() de tool_states no resuelve nunca.
// retrasoSeleccionMs: maybeSingle() tarda eso en resolver.
// colgarPrimerPerfil: solo la primera petición de profiles se cuelga.
// fallarPerfilesHastaMs: las peticiones de profiles que arrancan antes
// de ese instante devuelven 500.
function installFakes({ toolsDelayMs = 100, ventana429Ms = 0, retryAfterSegundos = 2, colgarSeleccion = false, retrasoSeleccionMs = 0, colgarPrimerPerfil = false, fallarPerfilesHastaMs = 0 } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  let sesionLista = false;
  let peticionesProfiles = 0;
  const inicio = Date.now();
  const fakeClient = {
    auth: {
      getSession: async () => (sesionLista
        ? { data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null }
        : { data: { session: null }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (colgarSeleccion) return new Promise(() => {});
            if (retrasoSeleccionMs) await sleep(retrasoSeleccionMs);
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
    const headers = { get: (nombre) => (String(nombre).toLowerCase() === "retry-after" && recurso === "profiles" && ventana429Ms && Date.now() - inicio < ventana429Ms ? String(retryAfterSegundos) : null) };
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      if (colgarPrimerPerfil && peticionesProfiles === 1) return new Promise(() => {});
      if (ventana429Ms && Date.now() - inicio < ventana429Ms) {
        return { ok: false, status: 429, headers, json: async () => ({ error: "Demasiadas peticiones desde esta conexión; espera unos minutos." }) };
      }
      if (fallarPerfilesHastaMs && Date.now() - inicio < fallarPerfilesHastaMs) {
        return { ok: false, status: 500, headers, json: async () => ({ error: "Error del servidor." }) };
      }
    }
    await sleep(toolsDelayMs);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") return ok([{ ...PERFIL }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    target, fakeClient,
    peticionesProfiles: () => peticionesProfiles,
    // Sin usuario Y sin sesión (cierre real): un cliente sin
    // usuario pero con sesión válida es el régimen de recarga
    // (M1c), no un cierre — la cola larga sigue cargando ahí.
    setClient() { sesionLista = false; globalThis.window.__contaiaAuth = { client: fakeClient, user: null }; },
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

// Simula la recarga real (igual que los tests F, G y H): primer render
// antes del cliente, initializeAuthClient lento, manejador de auth que
// carga perfiles al resolverse la sesión, y la cadena de reintentos
// de workspace.js corriendo sola.
async function simularRecargaReal({
  importDelayMs = 50, configDelayMs = 200, vendorDelayMs = 200, getSessionDelayMs = 300,
  toolsDelayMs = 100, ventana429Ms = 0, retryAfterSegundos = 2, colgarSeleccion = false,
  fallarPerfilesHastaMs = 0, escalonMs = [100, 200, 300, 400, 500], pausaReanudacionMs = 500,
  pausaColaLargaMs = 500,
} = {}) {
  const fakes = installFakes({ toolsDelayMs, ventana429Ms, retryAfterSegundos, colgarSeleccion, fallarPerfilesHastaMs });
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

async function esperarAdopcion(sim, timeoutMs = 15000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (sim.adoptado()) return true;
    await sleep(50);
  }
  return sim.adoptado();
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

// --- I1. El 429 se espera con su Retry-After: la ventana ya no atasca ---

test("recarga I: ventana 429 de 8 s con presupuesto de 7,5 s, el perfil se adopta solo al rodar la ventana", async () => {
  // Sin la corrección, a 7,5 s el presupuesto estaba gastado y la
  // ventana seguía abierta: sin perfil y sin temporizador vivo. Con la
  // espera por Retry-After (2 s + 2 s de margen), la cadena vuelve a
  // empezar al expirar cada espera y la carga sale al rodar la ventana,
  // sin gastar reanudaciones.
  const sim = await simularRecargaReal({ ventana429Ms: 8000, retryAfterSegundos: 2 });
  try {
    await sleep(6000);
    assert.equal(sim.adoptado(), false, "dentro de la ventana aún no hay perfil");
    assert.equal(workspaceTest.limiteTasaPendiente(), true, "la espera por 429 debe estar armada");
    assert.equal(workspaceTest.reanudacionesCadena(), 0, "el 429 no debe gastar reanudaciones");
    assert.equal(await esperarAdopcion(sim, 10000), true, "el perfil debe adoptarse solo al rodar la ventana 429");
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});

// --- I2. La selección guardada colgada ya no bloquea los perfiles ---

test("recarga I: profiles responde pero la selección guardada se cuelga, los perfiles se aplican igual", async () => {
  const sim = await simularRecargaReal({ colgarSeleccion: true });
  try {
    assert.equal(await esperarAdopcion(sim, 5000), true, "los perfiles deben adoptarse sin esperar la selección colgada");
    assert.equal(toolsWorkspace.loaded, true);
    assert.equal(toolsWorkspace.profiles.length, 1);
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL.id, "con un solo perfil activo, la selección cae en él");
  } finally {
    await limpiar();
  }
});

// --- I3. La cola larga recupera paradas más largas que el presupuesto ---

test("recarga I: /api/tools falla 9 s (presupuesto 7,5 s), la cola larga lo recoge sin navegar", async () => {
  const sim = await simularRecargaReal({ fallarPerfilesHastaMs: 9000 });
  try {
    await sleep(7800);
    // Presupuesto gastado (cadena 1,5 s + 3 reanudaciones de 2 s) y
    // la parada sigue: la cola larga debe estar armada.
    assert.equal(sim.adoptado(), false, "dentro de la parada aún no hay perfil");
    assert.equal(workspaceTest.colaLargaPendiente(), true, "la cola larga debe estar armada tras agotar el presupuesto");
    assert.equal(await esperarAdopcion(sim, 8000), true, "al despejar la parada la cola larga debe adoptar");
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});

// --- I4. Una petición colgada falla rápido por tiempo límite ---

test("recarga I: la primera petición de profiles se cuelga, el tiempo límite la corta y la siguiente sale", async () => {
  const fakes = installFakes({ colgarPrimerPerfil: true, toolsDelayMs: 50 });
  workspaceTest.establecerEscalonReintentoCargaMs([100, 200, 300, 400, 500]);
  workspaceTest.establecerPausaReanudacionCadenaMs(500);
  workspaceTest.establecerTiempoLimiteCargaPerfilesMs(200);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    void loadToolsWorkspace(); // se cuelga; el tiempo límite la corta a 200 ms
    const inicio = Date.now();
    while (Date.now() - inicio < 5000) {
      if (toolsWorkspace.loaded) break;
      await sleep(50);
    }
    assert.equal(toolsWorkspace.loaded, true, "la carga colgada debe recuperarse por el reintento tras el tiempo límite");
    assert.equal(toolsWorkspace.profiles.length, 1);
    assert.equal(fakes.peticionesProfiles(), 2, "solo hizo falta una carga nueva");
  } finally {
    await limpiar();
  }
});

// --- I5. Un reset durante la espera de la selección no corrompe ---

test("recarga I: un reset durante la espera de la selección no deja loaded=true con la lista vacía", async () => {
  // El hueco: entre asignar los perfiles y marcar loaded hay una espera
  // (la carrera de la selección); un reset en medio vaciaba los perfiles
  // y la carga reanudaba marcando loaded, lo que apagaba la cadena, el
  // manejador de auth y el montaje. Con la revalidación, la carga
  // descartada deja loaded=false y una carga posterior funciona.
  const fakes = installFakes({ toolsDelayMs: 50, retrasoSeleccionMs: 400 });
  workspaceTest.establecerEscalonReintentoCargaMs([100, 200, 300, 400, 500]);
  workspaceTest.establecerPausaReanudacionCadenaMs(500);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    void loadToolsWorkspace(); // profiles a 50 ms, selección a 400 ms
    await sleep(150); // la petición ya resolvió; la espera sigue
    resetToolsWorkspace(); // reset en medio de la espera
    await sleep(500); // la espera resuelve: la carga debe descartarse
    assert.equal(toolsWorkspace.loaded, false, "el reset durante la espera no debe marcar loaded");
    assert.equal(toolsWorkspace.profiles.length, 0, "el reset vacía los perfiles y la carga descartada no los repone");
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, true, "una carga posterior debe funcionar");
    assert.equal(toolsWorkspace.profiles.length, 1);
  } finally {
    await limpiar();
  }
});

// --- I6. El cierre cancela la espera por 429 ---

test("recarga I: resetToolsWorkspace cancela la espera por 429 y no dispara más cargas", async () => {
  const fakes = installFakes({ ventana429Ms: 30000, retryAfterSegundos: 3, toolsDelayMs: 50 });
  workspaceTest.establecerEscalonReintentoCargaMs([100, 200, 300, 400, 500]);
  workspaceTest.establecerPausaReanudacionCadenaMs(500);
  workspaceTest.establecerPausaColaLargaMs(200);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    void loadToolsWorkspace(); // 429 -> espera armada
    await sleep(300);
    assert.equal(workspaceTest.limiteTasaPendiente(), true, "la espera por 429 debe estar armada");
    const peticiones = fakes.peticionesProfiles();
    // Cierre real: sin usuario ni sesión (setClient deja user null
    // y borra la sesión simulada, como el cierre de sesión). La
    // espera por 429, el peldaño y la reanudación se cancelan.
    // Reparación M — Un cliente sin usuario pero CON sesión válida
    // ya no es un cierre: es el régimen de recarga (M1c) y la cola
    // larga sigue cargando ahí; el cierre se distingue por la
    // sesión, no por el usuario.
    fakes.setClient();
    resetToolsWorkspace();
    assert.equal(workspaceTest.limiteTasaPendiente(), false);
    assert.equal(workspaceTest.reintentoCargaPendiente(), false);
    assert.equal(workspaceTest.reanudacionCadenaPendiente(), false);
    // Reparación L — El reset rearma la cola larga (red de
    // recuperación tras una pérdida falsa). Reparación M — Sin
    // usuario su tick ya no rearma en silencio: intenta la carga,
    // que falla rápido antes de cualquier fetch (no hay sesión),
    // así que el cierre sigue sin disparar cargas. La pausa es de
    // 200 ms en este test, así que el tick pasa varias veces
    // durante la espera de 1 s.
    assert.equal(workspaceTest.colaLargaPendiente(), true);
    await sleep(1000);
    assert.equal(fakes.peticionesProfiles(), peticiones, "tras el cierre no se dispara ninguna carga más");
  } finally {
    await limpiar();
  }
});

// --- I7. La verificación de sesión distingue viva de perdida ---
// Reparación K — Tri-estado: "desconocida" (sin cliente o getSession
// colgado) ya no es null como "sin sesión": main.js vuelve a comprobar
// en vez de declarar la pérdida.

test("recarga I: verificarSesionViva devuelve viva / muerta / desconocida según el estado de la sesión", async () => {
  const usuario = { ...USUARIO };
  const conCliente = (getSession) => { globalThis.window = { __contaiaAuth: { client: { auth: { getSession } }, user: null } }; };
  try {
    conCliente(async () => ({ data: { session: { user: usuario } }, error: null }));
    assert.deepEqual(await verificarSesionViva(), { estado: "viva", usuario }, "con sesión viva debe devolver el usuario");
    conCliente(async () => ({ data: { session: null }, error: null }));
    assert.deepEqual(await verificarSesionViva(), { estado: "muerta", usuario: null }, "sin sesión debe devolver muerta");
    globalThis.window = { __contaiaAuth: { client: null, user: null } };
    assert.deepEqual(await verificarSesionViva(), { estado: "desconocida", usuario: null }, "sin cliente debe devolver desconocida");
    conCliente(async () => new Promise(() => {}));
    const inicio = Date.now();
    assert.deepEqual(await verificarSesionViva({ timeoutMs: 100 }), { estado: "desconocida", usuario: null }, "con getSession colgado debe devolver desconocida al expirar el tiempo");
    assert.ok(Date.now() - inicio < 2000, "la comprobación no debe esperar más que el tiempo límite");
  } finally {
    delete globalThis.window;
  }
});
