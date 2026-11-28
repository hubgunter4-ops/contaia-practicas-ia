import test from "node:test";
import assert from "node:assert/strict";
import {
  bindTablasHibridoWorkspace,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { saveTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import {
  loadProfileConnections,
  resetToolsWorkspace,
  saveFiscalProfile,
  toolsWorkspace,
} from "../src/tools/workspace.js";

const PROFILES = [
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

function profileCaps(selectedId = "") {
  return {
    getFiscalProfiles: () => PROFILES.map((p) => ({ id: p.id, name: p.name, rfc: p.rfc, regimen: p.regimen })),
    getSelectedProfileId: () => selectedId,
  };
}

function selectedClientId(html) {
  const match = html.match(/<option value="([^"]+)" selected>/);
  return match ? match[1] : "";
}

// --- Parte 1: perfil fiscal conectado desde hibrido ---

test("perfil: el toolbar ofrece Añadir perfil con y sin perfiles", () => {
  resetTablasHibridoWorkspace();
  assert.ok(renderTablasHibridoWorkspace({ sourceRows: {}, profiles: [], selectedProfileId: "" }).includes("data-th-add-profile"));
  assert.ok(renderTablasHibridoWorkspace({ sourceRows: {}, profiles: PROFILES, selectedProfileId: "perfil-viejo" }).includes("data-th-add-profile"));
  resetTablasHibridoWorkspace();
});

test("perfil: el clic en Añadir perfil llama a onAddFiscalProfile", () => {
  resetTablasHibridoWorkspace();
  const host = capturingHost();
  const calls = [];
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    onAddFiscalProfile: () => calls.push("add"),
    getContext: () => ({ sourceRows: {}, profiles: PROFILES, selectedProfileId: "perfil-viejo" }),
  });
  class FakeTarget {
    closest(selector) { return selector === "[data-th-add-profile]" ? {} : null; }
  }
  globalThis.Element = FakeTarget;
  try {
    host.handlers.click({ target: new FakeTarget() });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.deepEqual(calls, ["add"]);
  resetTablasHibridoWorkspace();
});

test("perfil: cambiar el cliente en hibrido propaga la selección global", () => {
  resetTablasHibridoWorkspace();
  const host = capturingHost();
  const calls = [];
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    onSelectFiscalProfile: (id) => calls.push(id),
    getContext: () => ({ sourceRows: {}, profiles: PROFILES, selectedProfileId: "perfil-viejo" }),
  });
  class FakeElement {
    constructor(value) { this.value = value; }
    matches(selector) { return selector === "[data-th-client]"; }
    closest() { return null; }
  }
  globalThis.Element = FakeElement;
  try {
    host.handlers.change({ target: new FakeElement("perfil-nuevo") });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.deepEqual(calls, ["perfil-nuevo"]);
  assert.equal(tablasHibridoState.clientId, "perfil-nuevo");
  resetTablasHibridoWorkspace();
});

test("perfil: al remontar manda la selección global sobre el clientId del borrador", async () => {
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  saveTablasHibridoSession(storage, { template: "cfdi", columns: ["fecha", "total"], period: "all", clientId: "perfil-viejo" });
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage }, capabilities: profileCaps("perfil-nuevo") });
  assert.equal(selectedClientId(host.innerHTML), "perfil-nuevo");
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

test("perfil: sin selección global se conserva el clientId del borrador si sigue existiendo", async () => {
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  saveTablasHibridoSession(storage, { template: "cfdi", columns: ["fecha", "total"], period: "all", clientId: "perfil-viejo" });
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage }, capabilities: profileCaps("") });
  assert.equal(selectedClientId(host.innerHTML), "perfil-viejo");
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

test("perfil: un clientId del borrador que ya no existe no se restaura", async () => {
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  saveTablasHibridoSession(storage, { template: "cfdi", columns: ["fecha", "total"], period: "all", clientId: "perfil-borrado" });
  const host = capturingHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage }, capabilities: profileCaps("") });
  // El id borrado no se usa: derive cae al primer perfil por su regla
  // previa (profiles[0]), no al clientId guardado.
  assert.notEqual(selectedClientId(host.innerHTML), "perfil-borrado");
  assert.equal(selectedClientId(host.innerHTML), "perfil-viejo");
  await instance.destroy("navigation");
  resetTablasHibridoWorkspace();
});

// --- Parte 2: salir de hibrido y volver no pierde la edición ---

test("sesión: salir y volver de inmediato conserva la edición hecha hace menos de 600 ms", async () => {
  resetTablasHibridoWorkspace();
  const storage = fakeStorage();
  // Borrador ya guardado de antes: plantilla cfdi.
  saveTablasHibridoSession(storage, { template: "cfdi", columns: ["fecha", "total"], period: "all", clientId: "" });
  const caps = { getFiscalProfiles: () => [], getSelectedProfileId: () => "" };
  const host = capturingHost();
  // Se monta directo con el storage falso y se sale con destroy() de la
  // instancia, que es exactamente lo que clearSession() invoca al salir
  // de la herramienta (syncHibridoIsland). El manager solo orquesta esa
  // llamada; su ciclo ya está cubierto en tablas-hibrido-island.test.js.
  const instance = await mountIsland({ host, islandId: "hibrido", session: { storage }, capabilities: caps });
  // La edición ya no puede ser un cambio de plantilla: desde la Fase 6
  // las plantillas retiradas no se pueden aplicar desde el toolbar
  // (TEMPLATES_OFRECIDAS está vacía), así que ese clic se ignora y el
  // test quedaba en rojo. La edición es ahora un cambio de periodo, que
  // también programa el autoguardado con debounce de 600 ms.
  class FakeSelect {
    constructor() { this.value = "2026-01"; }
    matches(selector) { return selector === "[data-th-period]"; }
    closest() { return null; }
  }
  globalThis.Element = FakeSelect;
  try {
    host.handlers.change({ target: new FakeSelect() });
  } finally { delete globalThis.Element; }
  assert.equal(tablasHibridoState.period, "2026-01");
  // Salida inmediata (menos de 600 ms): destroy() hace flush del borrador.
  await instance.destroy("navigation");
  const host2 = capturingHost();
  await mountIsland({ host: host2, islandId: "hibrido", session: { storage }, capabilities: caps });
  assert.equal(tablasHibridoState.period, "2026-01");
  const host3 = capturingHost();
  const again = await mountIsland({ host: host3, islandId: "hibrido", session: { storage }, capabilities: caps });
  await again.destroy("navigation");
  resetTablasHibridoWorkspace();
});

// --- Parte 1 (servidor): el perfil recién creado queda seleccionado ---

function stubToolsApi(t) {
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
    if (resource === "profiles" && options.method === "PATCH") {
      return { ok: true, json: async () => ({ data: oldProfile }) };
    }
    if (resource === "profiles") return { ok: true, json: async () => ({ data: [oldProfile, newProfile] }) };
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

test("perfil: el perfil recién creado queda seleccionado al instante", async (t) => {
  const { newProfile } = stubToolsApi(t);
  resetToolsWorkspace();

  const ok = await saveFiscalProfile({
    legal_name: "Empresa Nueva SA", rfc: "enu010101bbb", tax_regime: "601",
  });

  assert.equal(ok, true);
  assert.match(toolsWorkspace.notice, /creado/);
  assert.equal(toolsWorkspace.selectedProfileId, newProfile.id);
});

test("perfil: editar un perfil no cambia la selección", async (t) => {
  const { oldProfile } = stubToolsApi(t);
  resetToolsWorkspace();
  toolsWorkspace.profileForm = { ...oldProfile };
  toolsWorkspace.selectedProfileId = oldProfile.id;

  const ok = await saveFiscalProfile({
    legal_name: "Empresa Vieja SA", rfc: "EVI010101AAA", tax_regime: "601",
  });

  assert.equal(ok, true);
  assert.match(toolsWorkspace.notice, /actualizado/);
  assert.equal(toolsWorkspace.selectedProfileId, oldProfile.id);
});
