import test from "node:test";
import assert from "node:assert/strict";
import { buildJournalSources } from "../src/journal/sources.js";
import { buildMonthClose } from "../src/journal/month-close.js";
import { buildJournalTotals } from "../src/journal/totals.js";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { journalState, renderJournalWorkspace, resetJournalWorkspace } from "../src/journal/workspace.js";

// Puntos 5 y 6 · Cierre del mes con lo pendiente y salto a su origen, y
// totales por cuenta y moneda, IVA por tasa y cuadre Debe=Haber en
// centavos, sin mezclar monedas.

const INVOICE_UUID = "11111111-1111-4111-8111-111111111111";
const NOTE_UUID = "44444444-4444-4444-8444-444444444444";

function analysisFixture() {
  return {
    facturas: [
      {
        uuid: INVOICE_UUID, tipo: "I", serieFolio: "A-1", fecha: "2026-10-05",
        rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN",
        metodoPago: "PPD", formaPagoCode: "99", rawAmounts: { total: "1160.00" },
        taxDetails: [
          { tax: "002", factor: "Tasa", rate: "0.160000", base: "1000.00", amount: "160.00", kind: "transfer" },
        ],
      },
      {
        uuid: "55555555-5555-4555-8555-555555555555", tipo: "I", serieFolio: "A-2", fecha: "2026-10-06",
        rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN",
        metodoPago: "PUE", formaPagoCode: "03", rawAmounts: { total: "580.00" },
        taxDetails: [
          { tax: "002", factor: "Tasa", rate: "0.160000", base: "500.00", amount: "80.00", kind: "transfer" },
        ],
      },
      {
        uuid: NOTE_UUID, tipo: "E", serieFolio: "NC-1", fecha: "2026-10-07",
        rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN",
        metodoPago: "PUE", formaPagoCode: "03", rawAmounts: { total: "116.00" },
        cfdiRelations: [{ uuids: [INVOICE_UUID] }],
      },
    ],
    pagos: [],
  };
}

function sourcesFixture() {
  return buildJournalSources({ analysis: analysisFixture(), bankRows: [] });
}

function draftFixture({ draftId, status, period = "2026-10", lines }) {
  return { draftId, status, period, ruleId: "PUE-venta", eventKind: "pue", businessRfc: "AAA010101AAA", lines, sourceRefs: [], sources: [{ sourceId: "cfdi:1", label: "A-2", kind: "invoice", eventKind: "pue" }] };
}

const BALANCED_LINES = [
  { lineId: "line-1", accountId: "101-BANCO", side: "debit", amount: { minor: "58000", scale: 2, currency: "MXN" }, concept: "Cobro" },
  { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amount: { minor: "58000", scale: 2, currency: "MXN" }, concept: "Venta" },
];

test("punto 5 · el cierre lista facturas sin póliza, PPD sin complemento y notas sin aplicar", () => {
  const sources = sourcesFixture();
  const invoiceA2 = sources.find((source) => source.label === "Factura A-2");
  const drafts = [draftFixture({ draftId: "d1", status: "approved", lines: BALANCED_LINES })];
  drafts[0].sourceRefs = [invoiceA2.sourceId];
  const close = buildMonthClose({ sources, drafts, period: "2026-10", creditNoteApplications: {} });
  const group = (id) => close.groups.find((item) => item.id === id);
  assert.equal(group("invoices_without_policy").items.length, 1);
  assert.equal(group("invoices_without_policy").items[0].title, "Factura A-1");
  assert.equal(group("invoices_without_policy").items[0].uuid, INVOICE_UUID);
  assert.equal(group("invoices_without_policy").items[0].action.section, "cfdi");
  assert.equal(group("ppd_without_payment").items.length, 1);
  assert.equal(group("ppd_without_payment").items[0].title, "Factura A-1");
  assert.equal(group("credit_notes_unapplied").items.length, 1);
  assert.equal(group("credit_notes_unapplied").items[0].title, "Nota de crédito NC-1");
  assert.equal(group("credit_notes_unapplied").items[0].action.tab, "adjustments");
  assert.equal(group("drafts_not_posted").items.length, 1);
  assert.equal(group("drafts_not_posted").items[0].action.draftId, "d1");
  assert.equal(group("drafts_not_approved").items.length, 0);
  assert.equal(close.pendingCount, 4);
});

test("punto 5 · una factura con borrador y un PPD con complemento no aparecen como pendientes", () => {
  const sources = sourcesFixture();
  const invoiceA1 = sources.find((source) => source.label === "Factura A-1");
  const invoiceA2 = sources.find((source) => source.label === "Factura A-2");
  const note = sources.find((source) => source.label === "Nota de crédito NC-1");
  const drafts = [draftFixture({ draftId: "d1", status: "posted", lines: BALANCED_LINES })];
  drafts[0].sourceRefs = [invoiceA1.sourceId, invoiceA2.sourceId];
  const close = buildMonthClose({
    sources, drafts, period: "2026-10",
    creditNoteApplications: { [note.sourceId]: { application: "reduce_balance" } },
  });
  // La A-1 sigue como PPD sin complemento (no hay pago P en las fuentes).
  const group = (id) => close.groups.find((item) => item.id === id);
  assert.equal(group("invoices_without_policy").items.length, 0);
  assert.equal(group("credit_notes_unapplied").items.length, 0);
  assert.equal(group("drafts_not_posted").items.length, 0);
});

test("punto 6 · totales por cuenta y moneda cuadran en centavos con su origen", () => {
  const sources = sourcesFixture();
  const catalog = createJournalCatalog("company-local");
  const drafts = [
    draftFixture({ draftId: "d1", status: "approved", lines: BALANCED_LINES }),
    draftFixture({
      draftId: "d2", status: "posted",
      lines: [
        { lineId: "line-1", accountId: "105-CLIENTES", side: "debit", amount: { minor: "116000", scale: 2, currency: "MXN" }, concept: "Venta a crédito" },
        { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amount: { minor: "116000", scale: 2, currency: "MXN" }, concept: "Venta" },
      ],
    }),
  ];
  const totals = buildJournalTotals({ drafts, sources, period: "2026-10", catalog });
  assert.equal(totals.countedDraftCount, 2);
  assert.equal(totals.balanced, true);
  assert.equal(totals.multiCurrency, false);
  assert.equal(totals.currencies.length, 1);
  assert.equal(totals.currencies[0].currency, "MXN");
  assert.equal(totals.currencies[0].debitMinor, "174000");
  assert.equal(totals.currencies[0].creditMinor, "174000");
  assert.equal(totals.currencies[0].differenceMinor, "0");
  const ventas = totals.accounts.find((entry) => entry.accountId === "401-VENTAS");
  assert.equal(ventas.creditMinor, "174000");
  assert.equal(ventas.draftCount, 2);
  assert.match(ventas.origin, /2 póliza/);
  const banco = totals.accounts.find((entry) => entry.accountId === "101-BANCO");
  assert.equal(banco.accountLabel, "101-BANCO · Bancos");
});

test("punto 6 · el IVA se agrupa por tasa desde los CFDI del periodo", () => {
  const sources = sourcesFixture();
  const catalog = createJournalCatalog("company-local");
  const drafts = [draftFixture({ draftId: "d1", status: "approved", lines: BALANCED_LINES })];
  const totals = buildJournalTotals({ drafts, sources, period: "2026-10", catalog });
  assert.equal(totals.vat.length, 1);
  assert.equal(totals.vat[0].rateLabel, "16%");
  assert.equal(totals.vat[0].baseMinor, "150000");
  assert.equal(totals.vat[0].vatMinor, "24000");
  assert.equal(totals.vat[0].invoiceCount, 2);
});

test("punto 5 y 6 · la pestaña Cierre del mes pinta pendientes y totales", () => {
  resetJournalWorkspace();
  journalState.period = "2026-10";
  journalState.drafts = [draftFixture({ draftId: "d1", status: "approved", lines: BALANCED_LINES })];
  journalState.activeTab = "close";
  const html = renderJournalWorkspace({ analysis: analysisFixture() });
  assert.match(html, /Cierre del mes/);
  assert.match(html, /Totales del periodo 2026-10/);
  assert.match(html, /Facturas sin póliza/);
  assert.match(html, /Facturas a crédito sin complemento/);
  assert.match(html, /Por moneda/);
  assert.match(html, /IVA por tasa/);
  assert.match(html, /16%/);
  resetJournalWorkspace();
});

test("punto 6 · un descuadre en centavos se muestra por moneda sin mezclarlas", () => {
  const catalog = createJournalCatalog("company-local");
  const drafts = [
    draftFixture({
      draftId: "d1", status: "approved",
      lines: [
        { lineId: "line-1", accountId: "101-BANCO", side: "debit", amount: { minor: "58000", scale: 2, currency: "MXN" }, concept: "Cobro" },
        { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amount: { minor: "57900", scale: 2, currency: "MXN" }, concept: "Venta" },
      ],
    }),
    draftFixture({
      draftId: "d2", status: "approved",
      lines: [
        { lineId: "line-1", accountId: "101-BANCO", side: "debit", amount: { minor: "10000", scale: 2, currency: "USD" }, concept: "Cobro USD" },
        { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amount: { minor: "10000", scale: 2, currency: "USD" }, concept: "Venta USD" },
      ],
    }),
  ];
  const totals = buildJournalTotals({ drafts, sources: [], period: "2026-10", catalog });
  assert.equal(totals.balanced, false);
  assert.equal(totals.multiCurrency, true);
  const mxn = totals.currencies.find((entry) => entry.currency === "MXN");
  const usd = totals.currencies.find((entry) => entry.currency === "USD");
  assert.equal(mxn.differenceMinor, "100");
  assert.equal(mxn.balanced, false);
  assert.equal(usd.differenceMinor, "0");
  assert.equal(usd.balanced, true);
});
