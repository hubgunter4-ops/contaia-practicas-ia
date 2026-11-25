// Fase 2, Paso 12 — V1: la suma de documentos iguala el monto del pago.
//
// Numeración del plan: la V1 del plan es la regla "Monto del pago
// cuadra" del spec §9, que allí se numera V2; la V1 del spec
// ("Saldo insoluto correcto") es la V2 del plan y llega en el
// Paso 13. La correspondencia completa plan/spec vive en el README
// del módulo y en el documento del parche de este paso.
//
// Regla: por cada operación, la suma de ImpPagado de sus documentos
// debe igualar su Monto dentro de la tolerancia única de
// defaults.js (PAGOS_DEFAULTS.tolerancia). La regla señala la fila
// exacta con la diferencia exacta: cada fallo trae el id interno de
// la operación, su número visible, el monto, la suma de documentos
// y la diferencia. No se corrige nada: el dato del XML sigue siendo
// el que muestran Detalle y Registro; V1 solo marca.
//
// Presentación (formato de computeValidations, spec §9): el
// resultado dice si la regla aplica o no aplica, cuántas
// operaciones se juzgaron, cuántas cuadran y cuántas no. Una
// operación sin datos para juzgarla no es un error ni un acierto:
// se cuenta aparte como no verificable y no entra en el conteo de
// aplicables.
//
// Qué es "sin datos para juzgarla" (decisión documentada, no
// implícita):
// - Una operación sin documentos: no hay suma que juzgar. El
//   fixture trae dos pagos así (OP-2026-010A y OP-2026-010B): no
//   son errores de V1, son operaciones sin documentos que juzgar.
//   Marcarlas como error confundiría dos hallazgos distintos: que
//   un pago no tenga documentos es otra regla, no esta suma.
// - Una operación sin Monto, o con un ImpPagado ausente en uno de
//   sus documentos: la suma no se puede calcular, así que tampoco
//   se puede juzgar.
// - Un modelo sin operaciones juzgables: la regla no aplica.
//
// Los importes son dinero con dos decimales: la diferencia se
// redondea a centavos antes de juzgarla, para que el ruido binario
// de la coma flotante no convierta un descuadre exacto en otra
// cifra. El juicio usa la diferencia redondeada contra la
// tolerancia única de defaults.js.
//
// Solo V1 vive aquí en este paso: las V2–V8 son los Pasos 13–19,
// cada una con su función y su test, en este mismo archivo.
//
// Fase 2, Paso 13 — V2: saldo insoluto coherente (anterior menos
// pagado). Numeración del plan: la V2 del plan es la V1 del spec
// §9 ("Saldo insoluto correcto"). Por cada documento,
// ImpSaldoInsoluto del XML debe igualar ImpSaldoAnt menos ImpPagado
// dentro de la tolerancia única de defaults.js. La regla señala el
// documento exacto con su diferencia exacta: cada fallo trae el id
// interno del documento, su factura visible, los tres importes del
// XML, el insoluto esperado (Ant − Pagado) y la diferencia. No se
// corrige nada: el dato del XML sigue siendo el que muestra
// Detalle; V2 solo marca. Un documento sin ImpSaldoAnt, sin
// ImpPagado o sin ImpSaldoInsoluto no se puede juzgar: se cuenta
// aparte como no verificable, igual que hizo la V1 con las
// operaciones sin documentos.
//
// Solo V1 y V2 viven aquí en este paso: las V3–V8 son los Pasos
// 14–19, cada una con su función y su test, en este mismo archivo.
import { PAGOS_DEFAULTS } from "./defaults.js";

/**
 * Valida V1 sobre el modelo Pagos: por cada operación, la suma de
 * ImpPagado de sus documentos debe igualar su Monto dentro de la
 * tolerancia única de defaults.js.
 *
 * @param {{ operaciones: Array<{ id: number, complementoId: number,
 *   monto: number | null, numOperacion: string | null,
 *   documentos: Array<number> }>, documentos: Array<{ id: number,
 *   impPagado: number | null }> }} modelo el modelo construido por
 *   buildPagosModel (Fase 1, Paso 8, congelado en el Paso 10).
 * @returns {{ regla: "V1", aplica: boolean, operaciones: number,
 *   correctas: number, conError: number, noVerificables: number,
 *   fallos: Array<{ operacionId: number, complementoId: number | null,
 *   numOperacion: string | null, monto: number,
 *   sumaDocumentos: number, diferencia: number }> }} El resultado
 *   en el formato de computeValidations: `aplica` es falso cuando
 *   no hay operaciones juzgables; `operaciones` son solo las
 *   juzgadas; `fallos` trae una entrada por operación que no
 *   cuadra, con su diferencia exacta en centavos.
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `operaciones` y `documentos` como listas: eso es un error de
 *   uso del llamador, no un dato del lote.
 */
export function validarV1(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.documentos)
  ) {
    throw new TypeError(
      "validarV1 espera el modelo Pagos ({ operaciones, documentos }).",
    );
  }
  const documentosPorId = new Map(
    modelo.documentos.map((documento) => [documento?.id, documento]),
  );
  const fallos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const operacion of modelo.operaciones) {
    const monto = operacion?.monto ?? null;
    const ids = Array.isArray(operacion?.documentos)
      ? operacion.documentos
      : [];
    const importes = ids.map(
      (id) => documentosPorId.get(id)?.impPagado ?? null,
    );
    if (
      ids.length === 0
      || !Number.isFinite(monto)
      || importes.some((importe) => !Number.isFinite(importe))
    ) {
      noVerificables += 1;
      continue;
    }
    const suma = importes.reduce((total, importe) => total + importe, 0);
    const sumaDocumentos = Math.round(suma * 100) / 100;
    const diferencia = Math.round((sumaDocumentos - monto) * 100) / 100;
    if (Math.abs(diferencia) <= PAGOS_DEFAULTS.tolerancia) {
      correctas += 1;
    } else {
      fallos.push({
        operacionId: operacion.id,
        complementoId: operacion.complementoId ?? null,
        numOperacion: operacion.numOperacion ?? null,
        monto,
        sumaDocumentos,
        diferencia,
      });
    }
  }
  const operaciones = correctas + fallos.length;
  return {
    regla: "V1",
    aplica: operaciones > 0,
    operaciones,
    correctas,
    conError: fallos.length,
    noVerificables,
    fallos,
  };
}

/**
 * Valida V2 sobre el modelo Pagos: por cada documento, el
 * ImpSaldoInsoluto del XML debe igualar ImpSaldoAnt menos ImpPagado
 * dentro de la tolerancia única de defaults.js. El insoluto se toma
 * tal como viene en el XML, nunca se recalcula: esta regla es
 * justamente la comprobación de esa coherencia.
 *
 * @param {{ documentos: Array<{ id: number, operacionId: number,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, impSaldoAnt: number | null,
 *   impPagado: number | null, impSaldoInsoluto: number | null }> }}
 *   modelo el modelo construido por buildPagosModel (Fase 1, Paso 8,
 *   congelado en el Paso 10). Solo se leen sus documentos.
 * @returns {{ regla: "V2", aplica: boolean, documentos: number,
 *   correctas: number, conError: number, noVerificables: number,
 *   fallos: Array<{ documentoId: number, operacionId: number | null,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, impSaldoAnt: number, impPagado: number,
 *   impSaldoInsoluto: number, insolutoEsperado: number,
 *   diferencia: number }> }} El resultado en el formato de
 *   computeValidations: `aplica` es falso cuando no hay documentos
 *   juzgables; `documentos` son solo los juzgados; `fallos` trae una
 *   entrada por documento incoherente, con su diferencia exacta en
 *   centavos (insoluto del XML menos el esperado).
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `documentos` como lista: eso es un error de uso del llamador,
 *   no un dato del lote.
 */
export function validarV2(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.documentos)
  ) {
    throw new TypeError(
      "validarV2 espera el modelo Pagos ({ documentos }).",
    );
  }
  const fallos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const documento of modelo.documentos) {
    const impSaldoAnt = documento?.impSaldoAnt ?? null;
    const impPagado = documento?.impPagado ?? null;
    const impSaldoInsoluto = documento?.impSaldoInsoluto ?? null;
    if (
      !Number.isFinite(impSaldoAnt)
      || !Number.isFinite(impPagado)
      || !Number.isFinite(impSaldoInsoluto)
    ) {
      noVerificables += 1;
      continue;
    }
    const insolutoEsperado = Math.round((impSaldoAnt - impPagado) * 100) / 100;
    const diferencia = Math.round((impSaldoInsoluto - insolutoEsperado) * 100) / 100;
    if (Math.abs(diferencia) <= PAGOS_DEFAULTS.tolerancia) {
      correctas += 1;
    } else {
      fallos.push({
        documentoId: documento.id,
        operacionId: documento.operacionId ?? null,
        idDocumento: documento.idDocumento ?? null,
        serie: documento.serie ?? null,
        folio: documento.folio ?? null,
        impSaldoAnt,
        impPagado,
        impSaldoInsoluto,
        insolutoEsperado,
        diferencia,
      });
    }
  }
  const documentos = correctas + fallos.length;
  return {
    regla: "V2",
    aplica: documentos > 0,
    documentos,
    correctas,
    conError: fallos.length,
    noVerificables,
    fallos,
  };
}
