// ContaIA · Pase de Pólizas a Libro diario (punto 1 de la propuesta).
//
// Una póliza aprobada, al pulsar Contabilizar, crea su asiento en Libro
// diario con las mismas cuentas y el mismo cuadre Debe=Haber en centavos.
// El asiento guarda de qué CFDI viene (UUID) y de qué póliza (draftId).
// Si la póliza no cuadra en centavos, no se crea nada: la póliza sigue
// aprobada y se muestra el motivo en lenguaje llano.

import { folioFor, ledgerTotals, minorToDecimalText, validateLedgerEntry } from "./ledger.js";
import { ledgerState } from "./workspace.js";
import { LEDGER_SESSION_SCHEMA_VERSION, pickLedgerState, saveLedgerSession } from "./session-persistence.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
import { getToolStateClient, getToolStateUserId, scheduleToolStateSave } from "../app/tool-state-store.js";

function draftConcept(draft, sourceLabels) {
  const rule = String(draft?.ruleId || draft?.eventKind || "").trim();
  const firstLabel = String(sourceLabels?.[0] || "").trim();
  const base = rule ? `Póliza ${rule}` : "Póliza sugerida";
  return firstLabel ? `${base} · ${firstLabel}` : base;
}

// Construye el asiento candidato sin guardarlo. Devuelve
// `{ ok: true, entry }` o `{ ok: false, reason, errors }`
// (reason: "unbalanced" | "invalid").
export function buildLedgerEntryFromJournalDraft(draft, { catalog, date, sourceUuids = [], sourceLabels = [] } = {}) {
  // Fecha del asiento: la del primer documento de origen; si ninguna
  // fuente trae fecha válida, el primer día del periodo de la póliza.
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? String(date) : "";
  const period = String(draft?.period || "");
  const entryDate = validDate || (/^\d{4}-\d{2}$/.test(period) ? `${period}-01` : "");
  const lines = (draft?.lines || []).map((line, index) => ({
    lineId: line.lineId || `line-${index + 1}`,
    accountId: line.accountId,
    side: line.side,
    amountText: minorToDecimalText(line.amount?.minor, 2),
    amountMinor: String(line.amount?.minor ?? ""),
    concept: line.concept || "",
  }));
  const entry = {
    folio: folioFor(ledgerState.nextFolio),
    date: entryDate,
    period: String(draft?.period || ""),
    concept: draftConcept(draft, sourceLabels),
    origin: "cfdi",
    sourceRefs: [...sourceUuids],
    sourceLabels: [...sourceLabels],
    journalDraftId: String(draft?.draftId || ""),
    lines,
    status: "saved",
  };
  // La advertencia de referencia CFDI del Libro se da por leída aquí:
  // la póliza ya pasó su propia validación (empresa y periodo) y el
  // usuario pulsó Contabilizar de forma explícita.
  const validation = validateLedgerEntry({ entry, catalog, companyLocalId: draft?.companyLocalId, warningsAcknowledged: true });
  if (!validation.canApprove) {
    const unbalanced = validation.errors.some((message) => String(message).includes("no cuadra"));
    return { ok: false, reason: unbalanced ? "unbalanced" : "invalid", errors: validation.errors };
  }
  const totals = ledgerTotals(lines);
  return { ok: true, entry: { ...entry, totals } };
}

// Crea el asiento en Libro diario y lo persiste (sesión + nube, clave
// "ledger"). Devuelve `{ ok: true, entry }` o `{ ok: false, reason, errors }`.
// No consume folio si la validación falla.
export function appendJournalDraftToLedger(draft, options = {}) {
  const built = buildLedgerEntryFromJournalDraft(draft, options);
  if (!built.ok) return built;
  const entry = { ...built.entry, savedAt: new Date().toISOString() };
  ledgerState.savedEntries = [...ledgerState.savedEntries, entry];
  ledgerState.nextFolio += 1;
  const storage = getSessionStorage();
  saveLedgerSession(storage, ledgerState, { scope: readSessionScope(storage) });
  scheduleToolStateSave(getToolStateClient(), {
    toolKey: "ledger",
    userId: getToolStateUserId(),
    state: pickLedgerState(ledgerState),
    schemaVersion: LEDGER_SESSION_SCHEMA_VERSION,
  });
  return { ok: true, entry };
}
