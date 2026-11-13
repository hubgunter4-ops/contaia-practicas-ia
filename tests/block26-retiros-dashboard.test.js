import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBankRows } from "../src/reconciliation/matching.js";
import {
  WITHDRAWAL_STATUSES, buildWithdrawalDecisionsCsv, buildWithdrawalRows,
  groupPaymentComplements, summarizeWithdrawalRows, withdrawalStatusLabel,
} from "../src/reconciliation/withdrawals.js";
import { decisionRowKey, setDecision, summarizeDecisions } from "../src/reconciliation/decisions.js";
import {
  getConfirmedWithdrawalHandoffSourceIds, reconciliationState, renderReconciliationWorkspace,
  resetReconciliationWorkspace,
} from "../src/reconciliation/workspace.js";
import { toolByDescriptionSlug } from "../src/tools/catalog.js";

const REP_UUID = "11111111-2222-3333-4444-555555555555";
const INVOICE_UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const pago = (overrides = {}) => ({
  uuid: REP_UUID, serieFolio: "P-1", fechaPago: "2025-03-10T10:00:00", formaPago: "Transferencia",
  formaPagoCode: "03", monedaPago: "MXN", montoPago: "1250.00", docRelacionado: INVOICE_UUID,
  impPagado: 1250, saldoInsoluto: 0, numParcialidad: "1",
  rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN", ...overrides,
});
const invoice = (overrides = {}) => ({
  uuid: INVOICE_UUID, tipo: "I", serieFolio: "A-100", fecha: "2025-03-01T12:00:00", total: 1250, moneda: "MXN", ...overrides,
});
const analysis = (pagos = [pago()], facturas = [invoice()]) => ({ facturas, pagos });
const movement = (overrides = {}) => ({
  rowNumber: 2, dateIso: "2025-03-10", amountCents: -125000, currency: "MXN",
  reference: "", description: "Retiro ventanilla", status: "ready", ...overrides,
});

test("Bloque 26: agrupa los DoctoRelacionado de un mismo REP y usa el Monto del nodo Pago", () => {
  const { complements, invalidCount } = groupPaymentComplements([
    pago(),
    pago({ docRelacionado: "cccccccc-dddd-eeee-ffff-000000000000", impPagado: 250, numParcialidad: "2" }),
  ], [invoice()]);
  assert.equal(invalidCount, 0);
  assert.equal(complements.length, 1);
  assert.equal(complements[0].montoCents, 125000);
  assert.equal(complements[0].documents.length, 2);
  assert.equal(complements[0].totalDocumentosCents, 150000);
  assert.equal(complements[0].documents[1].numParcialidad, "2");
  assert.equal(complements[0].documents[0].serieFolio, "A-100");
  assert.equal(complements[0].rfcReceptor, "BBB010101BBB");
  assert.equal(complements[0].rfcEmisor, "AAA010101AAA");
});

test("Bloque 26: sin Monto en el nodo Pago suma los ImpPagado y descarta complementos sin fecha ni moneda", () => {
  const { complements, invalidCount } = groupPaymentComplements([
    pago({ montoPago: "", impPagado: 800 }),
    pago({ uuid: "22222222-3333-4444-5555-666666666666", fechaPago: "", montoPago: "100.00" }),
  ], []);
  assert.equal(complements.length, 1);
  assert.equal(complements[0].montoCents, 80000);
  assert.equal(complements[0].montoFromDocuments, true);
  assert.equal(invalidCount, 1);
});

test("Bloque 26: retiro con importe exacto y fecha en ventana queda conciliado", () => {
  const { rows, summary } = buildWithdrawalRows([movement()], analysis(), { dateToleranceDays: 3 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.MATCHED);
  assert.equal(rows[0].complement.serieFolio, "P-1");
  assert.equal(rows[0].complement.documents[0].uuid, INVOICE_UUID);
  assert.equal(rows[0].evidence.some((item) => item.includes("Importe exacto")), true);
  assert.equal(summary.total, 1);
  assert.equal(summary.matched, 1);
  assert.equal(summary.pending, 0);
  assert.equal(summary.currencies.MXN.amountCents, 125000);
});

test("Bloque 26: la tolerancia de fecha es ±3 días por defecto en el límite", () => {
  const atThree = buildWithdrawalRows([movement({ dateIso: "2025-03-13" })], analysis(), { dateToleranceDays: 3 });
  assert.equal(atThree.rows[0].result, WITHDRAWAL_STATUSES.MATCHED);
  const atFour = buildWithdrawalRows([movement({ dateIso: "2025-03-14" })], analysis(), { dateToleranceDays: 3 });
  assert.equal(atFour.rows[0].result, WITHDRAWAL_STATUSES.OUT_OF_DATE);
  assert.equal(atFour.rows[0].complement.serieFolio, "P-1");
});

test("Bloque 26: importe exacto fuera de fecha se marca fuera de fecha, no como conciliado", () => {
  const { rows } = buildWithdrawalRows([movement({ dateIso: "2025-03-20" })], analysis(), { dateToleranceDays: 3 });
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.OUT_OF_DATE);
  assert.equal(rows[0].evidence.some((item) => item.includes("fuera de la tolerancia")), true);
});

test("Bloque 26: sin referencia e importe distinto en ventana es diferencia de importe", () => {
  const { rows } = buildWithdrawalRows([movement({ amountCents: -100000 })], analysis(), { dateToleranceDays: 3 });
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.AMOUNT_DIFFERENCE);
  assert.equal(rows[0].complement.amountDifferenceCents, -25000);
});

test("Bloque 26: con referencia exacta e importe distinto es pago parcial y dice cuánto falta", () => {
  // La referencia del movimiento trae los primeros 8 caracteres del UUID
  // del complemento, como ocurre cuando el banco registra el folio/UUID.
  const partial = buildWithdrawalRows(
    [movement({ amountCents: -150000, reference: "11111111" })], analysis(), { dateToleranceDays: 3 });
  assert.equal(partial.rows[0].result, WITHDRAWAL_STATUSES.PARTIAL);
  assert.equal(partial.rows[0].evidence.some((item) => item.includes("faltan 250.00")), true);
  const overpaid = buildWithdrawalRows(
    [movement({ amountCents: -100000, reference: "11111111" })], analysis(), { dateToleranceDays: 3 });
  assert.equal(overpaid.rows[0].result, WITHDRAWAL_STATUSES.PARTIAL);
  assert.equal(overpaid.rows[0].evidence.some((item) => item.includes("supera el retiro")), true);
});

test("Bloque 26: retiro sin complemento en su moneda queda sin complemento", () => {
  // El único complemento del análisis es en USD: en MXN no hay nada que cruzar.
  const usdOnly = analysis([pago({ monedaPago: "USD", moneda: "USD", montoPago: "999.00", impPagado: 999 })]);
  const { rows, summary } = buildWithdrawalRows([movement({ amountCents: -99900 })], usdOnly, { dateToleranceDays: 3 });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.NO_COMPLEMENT);
  assert.equal(rows[0].complement, null);
  assert.equal(rows[1].result, WITHDRAWAL_STATUSES.COMPLEMENT_UNMATCHED);
  assert.equal(summary.noComplement, 1);
  assert.equal(summary.pending, 1);
});

test("Bloque 26: un complemento sin retiro aparece como fila informativa y no es decidible", () => {
  const { rows, summary } = buildWithdrawalRows([], analysis(), { dateToleranceDays: 3 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "complement");
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.COMPLEMENT_UNMATCHED);
  assert.deepEqual(rows[0].candidates, []);
  assert.equal(summary.complementUnmatched, 1);
  assert.equal(summary.total, 0);
});

test("Bloque 26: las monedas no se mezclan y los abonos no son retiros", () => {
  const { rows, summary } = buildWithdrawalRows([
    movement({ amountCents: -125000, currency: "USD" }),
    movement({ rowNumber: 3, amountCents: 125000, currency: "MXN" }),
    movement({ rowNumber: 4, amountCents: -125000, currency: "MXN", status: "invalid" }),
  ], analysis(), { dateToleranceDays: 3 });
  // El retiro en USD no casa con el REP en MXN; el REP queda como
  // complemento sin retiro. El abono y la fila inválida no son retiros.
  assert.equal(rows.length, 2);
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.NO_COMPLEMENT);
  assert.equal(rows[1].result, WITHDRAWAL_STATUSES.COMPLEMENT_UNMATCHED);
  assert.equal(summary.total, 1);
  assert.equal(summary.complementUnmatched, 1);
  assert.equal(summary.currencies.USD.amountCents, 125000);
  assert.equal(summary.currencies.MXN, undefined);
});

test("Bloque 26: dos complementos con el mismo importe en ventana quedan ambiguos", () => {
  const two = analysis([
    pago(),
    pago({ uuid: "99999999-8888-7777-6666-555555555555", serieFolio: "P-2" }),
  ]);
  const { rows } = buildWithdrawalRows([movement()], two, { dateToleranceDays: 3 });
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.AMBIGUOUS);
  assert.equal(rows[0].candidates.length, 2);
});

test("Bloque 26: un mismo complemento no concilia dos retiros distintos", () => {
  const { rows } = buildWithdrawalRows([
    movement({ rowNumber: 2 }),
    movement({ rowNumber: 3, dateIso: "2025-03-11" }),
  ], analysis(), { dateToleranceDays: 3 });
  assert.deepEqual(rows.map((row) => row.result), [WITHDRAWAL_STATUSES.AMBIGUOUS, WITHDRAWAL_STATUSES.AMBIGUOUS]);
});

test("Bloque 26: el resumen separa por moneda y no suma importes de monedas distintas", () => {
  const summary = summarizeWithdrawalRows([
    { kind: "withdrawal", result: "matched", amountCents: -10000, currency: "MXN" },
    { kind: "withdrawal", result: "no_complement", amountCents: -20000, currency: "USD" },
    { kind: "complement", result: "complement_unmatched" },
  ]);
  assert.equal(summary.total, 2);
  assert.equal(summary.matched, 1);
  assert.equal(summary.complementUnmatched, 1);
  assert.equal(summary.currencies.MXN.amountCents, 10000);
  assert.equal(summary.currencies.USD.amountCents, 20000);
  assert.equal(withdrawalStatusLabel("matched"), "Conciliado");
  assert.equal(withdrawalStatusLabel("complement_unmatched"), "Complemento sin retiro");
});

test("Bloque 26: el CSV del tablero lista el cruce, las facturas y la decisión real", () => {
  const { rows } = buildWithdrawalRows([movement()], analysis(), { dateToleranceDays: 3 });
  const decisions = setDecision({}, decisionRowKey(rows[0]), "confirmed", "parcialidad 1");
  const csv = buildWithdrawalDecisionsCsv(rows, decisions, { generatedAt: "2026-11-10T00:00:00.000Z" });
  assert.match(csv, /fila,fecha_retiro,importe_retiro,moneda,referencia,estado_cruce/);
  assert.match(csv, /Conciliado/);
  assert.match(csv, new RegExp(REP_UUID));
  assert.match(csv, /A-100/);
  assert.match(csv, /Confirmado,parcialidad 1/);
  assert.match(csv, /contaia-reconciliation-withdrawals-v1/);
  const unmatched = buildWithdrawalRows([], analysis(), { dateToleranceDays: 3 }).rows;
  const csvUnmatched = buildWithdrawalDecisionsCsv(unmatched, {}, { generatedAt: "2026-11-10T00:00:00.000Z" });
  assert.match(csvUnmatched, /Complemento sin retiro/);
});

test("Bloque 26: las decisiones del tablero se confirman y el pase a Pólizas solo lleva retiros confirmados", () => {
  const headers = ["Fecha", "Importe", "Referencia", "Moneda", "Descripción"];
  const mapping = { date: 0, amount: 1, reference: 2, currency: 3, description: 4, direction: -1 };
  const settings = { dateFormat: "dmy", decimalMark: ".", amountConvention: "signed" };
  const movements = normalizeBankRows([
    ["10/03/2025", "-1250.00", "", "MXN", "Retiro"],
    ["11/03/2025", "-500.00", "", "MXN", "Retiro sin REP"],
    ["10/03/2025", "1250.00", "", "MXN", "Abono"],
  ], headers, mapping, settings);
  const { rows } = buildWithdrawalRows(movements, analysis(), { dateToleranceDays: 3 });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].result, WITHDRAWAL_STATUSES.MATCHED);
  // El segundo retiro no tiene REP exacto, pero el REP en ventana es el
  // candidato más cercano en importe: queda como diferencia de importe y
  // también es decidible.
  assert.equal(rows[1].result, WITHDRAWAL_STATUSES.AMOUNT_DIFFERENCE);
  const summary = summarizeDecisions(rows.filter((row) => row.kind === "withdrawal"), {});
  assert.equal(summary.decidable, 2);
  assert.equal(summary.pending, 2);
  try {
    reconciliationState.movements = movements;
    reconciliationState.withdrawalRows = rows;
    reconciliationState.decisions = setDecision({}, decisionRowKey(rows[0]), "confirmed");
    assert.equal(getConfirmedWithdrawalHandoffSourceIds().length, 1);
    reconciliationState.decisions = {};
    assert.deepEqual(getConfirmedWithdrawalHandoffSourceIds(), []);
  } finally {
    resetReconciliationWorkspace();
  }
});

test("Bloque 26: la vista muestra las pestañas, los KPI del tablero y el aviso de alcance", () => {
  const headers = ["Fecha", "Importe", "Referencia", "Moneda", "Descripción"];
  const mapping = { date: 0, amount: 1, reference: 2, currency: 3, description: 4, direction: -1 };
  const settings = { dateFormat: "dmy", decimalMark: ".", amountConvention: "signed" };
  const movements = normalizeBankRows([
    ["10/03/2025", "-1250.00", "", "MXN", "Retiro"],
    ["11/03/2025", "-500.00", "", "MXN", "Retiro sin REP"],
  ], headers, mapping, settings);
  const { rows, summary } = buildWithdrawalRows(movements, analysis(), { dateToleranceDays: 3 });
  try {
    reconciliationState.movements = movements;
    reconciliationState.results = [];
    reconciliationState.withdrawalRows = rows;
    reconciliationState.withdrawalSummary = summary;
    reconciliationState.analyzed = true;
    reconciliationState.decisions = {};
    reconciliationState.decisionFingerprint = "test";
    reconciliationState.view = "withdrawals";
    let html = renderReconciliationWorkspace({ analysis: analysis() });
    assert.match(html, /data-recon-view="withdrawals"/);
    assert.match(html, /Retiros ↔ Complementos de pago/);
    assert.match(html, /Retiros en el periodo<\/span><b>2<\/b>/);
    assert.match(html, /Conciliados<\/span><b>1<\/b>/);
    assert.match(html, /Sin complemento<\/span><b>0<\/b>/);
    assert.match(html, /Diferencia de importe/);
    assert.match(html, /Tolerancia de fecha: ±3 días/);
    assert.match(html, /No afirma que un pago sea válido ante el SAT/);
    assert.match(html, /Descargar decisiones de retiros \(CSV\)/);
    assert.match(html, /Usar retiros confirmados en Pólizas \(0\)/);
    assert.match(html, /REP · P-1/);
    assert.match(html, /A-100/);
    assert.match(html, /Cobró \(emisor\): AAA010101AAA/);
    assert.match(html, /Pagó \(receptor\): BBB010101BBB/);

    reconciliationState.decisions = setDecision({}, decisionRowKey(rows[0]), "confirmed");
    html = renderReconciliationWorkspace({ analysis: analysis() });
    assert.match(html, /Usar retiros confirmados en Pólizas \(1\)/);
    assert.match(html, /recon-decision-badge--confirmed">Confirmado</);

    reconciliationState.analyzed = false;
    reconciliationState.withdrawalRows = [];
    reconciliationState.withdrawalSummary = null;
    html = renderReconciliationWorkspace({ analysis: analysis() });
    assert.match(html, /El tablero de retiros se llena con dos fuentes locales/);
    assert.doesNotMatch(html, /Retiros en el periodo<\/span><b>0<\/b>/);
  } finally {
    resetReconciliationWorkspace();
  }
});

test("Bloque 26: la ficha de Conciliación menciona el tablero de retiros y lo que no hace", () => {
  const tool = toolByDescriptionSlug("conciliacion");
  assert.equal(tool?.section, "reconciliation");
  assert.equal(tool?.flowStep, 3);
  assert.match(tool.detail, /tablero de Retiros/);
  assert.match(tool.detail, /complementos de pago \(tipo P\)/);
  assert.match(tool.notDoes, /No conecta al banco ni valida pagos ante el SAT/);
  assert.doesNotMatch(tool.notDoes, /guarda conciliaciones fuera de la sesión/);
  assert.equal(tool.availability, "local-review");
});
