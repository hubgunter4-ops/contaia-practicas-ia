import test from "node:test";
import assert from "node:assert/strict";
import { exercises } from "../src/exercises.js";
import { MAX_LENGTHS, noraToolContext, toTutorContext } from "../src/tutor/context.js";

test("los nueve ejercicios producen contexto didáctico válido", () => {
  for (const exercise of exercises) {
    const context = toTutorContext(exercise, "attempt");
    assert.equal(context.id, exercise.id);
    assert.equal(context.kind, exercise.kind);
    assert.ok(context.title);
    assert.ok(context.stage);
    assert.equal(context.modelExplanation, "");
    assert.equal(Object.hasOwn(context, "answer"), false);
    assert.equal(Object.hasOwn(context, "solution"), false);
  }
});

test("el contexto no expone claves ni texto de respuesta antes de revelar", () => {
  const exercise = exercises.find((item) => item.id === "clasificacion");
  const context = toTutorContext(exercise, "hint");
  assert.equal(context.hasModelExplanation, true);
  assert.equal(context.modelExplanation, "");
  assert.equal(Object.hasOwn(context, "answer"), false);
  assert.equal(Object.hasOwn(context, "choices"), false);
});

test("la explicación modelo solo aparece en la etapa de comparación", () => {
  const exercise = exercises.find((item) => item.id === "reporte");
  assert.equal(toTutorContext(exercise, "example").modelExplanation, "");
  assert.equal(toTutorContext(exercise, "compare").modelExplanation, exercise.solution);
});

test("los campos opcionales faltantes y textos largos tienen fallback seguro", () => {
  const context = toTutorContext({ id: "x", kind: "quiz", title: "  título ", hint: "x".repeat(900) }, "attempt");
  assert.equal(context.title, "título");
  assert.equal(context.hint.length, MAX_LENGTHS.hint);
  assert.equal(context.scenario, "");
  assert.deepEqual(context.rubricLabels, []);
});

test("Fase 4: el contexto de Nora cambia según la herramienta y sus datos", () => {
  const cfdiWithout = noraToolContext("cfdi");
  assert.equal(cfdiWithout.title, "Nora te acompaña en CFDI 4.0");
  assert.match(cfdiWithout.description, /Analiza un lote de CFDI/);
  const cfdiWith = noraToolContext("cfdi", { hasAnalysis: true });
  assert.match(cfdiWith.description, /Tienes un análisis listo/);
  assert.equal(Object.isFrozen(cfdiWith), true);

  const payrollWithout = noraToolContext("payroll");
  assert.equal(payrollWithout.title, "Nora te acompaña en Nómina");
  assert.match(payrollWithout.description, /Calcula un neto mensual/);
  const payrollWith = noraToolContext("payroll", { hasData: true });
  assert.match(payrollWith.description, /Tienes un cálculo de nómina/);

  const monitorWithout = noraToolContext("monitor");
  assert.match(monitorWithout.description, /Sin señales en esta sesión/);
  const monitorWith = noraToolContext("monitor", { hasData: true });
  assert.match(monitorWith.description, /Tienes señales en esta sesión/);

  // Sin herramienta conocida, el texto es genérico y no inventa datos.
  assert.deepEqual(noraToolContext("inexistente"), {
    title: "Nora te acompaña con contexto",
    description: "Pregunta sobre el uso de esta herramienta o pide orientación educativa. Abrir el asistente no comparte tus datos ni tus archivos.",
  });
  assert.deepEqual(noraToolContext(null), noraToolContext("inexistente"));
});

test("Fase 4: las nueve herramientas del catálogo tienen texto de Nora con y sin datos", () => {
  const toolIds = ["cfdi", "cfdi-ai", "reconciliation", "accounting", "ledger", "diot", "workpapers", "payroll", "monitor"];
  for (const toolId of toolIds) {
    const without = noraToolContext(toolId);
    const withData = noraToolContext(toolId, { hasAnalysis: true, hasData: true });
    assert.ok(without.title.startsWith("Nora te acompaña en "), toolId);
    assert.ok(without.description.length > 20, toolId);
    assert.ok(withData.description.length > 20, toolId);
    assert.notEqual(without.description, withData.description, toolId);
  }
});
