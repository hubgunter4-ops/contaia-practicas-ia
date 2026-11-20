import assert from "node:assert/strict";
import test from "node:test";
import {
  DIOT_OFFICIAL_FIELDS, DIOT_OFFICIAL_LAYOUT, buildDiotOfficialFile, centsToPesos, mergeDiotOfficialRows, validateDiotOfficialFile,
} from "../src/diot/official.js";
import { loadDiotSession, saveDiotSession } from "../src/diot/session-persistence.js";
import { buildDiotFilingChecklist } from "../src/diot/workspace.js";

const money = (minor) => ({ minor: String(minor), scale: 2, currency: "MXN", quality: "manual_confirmed" });

function record(overrides = {}) {
  return {
    sourceId: "diot-cfdi:test-1",
    label: "CFDI A-7",
    thirdParty: { type: "national", identifier: "AAA010101AAA", name: "Proveedor demo", country: "", nationality: "" },
    operationType: "goods",
    category: "taxable",
    currency: "MXN",
    amounts: { base: money(100000), ivaTransferred: money(16000), ivaWithheld: money(0) },
    importKind: "",
    jurisdictionDetail: "",
    excluded: false,
    ...overrides,
  };
}

function fieldsOf(content, line = 0) {
  return content.split("\r\n")[line].split("|");
}

test("Bloque 50: el layout oficial tiene 54 campos, separador pipe y CRLF sin encabezado", () => {
  assert.equal(DIOT_OFFICIAL_LAYOUT.fields, 54);
  assert.equal(DIOT_OFFICIAL_FIELDS.length, 54);
  assert.equal(DIOT_OFFICIAL_LAYOUT.separator, "|");
  assert.equal(DIOT_OFFICIAL_LAYOUT.lineEnding, "CRLF");
  assert.equal(DIOT_OFFICIAL_LAYOUT.encoding, "UTF-8 sin BOM");
  assert.match(DIOT_OFFICIAL_LAYOUT.sourceLabel, /Instructivo para el armado del archivo de carga masiva DIOT/);
  const result = buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "01" });
  assert.equal(result.ok, true);
  assert.equal(result.fileName, "diot-2026-10.txt");
  assert.equal(result.rowCount, 1);
  // Un renglón, sin encabezado, con CRLF final y sin pipe final.
  assert.equal(result.content.endsWith("\r\n"), true);
  assert.equal(result.content.endsWith("|\r\n"), false);
  assert.equal(result.content.split("\r\n").filter(Boolean).length, 1);
  const fields = fieldsOf(result.content);
  assert.equal(fields.length, 54);
});

test("Bloque 50: fila nacional gravada mapea a los campos oficiales (04/02/RFC/12/22/54)", () => {
  const result = buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "01" });
  const fields = fieldsOf(result.content);
  assert.equal(fields[0], "04"); // campo 1: tipo de tercero nacional
  assert.equal(fields[1], "02"); // campo 2: enajenación de bienes
  assert.equal(fields[2], "AAA010101AAA"); // campo 3: RFC
  assert.equal(fields[3], ""); // campo 4: vacío nacional
  assert.equal(fields[11], "1000"); // campo 12: valor de los actos 16% (pesos)
  assert.equal(fields[21], "160"); // campo 22: IVA acreditable 16%
  assert.equal(fields[47], ""); // campo 48: sin IVA retenido
  assert.equal(fields[53], "01"); // campo 54: manifiesto
});

test("Bloque 50: dos registros del mismo tercero y operación se fusionan en un renglón", () => {
  const second = record({ sourceId: "diot-cfdi:test-2", amounts: { base: money(50000), ivaTransferred: money(8000), ivaWithheld: money(1000) } });
  const merged = mergeDiotOfficialRows([record(), second]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].count, 2);
  const result = buildDiotOfficialFile({ records: [record(), second], period: "2026-10", manifiesto: "02" });
  const fields = fieldsOf(result.content);
  assert.equal(fields[11], "1500");
  assert.equal(fields[21], "240");
  assert.equal(fields[47], "10"); // campo 48: IVA retenido sumado
  assert.equal(fields[53], "02");
});

test("Bloque 50: extranjero, importación y global usan sus códigos y campos", () => {
  const foreignImport = record({
    sourceId: "diot-cfdi:test-3",
    thirdParty: { type: "foreign", identifier: "EXT123456", name: "Foreign Supplier Inc", country: "USA", nationality: "Estadounidense" },
    operationType: "services",
    category: "import",
    importKind: "intangible",
  });
  const result = buildDiotOfficialFile({ records: [foreignImport], period: "2026-10", manifiesto: "01" });
  const fields = fieldsOf(result.content);
  assert.equal(fields[0], "05"); // extranjero
  assert.equal(fields[1], "07"); // importación extranjera
  assert.equal(fields[2], ""); // sin RFC
  assert.equal(fields[3], "EXT123456"); // campo 4: ID fiscal
  assert.equal(fields[4], "Foreign Supplier Inc"); // campo 5: nombre
  assert.equal(fields[5], "USA"); // campo 6: país
  assert.equal(fields[15], "1000"); // campo 16: importación intangibles
  assert.equal(fields[25], "160"); // campo 26: IVA acreditable intangibles

  const customs = record({ sourceId: "diot-cfdi:test-4", category: "import", importKind: "customs" });
  const customsResult = buildDiotOfficialFile({ records: [customs], period: "2026-10", manifiesto: "01" });
  const customsFields = fieldsOf(customsResult.content);
  assert.equal(customsFields[1], "08"); // importación nacional por aduana
  assert.equal(customsFields[13], "1000"); // campo 14
  assert.equal(customsFields[23], "160"); // campo 24

  const global = record({ sourceId: "diot-cfdi:test-5", thirdParty: { type: "global", identifier: "", name: "", country: "", nationality: "" }, globalAcknowledged: true });
  const globalResult = buildDiotOfficialFile({ records: [global], period: "2026-10", manifiesto: "01" });
  const globalFields = fieldsOf(globalResult.content);
  assert.equal(globalFields[0], "15");
  assert.equal(globalFields[1], "87");
  assert.equal(globalFields[2], "XAXX010101000");
});

test("Bloque 50: tasa cero va al campo 51 y exento al campo 50", () => {
  const zero = record({ sourceId: "diot-cfdi:test-6", category: "zero", amounts: { base: money(200000), ivaTransferred: money(0), ivaWithheld: money(0) } });
  const zeroFields = fieldsOf(buildDiotOfficialFile({ records: [zero], period: "2026-10", manifiesto: "01" }).content);
  assert.equal(zeroFields[50], "2000"); // campo 51
  assert.equal(zeroFields[11], ""); // campo 12 vacío
  const exempt = record({ sourceId: "diot-cfdi:test-7", category: "exempt", amounts: { base: money(300000), ivaTransferred: money(0), ivaWithheld: money(0) } });
  const exemptFields = fieldsOf(buildDiotOfficialFile({ records: [exempt], period: "2026-10", manifiesto: "01" }).content);
  assert.equal(exemptFields[49], "3000"); // campo 50
});

test("Bloque 50: el manifiesto es obligatorio y no se asume por defecto", () => {
  const missing = buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "" });
  assert.equal(missing.ok, false);
  assert.match(missing.errors.map((error) => error.code).join(","), /official_manifesto_missing/);
  const invalid = buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "03" });
  assert.equal(invalid.ok, false);
});

test("Bloque 50: errores cuando faltan datos obligatorios del formato oficial", () => {
  const cases = [
    [{ ...record(), currency: "USD" }, /official_currency/],
    [{ ...record(), category: "import", importKind: "" }, /official_import_kind/],
    [{ ...record(), thirdParty: { type: "foreign", identifier: "", name: "", country: "", nationality: "" } }, /official_foreign/],
    [{ ...record(), thirdParty: { type: "foreign", identifier: "EXT1", name: "Ext", country: "US", nationality: "X" } }, /official_foreign_country/],
    [{ ...record(), thirdParty: { type: "foreign", identifier: "EXT1", name: "Ext", country: "ZZZ", nationality: "X" }, jurisdictionDetail: "" }, /official_jurisdiction/],
    [{ ...record(), category: "zero", amounts: { base: money(100000), ivaTransferred: money(16000), ivaWithheld: money(0) } }, /official_vat_on_zero_exempt/],
    [{ ...record(), thirdParty: { type: "national", identifier: "NO-ES-RFC", name: "", country: "", nationality: "" } }, /official_rfc/],
  ];
  for (const [badRecord, pattern] of cases) {
    const result = buildDiotOfficialFile({ records: [badRecord], period: "2026-10", manifiesto: "01" });
    assert.equal(result.ok, false, JSON.stringify(badRecord));
    assert.match(result.errors.map((error) => error.code).join(","), pattern);
  }
  // ZZZ con jurisdicción sí pasa.
  const zzz = record({
    thirdParty: { type: "foreign", identifier: "EXT1", name: "Ext", country: "ZZZ", nationality: "X" },
    jurisdictionDetail: "Islas Caimán",
  });
  const zzzResult = buildDiotOfficialFile({ records: [zzz], period: "2026-10", manifiesto: "01" });
  assert.equal(zzzResult.ok, true);
  assert.equal(fieldsOf(zzzResult.content)[6], "Islas Caimán"); // campo 7
});

test("Bloque 50: la validación oficial advierte sobre IVA acreditable mayor al 16% y campos vacíos", () => {
  const over = record({ amounts: { base: money(100000), ivaTransferred: money(20000), ivaWithheld: money(0) } });
  const result = validateDiotOfficialFile({ records: [over], period: "2026-10", manifiesto: "01" });
  assert.equal(result.errors.length, 0);
  assert.match(result.warnings.map((warning) => warning.code).join(","), /official_vat_over_16/);
  assert.match(result.warnings.map((warning) => warning.code).join(","), /official_non_creditable_empty/);
});

test("Bloque 50: centavos a pesos enteros con redondeo mitad hacia arriba", () => {
  assert.equal(centsToPesos(100000n), 1000);
  assert.equal(centsToPesos(100050n), 1001);
  assert.equal(centsToPesos(99999n), 1000);
  assert.equal(centsToPesos(0n), 0);
  assert.equal(centsToPesos(-100n), null);
});

test("Bloque 50: el manifiesto persiste en la sesión y se restaura", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value); },
    removeItem: (key) => { store.delete(key); },
  };
  const saved = saveDiotSession(storage, {
    context: { period: "2026-10", taxpayerType: "moral", companyRole: "receiver", currency: "MXN" },
    selectedSourceIds: ["diot-cfdi:test-1"],
    overrides: { "diot-cfdi:test-1": { importKind: "customs" } },
    manifiesto: "01",
  }, { scope: "test-scope" });
  assert.equal(saved.ok, true);
  const loaded = loadDiotSession(storage, { scope: "test-scope" });
  assert.equal(loaded.manifiesto, "01");
  assert.equal(loaded.overrides["diot-cfdi:test-1"].importKind, "customs");
  assert.equal(loadDiotSession(storage, { scope: "otro-ambito" }), null);
});

test("Bloque 50 (Fase 5b): la lista de presentación deriva del archivo oficial y sus advertencias", () => {
  const official = buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "01" });
  assert.equal(official.ok, true);
  // Sin archivo oficial válido no hay lista: no se promete una presentación.
  assert.equal(buildDiotFilingChecklist({ official: buildDiotOfficialFile({ records: [record()], period: "2026-10", manifiesto: "" }), downloadedAt: "", manifiesto: "" }), null);
  assert.equal(buildDiotFilingChecklist({ official: null }), null);
  assert.equal(buildDiotFilingChecklist({}), null);

  const checklist = buildDiotFilingChecklist({ official, downloadedAt: "", manifiesto: "01" });
  assert.equal(checklist.length, 6);
  assert.deepEqual(checklist.map((item) => item.id), ["file-downloaded", "manifesto-chosen", "empty-fields-reviewed", "sat-portal-signin", "sat-portal-upload", "sat-portal-receipt"]);
  // (a) archivo: nombre y renglones vienen del resultado oficial; sin descarga, pendiente.
  assert.match(checklist[0].label, /diot-2026-10\.txt/);
  assert.match(checklist[0].label, /1 renglón\(es\)/);
  assert.equal(checklist[0].done, false);
  assert.equal(checklist[0].manual, false);
  // (b) manifiesto: elegido explícito, sin valor por defecto.
  assert.equal(checklist[1].done, true);
  assert.match(checklist[1].detail, /01 · Sí/);
  assert.equal(buildDiotFilingChecklist({ official, downloadedAt: "", manifiesto: "" })[1].done, false);
  // (c) campos vacíos: el detalle es la advertencia oficial, no un texto inventado.
  const emptyWarning = official.warnings.find((warning) => warning.code === "official_non_creditable_empty");
  assert.ok(emptyWarning);
  assert.equal(checklist[2].detail, emptyWarning.message);
  assert.match(checklist[2].label, /28–47/);
  assert.equal(checklist[2].done, false);
  assert.equal(checklist[2].manual, true);
  // (d) portal: tres pasos manuales, nunca marcados por ContaIA.
  assert.match(checklist[3].label, /e\.firma/);
  assert.match(checklist[4].label, /Cargar el archivo diot-2026-10\.txt/);
  assert.match(checklist[5].label, /acuse/);
  for (const item of checklist.slice(2)) {
    assert.equal(item.done, false);
    assert.equal(item.manual, true);
  }
  // Nada simula una presentación ni un acuse: se niega explícitamente.
  assert.match(checklist.map((item) => `${item.label} ${item.detail}`).join(" "), /no genera, simula ni guarda acuses/);
  assert.equal(checklist.map((item) => `${item.label} ${item.detail}`).join(" ").includes("acuse generado"), false);
  assert.match(checklist.map((item) => item.detail).join(" "), /no presenta nada ante el SAT/);

  // Con descarga registrada, solo el ítem del archivo cambia a hecho.
  const downloaded = buildDiotFilingChecklist({ official, downloadedAt: "2026-11-18T20:00:00.000Z", manifiesto: "01" });
  assert.equal(downloaded[0].done, true);
  assert.match(downloaded[0].detail, /Descargado el/);
  assert.equal(downloaded[2].done, false);
  assert.equal(downloaded[5].done, false);
});

test("Bloque 50 (Fase 5b): la descarga del archivo oficial se recuerda en la sesión", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value); },
    removeItem: (key) => { store.delete(key); },
  };
  const saved = saveDiotSession(storage, {
    context: { period: "2026-10", taxpayerType: "moral", companyRole: "receiver", currency: "MXN" },
    selectedSourceIds: ["diot-cfdi:test-1"],
    overrides: {},
    manifiesto: "01",
    downloadedAt: "2026-11-18T20:00:00.000Z",
  }, { scope: "test-scope" });
  assert.equal(saved.ok, true);
  const loaded = loadDiotSession(storage, { scope: "test-scope" });
  assert.equal(loaded.downloadedAt, "2026-11-18T20:00:00.000Z");
  assert.equal(loaded.manifiesto, "01");
  // Sin descarga, el campo queda vacío y no inventa una marca de tiempo.
  saveDiotSession(storage, {
    context: { period: "2026-10", taxpayerType: "moral", companyRole: "receiver", currency: "MXN" },
    selectedSourceIds: ["diot-cfdi:test-1"],
    overrides: {},
    manifiesto: "01",
  }, { scope: "test-scope" });
  assert.equal(loadDiotSession(storage, { scope: "test-scope" }).downloadedAt, "");
});
