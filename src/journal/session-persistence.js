// ContaIA · Persistencia de Pólizas solo en la sesión (Bloque 37).
//
// Se guardan los borradores y su contexto (fuentes seleccionables, RFC,
// periodo, catálogo, aplicaciones de notas de crédito y decisiones de
// auditoría). Las fuentes se reconstruyen desde el análisis CFDI vigente
// en cada render (`syncSources`): si el análisis cambió, los borradores
// sin aprobar quedan como sustituidos por el mecanismo existente, y las
// selecciones de fuentes que ya no existen se descartan solas. El
// `companyLocalId` se conserva para que las reglas confirmadas y las
// métricas del generador (que ya viven en `sessionStorage` con esa clave)
// sigan encontrándose tras recargar. Nunca se guarda el análisis
// completo aquí (eso lo hace el almacén CFDI) ni XML.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";
import { stripForbiddenStateKeys } from "../app/tool-state-store.js";

export const JOURNAL_SESSION_STORAGE_KEY = "contaia.journal.drafts.v1";
export const JOURNAL_SESSION_SCHEMA_VERSION = "contaia.journal.drafts.v1";
export const JOURNAL_SESSION_MAX_BYTES = 2_000_000;

function byteLength(text) {
  try { return new TextEncoder().encode(text).byteLength; } catch { return text.length; }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Recorta el estado a lo que se guarda (fuentes, borradores, decisiones).
 * Bloque 53: quita las claves prohibidas (el sello completo del CFDI,
 * restos de XML) en cualquier profundidad: las fuentes traen el CFDI
 * completo de la memoria y el sello nunca se guarda, ni en la sesión
 * ni en el servidor; solo selloFin, que es lo único que pide el SAT.
 * Devuelve null si no hay estado.
 */
export function pickJournalState(state) {
  if (!state || typeof state !== "object") return null;
  return stripForbiddenStateKeys({
    companyLocalId: String(state.companyLocalId || ""),
    companyName: String(state.companyName || ""),
    period: String(state.period || ""),
    companySide: String(state.companySide || "unknown"),
    cashDirection: String(state.cashDirection || "unknown"),
    currency: String(state.currency || "MXN"),
    activeTab: String(state.activeTab || "drafts"),
    selectedSourceIds: Array.isArray(state.selectedSourceIds) ? [...state.selectedSourceIds] : [],
    sources: Array.isArray(state.sources) ? state.sources : [],
    sourcesFingerprint: String(state.sourcesFingerprint || ""),
    businessRfc: String(state.businessRfc || ""),
    lifecycleAccounts: isPlainObject(state.lifecycleAccounts) ? state.lifecycleAccounts : null,
    lifecycleConfigured: Boolean(state.lifecycleConfigured),
    catalog: isPlainObject(state.catalog) ? state.catalog : null,
    drafts: Array.isArray(state.drafts) ? state.drafts : [],
    activeDraftId: String(state.activeDraftId || ""),
    creditNoteApplications: isPlainObject(state.creditNoteApplications) ? state.creditNoteApplications : {},
    auditDecisions: isPlainObject(state.auditDecisions) ? state.auditDecisions : {},
    // Puntos 3 y 4: perfil fiscal activo y su espacio de trabajo
    // (borradores, reglas, auditoría, periodo) por perfil. Se guarda
    // dentro de esta misma fila "journal", así sobrevive a recarga y a
    // cambio de dispositivo. Máximo 6 perfiles guardados.
    profileId: String(state.profileId || ""),
    profileName: String(state.profileName || ""),
    profileRfc: String(state.profileRfc || ""),
    profileWorkspaces: isPlainObject(state.profileWorkspaces) ? pruneProfileWorkspaces(state.profileWorkspaces) : {},
  });
}

function pruneProfileWorkspaces(workspaces) {
  const entries = Object.entries(workspaces);
  if (entries.length <= 6) return workspaces;
  entries.sort((a, b) => String(a[1]?.savedAt || "").localeCompare(String(b[1]?.savedAt || "")));
  const kept = {};
  for (const [profileId, workspace] of entries.slice(-6)) kept[profileId] = workspace;
  return kept;
}

/**
 * Guarda el estado de Pólizas. Devuelve `{ ok: true, bytes }` o
 * `{ ok: false, reason }` ("no_state" | "too_large" | "unavailable").
 */
export function saveJournalSession(storage, state, { scope = null } = {}) {
  const picked = pickJournalState(state);
  if (!picked) return { ok: false, reason: "no_state" };
  const payload = {
    schemaVersion: JOURNAL_SESSION_SCHEMA_VERSION,
    scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
    savedAt: new Date().toISOString(),
    state: picked,
  };
  const serialized = JSON.stringify(payload);
  const bytes = byteLength(serialized);
  if (bytes > JOURNAL_SESSION_MAX_BYTES) return { ok: false, reason: "too_large", bytes };
  if (!storage) return { ok: false, reason: "unavailable" };
  try { storage.setItem(JOURNAL_SESSION_STORAGE_KEY, serialized); }
  catch { return { ok: false, reason: "unavailable" }; }
  return { ok: true, bytes };
}

/** Lee el estado guardado, o null si no hay nada o el ámbito no coincide. */
export function loadJournalSession(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(JOURNAL_SESSION_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== JOURNAL_SESSION_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  const picked = pickJournalState(parsed.state);
  if (!picked) return null;
  return { ...picked, savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "" };
}

/** Borra el estado guardado de la sesión. */
export function clearJournalSession(storage) {
  if (!storage) return false;
  try { storage.removeItem(JOURNAL_SESSION_STORAGE_KEY); return true; } catch { return false; }
}
