// ============================================================================
// TARIFA ISR 2026 (personas fisicas) + SUBSIDIO PARA EL EMPLEO 2026 + TASAS DE IVA
// Fuentes OFICIALES verificadas:
// 1) Tarifa mensual y anual: Anexo 8 de la RMF para 2026, DOF 28-12-2025.
//    PDF oficial del SAT:
//    https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/anexos/Anexo-8-RMF-2026_DOF-28122025.pdf
//    - Mensual: apartado B, fraccion V ("Tarifa aplicable durante 2026 para el
//      calculo de los pagos provisionales mensuales", arts. 96 LISR y 175 de su
//      Reglamento, regla 3.12.2). Es la tarifa de retencion por sueldos y salarios.
//    - Anual: apartado C, fraccion II ("Tarifa para el calculo del impuesto
//      correspondiente al ejercicio de 2026", arts. 97 y 152 LISR, regla 3.17.1).
//    Actualizacion por inflacion (art. 152, ultimo parrafo, LISR): las tasas
//    (1.92%-35%) no cambian; cambian limites y cuotas fijas.
// 2) Subsidio para el empleo 2026: "Decreto por el que se modifica el diverso que
//    otorga el subsidio para el empleo", DOF 31-12-2025
//    (https://dof.gob.mx/nota_detalle.php?codigo=5777649&fecha=31/12/2025),
//    en vigor desde el 01-01-2026. UMA 2026: INEGI, comunicado 1/26 del 08-01-2026,
//    publicado en el DOF el 09-01-2026
//    (https://dof.gob.mx/nota_detalle.php?codigo=5778072&fecha=09/01/2026):
//    diaria $117.31, mensual $3,566.22, anual $42,794.64 (vigentes 01-02-2026).
// 3) IVA: Ley del Impuesto al Valor Agregado (Diputados,
//    https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf, ultima reforma
//    DOF 12-11-2021): art. 1 (tasa general 16%), art. 2-A (tasa 0%).
//    El 8% fronterizo NO es tasa de la LIVA: es un credito equivalente al 50% de
//    la tasa general previsto en el Decreto de estimulos fiscales de la region
//    fronteriza norte, prorrogado por decreto publicado en el DOF el 31-12-2025
//    con vigencia hasta el 31-12-2026 (ver notas en TASAS_IVA_2026).
// Fecha de verificacion: 2026-12-01
// Vigencia: ejercicio fiscal 2026 (01-01-2026/31-12-2026).
// ============================================================================

export const TARIFAS_ISR_2026_META = {
  fuente: "Anexo 8 de la RMF para 2026, DOF 28-12-2025",
  fuenteUrl: "https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/anexos/Anexo-8-RMF-2026_DOF-28122025.pdf",
  vigencia: "2026-01-01/2026-12-31",
  fechaVerificacion: "2026-12-01",
  moneda: "MXN",
};

// Tarifa mensual 2026 (Anexo 8, apartado B-V). ISR = cuotaFija +
// tasaExcedente * (baseGravableMensual - limiteInferior), si la base cae en el renglon.
// limiteSuperior null = "En adelante". Tasas en decimal.
export const TARIFA_ISR_MENSUAL_2026 = [
  { limiteInferior: 0.01, limiteSuperior: 844.59, cuotaFija: 0.0, tasaExcedente: 0.0192 },
  { limiteInferior: 844.6, limiteSuperior: 7168.51, cuotaFija: 16.22, tasaExcedente: 0.064 },
  { limiteInferior: 7168.52, limiteSuperior: 12598.02, cuotaFija: 420.95, tasaExcedente: 0.1088 },
  { limiteInferior: 12598.03, limiteSuperior: 14644.64, cuotaFija: 1011.68, tasaExcedente: 0.16 },
  { limiteInferior: 14644.65, limiteSuperior: 17533.64, cuotaFija: 1339.14, tasaExcedente: 0.1792 },
  { limiteInferior: 17533.65, limiteSuperior: 35362.83, cuotaFija: 1856.84, tasaExcedente: 0.2136 },
  { limiteInferior: 35362.84, limiteSuperior: 55736.68, cuotaFija: 5665.16, tasaExcedente: 0.2352 },
  { limiteInferior: 55736.69, limiteSuperior: 106410.5, cuotaFija: 10457.09, tasaExcedente: 0.3 },
  { limiteInferior: 106410.51, limiteSuperior: 141880.66, cuotaFija: 25659.23, tasaExcedente: 0.32 },
  { limiteInferior: 141880.67, limiteSuperior: 425641.99, cuotaFija: 37009.69, tasaExcedente: 0.34 },
  { limiteInferior: 425642.0, limiteSuperior: null, cuotaFija: 133488.54, tasaExcedente: 0.35 },
];

// Tarifa anual del ejercicio 2026 (Anexo 8, apartado C-II, arts. 97 y 152 LISR).
export const TARIFA_ISR_ANUAL_2026 = [
  { limiteInferior: 0.01, limiteSuperior: 10135.11, cuotaFija: 0.0, tasaExcedente: 0.0192 },
  { limiteInferior: 10135.12, limiteSuperior: 86022.11, cuotaFija: 194.59, tasaExcedente: 0.064 },
  { limiteInferior: 86022.12, limiteSuperior: 151176.19, cuotaFija: 5051.37, tasaExcedente: 0.1088 },
  { limiteInferior: 151176.2, limiteSuperior: 175735.66, cuotaFija: 12140.13, tasaExcedente: 0.16 },
  { limiteInferior: 175735.67, limiteSuperior: 210403.69, cuotaFija: 16069.64, tasaExcedente: 0.1792 },
  { limiteInferior: 210403.7, limiteSuperior: 424353.97, cuotaFija: 22282.14, tasaExcedente: 0.2136 },
  { limiteInferior: 424353.98, limiteSuperior: 668840.14, cuotaFija: 67981.92, tasaExcedente: 0.2352 },
  { limiteInferior: 668840.15, limiteSuperior: 1276925.98, cuotaFija: 125485.07, tasaExcedente: 0.3 },
  { limiteInferior: 1276925.99, limiteSuperior: 1702567.97, cuotaFija: 307910.81, tasaExcedente: 0.32 },
  { limiteInferior: 1702567.98, limiteSuperior: 5107703.92, cuotaFija: 444116.23, tasaExcedente: 0.34 },
  { limiteInferior: 5107703.93, limiteSuperior: null, cuotaFija: 1601862.46, tasaExcedente: 0.35 },
];

// Calculo del ISR con una tarifa de renglones (mensual o anual). Devuelve null si
// la base no cae en ningun renglon. NO resta el subsidio para el empleo (ver abajo).
export function calcularIsrTarifa(baseGravable, tarifa) {
  const renglon = tarifa.find(
    (r) => baseGravable >= r.limiteInferior && (r.limiteSuperior === null || baseGravable <= r.limiteSuperior),
  );
  if (!renglon) return null;
  return renglon.cuotaFija + renglon.tasaExcedente * (baseGravable - renglon.limiteInferior);
}

// --- Subsidio para el empleo 2026 (Decreto DOF 31-12-2025) --------------------
// Se aplica contra el ISR del mes (art. 96 LISR) cuando los ingresos mensuales
// que sirven de base para calcular el ISR no exceden de $11,492.66 (sin contar
// primas de antiguedad, retiro, indemnizaciones u otros pagos por separacion).
// El subsidio reduce el ISR a cargo hasta cero; el excedente NO se entrega en
// efectivo ni se aplica en meses posteriores (regimen vigente desde 01-05-2024).
// Para periodos menores a un mes: monto mensual / 30.4 * dias del periodo, sin
// exceder el monto mensual maximo.
export const SUBSIDIO_EMPLEO_2026 = {
  fuente: "Decreto por el que se modifica el diverso que otorga el subsidio para el empleo, DOF 31-12-2025",
  fuenteUrl: "https://dof.gob.mx/nota_detalle.php?codigo=5777649&fecha=31/12/2025",
  vigencia: "2026-01-01/2026-12-31",
  topeIngresoMensualBase: 11492.66,
  porcentajeUmaMensual: 0.1502,
  umaMensual2026: 3566.22, // INEGI, vigente 01-02-2026
  umaDiaria2026: 117.31,
  umaAnual2026: 42794.64,
  // Febrero-diciembre 2026: 15.02% x $3,566.22 = $535.65 (redondeado a centavos).
  montoMensualFebDic: 535.65,
  // Enero 2026 (art. segundo transitorio): 15.59% de la UMA mensual vigente en
  // 2025 ($3,439.46). 3,439.46 x 0.1559 = $536.21. OJO: los considerandos del
  // propio decreto citan $536.22 como cantidad de referencia (diferencia de un
  // centavo por redondeo de la base); se conserva el calculo con la UMA publicada.
  enero: { porcentajeUmaMensual: 0.1559, umaMensual2025: 3439.46, montoCalculado: 536.21, montoCitadoEnConsiderandosDelDecreto: 536.22, notaDiscrepanciaUnCentavo: "El decreto cita $536.22 en considerandos; el calculo con la UMA mensual 2025 publicada da $536.21." },
  divisorPeriodoMenorAMes: 30.4,
  noSeEntregaExcedenteEnEfectivo: true,
};

// --- Tasas de IVA vigentes 2026 ------------------------------------------------
export const TASAS_IVA_2026 = [
  { tasa: 0.16, tipo: "general", fundamento: "LIVA art. 1 (ultima reforma DOF 12-11-2021)", nota: "Tasa general sobre los valores que senala la Ley." },
  { tasa: 0.0, tipo: "tasa 0%", fundamento: "LIVA art. 2-A", nota: "Actos gravados a tasa 0% (p. ej. alimentos no industrializados, medicinas de patente, exportacion). La lista completa de actos del art. 2-A NO se transcribe en este archivo (actosTasaCero: null); consultarla en el texto de la LIVA." },
  { tasa: null, tipo: "exento", fundamento: "LIVA arts. 9 (enajenacion) y 15 (prestacion de servicios)", nota: "Exento no es tasa 0%: no hay traslado ni acreditamiento en los terminos de la tasa 0%. La lista de actos exentos NO se transcribe aqui (actosExentos: null)." },
  { tasa: 0.08, tipo: "frontera (efectiva, por estimulo)", fundamento: "Decreto de estimulos fiscales de la region fronteriza norte, art. decimo primero (credito equivalente al 50% de la tasa general); prorroga DOF 31-12-2025", vigencia: "hasta 2026-12-31", nota: "NO es una tasa de la LIVA. Es un credito del 50% sobre el 16% para operaciones elegibles de contribuyentes en el padron de la region fronteriza (norte y sur, cada una con su decreto). Requiere aviso ante el SAT y cumplir requisitos/exclusiones del decreto. Sin prorroga publicada, a partir del 01-01-2027 rige el 16%." },
];

// Listas no transcritas (pendientes; no inventarlas).
export const TASAS_IVA_PENDIENTES = {
  actosTasaCeroArt2A: null,
  actosExentosArts9y15: null,
};

// Tarifas del Anexo 8 para otros periodos (7, 10 y 15 dias, apartado B-II/III/IV;
// por obra, B-I; y tarifas mensuales acumuladas del art. 106, B-VI): existen en el
// Anexo 8 publicado en el DOF el 28-12-2025, pero NO se transcribieron en esta
// entrega. No usar valores de memoria: transcribirlas del PDF oficial antes de integrar.
export const TARIFAS_ISR_2026_NO_TRANSCRITAS = {
  tarifa7Dias: null,
  tarifa10Dias: null,
  tarifa15Dias: null,
  tarifaPorObra: null,
  tarifasMensualesAcumuladasArt106: null,
  motivo: "Presentes en el Anexo 8 RMF 2026 (DOF 28-12-2025) pero no transcritas en esta entrega; verificar en el PDF oficial.",
};
