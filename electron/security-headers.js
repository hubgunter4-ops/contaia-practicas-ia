// ContaIA Escritorio · Bloque 61: cabeceras de seguridad del servidor local.
//
// COPIA de src/security/headers.js (la fuente de verdad de la web).
// Es una copia y no un import porque electron-builder empaqueta los
// archivos de electron/ en la raíz del asar y un import relativo
// "../src/…" escaparía del asar en la app instalada (en desarrollo
// funcionaría y en producción no). El test del Bloque 61 compara la
// CSP exportada aquí con la de src/security/headers.js y falla si
// difieren: si cambia la CSP en la web, hay que cambiarla aquí también.

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' https://cdn.vercel-insights.com https://challenges.cloudflare.com https://js.hcaptcha.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self'",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://js.hcaptcha.com https://*.hcaptcha.com https://*.anam.ai wss://*.anam.ai",
  "frame-src https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com https://drive.google.com",
  "media-src 'self' https://drive.usercontent.google.com",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];

export const CONTENT_SECURITY_POLICY = CSP_DIRECTIVES.join("; ");

export const SECURITY_HEADERS = Object.freeze({
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), fullscreen=(self)",
});

// Aplica las cabeceras de seguridad a una respuesta (Node http).
export function applySecurityHeaders(response) {
  if (!response || typeof response.setHeader !== "function") return;
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    try { response.setHeader(name, value); } catch { /* respuesta ya enviada */ }
  }
  return response;
}
