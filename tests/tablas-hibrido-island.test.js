import test from "node:test";
import assert from "node:assert/strict";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import { createIslandManager } from "../src/app/island-manager.js";

function fakeHost() {
  return {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    replaceChildren: function () { this.innerHTML = ""; },
  };
}

test("tablas-hibrido: mountIsland devuelve destroy() como exige el IslandManager", async () => {
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: {} });
  assert.equal(typeof instance.destroy, "function");
  assert.ok(host.innerHTML.length > 0);
  const errors = await instance.destroy("navigation");
  assert.deepEqual(errors, []);
  assert.equal(host.innerHTML, "");
});

test("tablas-hibrido: destroy() es idempotente y update() no repinta después", async () => {
  const host = fakeHost();
  const instance = await mountIsland({ host, islandId: "hibrido", session: {}, capabilities: {} });
  assert.deepEqual(await instance.destroy("navigation"), []);
  assert.deepEqual(await instance.destroy("navigation"), []);
  instance.update();
  assert.equal(host.innerHTML, "");
});

test("tablas-hibrido: el IslandManager monta la isla sin el error de destroy()", async () => {
  const host = fakeHost();
  const manager = createIslandManager({
    host,
    registry: {
      has: (id) => id === "hibrido",
      load: async () => ({ mountIsland }),
    },
  });
  const instance = await manager.navigate("hibrido");
  assert.ok(instance);
  assert.equal(typeof instance.destroy, "function");
  assert.equal(manager.active?.islandId, "hibrido");
  await manager.destroyActive("navigation");
  assert.equal(manager.active, null);
});

test("tablas-hibrido: mountIsland sin host también devuelve destroy()", async () => {
  const instance = await mountIsland({ islandId: "hibrido" });
  assert.equal(typeof instance.destroy, "function");
  assert.deepEqual(await instance.destroy(), []);
});
