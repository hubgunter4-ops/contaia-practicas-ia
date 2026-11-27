import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  bindReconciliationWorkspace,
  collectReconciliationMonitorSignals,
  reconciliationState,
  renderReconciliationWorkspace,
  resetReconciliationWorkspace,
} from "./workspace.js";
import { recordMonitorSignals, shouldRecordMonitorSignals } from "../monitor/signals.js";
import { buildBankSourceSnapshot } from "../app/source-capabilities.js";
import {
  RECON_SESSION_SCHEMA_VERSION, loadReconciliationSession, pickReconciliationInputs,
  saveReconciliationSession,
} from "./session-persistence.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
import {
  flushToolStateSave, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave, toolStateTooLarge,
} from "../app/tool-state-store.js";
import { restoreReconciliationInputs } from "./workspace.js";

export async function mountIsland({ host, islandId = "reconciliation", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Conciliación necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  const getAnalysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis : () => null;
  const onHandoffSources = typeof capabilities.onHandoffSources === "function" ? capabilities.onHandoffSources : () => {};
  let lastReconInputsKey = "";
  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderReconciliationWorkspace({ analysis: getAnalysis() });
    // Bloque 37: guarda las entradas de la comparación cuando cambian
    // (no el resultado: se vuelve a calcular con el análisis vigente).
    const inputsKey = JSON.stringify([reconciliationState.fileName, reconciliationState.fileSize, reconciliationState.headerRow, reconciliationState.mapping, reconciliationState.settings, reconciliationState.rawRows.length]);
    if (inputsKey !== lastReconInputsKey) {
      lastReconInputsKey = inputsKey;
      const inputs = pickReconciliationInputs({
        fileName: reconciliationState.fileName, fileSize: reconciliationState.fileSize,
        fileKind: reconciliationState.fileKind, delimiter: reconciliationState.delimiter,
        sheetName: reconciliationState.sheetName, csvText: reconciliationState.csvText,
        headerRow: reconciliationState.headerRow, rawRows: reconciliationState.rawRows,
        mapping: reconciliationState.mapping, settings: reconciliationState.settings,
      });
      if (inputs) {
        const result = saveReconciliationSession(getSessionStorage(), inputs, { scope: readSessionScope(getSessionStorage()) });
        if (result.reason === "too_large" && !reconciliationState.notice) {
          reconciliationState.notice = "El extracto supera el tope de ~2 MB para la sesión: al recargar habrá que volver a cargarlo.";
        }
        // Bloque 53: con sesión, guarda una copia fuera de ella (debounce
        // de 1 s). El tope del servidor es ~900 KB: un extracto mayor se
        // conserva en esta sesión, pero habrá que volver a cargarlo al
        // cerrar sesión.
        if (toolStateTooLarge(inputs)) {
          if (!reconciliationState.notice) {
            reconciliationState.notice = "El extracto supera el tope para guardarlo en tu cuenta (~900 KB): se conserva en esta sesión, pero habrá que volver a cargarlo al cerrar sesión.";
          }
        } else {
          scheduleToolStateSave(getToolStateClient(), {
            toolKey: "reconciliation",
            userId: getToolStateUserId(),
            state: inputs,
            schemaVersion: RECON_SESSION_SCHEMA_VERSION,
          });
        }
      }
    }
  };

  // Bloque 37: entradas de la comparación restauradas antes del primer
  // render; la comparación se re-ejecuta solo si el mapeo está completo
  // y hay un análisis CFDI vigente en la sesión.
  const savedRecon = loadReconciliationSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  const localSavedAt = savedRecon?.savedAt ?? "";
  if (savedRecon) restoreReconciliationInputs(savedRecon, getAnalysis());

  // Bloque 53: si la copia del servidor es más reciente que la de la
  // sesión, se restaura encima al montar (misma re-ejecución que arriba).
  const restoreFromServer = async () => {
    if (destroyed || localAbort.signal.aborted) return;
    const client = getToolStateClient();
    if (!client || !getToolStateUserId()) return;
    const server = await loadNewerToolState(client, "reconciliation", { localSavedAt, schemaVersion: RECON_SESSION_SCHEMA_VERSION });
    if (!server || destroyed || localAbort.signal.aborted) return;
    if (restoreReconciliationInputs(server.state, getAnalysis())) render();
  };

  bindReconciliationWorkspace(host, {
    getAnalysis,
    onUpdate: render,
    onHandoffSources,
    cleanupScope: scope,
  });
  const unregisterSourceProvider = typeof capabilities.registerSourceProvider === "function"
    ? capabilities.registerSourceProvider("reconciliation", ({ target, sourceIds }) => buildBankSourceSnapshot(reconciliationState.movements, target, { sourceIds }))
    : null;
  if (unregisterSourceProvider) scope.add(unregisterSourceProvider);
  scope.add(() => resetReconciliationWorkspace());
  scope.add(() => host.replaceChildren());
  render();
  void restoreFromServer();

  return {
    update(nextProps = {}) {
      if (destroyed || localAbort.signal.aborted) return;
      if (typeof nextProps.getAnalysis === "function") nextProps.getAnalysis();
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
      await flushToolStateSave("reconciliation");
      // El Monitor agrega las decisiones pendientes de esta herramienta: se
      // registran antes de que scope.run limpie el estado.
      if (shouldRecordMonitorSignals(reason)) {
        try { recordMonitorSignals("reconciliation", collectReconciliationMonitorSignals()); } catch { /* El Monitor nunca debe romper la navegación. */ }
      }
      const errors = await scope.run(reason);
      // `resetReconciliationWorkspace` is also registered in the scope; this call
      // guarantees cancellation if a future disposer exits early.
      resetReconciliationWorkspace();
      host.replaceChildren();
      return errors;
    },
    get sessionEpoch() { return session.epoch ?? 0; },
    get fileCount() { return Array.isArray(reconciliationState.rawRows) ? reconciliationState.rawRows.length : 0; },
  };
}
