// Tablero "Retiros ↔ Complementos de pago" (Bloque 26).
// Módulo puro: sin DOM ni dependencias del navegador. Cruza los retiros
// (cargos) del estado de cuenta con los complementos de pago CFDI tipo P
// del análisis en memoria, todo en centavos enteros (nunca floats).
//
// Reglas de cruce, en orden:
//   1. Misma moneda (nunca se mezclan monedas).
//   2. Importe exacto en centavos como criterio principal: el importe del
//      retiro (valor absoluto) contra el Monto del complemento (Pago/Monto;
//      si falta, la suma de ImpPagado de sus DoctoRelacionado).
//   3. Fecha cercana: FechaPago del complemento dentro de ±N días de la
//      fecha del retiro (N = dateToleranceDays, por defecto 3, la misma
//      ventana que la comparación general y ajustable en el mapeo).
//   4. Referencia exacta opcional (UUID o serie-folio del complemento en
//      la referencia del movimiento) que refuerza el cruce y permite
//      detectar un pago parcial.
//
// El RFC NO es criterio de cruce: el estado de cuenta no trae RFC. El
// receptor del complemento es quien pagó (la empresa) y el emisor quien
// cobró; ambos se muestran como evidencia de dirección, no como match.
//
// Estados por fila (retiro):
//   matched            1 complemento, importe exacto, fecha en ventana.
//   partial            importe distinto pero fecha en ventana y referencia
//                      exacta: el complemento cubre solo parte del retiro
//                      (o lo supera); la diferencia se muestra en centavos.
//   amount_difference  importe distinto, fecha en ventana, sin referencia.
//   out_of_date        importe exacto pero FechaPago fuera de la ventana.
//   ambiguous          dos o más complementos empatan como mejor candidato,
//                      o el mismo complemento es el mejor de dos retiros.
//   no_complement      ningún complemento en la misma moneda y ventana.
// Además, cada complemento sin retiro asociado aparece como fila
// informativa "complement_unmatched" (no decidible: no hay movimiento
// bancario que confirmar).
//
// El tablero NO afirma que un pago sea válido ante el SAT ni que el
// complemento esté vigente: solo cruza importes, fechas y RFC entre dos
// fuentes locales.
import { getDecision, decisionStatusLabel } from "./decisions.js";
import { normalizeReference, parseDateToIso } from "./matching.js";

export const WITHDRAWAL_DATE_TOLERANCE_DAYS = 3;
export const WITHDRAWAL_STATUSES = Object.freeze({
  MATCHED: "matched",
  PARTIAL: "partial",
  NO_COMPLEMENT: "no_complement",
  AMOUNT_DIFFERENCE: "amount_difference",
  OUT_OF_DATE: "out_of_date",
  AMBIGUOUS: "ambiguous",
  COMPLEMENT_UNMATCHED: "complement_unmatched",
});

export function withdrawalStatusLabel(status) {
  return ({
    matched: "Conciliado",
    partial: "Pago parcial",
    no_complement: "Sin complemento",
    amount_difference: "Diferencia de importe",
    out_of_date: "Fuera de fecha",
    ambiguous: "Ambiguo",
    complement_unmatched: "Complemento sin retiro",
  })[status] || "Pendiente";
}

function toCents(value) {
  if (typeof value === "string" && !value.trim()) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const cents = Math.round((numeric + Number.EPSILON) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function centsText(cents) {
  if (!Number.isSafeInteger(cents)) return "";
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

function normalizeCurrency(value) {
  const currency = String(value || "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : "";
}

function shortUuid(value) {
  const text = String(value ?? "").trim();
  return text.length > 12 ? `${text.slice(0, 8)}…${text.slice(-4)}` : text || "—";
}

// Agrupa las entradas planas de `analysis.pagos` (una por DoctoRelacionado)
// por complemento de pago (UUID del REP). Cada complemento conserva sus
// documentos relacionados con su importe y parcialidad.
export function groupPaymentComplements(pagos = [], facturas = []) {
  const invoicesByUuid = new Map();
  for (const invoice of Array.isArray(facturas) ? facturas : []) {
    const uuid = String(invoice?.uuid || "").toLowerCase();
    if (uuid && !invoicesByUuid.has(uuid)) invoicesByUuid.set(uuid, invoice);
  }
  const groups = new Map();
  let invalidCount = 0;
  for (const pago of Array.isArray(pagos) ? pagos : []) {
    const uuid = String(pago?.uuid || "").trim();
    const key = uuid ? `uuid:${uuid.toLowerCase()}` : `noid:${String(pago?.serieFolio || "")}|${String(pago?.fechaPago || "")}|${String(pago?.montoPago ?? "")}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        id: uuid ? `rep:${uuid.toLowerCase()}` : `rep:sin-uuid:${groups.size + 1}`,
        uuid: uuid || "",
        serieFolio: String(pago?.serieFolio || ""),
        fechaPago: parseDateToIso(pago?.fechaPago, ""),
        moneda: normalizeCurrency(pago?.monedaPago || pago?.moneda),
        montoCents: toCents(pago?.montoPago),
        rfcEmisor: String(pago?.rfcEmisor || ""),
        rfcReceptor: String(pago?.rfcReceptor || ""),
        formaPago: String(pago?.formaPago || ""),
        documents: [],
      };
      groups.set(key, group);
    }
    const impPagadoCents = toCents(pago?.impPagado);
    const invoice = invoicesByUuid.get(String(pago?.docRelacionado || "").toLowerCase());
    group.documents.push({
      uuid: String(pago?.docRelacionado || ""),
      serieFolio: invoice ? String(invoice.serieFolio || "") : "",
      impPagadoCents,
      saldoInsolutoCents: toCents(pago?.saldoInsoluto),
      numParcialidad: pago?.numParcialidad == null ? "" : String(pago.numParcialidad),
      linkedInvoiceTotalCents: invoice ? toCents(invoice.total) : null,
    });
  }
  const complements = [];
  for (const group of groups.values()) {
    if (group.montoCents === null) {
      // Sin Monto en el nodo Pago: la suma de lo pagado por documento es
      // la única cifra disponible y se marca como tal en la evidencia.
      const sum = group.documents.reduce((total, doc) => (Number.isSafeInteger(doc.impPagadoCents) ? total + doc.impPagadoCents : total), 0);
      group.montoCents = group.documents.length && group.documents.every((doc) => Number.isSafeInteger(doc.impPagadoCents)) ? sum : null;
      group.montoFromDocuments = true;
    }
    group.totalDocumentosCents = group.documents.reduce((total, doc) => (Number.isSafeInteger(doc.impPagadoCents) ? total + doc.impPagadoCents : total), 0);
    if (!Number.isSafeInteger(group.montoCents) || !group.fechaPago || !group.moneda) {
      invalidCount += 1;
      continue;
    }
    complements.push(group);
  }
  return { complements, invalidCount };
}

function dayDistance(left, right) {
  const leftTime = Date.parse(`${left}T00:00:00Z`);
  const rightTime = Date.parse(`${right}T00:00:00Z`);
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return null;
  return Math.round(Math.abs(leftTime - rightTime) / 86_400_000);
}

function referenceMatches(movement, complement) {
  const reference = normalizeReference(movement.reference);
  if (reference.length < 3) return false;
  const uuidFragment = normalizeReference(complement.uuid).slice(0, 8);
  const folioFragment = normalizeReference(complement.serieFolio);
  if (uuidFragment.length >= 8 && reference.includes(uuidFragment)) return true;
  if (folioFragment.length >= 3 && reference.includes(folioFragment)) return true;
  if (complement.uuid && normalizeReference(complement.uuid).includes(reference) && reference.length >= 8) return true;
  return false;
}

export function buildWithdrawalRows(movements, analysis, { dateToleranceDays = WITHDRAWAL_DATE_TOLERANCE_DAYS } = {}) {
  const tolerance = Math.max(0, Math.min(31, Number(dateToleranceDays) || 0));
  const { complements, invalidCount } = groupPaymentComplements(analysis?.pagos, analysis?.facturas);
  const withdrawals = (Array.isArray(movements) ? movements : [])
    .filter((movement) => movement?.status === "ready" && Number.isSafeInteger(movement.amountCents) && movement.amountCents < 0);

  const rows = withdrawals.map((movement) => {
    const amountAbs = Math.abs(movement.amountCents);
    const pool = complements.filter((complement) => complement.moneda === movement.currency);
    const scored = pool.map((complement) => {
      const amountDifferenceCents = amountAbs - complement.montoCents;
      const amountExact = amountDifferenceCents === 0;
      const daysApart = dayDistance(movement.dateIso, complement.fechaPago);
      const withinWindow = daysApart !== null && daysApart <= tolerance;
      const exactReference = referenceMatches(movement, complement);
      return {
        ...complement,
        daysApart,
        amountDifferenceCents,
        amountExact,
        withinWindow,
        exactReference,
        rank: (exactReference ? 1000 : 0) + (amountExact ? 100 : 0) + (withinWindow ? 10 : 0) - (daysApart ?? 31),
      };
    });
    // Candidatos fuertes: importe exacto en ventana, referencia exacta en
    // ventana, o importe exacto fuera de ventana (para marcar fuera de
    // fecha). Si no hay ninguno, el complemento en ventana más cercano en
    // importe se muestra como candidato débil (diferencia de importe) para
    // que el usuario vea cuál REP casi corresponde; sin complemento en
    // ventana, el retiro queda sin complemento.
    let candidates = scored.filter((candidate) =>
      (candidate.amountExact && candidate.withinWindow)
      || (candidate.exactReference && candidate.withinWindow)
      || candidate.amountExact);
    if (!candidates.length) {
      const inWindow = scored.filter((candidate) => candidate.withinWindow);
      if (inWindow.length) {
        inWindow.sort((left, right) =>
          Math.abs(left.amountDifferenceCents) - Math.abs(right.amountDifferenceCents)
          || (left.daysApart ?? 31) - (right.daysApart ?? 31)
          || left.id.localeCompare(right.id));
        candidates = [{ ...inWindow[0], weak: true, rank: -100 - (inWindow[0].daysApart ?? 31) }];
      }
    }
    candidates.sort((left, right) => right.rank - left.rank || left.id.localeCompare(right.id));
    const scoredSorted = candidates;

    const base = {
      kind: "withdrawal",
      rowNumber: movement.rowNumber,
      dateIso: movement.dateIso,
      amountCents: movement.amountCents,
      currency: movement.currency,
      reference: movement.reference,
      description: movement.description,
      candidates: scoredSorted.slice(0, 3),
    };
    if (!scoredSorted.length) {
      return {
        ...base,
        result: WITHDRAWAL_STATUSES.NO_COMPLEMENT,
        complement: null,
        evidence: [pool.length
          ? `Ningún complemento de pago en esta moneda tiene el mismo importe dentro de ±${tolerance} días, ni la referencia del movimiento.`
          : "El análisis no contiene complementos de pago en esta moneda."],
      };
    }
    const best = scoredSorted[0];
    const bestGroup = scoredSorted.filter((candidate) => candidate.rank === best.rank);
    const evidence = [];
    if (best.exactReference) evidence.push("Referencia del movimiento coincide con el complemento (UUID o serie-folio).");
    if (best.amountExact) evidence.push("Importe exacto en centavos.");
    else {
      const direction = best.amountDifferenceCents > 0
        ? `El complemento cubre solo parte del retiro; faltan ${centsText(best.amountDifferenceCents)} ${movement.currency}.`
        : `El complemento supera el retiro por ${centsText(-best.amountDifferenceCents)} ${movement.currency}.`;
      evidence.push(`Diferencia de importe: ${centsText(best.amountDifferenceCents)} ${movement.currency}. ${direction}`);
    }
    if (best.daysApart === 0) evidence.push("Misma fecha de pago.");
    else if (best.withinWindow) evidence.push(`${best.daysApart} día(s) entre el retiro y la fecha de pago (tolerancia ±${tolerance} días).`);
    else evidence.push(`Fecha de pago a ${best.daysApart} día(s), fuera de la tolerancia de ±${tolerance} días.`);
    evidence.push(`Receptor del complemento (quien pagó): ${best.rfcReceptor || "sin RFC"} · Emisor (quien cobró): ${best.rfcEmisor || "sin RFC"}.`);
    if (best.montoFromDocuments) evidence.push("El complemento no trae Monto en el nodo Pago; el importe es la suma de sus DoctoRelacionado.");
    let result;
    if (best.weak) result = WITHDRAWAL_STATUSES.AMOUNT_DIFFERENCE;
    else if (bestGroup.length > 1 && best.amountExact && best.withinWindow) result = WITHDRAWAL_STATUSES.AMBIGUOUS;
    else if (best.amountExact && best.withinWindow) result = WITHDRAWAL_STATUSES.MATCHED;
    else if (best.amountExact) result = WITHDRAWAL_STATUSES.OUT_OF_DATE;
    else if (best.exactReference && best.withinWindow) result = WITHDRAWAL_STATUSES.PARTIAL;
    else result = WITHDRAWAL_STATUSES.AMOUNT_DIFFERENCE;
    if (result === WITHDRAWAL_STATUSES.AMBIGUOUS) evidence.push("Dos o más complementos empatan como mejor candidato; revisa manualmente cuál corresponde.");
    return { ...base, result, complement: best, evidence };
  });

  // Un complemento no puede conciliar dos retiros distintos: si el mismo
  // complemento es el mejor de dos retiros conciliados, ambos quedan
  // ambiguos hasta revisión manual.
  const bestUse = new Map();
  for (const row of rows) {
    if (row.result === WITHDRAWAL_STATUSES.MATCHED && row.complement) {
      bestUse.set(row.complement.id, (bestUse.get(row.complement.id) || 0) + 1);
    }
  }
  const finalRows = rows.map((row) => {
    if (row.result === WITHDRAWAL_STATUSES.MATCHED && row.complement && bestUse.get(row.complement.id) > 1) {
      return {
        ...row,
        result: WITHDRAWAL_STATUSES.AMBIGUOUS,
        evidence: [...row.evidence, "Este complemento es también el mejor candidato de otro retiro del extracto."],
      };
    }
    return row;
  });

  const usedIds = new Set(finalRows.filter((row) => row.complement).map((row) => row.complement.id));
  const unmatchedComplements = complements
    .filter((complement) => !usedIds.has(complement.id))
    .map((complement) => ({
      kind: "complement",
      result: WITHDRAWAL_STATUSES.COMPLEMENT_UNMATCHED,
      complement,
      candidates: [],
      evidence: ["Ningún retiro del extracto casa con este complemento por importe y moneda en la ventana de fechas."],
    }));

  const summary = summarizeWithdrawalRows([...finalRows, ...unmatchedComplements]);
  return { rows: [...finalRows, ...unmatchedComplements], summary, invalidComplements: invalidCount };
}

export function summarizeWithdrawalRows(rows) {
  const summary = {
    total: 0, matched: 0, partial: 0, noComplement: 0, amountDifference: 0,
    outOfDate: 0, ambiguous: 0, complementUnmatched: 0,
    currencies: {},
  };
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row.kind === "complement") {
      summary.complementUnmatched += 1;
      continue;
    }
    summary.total += 1;
    if (row.result === WITHDRAWAL_STATUSES.MATCHED) summary.matched += 1;
    else if (row.result === WITHDRAWAL_STATUSES.PARTIAL) summary.partial += 1;
    else if (row.result === WITHDRAWAL_STATUSES.NO_COMPLEMENT) summary.noComplement += 1;
    else if (row.result === WITHDRAWAL_STATUSES.AMOUNT_DIFFERENCE) summary.amountDifference += 1;
    else if (row.result === WITHDRAWAL_STATUSES.OUT_OF_DATE) summary.outOfDate += 1;
    else if (row.result === WITHDRAWAL_STATUSES.AMBIGUOUS) summary.ambiguous += 1;
    const currency = row.currency || "";
    if (currency && Number.isSafeInteger(row.amountCents)) {
      const entry = summary.currencies[currency] || { total: 0, amountCents: 0, matched: 0 };
      entry.total += 1;
      entry.amountCents += Math.abs(row.amountCents);
      if (row.result === WITHDRAWAL_STATUSES.MATCHED) entry.matched += 1;
      summary.currencies[currency] = entry;
    }
  }
  summary.pending = summary.total - summary.matched;
  return summary;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function documentsLabel(complement) {
  return (complement?.documents || []).map((doc) => {
    const parts = [doc.uuid ? shortUuid(doc.uuid) : ""];
    if (doc.serieFolio) parts.push(doc.serieFolio);
    if (Number.isSafeInteger(doc.impPagadoCents)) parts.push(`$${centsText(doc.impPagadoCents)}`);
    if (doc.numParcialidad) parts.push(`parcialidad ${doc.numParcialidad}`);
    return parts.filter(Boolean).join(" · ");
  }).join(" | ");
}

export function buildWithdrawalDecisionsCsv(rows, decisions, { generatedAt = new Date().toISOString() } = {}) {
  const headers = [
    "fila", "fecha_retiro", "importe_retiro", "moneda", "referencia", "estado_cruce",
    "complemento_uuid", "complemento_serie_folio", "fecha_pago", "importe_complemento",
    "diferencia_importe", "facturas_pagadas", "estado_revision", "motivo",
  ];
  const lines = (Array.isArray(rows) ? rows : []).map((row) => {
    const decidable = row.kind === "withdrawal" && Array.isArray(row.candidates) && row.candidates.length > 0;
    const decision = decidable ? getDecision(decisions, String(row.rowNumber)) : null;
    const status = decidable ? decisionStatusLabel(decision?.status) : "—";
    const complement = row.complement;
    return [
      row.kind === "withdrawal" ? row.rowNumber ?? "" : "",
      row.dateIso || "",
      row.kind === "withdrawal" ? centsText(row.amountCents) : "",
      row.kind === "withdrawal" ? row.currency || "" : complement?.moneda || "",
      row.reference || "",
      withdrawalStatusLabel(row.result),
      complement?.uuid || "",
      complement?.serieFolio || "",
      complement?.fechaPago || "",
      complement ? centsText(complement.montoCents) : "",
      complement && row.kind === "withdrawal" ? centsText(complement.amountDifferenceCents ?? (Math.abs(row.amountCents) - complement.montoCents)) : "",
      documentsLabel(complement),
      row.kind === "withdrawal" ? status : "—",
      decision?.reason || "",
    ].map(csvCell).join(",");
  });
  const metadata = [
    "# ContaIA Conciliación bancaria · tablero Retiros ↔ Complementos de pago",
    "# Cruce local por importe exacto en centavos, fecha (± tolerancia) y referencia; el RFC se muestra como evidencia de dirección, no como criterio.",
    "# Un retiro confirmado no es una conciliación contabilizada ni una validación ante el SAT.",
    `# Generado localmente: ${generatedAt}`,
    "# Esquema: contaia-reconciliation-withdrawals-v1",
  ];
  return `${metadata.join("\n")}\n${headers.join(",")}\n${lines.join("\n")}${lines.length ? "\n" : ""}`;
}
