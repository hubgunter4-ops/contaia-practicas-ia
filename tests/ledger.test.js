import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LEDGER_ORIGIN_CFDI,
  buildJournalDraft,
  canGoToStep,
  confirmEntry,
  createLedgerState,
  folioFor,
  ledgerTotals,
  postLedgerEntry,
  prefillFromInvoice,
  resetLedgerState,
  stepRequirements,
  tAccounts,
  validateLedgerEntry,
} from "../src/ledger/ledger.js";
import { toolByDescriptionSlug } from "../src/tools/catalog.js";
import { renderToolFeatureSheet } from "../src/tools/panel.js";
import { toolAnimatedIconHTML } from "../src/landing/tool-icons.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const routes = JSON.parse(readFileSync(new URL("../public/manus-routes.json", import.meta.url), "utf8"));
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const icons = readFileSync(new URL("../src/landing/tool-icons.js", import.meta.url), "utf8");

// Fecha fija para que periodo (2026-11) y fecha del asiento sean estables.
const NOW = new Date("2026-11-10T12:00:00");

function balancedState() {
  const state = createLedgerState({ now: NOW });
  state.origin = "manual";
  state.step = 3;
  state.entry.concept = "Venta factura A-7";
  state.entry.lines = [
    { lineId: "line-1", accountId: "101-BANCO", side: "debit", amountText: "1160.00", concept: "Cobro factura A-7" },
    { lineId: "line-2", accountId: "401-VENTAS", side: "credit", amountText: "1160.00", concept: "Venta factura A-7" },
  ];
  return state;
}

function invoiceSource(companySide) {
  return {
    sourceId: "cfdi-A-7",
    kind: "invoice",
    eventKind: "invoice",
    label: "Factura A-7",
    date: "2026-11-10",
    amount: { minor: "116000", scale: 2, currency: "MXN", quality: "source_decimal_exact" },
    currency: "MXN",
    companySide,
    cfdi: { serieFolio: "A-7", total: "1160.00", emisor: { rfc: "AAA010101AAA" }, receptor: { rfc: "BBB010101BBB" } },
  };
}

test("Bloque 9: folio y totales en centavos (debe = haber)", () => {
  assert.equal(folioFor(1), "LD-0001");
  assert.equal(folioFor(12), "LD-0012");
  const state = balancedState();
  assert.equal(state.entry.period, "2026-11");
  assert.equal(state.entry.date, "2026-11-10");
  const totals = ledgerTotals(state.entry.lines);
  assert.equal(totals.debit, "116000");
  assert.equal(totals.credit, "116000");
  assert.equal(totals.difference, "0");
});

test("Bloque 9: la validación bloquea la confirmación si debe ≠ haber", () => {
  const state = balancedState();
  state.entry.lines[1].amountText = "1000.00";
  const totals = ledgerTotals(state.entry.lines);
  assert.equal(totals.difference, "16000");
  const validation = validateLedgerEntry(state);
  assert.equal(validation.canApprove, false);
  assert.ok(validation.errors.some((error) => error.includes("no cuadra")));
  const result = confirmEntry(state);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("no cuadra")));
  assert.equal(state.savedEntries.length, 0);
});

test("Bloque 9: un asiento cuadrado se guarda como borrador en tu cuenta y avanza el folio", () => {
  const state = balancedState();
  const result = confirmEntry(state);
  assert.equal(result.ok, true);
  assert.equal(result.entry.folio, "LD-0001");
  assert.equal(result.entry.status, "saved");
  assert.equal(result.entry.totals.debit, "116000");
  assert.equal(state.savedEntries.length, 1);
  // Tras confirmar, el folio LD-0002 queda en uso: el siguiente es el 3.
  assert.equal(state.nextFolio, 3);
  assert.equal(state.entry.folio, "LD-0002");
  assert.equal(state.step, 1);
  assert.match(state.notice, /guardado en tu cuenta/);
  assert.match(state.notice, /No se contabilizó/);
});

test("Bloque 9: las cuentas T resumen cargos y abonos por cuenta", () => {
  const state = balancedState();
  const accounts = tAccounts(state.entry.lines, state.catalog);
  assert.equal(accounts.length, 2);
  const banco = accounts.find((account) => account.accountId === "101-BANCO");
  assert.equal(banco.debit, "116000");
  assert.equal(banco.credit, "0");
  assert.equal(banco.balanceSide, "debit");
  const ventas = accounts.find((account) => account.accountId === "401-VENTAS");
  assert.equal(ventas.credit, "116000");
  assert.equal(ventas.balanceSide, "credit");
});

test("Bloque 9: el prellenado desde CFDI refleja la partida doble según el lado de la empresa", () => {
  const issuer = prefillFromInvoice(invoiceSource("issuer"), "issuer");
  assert.equal(issuer.lines[0].accountId, "105-CLIENTES");
  assert.equal(issuer.lines[0].side, "debit");
  assert.equal(issuer.lines[1].accountId, "401-VENTAS");
  assert.equal(issuer.lines[1].side, "credit");
  assert.equal(issuer.lines[0].amountText, "1160.00");
  assert.equal(issuer.concept, "Factura A-7");
  assert.equal(issuer.date, "2026-11-10");
  const receiver = prefillFromInvoice(invoiceSource("receiver"), "receiver");
  assert.equal(receiver.lines[0].accountId, "501-GASTOS");
  assert.equal(receiver.lines[0].side, "debit");
  assert.equal(receiver.lines[1].accountId, "201-PROVEEDORES");
  assert.equal(receiver.lines[1].side, "credit");
  assert.equal(prefillFromInvoice(invoiceSource("issuer"), "unknown").lines[0].accountId, "105-CLIENTES");
});

test("Bloque 9: el borrador pasa por el motor de validación de Pólizas (sin duplicarlo)", () => {
  const state = balancedState();
  const draft = buildJournalDraft(state.entry, state);
  assert.equal(draft.companyLocalId, state.companyLocalId);
  assert.equal(draft.period, "2026-11");
  assert.equal(draft.lines.length, 2);
  assert.equal(draft.lines[0].amount.minor, "116000");
  assert.equal(draft.lines[0].amount.scale, 2);
  assert.equal(validateLedgerEntry(state).canApprove, true);
  // Una línea sin cuenta no es aprobable.
  state.entry.lines[0].accountId = "";
  assert.equal(validateLedgerEntry(state).canApprove, false);
});

test("Bloque 9: los pasos exigen origen, líneas y asiento cuadrado", () => {
  const state = createLedgerState({ now: NOW });
  // Origen manual: el paso 1 se cumple solo con elegirlo (fecha y periodo
  // ya vienen prellenados); el origen CFDI exige factura y papel confirmados.
  assert.equal(stepRequirements(state)[1], true);
  state.origin = LEDGER_ORIGIN_CFDI;
  // Sin factura seleccionada el requisito 1 es falsy (""), no false estricto.
  assert.ok(!stepRequirements(state)[1]);
  state.selectedCfdiSourceId = "cfdi-A-7";
  state.companySide = "issuer";
  assert.equal(stepRequirements(state)[1], true);
  state.origin = "manual";
  assert.equal(canGoToStep(state, 2), true);
  assert.equal(stepRequirements(state)[2], false);
  state.entry.concept = "Venta factura A-7";
  state.entry.lines = balancedState().entry.lines;
  assert.equal(stepRequirements(state)[2], true);
  assert.equal(stepRequirements(state)[4], true);
  state.entry.lines[1].amountText = "1.00";
  assert.equal(stepRequirements(state)[4], false);
});

test("Bloque 9: resetLedgerState devuelve el asistente a su estado inicial", () => {
  const state = balancedState();
  confirmEntry(state);
  assert.equal(state.savedEntries.length, 1);
  resetLedgerState(state);
  assert.equal(state.savedEntries.length, 0);
  // El estado fresco vuelve a empezar en el folio LD-0001 (nextFolio 2).
  assert.equal(state.nextFolio, 2);
  assert.equal(state.entry.folio, "LD-0001");
  assert.equal(state.step, 1);
  assert.equal(state.origin, "manual");
});

test("Bloque 9: el catálogo define Libro diario en el paso 4, como revisión local", () => {
  const tool = toolByDescriptionSlug("libro-diario");
  assert.equal(tool?.id, "ledger");
  assert.equal(tool?.flowStep, 4);
  assert.equal(tool?.section, "ledger");
  assert.equal(tool?.appHash, "libro-diario");
  assert.equal(tool?.availability, "local-review");
  assert.match(tool?.legalBasis, /NIF A-2/);
  assert.match(tool?.detail, /Ya puedes:.*Falta:/);
  assert.match(tool?.notDoes, /No contabiliza/);
  assert.equal(tool?.steps.length, 4);
});

test("Bloque 9: la ficha de Libro diario encadena Pólizas → Libro diario → DIOT", () => {
  const ledger = toolByDescriptionSlug("libro-diario");
  const html = renderToolFeatureSheet(ledger);
  assert.match(html, /Paso 4 de 7/);
  assert.match(html, /8 revisión local/);
  assert.match(html, /Siguiente herramienta: DIOT/);
  assert.match(html, /href="\/descripcion\/diot"/);
  assert.match(renderToolFeatureSheet(toolByDescriptionSlug("polizas")), /Siguiente herramienta: Libro diario/);
  assert.match(renderToolFeatureSheet(toolByDescriptionSlug("polizas")), /href="\/descripcion\/libro-diario"/);
});

test("Bloque 9: la ruta /descripcion/libro-diario existe en servidor, Vercel, rutas y sitemap", () => {
  assert.ok(server.includes("libro-diario"));
  assert.ok(vercel.rewrites.some((rewrite) => rewrite.source === "/descripcion/libro-diario" && rewrite.destination === "/"));
  assert.ok(routes.routes.some((route) => route.path === "/descripcion/libro-diario"));
  assert.ok(sitemap.includes("https://contaia.site/descripcion/libro-diario"));
  assert.equal((sitemap.match(/<url>/g) ?? []).length, 20);
  assert.ok(main.includes("data-ledger-island-host"));
  assert.ok(main.includes('"ledger"'));
  assert.ok(index.includes("/src/ledger/ledger.css"));
});

test("Bloque 9: el icono animado de Libro diario existe y no es variante en preparación", () => {
  assert.ok(icons.includes("ledger:"));
  const html = toolAnimatedIconHTML("ledger");
  assert.match(html, /tool-anim-book/);
  assert.match(html, /tool-anim-balance-ledger/);
  assert.doesNotMatch(html, /preparation/);
});

// Fase 5a: contabilizar un asiento guardado es solo una marca explícita.
test("Fase 5a: postLedgerEntry marca un asiento guardado como contabilizado", () => {
  const state = balancedState();
  const saved = confirmEntry(state);
  assert.equal(saved.ok, true);
  const posted = postLedgerEntry(state, "LD-0001", { now: new Date("2026-11-10T13:00:00.000Z") });
  assert.equal(posted.ok, true);
  assert.equal(posted.entry.status, "posted");
  assert.equal(posted.entry.postedAt, "2026-11-10T13:00:00.000Z");
  assert.equal(state.savedEntries[0].status, "posted");
  assert.match(state.notice, /contabilizado localmente/);
  // No se puede contabilizar dos veces ni un folio inexistente.
  assert.deepEqual(postLedgerEntry(state, "LD-0001"), { ok: false, reason: "not_saved" });
  assert.deepEqual(postLedgerEntry(state, "LD-9999"), { ok: false, reason: "not_found" });
});

test("Fase 5a: la vista muestra Contabilizar en guardados y la exportación solo con contabilizados", async () => {
  const { renderLedgerWorkspace, ledgerState, resetLedgerWorkspace } = await import("../src/ledger/workspace.js");
  resetLedgerWorkspace();
  const state = balancedState();
  Object.assign(ledgerState, state);
  const saved = confirmEntry(ledgerState);
  assert.equal(saved.ok, true);
  let html = renderLedgerWorkspace();
  assert.match(html, /data-ledger-post/);
  assert.match(html, /Contabilizar/);
  assert.match(html, /data-ledger-export-posted-xlsx[^>]*disabled/);
  const posted = postLedgerEntry(ledgerState, "LD-0001", { now: new Date("2026-11-10T13:00:00.000Z") });
  assert.equal(posted.ok, true);
  html = renderLedgerWorkspace();
  assert.match(html, /Contabilizado localmente/);
  assert.doesNotMatch(html, /data-ledger-post/);
  assert.doesNotMatch(html, /data-ledger-export-posted-xlsx[^>]*disabled/);
});
