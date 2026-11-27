import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  acceptCfdiHandoff,
  bindDiotWorkspace,
  collectDiotMonitorSignals,
  renderDiotWorkspace,
  resetDiotWorkspace,
  diotState,
} from "./workspace.js";
import { recordMonitorSignals, shouldRecordMonitorSignals } from "../monitor/signals.js";
import { DIOT_SESSION_SCHEMA_VERSION, loadDiotSession, pickDiotState, saveDiotSession } from "./session-persistence.js";
import { applySavedSessionState, getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";

function abortError(reason = "island-transition") {
  if (reason instanceof Error) return reason;
  return typeof DOMException === "function" ? new DOMException(String(reason), "AbortError") : new Error(String(reason));
}

export async function mountIsland({ host, islandId = "diot", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla DIOT necesita un host DOM.");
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
  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderDiotWorkspace({ analysis: getAnalysis() });
    // Bloque 37: guarda la revisión DIOT en la sesión.
    saveDiotSession(getSessionStorage(), diotState, { scope: readSessionScope(getSessionStorage()) });
    // Bloque 53: con sesión, guarda una copia fuera de ella (debounce
    // de 1 s); sin sesión no se programa nada y la sesión sigue bastando.
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "diot",
      userId: getToolStateUserId(),
      state: pickDiotState(diotState),
      schemaVersion: DIOT_SESSION_SCHEMA_VERSION,
    });
  };

  // Bloque 37: revisión restaurada antes del handoff (el handoff
  // fresco, si lo hay, tiene prioridad sobre lo guardado).
  const sessionSaved = loadDiotSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = sessionSaved?.savedAt ?? "";
  applySavedSessionState(diotState, sessionSaved);

  // Bloque 53: si la copia del servidor es más reciente que la de la
  // sesión, se aplica encima al montar. Un handoff fresco tiene
  // prioridad: no se restaura nada del servidor en ese caso.
  let freshHandoffApplied = false;
  const restoreFromServer = async () => {
    if (freshHandoffApplied || destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "diot", { localSavedAt, schemaVersion: DIOT_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (applySavedSessionState(diotState, server.state)) render();
  };

  try {
    const handoff = typeof capabilities.consumeCfdiHandoff === "function" ? capabilities.consumeCfdiHandoff() : null;
    if (handoff && !acceptCfdiHandoff(handoff)) {
      diotState.error = "La entrega CFDI no es válida para DIOT; selecciona las fuentes desde CFDI otra vez.";
    } else if (handoff) {
      freshHandoffApplied = true;
    }
  } catch (error) {
    diotState.error = error instanceof Error ? error.message : "La capacidad CFDI expiró antes de montar DIOT.";
  }

  bindDiotWorkspace(host, {
    onUpdate: render,
    onAssistantSend,
    onAssistantCancel,
    cleanupScope: scope,
  });
  scope.add(() => resetDiotWorkspace());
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
      await flushToolStateSave("diot");
      // El Monitor agrega los bloqueos de esta herramienta: se registran
      // antes de que scope.run limpie el estado.
      if (shouldRecordMonitorSignals(reason)) {
        try { recordMonitorSignals("diot", collectDiotMonitorSignals()); } catch { /* El Monitor nunca debe romper la navegación. */ }
      }
      const errors = await scope.run(reason);
      resetDiotWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
