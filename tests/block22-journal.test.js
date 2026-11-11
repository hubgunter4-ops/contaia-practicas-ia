import test from "node:test";
import assert from "node:assert/strict";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { buildJournalSources } from "../src/journal/sources.js";
import { DEFAULT_JOURNAL_RULES, generateJournalDraft } from "../src/journal/rules.js";
import { validateJournalDraft } from "../src/journal/validation.js";
import {
  acceptCfdiHandoff,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";
import { mountIsland } from "../src/journal/island.js";

const INVOICE_A = { uuid: "uuid-a", serieFolio: "A-1", fecha: "2025-03-10", total: 1250, moneda: "MXN" };
const INVOICE_B = { uuid: "uuid-b", serieFolio: "B-2", fecha: "2025-03-11", total: 2000, moneda: "MXN" };
const ANALYSIS_A = { facturas: [INVOICE_A] };
const ANALYSIS_B = { facturas: [INVOICE_B] };
const SALE_RULE = DEFAULT_JOURNAL_RULES.find((item) => item.ruleId === "invoice-sale-example");

function manualDraft(source) {
  return generateJournalDraft({
    rule: SALE_RULE,
    selectedSources: [source],
    companyLocalId: journalState.companyLocalId,
    companySide: "issuer",
    period: "2025-03",
    manualTemplate: true,
  });
}

function stubHost() {
  const listeners = new Map();
  const host = {
    innerHTML: "",
    replaceChildren() { host.innerHTML = ""; },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) { listeners.get(type)?.delete(handler); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  return host;
}

test("la plantilla manual con CFDI sigue bloqueada si no cuadra", () => {
  const sources = buildJournalSources({
    analysis: { pagos: [{ uuid: "pago-1", fechaPago: "2025-03-11", impPagado: 1000, moneda: "MXN" }] },
    bankRows: [{ rowNumber: 2, dateIso: "2025-03-11", signedAmountCents: 99000, currency: "MXN", status: "ready", reference: "P-1" }],
  });
  const rule = DEFAULT_JOURNAL_RULES.find((item) => item.ruleId === "payment-collection-example");
  const draft = generateJournalDraft({
    rule,
    selectedSources: sources,
    companyLocalId: "company-local",
    companySide: "issuer",
    cashDirection: "incoming",
    period: "2025-03",
    manualTemplate: true,
  });
  assert.ok(!draft.errors.some((error) => /modo Ciclo CFDI/.test(error)));
  const validation = validateJournalDraft({ ...draft, warningsAcknowledged: true }, createJournalCatalog("company-local"));
  assert.ok(validation.errors.some((error) => /no cuadra/.test(error)));
  assert.equal(validation.canApprove, false);
});

test("los borradores sin aprobar sobreviven al cambio de fuentes como sustituidos y los aprobados se conservan", () => {
  resetJournalWorkspace();
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  const [sourceA] = journalState.sources;
  const draft = manualDraft(sourceA);
  const approved = manualDraft(sourceA);
  approved.status = "approved";
  journalState.drafts = [draft, approved];
  renderJournalWorkspace({ analysis: ANALYSIS_B });
  assert.equal(journalState.drafts.length, 2);
  assert.equal(journalState.drafts[0].status, "superseded");
  assert.equal(journalState.drafts[1].status, "approved");
  assert.match(journalState.notice, /sustituido/);
  assert.match(journalState.notice, /aprobados/);
  const html = renderJournalWorkspace({ analysis: ANALYSIS_B });
  assert.match(html, /Sustituida/);
});

test("un nuevo handoff CFDI marca los borradores sin aprobar como sustituidos", () => {
  resetJournalWorkspace();
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  const [sourceA] = journalState.sources;
  const draft = manualDraft(sourceA);
  journalState.drafts = [draft];
  const accepted = acceptCfdiHandoff({ analysis: ANALYSIS_B, target: "journal", sourceIds: ["cfdi-invoice:uuid-b"] });
  assert.equal(accepted, true);
  assert.equal(journalState.drafts.length, 1);
  assert.equal(journalState.drafts[0].status, "superseded");
});

test("el detalle de un borrador sustituido no ofrece aprobar ni rechazar", () => {
  resetJournalWorkspace();
  renderJournalWorkspace({ analysis: ANALYSIS_A });
  const [sourceA] = journalState.sources;
  const draft = manualDraft(sourceA);
  journalState.drafts = [draft];
  journalState.activeDraftId = draft.draftId;
  renderJournalWorkspace({ analysis: ANALYSIS_B });
  assert.equal(journalState.drafts[0].status, "superseded");
  const html = renderJournalWorkspace({ analysis: ANALYSIS_B });
  assert.match(html, /Borrador sustituido al cambiar las fuentes/);
  assert.doesNotMatch(html, /data-journal-approve/);
  assert.doesNotMatch(html, /data-journal-reject/);
});

test("entrar directo con análisis vivo muestra las fuentes sin handoff", async () => {
  resetJournalWorkspace();
  const host = stubHost();
  const island = await mountIsland({ host, capabilities: { getAnalysis: () => ANALYSIS_A } });
  assert.match(host.innerHTML, /Factura A-1/);
  assert.equal(journalState.sources.length, 1);
  await island.destroy("test");
});

test("sin análisis vivo la vista vacía enlaza al Analizador CFDI", async () => {
  resetJournalWorkspace();
  const host = stubHost();
  const island = await mountIsland({ host, capabilities: { getAnalysis: () => null } });
  assert.match(host.innerHTML, /No hay fuentes seleccionables/);
  assert.match(host.innerHTML, /Abrir Analizador CFDI/);
  await island.destroy("test");
});

test("al cambiar el análisis vivo, las fuentes se sincronizan y los borradores quedan sustituidos", async () => {
  resetJournalWorkspace();
  let analysis = ANALYSIS_A;
  const host = stubHost();
  const island = await mountIsland({ host, capabilities: { getAnalysis: () => analysis } });
  const [sourceA] = journalState.sources;
  journalState.drafts = [manualDraft(sourceA)];
  analysis = ANALYSIS_B;
  island.update();
  assert.match(host.innerHTML, /Factura B-2/);
  assert.equal(journalState.sources.length, 1);
  assert.equal(journalState.drafts[0].status, "superseded");
  await island.destroy("test");
});

test("el handoff sigue funcionando cuando no hay análisis vivo", async () => {
  resetJournalWorkspace();
  const host = stubHost();
  const island = await mountIsland({ host, capabilities: { getAnalysis: () => null } });
  assert.match(host.innerHTML, /No hay fuentes seleccionables/);
  const accepted = acceptCfdiHandoff({ analysis: ANALYSIS_A, target: "journal", sourceIds: ["cfdi-invoice:uuid-a"] });
  assert.equal(accepted, true);
  island.update();
  assert.match(host.innerHTML, /Factura A-1/);
  await island.destroy("test");
});
