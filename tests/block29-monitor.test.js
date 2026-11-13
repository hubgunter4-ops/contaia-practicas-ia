import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_DEFINITIONS, toolByDescriptionSlug } from "../src/tools/catalog.js";
import { TOOL_ANIMATED_ICON_PREPARATION_IDS } from "../src/landing/tool-icons.js";
import {
  MONITOR_SEVERITIES,
  MONITOR_SOURCES,
  collectMonitorAlerts,
  summarizeMonitor,
  summarizeMonitorSources,
  upcomingDueDates,
} from "../src/monitor/aggregator.js";
import {
  clearAllMonitorSignals,
  clearMonitorSignals,
  readMonitorSignals,
  recordMonitorSignals,
  shouldRecordMonitorSignals,
} from "../src/monitor/signals.js";
import { renderMonitorWorkspace, resetMonitorWorkspace } from "../src/monitor/workspace.js";
import { bindMonitorWorkspace, monitorState } from "../src/monitor/workspace.js";
import { mountIsland } from "../src/monitor/island.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../src/tools/catalog.js", import.meta.url), "utf8");
const panel = readFileSync(new URL("../src/tools/panel.js", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

function signalsWith(overrides = {}) {
  const signals = {};
  for (const [source, data] of Object.entries(overrides)) {
    signals[source] = { recordedAt: "2026-11-11T12:00:00.000Z", data };
  }
  return signals;
}

test("Bloque 29: el Monitor agrega las alertas reales de CFDI con su severidad", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    cfdi: {
      alerts: [
        { code: "duplicate_uuid", count: 2, severity: "review" },
        { code: "payment_without_invoice", count: 1, severity: "review" },
        { code: "estimated_tax_unmatched", count: 1, severity: "caution" },
      ],
      invoiceCount: 4,
      paymentCount: 3,
    },
  }));
  assert.equal(alerts.length, 3);
  assert.ok(alerts.every((alert) => alert.source === "cfdi"));
  assert.ok(alerts.every((alert) => alert.severity === "review"));
  assert.equal(alerts.find((alert) => alert.code === "duplicate_uuid").count, 2);
  assert.equal(alerts.find((alert) => alert.code === "duplicate_uuid").title, "UUID de factura repetido");
  assert.equal(alerts.find((alert) => alert.code === "estimated_tax_unmatched").title, "IVA estimado sin factura vinculada");
});

test("Bloque 29: el Monitor agrega hallazgos abiertos de Pólizas, sin los cerrados", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    journal: {
      findings: [
        { code: "CFDI-POL-001", severity: "blocking", message: "Falta el CFDI de origen", recommendedAction: "Carga el CFDI." },
        { code: "CFDI-AUD-002", severity: "high", message: "Saldo sin liquidar", recommendedAction: "Revisa el saldo." },
      ],
      openCount: 2,
    },
  }));
  assert.equal(alerts.length, 2);
  assert.ok(alerts.every((alert) => alert.source === "journal"));
  assert.equal(alerts.find((alert) => alert.code === "CFDI-POL-001").severity, "blocking");
  assert.equal(alerts.find((alert) => alert.code === "CFDI-AUD-002").severity, "high");
  // Dos hallazgos con el mismo código y severidad se agrupan en una alerta.
  const grouped = collectMonitorAlerts(signalsWith({
    journal: {
      findings: [
        { code: "CFDI-POL-001", severity: "blocking", message: "Falta el CFDI de origen", recommendedAction: "Carga el CFDI." },
        { code: "CFDI-POL-001", severity: "blocking", message: "Falta el CFDI de origen", recommendedAction: "Carga el CFDI." },
      ],
      openCount: 2,
    },
  }));
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].count, 2);
});

test("Bloque 29: el Monitor agrega las decisiones pendientes de Conciliación", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    reconciliation: { generalPending: 3, withdrawalsPending: 2 },
  }));
  assert.equal(alerts.length, 2);
  assert.ok(alerts.every((alert) => alert.source === "reconciliation"));
  assert.equal(alerts.find((alert) => alert.code === "pending_decision").count, 3);
  assert.equal(alerts.find((alert) => alert.code === "withdrawal_pending_decision").count, 2);
  // Sin pendientes no hay alertas de Conciliación.
  assert.deepEqual(collectMonitorAlerts(signalsWith({ reconciliation: { generalPending: 0, withdrawalsPending: 0 } })), []);
});

test("Bloque 29: el Monitor agrega los bloqueos de DIOT con severidad bloqueante", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    diot: {
      issues: [
        { kind: "error", code: "rfc_missing", message: "El proveedor nacional requiere un RFC con estructura válida." },
        { kind: "warning", code: "derived_amount", message: "Los importes provienen del análisis numérico actual." },
      ],
      canDownload: false,
    },
  }));
  assert.equal(alerts.length, 2);
  assert.ok(alerts.every((alert) => alert.source === "diot"));
  assert.equal(alerts.find((alert) => alert.code === "rfc_missing").severity, "blocking");
  assert.equal(alerts.find((alert) => alert.code === "derived_amount").severity, "review");
});

test("Bloque 29: el Monitor agrega las advertencias de Papeles de trabajo", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    workpapers: {
      status: "needs_review",
      warnings: [{ id: "formula_mismatch", severity: "blocking", message: "El IVA neto no coincide con trasladado − acreditable." }],
      periodId: "2026-10",
      type: "vat",
    },
  }));
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].source, "workpapers");
  assert.equal(alerts[0].severity, "blocking");
  assert.equal(alerts[0].title, "El IVA neto no coincide con trasladado − acreditable.");
  // Un papel confirmado y sin advertencias no aporta alertas.
  assert.deepEqual(collectMonitorAlerts(signalsWith({ workpapers: { status: "ready", warnings: [], periodId: "2026-10", type: "vat" } })), []);
});

test("Bloque 29: sin datos no hay alertas ni ceros engañosos", () => {
  assert.deepEqual(collectMonitorAlerts({}), []);
  assert.deepEqual(collectMonitorAlerts(signalsWith({ cfdi: null })), []);
  const summary = summarizeMonitor([]);
  assert.equal(summary.total, 0);
  assert.deepEqual(summary.bySeverity, { blocking: 0, high: 0, review: 0, info: 0 });
  const sources = summarizeMonitorSources({}, []);
  assert.equal(sources.length, 5);
  assert.ok(sources.every((source) => !source.hasData && source.alertCount === 0));
  // Una fuente sin datos nunca aporta alertas de otra fuente.
  const onlyCfdi = collectMonitorAlerts(signalsWith({
    cfdi: { alerts: [{ code: "duplicate_uuid", count: 1, severity: "review" }], invoiceCount: 1, paymentCount: 0 },
  }));
  assert.equal(onlyCfdi.length, 1);
  assert.ok(onlyCfdi.every((alert) => alert.source === "cfdi"));
});

test("Bloque 29: el resumen cuenta por severidad y por origen", () => {
  const alerts = collectMonitorAlerts(signalsWith({
    cfdi: { alerts: [{ code: "duplicate_uuid", count: 2, severity: "review" }], invoiceCount: 2, paymentCount: 0 },
    journal: { findings: [{ code: "CFDI-POL-001", severity: "blocking", message: "Falta el CFDI de origen", recommendedAction: "Carga el CFDI." }], openCount: 1 },
  }));
  const summary = summarizeMonitor(alerts);
  assert.equal(summary.total, 3);
  assert.equal(summary.bySeverity.blocking, 1);
  assert.equal(summary.bySeverity.review, 2);
  assert.equal(summary.bySource.cfdi, 2);
  assert.equal(summary.bySource.journal, 1);
  assert.equal(summary.bySource.diot, 0);
  const sources = summarizeMonitorSources(signalsWith({
    cfdi: { alerts: [{ code: "duplicate_uuid", count: 2, severity: "review" }], invoiceCount: 2, paymentCount: 0 },
    journal: { findings: [{ code: "CFDI-POL-001", severity: "blocking", message: "Falta el CFDI de origen", recommendedAction: "Carga el CFDI." }], openCount: 1 },
  }), alerts);
  assert.ok(sources.find((source) => source.source === "cfdi").hasData);
  assert.ok(!sources.find((source) => source.source === "diot").hasData);
});

test("Bloque 29: los vencimientos salen de las reglas genéricas del calendario fiscal", () => {
  const dueDates = upcomingDueDates(new Date("2026-11-11T12:00:00Z"));
  assert.equal(dueDates.length, 7);
  assert.ok(dueDates.every((due) => due.daysUntil >= 0));
  for (let index = 1; index < dueDates.length; index += 1) {
    assert.ok(dueDates[index - 1].date <= dueDates[index].date, "los vencimientos van ordenados por fecha");
  }
  const monthly = dueDates.find((due) => due.id === "declaracion-mensual");
  assert.equal(monthly.date, "2026-12-17");
  assert.equal(monthly.daysUntil, 36);
  const diot = dueDates.find((due) => due.id === "diot-mensual");
  assert.equal(diot.date, "2026-12-17");
  const aguinaldo = dueDates.find((due) => due.id === "aguinaldo");
  assert.equal(aguinaldo.date, "2026-12-20");
  assert.equal(aguinaldo.daysUntil, 39);
  const annualMorales = dueDates.find((due) => due.id === "declaracion-anual-morales");
  assert.equal(annualMorales.date, "2027-03-31");
  const annualFisicas = dueDates.find((due) => due.id === "declaracion-anual-fisicas");
  assert.equal(annualFisicas.date, "2027-04-30");
  const ptuMorales = dueDates.find((due) => due.id === "ptu-morales");
  assert.equal(ptuMorales.date, "2027-05-31");
  const ptuFisicas = dueDates.find((due) => due.id === "ptu-fisicas");
  assert.equal(ptuFisicas.date, "2027-06-30");
});

test("Bloque 29: los vencimientos no se quedan en el pasado", () => {
  const onAnnualDay = upcomingDueDates(new Date("2026-03-31T12:00:00Z"));
  assert.equal(onAnnualDay.find((due) => due.id === "declaracion-anual-morales").daysUntil, 0);
  const afterAnnualDay = upcomingDueDates(new Date("2026-04-01T12:00:00Z"));
  assert.equal(afterAnnualDay.find((due) => due.id === "declaracion-anual-morales").date, "2027-03-31");
  assert.ok(afterAnnualDay.every((due) => due.daysUntil >= 0));
});

test("Bloque 29: el almacén de señales registra, lee y borra por fuente", () => {
  clearAllMonitorSignals();
  assert.deepEqual(readMonitorSignals(), {});
  assert.equal(recordMonitorSignals("cfdi", null), false);
  assert.deepEqual(readMonitorSignals(), {});
  assert.equal(recordMonitorSignals("cfdi", { alerts: [], invoiceCount: 1, paymentCount: 0 }), true);
  assert.equal(recordMonitorSignals("inexistente", { alerts: [] }), false);
  const signals = readMonitorSignals();
  assert.ok(signals.cfdi);
  assert.equal(signals.cfdi.data.invoiceCount, 1);
  assert.equal(typeof signals.cfdi.recordedAt, "string");
  assert.equal(clearMonitorSignals("cfdi"), true);
  assert.deepEqual(readMonitorSignals(), {});
  recordMonitorSignals("diot", { issues: [], canDownload: true });
  recordMonitorSignals("journal", { findings: [], openCount: 0 });
  clearAllMonitorSignals();
  assert.deepEqual(readMonitorSignals(), {});
});

test("Bloque 29: las islas registran al navegar, no al cerrar sesión", () => {
  assert.equal(shouldRecordMonitorSignals("navigation"), true);
  assert.equal(shouldRecordMonitorSignals("route-change"), true);
  assert.equal(shouldRecordMonitorSignals("host-replaced"), true);
  assert.equal(shouldRecordMonitorSignals("auth-signout"), false);
  assert.equal(shouldRecordMonitorSignals("session-change"), false);
});

test("Bloque 29: la vista muestra «Sin datos» sin señales y las alertas con señales", () => {
  clearAllMonitorSignals();
  resetMonitorWorkspace();
  const empty = renderMonitorWorkspace();
  assert.match(empty, /Sin datos todavía/);
  assert.match(empty, /El Monitor no inventa alertas/);
  assert.match(empty, /No valida ante el SAT/);
  assert.match(empty, /Vencimientos del calendario fiscal/);
  assert.match(empty, /Declaración mensual de pagos provisionales y retenciones/);
  recordMonitorSignals("cfdi", {
    alerts: [{ code: "duplicate_uuid", count: 2, severity: "review" }],
    invoiceCount: 2,
    paymentCount: 0,
  });
  const withData = renderMonitorWorkspace();
  assert.doesNotMatch(withData, /Sin datos todavía/);
  assert.match(withData, /UUID de factura repetido/);
  assert.match(withData, /× 2/);
  assert.match(withData, /Abrir Analizador CFDI/);
  assert.match(withData, /CFDI<\/strong><span>2 alertas abiertas · registrado/);
  assert.match(withData, /DIOT<\/strong><span>Sin datos: todavía no se cargó nada en esta herramienta\./);
  clearAllMonitorSignals();
  resetMonitorWorkspace();
});

test("Bloque 29: el catálogo pone al Monitor en revisión local, con pasos reales", () => {
  const monitor = toolByDescriptionSlug("monitor");
  assert.equal(monitor.availability, "local-review");
  assert.equal(monitor.section, "monitor");
  assert.equal(monitor.appHash, "monitor");
  assert.equal(monitor.actionLabel, "Abrir Monitor");
  assert.equal(monitor.flowStep, 7);
  assert.match(monitor.detail, /Ya puedes:.*Falta:/);
  assert.match(monitor.notDoes, /No valida ante el SAT/);
  assert.match(monitor.notDoes, /no inventa alertas/);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "local-review").length, 6);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "preparation").length, 1);
  assert.equal(TOOL_DEFINITIONS.filter((tool) => tool.availability === "preparation")[0].id, "payroll");
  assert.deepEqual([...TOOL_ANIMATED_ICON_PREPARATION_IDS], ["payroll"]);
  assert.match(catalog, /Nómina \(en preparación\) y Monitor fiscal \(revisión local\)/);
});

test("Bloque 29: la landing ya no dice que el Monitor no existe", () => {
  assert.doesNotMatch(main, /Nómina y Monitor fiscal siguen en preparación/);
  assert.doesNotMatch(main, /Nómina y Monitor fiscal quedan al final porque aún no existen como módulo/);
  assert.doesNotMatch(main, /Nómina y Monitor fiscal están en preparación/);
  assert.match(main, /el Monitor ya muestra las alertas y vencimientos reales de esta sesión, y Nómina sigue en preparación/);
  assert.match(main, /Pólizas, Conciliación, Libro diario, DIOT, Papeles y Monitor fiscal son revisión local/);
  assert.match(main, /Monitor fiscal: alertas y vencimientos reales de esta sesión\./);
});

test("Bloque 29: la ficha del último paso tampoco dice que el Monitor sigue en preparación", () => {
  assert.doesNotMatch(panel, /Nómina y Monitor fiscal siguen en preparación/);
  assert.match(panel, /el Monitor ya muestra las alertas y vencimientos reales de esta sesión, y Nómina sigue en preparación/);
});

test("Bloque 29: la ficha de Papeles ya no se describe como una demo ficticia", () => {
  assert.doesNotMatch(main, /Papeles de trabajo: una demo para explorar\./);
  assert.doesNotMatch(main, /Demo local con datos ficticios: no consulta fuentes reales ni genera archivos\./);
  assert.match(main, /Papeles de trabajo: IVA, auditoría y caja ya son reales\./);
  assert.match(main, /la demo ficticia sigue disponible como modo «Práctica»/);
});

test("Bloque 29: la isla se monta con el contrato del IslandManager y se destruye limpia", async () => {
  clearAllMonitorSignals();
  resetMonitorWorkspace();
  recordMonitorSignals("cfdi", {
    alerts: [{ code: "duplicate_uuid", count: 1, severity: "review" }],
    invoiceCount: 1,
    paymentCount: 0,
  });
  const listeners = {};
  const host = {
    innerHTML: "",
    replaceChildren() { this.innerHTML = ""; },
    addEventListener(type, handler) { (listeners[type] ??= []).push(handler); },
    removeEventListener(type, handler) { listeners[type] = (listeners[type] ?? []).filter((fn) => fn !== handler); },
  };
  const instance = await mountIsland({ host, islandId: "monitor", session: { epoch: 0 } });
  assert.equal(typeof instance.destroy, "function");
  assert.match(host.innerHTML, /Monitor fiscal/);
  assert.match(host.innerHTML, /UUID de factura repetido/);
  assert.equal(instance.sessionEpoch, 0);
  // El botón Actualizar re-renderiza (delegación en el host).
  const clickHandlers = listeners.click ?? [];
  assert.ok(clickHandlers.length > 0);
  host.innerHTML = "<p>contenido viejo</p>";
  clickHandlers.forEach((handler) => handler({ target: { closest: (selector) => (selector === "[data-monitor-refresh]" ? {} : null) } }));
  assert.match(host.innerHTML, /Monitor fiscal/);
  // El filtro de severidad cambia el estado y re-renderiza.
  const changeHandlers = listeners.change ?? [];
  assert.ok(changeHandlers.length > 0);
  changeHandlers.forEach((handler) => handler({
    target: { closest: () => ({ dataset: { monitorFilter: "severity" }, value: "blocking" }) },
  }));
  assert.equal(monitorState.severityFilter, "blocking");
  const errors = await instance.destroy("navigation");
  assert.deepEqual(errors, []);
  assert.equal(host.innerHTML, "");
  assert.equal(monitorState.severityFilter, "all");
  clearAllMonitorSignals();
  resetMonitorWorkspace();
});

test("Bloque 29: el bind delega en el host y sobrevive al re-render", () => {
  resetMonitorWorkspace();
  let updates = 0;
  const listeners = {};
  const host = {
    addEventListener(type, handler) { (listeners[type] ??= []).push(handler); },
    removeEventListener(type, handler) { listeners[type] = (listeners[type] ?? []).filter((fn) => fn !== handler); },
  };
  const cleanupScope = {
    addEventListener(target, type, handler) { target.addEventListener(type, handler); },
  };
  bindMonitorWorkspace(host, { onUpdate: () => { updates += 1; }, cleanupScope });
  (listeners.click ?? []).forEach((handler) => handler({ target: { closest: () => null } }));
  assert.equal(updates, 0);
  (listeners.click ?? []).forEach((handler) => handler({ target: { closest: (selector) => (selector === "[data-monitor-refresh]" ? {} : null) } }));
  assert.equal(updates, 1);
  (listeners.change ?? []).forEach((handler) => handler({
    target: { closest: () => ({ dataset: { monitorFilter: "source" }, value: "diot" }) },
  }));
  assert.equal(monitorState.sourceFilter, "diot");
  assert.equal(updates, 2);
  resetMonitorWorkspace();
});

test("Bloque 29: el Monitor está montado como isla del Paso 7", () => {
  assert.match(main, /syncMonitorIsland\(\)/);
  assert.match(main, /data-monitor-island-host/);
  assert.match(main, /\["monitor", "monitor"\]/);
  assert.match(main, /state\.section === "monitor" \? "ContaIA Herramientas · Monitor fiscal"/);
  assert.match(main, /tool === "monitor"/);
  assert.match(indexHtml, /\/src\/monitor\/monitor\.css/);
  assert.match(main, /clearAllMonitorSignals\(\)/);
  assert.match(main, /resetMonitorWorkspace\(\)/);
  assert.ok(MONITOR_SEVERITIES.length === 4);
  assert.deepEqual(Object.keys(MONITOR_SOURCES), ["cfdi", "journal", "reconciliation", "diot", "workpapers"]);
});
