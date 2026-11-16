// ContaIA · Bloque 37: persistencia solo en la sesión.
// Cubre: guardar/restaurar el análisis CFDI (sin XML crudo ni nombres
// de archivo, con tope de tamaño y ámbito por usuario), limpieza al
// cerrar sesión o cambiar de usuario, reglas de re-emisión del lease
// (un solo uso, acción explícita, caducidad por época), persistencia de
// Pólizas, DIOT, Libro diario, Conciliación y borrador del Asistente, y
// restauración de la comparación de Conciliación.
import test from "node:test";
import assert from "node:assert/strict";
import {
  applySavedSessionState, clearSessionScope, readSessionScope, writeSessionScope,
} from "../src/app/session-scope.js";
import {
  analysisFingerprint, clearCfdiAnalysisSession, loadCfdiAnalysisSession,
  saveCfdiAnalysisSession, sanitizeCfdiAnalysisForSession,
} from "../src/cfdi/session-persistence.js";
import { clearAssistantDraft, loadAssistantDraft, saveAssistantDraft } from "../src/assistant/session-draft.js";
import { loadStoredDecisions, saveStoredDecisions } from "../src/reconciliation/decisions.js";
import {
  clearReconciliationSession, loadReconciliationSession, saveReconciliationSession,
} from "../src/reconciliation/session-persistence.js";
import { clearJournalSession, loadJournalSession, saveJournalSession } from "../src/journal/session-persistence.js";
import { clearDiotSession, loadDiotSession, saveDiotSession } from "../src/diot/session-persistence.js";
import { clearLedgerSession, loadLedgerSession, saveLedgerSession } from "../src/ledger/session-persistence.js";
import {
  CapabilityExpiredError, buildCfdiSourceSnapshot, createSourceCapabilityBroker,
} from "../src/app/source-capabilities.js";
import {
  reconciliationState, resetReconciliationWorkspace, restoreReconciliationInputs,
} from "../src/reconciliation/workspace.js";

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

const invoice = (overrides = {}) => ({
  uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  tipo: "I",
  serieFolio: "A-7",
  fecha: "2025-03-10T12:00:00",
  total: 1250,
  moneda: "MXN",
  ...overrides,
});

const analysis = (overrides = {}) => ({
  summary: { invoices: 1, payments: 0, total: 1250, currency: "MXN" },
  facturas: [invoice()],
  pagos: [],
  ...overrides,
});

test("Bloque 37: el análisis CFDI se guarda y se restaura en la misma sesión", () => {
  const storage = memoryStorage();
  const saved = saveCfdiAnalysisSession(storage, { analysis: analysis(), fileCount: 1, scope: "user-1" });
  assert.equal(saved.ok, true);
  assert.equal(typeof saved.fingerprint, "string");
  const loaded = loadCfdiAnalysisSession(storage, { scope: "user-1" });
  assert.notEqual(loaded, null);
  assert.equal(loaded.fileCount, 1);
  assert.equal(loaded.fingerprint, saved.fingerprint);
  assert.equal(loaded.analysis.facturas[0].serieFolio, "A-7");
  assert.equal(loaded.analysis.facturas[0].total, 1250);
});

test("Bloque 37: el análisis guardado nunca lleva XML crudo ni nombres de archivo", () => {
  const storage = memoryStorage();
  const dirty = analysis({
    fileName: "ejemplo-ficticio.xml",
    facturas: [invoice({ fileName: "ejemplo-ficticio.xml", rawXml: "<cfdi:Comprobante Version=\"4.0\">", xml: "<cfdi:Comprobante/>" })],
  });
  const saved = saveCfdiAnalysisSession(storage, { analysis: dirty, fileCount: 1, scope: "anonymous" });
  assert.equal(saved.ok, true);
  const raw = storage.getItem("contaia.cfdi.analysis.v1");
  assert.equal(raw.includes("ejemplo-ficticio.xml"), false);
  assert.equal(raw.includes("rawXml"), false);
  assert.equal(raw.includes("<cfdi:Comprobante"), false);
  const loaded = loadCfdiAnalysisSession(storage, { scope: "anonymous" });
  assert.equal(loaded.analysis.fileName, undefined);
  assert.equal(loaded.analysis.facturas[0].rawXml, undefined);
  assert.equal(loaded.analysis.facturas[0].xml, undefined);
});

test("Bloque 37: el análisis no se restaura con otro ámbito ni con otra época", () => {
  const storage = memoryStorage();
  saveCfdiAnalysisSession(storage, { analysis: analysis(), fileCount: 1, scope: "user-1", sessionEpoch: 3 });
  assert.equal(loadCfdiAnalysisSession(storage, { scope: "user-2" }), null);
  assert.equal(loadCfdiAnalysisSession(storage, { scope: "user-1", sessionEpoch: 4 }), null);
  assert.notEqual(loadCfdiAnalysisSession(storage, { scope: "user-1", sessionEpoch: 3 }), null);
});

test("Bloque 37: un análisis mayor de ~2 MB queda solo en memoria, sin fallo silencioso", () => {
  const storage = memoryStorage();
  const big = analysis({ conceptos: "x".repeat(2_100_000) });
  const saved = saveCfdiAnalysisSession(storage, { analysis: big, fileCount: 1, scope: "anonymous" });
  assert.equal(saved.ok, false);
  assert.equal(saved.reason, "too_large");
  assert.equal(storage.getItem("contaia.cfdi.analysis.v1"), null);
  assert.equal(loadCfdiAnalysisSession(storage, { scope: "anonymous" }), null);
});

test("Bloque 37: la huella cambia cuando cambia el análisis", () => {
  const first = analysisFingerprint(analysis());
  const second = analysisFingerprint(analysis({ facturas: [invoice({ total: 999 })] }));
  assert.notEqual(first, "");
  assert.notEqual(first, second);
  assert.equal(analysisFingerprint(null), "");
  assert.equal(sanitizeCfdiAnalysisForSession({ facturas: [], pagos: [] }), null);
});

test("Bloque 37: el ámbito de sesión se escribe, se lee y se limpia", () => {
  const storage = memoryStorage();
  assert.equal(readSessionScope(storage), "anonymous");
  assert.equal(writeSessionScope(storage, "user-9"), true);
  assert.equal(readSessionScope(storage), "user-9");
  assert.equal(clearSessionScope(storage), true);
  assert.equal(readSessionScope(storage), "anonymous");
  assert.equal(readSessionScope(null), "anonymous");
});

test("Bloque 37: applySavedSessionState conserva los valores por defecto en nulos", () => {
  const state = { period: "2025-03", catalog: { accounts: [] }, entry: { lines: [] } };
  assert.equal(applySavedSessionState(state, { period: "2025-04", catalog: null, entry: null, savedAt: "2026-01-01" }), true);
  assert.equal(state.period, "2025-04");
  assert.deepEqual(state.catalog, { accounts: [] });
  assert.deepEqual(state.entry, { lines: [] });
  assert.equal(applySavedSessionState(state, null), false);
  assert.equal(applySavedSessionState(null, { period: "x" }), false);
});

test("Bloque 37: limpiar al cerrar sesión borra todas las claves solo-sesión", () => {
  const storage = memoryStorage();
  writeSessionScope(storage, "user-1");
  saveCfdiAnalysisSession(storage, { analysis: analysis(), fileCount: 1, scope: "user-1" });
  saveJournalSession(storage, { drafts: [{ draftId: "d1" }], companyLocalId: "company-1" }, { scope: "user-1" });
  saveDiotSession(storage, { context: { period: "2025-03" }, selectedSourceIds: [], overrides: {} }, { scope: "user-1" });
  saveLedgerSession(storage, { entry: { lines: [] }, savedEntries: [{ folio: "LD-0001" }], nextFolio: 2 }, { scope: "user-1" });
  saveReconciliationSession(storage, {
    fileName: "extracto.csv", fileSize: 120, fileKind: "csv", delimiter: ",",
    sheetName: "", csvText: "Fecha,Importe\n10/03/2025,\"1250,00\"",
    headerRow: 0, rawRows: [["Fecha", "Importe"], ["10/03/2025", "1250,00"]],
    mapping: { date: 0, amount: 1 }, settings: { dateFormat: "dmy" },
  }, { scope: "user-1" });
  saveAssistantDraft(storage, { draft: "¿Qué IVA lleva esta factura?", returnSection: "cfdi" }, { scope: "user-1" });
  saveStoredDecisions(storage, "fp-1", { 2: { status: "confirmed", reason: "" } }, { scope: "user-1" });
  // La limpieza que hace el handler de autenticación al cambiar de usuario.
  assert.equal(clearCfdiAnalysisSession(storage), true);
  assert.equal(clearJournalSession(storage), true);
  assert.equal(clearDiotSession(storage), true);
  assert.equal(clearLedgerSession(storage), true);
  assert.equal(clearReconciliationSession(storage), true);
  assert.equal(clearAssistantDraft(storage), true);
  assert.equal(clearSessionScope(storage), true);
  assert.equal(loadCfdiAnalysisSession(storage, { scope: "user-1" }), null);
  assert.equal(loadJournalSession(storage, { scope: "user-1" }), null);
  assert.equal(loadDiotSession(storage, { scope: "user-1" }), null);
  assert.equal(loadLedgerSession(storage, { scope: "user-1" }), null);
  assert.equal(loadReconciliationSession(storage, { scope: "user-1" }), null);
  assert.equal(loadAssistantDraft(storage, { scope: "user-1" }), null);
});

test("Bloque 37: Pólizas, DIOT y Libro diario guardan y restauran su estado con ámbito", () => {
  const storage = memoryStorage();
  writeSessionScope(storage, "user-2");
  assert.equal(saveJournalSession(storage, { drafts: [{ draftId: "d1", status: "draft" }], businessRfc: "AAA010101AAA", period: "2025-03" }).ok, true);
  const journal = loadJournalSession(storage, { scope: "user-2" });
  assert.equal(journal.drafts[0].draftId, "d1");
  assert.equal(journal.businessRfc, "AAA010101AAA");
  assert.equal(loadJournalSession(storage, { scope: "user-3" }), null);

  assert.equal(saveDiotSession(storage, { context: { period: "2025-03", taxpayerType: "moral" }, selectedSourceIds: ["s1"], overrides: { s1: { globalProvider: true } } }).ok, true);
  const diot = loadDiotSession(storage, { scope: "user-2" });
  assert.equal(diot.selectedSourceIds[0], "s1");
  assert.equal(diot.overrides.s1.globalProvider, true);
  assert.equal(loadDiotSession(storage, { scope: "user-3" }), null);

  assert.equal(saveLedgerSession(storage, { entry: { concept: "Venta" }, savedEntries: [], nextFolio: 3, companySide: "issuer" }).ok, true);
  const ledger = loadLedgerSession(storage, { scope: "user-2" });
  assert.equal(ledger.entry.concept, "Venta");
  assert.equal(ledger.nextFolio, 3);
  assert.equal(loadLedgerSession(storage, { scope: "user-3" }), null);
});

test("Bloque 37: el borrador pendiente del Asistente se conserva y se descarta al enviar", () => {
  const storage = memoryStorage();
  writeSessionScope(storage, "user-4");
  const context = { schemaVersion: "cfdi-summary-v1", status: "ok", invoiceCount: 1 };
  assert.equal(saveAssistantDraft(storage, { draft: "Resume este CFDI", returnSection: "cfdi", cfdiContext: context }), true);
  const loaded = loadAssistantDraft(storage, { scope: "user-4" });
  assert.equal(loaded.draft, "Resume este CFDI");
  assert.equal(loaded.returnSection, "cfdi");
  assert.equal(loaded.cfdiContext.schemaVersion, "cfdi-summary-v1");
  assert.equal(loadAssistantDraft(storage, { scope: "user-5" }), null);
  // Un contexto con forma inválida se descarta, no se guarda corrupto.
  saveAssistantDraft(storage, { draft: "Otra pregunta", cfdiContext: { status: "ok" } });
  assert.equal(loadAssistantDraft(storage, { scope: "user-4" }).cfdiContext, null);
  // Al enviar, el borrador se borra.
  saveAssistantDraft(storage, { draft: "" });
  assert.equal(loadAssistantDraft(storage, { scope: "user-4" }), null);
  assert.equal(clearAssistantDraft(storage), true);
});

test("Bloque 37: las decisiones de conciliación quedan ligadas al usuario", () => {
  const storage = memoryStorage();
  const decisions = { 2: { status: "confirmed", reason: "Revisado" } };
  assert.equal(saveStoredDecisions(storage, "fp-9", decisions, { scope: "user-7" }), true);
  assert.deepEqual(loadStoredDecisions(storage, "fp-9", { scope: "user-7" }), decisions);
  assert.deepEqual(loadStoredDecisions(storage, "fp-9", { scope: "user-8" }), {});
  // Un registro sin ámbito (anterior al Bloque 37) no se restaura para un usuario real.
  storage.setItem("contaia.reconciliation.decisions.v1", JSON.stringify({ fingerprint: "fp-9", decisions }));
  assert.deepEqual(loadStoredDecisions(storage, "fp-9", { scope: "user-7" }), {});
  assert.deepEqual(loadStoredDecisions(storage, "fp-9", { scope: "anonymous" }), decisions);
});

test("Bloque 37: las entradas de conciliación se guardan y rechazan lo mayor de ~2 MB", () => {
  const storage = memoryStorage();
  const inputs = {
    fileName: "extracto.csv", fileSize: 120, fileKind: "csv", delimiter: ",",
    sheetName: "", csvText: "Fecha,Importe\n10/03/2025,\"1250,00\"",
    headerRow: 0, rawRows: [["Fecha", "Importe"], ["10/03/2025", "1250,00"]],
    mapping: { date: 0, amount: 1 }, settings: { dateFormat: "dmy" },
  };
  const saved = saveReconciliationSession(storage, inputs, { scope: "user-1" });
  assert.equal(saved.ok, true);
  const loaded = loadReconciliationSession(storage, { scope: "user-1" });
  assert.equal(loaded.fileName, "extracto.csv");
  assert.equal(loaded.rawRows[1][1], "1250,00");
  assert.equal(loadReconciliationSession(storage, { scope: "user-2" }), null);
  const huge = { ...inputs, rawRows: [["Fecha", "Importe"], ["10/03/2025", "x".repeat(2_100_000)]] };
  assert.equal(saveReconciliationSession(storage, huge, { scope: "user-1" }).reason, "too_large");
  assert.equal(saveReconciliationSession(storage, { ...inputs, rawRows: [] }).reason, "no_inputs");
});

test("Bloque 37: el lease es de un solo uso, exige acción explícita y caduca con la época", () => {
  const broker = createSourceCapabilityBroker({ ttlMs: 60_000 });
  broker.registerSourceProvider("cfdi", ({ target, sourceIds }) => buildCfdiSourceSnapshot(analysis(), target, { sourceIds }));
  assert.throws(() => broker.request({ owner: "cfdi", target: "ledger" }), /acción humana explícita/);
  assert.throws(() => broker.request({ owner: "cfdi", target: "ledger", explicitUserAction: true, sourceIds: ["no-existe"] }), /no pertenece/);
  const lease = broker.request({ owner: "cfdi", target: "ledger", explicitUserAction: true });
  const snapshot = broker.consume(lease.token, { target: "ledger", sessionEpoch: lease.sessionEpoch });
  assert.equal(snapshot.target, "ledger");
  assert.equal(snapshot.analysis.facturas[0].serieFolio, "A-7");
  // Un solo uso: el segundo consumo falla.
  assert.throws(() => broker.consume(lease.token, { target: "ledger", sessionEpoch: lease.sessionEpoch }), CapabilityExpiredError);
  // Destino distinto al del lease: no entrega.
  const other = broker.request({ owner: "cfdi", target: "journal", explicitUserAction: true });
  assert.throws(() => broker.consume(other.token, { target: "ledger", sessionEpoch: other.sessionEpoch }), /destino|expir/);
  broker.clear();
  // Re-emisión explícita tras caducar la época: el lease viejo no sirve,
  // uno nuevo pedido por el usuario sí.
  const stale = broker.request({ owner: "cfdi", target: "ledger", explicitUserAction: true });
  broker.advanceSessionEpoch("auth-updated");
  assert.throws(() => broker.consume(stale.token, { target: "ledger", sessionEpoch: stale.sessionEpoch }), CapabilityExpiredError);
  const fresh = broker.request({ owner: "cfdi", target: "ledger", explicitUserAction: true });
  assert.equal(broker.consume(fresh.token, { target: "ledger", sessionEpoch: fresh.sessionEpoch }).target, "ledger");
  broker.clear();
});

test("Bloque 37: la comparación se restaura y se re-ejecuta con el análisis vigente", () => {
  const inputs = {
    fileName: "extracto.csv", fileSize: 120, fileKind: "csv", delimiter: ",",
    sheetName: "", csvText: "Fecha,Importe,Referencia,Moneda,Descripción\n10/03/2025,\"1250,00\",A-7,MXN,Venta",
    headerRow: 0,
    rawRows: [
      ["Fecha", "Importe", "Referencia", "Moneda", "Descripción"],
      ["10/03/2025", "1250,00", "A-7", "MXN", "Venta"],
    ],
    mapping: { date: 0, amount: 1, reference: 2, currency: 3, description: 4, direction: "" },
    settings: { dateFormat: "dmy", decimalMark: ",", amountConvention: "signed", sourceType: "invoices", defaultCurrency: "MXN", dateToleranceDays: 3 },
  };
  try {
    assert.equal(restoreReconciliationInputs(inputs, analysis()), true);
    assert.equal(reconciliationState.analyzed, true);
    assert.equal(reconciliationState.fileName, "extracto.csv");
    assert.equal(reconciliationState.results.length, 1);
    assert.equal(reconciliationState.movements.length, 1);
  } finally {
    resetReconciliationWorkspace();
  }
});

test("Bloque 37: sin mapeo completo o sin análisis, la restauración no inventa resultados", () => {
  const base = {
    fileName: "extracto.csv", fileSize: 120, fileKind: "csv", delimiter: ",",
    sheetName: "", csvText: "",
    headerRow: 0,
    rawRows: [
      ["Fecha", "Importe", "Referencia", "Moneda", "Descripción"],
      ["10/03/2025", "1250,00", "A-7", "MXN", "Venta"],
    ],
    mapping: { date: 0, amount: 1, reference: 2, currency: 3, description: 4, direction: "" },
    settings: { dateFormat: "dmy", decimalMark: ",", amountConvention: "signed", sourceType: "invoices", defaultCurrency: "MXN", dateToleranceDays: 3 },
  };
  try {
    // Mapeo incompleto: el extracto queda cargado, sin comparación.
    assert.equal(restoreReconciliationInputs({ ...base, mapping: { ...base.mapping, date: "" } }, analysis()), true);
    assert.equal(reconciliationState.analyzed, false);
    assert.equal(reconciliationState.fileName, "extracto.csv");
    assert.match(reconciliationState.notice, /restaurado/);
    // Sin análisis vigente: tampoco se compara.
    resetReconciliationWorkspace();
    assert.equal(restoreReconciliationInputs(base, { facturas: [], pagos: [] }), true);
    assert.equal(reconciliationState.analyzed, false);
    // Entradas inválidas: no se restaura nada.
    resetReconciliationWorkspace();
    assert.equal(restoreReconciliationInputs({ ...base, rawRows: [] }, analysis()), false);
    assert.equal(reconciliationState.fileName, "");
  } finally {
    resetReconciliationWorkspace();
  }
});
