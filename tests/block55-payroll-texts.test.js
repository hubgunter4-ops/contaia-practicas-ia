// ContaIA · Bloque 55: textos coherentes con Nómina en revisión local.
// Cubre: ningún texto público o de catálogo dice que Nómina sigue en
// preparación; la ficha describe el cálculo real y sus límites; la vista
// guía los tres pasos, etiqueta el ejemplo como ficticio y no promete
// timbrado ni CFDI de nómina.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toolById } from "../src/tools/catalog.js";
import { renderToolFeatureSheet } from "../src/tools/panel.js";
import {
  payrollState, renderPayrollWorkspace, resetPayrollWorkspace, runPayrollCalculation,
} from "../src/payroll/workspace.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const panel = readFileSync(new URL("../src/tools/panel.js", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../src/tools/catalog.js", import.meta.url), "utf8");

test("Bloque 55: ningún texto dice que Nómina sigue en preparación", () => {
  for (const [name, source] of [["main.js", main], ["panel.js", panel], ["catalog.js", catalog]]) {
    assert.doesNotMatch(source, /Nómina sigue en preparación/, name);
    assert.doesNotMatch(source, /Nómina está en preparación/, name);
    assert.doesNotMatch(source, /aún no existe como módulo/, name);
  }
  assert.match(main, /Nómina ya calcula ISR e IMSS en revisión local/);
  assert.match(main, /Nómina ya calcula el neto mensual con ISR, subsidio e IMSS en revisión local/);
  assert.match(catalog, /Nómina \(revisión local desde el Bloque 55\)/);
});

test("Bloque 55: la ficha de Nómina describe el cálculo real y sus límites", () => {
  const payroll = toolById("payroll");
  assert.match(payroll.description, /Calcula el neto mensual/);
  assert.match(payroll.description, /subsidio para el empleo/);
  assert.match(payroll.detail, /Ya puedes: calcular el neto mensual/);
  assert.match(payroll.detail, /guardar el borrador en tu cuenta/);
  assert.match(payroll.verifies, /tarifa mensual 2026/);
  assert.match(payroll.verifies, /cuotas obreras IMSS/);
  assert.match(payroll.notDoes, /No timbra recibos/);
  assert.match(payroll.notDoes, /no genera CFDI de nómina/);
  assert.match(payroll.notDoes, /no presenta nada ante el SAT ni el IMSS/);
  assert.match(payroll.legalBasis, /LISR Art\. 96/);
  assert.match(payroll.legalBasis, /LSS Arts\./);
  assert.doesNotMatch(payroll.description, /en preparación/);
  assert.doesNotMatch(payroll.notDoes, /No calcula incidencias/);
});

test("Bloque 55: la ficha pública de Nómina es de revisión local y abre la calculadora", () => {
  const html = renderToolFeatureSheet(toolById("payroll"));
  assert.match(html, /Revisión local/);
  assert.match(html, /Abrir en Herramientas/);
  assert.equal(toolById("payroll").actionLabel, "Abrir calculadora");
  assert.match(html, /2 Listo · 8 revisión local/);
  assert.match(html, /Es el último paso del flujo: Nómina ya calcula ISR e IMSS en revisión local/);
  assert.doesNotMatch(html, /En preparación/);
  assert.doesNotMatch(html, /Registrar conexión pendiente/);
});

test("Bloque 55: la vista guía Datos → Percepciones → Resultado y etiqueta el ejemplo", () => {
  resetPayrollWorkspace();
  let html = renderPayrollWorkspace({ hasSession: false });
  assert.match(html, /PASO 7 · NÓMINA/);
  assert.match(html, /Datos/);
  assert.match(html, /Percepciones/);
  assert.match(html, /Resultado/);
  assert.match(html, /Solo cálculo: no timbra recibos ni genera CFDI de nómina/);
  assert.match(html, /Sin sesión: el borrador solo vive en esta pestaña/);
  assert.match(html, /No timbra recibos/);
  assert.doesNotMatch(html, /En preparación/);

  payrollState.form = {
    salarioDiario: "500", salarioMensual: "", dias: "30",
    horasExtras: "1200", primaVacacional: "0", otrasDeducciones: [],
  };
  payrollState.exampleLoaded = true;
  assert.equal(runPayrollCalculation(), true);
  html = renderPayrollWorkspace({ hasSession: true });
  assert.match(html, /Ejemplo: cifras ficticias para probar el cálculo, no son de un trabajador real/);
  assert.match(html, /Neto a pagar/);
  assert.match(html, /\$14,187\.60/);
  assert.match(html, /ISR a retener/);
  assert.match(html, /Cuota obrera IMSS/);
  assert.match(html, /El borrador se guarda en tu cuenta/);
  assert.doesNotMatch(html, /No se calculan ni timbran recibos/);
  resetPayrollWorkspace();
});

test("Bloque 55: la vista rechaza datos inválidos sin calcular", () => {
  resetPayrollWorkspace();
  payrollState.form.salarioDiario = "-100";
  assert.equal(runPayrollCalculation(), false);
  assert.equal(payrollState.result, null);
  assert.match(payrollState.error, /mayor que cero/);
  const html = renderPayrollWorkspace();
  assert.match(html, /mayor que cero/);
  resetPayrollWorkspace();
});
