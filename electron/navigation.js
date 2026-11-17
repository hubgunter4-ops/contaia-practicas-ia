// ContaIA Escritorio · Bloque 63: navegación e IPC de confianza.
//
// Módulo puro (sin Electron ni DOM) para poder probarlo en Node.
// La ventana solo puede navegar dentro del origen local de la app
// (el servidor en 127.0.0.1 o, en desarrollo, CONTAIA_DESKTOP_URL).
// Todo lo demás se desvía al navegador del sistema (http(s)) o se
// deniega (cualquier otro esquema). Es la primera capa; la segunda es
// la validación del remitente en cada IPC (isTrustedSenderOrigin).

export function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

// Qué hacer con una navegación dentro de la ventana:
// "allow" (origen local), "external" (http(s) fuera: abrir en el
// navegador del sistema) o "deny" (cualquier otro esquema o URL rota).
export function classifyNavigation(url, allowedOrigins) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "deny";
  }
  const allowed = (allowedOrigins || []).map(originOf).filter(Boolean);
  if (allowed.includes(parsed.origin)) return "allow";
  if (parsed.protocol === "http:" || parsed.protocol === "https:") return "external";
  return "deny";
}

// El remitente de un IPC es de confianza solo si su frame cargó desde
// el origen local de la app. senderFrame nulo, sin URL o con origen
// "null" (file://, about:blank, data:) → denegado (fallo cerrado).
export function isTrustedSenderOrigin(senderUrl, allowedOrigins) {
  if (typeof senderUrl !== "string" || !senderUrl) return false;
  const origin = originOf(senderUrl);
  if (!origin || origin === "null") return false;
  const allowed = (allowedOrigins || []).map(originOf).filter(Boolean);
  return allowed.includes(origin);
}
