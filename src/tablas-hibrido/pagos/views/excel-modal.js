// Fase 4, Paso 11 — Ventana flotante con Excel (definición:
// definicion-ventana-excel-fase4.md). El plan de integración no
// tiene Paso 11 (su Fase 4 termina en el Paso 10), así que la
// definición es la fuente de este paso.
//
// La ventana es un borrador en memoria: muestra el modelo cargado
// (el mismo que las vistas, sin ir al servidor: la decisión 11
// abierta dice que la sesión activa hoy es local y las rutas GET
// /api/pagos/detalle y GET /api/pagos/registro exigen un sesion_id
// del servidor), nunca toca el modelo, la sesión ni la base, y
// cerrar sin descargar descarta el borrador. Las ediciones entran
// en la descarga como valores del modelo que se pasa a
// buildPagosWorkbookSpec (el libro de los Pasos 6–9, con sus
// fórmulas vivas), nunca como una exportación nueva.
//
// La ventana muestra el modelo CONSERVADO (sin los duplicados que
// V7 excluye): la descarga es ese mismo libro, así que la ventana
// debe mostrar exactamente lo que la descarga contendrá; una
// edición sobre una fila duplicada desaparecería en silencio si la
// ventana mostrara el modelo completo.
//
// Las columnas van agrupadas por tema, igual en la ventana y en el
// Excel descargado (el tema va en celdas combinadas sobre sus
// columnas, como fila 2: la fila 1 sigue siendo el título, el
// encabezado baja a la fila 3 y los datos empiezan en la fila 4).
// Las fórmulas del Resumen se reescriben sobre ese diseño (la
// reescritura es obligatoria: el orden por temas no es el orden del
// libro de los Pasos 6–9).

import {
  buildPagosWorkbookSpec,
  COLUMNAS_DETALLE,
  COLUMNAS_REGISTRO,
  HOJA_DETALLE,
  HOJA_REGISTRO,
  HOJA_RESUMEN,
} from "../adapters/workbook.js";
import { resta } from "../core/formulas.js";
import { redondearADosDecimales } from "../core/normalize.js";
import { excluirDuplicados } from "../core/aggregate.js";
import { nombreFormaPago } from "../core/formas-pago.js";
import { fmtCell, money } from "../../table.js";

// escapeHtml local (como en workspace.js: este módulo no importa
// de workspace.js para no cerrar un ciclo de importaciones).
function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Letra de columna (A, B, …, AA, …) para un índice 0-based.
// Duplicada de adapters/workbook.js por el mismo motivo que allí:
// cada módulo se prueba solo.
function letraColumna(indice) {
  let n = indice + 1;
  let nombre = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    nombre = String.fromCharCode(65 + resto) + nombre;
    n = Math.floor((n - 1) / 26);
  }
  return nombre;
}

// Enmascara una cuenta bancaria a sus últimos 4 dígitos (misma
// regla que workspace.js: en la ventana solo se ven los últimos 4;
// la cuenta completa solo va al Excel).
function enmascararCuenta(cuenta) {
  const texto = String(cuenta ?? "");
  if (!texto) return "—";
  return `•••• ${texto.slice(-4)}`;
}

// Las dos hojas que la ventana ofrece. Resumen_Ejecutivo no tiene
// tabla propia en la ventana (sus números son fórmulas sobre
// Detalle y Registro), pero sí se ofrece en "Qué exportar".
export const HOJAS_EXCEL_MODAL = Object.freeze(["detalle", "registro"]);

// Columnas agrupadas por tema. `clave` es la clave de la columna
// dentro de la fila de la ventana; `editable` solo puede ser
// cierto en importes y texto libre (nunca UUID, folio, fechas de
// pago ni claves SAT); `ancho` es el ancho (wch) de la columna en
// el Excel descargado.
export const TEMAS_DETALLE = Object.freeze([
  {
    clave: "factura",
    etiqueta: "Documento relacionado",
    columnas: Object.freeze([
      { clave: "factura", etiqueta: "Factura", ancho: 42 },
      { clave: "moneda", etiqueta: "Moneda del documento", ancho: 12 },
      { clave: "parcialidad", etiqueta: "Parcialidad", ancho: 11 },
      { clave: "estado", etiqueta: "Estado", ancho: 12 },
    ]),
  },
  {
    clave: "complemento",
    etiqueta: "Complemento de pago",
    columnas: Object.freeze([
      { clave: "complemento", etiqueta: "Complemento", ancho: 38 },
      { clave: "fechaComplemento", etiqueta: "Fecha del complemento", ancho: 20 },
      { clave: "rfcEmisor", etiqueta: "RFC emisor", ancho: 16 },
      { clave: "rfcReceptor", etiqueta: "RFC receptor", ancho: 16 },
    ]),
  },
  {
    clave: "saldos",
    etiqueta: "Saldos",
    columnas: Object.freeze([
      { clave: "saldoAnterior", etiqueta: "Saldo anterior", ancho: 16, editable: true, tipo: "importe" },
      { clave: "importePagado", etiqueta: "Importe pagado", ancho: 16, editable: true, tipo: "importe" },
      { clave: "saldoInsoluto", etiqueta: "Saldo insoluto", ancho: 16, tipo: "importe" },
    ]),
  },
  {
    clave: "correlacion",
    etiqueta: "Correlación",
    columnas: Object.freeze([
      { clave: "pagoQueLoCubre", etiqueta: "Pago que lo cubre", ancho: 28 },
      { clave: "numOperacion", etiqueta: "Núm. de operación", ancho: 16 },
      { clave: "filaRegistro", etiqueta: "Fila en Registro", ancho: 14 },
    ]),
  },
]);

export const TEMAS_REGISTRO = Object.freeze([
  {
    clave: "complemento",
    etiqueta: "Complemento de pago",
    columnas: Object.freeze([
      { clave: "complemento", etiqueta: "Complemento", ancho: 38 },
    ]),
  },
  {
    clave: "pago",
    etiqueta: "Pago",
    columnas: Object.freeze([
      { clave: "fechaPago", etiqueta: "Fecha de pago", ancho: 20 },
      { clave: "formaPago", etiqueta: "Forma de pago", ancho: 12 },
      { clave: "moneda", etiqueta: "Moneda", ancho: 12 },
      { clave: "monto", etiqueta: "Monto", ancho: 16, editable: true, tipo: "importe" },
    ]),
  },
  {
    clave: "operacion",
    etiqueta: "Operación",
    columnas: Object.freeze([
      { clave: "numOperacion", etiqueta: "Número de operación", ancho: 16 },
    ]),
  },
  {
    clave: "bancos",
    etiqueta: "Datos bancarios",
    columnas: Object.freeze([
      { clave: "banco", etiqueta: "Banco", ancho: 26, editable: true, tipo: "texto" },
      { clave: "ctaOrdenante", etiqueta: "Cuenta ordenante", ancho: 18 },
      { clave: "ctaBeneficiario", etiqueta: "Cuenta beneficiaria", ancho: 18 },
    ]),
  },
  {
    clave: "correlacion",
    etiqueta: "Correlación",
    columnas: Object.freeze([
      { clave: "documentosQuePaga", etiqueta: "Documentos que paga", ancho: 42 },
      { clave: "numDocumentos", etiqueta: "Núm. de documentos", ancho: 16 },
    ]),
  },
]);

const TEMAS_POR_HOJA = Object.freeze({
  detalle: TEMAS_DETALLE,
  registro: TEMAS_REGISTRO,
});

// Los campos editables de cada hoja, con su tipo. Todo lo demás es
// de solo lectura: UUID, folio, fechas de pago, fechas del
// complemento, RFC, claves SAT, moneda, parcialidad, estado, número
// de operación y cuentas son identificadores o claves y nunca se
// editan. G1 — Se exporta para que el borrador persistente sanee el
// overlay de la rejilla con el mismo contrato.
export const CAMPOS_EDITABLES = Object.freeze({
  detalle: Object.freeze({ impSaldoAnt: "importe", impPagado: "importe" }),
  registro: Object.freeze({ monto: "importe", nomBancoOrdExt: "texto" }),
});

// La columna de la ventana a la que corresponde cada campo
// editable (para pintar el borrador en su celda).
const COLUMNA_DEL_CAMPO = Object.freeze({
  detalle: Object.freeze({ impSaldoAnt: "saldoAnterior", impPagado: "importePagado" }),
  registro: Object.freeze({ monto: "monto", nomBancoOrdExt: "banco" }),
});

// ---------- Estado ----------

// Estado fresco de la ventana (un estado por apertura: al cerrar
// se descarta entero).
export function crearEstadoExcelModal() {
  return {
    abierto: true,
    hoja: "detalle",
    modoEdicion: false,
    // Borrador: valores crudos tal como los escribió el usuario,
    // por id de documento u operación. Nada se guarda en la base
    // ni en sessionStorage.
    ediciones: { documentos: {}, operaciones: {} },
    seleccion: {
      hojas: { resumen: true, detalle: true, registro: true },
      temas: {
        detalle: { factura: true, complemento: true, saldos: true, correlacion: true },
        registro: { complemento: true, pago: true, operacion: true, bancos: true, correlacion: true },
      },
    },
    salto: null,
    confirmarCierre: false,
  };
}

// ---------- Botón "Ver tabla en Excel" ----------

// El botón vive en Detalle y en Registro y solo se habilita con
// sesión activa y documentos cargados (nunca se oculta: con el
// motivo, como el resto de la jerarquía de Pagos).
export function estadoBotonExcelModal({ breadcrumb, carga } = {}) {
  if (!breadcrumb?.completo) {
    return { habilitado: false, motivo: "Elige un RFC o cliente y una sesión para ver la tabla en Excel." };
  }
  if (carga?.estado !== "lista" || !carga?.modelo) {
    return { habilitado: false, motivo: "Sube un ZIP de complementos para ver la tabla en Excel." };
  }
  const documentos = carga.modelo?.documentos ?? [];
  if (!documentos.length) {
    return { habilitado: false, motivo: "El ZIP cargado no trae documentos relacionados para mostrar en Excel." };
  }
  return { habilitado: true, motivo: "" };
}

export function renderBotonExcelModal({ breadcrumb, carga } = {}) {
  const estado = estadoBotonExcelModal({ breadcrumb, carga });
  if (estado.habilitado) {
    return `<button type="button" class="th-pagos-excel-boton" data-th-pagos-excel-abrir>Ver tabla en Excel</button>`;
  }
  return `<button type="button" class="th-pagos-excel-boton" data-th-pagos-excel-abrir disabled title="${escapeHtml(estado.motivo)}">Ver tabla en Excel <small class="th-pagos-excel-boton-motivo">${escapeHtml(estado.motivo)}</small></button>`;
}

// ---------- Abrir y cerrar ----------

export function abrirExcelModal(estado) {
  if (!estado || estado.abierto) return false;
  estado.abierto = true;
  estado.hoja = "detalle";
  estado.modoEdicion = false;
  estado.ediciones = { documentos: {}, operaciones: {} };
  estado.seleccion = crearEstadoExcelModal().seleccion;
  estado.salto = null;
  estado.confirmarCierre = false;
  return true;
}

// Pide cerrar: con ediciones sin guardar, pide confirmación y no
// cierra; sin ediciones, cierra. Devuelve true si cambió algo.
export function pedirCerrarExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  if (hayEdicionesExcelModal(estado)) {
    estado.confirmarCierre = true;
    return true;
  }
  estado.abierto = false;
  estado.confirmarCierre = false;
  return true;
}

export function cancelarCerrarExcelModal(estado) {
  if (!estado || !estado.abierto || !estado.confirmarCierre) return false;
  estado.confirmarCierre = false;
  return true;
}

// Cierra descartando el borrador (las ediciones se pierden: nada
// se guardó en la base ni en la sesión).
export function confirmarCerrarExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  estado.abierto = false;
  estado.confirmarCierre = false;
  estado.modoEdicion = false;
  estado.ediciones = { documentos: {}, operaciones: {} };
  estado.salto = null;
  return true;
}

export function cambiarHojaExcelModal(estado, hoja) {
  if (!estado || !estado.abierto) return false;
  if (!HOJAS_EXCEL_MODAL.includes(hoja)) return false;
  if (estado.hoja === hoja) return false;
  estado.hoja = hoja;
  return true;
}

export function cambiarModoEdicionExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  estado.modoEdicion = !estado.modoEdicion;
  return true;
}

// ---------- Ediciones (borrador en memoria) ----------

// Valida un importe editado: vacío significa "sin valor" (válido,
// la celda queda en "—"); si hay texto debe ser un número mayor o
// igual a cero. Un importe no válido se guarda tal cual (para que
// el campo no pierda lo escrito) pero marca la celda y bloquea la
// descarga.
export function validarImporteExcelModal(valor) {
  const texto = typeof valor === "string" ? valor.trim() : valor;
  if (texto === "" || texto === null || texto === undefined) return { valido: true, numero: null };
  const numero = Number(texto);
  if (!Number.isFinite(numero) || numero < 0) return { valido: false, numero: null };
  return { valido: true, numero };
}

export function editarCeldaExcelModal(estado, { hoja, id, campo, valor }) {
  if (!estado || !estado.abierto) return { ok: false, error: "La ventana no está abierta." };
  const tipo = CAMPOS_EDITABLES[hoja]?.[campo];
  if (!tipo) return { ok: false, error: "Esa celda no es editable." };
  const bolsa = hoja === "detalle" ? estado.ediciones.documentos : estado.ediciones.operaciones;
  bolsa[id] ||= {};
  bolsa[id][campo] = typeof valor === "string" ? valor : (valor ?? "");
  return { ok: true };
}

// Valor efectivo de un campo editable: el borrador si hay edición,
// el valor cargado si no.
export function valorEfectivoExcelModal(estado, hoja, id, campo, valorCargado) {
  const bolsa = hoja === "detalle" ? estado?.ediciones?.documentos : estado?.ediciones?.operaciones;
  const edicion = bolsa?.[id]?.[campo];
  if (edicion === undefined) return valorCargado;
  if (CAMPOS_EDITABLES[hoja]?.[campo] === "importe") {
    return validarImporteExcelModal(edicion).numero;
  }
  const texto = String(edicion).trim();
  return texto === "" ? null : texto;
}

export function hayEdicionesExcelModal(estado) {
  if (!estado) return false;
  return (
    Object.keys(estado.ediciones?.documentos ?? {}).length > 0 ||
    Object.keys(estado.ediciones?.operaciones ?? {}).length > 0
  );
}

// Celdas con un importe no válido (marcan la celda y bloquean la
// descarga).
export function celdasInvalidasExcelModal(estado) {
  if (!estado) return 0;
  let invalidas = 0;
  for (const [id, campos] of Object.entries(estado.ediciones?.documentos ?? {})) {
    for (const [campo, valor] of Object.entries(campos)) {
      if (CAMPOS_EDITABLES.detalle[campo] === "importe" && !validarImporteExcelModal(valor).valido) invalidas += 1;
    }
  }
  for (const [id, campos] of Object.entries(estado.ediciones?.operaciones ?? {})) {
    for (const [campo, valor] of Object.entries(campos)) {
      if (CAMPOS_EDITABLES.registro[campo] === "importe" && !validarImporteExcelModal(valor).valido) invalidas += 1;
    }
  }
  return invalidas;
}

// Restablecer descarta todas las ediciones y devuelve la tabla a
// los valores cargados. Devuelve false si no había nada que
// restablecer.
export function restablecerEdicionesExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  if (!hayEdicionesExcelModal(estado)) return false;
  estado.ediciones = { documentos: {}, operaciones: {} };
  estado.confirmarCierre = false;
  return true;
}

// ---------- "Qué exportar" ----------

// Selección efectiva: lo que el usuario marcó, más los bloqueos
// que impone el Resumen. La selección guardada es la intención del
// usuario; los bloqueos se derivan, así que al desmarcar el
// Resumen las casillas vuelven a como estaban.
export function seleccionEfectivaExcelModal(estado) {
  const seleccion = estado?.seleccion ?? crearEstadoExcelModal().seleccion;
  const hojas = { ...seleccion.hojas };
  const temas = {
    detalle: { ...seleccion.temas.detalle },
    registro: { ...seleccion.temas.registro },
  };
  if (seleccion.hojas.resumen) {
    // Regla 1 (definición): el Resumen exige sus fuentes. Sus
    // fórmulas cuentan y suman sobre Detalle y Registro, así que
    // las dos hojas quedan marcadas.
    hojas.detalle = true;
    hojas.registro = true;
    // Regla 1, también para los temas: el Resumen cuenta
    // Documentos sobre la columna Factura (B6) y los estados
    // sobre la columna Estado (B8/B9), ambas en el tema
    // "Documento relacionado" de Detalle; y los importes sobre
    // el tema "Pago" de Registro (B5/B7 y la distribución). La
    // definición solo nombra los bloqueos de Saldos y Pago; el
    // de Factura es la misma regla aplicada a las fórmulas que
    // la definición no listó (corrección funcional: sin él,
    // desmarcar el tema Factura con el Resumen marcado dejaría
    // fórmulas #REF! en el libro).
    temas.detalle.factura = true;
    // Regla 2 (definición): los Saldos de Detalle viajan juntos
    // (el insoluto es fórmula sobre sus dos operandos).
    temas.detalle.saldos = true;
    temas.registro.pago = true;
  }
  return { hojas, temas };
}

// ¿Por qué está bloqueada una casilla? "" cuando no lo está.
export function motivoBloqueoHojaExcelModal(estado, hoja) {
  if (hoja !== "detalle" && hoja !== "registro") return "";
  if (estado?.seleccion?.hojas?.resumen) {
    return "El Resumen la necesita: sus fórmulas cuentan y suman sobre esta hoja.";
  }
  return "";
}

export function motivoBloqueoTemaExcelModal(estado, hoja, tema) {
  if (!estado?.seleccion?.hojas?.resumen) return "";
  if (hoja === "detalle" && (tema === "factura" || tema === "saldos")) {
    return "El Resumen la necesita: sus fórmulas cuentan sobre esta columna.";
  }
  if (hoja === "registro" && tema === "pago") {
    return "El Resumen la necesita: sus fórmulas suman sobre esta columna.";
  }
  return "";
}

export function puedeCambiarHojaExcelModal(estado, hoja) {
  if (!estado || !estado.abierto) return { permitido: false, motivo: "La ventana no está abierta." };
  if (!["resumen", "detalle", "registro"].includes(hoja)) return { permitido: false, motivo: "Hoja desconocida." };
  const motivo = motivoBloqueoHojaExcelModal(estado, hoja);
  if (motivo) return { permitido: false, motivo };
  return { permitido: true, motivo: "" };
}

export function puedeCambiarTemaExcelModal(estado, hoja, tema) {
  if (!estado || !estado.abierto) return { permitido: false, motivo: "La ventana no está abierta." };
  if (!TEMAS_POR_HOJA[hoja]?.some((item) => item.clave === tema)) {
    return { permitido: false, motivo: "Tema desconocido." };
  }
  const motivo = motivoBloqueoTemaExcelModal(estado, hoja, tema);
  if (motivo) return { permitido: false, motivo };
  return { permitido: true, motivo: "" };
}

export function cambiarSeleccionHojaExcelModal(estado, hoja) {
  const permiso = puedeCambiarHojaExcelModal(estado, hoja);
  if (!permiso.permitido) return { ok: false, error: permiso.motivo };
  estado.seleccion.hojas[hoja] = !estado.seleccion.hojas[hoja];
  return { ok: true };
}

export function cambiarSeleccionTemaExcelModal(estado, hoja, tema) {
  const permiso = puedeCambiarTemaExcelModal(estado, hoja, tema);
  if (!permiso.permitido) return { ok: false, error: permiso.motivo };
  estado.seleccion.temas[hoja][tema] = !estado.seleccion.temas[hoja][tema];
  return { ok: true };
}

export function marcarTodoExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  estado.seleccion.hojas = { resumen: true, detalle: true, registro: true };
  estado.seleccion.temas = {
    detalle: { factura: true, complemento: true, saldos: true, correlacion: true },
    registro: { complemento: true, pago: true, operacion: true, bancos: true, correlacion: true },
  };
  return true;
}

// "Nada" desmarca todo lo que se puede desmarcar: el Resumen se
// desmarca primero (así se liberan sus bloqueos) y luego las hojas
// y los temas.
export function desmarcarTodoExcelModal(estado) {
  if (!estado || !estado.abierto) return false;
  estado.seleccion.hojas = { resumen: false, detalle: false, registro: false };
  estado.seleccion.temas = {
    detalle: { factura: false, complemento: false, saldos: false, correlacion: false },
    registro: { complemento: false, pago: false, operacion: false, bancos: false, correlacion: false },
  };
  return true;
}

// Regla 3 (definición): sin nada marcado no se puede descargar.
export function estadoDescargaExcelModal(estado) {
  if (!estado || !estado.abierto) return { habilitado: false, motivo: "La ventana no está abierta." };
  const invalidas = celdasInvalidasExcelModal(estado);
  if (invalidas > 0) {
    return {
      habilitado: false,
      motivo: `Hay ${invalidas} celda${invalidas === 1 ? "" : "s"} con un importe no válido: corrígela${invalidas === 1 ? "" : "s"} o restablece los valores para descargar.`,
    };
  }
  const seleccion = seleccionEfectivaExcelModal(estado);
  const hojasMarcadas = Object.values(seleccion.hojas).filter(Boolean).length;
  if (hojasMarcadas === 0) {
    return { habilitado: false, motivo: "Elige al menos una hoja para descargar." };
  }
  return { habilitado: true, motivo: "" };
}

// ---------- Correlación (saltos dentro de la ventana) ----------

// Salto desde Detalle a Registro: la ventana cambia a Registro
// mostrando solo la operación que cubre ese documento.
export function saltoRegistroExcelModal(estado, operacionId) {
  if (!estado || !estado.abierto) return false;
  estado.hoja = "registro";
  estado.salto = { operacionId };
  return true;
}

// Salto desde Registro a Detalle: la ventana cambia a Detalle
// filtrada a los documentos de esa operación.
export function saltoDetalleExcelModal(estado, operacionId) {
  if (!estado || !estado.abierto) return false;
  estado.hoja = "detalle";
  estado.salto = { operacionId };
  return true;
}

export function quitarSaltoExcelModal(estado) {
  if (!estado || !estado.abierto || !estado.salto) return false;
  estado.salto = null;
  return true;
}

// ---------- Filas de la ventana ----------

// El texto de la factura, igual que en la vista Detalle y en el
// libro (Serie-Folio, o el IdDocumento cuando no hay serie/folio).
function textoFactura(documento) {
  const serie = documento?.serie ?? "";
  const folio = documento?.folio ?? "";
  if (serie || folio) return `${serie}-${folio}`;
  return documento?.idDocumento ?? "—";
}

function textoFormaPago(formaPago) {
  const clave = typeof formaPago === "string" ? formaPago : String(formaPago ?? "");
  if (!clave) return "—";
  return `${clave} — ${nombreFormaPago(clave)}`;
}

// Filas de Detalle de la ventana: el modelo conservado (sin
// duplicados), en el mismo orden que el libro (por complemento y
// parcialidad), con las columnas de contexto y de correlación que
// la vista Detalle no tiene. Devuelve { filas, excluidos }.
export function filasDetalleExcelModal(modelo, estado = null) {
  const { modelo: conservado, excluidos } = excluirDuplicados(modelo);
  const complementos = new Map(conservado.complementos.map((c) => [c?.id, c]));
  const operaciones = new Map(conservado.operaciones.map((o) => [o?.id, o]));
  const filasRegistro = filasRegistroExcelModal(modelo, estado);
  const filaRegistroPorOperacion = new Map(
    filasRegistro.filas.map((fila, indice) => [fila.id, 4 + indice]),
  );
  const documentos = [...conservado.documentos].sort((a, b) => {
    if (a?.operacionId !== b?.operacionId) return (a?.operacionId ?? 0) - (b?.operacionId ?? 0);
    return (a?.numParcialidad ?? 0) - (b?.numParcialidad ?? 0);
  });
  const filas = documentos.map((documento) => {
    const operacion = operaciones.get(documento?.operacionId);
    const complemento = complementos.get(operacion?.complementoId ?? documento?.complementoId);
    return {
      id: documento?.id,
      operacionId: documento?.operacionId,
      complementoId: operacion?.complementoId ?? documento?.complementoId,
      factura: textoFactura(documento),
      moneda: documento?.monedaDR ?? null,
      parcialidad: documento?.numParcialidad ?? null,
      estado: documento?.estado ?? null,
      complemento: complemento?.uuid ?? null,
      fechaComplemento: complemento?.fecha ?? null,
      rfcEmisor: complemento?.rfcEmisor ?? null,
      rfcReceptor: complemento?.rfcReceptor ?? null,
      saldoAnterior: valorEfectivoExcelModal(estado, "detalle", documento?.id, "impSaldoAnt", documento?.impSaldoAnt ?? null),
      importePagado: valorEfectivoExcelModal(estado, "detalle", documento?.id, "impPagado", documento?.impPagado ?? null),
      saldoInsolutoXml: documento?.impSaldoInsoluto ?? null,
      pagoQueLoCubre: operacion
        ? { fechaPago: operacion.fechaPago ?? null, formaPago: operacion.formaPago ?? null }
        : null,
      numOperacion: operacion?.numOperacion ?? null,
      filaRegistro: filaRegistroPorOperacion.get(documento?.operacionId) ?? null,
    };
  });
  return { filas, excluidos };
}

// Filas de Registro de la ventana: el modelo conservado, en el
// mismo orden que el libro (por fecha de pago descendente), con la
// columna de contexto (complemento) y la correlación (documentos
// que paga). Las cuentas van enmascaradas en la ventana; completas
// solo en el Excel.
export function filasRegistroExcelModal(modelo, estado = null) {
  const { modelo: conservado, excluidos } = excluirDuplicados(modelo);
  const complementos = new Map(conservado.complementos.map((c) => [c?.id, c]));
  const documentosPorOperacion = new Map();
  for (const documento of conservado.documentos) {
    const lista = documentosPorOperacion.get(documento?.operacionId) ?? [];
    lista.push(documento);
    documentosPorOperacion.set(documento?.operacionId, lista);
  }
  const operaciones = [...conservado.operaciones].sort((a, b) => {
    const fechaA = a?.fechaPago ?? "";
    const fechaB = b?.fechaPago ?? "";
    if (fechaA === fechaB) return 0;
    return fechaA < fechaB ? 1 : -1;
  });
  const filas = operaciones.map((operacion) => {
    const complemento = complementos.get(operacion?.complementoId);
    const documentos = [...(documentosPorOperacion.get(operacion?.id) ?? [])].sort(
      (a, b) => (a?.numParcialidad ?? 0) - (b?.numParcialidad ?? 0),
    );
    return {
      id: operacion?.id,
      complementoId: operacion?.complementoId,
      complemento: complemento?.uuid ?? null,
      fechaPago: operacion?.fechaPago ?? null,
      formaPago: operacion?.formaPago ?? null,
      moneda: operacion?.moneda ?? null,
      monto: valorEfectivoExcelModal(estado, "registro", operacion?.id, "monto", operacion?.monto ?? null),
      numOperacion: operacion?.numOperacion ?? null,
      banco: valorEfectivoExcelModal(estado, "registro", operacion?.id, "nomBancoOrdExt", operacion?.nomBancoOrdExt ?? null),
      ctaOrdenante: operacion?.ctaOrdenante ?? null,
      ctaBeneficiario: operacion?.ctaBeneficiario ?? null,
      documentos: documentos.map((documento) => ({ id: documento?.id, factura: textoFactura(documento) })),
      numDocumentos: documentos.length,
    };
  });
  return { filas, excluidos };
}

// El insoluto que muestra la ventana para una fila de Detalle:
// el del XML mientras no se edite un importe de esa fila; al
// editar el saldo anterior o el importe pagado, recalcula con la
// fórmula del catálogo (resta) sobre los valores efectivos. "—"
// cuando falta un operando (mismo precedente del Paso 7).
export function insolutoMostradoExcelModal(fila, estado = null) {
  if (!fila) return "—";
  const ediciones = estado?.ediciones?.documentos?.[fila.id];
  if (!ediciones || (ediciones.impSaldoAnt === undefined && ediciones.impPagado === undefined)) {
    return fila.saldoInsolutoXml ?? "—";
  }
  const saldoAnt = fila.saldoAnterior;
  const pagado = fila.importePagado;
  if (!Number.isFinite(saldoAnt) || !Number.isFinite(pagado)) return "—";
  return redondearADosDecimales(saldoAnt - pagado);
}

// Nombre del archivo descargado: Pagos-{RFC}-{sesion}.xlsx, con
// los caracteres especiales quitados y las series de espacios
// convertidas en guiones.
export function nombreArchivoExcelModal(rfc, sesion) {
  const limpiar = (texto) =>
    String(texto ?? "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^A-Za-z0-9_-]/g, "");
  return `Pagos-${limpiar(rfc) || "sin-rfc"}-${limpiar(sesion) || "sin-sesion"}.xlsx`;
}

// ---------- Descarga ----------

// Aplica el borrador a una copia del modelo (clonado profundo
// por JSON: el modelo solo lleva datos). El modelo original queda
// intacto: las ediciones solo existen en el libro descargado.
function aplicarEdicionesModelo(modelo, ediciones) {
  const copia = JSON.parse(JSON.stringify(modelo));
  for (const [id, campos] of Object.entries(ediciones?.documentos ?? {})) {
    const documento = copia.documentos.find((item) => String(item?.id) === String(id));
    if (!documento) continue;
    for (const [campo, valor] of Object.entries(campos)) {
      if (campo === "impSaldoAnt" || campo === "impPagado") {
        documento[campo] = validarImporteExcelModal(valor).numero;
      }
    }
  }
  for (const [id, campos] of Object.entries(ediciones?.operaciones ?? {})) {
    const operacion = copia.operaciones.find((item) => String(item?.id) === String(id));
    if (!operacion) continue;
    for (const [campo, valor] of Object.entries(campos)) {
      if (campo === "monto") operacion.monto = validarImporteExcelModal(valor).numero;
      if (campo === "nomBancoOrdExt") {
        const texto = String(valor ?? "").trim();
        operacion.nomBancoOrdExt = texto === "" ? null : texto;
      }
    }
  }
  return copia;
}

// Diseño por temas de una hoja: las columnas que sobreviven según
// la selección, en el orden de los temas, con su posición nueva.
// Devuelve { columnas, merges, ancho } donde columnas es la lista
// de { tema, clave, etiqueta, ancho, indiceNuevo }.
function disenoTematico(hoja, seleccion) {
  const columnas = [];
  const merges = [];
  for (const tema of TEMAS_POR_HOJA[hoja]) {
    if (!seleccion.temas[hoja][tema.clave]) continue;
    const inicio = columnas.length;
    for (const columna of tema.columnas) {
      columnas.push({ tema: tema.clave, etiquetaTema: tema.etiqueta, ...columna, indiceNuevo: columnas.length });
    }
    if (columnas.length - inicio > 1) {
      merges.push({ s: { r: 1, c: inicio }, e: { r: 1, c: columnas.length - 1 } });
    }
  }
  return { columnas, merges };
}

// Reescribe las referencias de una fórmula del catálogo sobre el
// diseño por temas: cada referencia `(Hoja!)?COLFILA` con prefijo
// de hoja pasa por el mapa de esa hoja (columna vieja → columna
// nueva, fila +desplazamiento). Las referencias sin prefijo son
// de la propia hoja y se dejan tal cual; las cadenas entre
// comillas no se tocan. Una columna que no sobrevive en el diseño
// es un error (las reglas de "Qué exportar" lo impiden para las
// fórmulas del Resumen): se lanza, nunca se escribe #REF!.
export function reescribirFormulaExcelModal(formula, mapas) {
  const partes = String(formula ?? "").split('"');
  for (let i = 0; i < partes.length; i += 2) {
    partes[i] = partes[i].replace(
      // Una referencia cruzada, con o sin rango: el extremo final
      // del rango hereda la hoja del extremo inicial
      // (Detalle!A3:A12), así que se reescriben los dos juntos.
      /([A-Za-z_][A-Za-z0-9_]*)!(\$?)([A-Z]+)(\$?)(\d+)(?::(\$?)([A-Z]+)(\$?)(\d+))?/g,
      (coincidencia, hoja, dolarColumna, columna, dolarFila, fila, dolarColumnaFin, columnaFin, dolarFilaFin, filaFin) => {
        const mapa = mapas[hoja];
        if (!mapa) return coincidencia;
        const nuevaColumna = mapa.columnas[columna];
        if (!nuevaColumna) {
          throw new TypeError(
            `La fórmula hace referencia a ${hoja}!${columna}${fila}, una columna que no se exporta.`,
          );
        }
        let reescrita = `${hoja}!${dolarColumna}${nuevaColumna}${dolarFila}${Number(fila) + (mapa.desplazamientoFilas ?? 0)}`;
        if (columnaFin !== undefined) {
          const nuevaColumnaFin = mapa.columnas[columnaFin];
          if (!nuevaColumnaFin) {
            throw new TypeError(
              `La fórmula hace referencia a ${hoja}!${columnaFin}${filaFin}, una columna que no se exporta.`,
            );
          }
          reescrita += `:${dolarColumnaFin}${nuevaColumnaFin}${dolarFilaFin}${Number(filaFin) + (mapa.desplazamientoFilas ?? 0)}`;
        }
        return reescrita;
      },
    );
  }
  return partes.join('"');
}

// Mapa de referencias de una hoja del libro (columnas del libro →
// columnas por temas) para reescribir las fórmulas del Resumen.
function mapaReferenciasHoja(hojaLibro, columnasLibro, diseno) {
  const columnas = {};
  for (const indiceLibro of columnasLibro) {
    const clave = diseno.claveDeColumnaLibro?.[indiceLibro];
    if (!clave) continue;
    const tematica = diseno.columnas.find((columna) => columna.clave === clave);
    if (tematica) columnas[letraColumna(indiceLibro)] = letraColumna(tematica.indiceNuevo);
  }
  return { hoja: hojaLibro, columnas, desplazamientoFilas: 1 };
}

// Transforma la hoja Detalle del libro a columnas por temas:
// fila 1 título, fila 2 temas (combinados), fila 3 encabezado,
// datos desde la fila 4. El insoluto se emite de nuevo con la
// fórmula del catálogo sobre las celdas nuevas (misma regla que
// el libro: fórmula solo cuando los dos operandos son números;
// "—" en caso contrario).
function transformarHojaDetalle(hojaLibro, filas, diseno, { exportarRegistro }) {
  const filasExcel = [hojaLibro.rows[0]];
  const filaTemas = diseno.columnas.map((columna, indice) => {
    const esPrimera = indice === 0 || diseno.columnas[indice - 1].tema !== columna.tema;
    return esPrimera ? columna.etiquetaTema : "";
  });
  filasExcel.push(filaTemas);
  filasExcel.push(diseno.columnas.map((columna) => columna.etiqueta));
  const indiceSaldoAnterior = diseno.columnas.findIndex((columna) => columna.clave === "saldoAnterior");
  const indiceImportePagado = diseno.columnas.findIndex((columna) => columna.clave === "importePagado");
  const indiceInsoluto = diseno.columnas.findIndex((columna) => columna.clave === "saldoInsoluto");
  filas.forEach((fila, indiceFila) => {
    const numeroFila = 4 + indiceFila;
    const valores = {
      factura: fila.factura ?? "—",
      moneda: fila.moneda ?? "—",
      parcialidad: fila.parcialidad ?? "—",
      estado: fila.estado ?? "—",
      complemento: fila.complemento ?? "—",
      fechaComplemento: fila.fechaComplemento ?? "—",
      rfcEmisor: fila.rfcEmisor ?? "—",
      rfcReceptor: fila.rfcReceptor ?? "—",
      saldoAnterior: fila.saldoAnterior ?? "—",
      importePagado: fila.importePagado ?? "—",
      saldoInsoluto: "—",
      pagoQueLoCubre: fila.pagoQueLoCubre
        ? `${fila.pagoQueLoCubre.fechaPago ?? "—"} · ${textoFormaPago(fila.pagoQueLoCubre.formaPago)}`
        : "—",
      numOperacion: fila.numOperacion ?? "—",
      filaRegistro: exportarRegistro ? (fila.filaRegistro ?? "—") : "—",
    };
    if (indiceInsoluto >= 0) {
      if (Number.isFinite(fila.saldoAnterior) && Number.isFinite(fila.importePagado)) {
        valores.saldoInsoluto = {
          f: resta(
            `${letraColumna(indiceSaldoAnterior)}${numeroFila}`,
            `${letraColumna(indiceImportePagado)}${numeroFila}`,
          ).replace(/^=/, ""),
        };
      } else {
        valores.saldoInsoluto = "—";
      }
    }
    const filaExcel = diseno.columnas.map((columna) => valores[columna.clave] ?? "—");
    // Correlación: "Fila en Registro" es un hipervínculo a esa
    // fila del Registro descargado (o "—" si Registro no se
    // exporta). Excel solo admite un hipervínculo por celda: el
    // de "Documentos que paga" apunta al primer documento.
    const indiceFilaRegistro = diseno.columnas.findIndex((columna) => columna.clave === "filaRegistro");
    if (indiceFilaRegistro >= 0 && exportarRegistro && Number.isFinite(fila.filaRegistro)) {
      filaExcel[indiceFilaRegistro] = {
        v: fila.filaRegistro,
        l: { Target: `#'${HOJA_REGISTRO}'!A${fila.filaRegistro}` },
      };
    }
    filasExcel.push(filaExcel);
  });
  const moneyCols = (hojaLibro.moneyCols ?? [])
    .map((indiceLibro) => {
      const clave = CLAVE_DETALLE_POR_INDICE_LIBRO[indiceLibro];
      const tematica = diseno.columnas.find((columna) => columna.clave === clave);
      return tematica ? tematica.indiceNuevo : null;
    })
    .filter((indice) => indice !== null);
  return {
    name: HOJA_DETALLE,
    rows: filasExcel,
    cols: diseno.columnas.map((columna) => columna.ancho),
    headerRow: 3,
    titleRow: 1,
    moneyFormat: hojaLibro.moneyFormat,
    moneyCols,
    merges: diseno.merges,
  };
}

// Columna del libro Detalle (por índice) → clave de columna de la
// ventana. El libro lleva 7 columnas; la ventana añade contexto
// (moneda, complemento, fecha, RFC) y correlación.
const CLAVE_DETALLE_POR_INDICE_LIBRO = Object.freeze({
  [COLUMNAS_DETALLE.FACTURA]: "factura",
  [COLUMNAS_DETALLE.COMPLEMENTO]: "complemento",
  [COLUMNAS_DETALLE.PARCIALIDAD]: "parcialidad",
  [COLUMNAS_DETALLE.SALDO_ANTERIOR]: "saldoAnterior",
  [COLUMNAS_DETALLE.IMPORTE_PAGADO]: "importePagado",
  [COLUMNAS_DETALLE.SALDO_INSOLUTO]: "saldoInsoluto",
  [COLUMNAS_DETALLE.ESTADO]: "estado",
});

const CLAVE_REGISTRO_POR_INDICE_LIBRO = Object.freeze({
  [COLUMNAS_REGISTRO.FECHA_PAGO]: "fechaPago",
  [COLUMNAS_REGISTRO.FORMA_PAGO]: "formaPago",
  [COLUMNAS_REGISTRO.MONEDA]: "moneda",
  [COLUMNAS_REGISTRO.MONTO]: "monto",
  [COLUMNAS_REGISTRO.NUM_OPERACION]: "numOperacion",
  [COLUMNAS_REGISTRO.BANCO]: "banco",
  [COLUMNAS_REGISTRO.CTA_ORDENANTE]: "ctaOrdenante",
  [COLUMNAS_REGISTRO.CTA_BENEFICIARIO]: "ctaBeneficiario",
});

// Transforma la hoja Registro del libro a columnas por temas (misma
// estructura de filas que Detalle). Las cuentas van completas, como
// en el libro de los Pasos 6–9 (en la ventana se enmascaran).
function transformarHojaRegistro(hojaLibro, filas, filasDetalle, diseno, { exportarDetalle }) {
  const filasExcel = [hojaLibro.rows[0]];
  const filaTemas = diseno.columnas.map((columna, indice) => {
    const esPrimera = indice === 0 || diseno.columnas[indice - 1].tema !== columna.tema;
    return esPrimera ? columna.etiquetaTema : "";
  });
  filasExcel.push(filaTemas);
  filasExcel.push(diseno.columnas.map((columna) => columna.etiqueta));
  const filaDetallePorDocumento = new Map(
    filasDetalle.map((fila, indice) => [fila.id, 4 + indice]),
  );
  filas.forEach((fila) => {
    const documentosTexto = fila.documentos.length
      ? fila.documentos.map((documento) => documento.factura).join(", ")
      : "—";
    const valores = {
      complemento: fila.complemento ?? "—",
      fechaPago: fila.fechaPago ?? "—",
      formaPago: fila.formaPago ?? "—",
      moneda: fila.moneda ?? "—",
      monto: fila.monto ?? "—",
      numOperacion: fila.numOperacion ?? "—",
      banco: fila.banco ?? "—",
      ctaOrdenante: fila.ctaOrdenante ?? "—",
      ctaBeneficiario: fila.ctaBeneficiario ?? "—",
      documentosQuePaga: documentosTexto,
      numDocumentos: fila.numDocumentos,
    };
    const filaExcel = diseno.columnas.map((columna) => valores[columna.clave] ?? "—");
    const indiceDocumentos = diseno.columnas.findIndex((columna) => columna.clave === "documentosQuePaga");
    if (indiceDocumentos >= 0 && exportarDetalle && fila.documentos.length) {
      const primeraFila = filaDetallePorDocumento.get(fila.documentos[0].id);
      if (Number.isFinite(primeraFila)) {
        filaExcel[indiceDocumentos] = {
          v: documentosTexto,
          l: { Target: `#'${HOJA_DETALLE}'!A${primeraFila}` },
        };
      }
    }
    filasExcel.push(filaExcel);
  });
  const moneyCols = (hojaLibro.moneyCols ?? [])
    .map((indiceLibro) => {
      const clave = CLAVE_REGISTRO_POR_INDICE_LIBRO[indiceLibro];
      const tematica = diseno.columnas.find((columna) => columna.clave === clave);
      return tematica ? tematica.indiceNuevo : null;
    })
    .filter((indice) => indice !== null);
  return {
    name: HOJA_REGISTRO,
    rows: filasExcel,
    cols: diseno.columnas.map((columna) => columna.ancho),
    headerRow: 3,
    titleRow: 1,
    moneyFormat: hojaLibro.moneyFormat,
    moneyCols,
    merges: diseno.merges,
  };
}

// Reescribe las fórmulas del Resumen sobre el diseño por temas de
// Detalle y Registro. El Resumen no cambia de forma: solo sus
// referencias cruzadas se mueven a las columnas y filas nuevas.
function transformarHojaResumen(hojaLibro, mapas) {
  const filas = hojaLibro.rows.map((fila) =>
    fila.map((celda) => {
      if (celda && typeof celda === "object" && typeof celda.f === "string") {
        return { ...celda, f: reescribirFormulaExcelModal(celda.f, mapas).replace(/^=/, "") };
      }
      return celda;
    }),
  );
  return { ...hojaLibro, rows: filas };
}

// Construye la especificación de la descarga: el libro de los
// Pasos 6–9 sobre el modelo con el borrador aplicado, filtrado
// por "Qué exportar" y con las columnas agrupadas por tema. El
// Catálogo de escenarios no se ofrece en esta fase y no se
// incluye nunca. Devuelve la especificación lista para
// buildTablasHibridoWorkbookDownload.
export function construirEspecificacionDescargaExcelModal({ modelo, config, estado, rfc, sesion }) {
  // Un importe no válido bloquea la descarga (la ventana lo marca
  // y deshabilita el botón): el constructor no convierte el error
  // en silencio en una celda "—".
  if (celdasInvalidasExcelModal(estado) > 0) {
    throw new TypeError("Hay celdas con un importe no válido: corrígelas o restablece los valores para descargar.");
  }
  const seleccion = seleccionEfectivaExcelModal(estado);
  const modeloEditado = aplicarEdicionesModelo(modelo, estado?.ediciones ?? { documentos: {}, operaciones: {} });
  const spec = buildPagosWorkbookSpec(modeloEditado, config, {
    fileName: nombreArchivoExcelModal(rfc, sesion),
  });
  const hojaPorNombre = new Map(spec.sheets.map((hoja) => [hoja.name, hoja]));
  const { filas: filasDetalle } = filasDetalleExcelModal(modeloEditado, null);
  const { filas: filasRegistro } = filasRegistroExcelModal(modeloEditado, null);
  const disenoDetalle = disenoTematico("detalle", seleccion);
  disenoDetalle.claveDeColumnaLibro = CLAVE_DETALLE_POR_INDICE_LIBRO;
  const disenoRegistro = disenoTematico("registro", seleccion);
  disenoRegistro.claveDeColumnaLibro = CLAVE_REGISTRO_POR_INDICE_LIBRO;
  const mapas = {
    [HOJA_DETALLE]: mapaReferenciasHoja(HOJA_DETALLE, Object.keys(CLAVE_DETALLE_POR_INDICE_LIBRO).map(Number), disenoDetalle),
    [HOJA_REGISTRO]: mapaReferenciasHoja(HOJA_REGISTRO, Object.keys(CLAVE_REGISTRO_POR_INDICE_LIBRO).map(Number), disenoRegistro),
  };
  const sheets = [];
  if (seleccion.hojas.resumen) {
    sheets.push(transformarHojaResumen(hojaPorNombre.get(HOJA_RESUMEN), mapas));
  }
  if (seleccion.hojas.detalle) {
    sheets.push(
      transformarHojaDetalle(hojaPorNombre.get(HOJA_DETALLE), filasDetalle, disenoDetalle, {
        exportarRegistro: seleccion.hojas.registro,
      }),
    );
  }
  if (seleccion.hojas.registro) {
    sheets.push(
      transformarHojaRegistro(hojaPorNombre.get(HOJA_REGISTRO), filasRegistro, filasDetalle, disenoRegistro, {
        exportarDetalle: seleccion.hojas.detalle,
      }),
    );
  }
  return { ...spec, sheets };
}

// ---------- Render ----------

// La ventana es un diálogo flotante. Las vistas de Pagos no
// tienen CSS propio (sus clases van sin estilo y los detalles de
// presentación van en línea, como la barra del gráfico del Paso
// 5), así que el comportamiento flotante (capa + panel) va en
// estilos en línea y el resto en clases semánticas.
const ESTILO_CAPA_MODAL =
  "position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-start;justify-content:center;padding:24px;z-index:1000;overflow:auto;";
const ESTILO_PANEL_MODAL =
  "background:#fff;color:#123b43;border-radius:12px;max-width:1100px;width:100%;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.35);";
const ESTILO_TABLA_MODAL = "display:block;overflow-x:auto;max-height:55vh;overflow-y:auto;";

function valorCeldaImporte(estado, hoja, id, campo, valorCargado) {
  const bolsa = hoja === "detalle" ? estado?.ediciones?.documentos : estado?.ediciones?.operaciones;
  const edicion = bolsa?.[id]?.[campo];
  if (edicion === undefined) return { texto: valorCargado === null || valorCargado === undefined ? "" : String(valorCargado), invalido: false };
  return { texto: String(edicion), invalido: !validarImporteExcelModal(edicion).valido };
}

function celdaEditableImporte(estado, hoja, id, campo, valorCargado) {
  const { texto, invalido } = valorCeldaImporte(estado, hoja, id, campo, valorCargado);
  const clase = invalido ? ` class="is-error" aria-invalid="true"` : "";
  return `<input type="text" inputmode="decimal" value="${escapeHtml(texto)}" data-th-pagos-excel-editar="${hoja}:${id}:${campo}"${clase}>`;
}

function celdaEditableTexto(estado, hoja, id, campo, valorCargado) {
  const bolsa = hoja === "detalle" ? estado?.ediciones?.documentos : estado?.ediciones?.operaciones;
  const edicion = bolsa?.[id]?.[campo];
  const texto = edicion === undefined ? (valorCargado ?? "") : edicion;
  return `<input type="text" value="${escapeHtml(String(texto))}" data-th-pagos-excel-editar="${hoja}:${id}:${campo}">`;
}

function renderFilaDetalleModal(fila, estado) {
  const insoluto = insolutoMostradoExcelModal(fila, estado);
  const celdas = {
    factura: escapeHtml(fila.factura),
    moneda: escapeHtml(fila.moneda ?? "—"),
    parcialidad: escapeHtml(fila.parcialidad ?? "—"),
    estado: escapeHtml(fila.estado ?? "—"),
    complemento: escapeHtml(fila.complemento ?? "—"),
    fechaComplemento: escapeHtml(fila.fechaComplemento ?? "—"),
    rfcEmisor: escapeHtml(fila.rfcEmisor ?? "—"),
    rfcReceptor: escapeHtml(fila.rfcReceptor ?? "—"),
    saldoAnterior: estado.modoEdicion
      ? celdaEditableImporte(estado, "detalle", fila.id, "impSaldoAnt", fila.saldoAnterior)
      : escapeHtml(fmtCell(fila.saldoAnterior)),
    importePagado: estado.modoEdicion
      ? celdaEditableImporte(estado, "detalle", fila.id, "impPagado", fila.importePagado)
      : escapeHtml(fmtCell(fila.importePagado)),
    saldoInsoluto: escapeHtml(typeof insoluto === "number" ? money(insoluto) : insoluto),
    pagoQueLoCubre: fila.pagoQueLoCubre
      ? escapeHtml(`${fila.pagoQueLoCubre.fechaPago ?? "—"} · ${textoFormaPago(fila.pagoQueLoCubre.formaPago)}`)
      : "—",
    numOperacion: escapeHtml(fila.numOperacion ?? "—"),
    filaRegistro: Number.isFinite(fila.filaRegistro)
      ? `<button type="button" class="th-pagos-excel-salto" data-th-pagos-excel-salto-registro="${fila.operacionId}">Fila ${fila.filaRegistro}</button>`
      : "—",
  };
  return `<tr>${TEMAS_DETALLE.flatMap((tema) => tema.columnas).map((columna) => `<td>${celdas[columna.clave]}</td>`).join("")}</tr>`;
}

function renderFilaRegistroModal(fila, estado) {
  const documentos = fila.documentos.length
    ? fila.documentos
        .map(
          (documento) =>
            `<button type="button" class="th-pagos-excel-salto" data-th-pagos-excel-salto-detalle="${fila.id}">${escapeHtml(documento.factura)}</button>`,
        )
        .join(", ")
    : "—";
  const celdas = {
    complemento: escapeHtml(fila.complemento ?? "—"),
    fechaPago: escapeHtml(fila.fechaPago ?? "—"),
    formaPago: escapeHtml(textoFormaPago(fila.formaPago)),
    moneda: escapeHtml(fila.moneda ?? "—"),
    monto: estado.modoEdicion
      ? celdaEditableImporte(estado, "registro", fila.id, "monto", fila.monto)
      : escapeHtml(fmtCell(fila.monto)),
    numOperacion: escapeHtml(fila.numOperacion ?? "—"),
    banco: estado.modoEdicion
      ? celdaEditableTexto(estado, "registro", fila.id, "nomBancoOrdExt", fila.banco)
      : escapeHtml(fila.banco ?? "—"),
    ctaOrdenante: escapeHtml(enmascararCuenta(fila.ctaOrdenante)),
    ctaBeneficiario: escapeHtml(enmascararCuenta(fila.ctaBeneficiario)),
    documentosQuePaga: documentos,
    numDocumentos: escapeHtml(fila.numDocumentos),
  };
  return `<tr>${TEMAS_REGISTRO.flatMap((tema) => tema.columnas).map((columna) => `<td>${celdas[columna.clave]}</td>`).join("")}</tr>`;
}

function renderEncabezadoTemas(temas) {
  const filaTemas = temas
    .map((tema) => `<th colspan="${tema.columnas.length}" scope="colgroup">${escapeHtml(tema.etiqueta)}</th>`)
    .join("");
  const filaColumnas = temas
    .flatMap((tema) => tema.columnas)
    .map((columna) => `<th scope="col">${escapeHtml(columna.etiqueta)}</th>`)
    .join("");
  return `<thead><tr>${filaTemas}</tr><tr>${filaColumnas}</tr></thead>`;
}

function renderSeccionExportar(estado) {
  const seleccion = seleccionEfectivaExcelModal(estado);
  const hojas = [
    { clave: "resumen", etiqueta: "Resumen_Ejecutivo" },
    { clave: "detalle", etiqueta: "Detalle_DoctosRelacionados" },
    { clave: "registro", etiqueta: "Registro_Pagos_CFD" },
  ];
  const bloques = hojas.map((hoja) => {
    const motivoHoja = motivoBloqueoHojaExcelModal(estado, hoja.clave);
    const marcadoHoja = seleccion.hojas[hoja.clave];
    const deshabilitadoHoja = motivoHoja ? " disabled" : "";
    const temas = TEMAS_POR_HOJA[hoja.clave] ?? [];
    const casillasTemas = temas
      .map((tema) => {
        const motivoTema = motivoBloqueoTemaExcelModal(estado, hoja.clave, tema.clave);
        const marcadoTema = seleccion.temas[hoja.clave]?.[tema.clave];
        const deshabilitadoTema = motivoTema ? " disabled" : "";
        const motivo = motivoTema
          ? ` <small class="th-pagos-excel-exportar-motivo">${escapeHtml(motivoTema)}</small>`
          : "";
        return `<label><input type="checkbox" data-th-pagos-excel-exportar-tema="${hoja.clave}:${tema.clave}"${marcadoTema ? " checked" : ""}${deshabilitadoTema}> ${escapeHtml(tema.etiqueta)}</label>${motivo}`;
      })
      .join("");
    const motivoHojaHtml = motivoHoja
      ? ` <small class="th-pagos-excel-exportar-motivo">${escapeHtml(motivoHoja)}</small>`
      : "";
    return `<div class="th-pagos-excel-exportar-hoja"><label><input type="checkbox" data-th-pagos-excel-exportar-hoja="${hoja.clave}"${marcadoHoja ? " checked" : ""}${deshabilitadoHoja}> ${escapeHtml(hoja.etiqueta)}</label>${motivoHojaHtml}<div class="th-pagos-excel-exportar-temas">${casillasTemas}</div></div>`;
  });
  return `<section class="th-pagos-excel-exportar" aria-label="Qué exportar">
    <h4>Qué exportar</h4>
    <div class="th-pagos-excel-exportar-rapidos">
      <button type="button" data-th-pagos-excel-todo>Todo</button>
      <button type="button" data-th-pagos-excel-nada>Nada</button>
    </div>
    <p class="th-pagos-excel-exportar-nota">El Catálogo de escenarios no se ofrece en esta fase.</p>
    ${bloques.join("")}
  </section>`;
}

export function renderExcelModal(estado, { modelo, rfc, sesion } = {}) {
  if (!estado || !estado.abierto || !modelo) return "";
  const { filas: filasDetalle, excluidos } = filasDetalleExcelModal(modelo, estado);
  const { filas: filasRegistro } = filasRegistroExcelModal(modelo, estado);
  const filasActivas =
    estado.hoja === "detalle"
      ? estado.salto
        ? filasDetalle.filter((fila) => fila.operacionId === estado.salto.operacionId)
        : filasDetalle
      : estado.salto
        ? filasRegistro.filter((fila) => fila.id === estado.salto.operacionId)
        : filasRegistro;
  const descarga = estadoDescargaExcelModal(estado);
  const avisoDuplicados = excluidos.length
    ? `<p class="th-pagos-excel-aviso">${excluidos.length} complemento${excluidos.length === 1 ? "" : "s"} duplicado${excluidos.length === 1 ? "" : "s"} excluido${excluidos.length === 1 ? "" : "s"} (no ${excluidos.length === 1 ? "aparece" : "aparecen"} en la tabla ni en la descarga).</p>`
    : "";
  const saltoHtml = estado.salto
    ? `<p class="th-pagos-excel-salto-activo">Viendo solo la operación seleccionada. <button type="button" data-th-pagos-excel-quitar-salto>Quitar filtro</button></p>`
    : "";
  const tabla =
    estado.hoja === "detalle"
      ? `<table class="th-pagos-excel-tabla" data-th-pagos-excel-tabla="detalle">${renderEncabezadoTemas(TEMAS_DETALLE)}<tbody>${filasActivas.map((fila) => renderFilaDetalleModal(fila, estado)).join("")}</tbody></table>`
      : `<table class="th-pagos-excel-tabla" data-th-pagos-excel-tabla="registro">${renderEncabezadoTemas(TEMAS_REGISTRO)}<tbody>${filasActivas.map((fila) => renderFilaRegistroModal(fila, estado)).join("")}</tbody></table>`;
  const motivoDescarga = descarga.habilitado
    ? ""
    : ` <small class="th-pagos-excel-descarga-motivo">${escapeHtml(descarga.motivo)}</small>`;
  const confirmacionCierre = estado.confirmarCierre
    ? `<div class="th-pagos-excel-confirmar-cierre" role="alert"><p>Hay ediciones sin guardar: si cierras, se descartan.</p><button type="button" data-th-pagos-excel-cerrar-confirmar>Cerrar sin guardar</button> <button type="button" data-th-pagos-excel-cerrar-cancelar>Seguir editando</button></div>`
    : "";
  return `<div class="th-pagos-excel-modal" data-th-pagos-excel-modal role="dialog" aria-modal="true" aria-label="Tabla en Excel" style="${ESTILO_CAPA_MODAL}">
    <div class="th-pagos-excel-panel" style="${ESTILO_PANEL_MODAL}">
      <div class="th-pagos-excel-cabecera">
        <h3>Tabla en Excel</h3>
        <button type="button" data-th-pagos-excel-cerrar aria-label="Cerrar la ventana">×</button>
      </div>
      <div class="th-pagos-excel-selector" role="tablist" aria-label="Hoja">
        <button type="button" role="tab" data-th-pagos-excel-hoja="detalle" aria-selected="${estado.hoja === "detalle"}">Detalle</button>
        <button type="button" role="tab" data-th-pagos-excel-hoja="registro" aria-selected="${estado.hoja === "registro"}">Registro</button>
      </div>
      ${avisoDuplicados}
      <div class="th-pagos-excel-acciones">
        <button type="button" data-th-pagos-excel-modificar>${estado.modoEdicion ? "Terminar edición" : "Modificar"}</button>
        <button type="button" data-th-pagos-excel-restablecer${hayEdicionesExcelModal(estado) ? "" : " disabled"}>Restablecer</button>
        <button type="button" data-th-pagos-excel-descargar${descarga.habilitado ? "" : " disabled"} title="${escapeHtml(descarga.motivo)}">Descargar Excel</button>${motivoDescarga}
      </div>
      ${saltoHtml}
      <div class="th-pagos-excel-tabla-contenedor" style="${ESTILO_TABLA_MODAL}">${tabla}</div>
      ${renderSeccionExportar(estado)}
      ${confirmacionCierre}
    </div>
  </div>`;
}
