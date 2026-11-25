import test from "node:test";
import assert from "node:assert/strict";
import {
  noraPropose,
  parseNoraProposal,
  rowsFromCfdiAnalysis,
  rowsFromJournalDrafts,
  rowsFromLedgerEntries,
  rowsFromReconciliationResults,
} from "../src/tablas-hibrido/table.js";
import {
  bindTablasHibridoWorkspace,
  deriveTablasHibrido,
  isNoraProposalValid,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

// Fuentes realistas por plantilla: CFDI con RFC/UUID, borradores de pólizas
// con debe/haber, resultados de conciliación con banco/total y asientos de
// libro diario con debe/haber y saldo corrido.
function sourceRows({ cfdi = true, conciliacion = true, polizas = true, libro = true } = {}) {
  return {
    cfdi: cfdi ? rowsFromCfdiAnalysis({
      facturas: [{
        fecha: "2026-01-05", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB010101BBB",
        uuid: "123e4567-e89b-12d3-a456-426614174000",
        subtotal: 10000, iva16: 1600, total: 11600, formaPagoCode: "03",
      }],
    }) : [],
    conciliacion: conciliacion ? rowsFromReconciliationResults([{
      dateIso: "2026-01-05", description: "Depósito venta mostrador",
      signedAmountCents: 1160000, candidates: [{ amountCents: 1160000 }],
    }]) : [],
    polizas: polizas ? rowsFromJournalDrafts([{
      createdAt: "2026-01-05", period: "2026-01",
      lines: [
        { amount: { minor: "1000000", scale: 2 }, side: "debit", concept: "Venta mostrador", accountId: "4000" },
        { amount: { minor: "1000000", scale: 2 }, side: "credit", concept: "Venta mostrador", accountId: "1000" },
      ],
    }]) : [],
    libro: libro ? rowsFromLedgerEntries([{
      date: "2026-01-05", period: "2026-01", concept: "Venta mostrador",
      lines: [
        { amountText: "10000", side: "debit", concept: "Venta mostrador", accountId: "1000" },
        { amountText: "10000", side: "credit", concept: "Venta mostrador", accountId: "4000" },
      ],
    }]) : [],
  };
}

function deriveWith(activeTemplate, rows) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = activeTemplate;
  return deriveTablasHibrido({ sourceRows: rows, profiles: [], selectedProfileId: "" });
}

test("nora: pedir Pólizas estando en CFDI es válido si hay borradores de pólizas", () => {
  const derived = deriveWith("cfdi", sourceRows());
  const proposal = noraPropose("pólizas del mes con debe y haber");
  assert.equal(proposal.tpl, "polizas");
  assert.equal(isNoraProposalValid(proposal, derived), true);
});

test("nora: pedir Conciliación estando en CFDI es válido si hay resultados de conciliación", () => {
  const derived = deriveWith("cfdi", sourceRows());
  const proposal = noraPropose("conciliar banco contra cfdi");
  assert.equal(proposal.tpl, "conciliacion");
  assert.equal(isNoraProposalValid(proposal, derived), true);
});

test("nora: pedir Libro diario estando en CFDI es válido si hay asientos", () => {
  const derived = deriveWith("cfdi", sourceRows());
  const proposal = noraPropose("libro diario con saldo corrido");
  assert.equal(proposal.tpl, "libro");
  assert.equal(isNoraProposalValid(proposal, derived), true);
});

test("nora: pedir CFDI estando en Pólizas es válido si hay CFDI", () => {
  const derived = deriveWith("polizas", sourceRows());
  const proposal = noraPropose("desglose de iva");
  assert.equal(proposal.tpl, "cfdi");
  assert.equal(isNoraProposalValid(proposal, derived), true);
});

test("nora: pedir Pólizas sigue siendo inválido sin borradores de pólizas", () => {
  const derived = deriveWith("cfdi", sourceRows({ polizas: false }));
  assert.equal(isNoraProposalValid(noraPropose("pólizas del mes"), derived), false);
});

test("nora: pedir Conciliación y Libro sigue siendo inválido sin sus fuentes", () => {
  const derived = deriveWith("cfdi", sourceRows({ conciliacion: false, libro: false }));
  assert.equal(isNoraProposalValid(noraPropose("conciliar banco"), derived), false);
  assert.equal(isNoraProposalValid(noraPropose("libro diario"), derived), false);
});

test("nora: la propuesta JSON del asistente se valida contra la fuente destino", () => {
  const json = JSON.stringify({
    tpl: "polizas",
    cols: ["fecha", "cuenta", "concepto", "debe", "haber"],
    why: ["Pólizas del mes"],
  });
  const proposal = parseNoraProposal(`\`\`\`json\n${json}\n\`\`\``);
  assert.ok(proposal);
  assert.equal(isNoraProposalValid(proposal, deriveWith("cfdi", sourceRows())), true);
  assert.equal(isNoraProposalValid(proposal, deriveWith("cfdi", sourceRows({ polizas: false }))), false);
});

test("nora: una columna ajena a la plantilla y a su fuente sigue siendo inválida", () => {
  const derived = deriveWith("cfdi", sourceRows());
  // "banco" no es columna de la plantilla CFDI ni está en las filas CFDI.
  assert.equal(isNoraProposalValid({ tpl: "cfdi", cols: ["fecha", "banco"] }, derived), false);
});

test("nora: plantilla desconocida o derived sin uploadedByTemplate es inválida", () => {
  const derived = deriveWith("cfdi", sourceRows());
  assert.equal(isNoraProposalValid({ tpl: "inexistente", cols: ["fecha"] }, derived), false);
  assert.equal(isNoraProposalValid({ tpl: "cfdi", cols: ["fecha"] }, {}), false);
});

// La ruta del asistente real (syncPendingProposal) se ejerce vía render: el
// último mensaje del asistente con la propuesta JSON se parsea y se muestra
// "Aplicar propuesta" solo si la propuesta es válida contra su fuente.
test("nora: el render muestra Aplicar propuesta para Pólizas con borradores estando en CFDI", () => {
  const rows = sourceRows();
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  tablasHibridoState.assistant.messages = [{
    role: "assistant",
    text: JSON.stringify({ tpl: "polizas", cols: ["fecha", "cuenta", "concepto", "debe", "haber"], why: [] }),
  }];
  const html = renderTablasHibridoWorkspace({ sourceRows: rows, profiles: [], selectedProfileId: "" });
  assert.ok(html.includes("Aplicar propuesta"));
  assert.ok(!html.includes("no coincide con los campos"));
  resetTablasHibridoWorkspace();
});

test("nora: el render muestra el error cuando la propuesta no coincide con su propia fuente", () => {
  const rows = sourceRows({ polizas: false });
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  tablasHibridoState.assistant.messages = [{
    role: "assistant",
    text: JSON.stringify({ tpl: "polizas", cols: ["fecha", "cuenta", "concepto", "debe", "haber"], why: [] }),
  }];
  const html = renderTablasHibridoWorkspace({ sourceRows: rows, profiles: [], selectedProfileId: "" });
  assert.ok(html.includes("La propuesta no coincide con los campos de la fuente de esa plantilla"));
  assert.ok(!html.includes("Aplicar propuesta"));
  resetTablasHibridoWorkspace();
});

// La ruta local (propose sin onAssistantSend) se ejerce vía bind con un host
// falso: el submit del formulario de Nora propone Pólizas estando en CFDI.
test("nora: el submit local propone Pólizas válidas estando en CFDI con borradores", () => {
  const rows = sourceRows();
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: (selector) => (selector === "[data-th-nora-input]" ? { value: "pólizas del mes con debe y haber" } : null),
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    getContext: () => ({ sourceRows: rows, profiles: [], selectedProfileId: "" }),
  });
  // En Node no existe Element global; el handler usa `instanceof Element`.
  class FakeElement { closest() { return {}; } }
  globalThis.Element = FakeElement;
  try {
    handlers.submit({ target: new FakeElement(), preventDefault: () => {} });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.equal(tablasHibridoState.pendingProposal?.tpl, "polizas");
  assert.equal(tablasHibridoState.pendingProposal?.valid, true);
  resetTablasHibridoWorkspace();
});

test("nora: el submit local rechaza Pólizas sin borradores", () => {
  const rows = sourceRows({ polizas: false });
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: (selector) => (selector === "[data-th-nora-input]" ? { value: "pólizas del mes" } : null),
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    getContext: () => ({ sourceRows: rows, profiles: [], selectedProfileId: "" }),
  });
  class FakeElement { closest() { return {}; } }
  globalThis.Element = FakeElement;
  try {
    handlers.submit({ target: new FakeElement(), preventDefault: () => {} });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.equal(tablasHibridoState.pendingProposal?.tpl, "polizas");
  assert.equal(tablasHibridoState.pendingProposal?.valid, false);
  resetTablasHibridoWorkspace();
});
