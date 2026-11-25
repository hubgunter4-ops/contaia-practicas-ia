import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FEED_CATEGORIES,
  FEED_URL,
  FEED_VISIBLE_COUNT,
  isValidFeedLink,
  formatFeedDate,
  loadFeedItems,
  normalizeFeedItems,
  renderFeedItem,
  renderFeedSection,
} from "../src/landing/feed.js";

const feedJson = JSON.parse(readFileSync(new URL("../data/feed.json", import.meta.url), "utf8"));
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

const sample = [
  { id: "a", fecha: "2026-11-11", categoria: "Aviso", titulo: "Aviso viejo", resumen: "Resumen A." },
  { id: "b", fecha: "2026-11-10", categoria: "Consejo", titulo: "Consejo", resumen: "Resumen B.", fijado: true },
  { id: "c", fecha: "2026-11-11", categoria: "Calendario fiscal", titulo: "Calendario", resumen: "Resumen C.", fijado: true },
  { id: "d", fecha: "2026-11-12", categoria: "Aviso", titulo: "Vencido", resumen: "Resumen D.", vigenteHasta: "2026-11-11" },
  { id: "e", fecha: "2026-11-12", categoria: "Aviso", titulo: "Vigente hasta hoy", resumen: "Resumen E.", vigenteHasta: "2026-11-12" },
];

test("Bloque 27: categorías cerradas y constantes del feed", () => {
  assert.deepEqual([...FEED_CATEGORIES], ["Aviso", "Calendario fiscal", "Cambio fiscal", "Consejo"]);
  assert.equal(FEED_URL, "/data/feed.json");
  assert.equal(FEED_VISIBLE_COUNT, 5);
});

test("Bloque 27: fijados primero, luego fecha descendente; vencidos fuera", () => {
  const now = new Date("2026-11-12T12:00:00Z");
  const items = normalizeFeedItems(sample, now);
  // "d" venció el 11 (vigenteHasta 2026-11-11 < hoy 12) y queda fuera;
  // "e" vence hoy y sigue visible.
  assert.deepEqual(items.map((item) => item.id), ["c", "b", "e", "a"]);
  assert.equal(items[0].fijado, true);
  assert.equal(items[1].fijado, true);
});

test("Bloque 27: se descartan ítems inválidos y enlaces no permitidos", () => {
  const items = normalizeFeedItems([
    { id: "ok", fecha: "2026-11-11", categoria: "Aviso", titulo: "Bien", resumen: "R." },
    { id: "sin-titulo", fecha: "2026-11-11", categoria: "Aviso", resumen: "R." },
    { id: "mala-fecha", fecha: "11/11/2026", categoria: "Aviso", titulo: "T", resumen: "R." },
    { id: "mala-categoria", fecha: "2026-11-11", categoria: "Noticia", titulo: "T", resumen: "R." },
    { id: "enlace-malo", fecha: "2026-11-11", categoria: "Aviso", titulo: "T", resumen: "R.", enlace: "https://ejemplo.com/aviso" },
    { id: "enlace-sat", fecha: "2026-11-11", categoria: "Consejo", titulo: "T", resumen: "R.", enlace: "https://www.sat.gob.mx" },
    { id: "enlace-interno", fecha: "2026-11-11", categoria: "Consejo", titulo: "T", resumen: "R.", enlace: "/descripcion/diot" },
  ], new Date("2026-11-11T12:00:00Z"));
  assert.deepEqual(items.map((item) => item.id), ["enlace-interno", "enlace-malo", "enlace-sat", "ok"]);
  assert.equal(items.find((item) => item.id === "enlace-malo").enlace, null);
  assert.equal(items.find((item) => item.id === "enlace-sat").enlace, "https://www.sat.gob.mx");
  assert.equal(items.find((item) => item.id === "enlace-interno").enlace, "/descripcion/diot");
  assert.equal(isValidFeedLink("https://ejemplo.com"), false);
  assert.equal(isValidFeedLink("/descripcion/cfdi"), true);
  assert.deepEqual(normalizeFeedItems(null), []);
  assert.equal(normalizeFeedItems("no-array").length, 0);
});

test("Bloque 27: la fecha se muestra legible en español", () => {
  assert.equal(formatFeedDate("2026-11-11"), "11 de noviembre de 2026");
  assert.equal(formatFeedDate("no-fecha"), "");
});

test("Bloque 27: el HTML de los ítems se escapa y el enlace externo abre en otra pestaña", () => {
  const html = renderFeedItem({
    id: "x", fecha: "2026-11-11", categoria: "Aviso", titulo: "<script>alert(1)</script>",
    resumen: "Resumen con <b>etiquetas</b> y & ampersand.", enlace: "https://www.sat.gob.mx", fijado: true,
  });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;b&gt;etiquetas&lt;\/b&gt;/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /Fijado/);
  assert.match(html, /datetime="2026-11-11"/);
  const internal = renderFeedItem({
    id: "y", fecha: "2026-11-11", categoria: "Consejo", titulo: "T", resumen: "R.", enlace: "/descripcion/diot",
  });
  assert.doesNotMatch(internal, /target="_blank"/);
  assert.match(internal, /href="\/descripcion\/diot"/);
});

test("Bloque 27: la sección muestra 5 y ofrece ver todos; expandida muestra todos", () => {
  const items = normalizeFeedItems(feedJson.items, new Date("2026-11-11T12:00:00Z"));
  assert.equal(items.length, 7);
  const collapsed = renderFeedSection(items);
  assert.match(collapsed, /Avisos y calendario fiscal/);
  assert.match(collapsed, /Ver todos los avisos \(7\)/);
  assert.match(collapsed, /data-action="feed-show-all"/);
  assert.equal((collapsed.match(/ hidden/g) || []).length, 2, "los 2 ítems extra van ocultos");
  assert.match(collapsed, /Información general, no es un aviso oficial del SAT/);
  assert.match(collapsed, /href="https:\/\/www\.sat\.gob\.mx"/);
  const expanded = renderFeedSection(items, { expanded: true });
  assert.doesNotMatch(expanded, / hidden/);
  assert.match(expanded, /data-action="feed-show-less"/);
  assert.match(expanded, /Ver menos avisos/);
  const few = renderFeedSection(items.slice(0, 3));
  assert.doesNotMatch(few, /feed-show-all/);
});

test("Bloque 27: sin ítems hay estado vacío honesto, no error", () => {
  const html = renderFeedSection([]);
  assert.match(html, /Aún no hay avisos publicados/);
  assert.doesNotMatch(html, /feed-show-all/);
  assert.match(html, /Información general, no es un aviso oficial del SAT/);
});

test("Bloque 27: la carga tolera JSON ausente o inválido", async () => {
  const ok = await loadFeedItems(async () => ({ ok: true, json: async () => feedJson }));
  assert.equal(ok.length, 7);
  assert.equal(ok[0].fijado, true);
  const notFound = await loadFeedItems(async () => ({ ok: false, status: 404 }));
  assert.deepEqual(notFound, []);
  const broken = await loadFeedItems(async () => { throw new Error("red caída"); });
  assert.deepEqual(broken, []);
  const noFetch = await loadFeedItems(null);
  assert.deepEqual(noFetch, []);
});

test("Bloque 27: data/feed.json inicial es válido y honesto", () => {
  assert.equal(feedJson.version, 1);
  assert.ok(Array.isArray(feedJson.items));
  assert.ok(feedJson.items.length >= 6 && feedJson.items.length <= 8, `contenido inicial: ${feedJson.items.length} ítems`);
  const ids = new Set();
  for (const item of feedJson.items) {
    assert.ok(item.id && !ids.has(item.id), `id duplicado o vacío: ${item.id}`);
    ids.add(item.id);
    assert.ok(FEED_CATEGORIES.includes(item.categoria), `categoría inválida: ${item.categoria}`);
    assert.match(item.fecha, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(item.titulo?.length > 0 && item.resumen?.length > 0);
    if (item.enlace) assert.ok(isValidFeedLink(item.enlace), `enlace no permitido: ${item.enlace}`);
    if (item.vigenteHasta) assert.match(item.vigenteHasta, /^\d{4}-\d{2}-\d{2}$/);
  }
  const titles = feedJson.items.map((item) => item.titulo).join(" ");
  assert.doesNotMatch(titles, /reforma 2026|nuevo decreto|comunicado del SAT/i, "el contenido inicial no inventa reformas ni comunicados");
  const categories = new Set(feedJson.items.map((item) => item.categoria));
  assert.ok(categories.has("Calendario fiscal") && categories.has("Aviso") && categories.has("Consejo"));
});

test("Bloque 27: la landing monta el feed y el botón de expandir", () => {
  assert.match(main, /<section class="public-feed" id="avisos" aria-labelledby="public-feed-title" data-reveal>/);
  assert.match(main, /<div data-feed-host>/);
  assert.match(main, /async function loadPublicFeed\(\)/);
  assert.match(main, /void loadPublicFeed\(\);/);
  assert.match(main, /await import\("\.\/landing\/feed\.js"\)/);
  assert.match(main, /action\.dataset\.action === "feed-show-all" \|\| action\.dataset\.action === "feed-show-less"/);
  assert.match(main, /public-feed-item--extra/);
  // La sección va después de la demo y antes del flujo de 7 pasos.
  const feedAt = main.indexOf('class="public-feed"');
  const demoAt = main.indexOf('id="public-demo-title"');
  const flowAt = main.indexOf("${renderPublicToolFlow()}");
  assert.ok(demoAt < feedAt && feedAt < flowAt, "el feed va entre la demo y el flujo");
  assert.match(styles, /\.public-landing--dark \.public-feed \{/);
  assert.match(styles, /\.public-feed-badge--calendario/);
  assert.match(styles, /\.public-feed-toggle/);
});
