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
// Fase 2, Paso 14 — V3: parcialidades secuenciales sin saltos.
// Numeración del plan: la V3 del plan es la V3 del spec §9
// ("Parcialidad secuencial"), misma numeración en ambos. Por cada
// IdDocumento, las parcialidades dentro de la sesión deben ser
// 1, 2, 3... sin saltos ni repetidos, y el saldo anterior de cada
// una debe continuar el insoluto de la anterior cuando ambas están
// en la sesión. La regla señala el documento exacto: cada fallo
// trae el id interno del documento, su factura visible, su
// parcialidad, la parcialidad esperada y su motivo ("repetida",
// "salto" o "saldo-anterior"); cada aviso trae lo mismo para la
// secuencia que empieza después de la 1. No se corrige nada: el
// dato del XML sigue siendo el que muestra Detalle; V3 solo marca.
// Empezar después de la 1 es un aviso, no un error: la parcialidad
// que falta puede estar en otra sesión, y castigarla como error
// marcaría mal todo el trabajo por clasificaciones mensuales. Un
// documento sin IdDocumento, o sin una parcialidad entera positiva,
// no se puede juzgar: se cuenta aparte como no verificable, igual
// que hizo la V1 con las operaciones sin documentos y la V2 con
// los importes ausentes. La continuidad de saldos solo se juzga
// entre parcialidades consecutivas presentes en la sesión (n y
// n+1): si falta la intermedia, no hay par que juzgar; y si falta
// alguno de los dos importes, ese par se salta sin marcar nada, que
// un importe ausente ya es asunto de la V2.
//
// Fase 2, Paso 15 — V4: forma de pago dentro del catálogo SAT
// c_FormaPago. Numeración del plan: la V4 del plan es la V4 del
// spec §9 ("Forma de pago válida"), misma numeración en ambos. Por
// cada operación, su FormaDePagoP debe existir en el catálogo
// c_FormaPago versionado en el módulo (core/formas-pago.js): la
// clave "03" cuadra con su nombre, la clave "99" ("Por definir")
// es válida pero se marca como aviso (debe revisarse antes de que
// el Resumen la agrupe como una forma de pago más) y una clave
// fuera del catálogo es un error. La regla señala la operación
// exacta: cada fallo y cada aviso trae el id interno de la
// operación, su número visible, la clave y su nombre (null si la
// clave no existe). No se corrige nada: el dato del XML sigue
// siendo el que muestra Registro; V4 solo marca. Una operación sin
// forma de pago no se puede juzgar: se cuenta aparte como no
// verificable, igual que hizo la V1 con las operaciones sin
// documentos. La clave se juzga tal como viene del XML, sin
// rellenar ni recortar: "3" no es "03" y no está en el catálogo.
//
//
// Fase 2, Paso 17 — V6: fechas coherentes (el pago no precede a la
// factura). Numeración del plan: la V6 del plan es una regla de
// fechas que NO tiene contraparte en el spec §9: la V6 del spec
// ("UUIDs presentes y únicos") es otra regla con el mismo número;
// el plan cubre parte de ella en el Paso 18 (V7, UUID de
// complemento no duplicado en la sesión) y la V7 del spec (datos
// bancarios según forma) no tiene paso en la Fase 2 del plan. El
// plan es la autoridad de ejecución y su V6 es la que se
// implementa aquí; la correspondencia completa plan/spec vive en el
// README del módulo y en el documento del parche de este paso.
//
// Regla del plan, literal: la FechaPago de una operación no debe
// ser anterior a la fecha de emisión del documento que paga,
// cuando ambas fechas están en los datos cargados. La fecha de
// emisión de la factura (DoctoRelacionado) NO está en los datos
// cargados: el DoctoRelacionado no trae Fecha, el CFDI relacionado
// no se carga y el modelo congelado (Fase 1, Paso 10) no lleva
// fecha de factura; esa comparación queda como no verificable en
// esta fase, no se inventa. La única fecha de emisión en los datos
// cargados es la Fecha del complemento que documenta el pago
// (Comprobante/@Fecha), así que V6 juzga ese par: un comprobante
// no puede emitirse antes del pago que documenta; una FechaPago
// posterior a la Fecha de su complemento es el error. La dirección
// literal del plan (pago anterior a la fecha del documento =
// error) NO se aplica: en los datos cargados — incluido el fixture
// del propio plan, pagos del 5 al 14 de enero con comprobantes del
// 15 — todo pago real precede a su comprobante, así que aplicarla
// marcaría las 11 operaciones del fixture y todo dato real normal
// como error, que es justo el falso error que el plan ordena a V6
// evitar ("el contador dejaría de creer en todas las
// validaciones"). La desviación queda documentada aquí y en el
// parche para que Manuel decida: si quiere la regla literal contra
// la fecha de la factura, hace falta la fecha de la factura en el
// modelo (cambio al modelo congelado, con su test de congelación,
// o dato de Fase 3), en un paso posterior.
//
// La regla señala la operación exacta: cada fallo trae el id
// interno de la operación, su complemento, su número visible, su
// FechaPago y la Fecha del comprobante. No se corrige nada: el dato
// del XML sigue siendo el que muestra Registro; V6 solo marca.
// Una operación sin FechaPago, o con su complemento sin Fecha, o
// con una fecha que no se puede leer, no se puede juzgar: se cuenta
// aparte como no verificable, igual que hizo la V1 con las
// operaciones sin documentos. La comparación usa la marca de
// tiempo completa tal como viene del XML (FechaPago y Fecha llevan
// hora): el mismo instante es coherente; un segundo después del
// comprobante ya es error.
//
// Con el Paso 19, V1, V2, V3, V4, V5, V6, V7 y V8 viven aquí: la V8
// es la última validación (Paso 19); el panel completo de V1–V8 es
// el Paso 20.
//
// Fase 2, Paso 16 — V5: el total del complemento iguala la suma de
// sus pagos. Numeración del plan: la V5 del plan es la V5 del spec
// §9 ("Totales del complemento"), misma numeración en ambos. Por
// cada complemento, su total (MontoTotalPagos del nodo Totales)
// debe igualar la suma de los Monto de sus subnodos Pago dentro de
// la tolerancia única de defaults.js. La regla señala el
// complemento exacto: cada fallo trae el id interno del
// complemento, su UUID, su archivo, el total, la suma de sus pagos
// y la diferencia. El error se atribuye al nivel que lo comete: el
// descuadre se señala en el complemento, no en las operaciones, y
// solo se juzga dentro del mismo complemento, nunca con sumas
// cruzadas entre complementos. No se corrige nada: el dato del XML
// sigue siendo el que muestra Registro; V5 solo marca. Un
// complemento sin total, sin pagos, o con un pago sin Monto no se
// puede juzgar: se cuenta aparte como no verificable, igual que
// hizo la V1 con las operaciones sin documentos.
//
// Fase 2, Paso 18 — V7: UUID de complemento no duplicado en la
// sesión. Numeración del plan: la V7 del plan es parte de la V6
// del spec §9 ("UUIDs presentes y únicos"); el spec además pide
// formato UUID de uuidPago e IdDocumento, cosa que este paso NO
// juzga: solo la duplicidad del UUID de complemento dentro de la
// sesión. El plan es la autoridad de ejecución y su V7 es la que
// se implementa aquí. La correspondencia completa plan/spec vive
// en el README del módulo y en el documento del parche de este
// paso.
//
// Regla: el mismo UUID de complemento no puede aparecer dos veces
// en la misma sesión. Se conserva la primera copia (spec §7:
// "mismo uuidPago dos veces en el ZIP — se conserva el primero y
// se avisa") y cada copia posterior es un fallo: la regla señala
// el complemento exacto con su UUID, su archivo y cuántas
// operaciones y documentos trae la copia duplicada. La segunda
// copia queda excluida de los conteos: no se cuenta como
// complemento válido (las correctas son solo las primeras copias)
// y el bloque lo dice con sus conteos, para que no se sumen sus
// pagos como si fueran nuevos. El reporte de parseo (Paso 2)
// sigue contando el archivo como leído — el archivo sí se leyó;
// el contrato del Paso 2 cuenta cada archivo una sola vez como
// entrado, con error o no aplica, y un duplicado no es un archivo
// sin leer — y el modelo no se toca: V7 solo marca, como la V1,
// la V2, la V3, la V4, la V5 y la V6. La unicidad es por sesión:
// V7 juzga solo el modelo que recibe (la carga de una sesión), así
// que el mismo UUID en dos sesiones distintas no se marca: es la
// contraprueba del plan y el error que esta regla existe para
// evitar es justo el contrario, la deduplicación global por UUID
// (subir el mismo ZIP en la clasificación de febrero "perdería"
// pagos porque ya estaban en enero).
//
// Un UUID es un valor de 128 bits escrito en hexadecimal: la
// comparación ignora mayúsculas y minúsculas (la caja es
// presentación, no identidad) y juzga el resto tal como viene del
// XML, sin normalizar nada más. Un complemento sin UUID no se
// puede juzgar: se cuenta aparte como no verificable, igual que
// hizo la V1 con las operaciones sin documentos. V7 no usa
// tolerancia: los UUID se comparan exactos, no con
// PAGOS_DEFAULTS.tolerancia (que es de importes).
//
// Fase 2, Paso 19 — V8: monedas coherentes entre pago y documentos.
// Numeración del plan: la V8 del plan es la V8 del spec §9
// ("Moneda consistente"), misma numeración en ambos. Por cada
// documento, su MonedaDR debe ser coherente con la MonedaP de su
// pago: si un pago es en MXN, sus documentos en otra moneda se
// marcan para revisión, y si MonedaDR difiere entre documentos del
// mismo pago, también se marca.
//
// Las dos condiciones son avisos, no errores: un documento en otra
// moneda puede ser legítimo con tipo de cambio (el spec §9 acepta
// "MonedaDR igual a MonedaP o conversión con TipoCambio
// presente"), así que marcarlo como error castigaría datos
// correctos. El modelo no lleva TipoCambioP (Fase 1, Pasos 5 y 6:
// @TipoCambioP no se extrae), así que la conversión no se puede
// confirmar aquí: el aviso es la marca de revisión que el plan
// ordena ("deben verse"), y no se hace ninguna conversión de moneda
// en esta regla ni en esta fase. La regla señala el documento
// exacto: cada aviso trae el id interno del documento, su factura
// visible, la moneda del documento, la moneda del pago y su motivo
// ("moneda-distinta-pago" o "moneda-distinta-documentos"). No se
// corrige nada: el dato del XML sigue siendo el que muestra
// Detalle; V8 solo marca. Los importes no se tocan: sumar dólares
// como pesos es el error que esta regla existe para evitar, y
// convertirlos sería inventar un tipo de cambio que el XML no trae
// en el modelo.
//
// Un documento, un veredicto (como la V3): cada documento juzgado
// se cuenta una sola vez, correcta o con aviso. La diferencia
// entre documentos del mismo pago se juzga sobre el grupo: si los
// documentos de un pago van en más de una moneda, todos sus
// documentos con moneda llevan el aviso — también el que coincide
// con la moneda del pago, que es parte de la mezcla que el
// contador debe ver —, con el motivo "moneda-distinta-pago" cuando
// además difiere de la moneda del pago, que manda como motivo. Un
// documento sin moneda, o con su pago sin moneda y sin hermanos
// con los que discrepar, no se puede juzgar: se cuenta aparte como
// no verificable, igual que hizo la V1 con las operaciones sin
// documentos. La comparación ignora caja y espacios (un código de
// moneda es "MXN", no "mxn" ni " MXN "): la moneda que muestran el
// bloque y la fila es la original del XML, sin normalizar. V8 no
// usa tolerancia: las monedas se comparan exactas (salvo la caja),
// no con PAGOS_DEFAULTS.tolerancia (que es de importes).
//
// Con este paso, V1, V2, V3, V4, V5, V6, V7 y V8 viven aquí: la V8
// es la última validación (Paso 19); el panel completo de V1–V8 es
// el Paso 20, que añade computeValidationsPagos y
// primeraFilaAfectadaPagos abajo, sin tocar las ocho reglas.
import { PAGOS_DEFAULTS } from "./defaults.js";
import { nombreFormaPago } from "./formas-pago.js";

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

/**
 * Valida V3 sobre el modelo Pagos: por cada IdDocumento, las
 * parcialidades dentro de la sesión deben ser 1, 2, 3... sin saltos
 * ni repetidos, y el saldo anterior de cada parcialidad debe
 * continuar el insoluto de la anterior cuando ambas están en la
 * sesión. La continuidad de saldos se juzga con la tolerancia
 * única de defaults.js, como la V1 y la V2.
 *
 * Cada documento juzgado se cuenta una sola vez: con error, con
 * aviso o correcta. Un documento solo puede tener un fallo: si su
 * parcialidad está repetida, ese es su fallo y no se le juzga nada
 * más; si salta, ese es su fallo; si su saldo anterior no continúa
 * el insoluto de la parcialidad anterior, ese es su fallo. Empezar
 * después de la 1 es un aviso, no un error, y un documento con
 * aviso no se cuenta como correcta.
 *
 * @param {{ documentos: Array<{ id: number, operacionId: number,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, numParcialidad: number | null,
 *   impSaldoAnt: number | null, impSaldoInsoluto: number | null }> }}
 *   modelo el modelo construido por buildPagosModel (Fase 1, Paso 8,
 *   congelado en el Paso 10). Solo se leen sus documentos.
 * @returns {{ regla: "V3", aplica: boolean, documentos: number,
 *   correctas: number, conError: number, conAviso: number,
 *   noVerificables: number, fallos: Array<{ documentoId: number,
 *   operacionId: number | null, idDocumento: string | null,
 *   serie: string | null, folio: string | null,
 *   numParcialidad: number, numParcialidadEsperada: number | null,
 *   motivo: "repetida" | "salto" | "saldo-anterior",
 *   saldoAnt: number | null, insolutoAnterior: number | null,
 *   diferencia: number | null }>, avisos: Array<{ documentoId: number,
 *   operacionId: number | null, idDocumento: string | null,
 *   serie: string | null, folio: string | null,
 *   numParcialidad: number, numParcialidadEsperada: 1,
 *   motivo: "empieza-despues-de-1" }> }} El resultado en el formato
 *   de computeValidations: `aplica` es falso cuando no hay
 *   documentos juzgables; `documentos` son solo los juzgados
 *   (correctas + con error + con aviso); `fallos` trae una entrada
 *   por documento con error y `avisos` una por documento con aviso.
 *   En un fallo "salto", `numParcialidadEsperada` es la parcialidad
 *   que falta; en uno "saldo-anterior" es la propia parcialidad
 *   (la parcialidad está bien, lo que no cuadra es el saldo) y
 *   `saldoAnt`, `insolutoAnterior` y `diferencia` traen los
 *   importes del juicio en centavos; en uno "repetida" la esperada
 *   es null (no hay una única parcialidad que debería tener).
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `documentos` como lista: eso es un error de uso del llamador,
 *   no un dato del lote.
 */
export function validarV3(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.documentos)
  ) {
    throw new TypeError(
      "validarV3 espera el modelo Pagos ({ documentos }).",
    );
  }
  const fallos = [];
  const avisos = [];
  let correctas = 0;
  let noVerificables = 0;
  // La secuencia es por factura: se agrupa por IdDocumento, en el
  // orden en que aparece cada factura en el modelo.
  const grupos = new Map();
  for (const documento of modelo.documentos) {
    const clave = documento?.idDocumento ?? null;
    if (clave == null || clave === "") {
      noVerificables += 1;
      continue;
    }
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(documento);
  }
  for (const documentos of grupos.values()) {
    const juzgables = [];
    for (const documento of documentos) {
      const num = documento?.numParcialidad ?? null;
      if (!Number.isInteger(num) || num < 1) {
        noVerificables += 1;
        continue;
      }
      juzgables.push({ documento, num });
    }
    // Orden por parcialidad; Array.prototype.sort es estable, así
    // que dos documentos con la misma parcialidad mantienen el
    // orden del modelo (el del XML).
    juzgables.sort((a, b) => a.num - b.num);
    // La primera aparición de cada parcialidad es la canónica; las
    // demás son repetidas. La continuidad y los saltos se juzgan
    // solo sobre las canónicas, en orden.
    const vistos = new Map();
    const canonicos = [];
    const falloPorId = new Map();
    const avisoPorId = new Map();
    for (const { documento, num } of juzgables) {
      if (vistos.has(num)) {
        falloPorId.set(documento.id, {
          documentoId: documento.id,
          operacionId: documento.operacionId ?? null,
          idDocumento: documento.idDocumento ?? null,
          serie: documento.serie ?? null,
          folio: documento.folio ?? null,
          numParcialidad: num,
          numParcialidadEsperada: null,
          motivo: "repetida",
          saldoAnt: null,
          insolutoAnterior: null,
          diferencia: null,
        });
      } else {
        vistos.set(num, documento);
        canonicos.push({ documento, num });
      }
    }
    // Empezar después de la 1 es un aviso, no un error: la
    // parcialidad que falta puede estar en otra sesión.
    const primero = canonicos[0] || null;
    if (primero && primero.num > 1) {
      avisoPorId.set(primero.documento.id, {
        documentoId: primero.documento.id,
        operacionId: primero.documento.operacionId ?? null,
        idDocumento: primero.documento.idDocumento ?? null,
        serie: primero.documento.serie ?? null,
        folio: primero.documento.folio ?? null,
        numParcialidad: primero.num,
        numParcialidadEsperada: 1,
        motivo: "empieza-despues-de-1",
      });
    }
    for (let i = 1; i < canonicos.length; i += 1) {
      const { documento, num } = canonicos[i];
      const anterior = canonicos[i - 1];
      const esperado = anterior.num + 1;
      if (num !== esperado) {
        falloPorId.set(documento.id, {
          documentoId: documento.id,
          operacionId: documento.operacionId ?? null,
          idDocumento: documento.idDocumento ?? null,
          serie: documento.serie ?? null,
          folio: documento.folio ?? null,
          numParcialidad: num,
          numParcialidadEsperada: esperado,
          motivo: "salto",
          saldoAnt: null,
          insolutoAnterior: null,
          diferencia: null,
        });
        continue;
      }
      // Parcialidades consecutivas presentes en la sesión: el saldo
      // anterior de esta debe continuar el insoluto de la anterior.
      // Si falta alguno de los dos importes, ese par no se juzga.
      const saldoAnt = documento?.impSaldoAnt ?? null;
      const insolutoAnterior = anterior.documento?.impSaldoInsoluto ?? null;
      if (!Number.isFinite(saldoAnt) || !Number.isFinite(insolutoAnterior)) {
        continue;
      }
      const diferencia = Math.round((saldoAnt - insolutoAnterior) * 100) / 100;
      if (Math.abs(diferencia) > PAGOS_DEFAULTS.tolerancia) {
        falloPorId.set(documento.id, {
          documentoId: documento.id,
          operacionId: documento.operacionId ?? null,
          idDocumento: documento.idDocumento ?? null,
          serie: documento.serie ?? null,
          folio: documento.folio ?? null,
          numParcialidad: num,
          numParcialidadEsperada: num,
          motivo: "saldo-anterior",
          saldoAnt,
          insolutoAnterior,
          diferencia,
        });
      }
    }
    for (const { documento } of juzgables) {
      if (falloPorId.has(documento.id)) {
        fallos.push(falloPorId.get(documento.id));
      } else if (avisoPorId.has(documento.id)) {
        avisos.push(avisoPorId.get(documento.id));
      } else {
        correctas += 1;
      }
    }
  }
  const documentos = correctas + fallos.length + avisos.length;
  return {
    regla: "V3",
    aplica: documentos > 0,
    documentos,
    correctas,
    conError: fallos.length,
    conAviso: avisos.length,
    noVerificables,
    fallos,
    avisos,
  };
}

/**
 * Valida V4 sobre el modelo Pagos: por cada operación, su
 * FormaDePagoP debe existir en el catálogo SAT c_FormaPago
 * versionado en el módulo (core/formas-pago.js). La clave "99"
 * ("Por definir") existe en el catálogo y es válida, pero se marca
 * como aviso: debe revisarse antes de que el Resumen la agrupe.
 * Una clave fuera del catálogo es un error. La clave se juzga tal
 * como viene del XML, sin rellenar ni recortar.
 *
 * @param {{ operaciones: Array<{ id: number, complementoId: number,
 *   formaPago: string | number | null, numOperacion: string | null }> }}
 *   modelo el modelo construido por buildPagosModel (Fase 1, Paso 8,
 *   congelado en el Paso 10). Solo se leen sus operaciones.
 * @returns {{ regla: "V4", aplica: boolean, operaciones: number,
 *   correctas: number, conError: number, conAviso: number,
 *   noVerificables: number, fallos: Array<{ operacionId: number,
 *   complementoId: number | null, numOperacion: string | null,
 *   formaPago: string, nombre: null, motivo: "clave-inexistente" }>,
 *   avisos: Array<{ operacionId: number, complementoId: number | null,
 *   numOperacion: string | null, formaPago: "99",
 *   nombre: "Por definir", motivo: "por-definir" }> }} El resultado
 *   en el formato de computeValidations: `aplica` es falso cuando
 *   no hay operaciones juzgables; `operaciones` son solo las
 *   juzgadas (correctas + con error + con aviso); `fallos` trae una
 *   entrada por operación con clave fuera del catálogo y `avisos`
 *   una por operación "por definir".
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `operaciones` como lista: eso es un error de uso del llamador,
 *   no un dato del lote.
 */
export function validarV4(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.operaciones)
  ) {
    throw new TypeError(
      "validarV4 espera el modelo Pagos ({ operaciones }).",
    );
  }
  const fallos = [];
  const avisos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const operacion of modelo.operaciones) {
    const formaPago = operacion?.formaPago ?? null;
    if (formaPago == null || formaPago === "") {
      noVerificables += 1;
      continue;
    }
    const clave = String(formaPago);
    const nombre = nombreFormaPago(clave);
    if (nombre == null) {
      fallos.push({
        operacionId: operacion.id,
        complementoId: operacion.complementoId ?? null,
        numOperacion: operacion.numOperacion ?? null,
        formaPago: clave,
        nombre: null,
        motivo: "clave-inexistente",
      });
    } else if (clave === "99") {
      avisos.push({
        operacionId: operacion.id,
        complementoId: operacion.complementoId ?? null,
        numOperacion: operacion.numOperacion ?? null,
        formaPago: "99",
        nombre,
        motivo: "por-definir",
      });
    } else {
      correctas += 1;
    }
  }
  const operaciones = correctas + fallos.length + avisos.length;
  return {
    regla: "V4",
    aplica: operaciones > 0,
    operaciones,
    correctas,
    conError: fallos.length,
    conAviso: avisos.length,
    noVerificables,
    fallos,
    avisos,
  };
}

/**
 * Valida V5 sobre el modelo Pagos: por cada complemento, su total
 * (MontoTotalPagos del nodo Totales) debe igualar la suma de los
 * Monto de sus subnodos Pago dentro de la tolerancia única de
 * defaults.js. El juicio es solo dentro del mismo complemento:
 * nunca se suman pagos de complementos distintos.
 *
 * @param {{ complementos: Array<{ id: number, uuid: string | null,
 *   archivo: string | null, total: number | null,
 *   operaciones: Array<number> }>, operaciones: Array<{ id: number,
 *   monto: number | null }> }} modelo el modelo construido por
 *   buildPagosModel (Fase 1, Paso 8, congelado en el Paso 10). Solo
 *   se leen sus complementos y sus operaciones.
 * @returns {{ regla: "V5", aplica: boolean, complementos: number,
 *   correctas: number, conError: number, noVerificables: number,
 *   fallos: Array<{ complementoId: number, uuid: string | null,
 *   archivo: string | null, total: number, sumaPagos: number,
 *   diferencia: number }> }} El resultado en el formato de
 *   computeValidations: `aplica` es falso cuando no hay
 *   complementos juzgables; `complementos` son solo los juzgados;
 *   `fallos` trae una entrada por complemento que no cuadra, con su
 *   diferencia exacta en centavos (suma de pagos menos total).
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `complementos` y `operaciones` como listas: eso es un error de
 *   uso del llamador, no un dato del lote.
 */
export function validarV5(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.complementos)
    || !Array.isArray(modelo.operaciones)
  ) {
    throw new TypeError(
      "validarV5 espera el modelo Pagos ({ complementos, operaciones }).",
    );
  }
  const operacionesPorId = new Map(
    modelo.operaciones.map((operacion) => [operacion?.id, operacion]),
  );
  const fallos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const complemento of modelo.complementos) {
    const total = complemento?.total ?? null;
    const ids = Array.isArray(complemento?.operaciones)
      ? complemento.operaciones
      : [];
    const montos = ids.map(
      (id) => operacionesPorId.get(id)?.monto ?? null,
    );
    if (
      !Number.isFinite(total)
      || ids.length === 0
      || montos.some((monto) => !Number.isFinite(monto))
    ) {
      noVerificables += 1;
      continue;
    }
    const suma = montos.reduce((acumulado, monto) => acumulado + monto, 0);
    const sumaPagos = Math.round(suma * 100) / 100;
    const diferencia = Math.round((sumaPagos - total) * 100) / 100;
    if (Math.abs(diferencia) <= PAGOS_DEFAULTS.tolerancia) {
      correctas += 1;
    } else {
      fallos.push({
        complementoId: complemento.id,
        uuid: complemento.uuid ?? null,
        archivo: complemento.archivo ?? null,
        total,
        sumaPagos,
        diferencia,
      });
    }
  }
  const complementos = correctas + fallos.length;
  return {
    regla: "V5",
    aplica: complementos > 0,
    complementos,
    correctas,
    conError: fallos.length,
    noVerificables,
    fallos,
  };
}

/**
 * Valida V6 sobre el modelo Pagos: por cada operación, su FechaPago
 * no debe ser posterior a la Fecha de su complemento (el
 * comprobante que documenta el pago no puede emitirse antes del
 * pago). La comparación usa la marca de tiempo completa tal como
 * viene del XML; el mismo instante es coherente.
 *
 * La fecha de emisión de la factura que paga la operación no está
 * en los datos cargados (el DoctoRelacionado no trae Fecha y el
 * modelo congelado no la lleva), así que esa comparación no se
 * intenta: no es un error, es no verificable por construcción de
 * esta fase. Ver la cabecera de este archivo (Fase 2, Paso 17).
 *
 * @param {{ complementos: Array<{ id: number, uuid: string | null,
 *   fecha: string | null }>, operaciones: Array<{ id: number,
 *   complementoId: number, fechaPago: string | null,
 *   numOperacion: string | null }> }} modelo el modelo construido
 *   por buildPagosModel (Fase 1, Paso 8, congelado en el Paso 10).
 *   Solo se leen sus complementos y sus operaciones.
 * @returns {{ regla: "V6", aplica: boolean, operaciones: number,
 *   correctas: number, conError: number, noVerificables: number,
 *   fallos: Array<{ operacionId: number, complementoId: number,
 *   numOperacion: string | null, fechaPago: string,
 *   fechaComprobante: string, uuid: string | null }> }} El resultado
 *   en el formato de computeValidations: `aplica` es falso cuando
 *   no hay operaciones juzgables; `operaciones` son solo las
 *   juzgadas; `fallos` trae una entrada por operación con su pago
 *   fechado después de su comprobante.
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `complementos` y `operaciones` como listas: eso es un error de
 *   uso del llamador, no un dato del lote.
 */
export function validarV6(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.complementos)
    || !Array.isArray(modelo.operaciones)
  ) {
    throw new TypeError(
      "validarV6 espera el modelo Pagos ({ complementos, operaciones }).",
    );
  }
  const complementosPorId = new Map(
    modelo.complementos.map((complemento) => [complemento?.id, complemento]),
  );
  const fallos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const operacion of modelo.operaciones) {
    const fechaPago = leerFecha(operacion?.fechaPago);
    const complemento = complementosPorId.get(operacion?.complementoId);
    const fechaComprobante = leerFecha(complemento?.fecha);
    if (fechaPago == null || fechaComprobante == null) {
      noVerificables += 1;
      continue;
    }
    if (fechaPago > fechaComprobante) {
      fallos.push({
        operacionId: operacion.id,
        complementoId: operacion.complementoId ?? null,
        numOperacion: operacion.numOperacion ?? null,
        fechaPago: operacion.fechaPago,
        fechaComprobante: complemento.fecha,
        uuid: complemento.uuid ?? null,
      });
    } else {
      correctas += 1;
    }
  }
  const operaciones = correctas + fallos.length;
  return {
    regla: "V6",
    aplica: operaciones > 0,
    operaciones,
    correctas,
    conError: fallos.length,
    noVerificables,
    fallos,
  };
}

/**
 * Valida V7 sobre el modelo Pagos: el mismo UUID de complemento no
 * puede aparecer dos veces en la misma sesión. Se conserva la
 * primera copia y cada copia posterior es un fallo. La comparación
 * ignora mayúsculas y minúsculas (un UUID es un valor en
 * hexadecimal: la caja es presentación, no identidad).
 *
 * @param {{ complementos: Array<{ id: number, uuid: string | null,
 *   archivo: string | null, operaciones: Array<number> }>,
 *   operaciones: Array<{ id: number, documentos: Array<number> }> }}
 *   modelo el modelo construido por buildPagosModel (Fase 1, Paso 8,
 *   congelado en el Paso 10). Solo se leen sus complementos y sus
 *   operaciones (para contar las de la copia duplicada).
 * @returns {{ regla: "V7", aplica: boolean, complementos: number,
 *   correctas: number, conError: number, noVerificables: number,
 *   fallos: Array<{ complementoId: number, uuid: string,
 *   archivo: string | null, operaciones: number,
 *   documentos: number }> }} El resultado en el formato de
 *   computeValidations: `aplica` es falso cuando no hay
 *   complementos juzgables; `complementos` son solo los juzgados
 *   (primeras copias + duplicados); `correctas` son solo las
 *   primeras copias (la segunda copia nunca cuenta como
 *   complemento válido); `fallos` trae una entrada por copia
 *   duplicada, con su UUID, su archivo y cuántas operaciones y
 *   documentos trae (los que quedan excluidos de los conteos).
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `complementos` y `operaciones` como listas: eso es un error de
 *   uso del llamador, no un dato del lote.
 */
export function validarV7(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.complementos)
    || !Array.isArray(modelo.operaciones)
  ) {
    throw new TypeError(
      "validarV7 espera el modelo Pagos ({ complementos, operaciones }).",
    );
  }
  const operacionesPorId = new Map(
    modelo.operaciones.map((operacion) => [operacion?.id, operacion]),
  );
  const fallos = [];
  let correctas = 0;
  let noVerificables = 0;
  // La unicidad es por sesión: se agrupa solo dentro del modelo
  // recibido (la carga de una sesión). La primera copia de cada
  // UUID se conserva; las demás son duplicados.
  const vistos = new Map();
  for (const complemento of modelo.complementos) {
    const uuid = complemento?.uuid ?? null;
    if (uuid == null || uuid === "") {
      noVerificables += 1;
      continue;
    }
    const clave = String(uuid).toLowerCase();
    if (!vistos.has(clave)) {
      vistos.set(clave, complemento);
      correctas += 1;
      continue;
    }
    const ids = Array.isArray(complemento?.operaciones)
      ? complemento.operaciones
      : [];
    let documentos = 0;
    for (const id of ids) {
      const operacion = operacionesPorId.get(id);
      if (operacion && Array.isArray(operacion.documentos)) {
        documentos += operacion.documentos.length;
      }
    }
    fallos.push({
      complementoId: complemento.id,
      uuid: complemento.uuid,
      archivo: complemento.archivo ?? null,
      operaciones: ids.length,
      documentos,
    });
  }
  const complementos = correctas + fallos.length;
  return {
    regla: "V7",
    aplica: complementos > 0,
    complementos,
    correctas,
    conError: fallos.length,
    noVerificables,
    fallos,
  };
}

/**
 * Valida V8 sobre el modelo Pagos: por cada documento, su MonedaDR
 * debe ser coherente con la MonedaP de su pago. Un documento en
 * otra moneda que la de su pago se marca para revisión (puede ser
 * legítimo con tipo de cambio, pero debe verse), y si MonedaDR
 * difiere entre documentos del mismo pago, también se marca. Las
 * dos condiciones son avisos, nunca errores: V8 no bloquea y no
 * convierte importes.
 *
 * @param {{ operaciones: Array<{ id: number, moneda: string | null }>,
 *   documentos: Array<{ id: number, operacionId: number,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, monedaDR: string | null }> }} modelo el
 *   modelo construido por buildPagosModel (Fase 1, Paso 8,
 *   congelado en el Paso 10). Solo se leen sus operaciones y sus
 *   documentos.
 * @returns {{ regla: "V8", aplica: boolean, documentos: number,
 *   correctas: number, conError: 0, conAviso: number,
 *   noVerificables: number, fallos: Array<never>,
 *   avisos: Array<{ documentoId: number, operacionId: number | null,
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, monedaDocumento: string,
 *   monedaPago: string | null,
 *   motivo: "moneda-distinta-pago" | "moneda-distinta-documentos" }> }}
 *   El resultado en el formato de computeValidations: `aplica` es
 *   falso cuando no hay documentos juzgables; `documentos` son
 *   solo los juzgados (correctas + con aviso); `avisos` trae una
 *   entrada por documento marcado, con las dos monedas tal como
 *   vienen del XML y su motivo exacto. V8 no tiene fallos: su
 *   `conError` es siempre 0 y `fallos` siempre está vacío.
 * @throws {TypeError} si `modelo` no es un objeto o no trae
 *   `operaciones` y `documentos` como listas: eso es un error de
 *   uso del llamador, no un dato del lote.
 */
export function validarV8(modelo) {
  if (
    !modelo
    || typeof modelo !== "object"
    || !Array.isArray(modelo.operaciones)
    || !Array.isArray(modelo.documentos)
  ) {
    throw new TypeError(
      "validarV8 espera el modelo Pagos ({ operaciones, documentos }).",
    );
  }
  const operacionesPorId = new Map(
    modelo.operaciones.map((operacion) => [operacion?.id, operacion]),
  );
  // Las monedas distintas entre los documentos con moneda de cada
  // operación: si hay más de una, los documentos de ese pago no
  // van todos en la misma moneda y cada uno lleva el aviso.
  const monedasPorOperacion = new Map();
  for (const documento of modelo.documentos) {
    const moneda = leerMoneda(documento?.monedaDR);
    if (moneda == null) continue;
    if (!monedasPorOperacion.has(documento?.operacionId)) {
      monedasPorOperacion.set(documento.operacionId, new Set());
    }
    monedasPorOperacion.get(documento.operacionId).add(moneda);
  }
  const avisos = [];
  let correctas = 0;
  let noVerificables = 0;
  for (const documento of modelo.documentos) {
    const monedaDocumento = leerMoneda(documento?.monedaDR);
    if (monedaDocumento == null) {
      noVerificables += 1;
      continue;
    }
    const operacion = operacionesPorId.get(documento?.operacionId);
    const monedaPago = leerMoneda(operacion?.moneda);
    const monedasHermanas = monedasPorOperacion.get(documento?.operacionId);
    const difierenEntreSi = monedasHermanas != null && monedasHermanas.size > 1;
    const base = {
      documentoId: documento.id,
      operacionId: documento.operacionId ?? null,
      idDocumento: documento.idDocumento ?? null,
      serie: documento.serie ?? null,
      folio: documento.folio ?? null,
      monedaDocumento: documento.monedaDR,
      monedaPago: operacion?.moneda ?? null,
    };
    if (monedaPago != null && monedaDocumento !== monedaPago) {
      // El documento va en otra moneda que su pago: se marca para
      // revisión. El motivo de la diferencia con el pago manda
      // sobre el de la diferencia entre documentos.
      avisos.push({ ...base, motivo: "moneda-distinta-pago" });
    } else if (difierenEntreSi) {
      // Los documentos de este pago van en más de una moneda: cada
      // uno lleva el aviso, también el que coincide con la moneda
      // del pago, que es parte de la mezcla que debe verse.
      avisos.push({ ...base, motivo: "moneda-distinta-documentos" });
    } else if (monedaPago == null) {
      // Sin moneda del pago no se puede juzgar la coherencia con
      // el pago, y los hermanos van todos en la misma moneda: no
      // hay nada que señalar.
      noVerificables += 1;
    } else {
      correctas += 1;
    }
  }
  const documentos = correctas + avisos.length;
  return {
    regla: "V8",
    aplica: documentos > 0,
    documentos,
    correctas,
    conError: 0,
    conAviso: avisos.length,
    noVerificables,
    fallos: [],
    avisos,
  };
}

// Fase 2, Paso 20 — Panel de validaciones con la presentación
// común (spec §9): computeValidationsPagos ejecuta V1–V8 sobre el
// modelo y devuelve sus resultados en el orden numerado, en el
// formato común (aplica / no aplica, conteo de filas afectadas).
// Se llama computeValidationsPagos — y no computeValidations —
// porque workspace.js ya importa un computeValidations de
// ./table.js (el del Creador general); el sufijo Pagos evita la
// colisión y dice de qué motor es. Las funciones validarV1–
// validarV8 no cambian: el panel las reutiliza tal cual.
//
// La configuración de la sesión (validacionesActivas de
// defaults.js) decide qué reglas se juzgan: una regla desactivada
// no se ejecuta y su resultado es { regla, aplica: false,
// desactivada: true, ... } con los conteos en cero, para que el
// panel la muestre como "desactivada en esta sesión" y nunca
// desaparezca. Solo un `false` explícito desactiva: sin
// configuración, o sin esa clave, la regla está activa, que es el
// valor por defecto de PAGOS_DEFAULTS.validacionesActivas.
//
// primeraFilaAfectadaPagos dice a dónde salta el panel por cada
// regla: el primer fallo, o el primer aviso cuando la regla no
// tiene fallos (V3, V4 y V8). V2, V3 y V8 viven en Detalle (el
// salto filtra Detalle a la operación del documento); V1, V4, V5,
// V6 y V7 viven en Registro (el salto activa Registro, donde la
// fila queda marcada). V5 y V7 juzgan complementos, así que su
// primera fila es la primera operación de ese complemento en el
// modelo; V5 no marca filas (el descuadre es del complemento, no
// de un pago), pero el salto lleva a Registro, donde su bloque
// nombra el complemento. Sin fila afectada (regla limpia, sin
// aplica o desactivada) no hay salto: devuelve null.

// Las ocho reglas, en el orden numerado del plan. El panel las
// presenta en este orden y nunca en otro.
const REGLAS_PAGOS = ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"];

// Cada regla con su validador. El panel no reimplementa ninguna
// regla: ejecuta estas mismas funciones.
const VALIDADORES_PAGOS = {
  V1: validarV1,
  V2: validarV2,
  V3: validarV3,
  V4: validarV4,
  V5: validarV5,
  V6: validarV6,
  V7: validarV7,
  V8: validarV8,
};

// La clave de conteo de cada resultado: V1, V4 y V6 cuentan
// operaciones; V2, V3 y V8, documentos; V5 y V7, complementos.
// Es la clave que el panel lee para decir "cuántas filas afecta".
const CONTEO_REGLA_PAGOS = {
  V1: "operaciones",
  V2: "documentos",
  V3: "documentos",
  V4: "operaciones",
  V5: "complementos",
  V6: "operaciones",
  V7: "complementos",
  V8: "documentos",
};

/**
 * Ejecuta V1–V8 sobre el modelo y devuelve sus resultados en el
 * orden numerado, en el formato común de computeValidations
 * (spec §9): por regla, si aplica o no aplica y cuántas filas
 * afecta. Una regla desactivada por la configuración de la sesión
 * no se ejecuta: su resultado lleva `desactivada: true` y los
 * conteos en cero, y el panel la muestra como "desactivada en
 * esta sesión".
 *
 * @param {{ complementos: Array, operaciones: Array,
 *   documentos: Array }} modelo el modelo construido por
 *   buildPagosModel (Fase 1, Paso 8, congelado en el Paso 10).
 * @param {{ validacionesActivas?: Record<string, boolean> }} [config]
 *   la configuración de la sesión: qué reglas V1–V8 se juzgan.
 *   Sin ella (o sin una clave) todas están activas, como en
 *   PAGOS_DEFAULTS.validacionesActivas.
 * @returns {{ reglas: Array<object> }} los ocho resultados, en el
 *   orden V1–V8; cada uno es el de su validarVX, salvo las
 *   desactivadas, que llevan `desactivada: true`.
 * @throws {TypeError} si `modelo` no es un objeto: eso es un error
 *   de uso del llamador, no un dato del lote. Los validadores de
 *   cada regla lanzan su propio TypeError cuando corren y el
 *   modelo no trae la lista que necesitan.
 */
export function computeValidationsPagos(modelo, config = {}) {
  if (!modelo || typeof modelo !== "object") {
    throw new TypeError(
      "computeValidationsPagos espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
  const activas = config?.validacionesActivas
    || PAGOS_DEFAULTS.validacionesActivas;
  const reglas = REGLAS_PAGOS.map((regla) => {
    if (activas?.[regla] === false) {
      return {
        regla,
        aplica: false,
        desactivada: true,
        [CONTEO_REGLA_PAGOS[regla]]: 0,
        correctas: 0,
        conError: 0,
        conAviso: 0,
        noVerificables: 0,
        fallos: [],
        avisos: [],
      };
    }
    return VALIDADORES_PAGOS[regla](modelo);
  });
  return { reglas };
}

/**
 * La primera fila afectada por una regla, para el salto del panel:
 * el primer fallo, o el primer aviso cuando la regla no tiene
 * fallos. Devuelve la pestaña donde vive esa fila y los enlaces
 * internos del modelo para llegar a ella, o null cuando no hay
 * fila a la que saltar (regla limpia, sin aplica, desactivada o
 * desconocida).
 *
 * @param {object | null} resultado el resultado de una regla
 *   (de validarVX o de computeValidationsPagos).
 * @param {{ complementos: Array, operaciones: Array } | null}
 *   [modelo] el modelo cargado: solo se usa para resolver la
 *   primera operación de un complemento (V5 y V7).
 * @returns {{ pestana: "detalle" | "registro",
 *   operacionId: number | null, documentoId: number | null,
 *   complementoId: number | null } | null} el salto, o null.
 */
export function primeraFilaAfectadaPagos(resultado, modelo = null) {
  if (!resultado || typeof resultado !== "object") return null;
  if (resultado.desactivada || !resultado.aplica) return null;
  const fallos = Array.isArray(resultado.fallos) ? resultado.fallos : [];
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];
  const primero = fallos[0] || avisos[0] || null;
  if (!primero) return null;
  switch (resultado.regla) {
    case "V1":
    case "V4":
    case "V6":
      return {
        pestana: "registro",
        operacionId: primero.operacionId ?? null,
        documentoId: null,
        complementoId: primero.complementoId ?? null,
      };
    case "V2":
    case "V3":
    case "V8":
      return {
        pestana: "detalle",
        operacionId: primero.operacionId ?? null,
        documentoId: primero.documentoId ?? null,
        complementoId: null,
      };
    case "V5":
    case "V7": {
      const complementoId = primero.complementoId ?? null;
      return {
        pestana: "registro",
        operacionId: primeraOperacionDeComplementoPagos(modelo, complementoId),
        documentoId: null,
        complementoId,
      };
    }
    default:
      return null;
  }
}

// La primera operación de un complemento en el modelo (la primera
// de su lista de operaciones), o null cuando el complemento no
// existe o no trae operaciones. V5 y V7 juzgan complementos y su
// salto lleva a la primera fila de ese complemento en Registro.
function primeraOperacionDeComplementoPagos(modelo, complementoId) {
  if (!modelo || typeof modelo !== "object" || complementoId == null) {
    return null;
  }
  const complemento = Array.isArray(modelo.complementos)
    ? modelo.complementos.find((item) => item?.id === complementoId)
    : null;
  const ids = Array.isArray(complemento?.operaciones)
    ? complemento.operaciones
    : [];
  return ids.length > 0 ? ids[0] : null;
}

/**
 * Lee una fecha del modelo como marca de tiempo en milisegundos, o
 * null cuando no hay fecha que juzgar: ausente, no es texto, vacía
 * o no se puede leer. Una fecha ilegible no es un error de la
 * regla: es un dato sin el que no se puede juzgar.
 */
function leerFecha(valor) {
  if (typeof valor !== "string" || valor === "") return null;
  const marca = new Date(valor).getTime();
  return Number.isFinite(marca) ? marca : null;
}

/**
 * Lee una moneda del modelo como su código en mayúsculas y sin
 * espacios, o null cuando no hay moneda que juzgar: ausente, no es
 * texto o vacía. Un código de moneda es "MXN", no "mxn" ni
 * " MXN ": la caja y los espacios son presentación, no identidad.
 * La comparación usa este valor; el bloque y la fila muestran la
 * moneda original del XML, sin normalizar.
 */
function leerMoneda(valor) {
  if (typeof valor !== "string") return null;
  const moneda = valor.trim().toUpperCase();
  return moneda === "" ? null : moneda;
}
