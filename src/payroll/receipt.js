// ContaIA · Nómina v1 — Recibo imprimible y CSV (Bloque 55, Fase 5c).
//
// Archivo puro: construye el recibo en HTML y el CSV desde un resultado
// de calculatePayroll(), sin tocar el DOM. El recibo es solo el cálculo
// local en papel: no timbra, no genera CFDI de nómina, no pide datos
// personales (sin nombre, RFC ni CURP). Los estilos de impresión van
// INLINE en el propio HTML del recibo; no se toca ningún CSS compartido.
// Tolera resultados guardados antes de la Fase 5c (sin exenciones ni
// prorrateo): los campos nuevos se tratan como cero / no aplicado.

import { formatMinor } from "../journal/money.js";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));

/** Centavos enteros → decimal con dos cifras ("15000.00", "-535.65"). */
function centsToDecimal(cents) {
  const value = Number.isInteger(cents) ? cents : 0;
  const sign = value < 0 ? "-" : "";
  const digits = String(Math.abs(value)).padStart(3, "0");
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function receiptMoneyRow(label, cents, { strong = false, note = "" } = {}) {
  return `<tr${strong ? ` class="payroll-receipt-total"` : ""}><th scope="row">${escapeHtml(label)}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</th><td>${escapeHtml(formatMinor(cents))}</td></tr>`;
}

function exencionesOf(result) {
  const exenciones = result?.exenciones && typeof result.exenciones === "object" ? result.exenciones : {};
  return {
    horasExtrasCents: Number.isInteger(exenciones.horasExtrasCents) ? exenciones.horasExtrasCents : 0,
    primaVacacionalCents: Number.isInteger(exenciones.primaVacacionalCents) ? exenciones.primaVacacionalCents : 0,
    totalCents: Number.isInteger(exenciones.totalCents)
      ? exenciones.totalCents
      : (Number.isInteger(exenciones.horasExtrasCents) ? exenciones.horasExtrasCents : 0)
        + (Number.isInteger(exenciones.primaVacacionalCents) ? exenciones.primaVacacionalCents : 0),
  };
}

function isrOf(result) {
  const isr = result?.isr && typeof result.isr === "object" ? result.isr : {};
  return {
    ...isr,
    determinadoMensualCents: Number.isInteger(isr.determinadoMensualCents) ? isr.determinadoMensualCents : isr.determinadoCents,
    prorrateoAplicado: isr.prorrateoAplicado === true,
  };
}

const RECEIPT_STYLE = `<style>
.payroll-receipt { border: 1px solid #888; padding: 16px; margin-top: 24px; font-family: inherit; }
.payroll-receipt h2 { margin: 0 0 4px; }
.payroll-receipt table { width: 100%; border-collapse: collapse; margin: 12px 0; }
.payroll-receipt caption { text-align: left; font-weight: bold; padding: 4px 0; }
.payroll-receipt th, .payroll-receipt td { border: 1px solid #bbb; padding: 6px 8px; text-align: left; }
.payroll-receipt td { text-align: right; }
.payroll-receipt-total th, .payroll-receipt-total td { font-weight: bold; }
.payroll-receipt-disclaimer { font-weight: bold; }
@media print {
  body * { visibility: hidden; }
  .payroll-receipt, .payroll-receipt * { visibility: visible; }
  .payroll-receipt { position: absolute; inset: 0 auto auto 0; width: 100%; border: none; margin: 0; padding: 0; }
}
</style>`;

/**
 * Recibo imprimible en HTML desde un resultado de calculatePayroll().
 * Repite las 4 tablas del resultado, con las exenciones y el prorrateo
 * como renglones separados, más los avisos y el descargo de no timbrado.
 */
export function buildPayrollReceipt(result, { generatedAt = new Date().toISOString() } = {}) {
  const percepciones = result?.percepciones ?? {};
  const inputs = result?.inputs ?? {};
  const sbc = result?.sbc ?? {};
  const isr = isrOf(result);
  const imss = result?.imss ?? { breakdown: [] };
  const deducciones = result?.deducciones ?? {};
  const exenciones = exencionesOf(result);
  const warnings = Array.isArray(result?.warnings) ? result.warnings : [];
  const dias = Number.isInteger(inputs.diasTrabajados) ? inputs.diasTrabajados : 30;
  const bracket = isr.bracket ?? {};
  const bracketLabel = `Renglón ${(isr.bracketIndex ?? 0) + 1} de la tarifa mensual 2026`;
  const imssRows = (imss.breakdown ?? []).map((item) => receiptMoneyRow(item.label, item.amountCents, { note: `${(item.ratePer100k / 1000).toFixed(3).replace(/\.?0+$/, "")} % sobre ${item.basis === "excess3Uma" ? "el excedente de 3 UMA" : "el SBC"}` })).join("");
  const otherRows = (inputs.otrasDeducciones ?? []).map((item) => receiptMoneyRow(item.label, item.amountCents)).join("");
  return `${RECEIPT_STYLE}
<section class="payroll-receipt" aria-label="Recibo de nómina">
  <h2>Recibo de nómina — cálculo local, no CFDI</h2>
  <p class="payroll-receipt-disclaimer">Este recibo es solo el cálculo local: no timbra ni genera CFDI de nómina, no presenta nada ante el SAT ni el IMSS.</p>
  <p>Periodo: ${dias} día${dias === 1 ? "" : "s"} trabajados · Tablas ISR/IMSS ${result?.tablesYear ?? 2026} · Salario diario ${escapeHtml(formatMinor(inputs.salarioDiarioCents))}</p>
  <table>
    <caption>Percepciones del periodo</caption>
    <tbody>
      ${receiptMoneyRow("Sueldo base", percepciones.sueldoBaseCents, { note: `${formatMinor(inputs.salarioDiarioCents)} diarios × ${dias} días` })}
      ${receiptMoneyRow("Horas extras", percepciones.horasExtrasCents)}
      ${receiptMoneyRow("Prima vacacional", percepciones.primaVacacionalCents)}
      ${receiptMoneyRow("Total de percepciones", percepciones.totalCents, { strong: true })}
    </tbody>
  </table>
  <table>
    <caption>ISR · tarifa mensual 2026 (Art. 96 LISR)</caption>
    <tbody>
      <tr><th scope="row">Base gravable</th><td>${escapeHtml(formatMinor(result?.baseGravableCents))}</td></tr>
      ${exenciones.primaVacacionalCents > 0 ? receiptMoneyRow("Menos: prima vacacional exenta", -exenciones.primaVacacionalCents, { note: "capturada por el usuario (LISR Art. 93 fracc. XIV)" }) : ""}
      ${exenciones.horasExtrasCents > 0 ? receiptMoneyRow("Menos: horas extras exentas", -exenciones.horasExtrasCents, { note: "capturada por el usuario (LISR Art. 93 fracc. I)" }) : ""}
      <tr><th scope="row">${escapeHtml(bracketLabel)}</th><td>${escapeHtml(formatMinor(bracket.fixedFeeCents))} + ${(bracket.ratePer100k / 1000).toFixed(2)} % sobre el excedente de ${escapeHtml(formatMinor(bracket.lowerCents))}</td></tr>
      ${isr.prorrateoAplicado ? receiptMoneyRow("ISR determinado mensual (sin prorratear)", isr.determinadoMensualCents) : ""}
      ${receiptMoneyRow(isr.prorrateoAplicado ? `ISR determinado prorrateado (${dias}/30.4, aproximación)` : "ISR determinado", isr.determinadoCents, { note: isr.prorrateoAplicado ? "aproximación: el Anexo 8 publica tarifas por periodo" : "" })}
      ${receiptMoneyRow("Subsidio para el empleo", -isr.subsidioCents, { note: isr.subsidioCents > 0 ? "hasta $11,492.66 de base" : "sin derecho: base mayor a $11,492.66" })}
      ${receiptMoneyRow("ISR a retener", isr.retenidoCents, { strong: true, note: isr.exentoSalarioMinimo ? "exento por salario mínimo" : "" })}
    </tbody>
  </table>
  <table>
    <caption>IMSS · cuota obrera (LSS)</caption>
    <tbody>
      <tr><th scope="row">Salario Base de Cotización diario</th><td>${escapeHtml(formatMinor(sbc.diarioCents))}${sbc.capped ? " <small>(topado a 25 UMA)</small>" : ""}</td></tr>
      <tr><th scope="row">Base IMSS del periodo</th><td>${escapeHtml(formatMinor(sbc.baseCents))}</td></tr>
      ${imssRows}
      ${receiptMoneyRow("Total cuota obrera IMSS", imss.totalCents, { strong: true, note: imss.exentoSalarioMinimo ? "exenta por salario mínimo" : "" })}
    </tbody>
  </table>
  <table>
    <caption>Deducciones y neto</caption>
    <tbody>
      ${receiptMoneyRow("ISR a retener", deducciones.isrCents)}
      ${receiptMoneyRow("Cuota obrera IMSS", deducciones.imssCents)}
      ${otherRows}
      ${receiptMoneyRow("Total deducciones", deducciones.totalCents, { strong: true })}
      ${receiptMoneyRow("Neto a pagar", result?.netoCents, { strong: true })}
    </tbody>
  </table>
  ${warnings.length ? `<div><p><b>Avisos</b></p><ul>${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul></div>` : ""}
  <p><small>Generado localmente en ContaIA: ${escapeHtml(generatedAt)}. Revisa los importes con tu contador antes de usarlo.</small></p>
</section>`;
}

/**
 * CSV del recibo: un renglón por concepto (concepto, importe_mxn),
 * con el importe en decimal. Las exenciones y el prorrateo salen como
 * renglones separados; el subsidio se resta.
 */
export function buildPayrollCsv(result, { generatedAt = new Date().toISOString() } = {}) {
  const percepciones = result?.percepciones ?? {};
  const inputs = result?.inputs ?? {};
  const isr = isrOf(result);
  const imss = result?.imss ?? { breakdown: [] };
  const deducciones = result?.deducciones ?? {};
  const exenciones = exencionesOf(result);
  const dias = Number.isInteger(inputs.diasTrabajados) ? inputs.diasTrabajados : 30;
  const rows = [
    ["Sueldo base", centsToDecimal(percepciones.sueldoBaseCents)],
    ["Horas extras", centsToDecimal(percepciones.horasExtrasCents)],
    ["Prima vacacional", centsToDecimal(percepciones.primaVacacionalCents)],
    ["Total de percepciones", centsToDecimal(percepciones.totalCents)],
  ];
  if (exenciones.primaVacacionalCents > 0) rows.push(["Prima vacacional exenta", centsToDecimal(-exenciones.primaVacacionalCents)]);
  if (exenciones.horasExtrasCents > 0) rows.push(["Horas extras exentas", centsToDecimal(-exenciones.horasExtrasCents)]);
  rows.push(["Base gravable", centsToDecimal(result?.baseGravableCents)]);
  if (isr.prorrateoAplicado) {
    rows.push(["ISR determinado mensual (sin prorratear)", centsToDecimal(isr.determinadoMensualCents)]);
    rows.push([`ISR determinado prorrateado (${dias}/30.4, aproximación)`, centsToDecimal(isr.determinadoCents)]);
  } else {
    rows.push(["ISR determinado", centsToDecimal(isr.determinadoCents)]);
  }
  rows.push(["Subsidio para el empleo", centsToDecimal(-(isr.subsidioCents ?? 0))]);
  rows.push(["ISR a retener", centsToDecimal(isr.retenidoCents)]);
  for (const item of imss.breakdown ?? []) rows.push([item.label, centsToDecimal(item.amountCents)]);
  rows.push(["Total cuota obrera IMSS", centsToDecimal(imss.totalCents)]);
  for (const item of inputs.otrasDeducciones ?? []) rows.push([item.label, centsToDecimal(item.amountCents)]);
  rows.push(["Total deducciones", centsToDecimal(deducciones.totalCents)]);
  rows.push(["Neto a pagar", centsToDecimal(result?.netoCents)]);
  const metadata = [
    "# ContaIA — Recibo de nómina (cálculo local, no CFDI)",
    `# Periodo: ${dias} días trabajados · Tablas ISR/IMSS ${result?.tablesYear ?? 2026}`,
    `# Generado localmente: ${generatedAt}`,
  ];
  return `${metadata.join("\n")}\nconcepto,importe_mxn\n${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
}
