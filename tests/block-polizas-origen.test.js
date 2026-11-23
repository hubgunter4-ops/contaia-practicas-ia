import test from "node:test";
import assert from "node:assert/strict";
import { buildJournalSources } from "../src/journal/sources.js";
import { suggestPaymentPolicies } from "../src/journal/journal-events.js";

// Punto 2 · Origen trazable: un complemento de pago (tipo P) confirmado
// sugiere la póliza de pago que cancela la cuenta por cobrar de su
// factura PPD; el movimiento bancario confirmado con el mismo importe
// respalda la sugerencia.

const INVOICE_UUID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_UUID = "22222222-2222-4222-8222-222222222222";

function analysis({ metodoPago = "PPD" } = {}) {
  return {
    facturas: [{
      uuid: INVOICE_UUID, tipo: "I", serieFolio: "A-1", fecha: "2026-10-05",
      rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN",
      metodoPago, formaPagoCode: "99", rawAmounts: { total: "1160.00" },
    }],
    pagos: [{
      uuid: PAYMENT_UUID, tipo: "P", serieFolio: "P-1", fechaPago: "2026-10-10",
      rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN",
      monedaPago: "MXN", montoPago: "1160.00", docRelacionado: INVOICE_UUID,
      numParcialidad: "1", paymentIndex: 1, relatedIndex: 1,
      rawAmounts: { paid: "1160.00", prior: "1160.00", remaining: "0.00" },
    }],
  };
}

function bankRow({ result = "confirmed", signedAmountCents = 116000 } = {}) {
  return [{
    rowNumber: 2, dateIso: "2026-10-10", amountCents: 116000,
    signedAmountCents, currency: "MXN", reference: "BANK-1",
    description: "Cobro factura A-1", status: "ready", result, confidence: "high",
  }];
}

test("punto 2 · un complemento P de factura PPD sugiere la póliza de pago con respaldo bancario", () => {
  const sources = buildJournalSources({ analysis: analysis(), bankRows: bankRow() });
  const suggestions = suggestPaymentPolicies({ sources, drafts: [] });
  assert.equal(suggestions.length, 1);
  const suggestion = suggestions[0];
  assert.equal(suggestion.paymentUuid, PAYMENT_UUID);
  assert.equal(suggestion.invoiceUuid, INVOICE_UUID);
  assert.equal(suggestion.amount.minor, "116000");
  assert.equal(suggestion.bankMatched, true);
  assert.equal(suggestion.bankLabel, "Movimiento fila 2");
});

test("punto 2 · sin movimiento bancario confirmado la sugerencia existe sin respaldo", () => {
  const sources = buildJournalSources({ analysis: analysis(), bankRows: [] });
  const suggestions = suggestPaymentPolicies({ sources, drafts: [] });
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].bankMatched, false);
});

test("punto 2 · un movimiento solo sugerido (no confirmado) no respalda la sugerencia", () => {
  const sources = buildJournalSources({ analysis: analysis(), bankRows: bankRow({ result: "suggested" }) });
  const suggestions = suggestPaymentPolicies({ sources, drafts: [] });
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].bankMatched, false);
});

test("punto 2 · un pago que ya tiene borrador no se vuelve a sugerir", () => {
  const sources = buildJournalSources({ analysis: analysis(), bankRows: bankRow() });
  const paymentSource = sources.find((source) => source.kind === "payment");
  const drafts = [{ draftId: "lifecycle:x", status: "review", sourceRefs: [paymentSource.sourceId] }];
  assert.equal(suggestPaymentPolicies({ sources, drafts }).length, 0);
});

test("punto 2 · un complemento de factura PUE (no PPD) no sugiere póliza de pago", () => {
  const sources = buildJournalSources({ analysis: analysis({ metodoPago: "PUE" }), bankRows: bankRow() });
  assert.equal(suggestPaymentPolicies({ sources, drafts: [] }).length, 0);
});

test("punto 2 · un complemento sin factura ligada no sugiere nada", () => {
  const orphan = analysis();
  orphan.pagos[0].docRelacionado = "33333333-3333-4333-8333-333333333333";
  const sources = buildJournalSources({ analysis: orphan, bankRows: bankRow() });
  assert.equal(suggestPaymentPolicies({ sources, drafts: [] }).length, 0);
});
