import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import XLSX from "xlsx";
import {
  EXAMPLE_REQUIRES,
  FIELDS,
  TEMPLATES,
  TPL_REQUIRES,
  buildNoraProposalPrompt,
  buildTableAoa,
  buildTableCsv,
  cellValue,
  computeTotals,
  computeValidations,
  fileBase,
  filterRowsByPeriod,
  matchesUploaded,
  noraPropose,
  parseNoraProposal,
  periodLabelFor,
  periodOptions,
  resolveTitle,
  rowsFromCfdiAnalysis,
  rowsFromJournalDrafts,
  rowsFromLedgerEntries,
  rowsFromReconciliationResults,
  sheetCols,
  uploadedFields,
} from "../src/tablas-hibrido/table.js";
import {
  buildTablasHibridoWorkbookDownload,
  buildTablasHibridoWorkbookSpec,
} from "../src/tablas-hibrido/excel.js";
import {
  TABLAS_HIBRIDO_SESSION_KEY,
  buildTablasHibridoSessionPayload,
  loadTablasHibridoSession,
  parseTablasHibridoSessionPayload,
  pickTablasHibridoState,
  saveTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";
import { TOOL_DEFINITIONS, toolById } from "../src/tools/catalog.js";
import { TOOL_KEY_MAP, stateKeyForCatalogId, usageKeyForCatalogId } from "../src/tools/tool-keys.js";
import { USAGE_TOOL_KEYS } from "../src/usage/usage.js";
import { TOOL_STATE_KEYS } from "../src/app/tool-state-store.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

// ---------- Correlación: CFDI ----------

test("rowsFromCfdiAnalysis construye una fila por factura con IVA sumado", () => {
  const rows = rowsFromCfdiAnalysis({
    facturas: [
      { uuid: "U1", fecha: "2026-11-05T10:00:00", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 1000, iva16: 160, iva8: null, iva0: null, total: 1160, formaPagoCode: "03" },
      { uuid: "U2", fecha: "2026-10-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "CCC030303CCC", subtotal: 500, iva16: 80, total: 580 },
    ],
    conceptos: [{ uuid: "U1", descripcion: "Venta mostrador" }],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].mes, "2026-11");
  assert.equal(rows[0].emisor, "AAA010101AAA");
  assert.equal(rows[0].receptor, "BBB020202BBB");
  assert.equal(rows[0].concepto, "Venta mostrador");
  assert.equal(rows[0].formaPago, "03");
  assert.equal(rows[0].iva, 160);
  assert.equal(rows[0].total, 1160);
  assert.equal(rows[1].mes, "2026-10");
  assert.equal(rows[1].iva, 80);
});

test("rowsFromCfdiAnalysis sin análisis devuelve lista vacía (nunca inventa)", () => {
  assert.deepEqual(rowsFromCfdiAnalysis(null), []);
  assert.deepEqual(rowsFromCfdiAnalysis({}), []);
  assert.deepEqual(rowsFromCfdiAnalysis({ facturas: "no" }), []);
});

// ---------- Correlación: Pólizas (diario) ----------

test("rowsFromJournalDrafts convierte líneas en filas Debe/Haber con etiqueta de cuenta", () => {
  const drafts = [{
    draftId: "d1",
    period: "2026-11",
    createdAt: "2026-11-10T08:00:00",
    lines: [
      { lineId: "l1", accountId: "101-BANCO", side: "debit", amount: { minor: "116000", scale: 2 }, concept: "Cobro" },
      { lineId: "l2", accountId: "401-VENTAS", side: "credit", amount: { minor: "100000", scale: 2 }, concept: "Venta" },
      { lineId: "l3", accountId: "401-VENTAS", side: "credit", amount: { minor: "16000", scale: 2 }, concept: "IVA" },
    ],
  }];
  const labels = { "101-BANCO": "101-BANCO · Bancos", "401-VENTAS": "401-VENTAS · Ventas" };
  const rows = rowsFromJournalDrafts(drafts, { accountLabel: (id) => labels[id] || id });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].fecha, "2026-11-10");
  assert.equal(rows[0].mes, "2026-11");
  assert.equal(rows[0].cuenta, "101-BANCO · Bancos");
  assert.equal(rows[0].debe, 1160);
  assert.equal(rows[0].haber, null);
  assert.equal(rows[1].debe, null);
  assert.equal(rows[1].haber, 1000);
  assert.equal(rows[2].haber, 160);
});

test("rowsFromJournalDrafts sin borradores devuelve lista vacía", () => {
  assert.deepEqual(rowsFromJournalDrafts([]), []);
  assert.deepEqual(rowsFromJournalDrafts(null), []);
});

// ---------- Correlación: Libro diario ----------

test("rowsFromLedgerEntries convierte asientos con saldo corrido", () => {
  const entries = [{
    folio: "F-1",
    date: "2026-11-03",
    period: "2026-11",
    concept: "Asiento de prueba",
    lines: [
      { lineId: "a", accountId: "101-BANCO", side: "debit", amountText: "500.00", concept: "Entrada" },
      { lineId: "b", accountId: "401-VENTAS", side: "credit", amountText: "500.00", concept: "Salida" },
    ],
  }];
  const rows = rowsFromLedgerEntries(entries, { accountLabel: (id) => id });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].debe, 500);
  assert.equal(rows[0].saldoCorrido, 500);
  assert.equal(rows[1].haber, 500);
  assert.equal(rows[1].saldoCorrido, 0);
  assert.equal(rows[1].concepto, "Salida");
});

test("rowsFromLedgerEntries con importe inválido deja Debe/Haber nulos", () => {
  const rows = rowsFromLedgerEntries([{
    date: "2026-11-01",
    lines: [{ lineId: "a", accountId: "x", side: "debit", amountText: "", concept: "" }],
  }]);
  assert.equal(rows[0].debe, null);
  assert.deepEqual(rowsFromLedgerEntries(null), []);
});

// ---------- Correlación: Conciliación ----------

test("rowsFromReconciliationResults usa el mejor candidato como total CFDI", () => {
  const results = [{
    dateIso: "2026-11-02",
    description: "SPEI RECIBIDO",
    signedAmountCents: 116000,
    amountCents: 116000,
    candidates: [{ amountCents: 116000 }],
  }, {
    dateIso: "2026-11-03",
    description: "SIN CANDIDATO",
    signedAmountCents: -5000,
    amountCents: 5000,
    candidates: [],
  }];
  const rows = rowsFromReconciliationResults(results);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].banco, 1160);
  assert.equal(rows[0].total, 1160);
  assert.equal(rows[0].mes, "2026-11");
  assert.equal(rows[1].banco, -50);
  assert.equal(rows[1].total, null);
  assert.deepEqual(rowsFromReconciliationResults(null), []);
});

// ---------- Campos subidos y gating ----------

test("uploadedFields detecta campos presentes y derivables", () => {
  const rows = rowsFromCfdiAnalysis({
    facturas: [{ uuid: "U1", fecha: "2026-11-05", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 100, iva16: 16, total: 116 }],
    conceptos: [],
  });
  const uploaded = uploadedFields(rows);
  assert.equal(uploaded.fecha, true);
  assert.equal(uploaded.uuid, true);
  assert.equal(uploaded.subtotal, true);
  assert.equal(uploaded.debe, true, "debe derivable de total");
  assert.equal(uploaded.haber, true, "haber derivable de subtotal+iva");
  assert.equal(uploaded.banco, undefined);
  assert.equal(uploaded.cuenta, undefined);
});

test("uploadedFields de diario detecta debe/haber y no uuid ni banco", () => {
  const rows = rowsFromJournalDrafts([{
    period: "2026-11",
    createdAt: "2026-11-01T00:00:00",
    lines: [{ lineId: "l", accountId: "a", side: "debit", amount: { minor: "100", scale: 2 }, concept: "x" }],
  }]);
  const uploaded = uploadedFields(rows);
  assert.equal(uploaded.cuenta, true);
  assert.equal(uploaded.debe, true);
  assert.equal(uploaded.uuid, undefined);
  assert.equal(uploaded.banco, undefined);
});

test("TPL_REQUIRES: Pólizas y Libro exigen debe/haber, CFDI exige el conjunto completo", () => {
  assert.deepEqual([...TPL_REQUIRES.polizas], ["fecha", "cuenta", "concepto", "debe", "haber"]);
  assert.deepEqual([...TPL_REQUIRES.libro], ["fecha", "concepto", "cuenta", "debe", "haber"]);
  assert.deepEqual([...TPL_REQUIRES.cfdi], ["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]);
  assert.deepEqual([...EXAMPLE_REQUIRES.polizas], ["cuenta", "debe", "haber"]);
  const cfdiRows = rowsFromCfdiAnalysis({
    facturas: [{ uuid: "U", fecha: "2026-11-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 1, iva16: 0.16, total: 1.16 }],
    conceptos: [],
  });
  assert.equal(matchesUploaded(TPL_REQUIRES.cfdi, uploadedFields(cfdiRows)), true);
  const journalRows = rowsFromJournalDrafts([{
    period: "2026-11",
    createdAt: "2026-11-01T00:00:00",
    lines: [{ lineId: "l", accountId: "a", side: "debit", amount: { minor: "100", scale: 2 }, concept: "x" }],
  }]);
  assert.equal(matchesUploaded(TPL_REQUIRES.polizas, uploadedFields(journalRows)), false, "sin haber no hay botón de Pólizas");
});

test("sheetCols devuelve los campos presentes en orden canónico", () => {
  const rows = rowsFromLedgerEntries([{
    date: "2026-11-01",
    lines: [
      { lineId: "a", accountId: "x", side: "debit", amountText: "10", concept: "y" },
      { lineId: "b", accountId: "z", side: "credit", amountText: "10", concept: "w" },
    ],
  }]);
  assert.deepEqual(sheetCols(rows), ["fecha", "concepto", "cuenta", "debe", "haber", "saldo"]);
  assert.deepEqual(sheetCols([]), []);
});

// ---------- Periodo ----------

test("periodOptions lista Ejercicio y meses disponibles en orden descendente", () => {
  const rows = rowsFromCfdiAnalysis({
    facturas: [
      { uuid: "U1", fecha: "2026-11-05", rfcEmisor: "A", rfcReceptor: "B", subtotal: 1, total: 1 },
      { uuid: "U2", fecha: "2026-09-01", rfcEmisor: "A", rfcReceptor: "B", subtotal: 1, total: 1 },
    ],
    conceptos: [],
  });
  const options = periodOptions(rows);
  assert.deepEqual(options.map((o) => o.value), ["all", "2026-11", "2026-09"]);
  assert.equal(options[0].label, "Ejercicio 2026");
  assert.equal(options[1].label, "Noviembre 2026");
  assert.equal(periodLabelFor(rows, "2026-09"), "Septiembre 2026");
  assert.equal(filterRowsByPeriod(rows, "2026-11").length, 1);
  assert.equal(filterRowsByPeriod(rows, "all").length, 2);
});

// ---------- Totales y validaciones ----------

test("computeTotals suma columnas money y descuadre Debe-Haber", () => {
  const rows = rowsFromJournalDrafts([{
    period: "2026-11",
    createdAt: "2026-11-01T00:00:00",
    lines: [
      { lineId: "1", accountId: "a", side: "debit", amount: { minor: "11600", scale: 2 }, concept: "x" },
      { lineId: "2", accountId: "b", side: "credit", amount: { minor: "10000", scale: 2 }, concept: "y" },
      { lineId: "3", accountId: "c", side: "credit", amount: { minor: "1600", scale: 2 }, concept: "z" },
    ],
  }]);
  const totals = computeTotals(rows, ["debe", "haber"], {}, "Noviembre 2026");
  assert.equal(totals.debe, 116);
  assert.equal(totals.haber, 116);
  assert.equal(totals._descuadre, 0);
});

test("computeValidations detecta IVA incorrecto, descuadre y UUID duplicado", () => {
  const rows = [
    { fecha: "2026-11-01", emisor: "AAA010101AAA", receptor: "BBB020202BBB", uuid: "U1", subtotal: 100, iva: 20, total: 120, banco: null, debe: null, haber: null, saldoCorrido: null },
    { fecha: "2026-11-02", emisor: "AAA010101AAA", receptor: "BBB020202BBB", uuid: "U1", subtotal: 100, iva: 16, total: 116, banco: null, debe: null, haber: null, saldoCorrido: null },
  ];
  const clientCtx = { rfc: "CDC210315KL7" };
  const validations = computeValidations(rows, ["emisor", "receptor", "var_rfc", "iva", "subtotal", "total", "uuid"], clientCtx);
  const byTitle = Object.fromEntries(validations.map((v) => [v.title, v]));
  assert.equal(byTitle["RFC con formato válido"].ok, true);
  assert.equal(byTitle["IVA = 16% del subtotal"].ok, false);
  assert.equal(byTitle["Subtotal + IVA = Total"].ok, true);
  assert.equal(byTitle["UUID sin duplicados"].ok, false);
});

test("computeValidations marca Debe=Haber descuadrado", () => {
  const rows = rowsFromJournalDrafts([{
    period: "2026-11",
    createdAt: "2026-11-01T00:00:00",
    lines: [
      { lineId: "1", accountId: "a", side: "debit", amount: { minor: "15000", scale: 2 }, concept: "x" },
      { lineId: "2", accountId: "b", side: "credit", amount: { minor: "10000", scale: 2 }, concept: "y" },
    ],
  }]);
  const validations = computeValidations(rows, ["debe", "haber"], {});
  const debeHaber = validations.find((v) => v.title === "Debe = Haber");
  assert.equal(debeHaber.ok, false);
  assert.match(debeHaber.detail, /Descuadre de \$50\.00/);
});

test("cellValue acumula saldo corrido cuando la fila no trae saldo", () => {
  const ctx = {};
  const row = { total: 100, saldoCorrido: null };
  assert.equal(cellValue("saldo", row, ctx, {}, ""), 100);
  assert.equal(cellValue("saldo", row, ctx, {}, ""), 200);
  const withSaldo = { total: 100, saldoCorrido: 42 };
  assert.equal(cellValue("saldo", withSaldo, ctx, {}, ""), 42);
});

// ---------- Nora: propuesta ----------

// Fase 6, Paso 5 — Nora ya no puede proponer tablas: las cinco
// plantillas se retiraron y noraPropose devuelve null para cualquier
// mensaje (por palabras clave o por defecto). No devuelve ninguna
// plantilla retirada ni una propuesta con columnas y sin plantilla.
// El gate isNoraProposalValid queda como respaldo para la ruta del
// asistente real; aquí se fija solo que el camino por palabras clave
// ya no genera propuesta.
test("noraPropose ya no propone tablas (Fase 6, Paso 5)", () => {
  assert.equal(noraPropose("arma las pólizas del mes", "Noviembre 2026"), null);
  assert.equal(noraPropose("conciliar banco contra CFDI", "Noviembre 2026"), null);
  assert.equal(noraPropose("libro diario del mes", "Noviembre 2026"), null);
  assert.equal(noraPropose("tabla de pagos con RFC y monto", "Noviembre 2026"), null);
});

test("parseNoraProposal extrae JSON de fence o texto plano y valida claves", () => {
  const fenced = "```json\n{\"tpl\":\"polizas\",\"cols\":[\"fecha\",\"cuenta\",\"debe\",\"haber\"],\"why\":[\"ok\"]}\n```";
  const parsed = parseNoraProposal(fenced);
  assert.equal(parsed.tpl, "polizas");
  assert.deepEqual(parsed.cols, ["fecha", "cuenta", "debe", "haber"]);
  assert.deepEqual(parsed.why, ["ok"]);
  const plain = "Claro: {\"tpl\":\"cfdi\",\"cols\":[\"fecha\",\"total\"],\"why\":[]} listo";
  assert.equal(parseNoraProposal(plain).tpl, "cfdi");
  assert.equal(parseNoraProposal("sin json aquí"), null);
  assert.equal(parseNoraProposal('{"tpl":"nope","cols":["fecha"]}'), null);
  assert.equal(parseNoraProposal('{"tpl":"cfdi","cols":["clave_mala"]}'), null);
  assert.equal(parseNoraProposal('{"tpl":"cfdi","cols":[]}'), null);
});

// Fase 6, Paso 5 — El prompt del asistente real ya no pide un JSON
// con plantillas: dice que las plantillas se retiraron y que responda
// solo con texto orientando a Pagos 2.0. Ya no trae el enum de
// plantillas ni la forma JSON, y sigue sin incluir datos sensibles.
test("buildNoraProposalPrompt ya no pide JSON de plantillas (Fase 6, Paso 5)", () => {
  const prompt = buildNoraProposalPrompt({
    text: "tabla de pagos",
    availableFields: ["fecha", "total"],
    rowCount: 3,
    periodLabel: "Noviembre 2026",
  });
  assert.match(prompt, /tabla de pagos/);
  assert.match(prompt, /se retiraron/);
  assert.match(prompt, /Pagos 2\.0/);
  assert.match(prompt, /Noviembre 2026/);
  assert.doesNotMatch(prompt, /\{"tpl"/);
  assert.doesNotMatch(prompt, /cfdi\|conciliacion\|polizas\|libro\|vacia/);
  assert.doesNotMatch(prompt, /[A-Z]{3,4}\d{6}[A-Z0-9]{3}/);
});

// ---------- Exportación ----------

test("buildTableAoa genera título, encabezado, filas y TOTALES", () => {
  const rows = rowsFromCfdiAnalysis({
    facturas: [{ uuid: "U1", fecha: "2026-11-05", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 100, iva16: 16, total: 116 }],
    conceptos: [],
  });
  const { aoa, totals } = buildTableAoa(rows, ["fecha", "total"], { name: "Cliente Demo", rfc: "CDC210315KL7" }, "Noviembre 2026");
  assert.equal(aoa[0][0], "Tabla de Cliente Demo · RFC CDC210315KL7 · Noviembre 2026");
  assert.deepEqual(aoa[1], ["Fecha", "Total"]);
  assert.equal(aoa[2][1], 116);
  assert.deepEqual(aoa[3], ["TOTALES", 116]);
  assert.equal(totals.total, 116);
});

test("buildTableCsv incluye BOM y escapa comas", () => {
  const csv = buildTableCsv([["a,b", "c"], ["1", "2"]]);
  assert.ok(csv.startsWith("﻿"));
  assert.match(csv, /"a,b",c/);
});

test("fileBase y resolveTitle usan RFC y periodo del cliente", () => {
  assert.equal(fileBase("cfdi", { rfc: "CDC210315KL7" }, "Noviembre 2026"), "tabla-cfdi-CDC210315KL7-Noviembre-2026");
  assert.equal(fileBase("libro", {}, "Ejercicio 2026"), "tabla-libro-sin-rfc-Ejercicio-2026");
  assert.equal(resolveTitle("cfdi", { name: "X", rfc: "Y" }, "Z"), "Tabla de X · RFC Y · Z");
});

test("excel spec genera SUMA viva en la fila de totales y el workbook se escribe", () => {
  const rows = rowsFromCfdiAnalysis({
    facturas: [
      { uuid: "U1", fecha: "2026-11-05", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 100, iva16: 16, total: 116 },
      { uuid: "U2", fecha: "2026-11-06", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 200, iva16: 32, total: 232 },
    ],
    conceptos: [],
  });
  const { aoa } = buildTableAoa(rows, ["fecha", "total"], { name: "C", rfc: "CDC210315KL7" }, "Noviembre 2026");
  const spec = buildTablasHibridoWorkbookSpec({ aoa, cols: ["fecha", "total"], template: "cfdi", title: "T" });
  const sheet = spec.sheets[0];
  assert.equal(sheet.name, "CFDI");
  const totalsRow = sheet.rows[sheet.rows.length - 1];
  assert.deepEqual(totalsRow[1], { f: "SUM(B3:B4)" });
  const { bytes, fileName } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  assert.ok(bytes.byteLength > 1000);
  assert.equal(fileName, "tabla-hibrido.xlsx");
  const wb = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(wb.SheetNames, ["CFDI"]);
});

// ---------- Persistencia ----------

test("sesión: guarda y restaura plantilla, columnas, periodo y cliente", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const ok = saveTablasHibridoSession(storage, { template: "polizas", columns: ["fecha", "debe"], period: "2026-11", clientId: "p1" });
  assert.equal(ok, true);
  assert.ok(store.has(TABLAS_HIBRIDO_SESSION_KEY));
  const restored = loadTablasHibridoSession(storage);
  assert.equal(restored.template, "polizas");
  assert.deepEqual(restored.columns, ["fecha", "debe"]);
  assert.equal(restored.period, "2026-11");
  assert.equal(restored.clientId, "p1");
});

test("sesión: pickTablasHibridoState valida plantilla y limpia duplicados", () => {
  const picked = pickTablasHibridoState({ template: "nope", columns: ["fecha", "fecha", "total"], period: "all", clientId: "" });
  assert.equal(picked.template, "cfdi");
  assert.deepEqual(picked.columns, ["fecha", "total"]);
  assert.equal(parseTablasHibridoSessionPayload({ schemaVersion: "otra", state: {} }), null);
  assert.equal(parseTablasHibridoSessionPayload(null), null);
  const payload = buildTablasHibridoSessionPayload({ template: "libro", columns: ["fecha"], period: "all", clientId: "" });
  assert.equal(parseTablasHibridoSessionPayload(payload).template, "libro");
});

// ---------- Registro ----------

test("catálogo: tablas-hibrido registrada en paso 2 junto a pagos-tabla", () => {
  const tool = toolById("tablas-hibrido");
  assert.ok(tool);
  assert.equal(tool.group, "reports");
  assert.equal(tool.flowStep, 2);
  assert.equal(tool.descriptionSlug, "tablas-hibrido");
  assert.equal(tool.section, "hibrido");
  assert.equal(tool.appHash, "tablas-hibrido");
  assert.equal(tool.title, "Creador de Pagos 2.0");
  assert.equal(tool.availability, "local-review");
  assert.equal(TOOL_DEFINITIONS.length, 11);
  const step2 = TOOL_DEFINITIONS.filter((t) => t.flowStep === 2).map((t) => t.id);
  assert.deepEqual(step2, ["cfdi-ai", "pagos-tabla", "tablas-hibrido"]);
});

test("catálogo: ficha de tablas-hibrido en clave Pagos 2.0 (Fase 5, Paso 9)", () => {
  const tool = toolById("tablas-hibrido");
  assert.ok(tool);
  // Nombre: solo Pagos 2.0.
  assert.equal(tool.title, "Creador de Pagos 2.0");
  assert.equal(tool.shortLabel, "Pagos 2.0");
  assert.equal(tool.eyebrow, "PASO 2 · PAGOS 2.0");
  assert.equal(tool.actionLabel, "Abrir Pagos 2.0");
  // Descripción y ayuda: el flujo real de Pagos 2.0.
  for (const campo of ["RFC", "sesión", "ZIP", "Resumen", "Detalle", "Registro", "Catálogo"]) {
    assert.ok(tool.description.includes(campo), `la descripción debe mencionar ${campo}`);
  }
  assert.ok(tool.description.includes("Nora"));
  assert.ok(tool.needs.includes("RFC") && tool.needs.includes("sesión") && tool.needs.includes("ZIP"));
  assert.equal(tool.steps.length, 4);
  const pasos = tool.steps.join(" ");
  for (const campo of ["RFC", "ZIP", "cuatro vistas", "Excel"]) {
    assert.ok(pasos.includes(campo), `los pasos deben mencionar ${campo}`);
  }
  assert.ok(tool.verifies.includes("V1–V8"));
  assert.ok(tool.legalBasis.includes("Pago20"));
  // Aviso de la Fase 6: solo en la ayuda extendida, con las cinco plantillas nombradas.
  const plantillas = ["CFDI", "Conciliación", "Pólizas", "Libro diario", "En blanco"];
  assert.ok(tool.detail.includes("Fase 6") && tool.detail.includes("se retiran"));
  for (const plantilla of plantillas) {
    assert.ok(tool.detail.includes(plantilla), `el aviso debe nombrar ${plantilla}`);
  }
  // Fuera del aviso, la ficha no promete ninguna plantilla que el corte retire.
  const sinAviso = [tool.description, tool.needs, pasos, tool.verifies, tool.notDoes, tool.legalBasis].join(" ");
  assert.ok(!sinAviso.includes("plantilla"), "fuera del aviso no se habla de plantillas");
  for (const plantilla of ["Conciliación", "Pólizas", "Libro diario", "En blanco"]) {
    assert.ok(!sinAviso.includes(plantilla), `fuera del aviso no se promete ${plantilla}`);
  }
  // Comportamiento intacto: ningún campo que el enrutado lee cambió.
  assert.equal(tool.id, "tablas-hibrido");
  assert.equal(tool.icon, "▦");
  assert.equal(tool.group, "reports");
  assert.equal(tool.flowStep, 2);
  assert.equal(tool.descriptionSlug, "tablas-hibrido");
  assert.equal(tool.section, "hibrido");
  assert.equal(tool.appHash, "tablas-hibrido");
  assert.equal(tool.availability, "local-review");
});

test("claves: tool-keys, usage y tool_states incluyen tablas-hibrido", () => {
  assert.equal(usageKeyForCatalogId("tablas-hibrido"), "tablas-hibrido");
  assert.equal(stateKeyForCatalogId("tablas-hibrido"), "tablas-hibrido");
  const entry = TOOL_KEY_MAP.find((e) => e.catalogId === "tablas-hibrido");
  assert.ok(entry);
  assert.equal(entry.connectionKey, null);
  assert.ok(USAGE_TOOL_KEYS.includes("tablas-hibrido"));
  assert.equal(USAGE_TOOL_KEYS.length, 14);
  assert.ok(TOOL_STATE_KEYS.includes("tablas-hibrido"));
  assert.ok(TOOL_STATE_KEYS.includes("pagos-tabla"));
});

test("main.js: pagos-tabla y tablas-hibrido conectados (acción, sección, isla, rutas)", () => {
  const main = read("src/main.js");
  assert.match(main, /tool === "pagos-tabla"[\s\S]{0,120}state\.section = "pagos"/);
  assert.match(main, /tool === "tablas-hibrido"[\s\S]{0,120}state\.section = "hibrido"/);
  assert.match(main, /state\.section === "pagos" \? `<div data-pagos-island-host/);
  assert.match(main, /state\.section === "hibrido" \? `<div data-hibrido-island-host/);
  assert.match(main, /syncHibridoIsland\(\)/);
  assert.match(main, /tablas-hibrido\/island\.js/);
  assert.match(main, /\["hibrido", "tablas-hibrido"\]/);
  assert.match(main, /"hibrido", "tools"/);
  assert.match(main, /tablas-pagos\|tablas-hibrido/);
  assert.match(main, /"tablas-hibrido": \{/);
  assert.match(main, /"tablas-pagos": \{/);
  assert.match(main, /"tablas-hibrido": "tablas-hibrido"/);
  assert.match(main, /"tablas-pagos": "tablas-pagos"/);
  assert.match(main, /Siete pasos, once herramientas/);
  assert.match(main, /clearTablasHibridoSession/);
  assert.match(main, /resetTablasHibridoWorkspace/);
});

test("rutas públicas: vercel, server, sitemap y manus incluyen tablas-hibrido", () => {
  assert.match(read("vercel.json"), /\/descripcion\/tablas-hibrido/);
  assert.match(read("server.js"), /tablas-pagos\|tablas-hibrido/);
  assert.match(read("public/sitemap.xml"), /descripcion\/tablas-hibrido/);
  assert.match(read("public/manus-routes.json"), /descripcion\/tablas-hibrido/);
  assert.match(read("public/index.html"), /tablas-hibrido\/tablas-hibrido\.css/);
});

test("Nora y panel: copia de contexto e icono registrados", () => {
  const context = read("src/tutor/context.js");
  assert.match(context, /"tablas-hibrido": Object\.freeze\(\{/);
  const panel = read("src/tools/panel.js");
  assert.match(panel, /"tablas-hibrido":/);
});

test("migración tool_states 10 claves creada y no aplicada en este cambio", () => {
  const migration = read("supabase/migrations/20261123130000_tablas_hibrido_tool_state.sql");
  assert.match(migration, /tool_states_tool_key/);
  assert.match(migration, /'tablas-hibrido'/);
  assert.match(migration, /'pagos-tabla'/);
});

test("botones del Space presentes con las mismas etiquetas en workspace", () => {
  const workspace = read("src/tablas-hibrido/workspace.js");
  const table = read("src/tablas-hibrido/table.js");
  for (const label of [
    "Convertir selección en columnas",
    "Limpiar",
    // Fase 6, Paso 5 — El botón ya no propone tablas (no queda
    // ninguna plantilla que proponer): el formulario es una caja de
    // preguntas para Nora.
    "Preguntar a Nora",
    "Aplicar propuesta",
    "Descartar",
    "Exportar a Excel (.xlsx)",
    "Descargar CSV",
    "Hoja de origen",
    "Pídesela a Nora",
    "Armado en vivo",
  ]) {
    assert.ok(workspace.includes(label), `falta etiqueta: ${label}`);
  }
  for (const label of [
    "Ingresos y egresos",
    "Banco vs CFDI",
    "Debe = Haber",
    "Con saldo corrido",
    "Arma desde la selección",
    "Pagos de noviembre con RFC y monto",
    "Desglose de IVA por cliente",
    "Pólizas del mes con Debe y Haber",
    "Conciliar banco contra CFDI",
  ]) {
    assert.ok(table.includes(label), `falta etiqueta en table.js: ${label}`);
  }
  assert.match(workspace, /data-th-nora-apply/);
  assert.match(workspace, /data-th-nora-dismiss/);
  assert.match(workspace, /data-th-export-xlsx/);
  assert.match(workspace, /data-th-export-csv/);
  assert.match(workspace, /data-th-sel-to-cols/);
  assert.match(workspace, /data-th-sel-clear/);
});

test("FIELDS conserva las claves del Space con sus etiquetas", () => {
  assert.equal(FIELDS.fecha.label, "Fecha");
  assert.equal(FIELDS.emisor.label, "RFC emisor");
  assert.equal(FIELDS.receptor.label, "RFC receptor");
  assert.equal(FIELDS.uuid.label, "UUID");
  assert.equal(FIELDS.concepto.label, "Concepto");
  assert.equal(FIELDS.cuenta.label, "Cuenta");
  assert.equal(FIELDS.formaPago.label, "Forma de pago");
  assert.equal(FIELDS.subtotal.label, "Subtotal");
  assert.equal(FIELDS.iva.label, "IVA");
  assert.equal(FIELDS.total.label, "Total");
  assert.equal(FIELDS.banco.label, "Banco");
  assert.equal(FIELDS.diferencia.label, "Diferencia");
  assert.equal(FIELDS.debe.label, "Debe");
  assert.equal(FIELDS.haber.label, "Haber");
  assert.equal(FIELDS.saldo.label, "Saldo");
  assert.equal(FIELDS.var_rfc.variable, "{{RFC}}");
  assert.equal(FIELDS.var_cliente.variable, "{{CLIENTE}}");
  assert.equal(FIELDS.var_regimen.variable, "{{REGIMEN}}");
  assert.equal(FIELDS.var_periodo.variable, "{{PERIODO}}");
  assert.deepEqual([...TEMPLATES.cfdi], ["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]);
  assert.deepEqual([...TEMPLATES.conciliacion], ["fecha", "concepto", "banco", "total", "diferencia"]);
  assert.deepEqual([...TEMPLATES.polizas], ["fecha", "cuenta", "concepto", "debe", "haber", "uuid"]);
  assert.deepEqual([...TEMPLATES.libro], ["fecha", "concepto", "cuenta", "debe", "haber", "saldo"]);
  assert.deepEqual([...TEMPLATES.vacia], []);
});
