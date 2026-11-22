// Bloque 44: cabeceras de seguridad compartidas entre el servidor local
// (server.js) y las funciones serverless de Vercel (api/*), que delegan en
// los mismos manejadores de src/. Se aplican con res.setHeader(), así que se
// combinan con las cabeceras que cada manejador ya escribe con writeHead.
//
// Decisiones (detalle en BLOCK44.md):
// - La CSP NO usa 'unsafe-inline' en script-src: el único script inline de
//   la app (el fragmento de Vercel Analytics) se movió a /analytics.js.
//   style-src sí permite 'unsafe-inline' porque las plantillas usan
//   atributos style="..." (barras de progreso, skeletons) y hay un <style>
//   dentro de <noscript> en public/index.html.
// - frame-ancestors 'none' + X-Frame-Options DENY: la app nunca se incrusta
//   en otra página; los iframes de Turnstile/hCaptcha son frame-src, no
//   frame-ancestors, y no se ven afectados.
// - Permissions-Policy permite cámara y micrófono solo para el propio
//   origen porque la sesión en vivo de Nora (Anam) los necesita; todo lo
//   demás queda deshabilitado.
// - No se añade Cross-Origin-Opener-Policy: el inicio con Google usa una
//   redirección de página completa y no debe romperse.
// - No se añade upgrade-insecure-requests: el servidor local corre en HTTP
//   y la cabecera rompería el desarrollo local.

const CSP_DIRECTIVES = [
  "default-src 'self'",
  // Scripts propios + Vercel Analytics + los dos proveedores de captcha
  // (Turnstile y hCaptcha se cargan solo si están configurados).
  "script-src 'self' https://cdn.vercel-insights.com https://challenges.cloudflare.com https://js.hcaptcha.com",
  // 'unsafe-inline' por los atributos style="..." de las plantillas y el
  // @import de Google Fonts en src/styles.css.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self'",
  "font-src 'self' https://fonts.gstatic.com",
  // Supabase (REST + realtime), captcha y la sesión en vivo de Anam.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://js.hcaptcha.com https://*.hcaptcha.com https://*.anam.ai wss://*.anam.ai",
  // Los videos de apertura/cierre del aula se incrustan con un iframe
  // /preview de Drive (drivePreviewUrl en src/course-videos.js): sin este
  // origen el navegador bloquea el iframe con "This content is blocked".
  "frame-src https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com https://drive.google.com",
  // El video promocional del hero vive en Drive (los binarios no van al
  // repo): sin este origen el navegador bloquea el <video> y se queda en
  // 0:00 con "No se ha podido reproducir el contenido multimedia".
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

// Aplica las cabeceras de seguridad a una respuesta (Node http o Vercel).
// Usa setHeader para no borrar las cabeceras que el manejador escriba
// después con writeHead; si el manejador fija el mismo nombre, su valor
// prevalece, así que los valores de aquí y de los manejadores deben coincidir.
export function applySecurityHeaders(response) {
  if (!response || typeof response.setHeader !== "function") return;
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    try { response.setHeader(name, value); } catch { /* respuesta ya enviada */ }
  }
  return response;
}
