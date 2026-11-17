// ContaIA · Bloque 57: navegación entre herramientas sin pantalla en blanco.
// Cubre: el gestor de islas conserva el esqueleto de carga del host mientras
// carga el módulo de la isla (antes lo borraba en la misma tarea en que se
// pintó) y mantiene la isla anterior visible mientras carga la siguiente.
// La causa raíz del blanco de ~2 s al pasar de Conciliación a Pólizas era
// esa: destroyActive() borraba el host y la importación dinámica tardaba.
import test from "node:test";
import assert from "node:assert/strict";
import { createEventBus } from "../src/app/event-bus.js";
import { createIslandRegistry } from "../src/app/island-registry.js";
import { createIslandManager } from "../src/app/island-manager.js";

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

// Host mínimo con la misma superficie que usa el gestor (replaceChildren).
function fakeHost(html = "") {
  return {
    innerHTML: html,
    replaceChildren() { this.innerHTML = ""; },
  };
}

const SKELETON = '<div class="skeleton-table"><div class="skeleton-line"></div></div>';

test("Bloque 57: navegar conserva el esqueleto mientras carga la isla", async () => {
  const host = fakeHost(SKELETON);
  const load = deferred();
  const registry = createIslandRegistry({ journal: () => load.promise });
  const manager = createIslandManager({ host, registry });
  const navigating = manager.navigate("journal");
  // La carga aún no resolvió: el esqueleto debe seguir en el host.
  assert.ok(host.innerHTML.includes("skeleton-table"), "el esqueleto debe seguir visible mientras carga la isla");
  load.resolve({ mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-journal-page></div>"; return { destroy: async () => {} }; } });
  await navigating;
  assert.ok(host.innerHTML.includes("data-journal-page"), "la isla debe montar tras la carga");
  assert.equal(manager.active.islandId, "journal");
});

test("Bloque 57: navegar mantiene la isla anterior visible mientras carga la siguiente", async () => {
  const host = fakeHost();
  const load = deferred();
  const registry = createIslandRegistry({
    cfdi: { mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-cfdi-page></div>"; return { destroy: async () => { root.innerHTML = ""; } }; } },
    journal: () => load.promise,
  });
  const manager = createIslandManager({ host, registry });
  await manager.navigate("cfdi");
  assert.ok(host.innerHTML.includes("data-cfdi-page"));
  const navigating = manager.navigate("journal");
  assert.ok(host.innerHTML.includes("data-cfdi-page"), "la isla anterior sigue visible mientras carga la siguiente");
  load.resolve({ mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-journal-page></div>"; return { destroy: async () => {} }; } });
  await navigating;
  assert.ok(host.innerHTML.includes("data-journal-page"));
  assert.equal(manager.active.islandId, "journal");
});

test("Bloque 57: destroyActive sin isla activa no borra el host", async () => {
  const host = fakeHost(SKELETON);
  const registry = createIslandRegistry({ journal: { mountIsland: async () => ({ destroy: async () => {} }) } });
  const manager = createIslandManager({ host, registry });
  await manager.destroyActive("navigation");
  assert.ok(host.innerHTML.includes("skeleton-table"), "sin isla activa no hay nada que destruir y el host queda intacto");
});

test("Bloque 57: limpiar la sesión de otra isla no aborta la navegación pendiente ni borra el esqueleto", async () => {
  // Causa raíz del blanco permanente al cambiar directo de Conciliación a
  // Pólizas: el gestor saliente emite session:will-clear por el bus
  // compartido (document) y el gestor entrante —a mitad de navegación,
  // con solo el esqueleto— lo recibía: destroyAll abortaba su navegación
  // y borraba el host, así que la isla nunca montaba.
  const bus = createEventBus(new EventTarget());
  const hostJournal = fakeHost(SKELETON);
  const hostCfdi = fakeHost();
  const load = deferred();
  const registryJournal = createIslandRegistry({ journal: () => load.promise });
  const registryCfdi = createIslandRegistry({ cfdi: { mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-cfdi-page></div>"; return { destroy: async () => {} }; } } });
  const journalManager = createIslandManager({ host: hostJournal, registry: registryJournal, bus });
  const cfdiManager = createIslandManager({ host: hostCfdi, registry: registryCfdi, bus });
  await cfdiManager.navigate("cfdi");
  assert.ok(hostCfdi.innerHTML.includes("data-cfdi-page"));
  const navigating = journalManager.navigate("journal");
  assert.ok(hostJournal.innerHTML.includes("skeleton-table"), "el esqueleto sigue visible mientras carga la isla");
  await cfdiManager.clearSession("route-change");
  assert.ok(hostJournal.innerHTML.includes("skeleton-table"), "el esqueleto sobrevive a la limpieza de la otra isla");
  load.resolve({ mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-journal-page></div>"; return { destroy: async () => {} }; } });
  await navigating;
  assert.ok(hostJournal.innerHTML.includes("data-journal-page"), "la isla entrante monta tras la carga");
  assert.equal(journalManager.active.islandId, "journal");
});
