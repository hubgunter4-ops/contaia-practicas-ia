// ContaIA · Bloque 54: textos coherentes con la persistencia del Bloque 53.
// Cubre: las cinco herramientas ya no afirman solo-sesión donde el Bloque 53
// guarda en la cuenta (fichas, catálogo, carteles de privacidad, avisos y
// tarjetas); el Monitor ya guarda en la cuenta desde la Fase 5d (su texto
// cambió con ella); y lo que sigue siendo solo-sesión por diseño
// conserva su texto: reglas confirmadas de Pólizas (viven en sessionStorage
// con la clave del companyLocalId, no en tool_states), decisiones de
// Conciliación (decisions.js: solo sessionStorage), papel sin confirmar,
// extracto mayor de ~900 KB, demo ficticia y modo Práctica.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toolById } from "../src/tools/catalog.js";
import { renderJournalWorkspace, resetJournalWorkspace } from "../src/journal/workspace.js";
import { ledgerState, renderLedgerWorkspace, resetLedgerWorkspace } from "../src/ledger/workspace.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const journalSrc = readFileSync(new URL("../src/journal/workspace.js", import.meta.url), "utf8");
const ledgerSrc = readFileSync(new URL("../src/ledger/workspace.js", import.meta.url), "utf8");
const ledgerCore = readFileSync(new URL("../src/ledger/ledger.js", import.meta.url), "utf8");
const reconSrc = readFileSync(new URL("../src/reconciliation/workspace.js", import.meta.url), "utf8");
const decisionsSrc = readFileSync(new URL("../src/reconciliation/decisions.js", import.meta.url), "utf8");
const workpapersSrc = readFileSync(new URL("../src/workpapers/workspace.js", import.meta.url), "utf8");
const diotSrc = readFileSync(new URL("../src/diot/workspace.js", import.meta.url), "utf8");

test("Bloque 54: Libro diario dice en tu cuenta en ficha, botón, aviso y tarjeta", () => {
  assert.match(main, /guarda el borrador en tu cuenta/);
  assert.match(main, /el borrador se guarda en tu cuenta\. No contabiliza ni exporta asientos/);
  assert.doesNotMatch(main, /el borrador solo vive en esta sesión|ni guarda fuera del navegador/);
  assert.match(ledgerSrc, /Guardar borrador en tu cuenta/);
  // Fase 5a: ya hay exportación, pero solo de asientos contabilizados.
  assert.match(ledgerSrc, /El borrador se guarda en tu cuenta y se conserva al volver a entrar\. La exportación solo incluye asientos contabilizados/);
  assert.match(ledgerSrc, /Contabilizar/);
  assert.match(ledgerSrc, /BORRADORES GUARDADOS · EN TU CUENTA/);
  assert.match(ledgerSrc, /Asientos guardados en tu cuenta/);
  assert.match(ledgerSrc, /Guardado en tu cuenta/);
  assert.doesNotMatch(ledgerSrc, /SOLO SESIÓN|Guardar borrador en sesión|Guardado en sesión/);
  assert.match(ledgerCore, /guardado en tu cuenta\. No se contabilizó/);

  resetLedgerWorkspace();
  ledgerState.savedEntries = [{
    folio: "LD-0001", date: "2026-11-01", concept: "Prueba", origin: "manual",
    lines: [{}, {}], totals: { debit: "116000", credit: "116000" },
  }];
  const html = renderLedgerWorkspace({ hasSavedAnalysis: false });
  assert.match(html, /Asientos guardados en tu cuenta/);
  assert.match(html, /Guardado en tu cuenta/);
  assert.match(html, /data-ledger-post/);
  assert.doesNotMatch(html, /SOLO SESIÓN|Asientos guardados en esta sesión|Guardado en sesión/);
  resetLedgerWorkspace();
});

test("Bloque 54: Pólizas dice que se guarda en tu cuenta y no promete guardar las reglas", () => {
  assert.match(main, /Pólizas, Conciliación, Libro diario, DIOT y Papeles son revisión local y se guardan en tu cuenta con sesión/);
  assert.doesNotMatch(main, /no exporta pólizas ni guarda/);
  const accounting = toolById("accounting");
  assert.match(accounting.detail, /generar borradores del ciclo CFDI o con plantillas manuales y guardarlos en tu cuenta/);
  assert.match(accounting.detail, /auditar el ciclo CFDI y generar reglas/);
  assert.doesNotMatch(accounting.detail, /auditar el ciclo CFDI en esta sesión/);
  // Punto 3: las reglas confirmadas viven por perfil fiscal en la nube
  // (fila "journal" de tool_states); sessionStorage queda como respaldo
  // para el trabajo sin perfil. La ficha lo dice así: "para ese perfil".
  assert.match(accounting.detail, /se reutiliza como sugerencia en CFDI del mismo patrón para ese perfil/);

  resetJournalWorkspace();
  const html = renderJournalWorkspace({ analysis: { facturas: [{ uuid: "uuid-1", serieFolio: "A-100", fecha: "2025-03-10", total: 1250, moneda: "MXN" }] } });
  assert.match(html, /Trabajo guardado en tu cuenta/);
  assert.match(html, /no se envían a Nora al abrirla/);
  assert.doesNotMatch(html, /Trabajo local de esta sesión|no se guardan ni se envían al abrir Nora/);
  assert.match(journalSrc, /La decisión se guarda en tu cuenta\. Si el saldo no es determinable/);
  assert.match(journalSrc, /Aplicación de nota de crédito guardada en tu cuenta/);
  assert.match(journalSrc, /Decisión de auditoría guardada en tu cuenta/);
  assert.match(journalSrc, /Borrador marcado como rechazado\."/);
  assert.doesNotMatch(journalSrc, /guardada solo en memoria|queda solo en memoria/);
  // El aviso del generador cubre los dos casos: con perfil fiscal, para ese
  // perfil; sin perfil, solo en esta sesión (ternario en el aviso).
  assert.match(journalSrc, /todo queda solo en esta sesión/);
  assert.match(journalSrc, /Se sugerirá en CFDI futuros del mismo patrón \$\{journalState\.profileId \? "para este perfil fiscal" : "dentro de la sesión"\}\./);
  resetJournalWorkspace();
});

test("Bloque 54: Conciliación distingue extracto en cuenta de decisiones en pestaña", () => {
  assert.match(main, /el extracto se guarda en tu cuenta; las decisiones, solo en esta pestaña\. No solicita credenciales bancarias/);
  assert.doesNotMatch(main, /las decisiones se guardan solo en esta pestaña/);
  const reconciliation = toolById("reconciliation");
  assert.match(reconciliation.description, /contra facturas o pagos CFDI ya analizados/);
  assert.match(reconciliation.detail, /guardar lo cargado en tu cuenta/);
  assert.match(reconciliation.needs, /CFDI ya analizados/);
  assert.doesNotMatch(reconciliation.description, /CFDI de esta sesión/);
  assert.match(reconSrc, /Lo cargado se guarda en tu cuenta/);
  assert.match(reconSrc, /Con sesión iniciada, lo cargado se guarda en tu cuenta; sin sesión, solo vive en esta pestaña/);
  assert.doesNotMatch(reconSrc, /ni guarda o confirma conciliaciones|No se sube el extracto, no se guarda en la cuenta/);
  // Las decisiones (confirmar/rechazar por fila) siguen siendo solo
  // sessionStorage por diseño: su aviso no se toca.
  assert.match(decisionsSrc, /La persistencia es\n\/\/ solo sessionStorage/);
  assert.match(reconSrc, /La decisión queda guardada solo en esta pestaña/);
});

test("Bloque 54: DIOT dice en tu cuenta y Papeles confirma en tu cuenta", () => {
  const diot = toolById("diot");
  assert.match(diot.detail, /descargar el archivo oficial/);
  assert.match(diotSrc, /Preparación guardada en tu cuenta/);
  assert.match(diotSrc, /La revisión se guarda en tu cuenta; los XML no se suben y nada se envía al SAT/);
  assert.doesNotMatch(diotSrc, /Preparación local de esta sesión|permanecen en este navegador/);

  assert.match(workpapersSrc, /Confirmado y guardado en tu cuenta, sin advertencias abiertas/);
  assert.doesNotMatch(workpapersSrc, /Confirmado en esta sesión|Quitar papel de la sesión|SOLO SESIÓN/);
  // El papel sin confirmar sigue viviendo solo en la sesión: ese aviso no se toca.
  assert.match(workpapersSrc, /La confirmación solo vive en esta sesión; al cerrar el navegador el papel se pierde/);
  assert.match(workpapersSrc, /Papel en tu cuenta con sesión \(solo en esta pestaña sin sesión\)/);
  // La demo ficticia sigue siendo solo-sesión por diseño (modo Práctica).
  assert.match(workpapersSrc, /DEMO INTERACTIVA/);
  assert.match(main, /la demo ficticia sigue disponible como modo «Práctica»/);
});

test("Bloque 54: el Monitor ya guarda fuera de la sesión (Fase 5d)", () => {
  assert.match(main, /Es revisión local: no valida ante el SAT, no presenta declaraciones y no contabiliza\. Con sesión iniciada, las alertas se guardan en tu cuenta y se restauran al volver/);
  const monitor = toolById("monitor");
  assert.match(monitor.detail, /Con sesión iniciada, las alertas se guardan en tu cuenta y se restauran al volver/);
  assert.match(monitor.detail, /Falta: validar ante el SAT/);
  assert.doesNotMatch(monitor.detail, /Falta: guardar fuera de la sesión/);
  assert.doesNotMatch(monitor.notDoes, /no guarda fuera de la sesión/);
});
