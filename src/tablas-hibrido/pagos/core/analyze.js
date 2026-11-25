// Sección 0, Función 2, Paso 3 — Reservar el punto de análisis en el motor.
//
// `analizarPagos(modelo)` recibe el modelo ya parseado (el que construye
// `buildPagosModel`) y devuelve los hallazgos como datos: una lista de
// `{ regla, fila, mensaje }`, donde `regla` es el id de la regla que
// produjo el hallazgo, `fila` es la referencia a la fila afectada y
// `mensaje` es el texto legible para el contador. Por ahora devuelve la
// lista vacía: este paso solo reserva el punto y fija el contrato, sin
// implementar ninguna regla.
//
// El análisis marca, nunca corrige solo: no hay pronóstico contable ni
// decisión automática sobre los datos. Su implementación real usa las
// validaciones V1–V8 de la Fase 2 (core/validations.js) y los umbrales
// de defaults.js (`umbralesAnomalia`), y Nora podrá consumir su salida
// después sin cambios de forma — por eso el contrato queda fijado aquí,
// antes de escribir ninguna regla.
//
// La forma del hallazgo la construye `crearHallazgo(regla, fila,
// mensaje)`: `fila` es `{ tabla, id }` con los ids internos del modelo
// (nunca UUID ni folio de texto), o `null` cuando el hallazgo es del
// modelo completo y no de una fila. La implementación real construirá
// sus hallazgos con esta función, así que la forma no puede derivar
// entre reglas.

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

// Punto de análisis del motor: recibe el modelo ya parseado y devuelve
// la lista de hallazgos. Por ahora, lista vacía: ninguna regla está
// implementada todavía. Cada llamada devuelve una lista nueva y no toca
// el modelo que recibe.
export function analizarPagos(modelo) {
  if (!esObjetoPlano(modelo)) {
    throw new TypeError(
      "analizarPagos espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
  return [];
}
