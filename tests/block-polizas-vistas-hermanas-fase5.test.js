import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";
import { generateLifecycleDrafts } from "../src/journal/journal-events.js";
import {
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
  resolveJournalTab,
} from "../src/journal/workspace.js";

// Fase 5 · Vistas hermanas: el bloque «Genera reglas cuando tú lo
// pides» sale del final de Revisar y aprobar y vive solo en la pestaña
// Reglas (con su botón Generar regla y sus contadores); las cinco
// vistas hermanas (Notas de crédito, Cierre del mes, Auditoría global,
// Auditoría parcial, Catálogo) abren limpias, sin bloques prestados;
// ir y volver entre vistas no pierde fuentes, cuentas ni borrador
// abierto; ningún enlace interno ni marcador viejo (#polizas) queda
// roto. Referencia: docs/polizas-reorden/fase5-vistas-hermanas.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const JOURNAL_CSS = readFileSync(new URL("../src/journal/journal.css", import.meta.url), "utf8");

const countOccurrences = (html, needle) => html.split(needle).length - 1;
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const ALL_TABS = ["sources", "review", "config", "rules", "adjustments", "close", "audit-global", "audit-partial", "catalog"];
const SISTER_VIEWS = ["adjustments", "close", "audit-global", "audit-partial", "catalog"];

function referenceProfile() {
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
}

function renderTab(tab) {
  journalState.activeTab = tab;
  return renderJournalWorkspace();
}

// Las 19 cuentas con los IDs reales del catálogo por defecto
// (createJournalCatalog), mismo patrón que la Fase 4.
function fullAccounts() {
  return {
    sales: "401-VENTAS", receivable: "105-CLIENTES", salesDiscount: "401-VENTAS",
    purchases: "501-GASTOS", payable: "201-PROVEEDORES", purchasesDiscount: "501-GASTOS", adjustmentSettlement: "201-PROVEEDORES",
    outputVat: "401-VENTAS", outputVatPending: "401-VENTAS", inputVat: "501-GASTOS", inputVatPending: "501-GASTOS", outputVatAdjustment: "401-VENTAS", inputVatAdjustment: "501-GASTOS",
    paymentForms: { "01": "101-BANCO", "02": "101-BANCO", "03": "101-BANCO", "04": "101-BANCO", "28": "101-BANCO", "29": "101-BANCO" },
  };
}

function fixtureUuid(value) {
  const text = String(value || "");
  if (!text.trim() || /^[0-9a-f-]{36}$/i.test(text)) return text;
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return `${hash.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
}

function referenceInvoice() {
  return {
    uuid: fixtureUuid("INV-1"),
    tipo: "I",
    metodoPago: "PUE",
    formaPagoCode: "03",
    rfcEmisor: "XAXX010101000",
    rfcReceptor: "BBB010101BBB",
    fecha: "2026-10-01T10:00:00-06:00",
    moneda: "MXN",
    rawAmounts: { subtotal: "1000.00", discount: "0", total: "1160.00" },
    taxDetails: [{ kind: "transfer", tax: "002", factor: "Tasa", rate: "0.160000", base: "1000.00", amount: "160.00" }],
  };
}

test("fase 5 · Reglas aparece en un solo lugar: el generador solo en la pestaña Reglas, en ninguna otra", () => {
  resetJournalWorkspace();
  referenceProfile();
  for (const tab of ALL_TABS) {
    const html = renderTab(tab);
    const count = countOccurrences(html, "Genera reglas cuando tú lo pides");
    assert.equal(count, tab === "rules" ? 1 : 0, `pestaña ${tab}: el generador debe aparecer ${tab === "rules" ? "una vez" : "cero veces"} (hay ${count})`);
    assert.equal(countOccurrences(html, '<section class="journal-rule-generator"'), tab === "rules" ? 1 : 0, `pestaña ${tab}: la sección journal-rule-generator`);
  }
  resetJournalWorkspace();
});

test("fase 5 · la pestaña Reglas conserva botón Generar regla, los 6 contadores del plan y las plantillas editables", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("rules");
  assert.match(html, /data-rule-generate/, "el botón Generar regla sigue en Reglas");
  assert.match(html, /Solo se genera al pulsar/, "la regla de oro se lee en Reglas");
  for (const label of ["Propuestas:", "Confirmadas:", "Editadas:", "Rechazadas:", "Aceptación:", "Reutilizaciones:"]) {
    assert.match(html, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `contador «${label}» presente en Reglas`);
  }
  assert.match(html, /Aún no hay reglas confirmadas para este perfil fiscal/);
  assert.match(html, /Plantillas editables/, "las plantillas editables siguen en Reglas");
  assert.ok(html.indexOf("Genera reglas cuando tú lo pides") < html.indexOf("Plantillas editables"), "el generador va antes que las plantillas");
  resetJournalWorkspace();
});

test("fase 5 · puerta de salida: el conteo de reglas de la barra coincide con la pestaña Reglas", () => {
  resetJournalWorkspace();
  referenceProfile();
  const barText = (html) => {
    const match = html.match(/<section class="journal-summary-bar"[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(match, "la barra resumen debe existir");
    return textOf(match[1]);
  };
  let html = renderTab("rules");
  assert.match(barText(html), /Reglas 0/);
  assert.equal(countOccurrences(html, "journal-rule-confirmed-card"), 0);
  journalState.ruleGenerator.confirmedRules = [{
    patternKey: "rule-pattern-v1|I|PUE|aaaa|84111506|servicios de consultoria|16|MXN",
    patternLabel: "Venta contado · Servicios de consultoría",
    debitAccountId: "101-BANCO", creditAccountId: "401-VENTAS",
    reuseCount: 2, companySide: "issuer",
  }];
  html = renderTab("rules");
  assert.match(barText(html), /Reglas 1/);
  assert.equal(countOccurrences(html, "journal-rule-confirmed-card"), 1, "una regla confirmada → una tarjeta en Reglas");
  assert.match(html, /Venta contado · Servicios de consultoría/);
  assert.match(html, /reutilizada 2 vez\/veces/);
  resetJournalWorkspace();
});

test("fase 5 · las cinco vistas hermanas abren limpias, sin bloques prestados de Pólizas", () => {
  resetJournalWorkspace();
  referenceProfile();
  const ownHeading = {
    adjustments: /Notas de crédito con aplicación humana/,
    close: /Cierre del mes/,
    "audit-global": /Revisión de ciclo CFDI/,
    "audit-partial": /Filtra sin alterar la auditoría global/,
    catalog: /Cuentas de esta sesión/,
  };
  for (const tab of SISTER_VIEWS) {
    const html = renderTab(tab);
    assert.match(html, ownHeading[tab], `la vista ${tab} muestra su propio encabezado`);
    assert.doesNotMatch(html, /Genera reglas cuando tú lo pides/, `en ${tab} no hay generador de reglas prestado`);
    assert.doesNotMatch(html, /<section class="journal-rule-generator"/, `en ${tab} no hay sección de reglas prestada`);
    assert.doesNotMatch(html, /journal-review-stage/, `en ${tab} no hay etapa de revisión prestada`);
    assert.doesNotMatch(html, /journal-config-category/, `en ${tab} no hay acordeones de Configuración prestados`);
    assert.doesNotMatch(html, /Selecciona las fuentes de esta revisión/, `en ${tab} no hay selector de fuentes prestado`);
    assert.doesNotMatch(html, /Aún no hay borradores/, `en ${tab} no hay lista de borradores prestada`);
  }
  resetJournalWorkspace();
});

test("fase 5 · ir y volver entre vistas no pierde fuentes, cuentas ni borrador abierto", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.period = "2026-10";
  journalState.lifecycleAccounts = fullAccounts();
  journalState.handoffAnalysis = { facturas: [referenceInvoice()], pagos: [] };
  renderTab("review");
  journalState.selectedSourceIds = journalState.sources.map((source) => source.sourceId);
  const generated = generateLifecycleDrafts({
    sources: journalState.sources,
    selectedSourceIds: journalState.selectedSourceIds,
    businessRfc: journalState.businessRfc,
    companyLocalId: journalState.companyLocalId,
    period: journalState.period,
    accounts: journalState.lifecycleAccounts,
    catalog: journalState.catalog,
    creditNoteApplications: journalState.creditNoteApplications,
  });
  assert.equal(generated.length, 1);
  journalState.drafts = generated;
  journalState.activeDraftId = generated[0].draftId;
  const before = {
    sources: journalState.sources.length,
    selected: [...journalState.selectedSourceIds],
    sales: journalState.lifecycleAccounts.sales,
    bank28: journalState.lifecycleAccounts.paymentForms["28"],
    drafts: journalState.drafts.length,
    activeDraftId: journalState.activeDraftId,
  };
  // Ida y vuelta por las vistas hermanas y por Reglas.
  for (const tab of ["rules", "adjustments", "close", "audit-global", "audit-partial", "catalog", "config", "sources"]) {
    renderTab(tab);
  }
  const html = renderTab("review");
  assert.equal(journalState.sources.length, before.sources, "las fuentes sobreviven al cambio de vista");
  assert.deepEqual(journalState.selectedSourceIds, before.selected, "la selección de fuentes sobrevive");
  assert.equal(journalState.lifecycleAccounts.sales, before.sales, "la cuenta de ventas sobrevive");
  assert.equal(journalState.lifecycleAccounts.paymentForms["28"], before.bank28, "la cuenta de banco 28 sobrevive");
  assert.equal(journalState.drafts.length, before.drafts, "el borrador sobrevive");
  assert.equal(journalState.activeDraftId, before.activeDraftId, "el borrador abierto sigue siendo el activo");
  assert.match(html, /Revisión 1/, "al volver, el borrador abierto sigue en pantalla");
  assert.match(textOf(html), /1,160\.00/);
  resetJournalWorkspace();
});

test("fase 5 · ningún enlace interno ni marcador viejo queda roto: #polizas sigue siendo Pólizas y las 9 pestañas resuelven", () => {
  resetJournalWorkspace();
  // El marcador #polizas (appHash) sigue apuntando a la sección
  // journal; la Fase 5 no toca el catálogo ni el enrutado por hash.
  const polizas = TOOL_DEFINITIONS.find((tool) => tool.appHash === "polizas");
  assert.ok(polizas, "el catálogo conserva la herramienta con appHash «polizas»");
  assert.equal(polizas.section, "journal");
  assert.equal(polizas.id, "accounting");
  // Las 9 pestañas resuelven por su id y el id heredado "drafts" sigue
  // resolviéndose por contexto (con 0 fuentes cae en Fuentes).
  for (const id of ALL_TABS) {
    assert.equal(resolveJournalTab(id), id, `la pestaña ${id} debe resolver tal cual`);
  }
  assert.equal(resolveJournalTab("drafts"), "sources");
  // La fila de pestañas sigue enlazando las 9 vistas por
  // data-journal-tab; ningún botón apunta a un id inexistente.
  const html = renderJournalWorkspace();
  const tabIds = [...html.matchAll(/data-journal-tab="([^"]+)"/g)].map((entry) => entry[1]);
  assert.deepEqual(tabIds, ALL_TABS);
  resetJournalWorkspace();
});
