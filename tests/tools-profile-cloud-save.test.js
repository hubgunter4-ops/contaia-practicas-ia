import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleTools } from "../src/tools/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";
import {
  TOOL_STATE_KEYS, cancelToolStateSaves, flushToolStateSaves,
} from "../src/app/tool-state-store.js";
import {
  TOOLS_STATE_SCHEMA_VERSION, TOOLS_STATE_TOOL_KEY, loadProfileConnections,
  loadToolsWorkspace, resetToolsWorkspace, resolveSelectedProfileId, toolsWorkspace,
} from "../src/tools/workspace.js";

// Perfil fiscal guardado en la nube por usuario: antes, crear un perfil
// fallaba siempre en producción (INSERT ... RETURNING contra una
// política SELECT que no ve la fila recién creada) y la selección del
// perfil vivido solo en memoria se perdía al navegar o recargar. Estos
// tests cubren el arreglo del servidor y la selección guardada por
// usuario en tool_states.

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PROFILE_1 = "00000000-0000-4000-8000-000000000011";
const PROFILE_2 = "00000000-0000-4000-8000-000000000012";
const toolsEnv = {
  SUPABASE_URL: "https://rjdhfajtttejskhuplzq.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_AAAAAAAAAAAAAAAA",
};

class ResponseMock {
  constructor() { this.statusCode = 0; this.headers = {}; this.body = ""; }
  setHeader(name, value) { this.headers[name] = value; }
  writeHead(status, headers = {}) { this.statusCode = status; Object.assign(this.headers, headers); }
  end(body = "") { this.body = body; }
}
const toolsRequest = (method, body, { token = "test-session-token", url = "/api/tools?resource=profiles" } = {}) => {
  const payload = body === undefined ? "" : JSON.stringify(body);
  return {
    method,
    url,
    headers: { host: "localhost:3000", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    socket: { remoteAddress: "10.0.0.1" },
    async *[Symbol.asyncIterator]() { if (payload) yield Buffer.from(payload, "utf8"); },
  };
};

// Cliente Supabase simulado que reproduce la producción: el insert sin
// RETURNING funciona, pero si el código pidiera .select().single() sobre
// el insert (el camino viejo), Supabase responde 42501 porque la
// política SELECT no ve la fila recién creada.
function makeFakeToolsClient({ insertError = null } = {}) {
  const calls = [];
  const rows = [];
  const client = {
    auth: { async getUser() { return { data: { user: { id: USER_ID } }, error: null }; } },
    from(table) {
      return {
        insert(input) {
          calls.push({ table, op: "insert", input });
          if (insertError) return { error: insertError };
          const row = {
            id: "00000000-0000-4000-8000-000000000010", ...input,
            created_at: "2026-11-22T00:00:00.000Z", updated_at: "2026-11-22T00:00:00.000Z",
          };
          rows.push(row);
          return {
            error: null,
            select() {
              calls.push({ table, op: "insert-select" });
              return { async single() { return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } }; } };
            },
          };
        },
        select(columns) {
          calls.push({ table, op: "select", columns });
          return {
            eq(column, value) {
              calls.push({ table, op: "eq", column, value });
              return { async maybeSingle() { return { data: rows.find((row) => row[column] === value) ?? null, error: null }; } };
            },
          };
        },
      };
    },
  };
  return { client, calls, rows };
}

const validProfileBody = {
  legal_name: "ContaIA Demo, S.A. de C.V.", rfc: "CID010101AB1", tax_regime: "601",
  fiscal_zip: "01000", fiscal_email: "fiscal@example.com", phone: "5555555555",
};

test("POST profiles crea el perfil sin usar RETURNING y lo relee por RFC", async () => {
  resetSharedRateLimiters();
  const { client, calls } = makeFakeToolsClient();
  const response = new ResponseMock();
  await handleTools(toolsRequest("POST", validProfileBody), response, toolsEnv, { createClientImpl: () => client });

  assert.equal(response.statusCode, 201);
  const payload = JSON.parse(response.body);
  assert.equal(payload.resource, "profiles");
  assert.equal(payload.data.rfc, "CID010101AB1");
  assert.equal(payload.data.legal_name, "ContaIA Demo, S.A. de C.V.");
  // El camino viejo (insert + select + single) habría fallado con 42501.
  assert.equal(calls.some((call) => call.op === "insert-select"), false);
  // El insert no lleva owner_id: lo pone la base con auth.uid().
  const insert = calls.find((call) => call.op === "insert");
  assert.equal("owner_id" in insert.input, false);
  // La relectura es por RFC, único por dueño.
  const eq = calls.find((call) => call.op === "eq");
  assert.equal(eq.column, "rfc");
  assert.equal(eq.value, "CID010101AB1");
});

test("POST profiles con RFC duplicado responde 409 sin intentar la relectura", async () => {
  resetSharedRateLimiters();
  const { client, calls } = makeFakeToolsClient({ insertError: { code: "23505", message: "duplicate key value" } });
  const response = new ResponseMock();
  await handleTools(toolsRequest("POST", validProfileBody), response, toolsEnv, { createClientImpl: () => client });

  assert.equal(response.statusCode, 409);
  assert.equal(JSON.parse(response.body).error, "Ya existe un registro con esos datos.");
  assert.equal(calls.some((call) => call.op === "select"), false);
});

test("POST profiles sin sesión responde 401", async () => {
  resetSharedRateLimiters();
  const { client } = makeFakeToolsClient();
  const response = new ResponseMock();
  await handleTools(toolsRequest("POST", validProfileBody, { token: "" }), response, toolsEnv, { createClientImpl: () => client });

  assert.equal(response.statusCode, 401);
  assert.equal(JSON.parse(response.body).error, "Autenticación requerida.");
});

test("tool_states admite la clave tools para la selección del perfil", () => {
  assert.ok(TOOL_STATE_KEYS.includes("tools"));
  assert.equal(TOOLS_STATE_TOOL_KEY, "tools");
  assert.equal(TOOLS_STATE_SCHEMA_VERSION, "1");
});

test("resolveSelectedProfileId prefiere el guardado en la nube si sigue existiendo", () => {
  const profiles = [
    { id: PROFILE_1, active: true },
    { id: PROFILE_2, active: true },
  ];
  assert.equal(resolveSelectedProfileId(profiles, PROFILE_2), PROFILE_2);
  assert.equal(resolveSelectedProfileId(profiles, "00000000-0000-4000-8000-000000000099"), PROFILE_1);
  assert.equal(resolveSelectedProfileId(profiles, ""), PROFILE_1);
  assert.equal(resolveSelectedProfileId([{ id: PROFILE_1, active: false }, { id: PROFILE_2, active: true }], ""), PROFILE_2);
  assert.equal(resolveSelectedProfileId([], PROFILE_1), "");
});

// Cliente del navegador simulado: getSession para /api/tools y from()
// para leer/guardar la selección en tool_states.
function mockAuthWindow({ savedSelection = null, upsertCalls = [] } = {}) {
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: "test-session-token" } }, error: null }) },
    from(table) {
      if (table !== "tool_states") throw new Error(`tabla no esperada: ${table}`);
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return {
                    data: savedSelection === null ? null : {
                      state: { selectedProfileId: savedSelection },
                      schema_version: TOOLS_STATE_SCHEMA_VERSION,
                      updated_at: "2026-11-22T18:00:00.000Z",
                    },
                    error: null,
                  };
                },
              };
            },
          };
        },
        async upsert(row, options) {
          upsertCalls.push({ row, onConflict: options?.onConflict });
          return { error: null };
        },
      };
    },
  };
  return { user: { id: USER_ID }, client };
}

function mockToolsFetch(profiles) {
  return async (input) => {
    const resource = new URL(input, "https://contaia.test").searchParams.get("resource");
    if (resource === "profiles") return { ok: true, json: async () => ({ resource, data: profiles }) };
    return { ok: true, json: async () => ({ resource, data: [] }) };
  };
}

function setupWorkspaceTest(t, { savedSelection = null, profiles, upsertCalls = [] } = {}) {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  globalThis.window = { __contaiaAuth: mockAuthWindow({ savedSelection, upsertCalls }) };
  globalThis.fetch = mockToolsFetch(profiles ?? [
    { id: PROFILE_1, legal_name: "Primera", active: true },
    { id: PROFILE_2, legal_name: "Segunda", active: true },
  ]);
  t.after(() => {
    cancelToolStateSaves();
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    globalThis.fetch = originalFetch;
    resetToolsWorkspace();
  });
  return { upsertCalls };
}

test("al volver a Herramientas la selección guardada en la nube gana al primer perfil", async (t) => {
  setupWorkspaceTest(t, { savedSelection: PROFILE_2 });

  await loadToolsWorkspace();

  assert.equal(toolsWorkspace.loaded, true);
  assert.equal(toolsWorkspace.selectedProfileId, PROFILE_2);
  assert.equal(toolsWorkspace.error, "");
  await flushToolStateSaves();
});

test("sin selección guardada se elige el primer perfil activo", async (t) => {
  setupWorkspaceTest(t, { savedSelection: null });

  await loadToolsWorkspace();

  assert.equal(toolsWorkspace.selectedProfileId, PROFILE_1);
  await flushToolStateSaves();
});

test("si el cliente no expone la tabla de estados, la carga sigue con el primer perfil", async (t) => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  globalThis.window = {
    __contaiaAuth: {
      user: { id: USER_ID },
      client: { auth: { getSession: async () => ({ data: { session: { access_token: "test-session-token" } }, error: null }) } },
    },
  };
  globalThis.fetch = mockToolsFetch([
    { id: PROFILE_1, legal_name: "Primera", active: true },
    { id: PROFILE_2, legal_name: "Segunda", active: true },
  ]);
  t.after(() => {
    cancelToolStateSaves();
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    globalThis.fetch = originalFetch;
    resetToolsWorkspace();
  });

  await loadToolsWorkspace();

  assert.equal(toolsWorkspace.loaded, true);
  assert.equal(toolsWorkspace.selectedProfileId, PROFILE_1);
});

test("cambiar de perfil guarda la selección en la nube por usuario", async (t) => {
  const { upsertCalls } = setupWorkspaceTest(t, { savedSelection: PROFILE_1 });
  Object.assign(toolsWorkspace, { selectedProfileId: PROFILE_1 });

  await loadProfileConnections(PROFILE_2);
  const results = await flushToolStateSaves();

  assert.equal(results.length, 1);
  assert.equal(results[0].ok, true);
  assert.equal(upsertCalls.length, 1);
  assert.equal(upsertCalls[0].onConflict, "user_id,tool_key");
  assert.equal(upsertCalls[0].row.user_id, USER_ID);
  assert.equal(upsertCalls[0].row.tool_key, "tools");
  assert.deepEqual(upsertCalls[0].row.state, { selectedProfileId: PROFILE_2 });
  assert.equal(upsertCalls[0].row.schema_version, TOOLS_STATE_SCHEMA_VERSION);
  assert.equal(Number.isNaN(Date.parse(upsertCalls[0].row.updated_at)), false);
});

test("volver a cargar el mismo perfil no programa otro guardado en la nube", async (t) => {
  setupWorkspaceTest(t, { savedSelection: PROFILE_2 });
  Object.assign(toolsWorkspace, { selectedProfileId: PROFILE_2 });

  await loadProfileConnections(PROFILE_2);

  assert.deepEqual(await flushToolStateSaves(), []);
});

const migration = readFileSync(new URL("../supabase/migrations/20261122190000_fiscal_profiles_select_owner_tools_state.sql", import.meta.url), "utf8");

test("la migración corrige la política SELECT con el caso directo del dueño", () => {
  assert.match(migration, /alter policy fiscal_profiles_select_member on public\.fiscal_profiles/);
  assert.match(migration, /owner_id = \(select auth\.uid\(\)\) or private\.is_fiscal_profile_member\(id\)/);
});

test("la migración admite la clave tools en tool_states sin quitar las demás", () => {
  assert.match(migration, /tool_key in \('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll', 'monitor', 'tools'\)/);
});
