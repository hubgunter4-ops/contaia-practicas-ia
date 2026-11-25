// ContaIA · Quitar timbrado de Herramientas: todo local de momento.
// La página de Herramientas no muestra conexiones de timbrado: ni la
// sección "Conexiones por perfil", ni estados por ambiente, ni el
// formulario de registro, ni el pie que pedía conexión autorizada.
// Lo local se conserva: las 4 tarjetas de modo local (Asistente,
// Papeles, Conciliación y DIOT) y los avisos "no timbra" de Nómina,
// que dicen lo que NO se hace y refuerzan que todo es local.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToolsPanel } from "../src/tools/panel.js";
import { toolById } from "../src/tools/catalog.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const panel = readFileSync(new URL("../src/tools/panel.js", import.meta.url), "utf8");
const workspaceSrc = readFileSync(new URL("../src/tools/workspace.js", import.meta.url), "utf8");

function panelWithProfile() {
  return renderToolsPanel({ workspace: {
    profiles: [{ id: "profile-1", legal_name: "ContaIA Uno", rfc: "CID010101AB1", tax_regime: "601", active: true }],
    selectedProfileId: "profile-1",
    connections: [
      { tool_key: "cfdi", environment: "sandbox", status: "pending" },
      { tool_key: "accounting", environment: "production", status: "connected" },
    ],
    alerts: [], deadlines: [], loaded: true,
  } });
}

test("Herramientas: el panel no muestra la sección de conexiones ni estados por ambiente", () => {
  const html = panelWithProfile();
  assert.doesNotMatch(html, /Conexiones por perfil/);
  assert.doesNotMatch(html, /ESTADO POR AMBIENTE/);
  assert.doesNotMatch(html, /tools-connections/);
  assert.doesNotMatch(html, /ESTADO DE INTEGRACIÓN/);
  assert.doesNotMatch(html, /Cargando conexiones/);
  assert.doesNotMatch(html, /consultar sus conexiones/);
  assert.doesNotMatch(html, /data-tools-connection-form/);
  assert.doesNotMatch(html, /connection-open/);
  assert.doesNotMatch(html, /data-environment="/);
  assert.doesNotMatch(html, /tools-connection-row/);
  assert.doesNotMatch(html, /Registrar pendiente/);
  assert.doesNotMatch(html, /timbrado/i);
  assert.doesNotMatch(html, /requieren conexión autorizada/);
  // La página sigue coherente: perfil, señales y herramientas intactos.
  assert.match(html, /Herramientas fiscales con claridad/);
  assert.match(html, /Perfil fiscal/);
  assert.match(html, /ACTIVIDAD Y ALERTAS/);
  assert.match(html, /Sigue el flujo, paso a paso/);
  assert.match(html, /Todo en local/);
  assert.match(html, /Nada se envía a servicios externos/);
  assert.doesNotMatch(html, /habilitar conexiones por empresa/);
});

test("Herramientas: las tarjetas de modo local se conservan, sin estados por ambiente", () => {
  const html = panelWithProfile();
  const cards = [...html.matchAll(/<article class="tools-card[\s\S]*?<\/article>/g)].map(([card]) => card);
  assert.equal(cards.length, 11);
  for (const card of cards) {
    if (card.includes('data-tool-card="reconciliation"')) assert.match(card, /Sin conexión · archivos locales/);
    if (card.includes('data-tool-card="diot"')) assert.match(card, /No conecta al SAT/);
    if (card.includes('data-tool-card="workpapers"')) assert.match(card, /Papeles reales · en tu cuenta/);
    if (card.includes('data-tool-card="cfdi-ai"')) assert.match(card, /En tu navegador · después del análisis/);
    assert.doesNotMatch(card, /ESTADO DE INTEGRACIÓN/);
    assert.doesNotMatch(card, /data-environment="/);
  }
});

test("Herramientas: un formulario de conexión guardado ya no se pinta", () => {
  const html = renderToolsPanel({ workspace: {
    connectionForm: { tool_key: "accounting" }, selectedProfileId: "profile-1",
    profiles: [], connections: [],
  } });
  assert.doesNotMatch(html, /data-tools-connection-form/);
  assert.doesNotMatch(html, /connection-record/);
  assert.doesNotMatch(html, /Registro de Contabilidad/);
});

test("Nómina: la ficha ya no lista el timbrado como pendiente; el límite local se conserva", () => {
  const payroll = toolById("payroll");
  assert.doesNotMatch(payroll.detail, /timbrado/i);
  assert.match(payroll.detail, /Ya puedes: calcular el neto mensual/);
  assert.match(payroll.notDoes, /No timbra recibos/);
  assert.match(payroll.notDoes, /no genera CFDI de nómina/);
});

test("main: no hay cableado hacia el formulario de conexiones", () => {
  assert.doesNotMatch(main, /connection-open/);
  assert.doesNotMatch(main, /openToolConnectionForm/);
  assert.doesNotMatch(main, /saveToolConnection/);
  assert.doesNotMatch(main, /data-tools-connection-form/);
  assert.match(main, /openFiscalProfileForm/);
});

test("workspace: no hay formulario ni guardado de conexiones", () => {
  assert.doesNotMatch(workspaceSrc, /openToolConnectionForm/);
  assert.doesNotMatch(workspaceSrc, /saveToolConnection/);
  assert.doesNotMatch(workspaceSrc, /connectionForm/);
  assert.doesNotMatch(workspaceSrc, /No se pudieron cargar las conexiones/);
  assert.match(workspaceSrc, /loadProfileConnections/);
  assert.match(workspaceSrc, /saveFiscalProfile/);
});

test("panel: la fuente ya no define estados ni ambientes de conexión", () => {
  assert.doesNotMatch(panel, /CONNECTION_STATES/);
  assert.doesNotMatch(panel, /CONNECTION_ENVIRONMENTS/);
  assert.doesNotMatch(panel, /CONNECTION_LEGEND_STATES/);
  assert.doesNotMatch(panel, /renderConnectionStatusBadge/);
  assert.doesNotMatch(panel, /renderConnectionForm/);
  assert.doesNotMatch(panel, /renderConnections\(workspace\)/);
});
