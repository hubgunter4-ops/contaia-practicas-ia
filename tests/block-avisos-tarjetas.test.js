import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FEED_VISIBLE_COUNT,
  isSatFeedUrl,
  isValidFeedLink,
  loadFeedItems,
  normalizeFeedItems,
  renderFeedItem,
  renderFeedSection,
} from "../src/landing/feed.js";

const feedJson = JSON.parse(readFileSync(new URL("../data/feed.json", import.meta.url), "utf8"));
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

const NOW = new Date("2026-11-23T12:00:00Z");

test("Avisos tarjetas: isSatFeedUrl solo acepta el portal oficial del SAT", () => {
  assert.equal(isSatFeedUrl("https://www.sat.gob.mx"), true);
  assert.equal(isSatFeedUrl("https://www.sat.gob.mx/personas"), true);
  assert.equal(isSatFeedUrl("/descripcion/diot"), false, "las rutas internas nunca son fuente");
  assert.equal(isSatFeedUrl("https://ejemplo.com"), false);
  assert.equal(isSatFeedUrl("http://www.sat.gob.mx"), false);
  assert.equal(isSatFeedUrl(""), false);
  assert.equal(isSatFeedUrl(null), false);
  assert.equal(isSatFeedUrl(undefined), false);
});

test("Avisos tarjetas: la tarjeta verificada muestra sello y enlace a la fuente oficial", () => {
  const [item] = normalizeFeedItems([{
    id: "v1", fecha: "2026-11-20", categoria: "Aviso", titulo: "Aviso verificado", resumen: "Resumen verificado.",
    verificado: true, fuente: "SAT", fuenteUrl: "https://www.sat.gob.mx/comunicados",
  }], NOW);
  assert.equal(item.verificado, true);
  assert.equal(item.fuente, "SAT");
  assert.equal(item.fuenteUrl, "https://www.sat.gob.mx/comunicados");
  const html = renderFeedItem(item);
  assert.match(html, /public-feed-verified/);
  assert.match(html, /<span aria-hidden="true">✓<\/span> Verificado · SAT/);
  assert.match(html, /public-feed-item--verified/);
  assert.match(html, /href="https:\/\/www\.sat\.gob\.mx\/comunicados"/);
  assert.match(html, /Ir al portal del SAT/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
});

test("Avisos tarjetas: sin fuenteUrl del SAT no hay sello y el ítem sigue visible", () => {
  const items = normalizeFeedItems([
    { id: "mala", fecha: "2026-11-20", categoria: "Aviso", titulo: "Fuente mala", resumen: "R.", verificado: true, fuente: "SAT", fuenteUrl: "https://ejemplo.com/aviso" },
    { id: "interna", fecha: "2026-11-20", categoria: "Aviso", titulo: "Fuente interna", resumen: "R.", verificado: true, fuente: "SAT", fuenteUrl: "/descripcion/diot" },
    { id: "sin-fuente", fecha: "2026-11-20", categoria: "Aviso", titulo: "Sin fuente", resumen: "R.", verificado: true },
  ], NOW);
  assert.equal(items.length, 3, "los ítems se conservan aunque la fuente sea inválida");
  for (const item of items) {
    assert.equal(item.fuenteUrl, null, `${item.id}: fuenteUrl inválida se descarta`);
    assert.equal(item.verificado, false, `${item.id}: sin fuente válida no hay verificación`);
    const html = renderFeedItem(item);
    assert.doesNotMatch(html, /Verificado/);
    assert.doesNotMatch(html, /public-feed-verified/);
    assert.doesNotMatch(html, /public-feed-item--verified/);
  }
});

test("Avisos tarjetas: verificado false nunca muestra sello, aunque la URL sea del SAT", () => {
  const [item] = normalizeFeedItems([{
    id: "f1", fecha: "2026-11-20", categoria: "Consejo", titulo: "T", resumen: "R.",
    verificado: false, fuente: "SAT", fuenteUrl: "https://www.sat.gob.mx",
  }], NOW);
  assert.equal(item.verificado, false);
  assert.equal(item.fuenteUrl, "https://www.sat.gob.mx", "la URL válida se conserva como dato");
  const html = renderFeedItem(item);
  assert.doesNotMatch(html, /public-feed-verified/);
  assert.doesNotMatch(html, /✓ Verificado/);
});

test("Avisos tarjetas: compatibilidad con ítems viejos sin campos de verificación", () => {
  const [item] = normalizeFeedItems([{
    id: "viejo", fecha: "2026-11-20", categoria: "Calendario fiscal", titulo: "Viejo", resumen: "R.",
  }], NOW);
  assert.equal(item.verificado, false);
  assert.equal(item.fuente, null);
  assert.equal(item.fuenteUrl, null);
  const html = renderFeedItem(item);
  assert.doesNotMatch(html, /Verificado/);
  assert.doesNotMatch(html, /public-feed-verified/);
  assert.match(html, /Viejo/);
  // Render directo de un objeto sin los campos nuevos (como en Bloque 27).
  const directo = renderFeedItem({ id: "d", fecha: "2026-11-20", categoria: "Aviso", titulo: "T", resumen: "R.", enlace: "https://www.sat.gob.mx" });
  assert.doesNotMatch(directo, /Verificado/);
  assert.match(directo, /Ir al portal del SAT/);
});

test("Avisos tarjetas: la cuadrícula conserva el comportamiento de Ver todos los avisos", () => {
  const items = normalizeFeedItems(feedJson.items, new Date("2026-11-11T12:00:00Z"));
  const collapsed = renderFeedSection(items);
  assert.match(collapsed, /class="public-feed-list public-feed-grid"/);
  assert.equal((collapsed.match(/<article class="public-feed-item/g) || []).length, 7, "7 tarjetas");
  assert.equal((collapsed.match(/ hidden/g) || []).length, 2, "los 2 ítems extra van ocultos");
  assert.match(collapsed, /Ver todos los avisos \(7\)/);
  const expanded = renderFeedSection(items, { expanded: true });
  assert.doesNotMatch(expanded, / hidden/);
  assert.match(expanded, /public-feed-grid/);
  // La sección sigue cerrando con el disclaimer y el enlace al SAT.
  assert.match(collapsed, /Información general, no es un aviso oficial del SAT/);
  assert.match(collapsed, /href="https:\/\/www\.sat\.gob\.mx"/);
});

test("Avisos tarjetas: data/feed.json marca verificado solo el consejo con enlace al SAT", () => {
  const verificados = feedJson.items.filter((item) => item.verificado === true);
  assert.deepEqual(verificados.map((item) => item.id), ["verifica-portal-sat"]);
  const item = verificados[0];
  assert.equal(item.fuente, "SAT");
  assert.equal(item.fuenteUrl, "https://www.sat.gob.mx");
  assert.ok(isValidFeedLink(item.fuenteUrl));
  assert.ok(isSatFeedUrl(item.fuenteUrl));
  // El resto del contenido queda intacto: 7 ítems, mismos ids.
  assert.equal(feedJson.items.length, 7);
  const normalized = normalizeFeedItems(feedJson.items, new Date("2026-11-11T12:00:00Z"));
  const sat = normalized.find((entry) => entry.id === "verifica-portal-sat");
  assert.equal(sat.verificado, true);
  const html = renderFeedItem(sat);
  assert.match(html, /Verificado · SAT/);
  // enlace y fuenteUrl son la misma URL: no se duplica el enlace.
  assert.equal((html.match(/Ir al portal del SAT/g) || []).length, 1);
});

test("Avisos tarjetas: enlace distinto de la fuente se muestra junto al enlace oficial", () => {
  const [item] = normalizeFeedItems([{
    id: "doble", fecha: "2026-11-20", categoria: "Aviso", titulo: "T", resumen: "R.",
    enlace: "/descripcion/diot", verificado: true, fuente: "SAT", fuenteUrl: "https://www.sat.gob.mx",
  }], NOW);
  const html = renderFeedItem(item);
  assert.match(html, /href="https:\/\/www\.sat\.gob\.mx"/);
  assert.match(html, /href="\/descripcion\/diot"/);
  assert.match(html, /Abrir en ContaIA/);
});

test("Avisos tarjetas: la fuente del sello se escapa y tiene valor por defecto SAT", () => {
  const [item] = normalizeFeedItems([{
    id: "esc", fecha: "2026-11-20", categoria: "Aviso", titulo: "T", resumen: "R.",
    verificado: true, fuente: "<b>SAT</b>", fuenteUrl: "https://www.sat.gob.mx",
  }], NOW);
  const html = renderFeedItem(item);
  assert.doesNotMatch(html, /<b>SAT<\/b>/);
  assert.match(html, /Verificado · &lt;b&gt;SAT&lt;\/b&gt;/);
  const [sinFuente] = normalizeFeedItems([{
    id: "def", fecha: "2026-11-20", categoria: "Aviso", titulo: "T", resumen: "R.",
    verificado: true, fuenteUrl: "https://www.sat.gob.mx",
  }], NOW);
  assert.match(renderFeedItem(sinFuente), /Verificado · SAT/);
});

test("Avisos tarjetas: los estilos definen la cuadrícula responsiva y el sello", () => {
  assert.match(styles, /\.public-feed-list \{[^}]*display: grid/);
  assert.match(styles, /@media \(min-width: 640px\) \{ \.public-feed-list \{ grid-template-columns: repeat\(2,/);
  assert.match(styles, /@media \(min-width: 1024px\) \{ \.public-feed-list \{ grid-template-columns: repeat\(3,/);
  assert.match(styles, /\.public-feed-verified \{[^}]*--badge-ready-bg/);
  assert.match(styles, /\.public-feed-item--verified \{/);
  assert.match(styles, /\.public-feed-item \{ display: flex; flex-direction: column;/);
});

test("Avisos tarjetas: la carga desde feed.json conserva el sello verificado", async () => {
  const items = await loadFeedItems(async () => ({ ok: true, json: async () => feedJson }));
  assert.equal(items.length, 7);
  const sat = items.find((item) => item.id === "verifica-portal-sat");
  assert.equal(sat.verificado, true);
  assert.equal(sat.fuenteUrl, "https://www.sat.gob.mx");
  assert.equal(FEED_VISIBLE_COUNT, 5);
});
