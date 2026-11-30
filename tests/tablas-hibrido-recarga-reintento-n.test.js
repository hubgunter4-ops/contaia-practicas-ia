// Reparación N — N1: un fallo transitorio tras un éxito no vacía el perfil
// En vivo v127 (2026-11-29): la ráfaga de la recarga cargaba los perfiles
// (200 + deadlines con profileId) y «Sin perfil fiscal» duraba ~10 min con
// SILENCIO TOTAL entre ráfagas (9 min 33 s). Causa: una carga posterior al
// éxito — la que dispara el manejador de auth en "tools" ante un
// TOKEN_REFRESHED, sin condición de loaded — fallaba en getSession (el
// refresco del token en contención) y su catch vaciaba el almacén bueno
// (la guarda G solo miraba si otra carga aplicó durante SU vuelo; esta
// arrancó DESPUÉS del éxito, así que aplicadaAlEmpezar === ultima y el
// fallo vaciaba). La cadena rearmada moría igual en getSession (sin token
// no hay fetch: el silencio) y el perfil no volvía hasta cerrar sesión.
// El fix: solo una sesión muerta (401/403) o no tener nada que conservar
// vacía; un fallo transitorio conserva la lista buena, la selección y las
// señales, pone loaded=false para que la cadena rearmada sí relea, y el
// perfil sigue visible mientras el refresco llega.
//
import test from "node:test";
import assert from "node:assert/strict";
import { loadToolsWorkspace, toolsWorkspace, resetToolsWorkspace, __test as workspaceTest } from "../src/tools/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";

function instalarFakesN1() {
  const target = new EventTarget();
  globalThis.document = target;
  let peticionesProfiles = 0;
  // profiles: función (nº de petición) => "llenos" | "vacios" | "401" | Error
  let modoPerfiles = () => "llenos";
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
    if (recurso === "profiles") {
      peticionesProfiles += 1;
      const modo = modoPerfiles(peticionesProfiles);
      if (modo instanceof Error) throw modo;
      if (modo === "401") {
        return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ error: "Sesión no válida." }) };
      }
      if (modo === "error-http") {
        // Respuesta de error del servidor SIN status (como el mock del
        // test de privacidad de tests/tools-workspace.test.js).
        return { ok: false, json: async () => ({ error: "No se pudo consultar el perfil" }) };
      }
      if (modo === "vacios") return ok([]);
      return ok([{ ...PERFIL_X }, { ...PERFIL_A }]);
    }
    if (recurso === "alerts") return ok([]);
    if (recurso === "deadlines") return ok([]);
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  return {
    peticionesProfiles: () => peticionesProfiles,
    setModoPerfiles: (fn) => { modoPerfiles = fn; },
  };
}

function acortarTiemposN1() {
  workspaceTest.establecerEscalonReintentoCargaMs([50, 100, 150, 200, 250]);
  workspaceTest.establecerPausaReanudacionCadenaMs(200);
  workspaceTest.establecerPausaColaLargaMs(200);
  workspaceTest.establecerTiempoLimiteCargaPerfilesMs(500);
}

async function limpiarN1() {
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

// --- N1a. La carga posterior al éxito que falla (timeout) conserva
// la lista buena y la cadena rearmada la refresca. ---

test("recarga N: un fallo transitorio tras el exito conserva los perfiles y se refresca", async () => {
  const fakes = instalarFakesN1();
  acortarTiemposN1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await Promise.allSettled([loadToolsWorkspace(), loadToolsWorkspace()]);
    await sleep(300);
    assert.equal(toolsWorkspace.loaded, true, "la rafaga debe cargar");
    assert.equal(toolsWorkspace.profiles.length, 2, "la rafaga trae los dos perfiles");
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL_X.id);
    // La siguiente carga (p. ej. la del TOKEN_REFRESHED en "tools")
    // falla una sola vez: su fetch de profiles rechaza (timeout).
    // Arranca DESPUES del exito: con el codigo anterior vaciaba.
    const falloUnaVez = fakes.peticionesProfiles() + 1;
    fakes.setModoPerfiles((n) => (n === falloUnaVez ? new Error("La petición a Herramientas tardó demasiado.") : "llenos"));
    await loadToolsWorkspace();
    assert.equal(
      toolsWorkspace.profiles.length,
      2,
      "el fallo transitorio no debe vaciar la lista buena recien aplicada",
    );
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL_X.id, "la seleccion se conserva");
    assert.equal(toolsWorkspace.loaded, false, "loaded pasa a false para que la cadena rearmada relea");
    assert.ok(toolsWorkspace.error, "el error del fallo queda visible");
    assert.equal(
      workspaceTest.reintentoCargaPendiente(),
      true,
      "la cadena queda rearmada tras el fallo transitorio",
    );
    // La cadena rearmada relee y el perfil vuelve a asentarse.
    await sleep(1200);
    assert.equal(toolsWorkspace.loaded, true, "la cadena rearmada debe refrescar y asentar");
    assert.equal(toolsWorkspace.profiles.length, 2, "el refresco trae los dos perfiles");
    assert.equal(toolsWorkspace.selectedProfileId, PERFIL_X.id);
  } finally {
    await limpiarN1();
  }
});

// --- N1b. Sesión muerta (401): el almacén SÍ se vacía. ---

test("recarga N: un 401 tras el exito si vacia los perfiles (sesion muerta)", async () => {
  const fakes = instalarFakesN1();
  acortarTiemposN1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await Promise.allSettled([loadToolsWorkspace()]);
    await sleep(300);
    assert.equal(toolsWorkspace.loaded, true, "la carga debe asentar");
    assert.equal(toolsWorkspace.profiles.length, 2);
    // La siguiente carga responde 401: el servidor rechazó el token.
    const fallo401 = fakes.peticionesProfiles() + 1;
    fakes.setModoPerfiles((n) => (n === fallo401 ? "401" : "llenos"));
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "con sesion muerta la lista no se conserva");
    assert.equal(toolsWorkspace.selectedProfileId, "", "con sesion muerta la seleccion se vacia");
    assert.equal(toolsWorkspace.loaded, false);
  } finally {
    await limpiarN1();
  }
});

// --- N1d. Respuesta de error del servidor tras el éxito: SÍ vacía
// (frontera de privacidad: el servidor está alcanzable y rechazó la
// petición; esos datos ya no se pueden verificar). Es el mismo fallo
// del test de privacidad de tests/tools-workspace.test.js. ---

test("recarga N: una respuesta de error del servidor tras el exito si vacia los perfiles", async () => {
  const fakes = instalarFakesN1();
  acortarTiemposN1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    await Promise.allSettled([loadToolsWorkspace()]);
    await sleep(300);
    assert.equal(toolsWorkspace.loaded, true, "la carga debe asentar");
    assert.equal(toolsWorkspace.profiles.length, 2);
    // La siguiente carga recibe una respuesta de error del servidor
    // (ok: false, sin status, como el mock del test de privacidad).
    const falloHttp = fakes.peticionesProfiles() + 1;
    fakes.setModoPerfiles((n) => (n === falloHttp ? "error-http" : "llenos"));
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "la respuesta de error del servidor no conserva la lista");
    assert.equal(toolsWorkspace.selectedProfileId, "", "la respuesta de error del servidor vacia la seleccion");
    assert.equal(toolsWorkspace.loaded, false);
    assert.match(toolsWorkspace.error, /No se pudo consultar el perfil/);
  } finally {
    await limpiarN1();
  }
});

// --- N1c (control). La primera carga falla sin nada que conservar:
// el almacén queda vacío y la cadena viva, como antes. ---

test("recarga N: la primera carga fallida deja el almacen vacio y la cadena viva", async () => {
  const fakes = instalarFakesN1();
  acortarTiemposN1();
  resetToolsWorkspace();
  workspaceTest.cancelarReintentoCargaPerfiles();
  try {
    fakes.setModoPerfiles(() => new Error("La petición a Herramientas tardó demasiado."));
    await loadToolsWorkspace();
    assert.equal(toolsWorkspace.profiles.length, 0, "sin exito previo no hay nada que conservar");
    assert.equal(toolsWorkspace.loaded, false);
    assert.equal(
      workspaceTest.reintentoCargaPendiente(),
      true,
      "la cadena queda rearmada tras el primer fallo",
    );
  } finally {
    await limpiarN1();
  }
});
