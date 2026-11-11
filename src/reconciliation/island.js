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
import { loadReconciliationSession, saveReconciliationSession } from "./session-persistence.js";
import { getSessionStorage, readSessionScope } from "../app/session-scope.js";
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
      const result = saveReconciliationSession(getSessionStorage(), {
        fileName: reconciliationState.fileName, fileSize: reconciliationState.fileSize,
        fileKind: reconciliationState.fileKind, delimiter: reconciliationState.delimiter,
        sheetName: reconciliationState.sheetName, csvText: reconciliationState.csvText,
        headerRow: reconciliationState.headerRow, rawRows: reconciliationState.rawRows,
        mapping: reconciliationState.mapping, settings: reconciliationState.settings,
      }, { scope: readSessionScope(getSessionStorage()) });
      if (result.reason === "too_large" && !reconciliationState.notice) {
        reconciliationState.notice = "El extracto supera el tope de ~2 MB para la sesión: al recargar habrá que volver a cargarlo.";
      }
    }
  };

  // Bloque 37: entradas de la comparación restauradas antes del primer
  // render; la comparación se re-ejecuta solo si el mapeo está completo
  // y hay un análisis CFDI vigente en la sesión.
  const savedRecon = loadReconciliationSession(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  if (savedRecon) restoreReconciliationInputs(savedRecon, getAnalysis());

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

  return {
    update(nextProps = {}) {
      if (destroyed || localAbort.signal.aborted) return;
      if (typeof nextProps.getAnalysis === "function") nextProps.getAnalysis();
      render();
    },
    async destroy(reason = "navigation") {
      if (destroyed) return [];
      destroyed = true;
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
