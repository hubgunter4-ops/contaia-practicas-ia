// Fase 5, Paso 1 — La matriz de 15 escenarios como dato versionado.
//
// Los 15 casos del modelo Genspark como datos estructurados, no como
// texto suelto: cada escenario lleva id, nombre, descripción, qué
// debería pasar y el resultado esperado de cada validación V1–V8 del
// plan. La matriz es referencia versionada en código, igual para
// todos los usuarios, RFC y sesiones: ningún caso se genera con IA
// ni se lee de la base, y ningún escenario depende del ZIP cargado.
//
// De dónde salen los 15 (el plan, Paso 1, manda):
// - El plan nombra: pago a una factura, pago a dos facturas,
//   parcialidades secuenciales, un pago a dos y a tres facturas,
//   comprobantes con múltiples pagos, redondeos dentro y fuera de
//   tolerancia, pago sin datos bancarios, moneda distinta y
//   duplicado en sesión.
// - El spec (Vista 4) añade: pago que liquida y pago parcial.
// - Los tres restantes son los casos canónicos de las propias
//   validaciones, tal como los enumeran los pasos de la Fase 2 del
//   plan: el insoluto alterado en un peso (V2, Paso 13), la forma
//   de pago 99 "Por definir" (V4, Paso 15) y el total del
//   complemento descuadrado (V5, Paso 16).
// - No son escenarios aparte: la parcialidad con salto o repetida
//   (V3), el pago fechado después de su comprobante (V6) y la clave
//   de forma inexistente (V4) ya están cubiertos por las suites de
//   la Fase 2 de cada validación. La matriz es el catálogo SAT de
//   aplicación de pagos, no una segunda copia de los tests de
//   validación. Si Manuel quiere uno de ellos como escenario, la
//   matriz versiona el cambio (ver CATALOGO_VERSION).
//
// Qué significa cada veredicto (el contrato que el Paso 2
// comprueba construyendo el modelo mínimo de cada escenario):
// - "correcta": la regla aplica y no marca nada.
// - "error": la regla marca al menos un error (conError >= 1).
// - "aviso": la regla marca al menos un aviso y ningún error
//   (conAviso >= 1, conError = 0).
// - "no-aplica": la regla no aplica al modelo mínimo del
//   escenario (aplica: false). Ninguno de los 15 lo usa hoy:
//   todos los modelos mínimos traen los datos completos, así que
//   las ocho reglas aplican en los 15. El valor existe para
//   escenarios futuros (por ejemplo, un complemento sin total,
//   donde la quinta regla no se puede juzgar).
// La numeración de las reglas es la del plan (V1 = monto del pago
// cuadra, V2 = saldo insoluto, V3 = parcialidades, V4 = forma de
// pago, V5 = totales del complemento, V6 = fechas con la desviación
// documentada, V7 = duplicados, V8 = monedas). Ningún escenario
// fija la regla literal de V6 (pago anterior a la fecha de la
// factura): esa decisión sigue pendiente de Manuel y la V6 que se
// declara aquí es la implementada, la del pago posterior a la
// fecha de su complemento.
//
// Versionado (como core/formas-pago.js): CATALOGO_VERSION sube
// cuando se añade o se retira un escenario, cuando cambia el id de
// uno, o cuando cambia su resultado esperado. Los ids son estables
// y nunca se reutilizan para otro escenario: si un escenario se
// retira, su id se retira con él. La pestaña Catálogo (Paso 3) y
// la hoja Catalogo_Escenarios del workbook leen este mismo módulo,
// así que no pueden divergir.
//
// Los importes de los escenarios se dicen en palabras (un centavo,
// cinco centavos, un peso), nunca como literales: la tolerancia
// única vive solo en core/defaults.js y su test prohíbe escribirla
// "a mano" en otro archivo del módulo. Ninguna cifra del fixture
// aparece aquí: la matriz describe casos, no el lote de pruebas.

// Versión del dato. Sube cuando cambia la matriz (ver la cabecera).
export const CATALOGO_VERSION = 1;

// Las ocho reglas, en el orden numerado del plan. Es la lista que
// cada escenario debe cubrir sin huecos.
export const REGLAS_CATALOGO = Object.freeze([
  "V1",
  "V2",
  "V3",
  "V4",
  "V5",
  "V6",
  "V7",
  "V8",
]);

// Los cuatro veredictos posibles por regla (ver la cabecera).
export const VEREDICTOS_CATALOGO = Object.freeze([
  "correcta",
  "error",
  "aviso",
  "no-aplica",
]);

// La matriz: exactamente 15 escenarios, congelada. Cada entrada
// lleva id, nombre, descripción, qué debería pasar y el resultado
// esperado de cada validación V1–V8, sin huecos.
export const ESCENARIOS_PAGOS = Object.freeze([
  Object.freeze({
    id: "ESC-01",
    nombre: "Pago a una factura",
    descripcion:
      "Un complemento con un solo pago que cubre un solo documento, con parcialidad 1. Es el caso mínimo del modelo: una factura, un pago, un comprobante.",
    deberiaPasar:
      "El pago se acepta sin marcas: el monto del pago iguala el importe pagado del documento, el insoluto del documento cuadra con su saldo anterior menos lo pagado, y el documento queda liquidado o con saldo según su insoluto.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-02",
    nombre: "Pago a dos facturas",
    descripcion:
      "Un solo pago que cubre dos documentos distintos (dos facturas) en el mismo nodo Pago.",
    deberiaPasar:
      "El monto del pago es la suma de los dos importes pagados; cada documento se juzga por separado y el pago cuadra.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-03",
    nombre: "Pago a tres facturas",
    descripcion:
      "Un solo pago que cubre tres documentos distintos en el mismo nodo Pago.",
    deberiaPasar:
      "El monto del pago es la suma de los tres importes pagados; cada documento se juzga por separado y el pago cuadra.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-04",
    nombre: "Parcialidades secuenciales",
    descripcion:
      "El mismo documento (mismo IdDocumento) se paga en parcialidades 1, 2 y 3 dentro de la sesión; el saldo anterior de cada parcialidad continúa el insoluto de la anterior.",
    deberiaPasar:
      "La secuencia es completa y sin saltos: ninguna validación marca nada y la última parcialidad liquida el documento.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-05",
    nombre: "Comprobante multi-pago",
    descripcion:
      "Un comprobante con tres nodos Pago: tres operaciones distintas dentro del mismo complemento.",
    deberiaPasar:
      "El total del complemento es la suma de los tres montos; cada pago cuadra por separado con sus documentos.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-06",
    nombre: "Pago que liquida",
    descripcion:
      "Un pago cuyo importe pagado deja el saldo insoluto del documento en cero.",
    deberiaPasar:
      "El documento queda con estado liquidado y ninguna validación marca nada: liquidar no es un caso especial, es el resultado normal de un pago completo.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-07",
    nombre: "Pago parcial",
    descripcion:
      "Un pago que deja saldo insoluto mayor que cero en el documento.",
    deberiaPasar:
      "El documento queda con estado con saldo y ninguna validación marca nada: un pago parcial no es un error, es el caso normal de una factura que se paga en varias parcialidades.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-08",
    nombre: "Redondeo dentro de tolerancia",
    descripcion:
      "La suma de los importes pagados difiere del monto del pago en un centavo, el límite de la tolerancia única del módulo.",
    deberiaPasar:
      "La diferencia está dentro de la tolerancia (el límite es inclusivo), así que la primera regla la acepta: un centavo de redondeo no es un descuadre.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-09",
    nombre: "Redondeo fuera de tolerancia",
    descripcion:
      "El monto del pago difiere cinco centavos de la suma de los importes pagados de sus documentos: el descuadre del plan (Fase 2, Paso 16).",
    deberiaPasar:
      "La primera regla marca el error con la diferencia exacta de cinco centavos; el insoluto del documento sí cuadra, así que la segunda regla no marca nada.",
    validaciones: Object.freeze({
      V1: "error",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-10",
    nombre: "Pago sin datos bancarios",
    descripcion:
      "Un pago con forma de pago 03 (transferencia electrónica de fondos) sin cuenta ordenante ni cuenta beneficiaria.",
    deberiaPasar:
      "El contador ve las cuentas vacías en Registro; ninguna validación lo marca, porque la regla de datos bancarios según forma (spec §9 V7) no tiene paso en la Fase 2 del plan y no está implementada. El escenario deja asentado ese hueco conocido: no es un error del motor, es una regla pendiente.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-11",
    nombre: "Moneda distinta",
    descripcion:
      "Un pago en MXN cuyo documento va en USD. El modelo no lleva tipo de cambio, así que la conversión no se puede confirmar.",
    deberiaPasar:
      "La octava regla lo marca con aviso para revisión; nunca es error y no se convierte ningún importe: sumar dólares como pesos es el error que la regla existe para evitar.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "aviso",
    }),
  }),
  Object.freeze({
    id: "ESC-12",
    nombre: "Duplicado en sesión",
    descripcion:
      "El mismo UUID de complemento aparece dos veces en la misma sesión, como copia exacta (mismo contenido en ambas copias).",
    deberiaPasar:
      "Se conserva la primera copia y la segunda es error de la séptima regla; pero la copia también se marca en la tercera regla, porque su documento repite la parcialidad del original. Las dos marcas apuntan a la misma copia: las validaciones juzgan el modelo completo, tal como se cargó, y la exclusión del duplicado vive en el Resumen, no en las validaciones. Como la copia es exacta, sus filas cuadran por dentro y las demás reglas no marcan nada.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "error",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "error",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-13",
    nombre: "Insoluto alterado en un peso",
    descripcion:
      "Un documento cuyo saldo insoluto del XML difiere un peso de su saldo anterior menos lo pagado: el caso del plan (Fase 2, Paso 13).",
    deberiaPasar:
      "La segunda regla marca el error con la diferencia exacta de un peso; el dato del XML no se recalcula ni se corrige: el error del emisor se ve como error del emisor.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "error",
      V3: "correcta",
      V4: "correcta",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-14",
    nombre: "Forma de pago por definir",
    descripcion:
      "Un pago con forma de pago 99 (Por definir), clave válida del catálogo SAT c_FormaPago.",
    deberiaPasar:
      "La cuarta regla lo marca con aviso: la clave existe, pero debe revisarse antes de que el Resumen la agrupe como una forma de pago más. No es error.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "aviso",
      V5: "correcta",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
  Object.freeze({
    id: "ESC-15",
    nombre: "Total del complemento descuadrado",
    descripcion:
      "El total del complemento difiere cinco centavos de la suma de los montos de sus pagos: el caso del plan (Fase 2, Paso 16).",
    deberiaPasar:
      "La quinta regla marca el error en el complemento, no en las operaciones; cada pago por separado cuadra con sus documentos.",
    validaciones: Object.freeze({
      V1: "correcta",
      V2: "correcta",
      V3: "correcta",
      V4: "correcta",
      V5: "error",
      V6: "correcta",
      V7: "correcta",
      V8: "correcta",
    }),
  }),
]);

/**
 * Busca un escenario por su id estable.
 *
 * @param {string} id el id del escenario ("ESC-01".."ESC-15").
 * @returns {object | null} el escenario, o null si el id no existe
 *   (mismo convenio que nombreFormaPago en core/formas-pago.js).
 */
export function escenarioPorId(id) {
  if (id == null || id === "") return null;
  return ESCENARIOS_PAGOS.find((escenario) => escenario.id === id) ?? null;
}
