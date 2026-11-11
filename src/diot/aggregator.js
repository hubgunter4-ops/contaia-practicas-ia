import { addMinor, moneyFromMinor } from "../journal/money.js";

function aggregateAmount(records, key, currency) {
  const values = records.map((record) => record.amounts?.[key]).filter(Boolean);
  if (!values.length) return null;
  return moneyFromMinor(addMinor(values), currency, { scale: values[0].scale, quality: values.some((value) => value.quality !== "manual_confirmed") ? "derived" : "manual_confirmed" });
}

function groupKey(record) {
  const party = record.thirdParty || {};
  // La calidad NO forma parte de la clave: dos filas iguales con distinta
  // calidad se agrupan juntas y la calidad queda como bandera por registro.
  return [
    party.type || "pending",
    party.identifier || "missing",
    record.operationType || "pending",
    record.category || "pending",
    record.currency || "missing",
  ].join("|");
}

function minorOf(value) {
  const minor = String(value?.minor ?? "");
  return /^-?\d+$/.test(minor) ? Number(minor) : 0;
}

function decimalToMinor(text) {
  const match = String(text ?? "").trim().match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return 0;
  const cents = Number(match[2]) * 100 + Number((match[3] || "0").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}

// Límites de la facilidad de proveedor global (schema.globalRule): 10% del
// total del periodo y $50,000.00 MXN por proveedor. Se verifica solo en MXN:
// en otra moneda el límite no es verificable y la fila sigue bloqueada.
export function checkGlobalLimits(records = [], globalRule = {}) {
  const included = records.filter((record) => !record.excluded);
  const candidates = included.filter((record) => record.thirdParty?.type === "global");
  const acknowledged = candidates.filter((record) => record.globalAcknowledged);
  const maximumPerSupplierMinor = decimalToMinor(globalRule.maximumPerSupplierMx ?? "50000.00");
  const maximumPeriodSharePercent = Number(globalRule.maximumPeriodSharePercent ?? 10);
  const totalBaseMinor = included.reduce((sum, record) => sum + minorOf(record.amounts?.base), 0);
  const globalBaseMinor = acknowledged.reduce((sum, record) => sum + minorOf(record.amounts?.base), 0);
  const overLimitSourceIds = new Set(acknowledged.filter((record) => minorOf(record.amounts?.base) > maximumPerSupplierMinor).map((record) => record.sourceId));
  const shareExceeded = totalBaseMinor > 0 && (globalBaseMinor / totalBaseMinor) * 100 > maximumPeriodSharePercent;
  return { candidates, acknowledged, overLimitSourceIds, shareExceeded, totalBaseMinor, globalBaseMinor, maximumPeriodSharePercent, maximumPerSupplierMx: globalRule.maximumPerSupplierMx ?? "50000.00" };
}

export function aggregateDiotRecords(records = []) {
  const groups = new Map();
  for (const record of records.filter((item) => !item.excluded)) {
    const key = groupKey(record);
    const existing = groups.get(key) || { key, records: [] };
    existing.records.push(record);
    groups.set(key, existing);
  }
  return [...groups.values()].map((group) => {
    const first = group.records[0];
    return {
      key: group.key,
      thirdParty: first.thirdParty,
      operationType: first.operationType,
      category: first.category,
      currency: first.currency,
      quality: first.quality,
      count: group.records.length,
      amounts: {
        base: aggregateAmount(group.records, "base", first.currency),
        ivaTransferred: aggregateAmount(group.records, "ivaTransferred", first.currency),
        ivaWithheld: aggregateAmount(group.records, "ivaWithheld", first.currency),
      },
      evidence: group.records.map((record) => ({ sourceId: record.sourceId, uuid: record.evidence?.uuid || "", folio: record.evidence?.folio || "", date: record.evidence?.date || "" })),
    };
  });
}

export function summarizeGlobalEligibility(records = [], globalRule = {}) {
  const limits = checkGlobalLimits(records, globalRule);
  const { candidates, acknowledged } = limits;
  if (!candidates.length) {
    return { candidates, status: "none", message: "No hay operaciones marcadas como proveedor global.", rule: globalRule };
  }
  if (acknowledged.length !== candidates.length) {
    return { candidates, status: "not_determinable", message: "Falta el reconocimiento explícito de proveedor global en una o más filas: confirma en cada fila que el periodo está completo para esta facilidad.", rule: globalRule };
  }
  if (limits.overLimitSourceIds.size) {
    return { candidates, status: "over_limit", message: `${limits.overLimitSourceIds.size} fila(s) de proveedor global supera(n) el límite de $${limits.maximumPerSupplierMx} MXN por proveedor.`, rule: globalRule };
  }
  if (limits.shareExceeded) {
    return { candidates, status: "over_limit", message: `El total de proveedor global supera el ${limits.maximumPeriodSharePercent}% del total del periodo.`, rule: globalRule };
  }
  return { candidates, status: "acknowledged", message: `Proveedor global reconocido dentro de los límites de la regla (${limits.maximumPeriodSharePercent}% del periodo y $${limits.maximumPerSupplierMx} MXN por proveedor).`, rule: globalRule };
}
