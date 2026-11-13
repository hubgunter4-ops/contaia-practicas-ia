# Bloque 52: observabilidad — salud y logs

## Problema

El panel de sitios y cualquier monitor externo no tenían cómo saber
si ContaIA está arriba sin cargar toda la landing, y las peticiones
API no dejaban ningún rastro estructurado: el único `console.log` del
repo era el arranque del servidor. Vercel Analytics no está activado
y Speed Insights no tiene datos, así que la observabilidad tenía que
empezar por lo propio y sin coste: un endpoint de salud y logs JSON.

## Qué se añadió

### 1. `GET /api/health` — `src/health/server.js` + `api/health/index.js`

Respuesta (siempre HTTP 200, nunca 500 por un check opcional):

```json
{
  "status": "ok",
  "version": "52",
  "timestamp": "2026-11-12T19:00:00.000Z",
  "uptimeSeconds": 123,
  "checks": { "server": { "ok": true }, "version": { "ok": true } }
}
```

- Sin autenticación, sin secretos, sin PII, sin e.firma, sin XML.
- `version` es la de `ASSET_VERSION` (única fuente, Bloque 51),
  que sube de 51 a 52 en este bloque para que la salud distinga este
  despliegue del anterior.
- Checks ligeros y sin llamadas externas que puedan colgarse:
  `server` (el proceso responde, `process.uptime()` válido) y
  `version` (la versión se pudo leer). Si uno falla, el estado es
  `"degraded"` y el check queda marcado; el endpoint sigue en 200.
- Límite 120/10 min por IP (`health` en `API_RATE_LIMITS`), igual que
  las otras configuraciones públicas.
- Cabeceras de seguridad con `applySecurityHeaders`, como el resto de
  `/api/*`.
- **Sin comprobación de origen y con `Access-Control-Allow-Origin:
  *`**: es un probe público de disponibilidad; un monitor externo o
  el panel de sitios no son del mismo origen y la respuesta no
  contiene nada que proteger. Un `OPTIONS` responde 204 para el
  preflight.
- `ASSET_VERSION` llega a la función serverless por
  `includeFiles` en `vercel.json` (`api/health/index.js`,
  `maxDuration: 5`). El lector prueba la ruta relativa al módulo y
  el directorio de trabajo; si aun así no se lee, la versión es
  `"unknown"` y el check queda en `degraded`.
- Ruta en `server.js` (desarrollo local) y envoltorio fino en
  `api/health/index.js` (Vercel), como `/api/cfdi/config`.

### 2. Logs estructurados — `src/observability/request-log.js`

No había patrón de logging en el repo (solo el arranque en
`server.js`), así que se creó uno mínimo:

- Una línea JSON por stdout y por petición API: `timestamp`,
  `level`, `method`, `path`, `status`, `durationMs`, `requestId`
  (UUID). Nunca IP (ni completa ni parcial), cabeceras, tokens,
  claves, cuerpos ni contenido de CFDI.
- `withApiLogging(request, response, handler)` asigna el requestId
  (también como cabecera `X-Request-Id`) y escribe la línea cuando
  la respuesta termina. El log nunca rompe la petición.
- `server.js` envuelve **todas** las `/api/*`, incluidas las
  desconocidas (su 404 también queda registrado).

## Limitaciones conocidas

- En Vercel, `server.js` no está en el camino: el log estructurado
  solo cubre `/api/health` (su envoltorio `api/health/index.js` usa
  `withApiLogging`). Las demás `/api/*` en producción siguen sin
  dejar línea JSON hasta que cada envoltorio `api/*` lo aplique; en
  local, `server.js` ya las cubre todas. Ese cableado es trabajo
  futuro, no de este bloque.
- El límite por IP vive en memoria por instancia (nota del Bloque
  44): en Vercel cada instancia serverless lleva su propio contador,
  así que es aproximado, no global.
- La salud no comprueba Supabase ni el SAT: es liveness del proceso,
  no de las dependencias. Un `degraded` por versión no significa que
  la app no funcione.

## Tests

Nuevo `tests/block52-health.test.js` (10 tests):

- GET responde 200 con `status: "ok"`, versión igual a
  `ASSET_VERSION`, timestamp ISO, `uptimeSeconds` y checks.
- No expone secretos (con secretos falsos en `process.env`, el
  cuerpo no los contiene) ni campos sospechosos.
- POST → 405.
- Sin versión disponible → 200 con `status: "degraded"` (lector
  que lanza y lector que devuelve versión inválida), nunca 500.
- `buildHealthStatus` puro: uptime inválido → degraded.
- Límite 120/10 min: 120 peticiones pasan, la 121 es 429 con
  `Retry-After`.
- El log es una línea JSON con los campos exigidos, sin IP ni
  secretos; los requestId son UUID distintos.
- `readAssetVersion` lee la única fuente `ASSET_VERSION`.
- Integración con el servidor real generado: `/api/health` responde
  200 con `X-Request-Id` y la línea JSON aparece en stdout con ese
  mismo requestId, sin IPs; una `/api/*` desconocida queda
  registrada con su 404.

Incidencias durante el bloque: la primera versión del test de
integración leía stdout justo al terminar la respuesta HTTP y no
veía la línea (carrera por el pipe); se sondea la salida hasta 5 s.
El test del 404 reveló además que las `/api/*` desconocidas no
pasaban por el wrapper de log; se reestructuró el enrutado de
`server.js` para envolver todas las `/api/*`.

## Verificación

- `npm test`: 924/924 en verde (914 del Bloque 51 + 10 nuevos).
- `npm run build:vercel`: en verde; `dist/index.html` referencia
  `/src/main.js?v=52` y `/src/styles.css?v=52`.
- Pendiente: verificación en vivo tras el despliegue (ver abajo).

## Cómo verificar en vivo

```bash
curl -s https://contaia.site/api/health
# debe dar 200 con {"status":"ok","version":"52",...}

curl -s -o /dev/null -w "%{http_code}\n" https://contaia.site/
curl -s -o /dev/null -w "%{http_code}\n" https://contaia.site/api/cfdi/config
# ambos deben dar 200
```
