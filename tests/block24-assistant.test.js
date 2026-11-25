import test from "node:test";
import assert from "node:assert/strict";
import { createCfdiAiOrchestrator } from "../src/cfdi/ai/cfdi-ai-orchestrator.js";
import { createCfdiToolRegistry, isValidBusinessRfc, deriveBusinessRfc, buildCfdiExplanation } from "../src/cfdi/ai/cfdi-tools.js";
import { routeCfdiIntent } from "../src/cfdi/ai/intent-router.js";
import { toolById } from "../src/tools/catalog.js";
import { cfdiAiChoicePrompt, cfdiState } from "../src/cfdi/workspace.js";

function analysisFixture({ invoices } = {}) {
  const list = invoices || [
    { uuid: "invoice-1", tipo: "I", fecha: "2026-10-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN", total: 1160, taxRates: ["16"], baseIva16: 1000, iva16: 160 },
    { uuid: "invoice-2", tipo: "I", fecha: "2026-10-02", rfcEmisor: "AAA010101AAA", rfcReceptor: "CCC010101CCC", moneda: "MXN", total: 580, taxRates: ["0"], baseIva0: 580, iva0: 0 },
  ];
  return {
    facturas: list,
    pagos: [],
    conceptos: [],
    summary: {
      invoiceCount: list.length,
      paymentCount: 0,
      conceptCount: 0,
      matchedPayments: 0,
      unmatchedPayments: 0,
      duplicateUuids: 0,
      balanceAlerts: 0,
      missingInvoiceReferences: 0,
      overpaidLinks: 0,
      totalsByCurrency: [{ currency: "MXN", invoiced: list.reduce((sum, item) => sum + item.total, 0), paid: 0, remaining: 0 }],
      alerts: [],
    },
  };
}

function registryFor(analysis) {
  return createCfdiToolRegistry({ getAnalysis: (reference) => reference === "analysis:current" ? analysis : null });
}

function orchestratorFor(analysis, extra = {}) {
  return createCfdiAiOrchestrator({
    toolRegistry: registryFor(analysis),
    epochProvider: () => 5,
    requestIdFactory: () => "ai:test-block24",
    ...extra,
  });
}

function runRequest(orchestrator, message, extra = {}) {
  return orchestrator.run({
    message,
    analysisRef: "analysis:current",
    explicitUserAction: true,
    sessionEpoch: 5,
    ...extra,
  });
}

test("Bloque 24: el validador de RFC acepta 12 y 13 caracteres con formato y rechaza lo demás", () => {
  assert.equal(isValidBusinessRfc("AAA010101AAA"), true);
  assert.equal(isValidBusinessRfc("AAAA010101AAA"), true);
  assert.equal(isValidBusinessRfc("aaa010101aaa"), true);
  assert.equal(isValidBusinessRfc("ABC"), false);
  assert.equal(isValidBusinessRfc("AAA010101AA"), false);
  assert.equal(isValidBusinessRfc("AAA010101AAAA"), false);
  assert.equal(isValidBusinessRfc("AAA-010101AAA"), false);
  assert.equal(isValidBusinessRfc(""), false);
  assert.equal(isValidBusinessRfc(null), false);
});

test("Bloque 24: el RFC se deriva cuando el análisis trae un único emisor o receptor", () => {
  const singleEmitter = deriveBusinessRfc(analysisFixture());
  assert.equal(singleEmitter.rfc, "AAA010101AAA");
  assert.equal(singleEmitter.source, "emitter");
  const singleReceiver = deriveBusinessRfc(analysisFixture({
    invoices: [
      { uuid: "i1", tipo: "I", rfcEmisor: "AAA010101AAA", rfcReceptor: "ZZZ010101ZZZ", moneda: "MXN" },
      { uuid: "i2", tipo: "I", rfcEmisor: "BBB010101BBB", rfcReceptor: "ZZZ010101ZZZ", moneda: "MXN" },
    ],
  }));
  assert.equal(singleReceiver.rfc, "ZZZ010101ZZZ");
  assert.equal(singleReceiver.source, "receiver");
  const ambiguous = deriveBusinessRfc(analysisFixture({
    invoices: [
      { uuid: "i1", tipo: "I", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN" },
      { uuid: "i2", tipo: "I", rfcEmisor: "BBB010101BBB", rfcReceptor: "AAA010101AAA", moneda: "MXN" },
    ],
  }));
  assert.equal(ambiguous.rfc, "");
  assert.ok(ambiguous.candidates.length >= 2);
});

test("Bloque 24: tax_report usa el RFC del análisis sin preguntar cuando es único", async () => {
  const orchestrator = orchestratorFor(analysisFixture());
  const result = await runRequest(orchestrator, "Separa ventas y compras por IVA");
  assert.equal(result.status, "completed");
  assert.equal(result.artifact.schemaVersion, "cfdi-tax-report-v1");
  assert.equal(result.artifact.businessRfc, "AAA010101AAA");
  assert.equal(result.artifact.sales.invoiceCount, 2);
  assert.equal(result.artifact.purchases.invoiceCount, 0);
});

test("Bloque 24: tax_report pide el RFC en el chat cuando el análisis no lo identifica", async () => {
  const ambiguous = analysisFixture({
    invoices: [
      { uuid: "i1", tipo: "I", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB", moneda: "MXN", total: 1160 },
      { uuid: "i2", tipo: "I", rfcEmisor: "BBB010101BBB", rfcReceptor: "AAA010101AAA", moneda: "MXN", total: 580 },
    ],
  });
  const orchestrator = orchestratorFor(ambiguous);
  const asked = await runRequest(orchestrator, "Separa ventas y compras por IVA");
  assert.equal(asked.status, "needs_input");
  assert.equal(asked.missingInput, "businessRfc");
  assert.ok(asked.nextActions.some((item) => item.id === "generate_tax_report"));
  const answered = await runRequest(orchestrator, "Separa ventas y compras por IVA", { toolInput: { businessRfc: "AAA010101AAA" } });
  assert.equal(answered.status, "completed");
  assert.equal(answered.artifact.sales.invoiceCount, 1);
  assert.equal(answered.artifact.purchases.invoiceCount, 1);
});

test("Bloque 24: tax_report rechaza un RFC con formato inválido y vuelve a pedirlo", async () => {
  const orchestrator = orchestratorFor(analysisFixture());
  const result = await runRequest(orchestrator, "Separa ventas y compras por IVA", { toolInput: { businessRfc: "ABC" } });
  assert.equal(result.status, "needs_input");
  assert.equal(result.missingInput, "businessRfc");
  assert.equal(result.error.code, "business_rfc_invalid");
});

test("Bloque 24: explain_result explica el último análisis en lenguaje claro", async () => {
  const withAlert = analysisFixture();
  withAlert.summary.alerts = [{ code: "duplicate_uuid", count: 1, severity: "review" }];
  const orchestrator = orchestratorFor(withAlert);
  const result = await runRequest(orchestrator, "Explica este resultado");
  assert.equal(result.status, "completed");
  assert.equal(result.artifact.schemaVersion, "cfdi-explanation-v1");
  const text = result.artifact.lines.map((line) => line.text).join(" ");
  assert.match(text, /2 comprobante/);
  assert.match(text, /IVA trasladado al 16%: 160\.00/);
  assert.match(text, /UUID de factura repetido/);
  assert.match(text, /requiere revisión humana/);
  assert.ok(result.artifact.lines.every((line) => typeof line.text === "string" && line.text.length > 0));
});

test("Bloque 24: explain_result sin análisis pide analizar un CFDI primero", async () => {
  const orchestrator = orchestratorFor(null);
  const result = await runRequest(orchestrator, "Explica este resultado");
  assert.equal(result.status, "needs_input");
  assert.ok(result.nextActions.some((item) => item.id === "open_cfdi"));
  assert.ok(result.nextActions.some((item) => item.id === "ask_nora"));
});

test("Bloque 24: tax_report sin análisis pide analizar un CFDI primero", async () => {
  const orchestrator = orchestratorFor(null);
  const result = await runRequest(orchestrator, "Separa ventas y compras por IVA");
  assert.equal(result.status, "needs_input");
  assert.ok(result.nextActions.some((item) => item.id === "open_cfdi"));
});

test("Bloque 24: la consulta ambigua expone los candidatos como opciones elegibles", async () => {
  const orchestrator = orchestratorFor(analysisFixture());
  const result = await runRequest(orchestrator, "Muéstrame las alertas de pagos");
  assert.equal(result.status, "needs_input");
  assert.equal(result.intent.id, "ambiguous");
  assert.deepEqual(result.nextActions.map((item) => item.id), ["cfdi.alerts", "cfdi.payment_review"]);
  assert.ok(result.nextActions.every((item) => item.requiresExplicitUserAction));
  assert.equal(cfdiAiChoicePrompt("cfdi.alerts"), "Muéstrame las alertas del análisis");
  assert.equal(cfdiAiChoicePrompt("cfdi.payment_review"), "Revisa los pagos y complementos");
  assert.equal(cfdiAiChoicePrompt("cfdi.tax_report"), "Separa ventas y compras por IVA");
  assert.equal(cfdiAiChoicePrompt("cfdi.explain_result"), "Explica este resultado");
  assert.equal(cfdiAiChoicePrompt("cfdi.no_existe"), "");
  assert.equal(routeCfdiIntent("Muéstrame las alertas de pagos").status, "ambiguous");
});

test("Bloque 24: el fallo del planner deja acciones útiles, nunca vacío", async () => {
  const orchestrator = orchestratorFor(analysisFixture(), {
    plannerAdapter: async () => { throw new Error("El planner no respondió."); },
  });
  const result = await runRequest(orchestrator, "¿Qué vista puede ayudarme a revisar el estado general?");
  assert.equal(result.status, "needs_input");
  assert.ok(result.nextActions.some((item) => item.id === "open_alerts"));
  assert.ok(result.nextActions.some((item) => item.id === "ask_nora"));
  assert.ok(result.nextActions.length >= 2);
});

test("Bloque 24: el planner cubre tax_report sin recibir ni imponer el RFC", async () => {
  const orchestrator = orchestratorFor(analysisFixture(), {
    plannerAdapter: async () => ({ intent: "cfdi.tax_report", toolId: "cfdi.tax_report", arguments: { businessRfc: "ZZZ010101ZZZ" }, missing: [], requiresExplicitUserAction: true, humanReviewRequired: true }),
  });
  const result = await runRequest(orchestrator, "Necesito organizar la información fiscal de mi negocio para el contador");
  assert.equal(result.status, "completed");
  assert.equal(result.intent.source, "planner_json");
  assert.equal(result.artifact.schemaVersion, "cfdi-tax-report-v1");
  assert.equal(result.artifact.businessRfc, "AAA010101AAA");
});

test("Bloque 24: la explicación local no incluye identificadores fiscales", () => {
  const explanation = buildCfdiExplanation(analysisFixture());
  assert.equal(explanation.schemaVersion, "cfdi-explanation-v1");
  assert.doesNotMatch(JSON.stringify(explanation), /AAA010101AAA|invoice-1|rfcEmisor/i);
});

test("Bloque 24: el estado del chat guarda la pregunta pendiente del RFC", () => {
  assert.equal(typeof cfdiState.aiRfcQuery, "string");
  assert.equal(typeof cfdiState.aiRfcValue, "string");
  assert.equal(typeof cfdiState.aiRfcError, "string");
});

test("Bloque 24: la ficha DIOT dice que no presenta ni valida ante el SAT", () => {
  assert.match(toolById("diot").notDoes, /No presenta declaraciones ni valida el archivo ante el SAT/);
  assert.doesNotMatch(toolById("diot").notDoes, /guarda fuera de la sesión/);
});
