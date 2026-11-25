import test from "node:test";
import assert from "node:assert/strict";
import {
  POSTED_STATUS,
  buildPostedJournalCsv,
  buildPostedJournalWorkbookSpec,
  buildPostedLedgerCsv,
  buildPostedLedgerWorkbookSpec,
  canPostJournalDraft,
  canPostLedgerEntry,
  csvCell,
  isPosted,
  minorToDecimal,
  postJournalDraft,
  postLedgerEntry,
  postedJournalDrafts,
  postedLedgerEntries,
} from "../src/journal/posting.js";

const NOW = new Date("2026-03-10T12:00:00.000Z");

function approvedDraft(overrides = {}) {
  return {
    draftId: "draft:1",
    revision: 1,
    period: "2025-03",
    businessRfc: "AAA010101AAA",
    ruleId: "invoice-sale-example",
    status: "approved",
    approvedAt: "2026-03-09T10:00:00.000Z",
    lines: [
      { lineId: "l1", accountId: "105-CLIENTES", side: "debit", amount: { minor: "116000", scale: 2, currency: "MXN" }, concept: "Venta" },
      { lineId: "l2", accountId: "401-VENTAS", side: "credit", amount: { minor: "116000", scale: 2, currency: "MXN" }, concept: "Venta" },
    ],
    ...overrides,
  };
}

function savedEntry(overrides = {}) {
  return {
    folio: "LD-0001",
    date: "2025-03-10",
    period: "2025-03",
    concept: "Venta de contado",
    origin: "manual",
    status: "saved",
    savedAt: "2026-03-09T10:00:00.000Z",
    totals: { debit: "116000", credit: "116000", difference: "0" },
    lines: [
      { lineId: "l1", accountId: "105-CLIENTES", side: "debit", amountText: "1160.00", concept: "Venta" },
      { lineId: "l2", accountId: "401-VENTAS", side: "credit", amountText: "1160.00", concept: "Venta" },
    ],
    ...overrides,
  };
}

test("contabilizar es solo una marca explícita desde aprobado/guardado", () => {
  assert.equal(canPostJournalDraft(approvedDraft()), true);
  assert.equal(canPostJournalDraft(approvedDraft({ status: "review" })), false);
  assert.equal(canPostJournalDraft(approvedDraft({ status: "rejected" })), false);
  assert.equal(canPostJournalDraft(approvedDraft({ status: "posted" })), false);
  assert.equal(canPostJournalDraft(null), false);
  assert.equal(canPostLedgerEntry(savedEntry()), true);
  assert.equal(canPostLedgerEntry(savedEntry({ status: "posted" })), false);
  assert.equal(canPostLedgerEntry(null), false);
});

test("postJournalDraft marca posted con fecha y no muta el original", () => {
  const draft = approvedDraft();
  const result = postJournalDraft(draft, { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.draft.status, POSTED_STATUS);
  assert.equal(result.draft.postedAt, "2026-03-10T12:00:00.000Z");
  assert.equal(result.draft.approvedAt, draft.approvedAt);
  assert.equal(draft.status, "approved");
  assert.equal(draft.postedAt, undefined);
  assert.equal(isPosted(result.draft), true);
});

test("postJournalDraft rechaza lo que no está aprobado", () => {
  assert.deepEqual(postJournalDraft(approvedDraft({ status: "review" }), { now: NOW }), { ok: false, reason: "not_approved" });
  assert.deepEqual(postJournalDraft(approvedDraft({ status: "posted" }), { now: NOW }), { ok: false, reason: "not_approved" });
  assert.deepEqual(postJournalDraft(null), { ok: false, reason: "no_draft" });
});

test("postLedgerEntry marca posted con fecha y no muta el original", () => {
  const entry = savedEntry();
  const result = postLedgerEntry(entry, { now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.entry.status, POSTED_STATUS);
  assert.equal(result.entry.postedAt, "2026-03-10T12:00:00.000Z");
  assert.equal(entry.status, "saved");
  assert.deepEqual(postLedgerEntry(savedEntry({ status: "posted" })), { ok: false, reason: "not_saved" });
  assert.deepEqual(postLedgerEntry(null), { ok: false, reason: "no_entry" });
});

test("los filtros solo devuelven lo contabilizado", () => {
  const drafts = [approvedDraft(), approvedDraft({ draftId: "draft:2", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" }), approvedDraft({ draftId: "draft:3", status: "review" })];
  assert.deepEqual(postedJournalDrafts(drafts).map((draft) => draft.draftId), ["draft:2"]);
  assert.deepEqual(postedJournalDrafts(null), []);
  const entries = [savedEntry(), savedEntry({ folio: "LD-0002", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" })];
  assert.deepEqual(postedLedgerEntries(entries).map((entry) => entry.folio), ["LD-0002"]);
});

test("minorToDecimal y csvCell", () => {
  assert.equal(minorToDecimal("116000"), "1160.00");
  assert.equal(minorToDecimal("5"), "0.05");
  assert.equal(minorToDecimal("0"), "0.00");
  assert.equal(minorToDecimal("abc"), "");
  assert.equal(csvCell("simple"), "simple");
  assert.equal(csvCell("con, coma"), '"con, coma"');
  assert.equal(csvCell('con "comillas"'), '"con ""comillas"""');
  assert.equal(csvCell(null), "");
});

test("el CSV de pólizas solo exporta contabilizadas", () => {
  const drafts = [approvedDraft(), approvedDraft({ draftId: "draft:2", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" })];
  const csv = buildPostedJournalCsv(drafts, { period: "2025-03" });
  assert.equal(csv.fileName, "contaia-polizas-contabilizadas-2025-03.csv");
  assert.equal(csv.rowCount, 1);
  assert.match(csv.content, /draft:2/);
  assert.doesNotMatch(csv.content, /draft:1/);
  assert.match(csv.content, /1160\.00/);
  assert.match(csv.content, /Contabilizado el/);
  assert.match(csv.content, /marca local/);
});

test("el CSV de asientos solo exporta contabilizados", () => {
  const entries = [savedEntry(), savedEntry({ folio: "LD-0002", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" })];
  const csv = buildPostedLedgerCsv(entries, { period: "2025-03" });
  assert.equal(csv.fileName, "contaia-asientos-contabilizados-2025-03.csv");
  assert.equal(csv.rowCount, 1);
  assert.match(csv.content, /LD-0002/);
  assert.doesNotMatch(csv.content, /LD-0001/);
  assert.match(csv.content, /1160\.00/);
});

test("la especificación XLSX de pólizas solo lleva contabilizadas", () => {
  const drafts = [approvedDraft(), approvedDraft({ draftId: "draft:2", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" })];
  const spec = buildPostedJournalWorkbookSpec(drafts, { period: "2025-03", generatedAt: "2026-03-10T12:00:00.000Z" });
  assert.equal(spec.fileName, "contaia-polizas-contabilizadas-2025-03.xlsx");
  assert.deepEqual(spec.sheets.map((sheet) => sheet.name), ["Resumen", "Pólizas"]);
  const polizas = spec.sheets[1];
  assert.equal(polizas.rows.length, 3); // encabezado + 2 partidas de la póliza contabilizada
  assert.equal(polizas.rows[1][0], "draft:2");
  assert.equal(polizas.rows[1][7], "1160.00"); // Cargo
  assert.equal(polizas.rows[2][8], "1160.00"); // Abono
});

test("la especificación XLSX de asientos solo lleva contabilizados", () => {
  const entries = [savedEntry(), savedEntry({ folio: "LD-0002", status: "posted", postedAt: "2026-03-10T12:00:00.000Z" })];
  const spec = buildPostedLedgerWorkbookSpec(entries, { period: "2025-03", generatedAt: "2026-03-10T12:00:00.000Z" });
  assert.equal(spec.fileName, "contaia-asientos-contabilizados-2025-03.xlsx");
  assert.deepEqual(spec.sheets.map((sheet) => sheet.name), ["Resumen", "Asientos"]);
  const asientos = spec.sheets[1];
  assert.equal(asientos.rows.length, 3); // encabezado + 2 partidas
  assert.equal(asientos.rows[1][0], "LD-0002");
  assert.equal(asientos.rows[1][6], "1160.00");
});
