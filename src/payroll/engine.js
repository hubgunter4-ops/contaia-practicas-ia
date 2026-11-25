// ContaIA · Nómina v1 — Motor de cálculo (Bloque 55).
//
// Determinista y exacto en centavos: nunca usa flotantes para sumar ni
// para balancear. Cada tasa se aplica con redondeo mitad hacia arriba
// sobre enteros (roundHalfUpDiv) y cada cuota se redondea por separado
// antes de sumarse, como en un recibo real.
//
// Reglas de la v1 (las limitaciones están en BLOCK55.md):
// - Periodo mensual; el sueldo base es salario diario × días trabajados.
// - La tarifa ISR mensual 2026 se prorratea por días/30.4 cuando el
//   periodo es menor a un mes: es una aproximación explícita y se avisa
//   (el Anexo 8 publica tarifas por periodo; la tarifa por periodo
//   exacta queda pendiente de fuente).
// - Exenciones: el usuario captura la parte exenta de la prima
//   vacacional y de las horas extras (LISR Art. 93 fraccs. I y XIV);
//   la v1 no calcula los topes de ley, solo valida que el importe
//   exento no supere el bruto capturado y lo resta de la base gravable.
// - El SBC usa el factor mínimo de integración del primer año (1.0493)
//   y se topa a 25 UMA diarias.
// - Salario mínimo (diario ≤ $315.04): no se retiene ISR (Art. 96 LISR)
//   ni cuota obrera IMSS (Art. 36 LSS); el patrón absorbe la cuota.

import {
  DAYS_PER_MONTH,
  EMPLOYMENT_SUBSIDY,
  IMSS_WORKER_RATES,
  ISR_MONTHLY_TARIFF,
  MINIMUM_WAGE,
  PAYROLL_TABLES_YEAR,
  SBC,
  UMA,
} from "./tables.js";

export const RATE_DENOMINATOR = 100000;

/** Redondeo mitad hacia arriba de num / den, para enteros no negativos. */
export function roundHalfUpDiv(num, den) {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den <= 0 || num < 0) {
    throw new RangeError("roundHalfUpDiv solo acepta enteros no negativos.");
  }
  return Math.floor((num + den / 2) / den);
}

/** Renglón de la tarifa mensual donde cae la base gravable (centavos). */
export function findIsrBracket(baseCents) {
  for (let index = 0; index < ISR_MONTHLY_TARIFF.length; index += 1) {
    const bracket = ISR_MONTHLY_TARIFF[index];
    if (bracket.upperCents === null || baseCents <= bracket.upperCents) return { bracket, index };
  }
  const index = ISR_MONTHLY_TARIFF.length - 1;
  return { bracket: ISR_MONTHLY_TARIFF[index], index };
}

/** ISR determinado por la tarifa, antes del subsidio (centavos). */
export function computeIsrDetermined(baseCents) {
  if (baseCents <= 0) return { determinedCents: 0, bracketIndex: 0, bracket: ISR_MONTHLY_TARIFF[0] };
  const { bracket, index } = findIsrBracket(baseCents);
  const excess = baseCents - bracket.lowerCents;
  const determinedCents = bracket.fixedFeeCents + roundHalfUpDiv(excess * bracket.ratePer100k, RATE_DENOMINATOR);
  return { determinedCents, bracketIndex: index, bracket };
}

/** Subsidio para el empleo del mes (centavos), topado al ISR determinado. */
export function computeEmploymentSubsidy(baseCents, isrDeterminedCents) {
  if (baseCents <= 0 || baseCents > EMPLOYMENT_SUBSIDY.incomeCapCents) return 0;
  return Math.min(EMPLOYMENT_SUBSIDY.monthlyCents, isrDeterminedCents);
}

/**
 * Prorrateo del ISR determinado mensual por días trabajados
 * (días / 30.4), redondeado mitad hacia arriba en centavos.
 * A partir de 30 días no se prorratea: el mes ya está completo.
 * Es una aproximación explícita: el Anexo 8 publica tarifas por
 * periodo y la tarifa por periodo exacta no está en las tablas v1.
 */
export function computeProratedIsr(determinedCents, daysWorked) {
  if (daysWorked >= 30) return { proratedCents: determinedCents, applied: false };
  return {
    proratedCents: roundHalfUpDiv(determinedCents * daysWorked * 10, Math.round(DAYS_PER_MONTH * 10)),
    applied: true,
  };
}

/** SBC diario (centavos) desde el salario diario, con tope de 25 UMA. */
export function computeSbcDaily(salarioDiarioCents) {
  const integrated = roundHalfUpDiv(salarioDiarioCents * SBC.integrationNumerator, SBC.integrationDenominator);
  const capped = integrated > SBC.maxDailyCents;
  return { sbcDailyCents: capped ? SBC.maxDailyCents : integrated, capped };
}

/** Cuotas obreras IMSS del periodo (centavos), desglosadas por ramo. */
export function computeImssWorker(sbcBaseCents, daysWorked) {
  const excess3UmaCents = Math.max(0, sbcBaseCents - 3 * UMA.dailyCents * daysWorked);
  const breakdown = IMSS_WORKER_RATES.map((rate) => {
    const base = rate.basis === "excess3Uma" ? excess3UmaCents : sbcBaseCents;
    return {
      key: rate.key,
      label: rate.label,
      ratePer100k: rate.ratePer100k,
      basis: rate.basis,
      baseCents: base,
      amountCents: roundHalfUpDiv(base * rate.ratePer100k, RATE_DENOMINATOR),
      source: rate.source,
    };
  });
  return { breakdown, totalCents: breakdown.reduce((sum, item) => sum + item.amountCents, 0) };
}

function isIntegerCents(value) {
  return typeof value === "number" && Number.isInteger(value);
}

function validateOtherDeductions(input) {
  const errors = [];
  if (input === undefined) return { deductions: [], errors };
  if (!Array.isArray(input)) {
    errors.push("Las otras deducciones deben ser una lista de concepto e importe.");
    return { deductions: [], errors };
  }
  const deductions = [];
  input.forEach((item, index) => {
    const label = String(item?.label ?? "").trim();
    if (!label || label.length > 120) {
      errors.push(`La deducción ${index + 1} necesita un concepto de 1 a 120 caracteres.`);
      return;
    }
    if (!isIntegerCents(item?.amountCents) || item.amountCents < 0) {
      errors.push(`La deducción «${label}» debe tener un importe en centavos (cero o más).`);
      return;
    }
    deductions.push({ label, amountCents: item.amountCents });
  });
  return { deductions, errors };
}

/**
 * Calcula una nómina mensual. Entrada en centavos enteros:
 *   salarioDiarioCents o salarioMensualCents (uno de los dos),
 *   diasTrabajados (1–31, por defecto 30),
 *   horasExtrasCents y primaVacacionalCents (opcionales, por defecto 0),
 *   horasExtrasExentasCents y primaVacacionalExentaCents (opcionales,
 *   por defecto 0; cada una no puede superar su importe bruto),
 *   otrasDeducciones: [{ label, amountCents }] (opcional).
 * Devuelve { ok: true, result } o { ok: false, errors }.
 */
export function calculatePayroll(input = {}) {
  const errors = [];
  const hasDaily = input.salarioDiarioCents !== undefined && input.salarioDiarioCents !== null;
  const hasMonthly = input.salarioMensualCents !== undefined && input.salarioMensualCents !== null;
  if (hasDaily && hasMonthly) errors.push("Captura el salario diario o el mensual, no los dos.");
  if (!hasDaily && !hasMonthly) errors.push("Captura el salario diario o el mensual en centavos (mayor que cero).");
  let salarioDiarioCents = 0;
  if (hasDaily) {
    if (!isIntegerCents(input.salarioDiarioCents) || input.salarioDiarioCents <= 0) {
      errors.push("El salario diario debe ser un entero en centavos mayor que cero.");
    } else salarioDiarioCents = input.salarioDiarioCents;
  }
  if (hasMonthly) {
    if (!isIntegerCents(input.salarioMensualCents) || input.salarioMensualCents <= 0) {
      errors.push("El salario mensual debe ser un entero en centavos mayor que cero.");
    } else salarioDiarioCents = roundHalfUpDiv(input.salarioMensualCents * 10, Math.round(DAYS_PER_MONTH * 10));
  }
  const diasTrabajados = input.diasTrabajados === undefined ? 30 : input.diasTrabajados;
  if (!Number.isInteger(diasTrabajados) || diasTrabajados < 1 || diasTrabajados > 31) {
    errors.push("Los días trabajados deben ser un entero entre 1 y 31.");
  }
  const horasExtrasCents = input.horasExtrasCents === undefined ? 0 : input.horasExtrasCents;
  if (!isIntegerCents(horasExtrasCents) || horasExtrasCents < 0) {
    errors.push("Las horas extras deben ser un entero en centavos (cero o más).");
  }
  const primaVacacionalCents = input.primaVacacionalCents === undefined ? 0 : input.primaVacacionalCents;
  if (!isIntegerCents(primaVacacionalCents) || primaVacacionalCents < 0) {
    errors.push("La prima vacacional debe ser un entero en centavos (cero o más).");
  }
  const horasExtrasExentasCents = input.horasExtrasExentasCents === undefined ? 0 : input.horasExtrasExentasCents;
  if (!isIntegerCents(horasExtrasExentasCents) || horasExtrasExentasCents < 0) {
    errors.push("La parte exenta de las horas extras debe ser un entero en centavos (cero o más).");
  } else if (horasExtrasExentasCents > horasExtrasCents) {
    errors.push("La parte exenta de las horas extras no puede ser mayor que las horas extras capturadas.");
  }
  const primaVacacionalExentaCents = input.primaVacacionalExentaCents === undefined ? 0 : input.primaVacacionalExentaCents;
  if (!isIntegerCents(primaVacacionalExentaCents) || primaVacacionalExentaCents < 0) {
    errors.push("La parte exenta de la prima vacacional debe ser un entero en centavos (cero o más).");
  } else if (primaVacacionalExentaCents > primaVacacionalCents) {
    errors.push("La parte exenta de la prima vacacional no puede ser mayor que la prima vacacional capturada.");
  }
  const { deductions: otrasDeducciones, errors: deductionErrors } = validateOtherDeductions(input.otrasDeducciones);
  errors.push(...deductionErrors);
  if (errors.length > 0) return { ok: false, errors };

  const isMinimumWage = salarioDiarioCents <= MINIMUM_WAGE.dailyCents;
  const sueldoBaseCents = salarioDiarioCents * diasTrabajados;
  const percepcionesTotalCents = sueldoBaseCents + horasExtrasCents + primaVacacionalCents;
  const exencionesTotalCents = horasExtrasExentasCents + primaVacacionalExentaCents;
  const baseGravableCents = percepcionesTotalCents - exencionesTotalCents;
  const { sbcDailyCents, capped } = computeSbcDaily(salarioDiarioCents);
  const sbcBaseCents = sbcDailyCents * diasTrabajados;

  const { determinedCents: determinadoMensualCents, bracketIndex, bracket } = computeIsrDetermined(baseGravableCents);
  const { proratedCents: determinadoCents, applied: prorrateoAplicado } = computeProratedIsr(determinadoMensualCents, diasTrabajados);
  const subsidioCents = isMinimumWage ? 0 : computeEmploymentSubsidy(baseGravableCents, determinadoCents);
  const isrRetenidoCents = isMinimumWage ? 0 : Math.max(0, determinadoCents - subsidioCents);

  const imss = isMinimumWage
    ? { breakdown: computeImssWorker(0, diasTrabajados).breakdown, totalCents: 0 }
    : computeImssWorker(sbcBaseCents, diasTrabajados);
  const otrasDeduccionesCents = otrasDeducciones.reduce((sum, item) => sum + item.amountCents, 0);
  const deduccionesTotalCents = isrRetenidoCents + imss.totalCents + otrasDeduccionesCents;
  const netoCents = percepcionesTotalCents - deduccionesTotalCents;

  const warnings = [];
  if (isMinimumWage) {
    warnings.push("Salario mínimo: no se retiene ISR (Art. 96 LISR) ni cuota obrera IMSS (Art. 36 LSS); la cuota obrera la absorbe el patrón.");
  }
  if (diasTrabajados < 30) {
    warnings.push(`Periodo menor a un mes: el ISR determinado mensual se prorrateó por ${diasTrabajados}/30.4 como aproximación; el Anexo 8 publica tarifas por periodo.`);
  }
  if (exencionesTotalCents > 0) {
    warnings.push("Exenciones capturadas por el usuario: se restaron de la base gravable tal como se capturaron; el motor no verifica los topes de ley (LISR Art. 93 fraccs. I y XIV), confirma los importes exentos con tu contador.");
  } else {
    warnings.push("Sin exenciones capturadas: todas las percepciones se tratan como gravadas. Puedes capturar la parte exenta de la prima vacacional y de las horas extras (LISR Art. 93 fraccs. I y XIV).");
  }
  if (capped) warnings.push("El SBC se topó a 25 UMA diarias ($2,932.75) conforme al Art. 28 LSS.");
  if (netoCents < 0) warnings.push("Las deducciones superan las percepciones: el neto sale negativo; revisa los importes capturados.");

  return {
    ok: true,
    result: {
      tablesYear: PAYROLL_TABLES_YEAR,
      inputs: {
        salarioDiarioCents, salarioMensualCents: hasMonthly ? input.salarioMensualCents : null,
        diasTrabajados, horasExtrasCents, primaVacacionalCents,
        horasExtrasExentasCents, primaVacacionalExentaCents, otrasDeducciones,
      },
      percepciones: { sueldoBaseCents, horasExtrasCents, primaVacacionalCents, totalCents: percepcionesTotalCents },
      exenciones: { horasExtrasCents: horasExtrasExentasCents, primaVacacionalCents: primaVacacionalExentaCents, totalCents: exencionesTotalCents },
      baseGravableCents,
      sbc: { diarioCents: sbcDailyCents, baseCents: sbcBaseCents, capped, factor: "1.0493" },
      isr: {
        bracketIndex, bracket: { lowerCents: bracket.lowerCents, upperCents: bracket.upperCents, fixedFeeCents: bracket.fixedFeeCents, ratePer100k: bracket.ratePer100k },
        determinadoMensualCents, determinadoCents, prorrateoAplicado, subsidioCents, retenidoCents: isrRetenidoCents, exentoSalarioMinimo: isMinimumWage,
      },
      imss: { breakdown: imss.breakdown, totalCents: imss.totalCents, exentoSalarioMinimo: isMinimumWage },
      deducciones: { isrCents: isrRetenidoCents, imssCents: imss.totalCents, otrasCents: otrasDeduccionesCents, totalCents: deduccionesTotalCents },
      netoCents,
      warnings,
    },
  };
}
