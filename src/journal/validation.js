import { accountMap, isAccountEligible, validateCatalog } from "./catalog.js";
import { addMinor, normalizeCurrency, subtractMinor } from "./money.js";
import { validPeriod } from "./cfdi-policy.js";

export function validateJournalDraft(draft, catalog) {
  const errors = [...(Array.isArray(draft?.errors) ? draft.errors : [])];
  const warnings = [...(Array.isArray(draft?.warnings) ? draft.warnings : [])];
  errors.push(...validateCatalog(catalog));
  if (!draft?.companyLocalId || !validPeriod(draft.period)) errors.push("Confirma empresa y periodo mensual antes de aprobar.");
  const accounts = accountMap(catalog);
  const totals = new Map();
  const lines = Array.isArray(draft?.lines) ? draft.lines : [];
  if (lines.length < 2) errors.push("La propuesta necesita al menos dos partidas.");
  // H-04: los mensajes nombran la partida por su posición ("Partida 1"),
  // nunca por su ID interno (`line-1-…`): el ID no le dice nada al usuario.
  for (const [index, line] of lines.entries()) {
    const label = `Partida ${index + 1}`;
    const account = accounts.get(line.accountId);
    const currency = normalizeCurrency(line.amount?.currency);
    if (!account) errors.push(line.accountId ? `La cuenta ${line.accountId} no existe en el catálogo.` : `${label}: elige una cuenta del catálogo.`);
    if (account && !isAccountEligible(account, currency)) errors.push(`La cuenta ${account.codeText} está inactiva, no es imputable o no admite ${currency || "esta moneda"}.`);
    if (!currency) errors.push(`${label}: elige una moneda.`);
    const validAmount = typeof line.amount?.minor === "string" && line.amount.minor.length <= 64 && /^\d+$/.test(line.amount.minor);
    if (!validAmount) errors.push(`${label}: escribe un importe positivo.`);
    if (line.amount?.scale !== 2) errors.push("Todas las partidas deben usar la misma escala de centavos; no se suman escalas distintas.");
    if (!line.side || !["debit", "credit"].includes(line.side)) errors.push(`${label}: elige cargo o abono.`);
    if (validAmount && BigInt(line.amount.minor) === 0n) errors.push(`${label}: escribe un importe positivo.`);
    if (currency && validAmount && ["debit", "credit"].includes(line.side) && line.amount.scale === 2) {
      const current = totals.get(currency) || { debit: [], credit: [] };
      current[line.side].push(line.amount.minor);
      totals.set(currency, current);
    }
  }
  if (new Set(draft?.sourceRefs || []).size !== (draft?.sourceRefs || []).length) errors.push("Una misma fuente fue seleccionada más de una vez.");
  const totalsByCurrency = [...totals.entries()].map(([currency, sides]) => {
    const debit = addMinor(sides.debit);
    const credit = addMinor(sides.credit);
    const difference = subtractMinor(debit, credit);
    if (difference !== "0") errors.push(`La póliza no cuadra en ${currency}: diferencia ${difference} unidades menores.`);
    return { currency, debit, credit, difference };
  });
  if (!totalsByCurrency.length) errors.push("No hay totales monetarios válidos para revisar.");
  const uniqueErrors = [...new Set(errors)];
  const uniqueWarnings = [...new Set(warnings)];
  const warningsAcknowledged = draft?.warningsAcknowledged === true;
  return {
    errors: uniqueErrors,
    warnings: uniqueWarnings,
    totalsByCurrency,
    canApprove: uniqueErrors.length === 0 && (uniqueWarnings.length === 0 || warningsAcknowledged),
    status: uniqueErrors.length || (uniqueWarnings.length && !warningsAcknowledged) ? "review" : "ready",
  };
}
