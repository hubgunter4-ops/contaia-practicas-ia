// Sección 0, Paso 4 — Parámetros con valores por defecto en un solo archivo.
//
// Todos los parámetros del motor Pagos viven aquí y solo aquí: es la
// única fuente de verdad. Ningún otro archivo del módulo puede escribir
// un valor de estos "a mano": quien necesita un parámetro lo importa de
// aquí (o lo recibe por la configuración resuelta de la Sección 0,
// Paso 5). Así una regla no puede aceptar con una tolerancia lo que otra
// rechaza con otra: la revisión encontró tolerancias inconsistentes en
// producción y el spec §9 las unifica en una sola.
//
// Los límites de tamaño (25 MB por ZIP, 5 MB por archivo) vivían en
// core/zip.js como constantes exportadas; este paso los mueve aquí y
// zip.js los reexporta con los mismos nombres y valores, sin cambiar su
// API (su test de congelación sigue en verde). Siguen siendo valores
// iniciales, a confirmar con lotes reales de Manuel (decisión abierta 1
// del spec).
//
// Los umbrales de anomalía no tienen valores numéricos en el spec ni en
// el plan: son valores iniciales, a confirmar con lotes reales. Por
// defecto no hay umbral de importe (null = ningún pago se marca por
// importe) y el saldo insoluto negativo sí se marca como anomalía.
// analyze.js (Sección 0, Función 2, Paso 3) los consumirá cuando se
// implemente; este paso solo fija las claves.

export const PAGOS_DEFAULTS = Object.freeze({
  // Tolerancia monetaria única (spec §9). Todas las comparaciones de
  // importes — validaciones V1–V8 (Fase 2) y estado "liquidado" del
  // documento (Fase 1, Paso 9) — usan este valor.
  tolerancia: 0.01,

  // Validaciones activas por defecto: V1–V8, todas activas (spec §9).
  validacionesActivas: Object.freeze({
    V1: true,
    V2: true,
    V3: true,
    V4: true,
    V5: true,
    V6: true,
    V7: true,
    V8: true,
  }),

  // Umbrales de anomalía (valores iniciales, a confirmar).
  umbralesAnomalia: Object.freeze({
    // Importe máximo de un pago en MXN antes de marcarlo como anómalo
    // para revisión. null = sin umbral: ningún pago se marca por importe
    // hasta que Manuel fije un valor con lotes reales.
    montoMaximoPago: null,
    // Un documento con saldo insoluto negativo se marca como anomalía.
    saldoInsolutoNegativo: true,
  }),

  // Medida del gráfico del Resumen: "importe" (no conteo).
  resumenGraficoMedida: "importe",

  // Entradas admitidas: solo ZIP. Ninguna otra fuente (CSV, PDF, .xlsx,
  // web) está habilitada por defecto.
  entradasAdmitidas: Object.freeze(["zip"]),

  // Límites de tamaño en bytes (valores iniciales, a confirmar).
  limites: Object.freeze({
    zipMaxBytes: 25 * 1024 * 1024,
    xmlMaxBytes: 5 * 1024 * 1024,
  }),
});
