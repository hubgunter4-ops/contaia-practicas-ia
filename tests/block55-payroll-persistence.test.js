// ContaIA · Bloque 55: persistencia del borrador de Nómina.
// Cubre: guardado/carga/limpieza en sesión, recorte del estado, la
// clave "payroll" en tool_states con el cliente simulado del Bloque 53,
// y que el contador ya no tiene herramientas en preparación.
import test from "node:test";
import assert from "node:assert/strict";
import {
  TOOL_STATE_KEYS, loadToolState, saveToolState, deleteToolState,
} from "../src/app/tool-state-store.js";
import {
  PAYROLL_SESSION_SCHEMA_VERSION, clearPayrollSession, loadPayrollSession,
  pickPayrollState, savePayrollSession,
} from "../src/payroll/session-persistence.js";
import { formatToolCounts, TOOL_DEFINITIONS, toolById } from "../src/tools/catalog.js";

function fakeStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

function fakeSupabaseClient() {
  const rows = new Map();
  return {
    rows,
    from() {
      return {
        upsert(row) {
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

const DRAFT_STATE = {
  form: {
    salarioDiario: "500", salarioMensual: "", dias: "30",
    horasExtras: "1200", primaVacacional: "0",
    otrasDeducciones: [{ label: "Préstamo", amount: "1000" }],
  },
  result: { netoCents: 1418760, percepciones: { totalCents: 1620000 } },
  exampleLoaded: true,
};

test("Bloque 55: el borrador se guarda y se restaura en la sesión", () => {
  const storage = fakeStorage();
  const saved = savePayrollSession(storage, DRAFT_STATE);
  assert.equal(saved.ok, true);
  const loaded = loadPayrollSession(storage);
  assert.equal(loaded.form.salarioDiario, "500");
  assert.equal(loaded.form.otrasDeducciones[0].label, "Préstamo");
  assert.equal(loaded.result.netoCents, 1418760);
  assert.equal(loaded.exampleLoaded, true);
  assert.equal(typeof loaded.savedAt, "string");
  assert.equal(clearPayrollSession(storage), true);
  assert.equal(loadPayrollSession(storage), null);
});

test("Bloque 55: el borrador no guarda claves fuera del esquema", () => {
  const picked = pickPayrollState({
    form: { salarioDiario: "500", rfc: "XAXX010101000", nombre: "Alguien" },
    result: null, exampleLoaded: false,
  });
  assert.equal(picked.form.rfc, undefined);
  assert.equal(picked.form.nombre, undefined);
  assert.equal(picked.form.salarioDiario, "500");
  assert.equal(pickPayrollState(null), null);
});

test("Bloque 55: la clave payroll existe en tool_states y se guarda/carga/borra", async () => {
  assert.ok(TOOL_STATE_KEYS.includes("payroll"));
  const client = fakeSupabaseClient();
  const state = pickPayrollState(DRAFT_STATE);
  const saved = await saveToolState(client, {
    toolKey: "payroll", userId: "user-1", state,
    schemaVersion: PAYROLL_SESSION_SCHEMA_VERSION, savedAt: "2026-11-13T16:30:00.000Z",
  });
  assert.equal(saved.ok, true);
  const loaded = await loadToolState(client, "payroll");
  assert.equal(loaded.state.form.salarioDiario, "500");
  assert.equal(loaded.schemaVersion, PAYROLL_SESSION_SCHEMA_VERSION);
  assert.equal(await deleteToolState(client, "payroll"), true);
  assert.equal(await loadToolState(client, "payroll"), null);
});

test("Bloque 55: el contador ya no tiene herramientas en preparación", () => {
  assert.equal(formatToolCounts(), "2 Listo · 9 revisión local");
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "preparation").length, 0);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "local-review").length, 9);
  const payroll = toolById("payroll");
  assert.equal(payroll.availability, "local-review");
  assert.equal(payroll.section, "payroll");
  assert.equal(payroll.actionLabel, "Abrir calculadora");
});

// Fase 5c: la parte exenta capturada sobrevive al guardado/carga del borrador.
test("Fase 5c: pickPayrollState conserva las partes exentas capturadas", () => {
  const storage = fakeStorage();
  const state = {
    form: {
      salarioDiario: "600", salarioMensual: "", dias: "30",
      horasExtras: "2000", horasExtrasExenta: "500",
      primaVacacional: "1500", primaVacacionalExenta: "1000",
      otrasDeducciones: [],
    },
    result: null,
    exampleLoaded: false,
  };
  const saved = savePayrollSession(storage, state);
  assert.equal(saved.ok, true);
  const loaded = loadPayrollSession(storage);
  assert.equal(loaded.form.horasExtrasExenta, "500");
  assert.equal(loaded.form.primaVacacionalExenta, "1000");
  assert.equal(loaded.form.horasExtras, "2000");
});
