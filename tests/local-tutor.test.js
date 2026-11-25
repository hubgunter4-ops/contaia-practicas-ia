import test from "node:test";
import assert from "node:assert/strict";
import {
  LOCAL_TOPICS, LOCAL_PROVIDER, calcularIva, calcularIsrSueldos, calcularResico,
  createLocalTutor, detectIntent,
} from "../src/tutor/local-tutor.js";
import { requestTutorReply, withLocalProvider } from "../src/tutor/api.js";

test("el modo local existe como proveedor seleccionable", () => {
  assert.equal(LOCAL_PROVIDER.id, "local");
  assert.match(LOCAL_PROVIDER.label, /sin modelo/i);
  const config = withLocalProvider({ providers: [{ id: "openai", label: "OpenAI" }], defaultProvider: "openai" });
  assert.deepEqual(config.providers.map(({ id }) => id), ["openai", "local"]);
  assert.equal(config.defaultProvider, "openai");
  const soloLocal = withLocalProvider({ providers: [], defaultProvider: "" });
  assert.deepEqual(soloLocal.providers.map(({ id }) => id), ["local"]);
  assert.equal(soloLocal.defaultProvider, "local");
});

test("la base de conocimiento cubre al menos 16 temas de México", () => {
  assert.ok(LOCAL_TOPICS.length >= 16, `temas: ${LOCAL_TOPICS.length}`);
  for (const id of ["resico", "iva", "cfdi", "declaracion_anual", "deducciones", "aguinaldo", "ptu", "efirma", "isr_sueldos", "retenciones", "nomina", "diot", "conciliacion", "balanza", "polizas", "opinion_cumplimiento"]) {
    assert.ok(LOCAL_TOPICS.some((topic) => topic.id === id), `falta el tema ${id}`);
    const topic = LOCAL_TOPICS.find((t) => t.id === id);
    assert.ok(topic.keywords.length > 0 && topic.answer.length > 40, `tema ${id} incompleto`);
  }
});

test("RESICO: resico 30000 da $330.00 al 1.10%", () => {
  const result = calcularResico(30000);
  assert.equal(result.rate, 0.011);
  assert.equal(result.isr, 330);
  assert.equal(result.proyeccionAnual, 360000);
  assert.equal(result.superaTopeAnual, false);
});

test("RESICO: tramos de la tabla Art. 113-E", () => {
  assert.equal(calcularResico(25000).rate, 0.01);
  assert.equal(calcularResico(25000).isr, 250);
  assert.equal(calcularResico(50000).rate, 0.011);
  assert.equal(calcularResico(83333.33).rate, 0.015);
  assert.equal(calcularResico(208333.33).rate, 0.02);
  assert.equal(calcularResico(291666.67).rate, 0.025);
  assert.equal(calcularResico(291666.67).isr, 7291.67);
  assert.throws(() => calcularResico(291666.68), /supera el tramo/);
  assert.throws(() => calcularResico(0), /mayor que cero/);
});

test("IVA: agregar y desglosar al 16%, 8% y 0%", () => {
  assert.deepEqual(calcularIva(10000, 0.16, "agregar"), { modo: "agregar", base: 10000, iva: 1600, total: 11600, tasa: 0.16 });
  assert.deepEqual(calcularIva(11600, 0.16, "desglosar"), { modo: "desglosar", total: 11600, base: 10000, iva: 1600, tasa: 0.16 });
  assert.equal(calcularIva(10000, 0.08, "agregar").iva, 800);
  assert.equal(calcularIva(10000, 0, "agregar").iva, 0);
  assert.throws(() => calcularIva(10000, 0.10, "agregar"), /tasa de IVA/);
});

test("ISR sueldos Art. 96: $10,000 da $770.90 y neto $9,229.10", () => {
  const result = calcularIsrSueldos(10000);
  assert.equal(result.isr, 770.9);
  assert.equal(result.neto, 9229.1);
  assert.equal(calcularIsrSueldos(500).isr, 9.6);
  assert.equal(calcularIsrSueldos(20000).isr, 2604);
});

test("detección de intención por palabras clave", () => {
  assert.equal(detectIntent("¿qué es el RESICO?").intent, "tema");
  assert.equal(detectIntent("¿qué es el RESICO?").topicId, "resico");
  assert.equal(detectIntent("resico 30000").intent, "calcular_resico");
  assert.equal(detectIntent("resico 30000").amount, 30000);
  assert.equal(detectIntent("cuánto iva de 10000").intent, "calcular_iva");
  assert.equal(detectIntent("desglosar iva de 11600").modo, "desglosar");
  assert.equal(detectIntent("isr sueldo 20000").intent, "calcular_isr_sueldos");
  assert.equal(detectIntent("qué es el CFDI").topicId, "cfdi");
  assert.equal(detectIntent("hola").intent, "saludo");
  assert.equal(detectIntent("blablabla sin sentido").intent, "desconocido");
});

test("flujo guiado: pide el monto y luego calcula con el número", () => {
  const tutor = createLocalTutor();
  const pregunta = tutor.answer("¿cuánto ISR pago en RESICO?");
  assert.equal(pregunta.needsAmount, true);
  assert.match(pregunta.text, /cuánto fueron tus ingresos/i);
  const respuesta = tutor.answer("30000");
  assert.match(respuesta.text, /\$330\.00/);
  assert.match(respuesta.text, /1\.10%/);
});

test("el tutor local responde resico 30000 con desglose, sin red", async () => {
  const reply = await requestTutorReply({ message: "resico 30000", provider: "local" });
  assert.match(reply, /\$330\.00/);
  assert.match(reply, /1\.10%/);
  assert.match(reply, /113-E/);
});

test("el tutor local no inventa cuando no entiende", () => {
  const tutor = createLocalTutor();
  const reply = tutor.answer("¿cuál es el clima en Marte?");
  assert.equal(reply.intent, "desconocido");
  assert.match(reply.text, /No encontré una respuesta/);
  assert.ok(reply.suggestions.length >= 4);
});
