// ContaIA · Isla Nómina (Bloque 55).
//
// Monta la calculadora en su host, restaura el borrador de la sesión y,
// con sesión, guarda una copia fuera de ella (tool_states, clave
// "payroll", Bloque 53). Sin sesión no se programa nada y la sesión
// sigue bastando.

import { createCleanupScope } from "../app/cleanup-scope.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  cancelToolStateSaves, deleteToolState, flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";
import {
  applySavedPayrollState, bindPayrollWorkspace, payrollState,
  renderPayrollWorkspace, resetPayrollWorkspace,
} from "./workspace.js";
import { PAYROLL_SESSION_SCHEMA_VERSION, clearPayrollSession, loadPayrollSession, pickPayrollState, savePayrollSession } from "./session-persistence.js";

function abortError(reason = "island-transition") {
  if (reason instanceof Error) return reason;
  return typeof DOMException === "function" ? new DOMException(String(reason), "AbortError") : new Error(String(reason));
}

export async function mountIsland({ host, islandId = "payroll", session = {}, signal } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla Nómina necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderPayrollWorkspace({ hasSession: Boolean(getToolStateUserId()) });
    // Bloque 37 (patrón): guarda el borrador en la sesión.
    savePayrollSession(getSessionStorage(), payrollState, { scope: readSessionScope(getSessionStorage()) });
    // Bloque 53 (patrón): con sesión, guarda una copia fuera de ella
    // (debounce de 1 s); sin sesión no se programa nada.
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "payroll",
      userId: getToolStateUserId(),
      state: pickPayrollState(payrollState),
      schemaVersion: PAYROLL_SESSION_SCHEMA_VERSION,
    });
  };

  const sessionSaved = loadPayrollSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = sessionSaved?.savedAt ?? "";
  applySavedPayrollState(payrollState, sessionSaved);

  const restoreFromServer = async () => {
    if (destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "payroll", { localSavedAt, schemaVersion: PAYROLL_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (applySavedPayrollState(payrollState, server.state)) render();
  };

  const discardDraft = async () => {
    cancelToolStateSaves("payroll");
    clearPayrollSession(getSessionStorage());
    const client = getToolStateClient();
    if (client && getToolStateUserId()) await deleteToolState(client, "payroll");
    resetPayrollWorkspace();
    payrollState.notice = "Borrador descartado.";
    render();
  };

  bindPayrollWorkspace(host, {
    onUpdate: render,
    onDiscard: () => { void discardDraft(); },
    cleanupScope: scope,
  });
  scope.add(() => resetPayrollWorkspace());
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
      await flushToolStateSave("payroll");
      const errors = await scope.run(reason);
      resetPayrollWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
