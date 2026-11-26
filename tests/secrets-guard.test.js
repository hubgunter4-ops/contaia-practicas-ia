// Fase 3, Paso 20 — Guarda de secretos verificada en el bundle.
//
// La guarda (scripts/check-secrets.mjs) busca en el bundle del
// cliente cualquier credencial de Supabase de servidor y hace
// fallar el build si aparece; además /api/cfdi/config no debe
// entregar ninguna credencial de esta capa.
//
// Lo que fija este test:
// - La guarda detecta el FORMATO, no solo el valor actual: una
//   clave falsa con formato real (`sb_secret_…`, `sb_publishable_…`
//   o JWT con rol service_role) la hace saltar, así que protege
//   también las claves futuras.
// - La guarda NO se confunde con lo que no es una clave: la
//   palabra `service_role` sola, el nombre de la variable sin
//   valor, el validador de formato del propio código, el comentario
//   `sb_secret_...` ni la clave falsa sin formato real de los
//   tests de rutas.
// - Los hallazgos nunca exponen el valor encontrado: el informe
//   lo enmascara.
// - La prueba deliberada del plan: una clave falsa con el formato
//   real en un archivo de cliente hace fallar el escaneo (el
//   build, en CI).
// - /api/cfdi/config entrega la clave publicable por diseño y
//   ninguna credencial de servicio, aunque la clave de servicio
//   esté configurada en el entorno del servidor.
//
// Todas las claves de este archivo son FALSAS a propósito (llevan
// la marca FALSO): ninguna es ni ha sido una clave real. Ninguna
// cifra de la fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  findSecretsInText,
  isServiceRoleJwt,
  maskSecret,
  scanDirectory,
  scanResponseText,
} from "../scripts/check-secrets.mjs";
import { handleCfdiConfig } from "../src/cfdi/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Claves FALSAS con formato real (marca FALSO inconfundible).
const SECRETA_FALSA = "sb_secret_FALSO0123456789abcdefghij";
const PUBLICABLE_FALSA = "sb_publishable_FALSO0123456789abcdefghij";
// La clave falsa sin formato real de los tests de rutas (Pasos
// 12-19): larga y sin espacios, pero sin formato `sb_…`.
const CLAVE_SIN_FORMATO = "clave-de-servicio-de-prueba-sin-formato-real";

function fakeJwt(role) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ role, sub: "falso" })).toString("base64url");
  return `${header}.${payload}.firma-falsa-falsa-falsa`;
}

function fakeRequest({ method = "GET", headers = {} } = {}) {
  return {
    method,
    url: "/api/cfdi/config",
    headers,
    socket: { remoteAddress: "127.0.0.1" },
    async *[Symbol.asyncIterator]() {},
  };
}

function fakeResponse() {
  const res = {
    status: null,
    headers: {},
    body: "",
    setHeader(clave, valor) { this.headers[String(clave).toLowerCase()] = valor; },
    writeHead(status, headers = {}) { this.status = status; Object.assign(this.headers, headers); },
    end(cuerpo = "") { this.body = String(cuerpo); },
  };
  return res;
}

async function llamarConfig(env) {
  resetSharedRateLimiters();
  const request = fakeRequest();
  const response = fakeResponse();
  await handleCfdiConfig(request, response, env);
  return { response, json: JSON.parse(response.body || "{}") };
}

test("guarda: la clave secreta falsa con formato real hace saltar la guarda", () => {
  const findings = findSecretsInText(`const key = "${SECRETA_FALSA}";`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].pattern, "supabase-secret-key");
  // El informe enmascara el valor: nunca expone la clave completa.
  assert.equal(findings[0].value, maskSecret(SECRETA_FALSA));
  assert.equal(findings[0].value.includes(SECRETA_FALSA.slice(8)), false);
});

test("guarda: la clave publicable falsa con formato real se marca en el bundle", () => {
  const findings = findSecretsInText(`const key = "${PUBLICABLE_FALSA}";`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].pattern, "supabase-publishable-key");
});

test("guarda: la clave publicable se permite en la respuesta de una ruta pública", () => {
  const findings = scanResponseText(JSON.stringify({ enabled: true, publishableKey: PUBLICABLE_FALSA }));
  assert.deepEqual(findings, []);
  // Pero la secreta nunca se permite, ni en una respuesta.
  assert.equal(scanResponseText(JSON.stringify({ key: SECRETA_FALSA })).length, 1);
});

test("guarda: el JWT falso con rol service_role hace saltar la guarda", () => {
  const token = fakeJwt("service_role");
  assert.equal(isServiceRoleJwt(token), true);
  const findings = findSecretsInText(`Authorization: Bearer ${token}`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].pattern, "service-role-jwt");
});

test("guarda: un JWT falso con otro rol no hace saltar la guarda", () => {
  assert.equal(isServiceRoleJwt(fakeJwt("anon")), false);
  assert.equal(isServiceRoleJwt(fakeJwt("authenticated")), false);
  assert.deepEqual(findSecretsInText(`Bearer ${fakeJwt("anon")}`), []);
  assert.deepEqual(findSecretsInText("Bearer esto.no-es-un-jwt"), []);
});

test("guarda: lo que no es una clave no hace saltar la guarda", () => {
  // La palabra sola en código o documentación.
  assert.deepEqual(findSecretsInText("sin ninguna clave service_role y el resto"), []);
  // El nombre de la variable sin valor (leerlo de process.env).
  assert.deepEqual(findSecretsInText("const k = env.SUPABASE_SERVICE_ROLE_KEY || \"\";"), []);
  assert.deepEqual(findSecretsInText("// entorno SUPABASE_SERVICE_ROLE_KEY; nunca llega al navegador"), []);
  // El comentario con el formato truncado (`sb_secret_...`).
  assert.deepEqual(findSecretsInText("// `sb_secret_...`: en ambos casos es larga y sin espacios."), []);
  // El validador de formato del propio código (el texto del patrón
  // no es una clave: tras el prefijo viene `[`, no un carácter).
  assert.deepEqual(findSecretsInText("if (!/^sb_publishable_[A-Za-z0-9_-]{12,200}$/.test(key)) return null;"), []);
  // La URL del proyecto sola: es pública por diseño.
  assert.deepEqual(findSecretsInText("https://rjdhfajtttejskhuplzq.supabase.co"), []);
  // La clave falsa sin formato real de los tests de rutas.
  assert.deepEqual(findSecretsInText(`const CLAVE_FALSA = "${CLAVE_SIN_FORMATO}";`), []);
  // Texto limpio.
  assert.deepEqual(findSecretsInText("export const x = 1;\n// nada que ver aquí\n"), []);
});

test("guarda: la variable con valor asignado sí hace saltar la guarda", () => {
  const findings = findSecretsInText(`SUPABASE_SERVICE_ROLE_KEY="${SECRETA_FALSA}"`);
  assert.equal(findings.length, 2, "el valor asignado y la propia clave secreta");
  assert.equal(findings.some((f) => f.pattern === "service-role-key-value"), true);
});

test("guarda: el escaneo de un directorio limpio pasa y el de uno con clave falla", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guarda-secretos-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "main.js"), "export const x = 1;\n");
  writeFileSync(join(dir, "index.html"), "<html></html>\n");
  assert.deepEqual(scanDirectory(dir), []);
  // La prueba deliberada del plan: una clave falsa con el formato
  // real en un archivo de cliente hace fallar el escaneo (el build,
  // en CI). El archivo se crea en un directorio temporal, no en el
  // repo: ninguna clave, ni falsa, se deja en el código.
  writeFileSync(join(dir, "src", "cliente.js"), `const key = "${SECRETA_FALSA}";\n`);
  const results = scanDirectory(dir);
  assert.equal(results.length, 1);
  assert.equal(results[0].file, join("src", "cliente.js"));
  assert.equal(results[0].findings[0].pattern, "supabase-secret-key");
  assert.equal(results[0].findings[0].value.includes(SECRETA_FALSA.slice(8)), false);
});

test("guarda: el workflow de CI tiene el job de secretos que corre la guarda", () => {
  const workflow = readFileSync(join(root, ".github", "workflows", "tests.yml"), "utf8");
  assert.match(workflow, /^  secrets:$/m);
  assert.match(workflow, /node scripts\/check-secrets\.mjs/);
  assert.match(workflow, /name: Secrets guard/);
});

test("/api/cfdi/config no entrega ninguna credencial de servicio aunque esté configurada", async () => {
  const env = {
    SUPABASE_URL: "https://falso-prueba-12345.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: PUBLICABLE_FALSA,
    SUPABASE_SERVICE_ROLE_KEY: SECRETA_FALSA,
    TURNSTILE_SECRET_KEY: "falso",
  };
  const { response, json } = await llamarConfig(env);
  assert.equal(response.status, 200);
  assert.equal(json.enabled, true);
  // La publicable se entrega por diseño (es pública).
  assert.equal(json.publishableKey, PUBLICABLE_FALSA);
  // La de servicio no aparece en ninguna parte de la respuesta.
  assert.equal(JSON.stringify(json).includes("sb_secret_"), false);
  assert.equal(JSON.stringify(json).includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(JSON.stringify(json).includes("service_role"), false);
  assert.deepEqual(scanResponseText(JSON.stringify(json)), []);
});

test("/api/cfdi/config sin claves válidas responde deshabilitado y sin credenciales", async () => {
  const { response, json } = await llamarConfig({
    SUPABASE_URL: "https://falso-prueba-12345.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "no-tiene-formato",
    SUPABASE_SERVICE_ROLE_KEY: SECRETA_FALSA,
  });
  assert.equal(response.status, 200);
  assert.equal(json.enabled, false);
  assert.equal(json.publishableKey, undefined);
  assert.deepEqual(scanResponseText(JSON.stringify(json)), []);
});
