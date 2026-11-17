// ContaIA · Bloque 57: la pérdida de sesión se verifica antes de desmontar.
// Cubre: recoverSessionIfAlive (devuelve el usuario si getSession confirma
// sesión viva; null si no hay sesión, si falla o si el cliente no tiene
// getSession) y restoreAuthUser (restaura el usuario en memoria sin
// notificar, para no borrar los handoffs pendientes entre herramientas).
import test from "node:test";
import assert from "node:assert/strict";
import { recoverSessionIfAlive, restoreAuthUser } from "../src/auth/client.js";

const testUser = { id: "11111111-1111-4111-8111-111111111111", email: "recuperacion@test.local" };

test("Bloque 57: recoverSessionIfAlive devuelve el usuario si la sesión sigue viva", async () => {
  const client = { auth: { getSession: async () => ({ data: { session: { user: testUser } } }) } };
  assert.equal(await recoverSessionIfAlive(client), testUser);
});

test("Bloque 57: recoverSessionIfAlive devuelve null si no hay sesión", async () => {
  const client = { auth: { getSession: async () => ({ data: { session: null } }) } };
  assert.equal(await recoverSessionIfAlive(client), null);
});

test("Bloque 57: recoverSessionIfAlive devuelve null si getSession falla", async () => {
  const client = { auth: { getSession: async () => { throw new Error("red caída"); } } };
  assert.equal(await recoverSessionIfAlive(client), null);
});

test("Bloque 57: recoverSessionIfAlive devuelve null sin cliente o sin getSession", async () => {
  assert.equal(await recoverSessionIfAlive(null), null);
  assert.equal(await recoverSessionIfAlive(undefined), null);
  assert.equal(await recoverSessionIfAlive({ auth: {} }), null);
  assert.equal(await recoverSessionIfAlive({}), null);
});

test("Bloque 57: restoreAuthUser restaura el usuario en memoria sin notificar", () => {
  let notified = 0;
  globalThis.window = { __contaiaAuth: { client: null, user: null } };
  globalThis.document = { dispatchEvent: () => { notified += 1; } };
  restoreAuthUser(testUser);
  assert.equal(globalThis.window.__contaiaAuth.user, testUser);
  assert.equal(notified, 0, "restaurar no debe disparar contaia:auth-updated");
});

test("Bloque 57: restoreAuthUser no hace nada sin usuario o sin cliente", () => {
  globalThis.window = { __contaiaAuth: { client: null, user: null } };
  restoreAuthUser(null);
  assert.equal(globalThis.window.__contaiaAuth.user, null);
  globalThis.window.__contaiaAuth = null;
  restoreAuthUser(testUser);
  assert.equal(globalThis.window.__contaiaAuth, null);
  globalThis.window.__contaiaAuth = { client: null, user: null };
});
