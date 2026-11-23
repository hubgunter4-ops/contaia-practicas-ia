import test from "node:test";
import assert from "node:assert/strict";
import {
  TOOL_KEY_MAP,
  MODULE_AVAILABILITY,
  CONNECTION_STATUSES,
  toolKeysForCatalogId,
  toolKeysForUsageKey,
  catalogIdForUsageKey,
  usageKeyForCatalogId,
  connectionKeyForCatalogId,
  stateKeyForCatalogId,
  isCatalogTool,
  isUsageKey,
} from "../src/tools/tool-keys.js";
import { TOOL_DEFINITIONS, TOOL_AVAILABILITY } from "../src/tools/catalog.js";
import { USAGE_TOOL_KEYS } from "../src/usage/usage.js";

// Claves de conexión (src/tools/server.js, TOOL_KEYS) y claves de estado
// (migración 20261113032000_tool_states.sql, check de tool_key). Ninguna
// de las dos listas se exporta desde su origen, así que el test las fija
// aquí: si cambian en el servidor o en la migración, este test lo señala.
const CONNECTION_KEYS = ["cfdi", "accounting", "payroll", "diot", "monitor"];
const STATE_KEYS = ["journal", "ledger", "reconciliation", "diot", "workpapers", "pagos-tabla", "tablas-hibrido"];

test("cada herramienta del catálogo tiene exactamente una entrada en el mapa", () => {
  assert.equal(TOOL_DEFINITIONS.length, 11);
  for (const tool of TOOL_DEFINITIONS) {
    const entries = TOOL_KEY_MAP.filter((entry) => entry.catalogId === tool.id);
    assert.equal(entries.length, 1, `sin entrada única para ${tool.id}`);
    assert.equal(entries[0].label, tool.title);
  }
  const catalogIds = TOOL_KEY_MAP.filter((entry) => entry.catalogId !== null).map((entry) => entry.catalogId);
  assert.deepEqual([...catalogIds].sort(), TOOL_DEFINITIONS.map((tool) => tool.id).sort());
});

test("cada clave de uso tiene exactamente una entrada en el mapa", () => {
  assert.equal(USAGE_TOOL_KEYS.length, 14);
  for (const usageKey of USAGE_TOOL_KEYS) {
    const entries = TOOL_KEY_MAP.filter((entry) => entry.usageKey === usageKey);
    assert.equal(entries.length, 1, `sin entrada única para ${usageKey}`);
  }
  assert.deepEqual([...TOOL_KEY_MAP.map((entry) => entry.usageKey)].sort(), [...USAGE_TOOL_KEYS].sort());
});

test("las claves de uso sin herramienta de catálogo no inventan un id", () => {
  for (const usageKey of ["nora", "curso", "auth"]) {
    const entry = toolKeysForUsageKey(usageKey);
    assert.equal(entry.catalogId, null);
    assert.equal(entry.connectionKey, null);
    assert.equal(entry.stateKey, null);
  }
  assert.equal(catalogIdForUsageKey("nora"), null);
  assert.equal(catalogIdForUsageKey("curso"), null);
  assert.equal(catalogIdForUsageKey("auth"), null);
});

test("las 5 claves de conexión están mapeadas y no hay otras", () => {
  const connectionKeys = TOOL_KEY_MAP.filter((entry) => entry.connectionKey !== null).map((entry) => entry.connectionKey);
  assert.deepEqual([...connectionKeys].sort(), [...CONNECTION_KEYS].sort());
  assert.equal(connectionKeyForCatalogId("cfdi"), "cfdi");
  assert.equal(connectionKeyForCatalogId("accounting"), "accounting");
  assert.equal(connectionKeyForCatalogId("payroll"), "payroll");
  assert.equal(connectionKeyForCatalogId("diot"), "diot");
  assert.equal(connectionKeyForCatalogId("monitor"), "monitor");
  assert.equal(connectionKeyForCatalogId("reconciliation"), null);
  assert.equal(connectionKeyForCatalogId("ledger"), null);
  assert.equal(connectionKeyForCatalogId("workpapers"), null);
  assert.equal(connectionKeyForCatalogId("cfdi-ai"), null);
});

test("las 7 claves de estado guardado están mapeadas y no hay otras", () => {
  const stateKeys = TOOL_KEY_MAP.filter((entry) => entry.stateKey !== null).map((entry) => entry.stateKey);
  assert.deepEqual([...stateKeys].sort(), [...STATE_KEYS].sort());
  assert.equal(stateKeyForCatalogId("accounting"), "journal");
  assert.equal(stateKeyForCatalogId("ledger"), "ledger");
  assert.equal(stateKeyForCatalogId("reconciliation"), "reconciliation");
  assert.equal(stateKeyForCatalogId("diot"), "diot");
  assert.equal(stateKeyForCatalogId("workpapers"), "workpapers");
  assert.equal(stateKeyForCatalogId("pagos-tabla"), "pagos-tabla");
  assert.equal(stateKeyForCatalogId("cfdi"), null);
  assert.equal(stateKeyForCatalogId("payroll"), null);
  assert.equal(stateKeyForCatalogId("monitor"), null);
});

test("los desajustes conocidos entre vocabularios quedan resueltos en el mapa", () => {
  assert.equal(usageKeyForCatalogId("accounting"), "polizas");
  assert.equal(usageKeyForCatalogId("workpapers"), "papeles");
  assert.equal(usageKeyForCatalogId("payroll"), "nomina");
  assert.equal(usageKeyForCatalogId("reconciliation"), "conciliacion");
  assert.equal(usageKeyForCatalogId("ledger"), "libro-diario");
  assert.equal(usageKeyForCatalogId("cfdi-ai"), "asistente");
  assert.equal(catalogIdForUsageKey("polizas"), "accounting");
  assert.equal(catalogIdForUsageKey("papeles"), "workpapers");
  assert.equal(catalogIdForUsageKey("nomina"), "payroll");
  assert.equal(catalogIdForUsageKey("conciliacion"), "reconciliation");
  assert.equal(catalogIdForUsageKey("libro-diario"), "ledger");
  assert.equal(catalogIdForUsageKey("asistente"), "cfdi-ai");
});

test("la disponibilidad del módulo usa los mismos valores y etiquetas que el catálogo", () => {
  assert.deepEqual(Object.keys(MODULE_AVAILABILITY).sort(), ["local-review", "preparation", "ready"]);
  for (const [key, value] of Object.entries(MODULE_AVAILABILITY)) {
    assert.equal(value.label, TOOL_AVAILABILITY[key].label, `etiqueta distinta para ${key}`);
    assert.equal(value.className, TOOL_AVAILABILITY[key].className, `clase distinta para ${key}`);
  }
  // La disponibilidad del catálogo real solo usa ready y local-review hoy.
  const used = new Set(TOOL_DEFINITIONS.map((tool) => tool.availability));
  assert.ok([...used].every((value) => Object.hasOwn(MODULE_AVAILABILITY, value)));
});

test("los estados de conexión son los seis de la API, con su etiqueta de panel", () => {
  assert.deepEqual(
    CONNECTION_STATUSES.map((status) => status.key),
    ["not_configured", "pending", "connected", "degraded", "error", "disabled"],
  );
  const labels = Object.fromEntries(CONNECTION_STATUSES.map((status) => [status.key, status.label]));
  assert.equal(labels.not_configured, "Sin configurar");
  assert.equal(labels.pending, "Pendiente");
  assert.equal(labels.connected, "Conectada");
  assert.equal(labels.degraded, "Requiere revisión");
  assert.equal(labels.error, "Error");
  assert.equal(labels.disabled, "Deshabilitada");
});

test("el mapa y sus entradas están congelados", () => {
  assert.ok(Object.isFrozen(TOOL_KEY_MAP));
  assert.ok(TOOL_KEY_MAP.every((entry) => Object.isFrozen(entry)));
  assert.ok(Object.isFrozen(MODULE_AVAILABILITY));
  assert.ok(Object.isFrozen(CONNECTION_STATUSES));
  assert.ok(CONNECTION_STATUSES.every((status) => Object.isFrozen(status)));
});

test("los ayudantes devuelven null con claves desconocidas", () => {
  assert.equal(toolKeysForCatalogId("inventada"), null);
  assert.equal(toolKeysForUsageKey("inventada"), null);
  assert.equal(catalogIdForUsageKey("inventada"), null);
  assert.equal(usageKeyForCatalogId("inventada"), null);
  assert.equal(connectionKeyForCatalogId("inventada"), null);
  assert.equal(stateKeyForCatalogId("inventada"), null);
  assert.equal(isCatalogTool("cfdi"), true);
  assert.equal(isCatalogTool("nora"), false);
  assert.equal(isUsageKey("nora"), true);
  assert.equal(isUsageKey("cfdi"), true);
  assert.equal(isUsageKey("inventada"), false);
});
