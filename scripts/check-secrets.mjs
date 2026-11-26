// Guarda de secretos (Fase 3, Paso 20).
//
// Comprobación automática en CI: busca en el bundle del cliente
// (dist/, lo que sirve el build) cualquier credencial de Supabase
// de servidor; si aparece, el build falla. Conecta con la guarda
// de la Fase 0 (scripts/check-asset-version.mjs): mismo patrón —
// script Node sin dependencias, funciones puras exportadas para
// el test, CLI que sale con 1 al encontrar algo.
//
// Uso en CI (ver `.github/workflows/tests.yml`, job `secrets`):
//   npm run build:vercel
//   node scripts/check-secrets.mjs [dist]
//   - [dist] es el directorio del bundle (por defecto `dist`).
//   - Salida 0 cuando el bundle está limpio, 1 cuando aparece
//     una credencial (imprime archivo, línea y patrón).
//   - Con `--allow-publishable` se permite la clave publicable
//     (modo respuesta de ruta pública, ver `scanResponseText`).
//
// Qué detecta (el FORMATO, no solo el valor actual — protege
// también las claves futuras):
// - Clave secreta de Supabase en formato nuevo: `sb_secret_`
//   seguida de 12 o más caracteres base64url.
// - Clave publicable de Supabase en formato nuevo:
//   `sb_publishable_` seguida de 12 o más caracteres base64url.
//   En el BUNDLE no debe haber ninguna clave: el cliente pide la
//   configuración a /api/cfdi/config al arrancar, así que una clave
//   en el bundle es un import descuidado. En las RESPUESTAS de
//   rutas públicas la publicable SÍ se permite: /api/cfdi/config
//   la entrega por diseño (es pública).
// - JWT legacy con rol service_role: un token JWT cuyo payload
//   decodificado lleva `"role": "service_role"`.
// - Nombre de variable con valor: `SUPABASE_SERVICE_ROLE_KEY`
//   seguida de `=` o `:` y un valor entrecomillado (una clave
//   pegada en un archivo de configuración). El nombre solo, sin
//   valor (leerlo de `process.env` en código de servidor), NO
//   se marca: no es una credencial.
//
// Qué NO marca (casos negativos fijados en el test):
// - La palabra `service_role` sola en código o documentación.
// - El validador de formato `/^sb_publishable_[A-Za-z0-9_-]{12,200}$/`
//   (el texto del patrón no es una clave: tras el prefijo viene `[`).
// - La URL del proyecto (`https://<ref>.supabase.co`) sola: es
//   pública por diseño y la entrega /api/cfdi/config. Solo es
//   problema con una clave de servicio, y esa ya la cazan los
//   patrones de arriba.
// - La clave falsa de los tests de rutas
//   (`clave-de-servicio-de-prueba-sin-formato-real`): no tiene
//   formato real, así que no se confunde con una clave.
//
// Los hallazgos NUNCA imprimen el valor encontrado: solo el
// archivo, la línea y el patrón, con el valor enmascarado
// (primeros 8 caracteres + "…"). Una guarda que volcara la
// clave en el log de CI sería otra fuga.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const SECRET_KEY_MIN_LENGTH = 12;

// Archivos demasiado grandes para ser código (medios binarios):
// el bundle no lleva claves en un vídeo; no se escanean.
export const MAX_SCANNED_FILE_BYTES = 5 * 1024 * 1024;

// Extensiones de texto que se escanean dentro de dist/. Los
// mapas (.map) se incluyen a propósito: un mapa incrusta las
// fuentes del bundle y una clave ahí también se sirve.
const SCANNED_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".css", ".html", ".json", ".map",
  ".txt", ".md", ".xml", ".svg",
]);

const BASE64URL = "[A-Za-z0-9_-]";

export const SECRET_PATTERNS = [
  {
    id: "supabase-secret-key",
    description: "clave secreta de Supabase (sb_secret_…)",
    regex: new RegExp(`sb_secret_${BASE64URL}{${SECRET_KEY_MIN_LENGTH},}`, "g"),
  },
  {
    id: "supabase-publishable-key",
    description: "clave publicable de Supabase (sb_publishable_…) en el bundle",
    regex: new RegExp(`sb_publishable_${BASE64URL}{${SECRET_KEY_MIN_LENGTH},}`, "g"),
  },
  {
    id: "service-role-key-value",
    description: "SUPABASE_SERVICE_ROLE_KEY con valor asignado",
    regex: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["'][^"'\s]{10,}["']/g,
  },
];

const JWT_RE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

// Enmascara un valor encontrado para el informe: solo el prefijo
// (que ya dice el formato) y nunca el valor completo.
export function maskSecret(value) {
  return `${String(value).slice(0, 8)}…`;
}

function lineNumberOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

export function decodeJwtPayload(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function isServiceRoleJwt(token) {
  const payload = decodeJwtPayload(token);
  return payload !== null && typeof payload === "object" && payload.role === "service_role";
}

// Busca credenciales en un texto y devuelve los hallazgos
// `{ pattern, description, value, line }` (valor enmascarado).
// Con `allowPublishableKey: true` (modo respuesta de ruta
// pública) la clave publicable no se marca: /api/cfdi/config la
// entrega por diseño.
export function findSecretsInText(text, { allowPublishableKey = false } = {}) {
  const findings = [];
  for (const pattern of SECRET_PATTERNS) {
    if (allowPublishableKey && pattern.id === "supabase-publishable-key") continue;
    pattern.regex.lastIndex = 0;
    let match;
    while ((match = pattern.regex.exec(text)) !== null) {
      findings.push({
        pattern: pattern.id,
        description: pattern.description,
        value: maskSecret(match[0]),
        line: lineNumberOf(text, match.index),
      });
      if (match[0].length === 0) pattern.regex.lastIndex += 1;
    }
  }
  JWT_RE.lastIndex = 0;
  let jwt;
  while ((jwt = JWT_RE.exec(text)) !== null) {
    if (isServiceRoleJwt(jwt[0])) {
      findings.push({
        pattern: "service-role-jwt",
        description: "JWT legacy con rol service_role",
        value: maskSecret(jwt[0]),
        line: lineNumberOf(text, jwt.index),
      });
    }
  }
  return findings;
}

// Escanea el texto de una respuesta de ruta pública con las
// reglas de la guarda: la clave publicable se permite (la
// entrega /api/cfdi/config por diseño); la de servicio, nunca.
export function scanResponseText(text) {
  return findSecretsInText(text, { allowPublishableKey: true });
}

function isScannedFile(path, size) {
  if (size > MAX_SCANNED_FILE_BYTES) return false;
  const dot = path.lastIndexOf(".");
  if (dot < 0) return false;
  return SCANNED_EXTENSIONS.has(path.slice(dot).toLowerCase());
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

// Escanea un directorio (el bundle) y devuelve los archivos con
// hallazgos: `[{ file, findings }]`. `file` es relativo a `dir`.
export function scanDirectory(dir, { allowPublishableKey = false } = {}) {
  const root = String(dir);
  const results = [];
  for (const full of walkFiles(root)) {
    let size = 0;
    try {
      size = statSync(full).size;
    } catch {
      continue;
    }
    if (!isScannedFile(full, size)) continue;
    let text;
    try {
      text = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const findings = findSecretsInText(text, { allowPublishableKey });
    if (findings.length > 0) {
      results.push({ file: relative(root, full), findings });
    }
  }
  return results;
}

function parseArgs(argv) {
  const allowPublishableKey = argv.includes("--allow-publishable");
  const positional = argv.filter((arg) => !arg.startsWith("--"));
  return { dir: positional[0] || "dist", allowPublishableKey };
}

// Solo corre como CLI cuando se ejecuta directamente; al importarlo
// desde el test solo se usan las funciones puras de arriba.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { dir, allowPublishableKey } = parseArgs(process.argv.slice(2));
  let stats = null;
  try {
    stats = statSync(dir);
  } catch {
    stats = null;
  }
  if (!stats || !stats.isDirectory()) {
    console.error(`Guarda de secretos: no existe el directorio ${dir}; corre primero npm run build:vercel.`);
    process.exit(1);
  }
  const results = scanDirectory(dir, { allowPublishableKey });
  if (results.length === 0) {
    console.log(`Guarda de secretos: OK (sin credenciales de servicio en ${dir}).`);
    process.exit(0);
  }
  console.error("Guarda de secretos: el bundle del cliente contiene credenciales de servicio:");
  for (const { file, findings } of results) {
    for (const finding of findings) {
      console.error(`  - ${file}:${finding.line} [${finding.pattern}] ${finding.description} (${finding.value})`);
    }
  }
  console.error("Quita la clave del cliente: la configuración de Supabase se pide a /api/cfdi/config al arrancar; la clave de servicio vive solo en el servidor (SUPABASE_SERVICE_ROLE_KEY).");
  process.exit(1);
}
