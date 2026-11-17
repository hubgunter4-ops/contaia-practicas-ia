// Detección del host (Bloque 58): clases.contaia.site es el aula de
// clases; contaia.site es la casa de las herramientas. Cualquier otro
// host (localhost, 127.0.0.1, previews) no cambia el comportamiento.
//
// El prefijo del subdominio decide el modo, no solo el nombre exacto:
// así `clases.localhost` se comporta como el host de clases y
// `tools.localhost` como el de herramientas en desarrollo y en E2E.
// Solo cambia la vista principal por defecto; nunca la autenticación
// (la sesión se comparte por ser subdominio del mismo sitio).
// Módulo puro (sin DOM ni red) para poder probarlo en Node.

export const CLASSES_HOST = "clases.contaia.site";
export const TOOLS_HOST = "contaia.site";

export function normalizeHostname(hostname) {
  return String(hostname ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

// "classes" | "tools" | "other".
export function getHostMode(hostname) {
  const host = normalizeHostname(hostname);
  if (!host) return "other";
  if (host === CLASSES_HOST || host.startsWith("clases.")) return "classes";
  if (host === TOOLS_HOST || host === `www.${TOOLS_HOST}` || host.startsWith("tools.")) return "tools";
  return "other";
}

export function isClassesHost(hostname) {
  return getHostMode(hostname) === "classes";
}

export function isToolsHost(hostname) {
  return getHostMode(hostname) === "tools";
}
