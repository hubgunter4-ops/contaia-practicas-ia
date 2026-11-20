import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  cancelToolStateSaves, getToolStateClient, getToolStateUserId,
  loadNewerToolState, scheduleToolStateSave,
} from "../app/tool-state-store.js";
import {
  MONITOR_SNAPSHOT_SCHEMA_VERSION, applyMonitorSnapshot, latestMonitorRecordedAt,
  pickMonitorState,
} from "./signals.js";
import { bindMonitorWorkspace, renderMonitorWorkspace, resetMonitorWorkspace, monitorState } from "./workspace.js";

export async function mountIsland({ host, islandId = "monitor", session = {}, signal, capabilities = {} } = {}) {
  if (!host?.replaceChildren) throw new TypeError("La isla de Monitor fiscal necesita un host DOM.");
  const scope = createCleanupScope({ islandId, sessionEpoch: session.epoch ?? 0 });
  const localAbort = scope.addAbortController();
  let destroyed = false;
  // Fase 5d: hasta que la restauración del servidor se resuelve no se
  // programa ningún guardado: un render con la sesión vacía antes de
  // restaurar borraría la foto del servidor con una foto vacía.
  let serverRestoreSettled = false;

  if (signal?.addEventListener) {
    const forwardAbort = () => localAbort.abort(signal.reason || "island-transition");
    signal.addEventListener("abort", forwardAbort, { once: true });
    scope.add(() => signal.removeEventListener("abort", forwardAbort));
  }

  // Fase 5d: guarda la foto del Monitor fuera de la sesión (debounce de
  // 1 s, como DIOT y Nómina); sin sesión no se programa nada y la sesión
  // sigue bastando. Un fallo del servidor se tolera en silencio: el
  // guardado nunca lanza y la sesión sigue funcionando.
  const scheduleMonitorSave = () => {
    if (destroyed || localAbort.signal.aborted) return;
    scheduleToolStateSave(getToolStateClient(), {
      toolKey: "monitor",
      userId: getToolStateUserId(),
      state: pickMonitorState(),
      schemaVersion: MONITOR_SNAPSHOT_SCHEMA_VERSION,
    });
  };

  const render = () => {
    if (destroyed || localAbort.signal.aborted) return;
    host.innerHTML = renderMonitorWorkspace();
    if (serverRestoreSettled) scheduleMonitorSave();
  };

  // Fase 5d: si la foto del servidor es más reciente que la señal más
  // reciente de la sesión y trae el mismo schema_version, se aplica
  // encima al montar. Sin cliente o sin usuario no hay nada que
  // restaurar y la sesión manda.
  const localSavedAt = latestMonitorRecordedAt();
  const restoreFromServer = async () => {
    try {
      if (destroyed || localAbort.signal.aborted) return;
      const client = getToolStateClient();
      if (!client || !getToolStateUserId()) return;
      const server = await loadNewerToolState(client, "monitor", { localSavedAt, schemaVersion: MONITOR_SNAPSHOT_SCHEMA_VERSION });
      if (!server || destroyed || localAbort.signal.aborted) return;
      if (applyMonitorSnapshot(server.state)) render();
    } finally {
      serverRestoreSettled = true;
      // La foto actual (restaurada o solo local, cuando es más reciente
      // que la del servidor) queda programada para guardarse: las
      // señales que una herramienta registró al salir no esperan a otro
      // render para salir de la sesión.
      scheduleMonitorSave();
    }
  };

  bindMonitorWorkspace(host, { onUpdate: render, cleanupScope: scope });
  scope.add(() => resetMonitorWorkspace());
  scope.add(() => host.replaceChildren());
  render();
  void restoreFromServer();

  return {
    update() {
      if (!destroyed && !localAbort.signal.aborted) render();
    },
    async destroy(reason = "navigation") {
      if (destroyed) return [];
      destroyed = true;
      // Fase 5d: un guardado con debounce que disparase después de
      // navegar (o de cerrar sesión) no debe escribir nada: la foto se
      // vuelve a guardar en el próximo montaje del Monitor.
      cancelToolStateSaves("monitor");
      const errors = await scope.run(reason);
      resetMonitorWorkspace();
      host.replaceChildren();
      return errors;
    },
    get sessionEpoch() { return session.epoch ?? 0; },
    get severityFilter() { return monitorState.severityFilter; },
  };
}

export const __test = { mountIsland };
