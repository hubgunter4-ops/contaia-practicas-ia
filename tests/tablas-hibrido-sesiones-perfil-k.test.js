// Reparación K — Sesiones por perfil con v120: al cambiar de perfil
// fuera de la isla (selector del panel de Herramientas), el desplegable
// de sesiones del Creador seguía ofreciendo las sesiones del RFC
// anterior ("Prueba Paso 8" y "Prueba Aislamiento", de XAXX, bajo
// AAA010101AAA, que no tiene sesiones). La lista NO estaba filtrada
// por perfil. Causas (las tres se corrigen):
//
//   R-K2a. Fusión en vuelo + cambio de RFC: la continuación de
//       intentarRestauracionRemota aplicaba la lista capturada aunque
//       el cliente ya había cambiado, y la auto-activación (una sola
//       sesión) activaba la sesión del RFC anterior con el cliente
//       nuevo; el reintento pendiente resolvía entonces el RFC por
//       esa sesión obsoleta (resolverRfcPagos da prioridad a la
//       sesión, decisión H para Nora) y escribía sesiones de XAXX
//       bajo la clave AAA. Fix: la fusión resuelve el RFC solo por
//       el clientId, y la continuación descarta la fusión si el
//       cliente cambió mientras volaba (el reintento trae la lista
//       del RFC actual).
//   R-K2b. Sin filtro por pertenencia: listarSesionesPagos devolvía
//       el mapa tal cual, así que una contaminación histórica se
//       mostraba. Fix: solo se ofrecen las sesiones del cliente
//       activo (rfc igual al clientId, o sin marca de pertenencia).
//   R-K2c. La fusión nunca eliminaba: una local de otro perfil se
//       conservaba bajo la clave actual y su homónima remota (mismo
//       nombre, otro id) quedaba fuera por el porNombre. Fix: la
//       fusión suelta las locales de otro perfil y el porNombre se
//       construye con las conservadas.
//
// Enigma "Q": Q es solo remota (nunca se creó por la isla) y entra al
// mapa únicamente por la fusión del RFC al que pertenece (XAXX); la
// lista contaminada bajo AAA se escribió antes de que Q existiera en
// el servidor (o sin que una fusión contaminante la trajera), así que
// Q aparece solo bajo XAXX mientras las dos locales sí filtran a AAA.
// Con el filtro y la limpieza de la fusión, Q sigue apareciendo solo
// bajo XAXX, que es lo correcto: pertenece a XAXX.

import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { fusionarSesionesPagosRemotas } from "../src/tablas-hibrido/pagos-borrador-remoto.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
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

// Monta la isla en XAXX con una sola sesión ("Prueba Paso 8") y una
// fusión remota lenta (300 ms). Devuelve el manager y el host.
async function montarIslaK2({ sesionesRemotasPorRfc, demoraFusionMs = 300, borradorSesiones }) {
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  globalThis.document = new EventTarget();
  globalThis.window = { __contaiaAuth: { client: {}, user: { ...USUARIO } } };
  resetToolsWorkspace();
  resetTablasHibridoWorkspace();
  toolsWorkspace.profiles = [{ ...PERFIL_X }, { ...PERFIL_A }];
  toolsWorkspace.selectedProfileId = PERFIL_X.id;
  toolsWorkspace.loaded = true;
  saveTablasHibridoSession(storage, {
    template: "pagos", columns: [], period: "2026",
    clientId: PERFIL_X.id,
    pagos: {
      sesion: { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion" },
      sesiones: borradorSesiones || { [PERFIL_X.id]: [{ id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: "remota-x-1" }] },
      pestana: "detalle", filtro: "todas", operacionDetalle: null,
      validacionesActivas: {},
      carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
    },
  });
  const host = capturingHost();
  const fetchPagos = async (url) => {
    const u = String(url);
    const match = u.match(/\/sesiones\?rfc=([^&]+)/);
    if (match) {
      const rfc = decodeURIComponent(match[1]);
      await sleep(demoraFusionMs);
      const sesiones = (sesionesRemotasPorRfc && sesionesRemotasPorRfc[rfc]) || [];
      return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ data: sesiones }) };
    }
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  const manager = createIslandManager({
    host,
    registry: registryConRetraso(20),
    session: { storage, hasSession: true },
    capabilitiesFor: () => ({
      getFiscalProfiles: () => toolsWorkspace.profiles.map((p) => ({ id: p.id, name: p.legal_name, rfc: p.rfc, regimen: p.tax_regime })),
      getSelectedProfileId: () => toolsWorkspace.selectedProfileId,
      getCurrentUser: () => globalThis.window.__contaiaAuth?.user || null,
      getAccessToken: async () => TOKEN,
      fetchPagos,
    }),
  });
  await manager.navigate("hibrido", { reason: "navigation" });
  return { manager, host, storage };
}

async function limpiar() {
  resetToolsWorkspace();
  resetTablasHibridoWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.sessionStorage;
}

// --- R-K2a. Fusión en vuelo + cambio de RFC ---

test("sesiones K: fusión en vuelo + cambio a AAA no activa la sesión de XAXX ni contamina su lista", async () => {
  const { manager } = await montarIslaK2({
    sesionesRemotasPorRfc: {
      [RFC_X]: [{ id: "remota-x-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC_X }],
      [RFC_A]: [],
    },
  });
  try {
    assert.equal(tablasHibridoState.clientId, PERFIL_X.id, "la isla monta en XAXX");
    // La fusión de XAXX vuela (300 ms). Cambiar de perfil fuera de la
    // isla: la transición J2 limpia la sesión y difiere la fusión.
    await sleep(50);
    toolsWorkspace.selectedProfileId = PERFIL_A.id;
    manager.update();
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "la transición J2 cambia el cliente a AAA");
    assert.equal(tablasHibridoState.pagosSesion, null, "al cambiar de perfil no hay sesión activa");
    await sleep(900);
    assert.equal(tablasHibridoState.pagosSesion, null, "la fusión en vuelo de XAXX no debe activar su sesión bajo AAA");
    const listaAaa = tablasHibridoState.pagosSesiones[PERFIL_A.id] || [];
    assert.deepEqual(listaAaa.map((s) => s.nombre), [], "la lista de AAA no debe traer sesiones de XAXX");
  } finally {
    await limpiar();
  }
});

// --- R-K2b. El desplegable no filtra por pertenencia ---

test("sesiones K: con el mapa contaminado, el desplegable bajo AAA no ofrece sesiones de XAXX", async () => {
  const { manager, host } = await montarIslaK2({
    // Reparación M — La lista remota de XAXX trae la sesión del
    // borrador ("remota-x-1"): el borrador conserva el remotaId
    // desde M3a, así que una lista vacía del servidor + una sesión
    // local con remotaId es el caso que la purga de L2 suelta por
    // diseño (el servidor es la autoridad: un remotaId que no está
    // en la lista del RFC no es de este RFC). Antes de M3a el
    // borrador borraba el remotaId al cargar y la sesión sobrevivía
    // a la fusión sin que el servidor la conociera; ese era un
    // accidente del borrador, no el contrato del test. Lo que este
    // test verifica es el filtro del desplegable bajo AAA, no una
    // lista remota vacía.
    sesionesRemotasPorRfc: {
      [RFC_X]: [{ id: "remota-x-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC_X }],
      [RFC_A]: [],
    },
    demoraFusionMs: 20,
  });
  try {
    toolsWorkspace.selectedProfileId = PERFIL_A.id;
    manager.update();
    await sleep(300);
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id);
    // Contaminación como la de vivo: sesiones de XAXX bajo la clave AAA.
    tablasHibridoState.pagosSesiones[PERFIL_A.id] = [
      { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: "remota-x-1" },
      { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: "remota-x-2" },
    ];
    manager.update();
    await sleep(100);
    assert.deepEqual(listarSesionesPagos(), [], "bajo AAA la lista debe estar vacía aunque el mapa traiga sesiones de XAXX");
    // El nombre del perfil ("Empresa Prueba Paso 8") sí aparece en el
    // selector de RFC: la aserción se acota al desplegable de sesión.
    const selectorSesion = host.innerHTML.match(/<select data-th-pagos-sesion[^>]*>.*?<\/select>/s)?.[0] || "";
    assert.doesNotMatch(selectorSesion, /Prueba Paso 8/, "el desplegable bajo AAA no debe ofrecer Prueba Paso 8");
    assert.doesNotMatch(selectorSesion, /Prueba Aislamiento/, "el desplegable bajo AAA no debe ofrecer Prueba Aislamiento");
    toolsWorkspace.selectedProfileId = PERFIL_X.id;
    manager.update();
    await sleep(300);
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Paso 8"],
      "bajo XAXX la sesión propia debe seguir ofreciéndose",
    );
  } finally {
    await limpiar();
  }
});

// --- R-K2c. La fusión conserva la local de otro perfil ---

test("sesiones K: fusionarSesionesPagosRemotas suelta la local de otro perfil y deja entrar la remota de este RFC", () => {
  const locales = [
    { id: "sesion-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: PERFIL_X.id, remotaId: "remota-x-1" },
    { id: "sesion-9", nombre: "Local pendiente", tipo: "sesion", rfc: PERFIL_A.id },
  ];
  // La lista remota de AAA trae OTRA sesión con el mismo nombre
  // (mismo nombre, otro id: otra sesión, otro RFC).
  const remotas = [{ id: "remota-a-1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC_A }];
  const fusionadas = fusionarSesionesPagosRemotas(locales, remotas, PERFIL_A.id);
  assert.deepEqual(
    fusionadas.map((s) => s.nombre),
    ["Local pendiente", "Prueba Paso 8"],
    "la local de XAXX se suelta; la remota de AAA entra con su propio id",
  );
  assert.equal(fusionadas[1].id, "remota-a-1");
  assert.equal(fusionadas[1].remotaId, "remota-a-1");
  assert.equal(locales[0].remotaId, "remota-x-1", "no muta la lista local");
});
