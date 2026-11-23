import test from "node:test";
import assert from "node:assert/strict";
import { createIslandRegistry } from "../src/app/island-registry.js";
import { createIslandManager } from "../src/app/island-manager.js";

// P0 · Pólizas abría en blanco: una navegación sustituida DESPUÉS de que
// la isla pintara destruía la instancia recién montada y vaciaba el host,
// mientras el gestor la marcaba como montada (sin error y sin reintento).
// Estos tests fijan el comportamiento: lo pintado se adopta, salvo cierre
// de sesión, que sí vacía el host.

class Host extends EventTarget {
  constructor() { super(); this.innerHTML = ""; }
  replaceChildren() { this.innerHTML = ""; }
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeJournalRegistry({ gate = null, destroyed = [] } = {}) {
  return createIslandRegistry({
    journal: {
      mountIsland: async ({ host: root }) => {
        root.innerHTML = "<div data-fake-page><h1>Pólizas</h1></div>";
        if (gate) {
          await gate.promise;
          await sleep(10);
        }
        return {
          destroy: async (reason) => {
            destroyed.push(reason);
            root.innerHTML = "";
          },
        };
      },
    },
  });
}

test("P0 · una isla sustituida después de pintar se adopta y el host conserva contenido", async () => {
  const host = new Host();
  const gate = deferred();
  const destroyed = [];
  const manager = createIslandManager({ host, registry: fakeJournalRegistry({ gate, destroyed }) });
  const first = manager.navigate("journal");
  await sleep(10);
  const second = manager.navigate("journal");
  gate.resolve();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.notEqual(firstResult, null);
  assert.notEqual(secondResult, null);
  assert.equal(manager.active.islandId, "journal");
  assert.match(host.innerHTML, /Pólizas/);
  assert.deepEqual(destroyed, []);
  await manager.dispose();
});

test("P0 · si la navegación nueva ya montó, la isla vieja se descarta sin vaciar el host", async () => {
  const host = new Host();
  const gate = deferred();
  const destroyed = [];
  let mounts = 0;
  const registry = createIslandRegistry({
    journal: {
      mountIsland: async ({ host: root }) => {
        mounts += 1;
        root.innerHTML = "<div data-fake-page><h1>Pólizas</h1></div>";
        // Solo el primer montaje espera: el segundo monta de inmediato y
        // ya es la instancia activa cuando el primero termina.
        if (mounts === 1) await gate.promise;
        return {
          destroy: async (reason) => {
            destroyed.push(reason);
            root.innerHTML = "";
          },
        };
      },
    },
  });
  const manager = createIslandManager({ host, registry });
  const first = manager.navigate("journal");
  await sleep(10);
  const second = manager.navigate("journal");
  await second;
  gate.resolve();
  const firstResult = await first;
  assert.equal(firstResult, null);
  assert.equal(manager.active.islandId, "journal");
  assert.match(host.innerHTML, /Pólizas/);
  assert.deepEqual(destroyed, []);
  await manager.dispose();
});

test("P0 · el cierre de sesión sí vacía el host aunque la isla ya haya pintado", async () => {
  const host = new Host();
  const gate = deferred();
  const destroyed = [];
  const manager = createIslandManager({ host, registry: fakeJournalRegistry({ gate, destroyed }) });
  const first = manager.navigate("journal");
  await sleep(10);
  await manager.clearSession("auth-signout");
  gate.resolve();
  const firstResult = await first;
  assert.equal(firstResult, null);
  assert.equal(host.innerHTML, "");
  assert.equal(manager.active, null);
  assert.deepEqual(destroyed, ["superseded-navigation"]);
  await manager.dispose();
});
