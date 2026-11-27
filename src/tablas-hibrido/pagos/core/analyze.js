// Sección 0, Función 2, Paso 3 — Reservar el punto de análisis en el motor.
//
// `analizarPagos(modelo)` recibe el modelo ya parseado (el que construye
// `buildPagosModel`) y devuelve los hallazgos como datos: una lista de
// `{ regla, fila, mensaje }`, donde `regla` es el id de la regla que
// produjo el hallazgo, `fila` es la referencia a la fila afectada y
// `mensaje` es el texto legible para el contador.
//
// La implementación real usa las validaciones V1–V8 de la Fase 2
// (`computeValidationsPagos`): cada fallo es un hallazgo de error y
// cada aviso un hallazgo de aviso, con su fila exacta y su cifra
// exacta en el mensaje. La explicación de Nora (Fase 5, Paso 8) y
// el panel de validaciones leen la misma salida: `analizarPagos`
// es el adaptador entre `computeValidationsPagos` y el contrato
// `{ regla, fila, mensaje }`, así que lo que Nora explica es lo
// mismo que el panel marca, con las mismas cifras y las mismas
// filas. Los umbrales de `defaults.js` (`umbralesAnomalia`) NO se
// juzgan aquí: el plan pide los hallazgos de V1–V8, y un hallazgo
// por umbral sería una novena clase que el panel nunca muestra —
// la explicación diría algo que la validación no dice.
//
// El análisis marca, nunca corrige solo: no hay pronóstico contable ni
// decisión automática sobre los datos.
//
// La forma del hallazgo la construye `crearHallazgo(regla, fila,
// mensaje)`: `fila` es `{ tabla, id }` con los ids internos del modelo
// (nunca UUID ni folio de texto), o `null` cuando el hallazgo es del
// modelo completo y no de una fila. Todos los hallazgos de V1–V8
// señalan una fila exacta, así que aquí `fila` nunca es null.

const TABLAS_MODELO = ["complementos", "operaciones", "documentos"];

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Construye un hallazgo con la forma acordada: exactamente `regla`,
// `fila` y `mensaje`, nada más. `fila` es `null` o una referencia
// `{ tabla, id }` a una fila de una de las tres tablas del modelo; se
// copia, para que mutar el objeto que se pasó no cambie el hallazgo.
export function crearHallazgo(regla, fila, mensaje) {
  if (typeof regla !== "string" || regla === "") {
    throw new TypeError(
      "crearHallazgo espera `regla` como texto no vacío (el id de la regla, por ejemplo \"V1\").",
    );
  }
  if (typeof mensaje !== "string" || mensaje === "") {
    throw new TypeError(
      "crearHallazgo espera `mensaje` como texto no vacío (el texto legible para el contador).",
    );
  }
  if (fila !== null) {
    if (
      !esObjetoPlano(fila) ||
      typeof fila.tabla !== "string" ||
      !TABLAS_MODELO.includes(fila.tabla) ||
      !Number.isInteger(fila.id) ||
      fila.id < 0
    ) {
      throw new TypeError(
        "crearHallazgo espera `fila` como null o como { tabla, id }: la tabla del modelo " +
          "(\"complementos\", \"operaciones\" o \"documentos\") y el id interno de la fila (entero desde 0).",
      );
    }
  }
  return {
    regla,
    fila: fila === null ? null : { tabla: fila.tabla, id: fila.id },
    mensaje,
  };
}

import { computeValidationsPagos } from "./validations.js";

// Los importes del mensaje se escriben con el mismo formato que el
// panel de validaciones (`fmtCell` en table.js): "$1,000.00" y la
// diferencia con su signo ("-$0.02"). La explicación y la validación
// dicen las mismas cifras en el mismo formato porque leen la misma
// salida.
const formatoDinero = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function dinero(valor) {
  return formatoDinero.format(valor);
}

function plural(cantidad, singular, pluralTexto) {
  return cantidad === 1 ? singular : pluralTexto;
}

// El mensaje de cada hallazgo, en lenguaje de contador y con la
// cifra exacta de la regla: nunca una explicación genérica ("puede
// haber un error de redondeo") sobre un hallazgo que tiene causa y
// cifra exactas (plan, Fase 5 Paso 8). La severidad va en el
// mensaje ("Error —" / "Aviso —"): el contrato del hallazgo es
// exactamente `{ regla, fila, mensaje }`, sin más campos.

function mensajeV1(fallo) {
  return `Error — el monto del pago (${dinero(fallo.monto)}) no cuadra con la suma de sus documentos (${dinero(fallo.sumaDocumentos)}): diferencia ${dinero(fallo.diferencia)}.`;
}

function mensajeV2(fallo) {
  return `Error — el insoluto del XML (${dinero(fallo.impSaldoInsoluto)}) no es anterior menos pagado (${dinero(fallo.impSaldoAnt)} - ${dinero(fallo.impPagado)} = ${dinero(fallo.insolutoEsperado)}): diferencia ${dinero(fallo.diferencia)}.`;
}

function mensajeV3(fallo) {
  if (fallo.motivo === "repetida") {
    return `Error — la parcialidad ${fallo.numParcialidad} está repetida en esta factura.`;
  }
  if (fallo.motivo === "salto") {
    return `Error — falta la parcialidad ${fallo.numParcialidadEsperada}: la secuencia salta de la ${fallo.numParcialidadEsperada - 1} a la ${fallo.numParcialidad}.`;
  }
  return `Error — el saldo anterior (${dinero(fallo.saldoAnt)}) no continúa el insoluto de la parcialidad ${fallo.numParcialidad - 1} (${dinero(fallo.insolutoAnterior)}): diferencia ${dinero(fallo.diferencia)}.`;
}

function mensajeV3Aviso(aviso) {
  return `Aviso — la secuencia empieza en la parcialidad ${aviso.numParcialidad}; la 1 puede estar en otra sesión.`;
}

function mensajeV4(fallo) {
  return `Error — la forma de pago ${fallo.formaPago} no está en el catálogo SAT c_FormaPago.`;
}

function mensajeV4Aviso(aviso) {
  return `Aviso — la forma de pago es 99 (Por definir): debe revisarse antes de que el Resumen la agrupe.`;
}

function mensajeV5(fallo) {
  return `Error — el total del complemento (${dinero(fallo.total)}) no cuadra con la suma de sus pagos (${dinero(fallo.sumaPagos)}): diferencia ${dinero(fallo.diferencia)}.`;
}

function mensajeV6(fallo) {
  return `Error — la fecha de pago (${fallo.fechaPago}) es posterior a la fecha del comprobante (${fallo.fechaComprobante}).`;
}

function mensajeV7(fallo) {
  return `Error — el UUID ${fallo.uuid} ya aparece en esta sesión: esta copia está duplicada y sus ${fallo.operaciones} ${plural(fallo.operaciones, "operación", "operaciones")} y ${fallo.documentos} ${plural(fallo.documentos, "documento", "documentos")} quedan excluidos de los conteos.`;
}

function mensajeV8(aviso) {
  if (aviso.motivo === "moneda-distinta-pago") {
    return `Aviso — la moneda del documento (${aviso.monedaDocumento}) es distinta de la del pago (${aviso.monedaPago}).`;
  }
  return `Aviso — la moneda del documento (${aviso.monedaDocumento}) es distinta de la de otros documentos del pago.`;
}

// Los hallazgos de una regla, en el orden de su resultado: primero
// sus fallos y luego sus avisos, cada uno con su fila exacta.
function hallazgosDeRegla(resultado) {
  const fallos = Array.isArray(resultado.fallos) ? resultado.fallos : [];
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];
  switch (resultado.regla) {
    case "V1":
      return fallos.map((fallo) =>
        crearHallazgo("V1", { tabla: "operaciones", id: fallo.operacionId }, mensajeV1(fallo)),
      );
    case "V2":
      return fallos.map((fallo) =>
        crearHallazgo("V2", { tabla: "documentos", id: fallo.documentoId }, mensajeV2(fallo)),
      );
    case "V3":
      return [
        ...fallos.map((fallo) =>
          crearHallazgo("V3", { tabla: "documentos", id: fallo.documentoId }, mensajeV3(fallo)),
        ),
        ...avisos.map((aviso) =>
          crearHallazgo("V3", { tabla: "documentos", id: aviso.documentoId }, mensajeV3Aviso(aviso)),
        ),
      ];
    case "V4":
      return [
        ...fallos.map((fallo) =>
          crearHallazgo("V4", { tabla: "operaciones", id: fallo.operacionId }, mensajeV4(fallo)),
        ),
        ...avisos.map((aviso) =>
          crearHallazgo("V4", { tabla: "operaciones", id: aviso.operacionId }, mensajeV4Aviso(aviso)),
        ),
      ];
    case "V5":
      return fallos.map((fallo) =>
        crearHallazgo("V5", { tabla: "complementos", id: fallo.complementoId }, mensajeV5(fallo)),
      );
    case "V6":
      return fallos.map((fallo) =>
        crearHallazgo("V6", { tabla: "operaciones", id: fallo.operacionId }, mensajeV6(fallo)),
      );
    case "V7":
      return fallos.map((fallo) =>
        crearHallazgo("V7", { tabla: "complementos", id: fallo.complementoId }, mensajeV7(fallo)),
      );
    case "V8":
      return avisos.map((aviso) =>
        crearHallazgo("V8", { tabla: "documentos", id: aviso.documentoId }, mensajeV8(aviso)),
      );
    default:
      return [];
  }
}

// Punto de análisis del motor: recibe el modelo ya parseado y devuelve
// la lista de hallazgos. Cada llamada devuelve una lista nueva y no toca
// el modelo que recibe. Los hallazgos salen en el orden numerado de las
// reglas (V1–V8), y dentro de cada regla en el orden de sus fallos y
// avisos: el mismo orden en que el panel presenta las validaciones.
// `config` es la misma de `computeValidationsPagos`: una regla
// desactivada no se juzga y no produce hallazgos, como en el panel.
export function analizarPagos(modelo, config = {}) {
  if (!esObjetoPlano(modelo)) {
    throw new TypeError(
      "analizarPagos espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
  const { reglas } = computeValidationsPagos(modelo, config);
  const hallazgos = [];
  for (const resultado of reglas) {
    hallazgos.push(...hallazgosDeRegla(resultado));
  }
  return hallazgos;
}
