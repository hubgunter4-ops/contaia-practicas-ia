// ContaIA · Bloque 63: CSP como etiqueta <meta> en index.html.
//
// La meta es la adaptación de la política de cabeceras de
// src/security/headers.js (Bloque 44) SIN frame-ancestors (la meta la
// ignora; eso sigue por cabeceras). Sin 'unsafe-inline' ni
// 'unsafe-eval' en script-src. La meta es defensa en profundidad
// donde no hay cabeceras y segunda capa en escritorio, donde el
// servidor local ya envía la misma política por cabecera.
//
// La política literal del ejemplo de Manuel (default-src 'self';
// script-src 'self';) rompería el sitio: el renderer habla con
// Supabase, Turnstile/hCaptcha y Anam, y los vídeos de clases vienen
// de Drive. Esos orígenes están en la lista y nada más.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTENT_SECURITY_POLICY as WEB_CSP } from "../src/security/headers.js";
import { CONTENT_SECURITY_POLICY as DESKTOP_CSP } from "../electron/security-headers.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(projectRoot, "dist");
const assetVersion = readFileSync(path.join(projectRoot, "ASSET_VERSION"), "utf8").trim();

// Como el test del Bloque 51: reconstruye dist/ solo si está desfasado
// (el build borra dist/ al inicio y reconstruir a mitad de la suite
// dejaría el bundle sin versionar mientras otro test lo lee).
const distIndex = path.join(dist, "index.html");
const distFresh = existsSync(distIndex)
  && readFileSync(distIndex, "utf8").includes(`/src/main.js?v=${assetVersion}`);
if (!distFresh) {
  execFileSync("node", ["scripts/build-site.js"], { cwd: projectRoot, stdio: "pipe" });
}

const publicIndex = readFileSync(path.join(projectRoot, "public", "index.html"), "utf8");
const distIndexHtml = readFileSync(distIndex, "utf8");

function metaCsp(html) {
  const match = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"\s*\/>/);
  assert.ok(match, "falta la meta Content-Security-Policy en index.html");
  return match[1];
}

function directives(policy) {
  return new Map(
    policy.split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

test("csp meta: la meta es la política de cabeceras sin frame-ancestors", () => {
  const expected = WEB_CSP.split("; ")
    .filter((directive) => !directive.startsWith("frame-ancestors"))
    .join("; ");
  assert.equal(metaCsp(publicIndex), expected, "la meta en public/index.html debe ser la política de cabeceras sin frame-ancestors");
  assert.equal(metaCsp(distIndexHtml), expected, "la meta en dist/index.html debe ser la misma");
  assert.equal(DESKTOP_CSP, WEB_CSP, "la CSP del servidor local de escritorio debe ser idéntica a la de la web");
});

test("csp meta: script-src sin unsafe-inline ni unsafe-eval; vídeos de Drive permitidos", () => {
  const policy = directives(metaCsp(distIndexHtml));
  assert.ok(!policy.get("script-src").includes("'unsafe-inline'"));
  assert.ok(!policy.get("script-src").includes("'unsafe-eval'"));
  assert.ok(policy.get("script-src").includes("'self'"));
  assert.ok(policy.get("frame-src").includes("https://drive.google.com"), "el iframe /preview de Drive debe estar permitido");
  assert.ok(policy.get("media-src").includes("https://drive.usercontent.google.com"), "el <video> nativo de Drive debe estar permitido");
  assert.ok(!policy.has("frame-ancestors"), "frame-ancestors se ignora en meta y no debe estar");
});

test("csp meta: la meta va antes de cualquier script y no hay scripts en línea en dist/index.html", () => {
  const metaAt = distIndexHtml.indexOf('http-equiv="Content-Security-Policy"');
  const firstScript = distIndexHtml.search(/<script\b/);
  assert.ok(metaAt > -1 && metaAt < firstScript, "la meta CSP debe ir antes del primer script");
  for (const match of distIndexHtml.matchAll(/<script\b([^>]*)>/g)) {
    const attrs = match[1];
    assert.ok(
      attrs.includes("src=") || attrs.includes('type="application/ld+json"'),
      `script en línea no permitido en dist/index.html: <script${attrs}>`,
    );
  }
});
