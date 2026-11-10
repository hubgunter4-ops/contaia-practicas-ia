import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const ROUTES = ["/terminos", "/cookies", "/contacto"];

test("las rutas legales están en manus-routes.json, vercel.json y sitemap.xml", () => {
  const routes = JSON.parse(read("public/manus-routes.json")).routes.map((r) => r.path);
  const vercel = JSON.parse(read("vercel.json"));
  const rewrites = vercel.rewrites.map((r) => r.source);
  const sitemap = read("public/sitemap.xml");
  const server = read("server.js");
  for (const route of ROUTES) {
    assert.ok(routes.includes(route), `falta ${route} en manus-routes.json`);
    assert.ok(rewrites.includes(route), `falta rewrite de ${route} en vercel.json`);
    assert.ok(sitemap.includes(`https://contaia.site${route}`), `falta ${route} en sitemap.xml`);
    assert.equal(rewrites.filter((r) => r === route).length, 1, `rewrite duplicado de ${route}`);
    assert.ok(server.includes(`"${route}"`), `falta ${route} en la lista de rutas del servidor local (server.js)`);
  }
  assert.ok(server.includes('"/robots.txt"') && server.includes('"/sitemap.xml"'), "el servidor local debe servir robots.txt y sitemap.xml");
});

test("la landing enlaza términos, privacidad, cookies y contacto y avisa que no es asesoría", () => {
  const main = read("src/main.js");
  assert.match(main, /no son asesoría fiscal, contable ni legal/);
  for (const route of ["/terminos", "/privacidad", "/cookies", "/contacto"]) {
    assert.ok(main.includes(`href="${route}"`), `falta enlace a ${route} en main.js`);
  }
  const index = read("public/index.html");
  for (const route of ROUTES) {
    assert.ok(index.includes(`href="${route}"`), `falta enlace a ${route} en el HTML estático`);
  }
  assert.match(index, /no es asesoría fiscal, contable ni legal/);
});

test("las páginas legales están registradas en PUBLIC_INFO_PAGES", () => {
  const main = read("src/main.js");
  for (const page of ["terminos", "cookies", "contacto"]) {
    assert.ok(new RegExp(`^  ${page}: \\{`, "m").test(main), `falta ${page} en PUBLIC_INFO_PAGES`);
  }
});
