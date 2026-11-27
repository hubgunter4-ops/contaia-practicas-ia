// ContaIA · Isla Tablas de complementos de pago.
//
// Monta el creador de tablas Excel en su host, restaura el borrador de
// la sesión y, con sesión, guarda una copia fuera de ella (tool_states,
// clave "pagos-tabla"). Sin sesión no se programa nada y la sesión sigue
// bastando. El análisis CFDI se lee vía capabilities.getAnalysis (misma
// vía que Pólizas y DIOT); la respuesta de Nora llega vía
// onAssistantSend/onAssistantCancel, como en esas herramientas.

import { createCleanupScope } from "../app/cleanup-scope.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  cancelToolStateSaves, deleteToolState, flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";
import {
  applySavedPagosTablaState, bindPagosTablaWorkspace, pagosTablaState,
  renderPagosTablaWorkspace, resetPagosTablaWorkspace,
} from "./workspace.js";
import { PAGOS_TABLA_SESSION_SCHEMA_VERSION, clearPagosTablaSession, loadPagosTablaSession, pickPagosTablaState, savePagosTablaSession } from "./session-persistence.js";

function abortError(reason = "island-transition") {
  if (reason instanceof Error) return reason;
  return typeof DOMException === "function" ? new DOMException(String(reason), "AbortError") : new Error(String(reason));
}

export async function mountIsland({ host, islandId = "pagos", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Tablas de complementos de pago necesita un host DOM.");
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
    host.innerHTML = renderPagosTablaWorkspace({ analysis: getAnalysis(), hasSession: Boolean(getToolStateUserId()) });
    savePagosTablaSession(getSessionStorage(), pagosTablaState, { scope: readSessionScope(getSessionStorage()) });
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "pagos-tabla",
      userId: getToolStateUserId(),
      state: pickPagosTablaState(pagosTablaState),
      schemaVersion: PAGOS_TABLA_SESSION_SCHEMA_VERSION,
    });
  };

  const sessionSaved = loadPagosTablaSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = sessionSaved?.savedAt ?? "";
  applySavedPagosTablaState(pagosTablaState, sessionSaved);

  const restoreFromServer = async () => {
    if (destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "pagos-tabla", { localSavedAt, schemaVersion: PAGOS_TABLA_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (applySavedPagosTablaState(pagosTablaState, server.state)) render();
  };

  const discardDraft = async () => {
    cancelToolStateSaves("pagos-tabla");
    clearPagosTablaSession(getSessionStorage());
    const client = getToolStateClient();
    if (client && getToolStateUserId()) await deleteToolState(client, "pagos-tabla");
    resetPagosTablaWorkspace();
    pagosTablaState.notice = "Borrador descartado.";
    render();
  };

  bindPagosTablaWorkspace(host, {
    onUpdate: render,
    onAssistantSend,
    onAssistantCancel,
    getAnalysis,
    cleanupScope: scope,
  });
  scope.add(() => resetPagosTablaWorkspace());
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
      // nunca guarda dos veces. (Descartar el borrador sigue cancelando:
      // discardDraft() es una acción deliberada del usuario, no una salida.)
      await flushToolStateSave("pagos-tabla");
      const errors = await scope.run(reason);
      resetPagosTablaWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
