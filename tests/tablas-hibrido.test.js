import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import XLSX from "xlsx";
import {
  FIELDS,
  buildTableAoa,
  buildTableCsv,
  cellValue,
  computeTotals,
  computeValidations,
  fileBase,
  filterRowsByPeriod,
  periodLabelFor,
  periodOptions,
  resolveTitle,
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

// ---------- Campos subidos y gating ----------

test("uploadedFields detecta campos presentes y derivables", () => {
  const rows = [{
    fecha: "2026-11-05", emisor: "AAA010101AAA", receptor: "BBB020202BBB",
    uuid: "U1", subtotal: 100, iva: 16, total: 116,
  }];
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
  const rows = [{ fecha: "2026-11-01", cuenta: "a", debe: 1, haber: null }];
  const uploaded = uploadedFields(rows);
  assert.equal(uploaded.cuenta, true);
  assert.equal(uploaded.debe, true);
  assert.equal(uploaded.uuid, undefined);
  assert.equal(uploaded.banco, undefined);
});

test("sheetCols devuelve los campos presentes en orden canónico", () => {
  const rows = [
    { fecha: "2026-11-01", concepto: "y", cuenta: "x", debe: 10, haber: null, saldoCorrido: 10 },
    { fecha: "2026-11-01", concepto: "w", cuenta: "z", debe: null, haber: 10, saldoCorrido: 0 },
  ];
  assert.deepEqual(sheetCols(rows), ["fecha", "concepto", "cuenta", "debe", "haber", "saldo"]);
  assert.deepEqual(sheetCols([]), []);
});

// ---------- Periodo ----------

test("periodOptions lista Ejercicio y meses disponibles en orden descendente", () => {
  const rows = [
    { fecha: "2026-11-05", mes: "2026-11", total: 1 },
    { fecha: "2026-09-01", mes: "2026-09", total: 1 },
  ];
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
  const rows = [
    { debe: 116, haber: null },
    { debe: null, haber: 100 },
    { debe: null, haber: 16 },
  ];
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
  const rows = [
    { debe: 150, haber: null },
    { debe: null, haber: 100 },
  ];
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

// ---------- Exportación ----------

test("buildTableAoa genera título, encabezado, filas y TOTALES", () => {
  const rows = [{ fecha: "2026-11-05", uuid: "U1", total: 116 }];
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
  assert.equal(fileBase("vacia", { rfc: "CDC210315KL7" }, "Noviembre 2026"), "tabla-vacia-CDC210315KL7-Noviembre-2026");
  assert.equal(fileBase("pagos", {}, "Ejercicio 2026"), "tabla-pagos-sin-rfc-Ejercicio-2026");
  assert.equal(fileBase(), "tabla-vacia-sin-rfc-ejercicio");
  assert.equal(resolveTitle("vacia", { name: "X", rfc: "Y" }, "Z"), "Tabla de X · RFC Y · Z");
});

test("excel spec genera SUMA viva en la fila de totales y el workbook se escribe", () => {
  const rows = [
    { fecha: "2026-11-05", total: 116 },
    { fecha: "2026-11-06", total: 232 },
  ];
  const { aoa } = buildTableAoa(rows, ["fecha", "total"], { name: "C", rfc: "CDC210315KL7" }, "Noviembre 2026");
  const spec = buildTablasHibridoWorkbookSpec({ aoa, cols: ["fecha", "total"], template: "vacia", title: "T" });
  const sheet = spec.sheets[0];
  assert.equal(sheet.name, "Tabla");
  const totalsRow = sheet.rows[sheet.rows.length - 1];
  assert.deepEqual(totalsRow[1], { f: "SUM(B3:B4)" });
  const { bytes, fileName } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  assert.ok(bytes.byteLength > 1000);
  assert.equal(fileName, "tabla-hibrido.xlsx");
  const wb = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(wb.SheetNames, ["Tabla"]);
});

// ---------- Persistencia ----------

test("sesión: guarda y restaura columnas, periodo y cliente", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const ok = saveTablasHibridoSession(storage, { template: "vacia", columns: ["fecha", "debe"], period: "2026-11", clientId: "p1" });
  assert.equal(ok, true);
  assert.ok(store.has(TABLAS_HIBRIDO_SESSION_KEY));
  const restored = loadTablasHibridoSession(storage);
  assert.equal(restored.template, "vacia");
  assert.deepEqual(restored.columns, ["fecha", "debe"]);
  assert.equal(restored.period, "2026-11");
  assert.equal(restored.clientId, "p1");
});

test("sesión: pickTablasHibridoState normaliza la plantilla retirada y limpia duplicados", () => {
  const picked = pickTablasHibridoState({ template: "nope", columns: ["fecha", "fecha", "total"], period: "all", clientId: "" });
  assert.equal(picked.template, "vacia");
  assert.deepEqual(picked.columns, ["fecha", "total"]);
  assert.equal(parseTablasHibridoSessionPayload({ schemaVersion: "otra", state: {} }), null);
  assert.equal(parseTablasHibridoSessionPayload(null), null);
  const payload = buildTablasHibridoSessionPayload({ template: "cfdi", columns: ["fecha"], period: "all", clientId: "" });
  assert.equal(parseTablasHibridoSessionPayload(payload).template, "vacia");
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
  // Fase 6, Paso 9 — Las etiquetas de las plantillas retiradas
  // (subtítulos y ejemplos) ya no están en table.js. "Debe = Haber"
  // no se incluye: sigue como título de validación, no de plantilla.
  for (const label of [
    "Ingresos y egresos",
    "Banco vs CFDI",
    "Con saldo corrido",
    "Arma desde la selección",
    "Pagos de noviembre con RFC y monto",
    "Desglose de IVA por cliente",
    "Pólizas del mes con Debe y Haber",
    "Conciliar banco contra CFDI",
  ]) {
    assert.ok(!table.includes(label), `sigue la etiqueta retirada en table.js: ${label}`);
  }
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
});
