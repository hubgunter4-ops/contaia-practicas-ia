// Reparación L — Recarga con v122: el cliente se asentaba en
// silencio tras un 200 con la lista vacía.
//
// Evidencia en vivo v122 (2026-11-29 13:07–13:23 CST, deployment
// Gio2D7XtX): tras la recarga, 28 GET /api/tools con 200 en dos
// ráfagas y luego SILENCIO TOTAL 9 min 56 s (ni /api/tools ni ninguna
// solicitud a contaia.site). Sin 401/429/500. La cadena de reintentos
// (peldaños, reanudaciones, cola larga cada 60 s) debería seguir
// llamando y no llamaba. La hipótesis del 429 quedó descartada para
// esa ventana.
//
//   R-L1a. Asentamiento en vacío: una carga que devuelve 200 con []
//       y selección guardada confirmada como "" se asentaba en
//       loaded=true con la lista vacía y CANCELABA TODOS los
//       temporizadores (también la cola larga). El refinado tardío
//       (J1) no rearmaba (la selección "" es falsy). La app creía que
//       tuvo éxito — es el estado correcto de un usuario nuevo — y no
//       volvía a preguntar jamás, aunque el [] fuera transitorio.
//       Fix: el éxito con la lista vacía deja la cola larga viva
//       (1 petición/min, muy por debajo del límite 60/10 min) y los
//       temporizadores (peldaño y cola) tratan "loaded con la lista
//       vacía" como pendiente, no como éxito.
//   R-L1b. Reset sin re-arme: resetToolsWorkspace() cancelaba todos
//       los temporizadores y no dejaba ninguno vivo. Si tras el reset
//       no llegaba ningún evento de auth detrás (el refresco no
//       dispara otro), nada volvía a cargar hasta navegar. Fix: el
//       reset rearma la cola larga; su tick solo pide cuando hay
//       cliente y usuario, así que un cierre real no cuesta nada.
//   R-L1c. Un throw de getSession era "muerta": verificarSesionViva
//       devolvía "muerta" cuando getSession LANZABA, y main.js
//       declaraba la pérdida y reseteaba. Un lanzamiento no prueba
//       que no haya sesión (contención del refresco en la ventana de
//       recarga): es "desconocida". Fix: el lanzamiento es
//       "desconocida" y main.js acota las recomprobaciones (12 × 5 s
//       = 60 s, la ventana de caché de un refresco fallido) antes de
//       declarar.

import test from "node:test";
import assert from "node:assert/strict";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { verificarSesionViva } from "../src/auth/verificar-sesion.js";
import { __test as workspaceTest } from "../src/tools/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function installFakes({ perfiles = "llenos", seleccionGuardada = "" } = {}) {
  const target = new EventTarget();
  globalThis.document = target;
  let peticionesProfiles = 0;
  let modoPerfiles = perfiles; // "llenos" | "vacios" | "vacios-luego-llenos"
  const fakeClient = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: TOKEN, user: { ...USUARIO } } }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { state: { selectedProfileId: seleccionGuardada }, schema_version: "1", updated_at: new Date().toISOString() },
            error: null,
          }),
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
}

// --- R-L1a. 200 con [] + selección "" no se asienta en silencio ---

test("recarga L: profiles vacía con selección confirmada vacía deja la cola larga viva y relee", async () => {
  const fakes = installFakes({ perfiles: "vacios-luego-llenos", seleccionGuardada: "" });
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(200);
  workspaceTest.establecerPausaColaLargaMs(200);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "la primera lectura llegó vacía");
    assert.equal(toolsWorkspace.loaded, true, "el asentamiento en vacío sigue marcando loaded=true (usuario nuevo)");
    assert.equal(
      algunTemporizador(),
      true,
      "tras asentarse en vacío debe quedar algún temporizador vivo (la cola larga) para releer",
    );
    const peticionesTrasAsentar = fakes.peticionesProfiles();
    assert.equal(
      await esperarCondicion(
        () => toolsWorkspace.profiles.length === 2 && toolsWorkspace.loaded === true,
        5000,
      ),
      true,
      "la relectura de fondo debe traer los perfiles cuando el servidor ya los devuelve",
    );
    assert.ok(fakes.peticionesProfiles() > peticionesTrasAsentar, "la relectura debe haber pedido profiles de nuevo");
    assert.equal(workspaceTest.colaLargaPendiente(), false, "con perfiles ya cargados la cola larga se cancela");
  } finally {
    await limpiar();
  }
});

// --- R-L1b. Reset sin re-arme: la cola larga queda viva ---

test("recarga L: tras un reset queda la cola larga viva y el perfil se recupera solo", async () => {
  const fakes = installFakes({ perfiles: "llenos", seleccionGuardada: PERFIL_X.id });
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(200);
  workspaceTest.establecerPausaColaLargaMs(200);
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, true, "la carga inicial debe dejar el perfil");
    assert.equal(toolsWorkspace.profiles.length, 2);
    resetToolsWorkspace();
    assert.equal(toolsWorkspace.loaded, false, "el reset vacía el estado");
    assert.equal(
      algunTemporizador(),
      true,
      "tras el reset debe quedar algún temporizador vivo (la cola larga)",
    );
    assert.equal(
      await esperarCondicion(() => toolsWorkspace.loaded && toolsWorkspace.profiles.length === 2, 5000),
      true,
      "sin ningún evento detrás, la cola larga debe recargar el perfil sola",
    );
  } finally {
    await limpiar();
  }
});

// --- R-L1c. Un throw de getSession es "desconocida", no "muerta" ---

test("recarga L: verificarSesionViva con getSession que lanza es desconocida, no muerta", async () => {
  globalThis.window = { __contaiaAuth: { client: { auth: { getSession: async () => { throw new Error("Lock timeout"); } } }, user: null } };
  try {
    assert.deepEqual(
      await verificarSesionViva({ timeoutMs: 200 }),
      { estado: "desconocida", usuario: null },
    );
  } finally {
    delete globalThis.window;
  }
});

test("recarga L: verificarSesionViva con getSession que resuelve sin sesión sigue siendo muerta", async () => {
  globalThis.window = { __contaiaAuth: { client: { auth: { getSession: async () => ({ data: { session: null }, error: null }) } }, user: null } };
  try {
    assert.deepEqual(
      await verificarSesionViva({ timeoutMs: 200 }),
      { estado: "muerta", usuario: null },
    );
  } finally {
    delete globalThis.window;
  }
});
