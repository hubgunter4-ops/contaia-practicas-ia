// Generador de reglas de contabilización (Bloque 34).
// Módulo puro: sin DOM, sin efectos secundarios al importarse y sin
// llamadas a ningún modelo. La "IA" aquí es un motor local de patrones:
// una regla propone qué cuenta va al Debe y cuál al Haber para CFDI del
// mismo patrón, y solo existe cuando el usuario la pide explícitamente
// (botón "Generar regla"). Cada propuesta exige confirmación humana;
// nada se contabiliza solo, nada valida ante el SAT ni emite dictámenes.
// Todo vive solo en la sesión (sessionStorage); fuera de ella no se guarda.
import { decimalToMinor } from "./money.js";
import { accountMap, isAccountEligible } from "./catalog.js";

export const RULE_GENERATOR_STORAGE_KEY = "contaia.journal.rule-generator.v1";
const MAX_REASON_CHARS = 200;
const MAX_PROPOSALS_PER_REQUEST = 10;

function fnv1a(text) {
  let hash = 2166136261;
  for (const character of String(text ?? "")) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

export function normalizeConceptDescription(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function taxRateOf(invoice) {
  const amount = (field) => Number(invoice?.[field] || 0);
  if (amount("iva16") > 0 || amount("baseIva16") > 0) return "16";
  if (amount("iva8") > 0 || amount("baseIva8") > 0) return "8";
  if (amount("iva0") > 0 || amount("baseIva0") > 0) return "0";
  return "sin-iva";
}

function firstConcept(invoice) {
  const concepts = Array.isArray(invoice?.conceptos) ? invoice.conceptos : [];
  return concepts[0] || null;
}

export function patternKeyForInvoice(invoice) {
  const concept = firstConcept(invoice);
  // El RFC entra solo como huella opaca: la clave nunca contiene el RFC
  // ni el UUID, y la etiqueta mostrada al usuario tampoco los lleva.
  return [
    "rule-pattern-v1",
    String(invoice?.tipo || "sin-tipo").toUpperCase(),
    String(invoice?.metodoPago || "sin-metodo").toUpperCase(),
    fnv1a(String(invoice?.rfcEmisor || "").trim().toUpperCase()),
    String(concept?.claveProdServ || "sin-clave").trim(),
    normalizeConceptDescription(concept?.descripcion),
    taxRateOf(invoice),
    String(invoice?.moneda || "sin-moneda").toUpperCase(),
  ].join("|");
}

function typeLabel(tipo) {
  return ({ I: "Factura de ingreso", E: "Nota de crédito", P: "Complemento de pago", N: "Nómina", T: "Traslado" })[String(tipo || "").toUpperCase()] || `CFDI tipo ${String(tipo || "pendiente")}`;
}

export function describePattern(invoice) {
  const concept = firstConcept(invoice);
  const rate = taxRateOf(invoice);
  const rateLabel = rate === "sin-iva" ? "sin IVA" : `IVA ${rate}%`;
  const conceptLabel = concept?.descripcion
    ? `${String(concept.descripcion).trim().slice(0, 60)}${concept.claveProdServ ? ` (${String(concept.claveProdServ).trim()})` : ""}`
    : "sin concepto visible";
  const parts = [
    typeLabel(invoice?.tipo),
    String(invoice?.metodoPago || "método pendiente").toUpperCase(),
    rateLabel,
    String(invoice?.moneda || "moneda pendiente").toUpperCase(),
    conceptLabel,
  ];
  if (invoice?.nombreEmisor) parts.push(`Emisor: ${String(invoice.nombreEmisor).trim().slice(0, 60)}`);
  return parts.join(" · ");
}

function toCents(value) {
  const parsed = decimalToMinor(value, { scale: 2 });
  if (!parsed) return null;
  try { return BigInt(parsed.minor); } catch { return null; }
}

export function verifyLinesBalance(lines) {
  // amountCents ya viene en centavos (cadena entera); no se vuelve a
  // convertir desde decimales, o el cuadre se calcularía cien veces mayor.
  let debit = 0n;
  let credit = 0n;
  for (const line of Array.isArray(lines) ? lines : []) {
    const raw = line?.amountCents;
    if (typeof raw !== "string" || !/^-?\d+$/.test(raw)) return { balanced: false, debitCents: debit.toString(), creditCents: credit.toString() };
    const amount = BigInt(raw);
    if (line?.side === "debit") debit += amount;
    else if (line?.side === "credit") credit += amount;
    else return { balanced: false, debitCents: debit.toString(), creditCents: credit.toString() };
  }
  return { balanced: debit === credit, debitCents: debit.toString(), creditCents: credit.toString() };
}

export function findTaxAccount(catalog, kind) {
  const accounts = Array.isArray(catalog?.accounts) ? catalog.accounts : [];
  const text = (account) => `${account?.codeText || ""} ${account?.name || ""}`.toLowerCase();
  const matches = (account, ...patterns) => patterns.every((pattern) => pattern.test(text(account)));
  const eligible = accounts.filter((account) => isAccountEligible(account));
  if (kind === "iva-trasladado") {
    return eligible.find((account) => matches(account, /iva/, /trasladad/))
      || eligible.find((account) => matches(account, /iva/)) || null;
  }
  if (kind === "iva-acreditable") {
    return eligible.find((account) => matches(account, /iva/, /acreditabl/))
      || eligible.find((account) => matches(account, /iva/)) || null;
  }
  if (kind === "ieps") return eligible.find((account) => matches(account, /ieps/)) || null;
  return null;
}

export function resolveCompanySide({ businessRfc = "", companySide = "unknown", invoice = {} } = {}) {
  if (companySide === "issuer" || companySide === "receiver") return { side: companySide, source: "explicit" };
  const rfc = String(businessRfc || "").trim().toUpperCase();
  if (!rfc) return null;
  if (rfc === String(invoice?.rfcEmisor || "").trim().toUpperCase()) return { side: "issuer", source: "rfc" };
  if (rfc === String(invoice?.rfcReceptor || "").trim().toUpperCase()) return { side: "receiver", source: "rfc" };
  return null;
}

function candidateScore(rule, invoice) {
  const concept = firstConcept(invoice);
  let score = 40;
  if (rule?.conceptKey && concept && rule.conceptKey === `${String(concept.claveProdServ || "").trim()}|${normalizeConceptDescription(concept.descripcion)}`) score += 20;
  if (rule?.tipo === invoice?.tipo) score += 10;
  return score;
}

function collectCandidates(confirmedRules, invoice, suggestedDebitId, suggestedCreditId, confidence) {
  const concept = firstConcept(invoice);
  const conceptKey = concept ? `${String(concept.claveProdServ || "").trim()}|${normalizeConceptDescription(concept.descripcion)}` : "";
  const debit = [];
  const credit = [];
  for (const rule of Array.isArray(confirmedRules) ? confirmedRules : []) {
    if (rule?.patternKey === patternKeyForInvoice(invoice)) continue;
    if (!rule?.conceptKey || rule.conceptKey !== conceptKey) continue;
    const score = candidateScore(rule, invoice);
    if (rule.debitAccountId && rule.debitAccountId !== suggestedDebitId && !debit.some((entry) => entry.accountId === rule.debitAccountId)) debit.push({ accountId: rule.debitAccountId, score });
    if (rule.creditAccountId && rule.creditAccountId !== suggestedCreditId && !credit.some((entry) => entry.accountId === rule.creditAccountId)) credit.push({ accountId: rule.creditAccountId, score });
  }
  const ambiguous = [...debit, ...credit].some((entry) => entry.score >= confidence - 10);
  return { debit, credit, ambiguous };
}

// Solo se ejecuta por llamada explícita. Importar este módulo, cargar un
// análisis o montar el workspace nunca genera propuestas: no hay efectos
// secundarios fuera de esta función.
export function buildRuleProposal({ invoices = [], target = null, catalog = null, confirmedRules = [], businessRfc = "", companySide = "unknown" } = {}) {
  if (!target || typeof target !== "object") return { blocked: true, reason: "missing_invoice", message: "Selecciona una factura CFDI para generar una regla." };
  const tipo = String(target.tipo || "").toUpperCase();
  if (tipo !== "I" && tipo !== "E") {
    return { blocked: true, reason: "unsupported_type", message: `El CFDI tipo ${tipo || "pendiente"} no genera una regla de póliza: los complementos de pago y otros tipos se contabilizan desde el ciclo CFDI, no desde una regla de factura.` };
  }
  const resolved = resolveCompanySide({ businessRfc, companySide, invoice: target });
  if (!resolved) {
    return { blocked: true, reason: "missing_company_side", message: "Confirma el papel de la empresa (emisor o receptor) o captura el RFC de tu comercio/empresa para generar la regla. El motor no infiere el papel desde el tipo de CFDI." };
  }
  const { side, source: sideSource } = resolved;
  const accounts = accountMap(catalog);
  const mainDebitId = side === "issuer" ? (tipo === "I" ? "105-CLIENTES" : "401-VENTAS") : (tipo === "I" ? "501-GASTOS" : "201-PROVEEDORES");
  const mainCreditId = side === "issuer" ? (tipo === "I" ? "401-VENTAS" : "105-CLIENTES") : (tipo === "I" ? "201-PROVEEDORES" : "501-GASTOS");
  const mainDebit = accounts.get(mainDebitId);
  const mainCredit = accounts.get(mainCreditId);
  if (!mainDebit || !isAccountEligible(mainDebit) || !mainCredit || !isAccountEligible(mainCredit)) {
    return { blocked: true, reason: "missing_account", message: `El catálogo no tiene activas las cuentas ${mainDebitId} y ${mainCreditId} que necesita esta regla. Revísalas en la pestaña Catálogo.` };
  }
  const totalCents = toCents(target.total);
  const subtotalCents = toCents(target.subtotal);
  const discountCents = toCents(target.descuento ?? 0) ?? 0n;
  const ivaCents = (toCents(target.iva16 ?? 0) ?? 0n) + (toCents(target.iva8 ?? 0) ?? 0n) + (toCents(target.iva0 ?? 0) ?? 0n);
  const iepsCents = toCents(target.ieps ?? 0) ?? 0n;
  const retentionCents = toCents(target.ivaRetenido ?? 0) ?? 0n;
  if (totalCents === null || subtotalCents === null || totalCents <= 0n) {
    return { blocked: true, reason: "amounts_unavailable", message: "El CFDI no trae importes utilizables en centavos; sin total y subtotal no se puede proponer una póliza que cuadre." };
  }
  if (retentionCents > 0n) {
    return { blocked: true, reason: "retentions_not_supported", message: "El CFDI tiene retenciones y la regla no las representa. Revísalas a mano antes de contabilizar." };
  }
  if (totalCents !== subtotalCents - discountCents + ivaCents + iepsCents) {
    return { blocked: true, reason: "invoice_amounts_inconsistent", message: "Los importes del CFDI no cuadran entre sí (total distinto de subtotal − descuento + impuestos). No se propone una regla sobre cifras inconsistentes." };
  }
  const baseCents = totalCents - ivaCents - iepsCents;
  if (baseCents <= 0n) {
    return { blocked: true, reason: "invalid_base", message: "La base del CFDI no es positiva después de impuestos; no se puede proponer una póliza." };
  }
  let taxAccount = null;
  let taxKind = "";
  if (ivaCents > 0n) {
    taxKind = side === "issuer" ? "iva-trasladado" : "iva-acreditable";
    taxAccount = findTaxAccount(catalog, taxKind);
    if (!taxAccount) {
      const wanted = side === "issuer" ? "IVA trasladado" : "IVA acreditable";
      return { blocked: true, reason: "missing_tax_account", message: `El CFDI tiene IVA y el catálogo no tiene una cuenta de ${wanted}. Agrégala en la pestaña Catálogo (por ejemplo, 216-IVA-TRASLADADO o 119-IVA-ACREDITABLE) para proponer esta regla.` };
    }
  }
  let iepsAccount = null;
  if (iepsCents > 0n) {
    iepsAccount = findTaxAccount(catalog, "ieps");
    if (!iepsAccount) return { blocked: true, reason: "missing_tax_account", message: "El CFDI tiene IEPS y el catálogo no tiene una cuenta de IEPS. Agrégala en la pestaña Catálogo para proponer esta regla." };
  }

  const patternKey = patternKeyForInvoice(target);
  const patternLabel = describePattern(target);
  const concept = firstConcept(target);
  const conceptKey = concept ? `${String(concept.claveProdServ || "").trim()}|${normalizeConceptDescription(concept.descripcion)}` : "";
  const existing = (Array.isArray(confirmedRules) ? confirmedRules : []).find((rule) => rule.patternKey === patternKey) || null;
  const conceptSeen = (Array.isArray(confirmedRules) ? confirmedRules : []).some((rule) => rule.conceptKey === conceptKey && conceptKey !== "|");

  const debitAccountId = existing?.debitAccountId || mainDebitId;
  const creditAccountId = existing?.creditAccountId || mainCreditId;
  const debitAccount = accounts.get(debitAccountId);
  const creditAccount = accounts.get(creditAccountId);
  if (!debitAccount || !isAccountEligible(debitAccount) || !creditAccount || !isAccountEligible(creditAccount)) {
    return { blocked: true, reason: "missing_account", message: "La regla confirmada para este patrón usa una cuenta que ya no está activa en el catálogo. Revísala en la pestaña Catálogo." };
  }

  // Líneas en centavos. El Debe es el total y el Haber es base + impuestos,
  // así que el cuadre se verifica además de construirse.
  const lines = [];
  const debitLines = [];
  const creditLines = [];
  if (side === "issuer") {
    if (tipo === "I") {
      debitLines.push({ side: "debit", accountId: debitAccountId, amountCents: totalCents.toString(), label: "Total a cobrar" });
      creditLines.push({ side: "credit", accountId: creditAccountId, amountCents: baseCents.toString(), label: "Base de la venta" });
    } else {
      debitLines.push({ side: "debit", accountId: debitAccountId, amountCents: baseCents.toString(), label: "Base devuelta" });
      creditLines.push({ side: "credit", accountId: creditAccountId, amountCents: totalCents.toString(), label: "Total a devolver" });
    }
  } else if (tipo === "I") {
    debitLines.push({ side: "debit", accountId: debitAccountId, amountCents: baseCents.toString(), label: "Base del gasto" });
    creditLines.push({ side: "credit", accountId: creditAccountId, amountCents: totalCents.toString(), label: "Total a pagar" });
  } else {
    debitLines.push({ side: "debit", accountId: debitAccountId, amountCents: totalCents.toString(), label: "Total a recuperar" });
    creditLines.push({ side: "credit", accountId: creditAccountId, amountCents: baseCents.toString(), label: "Base devuelta" });
  }
  if (ivaCents > 0n && taxAccount) {
    const taxLine = { side: side === "issuer" ? "credit" : "debit", accountId: taxAccount.accountId, amountCents: ivaCents.toString(), label: side === "issuer" ? "IVA trasladado" : "IVA acreditable" };
    if (taxLine.side === "debit") debitLines.push(taxLine); else creditLines.push(taxLine);
  }
  if (iepsCents > 0n && iepsAccount) {
    const iepsLine = { side: side === "issuer" ? "credit" : "debit", accountId: iepsAccount.accountId, amountCents: iepsCents.toString(), label: "IEPS" };
    if (iepsLine.side === "debit") debitLines.push(iepsLine); else creditLines.push(iepsLine);
  }
  lines.push(...debitLines, ...creditLines);
  const balance = verifyLinesBalance(lines);
  if (!balance.balanced) {
    return { blocked: true, reason: "unbalanced", message: "La póliza propuesta no cuadra en centavos (Debe distinto de Haber). No se emite la propuesta." };
  }

  const batch = Array.isArray(invoices) ? invoices : [];
  const coverageCount = batch.filter((invoice) => patternKeyForInvoice(invoice) === patternKey).length;
  const coverage = batch.length ? Math.round((coverageCount / batch.length) * 100) : 0;

  let confidence = 50;
  if (existing) confidence += 30;
  if (sideSource === "explicit") confidence += 10;
  if (!conceptSeen && !existing) confidence -= 20;
  confidence = Math.max(5, Math.min(95, confidence));

  const candidates = collectCandidates(confirmedRules, target, debitAccountId, creditAccountId, confidence);

  return {
    proposal: {
      proposalId: `rule-proposal:${fnv1a(patternKey)}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      patternKey,
      patternLabel,
      conceptKey,
      tipo,
      metodoPago: String(target.metodoPago || "").toUpperCase(),
      taxRate: taxRateOf(target),
      currency: String(target.moneda || "").toUpperCase(),
      companySide: side,
      sideSource,
      debitAccountId,
      creditAccountId,
      taxAccountId: taxAccount?.accountId || "",
      iepsAccountId: iepsAccount?.accountId || "",
      lines,
      debitTotalCents: balance.debitCents,
      creditTotalCents: balance.creditCents,
      balanced: true,
      confidence,
      coverage,
      coverageCount,
      batchCount: batch.length,
      candidates,
      ambiguous: candidates.ambiguous,
      basedOnConfirmedRule: Boolean(existing),
      reuseCount: existing?.reuseCount || 0,
      createdAt: new Date().toISOString(),
    },
  };
}

export function confirmProposal(confirmedRules, proposal, { debitAccountId, creditAccountId, reason = "" } = {}) {
  const rules = Array.isArray(confirmedRules) ? [...confirmedRules] : [];
  const index = rules.findIndex((rule) => rule.patternKey === proposal.patternKey);
  const unchanged = debitAccountId === proposal.debitAccountId && creditAccountId === proposal.creditAccountId;
  const now = new Date().toISOString();
  const cleanReason = String(reason ?? "").trim().slice(0, MAX_REASON_CHARS);
  if (index >= 0) {
    const existing = rules[index];
    const rule = {
      ...existing,
      debitAccountId,
      creditAccountId,
      taxAccountId: proposal.taxAccountId || existing.taxAccountId || "",
      iepsAccountId: proposal.iepsAccountId || existing.iepsAccountId || "",
      reuseCount: existing.reuseCount + (unchanged ? 1 : 0),
      lastUsedAt: now,
      reason: cleanReason,
    };
    rules[index] = rule;
    return { rules, rule, reused: unchanged };
  }
  const rule = {
    patternKey: proposal.patternKey,
    patternLabel: proposal.patternLabel,
    conceptKey: proposal.conceptKey || "",
    tipo: proposal.tipo,
    metodoPago: proposal.metodoPago,
    taxRate: proposal.taxRate,
    currency: proposal.currency,
    companySide: proposal.companySide,
    debitAccountId,
    creditAccountId,
    taxAccountId: proposal.taxAccountId || "",
    iepsAccountId: proposal.iepsAccountId || "",
    reuseCount: 0,
    confirmedAt: now,
    lastUsedAt: now,
    reason: cleanReason,
  };
  rules.push(rule);
  return { rules, rule, reused: false };
}

// Métricas de la sesión (en memoria + sessionStorage, solo sesión).
export function createRuleMetrics() {
  return { generated: 0, confirmed: 0, rejected: 0, edited: 0, firstSuggestionCorrect: 0, firstSuggestionTotal: 0, reuseTotal: 0 };
}

export function recordRuleGenerated(metrics, count = 1) {
  const next = { ...(metrics || createRuleMetrics()) };
  next.generated = Math.max(0, Number(next.generated || 0) + Math.max(0, Number(count) || 0));
  return next;
}

export function recordRuleDecision(metrics, { outcome, firstSuggestionKept = false, reused = false } = {}) {
  const next = { ...(metrics || createRuleMetrics()) };
  if (outcome === "confirmed") next.confirmed = Number(next.confirmed || 0) + 1;
  else if (outcome === "rejected") next.rejected = Number(next.rejected || 0) + 1;
  else if (outcome === "edited") next.edited = Number(next.edited || 0) + 1;
  else throw new TypeError(`Resultado de decisión no válido: ${outcome}`);
  if (outcome === "confirmed" || outcome === "edited") {
    next.firstSuggestionTotal = Number(next.firstSuggestionTotal || 0) + 1;
    if (firstSuggestionKept) next.firstSuggestionCorrect = Number(next.firstSuggestionCorrect || 0) + 1;
  }
  if (reused) next.reuseTotal = Number(next.reuseTotal || 0) + 1;
  return next;
}

export function summarizeRuleMetrics(metrics) {
  const source = metrics || createRuleMetrics();
  const generated = Number(source.generated || 0);
  const confirmed = Number(source.confirmed || 0);
  const rejected = Number(source.rejected || 0);
  const edited = Number(source.edited || 0);
  const decided = confirmed + rejected + edited;
  const firstSuggestionTotal = Number(source.firstSuggestionTotal || 0);
  const firstSuggestionCorrect = Number(source.firstSuggestionCorrect || 0);
  return {
    generated,
    confirmed,
    rejected,
    edited,
    reuseTotal: Number(source.reuseTotal || 0),
    acceptanceRate: decided ? Math.round(((confirmed + edited) / decided) * 100) : null,
    firstSuggestionAccuracy: firstSuggestionTotal ? Math.round((firstSuggestionCorrect / firstSuggestionTotal) * 100) : null,
  };
}

export function getRuleGeneratorStorage() {
  try {
    return typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null;
  } catch { return null; }
}

export function saveRuleGeneratorState(storage, companyLocalId, { confirmedRules = [], metrics = createRuleMetrics() } = {}) {
  if (!storage || !companyLocalId) return false;
  try {
    storage.setItem(RULE_GENERATOR_STORAGE_KEY, JSON.stringify({
      companyLocalId: String(companyLocalId),
      confirmedRules: Array.isArray(confirmedRules) ? confirmedRules : [],
      metrics: metrics || createRuleMetrics(),
      savedAt: new Date().toISOString(),
    }));
    return true;
  } catch { return false; }
}

export function loadRuleGeneratorState(storage, companyLocalId) {
  const empty = { confirmedRules: [], metrics: createRuleMetrics() };
  if (!storage || !companyLocalId) return empty;
  try {
    const raw = storage.getItem(RULE_GENERATOR_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.companyLocalId !== String(companyLocalId)) return empty;
    const confirmedRules = Array.isArray(parsed.confirmedRules)
      ? parsed.confirmedRules.filter((rule) => rule && typeof rule.patternKey === "string" && rule.debitAccountId && rule.creditAccountId)
      : [];
    const metrics = { ...createRuleMetrics(), ...(parsed.metrics && typeof parsed.metrics === "object" ? parsed.metrics : {}) };
    return { confirmedRules, metrics };
  } catch { return empty; }
}

export function clearRuleGeneratorState(storage) {
  if (!storage) return false;
  try { storage.removeItem(RULE_GENERATOR_STORAGE_KEY); return true; } catch { return false; }
}

export { MAX_PROPOSALS_PER_REQUEST };
