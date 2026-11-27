// Fase 4, Paso 6 — Esqueleto del libro de Excel de Pagos 2.0.
//
// Sobre el exportador XLSX de `../excel.js`
// (`buildTablasHibridoWorkbookDownload`): genera un libro con
// exactamente las cuatro hojas del contrato congelado
// (`export-contract.js`, `HOJAS_EXPORTACION`, en el orden del spec
// §8): Resumen_Ejecutivo, Detalle_DoctosRelacionados,
// Registro_Pagos_CFD y Catalogo_Escenarios.
//
// Los nombres de las hojas son los del contrato y de la spec, no
// los de la prosa del plan: el plan (Fase 4, Paso 6) y la lista
// maestra abrevian "Detalle" y "Registro" por el nombre de sus
// vistas, pero la spec §8 y el contrato congelado fijan
// Detalle_DoctosRelacionados y Registro_Pagos_CFD, y las fórmulas
// de los Pasos 8 y 9 referencian las hojas por ese nombre. Los
// nombres se toman del contrato (`HOJAS_EXPORTACION`), nunca se
// escriben a mano aquí: una sola fuente para el orden y el nombre.
//
// Este paso es el ESQUELETO: primero valores, después fórmulas
// (plan, Paso 6). El Paso 7 convirtió el insoluto de Detalle en la
// resta de su misma fila (con el catálogo de fórmulas, nunca a mano),
// el Paso 8 fijó la columna de forma de pago de Registro como la
// columna estable del libro — una sola constante
// (`COLUMNAS_REGISTRO.FORMA_PAGO`) y la clave siempre como texto
// ("03", no 3), para que los COUNTIF/SUMIF del Paso 9 la encuentren
// por su clave exacta — y el Paso 9 convierte el Resumen en
// fórmulas vivas: ningún número del Resumen va como valor pegado
// (la puerta de la fase). Los KPI y la distribución se calculan
// con COUNTIF/COUNTIFS/SUMIF/SUMIFS/SUMA sobre Detalle y Registro
// y con divisiones sobre el total de la propia hoja; los dos conteos
// de distintos (complementos y CFDI) se cuentan sobre dos listas de
// texto al pie del Resumen (los UUID de los complementos y los
// IdDocumento distintos), porque ni Detalle ni Registro listan
// todos los complementos (en el fixture, 15 complementos, 11
// operaciones y 10 documentos: cinco complementos no tienen
// operación y no aparecen en ninguna hoja).
//
// El libro se construye sobre el modelo conservado (sin las copias
// duplicadas que V7 excluye): las fórmulas del Resumen tienen que
// reproducir `resumenPagos`, y `resumenPagos` excluye las copias.
// Si Detalle y Registro listaran las copias, el Resumen contaría
// sus operaciones e importes y el libro se contradiría a sí mismo
// (la suma de Registro no sería el total del Resumen). Las copias
// siguen visibles en la app, marcadas con V7; el Resumen dice
// cuántas se excluyeron ("Duplicados excluidos").
//
// El libro nace solo de los datos del modelo que recibe (la sesión
// activa): las hojas Detalle y Registro listan todas las filas del
// modelo, en el mismo orden que las vistas (Detalle por
// complemento y parcialidad; Registro por fecha de pago
// descendente), y el Resumen toma sus números de `resumenPagos`
// (con la exclusión de duplicados de V7, como la vista). Nada de
// otra sesión, nada inventado, nada pegado a mano. El modelo no se
// muta: solo se lee (el contrato guarda su referencia y la
// configuración va copiada).
//
// Lo que este archivo NO hace: no calcula totales (eso es
// `aggregate.js`), no valida (eso son las validaciones V1–V8), no
// escribe en la base ni en `sessionStorage`, no toca el DOM ni la
// red, y no descarga nada: devuelve la especificación del libro y
// quien llama la pasa a `buildTablasHibridoWorkbookDownload`. La
// descarga desde la interfaz es el Paso 11 (la ventana flotante),
// que pasa además el nombre `Pagos-{RFC}-{sesion}.xlsx`.

import { crearContratoExportacion, HOJAS_EXPORTACION } from "./export-contract.js";
import { excluirDuplicados, resumenPagos } from "../core/aggregate.js";
import { ESCENARIOS_PAGOS, REGLAS_CATALOGO } from "../core/catalogo.js";
import {
  contarSi,
  contarSiConjunto,
  porcentaje,
  resta,
  suma,
  sumarSi,
  sumarSiConjunto,
} from "../core/formulas.js";
import { normalizarClave } from "../core/normalize.js";
import { MONEY_FORMAT } from "../../excel.js";

// Los nombres de las cuatro hojas, en el orden del spec §8: del
// contrato, nunca escritos a mano (ver el encabezado).
export const NOMBRES_HOJAS = Object.freeze(
  HOJAS_EXPORTACION.map((hoja) => hoja.nombre),
);
export const HOJA_RESUMEN = NOMBRES_HOJAS[0];
export const HOJA_DETALLE = NOMBRES_HOJAS[1];
export const HOJA_REGISTRO = NOMBRES_HOJAS[2];
export const HOJA_CATALOGO = NOMBRES_HOJAS[3];

// Las columnas de Detalle, en el orden de la vista (plan, Fase 2):
// una sola constante por columna, usada por todas las fórmulas que
// la referencian (Paso 8). Los índices son de base cero, como en
// las filas del libro.
export const COLUMNAS_DETALLE = Object.freeze({
  FACTURA: 0,
  COMPLEMENTO: 1,
  PARCIALIDAD: 2,
  SALDO_ANTERIOR: 3,
  IMPORTE_PAGADO: 4,
  SALDO_INSOLUTO: 5,
  ESTADO: 6,
});

// Las columnas de Registro, en el orden de la vista (plan, Fase 2):
// una sola constante por columna, usada por todas las fórmulas que
// la referencian (Pasos 8 y 9). `FORMA_PAGO` es la columna estable
// de la clave SAT como texto ("03", no 3).
export const COLUMNAS_REGISTRO = Object.freeze({
  FECHA_PAGO: 0,
  FORMA_PAGO: 1,
  MONEDA: 2,
  MONTO: 3,
  NUM_OPERACION: 4,
  BANCO: 5,
  CTA_ORDENANTE: 6,
  CTA_BENEFICIARIO: 7,
});

// Las columnas del Resumen (Fase 4, Paso 9): el bloque de KPI usa
// Concepto (0) y Valor (1); la distribución usa Forma de pago (0),
// Operaciones (1), Importe (2) y Porcentaje (3); los bloques de
// control al pie usan UUID (0) y Estado (1) para los complementos,
// e IdDocumento (0) para los CFDI. Una sola constante por columna,
// como en Detalle y Registro: las fórmulas las referencian por la
// constante, nunca por su letra.
export const COLUMNAS_RESUMEN = Object.freeze({
  CONCEPTO: 0,
  VALOR: 1,
});

export const COLUMNAS_DISTRIBUCION = Object.freeze({
  FORMA_PAGO: 0,
  OPERACIONES: 1,
  IMPORTE: 2,
  PORCENTAJE: 3,
});

export const COLUMNAS_BLOQUE_COMPLEMENTOS = Object.freeze({
  UUID: 0,
  ESTADO: 1,
});

export const COLUMNAS_BLOQUE_CFDI = Object.freeze({
  ID_DOCUMENTO: 0,
});

// Las columnas del Catálogo (Fase 5, Paso 3): una por campo de la
// matriz (id, nombre, descripción, qué debería pasar) y una por
// regla V1–V8 con su veredicto esperado, en el orden de
// `REGLAS_CATALOGO`. Una sola constante por columna, como en
// Detalle y Registro: la vista Catálogo y esta hoja leen las
// mismas columnas desde el mismo módulo, así que no pueden
// divergir.
export const COLUMNAS_CATALOGO = Object.freeze({
  ESCENARIO: 0,
  NOMBRE: 1,
  DESCRIPCION: 2,
  DEBERIA_PASAR: 3,
  V1: 4,
  V2: 5,
  V3: 6,
  V4: 7,
  V5: 8,
  V6: 9,
  V7: 10,
  V8: 11,
});

// Los encabezados del Catálogo: los campos de la matriz y una
// columna por regla, con su id ("V1".."V8", los de
// `REGLAS_CATALOGO`): la hoja muestra la matriz tal cual, sin
// resumir los veredictos en una sola columna — resumirlos
// perdería qué regla marca cada escenario, que es justo lo que
// la matriz promete por caso.
const ENCABEZADOS_CATALOGO = [
  "Escenario",
  "Nombre",
  "Descripción",
  "Qué debería pasar",
  ...REGLAS_CATALOGO,
];

// El nombre por defecto del archivo descargado. La ventana del
// Paso 11 lo sustituye por `Pagos-{RFC}-{sesion}.xlsx`.
export const NOMBRE_ARCHIVO_PAGOS = "pagos.xlsx";

// Los encabezados de cada hoja, en el orden de sus columnas: los
// mismos de las vistas Detalle y Registro, y "Concepto | Valor"
// para el Resumen.
const ENCABEZADOS_DETALLE = [
  "Factura",
  "Complemento",
  "Parcialidad",
  "Saldo anterior",
  "Importe pagado",
  "Saldo insoluto",
  "Estado",
];
const ENCABEZADOS_REGISTRO = [
  "Fecha de pago",
  "Forma de pago",
  "Moneda",
  "Monto",
  "Número de operación",
  "Banco",
  "Cuenta ordenante",
  "Cuenta beneficiaria",
];

// Los títulos de la fila 1 de cada hoja.
const TITULOS = {
  [HOJA_RESUMEN]: "Resumen Ejecutivo — Pagos 2.0",
  [HOJA_DETALLE]: "Detalle — Documentos Relacionados",
  [HOJA_REGISTRO]: "Registro — Pagos CFD",
  [HOJA_CATALOGO]: "Catálogo de Escenarios",
};

// Los anchos de columna (wch) de cada hoja. Los importes llevan 15
// (como el exportador de la isla); la factura y el UUID del
// complemento llevan 38–42 porque son cadenas largas. La primera
// columna del Resumen lleva 38 por los bloques de control al pie:
// los UUID de los complementos y los IdDocumento tienen 36
// caracteres y con el ancho del esqueleto (28) se cortarían.
const ANCHOS = {
  [HOJA_RESUMEN]: [38, 18, 14, 16],
  [HOJA_DETALLE]: [42, 38, 12, 15, 15, 15, 12],
  [HOJA_REGISTRO]: [14, 12, 10, 15, 16, 24, 20, 20],
  [HOJA_CATALOGO]: [12, 28, 60, 60, 10, 10, 10, 10, 10, 10, 10, 10],
};

// Las columnas con formato de moneda de cada hoja (índices de base
// cero, como las constantes de columnas): solo esas columnas se
// formatean como importe. La Parcialidad de Detalle es un número
// pero NO es un importe: sin esta lista se vería "1.00". El
// Resumen no lleva ninguna: mezcla conteos e importes en la misma
// columna (Valor), así que su formato va celda a celda con
// `moneyCells` (Fase 4, Paso 9): el total pagado y los importes de
// la distribución llevan el formato; los conteos y los porcentajes,
// no.
const COLUMNAS_MONEDA = {
  [HOJA_RESUMEN]: [],
  [HOJA_DETALLE]: [
    COLUMNAS_DETALLE.SALDO_ANTERIOR,
    COLUMNAS_DETALLE.IMPORTE_PAGADO,
    COLUMNAS_DETALLE.SALDO_INSOLUTO,
  ],
  [HOJA_REGISTRO]: [COLUMNAS_REGISTRO.MONTO],
  [HOJA_CATALOGO]: [],
};

// Los siete KPI del Resumen, en el orden de la vista (Paso 4), con
// su etiqueta y la clave que `resumenPagos` devuelve.
const KPI_RESUMEN = [
  ["Complementos", "complementos"],
  ["CFDI relacionados", "cfdiRelacionados"],
  ["Operaciones", "operaciones"],
  ["Documentos", "documentos"],
  ["Total pagado", "totalPagado"],
  ["Liquidados", "liquidados"],
  ["Con saldo", "conSaldo"],
];

// Un valor que falta en el modelo se escribe como "—", igual que
// en las vistas: nunca se inventa un cero ni un texto.
function celda(valor) {
  return valor ?? "—";
}

// La letra de columna de Excel de un índice de base cero (0 → A,
// 25 → Z, 26 → AA): la misma conversión que `columnName` de
// `excel.js`, aquí porque las fórmulas se construyen desde las
// constantes de columna y no desde el exportador.
function letraColumna(indice) {
  let n = indice + 1;
  let letra = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

// La referencia de una celda de Detalle ("D3"): la letra sale de
// `COLUMNAS_DETALLE`, nunca se escribe a mano, y el número es la
// fila de Excel (título en la 1, encabezados en la 2, datos desde
// la 3).
function celdaDetalle(columna, filaExcel) {
  return `${letraColumna(columna)}${filaExcel}`;
}

// La referencia de una celda del Resumen ("B7"): la letra sale de
// las constantes de columna del Resumen y el número es la fila de
// Excel. Las fórmulas del Resumen que miran a su propia hoja usan
// esta referencia sin prefijo de hoja (como el insoluto de Detalle
// usa "D3-E3"); las que miran a Detalle o Registro usan
// `rangoHoja`.
function celdaResumen(columna, filaExcel) {
  return `${letraColumna(columna)}${filaExcel}`;
}

// El rango de una columna en Detalle o Registro ("Registro!B3:B13"):
// la letra sale de la constante de columna de esa hoja y las filas
// son las de datos (título en la 1, encabezados en la 2, datos
// desde la 3). Con cero filas el rango es una sola celda vacía (la
// primera fila de datos, que no existe como fila): COUNTIF y SUMA
// sobre ella dan cero, y el rango sigue siendo válido — un rango
// "B3:B2" no lo sería.
function rangoHoja(hoja, columna, primeraFila, cantidad) {
  const letra = letraColumna(columna);
  const ultima = cantidad > 0 ? primeraFila + cantidad - 1 : primeraFila;
  return `${hoja}!${letra}${primeraFila}:${letra}${ultima}`;
}

// El rango de una columna del propio Resumen ("B12:B26"): sin
// prefijo de hoja. Con cero filas, una sola celda vacía, como en
// `rangoHoja`.
function rangoPropio(columna, primeraFila, cantidad) {
  const letra = letraColumna(columna);
  const ultima = cantidad > 0 ? primeraFila + cantidad - 1 : primeraFila;
  return `${letra}${primeraFila}:${letra}${ultima}`;
}

// La celda de fórmula de SheetJS a partir de una cadena del
// catálogo: el catálogo devuelve la cadena con "=" (`=D3-E3`) y
// SheetJS escribe `f` sin él (`<f>D3-E3</f>`); con el "=" el
// archivo llevaría `<f>=D3-E3</f>` y Excel no lo reconocería como
// fórmula. Sin valor en caché (`v`): el exportador genérico de la
// isla escribe sus SUMA igual, sin caché, y Excel y LibreOffice
// calculan al abrir.
function celdaFormula(cadenaCatalogo) {
  return { f: cadenaCatalogo.slice(1) };
}

// El saldo insoluto de una fila de Detalle (Fase 4, Paso 7): la
// fórmula de resta de su misma fila — saldo anterior menos importe
// pagado — emitida por el catálogo (`resta`), con las celdas de
// `COLUMNAS_DETALLE`. Solo cuando ambos operandos son números
// finitos: si falta uno, la celda es "—" (el marcador de valor
// ausente del libro) y no una fórmula sobre texto, que Excel
// mostraría como #VALUE!. La regla "no se escribe el insoluto como
// valor" del plan prohíbe pegar el resultado calculado; "—" no es
// un resultado: es la misma marca de ausencia que lleva cualquier
// otra columna cuando el XML no trae el dato.
function celdaInsoluto(saldoAnt, pagado, filaExcel) {
  if (
    typeof saldoAnt !== "number" || !Number.isFinite(saldoAnt)
    || typeof pagado !== "number" || !Number.isFinite(pagado)
  ) {
    return "—";
  }
  return celdaFormula(resta(
    celdaDetalle(COLUMNAS_DETALLE.SALDO_ANTERIOR, filaExcel),
    celdaDetalle(COLUMNAS_DETALLE.IMPORTE_PAGADO, filaExcel),
  ));
}

// La factura de un documento, como la muestra la vista Detalle:
// el IdDocumento con su Serie-Folio entre paréntesis, o solo la
// Serie-Folio, o "—" si no hay nada que mostrar.
function textoFactura(documento) {
  const serieFolio = [documento?.serie, documento?.folio]
    .filter((parte) => parte != null && parte !== "")
    .join("-");
  if (documento?.idDocumento == null) return serieFolio || "—";
  return serieFolio ? `${documento.idDocumento} (${serieFolio})` : documento.idDocumento;
}

// Las filas de Detalle, en el mismo orden que la vista
// (`filasDetallePagos` en workspace.js): por complemento y luego
// por parcialidad; los documentos sin parcialidad van al final de
// su complemento. `Array.prototype.sort` es estable: dos
// documentos del mismo complemento con la misma parcialidad
// mantienen el orden del modelo (el del XML). El insoluto se
// escribe DESPUÉS de ordenar, porque su fórmula lleva el número de
// fila de Excel de su propia fila (datos desde la fila 3).
function filasDetalle(modelo) {
  const complementoPorId = new Map(
    modelo.complementos.map((complemento) => [complemento?.id, complemento ?? null]),
  );
  const operacionPorId = new Map(
    modelo.operaciones.map((operacion) => [operacion?.id, operacion ?? null]),
  );
  const filas = modelo.documentos.map((documento) => {
    const operacion = operacionPorId.get(documento?.operacionId) ?? null;
    const complementoId =
      operacion && typeof operacion.complementoId === "number" ? operacion.complementoId : -1;
    const complemento = complementoId >= 0 ? complementoPorId.get(complementoId) ?? null : null;
    return {
      complementoId,
      numParcialidad: documento?.numParcialidad ?? null,
      saldoAnt: documento?.impSaldoAnt ?? null,
      pagado: documento?.impPagado ?? null,
      fila: [
        textoFactura(documento),
        celda(complemento?.uuid),
        celda(documento?.numParcialidad),
        celda(documento?.impSaldoAnt),
        celda(documento?.impPagado),
        // El insoluto se escribe tras ordenar (Paso 7): su fórmula
        // lleva la fila de Excel de su propia fila.
        null,
        celda(documento?.estado),
      ],
    };
  });
  filas.sort((a, b) => {
    if (a.complementoId !== b.complementoId) return a.complementoId - b.complementoId;
    if (a.numParcialidad == null && b.numParcialidad == null) return 0;
    if (a.numParcialidad == null) return 1;
    if (b.numParcialidad == null) return -1;
    return a.numParcialidad - b.numParcialidad;
  });
  return filas.map(({ fila, saldoAnt, pagado }, indice) => {
    fila[COLUMNAS_DETALLE.SALDO_INSOLUTO] = celdaInsoluto(saldoAnt, pagado, indice + 3);
    return fila;
  });
}

// La clave de forma de pago de una operación, como texto (Fase 4,
// Paso 8): la clave SAT es texto ("03", no 3) porque los COUNTIF y
// SUMIF del Paso 9 la buscan por su clave exacta, y un número 3
// perdería el cero inicial. El modelo trae la clave como texto (el
// parser la deja recortada con `normalizarClave`), pero el libro no
// depende de eso: si llega como número, se reexpande a su forma
// canónica de dos dígitos — el tipo número no puede llevar el cero
// inicial, así que 3 solo puede ser "03" — y si no hay clave
// válida, la celda es "—", el marcador de valor ausente del libro.
// Una clave de texto se respeta tal cual, sin rellenarla: el libro
// es fiel al modelo (el agregado la agrupa con esa misma clave, así
// que Registro y Resumen no pueden discrepar). No se filtra por el
// catálogo: una clave desconocida la juzga la V4 en la vista, y el
// libro no esconde lo que la vista muestra.
function celdaFormaPago(formaPago) {
  if (typeof formaPago === "number") {
    if (!Number.isInteger(formaPago) || formaPago < 1 || formaPago > 99) return "—";
    return String(formaPago).padStart(2, "0");
  }
  return normalizarClave(formaPago) ?? "—";
}

// Una fila de Registro para una operación: cada columna se escribe
// por su constante de `COLUMNAS_REGISTRO`, nunca por su posición en
// la lista (Fase 4, Paso 8). La columna de forma de pago es estable
// y nombrada en el código, y es la misma constante que usan las
// fórmulas que la referencian (Paso 9): si el orden de las columnas
// cambiara, las filas seguirían a la constante.
function filaRegistro(operacion) {
  const fila = [];
  fila[COLUMNAS_REGISTRO.FECHA_PAGO] = celda(operacion?.fechaPago);
  fila[COLUMNAS_REGISTRO.FORMA_PAGO] = celdaFormaPago(operacion?.formaPago);
  fila[COLUMNAS_REGISTRO.MONEDA] = celda(operacion?.moneda);
  fila[COLUMNAS_REGISTRO.MONTO] = celda(operacion?.monto);
  fila[COLUMNAS_REGISTRO.NUM_OPERACION] = celda(operacion?.numOperacion);
  fila[COLUMNAS_REGISTRO.BANCO] = celda(operacion?.nomBancoOrdExt);
  fila[COLUMNAS_REGISTRO.CTA_ORDENANTE] = celda(operacion?.ctaOrdenante);
  fila[COLUMNAS_REGISTRO.CTA_BENEFICIARIO] = celda(operacion?.ctaBeneficiario);
  return fila;
}

// Las filas del Catálogo (Fase 5, Paso 3): una por escenario de
// `ESCENARIOS_PAGOS`, en el orden de la matriz, con sus cuatro
// campos y el veredicto esperado de cada regla en el orden de
// `REGLAS_CATALOGO`. La hoja no toma ningún dato del modelo: es
// la misma para cualquier sesión (el plan: exportar desde
// cualquier sesión produce la misma hoja de catálogo). Ninguna
// fórmula: la hoja es referencia estática, como fija el contrato.
function filasCatalogo() {
  return ESCENARIOS_PAGOS.map((escenario) => {
    const fila = [];
    fila[COLUMNAS_CATALOGO.ESCENARIO] = escenario?.id ?? "—";
    fila[COLUMNAS_CATALOGO.NOMBRE] = escenario?.nombre ?? "—";
    fila[COLUMNAS_CATALOGO.DESCRIPCION] = escenario?.descripcion ?? "—";
    fila[COLUMNAS_CATALOGO.DEBERIA_PASAR] = escenario?.deberiaPasar ?? "—";
    for (const regla of REGLAS_CATALOGO) {
      fila[COLUMNAS_CATALOGO[regla]] = escenario?.validaciones?.[regla] ?? "—";
    }
    return fila;
  });
}

// Las filas de Registro, en el mismo orden que la vista
// (`filasRegistroPagos` en workspace.js): por fecha de pago
// descendente; las operaciones sin fecha van al final. Sin totales
// al pie (plan, Paso 8): los totales viven en el Resumen y
// referencian esta hoja. Las cuentas van COMPLETAS, no
// enmascaradas: así lo fijó la Fase 2 para el Excel (la ventana las
// enmascara; el archivo no).
function filasRegistro(modelo) {
  const filas = [...modelo.operaciones];
  filas.sort((a, b) => {
    if (a?.fechaPago == null && b?.fechaPago == null) return 0;
    if (a?.fechaPago == null) return 1;
    if (b?.fechaPago == null) return -1;
    if (a.fechaPago === b.fechaPago) return 0;
    return a.fechaPago < b.fechaPago ? 1 : -1;
  });
  return filas.map(filaRegistro);
}

// Las filas del Resumen (Fase 4, Paso 9): ningún número va como
// valor pegado — cada celda numérica es una fórmula viva del
// catálogo o "—" cuando no hay dato (la puerta de la fase).
// `resumenPagos` sigue siendo la única fuente de la FORMA: dice
// qué filas existen (qué monedas llevan total, si hay duplicados,
// qué (moneda, clave) lleva la distribución); los VALORES los
// calculan las fórmulas sobre Detalle, Registro y la propia hoja.
//
// El diseño, celda por celda:
// - Complementos: COUNTIF sobre la columna Estado del bloque de
//   complementos al pie ("Incluido"). Ni Detalle ni Registro
//   listan todos los complementos (cinco del fixture no tienen
//   operación), así que ningún COUNTIF sobre ellos puede dar 15.
// - CFDI relacionados: COUNTIF sobre la lista de IdDocumento
//   distintos al pie ("<>"). La columna Factura de Detalle lleva
//   "IdDocumento (SERIE-FOLIO)" y dos documentos pueden compartir
//   un IdDocumento, así que contar filas de Detalle sobrecontaría.
// - Operaciones / Documentos: COUNTIF "<>" sobre la primera
//   columna de Registro / Detalle (cada fila de datos tiene texto
//   ahí, o "—").
// - Total pagado: SUMA sobre la columna Monto de Registro; con
//   varias monedas o un importe sin moneda es "—" y cada moneda
//   lleva su fila con SUMIF sobre la columna Moneda.
// - Liquidados / Con saldo: COUNTIF sobre la columna Estado de
//   Detalle ("liquidado" / "con saldo").
// - Duplicados excluidos: COUNTIF sobre la columna Estado del
//   bloque de complementos ("Duplicado").
// - Distribución, una fila por (moneda, clave): Operaciones con
//   COUNTIFS (forma y moneda), Importe con SUMIFS (forma y
//   moneda), Porcentaje como división sobre el total de su moneda
//   en la propia hoja. Un solo COUNTIF/SUMIF no basta: con dos
//   monedas, contar por clave contaría las operaciones de la otra
//   moneda. La fila sin moneda conocida busca la moneda "—", que
//   es como Registro escribe la moneda ausente.
// - Los bloques de control al pie son DATOS DE TEXTO (UUID,
//   "Incluido"/"Duplicado", IdDocumento): la puerta prohíbe
//   números pegados, no los datos de los que las fórmulas cuentan.
//
// Las filas de Detalle y Registro son las del modelo conservado
// (sin duplicados): las fórmulas tienen que reproducir
// `resumenPagos`, que excluye las copias. `contexto` trae los
// conteos de filas de ambas hojas y las dos listas de texto.
//
// Devuelve `{ filas, moneyCells }`: `moneyCells` son las celdas
// de importe del Resumen en coordenadas de `filas` ([fila,
// columna], base cero) — el total pagado, los totales por moneda
// y los importes de la distribución — para que el exportador les
// ponga el formato de moneda; los conteos y los porcentajes no lo
// llevan.
function filasResumen(resumen, contexto) {
  const { filasDetalle, filasRegistro, complementos, cfdis } = contexto;
  const distribucion = resumen.distribucionPorFormaPago ?? [];
  const porMoneda = resumen.totalPagadoPorMoneda ?? {};

  // El diseño de la hoja, en filas de Excel: el encabezado va en
  // la 2 (la 1 es el título, que antepone `hoja()`), así que la
  // fila de Excel de `filas[i]` es i + 2. Las fórmulas de los KPI
  // miran a los bloques al pie, así que todas las filas se calculan
  // antes de escribir ninguna.
  const filaExcel = (indice) => indice + 2;
  let indice = 0;
  indice += 1; // encabezado Concepto|Valor
  const filaKpi = {};
  for (const [, clave] of KPI_RESUMEN) {
    filaKpi[clave] = filaExcel(indice);
    indice += 1;
  }
  const filaTotalPorMoneda = {};
  if (resumen.totalPagado === null) {
    for (const moneda of Object.keys(porMoneda)) {
      filaTotalPorMoneda[moneda] = filaExcel(indice);
      indice += 1;
    }
  }
  if (resumen.duplicadosExcluidos > 0) {
    indice += 1; // fila "Duplicados excluidos"
  }
  indice += 1; // fila en blanco
  indice += 1; // encabezado de la distribución
  const filaDistribucion = distribucion.map(() => {
    const fila = filaExcel(indice);
    indice += 1;
    return fila;
  });
  indice += 1; // fila en blanco
  indice += 1; // título "Complementos de la sesión"
  indice += 1; // encabezado UUID|Estado
  const filaIniComplementos = filaExcel(indice);
  indice += complementos.length;
  indice += 1; // fila en blanco
  indice += 1; // título "CFDI relacionados"
  indice += 1; // encabezado IdDocumento
  const filaIniCfdis = filaExcel(indice);

  // Los rangos de datos de Detalle y Registro (modelo conservado).
  const rangoRegistro = (columna) =>
    rangoHoja(HOJA_REGISTRO, columna, 3, filasRegistro);
  const rangoDetalle = (columna) =>
    rangoHoja(HOJA_DETALLE, columna, 3, filasDetalle);
  const rangoComplementos = (columna) =>
    rangoPropio(columna, filaIniComplementos, complementos.length);
  const rangoCfdis = rangoPropio(
    COLUMNAS_BLOQUE_CFDI.ID_DOCUMENTO,
    filaIniCfdis,
    cfdis.length,
  );

  // La celda del Valor de cada KPI: una fórmula del catálogo, o
  // "—" cuando el Resumen no tiene ese número (el total único con
  // varias monedas o un importe sin moneda).
  const valorKpi = {
    complementos: celdaFormula(contarSi(
      rangoComplementos(COLUMNAS_BLOQUE_COMPLEMENTOS.ESTADO),
      "Incluido",
    )),
    cfdiRelacionados: celdaFormula(contarSi(rangoCfdis, "<>")),
    operaciones: celdaFormula(contarSi(
      rangoRegistro(COLUMNAS_REGISTRO.FECHA_PAGO),
      "<>",
    )),
    documentos: celdaFormula(contarSi(
      rangoDetalle(COLUMNAS_DETALLE.FACTURA),
      "<>",
    )),
    totalPagado: resumen.totalPagado === null
      ? "—"
      : celdaFormula(suma(rangoRegistro(COLUMNAS_REGISTRO.MONTO))),
    liquidados: celdaFormula(contarSi(
      rangoDetalle(COLUMNAS_DETALLE.ESTADO),
      "liquidado",
    )),
    conSaldo: celdaFormula(contarSi(
      rangoDetalle(COLUMNAS_DETALLE.ESTADO),
      "con saldo",
    )),
  };

  const filas = [["Concepto", "Valor"]];
  const moneyCells = [];
  for (const [etiqueta, clave] of KPI_RESUMEN) {
    filas.push([etiqueta, valorKpi[clave]]);
    if (clave === "totalPagado" && resumen.totalPagado !== null) {
      moneyCells.push([filas.length - 1, COLUMNAS_RESUMEN.VALOR]);
    }
  }
  if (resumen.totalPagado === null) {
    for (const moneda of Object.keys(porMoneda)) {
      filas.push([
        `Total pagado (${moneda})`,
        celdaFormula(sumarSi(
          rangoRegistro(COLUMNAS_REGISTRO.MONEDA),
          moneda,
          rangoRegistro(COLUMNAS_REGISTRO.MONTO),
        )),
      ]);
      moneyCells.push([filas.length - 1, COLUMNAS_RESUMEN.VALOR]);
    }
  }
  if (resumen.duplicadosExcluidos > 0) {
    filas.push([
      "Duplicados excluidos",
      celdaFormula(contarSi(
        rangoComplementos(COLUMNAS_BLOQUE_COMPLEMENTOS.ESTADO),
        "Duplicado",
      )),
    ]);
  }
  filas.push([]);
  filas.push(["Forma de pago", "Operaciones", "Importe", "Porcentaje"]);
  distribucion.forEach((filaDist, j) => {
    const fila = filaDistribucion[j];
    const criterioMoneda = filaDist.moneda ?? "—";
    const filaTotal = resumen.totalPagado !== null
      ? filaKpi.totalPagado
      : filaTotalPorMoneda[filaDist.moneda];
    filas.push([
      filaDist.formaPago,
      celdaFormula(contarSiConjunto(
        rangoRegistro(COLUMNAS_REGISTRO.FORMA_PAGO),
        filaDist.formaPago,
        rangoRegistro(COLUMNAS_REGISTRO.MONEDA),
        criterioMoneda,
      )),
      celdaFormula(sumarSiConjunto(
        rangoRegistro(COLUMNAS_REGISTRO.MONTO),
        rangoRegistro(COLUMNAS_REGISTRO.FORMA_PAGO),
        filaDist.formaPago,
        rangoRegistro(COLUMNAS_REGISTRO.MONEDA),
        criterioMoneda,
      )),
      filaDist.porcentaje === null
        ? "—"
        : celdaFormula(porcentaje(
          celdaResumen(COLUMNAS_DISTRIBUCION.IMPORTE, fila),
          celdaResumen(COLUMNAS_RESUMEN.VALOR, filaTotal),
        )),
    ]);
    moneyCells.push([filas.length - 1, COLUMNAS_DISTRIBUCION.IMPORTE]);
  });
  filas.push([]);
  filas.push(["Complementos de la sesión"]);
  filas.push(["UUID", "Estado"]);
  for (const complemento of complementos) {
    filas.push([
      complemento.uuid,
      complemento.duplicado ? "Duplicado" : "Incluido",
    ]);
  }
  filas.push([]);
  filas.push(["CFDI relacionados"]);
  filas.push(["IdDocumento"]);
  for (const idDocumento of cfdis) {
    filas.push([idDocumento]);
  }
  return { filas, moneyCells };
}

// Una hoja de la especificación que `buildTablasHibridoWorkbookDownload`
// acepta: nombre, filas (título en la fila 1, encabezados en la 2,
// datos desde la 3), anchos, y qué columnas llevan formato de moneda.
// `moneyCells` son celdas sueltas con formato de moneda ([fila,
// columna] en coordenadas de `filas`, base cero): `hoja()` suma 1
// por la fila del título que antepone.
function hoja(nombre, filas, moneyCells = []) {
  const spec = {
    name: nombre,
    rows: [[TITULOS[nombre]], ...filas],
    cols: ANCHOS[nombre].map((wch) => ({ wch })),
    headerRow: 2,
    titleRow: 1,
    moneyFormat: MONEY_FORMAT,
    moneyCols: COLUMNAS_MONEDA[nombre],
  };
  if (moneyCells.length > 0) {
    spec.moneyCells = moneyCells.map(([fila, columna]) => [fila + 1, columna]);
  }
  return spec;
}

/**
 * Construye la especificación del libro de Excel de Pagos 2.0 a
 * partir del contrato de exportación: las cuatro hojas en orden
 * fijo, con el insoluto de Detalle como fórmula de resta viva
 * (Paso 7) y el Resumen entero como fórmulas vivas (Paso 9: ningún
 * número del Resumen va como valor pegado).
 *
 * Detalle y Registro se construyen sobre el modelo conservado
 * (sin las copias duplicadas que V7 excluye): las fórmulas del
 * Resumen tienen que reproducir `resumenPagos`, y `resumenPagos`
 * excluye las copias. El resumen en sí se calcula sobre el modelo
 * completo (así `duplicadosExcluidos` dice cuántas copias se
 * apartaron); las dos listas de texto al pie del Resumen salen de
 * ambos: los UUID de todos los complementos (con su marca de
 * duplicado) y los IdDocumento distintos de los documentos
 * conservados.
 *
 * @param {{ complementos: Array, operaciones: Array, documentos: Array,
 *   errores?: Array, noAplica?: Array }} modelo el modelo Pagos de
 *   la sesión activa (o el subconjunto que le pase quien lo llame,
 *   ya filtrado con `aplicarAlcance`).
 * @param {object} config la configuración efectiva del motor (la
 *   que devuelve `resolvePagosConfig`, con `sistema: PAGOS_DEFAULTS`):
 *   debe traer `tolerancia` y `resumenGraficoMedida` (la exige el
 *   contrato, aunque el esqueleto no las use todavía).
 * @param {{ fileName?: string }} [opciones] el nombre del archivo
 *   descargado (por defecto `pagos.xlsx`; la ventana del Paso 11
 *   pasa `Pagos-{RFC}-{sesion}.xlsx`).
 * @returns {{ sheets: Array, fileName: string }} la especificación
 *   del libro, lista para `buildTablasHibridoWorkbookDownload`:
 *   cuatro hojas en el orden del contrato, cada una con su título,
 *   sus encabezados y sus filas: Detalle lleva el insoluto como
 *   fórmula de resta viva y el Resumen lleva todos sus números
 *   como fórmulas vivas sobre Detalle, Registro y la propia hoja.
 * @throws {TypeError} si el modelo no trae las tres tablas como
 *   listas, si la configuración no es un objeto o le falta
 *   `tolerancia` o `resumenGraficoMedida`, o si `fileName` no es un
 *   texto no vacío.
 */
export function buildPagosWorkbookSpec(modelo, config, opciones = {}) {
  const contrato = crearContratoExportacion(modelo, config);
  if (
    opciones.fileName !== undefined
    && (typeof opciones.fileName !== "string" || opciones.fileName === "")
  ) {
    throw new TypeError(
      "buildPagosWorkbookSpec espera fileName como texto no vacío (o ausente, para usar pagos.xlsx).",
    );
  }
  const modeloContrato = contrato.modelo;
  const resumen = resumenPagos(modeloContrato);
  const { modelo: modeloConservado, excluidos } = excluirDuplicados(modeloContrato);
  const excluidosIds = new Set(excluidos.map((copia) => copia.complementoId));
  const complementos = modeloContrato.complementos.map((complemento) => ({
    uuid: typeof complemento?.uuid === "string" && complemento.uuid !== ""
      ? complemento.uuid
      : "—",
    duplicado: excluidosIds.has(complemento?.id),
  }));
  const cfdis = [];
  {
    const vistos = new Set();
    for (const documento of modeloConservado.documentos) {
      const id = documento?.idDocumento ?? null;
      if (id === null || id === "") continue;
      if (vistos.has(String(id))) continue;
      vistos.add(String(id));
      cfdis.push(String(id));
    }
  }
  const filasDet = filasDetalle(modeloConservado);
  const filasReg = filasRegistro(modeloConservado);
  const { filas: filasRes, moneyCells } = filasResumen(resumen, {
    filasDetalle: filasDet.length,
    filasRegistro: filasReg.length,
    complementos,
    cfdis,
  });
  return {
    sheets: [
      hoja(HOJA_RESUMEN, filasRes, moneyCells),
      hoja(HOJA_DETALLE, [ENCABEZADOS_DETALLE, ...filasDet]),
      hoja(HOJA_REGISTRO, [ENCABEZADOS_REGISTRO, ...filasReg]),
      hoja(HOJA_CATALOGO, [ENCABEZADOS_CATALOGO, ...filasCatalogo()]),
    ],
    fileName: opciones.fileName ?? NOMBRE_ARCHIVO_PAGOS,
  };
}
