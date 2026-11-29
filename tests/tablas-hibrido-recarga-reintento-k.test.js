// Reparación K — Recarga con v120: J1 no restauró el perfil en vivo
// (10 min en "Sin perfil fiscal", ni los perfiles cargaban; tras la
// segunda recarga desapareció hasta el reporte de parseo en caché).
// La ruta de carga SÍ corre al recargar, pero tres regímenes la dejan
// sin salida, todos con el mismo síntoma (recarga: nada; navegación:
// el perfil aparece):
//
//   R-K1A. Pérdida falsa: el temporizador de pérdida (1,5 s) verifica
//       la sesión en vivo y verificarSesionViva devolvía null tanto
//       con "sin sesión" como con "no se pudo comprobar" (getSession
//       colgado por un refresco atascado). Main.js declaraba la
//       pérdida, el reset cancelaba la cadena y vaciaba la isla, y
//       con el refresco colgado no llegaba ningún evento detrás que
//       la rescatara. Fix: verificarSesionViva es tri-estado
//       (viva / muerta / desconocida) y main.js vuelve a comprobar
//       ante "desconocida" en vez de declarar.
//   R-K1B. Cadena muerta en silencio: programarReanudacionCadena,
//       programarColaLarga y la espera por 429 retornaban sin armar
//       nada si el usuario de tool-state aún era null. En recarga el
//       usuario llega tarde y la cadena podía agotarse en esa ventana
//       sin dejar ningún temporizador vivo. Fix: las tres se arman
//       siempre; sin usuario el tick pasa a la cola larga (una
//       comprobación por minuto, sin petición) en vez de morir.
//   R-K1C. Lista vacía + selección DESCONOCIDA: la lectura de la
//       selección guardada devolvía "" tanto cuando no había selección
//       como cuando no pudo correr (usuario aún no llegado), y la
//       lista vacía se asentaba en loaded=true sin reintento. El fix
//       J1 solo rearmaba cuando la selección NOMBRA un perfil. Fix:
//       la lectura devuelve null cuando no pudo correr y la lista
//       vacía con selección desconocida no se asienta: la cadena
//       sigue viva y la próxima carga relee con el usuario ya
//       disponible (un usuario nuevo sin selección sí se asienta).

import test from "node:test";
import assert from "node:assert/strict";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { verificarSesionViva } from "../src/auth/verificar-sesion.js";
import { __test as workspaceTest } from "../src/tools/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC = "XAXX010101000";
const PERFIL = { id: "perfil-paso8", legal_name: "Empresa Prueba Paso 8", rfc: RFC, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function installFakes({ toolsDelayMs = 20, perfilesVaciosPrimerIntento = false } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  let sesionLista = false;
  let peticionesProfiles = 0;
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
    if (!u.startsWith("/api/tools")) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const q = new URLSearchParams(u.split("?")[1] || "");
    const recurso = q.get("resource");
    await sleep(toolsDelayMs);
    const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      return ok(perfilesVaciosPrimerIntento && peticionesProfiles === 1 ? [] : [{ ...PERFIL }]);
    }
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    target, fakeClient,
    peticionesProfiles: () => peticionesProfiles,
    setClient() { globalThis.window.__contaiaAuth = { client: fakeClient, user: null }; },
    // Sesión a nivel cliente (getSession la ve) pero usuario de la app
    // aún no llegado (window.__contaiaAuth.user null): el régimen de
    // recarga en el que el token existe y updateAuthUser aún no corrió.
    setSessionSinUsuario() { sesionLista = true; globalThis.window.__contaiaAuth = { client: fakeClient, user: null }; },
    setUser() {
      sesionLista = true;
      globalThis.window.__contaiaAuth = { client: fakeClient, user: { ...USUARIO } };
    },
  };
}

async function esperarCondicion(condicion, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return true;
    await sleep(50);
  }
  return condicion();
}

function algunTemporizador() {
  return workspaceTest.limiteTasaPendiente()
    || workspaceTest.reintentoCargaPendiente()
    || workspaceTest.reanudacionCadenaPendiente()
    || workspaceTest.colaLargaPendiente();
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

// --- R-K1A. verificarSesionViva: colgado != sin sesión ---

test("recarga K: verificarSesionViva distingue viva / muerta / desconocida", async () => {
  const conCliente = (getSession) => { globalThis.window = { __contaiaAuth: { client: { auth: { getSession } }, user: null } }; };
  const sesionConUsuario = { data: { session: { user: { ...USUARIO } }, error: null } };
  const sesionVacia = { data: { session: null }, error: null };
  try {
    conCliente(async () => sesionConUsuario);
    assert.deepEqual(await verificarSesionViva(), { estado: "viva", usuario: { ...USUARIO } });
    conCliente(async () => sesionVacia);
    assert.deepEqual(await verificarSesionViva(), { estado: "muerta", usuario: null });
    globalThis.window = { __contaiaAuth: { client: null, user: null } };
    assert.deepEqual(await verificarSesionViva(), { estado: "desconocida", usuario: null });
    conCliente(async () => new Promise(() => {}));
    const inicio = Date.now();
    assert.deepEqual(await verificarSesionViva({ timeoutMs: 100 }), { estado: "desconocida", usuario: null });
    assert.ok(Date.now() - inicio < 2000, "la comprobación no debe esperar más que el tiempo límite");
  } finally {
    delete globalThis.window;
  }
});

// --- R-K1B. La cadena muere cuando el usuario aún es null ---

test("recarga K: cadena agotada sin usuario de tool-state, queda algún temporizador vivo y el perfil carga al llegar el usuario", async () => {
  const fakes = installFakes({});
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(300);
  workspaceTest.establecerPausaColaLargaMs(300);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    void loadToolsWorkspace();
    await sleep(2000);
    assert.equal(toolsWorkspace.loaded, false, "sin sesión no hay perfiles");
    assert.equal(algunTemporizador(), true, "agotada la cadena sin usuario debe quedar algún temporizador vivo (reanudación o cola larga)");
    fakes.setClient();
    fakes.setUser();
    assert.equal(
      await esperarCondicion(() => toolsWorkspace.loaded && toolsWorkspace.profiles.length === 1, 5000),
      true,
      "al llegar el usuario la cadena debe cargar el perfil sola",
    );
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL.id);
  } finally {
    await limpiar();
  }
});

// --- R-K1C. Lista vacía + selección desconocida se asienta ---

test("recarga K: profiles vacía con selección desconocida no se asienta y el perfil se adopta al releer", async () => {
  const fakes = installFakes({ perfilesVaciosPrimerIntento: true, toolsDelayMs: 20 });
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(300);
  workspaceTest.establecerPausaColaLargaMs(300);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  fakes.setSessionSinUsuario();
  try {
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "la primera lectura llegó vacía");
    assert.equal(toolsWorkspace.loaded, false, "con la selección desconocida la lista vacía no debe asentarse");
    assert.equal(algunTemporizador(), true, "la cadena debe seguir viva para releer la lista");
    fakes.setUser();
    assert.equal(
      await esperarCondicion(() => toolsWorkspace.profiles.length === 1 && toolsWorkspace.selectedProfileId === PERFIL.id, 5000),
      true,
      "al llegar el usuario y releer, el perfil debe adoptarse solo",
    );
    assert.equal(toolsWorkspace.loaded, true);
  } finally {
    await limpiar();
  }
});
