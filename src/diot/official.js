// Formato oficial del archivo de carga masiva DIOT (Bloque 50).
//
// Fuente verificada: SAT, "Instructivo para el armado del archivo de carga
// masiva DIOT", V2 (enero 2025). El instructivo define un archivo .txt con
// 54 campos separados por pipe (|), un renglón por tercero + tipo de
// operación, sin encabezados, sin pipe final y con campos vacíos dejados
// vacíos entre pipes. Codificación UTF-8 sin BOM y terminación CRLF
// (el portal rechaza BOM, según el validador independiente de Contix).
//
// Anclas contrastadas contra fuentes independientes:
// - campo 12 = valor de los actos a tasa 16%, 13 = devoluciones 16%,
//   22 = IVA acreditable exclusivamente de actividades gravadas del 16%,
//   48 = IVA retenido, 54 = manifiesto (01 Sí / 02 No).
// - el tipo de tercero usa 04 nacional, 05 extranjero, 15 global; el tipo
//   de operación nacional 02 enajenación de bienes, 03 servicios
//   profesionales, 06 uso o goce temporal, 85 otros; importación nacional
//   08, extranjera 07; global 87.
// - el catálogo de países del propio instructivo usa códigos ISO de 3
//   letras (AFG, DEU, USA...), aunque la columna "tipo" diga 2 posiciones:
//   manda el catálogo, se exigen 3 letras.
//
// Huecos documentados (no inventados):
// - El instructivo no fija nombre de archivo: se usa diot-YYYY-MM.txt.
// - Devoluciones, descuentos y bonificaciones (campos 9, 11, 13, 15, 17) y
//   los campos de región fronteriza (8-11, 18-21, 28-35) quedan vacíos: la
//   preparación no conserva notas de crédito aplicadas ni región.
// - IVA no acreditable (campos 28-47) queda vacío: el modelo de
//   preparación no clasifica la proporción de acreditamiento. Si el
//   contribuyente tiene IVA no acreditable debe capturarlo en el portal.
// - El IVA acreditable se toma igual al IVA trasladado de los CFDI
//   (exclusivamente de actividades gravadas). Es una suposición declarada,
//   no un dato del SAT; se advierte en la validación.
// - El campo 7 (lugar de jurisdicción) solo se exige cuando el país es
//   ZZZ (otro país no listado); el instructivo no lista los códigos país
//   completos en el texto consultado, así que el código se valida solo por
//   formato (3 letras) y no contra el catálogo completo.
import { isValidRfc } from "./sources.js";

export const DIOT_OFFICIAL_LAYOUT = Object.freeze({
  version: "diot-oficial-sat-2025-v2",
  label: "Archivo de carga masiva DIOT · formato oficial SAT",
  sourceLabel: "SAT · Instructivo para el armado del archivo de carga masiva DIOT, V2 (enero 2025)",
  sourceUrl: "https://pstcdi.clouda.sat.gob.mx/",
  fields: 54,
  separator: "|",
  lineEnding: "CRLF",
  encoding: "UTF-8 sin BOM",
  // El instructivo no fija nombre de archivo.
  fileNamePattern: "diot-YYYY-MM.txt",
});

// Campos del layout oficial, en orden. `map` indica de dónde sale el
// valor en la fila fusionada (ver mergeDiotOfficialRows).
export const DIOT_OFFICIAL_FIELDS = Object.freeze([
  Object.freeze({ position: 1, name: "Tipo de tercero", kind: "number", length: 2, required: true, map: "thirdPartyCode" }),
  Object.freeze({ position: 2, name: "Tipo de operación", kind: "number", length: 2, required: true, map: "operationCode" }),
  Object.freeze({ position: 3, name: "RFC", kind: "alphanumeric", length: 13, required: "national/global", map: "rfc" }),
  Object.freeze({ position: 4, name: "Número de identificación fiscal", kind: "alphanumeric", length: 40, required: "foreign", map: "taxId" }),
  Object.freeze({ position: 5, name: "Nombre del extranjero", kind: "alphanumeric", length: 300, required: "foreign", map: "foreignName" }),
  Object.freeze({ position: 6, name: "País o jurisdicción de residencia fiscal", kind: "alpha", length: 3, required: "foreign", map: "country" }),
  Object.freeze({ position: 7, name: "Especificar lugar de jurisdicción fiscal", kind: "alphanumeric", length: 300, required: "foreign+ZZZ", map: "jurisdictionDetail" }),
  Object.freeze({ position: 8, name: "Valor de los actos · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 9, name: "Devoluciones, descuentos y bonificaciones · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 10, name: "Valor de los actos · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 11, name: "Devoluciones, descuentos y bonificaciones · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 12, name: "Valor de los actos · tasa 16%", kind: "number", length: 14, required: false, map: "taxableBase" }),
  Object.freeze({ position: 13, name: "Devoluciones, descuentos y bonificaciones · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 14, name: "Valor de los actos · importación por aduana de bienes tangibles 16%", kind: "number", length: 14, required: false, map: "importCustomsBase" }),
  Object.freeze({ position: 15, name: "Devoluciones, descuentos y bonificaciones · importación por aduana de bienes tangibles", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 16, name: "Valor de los actos · importación de bienes intangibles y servicios 16%", kind: "number", length: 14, required: false, map: "importIntangibleBase" }),
  Object.freeze({ position: 17, name: "Devoluciones, descuentos y bonificaciones · importación de bienes intangibles y servicios", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 18, name: "IVA acreditable exclusivamente de actividades gravadas · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 19, name: "IVA acreditable asociado a actividades por las cuales se aplicó una proporción · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 20, name: "IVA acreditable exclusivamente de actividades gravadas · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 21, name: "IVA acreditable asociado a actividades por las cuales se aplicó una proporción · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 22, name: "IVA acreditable exclusivamente de actividades gravadas · tasa 16%", kind: "number", length: 14, required: false, map: "taxableCreditableVat" }),
  Object.freeze({ position: 23, name: "IVA acreditable asociado a actividades por las cuales se aplicó una proporción · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 24, name: "IVA acreditable exclusivamente de actividades gravadas · importación por aduana de bienes tangibles 16%", kind: "number", length: 14, required: false, map: "importCustomsCreditableVat" }),
  Object.freeze({ position: 25, name: "IVA acreditable asociado a actividades por las cuales se aplicó una proporción · importación por aduana de bienes tangibles", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 26, name: "IVA acreditable exclusivamente de actividades gravadas · importación de bienes intangibles y servicios 16%", kind: "number", length: 14, required: false, map: "importIntangibleCreditableVat" }),
  Object.freeze({ position: 27, name: "IVA acreditable asociado a actividades por las cuales se aplicó una proporción · importación de bienes intangibles y servicios", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 28, name: "IVA no acreditable asociado a la proporción · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 29, name: "IVA no acreditable asociado a actividades por las cuales no se cumplen los requisitos para ser considerado acreditable · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 30, name: "IVA no acreditable asociado a actividades exentas · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 31, name: "IVA no acreditable asociado a actividades no objeto del impuesto · región fronteriza norte", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 32, name: "IVA no acreditable asociado a la proporción · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 33, name: "IVA no acreditable asociado a actividades por las cuales no se cumplen los requisitos para ser considerado acreditable · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 34, name: "IVA no acreditable asociado a actividades exentas · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 35, name: "IVA no acreditable asociado a actividades no objeto del impuesto · región fronteriza sur", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 36, name: "IVA no acreditable asociado a la proporción · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 37, name: "IVA no acreditable asociado a actividades por las cuales no se cumplen los requisitos para ser considerado acreditable · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 38, name: "IVA no acreditable asociado a actividades exentas · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 39, name: "IVA no acreditable asociado a actividades no objeto del impuesto · tasa 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 40, name: "IVA no acreditable asociado a la proporción · importación por aduana de bienes tangibles 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 41, name: "IVA no acreditable asociado a actividades por las cuales no se cumplen los requisitos para ser considerado acreditable · importación por aduana de bienes tangibles", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 42, name: "IVA no acreditable asociado a actividades exentas · importación por aduana de bienes tangibles", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 43, name: "IVA no acreditable asociado a actividades no objeto del impuesto · importación por aduana de bienes tangibles", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 44, name: "IVA no acreditable asociado a la proporción · importación de bienes intangibles y servicios 16%", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 45, name: "IVA no acreditable asociado a actividades por las cuales no se cumplen los requisitos para ser considerado acreditable · importación de bienes intangibles y servicios", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 46, name: "IVA no acreditable asociado a actividades exentas · importación de bienes intangibles y servicios", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 47, name: "IVA no acreditable asociado a actividades no objeto del impuesto · importación de bienes intangibles y servicios", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 48, name: "IVA retenido", kind: "number", length: 14, required: false, map: "vatWithheld" }),
  Object.freeze({ position: 49, name: "Actos pagados en la importación de bienes y servicios exentos", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 50, name: "Actos pagados exentos", kind: "number", length: 14, required: false, map: "exemptBase" }),
  Object.freeze({ position: 51, name: "Demás actos o actividades a la tasa 0%", kind: "number", length: 14, required: false, map: "zeroBase" }),
  Object.freeze({ position: 52, name: "Actos no objeto del IVA en territorio nacional", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 53, name: "Actos no objeto del IVA por no contar con establecimiento en territorio nacional", kind: "number", length: 14, required: false, map: "empty" }),
  Object.freeze({ position: 54, name: "Manifiesto que se dio efectos fiscales a los comprobantes", kind: "number", length: 2, required: true, map: "manifesto" }),
]);

// Códigos oficiales de tipo de tercero (campo 1) y de operación (campo 2).
export const DIOT_OFFICIAL_THIRD_PARTY_CODES = Object.freeze({ national: "04", foreign: "05", global: "15" });
export const DIOT_OFFICIAL_OPERATION_CODES = Object.freeze({
  goods: "02",
  services: "03",
  leasing: "06",
  other: "85",
  importNational: "08",
  importForeign: "07",
  global: "87",
});
export const DIOT_GLOBAL_RFC = "XAXX010101000";
export const DIOT_MANIFESTO_OPTIONS = Object.freeze([
  Object.freeze({ code: "01", label: "01 · Sí, se dio efectos fiscales a los comprobantes" }),
  Object.freeze({ code: "02", label: "02 · No se dio efectos fiscales a los comprobantes" }),
]);

const moneyMinor = (value) => {
  const minor = String(value?.minor ?? "");
  return /^-?\d+$/.test(minor) ? BigInt(minor) : 0n;
};

// El archivo oficial no admite decimales: pesos enteros redondeados desde
// centavos (mitad hacia arriba, solo valores no negativos).
export function centsToPesos(minor) {
  const value = typeof minor === "bigint" ? minor : moneyMinor({ minor });
  if (value < 0n) return null;
  return Number((value + 50n) / 100n);
}

function operationCodeFor(record) {
  const partyType = record?.thirdParty?.type;
  if (partyType === "global") return DIOT_OFFICIAL_OPERATION_CODES.global;
  if (record?.category === "import") {
    return partyType === "foreign" ? DIOT_OFFICIAL_OPERATION_CODES.importForeign : DIOT_OFFICIAL_OPERATION_CODES.importNational;
  }
  return DIOT_OFFICIAL_OPERATION_CODES[record?.operationType] || "";
}

function mergeKey(record) {
  const party = record?.thirdParty || {};
  return [party.type || "pending", party.identifier || "missing", operationCodeFor(record)].join("|");
}

// Fusiona los registros de revisión en una fila por tercero + operación
// oficial, como exige el instructivo. Las categorías y los dos tipos de
// importación suman en campos distintos de la misma fila.
export function mergeDiotOfficialRows(records = []) {
  const groups = new Map();
  for (const record of records) {
    const key = mergeKey(record);
    const existing = groups.get(key) || {
      key,
      thirdParty: record.thirdParty || {},
      operationCode: operationCodeFor(record),
      operationType: record.operationType || "",
      category: record.category || "",
      currency: record.currency || "",
      count: 0,
      taxableBase: 0n,
      taxableCreditableVat: 0n,
      importCustomsBase: 0n,
      importCustomsCreditableVat: 0n,
      importIntangibleBase: 0n,
      importIntangibleCreditableVat: 0n,
      exemptBase: 0n,
      zeroBase: 0n,
      vatWithheld: 0n,
      sourceIds: [],
    };
    existing.count += 1;
    existing.sourceIds.push(record.sourceId || "");
    const base = moneyMinor(record.amounts?.base);
    const vat = moneyMinor(record.amounts?.ivaTransferred);
    const withheld = moneyMinor(record.amounts?.ivaWithheld);
    if (record.category === "taxable") {
      existing.taxableBase += base;
      existing.taxableCreditableVat += vat;
    } else if (record.category === "import") {
      if (record.importKind === "intangible") {
        existing.importIntangibleBase += base;
        existing.importIntangibleCreditableVat += vat;
      } else {
        existing.importCustomsBase += base;
        existing.importCustomsCreditableVat += vat;
      }
    } else if (record.category === "exempt") {
      existing.exemptBase += base;
    } else if (record.category === "zero") {
      existing.zeroBase += base;
    }
    existing.vatWithheld += withheld;
    groups.set(key, existing);
  }
  return [...groups.values()];
}

function issue(severity, code, message, { sourceId = "" } = {}) {
  return { severity, code, message, sourceId };
}

// Validación previa a generar el archivo oficial. No inventa valores: un
// dato obligatorio faltante bloquea la descarga con su motivo.
export function validateDiotOfficialFile({ records = [], period = "", manifiesto = "" } = {}) {
  const errors = [];
  const warnings = [];
  const included = records.filter((record) => !record.excluded);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || ""))) errors.push(issue("error", "official_period_missing", "El archivo oficial requiere un periodo mensual válido (YYYY-MM)."));
  if (!["01", "02"].includes(String(manifiesto || ""))) errors.push(issue("error", "official_manifesto_missing", "El manifiesto del campo 54 es obligatorio: elige 01 (sí) o 02 (no) en la descarga. No se asume un valor por defecto."));
  if (!included.length) errors.push(issue("error", "official_no_rows", "No hay filas incluidas para el archivo oficial."));

  for (const record of included) {
    const party = record.thirdParty || {};
    const label = record.label || record.sourceId || "fila sin identificar";
    if (record.currency !== "MXN") errors.push(issue("error", "official_currency", `La fila ${label} está en ${record.currency || "moneda pendiente"}: el archivo oficial no tiene campo de moneda y solo admite MXN.`, { sourceId: record.sourceId }));
    if (!party.type || !DIOT_OFFICIAL_THIRD_PARTY_CODES[party.type]) errors.push(issue("error", "official_party_type", `La fila ${label} no tiene un tipo de tercero válido para el formato oficial.`, { sourceId: record.sourceId }));
    if (!operationCodeFor(record)) errors.push(issue("error", "official_operation", `La fila ${label} no tiene un tipo de operación mapeable al catálogo oficial.`, { sourceId: record.sourceId }));
    if (party.type === "national" && !isValidRfc(party.identifier)) errors.push(issue("error", "official_rfc", `La fila ${label} requiere un RFC nacional válido para el campo 3.`, { sourceId: record.sourceId }));
    if (party.type === "foreign") {
      if (!party.identifier) errors.push(issue("error", "official_foreign_id", `La fila ${label} requiere el número de identificación fiscal del extranjero (campo 4).`, { sourceId: record.sourceId }));
      if (!party.name) errors.push(issue("error", "official_foreign_name", `La fila ${label} requiere el nombre del extranjero (campo 5).`, { sourceId: record.sourceId }));
      const country = String(party.country || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(country)) errors.push(issue("error", "official_foreign_country", `La fila ${label} requiere el país de residencia fiscal como código de 3 letras del catálogo oficial (campo 6).`, { sourceId: record.sourceId }));
      else if (country === "ZZZ" && !String(record.jurisdictionDetail || "").trim()) errors.push(issue("error", "official_jurisdiction", `La fila ${label} usa el país ZZZ y requiere especificar el lugar de jurisdicción fiscal (campo 7).`, { sourceId: record.sourceId }));
    }
    if (record.category === "import" && !["customs", "intangible"].includes(record.importKind)) errors.push(issue("error", "official_import_kind", `La fila ${label} es una importación y requiere indicar si es por aduana (bienes tangibles) o de bienes intangibles y servicios.`, { sourceId: record.sourceId }));
    if ((record.category === "zero" || record.category === "exempt") && moneyMinor(record.amounts?.ivaTransferred) > 0n) errors.push(issue("error", "official_vat_on_zero_exempt", `La fila ${label} es ${record.category === "zero" ? "tasa cero" : "exenta"} pero trae IVA trasladado: el formato oficial no tiene campo para ese IVA. Revisa la categoría.`, { sourceId: record.sourceId }));
    for (const key of ["base", "ivaTransferred", "ivaWithheld"]) {
      if (moneyMinor(record.amounts?.[key]) < 0n) errors.push(issue("error", "official_negative_amount", `La fila ${label} tiene un importe negativo en ${key}: el archivo oficial no admite negativos.`, { sourceId: record.sourceId }));
    }
  }

  const merged = mergeDiotOfficialRows(included);
  for (const row of merged) {
    const label = `${row.thirdParty.identifier || "tercero sin identificar"} · operación ${row.operationCode || "pendiente"}`;
    for (const [field, value] of [["base 16%", row.taxableBase], ["IVA acreditable 16%", row.taxableCreditableVat], ["base importación aduana", row.importCustomsBase], ["base importación intangibles", row.importIntangibleBase], ["IVA retenido", row.vatWithheld]]) {
      const pesos = centsToPesos(value);
      if (pesos === null || String(pesos).length > 14) errors.push(issue("error", "official_amount_length", `El importe de ${field} de ${label} supera las 14 posiciones del formato oficial.`, {}));
    }
    // El portal puede rechazar un IVA acreditable mayor que el 16% del acto.
    if (row.taxableBase > 0n && row.taxableCreditableVat * 100n > row.taxableBase * 16n) warnings.push(issue("warning", "official_vat_over_16", `El IVA acreditable de ${label} supera el 16% del valor del acto; el portal puede rechazarlo. Revisa la fila antes de presentar.`));
  }
  if (merged.some((row) => row.vatWithheld > 0n || row.taxableCreditableVat > 0n || row.importCustomsCreditableVat > 0n || row.importIntangibleCreditableVat > 0n)) {
    warnings.push(issue("warning", "official_creditable_assumption", "El IVA acreditable del archivo se toma igual al IVA trasladado de los CFDI (exclusivamente de actividades gravadas). Si parte no es acreditable, corrígelo en el portal del SAT."));
  }
  warnings.push(issue("warning", "official_non_creditable_empty", "Los campos de IVA no acreditable (28-47), devoluciones y región fronteriza quedan vacíos: la preparación no conserva esos datos. Si aplican, captúralos en el portal del SAT."));
  return { errors, warnings, merged, included };
}

function amountField(minor) {
  const pesos = centsToPesos(minor);
  return pesos === null || pesos === 0 ? "" : String(pesos);
}

function officialRowValues(row, manifiesto) {
  const party = row.thirdParty || {};
  const values = {
    thirdPartyCode: DIOT_OFFICIAL_THIRD_PARTY_CODES[party.type] || "",
    operationCode: row.operationCode || "",
    rfc: party.type === "global" ? DIOT_GLOBAL_RFC : party.type === "national" ? String(party.identifier || "").trim().toUpperCase() : "",
    taxId: party.type === "foreign" ? String(party.identifier || "").trim() : "",
    foreignName: party.type === "foreign" ? String(party.name || "").trim() : "",
    country: party.type === "foreign" ? String(party.country || "").trim().toUpperCase() : "",
    jurisdictionDetail: party.type === "foreign" && String(party.country || "").trim().toUpperCase() === "ZZZ" ? String(row.jurisdictionDetail || "").trim() : "",
    taxableBase: amountField(row.taxableBase),
    importCustomsBase: amountField(row.importCustomsBase),
    importIntangibleBase: amountField(row.importIntangibleBase),
    taxableCreditableVat: amountField(row.taxableCreditableVat),
    importCustomsCreditableVat: amountField(row.importCustomsCreditableVat),
    importIntangibleCreditableVat: amountField(row.importIntangibleCreditableVat),
    vatWithheld: amountField(row.vatWithheld),
    exemptBase: amountField(row.exemptBase),
    zeroBase: amountField(row.zeroBase),
    manifesto: manifiesto,
    empty: "",
  };
  return DIOT_OFFICIAL_FIELDS.map((field) => values[field.map] ?? "");
}

export function buildDiotOfficialFile({ records = [], period = "", manifiesto = "" } = {}) {
  const validation = validateDiotOfficialFile({ records, period, manifiesto });
  if (validation.errors.length) return { ok: false, errors: validation.errors, warnings: validation.warnings, rowCount: 0, fileName: "", content: "" };
  // El manifiesto es un dato del periodo, no de la fila: se toma de la
  // primera fila fusionada y se guarda en cada renglón.
  const rows = validation.merged.map((row) => ({ ...row, jurisdictionDetail: row.sourceIds.map((sourceId) => records.find((record) => record.sourceId === sourceId)?.jurisdictionDetail || "").find(Boolean) || "" }));
  const lines = rows.map((row) => officialRowValues(row, manifiesto).join("|"));
  const content = lines.length ? `${lines.join("\r\n")}\r\n` : "";
  return {
    ok: true,
    errors: [],
    warnings: validation.warnings,
    rowCount: lines.length,
    fileName: `diot-${String(period).replace(/[^0-9-]/g, "")}.txt`,
    content,
    layout: DIOT_OFFICIAL_LAYOUT,
  };
}

export const __test = { centsToPesos, mergeDiotOfficialRows, operationCodeFor, officialRowValues, validateDiotOfficialFile };
