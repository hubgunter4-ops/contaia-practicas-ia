import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMoney } from "../src/journal/money.js";
import { aggregateDiotRecords, checkGlobalLimits, summarizeGlobalEligibility } from "../src/diot/aggregator.js";
import { buildDiotReviewCsv, buildDiotReviewJson } from "../src/diot/exporter.js";
import { DIOT_REVIEW_SCHEMA } from "../src/diot/schema.js";
import { buildDiotSources } from "../src/diot/sources.js";
import { validateDiotPreparation } from "../src/diot/validation.js";
import { acceptCfdiHandoff, diotState, renderDiotWorkspace, resetDiotWorkspace } from "../src/diot/workspace.js";

function invoiceFixture(overrides = {}) {
  return {
    uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", tipo: "I", serieFolio: "A-100", fecha: "2025-03-10T12:00:00",
    rfcEmisor: "AAA010101AAA", nombreEmisor: "Proveedor de prueba", rfcReceptor: "BBB010101BBB", nombreReceptor: "Empresa de prueba",
    moneda: "MXN", subtotal: 1000, descuento: 0, iva16: 160, ivaRetenido: 0, total: 1160, ...overrides,
  };
}

function recordFrom(source, overrides = {}) {
  return {
    ...source,
    thirdParty: { type: "national", identifier: "AAA010101AAA", name: "Proveedor de prueba", country: "", nationality: "" },
    operationType: "goods", category: "taxable", currency: "MXN", excluded: false, exclusionReason: "", duplicate: false,
    quality: "manual_confirmed", globalAcknowledged: false,
    amounts: {
      base: normalizeMoney("1000.00", "MXN", { quality: "manual_confirmed" }),
      ivaTransferred: normalizeMoney("160.00", "MXN", { quality: "manual_confirmed" }),
      ivaWithheld: null,
    },
    warnings: [],
    ...overrides,
  };
}

function globalRecord(source, baseMinor, overrides = {}) {
  return recordFrom(source, {
    thirdParty: { type: "global", identifier: "", name: "", country: "", nationality: "" },
    amounts: {
      base: normalizeMoney(baseMinor, "MXN", { quality: "manual_confirmed" }),
      ivaTransferred: normalizeMoney("160.00", "MXN", { quality: "manual_confirmed" }),
      ivaWithheld: null,
    },
    ...overrides,
  });
}

const completeContext = Object.freeze({ period: "2025-03", taxpayerType: "moral", companyRole: "receiver", currency: "MXN" });

test("fila global sin reconocimiento bloquea la descarga como antes", () => {
  const source = buildDiotSources({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } })[0];
  const record = globalRecord(source, "1000.00", { globalAcknowledged: false });
  const result = validateDiotPreparation({ records: [record], context: completeContext, schema: DIOT_REVIEW_SCHEMA });
  const codes = result.errors.map((item) => item.code);
  assert.ok(codes.includes("global_not_determinable"));
  assert.equal(result.canDownload, false);
  assert.equal(summarizeGlobalEligibility([record], DIOT_REVIEW_SCHEMA.globalRule).status, "not_determinable");
});

test("fila global con reconocimiento y dentro de límites permite descargar", () => {
  const [first, second] = buildDiotSources({ analysis: { facturas: [invoiceFixture(), invoiceFixture({ uuid: "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee", serieFolio: "A-200", subtotal: 20000, iva16: 3200, total: 23200 })], pagos: [], conceptos: [] } });
  const global = globalRecord(first, "1000.00", { globalAcknowledged: true });
  const national = recordFrom(second, { amounts: { base: normalizeMoney("20000.00", "MXN", { quality: "manual_confirmed" }), ivaTransferred: normalizeMoney("3200.00", "MXN", { quality: "manual_confirmed" }), ivaWithheld: null } });
  const result = validateDiotPreparation({ records: [global, national], context: completeContext, schema: DIOT_REVIEW_SCHEMA });
  assert.deepEqual(result.errors, []);
  assert.equal(result.canDownload, true);
  assert.equal(summarizeGlobalEligibility([global, national], DIOT_REVIEW_SCHEMA.globalRule).status, "acknowledged");
});

test("fila global fuera del límite por proveedor bloquea con motivo", () => {
  const [first, second] = buildDiotSources({ analysis: { facturas: [invoiceFixture(), invoiceFixture({ uuid: "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee", serieFolio: "A-200", subtotal: 600000, iva16: 96000, total: 696000 })], pagos: [], conceptos: [] } });
  const global = globalRecord(first, "60000.00", { globalAcknowledged: true });
  const national = recordFrom(second, { amounts: { base: normalizeMoney("600000.00", "MXN", { quality: "manual_confirmed" }), ivaTransferred: normalizeMoney("96000.00", "MXN", { quality: "manual_confirmed" }), ivaWithheld: null } });
  const result = validateDiotPreparation({ records: [global, national], context: completeContext, schema: DIOT_REVIEW_SCHEMA });
  const codes = result.errors.map((item) => item.code);
  assert.ok(codes.includes("global_limit_exceeded"));
  assert.ok(!codes.includes("global_share_exceeded"));
  assert.match(result.errors.find((item) => item.code === "global_limit_exceeded").message, /50,000/);
  assert.equal(result.canDownload, false);
  assert.equal(summarizeGlobalEligibility([global, national], DIOT_REVIEW_SCHEMA.globalRule).status, "over_limit");
});

test("total global por encima del 10% del periodo bloquea con motivo", () => {
  const [first, second] = buildDiotSources({ analysis: { facturas: [invoiceFixture(), invoiceFixture({ uuid: "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee", serieFolio: "A-200", subtotal: 5000, iva16: 800, total: 5800 })], pagos: [], conceptos: [] } });
  const global = globalRecord(first, "1000.00", { globalAcknowledged: true });
  const national = recordFrom(second, { amounts: { base: normalizeMoney("5000.00", "MXN", { quality: "manual_confirmed" }), ivaTransferred: normalizeMoney("800.00", "MXN", { quality: "manual_confirmed" }), ivaWithheld: null } });
  const result = validateDiotPreparation({ records: [global, national], context: completeContext, schema: DIOT_REVIEW_SCHEMA });
  const codes = result.errors.map((item) => item.code);
  assert.ok(codes.includes("global_share_exceeded"));
  assert.ok(!codes.includes("global_limit_exceeded"));
  assert.match(result.errors.find((item) => item.code === "global_share_exceeded").message, /10%/);
  assert.equal(result.canDownload, false);
});

test("los límites globales se calculan sobre filas incluidas y reconocidas", () => {
  const [first] = buildDiotSources({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } });
  const global = globalRecord(first, "1000.00", { globalAcknowledged: true });
  const limits = checkGlobalLimits([global], DIOT_REVIEW_SCHEMA.globalRule);
  assert.equal(limits.candidates.length, 1);
  assert.equal(limits.acknowledged.length, 1);
  assert.equal(limits.totalBaseMinor, 100000);
  assert.equal(limits.globalBaseMinor, 100000);
  assert.equal(limits.shareExceeded, true);
  assert.equal(limits.overLimitSourceIds.size, 0);
});

test("CSV y JSON excluyen las mismas filas y el JSON conserva el conteo", () => {
  const source = buildDiotSources({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } })[0];
  const included = recordFrom(source);
  const excluded = recordFrom(source, { sourceId: "diot-cfdi:excluida", excluded: true, exclusionReason: "Fuera de alcance" });
  const csv = buildDiotReviewCsv({ records: [included, excluded], context: completeContext, schema: DIOT_REVIEW_SCHEMA, generatedAt: "2025-03-31T12:00:00.000Z" });
  const json = JSON.parse(buildDiotReviewJson({ records: [included, excluded], context: completeContext, schema: DIOT_REVIEW_SCHEMA, validation: { errors: [], warnings: [] }, generatedAt: "2025-03-31T12:00:00.000Z" }));
  const csvDataRows = csv.split("\n").filter((line) => line && !line.startsWith("#")).slice(1);
  assert.equal(csvDataRows.length, 1);
  assert.equal(csv.includes("diot-cfdi:excluida"), false);
  assert.equal(json.rows.length, 1);
  assert.equal(json.rows[0].sourceId, included.sourceId);
  assert.equal(json.excludedCount, 1);
});

test("agrupar no fragmenta por calidad y la conserva como bandera", () => {
  const source = buildDiotSources({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } })[0];
  const first = recordFrom(source);
  const second = recordFrom(source, { sourceId: "diot-cfdi:otra", quality: "derived_from_number" });
  const groups = aggregateDiotRecords([first, second]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].quality, "manual_confirmed");
  assert.equal(groups[0].evidence.length, 2);
});

test("sourceId es estable por UUID aunque cambie el filtro", () => {
  const target = invoiceFixture();
  const pago = invoiceFixture({ uuid: "cccccccc-cccc-cccc-dddd-eeeeeeeeeeee", tipo: "P", serieFolio: "P-1" });
  const other = invoiceFixture({ uuid: "dddddddd-dddd-cccc-dddd-eeeeeeeeeeee", serieFolio: "A-200" });
  const [withFilter] = buildDiotSources({ analysis: { facturas: [pago, target, other], pagos: [], conceptos: [] } });
  const [alone] = buildDiotSources({ analysis: { facturas: [target], pagos: [], conceptos: [] } });
  assert.equal(withFilter.sourceId, alone.sourceId);
  assert.equal(alone.sourceId, "diot-cfdi:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
});

test("dos CFDI con el mismo UUID quedan como fuentes distintas y marcados duplicados", () => {
  const duplicate = invoiceFixture();
  const sources = buildDiotSources({ analysis: { facturas: [duplicate, { ...duplicate, tipo: "E", serieFolio: "E-200" }], pagos: [], conceptos: [] } });
  assert.equal(sources.length, 2);
  assert.notEqual(sources[0].sourceId, sources[1].sourceId);
  assert.equal(sources[0].duplicate, true);
  assert.equal(sources[1].duplicate, true);
});

test("fecha del CFDI fuera del periodo declarado da error", () => {
  const source = buildDiotSources({ analysis: { facturas: [invoiceFixture({ fecha: "2025-04-02T12:00:00" })], pagos: [], conceptos: [] } })[0];
  const record = recordFrom(source);
  const result = validateDiotPreparation({ records: [record], context: completeContext, schema: DIOT_REVIEW_SCHEMA });
  const codes = result.errors.map((item) => item.code);
  assert.ok(codes.includes("date_outside_period"));
  assert.equal(result.canDownload, false);
});

test("entrada directa con análisis vivo muestra las fuentes", () => {
  resetDiotWorkspace();
  diotState.activeStep = "sources";
  const html = renderDiotWorkspace({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } });
  assert.equal(diotState.sources.length, 1);
  assert.match(html, /CFDI A-100/);
  assert.equal(html.includes("No hay CFDI I/E seleccionables"), false);
  resetDiotWorkspace();
});

test("sin análisis la vista vacía enlaza al Analizador CFDI", () => {
  resetDiotWorkspace();
  diotState.activeStep = "sources";
  const html = renderDiotWorkspace();
  assert.equal(diotState.sources.length, 0);
  assert.match(html, /No hay CFDI I\/E seleccionables/);
  assert.match(html, /Abrir Analizador CFDI/);
  resetDiotWorkspace();
});

test("el handoff queda como respaldo sin análisis vivo y el vivo manda con análisis", () => {
  resetDiotWorkspace();
  const live = { facturas: [invoiceFixture({ uuid: "eeeeeeee-eeee-cccc-dddd-eeeeeeeeeeee", serieFolio: "A-300" })], pagos: [], conceptos: [] };
  const handoff = { facturas: [invoiceFixture()], pagos: [], conceptos: [] };
  assert.equal(acceptCfdiHandoff({ analysis: handoff, target: "diot", sourceIds: ["diot-cfdi:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"] }), true);
  renderDiotWorkspace();
  assert.equal(diotState.sources.length, 1);
  assert.match(diotState.sources[0].label, /A-100/);
  renderDiotWorkspace({ analysis: live });
  assert.equal(diotState.sources.length, 1);
  assert.match(diotState.sources[0].label, /A-300/);
  resetDiotWorkspace();
});

test("la fila global muestra su checkbox de reconocimiento en la clasificación", () => {
  resetDiotWorkspace();
  renderDiotWorkspace({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } });
  diotState.selectedSourceIds = [diotState.sources[0].sourceId];
  diotState.overrides[diotState.sources[0].sourceId] = { thirdPartyType: "global" };
  diotState.activeStep = "classify";
  const classify = renderDiotWorkspace({ analysis: { facturas: [invoiceFixture()], pagos: [], conceptos: [] } });
  assert.match(classify, /data-diot-global-ack/);
  assert.match(classify, /Confirmo que esta operación es de proveedor global/);
  resetDiotWorkspace();
});
