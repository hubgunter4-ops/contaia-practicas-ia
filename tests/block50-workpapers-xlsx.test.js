import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { buildWorkpaperBook } from "../src/workpapers/book.js";
import { buildAuditSheet } from "../src/workpapers/audit.js";
import { buildCashSheet } from "../src/workpapers/cash.js";
import { buildVatSheet } from "../src/workpapers/engine.js";
import { evaluateFormula } from "../src/workpapers/formulas.js";
import { applyVatRules } from "../src/workpapers/rules.js";
import {
  describeCfdiSnapshot, fingerprintForSnapshot, normalizeCfdiSnapshot, normalizePayments,
} from "../src/workpapers/sources.js";
import { clearWorkpaperBook, loadWorkpaperBook, saveWorkpaperBook } from "../src/workpapers/store.js";
import { buildWorkpaperWorkbook, buildWorkpaperWorkbookDownload, buildWorkpaperWorkbookSpec } from "../src/workpapers/xlsx.js";
import { isRestorableWorkpaperBook } from "../src/workpapers/workspace.js";
import { formatToolCounts, TOOL_DEFINITIONS } from "../src/tools/catalog.js";

const BUSINESS_RFC = "AAA010101AAA";
const CUSTOMER_RFC = "BBB010101BBB";
const SUPPLIER_RFC = "CCC010101CCC";

function saleInvoice(overrides = {}) {
  return {
    tipo: "I", uuid: "11111111-1111-4111-8111-111111111111", serieFolio: "A-7", fecha: "2026-10-15", moneda: "MXN",
    rfcEmisor: BUSINESS_RFC, rfcReceptor: CUSTOMER_RFC, subtotal: 1000, total: 1160,
    baseIva16: 1000, iva16: 160, baseIva8: 0, iva8: 0, baseIva0: 0, iva0: 0, ieps: 0,
    taxBaseKnown: { zero: true, eight: true, sixteen: true }, taxObjectCodes: ["02"], unsupportedTaxRates: [],
    ...overrides,
  };
}

function purchaseInvoice(overrides = {}) {
  return {
    tipo: "I", uuid: "22222222-2222-4222-8222-222222222222", serieFolio: "B-3", fecha: "2026-10-20", moneda: "MXN",
    rfcEmisor: SUPPLIER_RFC, rfcReceptor: BUSINESS_RFC, subtotal: 500, total: 540,
    baseIva16: 0, iva16: 0, baseIva8: 500, iva8: 40, baseIva0: 0, iva0: 0, ieps: 0,
    taxBaseKnown: { zero: true, eight: true, sixteen: true }, taxObjectCodes: ["02"], unsupportedTaxRates: [],
    ...overrides,
  };
}

function paymentFixture(overrides = {}) {
  return {
    uuid: "33333333-3333-4333-8333-333333333333", docRelacionado: "11111111-1111-4111-8111-111111111111",
    fechaPago: "2026-10-25", moneda: "MXN", saldoAnterior: 1160, impPagado: 1160, saldoInsoluto: 0,
    relationStatus: "matched", formaPago: "03", rfcEmisor: BUSINESS_RFC, rfcReceptor: CUSTOMER_RFC,
    ...overrides,
  };
}

function snapshotFixture(invoices = [saleInvoice(), purchaseInvoice()], payments = []) {
  return {
    schemaVersion: "cfdi-source-handoff-v1", target: "workpapers", sourceIds: [],
    counts: { invoices: invoices.length, payments: payments.length },
    analysis: { facturas: invoices, pagos: payments, conceptos: [] },
  };
}

function buildVatBook({ periodId = "all", invoices = [saleInvoice(), purchaseInvoice()] } = {}) {
  const snapshot = snapshotFixture(invoices);
  const normalized = normalizeCfdiSnapshot(snapshot, { businessRfc: BUSINESS_RFC });
  assert.equal(normalized.ok, true);
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const sheet = buildVatSheet({ rows: ruled.rows, periodId, cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, true);
  return buildWorkpaperBook({
    type: "vat", periodId, cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC,
    sheet: sheet.sheet, totals: sheet.totals, warnings: [...ruled.warnings, ...sheet.warnings], ruleStates: ruled.ruleStates,
    sourceSummary: { counts: normalized.counts, periods: normalized.periods.length, sourceIds: 0 },
    fingerprint: fingerprintForSnapshot(snapshot),
  });
}

test("Bloque 50: Papeles deja de ser Demo y pasa a revisión local; contadores sin categoría en cero", () => {
  const workpapers = TOOL_DEFINITIONS.find((tool) => tool.id === "workpapers");
  assert.equal(workpapers.availability, "local-review");
  assert.match(workpapers.description, /Fase 2 real en el navegador/);
  assert.match(workpapers.verifies, /Fase 2 real/);
  assert.doesNotMatch(workpapers.detail, /etiqueta Demo hasta la Fase 2/i);
  assert.equal(formatToolCounts(), "2 Listo · 6 revisión local · 1 en preparación");
});

test("Bloque 50: el XLSX del papel de IVA es un ZIP válido con 3 hojas y fórmulas reales en los totales", () => {
  const book = buildVatBook();
  const spec = buildWorkpaperWorkbookSpec(book);
  assert.equal(spec.fileName, "contaia-papel-vat-all.xlsx");
  assert.deepEqual(spec.sheets.map((sheet) => sheet.name), ["Resumen", "Detalle", "Procedencia"]);
  const bytes = new Uint8Array(buildWorkpaperWorkbookDownload(XLSX, spec));
  assert.ok(bytes.length > 1000);
  // ZIP válido: PK\x03\x04 al inicio.
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const roundTrip = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(roundTrip.SheetNames, ["Resumen", "Detalle", "Procedencia"]);
  const resumen = roundTrip.Sheets.Resumen;
  // Fila 8 = IVA trasladado: B8 suma bases de ventas, C8 suma IVA de ventas, D8 = B8+C8.
  assert.equal(resumen.B8.f, "SUM(B2:B4)");
  assert.equal(resumen.C8.f, "SUM(C2:C4)");
  assert.equal(resumen.D8.f, "B8+C8");
  // Valores en caché en pesos, no en centavos.
  assert.equal(resumen.B8.v, 1000);
  assert.equal(resumen.C8.v, 160);
  assert.equal(resumen.D8.v, 1160);
  // Fila 10 = IVA neto: derivado, con fórmula =C8-C9.
  assert.equal(resumen.C10.f, "C8-C9");
  assert.equal(resumen.C10.v, 120);
  // La fórmula del Resumen coincide con la del motor.
  const engineRow = book.sheet.summary.find((row) => row.id === "output-vat");
  assert.equal(`=${resumen.B8.f}`, engineRow.formulas.base);
  assert.equal(`=${resumen.C8.f}`, engineRow.formulas.iva);
  // El Detalle trae las 11 columnas y los valores en pesos; la compra va en
  // la fila 4 (hay una fila en blanco entre ventas y compras, como en el motor).
  const detalle = roundTrip.Sheets.Detalle;
  assert.equal(detalle.A1.v, "Fecha");
  assert.equal(detalle.C1.v, "Base 0%");
  assert.equal(detalle.G1.v, "Base 16%");
  assert.equal(detalle.I1.v, "Total");
  assert.equal(detalle.G2.v, 1000); // venta A-7, base 16%
  assert.equal(detalle.I2.v, 1160);
  assert.equal(detalle.E4.v, 500); // compra B-3, base 8% en la fila 4
  // La suma del Detalle cuadra con el Resumen (lo que la fórmula produciría).
  const detalleBase16 = detalle.G2.v + detalle.G4.v;
  assert.equal(detalleBase16, resumen.B2.v + resumen.B5.v);
});

test("Bloque 50: las fórmulas del XLSX se evalúan igual que el motor en centavos", () => {
  const book = buildVatBook();
  const spec = buildWorkpaperWorkbookSpec(book);
  const cells = {};
  for (const row of book.sheet.summary) {
    cells[`RESUMEN!B${row.sheetRow}`] = row.values.base;
    cells[`RESUMEN!C${row.sheetRow}`] = row.values.iva;
    cells[`RESUMEN!D${row.sheetRow}`] = row.values.total;
  }
  for (const row of book.sheet.detail) {
    cells[`DETALLE!C${row.sheetRow}`] = row.base0Cents;
    cells[`DETALLE!D${row.sheetRow}`] = row.iva0Cents;
    cells[`DETALLE!E${row.sheetRow}`] = row.base8Cents;
    cells[`DETALLE!F${row.sheetRow}`] = row.iva8Cents;
    cells[`DETALLE!G${row.sheetRow}`] = row.base16Cents;
    cells[`DETALLE!H${row.sheetRow}`] = row.iva16Cents;
    cells[`DETALLE!I${row.sheetRow}`] = row.totalCents;
    cells[`DETALLE!J${row.sheetRow}`] = row.nonCreditableCents;
  }
  for (const sheetSpec of spec.sheets) {
    if (sheetSpec.name !== "Resumen") continue;
    for (const formulaCell of sheetSpec.formulaCells) {
      const evaluated = evaluateFormula(`=${formulaCell.formula}`, cells);
      assert.equal(evaluated.ok, true, formulaCell.formula);
      // El valor en caché (pesos) coincide con la evaluación (centavos / 100).
      assert.equal(formulaCell.value, Number(BigInt(evaluated.valueCents)) / 100, formulaCell.formula);
    }
  }
});

test("Bloque 50: el papel de auditoría lista duplicados, sin clasificar, ajustes, incompletos, no acreditable y tasas", () => {
  const invoices = [
    saleInvoice(),
    saleInvoice({ serieFolio: "A-7-dup" }), // mismo UUID: duplicado
    saleInvoice({ uuid: "44444444-4444-4444-8444-444444444444", serieFolio: "X-1", rfcEmisor: "ZZZ010101ZZZ", rfcReceptor: "YYY010101YYY" }), // sin clasificar
    saleInvoice({ uuid: "55555555-5555-4555-8555-555555555555", serieFolio: "E-1", tipo: "E" }), // ajuste
    saleInvoice({ uuid: "66666666-6666-4666-8666-666666666666", serieFolio: "INC-1", total: undefined }), // incompleto
    purchaseInvoice({ uuid: "77777777-7777-4777-8777-777777777777", serieFolio: "B-9", taxObjectCodes: ["01"] }), // IVA no acreditable
    purchaseInvoice({ uuid: "88888888-8888-4888-8888-888888888888", serieFolio: "B-10", unsupportedTaxRates: ["10%"] }), // tasa no soportada
  ];
  const snapshot = snapshotFixture(invoices);
  const normalized = normalizeCfdiSnapshot(snapshot, { businessRfc: BUSINESS_RFC });
  assert.equal(normalized.ok, true);
  assert.equal(normalized.counts.duplicates, 1);
  assert.equal(normalized.counts.unclassified, 1);
  assert.equal(normalized.counts.adjustments, 1);
  assert.equal(normalized.counts.incomplete, 1);
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const sheet = buildAuditSheet({ normalized, annotated: ruled.rows, periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, true);
  const byId = Object.fromEntries(sheet.sheet.summary.map((row) => [row.id, row]));
  assert.equal(byId["audit-duplicates"].values.total, "1");
  assert.equal(byId["audit-unclassified"].values.total, "1");
  assert.equal(byId["audit-adjustments"].values.total, "1");
  assert.equal(byId["audit-incomplete"].values.total, "1");
  assert.equal(byId["audit-nonCreditable"].values.total, "1");
  assert.equal(byId["audit-unsupportedRate"].values.total, "1");
  assert.equal(byId["audit-total"].values.total, "6");
  assert.ok(sheet.sheet.summary.every((row) => row.matches), "todas las fórmulas cuadran con sus totales");
  assert.equal(sheet.sheet.detail.length, 6);
  assert.equal(sheet.ruleStates.length, 6);
  assert.ok(sheet.warnings.some((warning) => warning.id === "audit_duplicates" && warning.severity === "blocking"));
  // El XLSX de auditoría escribe conteos enteros, no pesos.
  const book = buildWorkpaperBook({
    type: "audit", periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC,
    sheet: sheet.sheet, totals: sheet.totals, warnings: sheet.warnings, ruleStates: sheet.ruleStates,
    sourceSummary: { counts: normalized.counts, periods: 1, sourceIds: 0 }, fingerprint: fingerprintForSnapshot(snapshot),
  });
  const spec = buildWorkpaperWorkbookSpec(book);
  const bytes = buildWorkpaperWorkbookDownload(XLSX, spec);
  const roundTrip = XLSX.read(bytes, { type: "array" });
  const resumen = roundTrip.Sheets.Resumen;
  assert.equal(resumen.B2.v, 1); // duplicados: 1 caso, no $0.01
  assert.equal(resumen.B8.v, 6); // total de hallazgos
  assert.equal(resumen.B2.f, "SUM(Detalle!C2:C2)");
  assert.equal(resumen.A1.v, "Concepto");
  assert.equal(resumen.B1.v, "Casos");
});

test("Bloque 50: el papel de auditoría sin hallazgos muestra ceros, no una limpieza inventada", () => {
  const snapshot = snapshotFixture([saleInvoice(), purchaseInvoice()]);
  const normalized = normalizeCfdiSnapshot(snapshot, { businessRfc: BUSINESS_RFC });
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const sheet = buildAuditSheet({ normalized, annotated: ruled.rows, periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, true);
  assert.equal(sheet.totals.findingsTotal, "0");
  assert.equal(sheet.sheet.detail.length, 0);
  assert.ok(sheet.sheet.summary.every((row) => row.matches));
  assert.ok(sheet.warnings.some((warning) => warning.id === "audit_clean"));
});

test("Bloque 50: el papel de caja separa cobros y pagos, con flujo neto y saldo insoluto", () => {
  const payments = [
    paymentFixture(), // cobro 1160, saldo 0
    paymentFixture({
      uuid: "99999999-9999-4999-8999-999999999999", docRelacionado: "22222222-2222-4222-8222-222222222222",
      fechaPago: "2026-10-26", saldoAnterior: 540, impPagado: 300, saldoInsoluto: 240,
      relationStatus: "matched", formaPago: "03", rfcEmisor: SUPPLIER_RFC, rfcReceptor: BUSINESS_RFC,
    }), // pago 300, saldo 240
    paymentFixture({
      uuid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docRelacionado: "sin-factura",
      fechaPago: "2026-10-27", saldoAnterior: 500, impPagado: 500, saldoInsoluto: 0,
      relationStatus: "unmatched", formaPago: "01",
    }), // cobro sin factura relacionada
  ];
  const snapshot = snapshotFixture([saleInvoice(), purchaseInvoice()], payments);
  const normalizedPayments = normalizePayments(snapshot, { businessRfc: BUSINESS_RFC });
  assert.equal(normalizedPayments.ok, true);
  assert.equal(normalizedPayments.rows.length, 3);
  const sheet = buildCashSheet({ payments: normalizedPayments.rows, unclassified: normalizedPayments.unclassified, excludedCurrencyCount: 0, periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, true);
  const byId = Object.fromEntries(sheet.sheet.summary.map((row) => [row.id, row]));
  assert.equal(byId["cash-inflow"].values.total, "166000"); // 1160 + 500
  assert.equal(byId["cash-outflow"].values.total, "30000");
  assert.equal(byId["cash-net"].values.iva, "136000"); // flujo neto
  assert.equal(byId["cash-pending"].values.total, "24000"); // saldo insoluto
  assert.ok(sheet.sheet.summary.every((row) => row.matches));
  assert.ok(sheet.warnings.some((warning) => warning.id === "cash_unmatched"));
  assert.equal(sheet.totals.paymentCount, 3);
  // El XLSX de caja trae las fórmulas de flujo neto.
  const book = buildWorkpaperBook({
    type: "cash", periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC,
    sheet: sheet.sheet, totals: sheet.totals, warnings: sheet.warnings, ruleStates: sheet.ruleStates,
    sourceSummary: { counts: { invoices: 2, payments: 3 }, periods: 1, sourceIds: 0 }, fingerprint: fingerprintForSnapshot(snapshot),
  });
  const bytes = buildWorkpaperWorkbookDownload(XLSX, buildWorkpaperWorkbookSpec(book));
  const roundTrip = XLSX.read(bytes, { type: "array" });
  const resumen = roundTrip.Sheets.Resumen;
  assert.equal(resumen.C4.f, "D2-D3"); // flujo neto = cobros − pagos
  assert.equal(resumen.C4.v, 1360);
  assert.equal(resumen.B1.v, "Importe");
  assert.equal(resumen.C1.v, "Flujo");
});

test("Bloque 50: el papel de caja sin complementos no se construye", () => {
  const sheet = buildCashSheet({ payments: [], periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, false);
  assert.equal(sheet.error, "sin_filas");
});

test("Bloque 50: la huella cambia cuando cambian los pagos y la persistencia en sesión redondea el libro", () => {
  const snapshotA = snapshotFixture([saleInvoice(), purchaseInvoice()], [paymentFixture()]);
  const snapshotB = snapshotFixture([saleInvoice(), purchaseInvoice()], [paymentFixture({ impPagado: 500 })]);
  assert.notEqual(fingerprintForSnapshot(snapshotA), fingerprintForSnapshot(snapshotB));
  const book = buildVatBook();
  assert.equal(isRestorableWorkpaperBook(book), true);
  assert.equal(isRestorableWorkpaperBook({ sheet: { summary: [] } }), false);
  assert.equal(isRestorableWorkpaperBook({ sheet: { valueLabels: {}, detailColumns: [], metrics: [] } }), true);
  clearWorkpaperBook();
  assert.equal(saveWorkpaperBook(book, { sessionEpoch: 12 }), true);
  const restored = loadWorkpaperBook({ sessionEpoch: 12, fingerprint: book.fingerprint });
  assert.equal(restored.type, "vat");
  assert.equal(restored.sheet.valueLabels.base, "Base");
  assert.equal(Array.isArray(restored.sheet.detailColumns), true);
  assert.equal(loadWorkpaperBook({ sessionEpoch: 13, fingerprint: book.fingerprint }), null);
  clearWorkpaperBook();
  assert.equal(loadWorkpaperBook({ sessionEpoch: 12, fingerprint: book.fingerprint }), null);
});

test("Bloque 50: describeCfdiSnapshot sigue contando pagos para el papel de caja", () => {
  const described = describeCfdiSnapshot(snapshotFixture([saleInvoice()], [paymentFixture()]));
  assert.equal(described.invoiceCount, 1);
  assert.equal(described.paymentCount, 1);
});
