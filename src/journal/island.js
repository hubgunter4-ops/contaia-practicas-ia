import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  acceptBankHandoff,
  acceptCfdiHandoff,
  bindJournalWorkspace,
  collectJournalMonitorSignals,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
  syncFiscalProfile,
} from "./workspace.js";
import { recordMonitorSignals, shouldRecordMonitorSignals } from "../monitor/signals.js";
import { JOURNAL_SESSION_SCHEMA_VERSION, loadJournalSession, pickJournalState, saveJournalSession } from "./session-persistence.js";
import { applySavedSessionState, getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";

function abortError(reason = "island-transition") {
  if (reason instanceof Error) return reason;
  return typeof DOMException === "function" ? new DOMException(String(reason), "AbortError") : new Error(String(reason));
}

export async function mountIsland({ host, islandId = "journal", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Pólizas necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  const onAssistantSend = typeof capabilities.onAssistantSend === "function" ? capabilities.onAssistantSend : () => {};
  const onAssistantCancel = typeof capabilities.onAssistantCancel === "function" ? capabilities.onAssistantCancel : () => {};
  const getAnalysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis : () => null;
  const getFiscalProfile = typeof capabilities.getFiscalProfile === "function" ? capabilities.getFiscalProfile : () => null;
  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    // Punto 4: el perfil fiscal seleccionado en Herramientas (persistido
    // en la nube desde el PR #25) ata Pólizas a ese cliente y periodo.
    syncFiscalProfile(getFiscalProfile());
    host.innerHTML = renderJournalWorkspace({ analysis: getAnalysis() });
    // Bloque 37: guarda los borradores y su contexto en la sesión.
    saveJournalSession(getSessionStorage(), journalState, { scope: readSessionScope(getSessionStorage()) });
    // Bloque 53: con sesión, guarda una copia fuera de ella (debounce
    // de 1 s); sin sesión no se programa nada y la sesión sigue bastando.
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "journal",
      userId: getToolStateUserId(),
      state: pickJournalState(journalState),
      schemaVersion: JOURNAL_SESSION_SCHEMA_VERSION,
    });
  };

  // Bloque 37: borradores y contexto restaurados antes del handoff (el
  // handoff fresco, si lo hay, tiene prioridad sobre lo guardado).
  const sessionSaved = loadJournalSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = sessionSaved?.savedAt ?? "";
  applySavedSessionState(journalState, sessionSaved);

  // Bloque 53: si la copia del servidor es más reciente que la de la
  // sesión, se aplica encima al montar. Un handoff fresco tiene
  // prioridad: no se restaura nada del servidor en ese caso.
  let freshHandoffApplied = false;
  const restoreFromServer = async () => {
    if (freshHandoffApplied || destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "journal", { localSavedAt, schemaVersion: JOURNAL_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (applySavedSessionState(journalState, server.state)) render();
  };

  try {
    const handoff = typeof capabilities.consumeSourceHandoff === "function" ? capabilities.consumeSourceHandoff() : null;
    if (handoff && !acceptCfdiHandoff(handoff)) {
      journalState.error = "La entrega CFDI no es válida para Pólizas; selecciona las fuentes desde CFDI otra vez.";
    } else if (handoff) {
      freshHandoffApplied = true;
    }
    const bankHandoff = typeof capabilities.consumeBankHandoff === "function" ? capabilities.consumeBankHandoff() : null;
    if (bankHandoff && !acceptBankHandoff(bankHandoff)) {
      journalState.error = "La selección bancaria no es válida para Pólizas; vuelve a solicitarla desde Conciliación.";
    } else if (bankHandoff) {
      freshHandoffApplied = true;
    }
  } catch (error) {
    journalState.error = error instanceof Error ? error.message : "La capacidad CFDI expiró antes de montar Pólizas.";
  }

  bindJournalWorkspace(host, {
    onUpdate: render,
    onAssistantSend,
    onAssistantCancel,
    cleanupScope: scope,
  });
  scope.add(() => resetJournalWorkspace());
  scope.add(() => host.replaceChildren());
  render();
  void restoreFromServer();

  if (signal?.aborted || localAbort.signal.aborted) {
    await scope.run("mount-aborted");
    throw abortError(signal?.reason || localAbort.signal.reason);
  }

  return {
    update() {
      if (destroyed || localAbort.signal.aborted) return;
      render();
    },
    async destroy(reason = "navigation") {
      if (destroyed) return [];
      destroyed = true;
      // Flush antes de limpiar: si hay un guardado pendiente (edición de
      // hace menos de 1 s), se guarda la copia del servidor de forma
      // inmediata en vez de cancelarla. Sin guardado pendiente no escribe
      // nada. El segundo destroy() sale por la guarda de arriba, así que
      // nunca guarda dos veces.
      await flushToolStateSave("journal");
      // El Monitor agrega los hallazgos abiertos de esta herramienta: se
      // registran antes de que scope.run limpie el estado.
      if (shouldRecordMonitorSignals(reason)) {
        try { recordMonitorSignals("journal", collectJournalMonitorSignals()); } catch { /* El Monitor nunca debe romper la navegación. */ }
      }
      const errors = await scope.run(reason);
      resetJournalWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
