// Fase 1, Paso 8 — Construir complementos, operaciones y documentos.
//
// Crea core/model.js: recibe la salida del parser (parsePagosLote) y
// construye el modelo del contrato de la Sección 0: complementos (una
// fila por CFDI de pago), operaciones (una por subnodo Pago, enlazada
// a su complemento) y documentos (uno por DoctoRelacionado, enlazado
// a su operación), más el reporte de errores por archivo. Los enlaces
// son por índice interno generado aquí, no por UUID ni por folio de
// texto: dos facturas pueden compartir folio en series distintas y
// cruzarse, y un mismo documento puede cobrarse en varios pagos.
//
// NO SE CALCULA NADA en este paso: ni totales, ni estados, ni
// validaciones (eso es la Fase 2 y aggregate.js, Fase 4). El modelo
// es solo estructura: las tres tablas con sus enlaces, navegables en
// los dos sentidos — del padre a los hijos por su lista de ids, del
// hijo al padre por su id de padre.
//
// Decisiones (documentadas, no implícitas):
// - Los campos se copian tal cual los entrega el parser, sin
//   renombrarlos: el modelo no inventa nombres nuevos. Cada
//   complemento lleva además `archivo` (el nombre del XML del lote,
//   para rastrear cada cifra hasta su XML) y cada fila su `id`
//   interno y sus enlaces.
// - Los `id` son enteros secuenciales por tabla (0, 1, 2...), en el
//   orden de entrada, y solo son estables dentro de una construcción:
//   no son identidad persistente (eso es Supabase, Fase 3).
// - `errores` se pasa tal cual viene del parser (contrato de la
//   Sección 0: modelo más reporte de errores por archivo): un XML
//   malo no entra en ninguna tabla, pero tampoco se pierde.
// - Los resultados "no aplica" tampoco entran en las tablas: van a
//   `noAplica` con su `name` y su `motivo` (spec §7 paso 3: solo el
//   primer grupo entra al modelo; el resto se cuenta y se reporta
//   por tipo).
// - Un complemento sin pagos sigue siendo una fila de complementos
//   (con `operaciones: []`) y un pago sin documentos sigue siendo
//   una operación (con `documentos: []`): la ausencia no borra la
//   fila.

/**
 * Construye el modelo Pagos 2.0 a partir de la salida del parser.
 *
 * @param {{ resultados: Array<{ name: string } & ReturnType<import("./parser.js").parseComplementoPago>>, errores?: Array<{ name: string, code: string, message: string }> }} lote la salida de
 *   parsePagosLote: los resultados parseados (con su `name`) y los
 *   errores por archivo.
 * @returns {{ complementos: Array<{ id: number, archivo: string,
 *   uuid: string | null, fecha: string | null,
 *   rfcEmisor: string | null, rfcReceptor: string | null,
 *   total: number | null, operaciones: Array<number> }>,
 *   operaciones: Array<{ id: number, complementoId: number,
 *   fechaPago: string | null, formaPago: string | null,
 *   moneda: string | null, monto: number | null,
 *   numOperacion: string | null, rfcEmisorCtaOrd: string | null,
 *   nomBancoOrdExt: string | null, ctaOrdenante: string | null,
 *   rfcEmisorCtaBen: string | null, ctaBeneficiario: string | null,
 *   documentos: Array<number> }>,
 *   documentos: Array<{ id: number, operacionId: number,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, monedaDR: string | null,
 *   numParcialidad: number | null, impSaldoAnt: number | null,
 *   impPagado: number | null, impSaldoInsoluto: number | null }>,
 *   errores: Array<{ name: string, code: string, message: string }>,
 *   noAplica: Array<{ name: string, motivo: string }> }}
 *   Las tres tablas en el orden de entrada, con enlaces por índice
 *   interno: cada operación lleva su `complementoId` y cada
 *   complemento su lista `operaciones`; cada documento lleva su
 *   `operacionId` y cada operación su lista `documentos`. `errores`
 *   es el mismo reporte del parser, sin tocar; `noAplica` trae un
 *   elemento por cada resultado `{ aplica: false }` con su motivo.
 *   Sin totales, sin estados y sin validaciones: eso no es de este
 *   paso.
 * @throws {TypeError} si `lote` no es un objeto, si `resultados` no
 *   es una lista, si `errores` está presente y no es una lista, o si
 *   un resultado no trae `aplica` booleano: eso es un error de uso
 *   del llamador, no un dato del lote.
 */
export function buildPagosModel(lote) {
  if (!lote || typeof lote !== "object" || !Array.isArray(lote.resultados)) {
    throw new TypeError(
      "buildPagosModel espera la salida de parsePagosLote ({ resultados, errores }).",
    );
  }
  const errores = lote.errores === undefined ? [] : lote.errores;
  if (!Array.isArray(errores)) {
    throw new TypeError("buildPagosModel espera errores como lista (o ausente).");
  }
  const complementos = [];
  const operaciones = [];
  const documentos = [];
  const noAplica = [];
  for (const resultado of lote.resultados) {
    const name = resultado && typeof resultado.name === "string" ? resultado.name : "";
    if (resultado && resultado.aplica === false) {
      noAplica.push({ name, motivo: resultado.motivo });
      continue;
    }
    if (!resultado || resultado.aplica !== true) {
      throw new TypeError(
        "buildPagosModel espera resultados del parser con aplica booleano.",
      );
    }
    const complementoId = complementos.length;
    const operacionIds = [];
    const pagos = Array.isArray(resultado.pagos) ? resultado.pagos : [];
    for (const pago of pagos) {
      const operacionId = operaciones.length;
      const documentoIds = [];
      const doctos = pago && Array.isArray(pago.documentos) ? pago.documentos : [];
      for (const docto of doctos) {
        const documentoId = documentos.length;
        documentos.push({
          id: documentoId,
          operacionId,
          idDocumento: docto?.idDocumento ?? null,
          serie: docto?.serie ?? null,
          folio: docto?.folio ?? null,
          monedaDR: docto?.monedaDR ?? null,
          numParcialidad: docto?.numParcialidad ?? null,
          impSaldoAnt: docto?.impSaldoAnt ?? null,
          impPagado: docto?.impPagado ?? null,
          impSaldoInsoluto: docto?.impSaldoInsoluto ?? null,
        });
        documentoIds.push(documentoId);
      }
      operaciones.push({
        id: operacionId,
        complementoId,
        fechaPago: pago?.fechaPago ?? null,
        formaPago: pago?.formaPago ?? null,
        moneda: pago?.moneda ?? null,
        monto: pago?.monto ?? null,
        numOperacion: pago?.numOperacion ?? null,
        rfcEmisorCtaOrd: pago?.rfcEmisorCtaOrd ?? null,
        nomBancoOrdExt: pago?.nomBancoOrdExt ?? null,
        ctaOrdenante: pago?.ctaOrdenante ?? null,
        rfcEmisorCtaBen: pago?.rfcEmisorCtaBen ?? null,
        ctaBeneficiario: pago?.ctaBeneficiario ?? null,
        documentos: documentoIds,
      });
      operacionIds.push(operacionId);
    }
    complementos.push({
      id: complementoId,
      archivo: name,
      uuid: resultado.uuid ?? null,
      fecha: resultado.fecha ?? null,
      rfcEmisor: resultado.rfcEmisor ?? null,
      rfcReceptor: resultado.rfcReceptor ?? null,
      total: resultado.total ?? null,
      operaciones: operacionIds,
    });
  }
  return { complementos, operaciones, documentos, errores, noAplica };
}
