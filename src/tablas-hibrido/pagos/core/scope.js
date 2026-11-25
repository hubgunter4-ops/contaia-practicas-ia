// Sección 0, Función 6, Paso 7 — Filtro de alcance como función pura.
//
// `aplicarAlcance(modelo, alcance)` recibe el modelo ya parseado (el
// que construye `buildPagosModel`) y un alcance, y devuelve el
// subconjunto exacto del modelo dentro de ese alcance, con la misma
// forma del modelo (`{ complementos, operaciones, documentos, errores,
// noAplica }`). Es la pieza que Nora usará en la Fase 5 para responder
// solo sobre lo seleccionado: el alcance se aplica sobre los datos
// antes de que ella los reciba, nunca "en el prompt", así que no puede
// responder con datos de otra factura ni de otra sesión.
//
// Un alcance es una de estas tres formas:
// - `{ tipo: "sesion" }`: toda la sesión, el modelo completo.
// - `{ tipo: "factura", idDocumento }`: una factura por su
//   IdDocumento (el texto del XML, comparación exacta): sus
//   documentos, sus operaciones y los complementos que las contienen.
// - `{ tipo: "filas", tabla, desde, hasta }`: las filas de una tabla
//   (`"complementos"`, `"operaciones"` o `"documentos"`) con id
//   interno en [desde, hasta] (ambos incluidos), más las filas
//   enlazadas de las otras dos tablas.
//
// El subconjunto es siempre un modelo válido por sí solo: las filas
// conservan sus ids internos (no se renumeran, para que las
// referencias `{ tabla, id }` de los hallazgos sigan valiendo) y las
// listas de enlaces (`operaciones` de un complemento, `documentos` de
// una operación) solo mencionan filas presentes en el subconjunto, sin
// referencias colgando. Las filas se copian: mutar el resultado no
// toca el modelo original, y el modelo original nunca se muta.
//
// Corrección funcional respecto al plan: el plan dice que el alcance
// por factura "devuelve solo sus documentos y operaciones", pero un
// subconjunto con operaciones cuyo `complementoId` apunta a un
// complemento ausente no es un modelo válido (y se pierde la
// identidad de la factura, el UUID del complemento). El subconjunto
// trae también los complementos que contienen esas operaciones, con
// sus listas de enlaces recortadas a lo seleccionado. Lo mismo vale
// para el alcance por filas: la selección de una tabla arrastra sus
// filas enlazadas en las otras dos.
//
// `errores` y `noAplica` son reportes de carga de la sesión (por
// archivo), no filas del modelo: solo el alcance de sesión los
// conserva. Un alcance más estrecho los devuelve vacíos, porque un
// error nombra un archivo fuera del alcance y Nora no debe verlo.
//
// Lo que `scope.js` NO hace: no toca a Nora (eso es la Fase 5) ni
// crea ninguna interfaz de selección; no valida importes ni saldos
// (eso son las validaciones V1–V8, Fase 2) ni recalcula ningún
// insoluto; no decide qué alcance usar, solo lo aplica.

const TABLAS_MODELO = ["complementos", "operaciones", "documentos"];

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Valida que el valor sea el modelo Pagos: objeto plano con las tres
// tablas como listas. `errores` y `noAplica` son opcionales aquí: si
// faltan se tratan como listas vacías, como hace `buildPagosModel`
// con `errores`.
function exigirModelo(modelo) {
  if (!esObjetoPlano(modelo)) {
    throw new TypeError(
      "aplicarAlcance espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
  for (const tabla of TABLAS_MODELO) {
    if (!Array.isArray(modelo[tabla])) {
      throw new TypeError(
        `aplicarAlcance espera el modelo Pagos con la tabla "${tabla}" como lista.`,
      );
    }
  }
  for (const lista of ["errores", "noAplica"]) {
    if (modelo[lista] !== undefined && !Array.isArray(modelo[lista])) {
      throw new TypeError(
        `aplicarAlcance espera "${lista}" como lista (o ausente).`,
      );
    }
  }
}

// Valida el alcance y devuelve su forma normalizada: el tipo y los
// datos que cada tipo necesita. Un alcance mal formado es un error de
// uso del llamador (TypeError), nunca un subconjunto vacío silencioso:
// un `tipo` con una errata o un `idDocumento` ausente no debe parecer
// "alcance vacío".
function exigirAlcance(alcance) {
  if (!esObjetoPlano(alcance) || typeof alcance.tipo !== "string") {
    throw new TypeError(
      'aplicarAlcance espera un alcance como { tipo: "sesion" | "factura" | "filas", ... }.',
    );
  }
  if (alcance.tipo === "sesion") {
    return { tipo: "sesion" };
  }
  if (alcance.tipo === "factura") {
    if (
      typeof alcance.idDocumento !== "string" ||
      alcance.idDocumento === ""
    ) {
      throw new TypeError(
        'aplicarAlcance espera un alcance por factura con `idDocumento` como texto no vacío (el IdDocumento del XML).',
      );
    }
    return { tipo: "factura", idDocumento: alcance.idDocumento };
  }
  if (alcance.tipo === "filas") {
    if (!TABLAS_MODELO.includes(alcance.tabla)) {
      throw new TypeError(
        'aplicarAlcance espera un alcance por filas con `tabla` en ("complementos", "operaciones", "documentos").',
      );
    }
    if (
      !Number.isInteger(alcance.desde) ||
      alcance.desde < 0 ||
      !Number.isInteger(alcance.hasta) ||
      alcance.hasta < alcance.desde
    ) {
      throw new TypeError(
        "aplicarAlcance espera un alcance por filas con `desde` y `hasta` como enteros desde 0 y `desde` <= `hasta`.",
      );
    }
    return {
      tipo: "filas",
      tabla: alcance.tabla,
      desde: alcance.desde,
      hasta: alcance.hasta,
    };
  }
  throw new TypeError(
    `aplicarAlcance no conoce el alcance "${alcance.tipo}": usa "sesion", "factura" o "filas".`,
  );
}

// Copia una fila y, cuando la fila trae una lista de enlaces, la
// recorta a los ids presentes en el subconjunto: el resultado nunca
// menciona una fila que no trae.
function copiarFila(fila, enlacesPresentes) {
  const copia = { ...fila };
  if (Array.isArray(fila.operaciones)) {
    copia.operaciones = fila.operaciones.filter((id) =>
      enlacesPresentes.operaciones.has(id),
    );
  }
  if (Array.isArray(fila.documentos)) {
    copia.documentos = fila.documentos.filter((id) =>
      enlacesPresentes.documentos.has(id),
    );
  }
  return copia;
}

/**
 * Devuelve el subconjunto del modelo dentro del alcance, con la misma
 * forma del modelo y sin mutar el original.
 *
 * @param {{ complementos: Array, operaciones: Array, documentos: Array,
 *   errores?: Array, noAplica?: Array }} modelo el modelo Pagos que
 *   construye `buildPagosModel`.
 * @param {{ tipo: "sesion" } | { tipo: "factura", idDocumento: string } |
 *   { tipo: "filas", tabla: "complementos" | "operaciones" | "documentos",
 *   desde: number, hasta: number }} alcance el alcance a aplicar:
 *   toda la sesión, una factura por IdDocumento, o las filas de una
 *   tabla con id en [desde, hasta].
 * @returns {{ complementos: Array, operaciones: Array, documentos: Array,
 *   errores: Array, noAplica: Array }} el subconjunto exacto: las
 *   filas seleccionadas más sus filas enlazadas (toda operación trae
 *   su complemento y todo documento su operación), con los ids
 *   internos originales y sin referencias colgando. Un alcance que no
 *   casa con nada devuelve las tres tablas vacías, sin error.
 *   `errores` y `noAplica` solo se conservan con el alcance de
 *   sesión; con un alcance más estrecho vuelven vacíos.
 * @throws {TypeError} si el modelo no trae las tres tablas como
 *   listas o si el alcance está mal formado.
 */
export function aplicarAlcance(modelo, alcance) {
  exigirModelo(modelo);
  const alcanceValido = exigirAlcance(alcance);

  const complementosSel = new Set();
  const operacionesSel = new Set();
  const documentosSel = new Set();

  if (alcanceValido.tipo === "sesion") {
    for (const fila of modelo.complementos) complementosSel.add(fila.id);
    for (const fila of modelo.operaciones) operacionesSel.add(fila.id);
    for (const fila of modelo.documentos) documentosSel.add(fila.id);
  } else if (alcanceValido.tipo === "factura") {
    for (const fila of modelo.documentos) {
      if (fila.idDocumento === alcanceValido.idDocumento) {
        documentosSel.add(fila.id);
      }
    }
    for (const fila of modelo.operaciones) {
      if (
        Array.isArray(fila.documentos) &&
        fila.documentos.some((id) => documentosSel.has(id))
      ) {
        operacionesSel.add(fila.id);
      }
    }
    for (const fila of modelo.operaciones) {
      if (operacionesSel.has(fila.id)) {
        complementosSel.add(fila.complementoId);
      }
    }
  } else {
    const { tabla, desde, hasta } = alcanceValido;
    if (tabla === "complementos") {
      for (const fila of modelo.complementos) {
        if (fila.id >= desde && fila.id <= hasta) complementosSel.add(fila.id);
      }
      for (const fila of modelo.operaciones) {
        if (complementosSel.has(fila.complementoId)) operacionesSel.add(fila.id);
      }
      for (const fila of modelo.documentos) {
        if (operacionesSel.has(fila.operacionId)) documentosSel.add(fila.id);
      }
    } else if (tabla === "operaciones") {
      for (const fila of modelo.operaciones) {
        if (fila.id >= desde && fila.id <= hasta) operacionesSel.add(fila.id);
      }
      for (const fila of modelo.operaciones) {
        if (operacionesSel.has(fila.id)) {
          complementosSel.add(fila.complementoId);
        }
      }
      for (const fila of modelo.documentos) {
        if (operacionesSel.has(fila.operacionId)) documentosSel.add(fila.id);
      }
    } else {
      for (const fila of modelo.documentos) {
        if (fila.id >= desde && fila.id <= hasta) documentosSel.add(fila.id);
      }
      for (const fila of modelo.operaciones) {
        if (
          Array.isArray(fila.documentos) &&
          fila.documentos.some((id) => documentosSel.has(id))
        ) {
          operacionesSel.add(fila.id);
        }
      }
      for (const fila of modelo.operaciones) {
        if (operacionesSel.has(fila.id)) {
          complementosSel.add(fila.complementoId);
        }
      }
    }
  }

  const presentes = {
    complementos: complementosSel,
    operaciones: operacionesSel,
    documentos: documentosSel,
  };
  const complementos = modelo.complementos
    .filter((fila) => complementosSel.has(fila.id))
    .map((fila) => copiarFila(fila, presentes));
  const operaciones = modelo.operaciones
    .filter((fila) => operacionesSel.has(fila.id))
    .map((fila) => copiarFila(fila, presentes));
  const documentos = modelo.documentos
    .filter((fila) => documentosSel.has(fila.id))
    .map((fila) => copiarFila(fila, presentes));

  // `errores` y `noAplica` son reportes de carga de la sesión, no
  // filas: solo el alcance completo los conserva.
  const esSesion = alcanceValido.tipo === "sesion";
  return {
    complementos,
    operaciones,
    documentos,
    errores: esSesion ? [...(modelo.errores ?? [])] : [],
    noAplica: esSesion ? [...(modelo.noAplica ?? [])] : [],
  };
}
