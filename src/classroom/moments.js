// ContaIA · Los 6 momentos como plantilla de clase (Bloque B / 38).
//
// El plan de reestructuración (§03) redistribuye las 5 fases actuales en
// 6 momentos con una función emocional declarada. Las fases se conservan
// como esqueleto de navegación (desbloqueo, progreso, cierre): cada fase
// aloja uno o dos momentos. Los minutos de cada momento suman los 180 de
// la sesión semanal (15+35+80+40+10); el arco de 80 minutos del plan se
// conserva como mínimo dentro de ellos (Síntoma 5, Falta 7 de 10,
// Concepto 18 de 35, Práctica 28 de 80, Error 12 de 40, Huella 10 de 10).
// El encaje exacto está documentado en BLOCK38.md.
//
// Los minutos viven solo en estos datos: nunca se imprimen en el título,
// la introducción ni la narración de una escena (tests/classroom.test.js
// prohíbe exponer duraciones en la escena).

export const CLASSROOM_MOMENTS = Object.freeze([
  Object.freeze({ id: "symptom", label: "El Síntoma", short: "Síntoma", phaseId: "activate", minutes: 5, purpose: "Despertar el deseo: «esto me pasa a mí»." }),
  Object.freeze({ id: "gap", label: "La Falta", short: "Falta", phaseId: "activate", minutes: 10, purpose: "Hacer sentir el hueco exacto que el concepto va a llenar." }),
  Object.freeze({ id: "concept", label: "El Concepto", short: "Concepto", phaseId: "concept", minutes: 35, purpose: "El concepto llega como respuesta, no como introducción." }),
  Object.freeze({ id: "practice", label: "La Práctica con Nora", short: "Práctica", phaseId: "practice", minutes: 80, purpose: "Hacerlo acompañado, no mirarlo hecho." }),
  Object.freeze({ id: "error", label: "El Error Productivo", short: "Error", phaseId: "review", minutes: 40, purpose: "El error deja de ser vergüenza y pasa a ser señal." }),
  Object.freeze({ id: "footprint", label: "La Huella", short: "Huella", phaseId: "close", minutes: 10, purpose: "Una frase propia y una razón para volver." }),
]);

/** Orden de las fases, el mismo que CLASSROOM_PHASES en classroom.js. */
export const CLASSROOM_PHASE_ORDER = Object.freeze(["activate", "concept", "practice", "review", "close"]);

/** Momentos que vive una fase. */
export function momentsForPhase(phaseId) {
  return CLASSROOM_MOMENTS.filter((moment) => moment.phaseId === phaseId);
}

/** Posición 1..6 del primer momento de una fase (para el encabezado). */
export function firstMomentNumberForPhase(phaseId) {
  const index = CLASSROOM_MOMENTS.findIndex((moment) => moment.phaseId === phaseId);
  return index === -1 ? 1 : index + 1;
}

/** Estado de un momento frente a la fase actual: "current" | "past" | "pending". */
export function momentStatus(moment, phaseIndex) {
  const momentPhaseIndex = CLASSROOM_PHASE_ORDER.indexOf(moment.phaseId);
  if (momentPhaseIndex === -1) return "pending";
  if (momentPhaseIndex < phaseIndex) return "past";
  if (momentPhaseIndex === phaseIndex) return "current";
  return "pending";
}

// Guiones reestructurados aprobados (GUIONES_ACTO_I.md, Bloque A).
// Solo la clase piloto 01 los tiene cableados; las clases 02 y 03 quedan
// con la plantilla lista para sus guiones (Bloque B no les inventa
// contenido nuevo). Todos los datos de los mini-casos son ficticios.

const PILOT_SCRIPTS = Object.freeze({
  "modulo-01": Object.freeze({
    moduleId: "modulo-01",
    problemTitle: "Le pediste ayuda a la IA y te contestó con total seguridad. ¿Cómo sabes si es verdad?",
    problemSubtitle: "Qué es la IA generativa y qué es un prompt — y por qué toda respuesta necesita revisión profesional.",
    symptom: Object.freeze([
      "Son las once de la noche. Tu cliente, el dueño de la Comercial Ficticia del Centro, te escribe: «¿Ya quedó la clasificación de mis gastos de esta semana?». Tú abriste una herramienta de IA, pegaste la lista y escribiste «analiza esto». En tres segundos te devolvió una tabla perfecta, con categorías, totales y hasta una conclusión. Se ve profesional. Se ve terminada. Y hay una sola pregunta que nadie te hizo todavía: ¿cómo sabes si algo de eso es verdad?",
      "Hoy no vamos a empezar definiendo nada. Vamos a empezar por esa noche, por esa tabla y por esa pregunta. Porque si aprendes a hacerla, ya no dependes de que la IA acierte: dependes de tu criterio. Y eso, justamente, es lo que esta clase te deja.",
    ]),
    resistance: "Si alguna vez mandaste una respuesta de IA sin revisarla, no es descuido: es que nadie te había enseñado a revisarla. Hoy sí.",
    falta: Object.freeze({
      rows: Object.freeze([
        Object.freeze({ date: "03 nov 2026", concept: "Papelería para la oficina", amount: "$450.00" }),
        Object.freeze({ date: "04 nov 2026", concept: "Café para una reunión con un cliente", amount: "$320.00" }),
        Object.freeze({ date: "05 nov 2026", concept: "Suscripción mensual de software contable", amount: "$1,200.00" }),
      ]),
      consigna: "Tienes estos tres gastos y una herramienta de IA. Pídele que los clasifique. Escríbele lo primero que se te ocurra, como lo harías hoy, sin pensar demasiado. Cuando tengas su respuesta, no me digas si te gustó: dime cómo sabrías si se equivocó en algo.",
      hueco: "Guarda esa incomodidad. Es exactamente el hueco que la clase va a llenar: un prompt es la instrucción que orienta la respuesta, y una respuesta es una propuesta que se revisa, no una verdad automática.",
    }),
    // El error típico, cometido a propósito: la tabla que devolvió la IA
    // con «analiza esto». La suscripción mensual clasificada como activo
    // fijo es el error que distorsiona el resultado; el café es un
    // supuesto inventado sin preguntar; la papelería es plausible.
    productiveError: Object.freeze({
      intro: "La tabla que te devolvió la IA se ve terminada. Mira fila por fila y encuentra qué está mal. No es un truco: es exactamente el error que se comete cuando se pide «analiza esto» sin decir qué criterio usar.",
      question: "¿Qué fila convierte un gasto en algo que no es?",
      rows: Object.freeze([
        Object.freeze({ id: "papeleria", date: "03 nov 2026", concept: "Papelería para la oficina", amount: "$450.00", classification: "Gasto de oficina", kind: "plausible", note: "Plausible: la papelería sí es gasto de oficina." }),
        Object.freeze({ id: "cafe", date: "04 nov 2026", concept: "Café para una reunión con un cliente", amount: "$320.00", classification: "Gasto de representación", kind: "supuesto", note: "Supuesto inventado: nadie preguntó si el café fue personal o de representación. La IA rellenó el hueco en silencio." }),
        Object.freeze({ id: "suscripcion", date: "05 nov 2026", concept: "Suscripción mensual de software contable", amount: "$1,200.00", classification: "Activo fijo · software", kind: "error", note: "El error: una suscripción mensual es un gasto, no un activo fijo. Capitalizarla distorsiona el resultado." }),
      ]),
      correctRowId: "suscripcion",
      why: "Se comete porque la tabla se ve terminada: categorías, totales y conclusión. El cerebro confunde una respuesta con formato con una respuesta revisada. Y porque la petición no decía qué criterio usar, la IA rellenó los huecos en silencio: inventó una categoría para el café y convirtió un gasto mensual en un activo.",
      signal: "Si no puedes decir qué le pediste, con qué datos y cómo lo comprobarías, la tabla no está terminada aunque se vea terminada.",
    }),
    closing: Object.freeze([
      "Antes de irte, escríbelo en una línea, con tus palabras: ¿qué sabes hacer ahora que al empezar la clase no sabías? No me escribas la definición del libro. Escríbeme lo que harías distinto la próxima vez que una IA te conteste con total seguridad.",
      "Y te dejo una pregunta para la próxima clase, sin responder todavía: si un prompt es una instrucción… ¿qué partes tiene que tener para que la respuesta se pueda revisar por otra persona? Tráela pensada. La próxima clase existe para contestarla.",
    ]),
    footprintPrompt: "¿Qué sabes hacer ahora que al empezar la clase no sabías? Escríbelo en una línea, con tus palabras.",
    footprintExample: "Ahora sé explicar qué es un prompt y distinguir una petición ambigua de una instrucción clara.",
    openQuestion: "¿Qué partes tiene que tener un prompt para que la respuesta se pueda revisar por otra persona?",
  }),
});

/**
 * Guion reestructurado de un módulo, o null cuando la clase aún usa la
 * plantilla con su contenido actual (clases 02 y 03 hasta que se les
 * apliquen sus guiones).
 */
export function restructuredScriptFor(moduleId) {
  return PILOT_SCRIPTS[moduleId] ?? null;
}

// Títulos-problema aprobados del Acto I (GUIONES_ACTO_I.md, Bloque A).
// Solo título y subtítulo: las clases 02 y 03 siguen con la plantilla
// (sus guiones completos —Síntoma, Falta, error, cierre— se cablean
// aparte, como el de la piloto 01). La 01 no está aquí: su título vive
// en su guion completo de arriba.
const PROBLEM_TITLES = Object.freeze({
  "modulo-02": Object.freeze({
    problemTitle: "\"Haz un prompt mejor\" no es una instrucción",
    problemSubtitle: "Diseño de instrucciones contables: contexto, datos, tarea, formato, restricciones y verificación.",
  }),
  "modulo-03": Object.freeze({
    problemTitle: "La herramienta te pide la nómina. ¿Se la das?",
    problemSubtitle: "Herramientas, privacidad y uso seguro: qué datos nunca se comparten.",
  }),
});

/**
 * Título-problema aprobado de un módulo, o null cuando aún usa su
 * título técnico (clases 04–10) o cuando el título vive en su guion
 * completo (clase 01).
 */
export function problemTitleFor(moduleId) {
  return PROBLEM_TITLES[moduleId] ?? null;
}
