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
// por su clave exacta — y los KPI del Resumen van como los valores
// de `aggregate.js` (el Paso 9 los convierte en COUNTIF/SUMIF y
// referencias cruzadas). La
// puerta de la fase — ningún número del Resumen como valor pegado en
// el Excel — se cumple en el Paso 9, no en el esqueleto: estos
// valores son el andamio que el Paso 9 sustituye, no el libro final.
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
import { resumenPagos } from "../core/aggregate.js";
import { resta } from "../core/formulas.js";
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

// La nota con la que nace Catalogo_Escenarios: la Fase 5 sustituye
// esta hoja por la matriz de 15 escenarios. Solo el título y esta
// nota van en la hoja en este paso.
export const NOTA_CATALOGO_EN_CONSTRUCCION =
  "En construcción: la Fase 5 rellena esta hoja con la matriz de 15 escenarios.";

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
// complemento llevan 38–42 porque son cadenas largas.
const ANCHOS = {
  [HOJA_RESUMEN]: [28, 18, 14, 16],
  [HOJA_DETALLE]: [42, 38, 12, 15, 15, 15, 12],
  [HOJA_REGISTRO]: [14, 12, 10, 15, 16, 24, 20, 20],
  [HOJA_CATALOGO]: [80],
};

// Las columnas con formato de moneda de cada hoja (índices de base
// cero, como las constantes de columnas): solo esas columnas se
// formatean como importe. La Parcialidad de Detalle es un número
// pero NO es un importe: sin esta lista se vería "1.00". El
// Resumen mezcla conteos e importes en la misma columna (Valor),
// así que no lleva formato de moneda en el esqueleto: el Paso 9
// lo revisa cuando las fórmulas lleguen.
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

// Las filas del Resumen, con los valores de `resumenPagos` sobre el
// modelo (esqueleto: valores; el Paso 9 los sustituye por
// fórmulas). Después de los siete KPI van, solo cuando hacen falta:
// los totales por moneda (cuando `totalPagado` es null porque hay
// más de una moneda o un importe sin moneda: nunca se suman monedas
// distintas) y el aviso de duplicados excluidos (cuando V7 apartó
// copias). Luego la distribución por forma de pago, una fila por
// (moneda, clave): la clave como texto, el conteo, el importe y el
// porcentaje, o "—" cuando no hay porcentaje que calcular.
function filasResumen(resumen) {
  const filas = [["Concepto", "Valor"]];
  for (const [etiqueta, clave] of KPI_RESUMEN) {
    filas.push([etiqueta, celda(resumen[clave])]);
  }
  if (resumen.totalPagado === null) {
    for (const [moneda, total] of Object.entries(resumen.totalPagadoPorMoneda ?? {})) {
      filas.push([`Total pagado (${moneda})`, total]);
    }
  }
  if (resumen.duplicadosExcluidos > 0) {
    filas.push(["Duplicados excluidos", resumen.duplicadosExcluidos]);
  }
  filas.push([]);
  filas.push(["Forma de pago", "Operaciones", "Importe", "Porcentaje"]);
  for (const fila of resumen.distribucionPorFormaPago ?? []) {
    filas.push([
      fila.formaPago,
      fila.operaciones,
      fila.importe,
      fila.porcentaje ?? "—",
    ]);
  }
  return filas;
}

// Una hoja de la especificación que `buildTablasHibridoWorkbookDownload`
// acepta: nombre, filas (título en la fila 1, encabezados en la 2,
// datos desde la 3), anchos, y qué columnas llevan formato de moneda.
function hoja(nombre, filas) {
  return {
    name: nombre,
    rows: [[TITULOS[nombre]], ...filas],
    cols: ANCHOS[nombre].map((wch) => ({ wch })),
    headerRow: 2,
    titleRow: 1,
    moneyFormat: MONEY_FORMAT,
    moneyCols: COLUMNAS_MONEDA[nombre],
  };
}

/**
 * Construye la especificación del libro de Excel de Pagos 2.0 a
 * partir del contrato de exportación: las cuatro hojas en orden
 * fijo, con los valores del modelo como esqueleto y la fórmula del
 * insoluto en Detalle (Paso 7; el Resumen sigue como valores hasta
 * el Paso 9).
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
 *   fórmula de resta viva, el resto son valores del modelo.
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
  return {
    sheets: [
      hoja(HOJA_RESUMEN, filasResumen(resumen)),
      hoja(HOJA_DETALLE, [ENCABEZADOS_DETALLE, ...filasDetalle(modeloContrato)]),
      hoja(HOJA_REGISTRO, [ENCABEZADOS_REGISTRO, ...filasRegistro(modeloContrato)]),
      hoja(HOJA_CATALOGO, [[NOTA_CATALOGO_EN_CONSTRUCCION]]),
    ],
    fileName: opciones.fileName ?? NOMBRE_ARCHIVO_PAGOS,
  };
}
