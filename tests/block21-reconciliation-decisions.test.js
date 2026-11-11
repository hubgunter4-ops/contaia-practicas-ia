import test from "node:test";
import assert from "node:assert/strict";
import { buildBankSourceSnapshot } from "../src/app/source-capabilities.js";
import { buildReconciliationRows, normalizeBankRows } from "../src/reconciliation/matching.js";
import {
  buildDecisionsCsv, clearDecision, comparisonFingerprint, confirmedBankSourceIds, decisionRowKey,
  decisionStatusLabel, getDecision, isDecidableRow, loadStoredDecisions, saveStoredDecisions,
  setDecision, summarizeDecisions,
} from "../src/reconciliation/decisions.js";
import {
  getConfirmedHandoffSourceIds, reconciliationState, renderReconciliationWorkspace,
  resetReconciliationWorkspace,
} from "../src/reconciliation/workspace.js";

const headers = ["Fecha", "Importe", "Referencia", "Moneda", "Descripción"];
const mapping = { date: 0, amount: 1, reference: 2, currency: 3, description: 4, direction: -1 };
const invoice = (overrides = {}) => ({ uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", tipo: "I", serieFolio: "A-100", fecha: "2025-03-10T12:00:00", total: 1250, moneda: "MXN", ...overrides });
const analysis = { facturas: [invoice()], pagos: [] };
const settings = { dateFormat: "dmy", decimalMark: ",", amountConvention: "signed" };

function buildRows() {
  const movements = normalizeBankRows([
    ["10/03/2025", "1.250,00", "A-100", "MXN", "Pago cliente"],
    ["11/03/2025", "500,00", "", "MXN", "Otro movimiento"],
  ], headers, mapping, settings);
  const results = buildReconciliationRows(movements, analysis, { sourceType: "invoices", dateToleranceDays: 3 });
  assert.equal(results[0].result, "suggested");
  assert.equal(results[1].result, "unmatched");
  return { movements, results };
}

function fakeStorage() {
  const store = {};
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
  };
}

test("Bloque 21: confirmar, rechazar con motivo y quitar la decisión cambian el estado", () => {
  let decisions = {};
  decisions = setDecision(decisions, "2", "confirmed");
  assert.deepEqual(getDecision(decisions, "2"), { status: "confirmed", reason: "" });
  decisions = setDecision(decisions, "2", "rejected", "  Parcialidad, solo $800  ");
  assert.deepEqual(getDecision(decisions, "2"), { status: "rejected", reason: "Parcialidad, solo $800" });
  decisions = clearDecision(decisions, "2");
  assert.equal(getDecision(decisions, "2"), null);
  assert.equal(decisionStatusLabel("confirmed"), "Confirmado");
  assert.equal(decisionStatusLabel("rejected"), "Rechazado");
  assert.equal(decisionStatusLabel(""), "Pendiente");
  assert.throws(() => setDecision({}, "2", "maybe"), /no válido/);
  const long = setDecision({}, "2", "rejected", "x".repeat(500));
  assert.equal(getDecision(long, "2").reason.length, 200);
});

test("Bloque 21: el resumen cuenta confirmados, rechazados y pendientes solo sobre filas decidibles", () => {
  const { results } = buildRows();
  assert.equal(isDecidableRow(results[0]), true);
  assert.equal(isDecidableRow(results[1]), false);
  let summary = summarizeDecisions(results, {});
  assert.deepEqual(summary, { total: 2, decidable: 1, confirmed: 0, rejected: 0, pending: 1 });
  summary = summarizeDecisions(results, setDecision({}, decisionRowKey(results[0]), "confirmed"));
  assert.deepEqual(summary, { total: 2, decidable: 1, confirmed: 1, rejected: 0, pending: 0 });
  summary = summarizeDecisions(results, setDecision({}, decisionRowKey(results[0]), "rejected", "No es este CFDI"));
  assert.deepEqual(summary, { total: 2, decidable: 1, confirmed: 0, rejected: 1, pending: 0 });
});

test("Bloque 21: el CSV exporta solo datos reales de la sesión, con candidato y motivo", () => {
  const { results } = buildRows();
  const decisions = setDecision({}, decisionRowKey(results[0]), "confirmed", 'Revisado con "el cliente", ok');
  const csv = buildDecisionsCsv(results, decisions, { generatedAt: "2026-11-10T00:00:00.000Z" });
  const lines = csv.split("\n");
  assert.match(lines[0], /Conciliación bancaria · decisiones de revisión/);
  assert.match(lines[4], /^fila,fecha,importe,moneda,referencia,descripcion,resultado_sugerencia,estado_revision,candidato_cfdi,motivo$/);
  assert.match(lines[5], /2025-03-10,1250\.00,MXN,A-100,Pago cliente,suggested,Confirmado,Factura · A-100,"Revisado con ""el cliente"", ok"/);
  assert.match(lines[6], /2025-03-11,500\.00,MXN,,Otro movimiento,unmatched,Pendiente,,/);
  assert.equal(lines.filter((line) => line && !line.startsWith("#") && !line.startsWith("fila,")).length, 2);
});

test("Bloque 21: el handoff a Pólizas incluye solo los confirmados, con los mismos ids del snapshot", () => {
  const { movements, results } = buildRows();
  assert.deepEqual(confirmedBankSourceIds(movements, {}), []);
  const decisions = setDecision({}, decisionRowKey(results[0]), "confirmed");
  const ids = confirmedBankSourceIds(movements, decisions);
  assert.equal(ids.length, 1);
  const snapshot = buildBankSourceSnapshot(movements, "journal", { sourceIds: ids });
  assert.equal(snapshot.counts.movements, 1);
  assert.equal(snapshot.bankRows[0].rowNumber, 2);
  assert.equal(snapshot.bankRows[0].reference, "A-100");
  assert.deepEqual(snapshot.sourceIds, ids);
  // Un rechazado no viaja.
  const rejected = setDecision({}, decisionRowKey(results[0]), "rejected", "No casa");
  assert.deepEqual(confirmedBankSourceIds(movements, rejected), []);
});

test("Bloque 21: la persistencia en sesión solo restaura la comparación exacta", () => {
  const storage = fakeStorage();
  const fingerprint = comparisonFingerprint({ fileName: "extracto.csv", fileSize: 123, rawRowsLength: 3, headerRow: 0, mapping, settings });
  const other = comparisonFingerprint({ fileName: "extracto.csv", fileSize: 123, rawRowsLength: 3, headerRow: 0, mapping: { ...mapping, date: 1 }, settings });
  assert.notEqual(fingerprint, other);
  const decisions = setDecision({}, "2", "confirmed");
  assert.equal(saveStoredDecisions(storage, fingerprint, decisions), true);
  assert.deepEqual(loadStoredDecisions(storage, fingerprint), decisions);
  assert.deepEqual(loadStoredDecisions(storage, other), {});
  storage.setItem("contaia.reconciliation.decisions.v1", "{no-json");
  assert.deepEqual(loadStoredDecisions(storage, fingerprint), {});
  storage.setItem("contaia.reconciliation.decisions.v1", JSON.stringify({ fingerprint, decisions: { 2: { status: "maybe", reason: "" } } }));
  assert.deepEqual(loadStoredDecisions(storage, fingerprint), {});
});

test("Bloque 21: la vista muestra botones de decisión, contadores y exportación", () => {
  const { movements, results } = buildRows();
  try {
    reconciliationState.movements = movements;
    reconciliationState.results = results;
    reconciliationState.analyzed = true;
    reconciliationState.decisions = {};
    reconciliationState.decisionFingerprint = "test";
    let html = renderReconciliationWorkspace({ analysis });
    assert.match(html, /data-recon-decide="confirmed"/);
    assert.match(html, /data-recon-decide="rejected"/);
    assert.match(html, /Descargar decisiones \(CSV\)/);
    assert.match(html, /Usar movimientos confirmados en Pólizas \(0\)/);
    assert.match(html, /Confirmados<\/span><b>0<\/b>/);
    assert.match(html, /Pendientes de decidir<\/span><b>1<\/b>/);
    assert.match(html, /<th scope="col">Decisión<\/th>/);
    assert.match(html, /Sin candidato para decidir/);
    assert.deepEqual(getConfirmedHandoffSourceIds(), []);

    reconciliationState.decisions = setDecision({}, decisionRowKey(results[0]), "confirmed");
    html = renderReconciliationWorkspace({ analysis });
    assert.match(html, /Usar movimientos confirmados en Pólizas \(1\)/);
    assert.match(html, /Confirmados<\/span><b>1<\/b>/);
    assert.match(html, /Pendientes de decidir<\/span><b>0<\/b>/);
    assert.match(html, /recon-decision-badge--confirmed">Confirmado</);
    assert.match(html, /data-recon-reason/);
    assert.match(html, /Quitar decisión/);
    assert.equal(getConfirmedHandoffSourceIds().length, 1);
  } finally {
    resetReconciliationWorkspace();
  }
});
