import test from "node:test";
import assert from "node:assert/strict";
import {
  JOURNAL_ACCOUNT_ROLES,
  PAYMENT_FORM_LABELS,
  emptyLifecycleAccounts,
} from "../src/journal/cfdi-policy.js";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { renderLifecycleConfiguration } from "../src/journal/lifecycle-panel.js";
import {
  applyFiscalProfile,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";

// Fase 0 · Inventario y red de seguridad del reordenamiento de Pólizas.
// Estos tests fijan lo que hay hoy: los 19 campos de configuración
// (13 roles + 6 formas de pago), cada uno una sola vez, con su nombre
// visible y su identificador interno, y el estado de referencia
// (Empresa Prueba Paso 8, 0 fuentes, 0/19 cuentas, 0 borradores).
// Si una fase pierde, duplica o renombra un campo, o mueve un texto
// intocable, este archivo falla antes que la revisión manual.
// Referencia: docs/polizas-reorden/inventario-fase0.md

// Mapa del plan (p. 4, corregido: campo 18 es 28, no 20) en el orden en
// que el código los pinta: los 13 roles en el orden de declaración de
// JOURNAL_ACCOUNT_ROLES; las 6 formas de pago en el orden de
// Object.entries(PAYMENT_FORM_LABELS), donde las claves numéricas
// canónicas van primero: 28, 29 y después 01, 02, 03, 04 (las claves
// con cero inicial no son índices enteros y conservan su orden).
const EXPECTED_ROLES = [
  ["sales", "Ventas · base neta"],
  ["purchases", "Compras / inventario / gastos · base neta"],
  ["receivable", "Clientes"],
  ["payable", "Proveedores"],
  ["outputVat", "IVA trasladado cobrado"],
  ["outputVatPending", "IVA trasladado pendiente de cobro"],
  ["inputVat", "IVA pagado · revisión fiscal pendiente"],
  ["inputVatPending", "IVA pendiente de pago"],
  ["salesDiscount", "Descuentos / bonificaciones sobre ventas"],
  ["purchasesDiscount", "Descuentos / bonificaciones sobre compras"],
  ["outputVatAdjustment", "Ajuste de IVA trasladado"],
  ["inputVatAdjustment", "Ajuste de IVA acreditable · revisión fiscal pendiente"],
  ["adjustmentSettlement", "Devolución o compensación · aplicación confirmada"],
];

const EXPECTED_BANKS = [
  ["28", "Tarjeta de débito"],
  ["29", "Tarjeta de servicios"],
  ["01", "Efectivo"],
  ["02", "Cheque"],
  ["03", "Transferencia"],
  ["04", "Tarjeta de crédito"],
];

const countOccurrences = (html, needle) => html.split(needle).length - 1;

function fakeLifecycleState() {
  return {
    businessRfc: "XAXX010101000",
    profileId: "profile-test",
    period: "",
    lifecycleConfigured: false,
    lifecycleAccounts: emptyLifecycleAccounts(),
    catalog: createJournalCatalog(),
  };
}

test("fase 0 · JOURNAL_ACCOUNT_ROLES tiene exactamente los 13 roles, en orden y con su etiqueta", () => {
  const entries = Object.entries(JOURNAL_ACCOUNT_ROLES);
  assert.equal(entries.length, 13);
  assert.deepEqual(entries, EXPECTED_ROLES);
  assert.equal(new Set(entries.map(([key]) => key)).size, 13, "sin claves duplicadas");
});

test("fase 0 · PAYMENT_FORM_LABELS tiene exactamente las 6 formas de pago, en orden de pintado (28, 29, 01, 02, 03, 04)", () => {
  const entries = Object.entries(PAYMENT_FORM_LABELS);
  assert.equal(entries.length, 6);
  assert.deepEqual(entries, EXPECTED_BANKS);
  assert.equal(new Set(entries.map(([code]) => code)).size, 6, "sin códigos duplicados");
});

test("fase 0 · emptyLifecycleAccounts() trae los 13 roles vacíos y paymentForms vacío (0/19)", () => {
  const accounts = emptyLifecycleAccounts();
  assert.deepEqual(Object.keys(accounts).filter((key) => key !== "paymentForms"), EXPECTED_ROLES.map(([key]) => key));
  assert.deepEqual(accounts.paymentForms, {});
  const configured = Object.values(accounts).filter((value) => typeof value === "string" && value !== "").length
    + Object.values(accounts.paymentForms).filter(Boolean).length;
  assert.equal(configured, 0);
});

test("fase 0 · el render pinta cada uno de los 19 campos una sola vez, con su nombre y su identificador", () => {
  const html = renderLifecycleConfiguration(fakeLifecycleState());
  for (const [key, label] of EXPECTED_ROLES) {
    const field = `<span>${label}</span><select data-journal-lifecycle-account="${key}">`;
    assert.equal(countOccurrences(html, field), 1, `rol ${key} (${label}) debe aparecer exactamente una vez`);
  }
  for (const [code, label] of EXPECTED_BANKS) {
    const field = `<span>${code} · ${label}</span><select data-journal-lifecycle-account="payment:${code}">`;
    assert.equal(countOccurrences(html, field), 1, `banco ${code} (${label}) debe aparecer exactamente una vez`);
  }
  assert.equal(countOccurrences(html, "data-journal-lifecycle-account="), 19);
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
});

test("fase 0 · el render conserva los textos intocables: ayuda sin inferencia y nota de IVA/REP", () => {
  const html = renderLifecycleConfiguration(fakeLifecycleState());
  assert.match(html, /No se asignan cuentas por inferencia/);
  assert.match(html, /MXN · IVA explícito 0%\/16% · IVA PPD pendiente\. REP reclasifica solo impuestos DR originales/);
  assert.match(html, /no convierte FormaPago en banco\/efectivo/);
  assert.match(html, /Reconocimiento y liquidación separados/);
  // Fase 3 · El <summary> «Configurar cuentas contables…» y el <h3>
  // «Cuenta de caja/banco por forma de pago» los sustituyen los 4
  // acordeones del mapa; ninguno es texto intocable y ya no se pintan.
  assert.doesNotMatch(html, /Configurar cuentas contables de esta empresa y sesión/);
  assert.doesNotMatch(html, /Cuenta de caja\/banco por forma de pago/);
});

test("fase 0 · estado de referencia: Empresa Prueba Paso 8, 0 fuentes, 0/19 cuentas, 0 borradores", () => {
  resetJournalWorkspace();
  const changed = applyFiscalProfile({ id: "profile-paso-8", rfc: "XAXX010101000", name: "Empresa Prueba Paso 8" });
  assert.equal(changed, true);
  // Fase 2 · el estado de referencia abre en Fuentes: el bloque de
  // fuentes y su mensaje vacío viven ahí; los borradores viven en
  // Revisar y aprobar. Fase 3 · los 19 desplegables viven solo en
  // Configuración (4 acordeones), ya no en Revisar y aprobar.
  // Fase 5 · las reglas confirmadas viven solo en la pestaña Reglas.
  const html = renderJournalWorkspace();
  assert.match(html, /Empresa Prueba Paso 8/);
  assert.match(html, /RFC XAXX010101000/);
  assert.match(html, /Fuentes pendientes/);
  assert.match(html, /0 seleccionada\(s\) · 0 disponible\(s\)/);
  assert.match(html, /No hay fuentes seleccionables en esta sesión/);
  assert.match(html, /Trabajo guardado en tu cuenta/);
  assert.equal(journalState.drafts.length, 0);
  assert.equal(journalState.sources.length, 0);
  journalState.activeTab = "review";
  const reviewHtml = renderJournalWorkspace();
  assert.match(reviewHtml, /Aún no hay borradores/);
  assert.match(reviewHtml, /Aún no hay pólizas contabilizadas/);
  assert.doesNotMatch(reviewHtml, /Aún no hay reglas confirmadas para este perfil fiscal/, "Fase 5: las reglas viven solo en Reglas");
  assert.equal(countOccurrences(reviewHtml, "Sin configurar"), 0, "en Revisar y aprobar ya no hay desplegables de cuentas (Fase 3)");
  journalState.activeTab = "rules";
  const rulesHtml = renderJournalWorkspace();
  assert.match(rulesHtml, /Aún no hay reglas confirmadas para este perfil fiscal/);
  journalState.activeTab = "config";
  const configHtml = renderJournalWorkspace();
  assert.equal(countOccurrences(configHtml, "Sin configurar"), 19, "los 19 desplegables en «Sin configurar» (0/19) viven en Configuración");
  resetJournalWorkspace();
});
