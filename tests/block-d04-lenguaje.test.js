import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GATEWAY_MODE_LABEL,
  LOCAL_PROVIDER,
  tutorModeBadgeHTML,
  tutorModeLabel,
} from "../src/tutor/api.js";
import { cfdiState, renderCfdiWorkspace } from "../src/cfdi/workspace.js";

// D-04 Lenguaje de contador (Aurea, 2026-11-22): la redacción exacta
// sustituye a la del PR #22 donde choque. Los identificadores internos
// (cfdi.summary, intent_router, Web Worker, RLS) solo aparecen tras el
// enlace "Detalles técnicos y privacidad", nunca a la vista.

const workspace = readFileSync(new URL("../src/cfdi/workspace.js", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../src/app/worker-bridge.js", import.meta.url), "utf8");
const plannerApi = readFileSync(new URL("../src/cfdi/ai/planner-api.js", import.meta.url), "utf8");

function resetCfdiState() {
  Object.assign(cfdiState, {
    analysis: null, fileCount: 0, queuedFiles: [], queueMessage: "", status: "empty",
    error: "", activeTab: "overview", savedRuns: [], historyBusy: false,
    configStatus: "disabled", configMessage: "", user: null,
    aiResult: null, aiBusy: false, aiQuery: "", aiError: "",
  });
}

test("Nora responde con reglas fiscales y, si hace falta, con IA", () => {
  assert.equal(GATEWAY_MODE_LABEL, "Nora responde con reglas fiscales y, si hace falta, con IA");
  assert.equal(tutorModeLabel(LOCAL_PROVIDER.id), "Nora responde con reglas fiscales");
  assert.equal(tutorModeLabel("gateway"), "Nora responde con reglas fiscales y, si hace falta, con IA");
  assert.equal(tutorModeLabel("openai"), "");
  const localBadge = tutorModeBadgeHTML(LOCAL_PROVIDER.id);
  const gatewayBadge = tutorModeBadgeHTML("gateway");
  assert.match(localBadge, /Nora responde con reglas fiscales/);
  assert.match(gatewayBadge, /Nora responde con reglas fiscales y, si hace falta, con IA/);
  for (const badge of [localBadge, gatewayBadge]) {
    assert.doesNotMatch(badge, /Modo/);
    assert.doesNotMatch(badge, /OpenAI/);
    assert.doesNotMatch(badge, /Gateway/);
    assert.doesNotMatch(badge, /Kimi/);
  }
  assert.doesNotMatch(workspace, /Modo local · sin modelo/);
  assert.doesNotMatch(workspace, /Nora · AI Gateway/);
});

test("la pantalla principal del CFDI muestra las tres frases exactas y el enlace de detalles", () => {
  try {
    resetCfdiState();
    const html = renderCfdiWorkspace();
    assert.match(html, /Tus XML no salen de tu computadora/);
    assert.match(html, /Solo tú puedes ver tu historial/);
    assert.match(html, /Detalles técnicos y privacidad/);
    const details = html.match(/<details class="cfdi-tech-details">[\s\S]*?<\/details>/);
    assert.ok(details, "el desplegable de detalles técnicos existe en la pantalla principal");
    assert.match(details[0], /Web Worker/);
    assert.match(details[0], /RLS/);
    assert.match(details[0], /router determinista/);
    assert.match(details[0], /planner remoto/);
    assert.match(details[0], /cfdi\.summary/);
    assert.doesNotMatch(html, /Router determinista local/);
    assert.doesNotMatch(html, /ARTEFACTO TRAZABLE/);
    assert.doesNotMatch(html, /LOCAL-FIRST/);
    assert.doesNotMatch(html, /SUPABASE · ACCESO PERSONAL/);
  } finally {
    resetCfdiState();
  }
});

test("el resultado de la IA traduce los identificadores internos a lenguaje llano", () => {
  try {
    resetCfdiState();
    cfdiState.analysis = {
      summary: { invoiceCount: 1, matchedPayments: 0, paymentCount: 0, conceptCount: 0, alerts: [], totalsByCurrency: [] },
      facturas: [], pagos: [], conceptos: [],
    };
    cfdiState.status = "ready";
    cfdiState.aiResult = {
      status: "completed",
      intent: { id: "cfdi.summary" },
      evidence: { calculation: "cfdi.summary" },
      artifact: null,
      nextActions: [],
      error: null,
    };
    const html = renderCfdiWorkspace();
    assert.match(html, /RESULTADO · Resumen del análisis/);
    assert.match(html, /Nora responde con reglas fiscales y, si hace falta, con IA/);
    // El único cfdi.summary visible está tras el enlace de detalles.
    const visible = html.replace(/<details class="cfdi-tech-details">[\s\S]*?<\/details>/, "");
    assert.doesNotMatch(visible, /cfdi\.summary/);
    assert.doesNotMatch(visible, /intent_router/);
  } finally {
    resetCfdiState();
  }
});

test("los errores del análisis en tu computadora no nombran al Web Worker", () => {
  assert.doesNotMatch(bridge, /Web Worker/);
  assert.doesNotMatch(bridge, /al Worker/);
  assert.doesNotMatch(bridge, /del Worker/);
  assert.doesNotMatch(bridge, /El Worker/);
  assert.match(bridge, /en tu computadora/);
  assert.doesNotMatch(plannerApi, /El planner CFDI respondió/);
  assert.doesNotMatch(plannerApi, /La petición del planner/);
  assert.doesNotMatch(plannerApi, /El planner devolvió/);
});
