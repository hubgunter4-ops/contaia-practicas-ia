// ContaIA · Borrador pendiente del Asistente de Nora, solo en la sesión
// (Bloque 37).
//
// La pregunta que el usuario escribió para Nora pero aún no envió se
// conserva al cambiar de página o recargar: al volver al Asistente, el
// texto sigue en el campo y la sección de origen también. Solo texto,
// solo `sessionStorage`, y se borra al enviar la pregunta, al cerrar
// sesión o al cambiar de usuario.

import { ANONYMOUS_SCOPE, readSessionScope } from "../app/session-scope.js";

export const ASSISTANT_DRAFT_STORAGE_KEY = "contaia.open-assistant.draft.v1";
export const ASSISTANT_DRAFT_SCHEMA_VERSION = "contaia.open-assistant.draft.v1";
const MAX_DRAFT_CHARS = 2000;

export function saveAssistantDraft(storage, { draft = "", returnSection = "", cfdiContext = null } = {}, { scope = null } = {}) {
  if (!storage) return false;
  const text = String(draft || "").slice(0, MAX_DRAFT_CHARS);
  const context = cfdiContext && typeof cfdiContext === "object" && !Array.isArray(cfdiContext)
    && typeof cfdiContext.schemaVersion === "string" ? cfdiContext : null;
  try {
    if (!text) { storage.removeItem(ASSISTANT_DRAFT_STORAGE_KEY); return true; }
    storage.setItem(ASSISTANT_DRAFT_STORAGE_KEY, JSON.stringify({
      schemaVersion: ASSISTANT_DRAFT_SCHEMA_VERSION,
      scope: scope || readSessionScope(storage) || ANONYMOUS_SCOPE,
      savedAt: new Date().toISOString(),
      draft: text,
      returnSection: String(returnSection || ""),
      cfdiContext: context,
    }));
    return true;
  } catch { return false; }
}

export function loadAssistantDraft(storage, { scope = null } = {}) {
  let parsed = null;
  try { parsed = JSON.parse(storage?.getItem(ASSISTANT_DRAFT_STORAGE_KEY) || ""); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== ASSISTANT_DRAFT_SCHEMA_VERSION) return null;
  if (scope !== null && parsed.scope !== scope) return null;
  if (typeof parsed.draft !== "string" || !parsed.draft) return null;
  const context = parsed.cfdiContext && typeof parsed.cfdiContext === "object" && !Array.isArray(parsed.cfdiContext)
    && typeof parsed.cfdiContext.schemaVersion === "string" ? parsed.cfdiContext : null;
  return { draft: parsed.draft.slice(0, MAX_DRAFT_CHARS), returnSection: String(parsed.returnSection || ""), cfdiContext: context };
}

export function clearAssistantDraft(storage) {
  if (!storage) return false;
  try { storage.removeItem(ASSISTANT_DRAFT_STORAGE_KEY); return true; } catch { return false; }
}
