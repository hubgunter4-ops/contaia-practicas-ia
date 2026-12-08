import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createJournalCatalog } from "../src/journal/catalog.js";
import {
  RULE_GENERATOR_STORAGE_KEY,
  buildRuleProposal,
  clearRuleGeneratorState,
  confirmProposal,
  createRuleMetrics,
  describePattern,
  loadRuleGeneratorState,
  patternKeyForInvoice,
  recordRuleDecision,
  recordRuleGenerated,
  saveRuleGeneratorState,
  summarizeRuleMetrics,
  verifyLinesBalance,
} from "../src/journal/rule-generator.js";
import {
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";

function catalogWithTax(extraAccounts = []) {
  const catalog = createJournalCatalog("company-local");
  catalog.accounts.push(
    { accountId: "216-IVA-TRASLADADO", codeText: "216-IVA-TRASLADADO", name: "IVA trasladado", nature: "acreedora", parentAccountId: "", active: true, imputable: true, currencyCode: "MXN" },
    { accountId: "119-IVA-ACREDITABLE", codeText: "119-IVA-ACREDITABLE", name: "IVA acreditable", nature: "deudora", parentAccountId: "", active: true, imputable: true, currencyCode: "MXN" },
    ...extraAccounts,
  );
  return catalog;
}

const SALE = {
  uuid: "uuid-sale-1", tipo: "I", metodoPago: "PUE", moneda: "MXN",
  rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB",
  nombreEmisor: "Servicios Demo SA", nombreReceptor: "Cliente Demo SA",
  subtotal: 1000, descuento: 0, total: 1160, iva16: 160, iva8: 0, iva0: 0, ieps: 0, ivaRetenido: 0,
  conceptos: [{ claveProdServ: "84111506", descripcion: "Servicios de consultoría", importe: 1000, iva16: 160 }],
};

const PURCHASE = {
  ...SALE,
  uuid: "uuid-purchase-1",
  nombreEmisor: "Proveedor Demo SA",
  conceptos: [{ claveProdServ: "84111506", descripcion: "Servicios de consultoría", importe: 1000, iva16: 160 }],
};

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

test("la clave de patrón es estable y no expone RFC ni UUID", () => {
  const key = patternKeyForInvoice(SALE);
  assert.equal(key, patternKeyForInvoice({ ...SALE, uuid: "uuid-distinto" }));
  assert.doesNotMatch(key, /AAA010101AAA/);
  assert.doesNotMatch(key, /uuid-sale-1/);
  assert.notEqual(key, patternKeyForInvoice({ ...SALE, rfcEmisor: "CCC010101CCC" }));
  assert.notEqual(key, patternKeyForInvoice({ ...SALE, conceptos: [{ claveProdServ: "01010101", descripcion: "Otro concepto", importe: 1000, iva16: 160 }] }));
  assert.match(describePattern(SALE), /Factura de ingreso/);
  assert.match(describePattern(SALE), /IVA 16%/);
  assert.doesNotMatch(describePattern(SALE), /AAA010101AAA/);
  assert.doesNotMatch(describePattern(SALE), /uuid-sale-1/);
});

test("una venta con IVA propone Clientes contra Ventas e IVA trasladado y cuadra en centavos", () => {
  const { proposal, blocked } = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog: catalogWithTax(), businessRfc: "AAA010101AAA",
  });
  assert.equal(blocked, undefined);
  assert.equal(proposal.companySide, "issuer");
  assert.equal(proposal.debitAccountId, "105-CLIENTES");
  assert.equal(proposal.creditAccountId, "401-VENTAS");
  assert.equal(proposal.taxAccountId, "216-IVA-TRASLADADO");
  assert.equal(proposal.debitTotalCents, "116000");
  assert.equal(proposal.creditTotalCents, "116000");
  assert.equal(proposal.balanced, true);
  assert.equal(proposal.coverage, 100);
  assert.equal(proposal.lines.find((line) => line.accountId === "401-VENTAS").amountCents, "100000");
  assert.equal(proposal.lines.find((line) => line.accountId === "216-IVA-TRASLADADO").amountCents, "16000");
});

test("una compra propone Gastos contra Proveedores con IVA acreditable", () => {
  const { proposal } = buildRuleProposal({
    invoices: [PURCHASE], target: PURCHASE, catalog: catalogWithTax(), businessRfc: "BBB010101BBB",
  });
  assert.equal(proposal.companySide, "receiver");
  assert.equal(proposal.debitAccountId, "501-GASTOS");
  assert.equal(proposal.creditAccountId, "201-PROVEEDORES");
  assert.equal(proposal.taxAccountId, "119-IVA-ACREDITABLE");
  assert.equal(proposal.debitTotalCents, "116000");
  assert.equal(proposal.creditTotalCents, "116000");
});

test("sin cuenta de IVA en el catálogo la propuesta se bloquea con motivo claro", () => {
  const result = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog: createJournalCatalog("company-local"), businessRfc: "AAA010101AAA",
  });
  assert.equal(result.blocked, true);
  assert.equal(result.reason, "missing_tax_account");
  assert.match(result.message, /IVA trasladado/);
  assert.match(result.message, /Catálogo/);
});

test("sin papel de empresa confirmado no se genera propuesta", () => {
  const result = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog: catalogWithTax(),
  });
  assert.equal(result.blocked, true);
  assert.equal(result.reason, "missing_company_side");
});

test("un complemento de pago no genera regla", () => {
  const result = buildRuleProposal({
    invoices: [{ ...SALE, tipo: "P" }], target: { ...SALE, tipo: "P" }, catalog: catalogWithTax(), businessRfc: "AAA010101AAA",
  });
  assert.equal(result.blocked, true);
  assert.equal(result.reason, "unsupported_type");
});

test("una factura con importes inconsistentes no genera propuesta", () => {
  const result = buildRuleProposal({
    invoices: [{ ...SALE, total: 1000 }], target: { ...SALE, total: 1000 }, catalog: catalogWithTax(), businessRfc: "AAA010101AAA",
  });
  assert.equal(result.blocked, true);
  assert.equal(result.reason, "invoice_amounts_inconsistent");
});

test("la verificación de cuadre detecta Debe distinto de Haber", () => {
  assert.equal(verifyLinesBalance([
    { side: "debit", amountCents: "116000" },
    { side: "credit", amountCents: "100000" },
  ]).balanced, false);
  assert.equal(verifyLinesBalance([
    { side: "debit", amountCents: "116000" },
    { side: "credit", amountCents: "100000" },
    { side: "credit", amountCents: "16000" },
  ]).balanced, true);
});

test("confianza alta en patrón repetido confirmado y baja en concepto nuevo", () => {
  const catalog = catalogWithTax();
  const first = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  assert.ok(first.confidence <= 50, `concepto nuevo: ${first.confidence}`);
  const { rules } = confirmProposal([], first, { debitAccountId: first.debitAccountId, creditAccountId: first.creditAccountId });
  const second = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, confirmedRules: rules, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  assert.ok(second.confidence >= 80, `patrón confirmado: ${second.confidence}`);
  assert.equal(second.basedOnConfirmedRule, true);
});

test("la cobertura mide el lote actual", () => {
  const other = { ...SALE, uuid: "uuid-other", rfcEmisor: "CCC010101CCC", nombreEmisor: "Otro Emisor SA" };
  const { proposal } = buildRuleProposal({
    invoices: [SALE, SALE, SALE, other], target: SALE, catalog: catalogWithTax(), businessRfc: "AAA010101AAA",
  });
  assert.equal(proposal.coverage, 75);
  assert.equal(proposal.coverageCount, 3);
  assert.equal(proposal.batchCount, 4);
});

test("empate de cuentas candidatas marca la propuesta como ambigua y no elige sola", () => {
  const extra = { accountId: "106-OTROS-CLIENTES", codeText: "106-OTROS-CLIENTES", name: "Otros clientes", nature: "deudora", parentAccountId: "", active: true, imputable: true, currencyCode: "MXN" };
  const catalog = catalogWithTax([extra]);
  // Dos reglas confirmadas con el mismo concepto pero distinto emisor y
  // distinta cuenta de Cargo: ninguna es el patrón exacto del objetivo.
  const ruleA = { patternKey: "rule-pattern-v1|I|PUE|aaaa|84111506|servicios de consultoria|16|MXN", patternLabel: "A", conceptKey: "84111506|servicios de consultoria", tipo: "I", debitAccountId: "105-CLIENTES", creditAccountId: "401-VENTAS", reuseCount: 0 };
  const ruleB = { ...ruleA, patternKey: "rule-pattern-v1|I|PUE|bbbb|84111506|servicios de consultoria|16|MXN", debitAccountId: "106-OTROS-CLIENTES" };
  const target = { ...SALE, rfcEmisor: "DDD010101DDD", nombreEmisor: "Tercer Emisor SA" };
  const { proposal } = buildRuleProposal({
    invoices: [target], target, catalog, confirmedRules: [ruleA, ruleB], companySide: "issuer",
  });
  assert.equal(proposal.ambiguous, true);
  assert.equal(proposal.debitAccountId, "105-CLIENTES");
  assert.ok(proposal.candidates.debit.some((entry) => entry.accountId === "106-OTROS-CLIENTES"));
});

test("cargar el análisis no genera propuestas: solo el botón explícito", () => {
  resetJournalWorkspace();
  const catalog = catalogWithTax();
  journalState.catalog = catalog;
  journalState.businessRfc = "AAA010101AAA";
  // Fase 2 · la sección de reglas vive en Revisar y aprobar, no en
  // Fuentes (donde cae el render por defecto con fuentes sin borradores).
  journalState.activeTab = "review";
  const html = renderJournalWorkspace({ analysis: { facturas: [SALE] } });
  assert.equal(journalState.ruleGenerator.proposals.length, 0);
  assert.match(html, /data-rule-generate/);
  assert.match(html, /Solo se genera al pulsar/);
  assert.doesNotMatch(html, /journal-rule-proposal"/);
  const htmlAgain = renderJournalWorkspace({ analysis: { facturas: [SALE] } });
  assert.equal(journalState.ruleGenerator.proposals.length, 0);
  assert.equal(htmlAgain.includes("journal-rule-proposal\""), false);
});

test("la sección muestra estadísticas, reglas confirmadas y texto honesto", () => {
  resetJournalWorkspace();
  // Fase 2 · la sección de reglas vive en Revisar y aprobar.
  journalState.activeTab = "review";
  const html = renderJournalWorkspace({ analysis: { facturas: [SALE] } });
  assert.match(html, /Genera reglas cuando tú lo pides/);
  assert.match(html, /Precisión primera sugerencia/);
  assert.match(html, /No valida ante el SAT, no emite dictámenes/);
  assert.match(html, /solo en esta sesión/);
});

test("confirmar, editar y rechazar actualizan métricas y precisión de la primera sugerencia", () => {
  let metrics = createRuleMetrics();
  metrics = recordRuleGenerated(metrics, 2);
  const catalog = catalogWithTax();
  const first = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  const confirmed = confirmProposal([], first, { debitAccountId: first.debitAccountId, creditAccountId: first.creditAccountId });
  metrics = recordRuleDecision(metrics, { outcome: "confirmed", firstSuggestionKept: true, reused: confirmed.reused });
  const edited = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, confirmedRules: confirmed.rules, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  const second = confirmProposal(confirmed.rules, edited, { debitAccountId: "105-CLIENTES", creditAccountId: "501-GASTOS" });
  assert.equal(second.reused, false);
  metrics = recordRuleDecision(metrics, { outcome: "edited", firstSuggestionKept: false, reused: second.reused });
  metrics = recordRuleDecision(metrics, { outcome: "rejected" });
  const summary = summarizeRuleMetrics(metrics);
  assert.equal(summary.generated, 2);
  assert.equal(summary.confirmed, 1);
  assert.equal(summary.edited, 1);
  assert.equal(summary.rejected, 1);
  assert.equal(summary.firstSuggestionAccuracy, 50);
  assert.equal(summary.acceptanceRate, 67);
});

test("una regla confirmada sin cambios cuenta como reutilización", () => {
  const catalog = catalogWithTax();
  const proposal = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  const first = confirmProposal([], proposal, { debitAccountId: proposal.debitAccountId, creditAccountId: proposal.creditAccountId });
  assert.equal(first.rule.reuseCount, 0);
  assert.equal(first.reused, false);
  const again = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, confirmedRules: first.rules, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  assert.equal(again.basedOnConfirmedRule, true);
  const second = confirmProposal(first.rules, again, { debitAccountId: again.debitAccountId, creditAccountId: again.creditAccountId });
  assert.equal(second.reused, true);
  assert.equal(second.rule.reuseCount, 1);
});

test("el estado de reglas persiste en sesión y no se restaura para otra empresa", () => {
  const storage = memoryStorage();
  const catalog = catalogWithTax();
  const proposal = buildRuleProposal({
    invoices: [SALE], target: SALE, catalog, businessRfc: "AAA010101AAA", companySide: "issuer",
  }).proposal;
  const { rules } = confirmProposal([], proposal, { debitAccountId: proposal.debitAccountId, creditAccountId: proposal.creditAccountId });
  const metrics = recordRuleDecision(createRuleMetrics(), { outcome: "confirmed", firstSuggestionKept: true });
  assert.equal(saveRuleGeneratorState(storage, "company-a", { confirmedRules: rules, metrics }), true);
  assert.equal(storage.getItem(RULE_GENERATOR_STORAGE_KEY).includes("company-a"), true);
  const restored = loadRuleGeneratorState(storage, "company-a");
  assert.equal(restored.confirmedRules.length, 1);
  assert.equal(restored.metrics.confirmed, 1);
  assert.deepEqual(loadRuleGeneratorState(storage, "company-b"), { confirmedRules: [], metrics: createRuleMetrics() });
  assert.equal(clearRuleGeneratorState(storage), true);
  assert.equal(storage.getItem(RULE_GENERATOR_STORAGE_KEY), null);
});

test("la ficha de Pólizas explica el uso y los términos del generador de reglas", async () => {
  const { TOOL_DEFINITIONS } = await import("../src/tools/catalog.js");
  const accounting = TOOL_DEFINITIONS.find((tool) => tool.id === "accounting");
  assert.equal(accounting.availability, "local-review");
  assert.match(accounting.detail, /reglas de contabilización solo cuando tú lo pides/);
  assert.match(accounting.detail, /confianza, su cobertura del lote y su cuadre en centavos/);
  assert.match(accounting.detail, /se reutiliza como sugerencia en CFDI del mismo patrón para ese perfil/);
  assert.match(accounting.notDoes, /no genera reglas automáticamente/);
  assert.match(accounting.notDoes, /no contabiliza solo/);
  assert.match(accounting.notDoes, /no usa un modelo para decidir cuentas/);
  assert.match(accounting.notDoes, /no valida ante el SAT/);
  assert.doesNotMatch(accounting.notDoes, /guarda fuera de la sesión/);
  assert.ok(accounting.steps.some((step) => /Pulsa «Generar regla» solo cuando la necesites/.test(step)));
  assert.ok(accounting.steps.some((step) => /Confirma, rechaza o edita la regla/.test(step)));
  assert.match(accounting.verifies, /confianza, cobertura y cuadre/);
});

test("la ficha de Pólizas resalta la función Generar regla con otro color", async () => {
  const { TOOL_DEFINITIONS } = await import("../src/tools/catalog.js");
  const { renderToolFeatureSheet } = await import("../src/tools/panel.js");
  const accounting = TOOL_DEFINITIONS.find((tool) => tool.id === "accounting");
  assert.match(accounting.featureHighlight, /Nuevo · Generar regla: solo cuando tú lo pides/);
  const html = renderToolFeatureSheet(accounting);
  assert.match(html, /class="public-tool-feature-highlight"/);
  assert.match(html, /Generar regla: solo cuando tú lo pides/);
  // Solo Pólizas lleva resaltado: las demás fichas no heredan el recuadro.
  const { TOOL_DEFINITIONS: all } = await import("../src/tools/catalog.js");
  assert.equal(all.filter((tool) => tool.featureHighlight).length, 1);
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.public-tool-feature-highlight \{[^}]*color: #6d28d9/);
});
