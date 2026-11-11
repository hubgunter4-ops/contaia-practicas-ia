// ContaIA · Isla del Libro diario (Bloque 9).
// Monta el creador manual de asientos de diario. Sigue el patrón de la
// isla de Pólizas: consume el handoff CFDI (si lo hay) y resetea el
// estado al desmontar, porque los borradores viven solo en la sesión.
import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  acceptLedgerCfdiHandoff,
  bindLedgerWorkspace,
  ledgerState,
  renderLedgerWorkspace,
  resetLedgerWorkspace,
} from "./workspace.js";
import { loadLedgerSession, saveLedgerSession } from "./session-persistence.js";
import { applySavedSessionState, getSessionStorage, readSessionScope } from "../app/session-scope.js";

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
  };

  // Bloque 37: asiento en curso y borradores restaurados antes del
  // handoff; las fuentes CFDI no se guardan aquí, se reconstruyen con
  // la re-autorización en un clic.
  applySavedSessionState(ledgerState, loadLedgerSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) }));

  try {
    const handoff = typeof capabilities.consumeSourceHandoff === "function" ? capabilities.consumeSourceHandoff() : null;
    if (handoff && !acceptLedgerCfdiHandoff(handoff)) {
      ledgerState.error = "La entrega CFDI no es válida para Libro diario; selecciona las fuentes desde CFDI otra vez.";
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
      const errors = await scope.run(reason);
      resetLedgerWorkspace();
      host.replaceChildren();
      return errors;
    },
  };
}
