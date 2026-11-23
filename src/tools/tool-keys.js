// Fase 0 — mapa único de claves de herramienta (PLAN_CONSTRUCCION.md).
//
// El repo usa cuatro vocabularios distintos para referirse a "herramientas"
// y no son intercambiables:
//
//   - Catálogo de UI .......... src/tools/catalog.js (TOOL_DEFINITIONS[].id)
//   - Medición de uso ......... src/usage/usage.js (USAGE_TOOL_KEYS)
//   - Conexiones .............. src/tools/server.js (TOOL_KEYS, tool_connections)
//   - Estados guardados ....... migración 20261113032000_tool_states.sql
//
// Este módulo es solo el mapa entre esos vocabularios. No renombra ninguna
// clave, no cambia ningún comportamiento de pantalla ni de registro de uso,
// y no toca contratos de API, migraciones ni autenticación. Si una clave
// cambia en su origen, hay que actualizar aquí su entrada y migrar los
// datos que ya la usan; nunca renombrar solo en un lado.
//
// Claves sin equivalente en un vocabulario usan `null`:
//   - `catalogId: null` .... claves de uso sin herramienta de catálogo
//     (nora, curso, auth: actividades que se miden pero no son una
//     herramienta del centro).
//   - `connectionKey: null` . la herramienta no tiene conexiones en
//     tool_connections (solo cfdi, accounting, payroll, diot y monitor).
//   - `stateKey: null` ...... la herramienta no guarda estado en
//     tool_states (solo journal, ledger, reconciliation, diot, workpapers,
//     pagos-tabla y tablas-hibrido).

// Una entrada por cada clave de uso (14): las 11 herramientas del catálogo
// más nora, curso y auth. El orden sigue el flujo del catálogo (flowStep)
// y luego las claves de uso sin herramienta.
export const TOOL_KEY_MAP = Object.freeze([
  Object.freeze({ catalogId: "cfdi", usageKey: "cfdi", connectionKey: "cfdi", stateKey: null, label: "CFDI 4.0" }),
  Object.freeze({ catalogId: "cfdi-ai", usageKey: "asistente", connectionKey: null, stateKey: null, label: "Asistente IA CFDI" }),
  Object.freeze({ catalogId: "pagos-tabla", usageKey: "tablas-pagos", connectionKey: null, stateKey: "pagos-tabla", label: "Tablas de complementos de pago" }),
  Object.freeze({ catalogId: "tablas-hibrido", usageKey: "tablas-hibrido", connectionKey: null, stateKey: "tablas-hibrido", label: "Creador de tablas híbrido" }),
  Object.freeze({ catalogId: "reconciliation", usageKey: "conciliacion", connectionKey: null, stateKey: "reconciliation", label: "Conciliación bancaria" }),
  Object.freeze({ catalogId: "accounting", usageKey: "polizas", connectionKey: "accounting", stateKey: "journal", label: "Pólizas sugeridas" }),
  Object.freeze({ catalogId: "ledger", usageKey: "libro-diario", connectionKey: null, stateKey: "ledger", label: "Libro diario" }),
  Object.freeze({ catalogId: "diot", usageKey: "diot", connectionKey: "diot", stateKey: "diot", label: "DIOT" }),
  Object.freeze({ catalogId: "workpapers", usageKey: "papeles", connectionKey: null, stateKey: "workpapers", label: "Papeles de trabajo IA" }),
  Object.freeze({ catalogId: "payroll", usageKey: "nomina", connectionKey: "payroll", stateKey: null, label: "Nómina" }),
  Object.freeze({ catalogId: "monitor", usageKey: "monitor", connectionKey: "monitor", stateKey: null, label: "Monitor fiscal" }),
  Object.freeze({ catalogId: null, usageKey: "nora", connectionKey: null, stateKey: null, label: "Nora (tutora)" }),
  Object.freeze({ catalogId: null, usageKey: "curso", connectionKey: null, stateKey: null, label: "Curso" }),
  Object.freeze({ catalogId: null, usageKey: "auth", connectionKey: null, stateKey: null, label: "Inicio de sesión" }),
]);

// Disponibilidad del módulo: qué tan lista está la herramienta en sí.
// Valores tomados de src/tools/catalog.js (TOOL_AVAILABILITY); las
// etiquetas y clases son las mismas para no duplicar el texto en dos
// sitios con palabras distintas. "demo", "requires_setup", "review" y
// "error" existen en TOOL_AVAILABILITY pero no son disponibilidad de
// módulo, así que no están aquí.
export const MODULE_AVAILABILITY = Object.freeze({
  ready: Object.freeze({ label: "Listo", className: "is-ready" }),
  "local-review": Object.freeze({ label: "Revisión local", className: "is-local-review" }),
  preparation: Object.freeze({ label: "En preparación", className: "is-preparation" }),
});

// Estado de conexión: en qué estado está el registro de integración de
// una herramienta con un proveedor, por ambiente. Valores tomados de
// src/tools/server.js (CONNECTION_STATUSES), que es la fuente de verdad
// de la API; aquí solo se documentan para la interfaz. Las etiquetas y
// clases se reutilizan de src/tools/panel.js (CONNECTION_STATES), con
// una excepción: la API usa "degraded" y el panel lo muestra como
// "Requiere revisión" (normalizeConnectionStatus en panel.js).
export const CONNECTION_STATUSES = Object.freeze([
  Object.freeze({ key: "not_configured", label: "Sin configurar", className: "is-not-configured" }),
  Object.freeze({ key: "pending", label: "Pendiente", className: "is-pending" }),
  Object.freeze({ key: "connected", label: "Conectada", className: "is-connected" }),
  Object.freeze({ key: "degraded", label: "Requiere revisión", className: "is-review" }),
  Object.freeze({ key: "error", label: "Error", className: "is-error" }),
  Object.freeze({ key: "disabled", label: "Deshabilitada", className: "is-disabled" }),
]);

export function toolKeysForCatalogId(catalogId) {
  return TOOL_KEY_MAP.find((entry) => entry.catalogId === catalogId) ?? null;
}

export function toolKeysForUsageKey(usageKey) {
  return TOOL_KEY_MAP.find((entry) => entry.usageKey === usageKey) ?? null;
}

export function catalogIdForUsageKey(usageKey) {
  return toolKeysForUsageKey(usageKey)?.catalogId ?? null;
}

export function usageKeyForCatalogId(catalogId) {
  return toolKeysForCatalogId(catalogId)?.usageKey ?? null;
}

export function connectionKeyForCatalogId(catalogId) {
  return toolKeysForCatalogId(catalogId)?.connectionKey ?? null;
}

export function stateKeyForCatalogId(catalogId) {
  return toolKeysForCatalogId(catalogId)?.stateKey ?? null;
}

export function isCatalogTool(catalogId) {
  return toolKeysForCatalogId(catalogId) !== null;
}

export function isUsageKey(usageKey) {
  return toolKeysForUsageKey(usageKey) !== null;
}
