import test from "node:test";
import assert from "node:assert/strict";
import {
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";

// Fase 2 · Primera pestaña (Fuentes: solo la evidencia de esta revisión):
// el bloque de selección de fuentes, sus dos salidas (Analizador CFDI y
// Conciliación) y el modo de generación viven solo en Fuentes; fuera de
// ella no aparece ningún control de fuentes. El contador de la barra y
// el de la pestaña nunca difieren.
// Referencia: docs/polizas-reorden/fase2-fuentes.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const INVOICE_A = { uuid: "uuid-a", serieFolio: "A-1", fecha: "2025-03-10", total: 1250, moneda: "MXN" };
const ANALYSIS_A = { facturas: [INVOICE_A] };

const countOccurrences = (html, needle) => html.split(needle).length - 1;
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function summaryBarText(html) {
  const match = html.match(/<section class="journal-summary-bar"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(match, "la barra resumen debe existir");
  return textOf(match[1]);
}

function referenceProfile() {
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
}

function renderTab(tab, analysis = null) {
  journalState.activeTab = tab;
  return renderJournalWorkspace(analysis ? { analysis } : {});
}

function loadOneSource() {
  resetJournalWorkspace();
  referenceProfile();
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  return journalState.sources[0].sourceId;
}

test("fase 2 · puerta de salida: con 0 fuentes, la pestaña muestra el mismo mensaje y las mismas dos salidas que hoy", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("sources");
  assert.match(html, /No hay fuentes seleccionables en esta sesión\./);
  assert.match(html, /Analiza CFDI localmente o carga y compara un extracto en Conciliación bancaria\. El catálogo y las reglas pueden revisarse sin fuentes\./);
  assert.match(html, /Abrir Analizador CFDI/);
  assert.match(html, /Abrir Conciliación/);
  assert.match(html, /0 seleccionada\(s\) · 0 disponible\(s\)/);
  assert.match(summaryBarText(html), /^Fuentes 0 · Cuentas 0\/19 · Borradores 0 · Reglas 0/);
  resetJournalWorkspace();
});

test("fase 2 · con fuentes cargadas, el conteo coincide en barra y pestaña, y seleccionar actualiza al instante", () => {
  const sourceId = loadOneSource();
  let html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /0 seleccionada\(s\) · 1 disponible\(s\)/);
  assert.match(summaryBarText(html), /^Fuentes 0 ·/);
  // Seleccionar: la pestaña y la barra suben a 1 al mismo render.
  journalState.selectedSourceIds = [sourceId];
  html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /1 seleccionada\(s\) · 1 disponible\(s\)/);
  assert.match(summaryBarText(html), /^Fuentes 1 ·/);
  // Deseleccionar: ambas vuelven a 0.
  journalState.selectedSourceIds = [];
  html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /0 seleccionada\(s\) · 1 disponible\(s\)/);
  assert.match(summaryBarText(html), /^Fuentes 0 ·/);
  resetJournalWorkspace();
});

test("fase 2 · fuera de Fuentes no aparece ningún control de fuentes", () => {
  loadOneSource();
  for (const tab of ["review", "config"]) {
    const html = renderTab(tab, ANALYSIS_A);
    assert.doesNotMatch(html, /Selecciona las fuentes de esta revisión/);
    assert.doesNotMatch(html, /data-journal-source=/);
    assert.doesNotMatch(html, /data-journal-clear-selection/);
    assert.doesNotMatch(html, /journal-source-stage/);
    assert.doesNotMatch(html, /Modo de generación/);
    assert.doesNotMatch(html, /data-journal-generation-mode/);
  }
  // Con 0 fuentes tampoco aparecen las dos salidas fuera de Fuentes.
  resetJournalWorkspace();
  referenceProfile();
  for (const tab of ["review", "config"]) {
    const html = renderTab(tab);
    assert.doesNotMatch(html, /Abrir Analizador CFDI/);
    assert.doesNotMatch(html, /Abrir Conciliación/);
  }
  resetJournalWorkspace();
});

test("fase 2 · el modo de generación vive en Fuentes y refleja el estado", () => {
  loadOneSource();
  let html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /Modo de generación/);
  assert.match(html, /<option value="lifecycle" selected>Ciclo CFDI · PUE, PPD y complementos<\/option>/);
  assert.match(html, /<option value="manual" >Plantillas manuales de revisión<\/option>/);
  journalState.generationMode = "manual";
  html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /<option value="manual" selected>Plantillas manuales de revisión<\/option>/);
  // El modo se conserva al cambiar de pestaña y volver.
  renderTab("review", ANALYSIS_A);
  html = renderTab("sources", ANALYSIS_A);
  assert.match(html, /<option value="manual" selected>Plantillas manuales de revisión<\/option>/);
  resetJournalWorkspace();
});

test("fase 2 · la promesa sobre las fuentes seleccionadas sigue intacta en Fuentes", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("sources");
  assert.match(html, /Una fuente seleccionada no se modifica ni se envía al asistente\./);
  resetJournalWorkspace();
});

test("fase 2 · los avisos (error y nota) se ven también en Fuentes", () => {
  // Antes vivían solo en renderDraftsTab; la confirmación de «Limpiar
  // selección» se produce en Fuentes y debe verse ahí.
  resetJournalWorkspace();
  referenceProfile();
  journalState.notice = "Selección vaciada localmente; las fuentes originales no se eliminaron.";
  let html = renderTab("sources");
  assert.match(html, /Selección vaciada localmente; las fuentes originales no se eliminaron\./);
  journalState.notice = "";
  journalState.error = "Selecciona facturas o complementos CFDI; los movimientos bancarios no generan otro evento en este modo.";
  html = renderTab("sources");
  assert.match(html, /Selecciona facturas o complementos CFDI/);
  resetJournalWorkspace();
});

test("fase 2 · los 19 campos siguen pintándose una sola vez en Configuración", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("config");
  assert.equal(countOccurrences(html, "data-journal-lifecycle-account="), 19);
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
  resetJournalWorkspace();
});
