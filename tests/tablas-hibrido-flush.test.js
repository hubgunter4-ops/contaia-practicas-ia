import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  TABLAS_HIBRIDO_SESSION_KEY,
  loadTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";

// sessionStorage falso con conteo de escrituras.
function fakeStorage() {
  const map = new Map();
  let writes = 0;
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { writes += 1; map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    writes: () => writes,
  };
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

// Un clic en un botón de plantilla: es la edición que dispara onUpdate y
// por tanto scheduleSave (debounce de 600 ms). Sigue el patrón de
// tests/tablas-hibrido-gating.test.js: el host falso registra listeners y
// el objetivo falso expone closest().
class FakeElement {
  constructor(tpl) { this.tpl = tpl; }
  closest(selector) {
    if (selector === "[data-th-tpl]") return { disabled: false, getAttribute: () => this.tpl };
    return null;
  }
}

function clickTemplate(host, tpl) {
  globalThis.Element = FakeElement;
  try {
    host.handlers.click({ target: new FakeElement(tpl) });
  } finally {
    delete globalThis.Element;
  }
}

async function mount(host, storage) {
  resetTablasHibridoWorkspace();
  return mountIsland({ host, islandId: "hibrido", session: { storage }, capabilities: {} });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("flush: editar y destruir antes de 600 ms guarda la edición en el borrador", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "cfdi");
  clickTemplate(host, "polizas");
  assert.equal(tablasHibridoState.template, "polizas");
  // Destruir inmediatamente, sin esperar los 600 ms del debounce.
  assert.deepEqual(await instance.destroy("navigation"), []);
  const saved = loadTablasHibridoSession(storage);
  assert.ok(saved, "el borrador debe existir tras el destroy inmediato");
  assert.equal(saved.template, "polizas");
  assert.deepEqual(saved.columns, ["fecha", "cuenta", "concepto", "debe", "haber", "uuid"]);
  assert.equal(storage.writes(), 1);
  resetTablasHibridoWorkspace();
});

test("flush: destruir sin ediciones pendientes no escribe nada ni falla", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.getItem(TABLAS_HIBRIDO_SESSION_KEY), null);
  assert.equal(storage.writes(), 0);
  resetTablasHibridoWorkspace();
});

test("flush: el segundo destroy() no vuelve a guardar (idempotente)", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await mount(host, storage);
  clickTemplate(host, "polizas");
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1);
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "el segundo destroy no debe guardar de nuevo");
  instance.update();
  assert.equal(host.innerHTML, "");
  resetTablasHibridoWorkspace();
});

test("flush: dos ediciones rápidas y un destroy guardan una sola vez, con el último estado", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await mount(host, storage);
  clickTemplate(host, "polizas");
  clickTemplate(host, "libro");
  assert.equal(tablasHibridoState.template, "libro");
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "el debounce debe coalescer las dos ediciones en un solo guardado");
  assert.equal(loadTablasHibridoSession(storage).template, "libro");
  resetTablasHibridoWorkspace();
});

test("flush: el guardado normal por timer sigue funcionando y el destroy posterior no duplica", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const instance = await mount(host, storage);
  clickTemplate(host, "conciliacion");
  await sleep(700);
  assert.equal(storage.writes(), 1, "el timer de 600 ms debe haber guardado solo");
  assert.equal(loadTablasHibridoSession(storage).template, "conciliacion");
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.equal(storage.writes(), 1, "tras el timer, el destroy no debe escribir de nuevo");
  resetTablasHibridoWorkspace();
});

test("flush: el borrador guardado por el flush se restaura al remontar la isla", async () => {
  const storage = fakeStorage();
  const host = fakeHost();
  const first = await mount(host, storage);
  clickTemplate(host, "polizas");
  await first.destroy("navigation");
  // Remontar con el mismo storage: el trabajo debe seguir ahí.
  const second = await mount(host, storage);
  assert.equal(tablasHibridoState.template, "polizas");
  assert.deepEqual(tablasHibridoState.columns, ["fecha", "cuenta", "concepto", "debe", "haber", "uuid"]);
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("flush: destruir sin storage disponible no falla", async () => {
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: {} });
  clickTemplate(host, "polizas");
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});
