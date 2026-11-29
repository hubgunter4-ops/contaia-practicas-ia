// Reparación J, secundario (i) — El desplegable de sesiones es una
// lista GLOBAL sin filtrar por RFC.
//
// La lista (listarSesionesPagos), la fusión (por clientId) y el
// servidor (filtra por usuario+RFC) están bien acotados. El hueco
// está en la isla: render() solo adopta la selección global del
// perfil cuando clientId está vacío (Reparación A). Un cambio de
// perfil hecho FUERA de la isla (selector del panel de Herramientas)
// actualiza la selección global y repinta, pero clientId sigue
// siendo el perfil anterior: el desplegable de sesiones sigue
// ofreciendo las sesiones del perfil anterior (y el estado de Pagos
// —carga, chat— sigue apuntando a él). Fix: en update() (la entrada
// externa del manager), si la selección global es otro perfil
// existente, se hace la misma transición que el selector propio de
// la isla (guardar el borrador anterior, cambiarRfcPagos, listar
// las sesiones del nuevo RFC).

import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { resetToolsWorkspace, toolsWorkspace } from "../src/tools/workspace.js";
import {
  listarSesionesPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PERFIL_A = { id: "perfil-a", legal_name: "Empresa Prueba Paso 8", rfc: "XAXX010101000", tax_regime: "601", active: true };
const PERFIL_B = { id: "perfil-b", legal_name: "Empresa Prueba Aislamiento", rfc: "AAA010101AAA", tax_regime: "601", active: true };
const SESION_A1 = { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" };
const SESION_A2 = { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" };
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

async function montarIsla() {
  globalThis.document = new EventTarget();
  globalThis.window = { __contaiaAuth: { client: null, user: null } };
  resetToolsWorkspace();
  resetTablasHibridoWorkspace();
  toolsWorkspace.profiles = [{ ...PERFIL_A }, { ...PERFIL_B }];
  toolsWorkspace.selectedProfileId = PERFIL_A.id;
  toolsWorkspace.loaded = true;
  const storage = fakeStorage();
  globalThis.sessionStorage = storage;
  const registry = {
    has: (id) => id === "hibrido",
    load: async () => ({ mountIsland }),
  };
  const manager = createIslandManager({
    host: capturingHost(),
    registry,
    session: { storage, hasSession: true },
    capabilitiesFor: () => ({
      getFiscalProfiles: () => toolsWorkspace.profiles.map((p) => ({ id: p.id, name: p.legal_name, rfc: p.rfc, regimen: p.tax_regime })),
      getSelectedProfileId: () => toolsWorkspace.selectedProfileId,
      getCurrentUser: () => ({ id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" }),
      getAccessToken: async () => TOKEN,
      fetchPagos: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    }),
  });
  await manager.navigate("hibrido", { reason: "navigation" });
  return manager;
}

async function limpiar() {
  resetToolsWorkspace();
  resetTablasHibridoWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.sessionStorage;
}

test("perfil externo J: cambiar el perfil fuera de la isla mueve el estado de Pagos al perfil nuevo", async () => {
  const manager = await montarIsla();
  try {
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "al montar, la isla adopta el perfil global");
    // Estado de Pagos del perfil A: dos sesiones, una activa con carga.
    tablasHibridoState.pagosSesiones = {
      [PERFIL_A.id]: [{ ...SESION_A1 }, { ...SESION_A2 }],
      [PERFIL_B.id]: [],
    };
    tablasHibridoState.pagosSesion = { ...SESION_A1 };
    tablasHibridoState.pagosCarga = { estado: "lista", procesados: 15, total: 15, modelo: { complementos: [], operaciones: [], documentos: [] }, errores: [], error: "" };
    manager.update();
    assert.deepEqual(listarSesionesPagos().map((s) => s.nombre), ["Prueba Paso 8", "Prueba Aislamiento"]);

    // Cambio de perfil FUERA de la isla (selector del panel de
    // Herramientas): la selección global cambia y la isla se
    // actualiza por el evento, sin pasar por su selector propio.
    toolsWorkspace.selectedProfileId = PERFIL_B.id;
    manager.update();
    await sleep(50);
    assert.equal(tablasHibridoState.clientId, PERFIL_B.id, "la isla debe seguir la selección global del perfil");
    assert.deepEqual(listarSesionesPagos(), [], "el desplegable del perfil B no debe ofrecer las sesiones del perfil A");
    assert.equal(tablasHibridoState.pagosSesion, null, "la sesión activa del perfil anterior no se arrastra");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "la carga del perfil anterior no se arrastra");
  } finally {
    manager.dispose();
    await limpiar();
  }
});

test("perfil externo J: cambiar el perfil a uno inexistente no mueve el estado", async () => {
  const manager = await montarIsla();
  try {
    tablasHibridoState.pagosSesiones = { [PERFIL_A.id]: [{ ...SESION_A1 }] };
    tablasHibridoState.pagosSesion = { ...SESION_A1 };
    toolsWorkspace.selectedProfileId = "perfil-que-no-existe";
    manager.update();
    await sleep(50);
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "una selección global desconocida no cambia el cliente");
    assert.equal(tablasHibridoState.pagosSesion?.id, SESION_A1.id);
  } finally {
    manager.dispose();
    await limpiar();
  }
});
