// Reparación M — M2: remontar con otro RFC vacia el chat de Nora (H4)
// En vivo v124 (2026-11-29): cambiar de sesion vaciaba el panel de Nora, pero
// cambiar de RFC por el selector del panel de Herramientas NO: el hilo seguia
// mostrando la pregunta y respuesta de "Prueba Paso 8" (XAXX) bajo AAA.
// Regresion respecto a v118/v120/v122. Causa: el montaje adopta el RFC nuevo
// sin pasar por cambiarRfcPagos (que es quien limpia el asistente); la
// comprobacion J2 de update() solo cubre la carrera montaje-cambio. El fix
// vacia el asistente en mountIsland cuando el RFC adoptado difiere del
// montaje anterior.
//
import test from "node:test";
import assert from "node:assert/strict";
import { createIslandManager } from "../src/app/island-manager.js";
import { toolsWorkspace, resetToolsWorkspace } from "../src/tools/workspace.js";
import { resetTablasHibridoWorkspace, tablasHibridoState } from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";
const REMOTA_PASO8 = "11111111-1111-4111-8111-111111111111";
const REMOTA_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";

// ---------- Harness M2 (isla + gestor) ----------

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

// Monta la isla en XAXX con la sesión "Prueba Paso 8" en el borrador
// y una fusión remota corta. El remonte se hace con manager.navigate
// (el gestor destruye y vuelve a montar, como al navegar fuera y
// volver), sin reiniciar el estado del módulo: es el camino que en
// vivo dejaba el chat del RFC anterior.
async function montarIslaM2({ sesionesRemotasPorRfc, demoraFusionMs = 20, borradorSesiones } = {}) {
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
      sesiones: borradorSesiones || { [PERFIL_X.id]: [{ id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 }] },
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
  await manager.navigate("hibrido", { reason: "navigation", force: true });
  return { manager, host, storage };
}

async function limpiarM2() {
  resetToolsWorkspace();
  resetTablasHibridoWorkspace();
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.sessionStorage;
}

// --- M2. Remontar con otro RFC vacía el chat de Nora ---

test("recarga M: remontar con otro RFC vacia el chat de Nora", async () => {
  const { manager } = await montarIslaM2({
    sesionesRemotasPorRfc: { [RFC_X]: [], [RFC_A]: [] },
  });
  try {
    assert.equal(tablasHibridoState.clientId, PERFIL_X.id, "la isla monta en XAXX");
    // Dos mensajes de Nora sobre la sesión de XAXX.
    const mensajesXaxx = [
      { role: "user", text: "¿Cuánto se cobró en Prueba Paso 8?" },
      { role: "assistant", text: "Se cobraron $7,703.45 en 11 operaciones." },
    ];
    tablasHibridoState.assistant.messages = [...mensajesXaxx];
    // Navegar fuera y volver con otro RFC: el gestor destruye la
    // isla y la vuelve a montar (force: navegar a la misma isla sin
    // force es no-op en el gestor); el montaje adopta el RFC nuevo
    // sin pasar por cambiarRfcPagos.
    toolsWorkspace.selectedProfileId = PERFIL_A.id;
    await manager.navigate("hibrido", { reason: "navigation", force: true });
    await sleep(100);
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "la isla remonta en AAA");
    assert.deepEqual(
      tablasHibridoState.assistant.messages,
      [],
      "al remontar con otro RFC el chat de Nora se vacía (H4)",
    );
    // Control: remontar con el mismo RFC conserva el chat (el chat
    // sobrevive a la navegación dentro del mismo RFC).
    tablasHibridoState.assistant.messages = [...mensajesXaxx];
    await manager.navigate("hibrido", { reason: "navigation", force: true });
    await sleep(100);
    assert.equal(tablasHibridoState.clientId, PERFIL_A.id, "la isla sigue en AAA");
    assert.deepEqual(
      tablasHibridoState.assistant.messages,
      mensajesXaxx,
      "al remontar con el mismo RFC el chat se conserva",
    );
  } finally {
    await limpiarM2();
  }
});
