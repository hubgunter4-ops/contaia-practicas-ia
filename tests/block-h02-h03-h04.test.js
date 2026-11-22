import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createIslandManager } from "../src/app/island-manager.js";
import { mountIsland as mountCfdiIsland } from "../src/cfdi/island.js";
import { cfdiState } from "../src/cfdi/workspace.js";
import { skeletonCfdiResults } from "../src/skeleton.js";
import { validateJournalDraft } from "../src/journal/validation.js";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { createLedgerState, validateLedgerEntry } from "../src/ledger/ledger.js";
import {
  bindLedgerWorkspace,
  ledgerState,
  renderLedgerWorkspace,
  resetLedgerWorkspace,
} from "../src/ledger/workspace.js";
import { renderMonitorWorkspace, resetMonitorWorkspace } from "../src/monitor/workspace.js";
import { renderJournalWorkspace, resetJournalWorkspace } from "../src/journal/workspace.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const cfdiWorkspaceSrc = readFileSync(new URL("../src/cfdi/workspace.js", import.meta.url), "utf8");
const ledgerWorkspaceSrc = readFileSync(new URL("../src/ledger/workspace.js", import.meta.url), "utf8");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// DOM mínimo para montar islas en Node: document con eventos y
// sessionStorage en memoria. Sin jsdom: solo lo que usan las islas.
function installDomStubs() {
  const listeners = new Map();
  const dispatched = [];
  const store = new Map();
  const documentStub = {
    dispatched,
    addEventListener(type, handler, options = {}) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      const entry = { handler, signal: options?.signal };
      listeners.get(type).add(entry);
      if (entry.signal) {
        entry.signal.addEventListener("abort", () => listeners.get(type)?.delete(entry), { once: true });
      }
    },
    removeEventListener(type, handler) {
      for (const entry of listeners.get(type) ?? []) {
        if (entry.handler === handler) listeners.get(type).delete(entry);
      }
    },
    dispatchEvent(event) {
      dispatched.push(event.type);
      for (const entry of [...(listeners.get(event.type) ?? [])]) {
        if (entry.signal?.aborted) continue;
        entry.handler(event);
      }
      return true;
    },
  };
  globalThis.document = documentStub;
  globalThis.window = globalThis;
  globalThis.sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
  return documentStub;
}

function createHostStub(html = "") {
  const listeners = new Map();
  return {
    innerHTML: html,
    replaceChildren() { this.innerHTML = ""; },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) { listeners.get(type)?.delete(handler); },
    dispatch(type, event) {
      for (const handler of [...(listeners.get(type) ?? [])]) handler(event);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

function createFakeCfdiClient({ userId = "user-1", getSessionDelay = 0, historyDelay = 0 } = {}) {
  let stateChangeHandler = null;
  const client = {
    auth: {
      async getSession() {
        await delay(getSessionDelay);
        return { data: { session: { user: { id: userId } } }, error: null };
      },
      onAuthStateChange(handler) {
        stateChangeHandler = handler;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from() {
      return {
        select() {
          return {
            order() {
              return {
                limit: async () => {
                  await delay(historyDelay);
                  return { data: [], error: null };
                },
              };
            },
          };
        },
      };
    },
  };
  client.__fireStateChange = (event, session) => stateChangeHandler?.(event, session);
  return client;
}

// H-02: el montaje no re-notifica el acceso cuando nada cambió. El
// montaje CFDI llamaba a setAuthClient/updateAuthUser sin comprobar si
// el cliente y el usuario ya eran los mismos, y cada notificación
// `contaia:auth-updated` termina en un render() de la cáscara que
// sustituye el host de la isla y aborta el montaje en curso.
test("H-02: el montaje CFDI no re-notifica el acceso cuando el cliente y el usuario no cambiaron", async () => {
  const doc = installDomStubs();
  const client = createFakeCfdiClient({ userId: "user-1" });
  globalThis.__contaiaAuth = { client, user: { id: "user-1" } };
  const host = createHostStub(skeletonCfdiResults());
  const instance = await mountCfdiIsland({ host, session: {}, capabilities: {} });
  assert.match(host.innerHTML, /id="contenido"/);
  // La sesión inicial que dispara el listener es el mismo usuario.
  client.__fireStateChange("INITIAL_SESSION", { user: { id: "user-1" } });
  await delay(0);
  assert.equal(
    doc.dispatched.filter((type) => type === "contaia:auth-updated").length,
    0,
    "sin cambio de cliente ni de usuario no debe notificarse el acceso",
  );
  await instance.destroy("navigation");
});

// H-02: un montaje abortado a mitad de la inicialización no deja el
// host en blanco. Antes, el `scope.run("mount-failed")` borraba el
// contenido ya pintado y el error se tragaba en silencio cuando el
// gestor ya había sido sustituido, así que la página quedaba vacía.
test("H-02: un montaje CFDI abortado durante la carga del historial no deja el host en blanco", async () => {
  installDomStubs();
  const slowClient = createFakeCfdiClient({ userId: "user-1", historyDelay: 80 });
  cfdiState.client = slowClient;
  cfdiState.user = { id: "user-1" };
  const host = createHostStub(skeletonCfdiResults());
  const controller = new AbortController();
  const mountPromise = mountCfdiIsland({ host, session: {}, signal: controller.signal, capabilities: {} });
  await delay(10);
  controller.abort("test-abort");
  await assert.rejects(mountPromise);
  assert.match(host.innerHTML, /id="contenido"/, "el workspace ya pintado debe seguir visible tras abortar");
  assert.doesNotMatch(host.innerHTML, /^\s*$/);
});

// H-02: el gestor de islas no deja el host en blanco cuando un montaje
// queda abortado: el esqueleto de carga debe sobrevivir hasta que la
// isla pinte o hasta que llegue el error visible.
test("H-02: el gestor de islas conserva el esqueleto cuando un montaje queda abortado", async () => {
  const host = createHostStub(skeletonCfdiResults());
  const registry = {
    has: () => true,
    load: async () => ({
      mountIsland: async ({ host: mountHost, signal }) => {
        await delay(40);
        if (signal?.aborted) throw new DOMException("Montaje cancelado", "AbortError");
        mountHost.innerHTML = "<main>CFDI</main>";
        return { destroy: async () => {} };
      },
    }),
  };
  const manager = createIslandManager({ host, registry, initialSessionEpoch: 0 });
  const navigatePromise = manager.navigate("cfdi", { reason: "navigation" });
  await delay(5);
  manager.dispose();
  await assert.rejects(navigatePromise);
  assert.ok(host.innerHTML.length > 0, "el host no debe quedar vacío tras abortar el montaje");
  assert.match(host.innerHTML, /Cargando/);
});

// H-03: Libro diario y Monitor fiscal pintan su guía dentro de
// `<main class="content">`, como Pólizas y CFDI. Las reglas de
// `.tool-guidance` en platform-theme.css solo aplican bajo `.content`,
// así que sin ese envoltorio el bloque salía como texto plano.
test("H-03: Libro diario y Monitor fiscal pintan su guía dentro de <main class=\"content\">, como Pólizas", () => {
  resetLedgerWorkspace();
  const ledgerHtml = renderLedgerWorkspace();
  assert.match(ledgerHtml, /<main id="contenido" class="content[^"]*"/);
  assert.ok(
    ledgerHtml.indexOf('class="content') < ledgerHtml.indexOf('class="tool-guidance"'),
    "la guía de Libro diario debe vivir dentro de .content",
  );
  assert.match(ledgerHtml, /Estado actual/);
  assert.match(ledgerHtml, /Alcance y privacidad/);

  resetMonitorWorkspace();
  const monitorHtml = renderMonitorWorkspace();
  assert.match(monitorHtml, /<main id="contenido" class="content[^"]*"/);
  assert.ok(
    monitorHtml.indexOf('class="content') < monitorHtml.indexOf('class="tool-guidance"'),
    "la guía del Monitor debe vivir dentro de .content",
  );
  assert.match(monitorHtml, /Estado actual/);
  assert.match(monitorHtml, /Alcance y privacidad/);

  // Control: Pólizas ya lo hacía así y debe seguir igual.
  resetJournalWorkspace();
  const journalHtml = renderJournalWorkspace();
  assert.match(journalHtml, /<main id="contenido" class="content journal-page"/);
  assert.ok(journalHtml.indexOf('class="content') < journalHtml.indexOf('class="tool-guidance"'));
});

// H-04: la validación nombra partidas, no IDs internos. Antes, un
// asiento nuevo mostraba "La partida line-1-mwjgdyag no tiene moneda
// válida" y "La cuenta sin cuenta no existe en el catálogo".
test("H-04: la validación de partidas usa 'Partida N', sin IDs internos ni 'sin cuenta'", () => {
  const catalog = createJournalCatalog();
  const draft = {
    errors: [],
    warnings: [],
    companyLocalId: "company-test",
    period: "2026-11",
    sourceRefs: [],
    lines: [
      { lineId: "line-1-mwjgdyag", accountId: "", side: "debit", amount: null, concept: "" },
      { lineId: "line-2-mwjgdyag", accountId: "", side: "credit", amount: null, concept: "" },
    ],
  };
  const validation = validateJournalDraft(draft, catalog);
  assert.equal(validation.canApprove, false);
  const text = validation.errors.join("\n");
  assert.doesNotMatch(text, /line-[0-9a-z]+/);
  assert.doesNotMatch(text, /sin cuenta/);
  assert.doesNotMatch(text, /sin ID/);
  assert.match(text, /Partida 1: elige una cuenta del catálogo\./);
  assert.match(text, /Partida 1: elige una moneda\./);
  assert.match(text, /Partida 2: escribe un importe positivo\./);
});

// H-04: Libro diario no muestra errores de validación en la guía antes
// de que el usuario actúe. Antes, renderLedgerWorkspace pasaba
// `validation.errors` a la guía en cada pintado, así que un asiento
// nuevo ya nacía con los bloqueos a la vista. Tras editar una línea,
// los errores sí aparecen.
test("H-04: Libro diario no muestra errores en la guía antes de actuar; tras editar, sí", () => {
  resetLedgerWorkspace();
  const freshHtml = renderLedgerWorkspace();
  const freshGuidance = freshHtml.slice(
    freshHtml.indexOf('class="tool-guidance"'),
    freshHtml.indexOf("</aside>", freshHtml.indexOf('class="tool-guidance"')),
  );
  assert.doesNotMatch(freshGuidance, /Partida \d/);
  assert.doesNotMatch(freshGuidance, /line-/);
  assert.match(freshHtml, /data-guidance-state="ready"/);

  // El usuario edita una línea: a partir de ahí los bloqueos se muestran.
  const host = createHostStub();
  let updated = 0;
  bindLedgerWorkspace(host, { onUpdate: () => { updated += 1; } });
  host.dispatch("change", {
    target: {
      matches: (selector) => selector === "[data-ledger-line-account]",
      dataset: { lineIndex: "0" },
      value: "101-BANCO",
    },
  });
  assert.ok(updated >= 1, "el cambio debe repintar");
  const editedHtml = renderLedgerWorkspace();
  const editedGuidance = editedHtml.slice(
    editedHtml.indexOf('class="tool-guidance"'),
    editedHtml.indexOf("</aside>", editedHtml.indexOf('class="tool-guidance"')),
  );
  assert.match(editedGuidance, /Partida 1: elige una moneda\./);
  assert.match(editedHtml, /data-guidance-state="attention"/);
});

// H-04: el encabezado de Libro diario dice Herramientas · Libro diario.
// Antes, el ternario de pageLabel en main.js no tenía caso para
// "ledger" y caía en "Aprende · Inicio".
test("H-04: el encabezado de Libro diario dice 'ContaIA Herramientas · Libro diario'", () => {
  assert.match(main, /state\.section === "ledger" \? "ContaIA Herramientas · Libro diario"/);
  assert.match(cfdiWorkspaceSrc, /setAuthClient/);
  assert.match(ledgerWorkspaceSrc, /validationShown/);
});
