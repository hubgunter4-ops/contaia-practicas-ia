// ContaIA · Totales con origen (punto 6 de la propuesta).
//
// Subtotales por cuenta y moneda, IVA por tasa y comprobación
// Debe=Haber en centavos antes de contabilizar, mostrando de dónde sale
// cada total. Nunca se mezclan monedas distintas: cada total lleva su
// moneda y el cuadre se comprueba por moneda. Puro: no toca el estado.

import { addMinor, decimalToMinor, subtractMinor } from "./money.js";

function rateLabel(rate) {
  const parsed = Number.parseFloat(String(rate || "").replace(",", "."));
  if (!Number.isFinite(parsed)) return "Tasa no indicada";
  return `${(parsed * 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
}

function rateKey(rate) {
  const parsed = Number.parseFloat(String(rate || "").replace(",", "."));
  return Number.isFinite(parsed) ? String(parsed) : "sin-tasa";
}

// Pólizas aprobadas y contabilizadas del periodo: subtotales por cuenta
// y moneda, y cuadre Debe=Haber en centavos por moneda.
export function buildJournalTotals({ drafts = [], sources = [], period = "", catalog = null } = {}) {
  const counted = drafts.filter((draft) =>
    ["approved", "posted"].includes(draft.status) && (!period || draft.period === period));
  const accountNames = new Map(
    (catalog?.accounts || []).map((account) => [account.accountId, `${account.codeText} · ${account.name}`]),
  );
  const byAccount = new Map();
  const byCurrency = new Map();
  for (const draft of counted) {
    for (const line of draft.lines || []) {
      const currency = line.amount?.currency || "MXN";
      const minor = typeof line.amount?.minor === "string" && /^\d+$/.test(line.amount.minor) ? line.amount.minor : "0";
      const accountKey = `${line.accountId}|${currency}`;
      const accountEntry = byAccount.get(accountKey) || {
        accountId: line.accountId,
        accountLabel: accountNames.get(line.accountId) || line.accountId,
        currency,
        debitMinor: "0",
        creditMinor: "0",
        draftIds: new Set(),
      };
      accountEntry[line.side === "credit" ? "creditMinor" : "debitMinor"] = addMinor([
        accountEntry[line.side === "credit" ? "creditMinor" : "debitMinor"], minor,
      ]);
      accountEntry.draftIds.add(draft.draftId);
      byAccount.set(accountKey, accountEntry);
      const currencyEntry = byCurrency.get(currency) || { currency, debitMinor: "0", creditMinor: "0", draftIds: new Set() };
      currencyEntry[line.side === "credit" ? "creditMinor" : "debitMinor"] = addMinor([
        currencyEntry[line.side === "credit" ? "creditMinor" : "debitMinor"], minor,
      ]);
      currencyEntry.draftIds.add(draft.draftId);
      byCurrency.set(currency, currencyEntry);
    }
  }
  const accounts = [...byAccount.values()].map((entry) => ({
    ...entry,
    draftIds: [...entry.draftIds],
    draftCount: entry.draftIds.size,
    origin: `De ${entry.draftIds.size} póliza(s) aprobada(s) o contabilizada(s) del periodo`,
  })).sort((a, b) => a.accountLabel.localeCompare(b.accountLabel));
  const currencies = [...byCurrency.values()].map((entry) => ({
    currency: entry.currency,
    debitMinor: entry.debitMinor,
    creditMinor: entry.creditMinor,
    differenceMinor: subtractMinor(entry.debitMinor, entry.creditMinor),
    draftCount: entry.draftIds.size,
    balanced: subtractMinor(entry.debitMinor, entry.creditMinor) === "0",
    origin: `De ${entry.draftIds.size} póliza(s) aprobada(s) o contabilizada(s) del periodo`,
  })).sort((a, b) => a.currency.localeCompare(b.currency));

  // IVA por tasa desde los CFDI I del periodo (traslados 002 con factor
  // Tasa) y retenciones por impuesto. Los importes salen del XML tal
  // cual; no se prorratea ni se infiere nada.
  const vatByRate = new Map();
  const retentions = new Map();
  for (const source of sources) {
    if (source.kind !== "invoice" || !source.cfdi || source.cfdi.tipo !== "I") continue;
    if (period && String(source.date || "").slice(0, 7) !== period) continue;
    for (const detail of source.cfdi.taxDetails || []) {
      const base = decimalToMinor(detail.base, { scale: 2 });
      const amount = decimalToMinor(detail.amount, { scale: 2 });
      if (!base || !amount) continue;
      if (detail.kind === "transfer" && detail.tax === "002" && detail.factor === "Tasa") {
        const key = rateKey(detail.rate);
        const entry = vatByRate.get(key) || {
          rate: detail.rate, rateLabel: rateLabel(detail.rate),
          baseMinor: "0", vatMinor: "0", currency: source.currency || "MXN",
          invoiceIds: new Set(),
        };
        entry.baseMinor = addMinor([entry.baseMinor, base.minor]);
        entry.vatMinor = addMinor([entry.vatMinor, amount.minor]);
        entry.invoiceIds.add(source.sourceId);
        vatByRate.set(key, entry);
      }
      if (detail.kind === "retention") {
        const key = String(detail.tax || "sin-impuesto");
        const entry = retentions.get(key) || {
          tax: key, baseMinor: "0", amountMinor: "0",
          currency: source.currency || "MXN", invoiceIds: new Set(),
        };
        entry.baseMinor = addMinor([entry.baseMinor, base.minor]);
        entry.amountMinor = addMinor([entry.amountMinor, amount.minor]);
        entry.invoiceIds.add(source.sourceId);
        retentions.set(key, entry);
      }
    }
  }
  const vat = [...vatByRate.values()].map((entry) => ({
    ...entry,
    invoiceCount: entry.invoiceIds.size,
    origin: `De ${entry.invoiceIds.size} factura(s) del periodo`,
  })).sort((a, b) => a.rateLabel.localeCompare(b.rateLabel));
  const retained = [...retentions.values()].map((entry) => ({
    ...entry,
    invoiceCount: entry.invoiceIds.size,
    origin: `De ${entry.invoiceIds.size} factura(s) del periodo`,
  })).sort((a, b) => a.tax.localeCompare(b.tax));

  return {
    period,
    countedDraftCount: counted.length,
    accounts,
    currencies,
    balanced: currencies.every((entry) => entry.balanced),
    vat,
    retentions: retained,
    multiCurrency: currencies.length > 1,
  };
}
