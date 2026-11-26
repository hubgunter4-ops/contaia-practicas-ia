// Bloque 44: límite de peticiones por IP con ventana deslizante en memoria.
//
// Uso: los endpoints que NO tenían límite propio (tutor/config, cfdi/config
// y tools) lo aplican con este módulo compartido. Los endpoints que ya
// tenían su propio límite (tutor/stream y planner 30/10 min, auth 8/10 min,
// documents 12/10 min, anam-session 8/10 min) NO se tocan: sus límites son
// más estrictos y están cubiertos por tests existentes.
//
// Limitación documentada: el contador vive en la memoria del proceso. En
// Vercel cada instancia serverless lleva su propio contador, así que el
// límite es aproximado, no un límite global exacto. La protección real de
// la cuota del AI Gateway sigue siendo el servicio de admisión por cuenta
// (src/cfdi/ai/ai-admission.js, con respaldo en Redis cuando está
// configurado); este límite por IP es la primera línea de defensa.

const MAX_TRACKED_IPS = 1000;

export function getClientIp(request) {
  const forwarded = request?.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0].trim();
  return request?.socket?.remoteAddress || "unknown";
}

// Ventana deslizante: se guardan las marcas de tiempo de cada petición y
// se descartan las anteriores a la ventana. `now` es inyectable para tests.
export function createRateLimiter({ windowMs, limit, maxTrackedIps = MAX_TRACKED_IPS } = {}) {
  if (!Number.isInteger(windowMs) || windowMs < 1) throw new Error("windowMs debe ser un entero positivo.");
  if (!Number.isInteger(limit) || limit < 1) throw new Error("limit debe ser un entero positivo.");
  const hitsByIp = new Map();
  return {
    check(request, now = Date.now()) {
      const ip = getClientIp(request);
      let hits = hitsByIp.get(ip);
      if (!hits) {
        hits = [];
        hitsByIp.set(ip, hits);
      }
      const cutoff = now - windowMs;
      while (hits.length && hits[0] <= cutoff) hits.shift();
      if (hits.length >= limit) {
        const retryAfterSeconds = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
        return { allowed: false, retryAfterSeconds };
      }
      hits.push(now);
      if (hitsByIp.size > maxTrackedIps) {
        for (const [key, stamps] of hitsByIp) {
          while (stamps.length && stamps[0] <= cutoff) stamps.shift();
          if (!stamps.length) hitsByIp.delete(key);
        }
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
    // Solo para tests: vacía el estado del limitador.
    reset() { hitsByIp.clear(); },
  };
}

// Límites por ruta (ventana de 10 minutos, por IP). Elegidos para uso
// humano con margen: la configuración se pide una vez al arrancar cada
// vista y las herramientas hacen unas pocas peticiones por sesión.
export const API_RATE_LIMITS = Object.freeze({
  tutorConfig: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 120 }),
  cfdiConfig: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 120 }),
  tools: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 60 }),
  // Bloque 46: el registro de uso (POST /api/usage) comparte el límite
  // generoso de herramientas. Sin exención de piloto: la exención solo
  // aplica al tutor (/api/tutor/stream).
  usage: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 60 }),
  // Bloque 47: la validación ante el SAT (POST /api/cfdi/validar) es
  // 30/10 min por IP, igual que el planner: el servicio del SAT es
  // público pero lento, y un lote grande valida de uno en uno.
  cfdiValidar: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 30 }),
  // Bloque 52: la salud (GET /api/health) es pública y se consulta al
  // arrancar cada vista y desde monitores externos: mismo límite
  // generoso que las otras configuraciones públicas, 120/10 min por IP.
  health: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 120 }),
  // Fase 3, Paso 12: las rutas /api/pagos/* comparten el límite de
  // herramientas (60/10 min por IP): el selector de RFC y el registro
  // hacen unas pocas peticiones por sesión y no son configuración
  // pública. Las siguientes rutas de Pagos reutilizan esta misma
  // entrada mientras no necesiten un límite propio.
  pagosEmpresas: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 60 }),
  // Fase 3, Paso 14: la ingesta (POST /api/pagos/uploads) sí necesita
  // un límite propio, 10/10 min por IP: cada llamada puede traer un
  // ZIP de hasta 25 MB, parsearlo y escribir cientos de filas, así que
  // el compartido de 60 dejaría demasiado trabajo por IP.
  pagosUploads: Object.freeze({ windowMs: 10 * 60 * 1000, limit: 10 }),
});

// Una instancia compartida por ruta; los manejadores la reutilizan para
// que el contador sobreviva entre peticiones del mismo proceso.
const sharedLimiters = new Map();

export function rateLimiterFor(route) {
  const config = API_RATE_LIMITS[route];
  if (!config) throw new Error(`Sin límite configurado para la ruta ${route}.`);
  if (!sharedLimiters.has(route)) sharedLimiters.set(route, createRateLimiter(config));
  return sharedLimiters.get(route);
}

// Solo para tests: reinicia los limitadores compartidos.
export function resetSharedRateLimiters() {
  for (const limiter of sharedLimiters.values()) limiter.reset();
}
