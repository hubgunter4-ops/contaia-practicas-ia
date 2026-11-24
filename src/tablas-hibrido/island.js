import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  bindTablasHibridoWorkspace,
  renderTablasHibridoWorkspace,
  tablasHibridoState,
} from "./workspace.js";
import {
  loadTablasHibridoSession,
  pickTablasHibridoState,
  saveTablasHibridoSession,
} from "./session-persistence.js";
import {
  TEMPLATES,
  rowsFromCfdiAnalysis,
  rowsFromJournalDrafts,
  rowsFromLedgerEntries,
  rowsFromReconciliationResults,
} from "./table.js";

function getStorage(session) {
  try {
    return session?.storage || globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

function buildSourceRows(capabilities = {}) {
  const accountLabel = typeof capabilities.getAccountLabel === "function"
    ? capabilities.getAccountLabel
    : (id) => id;
  const analysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis() : null;
  const drafts = typeof capabilities.getJournalDrafts === "function" ? capabilities.getJournalDrafts() : [];
  const entries = typeof capabilities.getLedgerEntries === "function" ? capabilities.getLedgerEntries() : [];
  const results = typeof capabilities.getReconciliationResults === "function" ? capabilities.getReconciliationResults() : [];
  return {
    cfdi: rowsFromCfdiAnalysis(analysis || {}),
    conciliacion: rowsFromReconciliationResults(results),
    polizas: rowsFromJournalDrafts(drafts, { accountLabel }),
    libro: rowsFromLedgerEntries(entries, { accountLabel }),
  };
}

function buildContext(capabilities = {}, session = {}) {
  const profiles = typeof capabilities.getFiscalProfiles === "function"
    ? capabilities.getFiscalProfiles()
    : [];
  const selectedProfileId = typeof capabilities.getSelectedProfileId === "function"
    ? capabilities.getSelectedProfileId()
    : "";
  return {
    sourceRows: buildSourceRows(capabilities),
    profiles: Array.isArray(profiles) ? profiles : [],
    selectedProfileId: selectedProfileId || "",
    hasSession: Boolean(session?.hasSession),
  };
}

export async function mountIsland({ host, islandId = "hibrido", session = {}, signal, capabilities = {} } = {}) {
  if (!host) {
    const destroy = async () => [];
    return { islandId, update() {}, destroy, unmount: destroy };
  }
  const cleanupScope = createCleanupScope();
  let destroyed = false;
  const storage = getStorage(session);
  const restored = loadTablasHibridoSession(storage);
  if (restored) {
    const picked = pickTablasHibridoState(restored);
    tablasHibridoState.template = picked.template;
    tablasHibridoState.columns = picked.columns.length ? picked.columns : [...TEMPLATES[picked.template]];
    tablasHibridoState.period = picked.period;
    tablasHibridoState.clientId = picked.clientId;
  }

  let saveTimer = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveTablasHibridoSession(storage, {
        template: tablasHibridoState.template,
        columns: tablasHibridoState.columns,
        period: tablasHibridoState.period,
        clientId: tablasHibridoState.clientId,
      });
      tablasHibridoState.savedAt = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    }, 600);
  };

  let ctx = buildContext(capabilities, session);
  const render = () => {
    if (destroyed || signal?.aborted) return;
    ctx = buildContext(capabilities, session);
    host.innerHTML = renderTablasHibridoWorkspace(ctx);
  };

  const onUpdate = () => {
    render();
    scheduleSave();
  };

  render();
  bindTablasHibridoWorkspace(host, {
    onUpdate,
    onAssistantSend: capabilities.onAssistantSend,
    onAssistantCancel: capabilities.onAssistantCancel,
    cleanupScope,
    getContext: () => ctx,
  });

  // El IslandManager exige destroy(): sin él rechaza el montaje con
  // "La isla hibrido debe devolver destroy()". La limpieza vive en
  // cleanupScope.run(), que ejecuta el cleanup registrado por
  // bindTablasHibridoWorkspace; CleanupScope no tiene dispose().
  const destroy = async (reason = "navigation") => {
    if (destroyed) return [];
    destroyed = true;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const errors = await cleanupScope.run(reason);
    host.innerHTML = "";
    return errors;
  };

  return {
    islandId,
    update() {
      render();
    },
    destroy,
    unmount: destroy,
  };
}
