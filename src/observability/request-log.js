// Bloque 52: logs estructurados de peticiones API.
//
// Una línea JSON por stdout y por petición API: timestamp, level,
// method, path, status, durationMs y requestId. Nada más: nunca se
// registran IPs (ni completas ni parciales), cabeceras, tokens,
// claves, cuerpos ni contenido de CFDI.
//
// Uso: server.js envuelve todas las /api/* con withApiLogging (en
// local cubre todas las rutas) y api/health/index.js hace lo mismo en
// Vercel, donde server.js no está en el camino. El log nunca rompe la
// petición: si escribir falla, se traga el error.

import { randomUUID } from "node:crypto";

export function newRequestId() {
  try {
    return randomUUID();
  } catch {
    return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function setHeaderSafe(response, name, value) {
  if (!response || typeof response.setHeader !== "function") return;
  try {
    response.setHeader(name, value);
  } catch {
    // Respuesta ya enviada: la cabecera es informativa, no crítica.
  }
}

// Escribe la línea de log. `sink` es inyectable para tests; por
// defecto es stdout. Devuelve la línea escrita (sin el salto final).
export function logApiRequest(
  { method, path, status, durationMs, requestId, level = "info" },
  sink = process.stdout,
) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    method: String(method || "GET"),
    path: String(path || "/"),
    status: Number.isInteger(status) ? status : 0,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    requestId: String(requestId || ""),
  });
  try {
    sink.write(`${line}\n`);
  } catch {
    // El log nunca rompe la petición.
  }
  return line;
}

// Envuelve un manejador /api/*: asigna requestId (también como
// cabecera X-Request-Id para correlacionar cliente y log) y deja la
// línea JSON cuando la respuesta termina.
export function withApiLogging(request, response, handler) {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  const requestId = newRequestId();
  const startedAt = Date.now();
  setHeaderSafe(response, "X-Request-Id", requestId);
  response.on("finish", () => {
    logApiRequest({
      method: request.method ?? "GET",
      path: pathname,
      status: response.statusCode || 0,
      durationMs: Date.now() - startedAt,
      requestId,
    });
  });
  return handler(request, response);
}
