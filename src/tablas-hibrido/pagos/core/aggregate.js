// Fase 4, Paso 1 — KPIs del Resumen como funciones puras.
//
// `aggregate.js` es el ÚNICO sitio donde se totaliza: el Resumen en
// pantalla, el Excel y Nora leen estos números de aquí, nunca de un
// cálculo propio (plan, Fase 4, Paso 1; puerta de la fase: ningún
// número del Resumen va como valor pegado en el Excel). Cada KPI es
// una función pequeña y pura sobre el modelo congelado de la Fase 1
// (Paso 10): recibe el modelo, no lo muta y devuelve su número.
//
// Dos reglas del modelo y de las validaciones se aplican aquí,
// porque el Resumen no puede contar distinto de lo que la
// validación marca:
//
// - Duplicados (V7, Fase 2, Paso 18): el mismo UUID de complemento
//   no puede aparecer dos veces en la misma sesión; se conserva la
//   primera copia y la segunda se excluye de los conteos. La
//   agrupación es la misma de `validarV7` (la clave es el UUID en
//   minúsculas; un UUID nulo o vacío nunca es duplicado de otro).
//   La exclusión vive aquí porque V7 solo marca: quien totaliza es
//   aggregate.js.
// - Monedas (V8, Fase 2, Paso 19; spec §7 y §8): nunca se suman
//   dólares con pesos y no hay conversión. `totalPagado` es un solo
//   número solo cuando todas las operaciones con importe comparten
//   una única moneda; con dos o más monedas (o un importe sin
//   moneda conocida) es null y el Resumen muestra los totales por
//   moneda (`totalPagadoPorMoneda`).
//
// Aritmética exacta: cada importe se pasa a centavos enteros con la
// regla de redondeo de `normalize.js` y se suma como entero; el
// total se devuelve con `redondearADosDecimales`. Un importe que el
// modelo no trae (null) no se suma ni se inventa: la operación
// sigue contando como operación, pero su importe no entra en ningún
// total. Con el modelo vacío, todos los KPI son cero, como ordena
// el plan (cero de conteo, no importe inventado: no hay importes
// que sumar).
//
// Lo que este archivo NO hace:
// - No valida (eso es `validations.js`, Fase 2) ni deriva estados
//   (eso es `model.js`, Fase 1, Paso 9): lee el `estado` que el
//   modelo ya trae.
// - No agrupa por forma de pago: eso es el Paso 2 de esta fase, que
//   añade la distribución sobre estas mismas funciones.
// - No lee rutas, ni Supabase, ni la vista: recibe el modelo (o el
//   subconjunto que le pase quien lo llame) y devuelve números.

import { redondearADosDecimales } from "./normalize.js";

/**
 * Separa los complementos duplicados de un modelo Pagos, con la
 * misma regla de V7 (`validarV7`): la primera copia de cada UUID
 * se conserva y cada copia posterior se excluye, con sus
 * operaciones y sus documentos. Un UUID nulo o vacío nunca es
 * duplicado de otro (V7 no lo puede juzgar y el UNIQUE de la base
 * tampoco une nulos).
 *
 * @param {{ complementos: Array<{ id: number, uuid: string | null,
 *   archivo: string | null, operaciones: Array<number> }>,
 *   operaciones: Array<{ id: number, complementoId: number,
 *   documentos: Array<number> }>,
 *   documentos: Array<{ id: number, operacionId: number }>,
 *   errores?: Array, noAplica?: Array }} modelo el modelo
 *   construido por buildPagosModel (Fase 1, Paso 8, congelado en
 *   el Paso 10).
 * @returns {{ modelo: { complementos: Array, operaciones: Array,
 *   documentos: Array, errores: Array, noAplica: Array },
 *   excluidos: Array<{ complementoId: number, uuid: string | null,
 *   archivo: string | null }> }} El modelo sin las copias
 *   duplicadas (las tres tablas filtradas; los ids internos y las
 *   listas de enlaces no cambian, porque la exclusión es por
 *   complemento y un complemento conservado conserva todas sus
 *   operaciones) y la lista de copias excluidas, en orden de
 *   entrada, con los mismos campos que el fallo de V7. El modelo
 *   de entrada no se muta.
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `complementos`, `operaciones` y `documentos` como listas: eso
 *   es un error de uso del llamador, no un dato del lote.
 */
export function excluirDuplicados(modelo) {
  validarModelo(modelo);
  const vistos = new Set();
  const conservados = [];
  const excluidos = [];
  for (const complemento of modelo.complementos) {
    const uuid = complemento?.uuid ?? null;
    if (uuid === null || uuid === "") {
      conservados.push(complemento);
      continue;
    }
    const clave = String(uuid).toLowerCase();
    if (vistos.has(clave)) {
      excluidos.push({
        complementoId: complemento.id,
        uuid: complemento.uuid,
        archivo: complemento.archivo ?? null,
      });
      continue;
    }
    vistos.add(clave);
    conservados.push(complemento);
  }
  const idsConservados = new Set(conservados.map((c) => c?.id));
  const operaciones = modelo.operaciones.filter((operacion) =>
    idsConservados.has(operacion?.complementoId),
  );
  const idsOperaciones = new Set(operaciones.map((o) => o?.id));
  const documentos = modelo.documentos.filter((documento) =>
    idsOperaciones.has(documento?.operacionId),
  );
  return {
    modelo: {
      complementos: [...conservados],
      operaciones: [...operaciones],
      documentos: [...documentos],
      errores: Array.isArray(modelo.errores) ? [...modelo.errores] : [],
      noAplica: Array.isArray(modelo.noAplica) ? [...modelo.noAplica] : [],
    },
    excluidos,
  };
}

/**
 * Número de complementos de la sesión, sin contar las copias
 * duplicadas que V7 excluye (se conserva solo la primera copia
 * de cada UUID).
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} complementos conservados (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarComplementos(modelo) {
  return excluirDuplicados(modelo).modelo.complementos.length;
}

/**
 * Número de CFDI relacionados únicos de la sesión: IdDocumento
 * distintos entre los documentos conservados. Dos parcialidades
 * de la misma factura son dos documentos de un solo CFDI, así que
 * este KPI es distinto del conteo de documentos (spec §8, Vista 1:
 * "CFDI relacionados unicos"). Un documento sin IdDocumento no es
 * un CFDI y no se cuenta.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} CFDI relacionados únicos (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarCfdiRelacionados(modelo) {
  const { modelo: sinDuplicados } = excluirDuplicados(modelo);
  const vistos = new Set();
  for (const documento of sinDuplicados.documentos) {
    const id = documento?.idDocumento ?? null;
    if (id === null || id === "") continue;
    vistos.add(String(id));
  }
  return vistos.size;
}

/**
 * Número de operaciones de pago de la sesión (nodos Pago de los
 * complementos conservados; spec §7: el conteo de KPIs se define
 * sobre nodos, no sobre archivos).
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} operaciones conservadas (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarOperaciones(modelo) {
  return excluirDuplicados(modelo).modelo.operaciones.length;
}

/**
 * Número de documentos relacionados (nodos DoctoRelacionado) de
 * la sesión, de las operaciones conservadas.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} documentos conservados (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarDocumentos(modelo) {
  return excluirDuplicados(modelo).modelo.documentos.length;
}

/**
 * Total pagado de la sesión, en la única moneda de sus
 * operaciones con importe. Es un solo número solo cuando todas
 * las operaciones conservadas con importe comparten una única
 * moneda; con dos o más monedas es null (nunca se suman dólares
 * con pesos: spec §7, V8), y también es null si algún importe no
 * trae moneda conocida (no se inventa que es de la moneda de los
 * demás). Los importes sin dato (monto null) no se suman.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number | null} el total a dos decimales (0 con el
 *   modelo vacío o sin importes), o null si el total no se puede
 *   expresar en una sola moneda.
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function totalPagado(modelo) {
  const porMoneda = totalPagadoPorMoneda(modelo);
  const monedas = Object.keys(porMoneda);
  const { modelo: sinDuplicados } = excluirDuplicados(modelo);
  const sinMoneda = sinDuplicados.operaciones.some(
    (operacion) =>
      esImporte(operacion?.monto) && claveMoneda(operacion?.moneda) === null,
  );
  if (sinMoneda || monedas.length > 1) return null;
  if (monedas.length === 0) return 0;
  return porMoneda[monedas[0]];
}

/**
 * Total pagado por moneda de la sesión: un importe por cada moneda
 * presente entre las operaciones conservadas con importe. La clave
 * es la moneda en mayúsculas (la caja es presentación, no
 * identidad: V8 ya compara monedas sin distinguir mayúsculas).
 * Un importe sin moneda conocida no entra en ninguna moneda.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {{ [moneda: string]: number }} importes por moneda, a
 *   dos decimales ({} con el modelo vacío o sin importes).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function totalPagadoPorMoneda(modelo) {
  const { modelo: sinDuplicados } = excluirDuplicados(modelo);
  const centavosPorMoneda = {};
  for (const operacion of sinDuplicados.operaciones) {
    if (!esImporte(operacion?.monto)) continue;
    const moneda = claveMoneda(operacion?.moneda);
    if (moneda === null) continue;
    centavosPorMoneda[moneda] ??= 0;
    centavosPorMoneda[moneda] += aCentavos(operacion.monto);
  }
  const totales = {};
  for (const [moneda, centavos] of Object.entries(centavosPorMoneda)) {
    totales[moneda] = deCentavos(centavos);
  }
  return totales;
}

/**
 * Documentos liquidados de la sesión: los que el modelo trae con
 * `estado: "liquidado"` (insoluto cero dentro de la tolerancia
 * única, Fase 1, Paso 9). Un documento sin estado (insoluto
 * ausente) no se cuenta ni aquí ni en con saldo.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} documentos liquidados (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarDocumentosLiquidados(modelo) {
  const { modelo: sinDuplicados } = excluirDuplicados(modelo);
  let liquidados = 0;
  for (const documento of sinDuplicados.documentos) {
    if (documento?.estado === "liquidado") liquidados += 1;
  }
  return liquidados;
}

/**
 * Documentos con saldo de la sesión: los que el modelo trae con
 * `estado: "con saldo"` (insoluto fuera de la tolerancia única,
 * Fase 1, Paso 9). Un documento sin estado (insoluto ausente) no
 * se cuenta ni aquí ni en liquidados.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {number} documentos con saldo (0 con el modelo vacío).
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function contarDocumentosConSaldo(modelo) {
  const { modelo: sinDuplicados } = excluirDuplicados(modelo);
  let conSaldo = 0;
  for (const documento of sinDuplicados.documentos) {
    if (documento?.estado === "con saldo") conSaldo += 1;
  }
  return conSaldo;
}

/**
 * El Resumen de la sesión: los siete KPI del plan (Fase 4,
 * Paso 1) en un solo objeto, más los totales por moneda y el
 * conteo de duplicados excluidos para que la exclusión de V7 se
 * vea en el Resumen y no solo en el panel de validaciones. Es la
 * salida que la ruta GET /api/pagos/resumen (Paso 3) devuelve tal
 * cual, y la que la vista Resumen (Paso 4) y el Excel (Pasos 6–9)
 * consumen.
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo Pagos.
 * @returns {{ complementos: number, cfdiRelacionados: number,
 *   operaciones: number, documentos: number,
 *   totalPagado: number | null,
 *   totalPagadoPorMoneda: { [moneda: string]: number },
 *   liquidados: number, conSaldo: number,
 *   duplicadosExcluidos: number }} Los KPI: conteos sobre los
 *   datos conservados (sin duplicados), `totalPagado` en la única
 *   moneda o null si hay más de una (o un importe sin moneda), y
 *   `duplicadosExcluidos` con las copias posteriores que V7
 *   apartó de los conteos.
 * @throws {TypeError} si `modelo` no es un objeto o no trae las
 *   tres tablas como listas.
 */
export function resumenPagos(modelo) {
  const { excluidos } = excluirDuplicados(modelo);
  return {
    complementos: contarComplementos(modelo),
    cfdiRelacionados: contarCfdiRelacionados(modelo),
    operaciones: contarOperaciones(modelo),
    documentos: contarDocumentos(modelo),
    totalPagado: totalPagado(modelo),
    totalPagadoPorMoneda: totalPagadoPorMoneda(modelo),
    liquidados: contarDocumentosLiquidados(modelo),
    conSaldo: contarDocumentosConSaldo(modelo),
    duplicadosExcluidos: excluidos.length,
  };
}

// ¿Es este valor un importe sumable? Solo un número finito: null,
// undefined, NaN e Infinity no son importes (el parser los deja en
// null) y no se suman ni se inventan.
function esImporte(valor) {
  return typeof valor === "number" && Number.isFinite(valor);
}

// La clave de una moneda para agrupar totales: sin espacios y en
// mayúsculas (la caja es presentación, no identidad). null cuando
// no hay moneda conocida.
function claveMoneda(moneda) {
  if (typeof moneda !== "string") return null;
  const clave = moneda.trim().toUpperCase();
  return clave === "" ? null : clave;
}

// Un importe a centavos enteros, con la regla de redondeo del
// motor (`redondearADosDecimales`, aritmética exacta sobre el
// texto decimal): el modelo trae los importes ya a dos decimales,
// así que el redondeo no mueve nada y la suma de enteros no
// deriva con el flotante (0.07 + 0.07 + 0.07 = 0.21, no
// 0.21000000000000002).
function aCentavos(monto) {
  return Math.round(redondearADosDecimales(monto) * 100);
}

// Centavos enteros a importe a dos decimales, sin -0.
function deCentavos(centavos) {
  return redondearADosDecimales(centavos / 100);
}

// La forma mínima del modelo que aggregate.js necesita: las tres
// tablas como listas. Igual que validarV7, un modelo mal formado
// es un error de uso del llamador, no un dato del lote.
function validarModelo(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.complementos)
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.documentos)
  ) {
    throw new TypeError(
      "aggregate.js espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
}
