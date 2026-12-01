// G1 — Rejilla editable tipo Genspark dentro de Detalle (Creador de
// Pagos 2.0).
//
// Motor puro: sin DOM y sin estado global. Todo el estado mutable vive
// en el objeto que crea `crearEstadoRejilla` y que las funciones reciben
// explícito (mismo patrón que la ventana de Excel de excel-modal.js).
// La isla guarda ese estado en `tablasHibridoState.pagosRejilla` y el
// overlay en `tablasHibridoState.pagosEdicionesRejilla`; el motor no
// conoce ninguno de los dos.
//
// Qué hace el motor:
// - Selección (celda activa + rango) y navegación con direcciones A1.
// - Confirmación de edición con validación (solo las columnas que la
//   especificación marca editables; en Pagos 2.0, D y E: impSaldoAnt e
//   impPagado. Nunca UUID, folio, fechas, RFC ni claves SAT).
// - Deshacer/rehacer compartido (una sola pila para la edición manual
//   y para lo que haga Nora después: G3 aplica sus propuestas sobre
//   este mismo historial; pila de 60 con etiquetas).
// - Copiar/cortar/pegar en TSV y rellenar hacia abajo (Ctrl+D).
// - Entradas de registro de cambios (lo que pasó en la hoja, en orden;
//   la vista Registro las mostrará en G2).
// - El modelo efectivo: el overlay aplicado sobre el modelo cargado,
//   con el insoluto recalculado (`modeloEfectivoPagos`, que la G2
//   reutilizará para Resumen y Libro).
//
// G2 — Registro como rejilla con este mismo motor (sin duplicarlo):
// - Columnas A–H de Registro (`COLUMNAS_REJILLA_REGISTRO`): solo D
//   (monto, importe) y F (nomBancoOrdExt, texto libre) son editables
//   (contrato CAMPOS_EDITABLES.registro de excel-modal.js). La
//   columna lleva su `bolsa` ("documentos" | "operaciones") y su
//   `tipo` ("importe" | "texto"): el motor escribe en la bolsa que
//   toca y valida según el tipo, sin saber qué hoja es.
// - El estado lleva su `hoja` ("Detalle" | "Registro") y cada entrada
//   del registro de cambios la anota, con su celda y su valor anterior
//   → valor nuevo, para el bloque "Historial de cambios".
// - `modeloEfectivoPagos` aplica también las ediciones de operaciones
//   (monto y banco); sin ediciones en ninguna bolsa, el modelo
//   efectivo ES el cargado, como antes.
//
// G3 — Nora estructurada (pins de insoluto y marcas de fila):
// - El overlay gana dos conjuntos junto a las bolsas: el pin de
//   insoluto recalculado (`insolutosRecalculados`, ids de documento)
//   y las marcas de fila (`marcas: { documentos: [], operaciones: []
//   }`). Viajan en el mismo overlay, así que el historial (que
//   clona el overlay entero), el borrador persistente (que lo sanea)
//   y el deshacer compartido los cubren sin un segundo estado.
// - Un documento con pin toma en el modelo efectivo anterior −
//   pagado como insoluto (el valor de la fórmula, no uno inventado)
//   y re-deriva su estado; sin pin, el insoluto sigue siendo el del
//   XML y V2 sigue marcándolo. El pin solo lo pone el usuario al
//   aplicar una propuesta de Nora.
// - `aplicarLoteRejilla` aplica una propuesta entera (celdas, pins,
//   marcas) como UNA entrada de la pila compartida, con una sola
//   entrada en el registro de cambios.
//
// El overlay tiene la misma forma que el borrador de la ventana de
// Excel (`{ documentos: {}, operaciones: {} }`, valores crudos tal
// como los escribió el usuario, por id de documento u operación) para
// que el borrador persistente lo guarde con las mismas rutas.
//
// Desviación anotada frente al prototipo: el prototipo edita 9 de sus
// 10 columnas y guarda los valores en la propia hoja; aquí solo D y E
// son editables (contrato CAMPOS_EDITABLES) y las ediciones viven en
// el overlay, nunca en el modelo cargado. La columna F (insoluto) es
// derivada: no se edita, se recalcula.

import {
  celdasInvalidasExcelModal,
  validarImporteExcelModal,
  valorEfectivoExcelModal,
} from "./views/excel-modal.js";
import { redondearADosDecimales } from "./core/normalize.js";
import { derivarEstadoDocumento } from "./core/model.js";

// Tope del historial compartido, como el prototipo (60).
export const REJILLA_MAX_HISTORIAL = 60;
// Tope del registro de cambios en memoria: la vista Registro (G2) lo
// leerá; sin tope, una sesión larga de edición crecería sin límite.
export const REJILLA_MAX_REGISTRO = 200;

// Columnas reales A–G de Detalle, en su orden. `campo` es el campo del
// documento que alimenta la columna; solo D (impSaldoAnt) y E
// (impPagado) son editables, con el tipo "importe" del contrato
// CAMPOS_EDITABLES. F (insoluto) es derivada y G (estado) también.
// `bolsa` es la bolsa del overlay donde vive la edición ("documentos").
export const COLUMNAS_REJILLA_PAGOS = Object.freeze([
  Object.freeze({ letra: "A", clave: "factura", campo: null, editable: false, tipo: null, bolsa: "documentos" }),
  Object.freeze({ letra: "B", clave: "complemento", campo: null, editable: false, tipo: null, bolsa: "documentos" }),
  Object.freeze({ letra: "C", clave: "parcialidad", campo: null, editable: false, tipo: null, bolsa: "documentos" }),
  Object.freeze({ letra: "D", clave: "impSaldoAnt", campo: "impSaldoAnt", editable: true, tipo: "importe", bolsa: "documentos" }),
  Object.freeze({ letra: "E", clave: "impPagado", campo: "impPagado", editable: true, tipo: "importe", bolsa: "documentos" }),
  Object.freeze({ letra: "F", clave: "impSaldoInsoluto", campo: null, editable: false, tipo: null, bolsa: "documentos" }),
  Object.freeze({ letra: "G", clave: "estado", campo: null, editable: false, tipo: null, bolsa: "documentos" }),
]);

// G2 — Columnas reales A–H de Registro, en su orden (las de
// renderTablaRegistroPagos): fecha de pago, forma de pago, moneda,
// monto, número de operación, banco, cuenta ordenante y cuenta
// beneficiaria. Solo D (monto, importe ≥ 0) y F (nomBancoOrdExt,
// texto libre) son editables (contrato CAMPOS_EDITABLES.registro).
// Nunca UUID, folio, fechas, RFCs, claves SAT, moneda, número de
// operación ni cuentas (las cuentas se muestran enmascaradas y no se
// editan). La bolsa es "operaciones": las ediciones se clavean por id
// de operación.
export const COLUMNAS_REJILLA_REGISTRO = Object.freeze([
  Object.freeze({ letra: "A", clave: "fechaPago", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
  Object.freeze({ letra: "B", clave: "formaPago", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
  Object.freeze({ letra: "C", clave: "moneda", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
  Object.freeze({ letra: "D", clave: "monto", campo: "monto", editable: true, tipo: "importe", bolsa: "operaciones" }),
  Object.freeze({ letra: "E", clave: "numOperacion", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
  Object.freeze({ letra: "F", clave: "nomBancoOrdExt", campo: "nomBancoOrdExt", editable: true, tipo: "texto", bolsa: "operaciones" }),
  Object.freeze({ letra: "G", clave: "ctaOrdenante", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
  Object.freeze({ letra: "H", clave: "ctaBeneficiario", campo: null, editable: false, tipo: null, bolsa: "operaciones" }),
]);

// Letra de columna (A, B, …, Z, AA, …) para un índice 0-based.
export function letraColumna(indice) {
  let n = indice + 1;
  let nombre = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    nombre = String.fromCharCode(65 + resto) + nombre;
    n = Math.floor((n - 1) / 26);
  }
  return nombre;
}

// Dirección A1 de una celda de datos: la fila 1 es el encabezado, así
// que la primera fila de datos es la 2 (como en el prototipo).
export function direccionCelda(fila, columna) {
  return `${letraColumna(columna)}${fila + 2}`;
}

export function normalizarRango(seleccion) {
  const sel = seleccion || { r1: 0, c1: 0, r2: 0, c2: 0 };
  return {
    r1: Math.min(sel.r1, sel.r2),
    r2: Math.max(sel.r1, sel.r2),
    c1: Math.min(sel.c1, sel.c2),
    c2: Math.max(sel.c1, sel.c2),
  };
}

// Etiqueta del rango: "D3" para una celda, "D3:E5" para un rango.
export function etiquetaRango(seleccion) {
  const n = normalizarRango(seleccion);
  if (n.r1 === n.r2 && n.c1 === n.c2) return direccionCelda(n.r1, n.c1);
  return `${direccionCelda(n.r1, n.c1)}:${direccionCelda(n.r2, n.c2)}`;
}

export function celdasEnRango(seleccion) {
  const n = normalizarRango(seleccion);
  return (n.r2 - n.r1 + 1) * (n.c2 - n.c1 + 1);
}

function clonarOverlay(overlay) {
  return JSON.parse(JSON.stringify(overlay ?? { documentos: {}, operaciones: {} }));
}

// Restaura el overlay EN SU SITIO (sin cambiar la referencia): el
// estado vivo de la isla y el estado del motor comparten el mismo
// objeto, así que un deshacer no puede sustituirlo por otro.
function restaurarOverlay(overlay, instantanea) {
  const destino = overlay ?? { documentos: {}, operaciones: {} };
  for (const bolsa of ["documentos", "operaciones"]) {
    const copia = instantanea?.[bolsa] ?? {};
    for (const clave of Object.keys(destino[bolsa] ?? {})) delete destino[bolsa][clave];
    if (!destino[bolsa]) destino[bolsa] = {};
    for (const [clave, valor] of Object.entries(copia)) destino[bolsa][clave] = valor;
  }
  // G3 — Los conjuntos del overlay (pins de insoluto y marcas de
  // fila) se restauran en su sitio igual que las bolsas: un deshacer
  // de una propuesta revierte sus pins y sus marcas, no solo sus
  // celdas. Un overlay viejo (sin estos campos) restaura vacío.
  destino.insolutosRecalculados = [...(Array.isArray(instantanea?.insolutosRecalculados) ? instantanea.insolutosRecalculados : [])];
  const marcasInstantanea = instantanea?.marcas ?? {};
  destino.marcas = {
    documentos: [...(Array.isArray(marcasInstantanea.documentos) ? marcasInstantanea.documentos : [])],
    operaciones: [...(Array.isArray(marcasInstantanea.operaciones) ? marcasInstantanea.operaciones : [])],
  };
  return destino;
}

// G3 — Pins de insoluto recalculado y marcas de fila en el overlay.
// Un overlay viejo (sin estos campos) se lee como vacío: ni el
// borrador viejo ni la isla (que reasigna el overlay con solo las
// bolsas al cambiar de RFC o de sesión) rompen por su ausencia.
export function pinsInsolutoOverlay(overlay) {
  return [...(Array.isArray(overlay?.insolutosRecalculados) ? overlay.insolutosRecalculados : [])];
}

export function hayPinInsoluto(overlay, documentoId) {
  return pinsInsolutoOverlay(overlay).includes(documentoId);
}

export function marcasOverlay(overlay) {
  const marcas = overlay?.marcas ?? {};
  return {
    documentos: [...(Array.isArray(marcas.documentos) ? marcas.documentos : [])],
    operaciones: [...(Array.isArray(marcas.operaciones) ? marcas.operaciones : [])],
  };
}

export function hayMarcaOverlay(overlay, bolsa, id) {
  const marcas = marcasOverlay(overlay);
  return bolsa === "operaciones" ? marcas.operaciones.includes(id) : marcas.documentos.includes(id);
}

export function contarMarcasOverlay(overlay) {
  const marcas = marcasOverlay(overlay);
  return marcas.documentos.length + marcas.operaciones.length;
}

export function contarMarcasOverlayHoja(overlay, bolsa) {
  const marcas = marcasOverlay(overlay);
  return bolsa === "operaciones" ? marcas.operaciones.length : marcas.documentos.length;
}

function registrar(estado, etiqueta, texto, detalles = {}) {
  estado.registro.unshift({
    hora: new Date().toISOString(),
    hoja: estado.hoja ?? "Detalle",
    etiqueta,
    texto,
    celda: detalles.celda ?? "",
    anterior: detalles.anterior ?? null,
    nuevo: detalles.nuevo ?? null,
    // G2 — La etiqueta de la acción en la pila de deshacer (p. ej.
    // "Edición manual en E2"): el Historial de cambios usa este
    // campo para ponerle el botón "Deshacer" solo a la entrada que
    // es la cima de la pila (la única que el motor puede deshacer).
    accion: detalles.accion ?? "",
  });
  if (estado.registro.length > REJILLA_MAX_REGISTRO) estado.registro.length = REJILLA_MAX_REGISTRO;
}

function guardarHistorial(estado, etiqueta) {
  estado.deshacer.push({ etiqueta, overlay: clonarOverlay(estado.overlay) });
  if (estado.deshacer.length > REJILLA_MAX_HISTORIAL) estado.deshacer.shift();
  estado.rehacer = [];
}

// Estado fresco de la rejilla. `idsFila` son los ids de documento de
// las filas visibles, en su orden: el overlay se clavea por id (no por
// posición), así que un filtro o un salto no mueve las ediciones de
// fila. `overlay` es el objeto vivo del estado de la isla (misma
// referencia); `columnas` es la especificación de columnas (por
// defecto, las A–G de Pagos). `hoja` es el nombre de la hoja que
// alimenta el registro de cambios ("Detalle" | "Registro").
export function crearEstadoRejilla({ idsFila = [], columnas = COLUMNAS_REJILLA_PAGOS, overlay = null, hoja = "Detalle" } = {}) {
  return {
    idsFila: [...idsFila],
    columnas,
    hoja,
    overlay: overlay ?? { documentos: {}, operaciones: {} },
    seleccion: { r1: 0, c1: 0, r2: 0, c2: 0 },
    edicion: null,
    deshacer: [],
    rehacer: [],
    registro: [],
    portapapeles: "",
  };
}

// Las filas visibles cambiaron (filtro, salto o carga nueva): se
// actualiza la lista de ids y se recorta la selección a la rejilla
// nueva. El overlay y el historial no se tocan: las ediciones son por
// id de documento y sobreviven al filtro.
export function sincronizarFilasRejilla(estado, idsFila = []) {
  if (!estado) return false;
  const ids = [...idsFila];
  if (estado.idsFila.length === ids.length && estado.idsFila.every((id, i) => id === ids[i])) return false;
  estado.idsFila = ids;
  const maxFila = Math.max(0, ids.length - 1);
  const maxColumna = Math.max(0, estado.columnas.length - 1);
  const recortar = (valor, maximo) => Math.max(0, Math.min(maximo, valor));
  estado.seleccion = {
    r1: recortar(estado.seleccion.r1, maxFila),
    c1: recortar(estado.seleccion.c1, maxColumna),
    r2: recortar(estado.seleccion.r2, maxFila),
    c2: recortar(estado.seleccion.c2, maxColumna),
  };
  if (estado.edicion && estado.edicion.fila > maxFila) estado.edicion = null;
  return true;
}

function enRango(estado, fila, columna) {
  return (
    Number.isInteger(fila)
    && Number.isInteger(columna)
    && fila >= 0
    && fila < estado.idsFila.length
    && columna >= 0
    && columna < estado.columnas.length
  );
}

export function columnaEditable(estado, columna) {
  return Boolean(estado?.columnas?.[columna]?.editable);
}

export function celdaEditable(estado, fila, columna) {
  return enRango(estado, fila, columna) && columnaEditable(estado, columna);
}

// Mueve la celda activa (flechas, Tab, Enter). Con `extender`, el
// rango crece desde el ancla (shift + flechas); sin él, la selección
// colapsa a la celda nueva. Devuelve false sin filas o sin cambio.
export function moverSeleccion(estado, { dr = 0, dc = 0, extender = false } = {}) {
  if (!estado || !estado.idsFila.length) return false;
  const maxFila = estado.idsFila.length - 1;
  const maxColumna = estado.columnas.length - 1;
  const fila = Math.max(0, Math.min(maxFila, estado.seleccion.r2 + dr));
  const columna = Math.max(0, Math.min(maxColumna, estado.seleccion.c2 + dc));
  if (fila === estado.seleccion.r2 && columna === estado.seleccion.c2 && !extender) return false;
  if (extender) {
    estado.seleccion = { ...estado.seleccion, r2: fila, c2: columna };
  } else {
    estado.seleccion = { r1: fila, c1: columna, r2: fila, c2: columna };
  }
  return true;
}

// Fija la selección en una celda (clic) o la extiende desde el ancla
// (shift + clic). Devuelve false fuera de la rejilla.
export function fijarSeleccion(estado, fila, columna, extender = false) {
  if (!estado || !enRango(estado, fila, columna)) return false;
  if (extender) {
    estado.seleccion = { ...estado.seleccion, r2: fila, c2: columna };
  } else {
    estado.seleccion = { r1: fila, c1: columna, r2: fila, c2: columna };
  }
  return true;
}

// Abre el editor en una celda editable. `inicial` es el texto con el
// que arranca el editor (la tecla pulsada, al escribir directo; sin
// él, el valor vigente de la celda). Devuelve false si la celda no es
// editable o ya hay una edición abierta.
export function iniciarEdicion(estado, fila, columna, inicial = null) {
  if (!estado || estado.edicion) return false;
  if (!celdaEditable(estado, fila, columna)) return false;
  estado.edicion = { fila, columna, inicial };
  return true;
}

export function cancelarEdicion(estado) {
  if (!estado || !estado.edicion) return false;
  estado.edicion = null;
  return true;
}

// Valida el valor de una celda según el tipo de su columna: un
// importe sigue la regla del contrato (vacío = sin valor; si hay
// texto, número ≥ 0); un texto libre siempre es válido (vacío = sin
// valor). Devuelve { valido, numero } (numero solo para importes).
function validarValorCelda(tipo, valor) {
  if (tipo === "texto") return { valido: true, numero: null };
  return validarImporteExcelModal(valor);
}

// El valor nuevo equivale al vigente (mismo número, o ambos sin
// valor; en texto, mismo texto recortado, o ambos sin valor): no hay
// cambio que guardar ni que deshacer. `valorVigente` lo aporta quien
// renderiza (el valor efectivo de la celda): el motor no conoce el
// modelo cargado. Un valor no válido sí es un cambio: marca la celda
// aunque no entre en el modelo efectivo.
function mismoValorCelda(tipo, valor, valorVigente) {
  if (tipo === "texto") {
    const nuevo = String(valor ?? "").trim();
    const vigente = valorVigente == null ? "" : String(valorVigente).trim();
    return nuevo === vigente;
  }
  const validacion = validarImporteExcelModal(valor);
  if (!validacion.valido) return false;
  return validacion.numero === (valorVigente ?? null);
}

function escribirOverlay(estado, fila, columna, valor) {
  const id = estado.idsFila[fila];
  const columnaSpec = estado.columnas[columna] || {};
  const campo = columnaSpec.campo;
  if (id === undefined || !campo) return false;
  // G2 — La bolsa la marca la columna: "documentos" en Detalle,
  // "operaciones" en Registro.
  const bolsaNombre = columnaSpec.bolsa === "operaciones" ? "operaciones" : "documentos";
  const bolsa = estado.overlay[bolsaNombre] ?? (estado.overlay[bolsaNombre] = {});
  bolsa[id] ||= {};
  bolsa[id][campo] = typeof valor === "string" ? valor : (valor ?? "");
  return true;
}

// Confirma la edición abierta con el valor del editor. El valor se
// guarda crudo en el overlay (para no perder lo escrito); si es un
// importe no válido, la celda queda marcada y el valor no entra en el
// modelo efectivo (ver `modeloEfectivoPagos`). Sin cambio efectivo no
// se toca el historial. `valorVigente` es el valor efectivo actual de
// la celda (lo aporta quien renderiza). Devuelve
// { ok, valido, etiqueta }.
export function confirmarEdicion(estado, valor, valorVigente = null) {
  if (!estado || !estado.edicion) return { ok: false, valido: false, etiqueta: "" };
  const { fila, columna } = estado.edicion;
  estado.edicion = null;
  if (!celdaEditable(estado, fila, columna)) return { ok: false, valido: false, etiqueta: "" };
  const tipo = estado.columnas[columna]?.tipo ?? "importe";
  if (mismoValorCelda(tipo, valor, valorVigente)) return { ok: true, valido: true, etiqueta: "" };
  const validacion = validarValorCelda(tipo, valor);
  const etiqueta = `Edición manual en ${direccionCelda(fila, columna)}`;
  guardarHistorial(estado, etiqueta);
  escribirOverlay(estado, fila, columna, valor);
  registrar(estado, "Edición", `${direccionCelda(fila, columna)} ahora vale «${String(valor ?? "").trim() || "(vacío)"}»`, {
    celda: direccionCelda(fila, columna),
    anterior: valorVigente ?? null,
    nuevo: valor,
    accion: etiqueta,
  });
  return { ok: true, valido: validacion.valido, etiqueta };
}

// La barra de fórmulas confirma sobre la celda activa (si es
// editable). Es el mismo camino que confirmar la edición en la celda.
export function aplicarBarraFormulas(estado, valor, valorVigente = null) {
  if (!estado) return { ok: false, valido: false, etiqueta: "" };
  const { r2, c2 } = estado.seleccion;
  if (!celdaEditable(estado, r2, c2)) return { ok: false, valido: false, etiqueta: "" };
  const tipo = estado.columnas[c2]?.tipo ?? "importe";
  if (mismoValorCelda(tipo, valor, valorVigente)) return { ok: true, valido: true, etiqueta: "" };
  const validacion = validarValorCelda(tipo, valor);
  const etiqueta = `Edición desde barra de fórmulas en ${direccionCelda(r2, c2)}`;
  guardarHistorial(estado, etiqueta);
  escribirOverlay(estado, r2, c2, valor);
  registrar(estado, "Edición", `${direccionCelda(r2, c2)} editada desde la barra de fórmulas`, {
    celda: direccionCelda(r2, c2),
    anterior: valorVigente ?? null,
    nuevo: valor,
    accion: etiqueta,
  });
  return { ok: true, valido: validacion.valido, etiqueta };
}

// Borra el contenido de las celdas editables de la selección (Supr /
// Backspace): el overlay guarda "" (sin valor). Las celdas de solo
// lectura no se tocan. `leerValor(fila, columna)` es el valor que
// muestra la celda (lo aporta quien renderiza): una celda que ya está
// vacía no cuenta como cambio. Sin celdas editables con contenido no
// hay cambio ni historial.
export function limpiarSeleccion(estado, leerValor) {
  if (!estado || !estado.idsFila.length) return { ok: false, celdas: 0 };
  const leer = typeof leerValor === "function" ? leerValor : () => "";
  const n = normalizarRango(estado.seleccion);
  let celdas = 0;
  for (let fila = n.r1; fila <= n.r2; fila += 1) {
    for (let columna = n.c1; columna <= n.c2; columna += 1) {
      if (!celdaEditable(estado, fila, columna)) continue;
      if (String(leer(fila, columna) ?? "").trim() !== "") celdas += 1;
    }
  }
  if (!celdas) return { ok: false, celdas: 0 };
  const etiqueta = `Borrar contenido de ${etiquetaRango(estado.seleccion)}`;
  guardarHistorial(estado, etiqueta);
  for (let fila = n.r1; fila <= n.r2; fila += 1) {
    for (let columna = n.c1; columna <= n.c2; columna += 1) {
      if (celdaEditable(estado, fila, columna)) escribirOverlay(estado, fila, columna, "");
    }
  }
  registrar(estado, "Edición", `Contenido borrado en ${etiquetaRango(estado.seleccion)}`, { celda: etiquetaRango(estado.seleccion), accion: etiqueta });
  return { ok: true, celdas };
}

// TSV de la selección, con los valores que muestra la rejilla
// (`leerValor(fila, columna)` lo aporta quien renderiza: el valor
// efectivo, o el texto crudo si la celda tiene una edición). Se copian
// todas las columnas del rango, incluidas las de solo lectura: pegar
// en Excel debe llevar la fila entera. Con `cortar`, además se borran
// las celdas editables del rango (y el corte entra en el historial).
export function copiarSeleccion(estado, leerValor, { cortar = false } = {}) {
  if (!estado || !estado.idsFila.length) return "";
  const leer = typeof leerValor === "function" ? leerValor : () => "";
  const n = normalizarRango(estado.seleccion);
  const lineas = [];
  for (let fila = n.r1; fila <= n.r2; fila += 1) {
    const celdas = [];
    for (let columna = n.c1; columna <= n.c2; columna += 1) celdas.push(leer(fila, columna));
    lineas.push(celdas.join("\t"));
  }
  const tsv = lineas.join("\n");
  estado.portapapeles = tsv;
  if (cortar) {
    const etiqueta = `Cortar ${etiquetaRango(estado.seleccion)}`;
    guardarHistorial(estado, etiqueta);
    for (let fila = n.r1; fila <= n.r2; fila += 1) {
      for (let columna = n.c1; columna <= n.c2; columna += 1) {
        if (celdaEditable(estado, fila, columna)) escribirOverlay(estado, fila, columna, "");
      }
    }
    registrar(estado, "Edición", `Cortado ${etiquetaRango(estado.seleccion)}`, { celda: etiquetaRango(estado.seleccion), accion: etiqueta });
  }
  return tsv;
}

// Pega un TSV desde la celda activa: cada valor cae en su celda si es
// editable; las de solo lectura se saltan sin desplazar el resto. Los
// valores no válidos se guardan crudos y marcan su celda. Fuera de la
// rejilla se recorta; sin texto no hay cambio. La selección crece al
// bloque pegado.
export function pegarTSV(estado, texto) {
  if (!estado || !estado.idsFila.length) return { ok: false, celdas: 0 };
  const lineas = String(texto ?? "").replace(/\r/g, "").split("\n");
  while (lineas.length && lineas[lineas.length - 1] === "") lineas.pop();
  if (!lineas.length) return { ok: false, celdas: 0 };
  const filaOrigen = estado.seleccion.r2;
  const columnaOrigen = estado.seleccion.c2;
  const etiqueta = `Pegar en ${direccionCelda(filaOrigen, columnaOrigen)}`;
  guardarHistorial(estado, etiqueta);
  let celdas = 0;
  let maxFila = filaOrigen;
  let maxColumna = columnaOrigen;
  lineas.forEach((linea, i) => {
    const fila = filaOrigen + i;
    if (fila >= estado.idsFila.length) return;
    linea.split("\t").forEach((valor, j) => {
      const columna = columnaOrigen + j;
      if (columna >= estado.columnas.length) return;
      if (!celdaEditable(estado, fila, columna)) return;
      escribirOverlay(estado, fila, columna, valor.trim());
      celdas += 1;
      if (fila > maxFila) maxFila = fila;
      if (columna > maxColumna) maxColumna = columna;
    });
  });
  estado.seleccion = { r1: filaOrigen, c1: columnaOrigen, r2: maxFila, c2: maxColumna };
  registrar(estado, "Edición", `Pegado desde ${direccionCelda(filaOrigen, columnaOrigen)}`, { celda: direccionCelda(filaOrigen, columnaOrigen), accion: etiqueta });
  return { ok: true, celdas };
}

// Rellena hacia abajo (Ctrl+D): la primera fila de la selección se
// copia a las demás, solo en las columnas editables. Con una sola fila
// no hay nada que rellenar.
export function rellenarAbajo(estado, leerValor) {
  if (!estado || !estado.idsFila.length) return { ok: false, celdas: 0 };
  const leer = typeof leerValor === "function" ? leerValor : () => "";
  const n = normalizarRango(estado.seleccion);
  if (n.r1 === n.r2) return { ok: false, celdas: 0 };
  const etiqueta = `Rellenar hacia abajo ${etiquetaRango(estado.seleccion)}`;
  guardarHistorial(estado, etiqueta);
  let celdas = 0;
  for (let columna = n.c1; columna <= n.c2; columna += 1) {
    if (!celdaEditable(estado, n.r1, columna)) continue;
    const valor = leer(n.r1, columna);
    for (let fila = n.r1 + 1; fila <= n.r2; fila += 1) {
      escribirOverlay(estado, fila, columna, valor);
      celdas += 1;
    }
  }
  registrar(estado, "Edición", `Relleno hacia abajo en ${etiquetaRango(estado.seleccion)}`, { celda: etiquetaRango(estado.seleccion), accion: etiqueta });
  return { ok: true, celdas };
}

// G3 — Aplica un lote de Nora (propuesta estructurada) como UNA
// entrada de la pila compartida: las celdas (por bolsa e id, no por
// posición), los pins de insoluto recalculado y las marcas a agregar
// o a quitar. Una sola foto del overlay antes de aplicar y una sola
// entrada en el registro de cambios: deshacer la propuesta revierte
// el lote entero, y rehacer lo devuelve. Sin cambios efectivos no
// hay historial ni registro: aplicar una propuesta vacía (revisión,
// saldos) no toca la pila. `etiqueta` es la etiqueta de la pila y
// del registro (p. ej. "Nora: Recalcular saldos"). Devuelve
// { ok, celdas, pins, marcas } con lo aplicado.
function escribirOverlayPorId(estado, bolsaNombre, id, campo, valor) {
  if (id === undefined || !campo) return false;
  const bolsa = estado.overlay[bolsaNombre] ?? (estado.overlay[bolsaNombre] = {});
  bolsa[id] ||= {};
  bolsa[id][campo] = typeof valor === "string" ? valor : (valor ?? "");
  return true;
}

export function aplicarLoteRejilla(estado, lote = {}, etiqueta = "") {
  if (!estado) return { ok: false, celdas: 0, pins: 0, marcas: 0 };
  const celdas = (Array.isArray(lote.celdas) ? lote.celdas : [])
    .filter((celda) => celda && (celda.bolsa === "documentos" || celda.bolsa === "operaciones") && typeof celda.campo === "string" && celda.campo !== "" && celda.id !== undefined);
  const pinsNuevos = (Array.isArray(lote.pins) ? lote.pins : [])
    .filter((id) => Number.isInteger(id) && !hayPinInsoluto(estado.overlay, id));
  const agregar = lote.marcasAgregar ?? { documentos: [], operaciones: [] };
  const quitar = lote.marcasQuitar ?? { documentos: [], operaciones: [] };
  const marcasNuevas = [
    ...(Array.isArray(agregar.documentos) ? agregar.documentos : []).filter((id) => Number.isInteger(id) && !hayMarcaOverlay(estado.overlay, "documentos", id)).map((id) => ["documentos", id]),
    ...(Array.isArray(agregar.operaciones) ? agregar.operaciones : []).filter((id) => Number.isInteger(id) && !hayMarcaOverlay(estado.overlay, "operaciones", id)).map((id) => ["operaciones", id]),
  ];
  const marcasQuitadas = [
    ...(Array.isArray(quitar.documentos) ? quitar.documentos : []).filter((id) => hayMarcaOverlay(estado.overlay, "documentos", id)).map((id) => ["documentos", id]),
    ...(Array.isArray(quitar.operaciones) ? quitar.operaciones : []).filter((id) => hayMarcaOverlay(estado.overlay, "operaciones", id)).map((id) => ["operaciones", id]),
  ];
  if (!celdas.length && !pinsNuevos.length && !marcasNuevas.length && !marcasQuitadas.length) {
    return { ok: false, celdas: 0, pins: 0, marcas: 0 };
  }
  const etiquetaFinal = etiqueta || "Nora: propuesta aplicada";
  guardarHistorial(estado, etiquetaFinal);
  for (const celda of celdas) escribirOverlayPorId(estado, celda.bolsa, celda.id, celda.campo, celda.valor);
  if (pinsNuevos.length) {
    const pins = pinsInsolutoOverlay(estado.overlay);
    for (const id of pinsNuevos) pins.push(id);
    estado.overlay.insolutosRecalculados = pins;
  }
  if (marcasNuevas.length || marcasQuitadas.length) {
    const marcas = marcasOverlay(estado.overlay);
    for (const [bolsa, id] of marcasNuevas) marcas[bolsa].push(id);
    for (const [bolsa, id] of marcasQuitadas) {
      const indice = marcas[bolsa].indexOf(id);
      if (indice !== -1) marcas[bolsa].splice(indice, 1);
    }
    estado.overlay.marcas = marcas;
  }
  const partes = [];
  if (celdas.length) partes.push(`${celdas.length} celda${celdas.length === 1 ? "" : "s"}`);
  if (pinsNuevos.length) partes.push(`${pinsNuevos.length} insoluto${pinsNuevos.length === 1 ? "" : "s"} recalculado${pinsNuevos.length === 1 ? "" : "s"}`);
  if (marcasNuevas.length) partes.push(`${marcasNuevas.length} marca${marcasNuevas.length === 1 ? "" : "s"}`);
  if (marcasQuitadas.length) partes.push(`${marcasQuitadas.length} marca${marcasQuitadas.length === 1 ? "" : "s"} quitada${marcasQuitadas.length === 1 ? "" : "s"}`);
  registrar(estado, "Propuesta de Nora", `${etiquetaFinal}: ${partes.join(", ")}`, { accion: etiquetaFinal });
  return { ok: true, celdas: celdas.length, pins: pinsNuevos.length, marcas: marcasNuevas.length + marcasQuitadas.length };
}

export function puedeDeshacer(estado) {
  return Boolean(estado?.deshacer?.length);
}

export function puedeRehacer(estado) {
  return Boolean(estado?.rehacer?.length);
}

export function deshacer(estado) {
  if (!estado || !estado.deshacer.length) return { ok: false, etiqueta: "" };
  const item = estado.deshacer.pop();
  estado.rehacer.push({ etiqueta: item.etiqueta, overlay: clonarOverlay(estado.overlay) });
  restaurarOverlay(estado.overlay, item.overlay);
  registrar(estado, "Deshacer", `Se deshizo: ${item.etiqueta}`);
  return { ok: true, etiqueta: item.etiqueta };
}

export function rehacer(estado) {
  if (!estado || !estado.rehacer.length) return { ok: false, etiqueta: "" };
  const item = estado.rehacer.pop();
  estado.deshacer.push({ etiqueta: item.etiqueta, overlay: clonarOverlay(estado.overlay) });
  restaurarOverlay(estado.overlay, item.overlay);
  registrar(estado, "Rehacer", `Se rehízo: ${item.etiqueta}`);
  return { ok: true, etiqueta: item.etiqueta };
}

// Celdas del overlay con un importe no válido (marcan la celda; el
// valor no entra en el modelo efectivo). Misma regla que la ventana
// de Excel.
export function contarEdicionesInvalidas(overlay) {
  return celdasInvalidasExcelModal({ ediciones: overlay ?? { documentos: {}, operaciones: {} } });
}

// Valor efectivo de un campo editable de Detalle: el overlay si hay
// edición, el valor cargado si no. Un importe no válido da null (la
// celda queda marcada y el modelo no lo toma). `hoja` es "detalle"
// por defecto; "registro" lee la bolsa de operaciones (monto y banco).
export function valorEfectivoRejilla(overlay, id, campo, valorCargado, hoja = "detalle") {
  return valorEfectivoExcelModal({ ediciones: overlay ?? { documentos: {}, operaciones: {} } }, hoja, id, campo, valorCargado);
}

// G2 — Hay ediciones en la bolsa de operaciones (rejilla de
// Registro): el libro remoto refleja la carga SIN editar, así que
// con ediciones aquí la derivación local manda.
export function hayEdicionesOperaciones(overlay) {
  return Object.keys(overlay?.operaciones ?? {}).length > 0;
}

// Modelo efectivo: el modelo cargado con el overlay aplicado.
//
// - Solo los documentos con una edición en el overlay cambian: los
//   demás se devuelven tal cual (misma referencia), así que sin
//   ediciones el modelo efectivo ES el cargado y las validaciones
//   dicen lo mismo que antes.
// - En un documento editado, impSaldoAnt e impPagado toman su valor
//   efectivo (null si la edición está vacía o no es un importe
//   válido) y el insoluto se recalcula como anterior − pagado,
//   redondeado a dos decimales; el estado se re-deriva de ese
//   insoluto. Si no se puede recalcular (falta un sumando), el
//   insoluto y el estado quedan como venían en el XML.
// - G3 — Un documento con pin de insoluto recalculado (propuesta de
//   Nora aplicada) se recalcula igual aunque no tenga edición: su
//   insoluto vigente ES anterior − pagado por aceptación explícita
//   del usuario, y V2 ya no lo marca. Sin pin, el XML manda.
// - El modelo cargado nunca se muta (está congelado): los documentos
//   editados son copias. G2 — Las operaciones con edición también son
//   copias (monto y banco efectivos); los complementos no cambian.
// - Consecuencia: V2 sobre el modelo efectivo ya no puede fallar en
//   un documento editado (su insoluto ES anterior − pagado por
//   construcción); V3 sigue juzgando la continuidad de la secuencia,
//   que una edición sí puede romper.
export function modeloEfectivoPagos(modelo, ediciones) {
  if (!modelo || typeof modelo !== "object" || !Array.isArray(modelo.documentos)) return modelo ?? null;
  const bolsa = ediciones?.documentos ?? {};
  const bolsaOperaciones = ediciones?.operaciones ?? {};
  // G3 — Los pins de insoluto recalculado también mueven el modelo
  // efectivo: un documento con pin toma anterior − pagado aunque no
  // tenga ninguna edición de celda.
  const pins = new Set(pinsInsolutoOverlay(ediciones));
  if (!Object.keys(bolsa).length && !Object.keys(bolsaOperaciones).length && !pins.size) return modelo;
  let documentos = modelo.documentos;
  if (Object.keys(bolsa).length || pins.size) {
    documentos = modelo.documentos.map((documento) => {
      const edicion = bolsa[documento?.id];
      const conPin = pins.has(documento?.id);
      if (!conPin && (!edicion || (edicion.impSaldoAnt === undefined && edicion.impPagado === undefined))) return documento;
      const ant = valorEfectivoRejilla(ediciones, documento.id, "impSaldoAnt", documento.impSaldoAnt);
      const pagado = valorEfectivoRejilla(ediciones, documento.id, "impPagado", documento.impPagado);
      const copia = { ...documento, impSaldoAnt: ant, impPagado: pagado };
      if (Number.isFinite(ant) && Number.isFinite(pagado)) {
        copia.impSaldoInsoluto = redondearADosDecimales(ant - pagado);
        copia.estado = derivarEstadoDocumento(copia.impSaldoInsoluto);
      }
      return copia;
    });
  }
  // G2 — Las ediciones de operaciones (rejilla de Registro) se
  // aplican igual: el monto toma su valor efectivo (null si la
  // edición está vacía o no es un importe válido) y el banco su
  // texto efectivo (null si se vació). Sin ediciones de operaciones,
  // la lista es la misma referencia. Consecuencia: V1 juzga el monto
  // efectivo contra la suma de documentos (su contrato, sin romper:
  // editar el monto puede hacer que una operación deje de cuadrar)
  // y V5, el Resumen y el libro diario leen ese mismo monto.
  let operaciones = modelo.operaciones;
  if (Object.keys(bolsaOperaciones).length && Array.isArray(modelo.operaciones)) {
    operaciones = modelo.operaciones.map((operacion) => {
      const edicion = bolsaOperaciones[operacion?.id];
      if (!edicion || (edicion.monto === undefined && edicion.nomBancoOrdExt === undefined)) return operacion;
      return {
        ...operacion,
        monto: valorEfectivoRejilla(ediciones, operacion.id, "monto", operacion.monto, "registro"),
        nomBancoOrdExt: valorEfectivoRejilla(ediciones, operacion.id, "nomBancoOrdExt", operacion.nomBancoOrdExt, "registro"),
      };
    });
  }
  return { ...modelo, documentos, operaciones };
}
