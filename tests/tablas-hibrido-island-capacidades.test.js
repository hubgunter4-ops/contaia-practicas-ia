import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createIslandRegistry } from "../src/app/island-registry.js";
import { createIslandManager } from "../src/app/island-manager.js";
import {
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

// Paso 8 (re-verificación): la isla montaba sin capacidades porque
// syncHibridoIsland pasaba `capabilities:` al IslandManager y este solo
// lee `capabilitiesFor`. La isla recibía {} y renderizaba siempre
// "Sin perfil fiscal", aunque Herramientas marcara el perfil
// seleccionado. La Reparación A (adopción en render) no podía surtir
// efecto con ctx vacío. Estos tests fijan el cableado completo:
// gestor → isla real → Creador con el perfil.

const PERFIL = { id: "perfil-paso8", name: "Empresa Prueba Paso 8", rfc: "XAXX010101000", regimen: "601" };

function capturingHost() {
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
    replaceChildren: function (...nodes) { this.innerHTML = nodes.length ? nodes.map(String).join("") : ""; },
    handlers,
  };
  return host;
}

function botonCrearSesionDeshabilitado(html) {
  return /data-th-pagos-sesion-crear disabled/.test(html);
}

test("gestor: capabilitiesFor llega a mountIsland y se lee en vivo", async () => {
  const received = [];
  const registry = createIslandRegistry({
    hibrido: {
      mountIsland: async (args) => {
        received.push(args);
        return { update() {}, destroy: async () => [] };
      },
    },
  });
  let perfiles = [];
  let seleccionado = "";
  const caps = {
    getFiscalProfiles: () => perfiles.map((p) => ({ ...p })),
    getSelectedProfileId: () => seleccionado,
  };
  const manager = createIslandManager({ host: capturingHost(), registry, capabilitiesFor: () => caps });
  await manager.navigate("hibrido");
  assert.equal(received.length, 1);
  assert.equal(typeof received[0].capabilities.getFiscalProfiles, "function");
  assert.equal(typeof received[0].capabilities.getSelectedProfileId, "function");
  // Las capacidades son cierres sobre variables vivas (como en main.js
  // sobre toolsWorkspace): al cambiar el almacén, la lectura cambia.
  perfiles = [PERFIL];
  seleccionado = PERFIL.id;
  assert.deepEqual(received[0].capabilities.getFiscalProfiles(), [PERFIL]);
  assert.equal(received[0].capabilities.getSelectedProfileId(), PERFIL.id);
});

test("gestor: una capabilities suelta no llega a la isla (fallo del Paso 8)", async () => {
  const received = [];
  const registry = createIslandRegistry({
    hibrido: {
      mountIsland: async (args) => {
        received.push(args);
        return { update() {}, destroy: async () => [] };
      },
    },
  });
  const caps = {
    getFiscalProfiles: () => [PERFIL],
    getSelectedProfileId: () => PERFIL.id,
  };
  // La forma vieja: objeto bajo la clave `capabilities:`. El gestor no
  // la lee (solo `capabilitiesFor`), así que la isla recibe {}.
  const manager = createIslandManager({ host: capturingHost(), registry, capabilities: caps });
  await manager.navigate("hibrido");
  assert.equal(received.length, 1);
  assert.deepEqual(received[0].capabilities, {});
  assert.equal(received[0].capabilities.getFiscalProfiles, undefined);
  assert.equal(received[0].capabilities.getSelectedProfileId, undefined);
});

test("isla real por el gestor: perfiles que llegan después muestran el perfil y habilitan crear sesión", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  let perfiles = [];
  let seleccionado = "";
  const host = capturingHost();
  const manager = createIslandManager({
    host,
    registry,
    capabilitiesFor: () => ({
      getFiscalProfiles: () => perfiles.map((p) => ({ ...p })),
      getSelectedProfileId: () => seleccionado,
    }),
  });
  // Montar antes de que lleguen los perfiles (entrada directa): la isla
  // no inventa cliente y muestra "Sin perfil fiscal".
  await manager.navigate("hibrido");
  assert.match(host.innerHTML, /Sin perfil fiscal/);
  assert.equal(tablasHibridoState.clientId, "");
  // Los perfiles llegan después (como loadToolsWorkspace al terminar):
  // el repintado adopta la selección y habilita Pagos.
  perfiles = [PERFIL];
  seleccionado = PERFIL.id;
  manager.update();
  assert.doesNotMatch(host.innerHTML, /Sin perfil fiscal/);
  assert.match(host.innerHTML, /Empresa Prueba Paso 8/);
  assert.match(host.innerHTML, /RFC XAXX010101000 · Régimen 601/);
  assert.equal(tablasHibridoState.clientId, PERFIL.id);
  assert.equal(botonCrearSesionDeshabilitado(host.innerHTML), false);
});

test("isla real por el gestor: sin capacidades el Creador queda en Sin perfil fiscal", async () => {
  resetTablasHibridoWorkspace();
  const registry = createIslandRegistry({
    hibrido: () => import("../src/tablas-hibrido/island.js"),
  });
  const host = capturingHost();
  const manager = createIslandManager({ host, registry, capabilitiesFor: () => ({}) });
  await manager.navigate("hibrido");
  // Es lo que veía producción con el cableado roto: perfiles vacíos y
  // selección vacía aunque el almacén global tuviera el perfil.
  assert.match(host.innerHTML, /Sin perfil fiscal/);
  assert.equal(tablasHibridoState.clientId, "");
  assert.equal(botonCrearSesionDeshabilitado(host.innerHTML), true);
});

test("cableado: el sincronizador híbrido pasa capabilitiesFor al gestor", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  // Reparación P (P1): syncHibridoIsland es ahora un envoltorio fino;
  // el cableado vive en la llamada al factory. Se lee ese bloque.
  const start = mainJs.indexOf("crearSincronizadorIslaHibrido({");
  assert.notEqual(start, -1, "crearSincronizadorIslaHibrido no existe en src/main.js");
  const end = mainJs.indexOf("\nasync function syncHibridoIsland()", start + 1);
  const body = mainJs.slice(start, end === -1 ? undefined : end);
  assert.match(body, /capabilitiesFor:\s*\(\)\s*=>\s*\(\{/);
  assert.doesNotMatch(body, /capabilities:\s*\{/);
  // En todo main.js no debe quedar ninguna capabilities suelta: el
  // gestor la ignora en silencio y la isla montaría sin nada.
  assert.doesNotMatch(mainJs, /capabilities:\s*\{/);
});
