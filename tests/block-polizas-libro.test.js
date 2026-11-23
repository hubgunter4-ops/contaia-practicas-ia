import test from "node:test";
import assert from "node:assert/strict";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { appendJournalDraftToLedger, buildLedgerEntryFromJournalDraft } from "../src/ledger/journal-entry.js";
import { ledgerState } from "../src/ledger/workspace.js";

// Punto 1 · Contabilizar crea el asiento en Libro diario con las mismas
// cuentas y el mismo cuadre Debe=Haber en centavos; si no cuadra, no se
// crea nada y la póliza sigue aprobada.

function balancedDraft() {
  return {
    draftId: "draft-1",
    companyLocalId: "company-local",
    period: "2026-10",
    ruleId: "PUE-venta",
    eventKind: "pue",
    businessRfc: "AAA010101AAA",
    lines: [
      { lineId: "line-1", accountId: "101-BANCO", side: "debit", amount: { minor: "11600", scale: 2, currency: "MXN" }, concept: "Cobro factura A-1" },
      { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amount: { minor: "11600", scale: 2, currency: "MXN" }, concept: "Venta factura A-1" },
    ],
    sourceRefs: ["cfdi:1"],
    sources: [{ sourceId: "cfdi:1", kind: "invoice", label: "A-1", eventKind: "pue" }],
  };
}

const UUID = "11111111-1111-4111-8111-111111111111";

test("punto 1 · una póliza cuadrada construye el asiento con las mismas cuentas y el UUID", () => {
  const catalog = createJournalCatalog("company-local");
  const built = buildLedgerEntryFromJournalDraft(balancedDraft(), {
    catalog,
    date: "2026-10-10",
    sourceUuids: [UUID],
    sourceLabels: ["A-1"],
  });
  assert.equal(built.ok, true);
  assert.equal(built.entry.origin, "cfdi");
  assert.deepEqual(built.entry.sourceRefs, [UUID]);
  assert.equal(built.entry.journalDraftId, "draft-1");
  assert.equal(built.entry.period, "2026-10");
  assert.equal(built.entry.date, "2026-10-10");
  assert.deepEqual(built.entry.lines.map((line) => [line.accountId, line.side, line.amountText]), [
    ["101-BANCO", "debit", "116.00"],
    ["401-VENTAS", "credit", "116.00"],
  ]);
  assert.equal(built.entry.totals.debit, "11600");
  assert.equal(built.entry.totals.credit, "11600");
  assert.equal(built.entry.totals.difference, "0");
});

test("punto 1 · una póliza descuadrada en centavos no construye asiento", () => {
  const catalog = createJournalCatalog("company-local");
  const draft = balancedDraft();
  draft.lines[1].amount = { minor: "11500", scale: 2, currency: "MXN" };
  const built = buildLedgerEntryFromJournalDraft(draft, { catalog, date: "2026-10-10", sourceUuids: [UUID], sourceLabels: ["A-1"] });
  assert.equal(built.ok, false);
  assert.equal(built.reason, "unbalanced");
});

test("punto 1 · contabilizar guarda el asiento en Libro diario y consume un folio", () => {
  const catalog = createJournalCatalog("company-local");
  const beforeCount = ledgerState.savedEntries.length;
  const beforeFolio = ledgerState.nextFolio;
  const delivered = appendJournalDraftToLedger(balancedDraft(), {
    catalog,
    date: "2026-10-10",
    sourceUuids: [UUID],
    sourceLabels: ["A-1"],
  });
  assert.equal(delivered.ok, true);
  assert.equal(delivered.entry.folio, `LD-${String(beforeFolio).padStart(4, "0")}`);
  assert.equal(ledgerState.savedEntries.length, beforeCount + 1);
  assert.equal(ledgerState.savedEntries.at(-1).journalDraftId, "draft-1");
  assert.equal(ledgerState.nextFolio, beforeFolio + 1);
});

test("punto 1 · contabilizar una póliza descuadrada no guarda nada ni consume folio", () => {
  const catalog = createJournalCatalog("company-local");
  const draft = balancedDraft();
  draft.lines[1].amount = { minor: "11500", scale: 2, currency: "MXN" };
  const beforeCount = ledgerState.savedEntries.length;
  const beforeFolio = ledgerState.nextFolio;
  const delivered = appendJournalDraftToLedger(draft, { catalog, date: "2026-10-10", sourceUuids: [UUID], sourceLabels: ["A-1"] });
  assert.equal(delivered.ok, false);
  assert.equal(ledgerState.savedEntries.length, beforeCount);
  assert.equal(ledgerState.nextFolio, beforeFolio);
});
