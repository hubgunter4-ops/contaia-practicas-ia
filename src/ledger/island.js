// ContaIA · Isla del Libro diario (Bloque 9).
// Monta el creador manual de asientos de diario. Sigue el patrón de la
// isla de Pólizas: consume el handoff CFDI (si lo hay) y resetea el
// estado al desmontar; la copia guardada en la cuenta se restaura al
// volver a entrar (Bloque 53).
import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  acceptLedgerCfdiHandoff,
  bindLedgerWorkspace,
  ledgerState,
  renderLedgerWorkspace,
  resetLedgerWorkspace,
} from "./workspace.js";
import { LEDGER_SESSION_SCHEMA_VERSION, loadLedgerSession, pickLedgerState, saveLedgerSession } from "./session-persistence.js";
import { applySavedSessionState, getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";

function abortError(reason = "island-transition") {
  if (reason instanceof Error) return reason;
  return typeof DOMException === "function" ? new DOMException(String(reason), "AbortError") : new Error(String(reason));
}

export async function mountIsland({ host, islandId = "ledger", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Libro diario necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  const getAnalysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis : () => null;
  const onUseSavedAnalysis = typeof capabilities.onUseSavedAnalysis === "function" ? capabilities.onUseSavedAnalysis : () => {};
  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderLedgerWorkspace({ hasSavedAnalysis: Boolean(getAnalysis()) });
    // Bloque 37: guarda el asiento en curso y los borradores en la sesión.
    saveLedgerSession(getSessionStorage(), ledgerState, { scope: readSessionScope(getSessionStorage()) });
    // Bloque 53: con sesión, guarda una copia fuera de ella (debounce
    // de 1 s); sin sesión no se programa nada y la sesión sigue bastando.
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "ledger",
      userId: getToolStateUserId(),
      state: pickLedgerState(ledgerState),
      schemaVersion: LEDGER_SESSION_SCHEMA_VERSION,
    });
  };

  // Bloque 37: asiento en curso y borradores restaurados antes del
  // handoff; las fuentes CFDI no se guardan aquí, se reconstruyen con
  // la re-autorización en un clic.
  const sessionSaved = loadLedgerSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = sessionSaved?.savedAt ?? "";
  applySavedSessionState(ledgerState, sessionSaved);

  // Bloque 53: si la copia del servidor es más reciente que la de la
  // sesión, se aplica encima al montar. Un handoff fresco tiene
  // prioridad: no se restaura nada del servidor en ese caso.
  let freshHandoffApplied = false;
  const restoreFromServer = async () => {
    if (freshHandoffApplied || destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "ledger", { localSavedAt, schemaVersion: LEDGER_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (applySavedSessionState(ledgerState, server.state)) render();
  };

  try {
    const handoff = typeof capabilities.consumeSourceHandoff === "function" ? capabilities.consumeSourceHandoff() : null;
    if (handoff && !acceptLedgerCfdiHandoff(handoff)) {
      ledgerState.error = "La entrega CFDI no es válida para Libro diario; selecciona las fuentes desde CFDI otra vez.";
    } else if (handoff) {
      freshHandoffApplied = true;
    }
  } catch (error) {
    ledgerState.error = error instanceof Error ? error.message : "La capacidad CFDI expiró antes de montar Libro diario.";
  }

  bindLedgerWorkspace(host, {
    onUpdate: render,
    onUseSavedAnalysis,
    cleanupScope: scope,
  });
  scope.add(() => resetLedgerWorkspace());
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
      await flushToolStateSave("ledger");
      const errors = await scope.run(reason);
      resetLedgerWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
