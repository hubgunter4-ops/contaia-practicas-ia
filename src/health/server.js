// Bloque 52: endpoint público de salud GET /api/health.
//
// Sin autenticación, sin secretos, sin PII, sin e.firma y sin XML:
// solo dice si el servidor responde y si la versión está disponible.
// Pensado para el panel de sitios y para monitores externos de
// disponibilidad, por eso NO comprueba el origen y responde con
// Access-Control-Allow-Origin: * (no hay nada que proteger en la
// respuesta y un monitor externo no es del mismo origen).
//
// Respuesta: { status, version, timestamp, uptimeSeconds, checks }.
// - status "ok" cuando todos los checks pasan; "degraded" cuando
//   alguno falla. Nunca 500 por un check opcional: un check que falla
//   solo marca su check y baja el status.
// - version es la de ASSET_VERSION (única fuente, Bloque 51).
// - checks ligeros y sin llamadas externas que puedan colgarse:
//   `server` (el proceso responde) y `version` (la versión se pudo
//   leer). En Vercel el archivo ASSET_VERSION llega a la función por
//   `includeFiles` en vercel.json; si aun así no se puede leer, la
//   versión es "unknown" y el check queda en degraded, sin tumbar el
//   endpoint.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";
import { setHeaderSafe } from "../observability/request-log.js";

const sendJson = (response, status, payload) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  response.end(JSON.stringify(payload));
};

// Lee ASSET_VERSION desde la raíz del repo. Se prueban la ruta
// relativa al módulo y el directorio de trabajo, porque en Vercel la
// función corre empaquetada y el cwd puede no ser la raíz.
export function readAssetVersion() {
  const candidates = [
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "ASSET_VERSION"),
    path.join(process.cwd(), "ASSET_VERSION"),
  ];
  for (const candidate of candidates) {
    try {
      const value = readFileSync(candidate, "utf8").trim();
      if (/^\d+$/.test(value)) return value;
    } catch {
      // Siguiente candidato; si ninguno sirve, versión desconocida.
    }
  }
  return "unknown";
}

// Puro y testeable: construye el estado a partir de los datos que le
// pasan; el manejador solo aporta proceso y reloj.
export function buildHealthStatus({ version = "unknown", uptimeSeconds = 0, timestamp = new Date().toISOString() } = {}) {
  const uptime = Number(uptimeSeconds);
  const serverOk = Number.isFinite(uptime) && uptime >= 0;
  const versionOk = typeof version === "string" && /^\d+$/.test(version);
  const checks = {
    server: { ok: serverOk },
    version: versionOk ? { ok: true } : { ok: false, detail: "version_no_disponible" },
  };
  return {
    status: serverOk && versionOk ? "ok" : "degraded",
    version,
    timestamp,
    uptimeSeconds: serverOk ? Math.floor(uptime) : 0,
    checks,
  };
}

export async function handleHealth(request, response, { now = () => new Date(), readVersion = readAssetVersion } = {}) {
  // Bloque 44: cabeceras en todas las respuestas. Límite generoso
  // 120/10 min por IP, igual que los otros endpoints públicos de
  // configuración: la salud se consulta al arrancar cada vista y por
  // los monitores, no por cada interacción.
  applySecurityHeaders(response);
  setHeaderSafe(response, "Access-Control-Allow-Origin", "*");
  const limit = rateLimiterFor("health").check(request);
  if (!limit.allowed) {
    setHeaderSafe(response, "Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones de salud desde esta conexión; espera un momento." });
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept",
      "X-Content-Type-Options": "nosniff",
    });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  let version = "unknown";
  try {
    version = readVersion();
  } catch {
    version = "unknown";
  }
  return sendJson(response, 200, buildHealthStatus({
    version,
    uptimeSeconds: process.uptime(),
    timestamp: now().toISOString(),
  }));
}
