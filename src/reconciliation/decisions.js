// Decisiones de revisión de Conciliación (Bloque 21, P1-6 + P1-9).
// Módulo puro: sin DOM ni dependencias del navegador. La persistencia es
// solo sessionStorage (sesión de la pestaña); nada sale del navegador y
// nada se guarda en Supabase. Una decisión vive mientras la comparación
// que la originó siga vigente: cambiar el mapeo, los ajustes o el archivo
// genera una comparación nueva y las decisiones anteriores no se reutilizan.
import { bankSourceId } from "../app/source-capabilities.js";

export const DECISION_STORAGE_KEY = "contaia.reconciliation.decisions.v1";
export const DECISION_STATUSES = Object.freeze({ CONFIRMED: "confirmed", REJECTED: "rejected" });
const VALID_STATUSES = new Set([DECISION_STATUSES.CONFIRMED, DECISION_STATUSES.REJECTED]);
const MAX_REASON_CHARS = 200;

export function decisionRowKey(row) {
  return String(row?.rowNumber ?? "");
}

export function isDecidableRow(row) {
  return Array.isArray(row?.candidates) && row.candidates.length > 0;
}

export function decisionStatusLabel(status) {
  return status === DECISION_STATUSES.CONFIRMED ? "Confirmado"
    : status === DECISION_STATUSES.REJECTED ? "Rechazado" : "Pendiente";
}

function cleanReason(reason) {
  return String(reason ?? "").trim().slice(0, MAX_REASON_CHARS);
}

export function getDecision(decisions, rowKey) {
  const entry = (decisions || {})[String(rowKey)];
  if (!entry || !VALID_STATUSES.has(entry.status)) return null;
  return { status: entry.status, reason: cleanReason(entry.reason) };
}

export function setDecision(decisions, rowKey, status, reason = "") {
  if (!VALID_STATUSES.has(status)) throw new TypeError(`Estado de decisión no válido: ${status}`);
  const key = String(rowKey);
  if (!key) throw new TypeError("La decisión necesita la fila del movimiento.");
  return { ...(decisions || {}), [key]: { status, reason: cleanReason(reason) } };
}

export function clearDecision(decisions, rowKey) {
  const next = { ...(decisions || {}) };
  delete next[String(rowKey)];
  return next;
}

export function summarizeDecisions(rows, decisions) {
  const summary = { total: 0, decidable: 0, confirmed: 0, rejected: 0, pending: 0 };
  for (const row of Array.isArray(rows) ? rows : []) {
    summary.total += 1;
    if (!isDecidableRow(row)) continue;
    summary.decidable += 1;
    const decision = getDecision(decisions, decisionRowKey(row));
    if (decision?.status === DECISION_STATUSES.CONFIRMED) summary.confirmed += 1;
    else if (decision?.status === DECISION_STATUSES.REJECTED) summary.rejected += 1;
    else summary.pending += 1;
  }
  return summary;
}

// Solo los movimientos confirmados viajan a Pólizas (P1-9). Los ids se
// calculan con la misma función que usa el snapshot de fuentes, así que el
// broker los valida como subconjunto de las fuentes disponibles.
export function confirmedBankSourceIds(movements, decisions) {
  const ids = [];
  (Array.isArray(movements) ? movements : []).forEach((movement, index) => {
    const decision = getDecision(decisions, decisionRowKey(movement));
    if (decision?.status === DECISION_STATUSES.CONFIRMED) ids.push(bankSourceId(movement, index));
  });
  return ids;
}

// Huella de la comparación que originó las decisiones: archivo, mapeo y
// ajustes. Si cualquiera cambia, la comparación es otra y las decisiones
// guardadas no se restauran (evita confirmar con candidatos distintos).
export function comparisonFingerprint({ fileName = "", fileSize = 0, rawRowsLength = 0, headerRow = 0, mapping = {}, settings = {} } = {}) {
  return JSON.stringify({
    fileName: String(fileName), fileSize: Number(fileSize) || 0, rawRowsLength: Number(rawRowsLength) || 0,
    headerRow: Number(headerRow) || 0, mapping, settings,
  });
}

function readStorage(storage) {
  if (!storage) return null;
  try { return storage.getItem(DECISION_STORAGE_KEY); } catch { return null; }
}

function writeStorage(storage, value) {
  if (!storage) return false;
  try { storage.setItem(DECISION_STORAGE_KEY, value); return true; } catch { return false; }
}

export function getSessionStorage() {
  try {
    return typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null;
  } catch { return null; }
}

export function loadStoredDecisions(storage, fingerprint, { scope = null } = {}) {
  const raw = readStorage(storage);
  if (!raw || !fingerprint) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.fingerprint !== fingerprint) return {};
    // Bloque 37: las decisiones quedan ligadas al usuario que las tomó.
    // Un registro sin ámbito (anterior al Bloque 37) se acepta solo
    // cuando no se exige ámbito; con ámbito distinto no se restaura.
    if (scope !== null && parsed.scope !== undefined && parsed.scope !== scope) return {};
    if (scope !== null && parsed.scope === undefined && scope !== "anonymous") return {};
    const stored = parsed.decisions && typeof parsed.decisions === "object" ? parsed.decisions : {};
    const clean = {};
    for (const [key, entry] of Object.entries(stored)) {
      const decision = getDecision(stored, key);
      if (decision) clean[key] = decision;
    }
    return clean;
  } catch { return {}; }
}

export function saveStoredDecisions(storage, fingerprint, decisions, { scope = null } = {}) {
  if (!fingerprint) return false;
  const payload = { fingerprint, decisions: decisions || {}, savedAt: new Date().toISOString() };
  if (scope !== null) payload.scope = scope;
  return writeStorage(storage, JSON.stringify(payload));
}

/** Borra las decisiones guardadas de la sesión (cierre de sesión / cambio de usuario). */
export function clearStoredDecisions(storage) {
  if (!storage) return false;
  try { storage.removeItem(DECISION_STORAGE_KEY); return true; } catch { return false; }
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function centsToDecimal(cents) {
  if (!Number.isSafeInteger(cents)) return "";
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

export function buildDecisionsCsv(rows, decisions, { generatedAt = new Date().toISOString() } = {}) {
  const headers = [
    "fila", "fecha", "importe", "moneda", "referencia", "descripcion",
    "resultado_sugerencia", "estado_revision", "candidato_cfdi", "motivo",
  ];
  const lines = (Array.isArray(rows) ? rows : []).map((row) => {
    const decision = getDecision(decisions, decisionRowKey(row));
    const candidate = row.candidates?.[0];
    const candidateLabel = candidate ? `${candidate.kind} · ${candidate.label}` : "";
    return [
      row.rowNumber ?? "", row.dateIso || "", centsToDecimal(row.amountCents), row.currency || "",
      row.reference || "", row.description || "", row.result || "",
      decisionStatusLabel(decision?.status), candidateLabel, decision?.reason || "",
    ].map(csvCell).join(",");
  });
  const metadata = [
    "# ContaIA Conciliación bancaria · decisiones de revisión",
    "# Archivo local de trabajo; una decisión confirmada no es una conciliación contabilizada.",
    `# Generado localmente: ${generatedAt}`,
    "# Esquema: contaia-reconciliation-decisions-v1",
  ];
  return `${metadata.join("\n")}\n${headers.join(",")}\n${lines.join("\n")}${lines.length ? "\n" : ""}`;
}
