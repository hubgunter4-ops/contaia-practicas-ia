import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyFiscalProfile,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";
import { generateLifecycleDrafts } from "../src/journal/journal-events.js";
import {
  loadJournalSession,
  saveJournalSession,
} from "../src/journal/session-persistence.js";
import { applySavedSessionState } from "../src/app/session-scope.js";

// Fase 6 · Pulido y verificación (plan, p. 11, última fase): móvil,
// recarga a mitad de trabajo, cambio de perfil y de sesión, y la
// regresión completa de la Fase 0 sobre la página ya reordenada.
// Referencia: docs/polizas-reorden/fase6-pulido.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const JOURNAL_CSS = readFileSync(new URL("../src/journal/journal.css", import.meta.url), "utf8");
const STYLES_CSS = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

const countOccurrences = (html, needle) => html.split(needle).length - 1;
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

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

// Las 19 cuentas con los IDs reales del catálogo por defecto
// (createJournalCatalog), mismo patrón que la Fase 4.
function fullAccounts() {
  return {
    sales: "401-VENTAS", receivable: "105-CLIENTES", salesDiscount: "401-VENTAS",
    purchases: "501-GASTOS", payable: "201-PROVEEDORES", purchasesDiscount: "501-GASTOS", adjustmentSettlement: "201-PROVEEDORES",
    outputVat: "401-VENTAS", outputVatPending: "401-VENTAS", inputVat: "501-GASTOS", inputVatPending: "501-GASTOS", outputVatAdjustment: "401-VENTAS", inputVatAdjustment: "501-GASTOS",
    paymentForms: { "01": "101-BANCO", "02": "101-BANCO", "03": "101-BANCO", "04": "101-BANCO", "28": "101-BANCO", "29": "101-BANCO" },
  };
}

function fixtureUuid(value) {
  const text = String(value || "");
  if (!text.trim() || /^[0-9a-f-]{36}$/i.test(text)) return text;
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return `${hash.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
}

function referenceInvoice() {
  return {
    uuid: fixtureUuid("INV-1"),
    tipo: "I",
    metodoPago: "PUE",
    formaPagoCode: "03",
    rfcEmisor: "XAXX010101000",
    rfcReceptor: "BBB010101BBB",
    fecha: "2026-10-01T10:00:00-06:00",
    moneda: "MXN",
    rawAmounts: { subtotal: "1000.00", discount: "0", total: "1160.00" },
    taxDetails: [{ kind: "transfer", tax: "002", factor: "Tasa", rate: "0.160000", base: "1000.00", amount: "160.00" }],
  };
}

// Genera el borrador del ciclo con la factura PUE de $1,160.00 de la
// Fase 4, con las fuentes ya sincronizadas por un primer render.
function generateReferenceDraft() {
  journalState.handoffAnalysis = { facturas: [referenceInvoice()], pagos: [] };
  renderTab("review");
  journalState.selectedSourceIds = journalState.sources.map((source) => source.sourceId);
  const generated = generateLifecycleDrafts({
    sources: journalState.sources,
    selectedSourceIds: journalState.selectedSourceIds,
    businessRfc: journalState.businessRfc,
    companyLocalId: journalState.companyLocalId,
    period: journalState.period,
    accounts: journalState.lifecycleAccounts,
    catalog: journalState.catalog,
    creditNoteApplications: journalState.creditNoteApplications,
  });
  assert.equal(generated.length, 1);
  journalState.drafts = generated;
  journalState.activeDraftId = generated[0].draftId;
  return generated[0];
}

// --- Paso 1 · Móvil -------------------------------------------------------

test("fase 6 · premisa: el topbar es de dos filas a ≤1000px (si cambia, revisar el desplazamiento de la barra)", () => {
  // styles.css, Bloque 36: a ≤1000px .section-tabs pasa a una fila
  // propia de ancho completo; el topbar deja de medir 59px.
  assert.match(STYLES_CSS, /\.topbar \.section-tabs \{ order: 2; width: 100%;/);
  // A ≤760px el topbar tiene min-height 78px, no 45px: la regla vieja
  // de 45px (línea 254) queda tapada por la posterior (Bloque 43).
  assert.match(STYLES_CSS, /@media \(max-width: 760px\) \{[\s\S]*?\.topbar \{ height: auto; min-height: 78px;/);
  // Y el topbar es pegajoso (z-index 900): lo que quede por debajo de
  // su altura real queda tapado al hacer scroll.
  assert.match(STYLES_CSS, /\.topbar \{\n  position: sticky;\n  top: 0;\n  z-index: 900;/);
});

test("fase 6 · móvil: la barra resumen fija libra el topbar de dos filas (sin quedar tapada)", () => {
  // Base (>1000px): topbar de una fila, 59px; la barra sigue a 59px.
  assert.match(JOURNAL_CSS, /\.journal-summary-bar \{ position: sticky; top: 59px; z-index: 50;/);
  // A ≤1000px el topbar mide ~80px (dos filas): la barra baja a 86px.
  assert.match(JOURNAL_CSS, /@media \(max-width: 1000px\) \{\n  \.journal-summary-bar \{ top: 86px; \}/);
  // A ≤760px el topbar mide ~90px (dos filas + padding): la barra a 98px.
  assert.match(JOURNAL_CSS, /@media \(max-width: 760px\) \{\n  \.journal-summary-bar \{ top: 98px; \}/);
  // La regla vieja (top: 45px) ya no existe: con ella la barra quedaba
  // 45px por debajo del topbar pegajoso, tapada en el teléfono.
  assert.doesNotMatch(JOURNAL_CSS, /\.journal-summary-bar \{ top: 45px; \}/);
  // El anclaje #contenido recibe el mismo margen: su scroll-margin-top
  // global es 72px y tampoco libra las dos filas en móvil.
  assert.match(JOURNAL_CSS, /#contenido\.journal-page \{ scroll-margin-top: 98px; \}/);
});

test("fase 6 · móvil: pestañas, acordeones y barra sin scroll horizontal de página", () => {
  // La página nunca fija un ancho mayor que el viewport.
  assert.match(JOURNAL_CSS, /\.journal-page \{ width: min\(100%, 1380px\);/);
  // La fila de 9 pestañas hace scroll interno, no empuja la página.
  assert.match(JOURNAL_CSS, /\.journal-tabs \{ display: flex; gap: 4px; overflow-x: auto;/);
  assert.match(JOURNAL_CSS, /\.journal-tabs button \{[^}]*white-space: nowrap;/);
  // A ≤700px las rejillas colapsan a una columna.
  assert.match(JOURNAL_CSS, /@media \(max-width: 700px\) \{[\s\S]*?\.journal-source-grid, \.journal-form-grid, \.journal-rule-lines \{ grid-template-columns: minmax\(0,1fr\); \}/);
  // La revisión pasa a una columna y sus botones, a todo el ancho.
  assert.match(JOURNAL_CSS, /\.journal-review-layout \{ grid-template-columns: minmax\(0,1fr\); \}/);
  assert.match(JOURNAL_CSS, /\.journal-review-stage \.journal-section-heading \.button \{ width: 100%;/);
  // Las partidas dejan de ser tabla ancha y pasan a tarjetas.
  assert.match(JOURNAL_CSS, /\.journal-lines \{ display: block; min-width: 0; \}/);
  // La tabla de catálogo (min-width 720px) vive dentro de un contenedor
  // con scroll propio, no de la página.
  assert.match(JOURNAL_CSS, /\.journal-account-table \{ overflow-x: auto;/);
  assert.match(JOURNAL_CSS, /\.journal-account-table table \{ width: 100%; min-width: 720px;/);
  // La barra de contexto y los totales también colapsan en columna.
  assert.match(JOURNAL_CSS, /\.journal-context-bar, \.journal-section-heading \{ align-items: flex-start; flex-direction: column; \}/);
  assert.match(JOURNAL_CSS, /\.journal-totals \{ grid-template-columns: minmax\(0,1fr\); \}/);
  // Los acordeones de Configuración: botón a todo el ancho, título con
  // salto de línea, cuerpo con la rejilla de una columna a ≤700px.
  assert.match(JOURNAL_CSS, /\.journal-config-category-head \{[^}]*width: 100%;/);
  assert.match(JOURNAL_CSS, /\.journal-config-category-title \{ min-width: 0; overflow-wrap: anywhere; \}/);
});

// --- Paso 2 · Recarga a mitad de trabajo ----------------------------------

test("fase 6 · recarga: fuentes elegidas y borrador abierto reaparecen (pestaña Revisar y aprobar)", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.period = "2026-10";
  journalState.lifecycleAccounts = fullAccounts();
  const draft = generateReferenceDraft();
  // Trabajo a mitad: fuentes seleccionadas, borrador abierto, pestaña
  // Revisar y aprobar. La isla guarda este estado en cada render.
  const storage = memoryStorage();
  const saved = saveJournalSession(storage, journalState, { scope: "user-1" });
  assert.equal(saved.ok, true);
  // Recarga simulada: el estado en memoria se vacía por completo.
  resetJournalWorkspace();
  assert.deepEqual(journalState.drafts, []);
  assert.deepEqual(journalState.selectedSourceIds, []);
  // Al montar, la isla restaura la sesión guardada; el análisis CFDI
  // sigue en su propio almacén (Bloque 37) y llega por handoff.
  const loaded = loadJournalSession(storage, { scope: "user-1" });
  assert.notEqual(loaded, null);
  assert.equal(applySavedSessionState(journalState, loaded), true);
  assert.equal(journalState.activeTab, "review", "la pestaña activa se restaura");
  assert.equal(journalState.activeDraftId, draft.draftId, "el borrador abierto se restaura");
  journalState.handoffAnalysis = { facturas: [referenceInvoice()], pagos: [] };
  const html = renderJournalWorkspace();
  // Las fuentes se re-sincronizan desde el análisis y la selección
  // sigue marcada: la fuente elegida antes de la recarga sigue elegida.
  assert.equal(journalState.selectedSourceIds.length, 1);
  assert.match(textOf(html), /Fuentes 1/);
  const sourcesHtml = renderTab("sources");
  assert.match(sourcesHtml, /<input type="checkbox" data-journal-source="[^"]+" checked\/>/);
  assert.match(sourcesHtml, /1 seleccionada\(s\) · 1 disponible\(s\)/);
  // El borrador abierto sigue en pantalla, con sus partidas.
  assert.match(html, /Revisión 1/);
  assert.match(textOf(html), /1,160\.00/);
  assert.match(html, /Aprobar esta revisión|Resolver bloqueos para aprobar/);
  resetJournalWorkspace();
});

test("fase 6 · recarga: una cuenta a medio configurar reaparece en Configuración", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.period = "2026-10";
  // Cuenta a medio configurar: solo Ventas · base neta (1/19); el resto
  // sigue en «Sin configurar». Pestaña Configuración, sin acordeón
  // elegido (el abierto se deriva: primer incompleto).
  journalState.lifecycleAccounts.sales = "401-VENTAS";
  journalState.activeTab = "config";
  const storage = memoryStorage();
  assert.equal(saveJournalSession(storage, journalState, { scope: "user-1" }).ok, true);
  resetJournalWorkspace();
  const loaded = loadJournalSession(storage, { scope: "user-1" });
  assert.equal(applySavedSessionState(journalState, loaded), true);
  const html = renderJournalWorkspace();
  // La cuenta a medio configurar reaparece con su valor guardado…
  assert.equal(countOccurrences(html, '<option value="401-VENTAS" selected'), 1, "solo Ventas lleva 401-VENTAS");
  assert.match(html, /Cuentas <b>1\/19<\/b>/);
  // …y el resto sigue sin configurar: la opción «Sin configurar» está
  // en los 19 desplegables (siempre presente en el marcado) y solo 1
  // desplegable lleva una opción seleccionada (Ventas · 401-VENTAS).
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
  assert.equal(countOccurrences(html, " selected"), 1);
  // El acordeón abierto es el primero incompleto (Ingresos y clientes,
  // que aún tiene 2 campos por configurar); los abiertos no se guardan,
  // se derivan al renderizar (Fase 3).
  assert.match(html, /data-journal-config-category="ingresos" aria-expanded="true"/);
  resetJournalWorkspace();
});

test("fase 6 · cambio de sesión: con otro ámbito no se restaura nada (sin mezclar sesiones)", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.lifecycleAccounts.sales = "401-VENTAS";
  const storage = memoryStorage();
  assert.equal(saveJournalSession(storage, journalState, { scope: "user-1" }).ok, true);
  // Otra sesión (otro usuario en la misma pestaña, tras cerrar sesión):
  // la carga con ámbito distinto devuelve null y no se aplica nada.
  assert.equal(loadJournalSession(storage, { scope: "user-2" }), null);
  assert.equal(loadJournalSession(storage, { scope: "anonymous" }), null);
  // La sesión original sí restaura.
  const loaded = loadJournalSession(storage, { scope: "user-1" });
  assert.notEqual(loaded, null);
  assert.equal(loaded.lifecycleAccounts.sales, "401-VENTAS");
  resetJournalWorkspace();
});

// --- Paso 3 · Cambio de perfil y de sesión ---------------------------------

const PROFILE_A = { id: "profile-a", rfc: "AAA010101AAA", name: "Empresa Alfa SA de CV" };
const PROFILE_B = { id: "profile-b", rfc: "BBB010101BBB", name: "Empresa Beta SA de CV" };

function seedProfileAWork() {
  applyFiscalProfile(PROFILE_A);
  journalState.period = "2026-10";
  journalState.lifecycleAccounts.sales = "401-VENTAS";
  journalState.drafts = [{ draftId: "draft-a", status: "review", revision: 1, lines: [], sourceRefs: [], sources: [] }];
  journalState.activeDraftId = "draft-a";
  journalState.ruleGenerator.confirmedRules = [{
    patternKey: "venta-contado", debitAccountId: "101-BANCO", creditAccountId: "401-VENTAS", reuseCount: 1,
  }];
  journalState.configOpenCategories = ["iva", "bancos"];
  journalState.activeTab = "config";
}

test("fase 6 · cambio de perfil: barra, pestañas y acordeones muestran solo el perfil activo", () => {
  resetJournalWorkspace();
  seedProfileAWork();
  // A tiene fuentes (el análisis CFDI sigue siendo el mismo) y una
  // seleccionada; el cambio de perfil debe vaciar la selección.
  journalState.handoffAnalysis = { facturas: [referenceInvoice()], pagos: [] };
  renderTab("sources");
  journalState.selectedSourceIds = journalState.sources.map((source) => source.sourceId);
  assert.equal(journalState.selectedSourceIds.length, 1);

  // Cambio a B con acordeones abiertos: nada de A sobrevive en pantalla.
  assert.equal(applyFiscalProfile(PROFILE_B), true);
  assert.equal(journalState.configOpenCategories, null, "los abiertos vuelven al defecto");
  assert.deepEqual(journalState.selectedSourceIds, [], "la selección se vacía");
  assert.equal(journalState.activeTab, "drafts", "la pestaña vuelve al inicio del flujo");
  let html = renderJournalWorkspace();
  // La barra muestra solo B (sin elegir periodo, sin trabajo).
  assert.match(html, /Empresa Beta SA de CV/);
  assert.match(html, /RFC BBB010101BBB/);
  assert.match(html, /Periodo sin elegir/);
  assert.doesNotMatch(html, /Empresa Alfa SA de CV/);
  assert.doesNotMatch(html, /AAA010101AAA/);
  assert.match(textOf(html), /Cuentas 0\/19/);
  assert.match(textOf(html), /Borradores 0/);
  assert.match(textOf(html), /Reglas 0/);
  // La pestaña resuelta por contexto es Fuentes (B no tiene borradores
  // ni selección): la etapa de revisión no se renderiza con datos de A.
  // (El texto «Revisa antes de aprobar» también vive en la descripción
  // del encabezado, por eso se comprueba la sección, no la cadena.)
  assert.match(html, /Selecciona las fuentes de esta revisión/);
  assert.doesNotMatch(html, /journal-review-stage/);
  assert.match(html, /0 seleccionada\(s\) · 1 disponible\(s\)/);
  // Configuración de B: 19 desplegables en «Sin configurar», perfil
  // nuevo empieza con cuentas vacías (Fase 3).
  html = renderTab("config");
  assert.equal(countOccurrences(html, "Sin configurar"), 19);
  assert.doesNotMatch(html, /<option value="401-VENTAS" selected/);
  // Revisar y aprobar de B: sin borradores de A.
  html = renderTab("review");
  assert.match(html, /Aún no hay borradores/);
  assert.doesNotMatch(html, /data-journal-draft="draft-a"/);

  // Vuelta a A: su trabajo reaparece intacto (barra, cuentas, borrador).
  assert.equal(applyFiscalProfile(PROFILE_A), true);
  html = renderJournalWorkspace();
  assert.match(html, /Empresa Alfa SA de CV/);
  assert.match(html, /RFC AAA010101AAA/);
  assert.match(html, /Periodo 2026-10/);
  assert.match(textOf(html), /Cuentas 1\/19/);
  assert.match(textOf(html), /Borradores 1/);
  assert.match(textOf(html), /Reglas 1/);
  html = renderTab("config");
  assert.equal(countOccurrences(html, '<option value="401-VENTAS" selected'), 1);
  html = renderTab("review");
  assert.match(html, /data-journal-draft="draft-a"/);
  resetJournalWorkspace();
});

// --- Paso 4 · Regresión completa de la Fase 0 ------------------------------

test("fase 6 · regresión Fase 0: el estado de referencia se lee igual en la página reordenada", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderJournalWorkspace();
  // Encabezado, estado y barra de contexto (inventario § 3).
  assert.match(html, /Pólizas contables sugeridas/);
  assert.match(html, /Fuentes pendientes/);
  assert.match(html, /Empresa Prueba Paso 8/);
  assert.match(html, /RFC XAXX010101000/);
  assert.match(html, /Periodo sin elegir/);
  assert.match(textOf(html), /Fuentes 0 · Cuentas 0\/19 · Borradores 0 · Reglas 0/);
  // Fuentes: 0 seleccionadas, mensaje y los dos botones.
  assert.match(html, /0 seleccionada\(s\) · 0 disponible\(s\)/);
  assert.match(html, /No hay fuentes seleccionables en esta sesión\./);
  assert.match(html, /Abrir Analizador CFDI/);
  assert.match(html, /Abrir Conciliación/);
  // Textos intocables del inventario § 4 (privacidad, guía, pie).
  assert.match(html, /Trabajo guardado en tu cuenta\./);
  assert.match(html, /Las propuestas son borradores locales; la aprobación no contabiliza/);
  assert.match(html, /Las plantillas y los reportes son locales y revisables\./);
  // Las 9 pestañas responden, cada una con su contenido, y volver a
  // Fuentes deja todo como estaba.
  const tabs = [
    ["sources", /Selecciona las fuentes de esta revisión/],
    ["review", /Revisa antes de aprobar/],
    ["config", /Reconocimiento y liquidación separados/],
    ["rules", /Genera reglas cuando tú lo pides/],
    ["adjustments", /Notas de crédito con aplicación humana/],
    ["close", /Cierre del mes/],
    ["audit-global", /Revisión de ciclo CFDI/],
    ["audit-partial", /Filtra sin alterar la auditoría global/],
    ["catalog", /Cuentas de esta sesión/],
  ];
  for (const [tab, heading] of tabs) {
    assert.match(renderTab(tab), heading, `la pestaña ${tab} abre con su contenido`);
  }
  // Configuración: 19 desplegables en «Sin configurar» (13 roles + 6
  // bancos), acordeón abierto y nota de IVA/REP + ayuda sin inferencia.
  const configHtml = renderTab("config");
  assert.equal(countOccurrences(configHtml, "Sin configurar"), 19);
  assert.match(configHtml, /REP reclasifica solo impuestos DR originales/);
  assert.match(configHtml, /No se asignan cuentas por inferencia/);
  // Borradores: estados vacíos. Reglas: sin confirmadas para el perfil.
  const reviewHtml = renderTab("review");
  assert.match(reviewHtml, /Aún no hay borradores/);
  assert.match(reviewHtml, /Aún no hay pólizas contabilizadas/);
  // El generador ya NO está en Revisar y aprobar (Fase 5): solo en Reglas.
  assert.doesNotMatch(reviewHtml, /Genera reglas cuando tú lo pides/);
  const rulesHtml = renderTab("rules");
  assert.match(rulesHtml, /Genera reglas cuando tú lo pides/);
  assert.match(rulesHtml, /Aún no hay reglas confirmadas para este perfil fiscal\./);
  // Volver a Fuentes deja el estado de referencia intacto.
  const backHtml = renderTab("sources");
  assert.match(backHtml, /Fuentes pendientes/);
  assert.match(backHtml, /0 seleccionada\(s\) · 0 disponible\(s\)/);
  assert.match(textOf(backHtml), /Cuentas 0\/19/);
  resetJournalWorkspace();
});
