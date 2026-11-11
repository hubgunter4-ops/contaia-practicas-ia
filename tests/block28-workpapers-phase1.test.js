import test from "node:test";
import assert from "node:assert/strict";
import { buildCfdiSourceSnapshot, CapabilityExpiredError, createSourceCapabilityBroker } from "../src/app/source-capabilities.js";
import { buildWorkpaperBook, confirmWorkpaperBook, parseWorkpaperBook, serializeWorkpaperBook, WORKPAPER_BOOK_VERSION } from "../src/workpapers/book.js";
import { buildWorkpapersDemo, WORKPAPER_DEMO_PERIODS } from "../src/workpapers/demo-data.js";
import { buildVatSheet } from "../src/workpapers/engine.js";
import { evaluateFormula, verifyCellFormula } from "../src/workpapers/formulas.js";
import { applyVatRules, VAT_RULES } from "../src/workpapers/rules.js";
import { decimalToCents, describeCfdiSnapshot, fingerprintForSnapshot, isValidBusinessRfc, normalizeBusinessRfc, normalizeCfdiSnapshot } from "../src/workpapers/sources.js";
import { clearWorkpaperBook, loadWorkpaperBook, saveWorkpaperBook } from "../src/workpapers/store.js";

const BUSINESS_RFC = "AAA010101AAA";
const CUSTOMER_RFC = "BBB010101BBB";
const SUPPLIER_RFC = "CCC010101CCC";

function saleInvoice(overrides = {}) {
  return {
    tipo: "I",
    uuid: "11111111-1111-4111-8111-111111111111",
    serieFolio: "A-7",
    fecha: "2026-10-15",
    moneda: "MXN",
    rfcEmisor: BUSINESS_RFC,
    rfcReceptor: CUSTOMER_RFC,
    subtotal: 1000,
    total: 1160,
    baseIva16: 1000,
    iva16: 160,
    baseIva8: 0,
    iva8: 0,
    baseIva0: 0,
    iva0: 0,
    ieps: 0,
    taxBaseKnown: { zero: true, eight: true, sixteen: true },
    taxObjectCodes: ["02"],
    unsupportedTaxRates: [],
    ...overrides,
  };
}

function purchaseInvoice(overrides = {}) {
  return {
    tipo: "I",
    uuid: "22222222-2222-4222-8222-222222222222",
    serieFolio: "B-3",
    fecha: "2026-10-20",
    moneda: "MXN",
    rfcEmisor: SUPPLIER_RFC,
    rfcReceptor: BUSINESS_RFC,
    subtotal: 500,
    total: 540,
    baseIva16: 0,
    iva16: 0,
    baseIva8: 500,
    iva8: 40,
    baseIva0: 0,
    iva0: 0,
    ieps: 0,
    taxBaseKnown: { zero: true, eight: true, sixteen: true },
    taxObjectCodes: ["02"],
    unsupportedTaxRates: [],
    ...overrides,
  };
}

function snapshotFixture(invoices = [saleInvoice(), purchaseInvoice()], payments = []) {
  return {
    schemaVersion: "cfdi-source-handoff-v1",
    target: "workpapers",
    sourceIds: [],
    counts: { invoices: invoices.length, payments: payments.length },
    analysis: { facturas: invoices, pagos: payments, conceptos: [] },
  };
}

function buildRealBook({ periodId = "all", currency = "MXN", invoices } = {}) {
  const snapshot = snapshotFixture(invoices);
  const normalized = normalizeCfdiSnapshot(snapshot, { businessRfc: BUSINESS_RFC });
  assert.equal(normalized.ok, true);
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const sheet = buildVatSheet({ rows: ruled.rows, periodId, cutoff: "31/10/2026", currency, businessRfc: BUSINESS_RFC });
  assert.equal(sheet.ok, true);
  const warnings = [...ruled.warnings, ...sheet.warnings];
  return buildWorkpaperBook({
    type: "vat", period: periodId, periodId, cutoff: "31/10/2026", currency, businessRfc: BUSINESS_RFC,
    sheet: sheet.sheet, totals: sheet.totals, warnings, ruleStates: ruled.ruleStates,
    sourceSummary: { invoices: normalized.counts.invoices, rows: normalized.counts.rows },
    fingerprint: fingerprintForSnapshot(snapshot),
  });
}

// ---------------------------------------------------------------- fórmulas

test("fórmulas: SUM, rangos y aritmética en centavos enteros", () => {
  const cells = { "DETALLE!C2": "100000", "DETALLE!C3": "50000", "RESUMEN!B7": "1209931" };
  assert.deepEqual(evaluateFormula("=SUM(Detalle!C2:C3)", cells), { ok: true, valueCents: "150000" });
  assert.deepEqual(evaluateFormula("=B7-B8", { B7: "2542345", B8: "1332414" }), { ok: true, valueCents: "1209931" });
  assert.deepEqual(evaluateFormula("=B7*2", { B7: "100" }), { ok: true, valueCents: "200" });
  assert.deepEqual(evaluateFormula("=B7/3", { B7: "100" }), { ok: true, valueCents: "33" });
  assert.deepEqual(evaluateFormula("=(B7-B8)/2", { B7: "101", B8: "1" }), { ok: true, valueCents: "50" });
  assert.deepEqual(evaluateFormula("=SUM(Detalle!C2:C3)", {}).error, "referencia_desconocida");
});

test("fórmulas: rechaza funciones fuera de la lista blanca y errores de sintaxis", () => {
  assert.equal(evaluateFormula("=PROMEDIO(B2:B3)", { B2: "1", B3: "2" }).error, "funcion_no_permitida");
  assert.equal(evaluateFormula("B7-B8", { B7: "1", B8: "2" }).error, "formula_sin_igual");
  assert.equal(evaluateFormula("=B7/0", { B7: "1" }).error, "division_por_cero");
  assert.equal(evaluateFormula("=B7+", { B7: "1" }).error, "formula_no_valida");
  assert.equal(evaluateFormula("=SUM(Hoja!A1:A0)", {}).error, "rango_no_valido");
  assert.equal(evaluateFormula("=1/0", {}).error, "division_por_cero");
});

test("fórmulas: verifyCellFormula detecta cuando fórmula ≠ total mostrado", () => {
  assert.equal(verifyCellFormula({ formula: "=B7-B8", valueCents: "1209931", cells: { B7: "2542345", B8: "1332414" } }).matches, true);
  const mismatch = verifyCellFormula({ formula: "=B7-B8", valueCents: "1417200", cells: { B7: "2542345", B8: "1332414" } });
  assert.equal(mismatch.matches, false);
  assert.equal(mismatch.evaluatedCents, "1209931");
});

// ---------------------------------------------------------------- fuentes

test("fuentes: decimalToCents redondea mitad hacia arriba y absorbe artefactos de float", () => {
  assert.deepEqual(decimalToCents(160.00000000000003), { cents: "16000", rounded: false });
  assert.deepEqual(decimalToCents("10.005"), { cents: "1001", rounded: true });
  assert.deepEqual(decimalToCents("1000"), { cents: "100000", rounded: false });
  assert.deepEqual(decimalToCents(-12.345), { cents: "-1235", rounded: true });
  assert.equal(decimalToCents("no-numerico"), null);
  assert.equal(decimalToCents(null), null);
});

test("fuentes: RFC de empresa válido de 12–13 caracteres, con normalización a mayúsculas", () => {
  assert.equal(isValidBusinessRfc("AAA010101AAA"), true);
  assert.equal(isValidBusinessRfc("AAAA010101AAA"), true);
  assert.equal(isValidBusinessRfc("aaa010101aaa"), true);
  assert.equal(isValidBusinessRfc("AAA010101AA"), false);
  assert.equal(isValidBusinessRfc("AAA010101AAAA"), false);
  assert.equal(normalizeBusinessRfc(" aaa010101aaa "), "AAA010101AAA");
  assert.equal(normalizeBusinessRfc("no-es-rfc"), "");
});

test("fuentes: describeCfdiSnapshot cuenta por tipo, periodos y monedas sin pedir el RFC", () => {
  const described = describeCfdiSnapshot(snapshotFixture([saleInvoice(), purchaseInvoice(), { ...purchaseInvoice(), tipo: "E", uuid: "33333333-3333-4333-8333-333333333333" }]));
  assert.equal(described.invoiceCount, 3);
  assert.deepEqual(described.typeCounts, { I: 2, E: 1, P: 0 });
  assert.deepEqual(described.periods.map((period) => period.id), ["2026-10"]);
  assert.deepEqual(described.currencies, ["MXN"]);
});

test("fuentes: normalizeCfdiSnapshot separa ventas y compras por RFC y excluye duplicados, notas y filas incompletas", () => {
  const duplicate = saleInvoice();
  const incomplete = purchaseInvoice({ uuid: "44444444-4444-4444-8444-444444444444", total: null });
  const foreign = purchaseInvoice({ uuid: "55555555-5555-4555-8555-555555555555", rfcEmisor: "DDD010101DDD", rfcReceptor: "EEE010101EEE" });
  const creditNote = purchaseInvoice({ tipo: "E", uuid: "66666666-6666-4666-8666-666666666666" });
  const normalized = normalizeCfdiSnapshot(
    snapshotFixture([saleInvoice(), duplicate, purchaseInvoice(), incomplete, foreign, creditNote]),
    { businessRfc: BUSINESS_RFC },
  );
  assert.equal(normalized.ok, true);
  assert.equal(normalized.rows.length, 2);
  assert.equal(normalized.rows.find((row) => row.side === "sale").totalCents, "116000");
  assert.equal(normalized.rows.find((row) => row.side === "purchase").totalCents, "54000");
  assert.equal(normalized.counts.duplicates, 1);
  assert.equal(normalized.counts.adjustments, 1);
  assert.equal(normalized.counts.unclassified, 1);
  assert.equal(normalized.counts.incomplete, 1);
  assert.equal(normalized.incompleteRows.length, 1);
  assert.deepEqual(normalized.incompleteRows[0].missing, ["total"]);
});

test("fuentes: sin RFC de empresa no se normaliza nada", () => {
  const normalized = normalizeCfdiSnapshot(snapshotFixture(), { businessRfc: "" });
  assert.equal(normalized.ok, false);
  assert.equal(normalized.error, "falta_rfc_empresa");
  assert.equal(normalized.rows, undefined);
});

// ---------------------------------------------------------------- reglas

test("reglas: IVA no acreditable cuando la base es desconocida o el objeto no es 02", () => {
  const unknownBase = purchaseInvoice({ taxBaseKnown: { zero: true, eight: false, sixteen: true } });
  const wrongObject = purchaseInvoice({ uuid: "77777777-7777-4777-8777-777777777777", taxObjectCodes: ["01"] });
  const normalized = normalizeCfdiSnapshot(snapshotFixture([saleInvoice(), unknownBase, wrongObject]), { businessRfc: BUSINESS_RFC });
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const purchases = ruled.rows.filter((row) => row.side === "purchase");
  assert.equal(purchases.every((row) => row.creditable["8"] === false), true);
  assert.equal(ruled.warnings.some((warning) => warning.id === "vat-non-creditable"), true);
  assert.equal(ruled.ruleStates.length, VAT_RULES.length);
  assert.equal(ruled.ruleStates.every((rule) => rule.status === "applied"), true);
});

test("reglas: tasa no soportada es advertencia bloqueante", () => {
  const unsupported = purchaseInvoice({ unsupportedTaxRates: ["0.10"] });
  const normalized = normalizeCfdiSnapshot(snapshotFixture([saleInvoice(), unsupported]), { businessRfc: BUSINESS_RFC });
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  const blocking = ruled.warnings.find((warning) => warning.id === "vat-unsupported-rate");
  assert.ok(blocking);
  assert.equal(blocking.severity, "blocking");
});

// ---------------------------------------------------------------- motor

test("motor: papel vat con factura I $1,000 + IVA 16% y compra con IVA 8% cuadra a centavos", () => {
  const book = buildRealBook();
  assert.equal(book.totals.outputVat, "16000");
  assert.equal(book.totals.inputVat, "4000");
  assert.equal(book.totals.netVat, "12000");
  assert.equal(book.totals.salesTotal, "116000");
  assert.equal(book.totals.purchasesTotal, "54000");
  assert.equal(book.totals.invoiceCount, 2);
  // Cada fila del Resumen tiene fórmula evaluada que coincide con su total.
  for (const row of book.sheet.summary) {
    assert.equal(row.matches, true, `Resumen ${row.id} no coincide`);
    assert.ok(row.formulas.total);
    assert.ok(row.provenance.source);
    assert.equal(row.provenance.count > 0, true);
  }
  const netRow = book.sheet.summary.find((row) => row.id === "net-vat");
  assert.equal(netRow.formulas.iva, "=C8-C9");
  assert.equal(netRow.values.iva, "12000");
  // Procedencia por celda en el libro.
  assert.equal(book.provenance.length, book.sheet.summary.length);
  assert.ok(book.provenance.every((cell) => cell.cell.startsWith("Resumen!D") && cell.totalCents));
});

test("motor: IVA 0% suma base sin IVA y no mezcla monedas", () => {
  const zeroRated = purchaseInvoice({
    uuid: "88888888-8888-4888-8888-888888888888",
    baseIva0: 700, iva0: 0, baseIva8: 0, iva8: 0, subtotal: 700, total: 700,
  });
  const usdSale = saleInvoice({ uuid: "99999999-9999-4999-8999-999999999999", moneda: "USD", subtotal: 2000, total: 2320, baseIva16: 2000, iva16: 320 });
  const book = buildRealBook({ invoices: [saleInvoice(), purchaseInvoice(), zeroRated, usdSale] });
  assert.equal(book.totals.outputVat, "16000");
  assert.equal(book.totals.inputVat, "4000");
  assert.equal(book.totals.invoiceCount, 3);
  const purchases0 = book.sheet.summary.find((row) => row.id === "purchases-0");
  assert.equal(purchases0.values.base, "70000");
  assert.equal(purchases0.values.iva, "0");
  const usdBook = buildRealBook({ currency: "USD", invoices: [saleInvoice(), purchaseInvoice(), zeroRated, usdSale] });
  assert.equal(usdBook.totals.outputVat, "32000");
  assert.equal(usdBook.totals.invoiceCount, 1);
});

test("motor: sin filas para el periodo o la moneda devuelve sin_filas, sin ceros", () => {
  const normalized = normalizeCfdiSnapshot(snapshotFixture(), { businessRfc: BUSINESS_RFC });
  const ruled = applyVatRules(normalized.rows, { counts: normalized.counts });
  assert.deepEqual(buildVatSheet({ rows: ruled.rows, periodId: "2026-09", cutoff: "30/09/2026", currency: "MXN", businessRfc: BUSINESS_RFC }), { ok: false, error: "sin_filas" });
  assert.deepEqual(buildVatSheet({ rows: [], periodId: "all", cutoff: "31/10/2026", currency: "MXN", businessRfc: BUSINESS_RFC }), { ok: false, error: "sin_filas" });
});

test("motor: IVA no acreditable no entra al IVA acreditable", () => {
  const unknownBase = purchaseInvoice({ taxBaseKnown: { zero: true, eight: false, sixteen: true } });
  const book = buildRealBook({ invoices: [saleInvoice(), unknownBase] });
  assert.equal(book.totals.inputVat, "0");
  assert.equal(book.totals.netVat, "16000");
  assert.ok(book.warnings.some((warning) => warning.id === "vat-non-creditable"));
  assert.equal(book.status, "needs_review");
});

// ---------------------------------------------------------------- libro y tienda

test("libro: serialización workpaper-book-v1 y estados draft/needs_review/ready", () => {
  const book = buildRealBook();
  assert.equal(book.schemaVersion, WORKPAPER_BOOK_VERSION);
  assert.equal(book.status, "draft");
  assert.equal(book.confirmed, false);
  const parsed = parseWorkpaperBook(serializeWorkpaperBook(book));
  assert.equal(parsed.id, book.id);
  assert.equal(parsed.totals.netVat, "12000");
  assert.equal(parseWorkpaperBook("no-json"), null);
  assert.equal(parseWorkpaperBook(JSON.stringify({ schemaVersion: "otra-v1", id: "x", sheet: {}, totals: {}, warnings: [] })), null);

  const confirmed = confirmWorkpaperBook(book);
  assert.equal(confirmed.status, "ready");
  assert.equal(confirmed.confirmed, true);

  const withWarnings = buildRealBook({ invoices: [saleInvoice(), purchaseInvoice({ taxBaseKnown: { zero: true, eight: false, sixteen: true } })] });
  assert.equal(withWarnings.status, "needs_review");
  const confirmedWithWarnings = confirmWorkpaperBook(withWarnings);
  assert.equal(confirmedWithWarnings.status, "needs_review");
  assert.equal(confirmedWithWarnings.confirmedWithWarnings, true);
});

test("tienda: el papel sobrevive en la sesión con la misma huella y expira al cambiar de sesión", () => {
  clearWorkpaperBook();
  const book = buildRealBook();
  assert.equal(saveWorkpaperBook(book, { sessionEpoch: 12 }), true);
  const restored = loadWorkpaperBook({ sessionEpoch: 12, fingerprint: book.fingerprint });
  assert.equal(restored?.id, book.id);
  assert.equal(restored?.totals.netVat, "12000");
  assert.equal(loadWorkpaperBook({ sessionEpoch: 13, fingerprint: book.fingerprint }), null);
  assert.equal(loadWorkpaperBook({ sessionEpoch: 12, fingerprint: "00000000" }), null);
  clearWorkpaperBook();
  assert.equal(loadWorkpaperBook({ sessionEpoch: 12, fingerprint: book.fingerprint }), null);
  assert.equal(saveWorkpaperBook({ ...book, fingerprint: "" }, { sessionEpoch: 12 }), false);
});

// ---------------------------------------------------------------- handoff

test("handoff: workpapers es destino permitido, recibe pagos y rechaza XML crudo", () => {
  const analysis = {
    facturas: [{ ...saleInvoice(), xml: "no debe viajar" }],
    pagos: [{ uuid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", tipo: "P", fechaPago: "2026-10-16", moneda: "MXN", montoPago: "1160.00" }],
  };
  const snapshot = buildCfdiSourceSnapshot(analysis, "workpapers");
  assert.equal(snapshot.analysis.facturas.length, 1);
  assert.equal(snapshot.analysis.pagos.length, 1);
  assert.equal(JSON.stringify(snapshot).includes("no debe viajar"), false);

  // El rechazo explícito de claves prohibidas vive en la validación del
  // snapshot recibido (el builder ya elimina el XML con pick).
  assert.throws(() => describeCfdiSnapshot({ analysis: { facturas: [{ xml: "<cfdi:Comprobante/>" }], pagos: [] } }), /propiedad no permitida/i);
  assert.throws(() => buildCfdiSourceSnapshot(analysis, "nora"), /Destino CFDI no permitido/);
});

test("handoff: la lease de workpapers es de un solo uso y expira al cambiar de sesión", () => {
  const analysis = { facturas: [saleInvoice()], pagos: [] };
  const broker = createSourceCapabilityBroker();
  broker.registerSourceProvider("cfdi", ({ target }) => buildCfdiSourceSnapshot(analysis, target));
  const lease = broker.request({ target: "workpapers", explicitUserAction: true });
  const snapshot = broker.consume(lease.token, { target: "workpapers" });
  assert.equal(snapshot.analysis.facturas.length, 1);
  assert.throws(() => broker.consume(lease.token, { target: "workpapers" }), CapabilityExpiredError);

  const lease2 = broker.request({ target: "workpapers", explicitUserAction: true });
  broker.advanceSessionEpoch("user-change");
  assert.throws(() => broker.consume(lease2.token, { target: "workpapers" }), CapabilityExpiredError);
});

// ---------------------------------------------------------------- demo corregida (P1-2)

test("demo corregida: IVA neto = trasladado − acreditable en todos los periodos", () => {
  for (const period of WORKPAPER_DEMO_PERIODS) {
    const demo = buildWorkpapersDemo(period.id);
    const salesRow = demo.workbook.rows.find((row) => row.concept === "Ventas gravadas 16%");
    const purchasesRow = demo.workbook.rows.find((row) => row.concept === "Compras gravadas 16%");
    const netRow = demo.workbook.rows.find((row) => row.concept === "IVA neto estimado");
    const outputVat = salesRow.tax;
    const inputVat = purchasesRow.tax;
    const netVat = Math.round((outputVat - inputVat) * 100) / 100;
    assert.equal(netRow.tax, netVat, `IVA neto de ${period.id} no cuadra`);
    assert.equal(netRow.total, netVat);
    assert.equal(netRow.formula, "=C7-C8");
    const metric = demo.metrics.find((item) => item.label === "IVA neto estimado");
    assert.equal(metric.value, netVat);
    // La fórmula evalúa al total mostrado.
    const evaluated = evaluateFormula(netRow.formula, {
      C7: String(Math.round(outputVat * 100)),
      C8: String(Math.round(inputVat * 100)),
    });
    assert.deepEqual(evaluated, { ok: true, valueCents: String(Math.round(netVat * 100)) });
  }
});
