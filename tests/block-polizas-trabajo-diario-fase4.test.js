import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  missingLifecycleAccountsByCategory,
} from "../src/journal/lifecycle-panel.js";
import { emptyLifecycleAccounts } from "../src/journal/cfdi-policy.js";
import {
  journalState,
  renderJournalWorkspace,
  renderMissingAccountsNotice,
  resetJournalWorkspace,
} from "../src/journal/workspace.js";
import { generateLifecycleDrafts } from "../src/journal/journal-events.js";
import { validateJournalDraft } from "../src/journal/validation.js";
import {
  buildPostedJournalCsv,
  buildPostedJournalWorkbookSpec,
  postJournalDraft,
} from "../src/journal/posting.js";

// Fase 4 · El trabajo diario (Revisar y aprobar: borradores sin
// estorbos): aviso con enlace cuando faltan cuentas del ciclo CFDI
// («Faltan n cuentas en [categoría]», que abre Configuración en ese
// acordeón), sin tocar el motor ni las exportaciones. Referencia:
// docs/polizas-reorden/fase4-trabajo-diario.md
// El estado de referencia es el de la Fase 0: Empresa Prueba Paso 8,
// RFC XAXX010101000, 0 fuentes, 0/19 cuentas, 0 borradores.

const JOURNAL_CSS = readFileSync(new URL("../src/journal/journal.css", import.meta.url), "utf8");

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

// Las 19 cuentas con los IDs reales del catálogo por defecto
// (createJournalCatalog): cada campo apunta a una cuenta existente y
// elegible, para que el borrador del ciclo sea aprobable.
function fullAccounts() {
  return {
    sales: "401-VENTAS", receivable: "105-CLIENTES", salesDiscount: "401-VENTAS",
    purchases: "501-GASTOS", payable: "201-PROVEEDORES", purchasesDiscount: "501-GASTOS", adjustmentSettlement: "201-PROVEEDORES",
    outputVat: "401-VENTAS", outputVatPending: "401-VENTAS", inputVat: "501-GASTOS", inputVatPending: "501-GASTOS", outputVatAdjustment: "401-VENTAS", inputVatAdjustment: "501-GASTOS",
    paymentForms: { "01": "101-BANCO", "02": "101-BANCO", "03": "101-BANCO", "04": "101-BANCO", "28": "101-BANCO", "29": "101-BANCO" },
  };
}

function missingLines(html) {
  return [...html.matchAll(/<p><span>((?:Falta \d+ cuenta|Faltan \d+ cuentas) en [^<]+)<\/span> <button type="button" class="button button-quiet" data-journal-goto-config-category="([^"]+)">Ir a Configuración<\/button><\/p>/g)]
    .map((entry) => ({ text: entry[1], category: entry[2] }));
}

function openCategories(html) {
  return [...html.matchAll(/data-journal-config-category="([^"]+)" aria-expanded="true"/g)].map((entry) => entry[1]);
}

// Fixture CFDI mínimo, mismo patrón que tests/journal-lifecycle.test.js:
// factura PUE de $1,160.00 (base $1,000 + IVA 16% $160), forma de pago
// 03, emitida por la empresa de referencia.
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

test("fase 4 · missingLifecycleAccountsByCategory: vacías → 4 entradas 3/4/6/6 en el orden del mapa; 19/19 → []", () => {
  assert.deepEqual(missingLifecycleAccountsByCategory(emptyLifecycleAccounts()), [
    { id: "ingresos", title: "Ingresos y clientes", missing: 3, total: 3 },
    { id: "compras", title: "Compras y proveedores", missing: 4, total: 4 },
    { id: "iva", title: "IVA", missing: 6, total: 6 },
    { id: "bancos", title: "Bancos por forma de pago", missing: 6, total: 6 },
  ]);
  assert.deepEqual(missingLifecycleAccountsByCategory(fullAccounts()), []);
  // Las completas no aparecen; null/undefined se trata como vacío.
  assert.deepEqual(missingLifecycleAccountsByCategory(null), missingLifecycleAccountsByCategory(emptyLifecycleAccounts()));
  assert.deepEqual(missingLifecycleAccountsByCategory(undefined), missingLifecycleAccountsByCategory(emptyLifecycleAccounts()));
  resetJournalWorkspace();
});

test("fase 4 · missingLifecycleAccountsByCategory parcial: solo sales y payment:28 → conteos por categoría", () => {
  const accounts = emptyLifecycleAccounts();
  accounts.sales = "401-VENTAS";
  accounts.paymentForms["28"] = "101-BANCO";
  assert.deepEqual(missingLifecycleAccountsByCategory(accounts), [
    { id: "ingresos", title: "Ingresos y clientes", missing: 2, total: 3 },
    { id: "compras", title: "Compras y proveedores", missing: 4, total: 4 },
    { id: "iva", title: "IVA", missing: 6, total: 6 },
    { id: "bancos", title: "Bancos por forma de pago", missing: 5, total: 6 },
  ]);
  // Un solo campo en IVA deja 5 faltantes; una categoría completa
  // desaparece de la lista.
  const almostIva = fullAccounts();
  almostIva.outputVat = "";
  assert.deepEqual(missingLifecycleAccountsByCategory(almostIva), [
    { id: "iva", title: "IVA", missing: 1, total: 6 },
  ]);
  resetJournalWorkspace();
});

test("fase 4 · aviso en referencia (lifecycle, 0/19): 4 líneas con su botón, arriba de Revisar y aprobar, sin bloquear Generar", () => {
  resetJournalWorkspace();
  referenceProfile();
  const html = renderTab("review");
  assert.deepEqual(missingLines(html), [
    { text: "Faltan 3 cuentas en Ingresos y clientes", category: "ingresos" },
    { text: "Faltan 4 cuentas en Compras y proveedores", category: "compras" },
    { text: "Faltan 6 cuentas en IVA", category: "iva" },
    { text: "Faltan 6 cuentas en Bancos por forma de pago", category: "bancos" },
  ]);
  assert.equal(countOccurrences(html, 'class="journal-missing-accounts"'), 1, "un solo bloque de aviso");
  assert.match(html, /<div class="journal-missing-accounts" role="status">/);
  // El aviso va después de los avisos generales y antes de la sección
  // de revisión: se ve arriba de «Revisa antes de aprobar».
  const noticeAt = html.indexOf("journal-missing-accounts");
  const reviewAt = html.indexOf("journal-review-stage");
  assert.ok(noticeAt > 0 && noticeAt < reviewAt, "el aviso precede a la etapa de revisión");
  // Aviso, nunca bloqueo silencioso: Generar sigue presente (aunque
  // deshabilitado sin fuentes) y los estados vacíos siguen ahí.
  assert.match(html, /Generar pólizas del ciclo CFDI/);
  assert.match(html, /Aún no hay borradores/);
  assert.match(html, /Aún no hay pólizas contabilizadas/);
  assert.match(html, /Exportar contabilizadas \(XLSX\)/);
  assert.match(html, /Exportar contabilizadas \(CSV\)/);
  resetJournalWorkspace();
});

test("fase 4 · singular «Falta 1 cuenta en …»; sin aviso con 19/19 ni en modo manual", () => {
  // Solo falta una cuenta en IVA.
  resetJournalWorkspace();
  referenceProfile();
  journalState.lifecycleAccounts = fullAccounts();
  journalState.lifecycleAccounts.outputVat = "";
  let html = renderTab("review");
  assert.deepEqual(missingLines(html), [{ text: "Falta 1 cuenta en IVA", category: "iva" }]);
  assert.equal(countOccurrences(html, "Faltan"), 0, "el singular no usa «Faltan»");
  // 19/19 → sin aviso.
  journalState.lifecycleAccounts = fullAccounts();
  html = renderTab("review");
  assert.equal(countOccurrences(html, "journal-missing-accounts"), 0);
  assert.equal(renderMissingAccountsNotice(), "");
  // Modo manual → sin aviso aunque falten las 19 (ahí manda el
  // selector de regla, no las cuentas del ciclo).
  journalState.lifecycleAccounts = emptyLifecycleAccounts();
  journalState.generationMode = "manual";
  html = renderTab("review");
  assert.equal(countOccurrences(html, "journal-missing-accounts"), 0);
  assert.equal(renderMissingAccountsNotice(), "");
  assert.match(html, /Generar borrador/);
  resetJournalWorkspace();
});

test("fase 4 · enlace: el estado que pondría el manejador abre Configuración con el acordeón IVA abierto y los demás cerrados", () => {
  resetJournalWorkspace();
  referenceProfile();
  // Estado que deja el clic en «Ir a Configuración» de la línea de IVA.
  journalState.activeTab = "config";
  journalState.configOpenCategories = ["iva"];
  const html = renderTab("config");
  assert.deepEqual(openCategories(html), ["iva"]);
  assert.match(html, /data-journal-config-category="iva" aria-expanded="true"/);
  assert.match(html, /data-journal-config-category="ingresos" aria-expanded="false"/);
  assert.match(html, /data-journal-config-category="compras" aria-expanded="false"/);
  assert.match(html, /data-journal-config-category="bancos" aria-expanded="false"/);
  // El cuerpo de IVA se renderiza sin hidden; los demás, con hidden.
  const ivaBody = html.match(/<div class="journal-config-category-body" id="journal-config-body-iva"([^>]*)>/);
  assert.ok(ivaBody && !/hidden/.test(ivaBody[1]), "el cuerpo de IVA va abierto");
  const ingresosBody = html.match(/<div class="journal-config-category-body" id="journal-config-body-ingresos"([^>]*)>/);
  assert.ok(ingresosBody && /hidden/.test(ingresosBody[1]), "el cuerpo de Ingresos va cerrado");
  resetJournalWorkspace();
});

test("fase 4 · ciclo completo: generar, abrir el borrador, ver partidas, aprobar y exportar en XLSX y CSV", () => {
  resetJournalWorkspace();
  referenceProfile();
  journalState.period = "2026-10";
  journalState.lifecycleAccounts = fullAccounts();
  // Las fuentes llegan a la página por handoff desde el Analizador
  // CFDI: renderJournalWorkspace las re-sincroniza en cada render desde
  // handoffAnalysis. Sin él, el render vaciaría las fuentes y marcaría
  // el borrador como sustituido.
  journalState.handoffAnalysis = { facturas: [referenceInvoice()], pagos: [] };
  // Primer render: syncSources carga las fuentes desde el handoff y
  // fija su huella. Solo después se genera, para que el borrador no
  // se marque como sustituido por un cambio de fuentes.
  renderTab("review");
  journalState.selectedSourceIds = journalState.sources.map((source) => source.sourceId);
  // Generar con los mismos valores que usa el botón Generar de la
  // página (generateDraft → generateLifecycleDrafts con journalState).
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
  const draft = journalState.drafts[0];
  // Partida por partida: lo que genera la página actual (el motor no
  // cambia en esta fase). Venta PUE $1,160.00 por transferencia 03.
  assert.equal(draft.eventKind, "sale_cash");
  assert.deepEqual(
    draft.lines.map((line) => ({ source: line.amountSource, account: line.accountId, side: line.side, minor: line.amount.minor })),
    [
      { source: "payment:03", account: "101-BANCO", side: "debit", minor: "116000" },
      { source: "sales", account: "401-VENTAS", side: "credit", minor: "100000" },
      { source: "outputVat", account: "401-VENTAS", side: "credit", minor: "16000" },
    ],
  );
  assert.deepEqual(draft.errors, []);
  // Abrir el borrador: el detalle muestra las partidas; con las
  // advertencias sin reconocer, el botón pide resolverlas primero.
  let html = renderTab("review");
  assert.match(html, /Revisión 1/);
  assert.match(textOf(html), /1,160\.00/);
  assert.match(textOf(html), /1,000\.00/);
  assert.match(textOf(html), /160\.00/);
  assert.match(html, /Resolver bloqueos para aprobar/);
  // Las advertencias se reconocen como haría el usuario con la casilla
  // «Confirmo que revisé estas advertencias»; entonces Aprobar queda
  // habilitado.
  draft.warningsAcknowledged = true;
  assert.equal(validateJournalDraft(draft, journalState.catalog).canApprove, true);
  html = renderTab("review");
  assert.match(html, /Aprobar esta revisión/);
  assert.doesNotMatch(html, /data-journal-approve[^>]*disabled/, "el botón Aprobar no va deshabilitado tras reconocer advertencias");
  // Aprobar (lo que hace el manejador tras validar) y contabilizar.
  draft.status = "approved";
  draft.approvedAt = new Date().toISOString();
  const posted = postJournalDraft(draft, { now: new Date("2026-10-02T12:00:00.000Z") });
  assert.equal(posted.ok, true);
  journalState.drafts = [posted.draft];
  assert.equal(posted.draft.status, "posted");
  // Exportar en ambos formatos: la póliza contabilizada sale con sus
  // 3 partidas; el borrador aprobado sin contabilizar no saldría.
  const csv = buildPostedJournalCsv(journalState.drafts, { period: "2026-10" });
  assert.equal(csv.fileName, "contaia-polizas-contabilizadas-2026-10.csv");
  assert.equal(csv.rowCount, 1);
  assert.match(csv.content, new RegExp(draft.draftId));
  assert.match(csv.content, /1160\.00/);
  const spec = buildPostedJournalWorkbookSpec(journalState.drafts, { period: "2026-10", generatedAt: "2026-10-02T12:00:00.000Z" });
  assert.equal(spec.fileName, "contaia-polizas-contabilizadas-2026-10.xlsx");
  assert.deepEqual(spec.sheets.map((sheet) => sheet.name), ["Resumen", "Pólizas"]);
  const polizas = spec.sheets[1];
  assert.equal(polizas.rows.length, 4); // encabezado + 3 partidas
  assert.equal(polizas.rows[1][0], draft.draftId);
  assert.equal(polizas.rows[1][7], "1160.00"); // Cargo
  assert.equal(polizas.rows[2][8], "1000.00"); // Abono venta
  assert.equal(polizas.rows[3][8], "160.00"); // Abono IVA
  // La página refleja el ciclo: 1 contabilizada y exportaciones
  // habilitadas; el aviso de cuentas ya no aparece (19/19).
  html = renderTab("review");
  assert.match(html, /1 póliza\(s\) contabilizada\(s\)/);
  assert.doesNotMatch(html, /data-journal-export-posted-xlsx[^>]*disabled/);
  assert.doesNotMatch(html, /data-journal-export-posted-csv[^>]*disabled/);
  assert.equal(countOccurrences(html, "journal-missing-accounts"), 0);
  resetJournalWorkspace();
});

test("fase 4 · CSS: el aviso reutiliza el lenguaje visual de advertencia existente", () => {
  assert.match(JOURNAL_CSS, /\.journal-missing-accounts \{/);
  assert.match(JOURNAL_CSS, /\.journal-missing-accounts \{[^}]*border-left: 3px solid var\(--fiscal-validation\);/);
  assert.match(JOURNAL_CSS, /\.journal-missing-accounts \{[^}]*background: #fff9e8;/);
  assert.match(JOURNAL_CSS, /\.journal-missing-accounts p \{/);
});
