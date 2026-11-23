// Bloque 45: textos coherentes y confiables en toda la web.
// Regresiones de copy: cifras, estados por herramienta, taxonomía de
// insignias, Asistente de Nora con cuenta, redirecciones de fichas y
// aviso para visitantes que llegan con un hash de sección.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_AVAILABILITY, TOOL_DEFINITIONS } from "../src/tools/catalog.js";
import { TERMS_SECTIONS } from "../src/legal/legal-pages.js";
import { renderToolsPanel } from "../src/tools/panel.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../src/tools/catalog.js", import.meta.url), "utf8");
const legal = readFileSync(new URL("../src/legal/legal-pages.js", import.meta.url), "utf8");
const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const workpapers = readFileSync(new URL("../src/workpapers/workspace.js", import.meta.url), "utf8");

test("Bloque 45: el curso se anuncia con diez módulos en todas partes, nunca nueve capítulos", () => {
  assert.doesNotMatch(main, /nueve capítulos/i);
  assert.doesNotMatch(catalog, /nueve capítulos/i);
  assert.match(main, /diez módulos semanales/);
  assert.match(main, /Diez módulos organizados en una ruta de diez semanas/);
});

test("Bloque 45: el flujo anuncia siete pasos y diez herramientas, sin inventar pasos", () => {
  assert.match(main, /Siete pasos, once herramientas/);
  assert.doesNotMatch(main, /Siete pasos, en orden/);
  assert.match(main, /Once herramientas en siete pasos: el paso 2 reúne Asistente IA CFDI, Tablas de complementos de pago y Creador de tablas híbrido, el paso 4 reúne Pólizas y Libro diario, y el paso 7 reúne Nómina y Monitor/);
  assert.deepEqual(TOOL_DEFINITIONS.map((tool) => tool.flowStep), [1, 2, 2, 2, 3, 4, 4, 5, 6, 7, 7]);
});

test("Bloque 45: una sola taxonomía de estados en insignias y contadores", () => {
  assert.equal(TOOL_AVAILABILITY.ready.label, "Listo");
  assert.equal(TOOL_AVAILABILITY["local-review"].label, "Revisión local");
  assert.equal(TOOL_AVAILABILITY.demo.label, "Demo");
  assert.equal(TOOL_AVAILABILITY.preparation.label, "En preparación");
  const html = renderToolsPanel();
  assert.match(html, /2 Listo · 9 revisión local/);
  assert.doesNotMatch(main, /Demo disponible/);
  assert.doesNotMatch(catalog, /Demo disponible/);
  assert.doesNotMatch(html, /operativa ·/);
  assert.doesNotMatch(html, /lista ·/);
});

test("Bloque 45: la tarjeta de Nómina no menciona al Monitor; el cierre del flujo es por herramienta", () => {
  const payroll = TOOL_DEFINITIONS.find((tool) => tool.id === "payroll");
  assert.match(payroll.description, /Calcula el neto mensual/);
  assert.doesNotMatch(payroll.description, /Monitor/);
  assert.doesNotMatch(payroll.verifies, /Monitor/);
  assert.match(main, /tool\.id === "payroll"/);
  assert.match(main, /Es el último paso del flujo: Nómina ya calcula ISR e IMSS en revisión local/);
  assert.match(main, /Es el último paso del flujo: el Monitor ya muestra las alertas y vencimientos reales de esta sesión/);
});

test("Bloque 45: Papeles dice Fase 2 real con XLSX, sin códigos internos", () => {
  const workpapersTool = TOOL_DEFINITIONS.find((tool) => tool.id === "workpapers");
  assert.match(workpapersTool.description, /Fase 2 real en el navegador/);
  assert.doesNotMatch(workpapersTool.description, /solo en sesión/);
  assert.match(workpapersTool.verifies, /Fase 2 real/);
  assert.match(workpapersTool.detail, /descargar el XLSX/i);
  assert.doesNotMatch(workpapers, /WP[0-9]/);
  assert.doesNotMatch(workpapers, /E2–E6/);
  // «Lo que hace» incluye Papeles con su alcance real de Fase 2.
  assert.match(main, /Papeles de trabajo: IVA, auditoría y caja ya son reales/);
});

test("Bloque 45: el Asistente de Nora ya no se vende como abierto y exige cuenta", () => {
  assert.doesNotMatch(main, /ASISTENTE ABIERTO/);
  assert.doesNotMatch(main, /Asistente abierto/);
  assert.match(main, /ASISTENTE · NORA/);
  assert.match(main, /Conoce el Asistente de Nora/);
  assert.match(main, /sin seguir una práctica predeterminada\. Requiere cuenta\./);
});

test("Bloque 45: Términos §2 separa Nómina del Monitor con su estado real", () => {
  const section2 = TERMS_SECTIONS.find((section) => section.title.startsWith("2."));
  assert.ok(section2, "falta la sección 2 de términos");
  assert.match(section2.paragraphs.join(" "), /Nómina es revisión local: calcula el neto mensual con ISR, subsidio para el empleo y cuota obrera IMSS/);
  assert.match(section2.paragraphs.join(" "), /El Monitor fiscal es revisión local: muestra las alertas y vencimientos reales de esta sesión, sin inventar alertas/);
  assert.doesNotMatch(legal, /Nómina y Monitor fiscal no calculan, timbran ni presentan nada hoy/);
});

test("Bloque 45: /contacto no promete respuesta por correo ni inventa un correo oficial", () => {
  assert.doesNotMatch(main, /cuando se publique, este formulario enviará tu mensaje a ese canal/);
  assert.match(main, /hoy no podemos responderte por correo/);
  assert.doesNotMatch(main, /soporte@|contacto@contaia|hola@contaia/i);
});

test("Bloque 45: el pie de las fichas /descripcion/* enlaza a Ayuda, que sí existe", () => {
  assert.match(main, /<a href="\/ayuda">Ayuda<\/a><a href="\/registro\?destino=/);
  assert.match(main, /ayuda: \{/);
});

test("Bloque 45: los alias de fichas redirigen a las rutas reales en Vercel, servidor y router", () => {
  const config = JSON.parse(vercel);
  assert.ok(config.redirects.some((rule) => rule.source === "/descripcion/asistente-ia" && rule.destination === "/descripcion/asistente" && rule.permanent === true));
  assert.ok(config.redirects.some((rule) => rule.source === "/descripcion/papeles" && rule.destination === "/descripcion/papeles-trabajo" && rule.permanent === true));
  assert.match(server, /"\/descripcion\/asistente-ia": "\/descripcion\/asistente"/);
  assert.match(server, /"\/descripcion\/papeles": "\/descripcion\/papeles-trabajo"/);
  assert.match(main, /descriptionAlias/);
});

test("Bloque 45: el visitante con #cfdi, #nora, #clases o #herramientas recibe explicación, no solo la portada", () => {
  assert.match(main, /renderPublicHashNotice\(\)/);
  assert.match(main, /Buscabas .*esa sección vive dentro de la app y requiere iniciar sesión/);
  for (const hash of ["cfdi", "nora", "clases", "herramientas"]) {
    assert.ok(main.includes(`${hash}: [`), `falta el destino del hash #${hash}`);
  }
});

test("Bloque 45: ni la landing ni la FAQ dicen que Contabilidad requiere conexión", () => {
  assert.doesNotMatch(main, /Contabilidad requiere conexión/);
  assert.doesNotMatch(main, /Contabilidad requiere una conexión/);
  assert.match(main, /Pólizas, Conciliación, Libro diario, DIOT y Papeles son revisión local/);
});
