import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_DEFINITIONS, nextToolInFlow, toolByDescriptionSlug } from "../src/tools/catalog.js";
import { renderToolFeatureSheet, renderToolTechSheet } from "../src/tools/panel.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const routes = JSON.parse(readFileSync(new URL("../public/manus-routes.json", import.meta.url), "utf8"));
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

const SLUGS = ["cfdi", "asistente", "tablas-pagos", "tablas-hibrido", "conciliacion", "polizas", "libro-diario", "diot", "papeles-trabajo", "nomina", "monitor"];

test("Bloque 6: cada herramienta tiene slug de descripción, sección y hash in-app", () => {
  assert.deepEqual(
    TOOL_DEFINITIONS.map((tool) => tool.descriptionSlug),
    ["cfdi", "asistente", "tablas-pagos", "tablas-hibrido", "conciliacion", "polizas", "libro-diario", "diot", "papeles-trabajo", "nomina", "monitor"],
  );
  assert.equal(toolByDescriptionSlug("cfdi")?.id, "cfdi");
  assert.equal(toolByDescriptionSlug("asistente")?.id, "cfdi-ai");
  assert.equal(toolByDescriptionSlug("polizas")?.id, "accounting");
  assert.equal(toolByDescriptionSlug("libro-diario")?.id, "ledger");
  assert.equal(toolByDescriptionSlug("papeles-trabajo")?.id, "workpapers");
  assert.equal(toolByDescriptionSlug("nomina")?.id, "payroll");
  assert.equal(toolByDescriptionSlug("monitor")?.id, "monitor");
  assert.equal(toolByDescriptionSlug("curso"), null);
  assert.equal(toolByDescriptionSlug("inexistente"), null);
  assert.equal(toolByDescriptionSlug("conciliacion")?.section, "reconciliation");
  assert.equal(toolByDescriptionSlug("polizas")?.section, "journal");
  assert.equal(toolByDescriptionSlug("libro-diario")?.section, "ledger");
  assert.equal(toolByDescriptionSlug("asistente")?.section, "advisor");
  assert.equal(toolByDescriptionSlug("nomina")?.section, "payroll");
});

test("Bloque 6: la ficha pública muestra paso, estado, contador y ficha técnica completa", () => {
  for (const tool of TOOL_DEFINITIONS) {
    const html = renderToolFeatureSheet(tool);
    assert.match(html, new RegExp(`data-testid="tool-feature-${tool.id}"`));
    assert.match(html, new RegExp(`Paso ${tool.flowStep} de 7`));
    assert.match(html, /2 Listo · 9 revisión local/);
    assert.ok(html.includes(tool.legalBasis), `${tool.id}: falta fundamento`);
    assert.ok(html.includes(tool.needs), `${tool.id}: falta qué necesitas`);
    assert.ok(html.includes(tool.verifies), `${tool.id}: falta qué verifica`);
    assert.ok(html.includes(tool.notDoes), `${tool.id}: falta qué NO hace`);
    for (const step of tool.steps) assert.ok(html.includes(step), `${tool.id}: falta paso "${step}"`);
    assert.match(html, new RegExp(`/registro\\?destino=${tool.descriptionSlug}`), `${tool.id}: falta Abrir en Herramientas`);
    assert.match(html, /href="\/#herramientas"/, `${tool.id}: falta enlace al flujo completo`);
  }
  // La ficha es la misma fuente de verdad que la tarjeta del panel.
  assert.equal(renderToolFeatureSheet(TOOL_DEFINITIONS[0]).includes("CFF Arts. 29 y 29-A"), true);
  assert.equal(renderToolTechSheet(TOOL_DEFINITIONS[0]).includes("CFF Arts. 29 y 29-A"), true);
});

test("Bloque 6: la ficha encadena la siguiente herramienta y el paso 7 no tiene siguiente", () => {
  const chain = TOOL_DEFINITIONS.map((tool) => [tool.id, nextToolInFlow(tool.id)?.descriptionSlug ?? null]);
  assert.deepEqual(chain, [
    ["cfdi", "asistente"],
    ["cfdi-ai", "tablas-pagos"],
    ["pagos-tabla", "tablas-hibrido"],
    ["tablas-hibrido", "conciliacion"],
    ["reconciliation", "polizas"],
    ["accounting", "libro-diario"],
    ["ledger", "diot"],
    ["diot", "papeles-trabajo"],
    ["workpapers", "nomina"],
    ["payroll", null],
    ["monitor", null],
  ]);
  assert.match(renderToolFeatureSheet(TOOL_DEFINITIONS[0]), /Siguiente herramienta: Asistente IA CFDI/);
  assert.match(renderToolFeatureSheet(TOOL_DEFINITIONS[0]), /href="\/descripcion\/asistente"/);
  assert.match(renderToolFeatureSheet(TOOL_DEFINITIONS[7]), /Siguiente herramienta: Papeles de trabajo IA/);
  assert.match(renderToolFeatureSheet(TOOL_DEFINITIONS[9]), /último paso del flujo/);
  assert.doesNotMatch(renderToolFeatureSheet(TOOL_DEFINITIONS[9]), /Siguiente herramienta:/);
  assert.equal(renderToolFeatureSheet(null), "");
});

test("Bloque 6: Nómina ya calcula: su ficha es de revisión local y abre la calculadora", () => {
  const tool = TOOL_DEFINITIONS.find((item) => item.id === "payroll");
  const html = renderToolFeatureSheet(tool);
  assert.match(html, /Revisión local/);
  assert.match(html, /Abrir en Herramientas/);
  assert.equal(tool.actionLabel, "Abrir calculadora");
  assert.match(html, /Calcula el neto mensual/);
  assert.doesNotMatch(html, /En preparación/);
  assert.doesNotMatch(html, /No existe módulo/);
  assert.doesNotMatch(html, /Abrir analizador|Abrir asistente/);
});

test("Bloque 29: el Monitor ya tiene ficha de revisión local con sus alertas reales", () => {
  const tool = TOOL_DEFINITIONS.find((item) => item.id === "monitor");
  const html = renderToolFeatureSheet(tool);
  assert.match(html, /Revisión local/);
  assert.match(html, /Ya puedes: ver las alertas reales de CFDI, Pólizas, Conciliación, DIOT y Papeles/);
  assert.doesNotMatch(html, /No hay alertas ni vencimientos mostrados aquí/);
});

test("Bloque 6: las páginas /descripcion/<herramienta> existen en rutas, servidor y SEO", () => {
  for (const slug of SLUGS) {
    const path = `/descripcion/${slug}`;
    assert.ok(vercel.rewrites.some((rule) => rule.source === path), `${path} falta en vercel.json`);
    assert.ok(routes.routes.some((route) => route.path === path), `${path} falta en manus-routes.json`);
    assert.ok(sitemap.includes(`https://contaia.site${path}`), `${path} falta en sitemap.xml`);
  }
  assert.match(server, /conciliacion\|polizas\|libro-diario\|diot\|papeles-trabajo\|nomina\|monitor\|tablas-pagos\|tablas-hibrido/);
  assert.match(main, /descripcion\\\/\(cfdi\|asistente\|anam\|curso\|conciliacion\|polizas\|libro-diario\|diot\|papeles-trabajo\|nomina\|monitor\|tablas-pagos\|tablas-hibrido\)/);
});

test("Bloque 6: la página pública usa la ficha del catálogo y curso enlaza a su sección real", () => {
  assert.match(main, /renderToolFeatureSheet\(tool\)/);
  assert.match(main, /toolByDescriptionSlug\(/);
  assert.match(main, /const toolSlug = FEATURE_TOOL\[featureId\]/);
  for (const slug of SLUGS) assert.ok(main.includes(`"${slug}"`), `falta entrada de ${slug} en PUBLIC_FEATURES o FEATURE_TOOL`);
  assert.match(main, /Ver la ruta de Aprende en la página principal/);
  assert.match(main, /href="\/\#aprende"/);
  assert.match(styles, /\.public-tool-feature/);
  assert.match(styles, /\.public-tool-feature-actions/);
});

test("Bloque 48: el enlace secundario de la ficha es legible sobre su tarjeta clara", () => {
  // La regla base de .public-secondary-cta es blanca (pensada para fondos
  // oscuros) y la ficha usa fondo claro: sin variante, el enlace
  // «Ver el flujo completo» era invisible. La variante de la ficha usa
  // tinta oscura en reposo y jade al pasar el cursor.
  const rule = styles.match(/\.public-tool-feature \.public-secondary-cta \{[^}]*\}/);
  assert.ok(rule, "falta la variante clara de .public-secondary-cta en la ficha");
  assert.match(rule[0], /color:\s*#123b43/i);
  assert.doesNotMatch(rule[0], /color:\s*#fff/i);
  const hover = styles.match(/\.public-tool-feature \.public-secondary-cta:hover \{[^}]*\}/);
  assert.ok(hover, "falta el hover de la variante clara");
  assert.match(hover[0], /color:\s*#16866f/i);
});
