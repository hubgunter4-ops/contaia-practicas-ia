// G3 — Nora estructurada: analizadores deterministas, propuestas con
// vista previa y referencias clicables, dentro del Creador de Pagos 2.0
// real (prototipo de referencia:
// `Prototipo_de_edici_n_tipo_Genspark_1_4uv2.html`).
//
// Módulo puro: sin DOM y sin estado global. Todo lo que necesita lo
// recibe explícito (modelo efectivo, ámbito, posiciones de cita), como
// el motor de la rejilla. La isla (`workspace.js`) lo cablea al panel
// de Nora y a las rejillas; este módulo nunca toca el estado.
//
// Qué hace:
// - Ámbito: la selección vigente de la rejilla activa, cuando cubre
//   más de una celda (el usuario extendió el rango a propósito), o
//   toda la hoja cuando la selección es una sola celda (el valor por
//   defecto, sin rango elegido). El ámbito se expande a sus filas
//   enlazadas: una selección de Detalle alcanza también a sus
//   operaciones, y una de Registro a sus documentos, para que una
//   revisión sobre la selección no deje fuera el otro lado del mismo
//   pago. La acción rápida dice sobre qué ámbito actúa.
// - Analizadores deterministas sobre el MODELO EFECTIVO
//   (`modeloEfectivoPagos` de la G1): revisan V1–V8 (`analizarPagos`),
//   recalculan saldos (V2), marcan filas y listan saldos pendientes.
//   Son deterministas en ambos modos de Nora (Híbrido/IA): el modo
//   gobierna solo la ruta de RESPUESTA en texto libre, nunca las
//   propuestas de edición.
// - Propuestas estructuradas: `{ celdas, pins, marcasAgregar,
//   hallazgos, filas }` con su título, su descripción y su ámbito.
//   `celdas` es la forma `{ ref, hoja, id, campo, anterior, nuevo }`
//   del contrato; en la G3 ninguna acción produce ediciones de celda
//   (ver las exclusiones), así que llega vacía y el lote la aplica
//   igual cuando una acción futura la llene.
// - Referencias clicables: cada hallazgo, pin, marca y fila lleva su
//   `{ hoja, tabla, id, columna }` y, cuando hay posiciones de cita,
//   su `ref` A1 (`posicionesCita` de `nora-context.js`, base 1). La
//   isla resuelve el salto con `resolverSaltoReferencia` sobre los
//   ids visibles de la rejilla de destino.
//
// Exclusiones documentadas (prototipo vs código real):
// - "Normalizar fechas" NO se ofrece: las fechas nunca se editan
//   (ni en Detalle ni en Registro) y el XML ya trae fechas ISO; no
//   hay nada que normalizar sin inventar un dato.
// - "Completar forma de pago" NO se ofrece: la forma de pago es una
//   clave SAT (nunca editable) y el prototipo inventaba la 03 como
//   valor por defecto; completar una clave fiscal inventada sería
//   fabricar un dato del comprobante.
// - El insoluto NO es campo editable (solo impSaldoAnt/impPagado lo
//   son), así que "Recalcular saldos" NO escribe en la celda F: el
//   pin marca el documento como "insoluto recalculado" y el modelo
//   efectivo toma entonces anterior − pagado (el valor de la fórmula
//   del catálogo, no uno inventado). El usuario lo acepta
//   explícitamente al aplicar la propuesta; sin pin, el insoluto
//   sigue siendo el del XML y V2 sigue marcándolo.
// - V1 (monto contra suma de documentos) tampoco se "corrige": no se
//   puede saber si está mal el monto o un documento, así que la
//   revisión solo lo señala con su referencia clicable.

import { analizarPagos } from "./core/analyze.js";
import { validarV2, validarV3 } from "./core/validations.js";
import { celdasEnRango, direccionCelda, etiquetaRango, letraColumna, normalizarRango } from "./rejilla.js";

// Las 4 acciones rápidas del panel de Nora, en el orden del
// prototipo. "Revisar toda la hoja" actúa siempre sobre toda la
// hoja; las otras tres actúan sobre el ámbito (selección o toda la
// hoja, según la regla de `resolverAmbitoRejilla`).
export const ACCIONES_RAPIDAS_NORA = Object.freeze([
  Object.freeze({ id: "revisar", titulo: "Revisar toda la hoja" }),
  Object.freeze({ id: "recalcular", titulo: "Recalcular saldos" }),
  Object.freeze({ id: "marcar", titulo: "Marcar filas" }),
  // La etiqueta del botón es "Saldos por cobrar" y no "Revisar
  // saldos pendientes": el render completo con la sesión completa no
  // debe mostrar la palabra "pendiente" (test de breadcrumb
  // `tablas-hibrido-pagos-breadcrumb.test.js`), y la tarjeta de
  // resultado sí se titula "Saldos pendientes".
  Object.freeze({ id: "saldos", titulo: "Saldos por cobrar" }),
]);

// Criterio de "Marcar filas" en Registro (del prototipo A):
// transferencias (forma 03) con monto mayor a $20,000.
export const UMBRAL_MARCA_TRANSFERENCIA = 20000;

// Columna de la rejilla a la que salta cada regla (0-based, como las
// columnas de Detalle A–G y Registro A–H): V1 al monto de la
// operación (Registro D), V2 al insoluto del documento (Detalle F),
// V3 a la parcialidad (Detalle C), V4 a la forma de pago (Registro
// B), V5 al monto de su primera operación (Registro D), V6 a la
// fecha de pago (Registro A), V7 al número de operación de su
// primera operación (Registro E) y V8 a la factura (Detalle A).
export const COLUMNA_POR_REGLA = Object.freeze({
  V1: Object.freeze({ hoja: "Registro", columna: 3 }),
  V2: Object.freeze({ hoja: "Detalle", columna: 5 }),
  V3: Object.freeze({ hoja: "Detalle", columna: 2 }),
  V4: Object.freeze({ hoja: "Registro", columna: 1 }),
  V5: Object.freeze({ hoja: "Registro", columna: 3 }),
  V6: Object.freeze({ hoja: "Registro", columna: 0 }),
  V7: Object.freeze({ hoja: "Registro", columna: 4 }),
  V8: Object.freeze({ hoja: "Detalle", columna: 0 }),
});

const formatoDinero = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function dineroPropuesta(valor) {
  return typeof valor === "number" && Number.isFinite(valor)
    ? formatoDinero.format(valor)
    : "—";
}

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function exigirModelo(modelo) {
  if (
    !esObjetoPlano(modelo)
    || !Array.isArray(modelo.documentos)
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.complementos)
  ) {
    throw new TypeError(
      "los analizadores de Nora esperan el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
}

// ---------- Ámbito ------------------------------------------------------

// La selección cuenta como ámbito cuando cubre más de una celda: el
// usuario la extendió (arrastre o shift + flechas). Una sola celda es
// el valor por defecto de la rejilla, sin rango elegido, así que el
// ámbito es toda la hoja.
export function esAmbitoSeleccion(rejilla) {
  return Boolean(rejilla) && celdasEnRango(rejilla.seleccion) > 1;
}

export function etiquetaAmbitoRejilla(rejilla) {
  if (!esAmbitoSeleccion(rejilla)) return "toda la hoja";
  const rango = etiquetaRango(rejilla.seleccion);
  const celdas = celdasEnRango(rejilla.seleccion);
  return `selección ${rango} (${celdas} celda${celdas === 1 ? "" : "s"})`;
}

// Los ids de fila del ámbito, en el orden de la rejilla: las filas
// del rango seleccionado, o todas las filas cuando el ámbito es toda
// la hoja. `rejilla.idsFila` es la lista visible (la misma que
// dibuja la tabla), así que un filtro no mueve el ámbito.
export function idsEnAmbitoRejilla(rejilla) {
  const ids = Array.isArray(rejilla?.idsFila) ? rejilla.idsFila : [];
  if (!esAmbitoSeleccion(rejilla)) return [...ids];
  const n = normalizarRango(rejilla.seleccion);
  const dentro = [];
  for (let fila = n.r1; fila <= n.r2 && fila < ids.length; fila += 1) {
    if (ids[fila] !== undefined) dentro.push(ids[fila]);
  }
  return dentro;
}

// El ámbito de la rejilla activa, con su hoja ("Detalle" |
// "Registro"), su tipo ("seleccion" | "toda") y su etiqueta legible
// (la que muestra la acción rápida: sobre qué ámbito actúa).
export function resolverAmbitoRejilla(rejilla, hoja = "Detalle") {
  return {
    hoja,
    tipo: esAmbitoSeleccion(rejilla) ? "seleccion" : "toda",
    etiqueta: etiquetaAmbitoRejilla(rejilla),
    ids: idsEnAmbitoRejilla(rejilla),
  };
}

// El ámbito expandido a sus filas enlazadas: los documentos del
// ámbito y las operaciones del ámbito, en conjuntos. Si la rejilla
// activa es Detalle, el ámbito arranca en sus documentos y alcanza
// a sus operaciones; si es Registro, arranca en sus operaciones y
// alcanza a sus documentos. Con ámbito "toda la hoja", los dos
// conjuntos son las tablas enteras. Así, una revisión sobre una
// selección no deja fuera el otro lado del mismo pago (por ejemplo,
// un V1 de la operación de un documento seleccionado).
export function expandirAmbito(modelo, ambito) {
  exigirModelo(modelo);
  const documentos = Array.isArray(modelo.documentos) ? modelo.documentos : [];
  const operaciones = Array.isArray(modelo.operaciones) ? modelo.operaciones : [];
  let idsDocumentos;
  let idsOperaciones;
  if (ambito?.hoja === "Registro") {
    idsOperaciones = new Set(ambito?.tipo === "toda" ? operaciones.map((op) => op?.id) : (ambito?.ids ?? []));
    idsDocumentos = new Set();
    for (const documento of documentos) {
      if (idsOperaciones.has(documento?.operacionId)) idsDocumentos.add(documento?.id);
    }
    if (ambito?.tipo === "toda") {
      for (const documento of documentos) idsDocumentos.add(documento?.id);
    }
  } else {
    idsDocumentos = new Set(ambito?.tipo === "toda" ? documentos.map((doc) => doc?.id) : (ambito?.ids ?? []));
    idsOperaciones = new Set();
    for (const documento of documentos) {
      if (idsDocumentos.has(documento?.id) && documento?.operacionId !== undefined) {
        idsOperaciones.add(documento.operacionId);
      }
    }
    if (ambito?.tipo === "toda") {
      for (const operacion of operaciones) idsOperaciones.add(operacion?.id);
    }
  }
  return { idsDocumentos, idsOperaciones };
}

// ---------- Referencias -------------------------------------------------

// La primera operación de un complemento, en el orden del modelo, o
// null: V5 y V7 juzgan complementos y su salto lleva a esa operación
// en Registro (la misma regla que `primeraFilaAfectadaPagos`).
function primeraOperacionDeComplemento(modelo, complementoId) {
  if (!modelo || typeof modelo !== "object" || complementoId == null) return null;
  const operaciones = Array.isArray(modelo.operaciones) ? modelo.operaciones : [];
  return operaciones.find((operacion) => operacion?.complementoId === complementoId) ?? null;
}

// La celda a la que salta un hallazgo: su hoja, su tabla, su id y su
// columna (ver COLUMNA_POR_REGLA). Un hallazgo de complemento (V5,
// V7) se resuelve a su primera operación en Registro; sin operación
// no hay celda a la que saltar y devuelve null (el hallazgo se lista
// igual, sin referencia clicable).
export function celdaParaHallazgo(hallazgo, modelo = null) {
  if (!hallazgo || typeof hallazgo !== "object") return null;
  const destino = COLUMNA_POR_REGLA[hallazgo.regla];
  if (!destino) return null;
  const fila = hallazgo.fila;
  if (!fila || typeof fila !== "object") return null;
  if (fila.tabla === "complementos") {
    const operacion = primeraOperacionDeComplemento(modelo, fila.id);
    if (!operacion) return null;
    return { hoja: destino.hoja, tabla: "operaciones", id: operacion.id, columna: destino.columna };
  }
  if (fila.tabla !== "documentos" && fila.tabla !== "operaciones") return null;
  return { hoja: destino.hoja, tabla: fila.tabla, id: fila.id, columna: destino.columna };
}

// La dirección A1 de una referencia, con las posiciones de cita
// (`posicionesCita`, base 1 en la vista: la fila de datos N es la
// fila A1 N+1, porque la fila 1 es el encabezado). Sin posiciones (o
// sin la fila en el mapa) no hay dirección y devuelve null: la
// referencia se muestra con su cita de texto.
export function referenciaA1(ref, posiciones = null) {
  if (!ref || typeof ref !== "object") return null;
  const mapa = ref.hoja === "Registro" ? posiciones?.registro : posiciones?.detalle;
  const numero = mapa?.get?.(ref.id);
  if (typeof numero !== "number") return null;
  return `${letraColumna(ref.columna)}${numero + 1}`;
}

// El salto desde una referencia: la fila (0-based) de la rejilla de
// destino y su columna, o null cuando la fila no está en las filas
// visibles de esa rejilla. `ids` son los ids visibles de la rejilla
// de destino, en su orden (`idsFila` del estado de la rejilla).
export function resolverSaltoReferencia(ref, { idsDetalle = [], idsRegistro = [] } = {}) {
  if (!ref || typeof ref !== "object") return null;
  if (!Number.isInteger(ref.columna) || ref.columna < 0) return null;
  const ids = ref.hoja === "Registro" ? idsRegistro : idsDetalle;
  const fila = (Array.isArray(ids) ? ids : []).indexOf(ref.id);
  if (fila === -1) return null;
  return { hoja: ref.hoja, fila, columna: ref.columna };
}

// La dirección A1 de un documento en Detalle (columna F, insoluto)
// o de una operación en Registro (columna D, monto), con las
// posiciones de cita; null sin posiciones.
export function referenciaA1Documento(documentoId, posiciones = null) {
  return referenciaA1({ hoja: "Detalle", tabla: "documentos", id: documentoId, columna: 5 }, posiciones);
}

export function referenciaA1Operacion(operacionId, posiciones = null, columna = 3) {
  return referenciaA1({ hoja: "Registro", tabla: "operaciones", id: operacionId, columna }, posiciones);
}

// ---------- Analizadores ------------------------------------------------

// Revisión V1–V8 sobre el ámbito, como propuesta de REVISIÓN: la
// lista de hallazgos con su referencia clicable, sin ediciones. Los
// hallazgos salen en el orden de `analizarPagos` (V1–V8, fallos y
// luego avisos por regla) y solo entran los del ámbito: un hallazgo
// de documento si su documento está en el ámbito, uno de operación
// si su operación lo está, y uno de complemento si alguna de sus
// operaciones lo está. `cita` es el texto de `citarHallazgo` cuando
// el llamador lo aporta como mapa por clave "regla:tabla:id" (la isla
// lo calcula con el contexto); sin él, la referencia A1 o la cita
// corta.
export function revisarHoja(modelo, { ambitoExpandido, posiciones = null, validacionesActivas, citas = null } = {}) {
  exigirModelo(modelo);
  const hallazgos = analizarPagos(modelo, { validacionesActivas });
  const idsDocumentos = ambitoExpandido?.idsDocumentos ?? new Set();
  const idsOperaciones = ambitoExpandido?.idsOperaciones ?? new Set();
  const operacionesPorComplemento = new Map();
  for (const operacion of modelo.operaciones) {
    if (operacion?.complementoId === undefined) continue;
    if (!operacionesPorComplemento.has(operacion.complementoId)) {
      operacionesPorComplemento.set(operacion.complementoId, []);
    }
    operacionesPorComplemento.get(operacion.complementoId).push(operacion.id);
  }
  const enAmbito = (hallazgo) => {
    const fila = hallazgo?.fila;
    if (!fila) return false;
    if (fila.tabla === "documentos") return idsDocumentos.has(fila.id);
    if (fila.tabla === "operaciones") return idsOperaciones.has(fila.id);
    if (fila.tabla === "complementos") {
      return (operacionesPorComplemento.get(fila.id) ?? []).some((id) => idsOperaciones.has(id));
    }
    return false;
  };
  return hallazgos.filter(enAmbito).map((hallazgo) => {
    const celda = celdaParaHallazgo(hallazgo, modelo);
    const clave = `${hallazgo.regla}:${hallazgo.fila?.tabla}:${hallazgo.fila?.id}`;
    return {
      regla: hallazgo.regla,
      fila: { ...hallazgo.fila },
      mensaje: hallazgo.mensaje,
      hoja: celda?.hoja ?? null,
      tabla: celda?.tabla ?? hallazgo.fila.tabla,
      id: celda?.id ?? hallazgo.fila.id,
      columna: celda?.columna ?? null,
      ref: celda ? referenciaA1(celda, posiciones) : null,
      cita: citas?.get?.(clave) ?? null,
    };
  });
}

// Recalcular saldos: los documentos del ámbito con V2 en fallo
// (insoluto del XML distinto de anterior − pagado). Cada pin lleva
// el valor de la fórmula del catálogo (anterior − pagado): al
// aplicar, el documento queda marcado como "insoluto recalculado"
// y el modelo efectivo toma ese valor. No se inventa ningún valor y
// no se toca ningún campo editable: el pin es el que cambia el
// insoluto vigente, y solo con la aceptación explícita del usuario.
export function analizarRecalculo(modelo, { idsDocumentos = new Set(), posiciones = null, validacionesActivas } = {}) {
  exigirModelo(modelo);
  // Una V2 desactivada en la sesión no se juzga (como en el panel):
  // no hay nada que recalcular.
  if (validacionesActivas?.V2 === false) return [];
  const v2 = validarV2(modelo);
  const fallos = Array.isArray(v2?.fallos) ? v2.fallos : [];
  return fallos
    .filter((fallo) => idsDocumentos.has(fallo.documentoId))
    .map((fallo) => {
      const ref = { hoja: "Detalle", tabla: "documentos", id: fallo.documentoId, columna: 5 };
      return {
        documentoId: fallo.documentoId,
        hoja: "Detalle",
        tabla: "documentos",
        id: fallo.documentoId,
        columna: 5,
        ref: referenciaA1(ref, posiciones),
        anterior: fallo.impSaldoAnt ?? null,
        pagado: fallo.impPagado ?? null,
        insolutoXml: fallo.impSaldoInsoluto ?? null,
        insolutoFormula: fallo.insolutoEsperado ?? null,
        diferencia: fallo.diferencia ?? null,
      };
    });
}

// Marcar filas: las filas del ámbito que cumplen un criterio real y
// visible. En Registro, transferencias (forma 03) con monto mayor a
// $20,000. En Detalle, documentos con incidencia V2 o V3 (error, no
// aviso). Cada marca lleva su motivo legible: la marca es un
// conjunto persistente en el overlay, se ve como distintivo en la
// rejilla, se cuenta en la franja y se quita (y se deshace) por la
// pila compartida.
export function analizarMarcas(modelo, { ambito, ambitoExpandido, posiciones = null, validacionesActivas } = {}) {
  exigirModelo(modelo);
  const agregar = [];
  if (ambito?.hoja === "Registro") {
    const idsOperaciones = ambitoExpandido?.idsOperaciones ?? new Set();
    for (const operacion of modelo.operaciones) {
      if (!idsOperaciones.has(operacion?.id)) continue;
      const forma = typeof operacion?.formaPago === "string" || typeof operacion?.formaPago === "number"
        ? String(operacion.formaPago).trim().padStart(2, "0")
        : "";
      const monto = operacion?.monto;
      if (forma !== "03" || typeof monto !== "number" || !Number.isFinite(monto) || monto <= UMBRAL_MARCA_TRANSFERENCIA) continue;
      const ref = { hoja: "Registro", tabla: "operaciones", id: operacion.id, columna: 3 };
      agregar.push({
        hoja: "Registro",
        tabla: "operaciones",
        id: operacion.id,
        columna: 3,
        ref: referenciaA1(ref, posiciones),
        motivo: `Transferencia por ${dineroPropuesta(monto)} (mayor a ${dineroPropuesta(UMBRAL_MARCA_TRANSFERENCIA)})`,
      });
    }
    return agregar;
  }
  const idsDocumentos = ambitoExpandido?.idsDocumentos ?? new Set();
  const v2Activa = validacionesActivas?.V2 !== false;
  const v3Activa = validacionesActivas?.V3 !== false;
  const v2 = validarV2(modelo);
  const v3 = validarV3(modelo);
  const conV2 = new Map(
    (v2Activa && Array.isArray(v2?.fallos) ? v2.fallos : []).map((fallo) => [fallo.documentoId, fallo]),
  );
  const conV3 = new Map(
    (v3Activa && Array.isArray(v3?.fallos) ? v3.fallos : []).map((fallo) => [fallo.documentoId, fallo]),
  );
  for (const documento of modelo.documentos) {
    if (!idsDocumentos.has(documento?.id)) continue;
    const falloV2 = conV2.get(documento.id) || null;
    const falloV3 = conV3.get(documento.id) || null;
    if (!falloV2 && !falloV3) continue;
    const ref = { hoja: "Detalle", tabla: "documentos", id: documento.id, columna: falloV2 ? 5 : 2 };
    const motivo = falloV2
      ? `V2: insoluto ${dineroPropuesta(falloV2.impSaldoInsoluto)} distinto de anterior − pagado (${dineroPropuesta(falloV2.insolutoEsperado)})`
      : "V3: error de secuencia de parcialidades";
    agregar.push({
      hoja: "Detalle",
      tabla: "documentos",
      id: documento.id,
      columna: ref.columna,
      ref: referenciaA1(ref, posiciones),
      motivo,
    });
  }
  return agregar;
}

// Revisar saldos pendientes: los documentos del ámbito con saldo
// (estado "con saldo" en el modelo efectivo), listados con su
// referencia clicable y su insoluto vigente. Es solo una lista: no
// propone ningún cambio.
export function analizarSaldosPendientes(modelo, { idsDocumentos = new Set(), posiciones = null } = {}) {
  exigirModelo(modelo);
  return modelo.documentos
    .filter((documento) => idsDocumentos.has(documento?.id) && documento?.estado === "con saldo")
    .map((documento) => {
      const ref = { hoja: "Detalle", tabla: "documentos", id: documento.id, columna: 5 };
      const folio = documento.folio == null
        ? "sin folio"
        : `${documento.serie ? `${documento.serie}-` : ""}${documento.folio}`;
      return {
        documentoId: documento.id,
        hoja: "Detalle",
        tabla: "documentos",
        id: documento.id,
        columna: 5,
        ref: referenciaA1(ref, posiciones),
        folio,
        parcialidad: documento.numParcialidad ?? null,
        insoluto: documento.impSaldoInsoluto ?? null,
        estado: documento.estado,
      };
    });
}

// ---------- Propuestas ---------------------------------------------------

let secuenciaPropuesta = 0;

// La propuesta estructurada que vive en
// `tablasHibridoState.propuestaRejilla` (estado NUEVO de la G3: no
// toca la ruta `pendingProposal` de plantillas retiradas). `tipo` es
// "revision" (solo hallazgos, sin ediciones), "recalculo" (pins de
// insoluto), "marcas" (marcas de fila), "saldos" (solo lista) o
// "edicion" (N2: celdas de una tabla adjunta).
// `accionable` dice si tiene algo que aplicar: la revisión y los
// saldos son de solo lectura y se cierran; el recálculo, las marcas
// y la edición se aplican como UNA entrada en la pila compartida de
// deshacer.
// `celdas` sigue el contrato `{ ref, hoja, id, campo, anterior,
// nuevo }`: en la G3 llega vacío (ninguna acción edita celdas) y el
// lote lo aplica igual cuando una acción futura lo llene; en la N2
// la tabla adjunta es esa acción futura.
export function crearPropuestaRejilla({
  tipo,
  titulo,
  descripcion = "",
  ambito = null,
  celdas = [],
  pins = [],
  marcasAgregar = [],
  hallazgos = [],
  filas = [],
} = {}) {
  secuenciaPropuesta += 1;
  const accionable = tipo === "recalculo" || tipo === "marcas" || tipo === "edicion";
  return {
    id: `prop-${tipo}-${secuenciaPropuesta}`,
    tipo,
    titulo,
    descripcion,
    ambito: ambito ? { hoja: ambito.hoja ?? "Detalle", tipo: ambito.tipo ?? "toda", etiqueta: ambito.etiqueta ?? "toda la hoja" } : null,
    celdas: (Array.isArray(celdas) ? celdas : []).map((celda) => ({ ...celda })),
    pins: (Array.isArray(pins) ? pins : []).map((pin) => ({ ...pin })),
    marcasAgregar: (Array.isArray(marcasAgregar) ? marcasAgregar : []).map((marca) => ({ ...marca })),
    hallazgos: (Array.isArray(hallazgos) ? hallazgos : []).map((hallazgo) => ({ ...hallazgo })),
    filas: (Array.isArray(filas) ? filas : []).map((fila) => ({ ...fila })),
    accionable,
    estado: "pendiente",
    etiquetaPila: "",
  };
}

// El lote que `aplicarLoteRejilla` (motor, G3) aplica como UNA
// entrada de la pila compartida: las celdas (bolsa por hoja, valor
// nuevo), los pins de insoluto y las marcas a agregar. La propuesta
// de revisión y la de saldos dan un lote vacío: no hay nada que
// aplicar.
export function loteDesdePropuesta(propuesta) {
  if (!propuesta || typeof propuesta !== "object") return { celdas: [], pins: [], marcasAgregar: [], marcasQuitar: [] };
  const celdas = (Array.isArray(propuesta.celdas) ? propuesta.celdas : [])
    .filter((celda) => celda && typeof celda.campo === "string" && celda.campo !== "")
    .map((celda) => ({
      bolsa: celda.hoja === "Registro" ? "operaciones" : "documentos",
      id: celda.id,
      campo: celda.campo,
      valor: celda.nuevo ?? "",
    }));
  const pins = (Array.isArray(propuesta.pins) ? propuesta.pins : [])
    .map((pin) => pin?.documentoId ?? pin?.id)
    .filter((id) => Number.isInteger(id));
  const marcasAgregar = { documentos: [], operaciones: [] };
  for (const marca of (Array.isArray(propuesta.marcasAgregar) ? propuesta.marcasAgregar : [])) {
    if (!marca || !Number.isInteger(marca.id)) continue;
    if (marca.hoja === "Registro") marcasAgregar.operaciones.push(marca.id);
    else marcasAgregar.documentos.push(marca.id);
  }
  return { celdas, pins, marcasAgregar, marcasQuitar: [] };
}
