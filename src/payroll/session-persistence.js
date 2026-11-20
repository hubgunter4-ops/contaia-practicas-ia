// ContaIA · Persistencia de Nómina solo en la sesión (Bloque 55).
//
// Guarda el borrador de la nómina: los datos capturados y el último
// resultado calculado. El resultado se puede recalcular desde los datos,
// pero se guarda también para mostrarlo al volver sin recalcular. Nunca
// se guarda RFC, CURP, nombre del trabajador ni credenciales: la v1 no
// pide datos personales, solo importes del cálculo.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const PAYROLL_SESSION_STORAGE_KEY = "contaia.payroll.draft.v1";
export const PAYROLL_SESSION_SCHEMA_VERSION = "contaia.payroll.draft.v1";
export const PAYROLL_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value, maxLength = 120) {
  return String(value ?? "").trim().slice(0, maxLength);
}

function cleanDeductions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => isPlainObject(item))
    .map((item) => ({ label: cleanText(item.label), amount: cleanText(item.amount) }))
    .filter((item) => item.label || item.amount);
}

/** Recorta el estado a lo que se guarda. Bloque 53: se exporta para
 *  reutilizarlo en el guardado fuera de la sesión. */
export function pickPayrollState(state) {
  if (!state || typeof state !== "object") return null;
  const form = isPlainObject(state.form) ? state.form : {};
  return {
    form: {
      salarioDiario: cleanText(form.salarioDiario),
      salarioMensual: cleanText(form.salarioMensual),
      dias: cleanText(form.dias, 4),
      horasExtras: cleanText(form.horasExtras),
      horasExtrasExenta: cleanText(form.horasExtrasExenta),
      primaVacacional: cleanText(form.primaVacacional),
      primaVacacionalExenta: cleanText(form.primaVacacionalExenta),
      otrasDeducciones: cleanDeductions(form.otrasDeducciones),
    },
    result: isPlainObject(state.result) ? state.result : null,
    exampleLoaded: Boolean(state.exampleLoaded),
  };
}

/**
 * Guarda el borrador de Nómina. Devuelve `{ ok: true, bytes }` o
 * `{ ok: false, reason }` ("no_state" | "too_large" | "unavailable").
 */
export function savePayrollSession(storage, state, { scope = null } = {}) {
  const picked = pickPayrollState(state);
  if (!picked) return { ok: false, reason: "no_state" };
  const payload = {
    schemaVersion: PAYROLL_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    state: picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > PAYROLL_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(PAYROLL_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

/** Lee el borrador guardado, o null si no hay nada o el ámbito no coincide. */
export function loadPayrollSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(PAYROLL_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== PAYROLL_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  const picked = pickPayrollState(parsed.state);
  if (!picked) return null;
  return { ...picked, savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "" };
}

/** Borra el borrador guardado de la sesión. */
export function clearPayrollSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(PAYROLL_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
