// ============================================================================
// RETENCIONES VIGENTES 2026 — ISR e IVA
// Fuentes OFICIALES verificadas (textos consultados el 2026-12-01):
// - LISR (Camara de Diputados, https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf,
//   ultima reforma DOF 01-04-2024): arts. 54, 96, 106, 113-J, 116 y 140.
// - LIVA (Camara de Diputados, https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf,
//   ultima reforma DOF 12-11-2021): arts. 1, 1-A (fracciones II y III; la IV esta
//   derogada por DOF 23-04-2021).
// - Reglamento de la LIVA, art. 3 (ultima reforma DOF 25-09-2014,
//   https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LIVA_250914.pdf):
//   retencion de IVA por las dos terceras partes (fraccion I) y 4% en
//   autotransporte terrestre de bienes (fraccion II).
// - Ley de Ingresos de la Federacion para 2026, art. 24: retencion anual sobre
//   intereses del sistema financiero (0.90%).
// - Tarifa de ISR por salarios: Anexo 8 RMF 2026, apartado B-V (ver tarifas-isr-2026.js).
// Vigencia: ejercicio fiscal 2026, salvo indicacion en contrario.
// Entero de retenciones: en general a mas tardar el dia 17 del mes inmediato
// siguiente a aquel al que corresponda (arts. 54, 106, 113-J, 116 LISR; 1-A LIVA).
// ============================================================================

export const RETENCIONES_META = {
  fuentes: [
    "LISR arts. 54, 96, 106, 113-J, 116, 140 (https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf)",
    "LIVA arts. 1, 1-A (https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf)",
    "RLIVA art. 3 (https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LIVA_250914.pdf)",
    "LIF 2026 art. 24 (retencion intereses 0.90%)",
    "Anexo 8 RMF 2026, apartado B-V (tarifa ISR salarios)",
  ],
  vigencia: "2026-01-01/2026-12-31",
  fechaVerificacion: "2026-12-01",
};

// `tasa` en decimal sobre la `base` indicada; `tasa: null` = ver nota (no hay tasa
// unica o no se verifico). `tipo`: "ISR" | "IVA".
export const RETENCIONES_2026 = [
  {
    id: "isr-salarios",
    impuesto: "ISR",
    concepto: "Sueldos y salarios (retencion mensual por el patron)",
    retenedor: "Quien haga pagos por sueldos y salarios (art. 96 LISR)",
    retenido: "Trabajador persona fisica",
    tasa: null, base: "Totalidad de los ingresos del mes (tarifa progresiva, no tasa fija)",
    fundamento: "LISR art. 96; tarifa en Anexo 8 RMF 2026, apartado B, fraccion V",
    referenciaTarifa: "./tarifas-isr-2026.js (TARIFA_ISR_MENSUAL_2026)",
    nota: "No se efectua retencion a quien en el mes unicamente perciba un salario minimo general (art. 96, primer parrafo). El ISR retenido se disminuye con el subsidio para el empleo cuando proceda (ver tarifas-isr-2026.js).",
  },
  {
    id: "isr-honorarios-pf-a-pm",
    impuesto: "ISR",
    concepto: "Servicios profesionales prestados por persona fisica a persona moral",
    retenedor: "Persona moral que recibe los servicios profesionales",
    retenido: "Persona fisica prestadora de servicios profesionales",
    tasa: 0.10, base: "Monto de los pagos, sin deduccion alguna y sin considerar el IVA",
    fundamento: "LISR art. 106, parrafo penultimo (reformado DOF 09-12-2019)",
    nota: "Retencion como pago provisional; acreditable contra el impuesto de los pagos provisionales del prestador. La persona moral debe proporcionar comprobante fiscal del impuesto retenido (o aplicarse la opcion del propio art. 106).",
  },
  {
    id: "isr-arrendamiento-pf-a-pm",
    impuesto: "ISR",
    concepto: "Arrendamiento / uso o goce temporal de bienes inmuebles por persona fisica a persona moral",
    retenedor: "Persona moral que paga la renta",
    retenido: "Persona fisica arrendadora",
    tasa: 0.10, base: "Monto de los ingresos por arrendamiento, sin deduccion alguna",
    fundamento: "LISR art. 116, parrafo quinto (reformado DOF 09-12-2019)",
    nota: "Retencion como pago provisional; acreditable contra el pago provisional del arrendador (art. 116, segundo parrafo).",
  },
  {
    id: "isr-resico-pf-a-pm",
    impuesto: "ISR",
    concepto: "Actividades empresariales, profesionales o uso/goce temporal de bienes de persona fisica RESICO a persona moral",
    retenedor: "Persona moral que recibe el bien/servicio",
    retenido: "Persona fisica del Regimen Simplificado de Confianza (art. 113-E LISR)",
    tasa: 0.0125, base: "Monto de los pagos, sin considerar el IVA",
    fundamento: "LISR art. 113-J (adicionado DOF 12-11-2021)",
    nota: "Retencion como pago mensual; se considera en el pago mensual de la persona fisica RESICO. No confundir con la retencion del 10% del art. 106: el 1.25% aplica solo a contribuyentes RESICO.",
  },
  {
    id: "isr-dividendos",
    impuesto: "ISR",
    concepto: "Dividendos o utilidades distribuidos por persona moral residente en Mexico a persona fisica",
    retenedor: "Persona moral que distribuye los dividendos o utilidades",
    retenido: "Persona fisica perceptora del dividendo/utilidad",
    tasa: 0.10, base: "Dividendos o utilidades distribuidos",
    fundamento: "LISR art. 140, segundo parrafo",
    nota: "Tasa ADICIONAL del 10% (ademas del ISR corporativo). El pago es definitivo: se entera conjuntamente con el pago provisional del periodo que corresponda.",
  },
  {
    id: "isr-intereses-sistema-financiero",
    impuesto: "ISR",
    concepto: "Intereses pagados por instituciones del sistema financiero",
    retenedor: "Instituciones que componen el sistema financiero que efectuen pagos por intereses",
    retenido: "Persona que percibe los intereses",
    tasa: 0.009, base: "Monto del capital que de lugar al pago de los intereses (tasa ANUAL; se aplica proporcionalmente al tiempo de la inversion)",
    fundamento: "LISR art. 54 (y art. 135); tasa fijada en LIF 2026, art. 24: 0.90% anual para el ejercicio fiscal de 2026",
    nota: "Retencion como pago provisional. En 2025 la tasa era 0.50%; para 2026 subio a 0.90%. La LISR art. 54 preve excepciones (p. ej. intereses pagados a la Federacion, entidades federativas o municipios); la lista completa de excepciones no se transcribe aqui.",
  },
  {
    id: "iva-dos-terceras-partes",
    impuesto: "IVA",
    concepto: "IVA trasladado por persona fisica a persona moral: servicios personales independientes, comision, uso o goce temporal de bienes",
    retenedor: "Persona moral que recibe el servicio o usa/goza el bien",
    retenido: "Persona fisica prestadora/otorgante",
    tasa: 0.6666666667, base: "IVA trasladado y efectivamente pagado (dos terceras partes de ese IVA)",
    fundamento: "LIVA art. 1-A, fraccion II, incisos a) y d); RLIVA art. 3, fraccion I",
    nota: "Equivale al 10.6667% del subtotal cuando el IVA trasladado es del 16% (calculo derivado: 16% x 2/3). La retencion se efectua al pagar la contraprestacion, sobre lo efectivamente pagado.",
  },
  {
    id: "iva-autotransporte-terrestre",
    impuesto: "IVA",
    concepto: "Servicios de autotransporte terrestre de bienes recibidos por persona moral",
    retenedor: "Persona moral que recibe el servicio",
    retenido: "Persona fisica o moral prestadora del autotransporte terrestre de bienes",
    tasa: 0.04, base: "Valor de la contraprestacion pagada efectivamente",
    fundamento: "LIVA art. 1-A, fraccion II, inciso c); RLIVA art. 3, fraccion II",
    nota: "4% del valor de la contraprestacion (no del IVA trasladado).",
  },
  {
    id: "iva-extranjero-sin-establecimiento",
    impuesto: "IVA",
    concepto: "Adquisicion de bienes tangibles o uso/goce temporal de bienes que enajenen u otorguen residentes en el extranjero sin establecimiento permanente en el pais",
    retenedor: "Persona fisica o moral que adquiera los bienes o los use/goce temporalmente",
    retenido: "Residente en el extranjero sin establecimiento permanente",
    tasa: 1.0, base: "Impuesto trasladado (retencion del total del impuesto que se les traslade)",
    fundamento: "LIVA art. 1-A, fraccion III",
    nota: "La LIVA ordena retener 'el impuesto que se les traslade', sin reduccion en el RLIVA art. 3 para este supuesto; la tasa se expresa como 1.0 (= 100% del IVA trasladado). Verificar el supuesto concreto antes de aplicarla.",
  },
  {
    id: "iva-desperdicios",
    impuesto: "IVA",
    concepto: "Adquisicion de desperdicios por persona moral para insumo industrial o comercializacion",
    retenedor: "Persona moral adquirente",
    retenido: "Enajenante de los desperdicios",
    tasa: null, base: null,
    fundamento: "LIVA art. 1-A, fraccion II, inciso b); RLIVA art. 2 (derogado DOF 25-09-2014)",
    nota: "NO VERIFICADO el porcentaje aplicable vigente: el RLIVA art. 2 que lo regulaba esta derogado y la LIVA no fija la tasa en el art. 1-A. No se incluye tasa; debe verificarse la disposicion vigente (regla RMF/criterio) antes de integrar.",
  },
];

// Derogadas / no vigentes — se documentan para no aplicarlas por error.
export const RETENCIONES_DEROGADAS = [
  {
    id: "iva-subcontratacion-6pct",
    impuesto: "IVA",
    concepto: "Retencion del 6% por subcontratacion de personal (antes LIVA art. 1-A, fraccion IV)",
    tasa: null,
    fundamento: "LIVA art. 1-A, fraccion IV, DEROGADA por decreto DOF 23-04-2021 (texto vigente de la LIVA: 'IV. (Se deroga)').",
    nota: "NO aplicar el 6%: la retencion por subcontratacion ya no existe en la LIVA vigente.",
  },
];

// Pendientes de verificacion contra fuente oficial (NO usar cifras de prensa/memoria).
export const RETENCIONES_PENDIENTES = {
  plataformasDigitales2026: null, // Retenciones de ISR e IVA a enajenantes/prestadores PF y PM por conducto de plataformas digitales de intermediacion (LISR arts. 113-A/113-B y 18-J LIVA, y LIF 2026): las tasas 2026 circularon en prensa, pero NO se verificaron contra el texto DOF en esta entrega.
  pagosAlExtranjero: null, // Tasas de retencion de ISR por pagos a residentes en el extranjero (LISR arts. 153 y ss.): varian por concepto y tratado; no verificadas aqui.
  interesesArt135Detalle: null, // Retencion sobre intereses del art. 135 LISR (tasa LIF 2026 art. 24 ya verificada arriba para el art. 54; el detalle de supuestos del 135 no se transcribio).
  motivo: "Falta contrastar el texto vigente (DOF/Diputados) de la LIF 2026 y de los arts. 113-A, 113-B y 153 y ss. LISR antes de integrar cifras.",
};
