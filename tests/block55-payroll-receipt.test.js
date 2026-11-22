// ContaIA · Bloque 55, Fase 5c: recibo imprimible y CSV de Nómina.
//
// Cubre: el recibo HTML repite las 4 tablas del resultado con el
// encabezado "cálculo local, no CFDI", los avisos y los estilos de
// impresión inline; las exenciones y el prorrateo salen como renglones
// separados; el CSV trae un renglón por concepto con el importe en
// decimal; y el recibo tolera resultados guardados antes de la Fase 5c.
import test from "node:test";
import assert from "node:assert/strict";
import { calculatePayroll } from "../src/payroll/engine.js";
import { buildPayrollCsv, buildPayrollReceipt } from "../src/payroll/receipt.js";

function exampleResult() {
  const outcome = calculatePayroll({ salarioDiarioCents: 50000, diasTrabajados: 30, horasExtrasCents: 120000 });
  assert.equal(outcome.ok, true);
  return outcome.result;
}

/** Parser mínimo de CSV (campos entrecomillados con comas dentro). */
function parseCsvLine(line) {
  const fields = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const character = line[i];
    if (quoted) {
      if (character === '"') {
        if (line[i + 1] === '"') { current += '"'; i += 1; }
        else quoted = false;
      } else current += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") { fields.push(current); current = ""; }
    else current += character;
  }
  fields.push(current);
  return fields;
}

function csvByConcept(csv) {
  const lines = csv.split("\n").filter((line) => line && !line.startsWith("#"));
  return new Map(lines.slice(1).map((line) => parseCsvLine(line)));
}

test("Bloque 55 (Fase 5c): el recibo repite las 4 tablas y avisa que no es CFDI", () => {
  const html = buildPayrollReceipt(exampleResult());
  assert.match(html, /Recibo de nómina — cálculo local, no CFDI/);
  assert.match(html, /no timbra ni genera CFDI de nómina/);
  assert.match(html, /Periodo: 30 días trabajados/);
  assert.match(html, /Percepciones del periodo/);
  assert.match(html, /ISR · tarifa mensual 2026/);
  assert.match(html, /IMSS · cuota obrera/);
  assert.match(html, /Deducciones y neto/);
  assert.match(html, /Neto a pagar/);
  assert.match(html, /\$14,187\.60/);
  assert.match(html, /Avisos/);
  assert.match(html, /Generado localmente en ContaIA/);
  assert.doesNotMatch(html, /MODO DEMOSTRACIÓN|datos ficticios/);
});

test("Bloque 55 (Fase 5c): el recibo lleva los estilos de impresión inline", () => {
  const html = buildPayrollReceipt(exampleResult());
  assert.match(html, /<style>/);
  assert.match(html, /@media print/);
  assert.match(html, /\.payroll-receipt/);
  assert.match(html, /visibility: hidden/);
  assert.match(html, /visibility: visible/);
});

test("Bloque 55 (Fase 5c): el recibo muestra exenciones y prorrateo como renglones", () => {
  const outcome = calculatePayroll({
    salarioDiarioCents: 80000, diasTrabajados: 15,
    horasExtrasCents: 100000, horasExtrasExentasCents: 50000,
    primaVacacionalCents: 60000, primaVacacionalExentaCents: 60000,
  });
  assert.equal(outcome.ok, true);
  const html = buildPayrollReceipt(outcome.result);
  assert.match(html, /Menos: prima vacacional exenta/);
  assert.match(html, /Menos: horas extras exentas/);
  assert.match(html, /LISR Art\. 93 fracc\. XIV/);
  assert.match(html, /LISR Art\. 93 fracc\. I/);
  assert.match(html, /ISR determinado mensual \(sin prorratear\)/);
  assert.match(html, /ISR determinado prorrateado \(15\/30\.4, aproximación\)/);
  assert.match(html, /Periodo: 15 días trabajados/);
  // Sin exenciones ni prorrateo, esos renglones no aparecen.
  const plain = buildPayrollReceipt(exampleResult());
  assert.doesNotMatch(plain, /Menos: prima vacacional exenta/);
  assert.doesNotMatch(plain, /Menos: horas extras exentas/);
  assert.doesNotMatch(plain, /sin prorratear/);
  assert.doesNotMatch(plain, /prorrateado/);
});

test("Bloque 55 (Fase 5c): el CSV trae un renglón por concepto con importe decimal", () => {
  const csv = buildPayrollCsv(exampleResult(), { generatedAt: "2026-11-18T00:00:00.000Z" });
  assert.match(csv, /# ContaIA — Recibo de nómina \(cálculo local, no CFDI\)/);
  assert.match(csv, /# Periodo: 30 días trabajados/);
  assert.match(csv, /^concepto,importe_mxn$/m);
  const byConcept = csvByConcept(csv);
  assert.equal(byConcept.get("Sueldo base"), "15000.00");
  assert.equal(byConcept.get("Horas extras"), "1200.00");
  assert.equal(byConcept.get("Total de percepciones"), "16200.00");
  assert.equal(byConcept.get("Base gravable"), "16200.00");
  assert.equal(byConcept.get("ISR determinado"), "1617.86");
  assert.equal(byConcept.get("Subsidio para el empleo"), "0.00");
  assert.equal(byConcept.get("ISR a retener"), "1617.86");
  assert.equal(byConcept.get("Total cuota obrera IMSS"), "394.54");
  assert.equal(byConcept.get("Total deducciones"), "2012.40");
  assert.equal(byConcept.get("Neto a pagar"), "14187.60");
  // Los 5 ramos IMSS salen como renglones propios.
  assert.equal(byConcept.get("Enfermedades y maternidad · prestaciones en dinero"), "39.35");
  assert.equal(byConcept.get("Cesantía en edad avanzada y vejez"), "177.07");
});

test("Bloque 55 (Fase 5c): el CSV separa exenciones y prorrateo", () => {
  const outcome = calculatePayroll({
    salarioDiarioCents: 80000, diasTrabajados: 15,
    horasExtrasCents: 100000, horasExtrasExentasCents: 50000,
    primaVacacionalCents: 60000, primaVacacionalExentaCents: 60000,
  });
  assert.equal(outcome.ok, true);
  const csv = buildPayrollCsv(outcome.result);
  const byConcept = csvByConcept(csv);
  // Sueldo 800 × 15 = 12,000.00 + 1,000.00 + 600.00 = 13,600.00;
  // exenciones 500.00 + 600.00 = 1,100.00 → base 12,500.00.
  // ISR mensual renglón 3: (12,500.00 − 7,168.52) × 10.88 % =
  // 5,331.48 × 0.1088 = 580.07; + 420.95 = 1,001.02. Prorrateado
  // 1,001.02 × 15 / 30.4 = 493.92. Base mayor al tope del subsidio
  // (11,492.66) → subsidio 0, retenido 493.92. IMSS 328.31 (igual
  // que el caso 800 × 15 sin exenciones). Neto 13,600.00 − 493.92
  // − 328.31 = 12,777.77.
  assert.equal(byConcept.get("Total de percepciones"), "13600.00");
  assert.equal(byConcept.get("Prima vacacional exenta"), "-600.00");
  assert.equal(byConcept.get("Horas extras exentas"), "-500.00");
  assert.equal(byConcept.get("Base gravable"), "12500.00");
  assert.equal(byConcept.get("ISR determinado mensual (sin prorratear)"), "1001.02");
  assert.equal(byConcept.get("ISR determinado prorrateado (15/30.4, aproximación)"), "493.92");
  assert.equal(byConcept.get("Subsidio para el empleo"), "0.00");
  assert.equal(byConcept.get("ISR a retener"), "493.92");
  assert.equal(byConcept.get("Neto a pagar"), "12777.77");
  assert.equal(byConcept.has("ISR determinado"), false);
  // El concepto prorrateado lleva coma y sale entrecomillado en el CSV.
  assert.match(csv, /^"ISR determinado prorrateado \(15\/30\.4, aproximación\)",493\.92$/m);
});

test("Bloque 55 (Fase 5c): el recibo y el CSV toleran resultados previos a la Fase 5c", () => {
  const legacy = exampleResult();
  delete legacy.exenciones;
  delete legacy.isr.determinadoMensualCents;
  delete legacy.isr.prorrateoAplicado;
  const html = buildPayrollReceipt(legacy);
  assert.match(html, /ISR determinado/);
  assert.doesNotMatch(html, /Menos: prima vacacional exenta/);
  const csv = buildPayrollCsv(legacy);
  assert.match(csv, /^ISR determinado,1617\.86$/m);
  assert.match(csv, /^Base gravable,16200\.00$/m);
});
