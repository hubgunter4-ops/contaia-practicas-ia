import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  bindTablasHibridoWorkspace,
  renderTablasHibridoWorkspace,
  tablasHibridoState,
} from "./workspace.js";
import {
  loadTablasHibridoSession,
  pickPagosDraftState,
  pickTablasHibridoState,
  saveTablasHibridoSession,
} from "./session-persistence.js";
import {
  guardarBorradorPagosAntesDeCambiarRfc,
  migrarBorradorPagos,
  resolverRazonSocialPagos,
  resolverRfcPagos,
} from "./pagos-borrador-remoto.js";
import {
  TEMPLATES,
  rowsFromCfdiAnalysis,
  rowsFromJournalDrafts,
  rowsFromLedgerEntries,
  rowsFromReconciliationResults,
} from "./table.js";

function getStorage(session) {
  try {
    return session?.storage || globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

function buildSourceRows(capabilities = {}) {
  const accountLabel = typeof capabilities.getAccountLabel === "function"
    ? capabilities.getAccountLabel
    : (id) => id;
  const analysis = typeof capabilities.getAnalysis === "function" ? capabilities.getAnalysis() : null;
  const drafts = typeof capabilities.getJournalDrafts === "function" ? capabilities.getJournalDrafts() : [];
  const entries = typeof capabilities.getLedgerEntries === "function" ? capabilities.getLedgerEntries() : [];
  const results = typeof capabilities.getReconciliationResults === "function" ? capabilities.getReconciliationResults() : [];
  return {
    cfdi: rowsFromCfdiAnalysis(analysis || {}),
    conciliacion: rowsFromReconciliationResults(results),
    polizas: rowsFromJournalDrafts(drafts, { accountLabel }),
    libro: rowsFromLedgerEntries(entries, { accountLabel }),
  };
}

function buildContext(capabilities = {}, session = {}) {
  const profiles = typeof capabilities.getFiscalProfiles === "function"
    ? capabilities.getFiscalProfiles()
    : [];
  const selectedProfileId = typeof capabilities.getSelectedProfileId === "function"
    ? capabilities.getSelectedProfileId()
    : "";
  return {
    sourceRows: buildSourceRows(capabilities),
    profiles: Array.isArray(profiles) ? profiles : [],
    selectedProfileId: selectedProfileId || "",
    hasSession: Boolean(session?.hasSession),
  };
}

export async function mountIsland({ host, islandId = "hibrido", session = {}, signal, capabilities = {} } = {}) {
  if (!host) {
    const destroy = async () => [];
    return { islandId, update() {}, destroy, unmount: destroy };
  }
  const cleanupScope = createCleanupScope();
  let destroyed = false;
  const storage = getStorage(session);
  // El contexto (perfiles + selección global) se construye antes de
  // restaurar el borrador: la selección global del perfil fiscal manda
  // sobre el clientId guardado. Si el usuario cambió de perfil en
  // Herramientas, al volver a esta isla debe verse ese perfil, no el
  // cliente viejo del borrador. Sin selección global se conserva el del
  // borrador solo si sigue existiendo en los perfiles.
  const initialCtx = buildContext(capabilities, session);
  const restored = loadTablasHibridoSession(storage);
  if (restored) {
    const picked = pickTablasHibridoState(restored);
    tablasHibridoState.template = picked.template;
    tablasHibridoState.columns = picked.columns.length ? picked.columns : [...TEMPLATES[picked.template]];
    tablasHibridoState.period = picked.period;
    tablasHibridoState.clientId = initialCtx.selectedProfileId
      || (initialCtx.profiles.some((profile) => profile.id === picked.clientId) ? picked.clientId : "");
    // La sesión de Pagos se restaura del mismo borrador: sesión
    // activa, lista de sesiones, pestaña, filtro, configuración de
    // validaciones y carga con su modelo. La sesión activa solo vale
    // si pertenece al RFC restaurado; la ventana de Excel y la copia
    // de Restablecer no se guardan nunca (son transitorias por
    // diseño) y el salto solo vale con su modelo.
    const pagosGuardado = picked.pagos || null;
    if (pagosGuardado) {
      tablasHibridoState.pagosSesiones = pagosGuardado.sesiones;
      tablasHibridoState.pagosSesion = pagosGuardado.sesion?.rfc === tablasHibridoState.clientId
        ? pagosGuardado.sesion
        : null;
      tablasHibridoState.pagosPestana = pagosGuardado.pestana;
      tablasHibridoState.pagosFiltroDetalle = pagosGuardado.filtro;
      tablasHibridoState.pagosValidacionesActivas = pagosGuardado.validacionesActivas;
      tablasHibridoState.pagosCarga = pagosGuardado.carga;
      tablasHibridoState.pagosOperacionDetalle = pagosGuardado.carga?.modelo
        ? pagosGuardado.operacionDetalle
        : null;
    }
  } else if (initialCtx.selectedProfileId) {
    tablasHibridoState.clientId = initialCtx.selectedProfileId;
  }

  let saveTimer = null;
  // Guarda el borrador pendiente de forma síncrona. Es el mismo guardado
  // que hace el timer del debounce, extraído para poder llamarlo también
  // desde destroy(): si solo se limpiara el timer, una edición hecha menos
  // de 600 ms antes de navegar se perdería en silencio (P1-5).
  // Sin timer pendiente no escribe nada. El borrador lleva también la
  // sesión de Pagos (sesión activa, sesiones, pestaña, filtro,
  // validaciones y carga con su modelo): el debounce ya se programa
  // con cada edición de Pagos (cada acción llama a onUpdate), así que
  // el flush de salida guarda lo mismo que el timer, sin ruta nueva.
  const flushSave = () => {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    const pagos = pickPagosDraftState({
      sesion: tablasHibridoState.pagosSesion,
      sesiones: tablasHibridoState.pagosSesiones,
      pestana: tablasHibridoState.pagosPestana,
      filtro: tablasHibridoState.pagosFiltroDetalle,
      operacionDetalle: tablasHibridoState.pagosOperacionDetalle,
      validacionesActivas: tablasHibridoState.pagosValidacionesActivas,
      carga: tablasHibridoState.pagosCarga,
    });
    const saved = saveTablasHibridoSession(storage, {
      template: tablasHibridoState.template,
      columns: tablasHibridoState.columns,
      period: tablasHibridoState.period,
      clientId: tablasHibridoState.clientId,
      pagos,
    });
    if (saved) {
      tablasHibridoState.savedAt = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    }
  };
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 600);
  };

  let ctx = buildContext(capabilities, session);
  const render = () => {
    if (destroyed || signal?.aborted) return;
    ctx = buildContext(capabilities, session);
    // Reparación A (hipótesis 2 del Paso 8): si la isla montó mientras
    // los perfiles aún cargaban, clientId quedó vacío y el repintado
    // posterior actualizaba el toolbar pero dejaba Pagos deshabilitado
    // (sinRfc, listarSesionesPagos y la creación de sesión leen
    // tablasHibridoState.clientId directamente). Se adopta la selección
    // global cuando el estado no tiene cliente y la selección existe
    // en los perfiles. Solo se adopta una selección no vacía: una
    // deselección deliberada (cliente "") nunca se pelea.
    if (
      !tablasHibridoState.clientId
      && ctx.selectedProfileId
      && ctx.profiles.some((profile) => profile.id === ctx.selectedProfileId)
    ) {
      tablasHibridoState.clientId = ctx.selectedProfileId;
    }
    host.innerHTML = renderTablasHibridoWorkspace(ctx);
  };

  const onUpdate = () => {
    render();
    scheduleSave();
  };

  // Fase 6, Paso 6 — Migración de borradores de Pagos al servidor:
  // al abrir el Creador, el borrador local de Pagos se sube a su
  // sesión vía PUT /api/pagos/borrador (y el pendiente que haya
  // dejado un cambio de cliente fallido se reintenta). Es de un solo
  // uso por contenido: si el borrador no cambió desde la última
  // migración, no se vuelve a llamar a la ruta. No bloquea el
  // montaje ni el repintado: corre en segundo plano. Se reintenta
  // en update() porque los perfiles fiscales (que aportan el RFC)
  // pueden llegar después del montaje; si una migración ya está en
  // curso, la siguiente espera a la próxima.
  let migracionEnCurso = false;
  const intentarMigracion = () => {
    if (destroyed || migracionEnCurso) return;
    migracionEnCurso = true;
    void migrarBorradorPagos({
      storage,
      fetchImpl: capabilities.fetchPagos,
      getAccessToken: capabilities.getAccessToken,
      draft: loadTablasHibridoSession(storage),
      profiles: ctx.profiles,
      clientId: tablasHibridoState.clientId,
    }).finally(() => {
      migracionEnCurso = false;
    });
  };

  // Fase 6, Paso 6 — Autoguardado al cambiar de cliente: antes de
  // que cambiarRfcPagos limpie la sesión y la carga del RFC
  // anterior, el estado de Pagos de esa sesión se sube a su sesión
  // remota vía PUT. Si el PUT falla, el estado queda en el
  // pendiente local y la migración del próximo arranque lo
  // reintenta: el cambio de cliente nunca pierde el trabajo de la
  // sesión anterior en silencio. Sin sesión activa no hay nada que
  // guardar. Se dispara desde los dos caminos de cambio de RFC del
  // workspace (selector de Pagos y del toolbar).
  // Reparación B — La subida se devuelve como promesa para que
  // destroy() pueda esperarla antes de limpiar (antes era void: el
  // cambio de cliente la dispara y sigue). Quien la llama como hook
  // (cambio de RFC o de sesión) ignora el valor devuelto.
  // escribirPendiente solo es false en destroy(): ahí el borrador
  // local ya guarda el estado y el pendiente sería una escritura
  // redundante (ver guardarBorradorPagosAntesDeCambiarRfc).
  const guardarBorradorAntesDeCambiarRfc = ({ escribirPendiente = true } = {}) => {
    const pagos = pickPagosDraftState({
      sesion: tablasHibridoState.pagosSesion,
      sesiones: tablasHibridoState.pagosSesiones,
      pestana: tablasHibridoState.pagosPestana,
      filtro: tablasHibridoState.pagosFiltroDetalle,
      operacionDetalle: tablasHibridoState.pagosOperacionDetalle,
      validacionesActivas: tablasHibridoState.pagosValidacionesActivas,
      carga: tablasHibridoState.pagosCarga,
    });
    if (!pagos?.sesion) return undefined;
    const rfc = resolverRfcPagos({
      sesion: pagos.sesion,
      clientId: tablasHibridoState.clientId,
      profiles: ctx.profiles,
    });
    if (!rfc) return undefined;
    return guardarBorradorPagosAntesDeCambiarRfc({
      storage,
      fetchImpl: capabilities.fetchPagos,
      getAccessToken: capabilities.getAccessToken,
      pagos,
      rfc,
      razonSocial: resolverRazonSocialPagos({ rfc, clientId: tablasHibridoState.clientId, profiles: ctx.profiles }),
      profiles: ctx.profiles,
      clientId: tablasHibridoState.clientId,
      escribirPendiente,
    });
  };

  // Reparación B — Flush remoto al salir: sube el estado vigente de
  // Pagos a su sesión remota vía PUT antes de ejecutar la limpieza
  // (la misma subida que el cambio de cliente; si el borrador no
  // cambió desde la última migración, el hash evita la llamada).
  // Con 5 s de tope: un PUT colgado no puede frenar la navegación.
  // Si el PUT falla o no hay sesión, el estado queda en el borrador
  // local (que flushSave() acaba de escribir) y la migración del
  // próximo arranque lo reintenta desde ahí: por eso no se escribe
  // pendiente en este camino. Sin sesión activa no se llama a
  // ninguna ruta.
  const flushRemotoAntesDeLimpiar = async () => {
    try {
      await Promise.race([
        Promise.resolve(guardarBorradorAntesDeCambiarRfc({ escribirPendiente: false })),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {
      // El PUT fallido deja el estado en el borrador local; la salida sigue.
    }
  };

  render();
  bindTablasHibridoWorkspace(host, {
    onUpdate,
    onAntesDeCambiarRfc: guardarBorradorAntesDeCambiarRfc,
    // Reparación B — El cambio de sesión (mismo RFC) usa el mismo
    // cierre que el cambio de cliente: guarda el estado de la
    // sesión que se deja antes de limpiar su carga.
    onAntesDeCambiarSesion: guardarBorradorAntesDeCambiarRfc,
    onAssistantSend: capabilities.onAssistantSend,
    onAssistantCancel: capabilities.onAssistantCancel,
    onAddFiscalProfile: capabilities.onAddFiscalProfile,
    onSelectFiscalProfile: capabilities.onSelectFiscalProfile,
    cleanupScope,
    getContext: () => ctx,
  });

  // Fase 6, Paso 6 — Migración de borradores al abrir el Creador
  // (en segundo plano, sin bloquear el montaje).
  intentarMigracion();

  // El IslandManager exige destroy(): sin él rechaza el montaje con
  // "La isla hibrido debe devolver destroy()". La limpieza vive en
  // cleanupScope.run(), que ejecuta el cleanup registrado por
  // bindTablasHibridoWorkspace; CleanupScope no tiene dispose().
  const destroy = async (reason = "navigation") => {
    if (destroyed) return [];
    destroyed = true;
    // Flush antes de limpiar: si hay un guardado pendiente (edición de
    // hace menos de 600 ms), se guarda el estado vigente de forma
    // síncrona. Sin timer pendiente no se escribe nada. El segundo
    // destroy() sale por la guarda de arriba, así que nunca guarda dos
    // veces.
    flushSave();
    // Reparación B — Flush remoto antes de limpiar: si hay sesión de
    // Pagos activa, su estado se sube a su sesión remota vía PUT
    // antes de ejecutar la limpieza (con 5 s de tope, sin bloquear
    // la navegación si falla). El IslandManager espera a destroy(),
    // así que el PUT completa antes de montar la siguiente isla.
    await flushRemotoAntesDeLimpiar();
    const errors = await cleanupScope.run(reason);
    host.innerHTML = "";
    return errors;
  };

  return {
    islandId,
    update() {
      render();
      // Fase 6, Paso 6 — Los perfiles fiscales pueden haber llegado
      // después del montaje (update() se llama al cargarlos): si la
      // migración no pudo resolver el RFC al abrir, se reintenta aquí.
      intentarMigracion();
    },
    destroy,
    unmount: destroy,
  };
}
