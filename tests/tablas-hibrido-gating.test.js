import test from "node:test";
import assert from "node:assert/strict";
import {
  rowsFromCfdiAnalysis,
  rowsFromJournalDrafts,
  rowsFromLedgerEntries,
  rowsFromReconciliationResults,
} from "../src/tablas-hibrido/table.js";
import {
  bindTablasHibridoWorkspace,
  missingTemplateFields,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
  templateButtonReason,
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

function renderWith(rows) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  const html = renderTablasHibridoWorkspace({ sourceRows: rows, profiles: [], selectedProfileId: "" });
  resetTablasHibridoWorkspace();
  return html;
}

// Extrae la etiqueta <button ...> de una plantilla del HTML renderizado.
function buttonTag(html, tpl) {
  const match = new RegExp(`<button[^>]*data-th-tpl="${tpl}"[^>]*>`).exec(html);
  return match ? match[0] : null;
}

function buttonReason(html, tpl) {
  const match = new RegExp(`<button[^>]*data-th-tpl="${tpl}"[^>]*>([\\s\\S]*?)</button>`).exec(html);
  if (!match) return null;
  const reason = /class="th-tpl-reason">([^<]*)</.exec(match[1]);
  return reason ? reason[1] : "";
}

const EMPTY = { cfdi: [], conciliacion: [], polizas: [], libro: [] };

test("gating: con fuentes vacías los 5 botones se renderizan y 4 están deshabilitados con motivo", () => {
  const html = renderWith(EMPTY);
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.ok(buttonTag(html, tpl), `falta el botón ${tpl}`);
  }
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro"]) {
    assert.ok(buttonTag(html, tpl).includes(" disabled"), `el botón ${tpl} debería estar deshabilitado`);
    assert.ok(buttonReason(html, tpl).startsWith("Faltan:"), `el botón ${tpl} debería mostrar el motivo`);
  }
  assert.ok(!buttonTag(html, "vacia").includes(" disabled"), "En blanco debe estar habilitado");
  assert.equal(buttonReason(html, "vacia"), "");
});

test("gating: con CFDI completo el botón CFDI está habilitado", () => {
  const html = renderWith(sourceRows({ conciliacion: false, polizas: false, libro: false }));
  assert.ok(buttonTag(html, "cfdi"));
  assert.ok(!buttonTag(html, "cfdi").includes(" disabled"), "CFDI debe estar habilitado con datos completos");
  assert.equal(buttonReason(html, "cfdi"), "");
  // Las demás siguen deshabilitadas con motivo: el arreglo no habilita de más.
  assert.ok(buttonTag(html, "polizas").includes(" disabled"));
  assert.ok(buttonReason(html, "polizas").includes("Cuenta"));
});

test("gating: con datos de pólizas el botón Pólizas está habilitado", () => {
  const html = renderWith(sourceRows({ cfdi: false, conciliacion: false, libro: false }));
  assert.ok(buttonTag(html, "polizas"));
  assert.ok(!buttonTag(html, "polizas").includes(" disabled"), "Pólizas debe estar habilitado con borradores");
  assert.equal(buttonReason(html, "polizas"), "");
  assert.ok(buttonTag(html, "cfdi").includes(" disabled"), "CFDI sigue deshabilitado sin sus datos");
});

test("gating: el botón En blanco siempre está habilitado", () => {
  assert.ok(!buttonTag(renderWith(EMPTY), "vacia").includes(" disabled"));
  assert.ok(!buttonTag(renderWith(sourceRows()), "vacia").includes(" disabled"));
});

test("gating: el motivo nombra los campos de TPL_REQUIRES que faltan", () => {
  assert.deepEqual(missingTemplateFields("cfdi", {}), ["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]);
  assert.equal(
    templateButtonReason("cfdi", {}),
    "Faltan: Fecha, RFC emisor, RFC receptor, UUID, Subtotal, IVA, Total",
  );
  assert.deepEqual(missingTemplateFields("polizas", {}), ["fecha", "cuenta", "concepto", "debe", "haber"]);
  assert.equal(templateButtonReason("polizas", {}), "Faltan: Fecha, Cuenta, Concepto, Debe, Haber");
  assert.deepEqual(missingTemplateFields("vacia", {}), []);
  assert.equal(templateButtonReason("vacia", {}), "");
  assert.deepEqual(missingTemplateFields("inexistente", {}), []);
  const html = renderWith(EMPTY);
  assert.ok(buttonReason(html, "cfdi").includes("RFC emisor"));
  assert.ok(buttonReason(html, "cfdi").includes("UUID"));
});

test("gating: con todas las fuentes los 5 botones están habilitados", () => {
  const html = renderWith(sourceRows());
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.ok(buttonTag(html, tpl), `falta el botón ${tpl}`);
    assert.ok(!buttonTag(html, tpl).includes(" disabled"), `el botón ${tpl} debería estar habilitado`);
    assert.equal(buttonReason(html, tpl), "");
  }
});

// El clic en un botón deshabilitado no cambia de plantilla (defensa en
// bind, además de que el navegador no dispara clic en botones disabled).
test("gating: el clic en un botón deshabilitado no aplica la plantilla", () => {
  const rows = EMPTY;
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    getContext: () => ({ sourceRows: rows, profiles: [], selectedProfileId: "" }),
  });
  class FakeElement {
    closest(selector) {
      if (selector === "[data-th-tpl]") return { disabled: true, getAttribute: () => "polizas" };
      return null;
    }
  }
  globalThis.Element = FakeElement;
  try {
    handlers.click({ target: new FakeElement() });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.equal(tablasHibridoState.template, "cfdi");
  resetTablasHibridoWorkspace();
});

test("gating: el clic en un botón habilitado sigue aplicando la plantilla", () => {
  const rows = sourceRows();
  resetTablasHibridoWorkspace();
  tablasHibridoState.template = "cfdi";
  const handlers = {};
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
  const cleanup = bindTablasHibridoWorkspace(host, {
    onUpdate: () => {},
    getContext: () => ({ sourceRows: rows, profiles: [], selectedProfileId: "" }),
  });
  class FakeElement {
    closest(selector) {
      if (selector === "[data-th-tpl]") return { disabled: false, getAttribute: () => "polizas" };
      return null;
    }
  }
  globalThis.Element = FakeElement;
  try {
    handlers.click({ target: new FakeElement() });
  } finally {
    delete globalThis.Element;
    cleanup();
  }
  assert.equal(tablasHibridoState.template, "polizas");
  resetTablasHibridoWorkspace();
});
