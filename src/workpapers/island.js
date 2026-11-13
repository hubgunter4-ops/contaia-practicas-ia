import { createCleanupScope } from "../app/cleanup-scope.js";
import { bindWorkpapersWorkspace, collectWorkpapersMonitorSignals, renderWorkpapersWorkspace, resetWorkpapersWorkspace, initWorkpapersWorkspace, restoreWorkpaperBookFromServer, workpapersState } from "./workspace.js";
import { recordMonitorSignals, shouldRecordMonitorSignals } from "../monitor/signals.js";

export async function mountIsland({ host, islandId = "workpapers", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Papeles de trabajo necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  const getAnalysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis : () => null;
  const consumeSourceHandoff = typeof capabilities.consumeSourceHandoff === "function"
    ? capabilities.consumeSourceHandoff
    : () => null;

  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderWorkpapersWorkspace();
  };

  initWorkpapersWorkspace({ sessionEpoch: session.epoch ?? 0, getAnalysis, consumeSourceHandoff });
  bindWorkpapersWorkspace(host, { onUpdate: render, cleanupScope: scope });
  scope.add(() => resetWorkpapersWorkspace());
  scope.add(() => host.replaceChildren());
  render();
  // Bloque 53: si el papel guardado en el servidor corresponde al
  // análisis vigente, se restaura encima y se repinta.
  void restoreWorkpaperBookFromServer().then((applied) => {
    if (applied && !destroyed && !localAbort.signal.aborted) render();
  });

  return {
    update() {
      if (!destroyed && !localAbort.signal.aborted) render();
    },
    async destroy(reason = "navigation") {
      if (destroyed) return [];
      destroyed = true;
      // El Monitor agrega las advertencias del papel de trabajo: se
      // registran antes de que scope.run limpie el estado.
      if (shouldRecordMonitorSignals(reason)) {
        try { recordMonitorSignals("workpapers", collectWorkpapersMonitorSignals()); } catch { /* El Monitor nunca debe romper la navegación. */ }
      }
      const errors = await scope.run(reason);
      resetWorkpapersWorkspace();
      host.replaceChildren();
      return errors;
    },
    get sessionEpoch() { return session.epoch ?? 0; },
    get demoPeriod() { return workpapersState.periodId; },
  };
}
