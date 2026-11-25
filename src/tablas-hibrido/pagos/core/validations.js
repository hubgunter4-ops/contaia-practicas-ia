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
