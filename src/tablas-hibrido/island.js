import { createCleanupScope } from "../app/cleanup-scope.js";
import {
  bindTablasHibridoWorkspace,
  cambiarRfcPagos,
  limpiarAsistentePagos,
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
  descargarBorradorPagosRemoto,
  estadoPagosPerteneceAlRfc,
  fusionarSesionesPagosRemotas,
  guardarBorradorPagosAntesDeCambiarRfc,
  idRemotoSesion,
  listarLibroDiarioPagosRemoto,
  listarSesionesPagosRemotas,
  migrarBorradorPagos,
  registrarListaRemotaPagos,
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
  // Reparación C (Paso 8, "Usuario: pendiente"): la identidad del
  // usuario dueño la aporta getCurrentUser (main.js lee el usuario
  // de Supabase Auth, el mismo que muestra la cabecera). Sin ella,
  // deriveTablasHibrido dejaba el nivel Usuario pendiente para
  // siempre y el breadcrumb incompleto vaciaba Detalle, Resumen y
  // Registro aunque hubiera una carga lista. Se lee en vivo en cada
  // repintado: al resolver la sesión tras el montaje, el siguiente
  // update() ya trae al usuario.
  const usuarioAuth = typeof capabilities.getCurrentUser === "function"
    ? capabilities.getCurrentUser()
    : null;
  const usuario = typeof usuarioAuth?.email === "string" && usuarioAuth.email.trim()
    ? usuarioAuth.email.trim()
    : (typeof usuarioAuth?.id === "string" && usuarioAuth.id.trim() ? usuarioAuth.id.trim() : "");
  // G1 — La etiqueta del modelo de IA configurado (proveedor, modelo
  // y estado de aprobación) la aporta getTutorIa (main.js lee la
  // config del tutor en vivo). Sin ella, la opción IA no etiqueta
  // ningún modelo y el panel lo dice. Se lee en vivo en cada
  // repintado, como el usuario.
  const tutorIa = typeof capabilities.getTutorIa === "function"
    ? capabilities.getTutorIa()
    : null;
  return {
    sourceRows: buildSourceRows(capabilities),
    profiles: Array.isArray(profiles) ? profiles : [],
    selectedProfileId: selectedProfileId || "",
    usuario,
    hasSession: Boolean(session?.hasSession),
    tutorIa: tutorIa && typeof tutorIa === "object" ? tutorIa : null,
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
  // Reparación M — El RFC del montaje anterior se guarda antes de
  // restaurar: si el montaje adopta otro RFC, el chat de Nora se
  // vacía abajo (H4).
  const clientIdPrevio = tablasHibridoState.clientId;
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
      // Reparación P (P2) — La carga pertenece a su sesión: si el
      // borrador trae una sesión de otro RFC, su carga NO se restaura
      // bajo este cliente aunque la sesión se descarte. Antes la sesión
      // se descartaba pero la carga se asignaba incondicionalmente y el
      // fixture quedaba en memoria bajo el encabezado del RFC nuevo
      // (las validaciones ya lo leían y Nora contestaba con él) aunque
      // la tabla lo ocultara sin sesión. Solo se suelta con el cliente
      // ya conocido y distinto: con clientId "" (los perfiles aún no
      // llegan) la carga se queda pendiente, como exige la restauración
      // D — al llegar los perfiles, la D vuelve a comprobarla abajo.
      // Sin sesión en el borrador se conserva el comportamiento actual.
      const cargaPerteneceAlCliente = !tablasHibridoState.clientId
        || !pagosGuardado.sesion
        || pagosGuardado.sesion.rfc === tablasHibridoState.clientId;
      tablasHibridoState.pagosPestana = pagosGuardado.pestana;
      tablasHibridoState.pagosFiltroDetalle = pagosGuardado.filtro;
      tablasHibridoState.pagosValidacionesActivas = pagosGuardado.validacionesActivas;
      tablasHibridoState.pagosCarga = cargaPerteneceAlCliente
        ? pagosGuardado.carga
        : { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
      tablasHibridoState.pagosOperacionDetalle = tablasHibridoState.pagosCarga?.modelo
        ? pagosGuardado.operacionDetalle
        : null;
      // G1 — El overlay de ediciones de la rejilla y el modo de Nora
      // se restauran con el borrador (ya saneados por
      // pickPagosDraftState: un borrador viejo sin el campo da el
      // overlay vacío y el modo "hibrido"). Las ediciones solo valen
      // con la carga restaurada: sin modelo no hay documento que
      // editar. La rejilla se resincroniza al repintar Detalle.
      tablasHibridoState.pagosEdicionesRejilla = tablasHibridoState.pagosCarga?.modelo
        ? pagosGuardado.ediciones
        : { documentos: {}, operaciones: {} };
      tablasHibridoState.pagosModoNora = pagosGuardado.modo === "ia" ? "ia" : "hibrido";
      // C1 — Los artefactos creados se restauran con el borrador
      // (ya saneados por pickPagosDraftState); solo valen con la
      // sesión restaurada del mismo RFC: si la sesión se descartó
      // por ser de otro RFC, sus artefactos tampoco se restauran
      // (regla P2).
      tablasHibridoState.artefactosCreados = tablasHibridoState.pagosSesion
        ? pagosGuardado.artefactos
        : [];
      tablasHibridoState.pagosRejilla = null;
      tablasHibridoState.pagosRejillaRegistro = null;
    }
  } else if (initialCtx.selectedProfileId) {
    tablasHibridoState.clientId = initialCtx.selectedProfileId;
  }

  // Reparación M — H4 (regresión en vivo v124): al remontar la isla
  // con otro RFC, el chat de Nora conservaba las respuestas del RFC
  // anterior. El montaje adopta el RFC nuevo sin transición (sin
  // pasar por cambiarRfcPagos, que es quien vacía el asistente), así
  // que aquí se vacía si el RFC cambió desde el montaje anterior.
  // No se vacía en el primer montaje (sin RFC previo), ni al
  // remontar con el mismo RFC (el chat sobrevive a la navegación
  // dentro del mismo RFC), ni tras un reset (clientId ya vacío y
  // asistente ya limpio). La deselección (RFC nuevo "") también
  // vacía, como cambiarRfcPagos("").
  if (clientIdPrevio && clientIdPrevio !== tablasHibridoState.clientId) {
    limpiarAsistentePagos();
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
      ediciones: tablasHibridoState.pagosEdicionesRejilla,
      modo: tablasHibridoState.pagosModoNora,
      // C1 — Los artefactos creados por Nora viajan en el borrador
      // por las rutas que ya existen (local y remoto); un borrador
      // viejo, sin el campo, da la lista vacía.
      artefactos: tablasHibridoState.artefactosCreados,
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
  // Reparación C — Autoguardado remoto por debounce (pendiente
  // desde la Fase 3, Paso 18): el guardado por debounce era solo
  // local, así que tras subir el ZIP nada subía el estado al
  // servidor y al cerrar sesión se perdía con el borrador local
  // (Bloque 37). El mismo timer que guarda en local sube ahora el
  // estado a su sesión remota; el hash de migración evita el PUT
  // cuando nada cambió y sin sesión, sin RFC o sin token no se
  // llama a ninguna ruta. Si el PUT falla, el borrador local sigue
  // intacto y la migración del próximo arranque lo reintenta.
  const guardarRemotoDebounce = () => {
    const pagos = pickPagosDraftState({
      sesion: tablasHibridoState.pagosSesion,
      sesiones: tablasHibridoState.pagosSesiones,
      pestana: tablasHibridoState.pagosPestana,
      filtro: tablasHibridoState.pagosFiltroDetalle,
      operacionDetalle: tablasHibridoState.pagosOperacionDetalle,
      validacionesActivas: tablasHibridoState.pagosValidacionesActivas,
      carga: tablasHibridoState.pagosCarga,
      ediciones: tablasHibridoState.pagosEdicionesRejilla,
      modo: tablasHibridoState.pagosModoNora,
      // C1 — Los artefactos creados por Nora viajan en el borrador
      // por las rutas que ya existen (local y remoto); un borrador
      // viejo, sin el campo, da la lista vacía.
      artefactos: tablasHibridoState.artefactosCreados,
    });
    if (!pagos?.sesion) return;
    const rfc = resolverRfcPagos({
      sesion: pagos.sesion,
      clientId: tablasHibridoState.clientId,
      profiles: ctx.profiles,
    });
    if (!rfc) return;
    void guardarBorradorPagosAntesDeCambiarRfc({
      storage,
      fetchImpl: capabilities.fetchPagos,
      getAccessToken: capabilities.getAccessToken,
      pagos,
      rfc,
      razonSocial: resolverRazonSocialPagos({ rfc, clientId: tablasHibridoState.clientId, profiles: ctx.profiles }),
      profiles: ctx.profiles,
      clientId: tablasHibridoState.clientId,
      escribirPendiente: false,
    }).then((resultado) => {
      // La sesión ya tiene id remoto: se anota en el estado vivo
      // para que al activarla se pueda descargar su borrador sin
      // resolverla de nuevo. No se repinta: el id remoto no se
      // muestra en pantalla.
      const remotaId = resultado?.sesionRemotaId || "";
      if (!remotaId) return;
      const activa = tablasHibridoState.pagosSesion;
      if (activa && activa.id === pagos.sesion.id) activa.remotaId = remotaId;
      const lista = tablasHibridoState.pagosSesiones[tablasHibridoState.clientId];
      if (Array.isArray(lista)) {
        const entrada = lista.find((item) => item?.id === pagos.sesion.id);
        if (entrada) entrada.remotaId = remotaId;
      }
    }).catch(() => {
      // El PUT fallido deja el estado en el borrador local; la
      // migración del próximo arranque lo reintenta.
    });
  };
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushSave();
      guardarRemotoDebounce();
    }, 600);
  };

  let ctx = buildContext(capabilities, session);
  const render = () => {
    if (destroyed || signal?.aborted) return;
    // Reparación O (O1) — Un repintado roto no puede lanzar fuera de
    // la isla: update() lo llama desde el aviso tools-updated y el
    // throw propagaba hasta cargarPerfiles (ver notify() en
    // tools/workspace.js), donde mataba la cadena con los perfiles
    // ya cargados. Se registra y se conserva el HTML anterior; el
    // próximo update() lo reintenta.
    try {
      renderSinContencion();
    } catch (error) {
      if (typeof console !== "undefined" && typeof console.error === "function") {
        console.error("[contaia] hibrido: el repintado lanzó", error);
      }
    }
  };

  const renderSinContencion = () => {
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
      // Reparación D (Paso 8, recarga): la sesión del borrador local
      // se había descartado en mountIsland porque clientId aún era
      // "" (los perfiles no habían llegado) y la condición pedía que
      // la sesión perteneciera al RFC restaurado. Al adoptarse el
      // cliente ahora, la sesión del borrador vuelve si es de ese
      // cliente: sin esto, tras recargar con perfiles tardíos la
      // carga quedaba huérfana ("Sesión: pendiente") aunque el
      // modelo siguiera en memoria. La selección global manda: si
      // la sesión del borrador es de otro cliente, no se adopta.
      if (!tablasHibridoState.pagosSesion) {
        const borrador = loadTablasHibridoSession(storage);
        const sesionBorrador = borrador?.pagos?.sesion;
        if (sesionBorrador?.rfc === tablasHibridoState.clientId) {
          tablasHibridoState.pagosSesion = sesionBorrador;
        } else if (sesionBorrador) {
          // Reparación P (P2) — La carga pertenece a su sesión: el
          // montaje la dejó pendiente porque el cliente aún no se
          // conocía, y al adoptarse resulta ser de otro RFC. Sin su
          // sesión no vale bajo este cliente: se vacía, como en el
          // montaje con el cliente ya conocido.
          // G1 — Con la carga vaciada se vacía también su overlay de
          // ediciones: sin modelo no hay documento que editar.
          tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
          tablasHibridoState.pagosOperacionDetalle = null;
          tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {} };
          tablasHibridoState.pagosRejilla = null;
          tablasHibridoState.pagosRejillaRegistro = null;
        }
      }
    }
    host.innerHTML = renderTablasHibridoWorkspace(ctx);
  };

  const onUpdate = () => {
    render();
    scheduleSave();
    // Reparación G (Problema 3) — Al cambiar a la pestaña del libro,
    // la consulta al servidor arranca con el propio cambio de vista
    // (update() del manager no la ve: el cambio de pestaña pasa por
    // aquí, no por el manager).
    actualizarLibroDiarioRemoto();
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
      ediciones: tablasHibridoState.pagosEdicionesRejilla,
      modo: tablasHibridoState.pagosModoNora,
      // C1 — Los artefactos creados por Nora viajan en el borrador
      // por las rutas que ya existen (local y remoto); un borrador
      // viejo, sin el campo, da la lista vacía.
      artefactos: tablasHibridoState.artefactosCreados,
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

  // Reparación C — Restauración desde el servidor al abrir el
  // Creador. Al cerrar sesión el borrador local se borra por diseño
  // (Bloque 37): sin esta lectura, la sesión y su carga solo
  // existían en sessionStorage aunque el PUT remoto ya las hubiera
  // subido, y había que recrear la sesión y volver a subir el ZIP.
  // La lista remota del RFC se fusiona con la local (por nombre,
  // sin duplicar) y la carga de una sesión remota se descarga al
  // activarla. No se activa ninguna sesión por defecto: sin borrador
  // local no se sabe cuál quiere el usuario; el selector muestra
  // las del servidor y al elegir una se restaura su borrador.
  // Corre en segundo plano, sin bloquear el montaje ni el repintado.
  let restauracionEnCurso = false;
  let restauracionPendiente = false;
  let ultimoRfcRestaurado = "";
  const intentarRestauracionRemota = () => {
    if (destroyed) return;
    // Si llega un cambio de RFC mientras la lista anterior vuela,
    // no se pierde: al terminar se reintenta con el RFC actual.
    if (restauracionEnCurso) {
      restauracionPendiente = true;
      return;
    }
    const clientId = tablasHibridoState.clientId;
    if (!clientId) return;
    const listaLocal = tablasHibridoState.pagosSesiones[clientId];
    const listaVacia = !Array.isArray(listaLocal) || !listaLocal.length;
    const sinRemotaId = Array.isArray(listaLocal) && !listaLocal.some((item) => idRemotoSesion(item));
    if (ultimoRfcRestaurado === clientId && !listaVacia && !sinRemotaId) return;
    // Reparación K — El RFC es el del PERFIL ACTUAL (clientId), nunca
    // el de la sesión: la fusión trae las sesiones de ese perfil. Si
    // la sesión es obsoleta (de otro RFC), resolver por ella traería
    // la lista del RFC anterior y la escribiría bajo la clave actual.
    // (El contexto de Nora sí resuelve por la sesión: allí la sesión
    // ES el tema de la respuesta; aquí el destino es el perfil.)
    const rfc = resolverRfcPagos({ sesion: null, clientId, profiles: ctx.profiles });
    if (!rfc) return;
    restauracionEnCurso = true;
    void (async () => {
      try {
        const token = typeof capabilities.getAccessToken === "function"
          ? await capabilities.getAccessToken().catch(() => "")
          : "";
        if (typeof token !== "string" || !token.trim()) return;
        const remotas = await listarSesionesPagosRemotas({ fetchImpl: capabilities.fetchPagos, token, rfc });
        if (!remotas.ok) return;
        if (destroyed) return;
        // Reparación K — La fusión en vuelo es de OTRO RFC si el
        // cliente cambió mientras volaba: descartarla. Antes se
        // aplicaba igual y la auto-activación (una sola sesión)
        // activaba la sesión del RFC anterior con el cliente ya
        // cambiado; el reintento pendiente resolvía entonces el RFC
        // por esa sesión obsoleta y escribía sesiones de XAXX bajo
        // la clave AAA. El reintento (finally) trae la lista del
        // RFC actual.
        if (tablasHibridoState.clientId !== clientId) return;
        // Reparación O (O2b) — La lista remota de este RFC queda
        // registrada por clientId: el desplegable esconde con ella
        // las copias con id remoto efectivo no atestiguado, aunque
        // el mapa no traiga con qué atestiguarlas.
        registrarListaRemotaPagos(clientId, remotas.sesiones);
        ultimoRfcRestaurado = clientId;
        const fusionadas = fusionarSesionesPagosRemotas(
          tablasHibridoState.pagosSesiones[clientId],
          remotas.sesiones,
          clientId,
          // Reparación M — El mapa completo es la señal de la
          // homónima: sin él, la fusión no puede distinguir una
          // copia sin remotaId atestiguada bajo otro RFC de una
          // local legítima sin migrar.
          tablasHibridoState.pagosSesiones,
        );
        tablasHibridoState.pagosSesiones[clientId] = fusionadas;
        // La fusión copia las sesiones locales: la activa es otro
        // objeto y no recibiría su remotaId. Se sincroniza por id o
        // por nombre para que la descarga de su borrador la encuentre.
        const activa = tablasHibridoState.pagosSesion;
        if (activa) {
          const entrada = fusionadas.find((item) => item?.id === activa.id)
            || fusionadas.find((item) => typeof item?.nombre === "string" && typeof activa.nombre === "string" && item.nombre.trim().toLowerCase() === activa.nombre.trim().toLowerCase());
          if (entrada?.remotaId) activa.remotaId = entrada.remotaId;
        }
        // Reparación D (Paso 8, recarga): si no hay sesión activa y
        // la lista fusionada trae una sola sesión, se activa sola.
        // Sin esto el selector enseña la primera opción por defecto
        // mientras pagosSesion sigue null ("Sesión: pendiente", la
        // subida deshabilitada) y con una sola opción el usuario ni
        // siquiera puede activarla a mano: elegir el valor que ya se
        // muestra no dispara ningún cambio, y crear una nueva con
        // ese nombre se rechaza como duplicada. Es un callejón sin
        // salida, no una elección pendiente. Con más de una sesión
        // no se adivina: el selector muestra "Elige una sesión" y
        // elige el usuario.
        if (!tablasHibridoState.pagosSesion && fusionadas.length === 1) {
          // La carga en memoria es del borrador local: si es de otra
          // sesión (otro nombre), se limpia para no mezclarla con la
          // sesión que se activa; su borrador se descarga después.
          // Con el mismo nombre o sin borrador, la carga se queda.
          const borradorLocal = loadTablasHibridoSession(storage);
          const nombreBorrador = typeof borradorLocal?.pagos?.sesion?.nombre === "string"
            ? borradorLocal.pagos.sesion.nombre.trim().toLowerCase()
            : "";
          if (nombreBorrador && nombreBorrador !== fusionadas[0].nombre.trim().toLowerCase()) {
            tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
            tablasHibridoState.pagosOperacionDetalle = null;
            tablasHibridoState.pagosRestablecerPendiente = false;
            tablasHibridoState.pagosRestablecerCopia = null;
            // G1 — Con la carga vaciada se vacía también su overlay
            // de ediciones: es de otra sesión.
            tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {} };
            tablasHibridoState.pagosRejilla = null;
            tablasHibridoState.pagosRejillaRegistro = null;
          }
          tablasHibridoState.pagosSesion = fusionadas[0];
          descargarBorradorSesionActiva({ forzar: true });
        }
        onUpdate();
      } finally {
        restauracionEnCurso = false;
        if (restauracionPendiente && !destroyed) {
          restauracionPendiente = false;
          intentarRestauracionRemota();
        }
      }
    })();
  };

  // Reparación G (Problema 3) — Libro diario guardado de la sesión
  // activa: GET /api/pagos/libro-diario para la sesión remota. Solo
  // con la pestaña del libro activa y una sola vez por RFC+sesión
  // remota (la clave queda en pagosLibroDiarioRemoto): la pestaña
  // muestra esas filas cuando cuadran en número con la carga en
  // pantalla y, si no hay filas o la consulta falla, deriva el libro
  // del modelo cargado, así que el fallo no vacía la vista. Se
  // intenta también desde update(), como la migración y la
  // restauración: al recargar, la pestaña activa puede ser ya el
  // libro y la consulta debe arrancar sin esperar un cambio de vista.
  let libroDiarioEnCurso = false;
  const actualizarLibroDiarioRemoto = () => {
    if (destroyed || libroDiarioEnCurso) return;
    if (tablasHibridoState.pagosPestana !== "libro") return;
    const rfc = resolverRfcPagos({ sesion: tablasHibridoState.pagosSesion, clientId: tablasHibridoState.clientId, profiles: ctx.profiles });
    const sesionRemotaId = idRemotoSesion(tablasHibridoState.pagosSesion);
    if (!rfc || !sesionRemotaId) return;
    const clave = `${rfc}|${sesionRemotaId}`;
    if (tablasHibridoState.pagosLibroDiarioRemoto?.clave === clave) return;
    libroDiarioEnCurso = true;
    void (async () => {
      try {
        const token = typeof capabilities.getAccessToken === "function"
          ? await capabilities.getAccessToken().catch(() => "")
          : "";
        if (typeof token !== "string" || !token.trim()) return;
        const resultado = await listarLibroDiarioPagosRemoto({ fetchImpl: capabilities.fetchPagos, token, rfc, sesionId: sesionRemotaId });
        if (destroyed) return;
        tablasHibridoState.pagosLibroDiarioRemoto = resultado.ok
          ? { clave, estado: resultado.asientos.length ? "lista" : "vacio", asientos: resultado.asientos, totales: resultado.totales, balanceado: resultado.balanceado, error: "" }
          : { clave, estado: "error", asientos: [], totales: null, balanceado: null, error: resultado.error || "" };
        onUpdate();
      } finally {
        libroDiarioEnCurso = false;
      }
    })();
  };

  // Aplica el estado de un borrador descargado sobre la sesión
  // activa, sin tocar la lista de sesiones (la fusionada con el
  // servidor manda: es más fresca que la del borrador) ni la
  // identidad de la sesión activa (su id y su remotaId ya son los
  // del servidor). El estado viene saneado con pickPagosDraftState,
  // la misma forma que el borrador local.
  const aplicarEstadoPagosRemoto = (estado) => {
    const picked = pickPagosDraftState(estado || {});
    if (!picked) return false;
    tablasHibridoState.pagosPestana = picked.pestana;
    tablasHibridoState.pagosFiltroDetalle = picked.filtro;
    tablasHibridoState.pagosValidacionesActivas = picked.validacionesActivas;
    tablasHibridoState.pagosCarga = picked.carga;
    tablasHibridoState.pagosOperacionDetalle = picked.carga?.modelo ? picked.operacionDetalle : null;
    // G1 — El borrador descargado trae su overlay y su modo (ya
    // saneados por pickPagosDraftState); sin modelo no hay documento
    // que editar. La rejilla se resincroniza al repintar Detalle.
    tablasHibridoState.pagosEdicionesRejilla = picked.carga?.modelo
      ? picked.ediciones
      : { documentos: {}, operaciones: {} };
    tablasHibridoState.pagosModoNora = picked.modo === "ia" ? "ia" : "hibrido";
    // C1 — El borrador descargado trae sus artefactos creados (ya
    // saneados): el borrador es de la sesión activa, así que son de
    // esta sesión por construcción.
    tablasHibridoState.artefactosCreados = picked.artefactos;
    tablasHibridoState.pagosRejilla = null;
    tablasHibridoState.pagosRejillaRegistro = null;
    return true;
  };

  // Descarga del borrador al activar una sesión remota. La lista
  // fusionada trae sesiones del servidor sin carga local: al elegir
  // una, su borrador se descarga y se aplica (pestaña, filtro,
  // validaciones y carga con su modelo). Sin borrador (sesión nueva
  // en el servidor) no hay nada que restaurar y la sesión nace
  // vacía, lista para subir el ZIP. Sin token o con el GET fallido,
  // la sesión sigue activa y vacía: no se pierde nada, solo falta
  // restaurar. Se intenta también desde update(): al recargar, el
  // borrador local puede traer la sesión sin el modelo (tope de
  // 2 MB) y la descarga lo repone. Para no pegar al servidor en
  // cada repintado, una sesión ya aplicada o ya comprobada sin
  // borrador no se reintenta hasta que el usuario la vuelva a
  // elegir (forzar: true).
  let descargaBorradorEnCurso = false;
  let ultimoBorradorAplicado = "";
  let ultimoBorradorSinEstado = "";
  const descargarBorradorSesionActiva = ({ forzar = false } = {}) => {
    if (destroyed || descargaBorradorEnCurso) return;
    const sesion = tablasHibridoState.pagosSesion;
    const remotaId = idRemotoSesion(sesion);
    const carga = tablasHibridoState.pagosCarga;
    if (!remotaId) return;
    if (carga?.estado === "lista" && carga?.modelo) return;
    if (!forzar && (ultimoBorradorAplicado === remotaId || ultimoBorradorSinEstado === remotaId)) return;
    const rfc = resolverRfcPagos({ sesion, clientId: tablasHibridoState.clientId, profiles: ctx.profiles });
    if (!rfc) return;
    descargaBorradorEnCurso = true;
    void (async () => {
      try {
        const token = typeof capabilities.getAccessToken === "function"
          ? await capabilities.getAccessToken().catch(() => "")
          : "";
        if (typeof token !== "string" || !token.trim()) return;
        const descargado = await descargarBorradorPagosRemoto({
          fetchImpl: capabilities.fetchPagos,
          token,
          rfc,
          sesionId: remotaId,
        });
        if (!descargado.ok) return;
        if (!descargado.estado) {
          ultimoBorradorSinEstado = remotaId;
          return;
        }
        if (destroyed) return;
        // La sesión pudo cambiar mientras descargaba: solo se aplica
        // si la activa sigue siendo la del borrador.
        const activaAhora = tablasHibridoState.pagosSesion;
        if (!activaAhora || idRemotoSesion(activaAhora) !== remotaId) return;
        // Reparación O (O2b) — Guarda al aplicar un borrador
        // descargado: si la sesión con la que se guardó resuelve a
        // otro RFC que el pedido, el borrador es de otro RFC (la
        // mezcla de v129: el fixture de XAXX bajo el encabezado AAA)
        // y no se aplica, aunque el servidor siga contaminado. La
        // sesión sigue activa y vacía: no se pierde nada, solo falta
        // restaurar.
        if (!estadoPagosPerteneceAlRfc({
          estado: descargado.estado,
          rfc,
          clientId: tablasHibridoState.clientId,
          profiles: ctx.profiles,
        })) return;
        aplicarEstadoPagosRemoto(descargado.estado);
        ultimoBorradorAplicado = remotaId;
        onUpdate();
      } finally {
        descargaBorradorEnCurso = false;
      }
    })();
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
    // Reparación C — Al cambiar de RFC/cliente, las sesiones remotas
    // del nuevo RFC se listan para el selector (sin activar ninguna).
    onDespuesDeCambiarRfc: () => { void intentarRestauracionRemota(); },
    // Reparación B — El cambio de sesión (mismo RFC) usa el mismo
    // cierre que el cambio de cliente: guarda el estado de la
    // sesión que se deja antes de limpiar su carga.
    onAntesDeCambiarSesion: guardarBorradorAntesDeCambiarRfc,
    // Reparación C — Al activar una sesión remota (de la lista
    // fusionada con el servidor), su borrador se descarga y se
    // aplica; sin él la sesión quedaría vacía aunque su carga ya
    // estuviera guardada. La elección explícita fuerza un intento
    // nuevo aunque esa sesión ya se hubiera comprobado sin borrador.
    onDespuesDeCambiarSesion: () => descargarBorradorSesionActiva({ forzar: true }),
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
  // Reparación C — La lista de sesiones del servidor se fusiona al
  // abrir (los perfiles fiscales, que aportan el RFC, pueden llegar
  // después del montaje; update() lo reintenta).
  intentarRestauracionRemota();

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
      // Reparación J (secundario i) — Seguir la selección global del
      // perfil cuando cambia fuera de la isla (selector del panel de
      // Herramientas): render() solo adopta la selección cuando
      // clientId está vacío (Reparación A), así que un cambio de
      // perfil hecho fuera dejaba el estado de Pagos (sesiones,
      // carga, chat) apuntando al perfil anterior y el desplegable
      // ofrecía sus sesiones. Se hace la misma transición que el
      // selector propio de la isla: guardar el borrador anterior,
      // limpiar con cambiarRfcPagos y repintar; la lista remota del
      // nuevo RFC se pide en intentarRestauracionRemota, abajo. Sin
      // selección no se hace nada (una deselección deliberada nunca
      // se pelea) y una selección desconocida tampoco (no existe en
      // los perfiles). update() es la entrada externa del manager
      // (la isla propia repinta con render(), no con update()), así
      // que aquí no hay bucle: tras el cambio, clientId ya es la
      // selección y la condición deja de dispararse.
      const seleccionGlobal = ctx.selectedProfileId || "";
      if (
        seleccionGlobal
        && tablasHibridoState.clientId
        && seleccionGlobal !== tablasHibridoState.clientId
        && ctx.profiles.some((profile) => profile.id === seleccionGlobal)
      ) {
        void guardarBorradorAntesDeCambiarRfc();
        if (cambiarRfcPagos(seleccionGlobal)) {
          render();
        }
      }
      // Fase 6, Paso 6 — Los perfiles fiscales pueden haber llegado
      // después del montaje (update() se llama al cargarlos): si la
      // migración no pudo resolver el RFC al abrir, se reintenta aquí.
      intentarMigracion();
      // Reparación C — Igual que la migración: si la restauración no
      // pudo resolver el RFC al abrir, se reintenta aquí. Y si la
      // sesión activa es remota y su carga está vacía (borrador local
      // sin modelo por el tope), su borrador se descarga.
      intentarRestauracionRemota();
      descargarBorradorSesionActiva();
      // Reparación G (Problema 3) — La pestaña del libro puede ser
      // ya la activa al recargar: su consulta al servidor arranca
      // aquí, sin esperar un cambio de vista.
      actualizarLibroDiarioRemoto();
    },
    destroy,
    unmount: destroy,
  };
}
