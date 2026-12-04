import { toolById } from "../tools/catalog.js";
import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { downloadLocalArtifact } from "../diot/exporter.js";
import {
  AVISO_LIBRO_DERIVADO,
  AVISO_PLANTILLAS_RETIRADAS,
  EXAMPLES,
  FIELDS,
  TEMPLATES,
  TEMPLATES_OFRECIDAS,
  TPL_NAMES,
  TPL_REQUIRES,
  avisoBorradorRetirado,
  buildTableAoa,
  buildTableCsv,
  cellValue,
  computeTotals,
  computeValidations,
  fileBase,
  filterRowsByPeriod,
  fmtCell,
  matchesUploaded,
  money,
  noraPropose,
  parseNoraProposal,
  periodLabelFor,
  periodOptions,
  resolveTitle,
  sheetCols,
  uploadedFields,
} from "./table.js";
import { buildTablasHibridoWorkbookDownload, buildTablasHibridoWorkbookSpec } from "./excel.js";
import { extractXmlEntries } from "./pagos/core/zip.js";
import { parsePagosLote } from "./pagos/core/parser.js";
import { buildPagosModel } from "./pagos/core/model.js";
import { computeValidationsPagos, primeraFilaAfectadaPagos } from "./pagos/core/validations.js";
import { resumenPagos } from "./pagos/core/aggregate.js";
import { ESCENARIOS_PAGOS, REGLAS_CATALOGO } from "./pagos/core/catalogo.js";
import {
  cambiarHojaExcelModal,
  cambiarModoEdicionExcelModal,
  cambiarSeleccionHojaExcelModal,
  cambiarSeleccionTemaExcelModal,
  cancelarCerrarExcelModal,
  confirmarCerrarExcelModal,
  construirEspecificacionDescargaExcelModal,
  crearEstadoExcelModal,
  desmarcarTodoExcelModal,
  editarCeldaExcelModal,
  estadoDescargaExcelModal,
  marcarTodoExcelModal,
  pedirCerrarExcelModal,
  quitarSaltoExcelModal,
  renderBotonExcelModal,
  renderExcelModal,
  restablecerEdicionesExcelModal,
  saltoDetalleExcelModal,
  saltoRegistroExcelModal,
  validarImporteExcelModal,
} from "./pagos/views/excel-modal.js";
import {
  cambiarNoraRejillaFlotante,
  cerrarRejillaFlotante,
  crearEstadoRejillaFlotante,
  renderBotonRejillaFlotante,
  renderRejillaFlotante,
} from "./pagos/views/rejilla-flotante.js";
import { PAGOS_DEFAULTS } from "./pagos/core/defaults.js";
import { resolvePagosConfig } from "./pagos/core/resolve-config.js";
import { nombreFormaPago } from "./pagos/core/formas-pago.js";
import { buildNoraPagosContext, citarHallazgo, contextoPagosVacio, esPreguntaAnomalia, esPreguntaLibroDiario, extraerPeriodoLibro, libroDiarioEnContexto, posicionesCita } from "./pagos/core/nora-context.js";
import { contextoArchivoNora, crearArchivoNoraPdf, crearArchivoNoraTabla, crearArchivoNoraZip, emparejarFilasTablaNora, resumenArchivoNora, validarArchivoNora } from "./pagos/nora-archivos.js";
import { readBankFile } from "../reconciliation/parser.js";
import { answerLocalTutor } from "../tutor/local-tutor.js";
import {
  aplicarBarraFormulas,
  aplicarLoteRejilla,
  cancelarEdicion,
  celdasEnRango,
  confirmarEdicion,
  contarEdicionesInvalidas,
  contarMarcasOverlayHoja,
  copiarSeleccion,
  crearEstadoRejilla,
  deshacer as deshacerRejilla,
  direccionCelda,
  etiquetaRango,
  fijarSeleccion,
  hayEdicionesOperaciones,
  hayMarcaOverlay,
  hayPinInsoluto,
  iniciarEdicion,
  limpiarSeleccion,
  marcasOverlay,
  modeloEfectivoPagos,
  moverSeleccion,
  pegarTSV,
  puedeDeshacer as puedeDeshacerRejilla,
  puedeRehacer as puedeRehacerRejilla,
  rehacer as rehacerRejilla,
  rellenarAbajo,
  sincronizarFilasRejilla,
  COLUMNAS_REJILLA_REGISTRO,
} from "./pagos/rejilla.js";
import {
  ACCIONES_RAPIDAS_NORA,
  analizarMarcas,
  analizarRecalculo,
  analizarSaldosPendientes,
  crearPropuestaRejilla,
  dineroPropuesta,
  expandirAmbito,
  loteDesdePropuesta,
  resolverAmbitoRejilla,
  resolverSaltoReferencia,
  revisarHoja,
} from "./pagos/nora-propuestas.js";
// C1 — Funciones de creación de Nora (artefactos contables bajo
// demanda, a base de las herramientas de ContaIA).
import {
  CREADORES_NORA,
  crearCatalogoCuentas,
  crearEsquemaMayor,
  crearPropuestaArtefacto,
  crearTablaDepreciacion,
  crearTablaDinamica,
  crearTablaNaturaleza,
  crearTablaRetenciones,
  creadorNoraPorId,
  detectarCreacionNora,
  movimientosConciliacionDesdeEstado,
  resumenDiotDesdeEstado,
  sanearArtefactosCreados,
} from "./pagos/nora-creacion.js";
import { DEFAULT_JOURNAL_ACCOUNTS } from "../journal/catalog.js";
import { MAPA_CUENTAS_SAT } from "./pagos/datos/agrupadores-sat.js";
import { TASAS_DEPRECIACION_ART34, TASAS_DEPRECIACION_ART35, TASAS_DEPRECIACION_META, TOPES_DEDUCIBLES_ART36 } from "./pagos/datos/tasas-depreciacion-lisr.js";
import { RETENCIONES_2026, RETENCIONES_META } from "./pagos/datos/retenciones.js";
import { getToolStateClient, loadToolState } from "../app/tool-state-store.js";
import { analizarPagos } from "./pagos/core/analyze.js";
import {
  idRemotoSesion,
  idsRemotosVistosPorCliente,
  limpiarCacheListasRemotasPagos,
  nombresSesionesAtestiguadasPorOtroRfc,
} from "./pagos-borrador-remoto.js";

export const tablasHibridoState = {
  // Fase 6, Paso 1 — La plantilla inicial es "vacia": CFDI ya no se
  // ofrece y el Creador no puede abrir por defecto con una plantilla
  // retirada. Un borrador guardado con CFDI se restaura igual
  // (mountIsland respeta picked.template): lo cargado no se borra.
  // Fase 6, Paso 5 — "vacia" ya no es una acción ofrecida (la lista
  // ofrecida está vacía y no hay botón que la aplique), pero sigue
  // siendo el estado inicial interno: "sin plantilla", con columnas
  // vacías. Sin selector no hay plantilla que elegir, así que el
  // Creador abre con este estado neutro y el flujo Pagos es la
  // entrada. Un borrador guardado con cualquier plantilla (incluida
  // "vacia") se restaura igual.
  template: "vacia",
  columns: [...TEMPLATES.vacia],
  period: "all",
  clientId: "",
  sel: null,
  noraUsed: false,
  noraText: "",
  pendingProposal: null,
  parsedAssistantCount: 0,
  notice: "",
  error: "",
  exportBusy: false,
  savedAt: "",
  // Fase 2, Paso 5 — Sesiones de Pagos del RFC activo (las crea el
  // selector de sesión; hasta entonces la lista está vacía, la sesión
  // activa es null y el botón de subida nace deshabilitado con el
  // motivo) y estado de la carga en curso. La forma de la sesión es
  // { id, nombre, tipo, rfc }: id local único dentro del RFC, nombre
  // dado por el usuario, tipo "sesion" o "clasificacion" y rfc del
  // RFC al que pertenece; es la forma que la Fase 3 persistirá en
  // pagos_sesiones. pagosSesionError guarda el último error al crear
  // una sesión, para mostrarlo junto al formulario.
  pagosSesion: null,
  pagosSesiones: {},
  pagosSesionError: "",
  // Fase 2, Paso 6 — Pestaña activa de Pagos ("detalle", "registro",
  // "resumen", "catalogo" o "libro"; Catálogo se activa en la Fase 5,
  // Paso 3; Libro diario en la Reparación G, Problema 3). La activa
  // la cambia cambiarPestanaPagos y el contenido lo dibuja
  // renderContenidoPestanaPagos.
  pagosPestana: "detalle",
  // Reparación G (Problema 3) — Libro diario guardado en el servidor
  // para la sesión activa, cuando la isla lo consultó: null sin
  // consultar; { clave: "rfc|sesionRemotaId", estado: "lista" |
  // "vacio" | "error", asientos, totales, balanceado, error } tras la
  // consulta. La pestaña prefiere esas filas (traen folio) solo si
  // cuadran en número con la carga en pantalla; sin ellas, deriva el
  // libro del modelo cargado.
  pagosLibroDiarioRemoto: null,
  // Fase 2, Paso 8 — Filtro rápido de Detalle por estado ("todas",
  // "liquidadas" o "con saldo"). Filtra por el estado ya derivado
  // del modelo (Fase 1, Paso 9), sin recalcular nada en la vista.
  pagosFiltroDetalle: "todas",
  // Fase 2, Paso 10 — Salto de Registro a Detalle: el id interno de
  // la operación cuyos documentos muestra Detalle (null cuando no
  // hay salto activo). Es un enlace del modelo (operacionId), nunca
  // un folio de texto: dos facturas pueden compartir folio en series
  // distintas y el salto sigue siendo exacto. Apunta a los ids del
  // modelo cargado, así que se limpia cuando el modelo se reemplaza
  // (nueva carga, cambio de RFC o de sesión); el filtro por estado
  // (Paso 8) no apunta a ids y por eso sí persiste.
  pagosOperacionDetalle: null,
  // Fase 2, Paso 20 — Configuración de validaciones de la sesión:
  // qué reglas V1–V8 se juzgan en esta sesión. Nace como copia de
  // los valores por defecto de defaults.js (todas activas); la
  // resolución por jerarquía (Sección 0, Paso 5) podrá cambiarla
  // después sin tocar el panel. Una regla desactivada no se juzga:
  // el panel y su bloque la muestran como "desactivada en esta
  // sesión" y nunca desaparece.
  pagosValidacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas },
  // Fase 2, Paso 11 — Restablecer con confirmación y retorno: la
  // confirmación pendiente (true mientras el aviso de confirmación
  // está en pantalla) y la copia recuperable del estado descartado
  // (la carga y la vista asociada: pestaña, filtro y salto). La
  // copia vive solo en cliente, en memoria, dentro de la misma
  // sesión de trabajo: se consume al recuperarla y se limpia al
  // cargar un ZIP nuevo o al cambiar de RFC o de sesión, para que
  // nunca se recupere la carga de otra sesión. En esta fase no hay
  // un borrador persistente de Pagos (llega en la Fase 3,
  // pagos_borradores): el estado descartado es la carga en el estado
  // de la página (spec §14).
  pagosRestablecerPendiente: false,
  pagosRestablecerCopia: null,
  pagosCarga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
  // Fase 4, Paso 11 — Ventana flotante con Excel: su estado (null
  // mientras no está abierta; al abrir se crea uno fresco). Es un
  // borrador en memoria: se descarta al cerrar y se limpia con la
  // carga (nueva carga, cambio de RFC o de sesión, Restablecer),
  // porque apunta a los ids del modelo cargado.
  pagosExcelModal: null,
  // F1/F2 — Ventana flotante con la tabla editable y el lateral de
  // Nora: su estado (null mientras no está abierta; al abrir se crea
  // uno fresco). No guarda ediciones: la rejilla que muestra es la
  // misma de G1–G3 (mismo overlay, misma pila compartida). Se limpia
  // con la carga (nueva carga, cambio de RFC o de sesión,
  // Restablecer), como la ventana de Excel, porque la rejilla apunta
  // a los ids del modelo cargado.
  pagosRejillaFlotante: null,
  // G1 — Rejilla editable tipo Genspark en Detalle. Las ediciones
  // viven en un overlay en memoria (`pagosEdicionesRejilla`, misma
  // forma que el borrador de la ventana de Excel: valores crudos por
  // id de documento u operación), nunca en el modelo cargado; el
  // borrador persistente lo guarda con las rutas que ya existen.
  // `pagosRejilla` es el estado de la sesión de edición (selección,
  // edición abierta, historial compartido y registro de cambios):
  // transitorio, se recrea al cambiar las filas visibles.
  pagosEdicionesRejilla: { documentos: {}, operaciones: {} },
  pagosRejilla: null,
  // G2 — Estado de la sesión de edición de Registro (misma forma que
  // `pagosRejilla`, con las columnas A–H de Registro). Comparte con
  // Detalle el overlay y las pilas de deshacer/rehacer y el registro
  // de cambios (una sola pila compartida, como el prototipo): cada
  // rejilla guarda su propia selección y su edición abierta.
  pagosRejillaRegistro: null,
  // G1 — Modo de Nora ("hibrido" | "ia"), elegido por el usuario en
  // el selector del panel. Híbrido es el valor por defecto: solo el
  // tutor local determinista, sin llamar a la ruta remota. IA es la
  // ruta actual (remoto primero, repliegue local como hoy). El cambio
  // es solo por decisión del usuario (tap en el control o en la
  // sugerencia); nunca automático. Se persiste en el borrador.
  pagosModoNora: "hibrido",
  // G1 — Sugerencia de cambio a IA: en modo híbrido, cuando el tutor
  // local no puede resolver la pregunta ({ pregunta }), el panel la
  // muestra con su botón; al tocarlo cambia a IA y reenvía la
  // pregunta. Null sin sugerencia pendiente.
  pagosSugerenciaIa: null,
  // G1 — Última selección enviada a Nora (rango + nº de celdas + hoja),
  // para que la tarjeta de contexto del panel la marque como enviada.
  // Se compara con la selección viva: al moverse o cambiar de pestaña,
  // la marca desaparece. G2 — La hoja distingue la selección de
  // Detalle de la de Registro (mismas direcciones A1 en ambas).
  pagosSelNoraEnviada: null,
  // G3 — Propuesta estructurada de Nora pendiente o aplicada
  // (`crearPropuestaRejilla` en `nora-propuestas.js`): las acciones
  // rápidas la crean y el panel la muestra con su vista previa y sus
  // botones Aplicar / Descartar / "Deshacer esta propuesta". No toca
  // `pendingProposal` (plantillas retiradas, Paso 9). Null sin
  // propuesta. Se limpia al cambiar de RFC o de sesión y al
  // restablecer: sus referencias son de la carga anterior.
  propuestaRejilla: null,
  // N1 — Archivo adjunto al chat de Nora (ZIP, XLSX, PDF o CSV): solo
  // en memoria, nunca persiste (ni modelo, ni sesión, ni Supabase ni
  // sessionStorage). Sin sesión activa no hay subida. `pagosArchivoError`
  // es el error de la última subida rechazada (se muestra en la
  // sección de adjuntar, sin tocar el error de la conversación).
  // Se vacía en `limpiarAsistentePagos` (cambio de RFC/sesión).
  pagosArchivoNora: null,
  pagosArchivoError: "",

  // C1 — Artefactos creados por Nora (propuestas de creación
  // aplicadas): contenido congelado al aplicar, saneado y guardado
  // por las rutas de borrador existentes; se muestran en la pestaña
  // "Creados". Se limpian al cambiar de RFC o de sesión y al
  // restablecer, como la propuesta pendiente.
  artefactosCreados: [],
  // C1 — Creación en curso pedida por prompt (el ejecutor es
  // asíncrono: carga los estados guardados de las demás herramientas
  // antes de crear): el id del creador mientras se crea, o null.
  pagosCreacionPendiente: null,
  // G3 — Salto por referencia clicable: la celda a la que saltó Nora
  // ({ hoja, fila, columna }), que la rejilla de destino marca con un
  // flash visible. Se retira ~1,2 s después del salto (o con el
  // siguiente repintado que lo retire).
  pagosSaltoFlash: null,
  assistant: {
    open: false,
    pending: false,
    error: "",
    draft: "",
    requestId: 0,
    abortController: null,
    messages: [],
  },
};

export function resetTablasHibridoWorkspace() {
  limpiarCacheListasRemotasPagos();
  tablasHibridoState.template = "vacia";
  tablasHibridoState.columns = [...TEMPLATES.vacia];
  tablasHibridoState.period = "all";
  tablasHibridoState.clientId = "";
  tablasHibridoState.sel = null;
  tablasHibridoState.noraUsed = false;
  tablasHibridoState.noraText = "";
  tablasHibridoState.pendingProposal = null;
  tablasHibridoState.parsedAssistantCount = 0;
  tablasHibridoState.notice = "";
  tablasHibridoState.error = "";
  tablasHibridoState.exportBusy = false;
  tablasHibridoState.savedAt = "";
  tablasHibridoState.pagosSesion = null;
  tablasHibridoState.pagosSesiones = {};
  tablasHibridoState.pagosSesionError = "";
  tablasHibridoState.pagosPestana = "detalle";
  tablasHibridoState.pagosLibroDiarioRemoto = null;
  tablasHibridoState.pagosFiltroDetalle = "todas";
  tablasHibridoState.pagosOperacionDetalle = null;
  tablasHibridoState.pagosValidacionesActivas = { ...PAGOS_DEFAULTS.validacionesActivas };
  tablasHibridoState.pagosRestablecerPendiente = false;
  tablasHibridoState.pagosRestablecerCopia = null;
  tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  tablasHibridoState.pagosExcelModal = null;
  tablasHibridoState.pagosRejillaFlotante = null;
  // G3 — El overlay lleva además los conjuntos de Nora (pins de
  // insoluto y marcas de fila): el estado inicial es el overlay
  // completo, con las listas vacías, igual que tras Restablecer.
  tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } };
  tablasHibridoState.pagosRejilla = null;
  tablasHibridoState.pagosRejillaRegistro = null;
  tablasHibridoState.pagosModoNora = "hibrido";
  tablasHibridoState.pagosSugerenciaIa = null;
  tablasHibridoState.pagosSelNoraEnviada = null;
  tablasHibridoState.propuestaRejilla = null;
  tablasHibridoState.pagosArchivoNora = null;
  tablasHibridoState.pagosArchivoError = "";

  // C1 — Los artefactos creados son de la sesión: al restablecer
  // se vacían con ella.
  tablasHibridoState.artefactosCreados = [];
  tablasHibridoState.pagosCreacionPendiente = null;
  tablasHibridoState.pagosSaltoFlash = null;
  tablasHibridoState.assistant = {
    open: false,
    pending: false,
    error: "",
    draft: "",
    requestId: 0,
    abortController: null,
    messages: [],
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function columnLetter(index) {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function deriveTablasHibrido(ctx = {}) {
  const sourceRows = ctx.sourceRows || { cfdi: [], conciliacion: [], polizas: [], libro: [] };
  const profiles = Array.isArray(ctx.profiles) ? ctx.profiles : [];
  const clientId = tablasHibridoState.clientId || ctx.selectedProfileId || profiles[0]?.id || "";
  const profile = profiles.find((item) => item.id === clientId) || null;
  const clientCtx = profile
    ? { name: profile.name || "", rfc: profile.rfc || "", regimen: profile.regimen || "" }
    : { name: "", rfc: "", regimen: "" };
  const template = tablasHibridoState.template;
  const activeRows = template === "vacia" ? [] : (sourceRows[template] || []);
  const uploaded = uploadedFields(activeRows);
  const uploadedByTemplate = {};
  for (const tpl of Object.keys(TEMPLATES)) {
    uploadedByTemplate[tpl] = uploadedFields(sourceRows[tpl] || []);
  }
  // Fase 1, Paso 12 — Pagos se registra por el mecanismo común, con el
  // mismo patrón que las demás fuentes: uploadedFields sobre su fila de
  // sourceRows, al completar una carga. No está en TEMPLATES, así que el
  // toolbar no cambia (no es plantilla del selector todavía: eso es la
  // Fase 6). Sin carga de Pagos, sourceRows.pagos no existe y queda {}.
  uploadedByTemplate.pagos = uploadedFields(sourceRows.pagos || []);
  const filteredRows = filterRowsByPeriod(activeRows, tablasHibridoState.period);
  const periodLabel = periodLabelFor(activeRows, tablasHibridoState.period);
  const periodOpts = periodOptions(activeRows);
  return {
    sourceRows,
    profiles,
    clientId,
    profile,
    clientCtx,
    // Fase 2, Paso 3 — El usuario dueño lo aporta el contexto interno
    // de ContaIA: la isla lo lee de la sesión de Supabase Auth
    // (capability getCurrentUser, Reparación C) y lo trae en
    // ctx.usuario. Sin él, el nivel queda pendiente en el breadcrumb
    // y nunca se inventa.
    usuario: typeof ctx.usuario === "string" ? ctx.usuario : "",
    // G1 — El modelo de IA configurado para la opción IA del selector
    // de Nora (capability getTutorIa, main.js): { proveedor, modelo,
    // estado } o null sin remoto configurado. La etiqueta de la opción
    // IA lo nombra exactamente como está configurado.
    tutorIa: ctx.tutorIa && typeof ctx.tutorIa === "object" ? ctx.tutorIa : null,
    template,
    activeRows,
    uploaded,
    uploadedByTemplate,
    filteredRows,
    periodLabel,
    periodOpts,
  };
}

// Validez de una propuesta de Nora: se valida contra la fuente de la
// plantilla DESTINO, no contra la fuente de la plantilla activa. Antes se
// usaba derived.uploaded (solo la plantilla activa), así que pedir Pólizas,
// Conciliación o Libro estando en CFDI fallaba siempre aunque existieran
// los datos de destino (P0-2).
// Una columna propuesta es aceptable si está presente en la fuente destino
// o si es una columna declarada por la propia plantilla: las plantillas se
// aplican con sus columnas aunque la fuente no traiga datos para alguna
// (por ejemplo, UUID en Pólizas; los borradores nunca traen UUID y la tabla
// lo muestra vacío, igual que al aplicar la plantilla desde el toolbar).
// Las columnas que no están ni en la fuente destino ni en la plantilla
// siguen siendo inválidas, y sin datos de destino la propuesta es inválida
// porque TPL_REQUIRES[proposal.tpl] no se cumple.
export function isNoraProposalValid(proposal, derived = {}) {
  // Fase 6, Paso 1 — Una propuesta para una plantilla retirada no es
  // válida: aplicarla crearía una tabla nueva con esa plantilla, y el
  // retiro cierra todos los caminos de creación, no solo el toolbar.
  if (!proposal || !TEMPLATES_OFRECIDAS.includes(proposal.tpl)) return false;
  const target = derived?.uploadedByTemplate?.[proposal.tpl] || {};
  if (!matchesUploaded(TPL_REQUIRES[proposal.tpl], target)) return false;
  const templateCols = new Set(TEMPLATES[proposal.tpl]);
  return (proposal.cols || []).every(
    (key) => templateCols.has(key) || Boolean(target[key]),
  );
}

// Motivo de un botón de plantilla deshabilitado (P1-2, Paso 2): los botones
// ya no se ocultan, se deshabilitan con motivo. El gating de fondo no cambia:
// una plantilla está disponible cuando cumple TPL_REQUIRES en su propia
// fuente (matchesUploaded, igual que antes). Lo único que cambia es la
// presentación: en vez de no renderizar el botón, se renderiza deshabilitado
// y se explica qué campos de TPL_REQUIRES faltan en esa fuente, con las
// etiquetas de FIELDS. "vacia" nunca tiene requisitos, así que nunca tiene
// motivo. Los campos variables ({{RFC}} y similares) cuentan como presentes,
// igual que en matchesUploaded, así que nunca aparecen como faltantes.
// Fase 6, Paso 5 — Sin selector ya no hay botones de plantilla que
// deshabilitar ni motivos que mostrar: estas dos funciones quedan sin
// uso en el toolbar y se conservan como ayudantes exportados; su
// borrado es el Paso 9.
export function missingTemplateFields(tpl, uploaded = {}) {
  if (!Object.hasOwn(TEMPLATES, tpl) || tpl === "vacia") return [];
  return (TPL_REQUIRES[tpl] || []).filter(
    (key) => !Boolean(uploaded[key]) && !Boolean(FIELDS[key]?.variable),
  );
}

export function templateButtonReason(tpl, uploaded = {}) {
  const missing = missingTemplateFields(tpl, uploaded);
  if (!missing.length) return "";
  return `Faltan: ${missing.map((key) => FIELDS[key]?.label || key).join(", ")}`;
}
function detectKind(value) {
  if (value == null || value === "") return "text";
  if (typeof value === "number") return "money";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return "date";
  if (/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(text)) return "rfc";
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(text)) return "uuid";
  return "text";
}

const KIND_LABELS = Object.freeze({
  date: "Fecha detectada",
  rfc: "RFC detectado",
  uuid: "UUID detectado",
  money: "Monto detectado",
  text: "Texto detectado",
});

function syncPendingProposal(derived) {
  const messages = tablasHibridoState.assistant.messages || [];
  if (messages.length === tablasHibridoState.parsedAssistantCount) return;
  tablasHibridoState.parsedAssistantCount = messages.length;
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return;
  const proposal = parseNoraProposal(last.text || "");
  if (!proposal) return;
  const valid = isNoraProposalValid(proposal, derived);
  tablasHibridoState.pendingProposal = { ...proposal, valid };
}

function renderToolbar(derived) {
  const { profiles, clientId, profile, periodOpts } = derived;
  const clientOptions = profiles.length
    ? profiles.map((item) => `<option value="${escapeHtml(item.id)}"${item.id === clientId ? " selected" : ""}>${escapeHtml(item.name || item.rfc || "Perfil")}</option>`).join("")
    : `<option value="">Sin perfil fiscal</option>`;
  const clientMeta = profile
    ? `RFC ${escapeHtml(profile.rfc || "—")} · Régimen ${escapeHtml(profile.regimen || "—")}`
    : "Sin perfil fiscal: la tabla sigue disponible; el título y el RFC del cliente quedan vacíos.";
  const periodOptionsHtml = periodOpts.map((option) =>
    `<option value="${escapeHtml(option.value)}"${option.value === tablasHibridoState.period ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("");
  // Fase 6, Paso 1 — El toolbar ofrecía solo TEMPLATES_OFRECIDAS.
  // Fase 6, Paso 5 — El selector se cierra: el grupo .th-templates
  // (que ya solo contenía el aviso de Libro y el botón de En blanco)
  // deja de dibujarse y con él desaparece el último botón de
  // plantilla. El Creador abre directo en el flujo Pagos (el panel
  // Pagos 2.0 con breadcrumb, selectores de RFC y sesión y subida de
  // ZIP, que renderPagosUpload ya dibuja justo debajo del toolbar):
  // no hay ningún selector entre el usuario y Pagos. Los selectores
  // de cliente y periodo del toolbar se quedan: son los mismos del
  // flujo Pagos (comparten clientId) y no son un selector de
  // plantillas.
  // El aviso de Libro NO desaparece con el grupo: su trabajo (decir
  // a dónde fue el libro diario) sigue siendo útil justo en el corte,
  // así que queda visible en el toolbar, como último elemento, en la
  // misma área donde estaba el selector. Sigue sin ser un botón: no
  // lleva data-th-tpl, así que ningún clic sobre él puede aplicar una
  // plantilla ni crear una tabla.
  const avisoLibro = `<p class="th-aviso-libro" role="note">${escapeHtml(AVISO_LIBRO_DERIVADO)}</p>`;
  // Fase 6, Paso 6 — Aviso de borrador retirado: si el Creador abrió
  // con un borrador guardado de una plantilla retirada que todavía
  // tiene columnas, se avisa aquí, junto al aviso de Libro, para que
  // el usuario lo vea antes de que la tabla deje de verse. La regla
  // es la del borrador, no la de la vista: plantilla conocida y ya no
  // ofrecida (la lista está vacía, así que lo son las cinco), con
  // columnas, y sin sesión de Pagos activa (un borrador de Pagos no
  // es una tabla retirada, tenga o no columnas). Sin columnas no hay
  // nada que perder: el Creador vacío y "vacia" sin columnas no
  // muestran nada. El texto depende de si la hoja tiene filas
  // (filteredRows es lo mismo que exporta el botón: si está vacío,
  // la exportación no hace nada, así que el aviso no puede prometer
  // exportar sin más). Sin botón de descartar, a propósito: el aviso
  // se deriva del estado en cada repintado, así que sigue visible
  // mientras el borrador retirado esté cargado y vuelve a aparecer
  // al reabrir con el mismo borrador; descartarlo sería recrear la
  // pérdida en silencio. Desaparece solo cuando el borrador deja de
  // estar cargado (Restablecer, cambio de cliente).
  const templateRetirado = Object.prototype.hasOwnProperty.call(TEMPLATES, tablasHibridoState.template)
    && !TEMPLATES_OFRECIDAS.includes(tablasHibridoState.template);
  const textoAvisoBorrador = templateRetirado
    && tablasHibridoState.columns.length > 0
    && !tablasHibridoState.pagosSesion
    ? avisoBorradorRetirado(tablasHibridoState.template, derived.filteredRows.length > 0)
    : "";
  const avisoBorrador = textoAvisoBorrador
    ? `<p class="th-aviso-borrador" role="note">${escapeHtml(textoAvisoBorrador)}</p>`
    : "";
  return `
    <div class="th-toolbar">
      <label class="th-field">Cliente activo
        <select data-th-client>${clientOptions}</select>
      </label>
      <button type="button" class="th-btn th-btn-small" data-th-add-profile>＋ Añadir perfil</button>
      <span class="th-client-meta">${clientMeta}</span>
      <label class="th-field">Periodo
        <select data-th-period>${periodOptionsHtml}</select>
      </label>
      ${avisoLibro}
      ${avisoBorrador}
    </div>`;
}

function renderSheet(derived) {
  const { activeRows } = derived;
  const cols = sheetCols(activeRows);
  const sel = tablasHibridoState.sel;
  const ctx = {};
  const headerCells = cols.map((key, index) =>
    `<th data-th-col="${index}">${escapeHtml(FIELDS[key].label)}</th>`).join("");
  const bodyRows = activeRows.map((row, r) => {
    const cells = cols.map((key, c) => {
      let cls = "";
      if (sel) {
        const r1 = Math.min(sel.r1, sel.r2);
        const r2 = Math.max(sel.r1, sel.r2);
        const c1 = Math.min(sel.c1, sel.c2);
        const c2 = Math.max(sel.c1, sel.c2);
        if (r >= r1 && r <= r2 && c >= c1 && c <= c2) cls = " is-selected";
        if (r === r1 || r === r2 || c === c1 || c === c2) {
          if (r >= r1 && r <= r2 && c >= c1 && c <= c2) cls += " is-edge";
        }
      }
      const value = cellValue(key, row, ctx, derived.clientCtx, derived.periodLabel);
      return `<td class="${cls.trim()}" data-r="${r}" data-c="${c}">${escapeHtml(fmtCell(value))}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const empty = activeRows.length === 0
    ? `<p class="th-empty">Sin datos de esta fuente: la tabla queda editable y vacía.</p>`
    : "";
  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Hoja de origen</h2><span class="th-badge">clic o arrastra para seleccionar</span></div>
      ${empty}
      <div class="th-grid-scroll" data-th-sheet-scroll>
        <table class="th-sheet" data-th-sheet>
          <thead><tr>${headerCells}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
      <div class="th-selbar" data-th-selbar>${renderSelbar(derived)}</div>
    </div>`;
}

function renderSelbar(derived) {
  const sel = tablasHibridoState.sel;
  if (!sel) return `<span class="th-selbar-empty">Sin selección</span>`;
  const cols = sheetCols(derived.activeRows);
  const r1 = Math.min(sel.r1, sel.r2);
  const r2 = Math.max(sel.r1, sel.r2);
  const c1 = Math.min(sel.c1, sel.c2);
  const c2 = Math.max(sel.c1, sel.c2);
  const range = `${columnLetter(c1)}${r1 + 1}:${columnLetter(c2)}${r2 + 1}`;
  const kinds = new Set();
  const ctx = {};
  for (let r = r1; r <= r2; r += 1) {
    for (let c = c1; c <= c2; c += 1) {
      const key = cols[c];
      if (!key) continue;
      kinds.add(detectKind(cellValue(key, derived.activeRows[r], ctx, derived.clientCtx, derived.periodLabel)));
    }
  }
  const chips = [...kinds].map((kind) => `<span class="th-chip">${KIND_LABELS[kind]}</span>`).join("");
  return `
    <span class="th-range">${range} · ${c2 - c1 + 1} col × ${r2 - r1 + 1} filas</span>
    ${chips}
    <span class="th-selbar-actions">
      <button type="button" class="th-btn th-btn-small" data-th-sel-to-cols>Convertir selección en columnas</button>
      <button type="button" class="th-btn th-btn-small th-btn-ghost" data-th-sel-clear>Limpiar</button>
    </span>`;
}

function renderNoraPanel(derived) {
  // Reparación G — El panel pintaba solo el formulario (y la caja de
  // propuesta): los mensajes del asistente nunca se dibujaban, así que
  // una respuesta generada — por el repliegue local o por el remoto —
  // era invisible en el Creador. Se dibuja la conversación (pregunta
  // del usuario y respuesta de Nora, con su estado de streaming y su
  // error) encima del formulario; el último mensaje en streaming lleva
  // data-hibrido-assistant-stream para que onTokenHibrido lo actualice
  // en vivo sin repintar todo el panel.
  const assistant = tablasHibridoState.assistant || { messages: [], error: "" };
  const messages = Array.isArray(assistant.messages) ? assistant.messages : [];
  const messagesHtml = messages.map((message, index) => {
    const isAssistant = message?.role === "assistant";
    const text = String(message?.text ?? "");
    if (!text && !message?.streaming) return "";
    const streaming = isAssistant && message?.streaming && index === messages.length - 1;
    const streamAttr = streaming ? " data-hibrido-assistant-stream" : "";
    return `<div class="th-nora-message${isAssistant ? " th-nora-message-assistant" : " th-nora-message-user"}"><p><strong>${isAssistant ? "Nora" : "Tú"}</strong></p><p${streamAttr}>${escapeHtml(text)}${streaming ? "…" : ""}</p></div>`;
  }).join("");
  const errorHtml = assistant.error
    ? `<p class="th-nora-error">${escapeHtml(assistant.error)}</p>`
    : "";
  const proposal = tablasHibridoState.pendingProposal;
  let proposalHtml = "";
  if (proposal) {
    if (proposal.valid) {
      const colsLabel = proposal.cols.map((key) => FIELDS[key].label).join(", ");
      const whyItems = (proposal.why || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
      proposalHtml = `
        <div class="th-proposal">
          <p><strong>Propuesta de Nora</strong></p>
          <p>Plantilla: ${escapeHtml(TPL_NAMES[proposal.tpl] || proposal.tpl)} · ${proposal.cols.length} columnas: ${escapeHtml(colsLabel)}</p>
          ${whyItems ? `<ul>${whyItems}</ul>` : ""}
          <div class="th-proposal-actions">
            <button type="button" class="th-btn" data-th-nora-apply>Aplicar propuesta</button>
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-dismiss>Descartar</button>
          </div>
        </div>`;
    } else {
      // Fase 6, Paso 5 — Con la lista ofrecida vacía, toda propuesta
      // inválida lo es por el retiro, así que el mensaje genérico de
      // antes ("no coincide con los campos…; ajusta tu mensaje o
      // selecciona columnas en la hoja") se sustituye por el aviso de
      // retirada: ajustar el mensaje ya no puede ayudar y la hoja ya
      // no es un camino de creación. La rama válida de arriba queda
      // inalcanzable (el gate rechaza cualquier tpl) y se conserva
      // como respaldo; su borrado es el Paso 9.
      proposalHtml = `
        <div class="th-proposal">
          <p>${escapeHtml(AVISO_PLANTILLAS_RETIRADAS)}</p>
          <div class="th-proposal-actions">
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-dismiss>Descartar</button>
          </div>
        </div>`;
    }
  }
  // Fase 6, Paso 5 — Los ejemplos ya no se dibujan: los cuatro
  // ("Pagos de noviembre", "IVA", "Pólizas del mes", "Conciliar banco
  // contra CFDI") proponían plantillas retiradas a través de propose()
  // y desembocaban en propuesta inválida. Son sugerencias de Nora, no
  // creación, pero mantenían vivas plantillas sin mantenimiento, así
  // que se ocultan en vez de reorientarse: no hay ejemplo que
  // reorientar al flujo Pagos sin inventar una acción nueva. Los datos
  // EXAMPLES y EXAMPLE_REQUIRES se conservan congelados en table.js
  // (no se borra nada en este paso); su borrado es el Paso 9. El
  // manejador de clic [data-th-example] queda sin botones que lo
  // disparen y también se conserva.
  // G1 — Selector de modo Híbrido/IA, tarjeta de contexto de la
  // selección de la rejilla y sugerencia de cambio a IA.
  const modoNora = tablasHibridoState.pagosModoNora === "ia" ? "ia" : "hibrido";
  const etiquetaIa = etiquetaModeloIa(derived?.tutorIa);
  const estadoIa = derived?.tutorIa?.estado || "";
  const notaIaNoAprobado = estadoIa && estadoIa !== "approved"
    ? " El modelo remoto no está aprobado: si la ruta remota falla, Nora responde con el tutor local."
    : "";
  const modoHtml = `
      <div class="th-nora-modo" role="group" aria-label="Modo de Nora">
        <button type="button" class="th-nora-modo-boton${modoNora === "hibrido" ? " is-activo" : ""}" data-th-nora-modo="hibrido" aria-pressed="${modoNora === "hibrido"}">Híbrido</button>
        <button type="button" class="th-nora-modo-boton${modoNora === "ia" ? " is-activo" : ""}" data-th-nora-modo="ia" aria-pressed="${modoNora === "ia"}">IA${etiquetaIa ? ` · ${escapeHtml(etiquetaIa)}` : ""}</button>
      </div>
      <p class="th-nora-modo-nota">${modoNora === "hibrido"
    ? "Híbrido: solo funciones deterministas (motor parametrizado, V1–V8, catálogo, libro derivado) y el tutor local, sin llamar a la ruta remota."
    : `IA: ${etiquetaIa ? escapeHtml(etiquetaIa) : "el modelo remoto configurado"}; si falla, el repliegue local responde como siempre.${notaIaNoAprobado}`}</p>`;
  const tarjetaSeleccionHtml = renderTarjetaContextoSeleccionRejilla();
  const sugerencia = tablasHibridoState.pagosSugerenciaIa;
  const sugerenciaHtml = sugerencia ? `
      <div class="th-nora-sugerencia" data-th-nora-sugerencia role="status">
        <p>Esto necesita el modelo de IA — ¿Cambiar a modo IA?</p>
        <button type="button" class="th-btn th-btn-small" data-th-nora-cambiar-ia>Cambiar a modo IA y reenviar</button>
      </div>` : "";
  // G3 — Acciones rápidas deterministas y propuesta estructurada
  // (ver `renderAccionesRapidasNora` y `renderPropuestaRejillaNora`).
  // Van en el panel, junto a la tarjeta de selección: no son una
  // pestaña ni un modo aparte. La propuesta vive en su propio estado
  // (`propuestaRejilla`); el bloque `pendingProposal` de abajo es la
  // ruta de plantillas retiradas y se conserva intacto (Paso 9).
  const accionesHtml = renderAccionesRapidasNora();
  const propuestaRejillaHtml = renderPropuestaRejillaNora();
  // N1 — Adjuntar archivo a Nora (ZIP, XLSX, PDF, CSV). Sin sesión
  // activa no hay subida: el botón va deshabilitado con su motivo.
  const archivoNoraHtml = renderArchivoNora();

  const creadoresHtml = renderCreadoresNora();
  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Pídesela a Nora</h2></div>
      ${modoHtml}
      ${tarjetaSeleccionHtml}
      ${sugerenciaHtml}
      ${accionesHtml}
      ${propuestaRejillaHtml}
      ${creadoresHtml}
      ${messagesHtml ? `<div class="th-nora-messages" data-th-nora-messages>${messagesHtml}</div>` : ""}
      ${errorHtml}
      ${archivoNoraHtml}
      <form class="th-nora-form" data-th-nora-form>
        <input type="text" data-th-nora-input placeholder="Ej.: ¿qué pagos tienen saldo en esta sesión?" value="${escapeHtml(tablasHibridoState.noraText)}" autocomplete="off">
        <button type="submit" class="th-btn" data-th-nora-go>Preguntar a Nora</button>
      </form>
      ${proposalHtml}
    </div>`;
}

// N1 — Sección de adjuntar archivo en el panel de Nora. N2 añade
// XLSX/CSV: la subida lee la primera hoja con el lector de
// conciliación y propone sus filas como borrador en la rejilla
// (propuesta "edicion" de G3); N3 añade PDF: el `accept` lo admite
// y su rama en `procesarArchivoNora` extrae su texto para
// preguntar sobre él, sin proponer ediciones. Sin sesión activa el
// control va deshabilitado; mientras se procesa, también. El resumen
// muestra el contenido (conteos), nunca el nombre del archivo: el
// nombre no se comparte con Nora.
function renderArchivoNora() {
  const sesionActiva = Boolean(tablasHibridoState.pagosSesion);
  const procesando = tablasHibridoState.pagosCarga?.estado === "procesando";
  const deshabilitado = !sesionActiva || procesando;
  const motivo = !sesionActiva
    ? "Elige una sesión para adjuntar un archivo."
    : procesando
      ? "Procesando la carga…"
      : "";
  const archivo = tablasHibridoState.pagosArchivoNora;
  const resumenHtml = archivo
    ? `<p class="th-nora-archivo-resumen">${escapeHtml(resumenArchivoNora(archivo))}</p>
      <button type="button" class="th-btn th-btn-small th-btn-ghost" data-th-nora-archivo-quitar>Quitar archivo</button>`
    : "";
  const errorHtml = tablasHibridoState.pagosArchivoError
    ? `<p class="th-nora-archivo-error" role="status">${escapeHtml(tablasHibridoState.pagosArchivoError)}</p>`
    : "";
  return `
      <section class="th-nora-archivo" aria-label="Adjuntar archivo a Nora">
        <div class="th-nora-archivo-head"><b>Adjuntar archivo</b><span>ZIP · Excel · PDF · CSV</span></div>
        <label class="th-nora-archivo-select" for="th-nora-archivo-input">${archivo ? "Cambiar archivo" : "Elegir archivo"}<input id="th-nora-archivo-input" type="file" data-th-nora-archivo accept=".zip,.xlsx,.csv,.pdf,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf" ${deshabilitado ? "disabled" : ""} hidden></label>
        ${motivo ? `<p class="th-nora-archivo-motivo">${escapeHtml(motivo)}</p>` : ""}
        ${resumenHtml}
        ${errorHtml}
        <p class="th-nora-archivo-nota">El archivo se procesa en tu navegador. Nora solo recibe su contenido (sin su nombre) y solo de esta sesión.</p>
      </section>`;
}

// G1 — Tarjeta de contexto de la selección de la rejilla en el panel
// de Nora (como en el prototipo: rango + nº de celdas + nota de
// privacidad). Solo en Detalle y con la rejilla montada: en las demás
// pestañas no hay selección que mostrar. La marca "enviada" aparece
// cuando la selección viva es la que se envió con "Enviar a Nora".
// G2 — La tarjeta refleja la selección de la rejilla de la PESTAÑA
// ACTIVA (Detalle o Registro): en Registro el panel sigue en su sitio
// (columna derecha, debajo del panel de Pagos) y solo cambia lo que
// alimenta la tarjeta. La hoja se nombra para no confundir dos
// selecciones con la misma dirección A1.
function renderTarjetaContextoSeleccionRejilla() {
  // F2 — Sin la ventana flotante abierta no hay rejilla visible y la
  // selección guardada es de una sesión anterior: la tarjeta no
  // muestra un rango que ya no está en pantalla.
  if (!tablasHibridoState.pagosRejillaFlotante?.abierto) return "";
  const pestana = tablasHibridoState.pagosPestana;
  const rejilla = pestana === "registro"
    ? tablasHibridoState.pagosRejillaRegistro
    : pestana === "detalle"
      ? tablasHibridoState.pagosRejilla
      : null;
  if (!rejilla) return "";
  const hoja = pestana === "registro" ? "Registro" : "Detalle";
  const rango = etiquetaRango(rejilla.seleccion);
  const celdas = celdasEnRango(rejilla.seleccion);
  const enviada = tablasHibridoState.pagosSelNoraEnviada;
  const esEnviada = enviada && enviada.hoja === hoja && enviada.rango === rango && enviada.celdas === celdas;
  return `
      <div class="th-nora-sel" data-th-nora-sel>
        <p class="th-nora-sel-titulo">Selección actual · ${escapeHtml(hoja)}${esEnviada ? " · enviada a Nora" : ""}</p>
        <p class="th-nora-sel-valor">${escapeHtml(rango)} · ${celdas} celda${celdas === 1 ? "" : "s"}</p>
        <p class="th-nora-sel-nota">Al enviar, Nora recibe solo el texto de ${celdas === 1 ? "esta celda" : `estas ${celdas} celdas`}, nada más de la sesión.</p>
      </div>`;
}

// G3 — Acciones rápidas de Nora en el panel: las 4 del prototipo
// que el código real permite, deterministas en ambos modos. "Revisar
// toda la hoja" actúa siempre sobre toda la hoja; las otras tres
// actúan sobre el ámbito (la selección vigente si cubre más de una
// celda, o toda la hoja) y su etiqueta dice sobre cuál actúan.
// "Normalizar fechas" y "Completar forma de pago" NO se ofrecen:
// las fechas y las claves SAT nunca se editan, y el prototipo
// inventaba la forma 03 por defecto (la nota lo dice). Sin carga
// lista no hay nada que analizar: los botones van deshabilitados.
function renderAccionesRapidasNora() {
  const cargaLista = tablasHibridoState.pagosCarga?.estado === "lista" && Boolean(tablasHibridoState.pagosCarga?.modelo);
  const ambito = ambitoRejillaActivaPagos();
  const etiquetaAmbito = ambito
    ? (ambito.tipo === "toda" ? "toda la hoja" : `${ambito.etiqueta} · ${ambito.hoja}`)
    : "toda la hoja";
  const botones = ACCIONES_RAPIDAS_NORA.map((accion) => {
    const etiqueta = accion.id === "revisar"
      ? accion.titulo
      : `${accion.titulo} · ${etiquetaAmbito}`;
    return `<button type="button" class="th-nora-accion" data-th-nora-accion="${accion.id}"${cargaLista ? "" : " disabled"} title="${escapeHtml(etiqueta)}" aria-label="${escapeHtml(etiqueta)}">${escapeHtml(accion.titulo)}</button>`;
  }).join("");
  return `
      <div class="th-nora-acciones" role="group" aria-label="Acciones rápidas de Nora">
        ${botones}
        <p class="th-nora-acciones-ambito">Ámbito: ${escapeHtml(etiquetaAmbito)}${ambito?.tipo === "seleccion" ? " (la selección vigente)" : ""}.</p>
        <p class="th-nora-acciones-nota">Deterministas en ambos modos. Fechas y claves SAT nunca se editan: «Normalizar fechas» y «Completar forma de pago» no se ofrecen.</p>
      </div>`;
}

// C1 — Creadores implementados hasta ahora (la C1 trae catálogo y
// tabla dinámica; la C2 añade mayor y naturaleza; la C3,
// depreciación; la C5, retenciones). Solo se ofrecen los
// implementados: como en la G3, no se ofrece lo que no se puede
// hacer.
const CREADORES_CREACION_IMPLEMENTADOS = Object.freeze(["catalogo", "dinamica", "mayor", "naturaleza", "depreciacion", "retenciones"]);

// C1 — Funciones de creación de Nora en el panel: se crean solo
// cuando el usuario lo pide (botón o mensaje). Cada botón deja su
// propuesta con vista previa en el panel; los que necesitan carga
// van deshabilitados sin ella. Los datos salen de las herramientas
// de ContaIA; las tablas oficiales solo aportan los parámetros.
function renderCreadoresNora() {
  const cargaLista = tablasHibridoState.pagosCarga?.estado === "lista" && Boolean(tablasHibridoState.pagosCarga?.modelo);
  const botones = CREADORES_NORA.filter((creador) => CREADORES_CREACION_IMPLEMENTADOS.includes(creador.id)).map((creador) => {
    const deshabilitado = creador.requiereCarga && !cargaLista;
    return `<button type="button" class="th-nora-accion" data-th-nora-crear="${creador.id}"${deshabilitado ? " disabled" : ""} title="${escapeHtml(creador.descripcion)}" aria-label="${escapeHtml(creador.titulo)}">${escapeHtml(creador.titulo)}</button>`;
  }).join("");
  const pendienteId = tablasHibridoState.pagosCreacionPendiente;
  const pendienteHtml = pendienteId
    ? `<p class="th-nora-creacion-pendiente" role="status">Creando ${escapeHtml(creadorNoraPorId(pendienteId)?.titulo ?? "el artefacto")}…</p>`
    : "";
  return `
      <div class="th-nora-crear" role="group" aria-label="Crear con Nora">
        <p class="th-nora-crear-titulo">Crear con Nora</p>
        ${botones}
        ${pendienteHtml}
        <p class="th-nora-acciones-nota">Se crean solo cuando tú lo pides: revisas la vista previa y aplicas o descartas. Los datos salen de las herramientas de ContaIA; las tablas oficiales solo aportan los parámetros.</p>
      </div>`;
}

// G3 — Botón de referencia clicable: salta a la celda de la rejilla
// (su hoja, su fila y su columna viajan en los data-attributes; el
// salto lo resuelve `saltarAReferenciaNora`). Sin celda que saltar
// (sin columna), la cita se muestra como texto, sin botón.
function botonRefNora(ref, etiqueta) {
  if (!ref || ref.hoja == null || ref.columna == null || ref.id == null) {
    return `<span class="th-nora-ref-texto">${escapeHtml(etiqueta || "sin referencia")}</span>`;
  }
  return `<button type="button" class="th-nora-ref" data-th-nora-ref data-th-ref-hoja="${escapeHtml(ref.hoja)}" data-th-ref-tabla="${escapeHtml(ref.tabla ?? "")}" data-th-ref-id="${escapeHtml(String(ref.id))}" data-th-ref-col="${escapeHtml(String(ref.columna))}" title="Saltar a ${escapeHtml(ref.hoja)} ${escapeHtml(etiqueta || "")}">${escapeHtml(etiqueta || "ver")}</button>`;
}

// G3 — Bloque de la propuesta estructurada de Nora en el panel: su
// vista previa en mini-rejilla (antes → después por celda afectada,
// o la lista con su referencia clicable), con Aplicar / Descartar y,
// tras aplicar, "Deshacer esta propuesta". La revisión y los saldos
// son de solo lectura: solo llevan Cerrar. Es un bloque propio, con
// su propio estado (`propuestaRejilla`); la ruta `pendingProposal`
// de plantillas retiradas queda intacta debajo.
function renderPropuestaRejillaNora() {
  const propuesta = tablasHibridoState.propuestaRejilla;
  if (!propuesta) return "";
  const aplicada = propuesta.estado === "aplicada";
  const filasVista = [];
  for (const celda of (propuesta.celdas ?? [])) {
    filasVista.push(`<tr><td>${botonRefNora(celda, celda.ref || "ver")}</td><td>${escapeHtml(String(celda.anterior ?? "(vacío)"))}</td><td aria-hidden="true">→</td><td><strong>${escapeHtml(String(celda.nuevo ?? "(vacío)"))}</strong></td></tr>`);
  }
  for (const pin of (propuesta.pins ?? [])) {
    filasVista.push(`<tr><td>${botonRefNora(pin, pin.ref || "ver")}</td><td>${escapeHtml(dineroPropuesta(pin.insolutoXml))} (XML)</td><td aria-hidden="true">→</td><td><strong>${escapeHtml(dineroPropuesta(pin.insolutoFormula))}</strong> (anterior − pagado)</td></tr>`);
  }
  for (const marca of (propuesta.marcasAgregar ?? [])) {
    filasVista.push(`<tr><td>${botonRefNora(marca, marca.ref || "ver")}</td><td colspan="3">${escapeHtml(marca.motivo || "Marcar fila")}</td></tr>`);
  }
  for (const hallazgo of (propuesta.hallazgos ?? [])) {
    const ref = hallazgo.ref || hallazgo.cita || "ver";
    filasVista.push(`<tr><td>${botonRefNora(hallazgo, ref)}</td><td colspan="3"><strong>${escapeHtml(hallazgo.regla ?? "")}</strong> — ${escapeHtml(hallazgo.mensaje ?? "")}</td></tr>`);
  }
  for (const fila of (propuesta.filas ?? [])) {
    filasVista.push(`<tr><td>${botonRefNora(fila, fila.ref || "ver")}</td><td colspan="2">${escapeHtml(fila.folio ?? "sin folio")} · parcialidad ${escapeHtml(String(fila.parcialidad ?? "—"))}</td><td><strong>${escapeHtml(dineroPropuesta(fila.insoluto))}</strong></td></tr>`);
  }
  // C1 — Vista previa del artefacto: su tabla (primeras 8 filas) con
  // su fuente y vigencia. Es un bloque propio, no una fila de la
  // vista de celdas: el artefacto no edita celdas.
  const artefacto = propuesta.tipo === "artefacto" ? propuesta.artefacto : null;
  let artefactoHtml = "";
  if (artefacto) {
    const columnas = artefacto.columnas ?? [];
    const vistaFilas = (artefacto.filas ?? []).slice(0, 8);
    const headArtefacto = `<tr>${columnas.map((columna) => `<th>${escapeHtml(columna.etiqueta)}</th>`).join("")}</tr>`;
    const bodyArtefacto = vistaFilas.map((fila) => `<tr>${columnas.map((columna, indice) => {
      const celda = fila[indice];
      const texto = columna.tipo === "dinero" && typeof celda === "number" && Number.isFinite(celda) ? dineroPropuesta(celda) : String(celda ?? "");
      return `<td>${escapeHtml(texto)}</td>`;
    }).join("")}</tr>`).join("");
    const resto = (artefacto.filas ?? []).length - vistaFilas.length;
    const metaArtefacto = [
      artefacto.origen ? `Origen: ${artefacto.origen}` : "",
      artefacto.fuente ? `Fuente: ${artefacto.fuente}` : "",
      artefacto.vigencia ? `Vigencia: ${artefacto.vigencia}` : "",
    ].filter(Boolean).join(" · ");
    artefactoHtml = `<table class="th-propuesta-vista" aria-label="Vista previa del artefacto"><thead>${headArtefacto}</thead><tbody>${bodyArtefacto}</tbody></table>${resto > 0 ? `<p>…y ${resto} fila${resto === 1 ? "" : "s"} más.</p>` : ""}${metaArtefacto ? `<p class="th-artefacto-meta">${escapeHtml(metaArtefacto)}</p>` : ""}`;
  }
  const vistaHtml = filasVista.length
    ? `<table class="th-propuesta-vista" aria-label="Vista previa de la propuesta"><tbody>${filasVista.join("")}</tbody></table>`
    : "";
  const ambitoHtml = propuesta.ambito
    ? `<p class="th-nora-propuesta-ambito">Ámbito: ${escapeHtml(propuesta.ambito.etiqueta)} · ${escapeHtml(propuesta.ambito.hoja)}.</p>`
    : "";
  let accionesHtml = "";
  if (aplicada) {
    const estadoTexto = propuesta.tipo === "artefacto"
      ? `Aplicada: guardada en Creados («${propuesta.titulo}»).`
      : `Aplicada en la pila compartida de deshacer («${propuesta.etiquetaPila || propuesta.titulo}»).`;
    accionesHtml = `
          <p class="th-nora-propuesta-estado" role="status">${escapeHtml(estadoTexto)}</p>
          <div class="th-proposal-actions">
            <button type="button" class="th-btn" data-th-nora-propuesta-deshacer>Deshacer esta propuesta</button>
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-propuesta-descartar>Cerrar</button>
          </div>`;
  } else if (propuesta.accionable) {
    accionesHtml = `
          <div class="th-proposal-actions">
            <button type="button" class="th-btn" data-th-nora-propuesta-aplicar>Aplicar propuesta</button>
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-propuesta-descartar>Descartar</button>
          </div>`;
  } else {
    accionesHtml = `
          <div class="th-proposal-actions">
            <button type="button" class="th-btn th-btn-ghost" data-th-nora-propuesta-descartar>Cerrar</button>
          </div>`;
  }
  return `
      <div class="th-nora-propuesta${aplicada ? " is-aplicada" : ""}" data-th-nora-propuesta role="status">
        <p><strong>Propuesta de Nora · ${escapeHtml(propuesta.titulo)}</strong></p>
        <p>${escapeHtml(propuesta.descripcion || "")}</p>
        ${ambitoHtml}
        ${vistaHtml}
        ${artefactoHtml}
        ${accionesHtml}
      </div>`;
}

function renderLivePanel(derived) {
  const { filteredRows, clientCtx, periodLabel } = derived;
  const cols = tablasHibridoState.columns;
  const ctx = {};
  const totals = computeTotals(filteredRows, cols, clientCtx, periodLabel);
  const validations = computeValidations(filteredRows, cols, clientCtx);
  const title = resolveTitle(derived.template, clientCtx, periodLabel);
  const meta = `${clientCtx.name || "Cliente"} · RFC ${clientCtx.rfc || "sin RFC"} · ${TPL_NAMES[derived.template] || derived.template} · ${filteredRows.length} fila(s) · ${periodLabel}`;

  const colsBar = cols.length
    ? cols.map((key) =>
      `<span class="th-col-chip">${escapeHtml(FIELDS[key].label)}<button type="button" data-th-del-col="${escapeHtml(key)}" aria-label="Quitar columna ${escapeHtml(FIELDS[key].label)}">×</button></span>`).join("")
    : `<span class="th-col-empty">Sin columnas: convierte una selección de la hoja o aplica la propuesta de Nora.</span>`;

  const headCells = cols.map((key) => `<th>${escapeHtml(FIELDS[key].label)}</th>`).join("");
  const bodyRows = filteredRows.map((row) => {
    const cells = cols.map((key) => {
      const value = cellValue(key, row, ctx, clientCtx, periodLabel);
      return `<td>${escapeHtml(fmtCell(value))}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const totalsRow = cols.map((key, index) => {
    if (index === 0) return `<td>TOTALES</td>`;
    return FIELDS[key]?.sum ? `<td>${escapeHtml(fmtCell(totals[key]))}</td>` : `<td></td>`;
  }).join("");

  const validationsHtml = validations.map((item) => {
    const mark = item.na ? "—" : (item.ok ? "✓" : "✕");
    const cls = item.na ? " is-na" : (item.ok ? " is-ok" : " is-bad");
    return `<li class="th-validation${cls}"><span>${mark}</span><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div></li>`;
  }).join("");

  const passed = validations.filter((item) => !item.na && item.ok).length;
  const applicable = validations.filter((item) => !item.na).length;
  const steps = [
    { label: "Cliente y RFC", state: clientCtx.rfc ? "done" : "partial" },
    { label: "Plantilla o propuesta", state: (derived.template || tablasHibridoState.noraUsed) ? "done" : "todo" },
    { label: `Columnas (${cols.length})`, state: cols.length ? "done" : "todo" },
    { label: `Filas (${filteredRows.length})`, state: filteredRows.length ? "done" : "todo" },
    { label: `Validaciones ${passed}/${applicable}`, state: applicable === 0 ? "partial" : (passed === applicable ? "done" : "todo") },
    { label: "Lista para exportar", state: (cols.length && filteredRows.length) ? "done" : "todo" },
  ];
  const score = steps.reduce((acc, step) => acc + (step.state === "done" ? 1 : step.state === "partial" ? 0.5 : 0), 0);
  const pct = Math.round((score / steps.length) * 100);
  const stepsHtml = steps.map((step) =>
    `<li class="th-step is-${step.state}">${escapeHtml(step.label)}</li>`).join("");
  const liveLabel = pct === 100 ? "tabla completa" : "actualizándose";

  const totalsBits = [];
  for (const key of ["subtotal", "iva", "total", "debe", "haber"]) {
    if (cols.includes(key)) totalsBits.push(`${FIELDS[key].label}: ${money(totals[key] || 0)}`);
  }
  if (cols.includes("debe") || cols.includes("haber")) {
    totalsBits.push(`Descuadre Debe−Haber: ${money(totals._descuadre || 0)}`);
  }
  if (cols.includes("diferencia")) {
    totalsBits.push(`Diferencia total: ${money(totals.diferencia || 0)}`);
  }

  const showExport = cols.length > 0 && filteredRows.length > 0;
  const exportHtml = showExport
    ? `<div class="th-export">
        <button type="button" class="th-btn th-btn-coral" data-th-export-xlsx${tablasHibridoState.exportBusy ? " disabled" : ""}>Exportar a Excel (.xlsx)</button>
        <button type="button" class="th-btn th-btn-ghost" data-th-export-csv${tablasHibridoState.exportBusy ? " disabled" : ""}>Descargar CSV</button>
      </div>
      <p class="th-note">El .xlsx lleva fórmulas vivas de totales (SUMA), no valores pegados.</p>`
    : "";

  return `
    <div class="th-panel">
      <div class="th-panel-head"><h2>Armado en vivo</h2><span class="th-live"><i></i> ${liveLabel}</span></div>
      <div class="th-progress"><div class="th-progress-bar" style="width:${pct}%"></div></div>
      <ol class="th-steps">${stepsHtml}</ol>
      <div class="th-cols" data-th-cols>${colsBar}</div>
      <div class="th-preview-title">${escapeHtml(title)}</div>
      <div class="th-preview-meta">${escapeHtml(meta)}</div>
      <div class="th-preview-scroll">
        <table class="th-preview">
          <thead><tr>${headCells}</tr></thead>
          <tbody>${bodyRows}</tbody>
          <tfoot><tr>${totalsRow}</tr></tfoot>
        </table>
      </div>
      ${totalsBits.length ? `<div class="th-totals">${totalsBits.map((bit) => `<span>${escapeHtml(bit)}</span>`).join("")}</div>` : ""}
      <ul class="th-validations">${validationsHtml}</ul>
      ${exportHtml}
    </div>`;
}

// Fase 2, Paso 1 — Botón único de subida con sus tres estados.
//
// El área de Pagos muestra un solo botón, "Subir ZIP de Pagos":
//   sin sesión activa → deshabilitado, con el motivo "Elige o crea una
//     sesión primero" (cargar sin sesión dejaría datos "en el aire",
//     sin clasificación a la que pertenezcan);
//   con sesión y sin carga en curso → habilitado;
//   procesando → deshabilitado, con progreso por archivo.
// La sesión la crea el selector del Paso 5; hasta entonces el botón
// nace deshabilitado con el motivo. Función pura: sin DOM ni estado.
export function estadoBotonSubidaPagos({ sesionActiva = null, procesando = false, procesados = 0, total = 0 } = {}) {
  if (procesando) {
    return {
      habilitado: false,
      motivo: total > 0 ? `Procesando archivo ${procesados} de ${total}…` : "Procesando…",
      etiqueta: "Procesando…",
    };
  }
  if (!sesionActiva) {
    return {
      habilitado: false,
      motivo: "Elige o crea una sesión primero",
      etiqueta: "Subir ZIP de Pagos",
    };
  }
  return { habilitado: true, motivo: "", etiqueta: "Subir ZIP de Pagos" };
}

// Fase 2, Paso 1 — La subida entrega el archivo a zip.js y el
// resultado al motor, en cliente por ahora (la ingesta en servidor es
// la Fase 3 y la subida cambiará de destino sin cambiar de interfaz).
// Extrae los XML, los parsea uno por uno (progreso por archivo, con
// cesión entre archivos para que la vista repinte) y construye el
// modelo. Los errores por entrada del ZIP y del parseo se juntan en
// una sola lista, en el orden del ZIP: son el reporte de lo que entró
// y lo que no, que el panel del Paso 2 mostrará. Un ZIP corrupto es
// el único fallo total y se propaga como PagosZipError.
export async function procesarZipPagos(input, { onProgress } = {}) {
  const { files, errors: erroresZip } = await extractXmlEntries(input);
  const total = files.length;
  const resultados = [];
  const erroresParseo = [];
  for (let i = 0; i < files.length; i += 1) {
    const lote = parsePagosLote([files[i]]);
    resultados.push(...lote.resultados);
    erroresParseo.push(...lote.errores);
    onProgress?.({ procesados: i + 1, total });
    await Promise.resolve();
  }
  const modelo = buildPagosModel({ resultados, errores: [...erroresZip, ...erroresParseo] });
  return { modelo, resultados, errores: modelo.errores, total };
}

// Fase 2, Paso 1 — Orquesta la carga desde el botón: guarda el
// progreso en el estado para que el render lo muestre, y al terminar
// deja el modelo en `pagosCarga.modelo` para las vistas de los pasos
// siguientes. Sin sesión activa o con una carga en curso, no hace
// nada y devuelve null (el botón ya está deshabilitado en esos casos;
// esto es la guarda, no la interfaz). Un fallo total del ZIP deja el
// estado en "error" con el mensaje, sin tocar el modelo anterior.
export async function cargarZipPagos(file, { onUpdate } = {}) {
  if (!tablasHibridoState.pagosSesion) return null;
  if (tablasHibridoState.pagosCarga.estado === "procesando") return null;
  if (!file) return null;
  // Fase 2, Paso 4 — La carga pertenece a la sesión que la inició:
  // si el RFC cambia en mitad de la carga, la sesión se limpia y la
  // carga ya no tiene a dónde volver: su progreso y su resultado se
  // descartan, para que nunca aparezcan filas del RFC anterior bajo
  // el RFC nuevo.
  const sesionDeLaCarga = tablasHibridoState.pagosSesion;
  tablasHibridoState.pagosCarga = { estado: "procesando", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  // Fase 2, Paso 10 — La carga nueva reemplaza el modelo: el salto
  // de Registro a Detalle apuntaba a los ids del modelo anterior,
  // así que se limpia antes de procesar (también si la carga falla:
  // el modelo anterior ya no está).
  tablasHibridoState.pagosOperacionDetalle = null;
  // Fase 2, Paso 11 — La carga nueva también invalida el
  // Restablecer pendiente y la copia recuperable: la confirmación
  // era sobre la carga anterior y la copia es de otro modelo, así
  // que recuperar después reemplazaría la carga nueva por la vieja.
  tablasHibridoState.pagosRestablecerPendiente = false;
  tablasHibridoState.pagosRestablecerCopia = null;
  // Fase 4, Paso 11 — La carga nueva reemplaza el modelo: la
  // ventana de Excel apuntaba a los ids del modelo anterior, así
  // que se cierra antes de procesar.
  tablasHibridoState.pagosExcelModal = null;
  // F2 — La ventana flotante con la tabla apuntaba a los ids del
  // modelo anterior: se cierra con la carga, como la de Excel.
  tablasHibridoState.pagosRejillaFlotante = null;
  // G1 — La carga nueva también vacía el overlay de la rejilla: las
  // ediciones apuntaban a los ids del modelo anterior.
  limpiarEdicionesRejillaPagos();
  // N1 — La carga nueva también invalida el archivo adjunto a Nora:
  // su resumen describía la carga anterior y el modelo anterior ya
  // no está (también si la carga falla). `procesarArchivoNora`
  // vuelve a fijarlo tras una carga suya con éxito.
  tablasHibridoState.pagosArchivoNora = null;
  tablasHibridoState.pagosArchivoError = "";
  onUpdate?.();
  try {
    const { modelo, errores, total } = await procesarZipPagos(file, {
      onProgress: ({ procesados, total: totalProgreso }) => {
        if (tablasHibridoState.pagosSesion !== sesionDeLaCarga) return;
        tablasHibridoState.pagosCarga = { ...tablasHibridoState.pagosCarga, procesados, total: totalProgreso };
        onUpdate?.();
      },
    });
    if (tablasHibridoState.pagosSesion !== sesionDeLaCarga) return null;
    tablasHibridoState.pagosCarga = { estado: "lista", procesados: total, total, modelo, errores, error: "" };
    onUpdate?.();
    return modelo;
  } catch (error) {
    if (tablasHibridoState.pagosSesion !== sesionDeLaCarga) return null;
    tablasHibridoState.pagosCarga = {
      estado: "error",
      procesados: 0,
      total: 0,
      modelo: null,
      errores: [],
      error: error instanceof Error ? error.message : "No se pudo procesar el ZIP.",
    };
    onUpdate?.();
    return null;
  }
}

// N1 — Orquesta la subida de un archivo desde el panel de Nora.
// Sin sesión activa o con una carga en curso, no hace nada y
// devuelve null (el control ya está deshabilitado en esos casos;
// esto es la guarda, no la interfaz). En N1 solo ZIP: valida el
// archivo y reutiliza `cargarZipPagos` (mismo motor y mismos topes
// que el botón «Subir ZIP de Pagos»); al terminar deja el resumen
// del ZIP en `pagosArchivoNora` y anuncia la carga en la
// conversación de Nora, para preguntar sobre ella. Un ZIP que falla
// deja el estado de carga en "error" (como el botón) y el archivo
// no se adjunta: `pagosArchivoNora` sigue en null. XLSX/CSV (N2)
// van a `procesarArchivoTablaNora` y PDF (N3) a
// `procesarArchivoPdfNora`.
export async function procesarArchivoNora(file, { onUpdate, extraerTexto } = {}) {
  if (!tablasHibridoState.pagosSesion) return null;
  if (tablasHibridoState.pagosCarga.estado === "procesando") return null;
  if (!file) return null;
  let tipo;
  try {
    ({ tipo } = validarArchivoNora(file));
  } catch (error) {
    tablasHibridoState.pagosArchivoError = error instanceof Error ? error.message : "No se pudo adjuntar el archivo.";
    onUpdate?.();
    return null;
  }
  if (tipo === "xlsx" || tipo === "csv") {
    return procesarArchivoTablaNora(file, tipo, { onUpdate });
  }
  if (tipo === "pdf") {
    return procesarArchivoPdfNora(file, { onUpdate, extraerTexto });
  }
  // Aquí tipo solo puede ser "zip": la validación solo devuelve
  // zip, xlsx, csv o pdf, y las otras tres ya volvieron arriba.
  tablasHibridoState.pagosArchivoError = "";
  const modelo = await cargarZipPagos(file, { onUpdate });
  if (!modelo) {
    // cargarZipPagos ya dejó el error en pagosCarga.error.
    onUpdate?.();
    return null;
  }
  const reporte = reporteParseoPagos({
    modelo,
    errores: tablasHibridoState.pagosCarga.errores ?? [],
    total: tablasHibridoState.pagosCarga.total ?? 0,
  });
  tablasHibridoState.pagosArchivoNora = crearArchivoNoraZip({ reporte });
  tablasHibridoState.assistant.messages.push(
    { role: "assistant", text: `Cargué el ZIP en esta sesión: ${resumenArchivoNora(tablasHibridoState.pagosArchivoNora)} Pregúntame por sus facturas, sus saldos o su resumen por forma de pago.` },
  );
  tablasHibridoState.assistant.messages = tablasHibridoState.assistant.messages.slice(-20);
  onUpdate?.();
  return tablasHibridoState.pagosArchivoNora;
}

// N2 — Tabla adjunta (XLSX/CSV): lee la primera hoja con el lector
// de conciliación (`readBankFile`: SheetJS para XLSX, CSV con
// delimitador automático) y guarda la tabla en `pagosArchivoNora`.
// Si hay carga lista, empareja sus filas con el modelo efectivo y
// deja la propuesta "edicion" (G3) en `propuestaRejilla` para
// Aplicar/Descartar con vista previa y deshacer compartido. Sin
// carga lista la tabla queda adjunta para preguntar sobre ella, sin
// propuesta. Las filas sin coincidencia, ambiguas o sin cambios se
// listan en el mensaje, nunca se aplican.
export async function procesarArchivoTablaNora(file, tipo, { onUpdate } = {}) {
  let lectura;
  try {
    lectura = await readBankFile(file);
  } catch (error) {
    tablasHibridoState.pagosArchivoError = error instanceof Error ? error.message : "No se pudo leer la tabla.";
    onUpdate?.();
    return null;
  }
  let tabla;
  try {
    tabla = crearArchivoNoraTabla({ tipo, rawRows: lectura.rawRows, hoja: lectura.sheetNames?.[0] ?? "" });
  } catch (error) {
    tablasHibridoState.pagosArchivoError = error instanceof Error ? error.message : "No se pudo leer la tabla.";
    onUpdate?.();
    return null;
  }
  tablasHibridoState.pagosArchivoNora = tabla;
  tablasHibridoState.pagosArchivoError = "";
  const carga = tablasHibridoState.pagosCarga;
  const efectivo = carga?.modelo ? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla) : null;
  const resumen = resumenArchivoNora(tabla);
  let texto = `Adjunté la tabla: ${resumen}`;
  if (carga?.estado !== "lista" || !efectivo) {
    texto += " Carga un ZIP de Pagos en esta sesión para proponer sus filas como borrador en la rejilla; mientras, pregúntame por su contenido.";
  } else {
    const { posiciones } = posicionesCitaEfectivoPagos(efectivo);
    const emparejamiento = emparejarFilasTablaNora(tabla, {
      filasDetalle: filasDetallePagos(efectivo),
      filasRegistro: filasRegistroPagos(efectivo),
      posiciones,
    });
    const celdas = emparejamiento.emparejadas.flatMap((pareja) => pareja.celdas);
    if (emparejamiento.motivo === "sin-columna-folio") {
      texto += " La tabla no trae columna de folio, así que no puedo emparejar sus filas con la carga: pregúntame por su contenido o adjunta una tabla con folio.";
    } else if (emparejamiento.motivo === "sin-columnas-editables") {
      texto += " La tabla no trae columnas de saldos, montos ni banco para proponer: pregúntame por su contenido o adjunta una tabla con esas columnas.";
    } else if (celdas.length > 0) {
      tablasHibridoState.propuestaRejilla = crearPropuestaRejilla({
        tipo: "edicion",
        titulo: "Aplicar la tabla adjunta",
        descripcion: `${emparejamiento.emparejadas.length} fila${emparejamiento.emparejadas.length === 1 ? "" : "s"} emparejada${emparejamiento.emparejadas.length === 1 ? "" : "s"} con la carga · ${celdas.length} celda${celdas.length === 1 ? "" : "s"} que cambia${celdas.length === 1 ? "" : "n"}. Revisa la vista previa y aplica o descarta: al aplicar queda en la pila de deshacer como una sola entrada.`,
        ambito: { hoja: "Detalle", tipo: "toda", etiqueta: "Detalle y Registro" },
        celdas,
      });
      texto += ` Emparejé ${emparejamiento.emparejadas.length} fila${emparejamiento.emparejadas.length === 1 ? "" : "s"} con la carga (${celdas.length} celda${celdas.length === 1 ? "" : "s"} que cambia${celdas.length === 1 ? "" : "n"}): revisa la propuesta y aplica o descarta.`;
    } else {
      texto += " Ninguna fila de la tabla cambia la carga: pregúntame por su contenido.";
    }
    if (emparejamiento.sinEmparejar.length > 0) {
      const motivos = emparejamiento.sinEmparejar
        .map(({ indiceFila, motivo }) => `fila ${indiceFila + 2} (${motivo})`)
        .join(", ");
      texto += ` Sin aplicar: ${motivos}.`;
    }
  }
  tablasHibridoState.assistant.messages.push({ role: "assistant", text: texto });
  tablasHibridoState.assistant.messages = tablasHibridoState.assistant.messages.slice(-20);
  onUpdate?.();
  return tablasHibridoState.pagosArchivoNora;
}

// N3 — PDF adjunto: extrae su texto con el lector de documentos
// (`extractDocumentText`: pdfjs con worker local, tope 8 MB y
// 14.000 caracteres) y guarda el extracto en `pagosArchivoNora`.
// Un PDF no es una tabla: no empareja filas ni propone ediciones
// de rejilla; su texto queda en el contexto de Nora (local y
// remoto, vía `contextoArchivoNora`) para preguntar sobre él.
// El lector se carga como en main.js (import dinámico del bundle
// preconstruido en /vendor): importar el módulo de src aquí
// metería el bare `pdfjs-dist` en el grafo de la isla y rompería
// el importmap. `extraerTexto` solo existe para los tests (como
// `loadXlsx` en `readBankFile`).
export async function procesarArchivoPdfNora(file, { onUpdate, extraerTexto } = {}) {
  const extraer = extraerTexto ?? (async (archivo, opciones) => {
    const { extractDocumentText } = await import("/vendor/document-reader.js");
    return extractDocumentText(archivo, opciones);
  });
  let lectura;
  try {
    lectura = await extraer(file);
  } catch (error) {
    tablasHibridoState.pagosArchivoError = error instanceof Error ? error.message : "No se pudo leer el PDF.";
    onUpdate?.();
    return null;
  }
  let pdf;
  try {
    pdf = crearArchivoNoraPdf({ texto: lectura.text, paginas: lectura.pageCount, truncado: lectura.truncated });
  } catch (error) {
    tablasHibridoState.pagosArchivoError = error instanceof Error ? error.message : "No se pudo leer el PDF.";
    onUpdate?.();
    return null;
  }
  tablasHibridoState.pagosArchivoNora = pdf;
  tablasHibridoState.pagosArchivoError = "";
  tablasHibridoState.assistant.messages.push({ role: "assistant", text: `Adjunté el PDF: ${resumenArchivoNora(pdf)} Pregúntame qué dice o por un dato concreto y te respondo con su texto.` });
  tablasHibridoState.assistant.messages = tablasHibridoState.assistant.messages.slice(-20);
  onUpdate?.();
  return tablasHibridoState.pagosArchivoNora;
}

// Fase 2, Paso 2 — Reporte de parseo tras cada carga. El panel se
// alimenta del reporte del motor, no de conteos recalculados en la
// vista: `pagosCarga` ya guarda el modelo, los errores por archivo y
// el total de XML extraídos que dejó `procesarZipPagos`. Función pura:
// sin DOM ni estado. Cada archivo del ZIP está contabilizado
// exactamente una vez: entró (un complemento), erró (un error por
// archivo) o no aplica (un CFDI sin complemento de pagos); `cuadra`
// lo comprueba. No muestra validaciones: solo lo que entró y lo que
// no, y por qué (eso es de los pasos de validaciones, no de este).
export function reporteParseoPagos({ modelo = null, errores = [], total = 0 } = {}) {
  const complementos = modelo?.complementos ?? [];
  const operaciones = modelo?.operaciones ?? [];
  const documentos = modelo?.documentos ?? [];
  const noAplica = modelo?.noAplica ?? [];
  const conError = errores.map(({ name, code, message }) => ({ name, code, message }));
  const contabilizados = complementos.length + conError.length + noAplica.length;
  return {
    archivosLeidos: total,
    complementos: complementos.length,
    operaciones: operaciones.length,
    documentos: documentos.length,
    conError,
    noAplica: noAplica.map(({ name, motivo }) => ({ name, motivo })),
    contabilizados,
    cuadra: contabilizados === total,
  };
}

// Motivo legible de un archivo "no aplica": el parser solo distingue
// estos dos motivos (Paso 4 de la Fase 1); cualquier otro se muestra
// tal cual viene del motor, nunca se inventa.
function motivoNoAplica(motivo) {
  if (motivo === "sin-complemento") return "sin complemento de pagos";
  if (motivo === "no-cfdi") return "no es un CFDI 4.0";
  return motivo;
}

// Fase 2, Paso 2 — Panel fijo del reporte de parseo. Recibe el
// reporte ya construido por `reporteParseoPagos` y solo lo dibuja:
// archivos leídos, complementos creados, operaciones, documentos,
// archivos con error (nombre y motivo) y archivos "no aplica".
// Función pura: sin estado.
export function renderReporteParseoPagos(reporte) {
  const erroresHtml = reporte.conError.length === 0
    ? `<p>Archivos con error: ninguno.</p>`
    : `<p>Archivos con error (${reporte.conError.length}):</p>
      <ul>${reporte.conError.map(({ name, message }) => `<li>${escapeHtml(name)} — ${escapeHtml(message)}</li>`).join("")}</ul>`;
  const noAplicaHtml = reporte.noAplica.length === 0
    ? `<p>Archivos sin complemento de pagos: ninguno.</p>`
    : `<p>Archivos sin complemento de pagos (${reporte.noAplica.length}):</p>
      <ul>${reporte.noAplica.map(({ name, motivo }) => `<li>${escapeHtml(name)} — ${escapeHtml(motivoNoAplica(motivo))}</li>`).join("")}</ul>`;
  return `
    <div class="th-panel th-pagos-reporte" data-th-pagos-reporte>
      <div class="th-panel-head"><h2>Reporte de parseo</h2></div>
      <ul>
        <li>Archivos leídos: ${reporte.archivosLeidos}</li>
        <li>Complementos creados: ${reporte.complementos}</li>
        <li>Operaciones: ${reporte.operaciones}</li>
        <li>Documentos: ${reporte.documentos}</li>
      </ul>
      ${erroresHtml}
      ${noAplicaHtml}
    </div>`;
}

// Fase 2, Paso 3 — Nombre visible de la sesión activa. La forma de
// la sesión la define el selector del Paso 5; aquí solo se lee su
// nombre sin inventarlo: un objeto con nombre, un texto, o una sesión
// sin nombre (existe, pero no tiene cómo llamarse: el nivel está
// presente y se muestra como "Sesión activa"). Función pura.
export function nombreSesionPagos(sesion) {
  if (!sesion) return null;
  if (typeof sesion === "string") return sesion.trim() || null;
  if (typeof sesion === "object") {
    const nombre = sesion.nombre || sesion.name || sesion.id;
    if (typeof nombre === "string" && nombre.trim()) return nombre.trim();
    return "Sesión activa";
  }
  return null;
}

// Valor visible de un nivel del breadcrumb: un texto no vacío, o
// null cuando falta (nunca se inventa un nivel).
function valorNivelBreadcrumb(valor) {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  return texto || null;
}

// Fase 2, Paso 3 — Breadcrumb permanente Usuario > RFC > Sesión.
// Recibe los tres valores visibles (texto o null) y devuelve los
// niveles en orden, si la jerarquía está completa, qué niveles
// faltan y el motivo: el del primer nivel que falta. Ese motivo es
// el que las pestañas (Paso 6) mostrarán cuando queden vacías. Un
// nivel que falta se muestra como pendiente, nunca inventado.
// Función pura: sin DOM ni estado.
export function breadcrumbPagos({ usuario = null, rfc = null, sesion = null } = {}) {
  const niveles = [
    { clave: "usuario", etiqueta: "Usuario", valor: valorNivelBreadcrumb(usuario) },
    { clave: "rfc", etiqueta: "RFC", valor: valorNivelBreadcrumb(rfc) },
    { clave: "sesion", etiqueta: "Sesión", valor: valorNivelBreadcrumb(sesion) },
  ];
  const motivos = {
    usuario: "Falta identificar al usuario",
    rfc: "Falta elegir el RFC o cliente",
    sesion: "Falta elegir o crear una sesión",
  };
  const faltantes = niveles.filter((nivel) => !nivel.valor);
  return {
    niveles,
    completo: faltantes.length === 0,
    faltantes: faltantes.map((nivel) => nivel.clave),
    motivo: faltantes.length ? motivos[faltantes[0].clave] : "",
  };
}

// Fase 2, Paso 3 — Dibuja el breadcrumb permanente: los tres niveles
// en orden, unidos por "›"; el nivel que falta se muestra como
// pendiente y, mientras falte alguno, se muestra el motivo. Función
// pura: sin estado.
export function renderBreadcrumbPagos(breadcrumb) {
  const nivelesHtml = breadcrumb.niveles.map((nivel) => {
    const contenido = nivel.valor
      ? `${escapeHtml(nivel.etiqueta)}: ${escapeHtml(nivel.valor)}`
      : `${escapeHtml(nivel.etiqueta)}: pendiente`;
    const clase = nivel.valor ? "" : " is-pendiente";
    return `<span class="th-pagos-ruta-nivel${clase}">${contenido}</span>`;
  }).join(`<span class="th-pagos-ruta-sep" aria-hidden="true"> › </span>`);
  const motivoHtml = breadcrumb.completo
    ? ""
    : `<p class="th-pagos-ruta-motivo">${escapeHtml(breadcrumb.motivo)}</p>`;
  return `
    <nav class="th-pagos-ruta" data-th-pagos-breadcrumb aria-label="Jerarquía de Pagos">
      ${nivelesHtml}
      ${motivoHtml}
    </nav>`;
}

// Reparación H (el chat de Nora filtra entre sesiones): al cambiar
// de RFC o de sesión, la conversación pertenece a la sesión anterior
// — sus respuestas citan sus datos — y se vacía con la carga, no se
// queda visible mientras las vistas muestran "Sin carga". Se aborta
// la petición en vuelo y se sube requestId, el mismo patrón que
// `cancelHibridoAssistant` (src/main.js): así una respuesta tardía
// de la sesión anterior se descarta por los guardas de
// `sendHibridoAssistantMessage` y nunca aterriza en la sesión nueva.
// El borrador (lo que el usuario está escribiendo) no es dato de la
// sesión y se conserva; el panel sigue abierto si lo estaba.
// Reparación M — Se exporta para el montaje (island.js): al
// remontar con otro RFC el montaje adopta el RFC nuevo sin pasar
// por cambiarRfcPagos, así que el vaciado del montaje usa esta
// misma función.
export function limpiarAsistentePagos() {
  const assistant = tablasHibridoState.assistant;
  assistant.requestId = (assistant.requestId || 0) + 1;
  assistant.abortController?.abort();
  assistant.abortController = null;
  assistant.pending = false;
  assistant.error = "";
  assistant.messages = [];
  // N1 — El archivo adjunto pertenece a la sesión anterior: se vacía
  // con su conversación (también su error de subida).
  tablasHibridoState.pagosArchivoNora = null;
  tablasHibridoState.pagosArchivoError = "";
}

// G1 — Vacía el overlay de la rejilla y su estado de sesión (selección,
// historial y registro). Lo llaman los caminos que reemplazan la
// carga: Restablecer, nueva carga, cambio de RFC y cambio de sesión.
// Las ediciones apuntan a los ids del modelo descartado y no valen
// para el siguiente.
export function limpiarEdicionesRejillaPagos() {
  // G3 — Restablecer vacía también los conjuntos de Nora (pins de
  // insoluto y marcas de fila) y retira la propuesta pendiente y el
  // flash de salto: son de la carga que se restablece.
  tablasHibridoState.pagosEdicionesRejilla = { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } };
  tablasHibridoState.pagosRejilla = null;
  tablasHibridoState.pagosRejillaRegistro = null;
  tablasHibridoState.pagosSelNoraEnviada = null;
  tablasHibridoState.propuestaRejilla = null;
  // C1 — Los artefactos creados son de la carga que se restablece:
  // se vacían con ella (son derivables: se vuelven a crear).
  tablasHibridoState.artefactosCreados = [];
  tablasHibridoState.pagosCreacionPendiente = null;
  tablasHibridoState.pagosSaltoFlash = null;
}

// G1 — Cambia el modo de Nora. Solo acepta "hibrido" o "ia"; cualquier
// otro valor (o el modo ya activo) devuelve false sin cambiar nada.
// El cambio es solo por decisión del usuario (tap en el control o en
// la sugerencia): nunca automático, nunca al montar. Al cambiar se
// retira la sugerencia pendiente: era para la pregunta anterior.
export function cambiarModoNoraPagos(modo) {
  if (modo !== "hibrido" && modo !== "ia") return false;
  if (tablasHibridoState.pagosModoNora === modo) return false;
  tablasHibridoState.pagosModoNora = modo;
  tablasHibridoState.pagosSugerenciaIa = null;
  return true;
}

// ---------- G3 — Nora estructurada: acciones rápidas, propuestas y salto ----------
//
// Las acciones rápidas son SIEMPRE deterministas (motor híbrido),
// en ambos modos: el modo gobierna solo la ruta de RESPUESTA en
// texto libre (`propose`), nunca las propuestas de edición. No pasan
// por `parseNoraProposal` (que solo extrae plantillas de `table.js`)
// ni por la ruta remota, y no disparan la sugerencia de cambio a IA.
// Cada acción corre su analizador sobre el MODELO EFECTIVO y deja
// su propuesta en `tablasHibridoState.propuestaRejilla`, que el panel
// muestra con su vista previa.

// El ámbito de la rejilla activa (o null sin rejilla montada): la
// hoja, el tipo, la etiqueta legible y los ids del ámbito.
function ambitoRejillaActivaPagos() {
  const rejilla = rejillaActivaPagos();
  if (!rejilla) return null;
  const hoja = tablasHibridoState.pagosPestana === "registro" ? "Registro" : "Detalle";
  return { ...resolverAmbitoRejilla(rejilla, hoja), rejilla };
}

// Las posiciones de cita (base 1) sobre el modelo efectivo, para las
// referencias A1 de las propuestas; null sin modelo o si el contexto
// no se puede construir (las referencias caen entonces a su cita de
// texto).
function posicionesCitaEfectivoPagos(efectivo) {
  try {
    const contexto = buildNoraPagosContext(efectivo, {
      rfc: tablasHibridoState.clientId || "",
      sesion: nombreSesionPagos(tablasHibridoState.pagosSesion),
    });
    return { contexto, posiciones: posicionesCita(contexto) };
  } catch {
    return { contexto: null, posiciones: null };
  }
}

// Ejecuta una acción rápida de Nora (id de ACCIONES_RAPIDAS_NORA) y
// deja su propuesta en `tablasHibridoState.propuestaRejilla`.
// Devuelve la propuesta, o null sin carga lista ni modelo. Sin
// hallazgos (revisión limpia, recálculo sin V2, marcas sin filas,
// saldos sin pendientes) la propuesta llega igual, como resultado
// de solo lectura con su mensaje: la hoja no cambió y no hay nada
// que aplicar ni que deshacer.
export function ejecutarAccionRapidaNora(accion) {
  const carga = tablasHibridoState.pagosCarga;
  if (!carga || carga.estado !== "lista" || !carga.modelo) return null;
  const efectivo = modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
  const ambitoActivo = ambitoRejillaActivaPagos();
  const ambito = ambitoActivo
    ? { hoja: ambitoActivo.hoja, tipo: ambitoActivo.tipo, etiqueta: ambitoActivo.etiqueta, ids: ambitoActivo.ids }
    // Sin rejilla montada todavía (la acción llega antes del primer
    // repintado de la pestaña): el ámbito es toda la hoja, en la
    // pestaña activa.
    : { hoja: tablasHibridoState.pagosPestana === "registro" ? "Registro" : "Detalle", tipo: "toda", etiqueta: "toda la hoja", ids: [] };
  const expandido = expandirAmbito(efectivo, ambito);
  const validacionesActivas = tablasHibridoState.pagosValidacionesActivas;
  const { contexto, posiciones } = posicionesCitaEfectivoPagos(efectivo);
  const etiquetaAmbito = ambito.tipo === "toda" ? "toda la hoja" : `${ambito.etiqueta} · ${ambito.hoja}`;
  let propuesta = null;
  if (accion === "revisar") {
    const hallazgosCrudos = analizarPagos(efectivo, { validacionesActivas });
    // Las citas van por clave (regla + fila), no por índice: la
    // revisión filtra por ámbito y los índices ya no coinciden.
    const citas = contexto
      ? new Map(hallazgosCrudos.map((hallazgo) => {
        let cita = null;
        try { cita = citarHallazgo(contexto, hallazgo); } catch { cita = null; }
        return [`${hallazgo.regla}:${hallazgo.fila?.tabla}:${hallazgo.fila?.id}`, cita];
      }))
      : null;
    const hallazgos = revisarHoja(efectivo, { ambitoExpandido: expandido, posiciones, validacionesActivas, citas });
    propuesta = crearPropuestaRejilla({
      tipo: "revision",
      titulo: "Revisión de la hoja",
      descripcion: hallazgos.length
        ? `Revisé ${etiquetaAmbito} (V1–V8) y encontré ${hallazgos.length} hallazgo${hallazgos.length === 1 ? "" : "s"}. Toca una referencia para saltar a su celda.`
        : `Revisé ${etiquetaAmbito} (V1–V8) y no encontré nada que corregir.`,
      ambito,
      hallazgos,
    });
  } else if (accion === "recalcular") {
    const pins = analizarRecalculo(efectivo, { idsDocumentos: expandido.idsDocumentos, posiciones, validacionesActivas });
    const yaConPin = pins.filter((pin) => hayPinInsoluto(tablasHibridoState.pagosEdicionesRejilla, pin.documentoId));
    const nuevos = pins.filter((pin) => !hayPinInsoluto(tablasHibridoState.pagosEdicionesRejilla, pin.documentoId));
    propuesta = crearPropuestaRejilla({
      tipo: "recalculo",
      titulo: "Recalcular saldos",
      descripcion: nuevos.length
        ? `${nuevos.length} documento${nuevos.length === 1 ? "" : "s"} con el insoluto del XML distinto de anterior − pagado. Al aplicar, su insoluto vigente será el de la fórmula (anterior − pagado), marcado como recalculado; V2 dejará de señalarlo.`
        : (pins.length
          ? `Los ${pins.length} documento${pins.length === 1 ? "" : "s"} con V2 en fallo ya ${pins.length === 1 ? "está marcado" : "están marcados"} como insoluto recalculado.`
          : `Ningún documento de ${etiquetaAmbito} tiene el insoluto distinto de anterior − pagado.`),
      ambito,
      pins: nuevos,
    });
  } else if (accion === "marcar") {
    const candidatas = analizarMarcas(efectivo, { ambito, ambitoExpandido: expandido, posiciones, validacionesActivas });
    const bolsa = ambito.hoja === "Registro" ? "operaciones" : "documentos";
    const nuevas = candidatas.filter((marca) => !hayMarcaOverlay(tablasHibridoState.pagosEdicionesRejilla, bolsa, marca.id));
    const criterio = ambito.hoja === "Registro"
      ? "transferencias (forma 03) con monto mayor a $20,000"
      : "documentos con incidencia V2 o V3";
    propuesta = crearPropuestaRejilla({
      tipo: "marcas",
      titulo: "Marcar filas",
      descripcion: nuevas.length
        ? `${nuevas.length} fila${nuevas.length === 1 ? "" : "s"} de ${etiquetaAmbito} ${nuevas.length === 1 ? "cumple" : "cumplen"} el criterio (${criterio}). Al aplicar, quedan marcadas en la rejilla y se cuentan en la franja; se quitan con «Quitar marcas» y se deshacen por la pila compartida.`
        : (candidatas.length
          ? `Las ${candidatas.length} fila${candidatas.length === 1 ? "" : "s"} que ${candidatas.length === 1 ? "cumple" : "cumplen"} el criterio (${criterio}) ya ${candidatas.length === 1 ? "está marcada" : "están marcadas"}.`
          : `Ninguna fila de ${etiquetaAmbito} cumple el criterio (${criterio}).`),
      ambito,
      marcasAgregar: nuevas,
    });
  } else if (accion === "saldos") {
    const filas = analizarSaldosPendientes(efectivo, { idsDocumentos: expandido.idsDocumentos, posiciones });
    propuesta = crearPropuestaRejilla({
      tipo: "saldos",
      titulo: "Saldos pendientes",
      descripcion: filas.length
        ? `${filas.length} documento${filas.length === 1 ? "" : "s"} con saldo en ${etiquetaAmbito}. Toca una referencia para saltar a su celda.`
        : `Ningún documento de ${etiquetaAmbito} tiene saldo pendiente.`,
      ambito,
      filas,
    });
  } else {
    return null;
  }
  tablasHibridoState.propuestaRejilla = propuesta;
  return propuesta;
}

// La rejilla sobre la que se aplica o deshace una propuesta: la
// activa, o cualquiera de las dos si la activa no existe todavía;
// sin ninguna, se sincroniza la de la pestaña activa con sus filas
// visibles (la acción rápida puede llegar antes del primer
// repintado de la pestaña). La pila es compartida, así que da igual
// desde cuál se aplique.
function rejillaParaPropuestaPagos() {
  const activa = rejillaActivaPagos() ?? tablasHibridoState.pagosRejilla ?? tablasHibridoState.pagosRejillaRegistro;
  if (activa) return activa;
  const carga = tablasHibridoState.pagosCarga;
  if (!carga || carga.estado !== "lista" || !carga.modelo) return null;
  return tablasHibridoState.pagosPestana === "registro"
    ? sincronizarRejillaRegistroPagos(filasRegistroVisiblesPagos())
    : sincronizarRejillaDetallePagos(filasDetalleVisiblesPagos());
}

// Aplica la propuesta pendiente como UNA entrada en la pila
// compartida de deshacer (vía `aplicarLoteRejilla` del motor). Solo
// las propuestas accionables (recálculo y marcas) con algo que
// aplicar llegan aquí: la revisión y los saldos son de solo lectura
// y no tienen botón Aplicar. Tras aplicar, la propuesta queda en
// estado "aplicada" con su etiqueta de pila, y el panel ofrece
// "Deshacer esta propuesta". Devuelve { ok, ... } del lote, o
// { ok: false, motivo }.
export function aplicarPropuestaRejilla() {
  const propuesta = tablasHibridoState.propuestaRejilla;
  // C1 — Una propuesta de creación no edita celdas: Aplicar guarda
  // el artefacto en Creados; su deshacer retira el artefacto.
  if (propuesta?.tipo === "artefacto") {
    const artefacto = aplicarPropuestaArtefacto();
    return artefacto ? { ok: true, artefacto: artefacto.id } : { ok: false, motivo: "sin artefacto que aplicar" };
  }
  if (!propuesta || propuesta.estado !== "pendiente" || !propuesta.accionable) {
    return { ok: false, motivo: "sin propuesta aplicable" };
  }
  const rejilla = rejillaParaPropuestaPagos();
  if (!rejilla) return { ok: false, motivo: "sin rejilla" };
  const etiqueta = `Nora: ${propuesta.titulo}`;
  const resultado = aplicarLoteRejilla(rejilla, loteDesdePropuesta(propuesta), etiqueta);
  if (!resultado.ok) return { ok: false, motivo: "sin cambios que aplicar" };
  propuesta.estado = "aplicada";
  propuesta.etiquetaPila = etiqueta;
  return { ok: true, ...resultado };
}

// Descarta la propuesta pendiente (o aplicada): la hoja no cambia y
// no queda registro de ella. Devuelve true cuando había propuesta.
export function descartarPropuestaRejilla() {
  if (!tablasHibridoState.propuestaRejilla) return false;
  tablasHibridoState.propuestaRejilla = null;
  return true;
}

// Deshace la propuesta aplicada: deshace la última entrada de la
// pila compartida (que es la aplicación de la propuesta, salvo que
// el usuario haya editado después: entonces deshace esa edición
// posterior, como cualquier deshacer). Devuelve el resultado del
// motor; con éxito, la propuesta se retira del panel.
export function deshacerPropuestaRejilla() {
  // C1 — Deshacer una creación aplicada retira el artefacto de
  // Creados (no toca la pila de edición de la rejilla).
  if (tablasHibridoState.propuestaRejilla?.tipo === "artefacto") {
    const retirado = deshacerPropuestaArtefacto();
    return retirado ? { ok: true, etiqueta: "artefacto retirado de Creados" } : { ok: false, etiqueta: "" };
  }
  const rejilla = rejillaParaPropuestaPagos();
  if (!rejilla) return { ok: false, etiqueta: "" };
  const resultado = deshacerRejilla(rejilla);
  if (resultado.ok) tablasHibridoState.propuestaRejilla = null;
  return resultado;
}

// C1 — Lee el estado guardado de una herramienta (catálogo de
// Pólizas, libro diario, conciliación…) desde `tool_states` con el
// cliente de Supabase ya disponible. Sin cliente o con fallo devuelve
// null: el creador usa sus valores por defecto (el catálogo de
// Pólizas incluido en el código). Función asíncrona: no lanza.
async function cargarEstadoHerramientaCreacion(toolKey) {
  try {
    const client = getToolStateClient();
    if (!client) return null;
    const resultado = await loadToolState(client, toolKey);
    return resultado?.state ?? null;
  } catch {
    return null;
  }
}

// C1 — Libro diario derivado de la sesión (la derivación local del
// modelo efectivo): null sin carga. Es la fuente del mayor (C2), de
// las cuentas del libro (catálogo) y de la dinámica.
function libroDiarioSesion() {
  const carga = tablasHibridoState.pagosCarga;
  if (carga?.estado !== "lista" || !carga.modelo) return null;
  return libroDiarioPagosDesdeModelo(modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla), { rfc: tablasHibridoState.clientId, sesion: tablasHibridoState.pagosSesion?.id ?? "" });
}

// C1 — Cuentas del libro diario de la sesión: nombres únicos de los
// asientos de la derivación local (Bancos, Clientes…). Sin carga no
// hay cuentas.
function cuentasLibroDiarioSesion() {
  const libro = libroDiarioSesion();
  if (!libro) return [];
  return [...new Set((libro.asientos ?? []).map((asiento) => asiento.cuenta).filter((cuenta) => typeof cuenta === "string" && cuenta))];
}

// C1 — Movimientos normalizados para la tabla dinámica: operaciones
// de Pagos (fuente "Pagos", grupo = forma de pago, mes = mes de la
// fecha de pago) y asientos del libro diario (fuente "Libro diario",
// grupo = cuenta, mes = mes del asiento). Sin carga no hay
// movimientos de Pagos. C4 — además, los movimientos del extracto
// guardado de Conciliación (con su normalizador) y las notas de
// DIOT y Nómina, que no aportan movimientos (ver abajo). Devuelve
// `{ movimientos, notas }`: las notas dicen qué aportó cada fuente.
// Asíncrona: lee los estados guardados de Conciliación y DIOT.
async function movimientosDinamicaSesion() {
  const movimientos = [];
  const notas = [];
  const carga = tablasHibridoState.pagosCarga;
  if (carga?.estado === "lista" && carga.modelo) {
    const modelo = modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
    for (const operacion of (Array.isArray(modelo.operaciones) ? modelo.operaciones : [])) {
      movimientos.push({
        fuente: "Pagos",
        grupo: typeof operacion.formaPago === "string" && operacion.formaPago ? operacion.formaPago : "sin forma",
        mes: String(operacion.fechaPago ?? "").slice(0, 7),
        // El modelo de Pagos guarda el importe en `monto`
        // (montoPagado es el campo del documento relacionado).
        monto: operacion.monto ?? operacion.montoPagado,
      });
    }
    const libro = libroDiarioSesion();
    if (libro) {
      for (const asiento of (libro.asientos ?? [])) {
        movimientos.push({
          fuente: "Libro diario",
          grupo: asiento.cuenta,
          mes: String(asiento.fecha ?? "").slice(0, 7),
          debe: asiento.debe,
          haber: asiento.haber,
        });
      }
    }
  }
  // C4 — Conciliación: su estado guardado trae el extracto ya leído
  // con su mapeo; los movimientos se normalizan con el propio
  // normalizador de Conciliación (sin mapeo no hay lectura posible).
  const estadoConciliacion = await cargarEstadoHerramientaCreacion("reconciliation");
  if (!estadoConciliacion) {
    notas.push("Conciliación: sin estado guardado.");
  } else {
    const conciliacion = movimientosConciliacionDesdeEstado(estadoConciliacion);
    movimientos.push(...conciliacion.movimientos);
    const archivo = conciliacion.archivo ? ` «${conciliacion.archivo.slice(0, 40)}»` : "";
    if (conciliacion.sinMapeo) {
      notas.push("Conciliación: el extracto no tiene mapeo de fecha e importe: no se pudo leer.");
    } else {
      notas.push(`Conciliación: ${conciliacion.validos} movimiento${conciliacion.validos === 1 ? "" : "s"} del extracto${archivo}${conciliacion.descartados ? ` (${conciliacion.descartados} descartado${conciliacion.descartados === 1 ? "" : "s"} por importe o fecha no válidos)` : ""}.`);
    }
  }
  // C4 — DIOT: su estado guardado solo trae la revisión (contexto,
  // fuentes seleccionadas), sin renglones ni importes: no aporta
  // movimientos a la tabla, solo constancia de la revisión.
  const estadoDiot = await cargarEstadoHerramientaCreacion("diot");
  if (!estadoDiot) {
    notas.push("DIOT: sin estado guardado.");
  } else {
    const resumen = resumenDiotDesdeEstado(estadoDiot);
    notas.push(`DIOT: su estado solo trae la revisión${resumen?.periodo ? ` (periodo ${resumen.periodo}, ${resumen.fuentes} fuente${resumen.fuentes === 1 ? "" : "s"})` : ""}: sin movimientos, no aporta renglones.`);
  }
  // C4 — Nómina no guarda estado (stateKey null en tool-keys.js):
  // no aporta movimientos, no se inventa.
  notas.push("Nómina: no guarda estado: no aporta movimientos.");
  return { movimientos, notas: notas.join(" ") };
}

// C1 — Catálogo de Pólizas vigente: el catálogo guardado de Pólizas
// (con las cuentas que el usuario agregó) o, sin él, el catálogo por
// defecto incluido en el código. Lo usan el catálogo de cuentas (C1)
// y la naturaleza (C2).
async function catalogoDiarioSesion() {
  const guardado = await cargarEstadoHerramientaCreacion("journal");
  if (Array.isArray(guardado?.catalog?.accounts) && guardado.catalog.accounts.length) {
    return guardado.catalog.accounts;
  }
  return [...DEFAULT_JOURNAL_ACCOUNTS];
}

// C1 — Ejecuta una función de creación de Nora (botón de "Crear" o
// mensaje con intención de creación): construye el artefacto desde
// las herramientas de ContaIA, lo deja como propuesta estructurada
// con vista previa y devuelve la propuesta (o null si no se pudo
// crear). El artefacto NO se impone: solo Aplicar lo guarda en
// Creados. Asíncrono: el catálogo lee el estado guardado de Pólizas.
// Guarda el RFC y la sesión al empezar: si el usuario cambia de RFC
// o de sesión mientras se crea, la propuesta se descarta (sus datos
// son de la sesión anterior).
export async function ejecutarCreacionNora(creadorId, parametros = {}) {
  const creador = creadorNoraPorId(creadorId);
  if (!creador) return null;
  const carga = tablasHibridoState.pagosCarga;
  const cargaLista = carga?.estado === "lista" && Boolean(carga.modelo);
  if (creador.requiereCarga && !cargaLista) return null;
  const rfcAlEmpezar = tablasHibridoState.clientId;
  const sesionAlEmpezar = tablasHibridoState.pagosSesion?.id ?? "";
  tablasHibridoState.pagosCreacionPendiente = creadorId;
  let artefacto = null;
  try {
    if (creadorId === "catalogo") {
      // Catálogo de cuentas A BASE DE PÓLIZAS: el catálogo guardado
      // de Pólizas (con las cuentas que el usuario agregó) o, sin
      // él, el catálogo por defecto; más las cuentas del libro diario
      // de la sesión. El agrupador sale del mapa verificado
      // (Anexo 24 RMF 2026).
      const catalogoDiario = await catalogoDiarioSesion();
      artefacto = crearCatalogoCuentas({
        catalogoDiario,
        cuentasLibro: cuentasLibroDiarioSesion(),
        agrupadores: MAPA_CUENTAS_SAT,
      });
    } else if (creadorId === "dinamica") {
      // Tabla dinámica A BASE DE PAGOS, LIBRO DIARIO Y
      // CONCILIACIÓN: resume los movimientos de la sesión
      // (operaciones de Pagos, asientos del libro y movimientos del
      // extracto guardado de Conciliación) por fuente. DIOT y Nómina
      // no aportan movimientos: sus notas quedan en la descripción.
      const dinamica = await movimientosDinamicaSesion();
      artefacto = crearTablaDinamica({
        movimientos: dinamica.movimientos,
        agruparPor: parametros.agruparPor === "grupo" || parametros.agruparPor === "mes" ? parametros.agruparPor : "fuente",
        notas: dinamica.notas,
      });
    } else if (creadorId === "mayor") {
      // Esquemas de mayor A BASE DEL LIBRO DIARIO de la sesión: una
      // cuenta T por cuenta con movimientos (Debe, Haber y saldo).
      const libro = libroDiarioSesion();
      artefacto = crearEsquemaMayor({
        asientos: libro?.asientos ?? [],
        agrupadores: MAPA_CUENTAS_SAT,
      });
    } else if (creadorId === "naturaleza") {
      // Naturaleza A BASE DEL MISMO CATÁLOGO que el catálogo de
      // cuentas (Pólizas + libro diario de la sesión): no necesita
      // carga, como el catálogo.
      const catalogoDiario = await catalogoDiarioSesion();
      artefacto = crearTablaNaturaleza({
        catalogoDiario,
        cuentasLibro: cuentasLibroDiarioSesion(),
        agrupadores: MAPA_CUENTAS_SAT,
      });
    } else if (creadorId === "depreciacion") {
      // Depreciación y amortización A BASE DE LAS TASAS OFICIALES
      // DE LA LISR (arts. 34–36, verificadas, vigencia 2026): el
      // libro diario no tiene registro de activos fijos, así que no
      // hay activos de la sesión de donde armar una cédula; sin
      // activos explícitos se crea la tabla de tasas. Con activos
      // explícitos en los parámetros, la cédula en línea recta.
      artefacto = crearTablaDepreciacion({
        activos: Array.isArray(parametros.activos) ? parametros.activos : null,
        tasas: {
          art34: TASAS_DEPRECIACION_ART34,
          art35: TASAS_DEPRECIACION_ART35,
          topes: TOPES_DEDUCIBLES_ART36,
          meta: TASAS_DEPRECIACION_META,
        },
      });
    } else if (creadorId === "retenciones") {
      // Retenciones e impuestos A BASE DE NÓMINA (ISR: la tarifa
      // mensual del Anexo 8 es la misma que usa Nómina) Y DE
      // DIOT/CFDI (IVA): la tabla oficial de retenciones vigentes
      // 2026 con su retenedor, su base y su fundamento. No necesita
      // carga: es una tabla de parámetros oficiales.
      artefacto = crearTablaRetenciones({
        retenciones: { filas: RETENCIONES_2026, meta: RETENCIONES_META },
      });
    } else {
      // Creador desconocido (no está en el registro): no se crea
      // nada en lugar de inventar un artefacto.
      return null;
    }
  } finally {
    tablasHibridoState.pagosCreacionPendiente = null;
  }
  if (!artefacto) return null;
  if (rfcAlEmpezar !== tablasHibridoState.clientId || sesionAlEmpezar !== (tablasHibridoState.pagosSesion?.id ?? "")) return null;
  const propuesta = crearPropuestaArtefacto({ artefacto });
  tablasHibridoState.propuestaRejilla = propuesta;
  return propuesta;
}

// C1 — Aplica la propuesta de creación pendiente: guarda el
// artefacto en Creados (saneado, con tope) y marca la propuesta como
// aplicada. Devuelve el artefacto aplicado (o null).
export function aplicarPropuestaArtefacto() {
  const propuesta = tablasHibridoState.propuestaRejilla;
  if (!propuesta || propuesta.tipo !== "artefacto" || !propuesta.artefacto) return null;
  const artefacto = propuesta.artefacto;
  const lista = sanearArtefactosCreados([...(tablasHibridoState.artefactosCreados ?? []), artefacto]);
  tablasHibridoState.artefactosCreados = lista;
  tablasHibridoState.propuestaRejilla = {
    ...propuesta,
    estado: "aplicada",
    entradaPila: propuesta.artefacto.id,
  };
  return artefacto;
}

// C1 — Deshace una propuesta de creación aplicada: retira el
// artefacto de Creados y marca la propuesta como pendiente de nuevo.
// Devuelve true si retiró algo.
export function deshacerPropuestaArtefacto() {
  const propuesta = tablasHibridoState.propuestaRejilla;
  if (!propuesta || propuesta.tipo !== "artefacto" || !propuesta.artefacto) return false;
  const id = propuesta.artefacto.id;
  const antes = (tablasHibridoState.artefactosCreados ?? []).length;
  tablasHibridoState.artefactosCreados = (tablasHibridoState.artefactosCreados ?? []).filter((artefacto) => artefacto.id !== id);
  tablasHibridoState.propuestaRejilla = { ...propuesta, estado: "pendiente" };
  return (tablasHibridoState.artefactosCreados ?? []).length < antes;
}

// C1 — Elimina un artefacto creado desde su vista (botón Eliminar):
// retira solo el artefacto guardado; es derivable y se vuelve a
// crear desde Nora. Devuelve true si eliminó algo.
export function eliminarArtefactoCreado(id) {
  if (typeof id !== "string" || !id) return false;
  const antes = (tablasHibridoState.artefactosCreados ?? []).length;
  tablasHibridoState.artefactosCreados = (tablasHibridoState.artefactosCreados ?? []).filter((artefacto) => artefacto.id !== id);
  return (tablasHibridoState.artefactosCreados ?? []).length < antes;
}

// Salta a una referencia clicable ({ hoja, tabla, id, columna }):
// activa la pestaña de su hoja, fija la selección de esa rejilla en
// la celda y la marca con un flash visible. El salto retira el
// filtro por operación y el filtro por estado: la fila a la que se
// salta puede estar oculta por ellos, y un salto que no aterriza no
// sirve. Devuelve { ok: true, hoja, fila, columna } o
// { ok: false, motivo }.
export function saltarAReferenciaNora(ref) {
  if (!ref || typeof ref !== "object" || (ref.hoja !== "Detalle" && ref.hoja !== "Registro")) {
    return { ok: false, motivo: "referencia sin hoja" };
  }
  const carga = tablasHibridoState.pagosCarga;
  if (!carga || carga.estado !== "lista" || !carga.modelo) return { ok: false, motivo: "sin carga" };
  tablasHibridoState.pagosOperacionDetalle = null;
  tablasHibridoState.pagosFiltroDetalle = "todas";
  const pestana = ref.hoja === "Registro" ? "registro" : "detalle";
  cambiarPestanaPagos(pestana);
  const rejilla = pestana === "registro"
    ? sincronizarRejillaRegistroPagos(filasRegistroVisiblesPagos())
    : sincronizarRejillaDetallePagos(filasDetalleVisiblesPagos());
  const destino = resolverSaltoReferencia(ref, {
    idsDetalle: tablasHibridoState.pagosRejilla?.idsFila ?? [],
    idsRegistro: tablasHibridoState.pagosRejillaRegistro?.idsFila ?? [],
  });
  if (!destino) return { ok: false, motivo: "fila no visible" };
  fijarSeleccion(rejilla, destino.fila, destino.columna);
  tablasHibridoState.pagosSaltoFlash = { hoja: destino.hoja, fila: destino.fila, columna: destino.columna };
  return { ok: true, ...destino };
}

// G1 — Etiqueta del modelo de IA tal como está configurado
// (proveedor y modelo de /api/tutor/config, que main.js pasa por la
// capability getTutorIa). Sin remoto configurado, "".
export function etiquetaModeloIa(tutorIa) {
  if (!tutorIa || typeof tutorIa !== "object") return "";
  const modelo = typeof tutorIa.modelo === "string" && tutorIa.modelo.trim() ? tutorIa.modelo.trim() : "";
  const proveedor = typeof tutorIa.proveedor === "string" && tutorIa.proveedor.trim() ? tutorIa.proveedor.trim() : "";
  if (modelo && proveedor) return `${proveedor} · ${modelo}`;
  return modelo || proveedor;
}

// G1 — Responde una pregunta de Nora solo con el tutor local
// determinista (modo híbrido), sin red ni modelo remoto. El contexto
// de Pagos se construye sobre el MODELO EFECTIVO (con las ediciones
// de la rejilla), con las mismas reglas que la ruta remota
// (hallazgos solo ante anomalía, libro solo ante pregunta por el
// libro). Devuelve { texto, intent, sugerirIa }.
//
// La señal de rechazo es el intent del tutor local: "desconocido"
// (su base local no tiene respuesta para eso) es el único caso que
// sugiere cambiar a IA. "limite" es una negativa programada por
// política (terapia, casos profesionales, datos reales): el tutor
// sí resolvió la petición —negándose—, así que no sugiere nada.
export function responderNoraLocal(pregunta, { modelo = null, rfc = "", sesion = "", validacionesActivas } = {}) {
  const texto = String(pregunta ?? "").trim();
  if (!texto) return { texto: "", intent: "vacio", sugerirIa: false };
  // buildNoraPagosContext/contextoPagosVacio exigen texto (o ausente)
  // para rfc y sesion: nombreSesionPagos devuelve null sin sesión.
  const rfcTexto = typeof rfc === "string" ? rfc : "";
  const sesionTexto = typeof sesion === "string" ? sesion : "";
  let contexto;
  try {
    contexto = modelo
      ? buildNoraPagosContext(modelo, {
        rfc: rfcTexto,
        sesion: sesionTexto,
        hallazgos: esPreguntaAnomalia(texto),
        validacionesActivas,
      })
      : contextoPagosVacio({ rfc: rfcTexto, sesion: sesionTexto });
    if (modelo && esPreguntaLibroDiario(texto)) {
      contexto = { ...contexto, libroDiario: libroDiarioEnContexto(contexto, extraerPeriodoLibro(texto, contexto)) };
    }
  } catch {
    contexto = contextoPagosVacio({});
  }
  // N1 — El archivo adjunto a Nora viaja en el contexto de Pagos
  // (tutor local aquí; la ruta remota lo recibe por
  // `buildPagosContextForNora`): solo su contenido acotado, sin su
  // nombre de archivo y sin cuentas bancarias.
  const archivoAdjunto = tablasHibridoState.pagosArchivoNora;
  if (archivoAdjunto) {
    const fragmentoArchivo = contextoArchivoNora(archivoAdjunto);
    if (fragmentoArchivo) contexto = { ...contexto, archivo: fragmentoArchivo };
  }
  const resultado = answerLocalTutor(texto, {
    context: { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "tablas-hibrido", returnSection: "hibrido" },
    pagosContext: contexto,
  });
  return {
    texto: resultado?.text ?? "",
    intent: resultado?.intent ?? "desconocido",
    sugerirIa: resultado?.intent === "desconocido",
  };
}

// Fase 2, Paso 4 — Selector de RFC que cambia la empresa entera.
//
// Cambiar de RFC limpia el estado de Pagos del RFC anterior antes de
// que se cargue nada del nuevo, en el orden del plan: sesión activa,
// tablas (la carga: modelo y reporte), resumen y borrador. El
// resumen se deriva de la carga (Fase 4, Paso 4: `resumenPagos`
// sobre el modelo cargado), así que se limpia con ella y no hay
// nada que limpiar por separado: cuando lleguen el borrador
// persistente (Fase 3, pagos_borradores) se limpia aquí mismo, en
// este orden. El borrador general del Creador (sessionStorage) solo
// guarda plantilla/columnas/periodo/clientId y la isla lo actualiza
// con el RFC nuevo al repintar, así que no se toca. Si el RFC no
// cambia, no se limpia nada: elegir el mismo RFC no vacía la sesión
// ni la carga. Es el único camino para cambiar el RFC activo: lo
// usan el selector de Pagos y el del toolbar.
export function cambiarRfcPagos(nuevoClientId) {
  const id = typeof nuevoClientId === "string" ? nuevoClientId : "";
  if (id === tablasHibridoState.clientId) return false;
  // 1. Sesión activa del RFC anterior.
  tablasHibridoState.pagosSesion = null;
  // Reparación H — El chat de Nora pertenece a la sesión anterior:
  // se vacía con ella (ver limpiarAsistentePagos).
  limpiarAsistentePagos();
  // Fase 2, Paso 5 — El error de creación de sesión pertenece al RFC
  // anterior, así que también se limpia al cambiar de RFC.
  tablasHibridoState.pagosSesionError = "";
  // 2. Tablas del RFC anterior: la carga y su reporte.
  tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  // Fase 2, Paso 10 — El salto de Registro a Detalle apuntaba a los
  // ids del modelo del RFC anterior: se limpia con las tablas.
  tablasHibridoState.pagosOperacionDetalle = null;
  // Fase 2, Paso 11 — La copia recuperable y la confirmación
  // pendiente pertenecen a la sesión del RFC anterior: el alcance
  // del Restablecer es exactamente una sesión, así que también se
  // limpian al cambiar de RFC.
  tablasHibridoState.pagosRestablecerPendiente = false;
  tablasHibridoState.pagosRestablecerCopia = null;
  // Fase 4, Paso 11 — La ventana de Excel apuntaba a los ids del
  // modelo del RFC anterior: se cierra con las tablas.
  tablasHibridoState.pagosExcelModal = null;
  // F2 — La ventana flotante con la tabla apuntaba a los ids del
  // modelo del RFC anterior: se cierra con las tablas.
  tablasHibridoState.pagosRejillaFlotante = null;
  // G1 — El overlay de la rejilla apuntaba a los ids del modelo del
  // RFC anterior: se vacía con las tablas.
  limpiarEdicionesRejillaPagos();
  // 3. Resumen: se deriva de la carga (Fase 4, Paso 4), así que se
  // limpia con ella; no hay estado propio que limpiar.
  // 4. Borrador de Pagos: no existe todavía (Fase 3).
  tablasHibridoState.clientId = id;
  return true;
}

// Fase 2, Paso 5 — Selector de sesión o clasificación, con
// creación. Forma de la sesión de Pagos (la define este paso; la lee
// el Paso 3 con nombreSesionPagos y la persistirá la Fase 3 en
// pagos_sesiones):
//   { id, nombre, tipo, rfc }
// - id: clave local única dentro del RFC ("sesion-1", "sesion-2"...);
//   en la Fase 3 el servidor le asigna su id definitivo.
// - nombre: nombre dado por el usuario, sin espacios de más
//   ("Cobranza enero"); único por usuario y RFC.
// - tipo: "sesion" o "clasificacion" (la creación desde la interfaz
//   pide solo un nombre y crea tipo "sesion").
// - rfc: el clientId del RFC al que pertenece la sesión.
// Las sesiones viven solo en cliente, en memoria, en
// `pagosSesiones` (una lista por RFC); la persistencia es la Fase 3.
// Sin sesión activa no se sube, no se ve ni se guarda borrador: el
// botón de subida sigue deshabilitado con su motivo y las pestañas
// (Paso 6) quedan vacías con el motivo del breadcrumb.

// Nombre de sesión limpio: sin espacios de más; "" cuando no es un
// texto con contenido. Función pura.
export function normalizarNombreSesion(nombre) {
  return typeof nombre === "string" ? nombre.trim() : "";
}

// Sesiones del RFC activo, en orden de creación; una copia, para que
// nadie reordene la lista del estado desde fuera.
export function listarSesionesPagos() {
  const lista = tablasHibridoState.pagosSesiones[tablasHibridoState.clientId];
  if (!Array.isArray(lista)) return [];
  // Reparación K — Filtrar por pertenencia: el mapa puede traer
  // sesiones de otro RFC (contaminación histórica: la fusión en vuelo
  // escribía sesiones de XAXX bajo la clave AAA y la fusión nunca
  // eliminaba, así que persistían en el mapa y en el borrador). Solo
  // se ofrecen las del cliente activo: rfc igual al clientId, o sin
  // marca de pertenencia (legado: no se esconde lo que no se puede
  // atribuir). Un rfc que es un RFC válido y no el clientId se
  // conserva aquí (no se puede resolver a qué perfil pertenece sin la
  // lista de perfiles); lo suelta la fusión al releer el servidor.
  // Reparación M — Homónima atestiguada: una local sin remotaId
  // cuyo nombre el servidor atestigua bajo OTRO RFC es una copia
  // mal archivada (la contaminación histórica se escribió sin
  // remotaId) y se esconde. Sin homónima atestiguada se conserva:
  // es una local legítima sin migrar. Nada se borra, solo se deja
  // de ofrecer.
  const atestiguadosOtroRfc = nombresSesionesAtestiguadasPorOtroRfc(
    tablasHibridoState.pagosSesiones,
    tablasHibridoState.clientId,
  );
  return lista.filter((sesion) => {
    if (!sesion || typeof sesion !== "object") return false;
    // Reparación N — La homónima se juzga por el CAMPO remotaId, no
    // por idRemotoSesion (ver fusionarSesionesPagosRemotas): la copia
    // histórica lleva el UUID del servidor como id local y sin campo
    // remotaId, así que idRemotoSesion la saltaba y la purga L2
    // también; bajo AAA seguía ofreciéndose en v127. Con el campo,
    // una entrada sin remotaId se esconde si el servidor atestigua
    // su nombre bajo otro RFC; con remotaId se juzga por su propio
    // id (la purga L2 la suelta si no está en la lista remota de
    // este RFC); un mismo nombre con otro id podría ser una sesión
    // legítima de este RFC.
    const tieneRemotaId = typeof sesion.remotaId === "string" && sesion.remotaId.trim();
    if (!tieneRemotaId && typeof sesion.nombre === "string") {
      const nombre = sesion.nombre.trim().toLowerCase();
      if (nombre && atestiguadosOtroRfc.has(nombre)) return false;
    }
    // Reparación O (O2b) — Caché de la última lista remota vista por
    // clientId (la registra la restauración al leer el servidor):
    // una entrada con id remoto efectivo que no está en la lista
    // remota de ESTE RFC es una copia mal archivada y se esconde,
    // aunque el mapa no traiga con qué atestiguarla (S2/S4) o lleve
    // campo remotaId (S3: la homónima de arriba solo cubre entradas
    // sin campo). Sin lista registrada para el cliente no se juzga
    // nada. Sin id efectivo se conserva (local sin migrar): solo la
    // homónima de arriba puede esconderla. Nada se borra, solo se
    // deja de ofrecer.
    const vistos = idsRemotosVistosPorCliente(tablasHibridoState.clientId);
    if (vistos) {
      const idEfectivo = idRemotoSesion(sesion);
      if (idEfectivo && !vistos.has(idEfectivo)) return false;
    }
    if (typeof sesion.rfc !== "string" || !sesion.rfc) return true;
    return sesion.rfc === tablasHibridoState.clientId;
  });
}

// Crea una sesión nueva pidiendo solo un nombre y la deja vacía y
// activa, sin heredar datos, borrador ni configuración de otra (la
// carga de la sesión anterior se limpia; la configuración del RFC
// resuelta por capas no es de la sesión, así que no se toca).
// Devuelve { ok: true, sesion } o { ok: false, error }: el error
// queda también en `pagosSesionError` para mostrarlo junto al
// formulario. Sin RFC no se puede crear ninguna (una sesión sin RFC
// colgaría sin clasificación a la que pertenecer); el nombre es único
// por RFC sin distinguir mayúsculas ni espacios de más.
export function crearSesionPagos(nombre, { tipo } = {}) {
  const nombreLimpio = normalizarNombreSesion(nombre);
  if (!tablasHibridoState.clientId) {
    tablasHibridoState.pagosSesionError = "Elige un RFC o cliente primero para crear una sesión.";
    return { ok: false, error: tablasHibridoState.pagosSesionError };
  }
  if (!nombreLimpio) {
    tablasHibridoState.pagosSesionError = "Escribe un nombre para la sesión.";
    return { ok: false, error: tablasHibridoState.pagosSesionError };
  }
  const sesiones = listarSesionesPagos();
  const duplicada = sesiones.some(
    (sesion) => normalizarNombreSesion(sesion.nombre).toLowerCase() === nombreLimpio.toLowerCase(),
  );
  if (duplicada) {
    tablasHibridoState.pagosSesionError = "Ya existe una sesión con ese nombre para este RFC.";
    return { ok: false, error: tablasHibridoState.pagosSesionError };
  }
  const sesion = {
    id: `sesion-${sesiones.length + 1}`,
    nombre: nombreLimpio,
    tipo: tipo === "clasificacion" ? "clasificacion" : "sesion",
    rfc: tablasHibridoState.clientId,
  };
  tablasHibridoState.pagosSesiones[tablasHibridoState.clientId] = [...sesiones, sesion];
  tablasHibridoState.pagosSesion = sesion;
  tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  // Reparación H — La sesión nueva no hereda el chat de la anterior:
  // se vacía con la carga (ver limpiarAsistentePagos).
  limpiarAsistentePagos();
  // Fase 2, Paso 10 — El salto de Registro a Detalle apuntaba a los
  // ids del modelo de la sesión anterior: se limpia con la carga.
  tablasHibridoState.pagosOperacionDetalle = null;
  // Fase 2, Paso 11 — La copia recuperable y la confirmación
  // pendiente pertenecen a la sesión anterior: la sesión nueva nace
  // vacía, sin copia que recuperar.
  tablasHibridoState.pagosRestablecerPendiente = false;
  tablasHibridoState.pagosRestablecerCopia = null;
  // Fase 4, Paso 11 — La ventana de Excel apuntaba a los ids del
  // modelo de la sesión anterior: se cierra con la carga.
  tablasHibridoState.pagosExcelModal = null;
  // F2 — La ventana flotante con la tabla apuntaba a los ids del
  // modelo de la sesión anterior: se cierra con la carga.
  tablasHibridoState.pagosRejillaFlotante = null;
  tablasHibridoState.pagosSesionError = "";
  return { ok: true, sesion };
}

// Cambia la sesión activa por una de la lista del RFC activo.
// Cambiar de sesión limpia la carga de la sesión anterior: dos
// sesiones del mismo RFC no comparten ni una fila. La carga no se
// guarda por sesión en esta fase (la persistencia por sesión es la
// Fase 3): al volver a una sesión anterior, su carga ya no está y hay
// que volver a subir el ZIP. Devuelve true si cambió, false si la
// sesión ya era la activa o no existe en este RFC.
export function cambiarSesionPagos(id) {
  if (typeof id !== "string" || !id) return false;
  const activa = tablasHibridoState.pagosSesion;
  if (activa && activa.id === id) return false;
  const sesion = listarSesionesPagos().find((item) => item.id === id);
  if (!sesion) return false;
  tablasHibridoState.pagosSesion = sesion;
  tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  // Reparación H — El chat de Nora pertenece a la sesión anterior:
  // se vacía con la carga (ver limpiarAsistentePagos).
  limpiarAsistentePagos();
  // Fase 2, Paso 10 — El salto de Registro a Detalle apuntaba a los
  // ids del modelo de la sesión anterior: se limpia con la carga.
  tablasHibridoState.pagosOperacionDetalle = null;
  // Fase 2, Paso 11 — La copia recuperable y la confirmación
  // pendiente pertenecen a la sesión anterior: dos sesiones del
  // mismo RFC no comparten ni una fila, tampoco una copia.
  tablasHibridoState.pagosRestablecerPendiente = false;
  tablasHibridoState.pagosRestablecerCopia = null;
  // Fase 4, Paso 11 — La ventana de Excel apuntaba a los ids del
  // modelo de la sesión anterior: se cierra con la carga.
  tablasHibridoState.pagosExcelModal = null;
  // F2 — La ventana flotante con la tabla apuntaba a los ids del
  // modelo de la sesión anterior: se cierra con la carga.
  tablasHibridoState.pagosRejillaFlotante = null;
  // G1 — El overlay de la rejilla apuntaba a los ids del modelo de
  // la sesión anterior: se vacía con la carga.
  limpiarEdicionesRejillaPagos();
  tablasHibridoState.pagosSesionError = "";
  return true;
}

// Fase 2, Paso 6 — Pestañas Detalle y Registro (Catálogo llega
// después). Las cinco pestañas se ven siempre (spec §8: las cuatro
// primeras replican las hojas del Excel, en el mismo orden: Resumen,
// Detalle, Registro, Catálogo; Libro diario llega en la Reparación
// G, Problema 3, como quinta vista del libro derivado de la sesión);
// Detalle, Registro y Resumen están activas en esta fase (Resumen se
// activa en la Fase 4, Paso 4), Catálogo se activa en la Fase 5,
// Paso 3 y Libro diario en la Reparación G (Arreglo B de la Fase 0:
// nunca oculto en silencio). La pestaña activa vive en
// `pagosPestana`. Las tablas de Detalle y Registro se construyen en
// los Pasos 7 y 9, así que en este paso el contenido de la pestaña
// activa es solo su estado vacío: con la jerarquía incompleta queda
// vacía con el motivo del breadcrumb (ya calculado, sin
// recalcularlo), sin carga queda vacía con su motivo, y con carga
// dice cuándo llega su tabla. Nunca se inventan filas. La excepción
// es Catálogo (Fase 5, Paso 3): no se filtra por usuario, RFC ni
// sesión, así que su contenido no depende del breadcrumb ni de la
// carga y se dibuja siempre.

// Las cinco pestañas de Pagos, en el orden del spec §8. `llega`
// vacío significa activa en esta fase; con texto, la pestaña está
// deshabilitada y explica cuándo llega.
const PESTANAS_PAGOS = [
  { clave: "resumen", etiqueta: "Resumen", llega: "" },
  { clave: "detalle", etiqueta: "Detalle", llega: "" },
  { clave: "registro", etiqueta: "Registro", llega: "" },
  { clave: "catalogo", etiqueta: "Catálogo", llega: "" },
  { clave: "libro", etiqueta: "Libro diario", llega: "" },
  // C1 — Los artefactos que crea Nora viven aquí: no se filtran por
  // usuario, RFC ni sesión como el resto de la vista (son de la
  // sesión activa y se guardan en su borrador).
  { clave: "creados", etiqueta: "Creados", llega: "" },
];

// Cambia la pestaña activa de Pagos. Las cinco pueden ser la
// activa (Catálogo se activa en la Fase 5, Paso 3; Libro diario en
// la Reparación G, Problema 3); cualquier otro valor devuelve false
// sin cambiar nada. Devuelve true solo cuando cambia.
export function cambiarPestanaPagos(pestana) {
  if (pestana !== "detalle" && pestana !== "registro" && pestana !== "resumen" && pestana !== "catalogo" && pestana !== "libro" && pestana !== "creados") return false;
  if (tablasHibridoState.pagosPestana === pestana) return false;
  tablasHibridoState.pagosPestana = pestana;
  return true;
}

// Dibuja la barra de pestañas: las cinco se ven, en el orden del
// spec; la activa lleva `is-activa` y `aria-selected="true"`, y las
// que llegan después van deshabilitadas con su motivo visible.
// Función pura: sin estado.
export function renderPestanasPagos(pestanaActiva = "detalle") {
  const activa = pestanaActiva === "registro" || pestanaActiva === "resumen" || pestanaActiva === "catalogo" || pestanaActiva === "libro" || pestanaActiva === "creados" ? pestanaActiva : "detalle";
  const botones = PESTANAS_PAGOS.map((pestana) => {
    if (pestana.llega) {
      return `<button type="button" class="th-pagos-pestana" role="tab" data-th-pagos-pestana="${pestana.clave}" disabled title="${escapeHtml(pestana.llega)}" aria-selected="false">${escapeHtml(pestana.etiqueta)} <small class="th-pagos-pestana-motivo">${escapeHtml(pestana.llega)}</small></button>`;
    }
    const esActiva = pestana.clave === activa;
    return `<button type="button" class="th-pagos-pestana${esActiva ? " is-activa" : ""}" role="tab" data-th-pagos-pestana="${pestana.clave}" aria-selected="${esActiva}">${escapeHtml(pestana.etiqueta)}</button>`;
  }).join("");
  return `<div class="th-pagos-pestanas" role="tablist" data-th-pagos-pestanas aria-label="Vistas de Pagos">${botones}</div>`;
}

// Fase 2, Paso 7 — Columnas y orden de Detalle. Una fila por
// documento del modelo, con: factura (IdDocumento, Serie-Folio),
// complemento que la paga (su UUID), parcialidad, saldo anterior,
// importe pagado, saldo insoluto (el del XML, nunca recalculado: el
// recalculado es la validación V2, no una columna que sustituya al
// dato) y estado derivado (liquidado / con saldo). Orden por
// defecto: por complemento y parcialidad (la parcialidad sin valor
// va al final, porque no se puede ordenar por ella). La moneda del
// documento (monedaDR) vive en el modelo pero no es columna en este
// paso: el plan no la pide y la V8 la comprobará después; si Manuel
// la quiere visible, va en un paso posterior. Las filas llevan
// además los enlaces internos del modelo (id, operacionId,
// complementoId) para que los pasos siguientes puedan marcar la fila
// exacta (validaciones) o saltar a ella (Paso 10); no son columnas.
// Función pura: sin estado.
export function filasDetallePagos(modelo) {
  if (
    !modelo
    || !Array.isArray(modelo.documentos)
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.complementos)
  ) return [];
  const filas = modelo.documentos.map((documento) => {
    const operacion = modelo.operaciones[documento.operacionId] || null;
    const complementoId = operacion && typeof operacion.complementoId === "number"
      ? operacion.complementoId
      : -1;
    const complemento = complementoId >= 0 ? modelo.complementos[complementoId] || null : null;
    return {
      id: documento.id,
      operacionId: documento.operacionId,
      complementoId,
      idDocumento: documento.idDocumento ?? null,
      serie: documento.serie ?? null,
      folio: documento.folio ?? null,
      complementoUuid: complemento ? complemento.uuid ?? null : null,
      numParcialidad: documento.numParcialidad ?? null,
      impSaldoAnt: documento.impSaldoAnt ?? null,
      impPagado: documento.impPagado ?? null,
      impSaldoInsoluto: documento.impSaldoInsoluto ?? null,
      estado: documento.estado ?? null,
    };
  });
  // Orden por defecto del plan: por complemento y parcialidad.
  // Array.prototype.sort es estable: dos documentos del mismo
  // complemento con la misma parcialidad mantienen el orden del
  // modelo (el del XML).
  filas.sort((a, b) => {
    if (a.complementoId !== b.complementoId) return a.complementoId - b.complementoId;
    if (a.numParcialidad == null && b.numParcialidad == null) return 0;
    if (a.numParcialidad == null) return 1;
    if (b.numParcialidad == null) return -1;
    return a.numParcialidad - b.numParcialidad;
  });
  return filas;
}

// Dibuja la tabla de Detalle: una fila por documento, con las siete
// columnas del plan en su orden. Los importes usan el formato de
// moneda del Creador y los valores que faltan se muestran como "—";
// el insoluto es el del XML, nunca el recalculado. Con el resultado
// de V2 (segundo parámetro, opcional), la fila de un documento
// incoherente queda marcada con su diferencia exacta (Fase 2,
// Paso 13). Con el resultado de V3, la fila de un documento con
// error de secuencia queda marcada junto a su parcialidad, y la de
// uno con aviso queda marcada como aviso, no como error (Fase 2,
// Paso 14). Con el resultado de V8, la fila de un documento con
// moneda distinta queda marcada como aviso junto a su factura
// (Fase 2, Paso 19): Detalle no tiene columna de moneda — el plan
// fija siete columnas —, así que la marca vive en la celda de la
// factura, con las dos monedas. Función pura.
// G1 — Marcas V2/V3/V8 de una fila de Detalle, compartidas por la
// tabla de solo lectura y por la rejilla editable: mismo texto, misma
// clase de fila. `mapas` trae los fallos y avisos ya indexados por
// documentoId. Devuelve las tres celdas con marca (factura, parcialidad,
// insoluto) y la clase de la fila ("", "is-error" o "is-aviso").
function marcasFilaDetallePagos(fila, mapas) {
  const serieFolio = [fila.serie, fila.folio].filter((parte) => parte != null && parte !== "").join("-");
  const facturaBase = fila.idDocumento == null
    ? (serieFolio || "—")
    : (serieFolio ? `${fila.idDocumento} (${serieFolio})` : fila.idDocumento);
  // Fase 2, Paso 19 — El documento con moneda distinta en V8 se
  // marca en su fila como aviso junto a la factura, con las dos
  // monedas: Detalle no tiene columna de moneda, así que la marca
  // vive aquí y no añade ninguna columna. La regla señala la fila
  // exacta, no solo un conteo.
  const avisoV8 = mapas.avisosV8.get(fila.id) || null;
  const marcaV8 = avisoV8
    ? (avisoV8.motivo === "moneda-distinta-pago"
      ? `V8: aviso — moneda ${avisoV8.monedaDocumento} distinta de la del pago (${avisoV8.monedaPago})`
      : `V8: aviso — moneda ${avisoV8.monedaDocumento} distinta de la de otros documentos del pago`)
    : "";
  const factura = marcaV8
    ? `${escapeHtml(facturaBase)} <small class="th-pagos-validacion">${escapeHtml(marcaV8)}</small>`
    : escapeHtml(facturaBase);
  const parcialidadBase = fila.numParcialidad == null ? "—" : String(fila.numParcialidad);
  // Fase 2, Paso 14 — El documento con error de secuencia en V3
  // se marca en su fila junto a la parcialidad, y el que solo
  // tiene un aviso (la secuencia empieza después de la 1) queda
  // marcado como aviso, no como error: la parcialidad que falta
  // puede estar en otra sesión. La regla señala la fila exacta,
  // no solo un conteo.
  const falloV3 = mapas.fallosV3.get(fila.id) || null;
  const avisoV3 = mapas.avisosV3.get(fila.id) || null;
  const marcaV3 = falloV3
    ? (falloV3.motivo === "repetida"
      ? `V3: parcialidad ${falloV3.numParcialidad} repetida`
      : falloV3.motivo === "salto"
        ? `V3: salto — falta la parcialidad ${falloV3.numParcialidadEsperada}`
        : `V3: el saldo anterior ${fmtCell(falloV3.saldoAnt)} no continúa el insoluto de la parcialidad ${falloV3.numParcialidad - 1} (${fmtCell(falloV3.insolutoAnterior)}); diferencia ${fmtCell(falloV3.diferencia)}`)
    : (avisoV3
      ? `V3: aviso — empieza en la parcialidad ${avisoV3.numParcialidad}; la 1 puede estar en otra sesión`
      : "");
  const parcialidad = marcaV3
    ? `${escapeHtml(parcialidadBase)} <small class="th-pagos-validacion">${escapeHtml(marcaV3)}</small>`
    : escapeHtml(parcialidadBase);
  // Fase 2, Paso 13 — El documento incoherente en V2 se marca en
  // su fila con la diferencia exacta, junto al insoluto: la regla
  // señala la fila exacta, no solo un conteo. La celda sigue
  // mostrando el insoluto del XML, nunca el recalculado: V2 marca,
  // no corrige.
  const falloV2 = mapas.fallosV2.get(fila.id) || null;
  const insoluto = falloV2
    ? `${escapeHtml(fmtCell(fila.impSaldoInsoluto))} <small class="th-pagos-validacion">V2: anterior menos pagado es ${escapeHtml(fmtCell(falloV2.insolutoEsperado))}; diferencia ${escapeHtml(fmtCell(falloV2.diferencia))}</small>`
    : escapeHtml(fmtCell(fila.impSaldoInsoluto));
  const claseFila = (falloV2 || falloV3) ? "is-error" : ((avisoV3 || avisoV8) ? "is-aviso" : "");
  return { factura, parcialidad, insoluto, claseFila };
}

function mapasValidacionesDetallePagos({ v2 = null, v3 = null, v8 = null } = {}) {
  return {
    fallosV2: new Map(
      (v2 && Array.isArray(v2.fallos) ? v2.fallos : []).map((fallo) => [fallo.documentoId, fallo]),
    ),
    fallosV3: new Map(
      (v3 && Array.isArray(v3.fallos) ? v3.fallos : []).map((fallo) => [fallo.documentoId, fallo]),
    ),
    avisosV3: new Map(
      (v3 && Array.isArray(v3.avisos) ? v3.avisos : []).map((aviso) => [aviso.documentoId, aviso]),
    ),
    avisosV8: new Map(
      (v8 && Array.isArray(v8.avisos) ? v8.avisos : []).map((aviso) => [aviso.documentoId, aviso]),
    ),
  };
}

export function renderTablaDetallePagos(filas, { v2 = null, v3 = null, v8 = null } = {}) {
  const lista = Array.isArray(filas) ? filas : [];
  const encabezados = ["Factura", "Complemento", "Parcialidad", "Saldo anterior", "Importe pagado", "Saldo insoluto", "Estado"];
  const head = `<thead><tr>${encabezados.map((etiqueta) => `<th>${escapeHtml(etiqueta)}</th>`).join("")}</tr></thead>`;
  const mapas = mapasValidacionesDetallePagos({ v2, v3, v8 });
  const cuerpo = lista.map((fila) => {
    const marcas = marcasFilaDetallePagos(fila, mapas);
    const claseFila = marcas.claseFila ? ` class="${marcas.claseFila}"` : "";
    return `<tr${claseFila}><td>${marcas.factura}</td><td>${escapeHtml(fila.complementoUuid ?? "—")}</td><td>${marcas.parcialidad}</td><td>${escapeHtml(fmtCell(fila.impSaldoAnt))}</td><td>${escapeHtml(fmtCell(fila.impPagado))}</td><td>${marcas.insoluto}</td><td>${escapeHtml(fila.estado ?? "—")}</td></tr>`;
  }).join("");
  return `<table class="th-pagos-detalle" data-th-pagos-detalle>${head}<tbody>${cuerpo}</tbody></table>`;
}

// ---------- G1 — Rejilla editable de Detalle (tipo Genspark) ----------
//
// La pestaña Detalle es la rejilla: las mismas 7 columnas y las mismas
// marcas V2/V3/V8 que la tabla de solo lectura, con la barra de
// herramientas y la barra de fórmulas del prototipo, la franja de
// estado y la píldora de exportación. Solo D (impSaldoAnt) y E
// (impPagado) se editan; F (insoluto) es el efectivo recalculado y G
// (estado) se re-deriva de él. Las ediciones viven en el overlay, no
// en el modelo: la celda muestra el texto crudo editado (y la marca
// de no válido) mientras el modelo efectivo lleva su valor.

const TITULOS_REJILLA_PAGOS = ["Factura", "Complemento", "Parcialidad", "Saldo anterior", "Importe pagado", "Saldo insoluto", "Estado"];

// Texto plano de una celda: lo que copian el TSV y el rellenar, lo que
// muestra la barra de fórmulas y con lo que arranca el editor. En D y
// E, el texto crudo del overlay si hay edición; si no, el número tal
// cual (sin formato de moneda: "$1,000.00" no se puede volver a pegar
// como importe). En F, el insoluto efectivo tal cual. Función pura.
export function textoCeldaRejillaPagos(fila, columna, ediciones) {
  if (!fila) return "";
  if (columna === 0) {
    const serieFolio = [fila.serie, fila.folio].filter((parte) => parte != null && parte !== "").join("-");
    if (fila.idDocumento == null) return serieFolio || "—";
    return serieFolio ? `${fila.idDocumento} (${serieFolio})` : fila.idDocumento;
  }
  if (columna === 1) return fila.complementoUuid ?? "—";
  if (columna === 2) return fila.numParcialidad == null ? "—" : String(fila.numParcialidad);
  if (columna === 3 || columna === 4) {
    const campo = columna === 3 ? "impSaldoAnt" : "impPagado";
    const crudo = ediciones?.documentos?.[fila.id]?.[campo];
    if (crudo !== undefined) return String(crudo);
    const valor = columna === 3 ? fila.impSaldoAnt : fila.impPagado;
    return valor == null ? "" : String(valor);
  }
  if (columna === 5) return fila.impSaldoInsoluto == null ? "" : String(fila.impSaldoInsoluto);
  return fila.estado ?? "—";
}

// Píldora de estado de exportación en el toolbar de la rejilla: lista
// cuando ninguna regla V1–V8 tiene errores ni avisos sobre el modelo
// efectivo y ninguna celda editada trae un importe no válido; con
// observaciones en caso contrario. Función pura.
export function renderPildoraExportacionRejilla(validaciones, invalidas = 0) {
  const reglas = Array.isArray(validaciones?.reglas) ? validaciones.reglas : [];
  const observaciones = reglas.reduce((total, regla) => total + (regla?.conError || 0) + (regla?.conAviso || 0), 0);
  if (observaciones > 0 || (invalidas || 0) > 0) {
    return `<span class="th-rejilla-export is-pendiente" data-th-rejilla-export><span class="th-rejilla-export-dot" aria-hidden="true"></span>Con observaciones V1–V8</span>`;
  }
  return `<span class="th-rejilla-export is-ok" data-th-rejilla-export><span class="th-rejilla-export-dot" aria-hidden="true"></span>Lista para exportar</span>`;
}

// Franja de estado bajo la rejilla: operaciones visibles, total pagado
// e insoluto efectivos, e incidencias V1–V8 sobre el modelo efectivo
// (más las celdas con importe no válido, que no son una regla). Función pura.
export function renderFranjaEstadoRejilla(filas, validaciones, invalidas = 0, marcas = 0) {
  const lista = Array.isArray(filas) ? filas : [];
  let totalPagado = 0;
  let totalInsoluto = 0;
  for (const fila of lista) {
    if (Number.isFinite(fila?.impPagado)) totalPagado += fila.impPagado;
    if (Number.isFinite(fila?.impSaldoInsoluto)) totalInsoluto += fila.impSaldoInsoluto;
  }
  const reglas = Array.isArray(validaciones?.reglas) ? validaciones.reglas : [];
  const incidencias = reglas.reduce((total, regla) => total + (regla?.conError || 0) + (regla?.conAviso || 0), 0);
  const incidenciasHtml = incidencias === 0
    ? `<span class="th-rejilla-estado-ok">✓ Validaciones V1–V8 sin observaciones</span>`
    : `<span class="th-rejilla-estado-issues">${incidencias} observación${incidencias === 1 ? "" : "es"} V1–V8</span>`;
  const invalidasHtml = (invalidas || 0) > 0
    ? ` <span class="th-rejilla-estado-issues">${invalidas} celda${invalidas === 1 ? "" : "s"} con importe no válido</span>`
    : "";
  // G3 — Filas marcadas por Nora en esta hoja, con su botón para
  // quitarlas (una sola entrada en la pila compartida).
  const marcasHtml = (marcas || 0) > 0
    ? ` <span class="th-rejilla-estado-marcas">${marcas} fila${marcas === 1 ? "" : "s"} marcada${marcas === 1 ? "" : "s"} por Nora</span> <button type="button" class="th-rejilla-boton th-rejilla-boton-mini" data-th-rejilla-quitar-marcas title="Quitar las marcas de Nora de esta hoja">Quitar marcas</button>`
    : "";
  return `<div class="th-rejilla-estado" data-th-rejilla-estado><span>Operaciones: <b>${lista.length}</b></span><span>Total pagado: <b>${escapeHtml(fmtCell(totalPagado))}</b></span><span>Saldo insoluto: <b>${escapeHtml(fmtCell(totalInsoluto))}</b></span>${incidenciasHtml}${invalidasHtml}${marcasHtml}</div>`;
}

// G1 — Filas visibles de Detalle (modelo efectivo + salto de
// Registro + filtro por estado), las mismas que dibuja la rejilla.
// Sin carga lista no hay filas. La usan el render de Detalle, el
// repintado del workspace (para sincronizar la rejilla antes del
// panel) y los manejadores de la rejilla.
function filasDetalleVisiblesPagos() {
  const carga = tablasHibridoState.pagosCarga;
  if (!carga || carga.estado !== "lista" || !carga.modelo) return [];
  const efectivo = modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
  const filas = filtrarFilasDetallePorOperacion(filasDetallePagos(efectivo), tablasHibridoState.pagosOperacionDetalle);
  return filtrarFilasDetallePagos(filas, tablasHibridoState.pagosFiltroDetalle);
}

// G2 — Pila COMPARTIDA de deshacer/rehacer y registro de cambios
// compartido entre Detalle y Registro (como el prototipo: "deshacer
// compartido", entradas con su hoja). El overlay ya es uno solo; las
// pilas y el registro son los mismos arrays en los dos estados, así
// que deshacer en una pestaña restaura el overlay entero (documentos
// y operaciones) y la otra pestaña lo ve al repintar. La pila
// compartida es posible SIN reescribir el motor: `guardarHistorial`
// y `deshacer`/`rehacer` operan sobre los arrays del estado que
// reciben, y el overlay restaurado es el mismo objeto vivo. Si solo
// existe una rejilla no hay nada que vincular; si existen las dos y
// cada una trae sus propios arrays, manda el que tenga entradas (el
// otro estaba vacío) y, si los dos tienen, mandan los de Detalle
// (la pestaña por defecto): las entradas de Registro que se pierdan
// en ese caso extremo ya estaban en el overlay restaurado, no en la
// pila. Decisión documentada, no desviación: la pila es compartida.
function vincularHistorialRejillasPagos() {
  const detalle = tablasHibridoState.pagosRejilla;
  const registro = tablasHibridoState.pagosRejillaRegistro;
  if (!detalle || !registro) return;
  if (detalle.deshacer === registro.deshacer && detalle.registro === registro.registro) return;
  const detalleTiene = (detalle.deshacer?.length || 0) + (detalle.registro?.length || 0);
  const registroTiene = (registro.deshacer?.length || 0) + (registro.registro?.length || 0);
  const canonico = registroTiene > 0 && detalleTiene === 0 ? registro : detalle;
  registro.deshacer = canonico.deshacer;
  registro.rehacer = canonico.rehacer;
  registro.registro = canonico.registro;
  detalle.deshacer = canonico.deshacer;
  detalle.rehacer = canonico.rehacer;
  detalle.registro = canonico.registro;
}

// Sincroniza el estado de la sesión de edición con las filas visibles
// (filtro, salto o carga nueva): lo crea si no existe y re-apunta el
// overlay vivo si cambió de referencia (restauración del borrador),
// descartando entonces el historial, que pertenecía al overlay
// anterior. Devuelve el estado de la rejilla.
function sincronizarRejillaDetallePagos(filas) {
  const ids = (Array.isArray(filas) ? filas : []).map((fila) => fila?.id);
  if (!tablasHibridoState.pagosRejilla) {
    tablasHibridoState.pagosRejilla = crearEstadoRejilla({
      idsFila: ids,
      overlay: tablasHibridoState.pagosEdicionesRejilla,
      hoja: "Detalle",
    });
    vincularHistorialRejillasPagos();
    return tablasHibridoState.pagosRejilla;
  }
  const rejilla = tablasHibridoState.pagosRejilla;
  sincronizarFilasRejilla(rejilla, ids);
  if (rejilla.overlay !== tablasHibridoState.pagosEdicionesRejilla) {
    rejilla.overlay = tablasHibridoState.pagosEdicionesRejilla;
    // G2 — El historial es compartido con Registro: se vacía EN SU
    // SITIO (sin reasignar el array), para que la otra rejilla siga
    // viendo la misma pila vacía en vez de una pila vieja huérfana.
    rejilla.deshacer.length = 0;
    rejilla.rehacer.length = 0;
  }
  vincularHistorialRejillasPagos();
  return rejilla;
}

// G2 — Filas visibles de Registro (modelo efectivo, orden fechaPago
// descendente de filasRegistroPagos), las mismas que dibuja la
// rejilla. Sin carga lista no hay filas. La usan el render de
// Registro, el repintado del workspace (para sincronizar la rejilla
// antes del panel) y los manejadores de la rejilla.
function filasRegistroVisiblesPagos() {
  const carga = tablasHibridoState.pagosCarga;
  if (!carga || carga.estado !== "lista" || !carga.modelo) return [];
  const efectivo = modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
  return filasRegistroPagos(efectivo);
}

// G2 — Sincroniza el estado de la sesión de edición de Registro,
// espejo de la de Detalle con las columnas A–H de Registro. El
// overlay es el mismo objeto vivo y el historial se vincula al
// compartido (ver vincularHistorialRejillasPagos).
function sincronizarRejillaRegistroPagos(filas) {
  const ids = (Array.isArray(filas) ? filas : []).map((fila) => fila?.id);
  if (!tablasHibridoState.pagosRejillaRegistro) {
    tablasHibridoState.pagosRejillaRegistro = crearEstadoRejilla({
      idsFila: ids,
      columnas: COLUMNAS_REJILLA_REGISTRO,
      overlay: tablasHibridoState.pagosEdicionesRejilla,
      hoja: "Registro",
    });
    vincularHistorialRejillasPagos();
    return tablasHibridoState.pagosRejillaRegistro;
  }
  const rejilla = tablasHibridoState.pagosRejillaRegistro;
  sincronizarFilasRejilla(rejilla, ids);
  if (rejilla.overlay !== tablasHibridoState.pagosEdicionesRejilla) {
    rejilla.overlay = tablasHibridoState.pagosEdicionesRejilla;
    rejilla.deshacer.length = 0;
    rejilla.rehacer.length = 0;
  }
  vincularHistorialRejillasPagos();
  return rejilla;
}

// G2 — La rejilla de la pestaña activa (Detalle o Registro), o null
// en las demás pestañas. La usan los manejadores para no duplicar el
// bloque de la toolbar, el teclado y el portapapeles por pestaña.
function rejillaActivaPagos() {
  if (tablasHibridoState.pagosPestana === "registro") return tablasHibridoState.pagosRejillaRegistro;
  if (tablasHibridoState.pagosPestana === "detalle") return tablasHibridoState.pagosRejilla;
  return null;
}

// G2 — Filas visibles de la rejilla activa, en el orden que muestra
// la tabla. Es lo que leen los manejadores para traducir (fila,
// columna) a documento u operación y para copiar, pegar y rellenar.
function filasVisiblesRejillaActivaPagos() {
  return tablasHibridoState.pagosPestana === "registro"
    ? filasRegistroVisiblesPagos()
    : filasDetalleVisiblesPagos();
}

// Dibuja la rejilla de Detalle: toolbar, barra de fórmulas, tabla
// editable con las 7 columnas, barra de edición móvil y franja de
// estado. `filas` son las de Detalle sobre el modelo efectivo, ya
// filtradas; `validaciones` es el resultado sobre ese mismo modelo;
// `ediciones` es el overlay; `rejilla` es el estado de la sesión de
// edición (selección, edición abierta, historial). Función pura salvo
// la lectura del estado de la sesión de edición, que recibe explícito.
export function renderRejillaDetallePagos({ filas = [], v2 = null, v3 = null, v8 = null, validaciones = null, ediciones = null, rejilla = null } = {}) {
  const lista = Array.isArray(filas) ? filas : [];
  const overlay = ediciones ?? { documentos: {}, operaciones: {} };
  const mapas = mapasValidacionesDetallePagos({ v2, v3, v8 });
  // G3 — Celda del salto por referencia (flash) y marcas de esta
  // hoja, para el cuerpo de la tabla.
  const flash = tablasHibridoState.pagosSaltoFlash;
  const sel = rejilla?.seleccion ?? { r1: 0, c1: 0, r2: 0, c2: 0 };
  const selR1 = Math.min(sel.r1, sel.r2);
  const selR2 = Math.max(sel.r1, sel.r2);
  const selC1 = Math.min(sel.c1, sel.c2);
  const selC2 = Math.max(sel.c1, sel.c2);
  const activaR = sel.r2;
  const activaC = sel.c2;
  const invalidas = contarEdicionesInvalidas(overlay);
  const puedeDeshacer = rejilla ? puedeDeshacerRejilla(rejilla) : false;
  const puedeRehacer = rejilla ? puedeRehacerRejilla(rejilla) : false;
  const hayFilas = lista.length > 0;
  const filaActiva = hayFilas ? lista[Math.max(0, Math.min(lista.length - 1, activaR))] || null : null;
  const activaEditable = Boolean(filaActiva) && activaC >= 3 && activaC <= 4;
  const textoFx = filaActiva ? textoCeldaRejillaPagos(filaActiva, activaC, overlay) : "";
  const nombreColumnaActiva = TITULOS_REJILLA_PAGOS[activaC] || "";
  const toolbar = `
    <div class="th-rejilla-toolbar" role="toolbar" aria-label="Herramientas de edición de Detalle">
      <button type="button" class="th-rejilla-boton" data-th-rejilla-deshacer${puedeDeshacer ? "" : " disabled"} title="Deshacer (Ctrl+Z)">Deshacer</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-rehacer${puedeRehacer ? "" : " disabled"} title="Rehacer (Ctrl+Y)">Rehacer</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-cortar${hayFilas ? "" : " disabled"} title="Cortar (Ctrl+X)">Cortar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-copiar${hayFilas ? "" : " disabled"} title="Copiar (Ctrl+C)">Copiar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-pegar${hayFilas ? "" : " disabled"} title="Pegar (Ctrl+V)">Pegar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-limpiar${hayFilas ? "" : " disabled"} title="Borrar contenido de la selección (Supr)">Limpiar</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-rellenar${hayFilas ? "" : " disabled"} title="Rellenar hacia abajo: copia la primera fila de la selección a las demás (Ctrl+D)">Rellenar ↓</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-pantalla title="Pantalla completa">Pantalla completa</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton is-primario" data-th-rejilla-enviar-nora${hayFilas ? "" : " disabled"} title="Enviar la selección actual a Nora">Enviar a Nora</button>
      <span class="th-rejilla-export-wrap">${renderPildoraExportacionRejilla(validaciones, invalidas)}</span>
    </div>`;
  const fxbar = `
    <div class="th-rejilla-fxbar">
      <span class="th-rejilla-namebox" data-th-rejilla-namebox>${escapeHtml(hayFilas ? etiquetaRango(sel) : "—")}</span>
      <span class="th-rejilla-fx" aria-hidden="true">fx</span>
      <input class="th-rejilla-fx-input" data-th-rejilla-fx type="text" aria-label="Contenido de la celda activa" value="${escapeHtml(textoFx)}"${activaEditable ? "" : " readonly"}>
      <button type="button" class="th-rejilla-fx-aplicar" data-th-rejilla-fx-aplicar${activaEditable ? "" : " disabled"}>Aplicar ↵</button>
    </div>`;
  const letras = `<tr class="th-rejilla-letras"><th class="th-rejilla-esquina" aria-hidden="true"></th>${["A", "B", "C", "D", "E", "F", "G"].map((letra) => `<th>${letra}</th>`).join("")}</tr>`;
  const titulos = `<tr class="th-rejilla-titulos"><th class="th-rejilla-esquina" aria-hidden="true"></th>${TITULOS_REJILLA_PAGOS.map((titulo) => `<th>${escapeHtml(titulo)}</th>`).join("")}</tr>`;
  const cuerpo = lista.map((fila, r) => {
    const marcas = marcasFilaDetallePagos(fila, mapas);
    // G3 — Fila marcada por Nora (distintivo ◆ en el número de fila)
    // y documento con pin de insoluto recalculado (la celda F ya
    // trae el valor de la fórmula desde el modelo efectivo: aquí
    // solo se añade la nota de que fue aceptado en Nora).
    const marcada = hayMarcaOverlay(overlay, "documentos", fila.id);
    const conPin = hayPinInsoluto(overlay, fila.id);
    const claseFila = [marcas.claseFila, marcada ? "is-marcada" : ""].filter(Boolean).join(" ");
    const insolutoHtml = conPin
      ? `${marcas.insoluto} <small class="th-pagos-validacion">Insoluto recalculado: anterior − pagado (aceptado en Nora)</small>`
      : marcas.insoluto;
    const celdas = [0, 1, 2, 3, 4, 5, 6].map((c) => {
      const enSeleccion = r >= selR1 && r <= selR2 && c >= selC1 && c <= selC2;
      const esActiva = r === activaR && c === activaC;
      const clases = ["th-rejilla-celda"];
      if (c >= 3 && c <= 5) clases.push("is-num");
      if (enSeleccion) clases.push("in-sel");
      if (esActiva) clases.push("active-cell");
      if (flash && flash.hoja === "Detalle" && flash.fila === r && flash.columna === c) clases.push("is-salto");
      let contenido = "";
      let tituloCelda = "";
      if (c === 0) contenido = marcas.factura;
      else if (c === 1) contenido = escapeHtml(fila.complementoUuid ?? "—");
      else if (c === 2) contenido = marcas.parcialidad;
      else if (c === 5) contenido = insolutoHtml;
      else if (c === 6) contenido = escapeHtml(fila.estado ?? "—");
      else {
        const campo = c === 3 ? "impSaldoAnt" : "impPagado";
        const crudo = overlay?.documentos?.[fila.id]?.[campo];
        if (crudo !== undefined) {
          const valido = validarImporteExcelModal(crudo).valido;
          if (valido) clases.push("is-editada");
          else clases.push("is-invalida");
          contenido = escapeHtml(String(crudo));
          tituloCelda = valido ? "Editada en esta sesión" : "Importe no válido: debe ser un número mayor o igual a cero";
        } else {
          contenido = escapeHtml(fmtCell(c === 3 ? fila.impSaldoAnt : fila.impPagado));
        }
      }
      const editando = rejilla?.edicion && rejilla.edicion.fila === r && rejilla.edicion.columna === c;
      if (editando) {
        const inicial = rejilla.edicion.inicial;
        const valorEditor = inicial != null ? String(inicial) : textoCeldaRejillaPagos(fila, c, overlay);
        contenido = `<input class="th-rejilla-editor" data-th-rejilla-editor type="text" value="${escapeHtml(valorEditor)}" aria-label="Editar ${direccionCelda(r, c)}">`;
      }
      const activaAttr = esActiva ? ` tabindex="0" data-th-rejilla-activa` : "";
      const tituloAttr = tituloCelda ? ` title="${escapeHtml(tituloCelda)}"` : "";
      const ariaLabel = `${direccionCelda(r, c)} · ${TITULOS_REJILLA_PAGOS[c]}: ${escapeHtml(textoCeldaRejillaPagos(fila, c, overlay) || "—")}`;
      return `<td data-th-rejilla-r="${r}" data-th-rejilla-c="${c}" class="${clases.join(" ")}"${activaAttr}${tituloAttr} aria-label="${ariaLabel}">${contenido}</td>`;
    }).join("");
    return `<tr${claseFila ? ` class="${claseFila}"` : ""}><th class="th-rejilla-numfila">${r + 2}${marcada ? ` <span class="th-rejilla-marca" title="Fila marcada por Nora">◆</span>` : ""}</th>${celdas}</tr>`;
  }).join("");
  const tabla = `
    <div class="th-rejilla-scroll" data-th-rejilla-scroll>
      <table class="th-pagos-detalle th-rejilla" data-th-pagos-detalle data-th-rejilla aria-label="Detalle de Pagos 2.0 editable">
        <thead>${letras}${titulos}</thead>
        <tbody>${cuerpo}</tbody>
      </table>
    </div>`;
  const editbar = `
    <div class="th-rejilla-editbar" data-th-rejilla-editbar>
      <span data-th-rejilla-eb-addr>${escapeHtml(hayFilas ? `${etiquetaRango(sel)} · ${nombreColumnaActiva}` : "—")}</span>
      <button type="button" data-th-rejilla-eb-editar${activaEditable ? "" : " disabled"}>Editar celda</button>
      <button type="button" data-th-rejilla-eb-enviar${hayFilas ? "" : " disabled"}>Enviar selección a Nora</button>
    </div>`;
  const franja = renderFranjaEstadoRejilla(lista, validaciones, invalidas, contarMarcasOverlayHoja(overlay, "documentos"));
  const historial = renderHistorialCambiosRejilla(rejilla);
  return `<div class="th-rejilla" data-th-rejilla-bloque>${toolbar}${fxbar}${tabla}${editbar}${franja}${historial}</div>`;
}

// G2 — Hora corta (HH:MM:SS local) de una entrada del registro de
// cambios, que guarda la hora en ISO. Sin Intl disponible, la hora
// UTC del ISO.
function horaCortaHistorial(iso) {
  try {
    return new Date(iso).toLocaleTimeString("es-MX", { hour12: false });
  } catch {
    return String(iso ?? "").slice(11, 19) || "—";
  }
}

// G2 — Bloque plegable "Historial de cambios" bajo la franja de
// estado de la rejilla (Detalle y Registro lo comparten: el registro
// es el mismo en las dos, con su hoja por entrada). Solo lectura del
// log del motor, no un segundo estado: hora, hoja, celda, valor
// anterior → valor nuevo y etiqueta de la acción, en el orden en que
// ocurrieron (la más reciente primero). El botón "Deshacer" solo
// está en la entrada que es la cima de la pila compartida (la única
// que el motor puede deshacer: deshacer es por pila, no por entrada);
// las demás entradas no llevan botón. Sin entradas, el motivo.
export function renderHistorialCambiosRejilla(rejilla) {
  const entradas = Array.isArray(rejilla?.registro) ? rejilla.registro : [];
  const deshacer = Array.isArray(rejilla?.deshacer) ? rejilla.deshacer : [];
  const accionTop = deshacer.length ? (deshacer[deshacer.length - 1]?.etiqueta ?? "") : "";
  let yaConBoton = false;
  const items = entradas.map((entrada) => {
    const hora = horaCortaHistorial(entrada?.hora);
    const hoja = entrada?.hoja ?? "Detalle";
    const celda = entrada?.celda || "—";
    const tieneCambio = entrada?.anterior !== null && entrada?.anterior !== undefined
      || entrada?.nuevo !== null && entrada?.nuevo !== undefined;
    const cambio = tieneCambio
      ? `${escapeHtml(entrada?.anterior == null ? "(vacío)" : String(entrada.anterior))} → ${escapeHtml(entrada?.nuevo == null || String(entrada.nuevo).trim() === "" ? "(vacío)" : String(entrada.nuevo))}`
      : escapeHtml(entrada?.texto ?? "");
    const esTop = Boolean(accionTop) && entrada?.accion === accionTop && !yaConBoton;
    if (esTop) yaConBoton = true;
    const boton = esTop
      ? ` <button type="button" class="th-rejilla-historial-deshacer" data-th-rejilla-historial-deshacer title="Deshacer esta acción">Deshacer</button>`
      : "";
    return `<li><span class="th-rejilla-historial-hora">${escapeHtml(hora)}</span> <span class="th-rejilla-historial-hoja">${escapeHtml(hoja)}</span> <strong>${escapeHtml(celda)}</strong> <span>${cambio}</span> <span class="th-rejilla-historial-etiqueta">${escapeHtml(entrada?.etiqueta ?? "")}</span>${boton}</li>`;
  }).join("");
  const cuerpo = entradas.length
    ? `<p class="th-rejilla-historial-nota">Solo la última acción se puede deshacer: la pila es compartida entre Detalle y Registro.</p><ul class="th-rejilla-historial-lista">${items}</ul>`
    : `<p class="th-rejilla-historial-nota">Todavía no hay cambios en esta sesión.</p>`;
  return `<details class="th-rejilla-historial" data-th-rejilla-historial><summary>Historial de cambios (${entradas.length})</summary>${cuerpo}</details>`;
}

const TITULOS_REJILLA_REGISTRO = ["Fecha de pago", "Forma de pago", "Moneda", "Monto", "Número de operación", "Banco", "Cuenta ordenante", "Cuenta beneficiaria"];

// G2 — Texto plano de una celda de Registro: lo que copian el TSV y
// el rellenar, lo que muestra la barra de fórmulas y con lo que
// arranca el editor. En D (monto) y F (banco), el texto crudo del
// overlay si hay edición; si no, el valor tal cual (el monto sin
// formato de moneda: "$1,000.00" no se puede volver a pegar como
// importe). Las cuentas van enmascaradas, como en la tabla. Función pura.
export function textoCeldaRejillaRegistroPagos(fila, columna, ediciones) {
  if (!fila) return "";
  if (columna === 0) return fila.fechaPago ?? "—";
  if (columna === 1) {
    if (fila.formaPago == null) return "—";
    const nombre = nombreFormaPago(fila.formaPago);
    return nombre ? `${fila.formaPago} — ${nombre}` : String(fila.formaPago);
  }
  if (columna === 2) return fila.moneda ?? "—";
  if (columna === 3) {
    const crudo = ediciones?.operaciones?.[fila.id]?.monto;
    if (crudo !== undefined) return String(crudo);
    return fila.monto == null ? "" : String(fila.monto);
  }
  if (columna === 4) return fila.numOperacion == null || fila.numOperacion === "" ? "Ver documentos" : String(fila.numOperacion);
  if (columna === 5) {
    const crudo = ediciones?.operaciones?.[fila.id]?.nomBancoOrdExt;
    if (crudo !== undefined) return String(crudo);
    return fila.nomBancoOrdExt ?? "—";
  }
  if (columna === 6) return enmascararCuenta(fila.ctaOrdenante) ?? "—";
  return enmascararCuenta(fila.ctaBeneficiario) ?? "—";
}

// G2 — Franja de estado bajo la rejilla de Registro: operaciones
// visibles, total pagado efectivo e incidencias V1–V8 sobre el
// modelo efectivo (más las celdas con importe no válido). Sin saldo
// insoluto: es de Detalle, no de Registro. Función pura.
export function renderFranjaEstadoRejillaRegistro(filas, validaciones, invalidas = 0, marcas = 0) {
  const lista = Array.isArray(filas) ? filas : [];
  let totalPagado = 0;
  for (const fila of lista) {
    if (Number.isFinite(fila?.monto)) totalPagado += fila.monto;
  }
  const reglas = Array.isArray(validaciones?.reglas) ? validaciones.reglas : [];
  const incidencias = reglas.reduce((total, regla) => total + (regla?.conError || 0) + (regla?.conAviso || 0), 0);
  const incidenciasHtml = incidencias === 0
    ? `<span class="th-rejilla-estado-ok">✓ Validaciones V1–V8 sin observaciones</span>`
    : `<span class="th-rejilla-estado-issues">${incidencias} observación${incidencias === 1 ? "" : "es"} V1–V8</span>`;
  const invalidasHtml = (invalidas || 0) > 0
    ? ` <span class="th-rejilla-estado-issues">${invalidas} celda${invalidas === 1 ? "" : "s"} con importe no válido</span>`
    : "";
  // G3 — Igual que en Detalle: filas marcadas por Nora en Registro,
  // con su botón para quitarlas.
  const marcasHtml = (marcas || 0) > 0
    ? ` <span class="th-rejilla-estado-marcas">${marcas} fila${marcas === 1 ? "" : "s"} marcada${marcas === 1 ? "" : "s"} por Nora</span> <button type="button" class="th-rejilla-boton th-rejilla-boton-mini" data-th-rejilla-quitar-marcas title="Quitar las marcas de Nora de esta hoja">Quitar marcas</button>`
    : "";
  return `<div class="th-rejilla-estado" data-th-rejilla-estado><span>Operaciones: <b>${lista.length}</b></span><span>Total pagado: <b>${escapeHtml(fmtCell(totalPagado))}</b></span>${incidenciasHtml}${invalidasHtml}${marcasHtml}</div>`;
}

// G2 — Dibuja la rejilla de Registro: mismo motor que Detalle (misma
// toolbar, barra de fórmulas, franja, historial y barra de edición
// móvil), con las 8 columnas A–H de renderTablaRegistroPagos y las
// mismas marcas V1/V4/V6/V7. `filas` son las de Registro sobre el
// modelo efectivo; `validaciones` es el resultado sobre ese mismo
// modelo; `ediciones` es el overlay; `rejilla` es el estado de la
// sesión de edición de Registro. El número de operación sigue siendo
// el botón del salto a Detalle (Paso 10): el salto no es una celda
// editable y el clic en el botón cambia de pestaña como antes. Las
// cuentas se muestran enmascaradas y no se editan. Función pura
// salvo la lectura del estado de la sesión de edición, que recibe
// explícito.
export function renderRejillaRegistroPagos({ filas = [], v1 = null, v4 = null, v6 = null, v7 = null, validaciones = null, ediciones = null, rejilla = null } = {}) {
  const lista = Array.isArray(filas) ? filas : [];
  const overlay = ediciones ?? { documentos: {}, operaciones: {} };
  // G3 — Celda del salto por referencia (flash).
  const flash = tablasHibridoState.pagosSaltoFlash;
  const sel = rejilla?.seleccion ?? { r1: 0, c1: 0, r2: 0, c2: 0 };
  const selR1 = Math.min(sel.r1, sel.r2);
  const selR2 = Math.max(sel.r1, sel.r2);
  const selC1 = Math.min(sel.c1, sel.c2);
  const selC2 = Math.max(sel.c1, sel.c2);
  const activaR = sel.r2;
  const activaC = sel.c2;
  const invalidas = contarEdicionesInvalidas(overlay);
  const puedeDeshacer = rejilla ? puedeDeshacerRejilla(rejilla) : false;
  const puedeRehacer = rejilla ? puedeRehacerRejilla(rejilla) : false;
  const hayFilas = lista.length > 0;
  const filaActiva = hayFilas ? lista[Math.max(0, Math.min(lista.length - 1, activaR))] || null : null;
  const activaEditable = Boolean(filaActiva) && (activaC === 3 || activaC === 5);
  const textoFx = filaActiva ? textoCeldaRejillaRegistroPagos(filaActiva, activaC, overlay) : "";
  const nombreColumnaActiva = TITULOS_REJILLA_REGISTRO[activaC] || "";
  const fallosV1 = new Map(
    (v1 && Array.isArray(v1.fallos) ? v1.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const fallosV4 = new Map(
    (v4 && Array.isArray(v4.fallos) ? v4.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const avisosV4 = new Map(
    (v4 && Array.isArray(v4.avisos) ? v4.avisos : []).map((aviso) => [aviso.operacionId, aviso]),
  );
  const fallosV6 = new Map(
    (v6 && Array.isArray(v6.fallos) ? v6.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const fallosV7 = new Map(
    (v7 && Array.isArray(v7.fallos) ? v7.fallos : []).map((fallo) => [fallo.complementoId, fallo]),
  );
  const toolbar = `
    <div class="th-rejilla-toolbar" role="toolbar" aria-label="Herramientas de edición de Registro">
      <button type="button" class="th-rejilla-boton" data-th-rejilla-deshacer${puedeDeshacer ? "" : " disabled"} title="Deshacer (Ctrl+Z)">Deshacer</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-rehacer${puedeRehacer ? "" : " disabled"} title="Rehacer (Ctrl+Y)">Rehacer</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-cortar${hayFilas ? "" : " disabled"} title="Cortar (Ctrl+X)">Cortar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-copiar${hayFilas ? "" : " disabled"} title="Copiar (Ctrl+C)">Copiar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-pegar${hayFilas ? "" : " disabled"} title="Pegar (Ctrl+V)">Pegar</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-limpiar${hayFilas ? "" : " disabled"} title="Borrar contenido de la selección (Supr)">Limpiar</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-rellenar${hayFilas ? "" : " disabled"} title="Rellenar hacia abajo: copia la primera fila de la selección a las demás (Ctrl+D)">Rellenar ↓</button>
      <button type="button" class="th-rejilla-boton" data-th-rejilla-pantalla title="Pantalla completa">Pantalla completa</button>
      <span class="th-rejilla-sep" aria-hidden="true"></span>
      <button type="button" class="th-rejilla-boton is-primario" data-th-rejilla-enviar-nora${hayFilas ? "" : " disabled"} title="Enviar la selección actual a Nora">Enviar a Nora</button>
      <span class="th-rejilla-export-wrap">${renderPildoraExportacionRejilla(validaciones, invalidas)}</span>
    </div>`;
  const fxbar = `
    <div class="th-rejilla-fxbar">
      <span class="th-rejilla-namebox" data-th-rejilla-namebox>${escapeHtml(hayFilas ? etiquetaRango(sel) : "—")}</span>
      <span class="th-rejilla-fx" aria-hidden="true">fx</span>
      <input class="th-rejilla-fx-input" data-th-rejilla-fx type="text" aria-label="Contenido de la celda activa" value="${escapeHtml(textoFx)}"${activaEditable ? "" : " readonly"}>
      <button type="button" class="th-rejilla-fx-aplicar" data-th-rejilla-fx-aplicar${activaEditable ? "" : " disabled"}>Aplicar ↵</button>
    </div>`;
  const letras = `<tr class="th-rejilla-letras"><th class="th-rejilla-esquina" aria-hidden="true"></th>${["A", "B", "C", "D", "E", "F", "G", "H"].map((letra) => `<th>${letra}</th>`).join("")}</tr>`;
  const titulos = `<tr class="th-rejilla-titulos"><th class="th-rejilla-esquina" aria-hidden="true"></th>${TITULOS_REJILLA_REGISTRO.map((titulo) => `<th>${escapeHtml(titulo)}</th>`).join("")}</tr>`;
  const cuerpo = lista.map((fila, r) => {
    const falloV1 = fallosV1.get(fila.id) || null;
    const falloV4 = fallosV4.get(fila.id) || null;
    const avisoV4 = avisosV4.get(fila.id) || null;
    const falloV6 = fallosV6.get(fila.id) || null;
    const falloV7 = fallosV7.get(fila.complementoId) || null;
    // G3 — Fila marcada por Nora (distintivo ◆ en el número de fila).
    const marcada = hayMarcaOverlay(overlay, "operaciones", fila.id);
    const claseFila = [(falloV1 || falloV4 || falloV6 || falloV7) ? "is-error" : (avisoV4 ? "is-aviso" : ""), marcada ? "is-marcada" : ""].filter(Boolean).join(" ");
    const celdas = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
      const enSeleccion = r >= selR1 && r <= selR2 && c >= selC1 && c <= selC2;
      const esActiva = r === activaR && c === activaC;
      const clases = ["th-rejilla-celda"];
      if (c === 3) clases.push("is-num");
      if (enSeleccion) clases.push("in-sel");
      if (esActiva) clases.push("active-cell");
      if (flash && flash.hoja === "Registro" && flash.fila === r && flash.columna === c) clases.push("is-salto");
      let contenido = "";
      let tituloCelda = "";
      if (c === 0) {
        contenido = falloV6
          ? `${escapeHtml(fila.fechaPago ?? "—")} <small class="th-pagos-validacion">V6: pago posterior a su comprobante (${escapeHtml(String(falloV6.fechaComprobante))})</small>`
          : escapeHtml(fila.fechaPago ?? "—");
      } else if (c === 1) {
        const nombre = nombreFormaPago(fila.formaPago);
        const formaTexto = fila.formaPago == null ? "—" : (nombre ? `${fila.formaPago} — ${nombre}` : String(fila.formaPago));
        contenido = falloV4
          ? `${escapeHtml(formaTexto)} <small class="th-pagos-validacion">V4: clave ${escapeHtml(String(falloV4.formaPago))} fuera del catálogo</small>`
          : (avisoV4
            ? `${escapeHtml(formaTexto)} <small class="th-pagos-validacion">V4: por definir, se revisa</small>`
            : escapeHtml(formaTexto));
      } else if (c === 2) {
        contenido = escapeHtml(fila.moneda ?? "—");
      } else if (c === 3) {
        const crudo = overlay?.operaciones?.[fila.id]?.monto;
        if (crudo !== undefined) {
          const valido = validarImporteExcelModal(crudo).valido;
          if (valido) clases.push("is-editada");
          else clases.push("is-invalida");
          contenido = escapeHtml(String(crudo));
          tituloCelda = valido ? "Editada en esta sesión" : "Importe no válido: debe ser un número mayor o igual a cero";
        } else {
          contenido = escapeHtml(fmtCell(fila.monto));
        }
        if (falloV1) contenido += ` <small class="th-pagos-validacion">V1: documentos suman ${escapeHtml(fmtCell(falloV1.sumaDocumentos))}; diferencia ${escapeHtml(fmtCell(falloV1.diferencia))}</small>`;
      } else if (c === 4) {
        const operacion = fila.numOperacion == null || fila.numOperacion === "" ? "Ver documentos" : String(fila.numOperacion);
        contenido = `<button type="button" class="th-pagos-salto" data-th-pagos-salto="${fila.id}" title="Ver sus documentos en Detalle">${escapeHtml(operacion)}</button>`
          + (falloV7 ? ` <small class="th-pagos-validacion">V7: UUID duplicado</small>` : "");
      } else if (c === 5) {
        const crudo = overlay?.operaciones?.[fila.id]?.nomBancoOrdExt;
        if (crudo !== undefined) {
          clases.push("is-editada");
          contenido = escapeHtml(String(crudo));
          tituloCelda = "Editada en esta sesión";
        } else {
          contenido = escapeHtml(fila.nomBancoOrdExt ?? "—");
        }
      } else if (c === 6) {
        contenido = escapeHtml(enmascararCuenta(fila.ctaOrdenante) ?? "—");
      } else {
        contenido = escapeHtml(enmascararCuenta(fila.ctaBeneficiario) ?? "—");
      }
      const editando = rejilla?.edicion && rejilla.edicion.fila === r && rejilla.edicion.columna === c;
      if (editando) {
        const inicial = rejilla.edicion.inicial;
        const valorEditor = inicial != null ? String(inicial) : textoCeldaRejillaRegistroPagos(fila, c, overlay);
        contenido = `<input class="th-rejilla-editor" data-th-rejilla-editor type="text" value="${escapeHtml(valorEditor)}" aria-label="Editar ${direccionCelda(r, c)}">`;
      }
      const activaAttr = esActiva ? ` tabindex="0" data-th-rejilla-activa` : "";
      const tituloAttr = tituloCelda ? ` title="${escapeHtml(tituloCelda)}"` : "";
      const ariaLabel = `${direccionCelda(r, c)} · ${TITULOS_REJILLA_REGISTRO[c]}: ${escapeHtml(textoCeldaRejillaRegistroPagos(fila, c, overlay) || "—")}`;
      return `<td data-th-rejilla-r="${r}" data-th-rejilla-c="${c}" class="${clases.join(" ")}"${activaAttr}${tituloAttr} aria-label="${ariaLabel}">${contenido}</td>`;
    }).join("");
    return `<tr${claseFila ? ` class="${claseFila}"` : ""}><th class="th-rejilla-numfila">${r + 2}${marcada ? ` <span class="th-rejilla-marca" title="Fila marcada por Nora">◆</span>` : ""}</th>${celdas}</tr>`;
  }).join("");
  const tabla = `
    <div class="th-rejilla-scroll" data-th-rejilla-scroll>
      <table class="th-pagos-registro th-rejilla" data-th-pagos-registro data-th-rejilla aria-label="Registro de Pagos 2.0 editable">
        <thead>${letras}${titulos}</thead>
        <tbody>${cuerpo}</tbody>
      </table>
    </div>`;
  const editbar = `
    <div class="th-rejilla-editbar" data-th-rejilla-editbar>
      <span data-th-rejilla-eb-addr>${escapeHtml(hayFilas ? `${etiquetaRango(sel)} · ${nombreColumnaActiva}` : "—")}</span>
      <button type="button" data-th-rejilla-eb-editar${activaEditable ? "" : " disabled"}>Editar celda</button>
      <button type="button" data-th-rejilla-eb-enviar${hayFilas ? "" : " disabled"}>Enviar selección a Nora</button>
    </div>`;
  const franja = renderFranjaEstadoRejillaRegistro(lista, validaciones, invalidas, contarMarcasOverlayHoja(overlay, "operaciones"));
  const historial = renderHistorialCambiosRejilla(rejilla);
  return `<div class="th-rejilla" data-th-rejilla-bloque>${toolbar}${fxbar}${tabla}${editbar}${franja}${historial}</div>`;
}

// Fase 2, Paso 8 — Filtro rápido por estado sobre Detalle. Los
// dos filtros del plan ("liquidadas" y "con saldo") filtran por el
// estado ya derivado del modelo (Fase 1, Paso 9: "liquidado" /
// "con saldo"), sin recalcular nada en la vista; "todas" quita el
// filtro. No se añaden más filtros en esta fase. Un documento sin
// estado derivado (insoluto ausente en el XML, estado null) no es
// ni liquidado ni con saldo: solo aparece en "todas", nunca se
// inventa su estado para meterlo en un filtro.

// Los filtros de Detalle, en su orden. `clave` es el valor del
// filtro; `etiqueta` es lo que se ve en el botón.
const FILTROS_DETALLE_PAGOS = [
  { clave: "todas", etiqueta: "Todas" },
  { clave: "liquidadas", etiqueta: "Liquidadas" },
  { clave: "con saldo", etiqueta: "Con saldo" },
];

// Cambia el filtro rápido de Detalle. Solo acepta "todas",
// "liquidadas" y "con saldo"; cualquier otro valor devuelve false
// sin cambiar nada. Si el filtro ya es el activo, también devuelve
// false. Devuelve true solo cuando cambia.
export function cambiarFiltroDetallePagos(filtro) {
  if (filtro !== "todas" && filtro !== "liquidadas" && filtro !== "con saldo") return false;
  if (tablasHibridoState.pagosFiltroDetalle === filtro) return false;
  tablasHibridoState.pagosFiltroDetalle = filtro;
  return true;
}

// Filtra las filas de Detalle por el estado ya derivado del modelo.
// "liquidadas" deja solo las de estado "liquidado" y "con saldo"
// solo las de estado "con saldo"; "todas" (y cualquier otro valor)
// devuelve todas las filas, en el mismo orden. No recalcula el
// estado: lo lee de la fila, que lo trae del modelo. Función pura:
// sin estado.
export function filtrarFilasDetallePagos(filas, filtro = "todas") {
  const lista = Array.isArray(filas) ? filas : [];
  if (filtro === "liquidadas") return lista.filter((fila) => fila?.estado === "liquidado");
  if (filtro === "con saldo") return lista.filter((fila) => fila?.estado === "con saldo");
  return [...lista];
}

// Cuenta las filas de Detalle por estado, para que los botones del
// filtro muestren su conteo: los dos filtros suman el total de
// filas y ninguno deja filas del otro estado. Los conteos se leen
// del estado derivado del modelo, nunca se recalculan, y cuadran
// con el reporte de parseo (el total es el número de documentos).
// Una fila sin estado derivado (null) cuenta solo en "todas".
// Función pura: sin estado.
export function conteosFiltroDetallePagos(filas) {
  const lista = Array.isArray(filas) ? filas : [];
  let liquidadas = 0;
  let conSaldo = 0;
  for (const fila of lista) {
    if (fila?.estado === "liquidado") liquidadas += 1;
    else if (fila?.estado === "con saldo") conSaldo += 1;
  }
  return { todas: lista.length, liquidadas, conSaldo };
}

// Dibuja la barra del filtro rápido de Detalle: los tres botones en
// su orden, cada uno con su conteo entre paréntesis, y el activo con
// `is-activa` y `aria-pressed="true"`. Un valor inválido dibuja
// "todas" como activa. Función pura: sin estado.
export function renderFiltroDetallePagos(filas, filtroActivo = "todas") {
  const conteos = conteosFiltroDetallePagos(filas);
  const activo = FILTROS_DETALLE_PAGOS.some((filtro) => filtro.clave === filtroActivo) ? filtroActivo : "todas";
  const botones = FILTROS_DETALLE_PAGOS.map((filtro) => {
    const esActivo = filtro.clave === activo;
    const conteo = filtro.clave === "liquidadas" ? conteos.liquidadas : filtro.clave === "con saldo" ? conteos.conSaldo : conteos.todas;
    return `<button type="button" class="th-pagos-filtro-detalle${esActivo ? " is-activa" : ""}" data-th-pagos-filtro-detalle="${filtro.clave}" aria-pressed="${esActivo}">${escapeHtml(filtro.etiqueta)} (${conteo})</button>`;
  }).join("");
  return `<div class="th-pagos-filtros-detalle" data-th-pagos-filtros-detalle aria-label="Filtrar Detalle por estado">${botones}</div>`;
}

// Fase 2, Paso 9 — Columnas y orden de Registro. Una fila por
// operación del modelo, con: fecha de pago, forma de pago (clave SAT
// y nombre del catálogo c_FormaPago), moneda, monto, número de
// operación y datos bancarios (banco, cuenta ordenante y
// beneficiaria), vacíos sin error cuando el XML no los trae. No se
// agrupa ni se totaliza en esta vista: los totales son del Resumen
// (Fase 4). Orden por defecto: por fechaPago descendente (spec §9
// Vista 3); la operación sin fecha va al final, porque no se puede
// ordenar por ella. Las filas llevan además los enlaces internos del
// modelo (id, complementoId, documentos) para que el Paso 10 salte
// de Registro a Detalle; no son columnas.
//
// El nombre de la forma de pago viene del catálogo SAT c_FormaPago
// (lista oficial: 01 Efectivo, 02 Cheque nominativo, 03
// Transferencia electrónica de fondos, etc.). Una clave que no está
// en el catálogo se muestra sola, sin nombre inventado: la V4 (Paso
// 15) es la que juzga si la clave es válida, y reutiliza ese mapa
// desde core/formas-pago.js. Las cuentas se muestran enmascaradas
// en pantalla (últimos 4 dígitos, spec §9 Vista 3): completas solo
// en el Excel si el usuario lo pide (eso es la Fase 4, no este paso).
// El UUID del comprobante, el emisor y el receptor no son columnas
// en este paso: el plan no los lista (el UUID del complemento se ve
// en Detalle y los RFC en el breadcrumb); si Manuel los quiere en
// Registro, van en un paso posterior.
//
// Fase 2, Paso 15 — El catálogo SAT c_FormaPago vive en
// core/formas-pago.js (antes, el mapa NOMBRES_FORMA_PAGO y
// nombreFormaPago vivían aquí): la V4 lo reutiliza desde el módulo
// sin ciclo con workspace.js. Se reexporta para que la vista y sus
// tests sigan usándolo desde aquí, sin cambiar de sitio.
export { nombreFormaPago };

// Enmascara una cuenta bancaria para pantalla: solo los últimos 4
// dígitos se ven (spec §9 Vista 3). Una cuenta de 4 dígitos o menos
// se muestra tal cual (sus últimos 4 son la cuenta entera); sin
// cuenta devuelve null (la vista muestra "—"). Función pura.
export function enmascararCuenta(cuenta) {
  if (cuenta == null || cuenta === "") return null;
  const texto = String(cuenta);
  if (texto.length <= 4) return texto;
  return `••••${texto.slice(-4)}`;
}

// Fase 2, Paso 9 — Columnas y orden de Registro. Una fila por
// operación del modelo, en el orden del plan (por fechaPago
// descendente; la operación sin fecha va al final). Cada fila trae
// los ocho valores de las columnas más los enlaces internos del
// modelo (id, complementoId, documentos) para que el Paso 10 salte
// de Registro a Detalle; no son columnas. Sin modelo devuelve [].
// Función pura: sin estado.
export function filasRegistroPagos(modelo) {
  if (
    !modelo
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.complementos)
  ) return [];
  const filas = modelo.operaciones.map((operacion) => ({
    id: operacion.id,
    complementoId: operacion.complementoId,
    documentos: Array.isArray(operacion.documentos) ? [...operacion.documentos] : [],
    fechaPago: operacion.fechaPago ?? null,
    formaPago: operacion.formaPago ?? null,
    moneda: operacion.moneda ?? null,
    monto: operacion.monto ?? null,
    numOperacion: operacion.numOperacion ?? null,
    nomBancoOrdExt: operacion.nomBancoOrdExt ?? null,
    ctaOrdenante: operacion.ctaOrdenante ?? null,
    ctaBeneficiario: operacion.ctaBeneficiario ?? null,
  }));
  // Orden por defecto del spec §9 Vista 3: por fechaPago
  // descendente. Array.prototype.sort es estable: dos operaciones
  // con la misma fecha mantienen el orden del modelo (el del XML).
  filas.sort((a, b) => {
    if (a.fechaPago == null && b.fechaPago == null) return 0;
    if (a.fechaPago == null) return 1;
    if (b.fechaPago == null) return -1;
    if (a.fechaPago === b.fechaPago) return 0;
    return a.fechaPago < b.fechaPago ? 1 : -1;
  });
  return filas;
}

// Reparación G (Problema 3) — Libro diario derivado del modelo
// cargado, con la misma regla que la derivación del servidor
// (generarAsientosLibroDiario, src/pagos/server.js) y que la que
// cita Nora (libroDiarioEnContexto, nora-context.js): un asiento por
// operación, Debe a Bancos y Haber a Clientes por el mismo monto, con
// el concepto "Pago de {rfcReceptor} — {folio} parcialidad {n}". Las
// filas locales no llevan folio (el folio lo asigna el servidor al
// ingerir); los totales son la suma de sus filas y balanceado es
// Debe = Haber. Función pura: sin estado.
export function libroDiarioPagosDesdeModelo(modelo, { rfc = "", sesion = "" } = {}) {
  const vacio = { fuente: "local", asientos: [], totales: { debe: 0, haber: 0 }, balanceado: true };
  if (!modelo) return vacio;
  const libro = libroDiarioEnContexto(buildNoraPagosContext(modelo, { rfc, sesion }));
  const complementos = new Map((Array.isArray(modelo.complementos) ? modelo.complementos : []).map((c) => [c.id, c]));
  const operaciones = new Map((Array.isArray(modelo.operaciones) ? modelo.operaciones : []).map((o) => [o.id, o]));
  const filas = [];
  for (const asiento of libro.asientos) {
    const operacion = operaciones.get(asiento.operacionId) || null;
    const complemento = operacion ? complementos.get(operacion.complementoId) : null;
    const receptor = complemento?.rfcReceptor || "cliente";
    const partes = (Array.isArray(asiento.documentos) ? asiento.documentos : []).map(
      (doc) => `${doc.folio ?? "sin folio"} parcialidad ${doc.parcialidad ?? "—"}`,
    );
    const concepto = partes.length ? `Pago de ${receptor} — ${partes.join(", ")}` : `Pago de ${receptor}`;
    filas.push(
      { fecha: asiento.fecha ?? null, folio: "", cuenta: "Bancos", concepto, debe: asiento.monto, haber: null, operacionId: asiento.operacionId },
      { fecha: asiento.fecha ?? null, folio: "", cuenta: "Clientes", concepto, debe: null, haber: asiento.monto, operacionId: asiento.operacionId },
    );
  }
  return { fuente: "local", asientos: filas, totales: { debe: libro.totales.debe, haber: libro.totales.haber }, balanceado: libro.balanceado };
}

// Normaliza la respuesta de GET /api/pagos/libro-diario (o el estado
// pagosLibroDiarioRemoto que guarda la isla) a la misma forma que el
// libro local: filas con fecha, folio, cuenta, concepto, debe y
// haber; totales sumados de las filas y balanceado Debe = Haber.
// Sin asientos devuelve el libro vacío. Función pura.
export function normalizarLibroDiarioRemoto(data) {
  const filas = (Array.isArray(data?.asientos) ? data.asientos : []).map((asiento) => ({
    fecha: asiento?.fecha ?? null,
    folio: typeof asiento?.folio === "string" ? asiento.folio : "",
    cuenta: asiento?.cuenta ?? "",
    concepto: asiento?.concepto ?? "",
    debe: typeof asiento?.debe === "number" ? asiento.debe : null,
    haber: typeof asiento?.haber === "number" ? asiento.haber : null,
    operacionId: null,
  }));
  const debe = filas.reduce((suma, fila) => suma + (fila.debe ?? 0), 0);
  const haber = filas.reduce((suma, fila) => suma + (fila.haber ?? 0), 0);
  return {
    fuente: "servidor",
    asientos: filas,
    totales: { debe, haber },
    balanceado: Math.round(debe * 100) === Math.round(haber * 100),
  };
}

// Dibuja el libro diario de la sesión: una tabla con Fecha, Folio,
// Cuenta, Concepto, Debe y Haber; dos filas por asiento (Bancos
// Debe, Clientes Haber); fila de totales y el aviso de cuadre
// (Debe = Haber). La nota dice la fuente: el libro guardado en el
// servidor cuando trae folios, o el derivado de la carga en
// pantalla. Sin asientos, el motivo en vez de la tabla. Función
// pura: sin estado.
export function renderLibroDiarioPagos(libro) {
  const filas = Array.isArray(libro?.asientos) ? libro.asientos : [];
  const totales = libro?.totales ?? { debe: 0, haber: 0 };
  const balanceado = typeof libro?.balanceado === "boolean"
    ? libro.balanceado
    : Math.round((totales.debe || 0) * 100) === Math.round((totales.haber || 0) * 100);
  const fuente = libro?.fuente === "servidor"
    ? "Libro diario guardado en el servidor para esta sesión, con sus folios."
    : "Libro diario derivado de la carga de esta sesión: un asiento por pago, Debe a Bancos y Haber a Clientes por el mismo monto.";
  if (!filas.length) {
    return `<p class="th-pagos-motivo">No hay asientos en el libro diario de esta sesión.</p><p class="th-pagos-motivo">${escapeHtml(fuente)}</p>`;
  }
  const encabezados = ["Fecha", "Folio", "Cuenta", "Concepto", "Debe", "Haber"];
  const head = `<thead><tr>${encabezados.map((etiqueta) => `<th>${escapeHtml(etiqueta)}</th>`).join("")}</tr></thead>`;
  const cuerpo = filas.map((fila) => `<tr><td>${escapeHtml(fila.fecha ?? "—")}</td><td>${escapeHtml(fila.folio || "—")}</td><td>${escapeHtml(fila.cuenta ?? "—")}</td><td>${escapeHtml(fila.concepto ?? "—")}</td><td>${fila.debe == null ? "—" : escapeHtml(money(fila.debe))}</td><td>${fila.haber == null ? "—" : escapeHtml(money(fila.haber))}</td></tr>`).join("");
  const totalesHtml = `<tr><td colspan="4"><strong>Total</strong></td><td><strong>${escapeHtml(money(totales.debe))}</strong></td><td><strong>${escapeHtml(money(totales.haber))}</strong></td></tr>`;
  const cuadre = balanceado
    ? `<p class="th-pagos-motivo">Cuadrado: Debe = Haber (${escapeHtml(money(totales.debe))}).</p>`
    : `<p class="th-pagos-motivo">Descuadre: Debe ${escapeHtml(money(totales.debe))} ≠ Haber ${escapeHtml(money(totales.haber))}.</p>`;
  // G2 — Con ediciones en la rejilla de Registro, los montos son los
  // vigentes (modelo efectivo), no los guardados en el servidor: el
  // servidor no sabe de las ediciones del overlay.
  const avisoEdiciones = libro?.conEdiciones
    ? `<p class="th-pagos-motivo">Con ediciones en la rejilla de Registro: los montos son los vigentes en pantalla, no los guardados en el servidor.</p>`
    : "";
  return `<div class="th-pagos-libro" data-th-pagos-libro><p class="th-pagos-motivo">${escapeHtml(fuente)}</p>${avisoEdiciones}<table class="th-pagos-libro-tabla">${head}<tbody>${cuerpo}${totalesHtml}</tbody></table>${cuadre}</div>`;
}

// Dibuja la tabla de Registro: una fila por operación, con las ocho
// columnas del plan en su orden. El monto usa el formato de moneda
// del Creador; la forma de pago muestra su clave y su nombre del
// catálogo c_FormaPago; las cuentas van enmascaradas (últimos 4
// dígitos) y los valores que faltan se muestran como "—". No hay
// fila de totales: totalizar aquí duplicaría el Resumen (Fase 4).
// Con el resultado de V1 (segundo parámetro, opcional), la fila de
// una operación que no cuadra queda marcada con su diferencia
// exacta (Fase 2, Paso 12). Con el resultado de V4, la fila con
// forma de pago fuera del catálogo queda marcada junto a la forma
// de pago, y la "99" (por definir) como aviso (Fase 2, Paso 15).
// Con el resultado de V6, la fila con su pago fechado después de su
// comprobante queda marcada junto a la fecha de pago (Fase 2,
// Paso 17). Con el resultado de V7, las filas de las operaciones de
// la copia duplicada de un complemento quedan marcadas junto al
// número de operación (Fase 2, Paso 18): la primera copia no se
// marca. Función pura.
export function renderTablaRegistroPagos(filas, { v1 = null, v4 = null, v6 = null, v7 = null } = {}) {
  const lista = Array.isArray(filas) ? filas : [];
  const encabezados = ["Fecha de pago", "Forma de pago", "Moneda", "Monto", "Número de operación", "Banco", "Cuenta ordenante", "Cuenta beneficiaria"];
  const head = `<thead><tr>${encabezados.map((etiqueta) => `<th>${escapeHtml(etiqueta)}</th>`).join("")}</tr></thead>`;
  const fallosV1 = new Map(
    (v1 && Array.isArray(v1.fallos) ? v1.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const fallosV4 = new Map(
    (v4 && Array.isArray(v4.fallos) ? v4.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const avisosV4 = new Map(
    (v4 && Array.isArray(v4.avisos) ? v4.avisos : []).map((aviso) => [aviso.operacionId, aviso]),
  );
  const fallosV6 = new Map(
    (v6 && Array.isArray(v6.fallos) ? v6.fallos : []).map((fallo) => [fallo.operacionId, fallo]),
  );
  const fallosV7 = new Map(
    (v7 && Array.isArray(v7.fallos) ? v7.fallos : []).map((fallo) => [fallo.complementoId, fallo]),
  );
  const cuerpo = lista.map((fila) => {
    const nombre = nombreFormaPago(fila.formaPago);
    const formaTexto = fila.formaPago == null
      ? "—"
      : (nombre ? `${fila.formaPago} — ${nombre}` : String(fila.formaPago));
    // Fase 2, Paso 15 — La operación con forma de pago fuera del
    // catálogo se marca junto a la forma de pago con su clave; la
    // "99" (por definir) se marca como aviso, no como error. La
    // celda sigue mostrando el nombre junto a la clave solo cuando
    // la clave existe (Paso 9).
    const falloV4 = fallosV4.get(fila.id) || null;
    const avisoV4 = avisosV4.get(fila.id) || null;
    const forma = falloV4
      ? `${escapeHtml(formaTexto)} <small class="th-pagos-validacion">V4: clave ${escapeHtml(String(falloV4.formaPago))} fuera del catálogo</small>`
      : (avisoV4
        ? `${escapeHtml(formaTexto)} <small class="th-pagos-validacion">V4: por definir, se revisa</small>`
        : escapeHtml(formaTexto));
    // Fase 2, Paso 17 — La operación con su pago fechado después de
    // su comprobante se marca junto a la fecha de pago: un
    // comprobante no puede emitirse antes del pago que documenta.
    const falloV6 = fallosV6.get(fila.id) || null;
    const fechaPago = falloV6
      ? `${escapeHtml(fila.fechaPago ?? "—")} <small class="th-pagos-validacion">V6: pago posterior a su comprobante (${escapeHtml(String(falloV6.fechaComprobante))})</small>`
      : escapeHtml(fila.fechaPago ?? "—");
    const banco = fila.nomBancoOrdExt ?? "—";
    const ordenante = enmascararCuenta(fila.ctaOrdenante) ?? "—";
    const beneficiaria = enmascararCuenta(fila.ctaBeneficiario) ?? "—";
    // Fase 2, Paso 12 — La operación que no cuadra en V1 se marca
    // en su fila con la diferencia exacta, junto al monto: la regla
    // señala la fila exacta, no solo un conteo.
    const falloV1 = fallosV1.get(fila.id) || null;
    const monto = falloV1
      ? `${escapeHtml(fmtCell(fila.monto))} <small class="th-pagos-validacion">V1: documentos suman ${escapeHtml(fmtCell(falloV1.sumaDocumentos))}; diferencia ${escapeHtml(fmtCell(falloV1.diferencia))}</small>`
      : escapeHtml(fmtCell(fila.monto));
    // Fase 2, Paso 10 — El número de operación es el botón del salto
    // a Detalle: al elegir una operación, Detalle se filtra a sus
    // documentos. Sin número de operación, el botón dice "Ver
    // documentos": la operación se puede elegir igual (el salto usa
    // su id interno, no el número visible).
    const operacion = fila.numOperacion == null || fila.numOperacion === "" ? "Ver documentos" : String(fila.numOperacion);
    // Fase 2, Paso 18 — La operación pertenece a la copia duplicada
    // de un complemento: su fila se marca junto al número de
    // operación. La primera copia del UUID no se marca: se conserva.
    const falloV7 = fallosV7.get(fila.complementoId) || null;
    const operacionCelda = falloV7
      ? `<button type="button" class="th-pagos-salto" data-th-pagos-salto="${fila.id}" title="Ver sus documentos en Detalle">${escapeHtml(operacion)}</button> <small class="th-pagos-validacion">V7: UUID duplicado</small>`
      : `<button type="button" class="th-pagos-salto" data-th-pagos-salto="${fila.id}" title="Ver sus documentos en Detalle">${escapeHtml(operacion)}</button>`;
    // Una fila puede llevar a la vez la marca de V1 (junto al
    // monto), la de V4 (junto a la forma de pago), la de V6 (junto
    // a la fecha de pago) y la de V7 (junto al número de
    // operación): el error manda sobre el aviso en la clase de la
    // fila.
    const clase = (falloV1 || falloV4 || falloV6 || falloV7) ? "is-error" : (avisoV4 ? "is-aviso" : "");
    return `<tr${clase ? ` class="${clase}"` : ""}><td>${fechaPago}</td><td>${forma}</td><td>${escapeHtml(fila.moneda ?? "—")}</td><td>${monto}</td><td>${operacionCelda}</td><td>${escapeHtml(banco)}</td><td>${escapeHtml(ordenante)}</td><td>${escapeHtml(beneficiaria)}</td></tr>`;
  }).join("");
  return `<table class="th-pagos-registro" data-th-pagos-registro>${head}<tbody>${cuerpo}</tbody></table>`;
}

// Fase 2, Paso 12 — V1: la suma de documentos iguala el monto del
// pago. El resultado de validarV1 se presenta con el formato de
// computeValidations (spec §9): si aplica o no aplica, cuántas
// operaciones cuadran y cuáles no. Con error, el bloque nombra la
// operación infractora con su diferencia exacta, no solo un conteo;
// sin error, dice cuántas cuadran. El panel completo de V1–V8 con
// salto a la primera fila afectada es el Paso 20: aquí solo se
// presenta V1, junto a la tabla que juzga (Registro). Función pura.
export function renderValidacionV1Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v1>V1 — Monto del pago cuadra: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v1>V1 — Monto del pago cuadra: no aplica, no hay operaciones para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  if (resultado.conError === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v1>V1 — Monto del pago cuadra: ${resultado.correctas} de ${resultado.operaciones} operaciones cuadran.${sinDatos}</p>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const operacion = fallo.numOperacion == null || fallo.numOperacion === ""
      ? "sin número de operación"
      : String(fallo.numOperacion);
    return `<li>${escapeHtml(operacion)}: documentos suman ${escapeHtml(fmtCell(fallo.sumaDocumentos))}; monto ${escapeHtml(fmtCell(fallo.monto))}; diferencia ${escapeHtml(fmtCell(fallo.diferencia))}</li>`;
  }).join("");
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v1><p>V1 — Monto del pago cuadra: ${resultado.conError} de ${resultado.operaciones} operaciones no cuadran.${sinDatos}</p><ul>${fallos}</ul></div>`;
}

// Fase 2, Paso 13 — V2: saldo insoluto coherente (anterior menos
// pagado). El resultado de validarV2 se presenta con el formato de
// computeValidations (spec §9): si aplica o no aplica, cuántos
// documentos cuadran y cuáles no. Con error, el bloque nombra el
// documento incoherente con su diferencia exacta, no solo un conteo;
// sin error, dice cuántos cuadran. El panel completo de V1–V8 con
// salto a la primera fila afectada es el Paso 20: aquí solo se
// presenta V2, junto a la tabla que juzga (Detalle). Función pura.
export function renderValidacionV2Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v2>V2 — Saldo insoluto coherente: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v2>V2 — Saldo insoluto coherente: no aplica, no hay documentos para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  if (resultado.conError === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v2>V2 — Saldo insoluto coherente: ${resultado.correctas} de ${resultado.documentos} documentos cuadran.${sinDatos}</p>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const serieFolio = [fallo.serie, fallo.folio].filter((parte) => parte != null && parte !== "").join("-");
    const factura = fallo.idDocumento == null
      ? (serieFolio || "sin factura")
      : (serieFolio ? `${fallo.idDocumento} (${serieFolio})` : fallo.idDocumento);
    return `<li>${escapeHtml(factura)}: insoluto ${escapeHtml(fmtCell(fallo.impSaldoInsoluto))}; anterior menos pagado ${escapeHtml(fmtCell(fallo.insolutoEsperado))}; diferencia ${escapeHtml(fmtCell(fallo.diferencia))}</li>`;
  }).join("");
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v2><p>V2 — Saldo insoluto coherente: ${resultado.conError} de ${resultado.documentos} documentos no cuadran.${sinDatos}</p><ul>${fallos}</ul></div>`;
}

// Fase 2, Paso 14 — V3: parcialidades secuenciales sin saltos. El
// resultado de validarV3 se presenta con el formato de
// computeValidations (spec §9): si aplica o no aplica, cuántos
// documentos cuadran, cuáles no y cuántos avisos. Con error, el
// bloque nombra el documento con su motivo exacto, no solo un
// conteo; con solo avisos, el bloque los nombra sin marcarse como
// error: empezar después de la 1 es un aviso, no un error. El panel
// completo de V1–V8 con salto a la primera fila afectada es el
// Paso 20: aquí solo se presenta V3, junto a la tabla que juzga
// (Detalle). Función pura.
export function renderValidacionV3Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v3>V3 — Parcialidades secuenciales: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v3>V3 — Parcialidades secuenciales: no aplica, no hay documentos para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];
  const listaAvisos = avisos.map((aviso) => {
    const serieFolio = [aviso.serie, aviso.folio].filter((parte) => parte != null && parte !== "").join("-");
    const factura = aviso.idDocumento == null
      ? (serieFolio || "sin factura")
      : (serieFolio ? `${aviso.idDocumento} (${serieFolio})` : aviso.idDocumento);
    return `<li>${escapeHtml(factura)}: empieza en la parcialidad ${escapeHtml(String(aviso.numParcialidad))}; la 1 puede estar en otra sesión.</li>`;
  }).join("");
  if (resultado.conError === 0 && avisos.length === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v3>V3 — Parcialidades secuenciales: ${resultado.correctas} de ${resultado.documentos} documentos cuadran.${sinDatos}</p>`;
  }
  if (resultado.conError === 0) {
    const etiquetaAviso = avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`;
    return `<div class="th-pagos-validacion" data-th-pagos-validacion-v3><p>V3 — Parcialidades secuenciales: ${resultado.correctas} de ${resultado.documentos} documentos cuadran. ${etiquetaAviso}: la secuencia empieza después de la 1; la parcialidad que falta puede estar en otra sesión.${sinDatos}</p><ul>${listaAvisos}</ul></div>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const serieFolio = [fallo.serie, fallo.folio].filter((parte) => parte != null && parte !== "").join("-");
    const factura = fallo.idDocumento == null
      ? (serieFolio || "sin factura")
      : (serieFolio ? `${fallo.idDocumento} (${serieFolio})` : fallo.idDocumento);
    if (fallo.motivo === "repetida") {
      return `<li>${escapeHtml(factura)}: parcialidad ${escapeHtml(String(fallo.numParcialidad))} repetida</li>`;
    }
    if (fallo.motivo === "salto") {
      return `<li>${escapeHtml(factura)}: parcialidad ${escapeHtml(String(fallo.numParcialidad))}; falta la parcialidad ${escapeHtml(String(fallo.numParcialidadEsperada))}</li>`;
    }
    return `<li>${escapeHtml(factura)}: saldo anterior ${escapeHtml(fmtCell(fallo.saldoAnt))}; el insoluto de la parcialidad ${fallo.numParcialidad - 1} es ${escapeHtml(fmtCell(fallo.insolutoAnterior))}; diferencia ${escapeHtml(fmtCell(fallo.diferencia))}</li>`;
  }).join("");
  const bloqueAvisos = avisos.length > 0
    ? `<p>Además, ${avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`}: la secuencia empieza después de la 1; la parcialidad que falta puede estar en otra sesión.</p><ul>${listaAvisos}</ul>`
    : "";
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v3><p>V3 — Parcialidades secuenciales: ${resultado.conError} de ${resultado.documentos} documentos no cuadran.${sinDatos}</p><ul>${fallos}</ul>${bloqueAvisos}</div>`;
}

// Fase 2, Paso 15 — V4: forma de pago dentro del catálogo SAT
// c_FormaPago. El resultado de validarV4 se presenta con el formato
// de computeValidations (spec §9): si aplica o no aplica, cuántas
// operaciones cuadran, cuáles no y cuántos avisos. Con error, el
// bloque nombra la operación con su clave fuera del catálogo, no
// solo un conteo; con solo avisos, el bloque los nombra sin
// marcarse como error: la "99" (por definir) es válida pero debe
// revisarse antes de que el Resumen la agrupe. El panel completo
// de V1–V8 con salto a la primera fila afectada es el Paso 20:
// aquí solo se presenta V4, junto a la tabla que juzga (Registro).
// Función pura.
export function renderValidacionV4Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v4>V4 — Forma de pago válida: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v4>V4 — Forma de pago válida: no aplica, no hay operaciones para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];
  const listaAvisos = avisos.map((aviso) => {
    const operacion = aviso.numOperacion == null || aviso.numOperacion === ""
      ? "sin número de operación"
      : String(aviso.numOperacion);
    return `<li>${escapeHtml(operacion)}: forma de pago 99 — Por definir; se revisa antes de agruparla en el Resumen.</li>`;
  }).join("");
  if (resultado.conError === 0 && avisos.length === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v4>V4 — Forma de pago válida: ${resultado.correctas} de ${resultado.operaciones} operaciones cuadran.${sinDatos}</p>`;
  }
  if (resultado.conError === 0) {
    const etiquetaAviso = avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`;
    return `<div class="th-pagos-validacion" data-th-pagos-validacion-v4><p>V4 — Forma de pago válida: ${resultado.correctas} de ${resultado.operaciones} operaciones cuadran. ${etiquetaAviso}: forma de pago por definir; se revisa antes de agruparla en el Resumen.${sinDatos}</p><ul>${listaAvisos}</ul></div>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const operacion = fallo.numOperacion == null || fallo.numOperacion === ""
      ? "sin número de operación"
      : String(fallo.numOperacion);
    return `<li>${escapeHtml(operacion)}: forma de pago ${escapeHtml(String(fallo.formaPago))} fuera del catálogo</li>`;
  }).join("");
  const bloqueAvisos = avisos.length > 0
    ? `<p>Además, ${avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`}: forma de pago por definir.</p><ul>${listaAvisos}</ul>`
    : "";
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v4><p>V4 — Forma de pago válida: ${resultado.conError} de ${resultado.operaciones} operaciones no cuadran.${sinDatos}</p><ul>${fallos}</ul>${bloqueAvisos}</div>`;
}

// Fase 2, Paso 16 — V5: el total del complemento iguala la suma de
// sus pagos. El resultado de validarV5 se presenta con el formato
// de computeValidations (spec §9): si aplica o no aplica, cuántos
// complementos cuadran y cuáles no. Con error, el bloque nombra el
// complemento infractor con su total, la suma de sus pagos y su
// diferencia exacta, no solo un conteo; sin error, dice cuántos
// cuadran. El descuadre se señala en el complemento, no en las
// operaciones: V5 no marca ninguna fila de Registro, porque el
// error es del total del complemento y no de un pago concreto. El
// panel completo de V1–V8 con salto a la primera fila afectada es
// el Paso 20: aquí solo se presenta V5, junto a la tabla que juzga
// (Registro, donde viven los pagos de cada complemento). Función
// pura.
export function renderValidacionV5Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v5>V5 — Totales del complemento: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v5>V5 — Totales del complemento: no aplica, no hay complementos para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  if (resultado.conError === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v5>V5 — Totales del complemento: ${resultado.correctas} de ${resultado.complementos} complementos cuadran.${sinDatos}</p>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const complemento = fallo.uuid == null || fallo.uuid === ""
      ? (fallo.archivo == null || fallo.archivo === "" ? "sin UUID" : String(fallo.archivo))
      : String(fallo.uuid);
    return `<li>Complemento ${escapeHtml(complemento)}: pagos suman ${escapeHtml(fmtCell(fallo.sumaPagos))}; total ${escapeHtml(fmtCell(fallo.total))}; diferencia ${escapeHtml(fmtCell(fallo.diferencia))}</li>`;
  }).join("");
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v5><p>V5 — Totales del complemento: ${resultado.conError} de ${resultado.complementos} complementos no cuadran.${sinDatos}</p><ul>${fallos}</ul></div>`;
}

// Fase 2, Paso 17 — V6: fechas coherentes (el pago no precede a la
// factura). El resultado de validarV6 se presenta con el formato
// de computeValidations (spec §9): si aplica o no aplica, cuántas
// operaciones cuadran y cuáles no. Con error, el bloque nombra la
// operación con su pago fechado después de su comprobante, no solo
// un conteo; sin error, dice cuántas cuadran. La fecha de emisión
// de la factura que paga la operación no está en los datos cargados
// y no se juzga en esta fase (ver la cabecera de validations.js):
// V6 juzga el par que sí está en los datos, FechaPago contra Fecha
// de su complemento. El panel completo de V1–V8 con salto a la
// primera fila afectada es el Paso 20: aquí solo se presenta V6,
// junto a la tabla que juzga (Registro). Función pura.
export function renderValidacionV6Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v6>V6 — Fechas coherentes: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v6>V6 — Fechas coherentes: no aplica, no hay operaciones para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  if (resultado.conError === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v6>V6 — Fechas coherentes: ${resultado.correctas} de ${resultado.operaciones} operaciones cuadran.${sinDatos}</p>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const operacion = fallo.numOperacion == null || fallo.numOperacion === ""
      ? "sin número de operación"
      : String(fallo.numOperacion);
    return `<li>${escapeHtml(operacion)}: pago el ${escapeHtml(String(fallo.fechaPago))}; su comprobante es del ${escapeHtml(String(fallo.fechaComprobante))}</li>`;
  }).join("");
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v6><p>V6 — Fechas coherentes: ${resultado.conError} de ${resultado.operaciones} operaciones no cuadran.${sinDatos}</p><ul>${fallos}</ul></div>`;
}

// Fase 2, Paso 18 — V7: UUID de complemento no duplicado en la
// sesión. El resultado de validarV7 se presenta con el formato de
// computeValidations (spec §9): si aplica o no aplica, cuántos
// complementos cuadran y cuáles son duplicados. Con error, el
// bloque nombra el UUID duplicado con su archivo y dice que la
// segunda copia queda excluida de los conteos (con cuántas
// operaciones y documentos trae), no solo un conteo; sin error,
// dice cuántos cuadran. La unicidad es por sesión: el mismo UUID
// en dos sesiones distintas no se marca (V7 juzga solo la carga de
// una sesión). El panel completo de V1–V8 con salto a la primera
// fila afectada es el Paso 20: aquí solo se presenta V7, junto a
// la tabla que juzga (Registro, donde viven las operaciones de
// cada complemento). Función pura.
export function renderValidacionV7Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v7>V7 — UUID de complemento no duplicado: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v7>V7 — UUID de complemento no duplicado: no aplica, no hay complementos para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  if (resultado.conError === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v7>V7 — UUID de complemento no duplicado: ${resultado.correctas} de ${resultado.complementos} complementos cuadran.${sinDatos}</p>`;
  }
  const fallos = resultado.fallos.map((fallo) => {
    const uuid = fallo.uuid == null || fallo.uuid === "" ? "sin UUID" : String(fallo.uuid);
    const archivo = fallo.archivo == null || fallo.archivo === "" ? "" : ` (${String(fallo.archivo)})`;
    const operaciones = `${fallo.operaciones} ${fallo.operaciones === 1 ? "operación" : "operaciones"}`;
    const documentos = `${fallo.documentos} ${fallo.documentos === 1 ? "documento" : "documentos"}`;
    return `<li>UUID ${escapeHtml(uuid)}${escapeHtml(archivo)}: segunda copia excluida de los conteos (${escapeHtml(operaciones)} y ${escapeHtml(documentos)} no se suman)</li>`;
  }).join("");
  return `<div class="th-pagos-validacion is-error" data-th-pagos-validacion-v7><p>V7 — UUID de complemento no duplicado: ${resultado.conError} de ${resultado.complementos} complementos no cuadran.${sinDatos}</p><ul>${fallos}</ul></div>`;
}

// Fase 2, Paso 19 — V8: monedas coherentes entre pago y
// documentos. El resultado de validarV8 se presenta con el formato
// de computeValidations (spec §9): si aplica o no aplica, cuántos
// documentos cuadran y cuántos avisos. V8 no tiene errores, solo
// avisos: un documento en otra moneda que su pago puede ser
// legítimo con tipo de cambio, así que el bloque los nombra sin
// marcarse como error; tampoco convierte importes. El panel
// completo de V1–V8 con salto a la primera fila afectada es el
// Paso 20: aquí solo se presenta V8, junto a la tabla que juzga
// (Detalle). Función pura.
export function renderValidacionV8Pagos(resultado) {
  if (resultado?.desactivada) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v8>V8 — Monedas coherentes: desactivada en esta sesión.</p>`;
  }
  if (!resultado || !resultado.aplica) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v8>V8 — Monedas coherentes: no aplica, no hay documentos para revisar.</p>`;
  }
  const sinDatos = resultado.noVerificables > 0
    ? ` ${resultado.noVerificables} sin datos para revisar.`
    : "";
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];
  if (avisos.length === 0) {
    return `<p class="th-pagos-motivo" data-th-pagos-validacion-v8>V8 — Monedas coherentes: ${resultado.correctas} de ${resultado.documentos} documentos cuadran.${sinDatos}</p>`;
  }
  const etiquetaAviso = avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`;
  const listaAvisos = avisos.map((aviso) => {
    const serieFolio = [aviso.serie, aviso.folio].filter((parte) => parte != null && parte !== "").join("-");
    const factura = aviso.idDocumento == null
      ? (serieFolio || "sin factura")
      : (serieFolio ? `${aviso.idDocumento} (${serieFolio})` : aviso.idDocumento);
    const detalle = aviso.motivo === "moneda-distinta-pago"
      ? `moneda ${escapeHtml(String(aviso.monedaDocumento))} distinta de la del pago (${escapeHtml(String(aviso.monedaPago))}); puede ser legítima con tipo de cambio, se revisa`
      : `moneda ${escapeHtml(String(aviso.monedaDocumento))} distinta de la de otros documentos del mismo pago`;
    return `<li>${escapeHtml(factura)}: ${detalle}</li>`;
  }).join("");
  return `<div class="th-pagos-validacion" data-th-pagos-validacion-v8><p>V8 — Monedas coherentes: ${resultado.correctas} de ${resultado.documentos} documentos cuadran. ${etiquetaAviso}: monedas distintas que deben verse antes de sumar.${sinDatos}</p><ul>${listaAvisos}</ul></div>`;
}

// Fase 2, Paso 10 — Salto de Registro a Detalle. Al seleccionar una
// operación en Registro, Detalle se filtra a los documentos de esa
// operación, y el breadcrumb interno muestra "viendo documentos de
// esta operación" con un botón para quitar el filtro. El filtro usa
// los enlaces del modelo (fila.operacionId), no folios de texto: dos
// facturas pueden compartir folio en series distintas y el salto
// sigue siendo exacto. No se crea ninguna vista nueva: es un filtro
// sobre la Detalle existente (Paso 7) que se compone con el filtro
// rápido por estado (Paso 8): con un salto activo, la barra del
// filtro cuenta solo los documentos de esa operación. El salto es
// también navegación: al elegir la operación, la pestaña activa
// cambia a Detalle.

// Fase 2, Paso 20 — Panel de validaciones con la presentación
// común (spec §9): las ocho reglas en un solo sitio, en el orden
// numerado, cada una con si aplica o no aplica, cuántas filas
// afecta y, cuando hay fila afectada, el salto a la primera
// (botón data-th-pagos-salto-validacion). Una regla desactivada
// por la configuración de la sesión se muestra como "desactivada
// en esta sesión" y nunca desaparece; una que no aplica dice que
// no aplica. El panel no juzga nada por su cuenta: recibe el
// resultado de computeValidationsPagos y el modelo (para resolver
// la primera fila afectada de V5 y V7). Función pura: sin estado.

// Las ocho reglas del panel, en el orden numerado del plan, con su
// título (el mismo de su bloque junto a la tabla) y la clave de
// conteo de su resultado ("cuántas filas afecta").
const REGLAS_PANEL_PAGOS = [
  { regla: "V1", titulo: "Monto del pago cuadra", filas: "operaciones" },
  { regla: "V2", titulo: "Saldo insoluto coherente", filas: "documentos" },
  { regla: "V3", titulo: "Parcialidades secuenciales", filas: "documentos" },
  { regla: "V4", titulo: "Forma de pago válida", filas: "operaciones" },
  { regla: "V5", titulo: "Totales del complemento", filas: "complementos" },
  { regla: "V6", titulo: "Fechas coherentes", filas: "operaciones" },
  { regla: "V7", titulo: "UUID de complemento no duplicado", filas: "complementos" },
  { regla: "V8", titulo: "Monedas coherentes", filas: "documentos" },
];

export function renderPanelValidacionesPagos(validaciones, modelo = null) {
  const reglas = Array.isArray(validaciones?.reglas) ? validaciones.reglas : [];
  const lineas = REGLAS_PANEL_PAGOS.map((meta) => {
    const resultado = reglas.find((item) => item?.regla === meta.regla) || null;
    if (!resultado || resultado.desactivada) {
      return `<li data-th-pagos-panel-regla="${meta.regla}">${meta.regla} — ${meta.titulo}: desactivada en esta sesión.</li>`;
    }
    if (!resultado.aplica) {
      return `<li data-th-pagos-panel-regla="${meta.regla}">${meta.regla} — ${meta.titulo}: no aplica, no hay ${meta.filas} para revisar.</li>`;
    }
    const total = resultado[meta.filas] || 0;
    const sinDatos = resultado.noVerificables > 0
      ? ` ${resultado.noVerificables} sin datos para revisar.`
      : "";
    const conAviso = resultado.conAviso || 0;
    const salto = primeraFilaAfectadaPagos(resultado, modelo);
    const boton = salto
      ? ` <button type="button" class="th-btn" data-th-pagos-salto-validacion="${meta.regla}">Ir a la primera fila</button>`
      : "";
    if (resultado.conError > 0) {
      const avisos = conAviso > 0
        ? ` ${conAviso} aviso${conAviso === 1 ? "" : "s"} además.`
        : "";
      return `<li class="is-error" data-th-pagos-panel-regla="${meta.regla}">${meta.regla} — ${meta.titulo}: ${resultado.conError} de ${total} ${meta.filas} no cuadran.${avisos}${sinDatos}${boton}</li>`;
    }
    if (conAviso > 0) {
      return `<li data-th-pagos-panel-regla="${meta.regla}">${meta.regla} — ${meta.titulo}: ${resultado.correctas} de ${total} ${meta.filas} cuadran. ${conAviso} aviso${conAviso === 1 ? "" : "s"}.${sinDatos}${boton}</li>`;
    }
    return `<li data-th-pagos-panel-regla="${meta.regla}">${meta.regla} — ${meta.titulo}: ${resultado.correctas} de ${total} ${meta.filas} cuadran.${sinDatos}</li>`;
  }).join("");
  return `<section class="th-pagos-panel-validaciones" data-th-pagos-panel-validaciones><h3>Validaciones</h3><ul>${lineas}</ul></section>`;
}

// Salta del panel de validaciones a la primera fila afectada por
// una regla: V2, V3 y V8 filtran Detalle a la operación del
// documento (reutiliza saltarADetallePagos, con su breadcrumb
// interno); V1, V4, V5, V6 y V7 activan Registro, donde la fila
// afectada queda marcada. Devuelve true solo cuando algo cambia:
// sin modelo, sin regla conocida, con la regla desactivada o sin
// fila afectada no cambia nada y no se repinta. Si ya se está en
// Registro y la regla es de Registro, tampoco hay cambio: la fila
// ya está a la vista y marcada.
export function saltarAValidacionPagos(regla) {
  const modelo = tablasHibridoState.pagosCarga?.modelo;
  if (!modelo) return false;
  const validaciones = computeValidationsPagos(modelo, { validacionesActivas: tablasHibridoState.pagosValidacionesActivas });
  const resultado = validaciones.reglas.find((item) => item.regla === regla) || null;
  const salto = primeraFilaAfectadaPagos(resultado, modelo);
  if (!salto) return false;
  if (salto.pestana === "detalle") return saltarADetallePagos(salto.operacionId);
  return cambiarPestanaPagos("registro");
}

// Salta de Registro a Detalle: guarda la operación elegida y cambia
// la pestaña activa a Detalle. Devuelve true solo cuando algo cambia
// (otra operación, o la pestaña no era Detalle); la misma operación
// con Detalle ya activa no cambia nada. Un id no entero no es una
// operación del modelo y no cambia nada.
export function saltarADetallePagos(operacionId) {
  if (!Number.isInteger(operacionId)) return false;
  if (tablasHibridoState.pagosOperacionDetalle === operacionId && tablasHibridoState.pagosPestana === "detalle") return false;
  tablasHibridoState.pagosOperacionDetalle = operacionId;
  tablasHibridoState.pagosPestana = "detalle";
  return true;
}

// Quita el salto: Detalle vuelve a mostrar todos sus documentos. La
// pestaña no cambia (se sigue en Detalle). Devuelve true solo cuando
// había un salto activo.
export function quitarSaltoPagos() {
  if (tablasHibridoState.pagosOperacionDetalle == null) return false;
  tablasHibridoState.pagosOperacionDetalle = null;
  return true;
}

// Filtra las filas de Detalle a los documentos de una operación, por
// el enlace interno del modelo (fila.operacionId), nunca por folio de
// texto. Sin operación (null) devuelve todas las filas, en el mismo
// orden; una operación sin documentos (o que no existe en el modelo)
// devuelve la lista vacía, sin inventar filas. Función pura: sin
// estado.
export function filtrarFilasDetallePorOperacion(filas, operacionId) {
  const lista = Array.isArray(filas) ? filas : [];
  if (operacionId == null) return [...lista];
  return lista.filter((fila) => fila?.operacionId === operacionId);
}

// Dibuja el breadcrumb interno del salto: la frase del plan y el
// botón para quitar el filtro. Sin salto activo no dibuja nada. La
// frase es la del plan, sin el número de operación: el salto usa el
// id interno del modelo y el número visible puede no existir (una
// operación en efectivo no trae NumOperacion). Función pura: sin
// estado.
export function renderSaltoPagos(operacionId) {
  if (operacionId == null) return "";
  return `<p class="th-pagos-salto" data-th-pagos-salto-activo>viendo documentos de esta operación <button type="button" class="th-btn" data-th-pagos-quitar-salto>Quitar filtro</button></p>`;
}

// Fase 2, Paso 11 — Botón Restablecer con confirmación y retorno.
//
// El botón Restablecer de Pagos descarta la carga y el borrador de
// la sesión activa (solo de esa sesión) y deja la sesión vacía y
// lista para otra carga. Descartar nunca es un clic sin retorno: el
// botón primero pide confirmación explicando qué se descarta, y
// antes de descartar guarda una copia recuperable del estado
// descartado dentro de la misma sesión, recuperable desde el propio
// aviso durante la sesión de trabajo. En esta fase no hay un
// borrador persistente de Pagos (llega en la Fase 3,
// pagos_borradores) y el lote vive en el estado de la página (spec
// §14): el estado descartado es la carga (pagosCarga) y la vista
// asociada (pestaña, filtro y salto). La copia se consume al
// recuperarla y se limpia al cargar un ZIP nuevo o al cambiar de RFC
// o de sesión: el alcance es exactamente una sesión. No se toca
// ninguna otra sesión ni el catálogo de RFC, y el resto del Creador
// (plantilla, columnas, periodo, RFC activo, sesiones creadas) no se
// toca: el Restablecer es solo de Pagos.

// Estado del botón Restablecer: habilitado solo cuando hay algo que
// descartar (una carga completa o un error de carga); sin carga, o
// con una carga en curso, deshabilitado con su motivo, como el botón
// de subida del Paso 1. Mientras la confirmación está en pantalla
// el botón queda deshabilitado sin motivo: el aviso ya explica qué
// pasa. Función pura: sin DOM ni estado.
export function estadoBotonRestablecerPagos({ carga = null, pendiente = false } = {}) {
  if (pendiente) return { habilitado: false, motivo: "" };
  const estado = carga?.estado || "vacia";
  if (estado === "procesando") return { habilitado: false, motivo: "Hay una carga en curso." };
  if (estado === "vacia") return { habilitado: false, motivo: "Sin carga en esta sesión." };
  return { habilitado: true, motivo: "" };
}

// Pide la confirmación: muestra el aviso y todavía no borra nada.
// Devuelve true solo cuando algo cambia (hay algo que descartar y
// no había ya una confirmación en pantalla).
export function pedirRestablecerPagos() {
  if (tablasHibridoState.pagosRestablecerPendiente) return false;
  const boton = estadoBotonRestablecerPagos({ carga: tablasHibridoState.pagosCarga });
  if (!boton.habilitado) return false;
  tablasHibridoState.pagosRestablecerPendiente = true;
  return true;
}

// Cancela la confirmación: vuelve sin borrar nada. Devuelve true
// solo cuando había una confirmación en pantalla.
export function cancelarRestablecerPagos() {
  if (!tablasHibridoState.pagosRestablecerPendiente) return false;
  tablasHibridoState.pagosRestablecerPendiente = false;
  return true;
}

// Confirma el restablecimiento: guarda primero la copia
// recuperable del estado descartado y luego deja la sesión vacía
// (carga vacía, pestaña en Detalle, filtro en "todas", sin salto) y
// lista para otra carga. La sesión activa, el RFC y las sesiones
// creadas no se tocan. Devuelve false sin borrar nada cuando no
// había confirmación en pantalla: sin confirmación no se borra nada.
export function confirmarRestablecerPagos() {
  if (!tablasHibridoState.pagosRestablecerPendiente) return false;
  // La copia comparte la referencia del modelo: el modelo nunca se
  // muta en su sitio, cada carga lo reemplaza entero (Paso 1), así
  // que la copia sigue siendo el estado descartado exacto; solo la
  // lista de errores se copia, porque es la única parte que se
  // construye por acumulación.
  tablasHibridoState.pagosRestablecerCopia = {
    carga: { ...tablasHibridoState.pagosCarga, errores: [...(tablasHibridoState.pagosCarga.errores || [])] },
    pestana: tablasHibridoState.pagosPestana,
    filtro: tablasHibridoState.pagosFiltroDetalle,
    operacion: tablasHibridoState.pagosOperacionDetalle,
  };
  tablasHibridoState.pagosCarga = { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
  tablasHibridoState.pagosPestana = "detalle";
  tablasHibridoState.pagosLibroDiarioRemoto = null;
  tablasHibridoState.pagosFiltroDetalle = "todas";
  tablasHibridoState.pagosOperacionDetalle = null;
  tablasHibridoState.pagosRestablecerPendiente = false;
  // Fase 4, Paso 11 — Restablecer descarta la carga: la ventana de
  // Excel y su borrador apuntaban a ese modelo, así que se cierran
  // con él.
  tablasHibridoState.pagosExcelModal = null;
  // F2 — La ventana flotante con la tabla apuntaba a ese modelo: se
  // cierra con la carga, como la de Excel.
  tablasHibridoState.pagosRejillaFlotante = null;
  // G1 — Restablecer vacía el overlay de la rejilla: las ediciones
  // eran sobre la carga descartada. Recuperar la copia restaura la
  // carga, no el overlay (como la ventana de Excel, que descarta su
  // borrador al cerrar).
  limpiarEdicionesRejillaPagos();
  return true;
}

// Recupera la copia guardada al confirmar: la carga y la vista
// vuelven tal como estaban antes de descartar. La copia se consume
// al recuperarla: el aviso desaparece y no se puede recuperar dos
// veces lo mismo. Devuelve false cuando no hay copia que recuperar.
export function recuperarCopiaPagos() {
  const copia = tablasHibridoState.pagosRestablecerCopia;
  if (!copia) return false;
  tablasHibridoState.pagosCarga = { ...copia.carga, errores: [...(copia.carga.errores || [])] };
  tablasHibridoState.pagosPestana = copia.pestana;
  tablasHibridoState.pagosFiltroDetalle = copia.filtro;
  tablasHibridoState.pagosOperacionDetalle = copia.operacion;
  tablasHibridoState.pagosRestablecerCopia = null;
  return true;
}

// Dibuja el botón Restablecer y, según el estado, el aviso de
// confirmación o el aviso con la copia recuperable. El botón se ve
// siempre, deshabilitado con su motivo cuando no hay nada que
// descartar (nunca oculto en silencio). La confirmación explica que
// se descarta la carga y el borrador de la sesión activa (solo de
// esa sesión) y que antes de descartar se guarda una copia
// recuperable; el aviso de la copia ofrece recuperarla durante la
// sesión de trabajo. Función pura: sin estado.
export function renderRestablecerPagos({ carga = null, pendiente = false, copia = null } = {}) {
  const boton = estadoBotonRestablecerPagos({ carga, pendiente });
  let html = `<button type="button" class="th-btn" data-th-pagos-restablecer${boton.habilitado ? "" : " disabled"}>Restablecer</button>`;
  if (boton.motivo) {
    html += `<p class="th-pagos-motivo">${escapeHtml(boton.motivo)}</p>`;
  }
  if (pendiente) {
    html += `<div class="th-pagos-confirmar" data-th-pagos-restablecer-confirmacion><p>¿Restablecer la sesión? Se descarta la carga y el borrador de la sesión activa (solo de esta sesión). Antes de descartar se guarda una copia recuperable.</p><button type="button" class="th-btn th-btn-coral" data-th-pagos-restablecer-confirmar>Confirmar restablecimiento</button> <button type="button" class="th-btn" data-th-pagos-restablecer-cancelar>Cancelar</button></div>`;
  }
  if (copia) {
    html += `<p class="th-pagos-aviso" data-th-pagos-restablecer-aviso>Sesión restablecida. La carga descartada está guardada en esta sesión. <button type="button" class="th-btn" data-th-pagos-recuperar>Recuperar la carga descartada</button></p>`;
  }
  return html;
}

// Fase 4, Paso 4 — Tablero Resumen: tarjetas de KPI y tabla de
// distribución por forma de pago. Los valores salen de
// `resumenPagos` (aggregate.js) sobre el modelo cargado: la vista
// nunca calcula sus propios KPI, solo dibuja la salida del motor
// (plan, Fase 4, Paso 1; spec §8 Vista 1: "Todos los valores salen
// de aggregate.js sobre los datos reales del ZIP cargado"). Es la
// misma función que devuelve GET /api/pagos/resumen (Paso 3), así
// que la vista y la ruta no pueden discrepar en el cálculo; la
// ruta queda para los consumidores del servidor (la exportación de
// los Pasos 6–9) y para el cambio de cliente que hará que la vista
// la consuma directamente (decisión abierta 11 de la Fase 3: hoy
// la sesión activa es local, sin id de servidor, y la ruta exige
// el sesion_id del servidor). Los renderers reciben el resumen ya
// construido y no tocan el estado: sin resumen no hay tablero,
// solo el motivo, nunca ceros que parezcan datos.
//
// Importe con su moneda: `money()` formatea en MXN, así que el
// código de moneda se escribe junto al importe (siempre: con una
// sola moneda el código dice de qué moneda es el total; con varias
// es lo que distingue un renglón de otro). Sin moneda conocida, el
// importe va sin código y el porcentaje es "—": sin denominador no
// hay porcentaje que calcular y no se inventa ninguno.
function formatoImportePagos(importe, moneda = null) {
  if (typeof importe !== "number" || !Number.isFinite(importe)) return "—";
  const texto = money(importe);
  const codigo = typeof moneda === "string" && moneda.trim() ? moneda.trim().toUpperCase() : "";
  return codigo ? `${codigo} ${texto}` : texto;
}

function formatoPorcentajePagos(porcentaje) {
  if (typeof porcentaje !== "number" || !Number.isFinite(porcentaje)) return "—";
  return `${porcentaje.toFixed(2)}%`;
}

// Fase 4, Paso 5 — Gráfico del Resumen (barras por forma de pago).
// Un solo gráfico, parametrizable por la medida: la medida sale de
// la configuración efectiva de la sesión (Sección 0, Paso 5) y
// cambiar el parámetro cambia el gráfico y su título sin tocar
// código. El gráfico grafica las filas de
// `distribucionPorFormaPago` tal cual: no recalcula importes ni
// porcentajes, no reordena (las filas ya vienen ordenadas por
// moneda y clave) y no inventa barras. Cada barra es una fila de
// la distribución; sin filas no hay gráfico.
//
// Medidas admitidas: "importe" (el importe de la fila, con su
// moneda), "conteo" (las operaciones de la fila) y "porcentaje"
// (el porcentaje de la fila, ya dividido por el total de su
// moneda). `medidaGraficoResumen` lee la clave
// `resumenGraficoMedida` de la configuración efectiva que le
// pasan; cualquier otro valor (ausente, no texto, fuera de las
// tres) es la medida por defecto, "importe", nunca un error.
//
// Varias monedas: las filas son (moneda, forma), así que el
// gráfico agrupa por moneda y cada grupo tiene su propia escala
// (el ancho es relativo al máximo de su grupo) y su propio
// subtítulo con la moneda: nunca se mezclan monedas en una misma
// escala sin decirlo (V8). Las filas sin moneda conocida van en
// un grupo "Sin moneda"; en la medida porcentaje su porcentaje es
// null y la barra va en cero con el valor "—".
//
// El plan no ordena estilos en este paso (igual que el Paso 4, que
// dejó las clases semánticas sin CSS): la geometría mínima de la
// barra (display, alto y color) viaja inline en el relleno, con el
// color coral de la app (`--fiscal-coral`) y su valor como
// respaldo, para que la barra se vea sin hoja de estilos nueva; el
// ancho es el único dato y va en el mismo style. Un paso posterior
// de estilos puede mover la presentación a la hoja de estilos.
const MEDIDAS_GRAFICO_RESUMEN = ["importe", "conteo", "porcentaje"];
const TITULOS_GRAFICO_RESUMEN = {
  importe: "Distribución por forma de pago — Importe",
  conteo: "Distribución por forma de pago — Operaciones",
  porcentaje: "Distribución por forma de pago — Porcentaje",
};

export function medidaGraficoResumen(config) {
  const medida = config && typeof config === "object" && !Array.isArray(config)
    ? config.resumenGraficoMedida
    : undefined;
  return MEDIDAS_GRAFICO_RESUMEN.includes(medida) ? medida : "importe";
}

function valorBarraGrafico(fila, medida) {
  if (medida === "conteo") {
    return typeof fila?.operaciones === "number" && Number.isFinite(fila.operaciones) ? fila.operaciones : null;
  }
  if (medida === "porcentaje") {
    return typeof fila?.porcentaje === "number" && Number.isFinite(fila.porcentaje) ? fila.porcentaje : null;
  }
  return typeof fila?.importe === "number" && Number.isFinite(fila.importe) ? fila.importe : null;
}

function textoValorBarraGrafico(fila, medida) {
  if (medida === "conteo") {
    const valor = valorBarraGrafico(fila, medida);
    return valor === null ? "—" : String(valor);
  }
  if (medida === "porcentaje") return formatoPorcentajePagos(fila?.porcentaje);
  return formatoImportePagos(fila?.importe, fila?.moneda);
}

// Dibuja el gráfico del Resumen: barras horizontales por forma de
// pago, una por fila de la distribución. El título cambia con la
// medida y el ancho de cada barra es relativo al máximo de su grupo
// de moneda. Sin filas no hay gráfico. Función pura: sin estado.
export function renderGraficoDistribucionPagos(resumen, config = null) {
  const filas = Array.isArray(resumen?.distribucionPorFormaPago) ? resumen.distribucionPorFormaPago : [];
  if (!filas.length) return "";
  const medida = medidaGraficoResumen(config);
  const grupos = [];
  for (const fila of filas) {
    const moneda = typeof fila?.moneda === "string" && fila.moneda.trim() ? fila.moneda.trim().toUpperCase() : null;
    let grupo = grupos.find((g) => g.moneda === moneda);
    if (!grupo) {
      grupo = { moneda, filas: [] };
      grupos.push(grupo);
    }
    grupo.filas.push(fila);
  }
  const gruposHtml = grupos.map((grupo) => {
    const valores = grupo.filas.map((fila) => valorBarraGrafico(fila, medida));
    const maximo = valores.reduce((max, valor) => (valor !== null && valor > max ? valor : max), 0);
    const barras = grupo.filas.map((fila) => {
      const nombre = nombreFormaPago(fila.formaPago);
      const formaTexto = nombre ? `${fila.formaPago} — ${nombre}` : String(fila.formaPago);
      const valor = valorBarraGrafico(fila, medida);
      const ancho = valor !== null && maximo > 0 ? (valor / maximo) * 100 : 0;
      return `<li class="th-pagos-grafico-barra" data-th-pagos-grafico-barra="${escapeHtml(String(fila.formaPago))}"><span class="th-pagos-grafico-etiqueta">${escapeHtml(formaTexto)}</span><div class="th-pagos-grafico-riel"><span class="th-pagos-grafico-relleno" style="display:block;height:14px;background:var(--fiscal-coral,#E98268);width:${ancho.toFixed(2)}%"></span></div><span class="th-pagos-grafico-valor">${escapeHtml(textoValorBarraGrafico(fila, medida))}</span></li>`;
    }).join("");
    const subtitulo = grupo.moneda === null ? "Sin moneda" : grupo.moneda;
    return `<div class="th-pagos-grafico-grupo" data-th-pagos-grafico-moneda="${escapeHtml(subtitulo)}"><h4>${escapeHtml(subtitulo)}</h4><ul>${barras}</ul></div>`;
  }).join("");
  return `<div class="th-pagos-grafico" data-th-pagos-grafico data-th-pagos-grafico-medida="${medida}"><h3>${escapeHtml(TITULOS_GRAFICO_RESUMEN[medida])}</h3>${gruposHtml}</div>`;
}

// Dibuja las siete tarjetas de KPI del Resumen (plan, Fase 4,
// Paso 1): complementos, CFDI relacionados, operaciones,
// documentos, total pagado, liquidados y con saldo. Con varias
// monedas el total único es null y la tarjeta muestra los totales
// por moneda, nunca un número sumado (V8: nunca se suman dólares
// con pesos). Función pura: sin estado.
export function renderTarjetasResumenPagos(resumen) {
  const total = resumen?.totalPagado ?? null;
  const porMoneda = resumen?.totalPagadoPorMoneda && typeof resumen.totalPagadoPorMoneda === "object"
    ? resumen.totalPagadoPorMoneda
    : {};
  const monedas = Object.keys(porMoneda);
  let totalHtml;
  if (typeof total === "number" && Number.isFinite(total)) {
    const monedaUnica = monedas.length === 1 ? monedas[0] : null;
    totalHtml = escapeHtml(formatoImportePagos(total, monedaUnica));
  } else if (monedas.length) {
    totalHtml = monedas
      .map((moneda) => `<span class="th-pagos-kpi-moneda">${escapeHtml(formatoImportePagos(porMoneda[moneda], moneda))}</span>`)
      .join("");
  } else {
    totalHtml = "—";
  }
  const tarjetas = [
    { clave: "complementos", etiqueta: "Complementos", valor: String(resumen?.complementos ?? 0) },
    { clave: "cfdi", etiqueta: "CFDI relacionados", valor: String(resumen?.cfdiRelacionados ?? 0) },
    { clave: "operaciones", etiqueta: "Operaciones", valor: String(resumen?.operaciones ?? 0) },
    { clave: "documentos", etiqueta: "Documentos", valor: String(resumen?.documentos ?? 0) },
    { clave: "total", etiqueta: "Total pagado", valor: totalHtml },
    { clave: "liquidados", etiqueta: "Liquidados", valor: String(resumen?.liquidados ?? 0) },
    { clave: "con-saldo", etiqueta: "Con saldo", valor: String(resumen?.conSaldo ?? 0) },
  ];
  return `<ul class="th-pagos-kpi" data-th-pagos-kpi>${tarjetas.map(({ clave, etiqueta, valor }) => `<li class="th-pagos-kpi-tarjeta" data-th-pagos-kpi="${clave}"><span class="th-pagos-kpi-etiqueta">${escapeHtml(etiqueta)}</span><strong class="th-pagos-kpi-valor">${valor}</strong></li>`).join("")}</ul>`;
}

// Dibuja la tabla de distribución por forma de pago (spec §8,
// Vista 1): Forma de pago | Monto | % | Ops, en ese orden. La
// forma se muestra como clave + nombre oficial del catálogo
// ("03 — Transferencia electrónica de fondos"); una clave fuera
// del catálogo se muestra solo con su clave, sin inventarle un
// nombre. Sin filas no hay tabla: con el modelo vacío no se dibuja
// una tabla vacía. Función pura: sin estado.
export function renderTablaDistribucionPagos(resumen) {
  const filas = Array.isArray(resumen?.distribucionPorFormaPago) ? resumen.distribucionPorFormaPago : [];
  if (!filas.length) return "";
  const encabezados = ["Forma de pago", "Monto", "%", "Ops"];
  const head = `<thead><tr>${encabezados.map((etiqueta) => `<th>${escapeHtml(etiqueta)}</th>`).join("")}</tr></thead>`;
  const body = filas.map((fila) => {
    const nombre = nombreFormaPago(fila.formaPago);
    const formaTexto = nombre ? `${fila.formaPago} — ${nombre}` : String(fila.formaPago);
    return `<tr><td>${escapeHtml(formaTexto)}</td><td>${escapeHtml(formatoImportePagos(fila.importe, fila.moneda))}</td><td>${escapeHtml(formatoPorcentajePagos(fila.porcentaje))}</td><td>${fila.operaciones}</td></tr>`;
  }).join("");
  return `<table class="th-pagos-distribucion" data-th-pagos-distribucion>${head}<tbody>${body}</tbody></table>`;
}

// Dibuja el tablero Resumen completo: tarjetas de KPI, aviso de
// duplicados excluidos cuando los hay ("N duplicados excluidos de
// los conteos", V7), gráfico de la distribución (Fase 4, Paso 5,
// entre las tarjetas y la tabla) y tabla de distribución. Sin un
// resumen válido no dibuja nada que parezca un tablero: devuelve el
// motivo, nunca ceros. `config` es la configuración efectiva de la
// sesión (la resuelve quien renderiza con `resolvePagosConfig`);
// sin ella el gráfico usa la medida por defecto ("importe").
// Función pura: sin estado.
export function renderResumenPagos(resumen, config = null) {
  if (!resumen || typeof resumen !== "object" || Array.isArray(resumen)) {
    return `<p class="th-pagos-motivo">Sin resumen: sube un ZIP de Pagos en esta sesión para ver el resumen.</p>`;
  }
  const duplicados = typeof resumen.duplicadosExcluidos === "number" ? resumen.duplicadosExcluidos : 0;
  const aviso = duplicados > 0
    ? `<p class="th-pagos-aviso" data-th-pagos-resumen-duplicados>${duplicados} ${duplicados === 1 ? "duplicado excluido" : "duplicados excluidos"} de los conteos</p>`
    : "";
  return `<div class="th-pagos-resumen" data-th-pagos-resumen>${renderTarjetasResumenPagos(resumen)}${aviso}${renderGraficoDistribucionPagos(resumen, config)}${renderTablaDistribucionPagos(resumen)}</div>`;
}

// Fase 5, Paso 3 — Catálogo de escenarios: la matriz de
// `catalogo.js` como tabla. Es la única vista sin filtro por
// usuario, RFC ni sesión, y su cabecera lo dice: el catálogo es
// el mismo para todos, así que la vista no depende de la sesión
// activa ni de ninguna carga (por eso `renderContenidoPestanaPagos`
// la dibuja antes de mirar el breadcrumb o la carga, y nunca
// muestra en ella ningún dato de sesión). Las columnas son las de
// la matriz: id, nombre, descripción, qué debería pasar y una por
// regla V1–V8 con su veredicto esperado, en el orden de
// `REGLAS_CATALOGO` — las mismas que la hoja Catalogo_Escenarios
// del workbook, que se construye desde el mismo módulo: un solo
// origen, no pueden divergir. Los veredictos son los de la matriz
// ("correcta", "error", "aviso", "no-aplica"), sin traducirlos ni
// resumirlos en una sola columna: resumirlos perdería qué regla
// marca cada escenario. Función pura: sin estado.
export function renderCatalogoPagos() {
  const encabezados = ["Escenario", "Nombre", "Descripción", "Qué debería pasar", ...REGLAS_CATALOGO];
  const filas = ESCENARIOS_PAGOS.map((escenario) => {
    const veredictos = REGLAS_CATALOGO.map((regla) => {
      const veredicto = escenario?.validaciones?.[regla] ?? "—";
      return `<td data-th-pagos-catalogo-veredicto="${escapeHtml(veredicto)}">${escapeHtml(veredicto)}</td>`;
    }).join("");
    return `<tr><td>${escapeHtml(escenario?.id ?? "—")}</td><td>${escapeHtml(escenario?.nombre ?? "—")}</td><td>${escapeHtml(escenario?.descripcion ?? "—")}</td><td>${escapeHtml(escenario?.deberiaPasar ?? "—")}</td>${veredictos}</tr>`;
  }).join("");
  return `<div class="th-pagos-catalogo" data-th-pagos-catalogo><p class="th-pagos-catalogo-nota">Esta vista no se filtra por usuario, RFC ni sesión: el catálogo de escenarios es el mismo para todos.</p><table class="th-pagos-catalogo-tabla"><thead><tr>${encabezados.map((encabezado) => `<th>${escapeHtml(encabezado)}</th>`).join("")}</tr></thead><tbody>${filas}</tbody></table></div>`;
}

// C1 — Dibuja los artefactos creados por Nora en la pestaña
// "Creados": cada artefacto con su título, su origen (las
// herramientas de las que salen sus datos), su fuente y vigencia
// oficiales cuando las tiene, su tabla completa y su botón Eliminar
// (retira solo el artefacto guardado: es derivable y se vuelve a
// crear). Sin artefactos, la vista queda vacía con su motivo: pide
// uno desde Nora. Función pura: sin estado.
export function renderArtefactosCreados(artefactos = []) {
  const lista = sanearArtefactosCreados(artefactos);
  if (!lista.length) {
    return `<div class="th-pagos-creados" data-th-pagos-creados><p class="th-pagos-motivo">Sin artefactos creados todavía: pídele uno a Nora desde el panel («Crear») o con un mensaje («crea el catálogo de cuentas»).</p></div>`;
  }
  const bloques = lista.map((artefacto) => {
    const columnas = artefacto.columnas ?? [];
    const head = `<thead><tr>${columnas.map((columna) => `<th>${escapeHtml(columna.etiqueta)}</th>`).join("")}</tr></thead>`;
    const body = (artefacto.filas ?? []).map((fila) => `<tr>${columnas.map((columna, indice) => {
      const celda = fila[indice];
      const texto = columna.tipo === "dinero" && typeof celda === "number" && Number.isFinite(celda)
        ? dineroPropuesta(celda)
        : String(celda ?? "");
      return `<td>${escapeHtml(texto)}</td>`;
    }).join("")}</tr>`).join("");
    const meta = [
      artefacto.origen ? `Origen: ${artefacto.origen}` : "",
      artefacto.fuente ? `Fuente: ${artefacto.fuente}` : "",
      artefacto.vigencia ? `Vigencia: ${artefacto.vigencia}` : "",
      artefacto.creadoEn ? `Creado: ${artefacto.creadoEn.slice(0, 10)}` : "",
    ].filter(Boolean).join(" · ");
    return `<section class="th-artefacto" data-th-artefacto="${escapeHtml(artefacto.id)}">
      <div class="th-artefacto-head"><h3>${escapeHtml(artefacto.titulo)}</h3>
      <button type="button" class="th-btn th-btn-ghost th-btn-small" data-th-artefacto-eliminar="${escapeHtml(artefacto.id)}">Eliminar</button></div>
      ${artefacto.descripcion ? `<p>${escapeHtml(artefacto.descripcion)}</p>` : ""}
      ${meta ? `<p class="th-artefacto-meta">${escapeHtml(meta)}</p>` : ""}
      <table class="th-artefacto-tabla">${head}<tbody>${body}</tbody></table>
    </section>`;
  }).join("");
  return `<div class="th-pagos-creados" data-th-pagos-creados>${bloques}</div>`;
}

// Contenido de la pestaña activa. `breadcrumb` es el del Paso 3, ya
// calculado por quien renderiza: cuando falta un nivel, la pestaña
// queda vacía con su motivo, sin recalcularlo. Sin carga, queda vacía
// con su motivo; con carga, Detalle muestra su tabla (Paso 7) con la
// barra del filtro rápido (Paso 8) y, cuando hay un salto activo
// (Paso 10, `operacion` es el id interno de la operación elegida),
// solo los documentos de esa operación con su breadcrumb interno;
// Registro muestra la suya (Paso 9), sin inventar filas; Libro diario
// (Reparación G, Problema 3) muestra el libro derivado de la sesión,
// con la derivación local del modelo como fuente principal y las
// filas de GET /api/pagos/libro-diario (`libroRemoto`) solo cuando
// cuadran en número con la carga en pantalla. La excepción es
// Catálogo (Fase 5, Paso 3): no se filtra por usuario, RFC ni sesión,
// así que se dibuja sin mirar el breadcrumb ni la carga.
// Función pura: sin estado.
// F2 — La rejilla de la pestaña activa, para la ventana flotante:
// mismo cálculo que llevaban las pestañas Detalle/Registro (filas
// del modelo efectivo + validaciones + sincronización de la rejilla),
// pero el HTML se dibuja dentro de la ventana, no en la pestaña. Sin
// carga lista, sin modelo o en otra pestaña no hay rejilla que
// mostrar. Sin `modeloEfectivo` o `validaciones` (llamada directa,
// como en los tests) se calculan aquí desde el overlay vivo.
export function contenidoRejillaVentanaPagos({ pestana = "detalle", carga = null, filtro = "todas", operacion = null, validaciones = null, modeloEfectivo = null } = {}) {
  const activa = pestana === "registro" ? "registro" : pestana === "detalle" ? "detalle" : null;
  if (!activa) return "";
  if (!carga || carga.estado !== "lista" || !carga.modelo) return "";
  const efectivo = modeloEfectivo ?? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
  const lista = validaciones ?? computeValidationsPagos(efectivo, { validacionesActivas: tablasHibridoState.pagosValidacionesActivas });
  if (activa === "detalle") {
    const filas = filtrarFilasDetallePorOperacion(filasDetallePagos(efectivo), operacion);
    const filasVisibles = filtrarFilasDetallePagos(filas, filtro);
    const rejilla = sincronizarRejillaDetallePagos(filasVisibles);
    return renderRejillaDetallePagos({
      filas: filasVisibles,
      v2: lista.reglas[1],
      v3: lista.reglas[2],
      v8: lista.reglas[7],
      validaciones: lista,
      ediciones: tablasHibridoState.pagosEdicionesRejilla,
      rejilla,
    });
  }
  const filas = filasRegistroPagos(efectivo);
  const rejillaRegistro = sincronizarRejillaRegistroPagos(filas);
  return renderRejillaRegistroPagos({
    filas,
    v1: lista.reglas[0],
    v4: lista.reglas[3],
    v6: lista.reglas[5],
    v7: lista.reglas[6],
    validaciones: lista,
    ediciones: tablasHibridoState.pagosEdicionesRejilla,
    rejilla: rejillaRegistro,
  });
}

export function renderContenidoPestanaPagos({ pestana = "detalle", breadcrumb = null, carga = null, filtro = "todas", operacion = null, validaciones = null, resumen = null, config = null, libroRemoto = null, modeloEfectivo = null, noraHtml = "", noraEnVentana = false, artefactos = null } = {}) {
  const activa = pestana === "registro" || pestana === "resumen" || pestana === "catalogo" || pestana === "libro" || pestana === "creados" ? pestana : "detalle";  const ruta = breadcrumb || breadcrumbPagos({});
  let contenido = "";
  if (activa === "catalogo") {
    // Fase 5, Paso 3 — El Catálogo no se filtra por usuario, RFC
    // ni sesión: se dibuja sin mirar el breadcrumb ni la carga.
    contenido = renderCatalogoPagos();
  } else if (activa === "creados") {
    // C1 — Los artefactos creados por Nora no necesitan carga: el
    // catálogo sale de Pólizas y las dinámicas de la sesión; sin
    // artefactos, la vista queda vacía con su motivo.
    contenido = renderArtefactosCreados(artefactos ?? tablasHibridoState.artefactosCreados);
  } else if (!ruta.completo) {
    contenido = `<p class="th-pagos-motivo">${escapeHtml(ruta.motivo)}</p>`;
  } else if (!carga || carga.estado !== "lista" || !carga.modelo) {
    contenido = `<p class="th-pagos-motivo">Sin carga todavía: sube un ZIP de Pagos en esta sesión para ver ${activa === "resumen" ? "el resumen" : activa === "registro" ? "las operaciones de pago" : activa === "libro" ? "el libro diario" : "los documentos relacionados"}.</p>`;
  } else if (activa === "resumen") {
    // Fase 4, Paso 4 — El tablero se alimenta de `resumenPagos`
    // sobre el modelo cargado (mismo cálculo que la ruta del Paso
    // 3, sin duplicarlo). `resumen` es el ya calculado por quien
    // renderiza (una sola vez por repintado, como `validaciones`);
    // sin él (llamada directa, como en los tests) se calcula aquí.
    // G2 — El Resumen se deriva del MODELO EFECTIVO (overlay
    // aplicado): una edición de monto en Registro mueve el total
    // pagado y la distribución por forma de pago, como en el
    // prototipo ("si editas una celda, este resumen se mueve con
    // ella"). Sin `modeloEfectivo` (llamada directa) se calcula
    // aquí desde el overlay vivo.
    // Fase 4, Paso 5 — `config` es la configuración efectiva de la
    // sesión, que resuelve quien renderiza; el gráfico del tablero
    // toma de ahí su medida.
    const efectivoResumen = modeloEfectivo ?? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
    contenido = renderResumenPagos(resumen ?? resumenPagos(efectivoResumen), config);
  } else if (activa === "detalle") {
    // G1 — Detalle es la rejilla editable: las filas se leen del
    // MODELO EFECTIVO (overlay aplicado + insoluto recalculado) y las
    // validaciones V2/V3/V8 se juzgan sobre ese mismo modelo. El
    // reporte de parseo sigue sobre el modelo cargado (lo que entró,
    // no los valores vigentes). G2 — Resumen y Libro también se
    // derivan del modelo efectivo; el Catálogo no deriva nada del
    // modelo (es el catálogo de escenarios, Fase 5 Paso 3) y no se
    // toca. Sin `modeloEfectivo` (llamada directa, como en los tests)
    // se calcula aquí desde el overlay vivo.
    const efectivo = modeloEfectivo ?? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
    const filas = filtrarFilasDetallePorOperacion(filasDetallePagos(efectivo), operacion);
    // Fase 2, Paso 20 — Las validaciones se calculan por
    // computeValidationsPagos, una sola vez por repintado y con la
    // configuración de la sesión: el contenido de la pestaña y el
    // panel comparten los mismos resultados, así que una regla
    // desactivada se muestra aquí como "desactivada en esta
    // sesión" y su fila no queda marcada (sus fallos están vacíos).
    // Sin `validaciones` (llamada directa, como en los tests) se
    // calculan aquí mismo.
    // Fase 2, Paso 13 — V2 se calcula sobre el modelo efectivo y se
    // presenta junto a la tabla que juzga: el bloque nombra el
    // documento incoherente con su diferencia exacta y su fila queda
    // marcada. El bloque juzga la carga completa, no el subconjunto
    // que deja el filtro o el salto: con un filtro activo, la tabla
    // muestra solo sus filas, pero el bloque sigue diciendo cuántos
    // documentos de la carga cuadran. El panel completo de V1–V8 es
    // el Paso 20.
    // Fase 2, Paso 14 — V3 se calcula igual, sobre el mismo modelo,
    // y se presenta junto a V2 antes de la tabla: su bloque nombra
    // el documento con error de secuencia y el aviso cuando la
    // secuencia empieza después de la 1, y sus filas quedan
    // marcadas (error o aviso). Como V2, juzga la carga completa.
    // Fase 2, Paso 19 — V8 se calcula igual, sobre el mismo modelo,
    // y se presenta junto a V2 y V3 antes de la tabla: su bloque
    // nombra el documento con moneda distinta y sus filas quedan
    // marcadas como aviso junto a la factura. Como V2 y V3, juzga
    // la carga completa: V8 no tiene errores, solo avisos.
    const lista = validaciones ?? computeValidationsPagos(efectivo, { validacionesActivas: tablasHibridoState.pagosValidacionesActivas });
    const v2 = lista.reglas[1];
    const v3 = lista.reglas[2];
    const v8 = lista.reglas[7];
    // Fase 4, Paso 11 — El botón "Ver tabla en Excel" abre la
    // ventana flotante con la tabla de esta pestaña. Va antes de
    // la tabla, junto al filtro rápido.
    // F2 — La rejilla ya no va incrustada en la pestaña: vive en la
    // ventana flotante ("Abrir tabla"), con Nora en su lateral. La
    // pestaña conserva los dos botones, el salto, el filtro y los
    // bloques V2/V3/V8; la rejilla se dibuja en la ventana con
    // `contenidoRejillaVentanaPagos`.
    const contenidoDetalle = renderBotonRejillaFlotante({ breadcrumb: ruta, carga }) + renderBotonExcelModal({ breadcrumb: ruta, carga }) + renderSaltoPagos(operacion) + renderFiltroDetallePagos(filas, filtro) + renderValidacionV2Pagos(v2) + renderValidacionV3Pagos(v3) + renderValidacionV8Pagos(v8);
    // F2 — Con la ventana flotante abierta, Nora vive en su lateral
    // y no se dibuja junto a la pestaña (el panel no se duplica
    // nunca). Sin ventana, el panel queda donde estaba: en Detalle
    // junto al contenido cuando hay noraHtml.
    contenido = noraHtml && !noraEnVentana
      ? `<div class="th-pagos-detalle-layout">${contenidoDetalle}<div class="th-pagos-detalle-nora">${noraHtml}</div></div>`
      : contenidoDetalle;
  } else if (activa === "libro") {
    // Reparación G (Problema 3) — El libro diario derivado de la
    // sesión: la fuente principal es la derivación local del modelo
    // cargado, la misma que cita Nora (libroDiarioPagosDesdeModelo),
    // porque el Creador parsea el ZIP en local y nunca ingiere en el
    // servidor, así que libro_diario está vacío para sus sesiones.
    // Cuando la isla consultó GET /api/pagos/libro-diario y la ruta
    // trajo filas (sesión ingerida en el servidor), se prefieren
    // esas filas —traen el folio del asiento— solo si cuadran en
    // número con la carga en pantalla: una re-subida posterior a la
    // ingesta dejaría el libro guardado desactualizado.
    // G2 — La derivación local se hace sobre el MODELO EFECTIVO: un
    // monto editado en la rejilla de Registro mueve su asiento. Y
    // con ediciones en la rejilla de Registro, la derivación local
    // manda SIEMPRE: las filas del servidor reflejan la carga SIN
    // editar (el servidor no sabe de las ediciones del overlay), así
    // que preferirlas mostraría montos viejos. Sin ediciones, la
    // regla de la Reparación G sigue igual. El aviso lo dice en la
    // vista: los montos son los vigentes, no los guardados.
    const efectivoLibro = modeloEfectivo ?? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
    const libroLocal = libroDiarioPagosDesdeModelo(efectivoLibro, { rfc: tablasHibridoState.clientId || "", sesion: nombreSesionPagos(tablasHibridoState.pagosSesion) });
    const remoto = normalizarLibroDiarioRemoto(libroRemoto);
    const operaciones = Array.isArray(efectivoLibro.operaciones) ? efectivoLibro.operaciones.length : 0;
    const hayEdicionesRegistro = hayEdicionesOperaciones(tablasHibridoState.pagosEdicionesRejilla);
    const libro = !hayEdicionesRegistro && remoto.asientos.length && remoto.asientos.length === operaciones * 2 ? remoto : libroLocal;
    if (hayEdicionesRegistro) libro.conEdiciones = true;
    contenido = renderLibroDiarioPagos(libro);
  } else {
    // G2 — Registro es la rejilla editable, con el mismo motor que
    // Detalle: las filas se leen del MODELO EFECTIVO (monto y banco
    // editados) y las validaciones V1/V4/V5/V6/V7 se juzgan sobre ese
    // mismo modelo. Sin `modeloEfectivo` (llamada directa, como en
    // los tests) se calcula aquí desde el overlay vivo.
    // V1 juzga el monto EFECTIVO contra la suma de documentos (su
    // contrato, sin romper: editar el monto de una operación puede
    // hacer que deje de cuadrar y la fila queda marcada con su
    // diferencia, como antes con el monto cargado).
    const efectivo = modeloEfectivo ?? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla);
    // Fase 2, Paso 20 — Igual que en Detalle: las validaciones se
    // calculan por computeValidationsPagos y se comparten con el
    // panel; una regla desactivada se muestra como "desactivada en
    // esta sesión" y no marca filas.
    // Fase 2, Paso 12 — V1 se calcula sobre el modelo efectivo y se
    // presenta junto a la tabla que juzga: el bloque nombra la
    // operación infractora con su diferencia exacta y su fila queda
    // marcada. El panel completo de V1–V8 es el Paso 20.
    // Fase 2, Paso 15 — V4 se calcula sobre el mismo modelo y se
    // presenta junto a V1 antes de la tabla: su bloque nombra la
    // operación con clave fuera del catálogo y la "99" como aviso,
    // y sus filas quedan marcadas. Como V1, juzga la carga
    // completa.
    // Fase 2, Paso 16 — V5 se calcula sobre el mismo modelo y se
    // presenta junto a V1 y V4 antes de la tabla: su bloque nombra
    // el complemento que no cuadra con su diferencia exacta. No
    // marca ninguna fila: el descuadre es del complemento, no de
    // las operaciones. Como V1 y V4, juzga la carga completa.
    // Fase 2, Paso 17 — V6 se calcula sobre el mismo modelo y se
    // presenta junto a V1, V4 y V5 antes de la tabla: su bloque
    // nombra la operación con su pago fechado después de su
    // comprobante y su fila queda marcada junto a la fecha de pago.
    // Como V1, V4 y V5, juzga la carga completa.
    // Fase 2, Paso 18 — V7 se calcula sobre el mismo modelo y se
    // presenta junto a V1, V4, V5 y V6 antes de la tabla: su bloque
    // nombra el UUID duplicado con su archivo y dice que la segunda
    // copia queda excluida de los conteos, y las filas de las
    // operaciones de la copia duplicada quedan marcadas junto al
    // número de operación. Como V1, V4, V5 y V6, juzga la carga
    // completa.
    const lista = validaciones ?? computeValidationsPagos(efectivo, { validacionesActivas: tablasHibridoState.pagosValidacionesActivas });
    const v1 = lista.reglas[0];
    const v4 = lista.reglas[3];
    const v5 = lista.reglas[4];
    const v6 = lista.reglas[5];
    const v7 = lista.reglas[6];
    // Fase 4, Paso 11 — El botón "Ver tabla en Excel" abre la
    // ventana flotante con la tabla de esta pestaña. Va antes de
    // los bloques de validación y de la tabla.
    // F2 — La rejilla ya no va incrustada en la pestaña: vive en la
    // ventana flotante ("Abrir tabla"). La pestaña conserva los dos
    // botones y los bloques V1/V4/V5/V6/V7.
    contenido = renderBotonRejillaFlotante({ breadcrumb: ruta, carga }) + renderBotonExcelModal({ breadcrumb: ruta, carga }) + renderValidacionV1Pagos(v1) + renderValidacionV4Pagos(v4) + renderValidacionV5Pagos(v5) + renderValidacionV6Pagos(v6) + renderValidacionV7Pagos(v7);
  }
  return `<div class="th-pagos-contenido" data-th-pagos-contenido="${activa}">${contenido}</div>`;
}

function renderPagosUpload(derived = {}, { noraHtml = "" } = {}) {
  const carga = tablasHibridoState.pagosCarga;
  // Fase 2, Paso 3 — Breadcrumb permanente en la cabecera del área
  // de Pagos: usuario (lo aporta el contexto interno; sin él queda
  // pendiente), RFC o cliente seleccionado (del perfil fiscal activo)
  // y sesión activa (la crea el selector del Paso 5; hasta entonces
  // pendiente). Nunca se inventa un nivel.
  const breadcrumb = breadcrumbPagos({
    usuario: derived.usuario || null,
    rfc: derived.clientCtx?.rfc || derived.clientCtx?.name || null,
    sesion: nombreSesionPagos(tablasHibridoState.pagosSesion),
  });
  const boton = estadoBotonSubidaPagos({
    sesionActiva: tablasHibridoState.pagosSesion,
    procesando: carga.estado === "procesando",
    procesados: carga.procesados,
    total: carga.total,
  });
  // Fase 2, Paso 4 — Selector de RFC del área de Pagos: lista los
  // RFC del usuario de los datos en cliente (los perfiles fiscales;
  // en la Fase 3 vendrá de GET /api/pagos/empresas) con la misma
  // etiqueta que el selector del toolbar, y cambia la empresa entera
  // porque comparte el mismo clientId: toolbar, breadcrumb y panel en
  // vivo siguen al RFC elegido. Sin perfiles, queda deshabilitado.
  const perfiles = Array.isArray(derived.profiles) ? derived.profiles : [];
  const rfcOptions = perfiles.length
    ? perfiles.map((item) => `<option value="${escapeHtml(item.id)}"${item.id === derived.clientId ? " selected" : ""}>${escapeHtml(item.name || item.rfc || "Perfil")}</option>`).join("")
    : `<option value="">Sin perfil fiscal</option>`;
  const selectorRfcHtml = `
      <label class="th-field">RFC
        <select data-th-pagos-rfc${perfiles.length ? "" : " disabled"}>${rfcOptions}</select>
      </label>`;
  // Fase 2, Paso 5 — Selector de sesión o clasificación, con
  // creación: lista las sesiones del RFC activo y marca la activa;
  // crear una nueva pide solo un nombre y la deja vacía y activa.
  // Sin RFC no se puede crear ninguna; sin sesiones, el selector
  // queda deshabilitado. El error de creación se muestra junto al
  // formulario, nunca en silencio.
  const sesiones = listarSesionesPagos();
  const sesionActivaId = tablasHibridoState.pagosSesion?.id || "";
  // Reparación D (Paso 8, recarga): sin sesión activa el selector no
  // debe mostrar la primera de la lista como si estuviera activa: el
  // navegador la enseña por defecto, la jerarquía dice "Sesión:
  // pendiente" y la subida queda deshabilitada. Con varias sesiones
  // y ninguna activa se muestra "Elige una sesión" y elige el
  // usuario; con una sola, la restauración la activa sola.
  const sesionOptions = sesiones.length
    ? `${sesionActivaId ? "" : `<option value="" selected>Elige una sesión</option>`}${sesiones.map((sesion) => `<option value="${escapeHtml(sesion.id)}"${sesion.id === sesionActivaId ? " selected" : ""}>${escapeHtml(sesion.nombre)}</option>`).join("")}`
    : `<option value="">Sin sesiones todavía</option>`;
  const sinRfc = !tablasHibridoState.clientId;
  const selectorSesionHtml = `
      <label class="th-field">Sesión
        <select data-th-pagos-sesion${sesiones.length ? "" : " disabled"}>${sesionOptions}</select>
      </label>
      <div class="th-pagos-sesion-nueva">
        <input type="text" data-th-pagos-sesion-nombre placeholder="Nombre de la sesión, por ejemplo Cobranza enero"${sinRfc ? " disabled" : ""}>
        <button type="button" class="th-btn" data-th-pagos-sesion-crear${sinRfc ? " disabled" : ""}>Crear sesión</button>
      </div>
      ${sinRfc ? `<p class="th-pagos-motivo">Elige un RFC primero para crear sesiones.</p>` : ""}
      ${tablasHibridoState.pagosSesionError ? `<p class="th-pagos-motivo is-error">${escapeHtml(tablasHibridoState.pagosSesionError)}</p>` : ""}`;
  let estadoHtml = "";
  if (boton.motivo) {
    estadoHtml = `<p class="th-pagos-motivo">${escapeHtml(boton.motivo)}</p>`;
  } else if (carga.estado === "lista") {
    estadoHtml = `<p class="th-pagos-motivo">Carga completa: ${carga.total} archivo(s) procesados.</p>`;
  } else if (carga.estado === "error") {
    estadoHtml = `<p class="th-pagos-motivo is-error">${escapeHtml(carga.error)}</p>`;
  }
  // Fase 2, Paso 11 — Botón Restablecer con confirmación y retorno,
  // tras el botón de subida: pide confirmación antes de descartar
  // la carga de la sesión activa y, tras confirmar, muestra el aviso
  // con la copia recuperable. Sin carga, el botón queda
  // deshabilitado con su motivo.
  const restablecerHtml = renderRestablecerPagos({
    carga,
    pendiente: tablasHibridoState.pagosRestablecerPendiente,
    copia: tablasHibridoState.pagosRestablecerCopia,
  });
  // Fase 2, Paso 2 — Tras una carga completa, el panel fijo del
  // reporte de parseo, alimentado por el reporte del motor. Sin carga
  // no hay panel: no hay nada que reportar.
  const reporteHtml = carga.estado === "lista" && carga.modelo
    ? renderReporteParseoPagos(reporteParseoPagos(carga))
    : "";
  // Fase 2, Paso 20 — Panel de validaciones con la presentación
  // común: V1–V8 en un solo sitio, con su salto a la primera fila
  // afectada. Se calcula una sola vez por repintado y se comparte
  // con el contenido de la pestaña, para que el panel y los bloques
  // junto a las tablas digan lo mismo. Solo con carga lista y
  // modelo: sin carga no hay nada que validar.
  // G1 — Las validaciones se juzgan sobre el MODELO EFECTIVO (overlay
  // aplicado + insoluto recalculado), no sobre el cargado: el panel
  // y las marcas V2/V3/V8 de Detalle dicen lo mismo que la rejilla
  // muestra. El reporte de parseo (arriba) sigue sobre el modelo
  // cargado: es lo que entró, no los valores vigentes.
  const modeloEfectivo = carga.estado === "lista" && carga.modelo
    ? modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla)
    : null;
  const validaciones = modeloEfectivo
    ? computeValidationsPagos(modeloEfectivo, { validacionesActivas: tablasHibridoState.pagosValidacionesActivas })
    : null;
  const panelHtml = validaciones ? renderPanelValidacionesPagos(validaciones, carga.modelo) : "";
  // Fase 2, Paso 6 — Las cinco pestañas de Pagos y el contenido de
  // la activa: con la jerarquía incompleta quedan vacías con el
  // motivo del breadcrumb (ya calculado arriba, no se recalcula); sin
  // carga, vacías con su motivo; con carga, Detalle muestra su tabla
  // (Paso 7) con la barra del filtro rápido (Paso 8), Registro
  // muestra la suya (Paso 9) y Resumen muestra su tablero (Fase 4,
  // Paso 4). El salto de Registro a Detalle (Paso 10) se pasa como
  // `operacion`: Detalle muestra solo los documentos de esa
  // operación, con su breadcrumb interno. El resumen se calcula una
  // sola vez por repintado con `resumenPagos` sobre el modelo
  // efectivo (mismo cálculo que la ruta del Paso 3) y se pasa como
  // `resumen`, igual que las validaciones.
  // G2 — El resumen se calcula sobre el MODELO EFECTIVO (arriba):
  // una edición de monto en Registro mueve el total pagado y la
  // distribución por forma de pago.
  // Fase 4, Paso 5 — La configuración efectiva de la sesión se
  // resuelve una sola vez por repintado con `resolvePagosConfig`
  // (Sección 0, Paso 5): hoy solo existe la capa del sistema
  // (`PAGOS_DEFAULTS`), porque el cliente no guarda capas por RFC
  // ni por sesión; la medida del gráfico es, por tanto, la de por
  // defecto ("importe"), y el punto donde una capa de sesión
  // entraría es esta misma llamada. `PAGOS_DEFAULTS` solo trae
  // claves conocidas, así que la resolución no lanza aquí.
  const resumen = modeloEfectivo ? resumenPagos(modeloEfectivo) : null;
  const config = resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
  const pestanasHtml = renderPestanasPagos(tablasHibridoState.pagosPestana);
  // F2 — La ventana flotante está abierta cuando su estado existe y
  // dice abierto; se calcula aquí porque `renderPagosUpload` es
  // quien dibuja la ventana y quien decide si Nora va dentro de
  // ella o en su sitio.
  const ventanaRejilla = tablasHibridoState.pagosRejillaFlotante;
  const ventanaRejillaAbierta = Boolean(ventanaRejilla?.abierto);
  const contenidoHtml = renderContenidoPestanaPagos({ pestana: tablasHibridoState.pagosPestana, breadcrumb, carga, filtro: tablasHibridoState.pagosFiltroDetalle, operacion: tablasHibridoState.pagosOperacionDetalle, validaciones, resumen, config, libroRemoto: tablasHibridoState.pagosLibroDiarioRemoto, modeloEfectivo, noraHtml, noraEnVentana: ventanaRejillaAbierta });
  // F2 — La ventana flotante con la tabla editable y el lateral de
  // Nora se dibuja aquí, al final del área de Pagos, junto a la
  // ventana de Excel: es un diálogo sobre el contenido, no una
  // pestaña. Solo hay HTML cuando está abierta. La rejilla es la de
  // la pestaña activa y Nora viaja dentro de la ventana (noraHtml),
  // así que el panel no se duplica en .th-layout ni en Detalle.
  const rejillaFlotanteHtml = renderRejillaFlotante(ventanaRejilla, {
    hoja: tablasHibridoState.pagosPestana,
    rejillaHtml: ventanaRejillaAbierta
      ? contenidoRejillaVentanaPagos({ pestana: tablasHibridoState.pagosPestana, carga, filtro: tablasHibridoState.pagosFiltroDetalle, operacion: tablasHibridoState.pagosOperacionDetalle, validaciones, modeloEfectivo })
      : "",
    noraHtml: ventanaRejillaAbierta ? noraHtml : "",
  });
  // Fase 4, Paso 11 — La ventana flotante con Excel se dibuja
  // aquí, al final del área de Pagos: es un diálogo sobre el
  // contenido, no una pestaña. Solo hay HTML cuando está abierta.
  // La ventana lee el MODELO EFECTIVO (con las ediciones de la
  // rejilla y el insoluto recalculado), no el cargado: con el
  // cargado, la vista previa mostraba los valores originales
  // aunque la rejilla ya mostrara los editados. Sin ediciones el
  // efectivo ES el cargado, así que nada cambia en ese caso; el
  // borrador propio de la ventana se sigue aplicando encima.
  const modalExcelHtml = renderExcelModal(tablasHibridoState.pagosExcelModal, {
    modelo: modeloEfectivo ?? carga.modelo,
    rfc: derived.clientCtx?.rfc || derived.clientCtx?.name || tablasHibridoState.clientId,
    sesion: nombreSesionPagos(tablasHibridoState.pagosSesion),
  });
  return `
    <div class="th-panel th-pagos-subida">
      <div class="th-panel-head"><h2>Pagos 2.0</h2></div>
      ${renderBreadcrumbPagos(breadcrumb)}
      ${selectorRfcHtml}
      ${selectorSesionHtml}
      <button type="button" class="th-btn th-btn-coral" data-th-pagos-subir${boton.habilitado ? "" : " disabled"}>${escapeHtml(boton.etiqueta)}</button>
      <input type="file" accept=".zip,application/zip" data-th-pagos-archivo hidden>
      ${restablecerHtml}
      ${estadoHtml}
      ${reporteHtml}
      ${panelHtml}
      ${pestanasHtml}
      ${contenidoHtml}
      ${modalExcelHtml}
      ${rejillaFlotanteHtml}
    </div>`;
}

export function renderTablasHibridoWorkspace(ctx = {}) {
  const tool = toolById("tablas-hibrido");
  const derived = deriveTablasHibrido(ctx);
  syncPendingProposal(derived);
  const notice = tablasHibridoState.notice
    ? `<p class="th-issue is-notice">${escapeHtml(tablasHibridoState.notice)}</p>`
    : "";
  const error = tablasHibridoState.error
    ? `<p class="th-issue is-error">${escapeHtml(tablasHibridoState.error)}</p>`
    : "";
  // G1 — El panel de Nora se calcula UNA sola vez por repintado y
  // viaja como noraHtml hasta Detalle, donde va junto a la rejilla.
  // En las demás pestañas queda en .th-layout, donde estaba: el
  // panel no se duplica nunca. Solo se suprime el duplicado de
  // .th-layout cuando Detalle realmente acoge el panel junto a la
  // rejilla (carga lista con modelo); sin carga, Detalle muestra
  // "Sin carga todavía" y el panel queda en .th-layout, donde estaba.
  // F2 — Con la ventana flotante abierta, el panel viaja dentro de
  // la ventana (lo dibuja `renderPagosUpload` con noraHtml) y tampoco
  // se dibuja en Detalle ni en .th-layout: Nora vive en un solo
  // sitio en cada repintado.
  // La rejilla se sincroniza ANTES del panel: la tarjeta de selección
  // del panel lee la selección viva, y sin sincronizarla aquí no
  // existiría hasta el segundo repintado.
  // G2 — En Registro pasa lo mismo: la tarjeta del panel (que queda
  // en .th-layout) lee la selección de la rejilla de Registro, así
  // que también se sincroniza aquí antes del panel.
  const noraEnDetalle = tablasHibridoState.pagosPestana === "detalle"
    && tablasHibridoState.pagosCarga?.estado === "lista"
    && Boolean(tablasHibridoState.pagosCarga?.modelo);
  if (noraEnDetalle) sincronizarRejillaDetallePagos(filasDetalleVisiblesPagos());
  if (tablasHibridoState.pagosPestana === "registro"
    && tablasHibridoState.pagosCarga?.estado === "lista"
    && Boolean(tablasHibridoState.pagosCarga?.modelo)) {
    sincronizarRejillaRegistroPagos(filasRegistroVisiblesPagos());
  }
  const noraHtml = renderNoraPanel(derived);
  return `
    <section class="tablas-hibrido" data-tablas-hibrido>
      ${renderToolHeader(tool, {
        hasSession: Boolean(ctx.hasSession),
        backHref: "#herramientas",
        saveLabel: tablasHibridoState.savedAt ? `Guardado ${escapeHtml(tablasHibridoState.savedAt)}` : "Guardado automático",
      })}
      ${renderToolGuidance(tool)}
      ${notice}
      ${error}
      ${renderToolbar(derived)}
      ${renderPagosUpload(derived, { noraHtml })}
      <div class="th-layout">
        <div class="th-stack">${renderSheet(derived)}</div>
        <div class="th-stack">${noraEnDetalle || tablasHibridoState.pagosRejillaFlotante?.abierto ? "" : noraHtml}${renderLivePanel(derived)}</div>
      </div>
      <p class="th-footer">Prototipo del Creador de tablas de ContaIA · Los datos de la hoja son de demostración y se reemplazan con los CFDI reales de cada cliente.</p>
    </section>`;
}

export function bindTablasHibridoWorkspace(host, {
  onUpdate,
  onAntesDeCambiarRfc,
  onDespuesDeCambiarRfc,
  onAntesDeCambiarSesion,
  onDespuesDeCambiarSesion,
  onAssistantSend,
  onAssistantCancel,
  onAddFiscalProfile,
  onSelectFiscalProfile,
  cleanupScope,
  getContext = () => ({}),
} = {}) {
  if (!host || typeof host.querySelector !== "function") return () => {};
  const disposers = [];
  const add = (target, type, handler, options) => {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, handler, options);
    disposers.push(() => target.removeEventListener(type, handler, options));
  };
  let dragging = false;
  // G1 — Arrastre de selección de la rejilla (separado del `dragging`
  // de la hoja, que usa [data-r][data-c]).
  let arrastrandoRejilla = false;
  // G3 — Token del flash de salto por referencia: cada salto toma un
  // token nuevo y solo su temporizador puede retirar el flash.
  let tokenSaltoNora = 0;

  // G1 — Filas visibles de la rejilla (modelo efectivo + salto de
  // Registro + filtro por estado), en el orden que muestra la tabla.
  // Es lo que leen los manejadores para traducir (fila, columna) a
  // documento y para copiar, pegar y rellenar.
  // G2 — Los manejadores trabajan sobre la rejilla ACTIVA (Detalle o
  // Registro): las filas, el texto de celda y el campo vigente se
  // resuelven por pestaña, sin duplicar el bloque por pestaña.
  const leerValorCeldaRejilla = (filas, fila, columna) =>
    textoCeldaRejillaPagos(filas[fila], columna, tablasHibridoState.pagosEdicionesRejilla);
  const leerValorCeldaRejillaActiva = (filas, fila, columna) => {
    if (tablasHibridoState.pagosPestana === "registro") {
      return textoCeldaRejillaRegistroPagos(filas[fila], columna, tablasHibridoState.pagosEdicionesRejilla);
    }
    return leerValorCeldaRejilla(filas, fila, columna);
  };
  // G2 — Campo editable y valor vigente de una celda de la rejilla
  // activa, para confirmar la edición y la barra de fórmulas. En
  // Detalle, D/E son impSaldoAnt/impPagado; en Registro, D es monto
  // y F es nomBancoOrdExt. Fuera de esas celdas, null: no hay campo
  // que confirmar (el motor rechaza la edición igual).
  const campoVigenteRejillaActiva = (filas, fila, columna) => {
    const filaDatos = filas[fila] || null;
    if (!filaDatos) return null;
    if (tablasHibridoState.pagosPestana === "registro") {
      if (columna === 3) return { campo: "monto", vigente: filaDatos.monto ?? null };
      if (columna === 5) return { campo: "nomBancoOrdExt", vigente: filaDatos.nomBancoOrdExt ?? null };
      return null;
    }
    if (columna === 3) return { campo: "impSaldoAnt", vigente: filaDatos.impSaldoAnt ?? null };
    if (columna === 4) return { campo: "impPagado", vigente: filaDatos.impPagado ?? null };
    return null;
  };

  // G1 — Confirma la edición abierta de la rejilla con el valor que
  // lleva el editor, si la hay. La llaman los manejadores ANTES de su
  // propia acción (clic en un botón, cambio de selector, envío a
  // Nora): hacer clic fuera del editor confirma la edición, como en
  // una hoja de cálculo. No repinta: la acción que sigue repinta.
  // G2 — Confirma la de la rejilla activa (Detalle o Registro).
  const confirmarEdicionAbiertaRejilla = () => {
    const rejilla = rejillaActivaPagos();
    if (!rejilla?.edicion) return false;
    const editor = host.querySelector("[data-th-rejilla-editor]");
    const valor = editor ? editor.value : "";
    const { fila, columna } = rejilla.edicion;
    const filas = filasVisiblesRejillaActivaPagos();
    const campoVigente = campoVigenteRejillaActiva(filas, fila, columna);
    return confirmarEdicion(rejilla, valor, campoVigente ? campoVigente.vigente : null).ok;
  };
  const enfocarCeldaActivaRejilla = () => {
    const celda = host.querySelector("[data-th-rejilla-activa]");
    if (celda && typeof celda.focus === "function") celda.focus({ preventScroll: true });
  };
  const enfocarEditorRejilla = (seleccionar) => {
    const editor = host.querySelector("[data-th-rejilla-editor]");
    if (!editor || typeof editor.focus !== "function") return;
    editor.focus({ preventScroll: true });
    if (seleccionar && typeof editor.select === "function") editor.select();
  };
  const copiarPortapapelesRejilla = (texto) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(texto).catch(() => {});
      }
    } catch {
      // Sin portapapeles del sistema, queda el interno del motor.
    }
  };

  const propose = (text) => {
    const derived = deriveTablasHibrido(getContext());
    const value = String(text || "").trim();
    if (!value) return;
    tablasHibridoState.noraText = value;
    // C1 — Intención de creación (en ambos modos, antes de la
    // bifurcación híbrido/IA): la creación es determinista y no
    // necesita al tutor local ni a la ruta remota. Deja la propuesta
    // con vista previa en el panel y la registra como mensaje del
    // asistente; el usuario aplica o descarta. Sin intención de
    // creación, sigue la ruta normal de Nora.
    const creadorId = detectarCreacionNora(value);
    if (creadorId) {
      const assistant = tablasHibridoState.assistant;
      assistant.messages.push({ role: "user", text: value });
      assistant.messages = assistant.messages.slice(-20);
      onUpdate?.();
      ejecutarCreacionNora(creadorId).then((propuesta) => {
        if (propuesta) {
          assistant.messages.push({ role: "assistant", text: `Te dejé la propuesta «${propuesta.titulo}» con su vista previa: revísala y aplica o descarta.` });
        } else {
          assistant.messages.push({ role: "assistant", text: "No pude crear ese artefacto con los datos de esta sesión. Revisa que la carga esté completa o pide otra función." });
        }
        assistant.messages = assistant.messages.slice(-20);
        onUpdate?.();
      });
      return;
    }
    // G1 — Modo híbrido: Nora responde SOLO con el tutor local
    // determinista, SIN llamar a la ruta remota. El contexto de Pagos
    // se construye sobre el modelo efectivo (con las ediciones de la
    // rejilla). Si el tutor local no puede resolver la pregunta, el
    // panel muestra la sugerencia de cambiar a IA (el usuario decide
    // tocándola); si la resuelve, cualquier sugerencia anterior se
    // retira.
    if (tablasHibridoState.pagosModoNora === "hibrido") {
      const modeloEfectivo = modeloEfectivoPagos(
        tablasHibridoState.pagosCarga?.modelo ?? null,
        tablasHibridoState.pagosEdicionesRejilla,
      );
      const resultado = responderNoraLocal(value, {
        modelo: modeloEfectivo,
        rfc: derived.clientCtx?.rfc || "",
        sesion: nombreSesionPagos(tablasHibridoState.pagosSesion),
        validacionesActivas: tablasHibridoState.pagosValidacionesActivas,
      });
      const assistant = tablasHibridoState.assistant;
      assistant.messages.push({ role: "user", text: value }, { role: "assistant", text: resultado.texto });
      assistant.messages = assistant.messages.slice(-20);
      assistant.error = "";
      tablasHibridoState.pagosSugerenciaIa = resultado.sugerirIa ? { pregunta: value } : null;
      onUpdate?.();
      return;
    }
    // Modo IA: la ruta actual de Nora (onAssistantSend: remoto
    // primero, repliegue local como hoy). Al preguntar en IA se retira
    // la sugerencia pendiente: ya se está en IA.
    tablasHibridoState.pagosSugerenciaIa = null;
    if (typeof onAssistantSend === "function") {
      // Reparación G — La pregunta viaja tal cual, sin envolverla en
      // buildNoraProposalPrompt: el envoltorio ("elegir un RFC y una
      // sesión y subir el ZIP…") disparaba el límite real-data del
      // tutor local (/(curp|rfc|cuenta).{0,30}(subo|subir|…)/) y la
      // respuesta era un rechazo en vez de la respuesta de Pagos;
      // además el envoltorio quedaba como mensaje del usuario en el
      // panel. El servidor ya instruye al modelo remoto sobre los 4
      // prompts de Pagos (pagosContextInstruction en tutor/server.js),
      // así que el envoltorio no aporta nada en ninguna vía.
      onAssistantSend(value);
    } else {
      // Fase 6, Paso 5 — Sin asistente real, la propuesta local ya no
      // existe: noraPropose devuelve null porque no queda ninguna
      // plantilla que proponer. No se deja una propuesta pendiente con
      // plantilla (no hay nada que aplicar ni descartar): se deja un
      // marcador inválido para que el panel muestre el aviso de
      // retirada con su botón Descartar, el mismo que muestra la rama
      // inválida cuando el asistente real devuelve una plantilla. La
      // rama válida no se puede alcanzar: el gate rechaza cualquier
      // tpl. La rama else se conserva por si noraPropose volviera a
      // devolver algo: el gate decidiría.
      const proposal = noraPropose(value, derived.periodLabel);
      if (!proposal) {
        tablasHibridoState.pendingProposal = { tpl: "", cols: [], why: [], valid: false };
      } else {
        const valid = isNoraProposalValid(proposal, derived);
        tablasHibridoState.pendingProposal = { ...proposal, valid };
      }
    }
    onUpdate?.();
  };

  add(host, "click", (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;
    // G1 — Hacer clic fuera del editor de la rejilla confirma la
    // edición abierta (salvo hacer clic dentro del propio editor).
    if (typeof target.matches !== "function" || !target.matches("[data-th-rejilla-editor]")) confirmarEdicionAbiertaRejilla();
    // Añadir perfil: abre el formulario fiscal de Herramientas (la isla
    // no crea perfiles por sí misma; la creación y el guardado viven en
    // src/tools/workspace.js y se persisten en el servidor).
    if (target.closest("[data-th-add-profile]")) {
      if (typeof onAddFiscalProfile === "function") onAddFiscalProfile();
      return;
    }
    const tplButton = target.closest("[data-th-tpl]");
    if (tplButton) {
      // Un botón deshabilitado no debería disparar clic en el navegador, pero
      // se ignora también aquí por si el evento llega por vía programática:
      // una plantilla sin sus datos no se puede aplicar desde el toolbar.
      if (tplButton.disabled) return;
      const tpl = tplButton.getAttribute("data-th-tpl");
      // Fase 6, Paso 1 — Solo una plantilla ofrecida se puede aplicar
      // desde el toolbar. El botón de una retirada no existe en el DOM,
      // pero se ignora también aquí por si el evento llega por vía
      // programática (igual que el botón deshabilitado de arriba).
      if (tpl && TEMPLATES_OFRECIDAS.includes(tpl)) {
        tablasHibridoState.template = tpl;
        tablasHibridoState.columns = [...TEMPLATES[tpl]];
        tablasHibridoState.sel = null;
        tablasHibridoState.noraUsed = false;
        tablasHibridoState.pendingProposal = null;
        onUpdate?.();
      }
      return;
    }
    const delCol = target.closest("[data-th-del-col]");
    if (delCol) {
      const key = delCol.getAttribute("data-th-del-col");
      tablasHibridoState.columns = tablasHibridoState.columns.filter((col) => col !== key);
      onUpdate?.();
      return;
    }
    // Fase 2, Paso 1 — El botón único de subida abre el selector de
    // archivo; si está deshabilitado (sin sesión o procesando) se
    // ignora el clic. La carga la orquesta cargarZipPagos.
    const subirPagos = target.closest("[data-th-pagos-subir]");
    if (subirPagos) {
      if (subirPagos.disabled) return;
      const input = host.querySelector("[data-th-pagos-archivo]");
      input?.click();
      return;
    }
    // G1 — Selector de modo de Nora (Híbrido | IA): solo por tap del
    // usuario; nunca automático. Repinta para mostrar la nota del
    // modo y retirar la sugerencia pendiente si la había.
    const modoNora = target.closest("[data-th-nora-modo]");
    if (modoNora) {
      if (cambiarModoNoraPagos(modoNora.getAttribute("data-th-nora-modo"))) onUpdate?.();
      return;
    }
    // G1 — Sugerencia de cambiar a IA: el usuario la toca, el modo
    // cambia a IA y su pregunta se reenvía por onAssistantSend.
    const cambiarIa = target.closest("[data-th-nora-cambiar-ia]");
    if (cambiarIa) {
      const pregunta = tablasHibridoState.pagosSugerenciaIa?.pregunta || "";
      cambiarModoNoraPagos("ia");
      if (pregunta) propose(pregunta);
      else onUpdate?.();
      return;
    }
    // G3 — Acciones rápidas de Nora: deterministas, en ambos modos
    // (no pasan por propose ni por la ruta remota). Cada una deja su
    // propuesta en `propuestaRejilla` y el panel la muestra.
    const accionNora = target.closest("[data-th-nora-accion]");
    if (accionNora) {
      if (accionNora.disabled) return;
      if (ejecutarAccionRapidaNora(accionNora.getAttribute("data-th-nora-accion"))) onUpdate?.();
      return;
    }
    // C1 — Funciones de creación de Nora (botones "Crear"): el
    // ejecutor es asíncrono (lee el estado guardado de Pólizas); la
    // propuesta llega con su vista previa y el repintado la muestra.
    const crearNora = target.closest("[data-th-nora-crear]");
    if (crearNora) {
      if (crearNora.disabled) return;
      ejecutarCreacionNora(crearNora.getAttribute("data-th-nora-crear")).then((propuesta) => {
        if (propuesta) onUpdate?.();
      });
      return;
    }
    // G3 — Propuesta estructurada: aplicar (una entrada en la pila
    // compartida), descartar (la hoja no cambia) y, tras aplicar,
    // "Deshacer esta propuesta".
    const propuestaAplicar = target.closest("[data-th-nora-propuesta-aplicar]");
    if (propuestaAplicar) {
      if (aplicarPropuestaRejilla().ok) onUpdate?.();
      return;
    }
    const propuestaDescartar = target.closest("[data-th-nora-propuesta-descartar]");
    if (propuestaDescartar) {
      if (descartarPropuestaRejilla()) onUpdate?.();
      return;
    }
    const propuestaDeshacer = target.closest("[data-th-nora-propuesta-deshacer]");
    if (propuestaDeshacer) {
      if (deshacerPropuestaRejilla().ok) onUpdate?.();
      enfocarCeldaActivaRejilla();
      return;
    }
    // C1 — Eliminar un artefacto creado desde su vista en Creados.
    const artefactoEliminar = target.closest("[data-th-artefacto-eliminar]");
    if (artefactoEliminar) {
      if (eliminarArtefactoCreado(artefactoEliminar.getAttribute("data-th-artefacto-eliminar"))) onUpdate?.();
      return;
    }
    // G3 — Referencia clicable: salta a la celda con un flash
    // visible (~1,2 s). El flash se retira con temporizador; el
    // token evita que un salto posterior lo borre antes de tiempo.
    const refNora = target.closest("[data-th-nora-ref]");
    if (refNora) {
      const ref = {
        hoja: refNora.getAttribute("data-th-ref-hoja"),
        tabla: refNora.getAttribute("data-th-ref-tabla"),
        id: Number(refNora.getAttribute("data-th-ref-id")),
        columna: Number(refNora.getAttribute("data-th-ref-col")),
      };
      if (saltarAReferenciaNora(ref).ok) {
        onUpdate?.();
        enfocarCeldaActivaRejilla();
        const token = ++tokenSaltoNora;
        if (typeof setTimeout === "function") {
          setTimeout(() => {
            if (token !== tokenSaltoNora) return;
            tablasHibridoState.pagosSaltoFlash = null;
            onUpdate?.();
          }, 1200);
        }
      }
      return;
    }
    // G1 — Toolbar de la rejilla: cada acción repinta y devuelve el
    // foco a la celda activa, para que el teclado siga mandando.
    // G2 — La toolbar es la misma en Detalle y en Registro: se
    // resuelve la rejilla activa y sus filas visibles, sin duplicar
    // el bloque por pestaña.
    const rejilla = rejillaActivaPagos();
    if (rejilla) {
      const filas = filasVisiblesRejillaActivaPagos();
      const leer = (r, c) => leerValorCeldaRejillaActiva(filas, r, c);
      const accionRejilla = (selector, accion) => {
        const el = target.closest(selector);
        if (!el) return false;
        if (el.disabled) return true;
        if (accion(el)) onUpdate?.();
        enfocarCeldaActivaRejilla();
        return true;
      };
      // G2 — Botón "Deshacer" del Historial de cambios: deshace la
      // última acción de la pila compartida (la entrada que lleva el
      // botón es la cima de la pila).
      const historialDeshacer = target.closest("[data-th-rejilla-historial-deshacer]");
      if (historialDeshacer) {
        if (deshacerRejilla(rejilla).ok) onUpdate?.();
        enfocarCeldaActivaRejilla();
        return;
      }
      // G3 — Botón "Quitar marcas" de la franja: quita las marcas de
      // Nora de la hoja activa como UNA entrada en la pila compartida
      // (se puede deshacer).
      const quitarMarcas = target.closest("[data-th-rejilla-quitar-marcas]");
      if (quitarMarcas) {
        const bolsa = tablasHibridoState.pagosPestana === "registro" ? "operaciones" : "documentos";
        const marcas = marcasOverlay(tablasHibridoState.pagosEdicionesRejilla);
        const loteQuitar = { celdas: [], pins: [], marcasAgregar: [], marcasQuitar: { documentos: [], operaciones: [] } };
        loteQuitar.marcasQuitar[bolsa] = [...marcas[bolsa]];
        if (aplicarLoteRejilla(rejilla, loteQuitar, "Nora: quitar marcas").ok) onUpdate?.();
        enfocarCeldaActivaRejilla();
        return;
      }
      if (accionRejilla("[data-th-rejilla-deshacer]", () => deshacerRejilla(rejilla).ok)) return;
      if (accionRejilla("[data-th-rejilla-rehacer]", () => rehacerRejilla(rejilla).ok)) return;
      if (accionRejilla("[data-th-rejilla-cortar]", () => {
        const rango = normalizarRango(rejilla.seleccion);
        // G2 — Cortar solo si el rango toca una columna editable
        // (D/E en Detalle, D/F en Registro): la regla de la G1
        // (c1 > 4 || c2 < 3) era solo de Detalle.
        let tocaEditable = false;
        for (let c = rango.c1; c <= rango.c2; c += 1) {
          if (rejilla.columnas[c]?.editable) { tocaEditable = true; break; }
        }
        if (!tocaEditable) return false;
        const tsv = copiarSeleccion(rejilla, leer, { cortar: true });
        copiarPortapapelesRejilla(tsv);
        tablasHibridoState.notice = `Cortado ${etiquetaRango(rejilla.seleccion)} (${celdasEnRango(rejilla.seleccion)} celdas)`;
        return true;
      })) return;
      if (accionRejilla("[data-th-rejilla-copiar]", () => {
        const tsv = copiarSeleccion(rejilla, leer);
        copiarPortapapelesRejilla(tsv);
        tablasHibridoState.notice = `Copiado ${etiquetaRango(rejilla.seleccion)} (${celdasEnRango(rejilla.seleccion)} celdas)`;
        return true;
      })) return;
      const pegar = target.closest("[data-th-rejilla-pegar]");
      if (pegar) {
        if (pegar.disabled) return;
        void (async () => {
          let texto = "";
          if (typeof navigator !== "undefined") {
            try { texto = (await navigator.clipboard?.readText?.()) || ""; } catch { texto = ""; }
          }
          if (!texto) texto = rejilla.portapapeles || "";
          if (texto && pegarTSV(rejilla, texto).ok) onUpdate?.();
          enfocarCeldaActivaRejilla();
        })();
        return;
      }
      if (accionRejilla("[data-th-rejilla-limpiar]", () => limpiarSeleccion(rejilla, leer).ok)) return;
      if (accionRejilla("[data-th-rejilla-rellenar]", () => rellenarAbajo(rejilla, leer).ok)) return;
      const pantalla = target.closest("[data-th-rejilla-pantalla]");
      if (pantalla) {
        const bloque = host.querySelector("[data-th-rejilla-bloque]");
        try {
          if (typeof document !== "undefined" && document.fullscreenElement) void document.exitFullscreen?.();
          else if (bloque && typeof bloque.requestFullscreen === "function") void bloque.requestFullscreen();
        } catch {
          // Sin pantalla completa en este navegador.
        }
        return;
      }
      const enviarNora = target.closest("[data-th-rejilla-enviar-nora]");
      if (enviarNora) {
        tablasHibridoState.pagosSelNoraEnviada = {
          rango: etiquetaRango(rejilla.seleccion),
          celdas: celdasEnRango(rejilla.seleccion),
          hoja: tablasHibridoState.pagosPestana === "registro" ? "Registro" : "Detalle",
        };
        onUpdate?.();
        const inputNora = host.querySelector("[data-th-nora-input]");
        if (inputNora && typeof inputNora.focus === "function") inputNora.focus({ preventScroll: true });
        return;
      }
      const fxAplicar = target.closest("[data-th-rejilla-fx-aplicar]");
      if (fxAplicar) {
        const fx = host.querySelector("[data-th-rejilla-fx]");
        const campoVigente = campoVigenteRejillaActiva(filas, rejilla.seleccion.r2, rejilla.seleccion.c2);
        if (aplicarBarraFormulas(rejilla, fx?.value ?? "", campoVigente ? campoVigente.vigente : null).ok) onUpdate?.();
        enfocarCeldaActivaRejilla();
        return;
      }
      const ebEditar = target.closest("[data-th-rejilla-eb-editar]");
      if (ebEditar) {
        if (iniciarEdicion(rejilla, rejilla.seleccion.r2, rejilla.seleccion.c2)) {
          onUpdate?.();
          enfocarEditorRejilla(true);
        }
        return;
      }
      const ebEnviar = target.closest("[data-th-rejilla-eb-enviar]");
      if (ebEnviar) {
        tablasHibridoState.pagosSelNoraEnviada = {
          rango: etiquetaRango(rejilla.seleccion),
          celdas: celdasEnRango(rejilla.seleccion),
          hoja: tablasHibridoState.pagosPestana === "registro" ? "Registro" : "Detalle",
        };
        onUpdate?.();
        const inputNora = host.querySelector("[data-th-nora-input]");
        if (inputNora && typeof inputNora.focus === "function") inputNora.focus({ preventScroll: true });
        return;
      }
    }
    // Fase 2, Paso 5 — Crear una sesión nueva pide solo un nombre y
    // la deja vacía y activa; si el botón está deshabilitado (sin
    // RFC) se ignora el clic.
    const crearSesion = target.closest("[data-th-pagos-sesion-crear]");
    if (crearSesion) {
      if (crearSesion.disabled) return;
      const input = host.querySelector("[data-th-pagos-sesion-nombre]");
      crearSesionPagos(input?.value || "");
      onUpdate?.();
      return;
    }
    // Fase 2, Paso 6 — Las cinco pestañas cambian la pestaña
    // activa (Catálogo se activa en la Fase 5, Paso 3; Libro diario
    // en la Reparación G, Problema 3); el clic en una deshabilitada
    // se ignora.
    const pestanaPagos = target.closest("[data-th-pagos-pestana]");
    if (pestanaPagos) {
      if (pestanaPagos.disabled) return;
      cambiarPestanaPagos(pestanaPagos.getAttribute("data-th-pagos-pestana"));
      onUpdate?.();
      return;
    }
    // Fase 2, Paso 8 — El filtro rápido de Detalle cambia el filtro
    // activo y repinta la tabla con solo las filas de ese estado; si
    // el filtro ya es el activo (o el valor es inválido), no hay
    // cambio y no se repinta.
    const filtroDetalle = target.closest("[data-th-pagos-filtro-detalle]");
    if (filtroDetalle) {
      if (cambiarFiltroDetallePagos(filtroDetalle.getAttribute("data-th-pagos-filtro-detalle"))) onUpdate?.();
      return;
    }
    // Fase 2, Paso 10 — Salto de Registro a Detalle: al elegir una
    // operación en Registro, Detalle se filtra a sus documentos y la
    // pestaña cambia a Detalle; el botón "Quitar filtro" del
    // breadcrumb interno quita el salto y Detalle vuelve a mostrar
    // todos sus documentos. Si no hay cambio (misma operación con
    // Detalle ya activa, quitar sin salto activo, o un id inválido),
    // no se repinta.
    const saltoPagos = target.closest("[data-th-pagos-salto]");
    if (saltoPagos) {
      const id = Number(saltoPagos.getAttribute("data-th-pagos-salto"));
      if (saltarADetallePagos(id)) onUpdate?.();
      return;
    }
    // Fase 2, Paso 20 — Salto del panel de validaciones a la primera
    // fila afectada: Detalle se filtra a la operación del documento
    // (V2, V3, V8) y Registro se activa (V1, V4, V5, V6, V7). Sin
    // fila afectada (regla limpia, sin aplica o desactivada) no hay
    // cambio y no se repinta.
    const saltoValidacion = target.closest("[data-th-pagos-salto-validacion]");
    if (saltoValidacion) {
      if (saltarAValidacionPagos(saltoValidacion.getAttribute("data-th-pagos-salto-validacion"))) onUpdate?.();
      return;
    }
    const quitarSalto = target.closest("[data-th-pagos-quitar-salto]");
    if (quitarSalto) {
      if (quitarSaltoPagos()) onUpdate?.();
      return;
    }
    // Fase 2, Paso 11 — Restablecer con confirmación y retorno: el
    // botón pide la confirmación y todavía no borra nada; confirmar
    // descarta la carga de la sesión activa y guarda la copia
    // recuperable; cancelar vuelve sin borrar; recuperar restaura la
    // copia. Si no hay cambio (botón deshabilitado, confirmar o
    // cancelar sin confirmación en pantalla, recuperar sin copia),
    // no se repinta.
    const restablecerPagos = target.closest("[data-th-pagos-restablecer]");
    if (restablecerPagos) {
      if (restablecerPagos.disabled) return;
      if (pedirRestablecerPagos()) onUpdate?.();
      return;
    }
    const confirmarRestablecer = target.closest("[data-th-pagos-restablecer-confirmar]");
    if (confirmarRestablecer) {
      if (confirmarRestablecerPagos()) onUpdate?.();
      return;
    }
    const cancelarRestablecer = target.closest("[data-th-pagos-restablecer-cancelar]");
    if (cancelarRestablecer) {
      if (cancelarRestablecerPagos()) onUpdate?.();
      return;
    }
    const recuperarPagos = target.closest("[data-th-pagos-recuperar]");
    if (recuperarPagos) {
      if (recuperarCopiaPagos()) onUpdate?.();
      return;
    }
    // Fase 4, Paso 11 — Ventana flotante con Excel: abrir crea un
    // estado fresco (borrador vacío, todo marcado); el resto de
    // acciones operan sobre ese estado y repintan. Un botón
    // deshabilitado se ignora, como el resto de la jerarquía.
    const abrirExcel = target.closest("[data-th-pagos-excel-abrir]");
    if (abrirExcel) {
      if (abrirExcel.disabled) return;
      tablasHibridoState.pagosExcelModal = crearEstadoExcelModal();
      onUpdate?.();
      return;
    }
    const modalExcel = tablasHibridoState.pagosExcelModal;
    const cerrarExcel = target.closest("[data-th-pagos-excel-cerrar]");
    if (cerrarExcel) {
      if (modalExcel && pedirCerrarExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const confirmarCerrarExcel = target.closest("[data-th-pagos-excel-cerrar-confirmar]");
    if (confirmarCerrarExcel) {
      if (modalExcel && confirmarCerrarExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const cancelarCerrarExcel = target.closest("[data-th-pagos-excel-cerrar-cancelar]");
    if (cancelarCerrarExcel) {
      if (modalExcel && cancelarCerrarExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const hojaExcel = target.closest("[data-th-pagos-excel-hoja]");
    if (hojaExcel) {
      if (modalExcel && cambiarHojaExcelModal(modalExcel, hojaExcel.getAttribute("data-th-pagos-excel-hoja"))) onUpdate?.();
      return;
    }
    const modificarExcel = target.closest("[data-th-pagos-excel-modificar]");
    if (modificarExcel) {
      if (modalExcel && cambiarModoEdicionExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const restablecerExcel = target.closest("[data-th-pagos-excel-restablecer]");
    if (restablecerExcel) {
      if (restablecerExcel.disabled) return;
      if (modalExcel && restablecerEdicionesExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const descargarExcel = target.closest("[data-th-pagos-excel-descargar]");
    if (descargarExcel) {
      if (descargarExcel.disabled) return;
      void descargarExcelPagos();
      return;
    }
    const todoExcel = target.closest("[data-th-pagos-excel-todo]");
    if (todoExcel) {
      if (modalExcel && marcarTodoExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const nadaExcel = target.closest("[data-th-pagos-excel-nada]");
    if (nadaExcel) {
      if (modalExcel && desmarcarTodoExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    const saltoRegistroExcel = target.closest("[data-th-pagos-excel-salto-registro]");
    if (saltoRegistroExcel) {
      if (modalExcel && saltoRegistroExcelModal(modalExcel, Number(saltoRegistroExcel.getAttribute("data-th-pagos-excel-salto-registro")))) onUpdate?.();
      return;
    }
    const saltoDetalleExcel = target.closest("[data-th-pagos-excel-salto-detalle]");
    if (saltoDetalleExcel) {
      if (modalExcel && saltoDetalleExcelModal(modalExcel, Number(saltoDetalleExcel.getAttribute("data-th-pagos-excel-salto-detalle")))) onUpdate?.();
      return;
    }
    const quitarSaltoExcel = target.closest("[data-th-pagos-excel-quitar-salto]");
    if (quitarSaltoExcel) {
      if (modalExcel && quitarSaltoExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    // F2 — Ventana flotante con la tabla editable: abrir crea un
    // estado fresco (el prólogo del clic ya confirma la edición
    // abierta de la rejilla, si la hay); cerrar no descarta nada
    // (las ediciones viven en el overlay); las pestañas cambian la
    // pestaña activa de la isla; el botón de Nora muestra u oculta
    // su lateral. Un botón deshabilitado se ignora, como el resto
    // de la jerarquía.
    const abrirRejilla = target.closest("[data-th-rejilla-flotante-abrir]");
    if (abrirRejilla) {
      if (abrirRejilla.disabled) return;
      if (tablasHibridoState.pagosPestana !== "detalle" && tablasHibridoState.pagosPestana !== "registro") {
        tablasHibridoState.pagosPestana = "detalle";
      }
      tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
      onUpdate?.();
      return;
    }
    const ventanaRejilla = tablasHibridoState.pagosRejillaFlotante;
    const cerrarRejilla = target.closest("[data-th-rejilla-flotante-cerrar]");
    if (cerrarRejilla) {
      if (ventanaRejilla && cerrarRejillaFlotante(ventanaRejilla)) onUpdate?.();
      return;
    }
    const hojaRejilla = target.closest("[data-th-rejilla-flotante-hoja]");
    if (hojaRejilla) {
      const hoja = hojaRejilla.getAttribute("data-th-rejilla-flotante-hoja");
      if (hoja === "detalle" || hoja === "registro") {
        tablasHibridoState.pagosPestana = hoja;
        onUpdate?.();
      }
      return;
    }
    const noraRejilla = target.closest("[data-th-rejilla-flotante-nora]");
    if (noraRejilla) {
      if (ventanaRejilla && cambiarNoraRejillaFlotante(ventanaRejilla)) onUpdate?.();
      return;
    }
    const selToCols = target.closest("[data-th-sel-to-cols]");
    if (selToCols) {
      const derived = deriveTablasHibrido(getContext());
      const cols = sheetCols(derived.activeRows);
      const sel = tablasHibridoState.sel;
      if (sel && cols.length) {
        const c1 = Math.min(sel.c1, sel.c2);
        const c2 = Math.max(sel.c1, sel.c2);
        tablasHibridoState.columns = [...new Set(cols.slice(c1, c2 + 1))];
        tablasHibridoState.sel = null;
        tablasHibridoState.noraUsed = false;
        onUpdate?.();
      }
      return;
    }
    if (target.closest("[data-th-sel-clear]")) {
      tablasHibridoState.sel = null;
      onUpdate?.();
      return;
    }
    // Fase 6, Paso 5 — Sin botones de ejemplo en el panel, este
    // manejador ya no se puede disparar (ningún elemento lleva
    // data-th-example). Se conserva con su import de EXAMPLES para no
    // borrar el camino en este paso; su borrado es el Paso 9.
    const example = target.closest("[data-th-example]");
    if (example) {
      const exampleId = example.getAttribute("data-th-example");
      const found = EXAMPLES.find((item) => item.id === exampleId);
      if (found) propose(found.label);
      return;
    }
    if (target.closest("[data-th-nora-apply]")) {
      const proposal = tablasHibridoState.pendingProposal;
      if (proposal?.valid) {
        tablasHibridoState.template = proposal.tpl;
        tablasHibridoState.columns = [...proposal.cols];
        tablasHibridoState.noraUsed = true;
        tablasHibridoState.pendingProposal = null;
        onUpdate?.();
      }
      return;
    }
    if (target.closest("[data-th-nora-dismiss]")) {
      tablasHibridoState.pendingProposal = null;
      onUpdate?.();
      return;
    }
    // N1 — Quitar el archivo adjunto a Nora: se retira su resumen y
    // su contexto (la carga de la sesión no se toca: el archivo ya
    // cargó su modelo y Restablecer es quien lo vacía). N2 — Si la
    // propuesta pendiente es la edición de esa tabla adjunta, también
    // se retira: sus celdas ya no tienen archivo que las respalde.
    // Las propuestas de las acciones rápidas nunca son "edicion".
    if (target.closest("[data-th-nora-archivo-quitar]")) {
      tablasHibridoState.pagosArchivoNora = null;
      tablasHibridoState.pagosArchivoError = "";
      if (tablasHibridoState.propuestaRejilla?.tipo === "edicion") {
        tablasHibridoState.propuestaRejilla = null;
      }
      onUpdate?.();
      return;
    }
    if (target.closest("[data-th-export-xlsx]")) {
      void exportXlsx();
      return;
    }
    if (target.closest("[data-th-export-csv]")) {
      exportCsv();
    }
  });

  add(host, "submit", (event) => {
    const form = event.target instanceof Element ? event.target.closest("[data-th-nora-form]") : null;
    if (!form) return;
    event.preventDefault();
    // G1 — Enviar a Nora confirma antes la edición abierta de la
    // rejilla (la pregunta se responde sobre el valor ya vigente).
    confirmarEdicionAbiertaRejilla();
    const input = host.querySelector("[data-th-nora-input]");
    propose(input?.value || "");
  });

  add(host, "input", (event) => {
    const input = event.target instanceof Element ? event.target.closest("[data-th-nora-input]") : null;
    if (input) tablasHibridoState.noraText = input.value;
  });

  add(host, "change", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    // G1 — Cambiar un selector confirma antes la edición abierta de
    // la rejilla (p. ej. cambiar de RFC vacía el overlay: la edición
    // se guarda en él antes de limpiarlo, sin efecto neto, pero el
    // historial queda coherente).
    confirmarEdicionAbiertaRejilla();
    if (target.matches("[data-th-pagos-archivo]")) {
      const file = target.files?.[0] || null;
      target.value = "";
      void cargarZipPagos(file, { onUpdate });
      return;
    }
    // N1 — Elegir un archivo para Nora (ZIP en N1): lo procesa
    // `procesarArchivoNora` (validación + carga). Se vacía el
    // input para que elegir el mismo archivo dos veces seguidas
    // vuelva a disparar el cambio.
    if (target.matches("[data-th-nora-archivo]")) {
      const file = target.files?.[0] || null;
      target.value = "";
      void procesarArchivoNora(file, { onUpdate });
      return;
    }
    // Fase 2, Paso 4 — Cambiar de RFC limpia la sesión y la carga
    // del RFC anterior antes de repintar con el nuevo (cambiarRfcPagos),
    // para que nunca convivan en pantalla datos de dos RFC.
    if (target.matches("[data-th-pagos-rfc]")) {
      // Fase 6, Paso 6 — Autoguardado al cambiar de cliente: antes
      // de limpiar, el estado de Pagos del RFC anterior se sube a su
      // sesión remota (o queda en el pendiente local si el PUT
      // falla). Sin sesión activa no hay nada que guardar.
      if (typeof onAntesDeCambiarRfc === "function") onAntesDeCambiarRfc();
      const rfcCambiado = cambiarRfcPagos(target.value);
      if (rfcCambiado && typeof onSelectFiscalProfile === "function") onSelectFiscalProfile(tablasHibridoState.clientId);
      // Reparación C — Al cambiar de RFC, las sesiones remotas del
      // nuevo RFC se listan (sin activar ninguna): si no, el selector
      // quedaba vacío hasta el próximo repintado aunque el servidor
      // tuviera sesiones de ese RFC.
      if (rfcCambiado && typeof onDespuesDeCambiarRfc === "function") onDespuesDeCambiarRfc();
      onUpdate?.();
      return;
    }
    // Fase 2, Paso 5 — Cambiar de sesión limpia la carga de la
    // sesión anterior (cambiarSesionPagos): dos sesiones del mismo
    // RFC no comparten ni una fila.
    if (target.matches("[data-th-pagos-sesion]")) {
      // Reparación B — Autoguardado remoto al cambiar de sesión
      // (mismo RFC): antes de limpiar, el estado de Pagos de la
      // sesión anterior se sube a su sesión remota (o queda en el
      // pendiente local si el PUT falla). Sin sesión activa no hay
      // nada que guardar. Es el mismo cierre que el cambio de
      // cliente (onAntesDeCambiarRfc).
      if (typeof onAntesDeCambiarSesion === "function") onAntesDeCambiarSesion();
      cambiarSesionPagos(target.value);
      // Reparación C — Al activar una sesión remota (de la lista
      // fusionada con el servidor), su borrador se descarga y se
      // aplica; sin este paso la sesión quedaba vacía aunque su
      // carga ya estuviera guardada en el servidor.
      if (typeof onDespuesDeCambiarSesion === "function") onDespuesDeCambiarSesion();
      onUpdate?.();
      return;
    }
    if (target.matches("[data-th-client]")) {
      // Fase 2, Paso 4 + perfil fiscal (main): cambiar de RFC por el
      // camino único (cambiarRfcPagos limpia la sesión y la carga del
      // RFC anterior y cambia clientId) y propagar la elección como
      // selección global del perfil fiscal, para que quede guardada
      // en la nube y la sigan las demás herramientas.
      // Fase 6, Paso 6 — Autoguardado al cambiar de cliente (igual
      // que en el selector de Pagos): antes de limpiar, el estado
      // de Pagos del RFC anterior se sube a su sesión remota.
      if (typeof onAntesDeCambiarRfc === "function") onAntesDeCambiarRfc();
      const rfcCambiado = cambiarRfcPagos(target.value);
      if (rfcCambiado && typeof onSelectFiscalProfile === "function") onSelectFiscalProfile(tablasHibridoState.clientId);
      // Reparación C — Igual que en el selector de Pagos: al cambiar
      // de cliente se listan las sesiones remotas del nuevo RFC.
      if (rfcCambiado && typeof onDespuesDeCambiarRfc === "function") onDespuesDeCambiarRfc();
      onUpdate?.();
      return;
    }
    if (target.matches("[data-th-period]")) {
      tablasHibridoState.period = target.value || "all";
      onUpdate?.();
      return;
    }
    // Fase 4, Paso 11 — "Qué exportar" y edición del borrador: las
    // casillas y los campos de la ventana aplican en `change` (no
    // en cada tecla, para no perder el foco al repintar). Una
    // casilla bloqueada por el Resumen se rechaza y se repinta para
    // devolverla a su estado.
    const modalExcel = tablasHibridoState.pagosExcelModal;
    if (modalExcel?.abierto) {
      if (target.matches("[data-th-pagos-excel-exportar-hoja]")) {
        cambiarSeleccionHojaExcelModal(modalExcel, target.getAttribute("data-th-pagos-excel-exportar-hoja"));
        onUpdate?.();
        return;
      }
      if (target.matches("[data-th-pagos-excel-exportar-tema]")) {
        const [hoja, tema] = String(target.getAttribute("data-th-pagos-excel-exportar-tema") || "").split(":");
        cambiarSeleccionTemaExcelModal(modalExcel, hoja, tema);
        onUpdate?.();
        return;
      }
      if (target.matches("[data-th-pagos-excel-editar]")) {
        const [hoja, id, campo] = String(target.getAttribute("data-th-pagos-excel-editar") || "").split(":");
        editarCeldaExcelModal(modalExcel, { hoja, id: Number(id), campo, valor: target.value });
        onUpdate?.();
        return;
      }
    }
  });

  // Fase 4, Paso 11 — Esc cierra la ventana (pide confirmación si
  // hay ediciones sin guardar). La escucha vive en el host, así
  // que responde cuando el foco está dentro del área de trabajo.
  add(host, "keydown", (event) => {
    if (event.key !== "Escape") return;
    const modalExcel = tablasHibridoState.pagosExcelModal;
    if (modalExcel?.abierto) {
      if (pedirCerrarExcelModal(modalExcel)) onUpdate?.();
      return;
    }
    // F2 — Esc cierra la ventana flotante con la tabla. Con una
    // edición abierta en la rejilla no cierra: el manejador de
    // teclado de la rejilla (registrado después) cancela la edición
    // y el siguiente Esc cierra la ventana. Cerrar no descarta
    // nada, así que no pide confirmación.
    const ventanaRejilla = tablasHibridoState.pagosRejillaFlotante;
    if (!ventanaRejilla?.abierto) return;
    if (rejillaActivaPagos()?.edicion) return;
    if (cerrarRejillaFlotante(ventanaRejilla)) onUpdate?.();
  });

  add(host, "pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const headerCell = target.closest("[data-th-col]");
    if (headerCell) {
      const derived = deriveTablasHibrido(getContext());
      const col = Number(headerCell.getAttribute("data-th-col"));
      const rows = derived.activeRows.length;
      if (Number.isInteger(col) && rows > 0) {
        tablasHibridoState.sel = { r1: 0, c1: col, r2: rows - 1, c2: col };
        onUpdate?.();
      }
      return;
    }
    const cell = target.closest("[data-r][data-c]");
    if (!cell) return;
    const r = Number(cell.getAttribute("data-r"));
    const c = Number(cell.getAttribute("data-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    dragging = true;
    tablasHibridoState.sel = { r1: r, c1: c, r2: r, c2: c };
    onUpdate?.();
  });

  add(host, "pointerover", (event) => {
    if (!dragging) return;
    const target = event.target instanceof Element ? event.target : null;
    const cell = target?.closest("[data-r][data-c]");
    if (!cell) return;
    const r = Number(cell.getAttribute("data-r"));
    const c = Number(cell.getAttribute("data-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    const sel = tablasHibridoState.sel;
    if (!sel) return;
    if (sel.r2 === r && sel.c2 === c) return;
    tablasHibridoState.sel = { r1: sel.r1, c1: sel.c1, r2: r, c2: c };
    onUpdate?.();
  });

  add(host, "pointerup", () => {
    dragging = false;
  });

  // G1 — Puntero de la rejilla: clic fija la celda activa, arrastre
  // extiende el rango (mismo patrón que la hoja: cada movimiento
  // repinta). Una edición abierta se confirma antes de mover la
  // selección, como al hacer clic fuera del editor.
  add(host, "pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const celda = target?.closest("[data-th-rejilla-r]");
    if (!celda) return;
    const rejilla = rejillaActivaPagos();
    if (!rejilla) return;
    const r = Number(celda.getAttribute("data-th-rejilla-r"));
    const c = Number(celda.getAttribute("data-th-rejilla-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    confirmarEdicionAbiertaRejilla();
    fijarSeleccion(rejilla, r, c, event.shiftKey);
    arrastrandoRejilla = true;
    onUpdate?.();
    enfocarCeldaActivaRejilla();
    event.preventDefault();
  });

  add(host, "pointerover", (event) => {
    if (!arrastrandoRejilla) return;
    const target = event.target instanceof Element ? event.target : null;
    const celda = target?.closest("[data-th-rejilla-r]");
    if (!celda) return;
    const rejilla = rejillaActivaPagos();
    if (!rejilla) return;
    const r = Number(celda.getAttribute("data-th-rejilla-r"));
    const c = Number(celda.getAttribute("data-th-rejilla-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    const sel = rejilla.seleccion;
    if (sel.r2 === r && sel.c2 === c) return;
    rejilla.seleccion = { r1: sel.r1, c1: sel.c1, r2: r, c2: c };
    onUpdate?.();
  });

  add(host, "pointerup", () => {
    arrastrandoRejilla = false;
  });

  // G1 — Doble clic: abre el editor de la celda (solo D/E) con el
  // valor seleccionado, como F2.
  add(host, "dblclick", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const celda = target?.closest("[data-th-rejilla-r]");
    if (!celda) return;
    const rejilla = rejillaActivaPagos();
    if (!rejilla) return;
    const r = Number(celda.getAttribute("data-th-rejilla-r"));
    const c = Number(celda.getAttribute("data-th-rejilla-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    confirmarEdicionAbiertaRejilla();
    fijarSeleccion(rejilla, r, c);
    if (iniciarEdicion(rejilla, r, c)) {
      onUpdate?.();
      enfocarEditorRejilla(true);
    }
  });

  // G1 — Teclado de la rejilla (flechas/Tab/Enter/F2/Esc, Ctrl+Z/Y/D,
  // Supr/Backspace, escribir para editar). Solo con la rejilla
  // montada, la pestaña Detalle activa y la ventana de Excel cerrada;
  // nunca secuestra las teclas de otro campo (inputs, textarea, el
  // formulario de Nora) ni del editor salvo Enter/Escape.
  add(host, "keydown", (event) => {
    const rejilla = rejillaActivaPagos();
    if (!rejilla) return;
    if (tablasHibridoState.pagosExcelModal?.abierto) return;
    const target = event.target instanceof Element ? event.target : null;
    const esEditor = target?.matches?.("[data-th-rejilla-editor]") ?? false;
    const esFx = target?.matches?.("[data-th-rejilla-fx]") ?? false;
    const mod = event.ctrlKey || event.metaKey;
    if (rejilla.edicion) {
      if (!esEditor) return;
      if (event.key === "Enter") {
        event.preventDefault();
        confirmarEdicionAbiertaRejilla();
        moverSeleccion(rejilla, { dr: 1 });
        onUpdate?.();
        enfocarCeldaActivaRejilla();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelarEdicion(rejilla);
        onUpdate?.();
        enfocarCeldaActivaRejilla();
      }
      return;
    }
    if (esFx) {
      if (event.key === "Enter") {
        event.preventDefault();
        const filas = filasVisiblesRejillaActivaPagos();
        const campoVigente = campoVigenteRejillaActiva(filas, rejilla.seleccion.r2, rejilla.seleccion.c2);
        if (aplicarBarraFormulas(rejilla, target.value ?? "", campoVigente ? campoVigente.vigente : null).ok) onUpdate?.();
        enfocarCeldaActivaRejilla();
      } else if (event.key === "Escape") {
        target.blur();
      }
      return;
    }
    if (!target) return;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
    const enCelda = target.matches?.("[data-th-rejilla-activa]") || target.closest?.("[data-th-rejilla-scroll]");
    if (!enCelda) return;
    const filas = filasVisiblesRejillaActivaPagos();
    const leer = (r, c) => leerValorCeldaRejillaActiva(filas, r, c);
    const repintar = () => { onUpdate?.(); enfocarCeldaActivaRejilla(); };
    if (mod && event.key.toLowerCase() === "z" && !event.shiftKey) {
      event.preventDefault();
      if (deshacerRejilla(rejilla).ok) repintar();
      return;
    }
    if ((mod && event.key.toLowerCase() === "y") || (mod && event.shiftKey && event.key.toLowerCase() === "z")) {
      event.preventDefault();
      if (rehacerRejilla(rejilla).ok) repintar();
      return;
    }
    if (mod && event.key.toLowerCase() === "d") {
      event.preventDefault();
      if (rellenarAbajo(rejilla, leer).ok) repintar();
      return;
    }
    if (mod) return;
    const { r2, c2 } = rejilla.seleccion;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        if (moverSeleccion(rejilla, { dr: -1, extender: event.shiftKey })) repintar();
        break;
      case "ArrowDown":
        event.preventDefault();
        if (moverSeleccion(rejilla, { dr: 1, extender: event.shiftKey })) repintar();
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (moverSeleccion(rejilla, { dc: -1, extender: event.shiftKey })) repintar();
        break;
      case "ArrowRight":
        event.preventDefault();
        if (moverSeleccion(rejilla, { dc: 1, extender: event.shiftKey })) repintar();
        break;
      case "Tab":
        event.preventDefault();
        if (moverSeleccion(rejilla, { dc: event.shiftKey ? -1 : 1 })) repintar();
        break;
      case "Enter":
      case "F2":
        event.preventDefault();
        if (iniciarEdicion(rejilla, r2, c2)) {
          onUpdate?.();
          enfocarEditorRejilla(true);
        }
        break;
      case "Delete":
      case "Backspace":
        event.preventDefault();
        if (limpiarSeleccion(rejilla, leer).ok) repintar();
        break;
      default: {
        if (event.key.length === 1 && iniciarEdicion(rejilla, r2, c2, event.key)) {
          event.preventDefault();
          onUpdate?.();
          enfocarEditorRejilla(false);
        }
        break;
      }
    }
  });

  // G1 — El foco sale del editor: si se va fuera de la isla, la
  // edición se confirma y se repinta; si se queda dentro (toolbar,
  // otra celda, barra de fórmulas), el manejador de esa acción
  // confirma primero, para no repintar bajo el clic.
  add(host, "focusout", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.matches?.("[data-th-rejilla-editor]")) return;
    if (!tablasHibridoState.pagosRejilla?.edicion && !tablasHibridoState.pagosRejillaRegistro?.edicion) return;
    const destino = event.relatedTarget instanceof Element ? event.relatedTarget : null;
    if (destino && typeof host.contains === "function" && host.contains(destino)) return;
    confirmarEdicionAbiertaRejilla();
    onUpdate?.();
  });

  // G1 — Portapapeles del sistema con la rejilla: copiar/cortar
  // llevan el TSV de la selección (con columnas de solo lectura, en
  // plano para repegar como importes); pegar solo toca D/E. No
  // interfiere con copiar texto de otros campos ni del panel de Nora.
  const enRejillaPortapapeles = (event) => {
    const rejilla = rejillaActivaPagos();
    if (!rejilla) return null;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return null;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return null;
    if (!target.closest?.("[data-th-rejilla-bloque]")) return null;
    return rejilla;
  };
  add(host, "copy", (event) => {
    const rejilla = enRejillaPortapapeles(event);
    if (!rejilla || !event.clipboardData) return;
    const filas = filasVisiblesRejillaActivaPagos();
    const leer = (r, c) => leerValorCeldaRejillaActiva(filas, r, c);
    event.preventDefault();
    event.clipboardData.setData("text/plain", copiarSeleccion(rejilla, leer));
    tablasHibridoState.notice = `Copiado ${etiquetaRango(rejilla.seleccion)} (${celdasEnRango(rejilla.seleccion)} celdas)`;
    onUpdate?.();
    enfocarCeldaActivaRejilla();
  });
  add(host, "cut", (event) => {
    const rejilla = enRejillaPortapapeles(event);
    if (!rejilla || !event.clipboardData) return;
    const filas = filasVisiblesRejillaActivaPagos();
    const leer = (r, c) => leerValorCeldaRejillaActiva(filas, r, c);
    event.preventDefault();
    event.clipboardData.setData("text/plain", copiarSeleccion(rejilla, leer, { cortar: true }));
    onUpdate?.();
    enfocarCeldaActivaRejilla();
  });
  add(host, "paste", (event) => {
    const rejilla = enRejillaPortapapeles(event);
    if (!rejilla || rejilla.edicion) return;
    const texto = event.clipboardData?.getData("text") || rejilla.portapapeles || "";
    if (!texto) return;
    event.preventDefault();
    if (pegarTSV(rejilla, texto).ok) {
      onUpdate?.();
      enfocarCeldaActivaRejilla();
    }
  });

  // Fase 4, Paso 11 — Descarga de la ventana: el libro de los
  // Pasos 6–9 sobre el modelo con el borrador aplicado, filtrado
  // por "Qué exportar" y con las columnas agrupadas por tema. El
  // nombre es Pagos-{RFC}-{sesion}.xlsx y nada se guarda en la
  // base. Mismo patrón que exportXlsx (import dinámico del
  // SheetJS del vendor + downloadLocalArtifact).
  async function descargarExcelPagos() {
    const modal = tablasHibridoState.pagosExcelModal;
    if (!modal?.abierto) return;
    if (!estadoDescargaExcelModal(modal).habilitado) return;
    const carga = tablasHibridoState.pagosCarga;
    if (!carga?.modelo) return;
    if (tablasHibridoState.exportBusy) return;
    tablasHibridoState.exportBusy = true;
    tablasHibridoState.error = "";
    onUpdate?.();
    try {
      const derived = deriveTablasHibrido(getContext());
      const config = resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
      // La descarga se construye sobre el MODELO EFECTIVO (con las
      // ediciones de la rejilla y el insoluto recalculado), no sobre
      // el cargado: con el cargado, el .xlsx llevaba los valores
      // originales aunque la rejilla ya mostrara los editados. Sin
      // ediciones el efectivo ES el cargado; el borrador propio de
      // la ventana se sigue aplicando encima.
      const spec = construirEspecificacionDescargaExcelModal({
        modelo: modeloEfectivoPagos(carga.modelo, tablasHibridoState.pagosEdicionesRejilla),
        config,
        estado: modal,
        rfc: derived.clientCtx?.rfc || derived.clientCtx?.name || tablasHibridoState.clientId,
        sesion: nombreSesionPagos(tablasHibridoState.pagosSesion),
      });
      const xlsx = await import("/vendor/reconciliation-xlsx.js");
      const { bytes, fileName } = buildTablasHibridoWorkbookDownload(xlsx, spec);
      downloadLocalArtifact({
        content: bytes,
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename: fileName,
      });
      tablasHibridoState.notice = "Excel descargado con la selección de la ventana.";
    } catch (error) {
      tablasHibridoState.error = error instanceof Error ? error.message : "No se pudo generar el Excel.";
    } finally {
      tablasHibridoState.exportBusy = false;
      onUpdate?.();
    }
  }

  async function exportXlsx() {
    if (tablasHibridoState.exportBusy) return;
    const derived = deriveTablasHibrido(getContext());
    if (!tablasHibridoState.columns.length || !derived.filteredRows.length) return;
    tablasHibridoState.exportBusy = true;
    tablasHibridoState.error = "";
    onUpdate?.();
    try {
      const { aoa } = buildTableAoa(derived.filteredRows, tablasHibridoState.columns, derived.clientCtx, derived.periodLabel);
      const spec = buildTablasHibridoWorkbookSpec({
        aoa,
        cols: tablasHibridoState.columns,
        template: tablasHibridoState.template,
        title: resolveTitle(tablasHibridoState.template, derived.clientCtx, derived.periodLabel),
      });
      spec.fileName = `${fileBase(tablasHibridoState.template, derived.clientCtx, derived.periodLabel)}.xlsx`;
      const xlsx = await import("/vendor/reconciliation-xlsx.js");
      const { bytes, fileName } = buildTablasHibridoWorkbookDownload(xlsx, spec);
      downloadLocalArtifact({
        content: bytes,
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename: fileName,
      });
      tablasHibridoState.notice = "Excel descargado con fórmulas vivas de totales (SUMA).";
    } catch (error) {
      tablasHibridoState.error = error instanceof Error ? error.message : "No se pudo generar el Excel.";
    } finally {
      tablasHibridoState.exportBusy = false;
      onUpdate?.();
    }
  }

  function exportCsv() {
    const derived = deriveTablasHibrido(getContext());
    if (!tablasHibridoState.columns.length || !derived.filteredRows.length) return;
    const { aoa } = buildTableAoa(derived.filteredRows, tablasHibridoState.columns, derived.clientCtx, derived.periodLabel);
    const csv = buildTableCsv(aoa);
    downloadLocalArtifact({
      content: csv,
      type: "text/csv;charset=utf-8",
      filename: `${fileBase(tablasHibridoState.template, derived.clientCtx, derived.periodLabel)}.csv`,
    });
    tablasHibridoState.notice = "CSV descargado.";
    onUpdate?.();
  }

  const cleanup = () => {
    dragging = false;
    for (const dispose of disposers.splice(0)) dispose();
  };
  cleanupScope?.add?.(cleanup);
  return cleanup;
}
