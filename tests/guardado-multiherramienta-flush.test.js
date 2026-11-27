// ContaIA · Guardado antes de salir, demás herramientas.
// Un test por isla: editar, salir en menos de 1 s y comprobar que la
// copia del servidor lleva la última edición. Sigue el patrón de
// tests/tablas-hibrido-flush.test.js (host falso + storage falso) y de
// tests/block53-tool-state-persistence.test.js (cliente Supabase falso).
//
// El arreglo: destroy() vacía el guardado pendiente con
// flushToolStateSave() en vez de cancelarlo con cancelToolStateSaves().
// Sin guardado pendiente no escribe nada; el segundo destroy() no guarda
// dos veces (guarda de `destroyed`).
import test from "node:test";
import assert from "node:assert/strict";
import {
  cancelToolStateSaves, flushToolStateSave, flushToolStateSaves,
  loadToolState, scheduleToolStateSave,
} from "../src/app/tool-state-store.js";
import { mountIsland as mountLedgerIsland } from "../src/ledger/island.js";
import { ledgerState, resetLedgerWorkspace } from "../src/ledger/workspace.js";
import { mountIsland as mountReconciliationIsland } from "../src/reconciliation/island.js";
import { reconciliationState, resetReconciliationWorkspace } from "../src/reconciliation/workspace.js";
import { mountIsland as mountJournalIsland } from "../src/journal/island.js";
import { journalState, resetJournalWorkspace } from "../src/journal/workspace.js";
import { mountIsland as mountDiotIsland } from "../src/diot/island.js";
import { diotState, resetDiotWorkspace } from "../src/diot/workspace.js";
import { mountIsland as mountPayrollIsland } from "../src/payroll/island.js";
import { payrollState, resetPayrollWorkspace } from "../src/payroll/workspace.js";
import { mountIsland as mountPagosTablaIsland } from "../src/pagos-tabla/island.js";
import { pagosTablaState, resetPagosTablaWorkspace } from "../src/pagos-tabla/workspace.js";

// Cliente Supabase simulado: guarda las filas en memoria por
// `user_id:tool_key`, como lo haría la tabla con su unique.
function fakeSupabaseClient() {
  const rows = new Map();
  const calls = { upsert: [] };
  return {
    rows,
    calls,
    from(table) {
      return {
        upsert(row) {
          calls.upsert.push({ table, row });
          rows.set(`${row.user_id}:${row.tool_key}`, { ...row });
          return Promise.resolve({ error: null });
        },
        select() {
          return {
            eq(_column, value) {
              return {
                maybeSingle() {
                  const found = [...rows.values()].find((item) => item.tool_key === value);
                  if (!found) return Promise.resolve({ data: null, error: null });
                  return Promise.resolve({
                    data: { state: found.state, schema_version: found.schema_version, updated_at: found.updated_at },
                    error: null,
                  });
                },
              };
            },
          };
        },
        delete() {
          return {
            eq(_column, value) {
              for (const [key, item] of rows) if (item.tool_key === value) rows.delete(key);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    replaceChildren: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

// Instala los falsos que leen las islas (sesión y cliente Supabase del
// navegador) y devuelve cómo restaurarlos al terminar el test.
function installFakes() {
  const storage = fakeStorage();
  const client = fakeSupabaseClient();
  const previousWindow = globalThis.window;
  const previousSessionStorage = globalThis.sessionStorage;
  globalThis.window = { __contaiaAuth: { client, user: { id: "user-1" } } };
  globalThis.sessionStorage = storage;
  return {
    storage,
    client,
    restore() {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
      if (previousSessionStorage === undefined) delete globalThis.sessionStorage;
      else globalThis.sessionStorage = previousSessionStorage;
    },
  };
}

async function serverState(client, toolKey) {
  const loaded = await loadToolState(client, toolKey);
  return loaded?.state ?? null;
}

// --- Guardado por herramienta (capa compartida) ---

test("flush por herramienta: vacía solo el guardado pendiente de esa herramienta", async () => {
  const { client, restore } = installFakes();
  try {
    scheduleToolStateSave(client, { toolKey: "ledger", userId: "user-1", state: { nextFolio: 8 }, schemaVersion: "v1" });
    scheduleToolStateSave(client, { toolKey: "diot", userId: "user-1", state: { manifiesto: "02" }, schemaVersion: "v1" });
    const flushed = await flushToolStateSave("ledger");
    assert.equal(flushed.ok, true);
    assert.equal((await serverState(client, "ledger")).nextFolio, 8);
    assert.equal(await serverState(client, "diot"), null, "la otra herramienta sigue pendiente, no se escribió");
    assert.equal(client.calls.upsert.length, 1);
    // El pendiente que queda se vacía con el flush general.
    assert.equal((await flushToolStateSaves()).length, 1);
    assert.equal((await serverState(client, "diot")).manifiesto, "02");
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("flush por herramienta: sin nada pendiente devuelve null y no escribe nada", async () => {
  const { client, restore } = installFakes();
  try {
    assert.equal(await flushToolStateSave("ledger"), null);
    assert.equal(client.calls.upsert.length, 0);
  } finally {
    restore();
  }
});

test("flush por herramienta: tras disparar el timer ya no hay nada que vaciar", async () => {
  const { client, restore } = installFakes();
  try {
    scheduleToolStateSave(client, { toolKey: "diot", userId: "user-1", state: { manifiesto: "02" }, schemaVersion: "v1" }, { debounceMs: 5 });
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(client.calls.upsert.length, 1, "el timer ya guardó solo");
    assert.equal(await flushToolStateSave("diot"), null);
    assert.equal(client.calls.upsert.length, 1, "el flush posterior no duplica");
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("flush por herramienta: cancelar sigue sin escribir nada (descartar borrador)", async () => {
  const { client, restore } = installFakes();
  try {
    scheduleToolStateSave(client, { toolKey: "payroll", userId: "user-1", state: { form: { salarioDiario: "500" } }, schemaVersion: "v1" });
    cancelToolStateSaves("payroll");
    assert.equal(await flushToolStateSave("payroll"), null);
    assert.equal(client.calls.upsert.length, 0);
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

// --- Una prueba por isla: editar, salir en menos de 1 s, servidor al día ---

test("Libro diario: editar el asiento en curso y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetLedgerWorkspace();
    const instance = await mountLedgerIsland({ host: fakeHost(), islandId: "ledger", session: {}, capabilities: {} });
    ledgerState.nextFolio = 8;
    instance.update();
    // Salir inmediatamente, sin esperar el segundo del debounce.
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal((await serverState(client, "ledger")).nextFolio, 8);
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetLedgerWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Conciliación: editar las entradas y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetReconciliationWorkspace();
    const instance = await mountReconciliationIsland({ host: fakeHost(), islandId: "reconciliation", session: {}, capabilities: {} });
    reconciliationState.fileName = "edo-enero.csv";
    reconciliationState.fileSize = 12;
    reconciliationState.fileKind = "csv";
    reconciliationState.delimiter = ",";
    reconciliationState.sheetName = "";
    reconciliationState.csvText = "fecha,importe\n2026-01-05,100";
    reconciliationState.headerRow = 0;
    reconciliationState.rawRows = [["fecha", "importe"], ["2026-01-05", "100"]];
    reconciliationState.mapping = {};
    reconciliationState.settings = {};
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    const saved = await serverState(client, "reconciliation");
    assert.equal(saved.fileName, "edo-enero.csv");
    assert.equal(saved.rawRows.length, 2);
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetReconciliationWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Diario (Pólizas sugeridas): editar el periodo y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetJournalWorkspace();
    const instance = await mountJournalIsland({ host: fakeHost(), islandId: "journal", session: {}, capabilities: {} });
    journalState.period = "2026-11";
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal((await serverState(client, "journal")).period, "2026-11");
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetJournalWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("DIOT: editar el manifiesto y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetDiotWorkspace();
    const instance = await mountDiotIsland({ host: fakeHost(), islandId: "diot", session: {}, capabilities: {} });
    diotState.manifiesto = "02";
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal((await serverState(client, "diot")).manifiesto, "02");
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetDiotWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Nómina: editar el salario y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetPayrollWorkspace();
    const instance = await mountPayrollIsland({ host: fakeHost(), islandId: "payroll", session: {} });
    payrollState.form.salarioDiario = "500";
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal((await serverState(client, "payroll")).form.salarioDiario, "500");
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetPayrollWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Tablas de complementos de pago: editar el título y salir antes de 1 s guarda la última edición en el servidor", async () => {
  const { client, restore } = installFakes();
  try {
    resetPagosTablaWorkspace();
    const instance = await mountPagosTablaIsland({ host: fakeHost(), islandId: "pagos", session: {}, capabilities: {} });
    pagosTablaState.title = "Cobranza enero";
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal((await serverState(client, "pagos-tabla")).title, "Cobranza enero");
    assert.equal(client.calls.upsert.length, 1, "un solo guardado, con la última edición");
    resetPagosTablaWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Libro diario: el segundo destroy() no vuelve a guardar", async () => {
  const { client, restore } = installFakes();
  try {
    resetLedgerWorkspace();
    const instance = await mountLedgerIsland({ host: fakeHost(), islandId: "ledger", session: {}, capabilities: {} });
    ledgerState.nextFolio = 8;
    instance.update();
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal(client.calls.upsert.length, 1);
    assert.deepEqual(await instance.destroy("navigation"), []);
    assert.equal(client.calls.upsert.length, 1, "el segundo destroy no debe guardar de nuevo");
    resetLedgerWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});

test("Libro diario: cambiar de sesión también vacía el guardado pendiente", async () => {
  const { client, restore } = installFakes();
  try {
    resetLedgerWorkspace();
    const instance = await mountLedgerIsland({ host: fakeHost(), islandId: "ledger", session: {}, capabilities: {} });
    ledgerState.nextFolio = 9;
    instance.update();
    // Cambio de sesión: destroy con el motivo que usa clearSession.
    assert.deepEqual(await instance.destroy("session-change"), []);
    assert.equal((await serverState(client, "ledger")).nextFolio, 9);
    resetLedgerWorkspace();
  } finally {
    restore();
    await flushToolStateSaves();
  }
});
