import test from "node:test";
import assert from "node:assert/strict";
import {
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  resetToolsWorkspace,
  saveFiscalProfile,
  toolsWorkspace,
} from "../src/tools/workspace.js";

// Reparación A (hipótesis 2 del Paso 8): el perfil fiscal recién creado
// (o llegado tarde) debe terminar seleccionado en el Creador, para que
// Pagos no quede deshabilitado con "Sin perfil fiscal".

const PERFILES = [
  { id: "perfil-viejo", name: "Empresa Vieja SA", rfc: "EVI010101AAA", regimen: "601" },
  { id: "perfil-nuevo", name: "Empresa Nueva SA", rfc: "ENU010101BBB", regimen: "601" },
];

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function capturingHost() {
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
    replaceChildren: function () { this.innerHTML = ""; },
    handlers,
  };
  return host;
}

function botonCrearSesionDeshabilitado(html) {
  return /data-th-pagos-sesion-crear disabled/.test(html);
}

test("perfil: montar sin perfiles y que lleguen después adopta la selección global y habilita crear sesión", async () => {
  resetTablasHibridoWorkspace();
  // Los perfiles llegan después del montaje (como en main.js: primero
  // monta la isla y luego loadToolsWorkspace resuelve la selección al
  // primer perfil activo). Las capacidades leen variables vivas, como
  // las lee main.js de toolsWorkspace.
  let perfiles = [];
  let seleccionado = "";
  const caps = {
    getFiscalProfiles: () => perfiles.map((p) => ({ ...p })),
    getSelectedProfileId: () => seleccionado,
  };
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage: fakeStorage() }, capabilities: caps });
  assert.equal(tablasHibridoState.clientId, "");
  assert.equal(botonCrearSesionDeshabilitado(host.innerHTML), true);
  // Llegan los perfiles y la selección global se resuelve al nuevo.
  perfiles = PERFILES.map((p) => ({ ...p }));
  seleccionado = "perfil-nuevo";
  instance.update();
  assert.equal(tablasHibridoState.clientId, "perfil-nuevo");
  assert.equal(botonCrearSesionDeshabilitado(host.innerHTML), false);
  assert.equal(host.innerHTML.includes("Elige un RFC primero para crear sesiones."), false);
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

test("perfil: montar con un solo perfil y sin selección global no inventa selección", async () => {
  resetTablasHibridoWorkspace();
  const caps = {
    getFiscalProfiles: () => [{ ...PERFILES[1] }],
    getSelectedProfileId: () => "",
  };
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage: fakeStorage() }, capabilities: caps });
  instance.update();
  // La isla adopta la selección global, nunca la inventa: resolver a
  // qué perfil corresponde "sin selección" es trabajo de
  // resolveSelectedProfileId en tools/workspace.js, no de la isla.
  assert.equal(tablasHibridoState.clientId, "");
  assert.equal(botonCrearSesionDeshabilitado(host.innerHTML), true);
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

test("perfil: una deselección deliberada no se vuelve a adoptar al repintar", async () => {
  resetTablasHibridoWorkspace();
  let seleccionado = "perfil-viejo";
  const caps = {
    getFiscalProfiles: () => PERFILES.map((p) => ({ ...p })),
    getSelectedProfileId: () => seleccionado,
    onSelectFiscalProfile: (id) => { seleccionado = id || ""; },
  };
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage: fakeStorage() }, capabilities: caps });
  assert.equal(tablasHibridoState.clientId, "perfil-viejo");
  // El usuario elige "" en el selector de cliente del toolbar.
  class FakeSelect {
    constructor() { this.value = ""; }
    matches(selector) { return selector === "[data-th-client]"; }
    closest() { return null; }
  }
  globalThis.Element = FakeSelect;
  try {
    host.handlers.change({ target: new FakeSelect() });
  } finally { delete globalThis.Element; }
  assert.equal(tablasHibridoState.clientId, "");
  assert.equal(seleccionado, "");
  // El repintado posterior no debe resucitar la selección.
  instance.update();
  assert.equal(tablasHibridoState.clientId, "");
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

// --- Servidor: crear con la lista recargada en otro caso ---

function stubToolsApiConRfcMinusculas(t) {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  const oldProfile = { id: "perfil-viejo", legal_name: "Empresa Vieja SA", rfc: "EVI010101AAA", tax_regime: "601", active: true };
  const newProfile = { id: "perfil-nuevo", legal_name: "Empresa Nueva SA", rfc: "ENU010101BBB", tax_regime: "601", active: true };
  globalThis.window = { __contaiaAuth: { client: { auth: { getSession: async () => ({ data: { session: { access_token: "test-session-token" } }, error: null }) } } } };
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input, "https://contaia.test");
    const resource = url.searchParams.get("resource");
    if (resource === "profiles" && options.method === "POST") {
      return { ok: true, json: async () => ({ data: newProfile }) };
    }
    // La lista recargada devuelve el RFC del perfil nuevo en
    // minúsculas: con la igualdad exacta el find no lo encontraba y
    // la selección quedaba en el perfil viejo.
    if (resource === "profiles") {
      return { ok: true, json: async () => ({ data: [oldProfile, { ...newProfile, rfc: "enu010101bbb" }] }) };
    }
    return { ok: true, json: async () => ({ data: [] }) };
  };
  t.after(() => {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    globalThis.fetch = originalFetch;
    resetToolsWorkspace();
  });
  return { oldProfile, newProfile };
}

test("perfil: crear un perfil queda seleccionado aunque la lista recargada devuelva el RFC en minúsculas", async (t) => {
  stubToolsApiConRfcMinusculas(t);
  resetToolsWorkspace();
  const ok = await saveFiscalProfile({ legal_name: "Empresa Nueva SA", rfc: "enu010101bbb", tax_regime: "601" });
  assert.equal(ok, true);
  assert.equal(toolsWorkspace.selectedProfileId, "perfil-nuevo");
});
