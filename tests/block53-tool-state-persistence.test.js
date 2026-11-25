// ContaIA · Bloque 53: persistencia fuera de la sesión.
// Cubre: la capa compartida `tool_states` (guardar/cargar/borrar con un
// cliente Supabase simulado, ámbito por usuario, tope de 900 KB, nunca
// lanza), la comparación servidor-vs-sesión, el guardado con debounce,
// el recorte de estado de cada módulo (Pólizas quita el sello completo
// del CFDI y restos de XML), la validez de la migración SQL y los textos
// actualizados (las seis herramientas ya no dicen que no guardan fuera
// de la sesión; el Monitor ya guarda fuera de la sesión desde la Fase 5d).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TOOL_STATE_KEYS, TOOL_STATE_MAX_BYTES, cancelToolStateSaves,
  deleteToolState, flushToolStateSaves, isServerStateNewer,
  loadNewerToolState, loadToolState, saveToolState,
  scheduleToolStateSave, stripForbiddenStateKeys, toolStateTooLarge,
} from "../src/app/tool-state-store.js";
import { pickJournalState } from "../src/journal/session-persistence.js";
import { pickLedgerState } from "../src/ledger/session-persistence.js";
import { pickDiotState } from "../src/diot/session-persistence.js";
import { pickReconciliationInputs } from "../src/reconciliation/session-persistence.js";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";

const migration = readFileSync(new URL("../supabase/migrations/20261113032000_tool_states.sql", import.meta.url), "utf8");
const assetVersion = readFileSync(new URL("../ASSET_VERSION", import.meta.url), "utf8").trim();

// Cliente Supabase simulado: guarda las filas en memoria por
// `user_id:tool_key`, como lo haría la tabla con su unique.
function fakeSupabaseClient({ failUpsert = false, failSelect = false } = {}) {
  const rows = new Map();
  const calls = { upsert: [], select: [], delete: [] };
  return {
    rows,
    calls,
    from(table) {
      return {
        upsert(row, options) {
          calls.upsert.push({ table, row, options });
          if (failUpsert) return Promise.resolve({ error: new Error("boom") });
          rows.set(`${row.user_id}:${row.tool_key}`, { ...row });
          return Promise.resolve({ error: null });
        },
        select() {
          calls.select.push({ table });
          return {
            eq(_column, value) {
              return {
                maybeSingle() {
                  if (failSelect) return Promise.resolve({ data: null, error: new Error("boom") });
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
          calls.delete.push({ table });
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

test("Bloque 53: guardar y cargar un estado con el cliente simulado", async () => {
  const client = fakeSupabaseClient();
  const saved = await saveToolState(client, {
    toolKey: "journal", userId: "user-1",
    state: { drafts: [{ draftId: "d1" }], period: "2026-10" },
    schemaVersion: "contaia.journal.drafts.v1",
  });
  assert.equal(saved.ok, true);
  const loaded = await loadToolState(client, "journal");
  assert.deepEqual(loaded.state, { drafts: [{ draftId: "d1" }], period: "2026-10" });
  assert.equal(loaded.schemaVersion, "contaia.journal.drafts.v1");
  assert.ok(loaded.updatedAt);
  assert.equal(client.rows.size, 1);
});

test("Bloque 53: el segundo guardado actualiza la misma fila (upsert por usuario y herramienta)", async () => {
  const client = fakeSupabaseClient();
  await saveToolState(client, { toolKey: "diot", userId: "user-1", state: { manifiesto: "01" }, schemaVersion: "v1" });
  await saveToolState(client, { toolKey: "diot", userId: "user-1", state: { manifiesto: "02" }, schemaVersion: "v1" });
  assert.equal(client.rows.size, 1);
  assert.equal((await loadToolState(client, "diot")).state.manifiesto, "02");
});

test("Bloque 53: guardar valida cliente, usuario, herramienta, estado y tamaño", async () => {
  const client = fakeSupabaseClient();
  assert.deepEqual((await saveToolState(null, { toolKey: "journal", userId: "u", state: {}, schemaVersion: "v1" })).reason, "no_client");
  assert.deepEqual((await saveToolState(client, { toolKey: "journal", state: {}, schemaVersion: "v1" })).reason, "no_user");
  assert.deepEqual((await saveToolState(client, { toolKey: "otra", userId: "u", state: {}, schemaVersion: "v1" })).reason, "bad_tool");
  assert.deepEqual((await saveToolState(client, { toolKey: "journal", userId: "u", state: null, schemaVersion: "v1" })).reason, "bad_state");
  assert.deepEqual((await saveToolState(client, { toolKey: "journal", userId: "u", state: [], schemaVersion: "v1" })).reason, "bad_state");
  const big = await saveToolState(client, { toolKey: "journal", userId: "u", state: { big: "x".repeat(TOOL_STATE_MAX_BYTES) }, schemaVersion: "v1" });
  assert.equal(big.ok, false);
  assert.equal(big.reason, "too_large");
  assert.equal(client.rows.size, 0);
});

test("Bloque 53: cargar y borrar nunca lanzan y devuelven null/false al fallar", async () => {
  const client = fakeSupabaseClient({ failSelect: true });
  assert.equal(await loadToolState(client, "journal"), null);
  assert.equal(await loadToolState(client, "otra"), null);
  assert.equal(await loadToolState(null, "journal"), null);
  assert.equal(await deleteToolState(null, "journal"), false);
  assert.equal(await deleteToolState(client, "otra"), false);
  const failing = fakeSupabaseClient({ failUpsert: true });
  assert.equal((await saveToolState(failing, { toolKey: "ledger", userId: "u", state: {}, schemaVersion: "v1" })).ok, false);
  const okClient = fakeSupabaseClient();
  await saveToolState(okClient, { toolKey: "ledger", userId: "u", state: { a: 1 }, schemaVersion: "v1" });
  assert.equal(await deleteToolState(okClient, "ledger"), true);
  assert.equal(await loadToolState(okClient, "ledger"), null);
});

test("Bloque 53: el sello completo nunca se guarda, ni siquiera si el estado lo trae", async () => {
  const client = fakeSupabaseClient();
  const saved = await saveToolState(client, {
    toolKey: "journal", userId: "user-1",
    state: { sources: [{ cfdi: { uuid: "u1", sello: "SELLO_COMPLETO_SECRETO", selloFin: "12345678", rawXml: "<x/>" } }] },
    schemaVersion: "v1",
  });
  assert.equal(saved.ok, true);
  const stored = [...client.rows.values()][0].state;
  assert.doesNotMatch(JSON.stringify(stored), /SELLO_COMPLETO_SECRETO/);
  assert.doesNotMatch(JSON.stringify(stored), /rawXml/);
  assert.match(JSON.stringify(stored), /12345678/);
  assert.match(JSON.stringify(stored), /"uuid":"u1"/);
});

test("Bloque 53: la comparación servidor-vs-sesión decide por fecha", () => {
  assert.equal(isServerStateNewer("2026-11-13T04:00:00.000Z", ""), true);
  assert.equal(isServerStateNewer("2026-11-13T04:00:00.000Z", "2026-11-13T03:00:00.000Z"), true);
  assert.equal(isServerStateNewer("2026-11-13T03:00:00.000Z", "2026-11-13T04:00:00.000Z"), false);
  assert.equal(isServerStateNewer("2026-11-13T04:00:00.000Z", "2026-11-13T04:00:00.000Z"), false);
  assert.equal(isServerStateNewer("no-fecha", "2026-11-13T04:00:00.000Z"), false);
  assert.equal(isServerStateNewer("2026-11-13T04:00:00.000Z", "no-fecha"), true);
});

test("Bloque 53: loadNewerToolState exige el mismo schema y fecha más reciente", async () => {
  const client = fakeSupabaseClient();
  await saveToolState(client, {
    toolKey: "ledger", userId: "user-1", state: { nextFolio: 5 },
    schemaVersion: "contaia.ledger.workspace.v1", savedAt: "2026-11-13T04:00:00.000Z",
  });
  assert.equal(await loadNewerToolState(client, "ledger", { localSavedAt: "2026-11-13T05:00:00.000Z", schemaVersion: "contaia.ledger.workspace.v1" }), null);
  assert.equal(await loadNewerToolState(client, "ledger", { localSavedAt: "2026-11-13T03:00:00.000Z", schemaVersion: "otra-version" }), null);
  const newer = await loadNewerToolState(client, "ledger", { localSavedAt: "2026-11-13T03:00:00.000Z", schemaVersion: "contaia.ledger.workspace.v1" });
  assert.deepEqual(newer.state, { nextFolio: 5 });
  assert.equal(newer.updatedAt, "2026-11-13T04:00:00.000Z");
});

test("Bloque 53: el debounce guarda una sola vez aunque se programe dos veces", async () => {
  const client = fakeSupabaseClient();
  assert.equal(scheduleToolStateSave(client, { toolKey: "diot", userId: "u", state: { a: 1 }, schemaVersion: "v1" }, { debounceMs: 5 }), true);
  assert.equal(scheduleToolStateSave(client, { toolKey: "diot", userId: "u", state: { a: 2 }, schemaVersion: "v1" }, { debounceMs: 5 }), true);
  const results = await flushToolStateSaves();
  assert.equal(results.length, 1);
  assert.equal(results[0].ok, true);
  assert.equal(client.calls.upsert.length, 1);
  assert.equal(client.calls.upsert[0].row.state.a, 2);
  assert.equal(scheduleToolStateSave(null, { toolKey: "diot", userId: "u", state: {}, schemaVersion: "v1" }), false);
  assert.equal(scheduleToolStateSave(client, { toolKey: "diot", state: {}, schemaVersion: "v1" }), false);
});

test("Bloque 53: cancelar el guardado pendiente no escribe nada", async () => {
  const client = fakeSupabaseClient();
  scheduleToolStateSave(client, { toolKey: "journal", userId: "u", state: { a: 1 }, schemaVersion: "v1" }, { debounceMs: 5 });
  cancelToolStateSaves("journal");
  assert.deepEqual(await flushToolStateSaves(), []);
  assert.equal(client.calls.upsert.length, 0);
});

test("Bloque 53: el recorte de Pólizas quita el sello y conserva selloFin", () => {
  const picked = pickJournalState({
    period: "2026-10",
    drafts: [{ draftId: "d1", sources: [{ cfdi: { uuid: "u1", sello: "SELLO_COMPLETO", selloFin: "12345678" } }] }],
    sources: [{ cfdi: { uuid: "u1", sello: "SELLO_COMPLETO", selloFin: "12345678", rawXml: "<x/>", xml: "<y/>" } }],
    campoInventado: "no se guarda",
  });
  assert.ok(picked);
  assert.equal(picked.period, "2026-10");
  assert.equal(picked.campoInventado, undefined);
  assert.doesNotMatch(JSON.stringify(picked), /SELLO_COMPLETO/);
  assert.doesNotMatch(JSON.stringify(picked), /rawXml/);
  assert.match(JSON.stringify(picked), /12345678/);
  assert.equal(pickJournalState(null), null);
  assert.equal(pickJournalState("no-objeto"), null);
});

test("Bloque 53: los recortes de Libro, DIOT y Conciliación conservan lo guardable", () => {
  const ledger = pickLedgerState({ period: "2026-10", nextFolio: 7, savedEntries: [{ folio: 1 }], inventado: 1 });
  assert.equal(ledger.period, "2026-10");
  assert.equal(ledger.nextFolio, 7);
  assert.equal(ledger.savedEntries.length, 1);
  assert.equal(ledger.inventado, undefined);
  const diot = pickDiotState({ manifiesto: "02", selectedSourceIds: ["a"], inventado: 1 });
  assert.equal(diot.manifiesto, "02");
  assert.deepEqual(diot.selectedSourceIds, ["a"]);
  assert.equal(diot.inventado, undefined);
  const inputs = {
    fileName: "edo.csv", fileSize: 10, fileKind: "csv", delimiter: ",",
    sheetName: "", csvText: "a,b", headerRow: 0,
    rawRows: [["a", "b"], ["1", "2"]], mapping: {}, settings: {},
  };
  assert.deepEqual(pickReconciliationInputs(inputs), inputs);
  assert.equal(pickReconciliationInputs({ rawRows: [["solo"]] }), null);
  assert.equal(pickReconciliationInputs(null), null);
});

test("Bloque 53: stripForbiddenStateKeys no muta el original y devuelve null si no es objeto", () => {
  const original = { a: { sello: "X", keep: 1 } };
  const stripped = stripForbiddenStateKeys(original);
  assert.deepEqual(original, { a: { sello: "X", keep: 1 } });
  assert.deepEqual(stripped, { a: { keep: 1 } });
  assert.equal(stripForbiddenStateKeys(null), null);
  assert.equal(stripForbiddenStateKeys("texto"), null);
  assert.equal(toolStateTooLarge({ big: "x".repeat(TOOL_STATE_MAX_BYTES) }), true);
  assert.equal(toolStateTooLarge({ small: 1 }), false);
});

test("Bloque 53: la migración crea tool_states con RLS solo para el dueño", () => {
  assert.match(migration, /create table public\.tool_states/);
  assert.match(migration, /user_id uuid not null references auth\.users \(id\) on delete cascade/);
  assert.match(migration, /tool_key in \('journal', 'ledger', 'reconciliation', 'diot', 'workpapers'\)/);
  assert.match(migration, /octet_length\(state::text\) <= 900000/);
  assert.match(migration, /unique \(user_id, tool_key\)/);
  assert.match(migration, /alter table public\.tool_states enable row level security/);
  assert.match(migration, /revoke all on table public\.tool_states from public, anon, authenticated/);
  assert.match(migration, /grant select, insert, update, delete on table public\.tool_states to authenticated/);
  for (const action of ["select", "insert", "update", "delete"]) {
    assert.match(migration, new RegExp(`create policy tool_states_${action}_own`));
  }
  assert.match(migration, /\(select auth\.uid\(\)\) = user_id/);
  assert.doesNotMatch(migration, /^\s*sello\s+\w/m);
  assert.doesNotMatch(migration, /(e\.firma|CSD|password)\s+(text|varchar|bytea|uuid)/);
});

test("Bloque 53: las seis herramientas ya no dicen que no guardan fuera de la sesión", () => {
  for (const id of TOOL_STATE_KEYS) {
    const tool = TOOL_DEFINITIONS.find((item) => item.id === (id === "journal" ? "accounting" : id === "ledger" ? "ledger" : id === "reconciliation" ? "reconciliation" : id === "diot" ? "diot" : "workpapers"));
    assert.ok(tool, `falta la ficha de ${id}`);
    assert.doesNotMatch(`${tool.detail} ${tool.notDoes}`, /guardar fuera de la sesión|guarda fuera de la sesión/);
  }
  // Fase 5d: el Monitor ya guarda fuera de la sesión, como las demás.
  const monitor = TOOL_DEFINITIONS.find((item) => item.id === "monitor");
  assert.doesNotMatch(`${monitor.detail} ${monitor.notDoes}`, /guarda fuera de la sesión/);
});

test("Bloque 53: ASSET_VERSION subió para que los módulos nuevos lleguen ya", () => {
  assert.match(assetVersion, /^\d+$/);
  assert.ok(Number(assetVersion) >= 53, "la versión debe ser al menos la del Bloque 53");
});
