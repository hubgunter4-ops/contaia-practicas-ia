// Reparación H — Recarga: la cadena agotada dejaba la app sin
// reintento vivo (Paso 8, re-verificación con v112).
//
// Con la v112, tras recargar, el perfil no aparecía ni a +130 s,
// mientras que navegar a Herramientas y volver SÍ lo restauraba.
// El repro (tests/zz-repro-recarga-h.test.js, borrado antes de
// entregar) aisló el régimen con los módulos reales: si TODAS las
// peticiones a /api/tools se quedan colgadas durante una ventana de
// parada, cada peldaño de la cadena (F) arranca una carga que también
// se cuelga y, agotados los 5 peldaños, no queda ningún reintento
// pendiente ni ningún otro disparador: la app queda en "Sin perfil
// fiscal" con loaded=false para siempre aunque la sesión sea válida.
// La navegación restaura porque dispara loadToolsWorkspace() SIN
// condición (main.js:4520) y, con la parada despejada, la carga sale.
//
// La corrección (src/tools/workspace.js) tiene dos partes:
//   (a) cada carga arma su reintento al ARRANCAR, no solo al fallar:
//       una carga que nunca resuelve (petición colgada) no llega al
//       catch y sin este ancla no deja ningún reintento vivo detrás;
//   (b) al agotarse la cadena, se REANUDA tras una pausa (30 s en
//       producción) mientras falten los perfiles y haya sesión: la
//       parada despeja tarde o temprano y la siguiente cadena lo
//       recoge. Acotada: como mucho 3 reanudaciones por episodio; el
//       éxito y el cierre de sesión la cancelan y resetean el
//       contador. Sin sesión no se reanuda: el manejador de auth
//       dispara la carga cuando la sesión se resuelve.
//
// Estos tests fijan, con la línea de tiempo real de una recarga, que
// la parada que cubre toda la cadena ya no atasca la app, que el
// reintento sigue acotado, que una carga colgada fuera de la cadena
// también se recupera, que el cierre de sesión cancela la
// reanudación y que sin sesión no se reanuda nada.
//
// Descarte documentado: el temporizador de pérdida de sesión de 1,5 s
// (main.js, Bloque 36) NO es el mecanismo de la recarga limpia: en
// el arranque, el evento de setAuthClient(client, null) llega sin
// cáscara montada (renderView pinta la portada sin usuario) y esa
// rama vuelve sin armar el temporizador; solo un parpadeo posterior
// a nulo con la cáscara ya montada lo arma, y entonces el manejador
// de auth vuelve a cargar al resolverse la sesión.

import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace, tablasHibridoState } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { __test as workspaceTest } from "../src/tools/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Espera por condición con tope (la suite en paralelo retrasa los
// temporizadores; un sueño fijo queda justo). Reparación L.
async function esperarCondicion(condicion, timeoutMs = 8000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return true;
    await sleep(50);
  }
  return condicion();
}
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
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren: function (...nodes) { this.innerHTML = nodes.length ? nodes.map(String).join("") : ""; },
  };
  return host;
}

// `paradaHastaMs`: las peticiones de profiles que arrancan antes de ese
// instante no resuelven nunca (stall); las que arrancan después salen
// con toolsDelayMs. `fallarPerfiles`: si es true, profiles siempre
// falla (500). `colgarPrimerPerfil`: solo la primera petición de
// profiles se cuelga. `sesionLista` modela getSession() antes de que
// la sesión se resuelva.
function installFakes({ toolsDelayMs = 300, paradaHastaMs = 0, fallarPerfiles = false, colgarPrimerPerfil = false } = {}) {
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
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      if (colgarPrimerPerfil && peticionesProfiles === 1) return new Promise(() => {});
      if (paradaHastaMs && Date.now() - inicio < paradaHastaMs) return new Promise(() => {});
      if (fallarPerfiles) return { ok: false, status: 500, json: async () => ({ error: "Error del servidor." }) };
    }
    await sleep(toolsDelayMs);
    const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
    if (recurso === "profiles") return ok([{ ...PERFIL }]);
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return {
    target, fakeClient,
    peticionesProfiles: () => peticionesProfiles,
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

// Simula la recarga real (igual que los tests F y G): primer render
// antes del cliente, initializeAuthClient lento, manejador de auth que
// carga perfiles al resolverse la sesión, y la cadena de reintentos
// de workspace.js corriendo sola.
async function simularRecargaReal({
  importDelayMs = 150, configDelayMs = 200, vendorDelayMs = 500, getSessionDelayMs = 300,
  toolsDelayMs = 300, paradaHastaMs = 0, fallarPerfiles = false, colgarPrimerPerfil = false,
  escalonMs = [100, 200, 300, 400, 500], pausaReanudacionMs = 500,
} = {}) {
  const fakes = installFakes({ toolsDelayMs, paradaHastaMs, fallarPerfiles, colgarPrimerPerfil });
  workspaceTest.establecerEscalonReintentoCargaMs(escalonMs);
  workspaceTest.establecerPausaReanudacionCadenaMs(pausaReanudacionMs);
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

async function esperarAdopcion(sim, timeoutMs = 8000) {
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
  resetToolsWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.fetch;
  delete globalThis.sessionStorage;
}

// --- H1. La parada que cubre toda la cadena ya no atasca la app ---

test("recarga H: stall en /api/tools que cubre toda la cadena, el perfil se adopta solo al despejar, sin navegar", async () => {
  // Mismo régimen que el repro: la cadena acortada se agota a 1,5 s y
  // la parada despeja a los 3 s. Sin la corrección, a 2,5 s la app
  // estaba atascada (sin perfil y sin reintento pendiente) y solo la
  // navegación la restauraba. Con la reanudación, la cadena vuelve
  // tras la pausa y la siguiente carga sale al despejar la parada.
  const sim = await simularRecargaReal({ paradaHastaMs: 3000 });
  try {
    assert.equal(await esperarAdopcion(sim, 8000), true, "el perfil debe adoptarse solo cuando la parada despeja");
    assert.match(sim.host().innerHTML, /Empresa Prueba Paso 8/);
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});

// --- H2. El reintento sigue acotado aunque el fallo persista ---

test("recarga H: con /api/tools fallando siempre, la reanudación se agota y no queda ningún temporizador vivo", async () => {
  const sim = await simularRecargaReal({ fallarPerfiles: true });
  try {
    // Primera cadena (1,5 s) + 3 reanudaciones (pausa 0,5 s + cadena
    // 1,5 s cada una) ≈ 7,5 s; con margen se espera 10 s.
    await sleep(10000);
    assert.equal(sim.adoptado(), false, "sin perfiles no hay nada que adoptar");
    assert.equal(toolsWorkspace.loaded, false);
    assert.equal(workspaceTest.reintentoCargaPendiente(), false, "no queda peldaño pendiente");
    assert.equal(workspaceTest.reanudacionCadenaPendiente(), false, "no queda reanudación pendiente");
    assert.equal(workspaceTest.reanudacionesCadena(), 3, "se gastaron las 3 reanudaciones");
    const peticiones = sim.fakes.peticionesProfiles();
    await sleep(1000);
    assert.equal(sim.fakes.peticionesProfiles(), peticiones, "agotado el presupuesto no se dispara ninguna carga más");
  } finally {
    await limpiar();
  }
});

// --- H3. Una carga colgada fuera de la cadena también se recupera ---

test("recarga H: una carga colgada arrancada a mano se recupera por el reintento que arma al arrancar", async () => {
  // Sin cadena en juego: la primera petición de profiles se cuelga y
  // la carga se arranca directamente (como el manejador de auth o el
  // montaje). Antes de H, esa carga no dejaba ningún reintento vivo;
  // ahora el arranque mismo arma el siguiente peldaño y la carga
  // nueva sale. toolsDelayMs corto (50 ms) para que la carga nueva
  // complete antes de que el segundo peldaño arranque otra en
  // paralelo (perro guardián de F): solo hacen falta 2 peticiones.
  const fakes = installFakes({ colgarPrimerPerfil: true, toolsDelayMs: 50 });
  workspaceTest.establecerEscalonReintentoCargaMs([100, 200, 300, 400, 500]);
  workspaceTest.establecerPausaReanudacionCadenaMs(500);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setClient();
  fakes.setUser();
  try {
    void loadToolsWorkspace(); // se cuelga; no se espera
    const inicio = Date.now();
    while (Date.now() - inicio < 5000) {
      if (toolsWorkspace.loaded) break;
      await sleep(50);
    }
    assert.equal(toolsWorkspace.loaded, true, "la carga colgada debe recuperarse por el reintento");
    assert.equal(toolsWorkspace.profiles.length, 1);
    assert.equal(toolsWorkspace.profiles[0].id, PERFIL.id);
    assert.equal(fakes.peticionesProfiles(), 2, "solo hizo falta una carga nueva");
  } finally {
    await limpiar();
  }
});

// --- H4. El cierre de sesión cancela la reanudación ---

test("recarga H: resetToolsWorkspace cancela la reanudación pendiente y no dispara más cargas", async () => {
  const sim = await simularRecargaReal({ fallarPerfiles: true });
  try {
    // Se deja agotar la primera cadena (1,5 s) y armarse la primera
    // reanudación (pausa 0,5 s). La espera es por condición, no por
    // tiempo fijo: con la suite en paralelo los temporizadores se
    // retrasan y el sueño fijo de 2 s quedaba justo (la reanudación
    // se arma a ~1,65 s y el margen era de ~350 ms). Reparación L.
    assert.equal(
      await esperarCondicion(() => workspaceTest.reanudacionCadenaPendiente(), 8000),
      true,
      "la reanudación debe estar armada",
    );
    const peticiones = sim.fakes.peticionesProfiles();
    resetToolsWorkspace();
    assert.equal(workspaceTest.reintentoCargaPendiente(), false);
    assert.equal(workspaceTest.reanudacionCadenaPendiente(), false);
    assert.equal(workspaceTest.reanudacionesCadena(), 0);
    await sleep(1500);
    assert.equal(sim.fakes.peticionesProfiles(), peticiones, "tras el cierre no se dispara ninguna carga más");
  } finally {
    await limpiar();
  }
});

// --- H5. Sin sesión no se reanuda nada ---

test("recarga H: con la cadena agotada y sin sesión, no se programa ninguna reanudación", async () => {
  // El cliente y el usuario no se resuelven nunca: cada carga falla
  // con "sin cliente" y la cadena se agota. Sin sesión no hay nada
  // que reintentar: el manejador de auth disparará la carga cuando
  // la sesión se resuelva.
  const fakes = installFakes({});
  workspaceTest.establecerEscalonReintentoCargaMs([100, 200, 300, 400, 500]);
  workspaceTest.establecerPausaReanudacionCadenaMs(500);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  resetTablasHibridoWorkspace();
  globalThis.sessionStorage = fakeStorage();
  try {
    // Sin cliente: el montaje no corre aquí; se arranca la carga a
    // mano, como haría syncHibridoIsland, y se deja agotar la cadena.
    void loadToolsWorkspace();
    await sleep(2500);
    assert.equal(toolsWorkspace.loaded, false);
    assert.equal(workspaceTest.reintentoCargaPendiente(), false);
    assert.equal(workspaceTest.reanudacionCadenaPendiente(), false, "sin sesión no se reanuda");
    assert.equal(workspaceTest.reanudacionesCadena(), 0);
    // Y cuando la sesión se resuelve, la carga sale por el camino
    // normal del manejador de auth.
    fakes.setClient();
    fakes.setUser();
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, true);
    assert.equal(toolsWorkspace.profiles.length, 1);
  } finally {
    await limpiar();
  }
});
