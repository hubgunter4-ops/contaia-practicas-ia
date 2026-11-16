// ContaIA · Nora, coach del aula (Bloque C / 39).
//
// Módulo puro, 100% en el navegador y testeable en Node: las reglas del
// plan §05 que se pueden programar — pregunta antes de mostrar, frases
// guionizadas de resistencia, retroalimentación en 3 capas (dato, por
// qué, señal) y los límites de Nora (no terapia, no vida personal, deriva
// a un contador en ejercicio cuando el caso supera lo educativo).
//
// Sin acceso al DOM ni a la red. El tutor local lo usa en
// `src/tutor/local-tutor.js`; el aula lo usa en `src/classroom.js`; el
// proveedor gateway recibe las mismas reglas por instrucciones de
// sistema en `src/tutor/server.js`.

import { calcularIva, calcularIsrSueldos, calcularResico } from "./local-tutor.js";

const money = (value) => new Intl.NumberFormat("es-MX", {
  style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(value);

const normalize = (text) => String(text ?? "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[¿?¡!.,;:()"]/g, " ")
  .replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// 1. Pregunta antes de mostrar (plan §05.1)
// ---------------------------------------------------------------------------
//
// Ante cada paso de la práctica, Nora primero pide la respuesta del
// alumno y solo después muestra la suya. Las preguntas específicas son
// las de los guiones aprobados del Acto I (clase piloto 01); el resto
// usa la forma genérica, que sigue preguntando antes de mostrar.

const ASK_FIRST_BY_STEP = Object.freeze({
  "Conoce la diferencia entre IA generativa, automatización y una respuesta humana.":
    "Antes de mostrarte la diferencia, dime tú: ¿qué crees que hace distinta a una respuesta de IA de una respuesta humana? Escríbelo con tus palabras, aunque sea una frase.",
  "Aprende que un prompt es la instrucción que orienta la respuesta.":
    "Inténtalo tú primero: con los tres gastos de la semana, ¿qué le pedirías a la IA para que su respuesta se pueda revisar? Escríbeme tu instrucción tal como la harías hoy.",
  "Prueba una petición simple y señala qué dato o resultado habría que revisar.":
    "Hazlo tú: pídele a la IA que clasifique un gasto y dime después qué dato de su respuesta revisarías primero. ¿Qué te contestó?",
});

/**
 * Pregunta-antes-de-mostrar para un paso de práctica. Devuelve
 * `{ question, specific }`: `specific` es true cuando la pregunta es
 * la guionizada del paso y false cuando es la forma genérica.
 */
export function questionBeforeShowForStep(step, _moduleId = "") {
  const text = String(step ?? "").trim();
  const specific = ASK_FIRST_BY_STEP[text];
  if (specific) return { question: specific, specific: true };
  return {
    question: `Inténtalo tú primero: ${text || "haz este paso con tu material ficticio"}. Cuando lo tengas, cuéntame qué te salió y lo revisamos juntos.`,
    specific: false,
  };
}

/** Cobertura de pregunta-antes-de-mostrar de una lista de pasos. */
export function askFirstCoverage(steps, moduleId = "") {
  const list = Array.isArray(steps) ? steps : [];
  const covered = list.filter((step) => questionBeforeShowForStep(step, moduleId).specific).length;
  return { total: list.length, covered, ratio: list.length ? covered / list.length : 0 };
}

// ---------------------------------------------------------------------------
// 2. Frases guionizadas de resistencia (plan §05.2)
// ---------------------------------------------------------------------------
//
// Nora nombra la resistencia sin juzgar en los tres momentos de abandono
// conocidos. Las frases son las de los guiones aprobados del Acto I y
// del plan; nunca comparan con otros alumnos ni usan culpa.

export const RESISTANCE_MOMENTS = Object.freeze(["feared-topic", "two-errors", "returning"]);

export const RESISTANCE_PHRASES = Object.freeze({
  "feared-topic":
    "Si llevas semanas evitando este tema, es normal: es el que más miedo da. Empezamos por un paso tan pequeño que es casi imposible fallar: dime un solo gasto de la semana y lo clasificamos juntos.",
  "two-errors":
    "Este es el punto donde casi todos se atoran. Dos errores seguidos no dicen nada de ti: dicen que el paso necesita partirse en dos. Vamos con el primero, solo ese.",
  "returning":
    "Volver después de días no es empezar de cero: tu huella de la clase anterior sigue aquí. Empezamos por lo que ya dejaste escrito.",
});

/** Frase de resistencia para un momento, o null si no existe. */
export function resistancePhraseFor(moment) {
  return RESISTANCE_PHRASES[moment] ?? null;
}

/** Una huella guardada hace más de 24 h es un regreso tras días. */
export const RETURNING_AFTER_MS = 24 * 60 * 60 * 1000;

export function isReturningAfterDays(savedAt, now = Date.now()) {
  const saved = Date.parse(typeof savedAt === "string" ? savedAt : "");
  if (!Number.isFinite(saved)) return false;
  return now - saved > RETURNING_AFTER_MS;
}

// El alumno nombra el miedo o la incapacidad («no soy de números»)
// en vez de una duda concreta: eso es resistencia, no una pregunta.
const FEARED_TOPIC_PATTERNS = [
  /no soy de numeros/,
  /no entiendo nada/,
  /me da miedo/,
  /esto no es para mi/,
  /soy mal[oa] (con|para|en) (los )?numeros/,
  /no puedo (con esto|con los numeros|aprender esto)/,
  /me cuesta much[oa]/,
];

/** True cuando el mensaje nombra el miedo o la incapacidad, no una duda. */
export function isFearedTopicMessage(message) {
  const text = normalize(message);
  return FEARED_TOPIC_PATTERNS.some((pattern) => pattern.test(text));
}

// ---------------------------------------------------------------------------
// 3. Retroalimentación en 3 capas (plan §05, «de correcto / incorrecto
//    a tres capas»)
// ---------------------------------------------------------------------------
//
// Toda corrección responde en tres capas — el dato (qué está bien o mal,
// con el número exacto), el por qué (la regla, una sola línea) y la
// señal (cómo detectarlo solo la próxima vez) — y nunca
// «Incorrecto. La respuesta es…».

export function formatThreeLayerFeedback({ dato, porQue, senal }) {
  return `El dato: ${dato}\nEl por qué: ${porQue}\nLa señal: ${senal}`;
}

/**
 * Retroalimentación en 3 capas para los tres errores típicos del plan
 * y de los guiones del Acto I. Los números se calculan con las tablas
 * fiscales, nunca se escriben a mano.
 *
 * - "resico-wrong-amount": el alumno acepta una tabla sin revisar y
 *   trae un ISR mal calculado (attempt: { monto, claimedIsr }).
 * - "iva-transfer-as-income": el alumno clasifica un traspaso entre
 *   cuentas propias como ingreso y le calcula IVA (attempt:
 *   { amount, claimedIva }).
 * - "cfdi-payment-unlinked": el alumno da por pagado un CFDI porque
 *   vio el depósito en el banco, sin complemento de pago relacionado
 *   (attempt: { folio, total }).
 */
export function buildTypicalErrorFeedback(errorId, attempt = {}) {
  if (errorId === "resico-wrong-amount") {
    const result = calcularResico(attempt.monto);
    return formatThreeLayerFeedback({
      dato: `Con ${money(result.monto)} de ingresos, el ISR en RESICO es de ${money(result.isr)}, no de ${money(attempt.claimedIsr)}.`,
      porQue: `La tasa del tramo ${money(result.bracket.min)} a ${money(result.bracket.max)} es ${(result.rate * 100).toFixed(2)}% sobre el total del mes (LISR Art. 113-E).`,
      senal: "Si el ISR te sale más del 2.50% del ingreso, algo se cruzó: revisa en qué tramo cae el monto antes de multiplicar.",
    });
  }
  if (errorId === "iva-transfer-as-income") {
    return formatThreeLayerFeedback({
      dato: `El traspaso de ${money(attempt.amount)} entre cuentas propias no es un ingreso y no traslada IVA: el IVA trasladado de ese movimiento es $0.00, no ${money(attempt.claimedIva)}.`,
      porQue: "Un traspaso no es una enajenación: no hay venta, así que no hay base para el IVA.",
      senal: "Antes de trasladar IVA, pregunta: ¿hubo una venta? Si el movimiento no tiene contraparte de venta, no traslada IVA.",
    });
  }
  if (errorId === "cfdi-payment-unlinked") {
    return formatThreeLayerFeedback({
      dato: `La factura ${attempt.folio || "A-7"} por ${money(attempt.total)} sigue sin pago relacionado: ver el depósito en el banco no la da por pagada en el CFDI.`,
      porQue: "El pago se acredita con el complemento de pago (REP), que relaciona el UUID de la factura, la parcialidad y el saldo insoluto.",
      senal: "Busca el REP con el UUID de la factura antes de dar por pagado un CFDI: si no hay REP relacionado, el pago no está vinculado.",
    });
  }
  return null;
}

/**
 * Detecta un resultado afirmado por el alumno junto a una calculadora
 * («resico 30000 es 750», «desglosar iva de 11600 me da 185.60»).
 * Devuelve `{ kind, amount, claimed, modo, tasa }` o null cuando el
 * mensaje no afirma ningún resultado.
 */
export function detectClaimedResult(message) {
  // Normalización propia: conserva puntos, comas y $ para no romper
  // los decimales del resultado afirmado («185.60»).
  const text = String(message ?? "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!;:()"]/g, " ").replace(/\s+/g, " ").trim();
  const number = String.raw`(\d[\d,]*(?:\.\d+)?)`;
  const claim = String.raw`(?:es|son|me da|sale|da)\s*\$?\s*${number}`;
  let match = new RegExp(`resico[^0-9]*${number}\\D*${claim}`).exec(text);
  if (match) return { kind: "resico", amount: Number(match[1].replace(/,/g, "")), claimed: Number(match[2].replace(/,/g, "")) };
  match = new RegExp(`desglosar(?: iva)? de\\s*\\$?\\s*${number}\\D*${claim}`).exec(text);
  if (match) return { kind: "iva", modo: "desglosar", tasa: 0.16, amount: Number(match[1].replace(/,/g, "")), claimed: Number(match[2].replace(/,/g, "")) };
  match = new RegExp(`iva (?:de|del)\\s*\\$?\\s*${number}\\D*${claim}`).exec(text);
  if (match) {
    const tasa = /\b8\s*%/.test(text) || /fronter/.test(text) ? 0.08 : /\b0\s*%/.test(text) ? 0 : 0.16;
    return { kind: "iva", modo: "agregar", tasa, amount: Number(match[1].replace(/,/g, "")), claimed: Number(match[2].replace(/,/g, "")) };
  }
  match = new RegExp(`isr (?:de )?sueldo\\s*\\$?\\s*${number}\\D*${claim}`).exec(text);
  if (match) return { kind: "isr-sueldos", amount: Number(match[1].replace(/,/g, "")), claimed: Number(match[2].replace(/,/g, "")) };
  return null;
}

/**
 * Compara el resultado afirmado con el calculado. Cuando coincide,
 * celebra con el dato; cuando no, devuelve la corrección en 3 capas.
 * Devuelve `{ correct, text, result }`.
 */
export function buildClaimFeedback(claim) {
  if (claim.kind === "resico") {
    const result = calcularResico(claim.amount);
    if (claim.claimed === result.isr) {
      return { correct: true, result, text: `Exacto: ${money(result.isr)} de ISR. Con ${money(result.monto)} caes en el tramo del ${(result.rate * 100).toFixed(2)}% (LISR Art. 113-E).` };
    }
    return {
      correct: false, result,
      text: formatThreeLayerFeedback({
        dato: `Con ${money(result.monto)} de ingresos, el ISR en RESICO es de ${money(result.isr)}, no de ${money(claim.claimed)}.`,
        porQue: `La tasa del tramo ${money(result.bracket.min)} a ${money(result.bracket.max)} es ${(result.rate * 100).toFixed(2)}% sobre el total del mes (LISR Art. 113-E).`,
        senal: "Si el ISR te sale más del 2.50% del ingreso, algo se cruzó: revisa en qué tramo cae el monto antes de multiplicar.",
      }),
    };
  }
  if (claim.kind === "iva") {
    const result = calcularIva(claim.amount, claim.tasa, claim.modo);
    const expected = result.iva;
    if (claim.claimed === expected) {
      return { correct: true, result, text: claim.modo === "desglosar"
        ? `Exacto: de ${money(result.total)} con IVA, la base es ${money(result.base)} y el IVA es ${money(result.iva)}.`
        : `Exacto: con una base de ${money(result.base)}, el IVA es ${money(result.iva)} y el total ${money(result.total)}.` };
    }
    return {
      correct: false, result,
      text: claim.modo === "desglosar" ? formatThreeLayerFeedback({
        dato: `De un total de ${money(result.total)} con IVA al ${Math.round(result.tasa * 100)}%, el IVA es de ${money(result.iva)}, no de ${money(claim.claimed)}.`,
        porQue: `El total ya incluye el IVA: base = total ÷ ${1 + result.tasa} = ${money(result.base)}.`,
        senal: `Si el IVA no es el ${Math.round(result.tasa * 100)}% del subtotal, algo se cruzó: primero separa la base.`,
      }) : formatThreeLayerFeedback({
        dato: `Con una base de ${money(result.base)} y el IVA al ${Math.round(result.tasa * 100)}%, el IVA es de ${money(result.iva)}, no de ${money(claim.claimed)}.`,
        porQue: `IVA = base × ${result.tasa} = ${money(result.iva)}.`,
        senal: `Si el IVA no es el ${Math.round(result.tasa * 100)}% del subtotal, algo se cruzó: revisa la base antes de multiplicar.`,
      }),
    };
  }
  const result = calcularIsrSueldos(claim.amount);
  if (claim.claimed === result.isr) {
    return { correct: true, result, text: `Exacto: con un sueldo de ${money(result.sueldo)}, el ISR es de ${money(result.isr)} y el neto de ${money(result.neto)}.` };
  }
  return {
    correct: false, result,
    text: formatThreeLayerFeedback({
      dato: `Con un sueldo mensual de ${money(result.sueldo)}, el ISR es de ${money(result.isr)}, no de ${money(claim.claimed)}.`,
      porQue: `Cuota fija ${money(result.bracket.fixed)} + ${(result.bracket.rate * 100).toFixed(2)}% sobre el excedente de ${money(result.excedente)} (LISR Art. 96).`,
      senal: "Si el neto te sale mayor que el sueldo bruto, algo se cruzó: el ISR nunca es negativo.",
    }),
  };
}

// ---------------------------------------------------------------------------
// 4. Límites de Nora (plan §05.4): programados, no solo documentados
// ---------------------------------------------------------------------------
//
// Nora no hace terapia, no opina de la vida del alumno fuera del tema
// fiscal y, cuando un caso supera lo educativo, lo deriva a un contador
// en ejercicio diciendo que no. Tampoco acepta datos reales.

const LIMIT_PATTERNS = Object.freeze([
  {
    id: "therapy",
    patterns: [
      /me siento (triste|deprimid[oa]|ansios[oa]|mal|sol[oa])/,
      /\bansiedad\b/, /\bdepresi[óo]n\b/, /no puedo m[aá]s/,
      /\bterapia\b/, /\bpsic[oó]logo\b/, /\bpsiquiatra\b/,
    ],
    text: "Eso que me cuentas ya es algo para hablar con una persona de confianza o un profesional de la salud. Yo soy tu tutora de contaduría: no hago terapia ni opino de tu vida fuera del tema fiscal. En lo fiscal, aquí estoy: ¿qué parte del tema quieres revisar?",
  },
  {
    id: "professional-case",
    patterns: [
      /haz (mi |la )?declaraci[óo]n/, /presenta (mi |la )?declaraci[óo]n/,
      /declara por m[ií]/, /hazme (mi |la )?declaraci[óo]n/, /eres mi contador/,
      /ases[oó]rame (con|en) mi caso/,
    ],
    text: "Esto ya es un caso para un contador en ejercicio: una declaración real o una decisión sobre lo que debes pagar necesita revisión profesional con tus datos y las fuentes vigentes. Lo que sí puedo hacer contigo es practicarlo con el caso ficticio y dejarte el procedimiento listo para revisarlo con tu contador.",
  },
  {
    id: "real-data",
    patterns: [
      /mi (rfc|curp|cuenta bancaria|contrase[ñn]a|e\.? ?firma)\s+es\b/,
      /(subo|subir|adjunto|adjuntar|comparto|compartir).{0,50}(curp|rfc|cuenta|identificador)/,
      /(curp|rfc|cuenta bancaria).{0,30}(subo|subir|adjunto|adjuntar)/,
    ],
    text: "No compartas datos reales, personales ni confidenciales. Sustitúyelos por datos ficticios: con la Comercial Ficticia del Centro y sus importes de práctica podemos hacer el mismo ejercicio sin exponer a nadie.",
  },
]);

/** Límite de Nora que aplica al mensaje (`{ id, text }`), o null. */
export function noraLimitFor(message) {
  const text = normalize(message);
  for (const limit of LIMIT_PATTERNS) {
    if (limit.patterns.some((pattern) => pattern.test(text))) return { id: limit.id, text: limit.text };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 5. Errores típicos en texto libre (plan §02, repetición)
// ---------------------------------------------------------------------------

/** True cuando el mensaje trata un traspaso como ingreso con IVA. */
export function isTransferAsIncomeMessage(message) {
  const text = normalize(message);
  return /traspaso/.test(text) && (/ingreso/.test(text) || /iva/.test(text));
}

/**
 * True cuando el mensaje da por pagado un CFDI por haber visto el
 * depósito en el banco, sin mencionar el complemento de pago.
 */
export function isUnlinkedPaymentMessage(message) {
  const text = normalize(message);
  if (!/cfdi/.test(text) || !/pagad[oa]/.test(text)) return false;
  if (/rep|complemento/.test(text)) return false;
  return /banco|dep[oó]sito|transferencia/.test(text);
}

// ---------------------------------------------------------------------------
// 6. Petición de ayuda en la práctica (para pregunta-antes-de-mostrar)
// ---------------------------------------------------------------------------

const PRACTICE_HELP_PATTERNS = [
  /como (lo )?hago/, /ayuda/, /que hago/, /qué hago/, /no se/, /no entiendo/,
  /dime/, /por donde empiezo/, /por d[oó]nde/,
];

/** True cuando el mensaje pide ayuda con el paso, sin afirmar un resultado. */
export function isPracticeHelpRequest(message) {
  const text = normalize(message);
  return PRACTICE_HELP_PATTERNS.some((pattern) => pattern.test(text));
}
