// ContaIA · Nómina v1 — Calculadora mensual (Bloque 55).
//
// Flujo guiado en tres pasos (Datos → Percepciones → Resultado) con el
// motor exacto en centavos de ./engine.js. Solo cálculo local: no timbra
// recibos, no genera CFDI de nómina, no presenta nada ante el SAT ni el
// IMSS. No pide datos personales (sin nombre, RFC ni CURP): el borrador
// guarda solo los importes capturados y el último resultado.

import { renderToolGuidance, renderToolHeader } from "../tools/tool-shell.js";
import { downloadLocalArtifact } from "../diot/exporter.js";
import { formatMinor, normalizeMoney } from "../journal/money.js";
import { calculatePayroll } from "./engine.js";
import { buildPayrollCsv, buildPayrollReceipt } from "./receipt.js";

const STEPS = Object.freeze([
  Object.freeze({ id: "datos", number: "01", label: "Datos" }),
  Object.freeze({ id: "percepciones", number: "02", label: "Percepciones" }),
  Object.freeze({ id: "resultado", number: "03", label: "Resultado" }),
]);

const EXAMPLE_FORM = Object.freeze({
  salarioDiario: "500",
  salarioMensual: "",
  dias: "30",
  horasExtras: "1200",
  horasExtrasExenta: "0",
  primaVacacional: "0",
  primaVacacionalExenta: "0",
  otrasDeducciones: Object.freeze([]),
});

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));

function emptyForm() {
  return { salarioDiario: "", salarioMensual: "", dias: "30", horasExtras: "", horasExtrasExenta: "", primaVacacional: "", primaVacacionalExenta: "", otrasDeducciones: [] };
}

function emptyState() {
  return {
    activeStep: "datos",
    form: emptyForm(),
    result: null,
    errors: [],
    notice: "",
    error: "",
    exampleLoaded: false,
    savedAt: "",
  };
}

export const payrollState = emptyState();

export function resetPayrollWorkspace() {
  const next = emptyState();
  Object.assign(payrollState, next);
}

/** Aplica un borrador guardado (sesión o servidor) al estado. Devuelve true si aplicó algo. */
export function applySavedPayrollState(state, saved) {
  if (!saved || typeof saved !== "object") return false;
  const form = saved.form && typeof saved.form === "object" ? saved.form : {};
  payrollState.form = {
    salarioDiario: String(form.salarioDiario ?? ""),
    salarioMensual: String(form.salarioMensual ?? ""),
    dias: String(form.dias ?? "30"),
    horasExtras: String(form.horasExtras ?? ""),
    horasExtrasExenta: String(form.horasExtrasExenta ?? ""),
    primaVacacional: String(form.primaVacacional ?? ""),
    primaVacacionalExenta: String(form.primaVacacionalExenta ?? ""),
    otrasDeducciones: Array.isArray(form.otrasDeducciones)
      ? form.otrasDeducciones.map((item) => ({ label: String(item?.label ?? ""), amount: String(item?.amount ?? "") }))
      : [],
  };
  payrollState.result = saved.result && typeof saved.result === "object" ? saved.result : null;
  payrollState.exampleLoaded = Boolean(saved.exampleLoaded);
  payrollState.savedAt = typeof saved.savedAt === "string" ? saved.savedAt : "";
  payrollState.errors = [];
  payrollState.notice = payrollState.result ? "Borrador restaurado." : "";
  if (payrollState.result) payrollState.activeStep = "resultado";
  return true;
}

function moneyToCents(text) {
  const normalized = normalizeMoney(String(text ?? "").trim(), "MXN");
  if (!normalized || !/^-?\d+$/.test(normalized.minor)) return null;
  return Number(normalized.minor);
}

function collectInputs() {
  const form = payrollState.form;
  const errors = [];
  const parsed = { diasTrabajados: 30, horasExtrasCents: 0, horasExtrasExentasCents: 0, primaVacacionalCents: 0, primaVacacionalExentaCents: 0, otrasDeducciones: [] };
  const dailyText = String(form.salarioDiario ?? "").trim();
  const monthlyText = String(form.salarioMensual ?? "").trim();
  if (dailyText && monthlyText) errors.push("Captura el salario diario o el mensual, no los dos.");
  if (dailyText) {
    const cents = moneyToCents(dailyText);
    if (cents === null) errors.push("El salario diario no es un importe válido (ejemplo: 500 o 500.50).");
    else parsed.salarioDiarioCents = cents;
  }
  if (monthlyText) {
    const cents = moneyToCents(monthlyText);
    if (cents === null) errors.push("El salario mensual no es un importe válido (ejemplo: 15000 o 15000.50).");
    else parsed.salarioMensualCents = cents;
  }
  const days = Number(String(form.dias ?? "").trim());
  if (!Number.isInteger(days)) errors.push("Los días trabajados deben ser un entero entre 1 y 31.");
  else parsed.diasTrabajados = days;
  const extras = moneyToCents(form.horasExtras);
  if (String(form.horasExtras ?? "").trim() && extras === null) errors.push("Las horas extras no son un importe válido.");
  else parsed.horasExtrasCents = extras ?? 0;
  const extrasExentas = moneyToCents(form.horasExtrasExenta);
  if (String(form.horasExtrasExenta ?? "").trim() && extrasExentas === null) errors.push("La parte exenta de las horas extras no es un importe válido.");
  else parsed.horasExtrasExentasCents = extrasExentas ?? 0;
  const prima = moneyToCents(form.primaVacacional);
  if (String(form.primaVacacional ?? "").trim() && prima === null) errors.push("La prima vacacional no es un importe válido.");
  else parsed.primaVacacionalCents = prima ?? 0;
  const primaExenta = moneyToCents(form.primaVacacionalExenta);
  if (String(form.primaVacacionalExenta ?? "").trim() && primaExenta === null) errors.push("La parte exenta de la prima vacacional no es un importe válido.");
  else parsed.primaVacacionalExentaCents = primaExenta ?? 0;
  (form.otrasDeducciones || []).forEach((item, index) => {
    const label = String(item?.label ?? "").trim();
    const amountText = String(item?.amount ?? "").trim();
    if (!label && !amountText) return;
    const amountCents = moneyToCents(amountText);
    if (!label) { errors.push(`La deducción ${index + 1} necesita un concepto.`); return; }
    if (amountCents === null) { errors.push(`La deducción «${label}» no es un importe válido.`); return; }
    parsed.otrasDeducciones.push({ label, amountCents });
  });
  return { parsed, errors };
}

export function runPayrollCalculation() {
  const { parsed, errors } = collectInputs();
  if (errors.length > 0) {
    payrollState.errors = errors;
    payrollState.result = null;
    payrollState.error = errors[0];
    payrollState.notice = "";
    return false;
  }
  const outcome = calculatePayroll(parsed);
  if (!outcome.ok) {
    payrollState.errors = outcome.errors;
    payrollState.result = null;
    payrollState.error = outcome.errors[0] || "Revisa los datos capturados.";
    payrollState.notice = "";
    return false;
  }
  payrollState.result = outcome.result;
  payrollState.errors = [];
  payrollState.error = "";
  payrollState.notice = "Cálculo listo. Revisa el desglose antes de usarlo.";
  payrollState.activeStep = "resultado";
  return true;
}

function moneyRow(label, cents, { strong = false, note = "", tone = "" } = {}) {
  const rowClass = [strong ? "payroll-row-total" : "", tone ? `payroll-row-${tone}` : ""].filter(Boolean).join(" ");
  return `<tr class="${rowClass}"><th scope="row">${escapeHtml(label)}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</th><td>${escapeHtml(formatMinor(cents))}</td></tr>`;
}

function renderResult(result) {
  const { percepciones, exenciones, isr, imss, deducciones, netoCents, warnings, sbc } = result;
  const bracket = isr.bracket;
  const bracketLabel = `Renglón ${isr.bracketIndex + 1} de la tarifa mensual 2026`;
  const exencionesSafe = exenciones ?? { horasExtrasCents: 0, primaVacacionalCents: 0, totalCents: 0 };
  const prorrateoAplicado = isr.prorrateoAplicado === true;
  const determinadoMensualCents = Number.isInteger(isr.determinadoMensualCents) ? isr.determinadoMensualCents : isr.determinadoCents;
  const imssRows = imss.breakdown.map((item) => moneyRow(item.label, item.amountCents, { note: `${(item.ratePer100k / 1000).toFixed(3).replace(/\.?0+$/, "")} % sobre ${item.basis === "excess3Uma" ? "el excedente de 3 UMA" : "el SBC"}` })).join("");
  const otherRows = result.inputs.otrasDeducciones.map((item) => moneyRow(item.label, item.amountCents)).join("");
  return `<section class="payroll-result" aria-label="Resultado del cálculo">
    <h2>Resultado</h2>
    ${payrollState.exampleLoaded ? `<p class="payroll-example-badge">Ejemplo: cifras ficticias para probar el cálculo, no son de un trabajador real.</p>` : ""}
    <table class="payroll-table">
      <caption>Percepciones del periodo</caption>
      <tbody>
        ${moneyRow("Sueldo base", percepciones.sueldoBaseCents, { note: `${formatMinor(result.inputs.salarioDiarioCents)} diarios × ${result.inputs.diasTrabajados} días` })}
        ${moneyRow("Horas extras", percepciones.horasExtrasCents)}
        ${moneyRow("Prima vacacional", percepciones.primaVacacionalCents)}
        ${moneyRow("Total de percepciones", percepciones.totalCents, { strong: true, tone: "income" })}
      </tbody>
    </table>
    <table class="payroll-table">
      <caption>ISR · tarifa mensual 2026 (Art. 96 LISR)</caption>
      <tbody>
        <tr><th scope="row">Base gravable</th><td>${escapeHtml(formatMinor(result.baseGravableCents))}</td></tr>
        ${exencionesSafe.primaVacacionalCents > 0 ? moneyRow("Menos: prima vacacional exenta", -exencionesSafe.primaVacacionalCents, { note: "capturada por el usuario (LISR Art. 93 fracc. XIV)" }) : ""}
        ${exencionesSafe.horasExtrasCents > 0 ? moneyRow("Menos: horas extras exentas", -exencionesSafe.horasExtrasCents, { note: "capturada por el usuario (LISR Art. 93 fracc. I)" }) : ""}
        <tr><th scope="row">${escapeHtml(bracketLabel)}</th><td>${escapeHtml(formatMinor(bracket.fixedFeeCents))} + ${(bracket.ratePer100k / 1000).toFixed(2)} % sobre el excedente de ${escapeHtml(formatMinor(bracket.lowerCents))}</td></tr>
        ${prorrateoAplicado ? moneyRow("ISR determinado mensual (sin prorratear)", determinadoMensualCents) : ""}
        ${moneyRow(prorrateoAplicado ? `ISR determinado prorrateado (${result.inputs.diasTrabajados}/30.4, aproximación)` : "ISR determinado", isr.determinadoCents, { note: prorrateoAplicado ? "aproximación: el Anexo 8 publica tarifas por periodo" : "" })}
        ${moneyRow("Subsidio para el empleo", -isr.subsidioCents, { note: isr.subsidioCents > 0 ? "hasta $11,492.66 de base" : "sin derecho: base mayor a $11,492.66" })}
        ${moneyRow("ISR a retener", isr.retenidoCents, { strong: true, tone: "retention", note: isr.exentoSalarioMinimo ? "exento por salario mínimo" : "" })}
      </tbody>
    </table>
    <table class="payroll-table">
      <caption>IMSS · cuota obrera (LSS)</caption>
      <tbody>
        <tr><th scope="row">Salario Base de Cotización diario</th><td>${escapeHtml(formatMinor(sbc.diarioCents))}${sbc.capped ? " <small>(topado a 25 UMA)</small>" : ""}</td></tr>
        <tr><th scope="row">Base IMSS del periodo</th><td>${escapeHtml(formatMinor(sbc.baseCents))}</td></tr>
        ${imssRows}
        ${moneyRow("Total cuota obrera IMSS", imss.totalCents, { strong: true, tone: "retention", note: imss.exentoSalarioMinimo ? "exenta por salario mínimo" : "" })}
      </tbody>
    </table>
    <table class="payroll-table">
      <caption>Deducciones y neto</caption>
      <tbody>
        ${moneyRow("ISR a retener", deducciones.isrCents)}
        ${moneyRow("Cuota obrera IMSS", deducciones.imssCents)}
        ${otherRows}
        ${moneyRow("Total deducciones", deducciones.totalCents, { strong: true, tone: "retention" })}
        ${moneyRow("Neto a pagar", netoCents, { strong: true, tone: "net" })}
      </tbody>
    </table>
    ${warnings.length ? `<div class="payroll-warnings" role="status"><p><b>Avisos</b></p><ul>${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul></div>` : ""}
  </section>`;
}

function renderSteps() {
  return `<ol class="payroll-steps" aria-label="Pasos del cálculo">
    ${STEPS.map((step) => `<li><button type="button" class="payroll-step ${payrollState.activeStep === step.id ? "is-active" : ""}" data-payroll-step="${step.id}" aria-current="${payrollState.activeStep === step.id ? "step" : "false"}"><span>${step.number}</span> ${escapeHtml(step.label)}</button></li>`).join("")}
  </ol>`;
}

function renderDatosStep() {
  const form = payrollState.form;
  return `<section class="payroll-step-panel" aria-label="Datos del cálculo">
    <h2>Datos</h2>
    <p>Captura el salario de <b>un</b> trabajador. Usa el diario o el mensual, no los dos: el mensual se convierte a diario entre 30.4 días.</p>
    <div class="payroll-form-grid">
      <label>Salario diario (MXN)<input type="text" inputmode="decimal" name="salarioDiario" data-payroll-field="salarioDiario" value="${escapeHtml(form.salarioDiario)}" placeholder="500" autocomplete="off" /></label>
      <label>Salario mensual (MXN)<input type="text" inputmode="decimal" name="salarioMensual" data-payroll-field="salarioMensual" value="${escapeHtml(form.salarioMensual)}" placeholder="15200" autocomplete="off" /></label>
      <label>Días trabajados<input type="number" name="dias" data-payroll-field="dias" value="${escapeHtml(form.dias)}" min="1" max="31" step="1" /></label>
    </div>
    <div class="payroll-actions">
      <button type="button" class="button button-primary" data-payroll-next="percepciones">Continuar a percepciones <span aria-hidden="true">→</span></button>
      <button type="button" class="button button-quiet" data-payroll-example>Cargar ejemplo</button>
    </div>
  </section>`;
}

function renderPercepcionesStep() {
  const form = payrollState.form;
  const deductions = form.otrasDeducciones || [];
  return `<section class="payroll-step-panel" aria-label="Percepciones y deducciones">
    <h2>Percepciones y deducciones</h2>
    <p>Sin exenciones capturadas, todo lo de aquí se trata como gravado. Si parte de la prima vacacional o de las horas extras está exenta, captura ese importe (LISR Art. 93 fraccs. I y XIV): el motor lo resta de la base gravable, pero no calcula los topes de ley, así que confirma el importe exento con tu contador.</p>
    <div class="payroll-form-grid">
      <label>Horas extras (MXN)<input type="text" inputmode="decimal" name="horasExtras" data-payroll-field="horasExtras" value="${escapeHtml(form.horasExtras)}" placeholder="0" autocomplete="off" /></label>
      <label>Parte exenta de las horas extras (MXN)<input type="text" inputmode="decimal" name="horasExtrasExenta" data-payroll-field="horasExtrasExenta" value="${escapeHtml(form.horasExtrasExenta ?? "")}" placeholder="0" autocomplete="off" /></label>
      <label>Prima vacacional (MXN)<input type="text" inputmode="decimal" name="primaVacacional" data-payroll-field="primaVacacional" value="${escapeHtml(form.primaVacacional)}" placeholder="0" autocomplete="off" /></label>
      <label>Parte exenta de la prima vacacional (MXN)<input type="text" inputmode="decimal" name="primaVacacionalExenta" data-payroll-field="primaVacacionalExenta" value="${escapeHtml(form.primaVacacionalExenta ?? "")}" placeholder="0" autocomplete="off" /></label>
    </div>
    <fieldset class="payroll-deductions">
      <legend>Otras deducciones (opcional)</legend>
      ${deductions.length === 0 ? `<p class="payroll-empty">Sin otras deducciones. Puedes agregar préstamos, descuentos u otros conceptos.</p>` : ""}
      ${deductions.map((item, index) => `<div class="payroll-deduction-row">
        <label>Concepto<input type="text" data-payroll-deduction="label" data-payroll-deduction-index="${index}" value="${escapeHtml(item.label)}" placeholder="Préstamo" maxlength="120" /></label>
        <label>Importe (MXN)<input type="text" inputmode="decimal" data-payroll-deduction="amount" data-payroll-deduction-index="${index}" value="${escapeHtml(item.amount)}" placeholder="0" autocomplete="off" /></label>
        <button type="button" class="button button-quiet" data-payroll-deduction-remove="${index}">Quitar</button>
      </div>`).join("")}
      <button type="button" class="button button-quiet" data-payroll-deduction-add>Agregar deducción</button>
    </fieldset>
    <div class="payroll-actions">
      <button type="button" class="button button-quiet" data-payroll-next="datos">← Volver a datos</button>
      <button type="submit" class="button button-primary">Calcular nómina</button>
    </div>
  </section>`;
}

export function renderPayrollWorkspace({ hasSession = false } = {}) {
  const saveLine = hasSession
    ? "El borrador se guarda en tu cuenta y se conserva al volver a entrar."
    : "Sin sesión: el borrador solo vive en esta pestaña.";
  return `${renderToolHeader({
    id: "payroll",
    eyebrow: "PASO 7 · NÓMINA",
    title: "Nómina",
    description: "Calcula el neto mensual: ISR con la tarifa 2026, subsidio para el empleo y cuota obrera IMSS. Solo cálculo: no timbra recibos ni genera CFDI de nómina.",
    statusLabel: "Revisión local",
    statusKind: "info",
  })}
  ${renderToolGuidance({
    state: "Revisión local",
    nextStep: payrollState.result ? "Revisa el desglose y verifica los importes con tu contador antes de usarlo." : "Captura el salario y calcula; el desglose muestra cada retención.",
    pending: ["No timbra recibos", "No genera CFDI de nómina", "No presenta nada ante el SAT ni el IMSS"],
    boundary: `Solo cálculo local con las tablas públicas 2026 (ISR, subsidio y cuotas obreras IMSS). No se guardan nombres, RFC ni CURP. ${saveLine}`,
    tone: "info",
  })}
  <form class="payroll-workspace" data-payroll-form novalidate>
    ${renderSteps()}
    ${payrollState.error ? `<p class="payroll-issue is-error" role="alert">${escapeHtml(payrollState.error)}</p>` : ""}
    ${payrollState.errors.length > 1 ? `<ul class="payroll-issue-list">${payrollState.errors.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
    ${payrollState.notice ? `<p class="payroll-notice" role="status">${escapeHtml(payrollState.notice)}</p>` : ""}
    ${payrollState.activeStep === "datos" ? renderDatosStep() : ""}
    ${payrollState.activeStep === "percepciones" ? renderPercepcionesStep() : ""}
    ${payrollState.activeStep === "resultado" ? (payrollState.result ? `${renderResult(payrollState.result)}${buildPayrollReceipt(payrollState.result)}` : `<p class="payroll-empty">Aún no hay cálculo. Captura los datos y pulsa «Calcular nómina».</p>`) : ""}
    ${payrollState.activeStep === "resultado" && payrollState.result ? `<div class="payroll-actions">
      <button type="button" class="button button-quiet" data-payroll-print>Imprimir recibo</button>
      <button type="button" class="button button-quiet" data-payroll-download-csv>Descargar CSV</button>
      <button type="button" class="button button-quiet" data-payroll-next="datos">Nuevo cálculo</button>
      <button type="button" class="button button-quiet" data-payroll-discard>Descartar borrador</button>
    </div>` : ""}
    <p class="payroll-save-line">${escapeHtml(saveLine)}${payrollState.savedAt ? ` Último borrador guardado: ${escapeHtml(payrollState.savedAt)}.` : ""}</p>
  </form>`;
}

export function bindPayrollWorkspace(host, { onUpdate = () => {}, onDiscard = () => {}, cleanupScope = null } = {}) {
  const listen = (type, handler) => cleanupScope?.addEventListener(host, type, handler) || host.addEventListener(type, handler);
  listen("input", (event) => {
    const field = event.target.closest?.("[data-payroll-field]");
    if (field) { payrollState.form[field.dataset.payrollField] = field.value; payrollState.exampleLoaded = false; return; }
    const deduction = event.target.closest?.("[data-payroll-deduction]");
    if (deduction) {
      const index = Number(deduction.dataset.payrollDeductionIndex);
      const list = payrollState.form.otrasDeducciones || [];
      if (Number.isInteger(index) && list[index]) list[index][deduction.dataset.payrollDeduction] = deduction.value;
      payrollState.exampleLoaded = false;
    }
  });
  listen("change", (event) => {
    const field = event.target.closest?.("[data-payroll-field]");
    if (field) { payrollState.form[field.dataset.payrollField] = field.value; onUpdate(); return; }
    const deduction = event.target.closest?.("[data-payroll-deduction]");
    if (deduction) onUpdate();
  });
  listen("click", (event) => {
    const step = event.target.closest("[data-payroll-step]");
    if (step) { payrollState.activeStep = step.dataset.payrollStep; onUpdate(); return; }
    const next = event.target.closest("[data-payroll-next]");
    if (next) { payrollState.activeStep = next.dataset.payrollNext; onUpdate(); return; }
    if (event.target.closest("[data-payroll-example]")) {
      payrollState.form = { ...EXAMPLE_FORM, otrasDeducciones: [] };
      payrollState.exampleLoaded = true;
      payrollState.result = null;
      payrollState.errors = [];
      payrollState.error = "";
      payrollState.notice = "Ejemplo cargado: cifras ficticias. Pulsa «Calcular nómina» para ver el desglose.";
      payrollState.activeStep = "percepciones";
      onUpdate();
      return;
    }
    if (event.target.closest("[data-payroll-deduction-add]")) {
      payrollState.form.otrasDeducciones = [...(payrollState.form.otrasDeducciones || []), { label: "", amount: "" }];
      onUpdate();
      return;
    }
    const remove = event.target.closest("[data-payroll-deduction-remove]");
    if (remove) {
      const index = Number(remove.dataset.payrollDeductionRemove);
      payrollState.form.otrasDeducciones = (payrollState.form.otrasDeducciones || []).filter((_, i) => i !== index);
      onUpdate();
      return;
    }
    if (event.target.closest("[data-payroll-discard]")) { onDiscard(); return; }
    if (event.target.closest("[data-payroll-print]")) {
      if (typeof window !== "undefined" && typeof window.print === "function") window.print();
      return;
    }
    if (event.target.closest("[data-payroll-download-csv]")) {
      if (payrollState.result) {
        downloadLocalArtifact({ content: buildPayrollCsv(payrollState.result), type: "text/csv;charset=utf-8", filename: "recibo-nomina.csv" });
      }
      return;
    }
  });
  listen("submit", (event) => {
    const form = event.target.closest("[data-payroll-form]");
    if (!form) return;
    event.preventDefault();
    runPayrollCalculation();
    onUpdate();
  });
}
