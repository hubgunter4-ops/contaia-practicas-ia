import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { buildClassroomScene, renderClassroom } from "../src/classroom.js";
import {
  askFirstCoverage, buildClaimFeedback, buildTypicalErrorFeedback,
  detectClaimedResult, isFearedTopicMessage, isPracticeHelpRequest,
  isReturningAfterDays, isTransferAsIncomeMessage, isUnlinkedPaymentMessage,
  noraLimitFor, questionBeforeShowForStep, resistancePhraseFor,
  RETURNING_AFTER_MS, formatThreeLayerFeedback,
} from "../src/tutor/nora-coaching.js";
import { createLocalTutor } from "../src/tutor/local-tutor.js";
import { handleTutorStream } from "../src/tutor/server.js";

// ---------------------------------------------------------------------------
// Módulo puro: pregunta antes de mostrar
// ---------------------------------------------------------------------------

test("pregunta-antes-de-mostrar: los 3 pasos de la piloto tienen pregunta guionizada", () => {
  const steps = courseModules[0].guide.steps;
  assert.equal(steps.length, 3);
  for (const step of steps) {
    const { question, specific } = questionBeforeShowForStep(step, "modulo-01");
    assert.equal(specific, true, `sin pregunta específica para: ${step}`);
    assert.match(question, /dime tú|Inténtalo tú primero|Hazlo tú/);
  }
  const coverage = askFirstCoverage(steps, "modulo-01");
  assert.deepEqual(coverage, { total: 3, covered: 3, ratio: 1 });
  assert.ok(coverage.ratio >= 0.5, "al menos la mitad de los pasos pregunta antes de mostrar");
});

test("pregunta-antes-de-mostrar: otros módulos usan la forma genérica, que también pregunta primero", () => {
  const { question, specific } = questionBeforeShowForStep("Revisa campos, formatos, duplicados y valores faltantes.", "modulo-04");
  assert.equal(specific, false);
  assert.match(question, /Inténtalo tú primero/);
  assert.match(question, /Revisa campos/);
});

// ---------------------------------------------------------------------------
// Módulo puro: resistencia y regreso
// ---------------------------------------------------------------------------

test("resistencia: frases guionizadas para los tres momentos de abandono", () => {
  assert.match(resistancePhraseFor("feared-topic"), /es normal: es el que más miedo da/);
  assert.match(resistancePhraseFor("two-errors"), /este es el punto donde casi todos se atoran/i);
  assert.match(resistancePhraseFor("returning"), /no es empezar de cero/);
  assert.equal(resistancePhraseFor("inexistente"), null);
  assert.equal(RETURNING_AFTER_MS, 24 * 60 * 60 * 1000);
});

test("resistencia: volver tras días se detecta por la antigüedad de la huella", () => {
  const now = Date.now();
  assert.equal(isReturningAfterDays(new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString(), now), true);
  assert.equal(isReturningAfterDays(new Date(now - 60 * 60 * 1000).toISOString(), now), false);
  assert.equal(isReturningAfterDays("", now), false);
  assert.equal(isReturningAfterDays(undefined, now), false);
});

test("resistencia: el miedo se detecta como resistencia, no como duda", () => {
  assert.equal(isFearedTopicMessage("no soy de números, esto no es para mí"), true);
  assert.equal(isFearedTopicMessage("me da miedo este tema"), true);
  assert.equal(isFearedTopicMessage("no entiendo nada"), true);
  assert.equal(isFearedTopicMessage("¿qué es el IVA?"), false);
  assert.equal(isFearedTopicMessage("resico 30000"), false);
  assert.equal(isFearedTopicMessage("no puedo deducir este gasto"), false);
});

// ---------------------------------------------------------------------------
// Módulo puro: feedback en 3 capas y errores típicos
// ---------------------------------------------------------------------------

test("feedback en 3 capas: siempre dato, por qué y señal, nunca «Incorrecto»", () => {
  const text = formatThreeLayerFeedback({ dato: "A", porQue: "B", senal: "C" });
  assert.match(text, /^El dato: A\nEl por qué: B\nLa señal: C$/);
  assert.equal(text.includes("Incorrecto"), false);
});

test("error típico RESICO: aceptar una tabla sin revisar ($750 en vez de $330)", () => {
  const text = buildTypicalErrorFeedback("resico-wrong-amount", { monto: 30000, claimedIsr: 750 });
  assert.match(text, /El dato: Con \$30,000\.00 de ingresos, el ISR en RESICO es de \$330\.00, no de \$750\.00\./);
  assert.match(text, /El por qué:.*1\.10%.*113-E/);
  assert.match(text, /La señal:.*2\.50%/);
  assert.equal(text.includes("Incorrecto"), false);
});

test("error típico IVA: un traspaso clasificado como ingreso no traslada IVA", () => {
  const text = buildTypicalErrorFeedback("iva-transfer-as-income", { amount: 2000, claimedIva: 320 });
  assert.match(text, /El dato: El traspaso de \$2,000\.00 entre cuentas propias no es un ingreso y no traslada IVA: el IVA trasladado de ese movimiento es \$0\.00, no \$320\.00\./);
  assert.match(text, /El por qué:.*no es una enajenación/);
  assert.match(text, /La señal:.*¿hubo una venta\?/);
});

test("error típico CFDI: pagado en el banco sin REP relacionado", () => {
  const text = buildTypicalErrorFeedback("cfdi-payment-unlinked", { folio: "A-7", total: 1160 });
  assert.match(text, /El dato: La factura A-7 por \$1,160\.00 sigue sin pago relacionado/);
  assert.match(text, /El por qué:.*complemento de pago \(REP\)/);
  assert.match(text, /La señal:.*REP con el UUID/);
});

test("resultado afirmado: se detecta y se compara con el calculado", () => {
  assert.deepEqual(detectClaimedResult("resico 30000 es 750"), { kind: "resico", amount: 30000, claimed: 750 });
  assert.deepEqual(detectClaimedResult("desglosar iva de 11600 me da 185.60"), { kind: "iva", modo: "desglosar", tasa: 0.16, amount: 11600, claimed: 185.6 });
  assert.deepEqual(detectClaimedResult("iva de 10000 es 1850"), { kind: "iva", modo: "agregar", tasa: 0.16, amount: 10000, claimed: 1850 });
  assert.deepEqual(detectClaimedResult("isr sueldo 10000 es 900"), { kind: "isr-sueldos", amount: 10000, claimed: 900 });
  assert.equal(detectClaimedResult("resico 30000"), null);
  assert.equal(detectClaimedResult("¿qué es el iva?"), null);

  const wrong = buildClaimFeedback(detectClaimedResult("resico 30000 es 750"));
  assert.equal(wrong.correct, false);
  assert.match(wrong.text, /\$330\.00/);
  const right = buildClaimFeedback(detectClaimedResult("resico 30000 es 330"));
  assert.equal(right.correct, true);
  assert.match(right.text, /^Exacto:/);
  const ivaWrong = buildClaimFeedback(detectClaimedResult("desglosar iva de 11600 me da 185.60"));
  assert.equal(ivaWrong.correct, false);
  assert.match(ivaWrong.text, /el IVA es de \$1,600\.00, no de \$185\.60/);
});

test("errores típicos en texto libre: traspaso y pago sin relacionar", () => {
  assert.equal(isTransferAsIncomeMessage("el traspaso de 2000 es un ingreso y el iva es 320"), true);
  assert.equal(isTransferAsIncomeMessage("iva de 10000"), false);
  assert.equal(isUnlinkedPaymentMessage("el cfdi ya está pagado, lo vi en el banco"), true);
  assert.equal(isUnlinkedPaymentMessage("el cfdi ya está pagado con su complemento REP"), false);
  assert.equal(isUnlinkedPaymentMessage("¿qué es el cfdi?"), false);
});

// ---------------------------------------------------------------------------
// Módulo puro: límites de Nora
// ---------------------------------------------------------------------------

test("límites de Nora: terapia, caso real y datos reales se derivan o se frenan", () => {
  assert.equal(noraLimitFor("me siento muy triste, no puedo más").id, "therapy");
  assert.match(noraLimitFor("me siento muy triste, no puedo más").text, /no hago terapia/);
  assert.equal(noraLimitFor("haz mi declaración").id, "professional-case");
  assert.match(noraLimitFor("haz mi declaración").text, /contador en ejercicio/);
  assert.equal(noraLimitFor("mi RFC es ABCD123456XYZ").id, "real-data");
  assert.match(noraLimitFor("subo la nómina con CURP y cuentas").text, /No compartas datos reales/);
  // Sin falsos positivos en preguntas normales del curso.
  assert.equal(noraLimitFor("resico 30000"), null);
  assert.equal(noraLimitFor("¿qué es el iva?"), null);
  assert.equal(noraLimitFor("cómo calculo el iva de 10000"), null);
  assert.equal(noraLimitFor("¿cuánto ISR pago en RESICO?"), null);
});

test("petición de ayuda en la práctica: solo cuando pide ayuda con el paso", () => {
  assert.equal(isPracticeHelpRequest("¿cómo lo hago?"), true);
  assert.equal(isPracticeHelpRequest("ayuda con este paso"), true);
  assert.equal(isPracticeHelpRequest("no sé por dónde empezar"), true);
  assert.equal(isPracticeHelpRequest("¿qué es el IVA?"), false);
  assert.equal(isPracticeHelpRequest("resico 30000"), false);
});

// ---------------------------------------------------------------------------
// Tutor local: límites, resistencia, pregunta-antes-de-mostrar y 3 capas
// ---------------------------------------------------------------------------

test("tutor local: los límites responden antes que cualquier intención", () => {
  const tutor = createLocalTutor();
  const therapy = tutor.answer("me siento muy triste y no puedo más");
  assert.equal(therapy.intent, "limite");
  assert.equal(therapy.limit, "therapy");
  assert.match(therapy.text, /no hago terapia/);
  const professional = tutor.answer("haz mi declaración de este mes");
  assert.equal(professional.intent, "limite");
  assert.equal(professional.limit, "professional-case");
  const realData = tutor.answer("mi RFC es ABCD123456XYZ");
  assert.equal(realData.intent, "limite");
  assert.equal(realData.limit, "real-data");
});

test("tutor local: el miedo recibe la frase de resistencia, no una definición", () => {
  const tutor = createLocalTutor();
  const reply = tutor.answer("no soy de números, esto no es para mí");
  assert.equal(reply.intent, "resistencia");
  assert.match(reply.text, /es normal: es el que más miedo da/);
});

test("tutor local: en la práctica, pedir ayuda devuelve pregunta-antes-de-mostrar", () => {
  const tutor = createLocalTutor();
  const step = courseModules[0].guide.steps[0];
  const reply = tutor.answer("¿cómo lo hago?", {
    context: { section: "course", moduleId: "modulo-01", coursePhase: "practice", courseInstruction: step },
  });
  assert.equal(reply.intent, "pregunta_antes");
  assert.equal(reply.askFirst, true);
  assert.match(reply.text, /dime tú: ¿qué crees que hace distinta a una respuesta de IA/);
  // Una pregunta temática en la misma práctica sigue recibiendo su respuesta.
  const topic = tutor.answer("¿qué es el IVA?", {
    context: { section: "course", moduleId: "modulo-01", coursePhase: "practice", courseInstruction: step },
  });
  assert.equal(topic.intent, "tema");
});

test("tutor local: un resultado afirmado y mal calculado se corrige en 3 capas", () => {
  const tutor = createLocalTutor();
  const reply = tutor.answer("resico 30000 es 750");
  assert.equal(reply.intent, "correccion");
  assert.match(reply.text, /El dato:.*\$330\.00, no de \$750\.00/);
  assert.match(reply.text, /El por qué:/);
  assert.match(reply.text, /La señal:/);
  assert.equal(reply.text.includes("Incorrecto. La respuesta es"), false);
});

test("tutor local: un resultado afirmado y correcto se celebra con el dato", () => {
  const tutor = createLocalTutor();
  const reply = tutor.answer("resico 30000 es 330");
  assert.equal(reply.intent, "acierto");
  assert.match(reply.text, /^Exacto: \$330\.00 de ISR/);
});

test("tutor local: al segundo error seguido, la corrección abre con la frase de resistencia", () => {
  const tutor = createLocalTutor();
  const first = tutor.answer("resico 30000 es 750");
  assert.equal(first.text.includes("casi todos se atoran"), false);
  const second = tutor.answer("resico 30000 es 900");
  assert.match(second.text, /Este es el punto donde casi todos se atoran/);
  assert.match(second.text, /El dato:.*\$330\.00, no de \$900\.00/);
  // Un acierto corta la racha: el siguiente error vuelve sin la frase.
  tutor.answer("resico 30000 es 330");
  const third = tutor.answer("resico 30000 es 750");
  assert.equal(third.text.includes("casi todos se atoran"), false);
});

test("tutor local: traspaso como ingreso y CFDI sin REP se desarman en 3 capas", () => {
  const tutor = createLocalTutor();
  const transfer = tutor.answer("el traspaso de 2000 es un ingreso y el iva es 320");
  assert.equal(transfer.intent, "correccion");
  assert.match(transfer.text, /el IVA trasladado de ese movimiento es \$0\.00, no \$320\.00/);
  const cfdi = tutor.answer("el cfdi ya está pagado, lo vi en el banco");
  assert.equal(cfdi.intent, "correccion");
  assert.match(cfdi.text, /La factura A-7 por \$1,160\.00 sigue sin pago relacionado/);
  const desglose = tutor.answer("desglosar iva de 11600 me da 185.60");
  assert.equal(desglose.intent, "correccion");
  assert.match(desglose.text, /el IVA es de \$1,600\.00, no de \$185\.60/);
});

// ---------------------------------------------------------------------------
// Aula: pregunta-antes-de-mostrar y frase de regreso
// ---------------------------------------------------------------------------

const fakeState = ({ moduleId = "modulo-01", phaseIndex = 0, highest = 0, footprints = {} } = {}) => ({
  activeModuleId: moduleId,
  coursePhaseIndex: phaseIndex,
  highestUnlockedPhase: highest,
  practiceStepIndex: 0,
  completedModules: new Set(),
  classroomFootprints: footprints,
  classroomConceptChoice: null,
  classroomErrorChoice: null,
  tutor: { avatarState: "idle", voiceEnabled: false },
  storageWarning: "",
});

const render = (options) => renderClassroom({
  modules: courseModules,
  exercises,
  state: fakeState(options),
  onboarding: "",
  glossary: "",
  assetPath: (file) => `/assets/nora/${file}`,
  avatarLabel: "Nora está lista.",
  voiceSupported: false,
  anam: { status: "idle", error: "" },
});

test("aula: la práctica muestra la pregunta antes que la instrucción", () => {
  const scene = buildClassroomScene(courseModules[0], 2, 0);
  assert.match(scene.askFirst.question, /dime tú: ¿qué crees que hace distinta a una respuesta de IA/);
  assert.equal(scene.askFirst.specific, true);
  const html = render({ phaseIndex: 2 });
  assert.ok(html.includes('data-testid="classroom-ask-first"'), "falta el bloque de pregunta-antes-de-mostrar");
  assert.ok(html.indexOf("classroom-ask-first") < html.indexOf("classroom-current-instruction"), "la pregunta debe ir antes que la instrucción");
  // Los demás pasos también preguntan primero (forma genérica o específica).
  const step2 = buildClassroomScene(courseModules[0], 2, 1);
  assert.match(step2.askFirst.question, /Inténtalo tú primero/);
  const other = buildClassroomScene(courseModules[3], 2, 0);
  assert.equal(other.askFirst.specific, false);
  assert.match(other.askFirst.question, /Inténtalo tú primero/);
});

test("aula: al volver tras días, la retoma nombra la resistencia; si fue ayer, no", () => {
  const oldFootprint = {
    footprint: "Ahora sé explicar qué es un prompt.",
    openQuestion: "¿Qué partes tiene que tener un prompt?",
    savedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const htmlOld = render({ moduleId: "modulo-02", footprints: { "modulo-01": oldFootprint } });
  assert.match(htmlOld, /Volver después de días no es empezar de cero/);
  const recentFootprint = { ...oldFootprint, savedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() };
  const htmlRecent = render({ moduleId: "modulo-02", footprints: { "modulo-01": recentFootprint } });
  assert.equal(htmlRecent.includes("Volver después de días no es empezar de cero"), false);
  assert.match(htmlRecent, /Ahora sé explicar qué es un prompt/);
});

// ---------------------------------------------------------------------------
// Gateway: las reglas del Bloque C llegan por instrucciones de sistema
// ---------------------------------------------------------------------------

class MockResponse extends EventEmitter {
  constructor() {
    super();
    this.headers = {};
    this.statusCode = 0;
    this.chunks = [];
    this.headersSent = false;
    this.writableEnded = false;
    this.destroyed = false;
  }
  setHeader(name, value) { this.headers[name.toLowerCase()] = value; }
  writeHead(status, headers = {}) {
    this.statusCode = status;
    Object.entries(headers).forEach(([name, value]) => this.setHeader(name, value));
    this.headersSent = true;
  }
  flushHeaders() { this.headersSent = true; }
  write(chunk) { this.chunks.push(String(chunk)); return true; }
  end(chunk = "") { if (chunk) this.chunks.push(String(chunk)); this.writableEnded = true; }
  get body() { return this.chunks.join(""); }
}

const gatewayEnv = { AI_GATEWAY_API_KEY: "gateway-test-key" };

test("gateway: el prompt del sistema del aula lleva pregunta-antes-de-mostrar, 3 capas, resistencia y límites", async () => {
  let capturedInstructions = "";
  // El AI SDK es síncrono: el mock devuelve el resultado, no una promesa.
  const streamTextImpl = ({ instructions }) => {
    capturedInstructions = instructions;
    return {
      textStream: (async function* () { yield "Hola, soy Nora."; })(),
      text: Promise.resolve("Hola, soy Nora."),
    };
  };
  const step = courseModules[0].guide.steps[0];
  const response = new MockResponse();
  await handleTutorStream({
    method: "POST",
    body: {
      message: "¿Cómo ejecuto este paso?",
      provider: "gateway",
      context: { section: "course", moduleId: "modulo-01", coursePhase: "practice", courseInstruction: step },
    },
    headers: {},
    socket: { remoteAddress: "127.0.9.1" },
  }, response, { env: gatewayEnv, streamTextImpl });
  assert.equal(response.statusCode, 200);
  assert.match(capturedInstructions, /pregunta antes de mostrar/i);
  assert.match(capturedInstructions, /tres capas/);
  assert.match(capturedInstructions, /el dato.*el por qué.*la señal/is);
  assert.match(capturedInstructions, /Este es el punto donde casi todos se atoran/);
  assert.match(capturedInstructions, /No haces terapia/);
  assert.match(capturedInstructions, /derívalo a un contador en ejercicio/);
  assert.match(capturedInstructions, /nunca respondas solo «Incorrecto\. La respuesta es…»/);
  assert.match(response.body, /"text":"Hola, soy Nora\."/);
  assert.match(response.body, /event: done/);
});

test("gateway: la conversación abierta también lleva el límite de no terapia", async () => {
  let capturedInstructions = "";
  const streamTextImpl = ({ instructions }) => {
    capturedInstructions = instructions;
    return {
      textStream: (async function* () { yield "Hola."; })(),
      text: Promise.resolve("Hola."),
    };
  };
  const response = new MockResponse();
  await handleTutorStream({
    method: "POST",
    body: { message: "Tengo una duda contable", provider: "gateway", context: { section: "advisor" } },
    headers: {},
    socket: { remoteAddress: "127.0.9.2" },
  }, response, { env: gatewayEnv, streamTextImpl });
  assert.equal(response.statusCode, 200);
  assert.match(capturedInstructions, /No haces terapia/);
  assert.match(capturedInstructions, /derívalo a un contador en ejercicio/);
});
