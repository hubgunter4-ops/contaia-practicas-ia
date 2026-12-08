import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LIFECYCLE_ACCOUNT_CATEGORIES,
  countCategoryConfigured,
  defaultConfigOpenCategories,
  renderLifecycleConfiguration,
} from "../src/journal/lifecycle-panel.js";
import { createJournalCatalog } from "../src/journal/catalog.js";
import { emptyLifecycleAccounts } from "../src/journal/cfdi-policy.js";
import {
  applyFiscalProfile,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
  toggleConfigCategoryOpen,
} from "../src/journal/workspace.js";

// Fase 3 · La fase clave (Configuración por categorías, en acordeón):
// los 19 campos viven solo en Configuración, en 4 acordeones del mapa
// de la p. 4, con avance por grupo y por defecto solo el primer
// incompleto abierto. Revisar y aprobar ya no muestra la configuración.
// Referencia: docs/polizas-reorden/fase3-reorden.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const JOURNAL_CSS = readFileSync(new URL("../src/journal/journal.css", import.meta.url), "utf8");

// Orden del mapa (p. 4): por categoría, con bancos en 01, 02, 03, 04, 28, 29.
const EXPECTED_ORDER = [
  "sales", "receivable", "salesDiscount",
  "purchases", "payable", "purchasesDiscount", "adjustmentSettlement",
  "outputVat", "outputVatPending", "inputVat", "inputVatPending", "outputVatAdjustment", "inputVatAdjustment",
  "payment:01", "payment:02", "payment:03", "payment:04", "payment:28", "payment:29",
];
const EXPECTED_HEADS = [
  "Ingresos y clientes · 0/3",
  "Compras y proveedores · 0/4",
  "IVA · 0/6",
  "Bancos por forma de pago · 0/6",
];

const countOccurrences = (html, needle) => html.split(needle).length - 1;
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function referenceProfile() {
  journalState.profileId = "profile-paso-8";
  journalState.profileName = "Empresa Prueba Paso 8";
  journalState.profileRfc = "XAXX010101000";
  journalState.businessRfc = "XAXX010101000";
}

function renderTab(tab) {
  journalState.activeTab = tab;
  return renderJournalWorkspace();
}

function fieldOrder(html) {
  return [...html.matchAll(/data-journal-lifecycle-account="([^"]+)"/g)].map((entry) => entry[1]);
}

function openCategories(html) {
  return [...html.matchAll(/data-journal-config-category="([^"]+)" aria-expanded="true"/g)].map((entry) => entry[1]);
}

function fakeLifecycleState(accounts = emptyLifecycleAccounts()) {
  return {
    businessRfc: "XAXX010101000",
    profileId: "profile-test",
    period: "",
    lifecycleConfigured: false,
    lifecycleAccounts: accounts,
    catalog: createJournalCatalog(),
  };
}

test("fase 3 · puerta de salida: en Config, 19/19 presentes cada uno una sola vez, en el orden del mapa por categoría", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("config");
  assert.deepEqual(fieldOrder(html), EXPECTED_ORDER);
  assert.equal(countOccurrences(html, "data-journal-lifecycle-account="), 19);
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
  // Los 4 acordeones, en orden, con su id de categoría.
  assert.deepEqual(
    [...html.matchAll(/<section class="journal-config-category" data-config-category="([^"]+)">/g)].map((entry) => entry[1]),
    ["ingresos", "compras", "iva", "bancos"],
  );
  // El <summary> plano y el <h3> de bancos desaparecen (los sustituyen
  // los acordeones; ninguno es texto intocable).
  assert.doesNotMatch(html, /Configurar cuentas contables de esta empresa y sesión/);
  assert.doesNotMatch(html, /Cuenta de caja\/banco por forma de pago/);
  resetJournalWorkspace();
});

test("fase 3 · encabezados con avance en referencia: 0/3, 0/4, 0/6, 0/6", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("config");
  for (const head of EXPECTED_HEADS) {
    assert.ok(textOf(html).includes(head), `falta el encabezado «${head}»`);
  }
  // El mapa exportado es el contrato: orden, títulos y campos.
  assert.deepEqual(LIFECYCLE_ACCOUNT_CATEGORIES.map((entry) => entry.id), ["ingresos", "compras", "iva", "bancos"]);
  assert.deepEqual(LIFECYCLE_ACCOUNT_CATEGORIES.map((entry) => entry.title), [
    "Ingresos y clientes", "Compras y proveedores", "IVA", "Bancos por forma de pago",
  ]);
  assert.deepEqual(LIFECYCLE_ACCOUNT_CATEGORIES.map((entry) => entry.fields.length), [3, 4, 6, 6]);
  assert.ok(Object.isFrozen(LIFECYCLE_ACCOUNT_CATEGORIES), "el mapa es inmutable");
  resetJournalWorkspace();
});

test("fase 3 · por defecto solo el primer incompleto abierto; con todo completo, todos cerrados", () => {
  // Referencia (0/19): solo Ingresos abierto.
  resetJournalWorkspace();
  referenceProfile();
  assert.deepEqual(openCategories(renderTab("config")), ["ingresos"]);
  // Ingresos completo → el abierto es Compras.
  const accounts = emptyLifecycleAccounts();
  accounts.sales = "a"; accounts.receivable = "b"; accounts.salesDiscount = "c";
  assert.deepEqual(defaultConfigOpenCategories(accounts), ["compras"]);
  assert.deepEqual(openCategories(renderLifecycleConfiguration(fakeLifecycleState(accounts))), ["compras"]);
  // Todo completo → todos cerrados.
  const full = emptyLifecycleAccounts();
  for (const key of Object.keys(full)) if (key !== "paymentForms") full[key] = "x";
  full.paymentForms = { "01": "x", "02": "x", "03": "x", "04": "x", "28": "x", "29": "x" };
  assert.deepEqual(defaultConfigOpenCategories(full), []);
  assert.deepEqual(openCategories(renderLifecycleConfiguration(fakeLifecycleState(full))), []);
  // countCategoryConfigured cuenta roles y bancos por categoría.
  assert.equal(countCategoryConfigured(accounts, "ingresos"), 3);
  assert.equal(countCategoryConfigured(accounts, "compras"), 0);
  assert.equal(countCategoryConfigured(full, "bancos"), 6);
  resetJournalWorkspace();
});

test("fase 3 · el toggle sobrevive a un re-render; la función pura de un-solo-abierto en angosto funciona", () => {
  resetJournalWorkspace();
  referenceProfile();
  // El usuario abre IVA (además de Ingresos, en escritorio).
  journalState.configOpenCategories = ["ingresos", "iva"];
  let html = renderTab("config");
  assert.deepEqual(openCategories(html), ["ingresos", "iva"]);
  // Cambiar un select (re-render por onUpdate) no cierra el elegido.
  journalState.lifecycleAccounts.outputVat = "cta-iva";
  html = renderTab("config");
  assert.deepEqual(openCategories(html), ["ingresos", "iva"]);
  assert.match(html, /IVA · 1\/6/);
  // Función pura: en angosto abrir una cierra las demás; en escritorio
  // se permite más de una; alternar una abierta la cierra.
  assert.deepEqual(toggleConfigCategoryOpen(["ingresos"], "iva", true), ["iva"]);
  assert.deepEqual(toggleConfigCategoryOpen(["ingresos"], "iva", false), ["ingresos", "iva"]);
  assert.deepEqual(toggleConfigCategoryOpen(["iva"], "iva", true), []);
  assert.deepEqual(toggleConfigCategoryOpen([], "bancos", true), ["bancos"]);
  resetJournalWorkspace();
});

test("fase 3 · configurar una cuenta dentro de un acordeón guarda igual que antes; la barra pasa de 0/19 a n/19", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.configOpenCategories = ["iva"];
  journalState.lifecycleAccounts.outputVat = "401-VENTAS";
  journalState.lifecycleAccounts.paymentForms["28"] = "101-BANCO";
  const html = renderTab("config");
  assert.match(html, /<option value="401-VENTAS" selected[ >]/);
  assert.match(html, /<option value="101-BANCO" selected[ >]/);
  // Mismo lifecycleAccounts que antes del cambio: la clave y el valor
  // no cambiaron, solo su posición en la página.
  assert.equal(journalState.lifecycleAccounts.outputVat, "401-VENTAS");
  assert.equal(journalState.lifecycleAccounts.paymentForms["28"], "101-BANCO");
  const summary = html.match(/<section class="journal-summary-bar"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(summary, "la barra resumen debe existir");
  assert.match(textOf(summary[1]), /Cuentas 2\/19/);
  resetJournalWorkspace();
});

test("fase 3 · Revisar y aprobar ya NO muestra los 19 campos; sigue mostrando borradores y etapa de revisión, sin el generador de reglas", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("review");
  assert.equal(countOccurrences(html, "data-journal-lifecycle-account="), 0);
  assert.equal(countOccurrences(html, "Sin configurar"), 0);
  assert.doesNotMatch(html, /Reconocimiento y liquidación separados/);
  assert.doesNotMatch(html, /No se asignan cuentas por inferencia/);
  assert.match(html, /Revisa antes de aprobar/);
  assert.match(html, /Aún no hay borradores/);
  assert.match(html, /Aún no hay pólizas contabilizadas/);
  // Fase 5 · el generador de reglas (y sus confirmadas) vive solo en
  // la pestaña Reglas; Revisar y aprobar ya no lo arrastra.
  assert.doesNotMatch(html, /Genera reglas cuando tú lo pides/);
  assert.doesNotMatch(html, /Aún no hay reglas confirmadas para este perfil fiscal/);
  resetJournalWorkspace();
});

test("fase 3 · textos intocables #3 y #4 íntegros en Config; encabezado y RFC + periodo arriba", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("config");
  assert.match(html, /Selecciona cuentas explícitamente\. Para notas de crédito configura descuentos, ajustes de IVA y devolución\/compensación\. Si necesitas una cuenta adicional, agrégala en Catálogo de cuentas\. No se asignan cuentas por inferencia\./);
  assert.equal(countOccurrences(html, "No se asignan cuentas por inferencia"), 1, "la ayuda #4 va una sola vez");
  assert.match(html, /MXN · IVA explícito 0%\/16% · IVA PPD pendiente\. REP reclasifica solo impuestos DR originales\. Una nota de crédito requiere relación 01, cuentas configuradas y aplicación humana\. No acredita impuestos, no infiere devolución y no convierte FormaPago en banco\/efectivo\./);
  assert.match(html, /Reconocimiento y liquidación separados/);
  assert.match(html, /PUE propone contado; PPD propone saldo de Clientes\/Proveedores; REP liquida ese saldo sin duplicar ventas ni gastos\./);
  // RFC + periodo arriba de los acordeones.
  assert.match(html, /data-journal-business-rfc value="XAXX010101000"/);
  assert.match(html, /data-journal-period/);
  const rfcAt = html.indexOf("data-journal-business-rfc");
  const firstAccordionAt = html.indexOf("journal-config-category");
  assert.ok(rfcAt > 0 && rfcAt < firstAccordionAt, "RFC y periodo van arriba de los acordeones");
  resetJournalWorkspace();
});

test("fase 3 · cambio de perfil con acordeones abiertos no mezcla valores (paso 8 del plan)", () => {
  resetJournalWorkspace();
  const changedA = applyFiscalProfile({ id: "profile-a", rfc: "AAA010101AAA", name: "Empresa A" });
  assert.equal(changedA, true);
  journalState.lifecycleAccounts.sales = "401-VENTAS";
  journalState.lifecycleAccounts.paymentForms["28"] = "101-BANCO";
  journalState.configOpenCategories = ["iva", "bancos"];
  // Cambio a perfil B: ni las cuentas de A ni sus abiertos sobreviven.
  const changedB = applyFiscalProfile({ id: "profile-b", rfc: "BBB010101BBB", name: "Empresa B" });
  assert.equal(changedB, true);
  assert.equal(journalState.configOpenCategories, null, "los abiertos vuelven al defecto (null)");
  const html = renderTab("config");
  assert.doesNotMatch(html, /<option value="401-VENTAS" selected[ >]/);
  assert.doesNotMatch(html, /<option value="101-BANCO" selected[ >]/);
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
  assert.deepEqual(openCategories(html), ["ingresos"], "con B vacío, el abierto por defecto es Ingresos");
  assert.match(html, /Empresa B/);
  assert.match(html, /RFC BBB010101BBB/);
  resetJournalWorkspace();
});

test("fase 3 · modo manual: Config muestra el selector de regla y Revisar y aprobar no lo muestra", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.generationMode = "manual";
  const configHtml = renderTab("config");
  assert.match(configHtml, /Define la plantilla de borrador/);
  assert.match(configHtml, /data-journal-rule/);
  assert.equal(countOccurrences(configHtml, "data-journal-lifecycle-account="), 0);
  const reviewHtml = renderTab("review");
  assert.doesNotMatch(reviewHtml, /Define la plantilla de borrador/);
  assert.doesNotMatch(reviewHtml, /data-journal-rule>/);
  assert.match(reviewHtml, /Generar borrador/);
  resetJournalWorkspace();
});

test("fase 3 · CSS: acordeones con botón a todo el ancho y cuerpo con la rejilla existente", () => {
  assert.match(JOURNAL_CSS, /\.journal-config-category \{/);
  assert.match(JOURNAL_CSS, /\.journal-config-category-head \{[^}]*width: 100%;/);
  assert.match(JOURNAL_CSS, /\.journal-config-category-body \{/);
  assert.match(JOURNAL_CSS, /\.journal-config-category-body \.journal-form-grid \{/);
});
