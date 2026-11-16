// ContaIA · Bloque 55: motor de cálculo de Nómina v1.
//
// Todas las cifras esperadas se calcularon a mano desde las tablas
// publicadas (Anexo 8 RMF 2026, DOF 28-12-2025; decreto de subsidio
// DOF 31-12-2025; LSS) y la aritmética queda en los comentarios de cada
// caso. Importes en centavos; tasas en cienmilésimas (0.375 % = 375).
import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePayroll, computeEmploymentSubsidy, computeImssWorker,
  computeIsrDetermined, computeSbcDaily, findIsrBracket, roundHalfUpDiv,
} from "../src/payroll/engine.js";
import { ISR_MONTHLY_TARIFF } from "../src/payroll/tables.js";

test("Bloque 55: redondeo mitad hacia arriba sobre enteros", () => {
  assert.equal(roundHalfUpDiv(5, 2), 3);
  assert.equal(roundHalfUpDiv(4, 2), 2);
  assert.equal(roundHalfUpDiv(1, 2), 1);
  assert.equal(roundHalfUpDiv(0, 7), 0);
  assert.throws(() => roundHalfUpDiv(-1, 2), RangeError);
});

test("Bloque 55: la tarifa mensual 2026 tiene 11 renglones y es continua", () => {
  assert.equal(ISR_MONTHLY_TARIFF.length, 11);
  // Continuidad: el impuesto al tope de un renglón es la cuota fija del
  // siguiente (salvo el redondeo de un centavo que el Anexo 8 ya trae
  // publicado en la cuota fija).
  for (let i = 0; i < ISR_MONTHLY_TARIFF.length - 1; i += 1) {
    const upper = ISR_MONTHLY_TARIFF[i].upperCents;
    const next = ISR_MONTHLY_TARIFF[i + 1];
    const taxAtUpper = computeIsrDetermined(upper).determinedCents;
    assert.ok(Math.abs(taxAtUpper - next.fixedFeeCents) <= 1, `renglón ${i + 1} → ${i + 2}: ${taxAtUpper} vs ${next.fixedFeeCents}`);
  }
});

test("Bloque 55: ejemplo publicado del Anexo 8 — $18,000.00 da $1,956.45 de ISR", () => {
  // (18,000.00 − 17,533.65) × 21.36 % = 466.35 × 0.2136 = 99.61;
  // 99.61 + 1,856.84 = 1,956.45.
  const { determinedCents, bracketIndex } = computeIsrDetermined(1800000);
  assert.equal(bracketIndex, 5);
  assert.equal(determinedCents, 195645);
});

test("Bloque 55: sueldo $15,000.00, 30 días — ISR, subsidio e IMSS", () => {
  // Sueldo base 500.00 × 30 = 15,000.00. SBC diario 500 × 1.0493 =
  // 524.65; base IMSS 524.65 × 30 = 15,739.50.
  // IMSS: 0.25 % → 39.35; 0.375 % → 59.02; 0.625 % → 98.37;
  // 1.125 % → 177.07; excedente 3 UMA (15,739.50 − 10,557.90 =
  // 5,181.60) × 0.40 % → 20.73. Total 394.54.
  // ISR renglón 5: (15,000.00 − 14,644.65) × 17.92 % = 355.35 ×
  // 0.1792 = 63.68; + 1,339.14 = 1,402.82. Subsidio 0 (base mayor a
  // 11,492.66). Neto 15,000.00 − 1,402.82 − 394.54 = 13,202.64.
  const outcome = calculatePayroll({ salarioDiarioCents: 50000, diasTrabajados: 30 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.percepciones.sueldoBaseCents, 1500000);
  assert.equal(r.percepciones.totalCents, 1500000);
  assert.equal(r.sbc.diarioCents, 52465);
  assert.equal(r.sbc.baseCents, 1573950);
  assert.equal(r.sbc.capped, false);
  assert.deepEqual(r.imss.breakdown.map((item) => item.amountCents), [3935, 5902, 9837, 17707, 2073]);
  assert.equal(r.imss.totalCents, 39454);
  assert.equal(r.isr.bracketIndex, 4);
  assert.equal(r.isr.determinadoCents, 140282);
  assert.equal(r.isr.subsidioCents, 0);
  assert.equal(r.isr.retenidoCents, 140282);
  assert.equal(r.netoCents, 1320264);
});

test("Bloque 55: sueldo $9,600.00, 30 días — subsidio de $535.65", () => {
  // Salario 320.00 × 30 = 9,600.00 (por encima del mínimo de 315.04).
  // SBC diario 320 × 1.0493 = 335.78; base 10,073.40. IMSS: 25.18 +
  // 37.78 + 62.96 + 113.33 = 239.25; sin excedente de 3 UMA.
  // ISR renglón 3: (9,600.00 − 7,168.52) × 10.88 % = 2,431.48 ×
  // 0.1088 = 264.55; + 420.95 = 685.50. Subsidio 535.65 (base menor
  // a 11,492.66) → retenido 149.85. Neto 9,600.00 − 149.85 − 239.25
  // = 9,210.90.
  const outcome = calculatePayroll({ salarioDiarioCents: 32000, diasTrabajados: 30 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.sbc.diarioCents, 33578);
  assert.equal(r.imss.totalCents, 23925);
  assert.equal(r.imss.breakdown[4].amountCents, 0);
  assert.equal(r.isr.determinadoCents, 68550);
  assert.equal(r.isr.subsidioCents, 53565);
  assert.equal(r.isr.retenidoCents, 14985);
  assert.equal(r.netoCents, 921090);
});

test("Bloque 55: salario mínimo diario ($315.04) no retiene ISR ni IMSS", () => {
  // Art. 96 LISR (sin retención) y Art. 36 LSS (la cuota obrera la
  // absorbe el patrón). Sueldo 315.04 × 30 = 9,451.20; neto íntegro.
  const outcome = calculatePayroll({ salarioDiarioCents: 31504, diasTrabajados: 30 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.percepciones.totalCents, 945120);
  assert.equal(r.isr.exentoSalarioMinimo, true);
  assert.equal(r.isr.retenidoCents, 0);
  assert.equal(r.imss.exentoSalarioMinimo, true);
  assert.equal(r.imss.totalCents, 0);
  assert.equal(r.netoCents, 945120);
  assert.match(r.warnings.join(" "), /Salario mínimo/);
});

test("Bloque 55: horas extras y prima vacacional se suman a la base", () => {
  // Salario 600 × 30 = 18,000.00 + 2,000.00 + 1,500.00 = 21,500.00.
  // SBC diario 629.58; base 18,887.40. IMSS: 47.22 + 70.83 + 118.05
  // + 212.48 + 33.32 (excedente 8,329.50 × 0.40 %) = 481.90.
  // ISR renglón 6: (21,500.00 − 17,533.65) × 21.36 % = 3,966.35 ×
  // 0.2136 = 847.21; + 1,856.84 = 2,704.05. Subsidio 0.
  // Neto 21,500.00 − 2,704.05 − 481.90 = 18,314.05.
  const outcome = calculatePayroll({
    salarioDiarioCents: 60000, diasTrabajados: 30,
    horasExtrasCents: 200000, primaVacacionalCents: 150000,
  });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.percepciones.totalCents, 2150000);
  assert.equal(r.baseGravableCents, 2150000);
  assert.equal(r.imss.totalCents, 48190);
  assert.equal(r.isr.determinadoCents, 270405);
  assert.equal(r.isr.retenidoCents, 270405);
  assert.equal(r.netoCents, 1831405);
  assert.match(r.warnings.join(" "), /todas las percepciones se tratan como gravadas/);
});

test("Bloque 55: 15 días — el subsidio se topa al ISR determinado", () => {
  // Sueldo 400 × 15 = 6,000.00. SBC diario 419.72; base 6,295.80.
  // IMSS: 15.74 + 23.61 + 39.35 + 70.83 + 4.07 (excedente
  // 1,016.85 × 0.40 %) = 153.60. ISR renglón 2: (6,000.00 − 844.60)
  // × 6.40 % = 5,155.40 × 0.064 = 329.95; + 16.22 = 346.17.
  // Subsidio 535.65 topado a 346.17 → retenido 0.
  // Neto 6,000.00 − 153.60 = 5,846.40. Avisa del periodo menor.
  const outcome = calculatePayroll({ salarioDiarioCents: 40000, diasTrabajados: 15 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.isr.determinadoCents, 34617);
  assert.equal(r.isr.subsidioCents, 34617);
  assert.equal(r.isr.retenidoCents, 0);
  assert.equal(r.imss.totalCents, 15360);
  assert.equal(r.netoCents, 584640);
  assert.match(r.warnings.join(" "), /Periodo menor a un mes/);
});

test("Bloque 55: salario alto — el SBC se topa a 25 UMA diarias", () => {
  // Salario 3,000 × 30 = 90,000.00. SBC diario 3,000 × 1.0493 =
  // 3,147.90 → topado a 2,932.75; base 87,982.50.
  // IMSS: 219.96 + 329.93 + 549.89 + 989.80 + 309.70 (excedente
  // 77,424.60 × 0.40 %) = 2,399.28.
  // ISR renglón 8: (90,000.00 − 55,736.69) × 30 % = 34,263.31 ×
  // 0.30 = 10,278.99; + 10,457.09 = 20,736.08.
  // Neto 90,000.00 − 20,736.08 − 2,399.28 = 66,864.64.
  const outcome = calculatePayroll({ salarioDiarioCents: 300000, diasTrabajados: 30 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.sbc.capped, true);
  assert.equal(r.sbc.diarioCents, 293275);
  assert.equal(r.imss.totalCents, 239928);
  assert.equal(r.isr.determinadoCents, 2073608);
  assert.equal(r.netoCents, 6686464);
  assert.match(r.warnings.join(" "), /25 UMA/);
});

test("Bloque 55: salario mensual se convierte a diario entre 30.4 días", () => {
  // 15,000.00 mensual / 30.4 = 493.42 diarios. Sueldo base
  // 493.42 × 30 = 14,802.60. ISR renglón 5: (14,802.60 − 14,644.65)
  // × 17.92 % = 157.95 × 0.1792 = 28.30; + 1,339.14 = 1,367.44.
  // SBC diario 493.42 × 1.0493 = 517.75; base 15,532.50.
  // IMSS: 38.83 + 58.25 + 97.08 + 174.74 + 19.90 = 388.80.
  // Neto 14,802.60 − 1,367.44 − 388.80 = 13,046.36.
  const outcome = calculatePayroll({ salarioMensualCents: 1500000 });
  assert.equal(outcome.ok, true);
  const r = outcome.result;
  assert.equal(r.inputs.salarioDiarioCents, 49342);
  assert.equal(r.percepciones.sueldoBaseCents, 1480260);
  assert.equal(r.isr.retenidoCents, 136744);
  assert.equal(r.imss.totalCents, 38880);
  assert.equal(r.netoCents, 1304636);
});

test("Bloque 55: el ejemplo de la UI calcula $14,187.60 netos", () => {
  // Salario 500 × 30 = 15,000.00 + 1,200.00 de horas extras =
  // 16,200.00. ISR renglón 5: (16,200.00 − 14,644.65) × 17.92 % =
  // 1,555.35 × 0.1792 = 278.72; + 1,339.14 = 1,617.86. IMSS 394.54
  // (igual que el caso de $15,000.00: el SBC no incluye las extras).
  const outcome = calculatePayroll({ salarioDiarioCents: 50000, diasTrabajados: 30, horasExtrasCents: 120000 });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.result.netoCents, 1418760);
  assert.equal(outcome.result.isr.retenidoCents, 161786);
  assert.equal(outcome.result.imss.totalCents, 39454);
});

test("Bloque 55: otras deducciones restan del neto", () => {
  const outcome = calculatePayroll({
    salarioDiarioCents: 50000, diasTrabajados: 30,
    otrasDeducciones: [{ label: "Préstamo", amountCents: 100000 }],
  });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.result.deducciones.otrasCents, 100000);
  assert.equal(outcome.result.netoCents, 1320264 - 100000);
});

test("Bloque 55: validación rechaza entradas inválidas con mensajes claros", () => {
  assert.equal(calculatePayroll({}).ok, false);
  assert.match(calculatePayroll({}).errors.join(" "), /salario diario o el mensual/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, salarioMensualCents: 1500000 }).errors.join(" "), /no los dos/);
  assert.match(calculatePayroll({ salarioDiarioCents: -100 }).errors.join(" "), /mayor que cero/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50050.5 }).errors.join(" "), /entero en centavos/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, diasTrabajados: 0 }).errors.join(" "), /entre 1 y 31/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, diasTrabajados: 32 }).errors.join(" "), /entre 1 y 31/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, horasExtrasCents: -1 }).errors.join(" "), /horas extras/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, otrasDeducciones: [{ label: "", amountCents: 100 }] }).errors.join(" "), /concepto/);
  assert.match(calculatePayroll({ salarioDiarioCents: 50000, otrasDeducciones: [{ label: "X", amountCents: -5 }] }).errors.join(" "), /centavos/);
});

test("Bloque 55: subsidio y SBC por separado", () => {
  assert.equal(computeEmploymentSubsidy(900000, 62022), 53565);
  assert.equal(computeEmploymentSubsidy(900000, 10000), 10000);
  assert.equal(computeEmploymentSubsidy(1200000, 999999), 0);
  assert.equal(computeEmploymentSubsidy(0, 0), 0);
  assert.deepEqual(computeSbcDaily(50000), { sbcDailyCents: 52465, capped: false });
  assert.deepEqual(computeSbcDaily(300000), { sbcDailyCents: 293275, capped: true });
  const imss = computeImssWorker(0, 30);
  assert.equal(imss.totalCents, 0);
  assert.equal(findIsrBracket(1).index, 0);
  assert.equal(findIsrBracket(999999999).index, 10);
});
