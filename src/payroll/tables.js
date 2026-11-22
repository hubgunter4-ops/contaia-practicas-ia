// ContaIA · Nómina v1 — Tablas públicas del SAT y del IMSS (Bloque 55).
//
// Todas las cifras se verificaron el 2026-11-13 contra las publicaciones
// oficiales que se citan en cada tabla. Los importes están en centavos
// (enteros) y las tasas en cienmilésimas (1 = 0.001 %): 0.375 % = 375.
// La cuota fija de cada renglón ISR es la PUBLICADA en el Anexo 8: no se
// recalcula desde los renglones anteriores, porque el redondeo oficial
// deja diferencias de un centavo en algún renglón (por ejemplo el
// renglón 6: 1,339.14 + 2,888.99 × 17.92 % = 1,856.85, pero el Anexo 8
// publica 1,856.84). El motor usa la cuota fija tal como se publicó.

export const PAYROLL_TABLES_YEAR = 2026;

// --- ISR: tarifa mensual de retenciones, Art. 96 LISR ---
// Fuente: Anexo 8 de la Resolución Miscelánea Fiscal para 2026,
// apartado B, fracción V, publicado en el DOF el 28-12-2025
// (actualización por inflación, factor 1.1321). Verificado el
// 2026-11-13 en tres fuentes que reproducen el Anexo 8 (siemprecontable,
// calcular.com.mx, nominaclara) y con el ejemplo publicado: $18,000.00
// cae en el renglón 6 → (18,000.00 − 17,533.65) × 21.36 % + 1,856.84
// = $1,956.45 de ISR determinado.
export const ISR_MONTHLY_TARIFF = Object.freeze([
  Object.freeze({ lowerCents: 1, upperCents: 84459, fixedFeeCents: 0, ratePer100k: 1920 }),
  Object.freeze({ lowerCents: 84460, upperCents: 716851, fixedFeeCents: 1622, ratePer100k: 6400 }),
  Object.freeze({ lowerCents: 716852, upperCents: 1259802, fixedFeeCents: 42095, ratePer100k: 10880 }),
  Object.freeze({ lowerCents: 1259803, upperCents: 1464464, fixedFeeCents: 101168, ratePer100k: 16000 }),
  Object.freeze({ lowerCents: 1464465, upperCents: 1753364, fixedFeeCents: 133914, ratePer100k: 17920 }),
  Object.freeze({ lowerCents: 1753365, upperCents: 3536283, fixedFeeCents: 185684, ratePer100k: 21360 }),
  Object.freeze({ lowerCents: 3536284, upperCents: 5573668, fixedFeeCents: 566516, ratePer100k: 23520 }),
  Object.freeze({ lowerCents: 5573669, upperCents: 10641050, fixedFeeCents: 1045709, ratePer100k: 30000 }),
  Object.freeze({ lowerCents: 10641051, upperCents: 14188066, fixedFeeCents: 2565923, ratePer100k: 32000 }),
  Object.freeze({ lowerCents: 14188067, upperCents: 42564199, fixedFeeCents: 3700969, ratePer100k: 34000 }),
  Object.freeze({ lowerCents: 42564200, upperCents: null, fixedFeeCents: 13348854, ratePer100k: 35000 }),
]);
export const ISR_TARIFF_SOURCE = "Anexo 8 de la RMF 2026, apartado B fracción V (Art. 96 LISR), DOF 28-12-2025";

// --- Subsidio para el empleo (cantidad fija, ya no es tabla por rangos) ---
// Fuente: Decreto que otorga el subsidio para el empleo, DOF 31-12-2025
// (reforma al decreto del 01-05-2024). Regla general feb–dic 2026: 15.02 %
// del valor mensual de la UMA ($3,566.22) = $535.65, para ingresos
// mensuales que sirvan de base al ISR de hasta $11,492.66. En enero de
// 2026 rigió el segundo transitorio: 15.59 % de la UMA 2025 ($3,439.46)
// = $536.21. Verificado el 2026-11-13 (siemprecontable, calculacuanto,
// mibolsillo). La v1 aplica la regla de febrero–diciembre 2026; el
// valor de enero queda registrado aquí y se documenta como pendiente.
export const EMPLOYMENT_SUBSIDY = Object.freeze({
  monthlyCents: 53565,
  incomeCapCents: 1149266,
  januaryMonthlyCents: 53621,
  januaryIncomeCapCents: 1149266,
  source: "Decreto de subsidio para el empleo, DOF 31-12-2025 (15.02 % de la UMA mensual)",
});

// --- UMA 2026 ---
// Fuente: INEGI, UMA diaria $117.31 vigente del 01-02-2026 al 31-01-2027.
// UMA mensual = $117.31 × 30.4 = $3,566.22. Verificado el 2026-11-13.
export const UMA = Object.freeze({
  dailyCents: 11731,
  monthlyCents: 356622,
  source: "INEGI, UMA diaria 2026 ($117.31), vigente 01-02-2026 a 31-01-2027",
});

// --- Salario mínimo general 2026 ---
// Fuente: CONASAMI, salario mínimo general $315.04 diarios (2026).
// Art. 96 LISR: quien percibe el salario mínimo no sufre retención de
// ISR. Art. 36 LSS: al trabajador que percibe el salario mínimo no se
// le retiene cuota obrera (la absorbe el patrón). Verificado el
// 2026-11-13.
export const MINIMUM_WAGE = Object.freeze({
  dailyCents: 31504,
  monthlyCents: 957722,
  source: "CONASAMI, salario mínimo general 2026 ($315.04 diarios)",
});

// --- Cuotas obreras del IMSS (Ley del Seguro Social) ---
// Se calculan sobre el Salario Base de Cotización (SBC). El trabajador
// solo aporta en estas ramas; riesgos de trabajo, retiro, guarderías e
// Infonavit son 100 % patronales y la v1 no los calcula.
//   EM prestaciones en dinero: 0.25 % del SBC (Art. 107 fracc. II LSS)
//   EM gastos médicos pensionados: 0.375 % del SBC (Art. 25 LSS)
//   EM excedente de 3 UMA: 0.40 % solo sobre la parte del SBC que
//     exceda 3 UMA (Art. 106 fracc. II LSS y Décimo Noveno transitorio)
//   Invalidez y vida: 0.625 % del SBC (Art. 147 LSS)
//   Cesantía en edad avanzada y vejez: 1.125 % del SBC, fijo para el
//     trabajador (Art. 168 fracc. II inciso b) LSS; la parte patronal
//     sí es progresiva y no se calcula aquí)
// Base: 2.375 % del SBC + 0.40 % sobre el excedente de 3 UMA.
// Verificado el 2026-11-13 en tres fuentes que citan los artículos
// (tucalculadorasat, saldosimple, theutilityhub).
export const IMSS_WORKER_RATES = Object.freeze([
  Object.freeze({ key: "emCash", label: "Enfermedades y maternidad · prestaciones en dinero", ratePer100k: 250, basis: "sbc", source: "Art. 107 fracc. II LSS" }),
  Object.freeze({ key: "emPensioners", label: "Enfermedades y maternidad · gastos médicos pensionados", ratePer100k: 375, basis: "sbc", source: "Art. 25 LSS" }),
  Object.freeze({ key: "disabilityLife", label: "Invalidez y vida", ratePer100k: 625, basis: "sbc", source: "Art. 147 LSS" }),
  Object.freeze({ key: "oldAge", label: "Cesantía en edad avanzada y vejez", ratePer100k: 1125, basis: "sbc", source: "Art. 168 fracc. II inciso b) LSS" }),
  Object.freeze({ key: "emExcess3Uma", label: "Enfermedades y maternidad · excedente de 3 UMA", ratePer100k: 400, basis: "excess3Uma", source: "Art. 106 fracc. II LSS" }),
]);

// --- Salario Base de Cotización (SBC) ---
// SBC diario = salario diario × factor de integración. Factor mínimo
// del primer año: 1.0493 (aguinaldo 15 días + prima vacacional 25 % de
// 12 días: (15 + 12 × 0.25) / 365 = 18 / 365). Tope: 25 UMA diarias
// (Art. 28 LSS): 25 × $117.31 = $2,932.75 diarios.
export const SBC = Object.freeze({
  integrationNumerator: 10493,
  integrationDenominator: 10000,
  maxUmaDaily: 25,
  maxDailyCents: 293275,
  source: "Factor mínimo de integración 1.0493 (LFT/LSS); tope 25 UMA, Art. 28 LSS",
});

// --- Exenciones de percepciones (captura manual en la v1) ---
// Fuente: LISR Art. 93: fracc. I (tiempo extraordinario: para los
// trabajadores que no perciben el salario mínimo, el 50 % de las
// remuneraciones por tiempo extraordinario, sin que la exención exceda
// 5 veces el salario mínimo general por semana) y fracc. XIV (primas
// vacacionales hasta 15 días de salario mínimo general por año de
// calendario; por la desindexación, las referencias al salario mínimo
// se entienden en UMA). Verificado el 2026-11-18 (texto del Art. 93
// en leyes-mx.com y guías que citan las fracciones I y XIV).
// La v1 NO calcula estos topes: el usuario captura el importe exento
// de cada concepto y el motor solo valida que no supere el importe
// bruto capturado. Calcular los topes de ley queda pendiente.
export const PAYROLL_EXEMPTIONS = Object.freeze({
  source: "LISR Art. 93 fraccs. I (tiempo extraordinario) y XIV (prima vacacional)",
  note: "La v1 no calcula los topes de ley: el importe exento lo captura el usuario.",
});

// Mes promedio legal para convertir salario mensual a diario: 30.4 días.
export const DAYS_PER_MONTH = 30.4;
