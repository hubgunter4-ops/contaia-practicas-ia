import test from "node:test";
import assert from "node:assert/strict";
import { USAGE_TOOL_KEYS, normalizeUsageEvent } from "../src/usage/usage.js";

const USER_ID = "00000000-0000-4000-8000-000000000001";

test("la herramienta auth es válida para registrar inicios de sesión", () => {
  assert.ok(USAGE_TOOL_KEYS.includes("auth"));
  const event = normalizeUsageEvent({ userId: USER_ID, toolKey: "auth", action: "login", quantity: 1 });
  assert.equal(event.tool_key, "auth");
  assert.equal(event.action, "login");
  assert.equal(event.user_id, USER_ID);
});

test("rechaza herramientas fuera de la lista", () => {
  assert.throws(() => normalizeUsageEvent({ userId: USER_ID, toolKey: "hack", action: "login" }), /herramienta/);
});
