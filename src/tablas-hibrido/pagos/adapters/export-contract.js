// Sección 0, Función 7, Paso 8 — Contrato de exportación del motor.
//
// Declara qué necesita la exportación: el modelo, la configuración
// efectiva y el catálogo de fórmulas. No genera ningún archivo: la
// generación es la Fase 4 (`workbook.js`), que toma este contrato y
// escribe el libro. Convertir a Slides queda fuera de alcance: este
// contrato no admite ningún formato distinto de `xlsx` y la Fase 4 no
// debe reintroducirlo (ver `FORMATOS_EXCLUIDOS`).
//
// El contrato es una declaración de intención, no un archivo: las
// cuatro hojas van declaradas (nombre, vista y fuente de sus datos)
// aunque todavía no se escriban, y `archivo` es `null` hasta que la
// Fase 4 lo genere. Así la Fase 4 recibe un contrato cerrado y no
// tiene que decidir a mitad de camino qué datos necesita: el error
// que este paso evita es descubrir a mitad de la exportación que
// falta un dato y parchearlo leyendo la pantalla en vez del modelo.
//
// Las cuatro hojas, en el orden del spec §8, con su fuente:
// - `Resumen_Ejecutivo`: el agregado del periodo (KPIs y
//   distribución por forma de pago), que calcula la Fase 4
//   (`aggregate.js`) sobre el modelo; lleva fórmulas vivas
//   (COUNTIF/SUMIF sobre Registro y referencias cruzadas).
// - `Detalle_DoctosRelacionados`: una fila por documento del
//   modelo (`modelo.documentos`); el saldo insoluto va como
//   fórmula (`=SaldoAnt - Pagado`), nunca como valor.
// - `Registro_Pagos_CFD`: una fila por operación del modelo
//   (`modelo.operaciones`); es la fuente de los COUNTIF/SUMIF del
//   Resumen, así que su columna de forma de pago lleva las claves
//   SAT como texto ("03", no 3).
// - `Catalogo_Escenarios`: hoja estática de referencia SAT, sin
//   datos del modelo y sin fórmulas; su contenido es el de la
//   Vista 4 (Fase 5).
//
// El contrato guarda la referencia al modelo que recibe: la Fase 4
// lo lee y nunca lo muta (ninguna función del motor muta el
// modelo); si la exportación debe cubrir solo una parte, quien
// llama aplica antes `aplicarAlcance` (`core/scope.js`) y pasa el
// subconjunto. La configuración efectiva sí va copiada: mutar la
// del contrato no toca la del llamador.
//
// Lo que `export-contract.js` NO hace: no genera ningún archivo ni
// toca `excel.js`; no decide qué formato usar (solo `xlsx`); no
// calcula ningún total ni agrega nada (eso es `aggregate.js`, Fase
// 4); no valida importes ni saldos (eso son las validaciones V1–V8,
// Fase 2); no toca el DOM, la red, `sessionStorage` ni Supabase.

import {
  suma,
  contarSi,
  contarSiConjunto,
  sumarSi,
  sumarSiConjunto,
  si,
  porcentaje,
  promedio,
  resta,
} from "../core/formulas.js";

// Único formato admitido por la exportación.
export const FORMATO_EXPORTACION = "xlsx";

// Formatos fuera de alcance: la conversión a Slides no forma parte
// de la exportación y no debe reintroducirse. No es una lista de
// "pendientes": es una exclusión escrita para que nadie la añada
// después como si fuera un hueco del contrato.
export const FORMATOS_EXCLUIDOS = Object.freeze(["slides"]);

// Las cuatro hojas declaradas, en el orden del spec §8. Cada
// entrada es la intención de la hoja, no su contenido: `fuente`
// dice de dónde toma la Fase 4 sus datos (`"agregado"` es el
// cálculo de `aggregate.js` sobre el modelo; `"documentos"` y
// `"operaciones"` son las tablas del modelo; `"estatica"` no toma
// datos del modelo) y `formulas` dice si la hoja lleva fórmulas
// vivas (el Catálogo es estático, sin fórmulas).
export const HOJAS_EXPORTACION = Object.freeze([
  Object.freeze({
    nombre: "Resumen_Ejecutivo",
    vista: "resumen",
    fuente: "agregado",
    formulas: true,
  }),
  Object.freeze({
    nombre: "Detalle_DoctosRelacionados",
    vista: "detalle",
    fuente: "documentos",
    formulas: true,
  }),
  Object.freeze({
    nombre: "Registro_Pagos_CFD",
    vista: "registro",
    fuente: "operaciones",
    formulas: true,
  }),
  Object.freeze({
    nombre: "Catalogo_Escenarios",
    vista: "catalogo",
    fuente: "estatica",
    formulas: false,
  }),
]);

// El catálogo cerrado de fórmulas que la exportación puede usar: las
// nueve funciones de `core/formulas.js`, sin más. La Fase 4 construye
// todas sus fórmulas con este catálogo; ninguna otra cadena de
// fórmula puede aparecer en el libro. La séptima es `resta` (Fase 4,
// Paso 7): el plan ordena el insoluto de Detalle como resta "tomada
// del catálogo", y el catálogo de seis no podía emitirla. La octava
// y la novena son `contarSiConjunto` y `sumarSiConjunto` (Fase 4,
// Paso 9): la distribución agrupa por (moneda, clave) y un solo
// COUNTIF/SUMIF no puede filtrar por las dos a la vez.
const FORMULAS = Object.freeze({
  suma,
  contarSi,
  contarSiConjunto,
  sumarSi,
  sumarSiConjunto,
  si,
  porcentaje,
  promedio,
  resta,
});

const TABLAS_MODELO = ["complementos", "operaciones", "documentos"];

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Valida que el valor sea el modelo Pagos: objeto plano con las tres
// tablas como listas. `errores` y `noAplica` son opcionales: si
// faltan se tratan como listas vacías, como hace `buildPagosModel`
// con `errores`. Misma guarda que `aplicarAlcance` (`core/scope.js`).
function exigirModelo(modelo) {
  if (!esObjetoPlano(modelo)) {
    throw new TypeError(
      "crearContratoExportacion espera el modelo Pagos ({ complementos, operaciones, documentos }).",
    );
  }
  for (const tabla of TABLAS_MODELO) {
    if (!Array.isArray(modelo[tabla])) {
      throw new TypeError(
        `crearContratoExportacion espera el modelo Pagos con la tabla "${tabla}" como lista.`,
      );
    }
  }
  for (const lista of ["errores", "noAplica"]) {
    if (modelo[lista] !== undefined && !Array.isArray(modelo[lista])) {
      throw new TypeError(
        `crearContratoExportacion espera "${lista}" como lista (o ausente).`,
      );
    }
  }
}

// Valida que la configuración efectiva traiga lo que la exportación
// necesita, para que la Fase 4 no lo descubra a mitad de camino:
// `tolerancia` (los totales del libro se juzgan con ella) y
// `resumenGraficoMedida` (la medida del gráfico del Resumen). Una
// configuración sin esas claves es un error de uso del llamador
// (TypeError), nunca un contrato al que le falta un dato en silencio:
// quien llama pasa la configuración que devuelve
// `resolvePagosConfig` (con `sistema: PAGOS_DEFAULTS`), que siempre
// las trae.
function exigirConfig(config) {
  if (!esObjetoPlano(config)) {
    throw new TypeError(
      "crearContratoExportacion espera la configuración efectiva del motor (la que devuelve resolvePagosConfig).",
    );
  }
  if (typeof config.tolerancia !== "number" || !Number.isFinite(config.tolerancia)) {
    throw new TypeError(
      "crearContratoExportacion espera la configuración efectiva con `tolerancia` como número finito: sin ella los totales del libro no se pueden juzgar.",
    );
  }
  if (
    typeof config.resumenGraficoMedida !== "string" ||
    config.resumenGraficoMedida === ""
  ) {
    throw new TypeError(
      "crearContratoExportacion espera la configuración efectiva con `resumenGraficoMedida` como texto no vacío: sin ella el Resumen no sabe qué medida graficar.",
    );
  }
}

/**
 * Construye el contrato de exportación del motor: qué necesita la
 * exportación, sin generar ningún archivo.
 *
 * @param {{ complementos: Array, operaciones: Array, documentos: Array,
 *   errores?: Array, noAplica?: Array }} modelo el modelo Pagos que
 *   construye `buildPagosModel` (o un subconjunto válido de
 *   `aplicarAlcance`, si la exportación cubre solo una parte).
 * @param {object} config la configuración efectiva del motor (la que
 *   devuelve `resolvePagosConfig`, con `sistema: PAGOS_DEFAULTS`):
 *   debe traer `tolerancia` y `resumenGraficoMedida`.
 * @returns {{ formato: string, hojas: Array, modelo: object,
 *   config: object, formulas: object, archivo: null }} el contrato:
 *   el formato (`"xlsx"`), las cuatro hojas declaradas como
 *   intención (en el orden del spec §8), el modelo (por referencia:
 *   la Fase 4 lo lee, nunca lo muta), una copia de la
 *   configuración efectiva, el catálogo cerrado de fórmulas y
 *   `archivo: null` (aún no generado: la Fase 4 lo escribe).
 *   El objeto devuelto está congelado: la declaración no se puede
 *   alterar después de construirla.
 * @throws {TypeError} si el modelo no trae las tres tablas como
 *   listas o si la configuración no es un objeto o le falta
 *   `tolerancia` o `resumenGraficoMedida`.
 */
export function crearContratoExportacion(modelo, config) {
  exigirModelo(modelo);
  exigirConfig(config);
  return Object.freeze({
    formato: FORMATO_EXPORTACION,
    hojas: HOJAS_EXPORTACION,
    modelo,
    config: { ...config },
    formulas: FORMULAS,
    archivo: null,
  });
}
