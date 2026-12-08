import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_JOURNAL_RULES, generateJournalDraft } from "../src/journal/rules.js";
import {
  countConfiguredLifecycleAccounts,
  defaultMainTab,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
  resolveJournalTab,
} from "../src/journal/workspace.js";

// Fase 1 · La estructura del reordenamiento de Pólizas: barra resumen
// fija (Fuentes · Cuentas n/19 · Borradores · Reglas + siguiente paso)
// y las tres pestañas principales (Fuentes / Revisar y aprobar /
// Configuración) sobre el contenido actual, sin moverlo todavía.
// Referencia: docs/polizas-reorden/fase1-estructura.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const JOURNAL_CSS = readFileSync(new URL("../src/journal/journal.css", import.meta.url), "utf8");
const INVOICE_A = { uuid: "uuid-a", serieFolio: "A-1", fecha: "2025-03-10", total: 1250, moneda: "MXN" };
const ANALYSIS_A = { facturas: [INVOICE_A] };
const SALE_RULE = DEFAULT_JOURNAL_RULES.find((item) => item.ruleId === "invoice-sale-example");

const countOccurrences = (html, needle) => html.split(needle).length - 1;
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function summaryBarText(html) {
  const match = html.match(/<section class="journal-summary-bar"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(match, "la barra resumen debe existir");
  return textOf(match[1]);
}

function navLabels(html) {
  const match = html.match(/<nav class="journal-tabs"[^>]*>([\s\S]*?)<\/nav>/);
  assert.ok(match, "la fila de pestañas debe existir");
  return [...match[1].matchAll(/>([^<]+)<\/button>/g)].map((entry) => entry[1].trim());
}

function referenceState() {
  resetJournalWorkspace();
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
  return renderJournalWorkspace();
}

test("fase 1 · puerta de salida: en el estado de referencia la barra dice Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0", () => {
  const html = referenceState();
  assert.equal(
    summaryBarText(html),
    "Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0 Siguiente paso: Carga o comparte CFDI desde el Analizador, o agrega movimientos desde Conciliación; después selecciona las fuentes.",
  );
  assert.equal(countConfiguredLifecycleAccounts(), 0);
  resetJournalWorkspace();
});

test("fase 1 · la barra va después de la barra de contexto y antes de la fila de pestañas", () => {
  const html = referenceState();
  const contextAt = html.indexOf("journal-context-bar");
  const summaryAt = html.indexOf("journal-summary-bar");
  const tabsAt = html.indexOf("journal-tabs");
  assert.ok(contextAt > 0 && summaryAt > contextAt && tabsAt > summaryAt, "orden: contexto, resumen, pestañas");
  resetJournalWorkspace();
});

test("fase 1 · los contadores se alimentan del estado que ya existe", () => {
  resetJournalWorkspace();
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  const sourceId = journalState.sources[0].sourceId;
  journalState.selectedSourceIds = [sourceId];
  journalState.lifecycleAccounts.sales = "cta-ventas";
  journalState.lifecycleAccounts.paymentForms["28"] = "cta-banco";
  const draft = generateJournalDraft({
    rule: SALE_RULE,
    selectedSources: journalState.sources,
    companyLocalId: journalState.companyLocalId,
    companySide: "issuer",
    period: "2025-03",
    manualTemplate: true,
  });
  journalState.drafts = [draft];
  journalState.activeDraftId = draft.draftId;
  journalState.ruleGenerator.confirmedRules = [{
    patternLabel: "Venta PUE · ejemplo",
    debitAccountId: "cta-clientes",
    creditAccountId: "cta-ventas",
    reuseCount: 0,
    companySide: "issuer",
  }];
  const html = renderJournalWorkspace({ analysis: ANALYSIS_A });
  assert.equal(summaryBarText(html), "Fuentes 1 · Cuentas 2/19 · Borradores 1 · Reglas 1 Siguiente paso: Abre cada borrador, verifica evidencia, saldos y advertencias; aprueba localmente solo si corresponde.");
  assert.equal(countConfiguredLifecycleAccounts(), 2);
  resetJournalWorkspace();
});

test("fase 1 · countConfiguredLifecycleAccounts cuenta 13 roles + 6 formas de pago, sin el booleano lifecycleConfigured", () => {
  resetJournalWorkspace();
  assert.equal(countConfiguredLifecycleAccounts(), 0);
  const accounts = { ...journalState.lifecycleAccounts, sales: "a", inputVat: "b", paymentForms: { "01": "c", "28": "", "29": "d" } };
  assert.equal(countConfiguredLifecycleAccounts(accounts), 4);
  journalState.lifecycleConfigured = true;
  assert.equal(countConfiguredLifecycleAccounts(), 0, "el booleano no suma cuentas");
  resetJournalWorkspace();
});

test("fase 1 · resolución del id heredado drafts por contexto", () => {
  resetJournalWorkspace();
  // 0 fuentes → Fuentes.
  assert.equal(defaultMainTab(), "sources");
  assert.equal(resolveJournalTab("drafts"), "sources");
  // Fuentes cargadas pero ninguna seleccionada → Fuentes.
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  assert.equal(journalState.sources.length, 1);
  assert.equal(resolveJournalTab("drafts"), "sources");
  // Fuente seleccionada, sin borradores → Configuración.
  journalState.selectedSourceIds = [journalState.sources[0].sourceId];
  assert.equal(resolveJournalTab("drafts"), "config");
  // Con borradores → Revisar y aprobar.
  journalState.drafts = [{ draftId: "borrador-1" }];
  assert.equal(resolveJournalTab("drafts"), "review");
  resetJournalWorkspace();
});

test("fase 1 · los ids conocidos pasan tal cual y uno desconocido se resuelve por contexto", () => {
  resetJournalWorkspace();
  for (const id of ["sources", "review", "config", "rules", "adjustments", "close", "audit-global", "audit-partial", "catalog"]) {
    assert.equal(resolveJournalTab(id), id, `id ${id} debe pasar tal cual`);
  }
  assert.equal(resolveJournalTab("otra-cosa"), "sources", "con 0 fuentes, un id desconocido cae en Fuentes");
  assert.equal(resolveJournalTab(""), "sources");
  resetJournalWorkspace();
});

test("fase 1 · la fila de pestañas: 3 principales en orden y luego las 6 secundarias", () => {
  const html = referenceState();
  assert.deepEqual(navLabels(html), [
    "1 · Fuentes",
    "2 · Revisar y aprobar",
    "3 · Configuración",
    "Reglas",
    "Notas de crédito",
    "Cierre del mes",
    "Auditoría global",
    "Auditoría parcial",
    "Catálogo",
  ]);
  // En el estado de referencia la activa es Fuentes (resolución de drafts).
  assert.match(html, /<button type="button" class="is-active" data-journal-tab="sources" aria-current="page">1 · Fuentes<\/button>/);
  resetJournalWorkspace();
});

test("fase 2 · el contenido se reparte por pestaña: fuentes en Fuentes, borradores en Revisar y aprobar, motor en Configuración", () => {
  // Fase 2 · este test sustituye al de Fase 1 («las tres principales
  // muestran el mismo contenido»): el reparto del plan mueve las fuentes
  // y el modo a Fuentes; los borradores quedan en Revisar y aprobar.
  // Fase 3 · el motor (19 cuentas en 4 acordeones) vive solo en
  // Configuración. Fase 5 · el generador de reglas ya no va en Revisar
  // y aprobar: vive solo en la pestaña Reglas.
  const html = referenceState();
  assert.match(html, /Selecciona las fuentes de esta revisión/);
  assert.match(html, /Modo de generación/);
  assert.doesNotMatch(html, /Reconocimiento y liquidación separados/);
  assert.doesNotMatch(html, /Aún no hay borradores/);
  assert.doesNotMatch(html, /Genera reglas cuando tú lo pides/);
  assert.equal(countOccurrences(html, "Sin configurar"), 0, "en Fuentes no hay desplegables de cuentas");
  assert.match(html, /Trabajo guardado en tu cuenta/);
  journalState.activeTab = "review";
  const reviewHtml = renderJournalWorkspace();
  assert.equal(countOccurrences(reviewHtml, "Sin configurar"), 0, "en Revisar y aprobar ya no hay desplegables de cuentas (Fase 3)");
  assert.doesNotMatch(reviewHtml, /Reconocimiento y liquidación separados/);
  assert.doesNotMatch(reviewHtml, /No se asignan cuentas por inferencia/);
  assert.match(reviewHtml, /Aún no hay borradores/);
  assert.doesNotMatch(reviewHtml, /Genera reglas cuando tú lo pides/, "Fase 5: el generador vive solo en Reglas, no al final de Revisar y aprobar");
  assert.doesNotMatch(reviewHtml, /Selecciona las fuentes de esta revisión/);
  journalState.activeTab = "config";
  const configHtml = renderJournalWorkspace();
  assert.equal(countOccurrences(configHtml, "Sin configurar"), 19, "los 19 desplegables viven en Configuración");
  assert.match(configHtml, /Reconocimiento y liquidación separados/);
  assert.match(configHtml, /No se asignan cuentas por inferencia/);
  resetJournalWorkspace();
});

test("fase 1 · la guía dice «Seleccionar al menos una fuente en Fuentes.»", () => {
  // El pendiente aparece con fuentes cargadas pero ninguna seleccionada
  // (con 0 fuentes el pendiente es añadir una fuente).
  resetJournalWorkspace();
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
  const html = renderJournalWorkspace({ analysis: ANALYSIS_A });
  assert.match(html, /Seleccionar al menos una fuente en Fuentes\./);
  assert.doesNotMatch(html, /en Contexto y pólizas/);
  resetJournalWorkspace();
});

test("fase 1 · los estados vacíos de las auditorías enlazan a Fuentes", () => {
  resetJournalWorkspace();
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
  journalState.activeTab = "audit-global";
  const globalHtml = renderJournalWorkspace();
  assert.match(globalHtml, /data-journal-tab="sources">Ir a Fuentes /);
  journalState.activeTab = "audit-partial";
  const partialHtml = renderJournalWorkspace();
  assert.match(partialHtml, /data-journal-tab="sources">Ir a Fuentes /);
  resetJournalWorkspace();
});

test("fase 1 · CSS: la barra resumen es sticky bajo el topbar (59px escritorio, 86px a ≤1000px, 98px a ≤760px, z-index 50)", () => {
  assert.match(JOURNAL_CSS, /\.journal-summary-bar \{ position: sticky; top: 59px; z-index: 50;/);
  // Fase 6: el topbar es de dos filas a ≤1000px (~80px) y a ≤760px
  // (~90px); el 45px original dejaba la barra tapada por el topbar
  // pegajoso en el teléfono (ver fase6-pulido.md § 1a).
  const tablet = JOURNAL_CSS.match(/@media \(max-width: 1000px\) \{[\s\S]*?\.journal-summary-bar \{ top: 86px; \}[\s\S]*?\}/);
  assert.ok(tablet, "a ≤1000px la barra baja a top: 86px (topbar de dos filas)");
  const mobile = JOURNAL_CSS.match(/@media \(max-width: 760px\) \{[\s\S]*?\.journal-summary-bar \{ top: 98px; \}[\s\S]*?\}/);
  assert.ok(mobile, "a ≤760px la barra baja a top: 98px (topbar de dos filas + padding)");
});
