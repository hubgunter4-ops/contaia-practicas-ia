// Bloque C (39): las reglas de Nora como coach — pregunta antes de
// mostrar, frases de resistencia, feedback en 3 capas y sus límites
// programados — viven en el módulo puro `nora-coaching.js`.
import {
  buildClaimFeedback, buildTypicalErrorFeedback, detectClaimedResult,
  isFearedTopicMessage, isPracticeHelpRequest, isTransferAsIncomeMessage,
  isUnlinkedPaymentMessage, noraLimitFor, questionBeforeShowForStep,
  resistancePhraseFor,
} from "./nora-coaching.js";
import { FISCAL_KB } from "../knowledge/fiscal-kb.js";
import { buildIndex, searchKB } from "../knowledge/retrieval.js";
import { buildAnswer } from "../knowledge/schema.js";
import { resolveNoraMode, modeConfig } from "../knowledge/modes.js";
import { validateTechnicalLanguage } from "../knowledge/language.js";
import { boostByModule } from "../knowledge/aprende-signals.js";
import {
  buscarFacturasEnContexto, citarFila, citarHallazgo, distribucionConCitas,
  documentosConSaldoEnContexto, encabezadoAnomalia, esPreguntaAnomalia,
  esPreguntaConSaldo, esPreguntaDePagos, esPreguntaFormaPago, esPreguntaLibroDiario,
  extraerPeriodoLibro, extraerReferenciaFactura, extraerReglaAnomalia,
  extraerSeleccionAnomalia, filasDeSeleccion, formasMencionadas,
  hallazgosDeSeleccion, libroDiarioEnContexto, posicionesCita,
  respuestaFueraDeAlcance, respuestaLibroAmbiguo,
  respuestaSeleccionFueraDeAlcance, respuestaSinAnomaliasSeleccion,
  respuestaSinAsientosLibro, respuestaSinAsientosPeriodo,
  respuestaSinFormaPago, respuestaSinPagos, respuestaSinSaldo,
  respuestaSinSeleccionAnomalia, respuestaSinSesionPagos,
} from "../tablas-hibrido/pagos/core/nora-context.js";
import { nombreFormaPago } from "../tablas-hibrido/pagos/core/formas-pago.js";
import { esPreguntaArchivo, respuestaArchivoLocal } from "../tablas-hibrido/pagos/nora-archivos.js";

// Tutor local de ContaIA (Nora, modo sin modelo).
//
// Motor por reglas, 100% en el navegador: no llama a ningún modelo,
// no hace peticiones de red y no envía datos a terceros. Detecta la
// intención por palabras clave/sinónimos, responde desde una base de
// conocimiento redactada (México) y calcula con las tablas fiscales
// que se indican en cada respuesta. Si falta un dato, lo pregunta
// en vez de inventarlo; si no entiende, ofrece los temas que sí sabe.
//
// Para añadir un tema nuevo, agrega una entrada a LOCAL_TOPICS con:
// id, title, keywords (sinónimos en minúsculas, sin acentos) y answer.
// Para añadir una calculadora, agrega una intención en
// CALCULATOR_INTENTS y su función en CALCULATORS.

export const LOCAL_PROVIDER_ID = "local";
export const LOCAL_PROVIDER = Object.freeze({ id: LOCAL_PROVIDER_ID, label: "Local · sin modelo" });

const money = (value) => new Intl.NumberFormat("es-MX", {
  style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(value);

const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------------------
// Tablas fiscales (México)
// ---------------------------------------------------------------------------

// ISR RESICO personas físicas, LISR Art. 113-E. La tasa se aplica sobre
// el total de ingresos del mes (no es marginal). Tope anual: $3,500,000.
export const RESICO_BRACKETS = Object.freeze([
  { min: 0.01, max: 25000, rate: 0.01 },
  { min: 25000.01, max: 50000, rate: 0.011 },
  { min: 50000.01, max: 83333.33, rate: 0.015 },
  { min: 83333.34, max: 208333.33, rate: 0.02 },
  { min: 208333.34, max: 291666.67, rate: 0.025 },
]);
export const RESICO_ANNUAL_CAP = 3500000;

export function calcularResico(montoMensual) {
  const monto = Number(montoMensual);
  if (!Number.isFinite(monto) || monto <= 0) throw new Error("El monto debe ser mayor que cero.");
  const bracket = RESICO_BRACKETS.find(({ min, max }) => monto >= min && monto <= max);
  if (!bracket) throw new Error("El monto supera el tramo mensual máximo de RESICO ($291,666.67).");
  const isr = round2(monto * bracket.rate);
  return {
    monto: round2(monto), rate: bracket.rate, isr,
    bracket: { min: bracket.min, max: bracket.max },
    proyeccionAnual: round2(monto * 12),
    superaTopeAnual: monto * 12 > RESICO_ANNUAL_CAP,
  };
}

// IVA: agregar (base -> total) o desglosar (total con IVA -> base).
export function calcularIva(monto, tasa = 0.16, modo = "agregar") {
  const base0 = Number(monto);
  if (!Number.isFinite(base0) || base0 <= 0) throw new Error("El monto debe ser mayor que cero.");
  if (![0, 0.08, 0.16].includes(tasa)) throw new Error("La tasa de IVA debe ser 0%, 8% o 16%.");
  if (modo === "desglosar") {
    const base = round2(base0 / (1 + tasa));
    return { modo, total: round2(base0), base, iva: round2(base0 - base), tasa };
  }
  const iva = round2(base0 * tasa);
  return { modo: "agregar", base: round2(base0), iva, total: round2(base0 + iva), tasa };
}

// ISR mensual de sueldos y salarios, LISR Art. 96 (tarifa mensual).
export const ISR_SUELDOS_BRACKETS = Object.freeze([
  { min: 0.01, max: 746.04, fixed: 0, rate: 0.0192 },
  { min: 746.05, max: 6332.05, fixed: 14.32, rate: 0.064 },
  { min: 6332.06, max: 11128.01, fixed: 371.83, rate: 0.1088 },
  { min: 11128.02, max: 12935.82, fixed: 893.63, rate: 0.16 },
  { min: 12935.83, max: 15487.71, fixed: 1182.88, rate: 0.1792 },
  { min: 15487.72, max: 31236.49, fixed: 1640.18, rate: 0.2136 },
  { min: 31236.5, max: 49233, fixed: 5004.12, rate: 0.2352 },
  { min: 49233.01, max: 93993.9, fixed: 9236.89, rate: 0.3 },
  { min: 93993.91, max: 125325.2, fixed: 22665.17, rate: 0.32 },
  { min: 125325.21, max: 375975.61, fixed: 32691.18, rate: 0.34 },
  { min: 375975.62, max: Infinity, fixed: 117912.32, rate: 0.35 },
]);

export function calcularIsrSueldos(sueldoMensual) {
  const sueldo = Number(sueldoMensual);
  if (!Number.isFinite(sueldo) || sueldo <= 0) throw new Error("El sueldo debe ser mayor que cero.");
  const bracket = ISR_SUELDOS_BRACKETS.find(({ min, max }) => sueldo >= min && sueldo <= max);
  const excedente = round2(sueldo - bracket.min);
  const isr = round2(bracket.fixed + excedente * bracket.rate);
  return {
    sueldo: round2(sueldo), isr, neto: round2(sueldo - isr),
    bracket: { min: bracket.min, max: bracket.max, fixed: bracket.fixed, rate: bracket.rate },
    excedente,
  };
}

// ---------------------------------------------------------------------------
// Base de conocimiento (México). Cada tema: palabras clave + respuesta.
// ---------------------------------------------------------------------------

export const LOCAL_TOPICS = Object.freeze([
  {
    id: "resico", title: "RESICO",
    keywords: ["resico", "regimen simplificado", "simplificado de confianza", "113-e", "113e"],
    answer: "RESICO es el Régimen Simplificado de Confianza para personas físicas (LISR Art. 113-E). Paga ISR con tasas bajas sobre el total de ingresos del mes: 1.00% hasta $25,000; 1.10% hasta $50,000; 1.50% hasta $83,333.33; 2.00% hasta $208,333.33 y 2.50% hasta $291,666.67. El tope es de $3,500,000 de ingresos al año. No se permiten deducciones para calcular ese ISR, y hay que presentar declaraciones mensuales. Fundamento: LISR Arts. 113-E a 113-J. Verifica el ejercicio aplicable en el SAT, porque las reglas pueden actualizarse.",
    followUp: "¿Quieres que calcule tu ISR en RESICO? Escríbeme el monto del mes, por ejemplo: resico 30000",
  },
  {
    id: "iva", title: "IVA",
    keywords: ["iva", "impuesto al valor agregado", "trasladar iva", "iva trasladado"],
    answer: "El IVA general en México es de 16% (LIVA). Hay tasa de 8% en la región fronteriza y 0% para ciertos bienes y servicios, como alimentos no procesados y medicinas. El IVA se calcula sobre la base: IVA = base × tasa, y el total es base + IVA. Para desglosarlo de un total con IVA incluido: base = total ÷ 1.16. Fundamento: Ley del Impuesto al Valor Agregado. Si tu caso es de frontera o de tasa 0%, dime cuál aplica para afinar el cálculo.",
    followUp: "¿Quieres calcular IVA? Escríbeme el monto, por ejemplo: iva 10000 (para agregarlo) o desglosar iva de 11600.",
  },
  {
    id: "isr_sueldos", title: "ISR de sueldos y salarios",
    keywords: ["isr sueldos", "isr salarios", "isr nomina", "isr nómina", "impuesto sueldos", "retencion isr sueldos", "retención isr sueldos", "tarifa 96", "articulo 96", "artículo 96", "salario neto", "sueldo neto"],
    answer: "El ISR de sueldos se retiene cada mes con la tarifa del LISR Art. 96: se ubica el sueldo en un rango, se toma su cuota fija y se suma el porcentaje sobre el excedente del límite inferior. Por ejemplo, con $10,000 mensuales el ISR es de unos $770.90 y el neto de unos $9,229.10. El patrón entera esa retención y el trabajador puede acreditarla en su declaración anual. Fundamento: LISR Art. 96. Dime tu sueldo mensual y te lo calculo exacto.",
    followUp: "Escríbeme tu sueldo mensual, por ejemplo: isr sueldo 20000",
  },
  {
    id: "cfdi", title: "CFDI",
    keywords: ["cfdi", "factura electronica", "factura electrónica", "comprobante fiscal", "xml", "uuid", "folio fiscal"],
    answer: "Un CFDI es el Comprobante Fiscal Digital por Internet que ampara ingresos, egresos, traslados, nómina y pagos. Debe tener UUID (folio fiscal), RFC de emisor y receptor, fecha, conceptos, impuestos y el sello digital, y estar vigente (no cancelado) para ser deducible. Para validar uno, revisa su estatus en el portal del SAT y que el XML coincida con el PDF. En ContaIA puedes usar el Analizador CFDI: los XML se procesan en tu navegador y no se envían al chat. Fundamento: CFF Arts. 29 y 29-A.",
    followUp: "¿Quieres revisar un CFDI? Abre el Analizador CFDI desde Herramientas.",
  },
  {
    id: "declaracion_anual", title: "Declaración anual",
    keywords: ["declaracion anual", "declaración anual", "anual personas fisicas", "anual personas físicas", "declaracion de abril", "declaración de abril"],
    answer: "Las personas físicas presentan su declaración anual en abril, por el ejercicio anterior. Ahí se acumulan todos los ingresos, se aplican las deducciones personales (con sus topes) y se acredita el ISR ya retenido o pagado en pagos provisionales; el resultado puede ser saldo a pagar o saldo a favor. Antes de enviarla, concilia tus CFDI de ingresos y retenciones con lo que el SAT tiene precargado. Fundamento: LISR Art. 150. Esto es orientación general: una declaración real conviene revisarla con un contador.",
    followUp: "¿De qué régimen eres? Con eso te digo qué aplica en tu anual.",
  },
  {
    id: "deducciones", title: "Deducciones personales",
    keywords: ["deducciones", "deduccion personal", "deducción personal", "deducible", "gastos medicos", "gastos médicos", "colegiaturas", "donativos", "deduccion de impuestos"],
    answer: "Las deducciones personales (LISR Art. 151) incluyen gastos médicos, dentales y hospitalarios, intereses de crédito hipotecario, colegiaturas, donativos y aportaciones a la AFORE, entre otras. Deben pagarse con medios electrónicos (excepto algunos casos), tener CFDI y respetar el tope general: lo menor entre 5 UMA anuales y el 15% de los ingresos. No todo gasto es deducible: revisa que el concepto esté en la lista del Art. 151. Fundamento: LISR Art. 151.",
    followUp: "Dime qué gasto quieres deducir y te digo si entra en el Art. 151.",
  },
  {
    id: "aguinaldo", title: "Aguinaldo",
    keywords: ["aguinaldo", "aguinaldo 2026", "aguinaldo cuanto", "aguinaldo cálculo", "aguinaldo calculo"],
    answer: "El aguinaldo mínimo es de 15 días de salario por año trabajado (LFT Art. 87) y debe pagarse antes del 20 de diciembre. Si trabajaste menos de un año, se paga la parte proporcional: (salario diario × 15 ÷ 365) × días trabajados. El aguinaldo está exento de ISR hasta 30 UMA; el excedente sí grava. Fundamento: Ley Federal del Trabajo, Arts. 87 y 93, y LISR Art. 93.",
    followUp: "Dime tu salario diario y los días trabajados y te calculo el proporcional.",
  },
  {
    id: "ptu", title: "PTU (reparto de utilidades)",
    keywords: ["ptu", "reparto de utilidades", "utilidades", "participacion de utilidades", "participación de utilidades"],
    answer: "La PTU es el derecho de los trabajadores a participar en el 10% de la utilidad fiscal de la empresa (LFT Art. 117). Se reparte en dos partes iguales: una por los días trabajados y otra por el salario devengado en el año, y se paga a más tardar el 30 de mayo (personas morales) o el 29 de junio (personas físicas con trabajadores). Desde 2021 tiene un tope de 3 meses de salario o el promedio de los últimos 3 años, lo que resulte mayor. Fundamento: LFT Arts. 117 a 131.",
    followUp: "¿Quieres saber si te toca PTU este año? Dime si tu empresa tuvo utilidad fiscal.",
  },
  {
    id: "efirma", title: "e.firma",
    keywords: ["efirma", "e.firma", "firma electronica", "firma electrónica", "fiel", "certificado sat", "csd"],
    answer: "La e.firma (antes FIEL) es tu firma electrónica del SAT: un archivo .cer, un archivo .key y una contraseña. Sirve para firmar declaraciones, trámites y facturar. Se tramita en una oficina del SAT con cita y una identificación oficial, y tiene vigencia de 4 años. No compartas tu .key ni tu contraseña con nadie: con ellos se puede facturar y presentar declaraciones a tu nombre. Fundamento: CFF Art. 17-D.",
    followUp: "¿Tu e.firma está por vencer? Revísala en el portal del SAT, en la sección de recuperación de certificados.",
  },
  {
    id: "retenciones", title: "Retenciones",
    keywords: ["retenciones", "retencion", "retención", "retefuente", "retencion iva", "retención iva", "retencion isr", "retención isr", "retener"],
    answer: "Una retención es el impuesto que quien paga te descuenta y entera al SAT por ti. Las más comunes son: ISR por sueldos (Art. 96), ISR por honorarios (10%), ISR por arrendamiento (10%), IVA retenido en ciertos servicios (por ejemplo, 10.6667% en honorarios a personas morales) y retenciones de RESICO. Quien retiene debe expedirte el CFDI de retenciones y pagos, y tú acreditas esa retención en tu declaración. Fundamento: LISR Arts. 96, 106 y 116; LIVA Art. 1-A.",
    followUp: "Dime qué tipo de pago es (honorarios, arrendamiento, sueldos) y te digo la retención que aplica.",
  },
  {
    id: "nomina", title: "Nómina",
    keywords: ["nomina", "nómina", "recibo de nomina", "recibo de nómina", "timbrado nomina", "timbrado nómina", "sueldos", "salarios"],
    answer: "La nómina es el registro de lo que se paga a cada trabajador: percepciones (sueldo, horas extra, bonos), deducciones (ISR, IMSS, INFONAVIT, préstamos) y el neto a pagar. Cada pago debe timbrarse con un CFDI de nómina y enterarse el ISR retenido y las cuotas al IMSS. El timbrado debe hacerse a más tardar el último día del mes en que se pagó. Fundamento: LISR Arts. 96 y 99; CFF Art. 29-A.",
    followUp: "¿Quieres calcular un sueldo neto? Escríbeme el sueldo bruto mensual, por ejemplo: isr sueldo 15000",
  },
  {
    id: "diot", title: "DIOT",
    keywords: ["diot", "declaracion informativa", "declaración informativa", "operaciones con terceros", "diot mensual"],
    answer: "La DIOT es la Declaración Informativa de Operaciones con Terceros: se reportan al SAT, por mes, las operaciones con proveedores, incluyendo el IVA acreditable y el IVA pagado no acreditable. La presentan quienes están obligados a pagar IVA y realizan actos gravados. Se entrega a más tardar el día 17 del mes siguiente. En ContaIA el módulo DIOT está en preparación: por ahora revisa el flujo y las incidencias localmente. Fundamento: LIVA Art. 32, fracción VIII.",
    followUp: "¿Tienes operaciones con proveedores este mes? Anótalas con su IVA para preparar tu DIOT.",
  },
  {
    id: "conciliacion", title: "Conciliación bancaria",
    keywords: ["conciliacion", "conciliación", "conciliacion bancaria", "conciliación bancaria", "extracto", "estado de cuenta", "descuadre"],
    answer: "Conciliar es comparar el extracto del banco con tu libro auxiliar y explicar cada diferencia: cheques en tránsito, depósitos en tránsito, comisiones, intereses y errores de registro. El procedimiento es: 1) toma el saldo del banco y el saldo en libros, 2) empareja los movimientos por fecha e importe, 3) investiga los que no emparejan, 4) registra los ajustes que correspondan. Un descuadre no es fraude por sí mismo: primero calcula los totales y la diferencia exacta. En ContaIA hay un módulo de conciliación con datos ficticios para practicar.",
    followUp: "Dime los dos totales que no cuadran y te ayudo a calcular la diferencia.",
  },
  {
    id: "balanza", title: "Balanza de comprobación",
    keywords: ["balanza", "balanza de comprobacion", "balanza de comprobación", "catalogo de cuentas", "catálogo de cuentas", "cuentas contables"],
    answer: "La balanza de comprobación lista todas las cuentas con sus movimientos del periodo y sus saldos finales. Sirve para verificar que el total de cargos sea igual al total de abonos y para detectar errores de registro antes de cerrar el mes. De ahí salen el estado de resultados y el balance general. Si no cuadra, revisa primero las pólizas con importes invertidos y las cuentas con saldo contrario a su naturaleza. Fundamento: CFF Art. 28 (contabilidad electrónica).",
    followUp: "¿Tu balanza no cuadra? Dime la diferencia entre cargos y abonos y la buscamos juntos.",
  },
  {
    id: "polizas", title: "Pólizas contables",
    keywords: ["poliza", "póliza", "polizas", "pólizas", "asiento contable", "asientos", "diario", "cargo y abono", "cargo abono"],
    answer: "Una póliza (o asiento) registra un hecho contable con al menos un cargo y un abono por el mismo importe: es la partida doble. Las de diario registran operaciones generales, las de ingresos y egresos mueven efectivo, y las de nómina, depreciación o provisiones se hacen al cierre. Cada póliza debe tener fecha, concepto, cuentas del catálogo, importes y su documento soporte (CFDI, contrato o comprobante). Fundamento: NIF A-2 y CFF Art. 28.",
    followUp: "Descríbeme la operación (qué compraste o vendiste y cómo se pagó) y te digo qué cuentas mover.",
  },
  {
    id: "opinion_cumplimiento", title: "Opinión de cumplimiento (32-D)",
    keywords: ["opinion de cumplimiento", "opinión de cumplimiento", "32-d", "32d", "cumplimiento sat", "constancia de situacion fiscal", "constancia de situación fiscal", "csf"],
    answer: "La opinión de cumplimiento (Art. 32-D del CFF) es el documento del SAT que dice si estás al corriente en tus obligaciones fiscales: declaraciones presentadas, créditos fiscales y situación del RFC. Se genera gratis en el portal del SAT con tu RFC y contraseña o e.firma, y es positiva, negativa o con inconsistencias. Muchos clientes y dependencias la piden antes de contratarte. Si sale negativa, revisa primero qué obligación aparece pendiente y regularízala. Fundamento: CFF Art. 32-D.",
    followUp: "¿Necesitas la constancia de situación fiscal? Esa se descarga también en el portal del SAT, en Trámites del RFC.",
  },
  {
    id: "contabilidad", title: "Contabilidad general",
    keywords: ["contabilidad", "que es contabilidad", "qué es contabilidad", "estados financieros", "balance general", "estado de resultados", "activo", "pasivo", "capital"],
    answer: "La contabilidad registra, clasifica y resume las operaciones de una persona o empresa para saber cuánto tiene, cuánto debe y cuánto ganó o perdió. Sus tres estados básicos son: el balance general (activo, pasivo y capital), el estado de resultados (ingresos menos costos y gastos) y el flujo de efectivo (de dónde vino y a dónde se fue el dinero). En México la contabilidad debe llevarse por medios electrónicos y enviarse al SAT cuando aplique. Fundamento: CFF Art. 28 y NIF A-1.",
    followUp: "¿Empezamos por el balance general o por el estado de resultados?",
  },
  {
    id: "curso", title: "Sobre ContaIA y Nora",
    keywords: ["que es contaia", "qué es contaia", "nora", "tutora", "curso", "como funciona", "cómo funciona", "ayuda", "que puedes hacer", "qué puedes hacer", "temas"],
    answer: "ContaIA es un laboratorio para aprender IA aplicada a la contaduría en México: 40 horas, 10 semanas y 10 módulos, con prácticas ficticias y una base de estudio local. Nora es la tutora. Ahora mismo estoy en modo local, sin modelo: respondo con reglas y una base de conocimiento redactada, y calculo con las tablas fiscales, sin enviar nada a internet. Puedo ayudarte con RESICO, IVA, ISR de sueldos, CFDI, declaración anual, deducciones, aguinaldo, PTU, e.firma, retenciones, nómina, DIOT, conciliación, balanza, pólizas y opinión de cumplimiento. Es orientación educativa, no asesoría profesional: verifica siempre la norma vigente y consulta a un contador para casos reales.",
    followUp: "Escribe un tema, por ejemplo: resico, iva, cfdi o aguinaldo.",
  },
]);

export const LOCAL_TOPIC_TITLES = LOCAL_TOPICS.map(({ id, title }) => ({ id, title }));

// ---------------------------------------------------------------------------
// Detección de intención
// ---------------------------------------------------------------------------

function normalize(text) {
  return String(text ?? "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:()"]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function extractAmount(text) {
  const cleaned = String(text ?? "").replace(/\$/g, " ");
  const mil = /(\d+(?:[.,]\d+)?)\s*(?:mil|k)\b/i.exec(cleaned);
  if (mil) return round2(parseFloat(mil[1].replace(",", ".")) * 1000);
  const matches = [...cleaned.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return matches.length ? matches[0] : null;
}

function extractIvaRate(text) {
  if (/\b8\s*%/.test(text) || /fronter/.test(text)) return 0.08;
  if (/\b0\s*%/.test(text) || /tasa cero/.test(text)) return 0;
  return 0.16;
}

function scoreTopic(normalized, topic) {
  let score = 0;
  for (const keyword of topic.keywords) {
    const key = normalize(keyword);
    if (!key) continue;
    if (normalized === key || normalized.startsWith(`${key} `)) score += 10;
    else if (normalized.includes(key)) score += key.split(" ").length >= 2 ? 8 : 4;
  }
  return score;
}

export function detectIntent(message) {
  const normalized = normalize(message);
  const amount = extractAmount(message);
  const has = (...words) => words.some((word) => normalized.includes(normalize(word)));

  // Calculadoras: solo cuando hay un monto o una pista de cálculo
  // ("cuánto", "calcular", "pago"). Una pregunta conceptual como
  // "¿qué es el RESICO?" debe devolver el tema, no la calculadora.
  if (has("resico") && (amount !== null || has("calcular", "calcula", "cuanto", "cuánto", "pago", "isr", "impuesto"))) {
    return { intent: "calcular_resico", amount, topicId: "resico" };
  }
  if (has("iva") && (amount !== null || has("calcular", "calcula", "cuanto", "cuánto", "desglosar", "desglosa", "agregar", "agrega"))) {
    const modo = has("desglosar", "desglosa", "sin iva", "iva incluido", "con iva incluido") ? "desglosar" : "agregar";
    return { intent: "calcular_iva", amount, modo, tasa: extractIvaRate(normalized), topicId: "iva" };
  }
  if (has("isr") && has("sueldo", "salario", "nomina", "neto", "bruto") && amount !== null) {
    return { intent: "calcular_isr_sueldos", amount, topicId: "isr_sueldos" };
  }

  let best = null;
  let bestScore = 0;
  for (const topic of LOCAL_TOPICS) {
    const score = scoreTopic(normalized, topic);
    if (score > bestScore) { bestScore = score; best = topic; }
  }
  if (best && bestScore >= 4) return { intent: "tema", amount, topicId: best.id };
  if (has("hola", "buenos dias", "buenas tardes", "buenas noches", "que tal", "qué tal")) {
    return { intent: "saludo", amount, topicId: "curso" };
  }
  if (has("gracias")) return { intent: "gracias", amount, topicId: "curso" };
  return { intent: "desconocido", amount, topicId: null };
}

function topicById(id) {
  return LOCAL_TOPICS.find((topic) => topic.id === id) ?? null;
}

function formatResico(result) {
  const lines = [
    `Con ${money(result.monto)} de ingresos en el mes, tu ISR en RESICO es de ${money(result.isr)}.`,
    "",
    `Desglose: tasa ${(result.rate * 100).toFixed(2)}% sobre ${money(result.monto)} ` +
    `(tramo ${money(result.bracket.min)} a ${money(result.bracket.max)} mensuales, LISR Art. 113-E).`,
    `Proyección anual si mantienes ese ingreso: ${money(result.proyeccionAnual)}.`,
  ];
  if (result.superaTopeAnual) {
    lines.push("Ojo: con ese ingreso mensual superarías el tope anual de RESICO ($3,500,000) y tendrías que cambiar de régimen.");
  }
  lines.push("", "Esto es orientación educativa; el cálculo usa la tabla vigente del Art. 113-E. Verifica el ejercicio en el SAT.");
  return lines.join("\n");
}

function formatIva(result) {
  const tasaPct = `${Math.round(result.tasa * 100)}%`;
  if (result.modo === "desglosar") {
    return [
      `De un total de ${money(result.total)} con IVA al ${tasaPct}:`,
      `Base: ${money(result.base)} · IVA: ${money(result.iva)}.`,
      "",
      `Desglose: base = total ÷ ${1 + result.tasa} = ${money(result.base)}.`,
      "Esto es orientación educativa; verifica la tasa que aplica a tu caso (16% general, 8% fronteriza o 0%).",
    ].join("\n");
  }
  return [
    `Con una base de ${money(result.base)} y el IVA al ${tasaPct}:`,
    `IVA: ${money(result.iva)} · Total: ${money(result.total)}.`,
    "",
    `Cálculo: IVA = base × ${result.tasa} = ${money(result.iva)}.`,
    "Esto es orientación educativa; verifica la tasa que aplica a tu caso (16% general, 8% fronteriza o 0%).",
  ].join("\n");
}

function formatIsrSueldos(result) {
  return [
    `Con un sueldo mensual de ${money(result.sueldo)}, tu ISR es de ${money(result.isr)} y tu sueldo neto es de ${money(result.neto)}.`,
    "",
    `Desglose (LISR Art. 96): cuota fija ${money(result.bracket.fixed)} + ` +
    `${(result.bracket.rate * 100).toFixed(2)}% sobre el excedente de ${money(result.excedente)} ` +
    `(límite inferior ${money(result.bracket.min)}).`,
    "",
    "Esto es orientación educativa; el patrón retiene ese ISR y lo entera al SAT.",
  ].join("\n");
}

function suggestionsText(suggestions) {
  if (!suggestions?.length) return "";
  return `\n\nPuedo ayudarte con: ${suggestions.map((s) => s.title).join(", ")}.`;
}

function importeTexto(valor) {
  return typeof valor === "number" && Number.isFinite(valor) ? money(valor) : "—";
}

// Una forma de pago como la muestra la vista Resumen ("03 —
// Transferencia electrónica de fondos"); una clave fuera del
// catálogo se muestra solo con su clave, sin inventarle un nombre.
function textoFormaPago(clave) {
  const nombre = nombreFormaPago(clave);
  return nombre ? `${clave} — ${nombre}` : String(clave);
}

// El total del resumen para el encabezado: con una sola moneda, el
// total único con su código ("total MXN $7,703.45"); con varias, los
// totales por moneda (nunca se suman monedas distintas, V8); sin
// total, nada. Los números salen del resumen que ya calculó
// `resumenPagos`, no se suman aquí.
function textoTotalResumen(resumen) {
  if (!resumen || typeof resumen !== "object" || Array.isArray(resumen)) return "";
  const porMoneda =
    resumen.totalPagadoPorMoneda &&
    typeof resumen.totalPagadoPorMoneda === "object" &&
    !Array.isArray(resumen.totalPagadoPorMoneda)
      ? Object.entries(resumen.totalPagadoPorMoneda).filter(
          ([, importe]) => typeof importe === "number" && Number.isFinite(importe),
        )
      : [];
  if (typeof resumen.totalPagado === "number" && Number.isFinite(resumen.totalPagado)) {
    const codigo = porMoneda.length === 1 ? `${porMoneda[0][0]} ` : "";
    return ` (total ${codigo}${importeTexto(resumen.totalPagado)})`;
  }
  if (!porMoneda.length) return "";
  return ` (totales por moneda: ${porMoneda
    .map(([moneda, importe]) => `${moneda} ${importeTexto(importe)}`)
    .join(", ")})`;
}

// Fase 5, Paso 4 — Perímetro de Nora: responde una pregunta que
// nombra una factura solo desde el contexto de Pagos (la sesión
// activa, ya filtrada por alcance) y citando sus filas. No calcula
// nada: lee los importes del contexto. Sin referencia a una factura
// no hay nada que responder aquí (las preguntas genéricas de Pagos
// son los prompts de los Pasos 5–8) y se devuelve null para que la
// pregunta siga su camino normal.
//
// Fase 5, Paso 5 — Primer prompt: qué facturas quedan con saldo.
// Sin referencia a una factura concreta, una pregunta por las
// facturas con saldo se responde desde el Detalle filtrado por
// estado "con saldo": lista factura, parcialidad e insoluto, en el
// orden del modelo, con sus filas citadas. La pregunta por una
// factura concreta va primero (Paso 4): nombrar una factura es más
// preciso que pedir la lista, así que "¿la factura A-1002 tiene
// saldo?" se responde como factura, no como lista.
//
// Fase 5, Paso 6 — Segundo prompt: resumen por forma de pago.
// Sin referencia a una factura concreta y sin ser pregunta de
// saldos, una pregunta por la forma de pago se responde desde la
// distribución del resumen (`distribucionConCitas`): cada renglón
// con su clave y su nombre SAT, conteo de operaciones, importe y
// porcentaje, citando las operaciones de Registro que lo componen.
// Si la pregunta nombra una forma concreta, solo se listan sus
// renglones; si nombra una forma sin pagos, el vacío se responde
// como vacío, sin inventar una fila en cero. Los números salen del
// resumen que ya calculó `resumenPagos`: la pantalla, el Excel y
// Nora leen el mismo módulo.
//
// Fase 5, Paso 7 — Tercer prompt: qué dice el libro diario de
// esta sesión y este periodo.
// Sin referencia a una factura concreta y sin ser pregunta de
// saldos ni de forma de pago, una pregunta por el libro diario se
// responde desde el libro derivado del contexto (`libroDiarioEn-
// Contexto`): cada asiento con su fecha, sus dos filas (Bancos
// Debe y Clientes Haber por el mismo monto) y el pago que lo
// origina citado por su operación de Registro. Los totales Debe y
// Haber salen de la derivación, no se suman en el prompt. Sin
// asientos en el periodo pedido, el vacío se responde como vacío
// con la frase del plan; sin operaciones, no hay pagos que
// asentar; si el mes pedido tiene asientos en varios años, se
// pregunta de qué año en vez de inventarlo.
//
// Fase 5, Paso 8 — Cuarto prompt: explica esta anomalía (edición
// enfocada).
// Una pregunta por una anomalía se responde desde los hallazgos de
// V1–V8 de la selección que nombra (`hallazgosDeSeleccion`): cada
// hallazgo con su regla, su severidad, su fila citada y su cifra
// exacta, en el orden V1–V8. Va antes que la rama de factura: una
// pregunta que nombra una factura Y pregunta por qué está marcada
// ("¿por qué está marcada la factura A-1002?") es una anomalía,
// no una consulta de la factura. Sin selección nombrada, Nora
// pregunta qué fila revisar; si la selección no tiene hallazgos,
// lo dice sin ir a buscarlos a otra parte; si la fila nombrada no
// está en la sesión, lo dice sin inventarla.
function responderPagosDesdeContexto(text, pagosContext, noraMode) {
  const filas = Array.isArray(pagosContext?.documentos) ? pagosContext.documentos : [];
  const referencia = extraerReferenciaFactura(text);
  // El mismo cierre que las respuestas de tema en modo herramientas.
  const sufijo = noraMode === "herramientas" ? "\n\n— Revisión humana requerida antes de registrar, declarar o pagar." : "";
  // N1 — Pregunta sobre el archivo adjunto a Nora: se responde desde
  // su fragmento de contexto (`pagosContext.archivo`), antes que las
  // ramas de Pagos y aunque no haya carga (un archivo puede estar
  // adjunto sin ZIP cargado). Sin archivo, Nora dice que no hay
  // ninguno adjunto en la sesión.
  if (esPreguntaArchivo(text)) {
    const respuestaArchivo = respuestaArchivoLocal(text, pagosContext?.archivo, {
      rfc: pagosContext?.sesion?.rfc ?? "",
      sesion: pagosContext?.sesion?.nombre ?? "",
    });
    if (respuestaArchivo) {
      return { text: respuestaArchivo.texto + sufijo, intent: respuestaArchivo.intent };
    }
  }
  // Sin filas no hay nada que buscar: si la pregunta es sobre Pagos,
  // el vacío se responde como vacío; si no lo es (una pregunta
  // general hecha desde Pagos), sigue su camino normal.
  if (!filas.length) {
    if (!esPreguntaDePagos(text)) return null;
    return { text: respuestaSinSesionPagos() + sufijo, intent: "pagos_sin_sesion" };
  }
  if (esPreguntaAnomalia(text)) {
    const rfc = pagosContext.sesion?.rfc ?? "";
    const sesion = pagosContext.sesion?.nombre ?? "";
    const seleccion = extraerSeleccionAnomalia(text);
    if (!seleccion) {
      return { text: respuestaSinSeleccionAnomalia() + sufijo, intent: "pagos_anomalia_sin_seleccion" };
    }
    const regla = extraerReglaAnomalia(text);
    const claves = filasDeSeleccion(pagosContext, seleccion);
    if (!claves.size) {
      return {
        text: respuestaSeleccionFueraDeAlcance(seleccion, { rfc, sesion }) + sufijo,
        intent: "pagos_anomalia_fuera_de_alcance",
      };
    }
    const hallazgos = hallazgosDeSeleccion(pagosContext, seleccion, regla);
    if (!hallazgos.length) {
      return {
        text: respuestaSinAnomaliasSeleccion(seleccion, { rfc, sesion }) + sufijo,
        intent: "pagos_anomalia_sin_hallazgos",
      };
    }
    const encabezado = encabezadoAnomalia(seleccion, hallazgos.length, { rfc, sesion, regla });
    const lineas = hallazgos.map((hallazgo) => `${hallazgo.regla} (${citarHallazgo(pagosContext, hallazgo)}): ${hallazgo.mensaje}`);
    return { text: [encabezado, ...lineas].join("\n") + sufijo, intent: "pagos_anomalia" };
  }
  if (!referencia) {
    if (esPreguntaConSaldo(text)) {
      const conSaldo = documentosConSaldoEnContexto(pagosContext);
      if (!conSaldo.length) {
        return {
          text: respuestaSinSaldo({
            rfc: pagosContext.sesion?.rfc ?? "",
            sesion: pagosContext.sesion?.nombre ?? "",
          }) + sufijo,
          intent: "pagos_sin_saldo",
        };
      }
      const rfc = pagosContext.sesion?.rfc ?? "";
      const sesion = pagosContext.sesion?.nombre ?? "";
      const donde = rfc && sesion
        ? `en la sesión «${sesion}» del RFC ${rfc}`
        : "en la sesión activa de Pagos 2.0";
      const encabezado = conSaldo.length === 1
        ? `Queda 1 factura con saldo ${donde}:`
        : `Quedan ${conSaldo.length} facturas con saldo ${donde}:`;
      const lineas = conSaldo.map((documento) => {
        const folio = documento.folio == null
          ? "sin folio"
          : `${documento.serie ? `${documento.serie}-` : ""}${documento.folio}`;
        // Reparación I — La cita usa la posición en Detalle, no el
        // id interno (ver `posicionesCita`).
        return `Factura ${folio} (${citarFila(documento, posicionesCita(pagosContext))}): parcialidad ${documento.parcialidad ?? "—"} · insoluto ${importeTexto(documento.insoluto)}.`;
      });
      return { text: [encabezado, ...lineas].join("\n") + sufijo, intent: "pagos_con_saldo" };
    }
    if (esPreguntaFormaPago(text)) {
      const rfc = pagosContext.sesion?.rfc ?? "";
      const sesion = pagosContext.sesion?.nombre ?? "";
      const donde = rfc && sesion
        ? `en la sesión «${sesion}» del RFC ${rfc}`
        : "en la sesión activa de Pagos 2.0";
      const distribucion = distribucionConCitas(pagosContext);
      const mencionadas = formasMencionadas(text);
      const renglones = mencionadas.length
        ? distribucion.filter((fila) => mencionadas.includes(fila.formaPago))
        : distribucion;
      if (!renglones.length) {
        // Sin distribución no hay renglón que listar: con
        // operaciones pero sin forma registrada, el vacío es de
        // forma; sin operaciones, el vacío es de pagos.
        const vacio = !distribucion.length
          ? (Array.isArray(pagosContext?.operaciones) && pagosContext.operaciones.length
            ? respuestaSinFormaPago({ rfc, sesion, formas: [] })
            : respuestaSinPagos({ rfc, sesion }))
          : respuestaSinFormaPago({ rfc, sesion, formas: mencionadas });
        return { text: vacio + sufijo, intent: "pagos_forma_pago_vacia" };
      }
      const encabezado = mencionadas.length
        ? `Pagos con ${mencionadas.map((clave) => textoFormaPago(clave)).join(", ")} ${donde}:`
        : `Resumen por forma de pago ${donde}${textoTotalResumen(pagosContext.resumen)}:`;
      const lineas = renglones.map((fila) => {
        const conteo = fila.operaciones === 1 ? "1 operación" : `${fila.operaciones} operaciones`;
        const importe = fila.moneda
          ? `${fila.moneda} ${importeTexto(fila.importe)}`
          : importeTexto(fila.importe);
        const porcentaje =
          typeof fila.porcentaje === "number" && Number.isFinite(fila.porcentaje)
            ? `${fila.porcentaje.toFixed(2)}%`
            : "—";
        // Reparación H (resumen por forma en base 0): la cita usa la
        // posición de la operación en Registro (1-based, orden por
        // fecha de pago descendente), no su id interno del modelo
        // (0-based y en orden de llegada: en el fixture el modelo va
        // en fecha ascendente y Registro al revés, así que el id + 1
        // apuntaría a otra fila).
        const citas = Array.isArray(fila.filasRegistro) ? fila.filasRegistro : [];
        const cita =
          citas.length === 1
            ? ` (Registro, operación ${citas[0]})`
            : citas.length > 1
              ? ` (Registro, operaciones ${citas.join(", ")})`
              : "";
        return `${textoFormaPago(fila.formaPago)}${cita}: ${conteo} · ${importe} · ${porcentaje}.`;
      });
      return { text: [encabezado, ...lineas].join("\n") + sufijo, intent: "pagos_forma_pago" };
    }
    if (esPreguntaLibroDiario(text)) {
      const rfc = pagosContext.sesion?.rfc ?? "";
      const sesion = pagosContext.sesion?.nombre ?? "";
      const donde = rfc && sesion
        ? `en la sesión «${sesion}» del RFC ${rfc}`
        : "en la sesión activa de Pagos 2.0";
      const periodo = extraerPeriodoLibro(text, pagosContext);
      const libro = libroDiarioEnContexto(pagosContext, periodo);
      if (libro.ambiguo) {
        return {
          text: respuestaLibroAmbiguo(libro) + sufijo,
          intent: "pagos_libro_diario_ambiguo",
        };
      }
      if (!libro.asientos.length) {
        // Sin operaciones no hay pagos que asentar; con operaciones
        // pero sin importe no hay asiento que listar; con periodo
        // pedido y nada en él, la frase del plan.
        const vacio = periodo
          ? respuestaSinAsientosPeriodo()
          : (!Array.isArray(pagosContext?.operaciones) || !pagosContext.operaciones.length
            ? respuestaSinPagos({ rfc, sesion })
            : respuestaSinAsientosLibro({ rfc, sesion }));
        return { text: vacio + sufijo, intent: "pagos_libro_diario_vacio" };
      }
      const conteo = libro.asientos.length === 1 ? "1 asiento" : `${libro.asientos.length} asientos`;
      const totales = `(Debe ${importeTexto(libro.totales.debe)} · Haber ${importeTexto(libro.totales.haber)})`;
      const encabezado = periodo
        ? `Libro diario de ${periodo.etiqueta} ${donde} — ${conteo} ${totales}:`
        : rfc && sesion
          ? `Libro diario de la sesión «${sesion}» del RFC ${rfc} — ${conteo} ${totales}:`
          : `Libro diario de la sesión activa de Pagos 2.0 — ${conteo} ${totales}:`;
      const lineas = libro.asientos.map((asiento) => {
        const documentos = asiento.documentos
          .map((doc) => `folio ${doc.folio} parcialidad ${doc.parcialidad ?? "—"}`)
          .join(", ");
        // Reparación I — El asiento cita su operación por su
        // posición en Registro (`filaRegistro`), no por su id
        // interno: "operación 0" era la primera fila del modelo,
        // no la primera de la vista.
        const numero = asiento.filaRegistro ?? asiento.operacionId;
        const cita = documentos
          ? ` (Registro, operación ${numero}, ${documentos})`
          : ` (Registro, operación ${numero})`;
        return `${asiento.fecha ?? "sin fecha"} — Bancos Debe ${importeTexto(asiento.monto)} · Clientes Haber ${importeTexto(asiento.monto)}${cita}.`;
      });
      return { text: [encabezado, ...lineas].join("\n") + sufijo, intent: "pagos_libro_diario" };
    }
    return null;
  }
  const matches = buscarFacturasEnContexto(pagosContext, referencia);
  if (!matches.length) {
    return {
      text: respuestaFueraDeAlcance({
        referencia,
        rfc: pagosContext.sesion?.rfc ?? "",
        sesion: pagosContext.sesion?.nombre ?? "",
      }) + sufijo,
      intent: "pagos_fuera_de_alcance",
    };
  }
  const bloques = matches.map(({ documento, operacion, complemento }) => {
    const folio = documento.folio == null
      ? "sin folio"
      : `${documento.serie ? `${documento.serie}-` : ""}${documento.folio}`;
    // Reparación I — Las citas usan la posición en la vista, no el
    // id interno (ver `posicionesCita`); el complemento no tiene
    // vista propia y sigue citándose por id y UUID.
    const posiciones = posicionesCita(pagosContext);
    const lineas = [
      `Factura ${folio} (${citarFila(documento, posiciones)}):`,
      `- Parcialidad ${documento.parcialidad ?? "—"} · estado ${documento.estado ?? "—"} · saldo anterior ${importeTexto(documento.saldoAnterior)} · pagado ${importeTexto(documento.impPagado)} · insoluto ${importeTexto(documento.insoluto)}.`,
    ];
    if (operacion) {
      const monto = `${operacion.moneda ? `${operacion.moneda} ` : ""}${importeTexto(operacion.monto)}`;
      lineas.push(`- Pago (${citarFila(operacion, posiciones)}): ${operacion.fechaPago ?? "sin fecha"} · forma ${operacion.formaPago ?? "—"} · ${monto}.`);
    }
    if (complemento) {
      lineas.push(`- Complemento (${citarFila(complemento)}): ${complemento.fecha ?? "sin fecha"} · total ${importeTexto(complemento.total)}.`);
    }
    return lineas.join("\n");
  });
  return { text: bloques.join("\n\n") + sufijo, intent: "pagos_factura" };
}

// ---------------------------------------------------------------------------
// Sesión: mantiene el flujo guiado (qué dato falta) entre mensajes.
// ---------------------------------------------------------------------------

export function createLocalTutor() {
  let pending = null; // { intent, modo?, tasa? }
  // Bloque C (39): errores seguidos en esta sesión. Al segundo error
  // seguido, la corrección abre con la frase de resistencia guionizada
  // («este es el punto donde casi todos se atoran») y el contador se
  // reinicia para no repetirla en cada corrección.
  let consecutiveErrors = 0;

  // Corrección en 3 capas (dato, por qué, señal). Nunca
  // «Incorrecto. La respuesta es…».
  function correction(feedbackText, errorId) {
    consecutiveErrors += 1;
    let text = feedbackText;
    if (consecutiveErrors >= 2) {
      text = `${resistancePhraseFor("two-errors")}\n\n${feedbackText}`;
      consecutiveErrors = 0;
    }
    return { text, intent: "correccion", mode: "local", errorId, feedback: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
  }

  function answer(message, { context, pagosContext } = {}) {
    const text = String(message ?? "").trim();
    if (!text) {
      return { text: "Escríbeme tu pregunta, por ejemplo: resico 30000, iva 10000 o qué es el CFDI.", intent: "vacio", mode: "local", suggestions: LOCAL_TOPIC_TITLES.slice(0, 6) };
    }

    const noraMode = resolveNoraMode({ section: context?.section, context, returnSection: context?.returnSection });
    const cfg = modeConfig(noraMode);
    const isEducativo = noraMode === "educativo";

    // Bloque C (39): los límites de Nora se programan antes que
    // cualquier intención — no terapia, no casos reales, no datos reales.
    const limit = noraLimitFor(text);
    if (limit) {
      return { text: limit.text, intent: "limite", mode: "local", noraMode, limit: limit.id, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
    }
    // La resistencia se nombra sin juzgar: solo en modo educativo.
    if (isEducativo && isFearedTopicMessage(text)) {
      return { text: resistancePhraseFor("feared-topic"), intent: "resistencia", mode: "local", noraMode, resistance: "feared-topic", suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
    }
    // Errores típicos del plan: se desarman en 3 capas (solo educativo).
    if (isEducativo && isTransferAsIncomeMessage(text)) {
      const amount = extractAmount(text) ?? 2000;
      const claimed = /iva\s+(?:es|son|me da|sale)\s*\$?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(text);
      const claimedIva = claimed ? Number(claimed[1].replace(/,/g, "")) : round2(amount * 0.16);
      return correction(buildTypicalErrorFeedback("iva-transfer-as-income", { amount, claimedIva }), "iva-transfer-as-income");
    }
    if (isEducativo && isUnlinkedPaymentMessage(text)) {
      const total = extractAmount(text) ?? 1160;
      return correction(buildTypicalErrorFeedback("cfdi-payment-unlinked", { folio: "A-7", total }), "cfdi-payment-unlinked");
    }
    // El alumno afirma un resultado junto a una calculadora: solo en educativo.
    const claim = isEducativo ? detectClaimedResult(text) : null;
    if (claim) {
      const checked = buildClaimFeedback(claim);
      if (checked.correct) {
        consecutiveErrors = 0;
        return { text: checked.text, intent: "acierto", mode: "local", result: checked.result, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
      }
      return correction(checked.text, `reclamo-${claim.kind}`);
    }
    // Bloque C (39): en la práctica, Nora pregunta antes de mostrar (solo educativo).
    if (isEducativo && context?.section === "course" && context?.coursePhase === "practice" && context?.courseInstruction && isPracticeHelpRequest(text)) {
      const { question } = questionBeforeShowForStep(context.courseInstruction, context?.moduleId);
      return { text: question, intent: "pregunta_antes", mode: "local", askFirst: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
    }

    const detected = detectIntent(text);
    const amount = detected.amount ?? extractAmount(text);

    // Flujo guiado: ya se pidió un monto y ahora llega solo el número.
    if (pending && amount !== null && !/resico|iva|isr|sueldo|salario/.test(normalize(text))) {
      const { intent, modo, tasa } = pending;
      pending = null;
      return runCalculator(intent, amount, modo, tasa, noraMode);
    }
    if (pending && amount !== null) pending = null;

    // Fase 5, Paso 4 — Perímetro de Nora: con contexto de Pagos, la
    // pregunta que nombra una factura se responde solo desde ese
    // contexto (la sesión activa, ya filtrada por alcance); fuera de
    // él, la respuesta obligada. Va después del flujo guiado de las
    // calculadoras (una referencia de factura no es el monto que
    // esperan) y antes de las intenciones de cálculo y de los temas,
    // para que una pregunta con folio no se la lleve una calculadora.
    if (pagosContext) {
      const respuestaPagos = responderPagosDesdeContexto(text, pagosContext, noraMode);
      if (respuestaPagos) {
        return { ...respuestaPagos, mode: "local", noraMode, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
      }
    }

    if (detected.intent === "calcular_resico") {
      if (amount === null) {
        pending = { intent: "calcular_resico" };
        return { text: "¿De cuánto fueron tus ingresos del mes en RESICO? Escríbeme solo el número, por ejemplo: 30000", intent: "calcular_resico", mode: "local", needsAmount: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
      }
      return runCalculator("calcular_resico", amount, null, null, noraMode);
    }
    if (detected.intent === "calcular_iva") {
      if (amount === null) {
        pending = { intent: "calcular_iva", modo: detected.modo, tasa: detected.tasa };
        return { text: "¿De qué monto quieres calcular el IVA? Escríbeme solo el número, por ejemplo: 10000", intent: "calcular_iva", mode: "local", needsAmount: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
      }
      return runCalculator("calcular_iva", amount, detected.modo, detected.tasa, noraMode);
    }
    if (detected.intent === "calcular_isr_sueldos") {
      if (amount === null) {
        pending = { intent: "calcular_isr_sueldos" };
        return { text: "¿Cuál es tu sueldo mensual bruto? Escríbeme solo el número, por ejemplo: 20000", intent: "calcular_isr_sueldos", mode: "local", needsAmount: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
      }
      return runCalculator("calcular_isr_sueldos", amount, null, null, noraMode);
    }

    if (detected.intent === "saludo") {
      const topic = topicById("curso");
      return { text: `Hola, soy Nora en modo local, sin modelo. ${topic.answer}`, intent: "saludo", mode: "local", suggestions: LOCAL_TOPIC_TITLES.slice(0, 6) };
    }
    if (detected.intent === "gracias") {
      return { text: "De nada. Si tienes otra duda, escríbeme un tema: resico, iva, cfdi, aguinaldo o declaración anual.", intent: "gracias", mode: "local", suggestions: LOCAL_TOPIC_TITLES.slice(0, 6) };
    }
    if (detected.intent === "tema") {
      const topic = topicById(detected.topicId);
      const suffix = noraMode === "herramientas" ? "\n\n— Revisión humana requerida antes de registrar, declarar o pagar." : "";
      return { text: `${topic.answer}\n\n${topic.followUp}${suffix}`, intent: "tema", topicId: topic.id, mode: "local", noraMode, suggestions: LOCAL_TOPIC_TITLES.filter((t) => t.id !== topic.id).slice(0, 5) };
    }

    // Fallback KB unificada con separación de modos.
    try {
      const kbIndex = buildIndex(FISCAL_KB);
      let kbResults = searchKB(kbIndex, text, { topK: 3 });
      kbResults = boostByModule(kbResults, context?.moduleId);
      kbResults = kbResults.slice(0, 1);
      if (kbResults.length && kbResults[0].score >= 1.5) {
        const ficha = kbResults[0].ficha;
        let answer = buildAnswer(ficha, { mode: noraMode });
        if (!validateTechnicalLanguage(answer).ok) answer = ficha.answer.trim();
        const suffix = noraMode === "herramientas" ? "\n\n— Revisión humana requerida antes de registrar, declarar o pagar." : "";
        return { text: answer + suffix, intent: "tema", topicId: ficha.id, mode: "local", noraMode, kb: true, suggestions: LOCAL_TOPIC_TITLES.slice(0, 5) };
      }
    } catch { /* sin KB, sigue el desconocido de abajo */ }

    // No se entendió: no inventar; ofrecer los temas que sí se saben.
    const contextTitle = context?.module?.title || context?.title;
    const modoLabel = noraMode === "herramientas" ? "Herramientas (clientes reales)" : "Aprende (educativo)";
    return {
      text: `No encontré una respuesta para eso en mi base local${contextTitle ? ` (módulo: ${contextTitle})` : ""} [${modoLabel}]. ` +
        "En modo local solo respondo los temas que tengo redactados y las calculadoras de RESICO, IVA e ISR de sueldos. " +
        "Prueba con uno de estos temas o escríbeme una pregunta más corta." +
        suggestionsText(LOCAL_TOPIC_TITLES),
      intent: "desconocido", mode: "local", noraMode, suggestions: LOCAL_TOPIC_TITLES.slice(0, 8),
    };
  }

  function runCalculator(intent, amount, modo, tasa, noraMode = "educativo") {
    try {
      // Un cálculo correcto corta la racha de errores seguidos.
      consecutiveErrors = 0;
      const suffix = noraMode === "herramientas" ? "\n\n— Revisión humana requerida antes de registrar, declarar o pagar." : "";
      if (intent === "calcular_resico") {
        const result = calcularResico(amount);
        return { text: formatResico(result) + suffix, intent, mode: "local", noraMode, result, suggestions: [{ id: "iva", title: "IVA" }, { id: "isr_sueldos", title: "ISR de sueldos" }] };
      }
      if (intent === "calcular_iva") {
        const result = calcularIva(amount, tasa ?? 0.16, modo ?? "agregar");
        return { text: formatIva(result) + suffix, intent, mode: "local", noraMode, result, suggestions: [{ id: "resico", title: "RESICO" }, { id: "cfdi", title: "CFDI" }] };
      }
      const result = calcularIsrSueldos(amount);
      return { text: formatIsrSueldos(result) + suffix, intent, mode: "local", noraMode, result, suggestions: [{ id: "aguinaldo", title: "Aguinaldo" }, { id: "nomina", title: "Nómina" }] };
    } catch (error) {
      return { text: `${error.message} Escríbeme un monto válido, por ejemplo: 30000`, intent, mode: "local", noraMode, error: error.message, suggestions: LOCAL_TOPIC_TITLES.slice(0, 4) };
    }
  }

  return {
    answer,
    get pending() { return pending; },
    reset() { pending = null; },
  };
}

// Sesión compartida para la UI (un solo flujo guiado por pestaña).
const sharedSession = createLocalTutor();

export function answerLocalTutor(message, options) {
  return sharedSession.answer(message, options);
}

export function resetLocalTutor() {
  sharedSession.reset();
}
