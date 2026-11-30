// Reparación M — M1: la cola larga no muere tras la recarga
// En vivo v124 (2026-11-29): 16 GET /api/tools con 200 en una rafaga de 1,45 s al recargar y luego SILENCIO TOTAL 10 min 55 s pese a la cola larga de L1 (1 peticion/min). La cadena muere porque el refinado tardio no rearma con seleccion "" y el tick de la cola larga se frenaba en __contaiaAuth.user: un evento tardio sin usuario (INITIAL_SESSION nulo tras un getSession con usuario, o un refresco transitorio) dejaba la cola tickeando en silencio con la sesion valida. El fix quita el freno de usuario (solo cliente) y trata loaded-con-lista-vacia como pendiente en la reanudacion y en la espera por 429. El cierre real se distingue por la sesion, no por el usuario (sin sesion la carga falla rapido y no hay fetch).
//
import test from "node:test";
import assert from "node:assert/strict";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace, __test as workspaceTest } from "../src/tools/workspace.js";
import { pickPagosDraftState, saveTablasHibridoSession, loadTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { fusionarSesionesPagosRemotas } from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { createIslandManager } from "../src/app/island-manager.js";


const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";
const REMOTA_PASO8 = "11111111-1111-4111-8111-111111111111";
const REMOTA_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";


// ---------- Harness M1 (carga de perfiles) ----------

function instalarFakesM1({ perfiles = "vacios", seleccionGuardada = "", usuarioPresente = true, sesionEnGetSession = true } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  let peticionesProfiles = 0;
  let modoPerfiles = perfiles; // "vacios" | "llenos" | "vacios-luego-llenos"
  const estado = { usuarioPresente, sesionEnGetSession };
  const fakeClient = {
    auth: {
      getSession: async () => {
        await sleep(5);
        if (!estado.sesionEnGetSession) return { data: { session: null }, error: null };
        return { data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            await sleep(5);
            if (seleccionGuardada === null) return { data: null, error: { message: "sin fila" } };
            return {
              data: { state: { selectedProfileId: seleccionGuardada }, schema_version: "1", updated_at: new Date().toISOString() },
              error: null,
            };
          },
        }),
      }),
    }),
  };
  globalThis.window = { __contaiaAuth: { client: fakeClient, user: estado.usuarioPresente ? { ...USUARIO } : null } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    await sleep(20);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      if (modoPerfiles === "vacios") return ok([]);
      if (modoPerfiles === "vacios-luego-llenos") return ok(peticionesProfiles <= 1 ? [] : [{ ...PERFIL_X }, { ...PERFIL_A }]);
      return ok([{ ...PERFIL_X }, { ...PERFIL_A }]);
    }
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    peticionesProfiles: () => peticionesProfiles,
    setModoPerfiles: (modo) => { modoPerfiles = modo; },
    setUsuarioPresente: (valor) => {
      estado.usuarioPresente = valor;
      globalThis.window.__contaiaAuth.user = valor ? { ...USUARIO } : null;
    },
    setSesionEnGetSession: (valor) => { estado.sesionEnGetSession = valor; },
  };
}

function acortarTiemposM1() {
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(200);
  workspaceTest.establecerPausaColaLargaMs(200);
  workspaceTest.establecerTiempoLimiteCargaPerfilesMs(1000);
}

async function limpiarM1() {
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

function algunTemporizador() {
  return workspaceTest.limiteTasaPendiente()
    || workspaceTest.reintentoCargaPendiente()
    || workspaceTest.reanudacionCadenaPendiente()
    || workspaceTest.colaLargaPendiente();
}

// Dispara una ráfaga como la de la recarga: montaje + manejador de
// auth + peldaños, varias cargas en paralelo que devuelven 200 [].
async function rafagaRecarga() {
  await Promise.allSettled([loadToolsWorkspace(), loadToolsWorkspace(), loadToolsWorkspace()]);
  await sleep(100);
}

// --- M1a (control). Ráfaga con [] + selección "" y usuario presente:
// la cola larga debe seguir pidiendo. ---

test("recarga M: rafaga vacia con seleccion '' y usuario presente sigue pidiendo (control)", async () => {
  const fakes = instalarFakesM1({ perfiles: "vacios", seleccionGuardada: "", usuarioPresente: true });
  acortarTiemposM1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await rafagaRecarga();
    const trasRafaga = fakes.peticionesProfiles();
    assert.ok(trasRafaga >= 3, `la rafaga debe haber pedido profiles (${trasRafaga})`);
    assert.equal(toolsWorkspace.loaded, true, "el asentamiento en vacio marca loaded=true");
    assert.equal(toolsWorkspace.profiles.length, 0);
    await sleep(1500);
    assert.ok(
      fakes.peticionesProfiles() > trasRafaga,
      `la cola larga debe seguir pidiendo con el usuario presente (rafaga ${trasRafaga}, ahora ${fakes.peticionesProfiles()})`,
    );
  } finally {
    await limpiarM1();
  }
});

// --- M1b. Ráfaga con [] + selección "" y usuario AUSENTE desde el
// inicio (sesión válida en getSession, pero __contaiaAuth.user null:
// el régimen de recarga en que el usuario llega tarde o un evento
// tardío sin usuario lo borra). La cola larga NO debe depender del
// usuario: la carga falla rápido sin sesión y no quema presupuesto. ---

test("recarga M: rafaga vacia con seleccion '' y usuario ausente sigue pidiendo", async () => {
  const fakes = instalarFakesM1({ perfiles: "vacios", seleccionGuardada: "", usuarioPresente: false, sesionEnGetSession: true });
  acortarTiemposM1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await rafagaRecarga();
    const trasRafaga = fakes.peticionesProfiles();
    assert.ok(trasRafaga >= 3, `la rafaga debe haber pedido profiles (${trasRafaga})`);
    await sleep(1500);
    assert.ok(
      fakes.peticionesProfiles() > trasRafaga,
      `sin usuario la cola larga debe seguir pidiendo igual (rafaga ${trasRafaga}, ahora ${fakes.peticionesProfiles()})`,
    );
  } finally {
    await limpiarM1();
  }
});

// --- M1c. Usuario presente en la ráfaga y evento tardío sin usuario
// después (INITIAL_SESSION nulo tras un getSession con usuario, R3b
// de K): la cola larga no debe morir con el usuario. ---

test("recarga M: evento tardio sin usuario no mata la cola larga", async () => {
  const fakes = instalarFakesM1({ perfiles: "vacios", seleccionGuardada: "", usuarioPresente: true });
  acortarTiemposM1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await rafagaRecarga();
    const trasRafaga = fakes.peticionesProfiles();
    assert.ok(trasRafaga >= 3, `la rafaga debe haber pedido profiles (${trasRafaga})`);
    // El evento tardío sin usuario borra __contaiaAuth.user.
    fakes.setUsuarioPresente(false);
    await sleep(1500);
    assert.equal(
      workspaceTest.colaLargaPendiente(),
      true,
      "la cola larga debe seguir armada tras perder al usuario (el temporizador vive; lo que muere es la peticion)",
    );
    assert.ok(
      fakes.peticionesProfiles() > trasRafaga,
      `tras perder al usuario la cola larga debe seguir pidiendo (rafaga ${trasRafaga}, ahora ${fakes.peticionesProfiles()})`,
    );
  } finally {
    await limpiarM1();
  }
});

// --- M1d (cota). Sin sesión de verdad (cierre de sesión: getSession
// sin sesión), la cola larga NO debe producir peticiones a /api/tools:
// la carga falla rápido antes del fetch. ---

test("recarga M: sin sesion la cola larga no produce peticiones (falla rapido)", async () => {
  const fakes = instalarFakesM1({ perfiles: "vacios", seleccionGuardada: "", usuarioPresente: false, sesionEnGetSession: false });
  acortarTiemposM1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await rafagaRecarga();
    const trasRafaga = fakes.peticionesProfiles();
    await sleep(1500);
    assert.equal(
      fakes.peticionesProfiles(),
      trasRafaga,
      `sin sesion no debe haber peticiones nuevas a /api/tools (rafaga ${trasRafaga}, ahora ${fakes.peticionesProfiles()})`,
    );
    assert.equal(algunTemporizador(), true, "debe quedar algun temporizador vivo (la cola larga) para el proximo inicio de sesion");
  } finally {
    await limpiarM1();
  }
});

// --- M1e. Ráfaga con [] y selección NOMBRADA (el perfil guardado):
// el refinado tardío debe rearmar la cadena y seguir pidiendo. ---

test("recarga M: rafaga vacia con seleccion nombrada sigue pidiendo", async () => {
  const fakes = instalarFakesM1({ perfiles: "vacios", seleccionGuardada: PERFIL_X.id, usuarioPresente: true });
  acortarTiemposM1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await rafagaRecarga();
    const trasRafaga = fakes.peticionesProfiles();
    assert.ok(trasRafaga >= 3, `la rafaga debe haber pedido profiles (${trasRafaga})`);
    await sleep(1500);
    assert.ok(
      fakes.peticionesProfiles() > trasRafaga,
      `con seleccion nombrada debe seguir pidiendo (rafaga ${trasRafaga}, ahora ${fakes.peticionesProfiles()})`,
    );
  } finally {
    await limpiarM1();
  }
});

