# Bloque 44: cabeceras de seguridad y límite de peticiones en /api/*

## Qué se hizo

### 1. Cabeceras de seguridad (todas las respuestas)

Módulo nuevo `src/security/headers.js` con `SECURITY_HEADERS` y
`applySecurityHeaders(res)`. Se aplica en dos sitios porque producción
tiene dos caminos:

- **Servidor local (`server.js`)**: se fijan antes de enrutar, así que
  cubren respuestas estáticas, API y 404.
- **Vercel**: `server.js` no está en el camino. Los manejadores de
  `src/*` (que son los que envuelven las funciones de `api/`) vuelven a
  aplicar las mismas cabeceras al inicio, y `vercel.json` lleva además un
  bloque `headers` para `/(.*)` que cubre los archivos estáticos de
  `dist/`. Un test (`tests/block44-security-headers.test.js`) exige que
  el CSP de `vercel.json` sea idéntico al del módulo, para que no se
  desincronicen.

Cabeceras:

- `Content-Security-Policy` (ver abajo)
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), fullscreen=(self)`

Detalle: cuatro manejadores (`cfdi`, `tools`, `documents`, `auth`)
fijaban `Referrer-Policy: no-referrer` con `writeHead`, lo que pisaba el
valor del módulo. Se unificaron a `strict-origin-when-cross-origin`, el
mismo valor que ya usaban las respuestas estáticas. En la práctica no
cambia nada para las llamadas same-origin de la app.

No se añaden `Cross-Origin-Opener-Policy` (el inicio con Google usa
redirección de página completa) ni `upgrade-insecure-requests` (rompería
el servidor local en HTTP).

### 2. Content-Security-Policy

```
default-src 'self';
script-src 'self' https://cdn.vercel-insights.com https://challenges.cloudflare.com https://js.hcaptcha.com;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
img-src 'self';
font-src 'self' https://fonts.gstatic.com;
connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://js.hcaptcha.com https://*.hcaptcha.com https://*.anam.ai wss://*.anam.ai;
frame-src https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com;
media-src 'self';
worker-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
```

Origen de cada permiso (investigado en código y en `dist/index.html`):

- `script-src`: scripts propios + Vercel Analytics
  (`cdn.vercel-insights.com`) + los dos proveedores de captcha
  (Turnstile `challenges.cloudflare.com`, hCaptcha `js.hcaptcha.com`),
  que se cargan solo si están configurados. **Sin `'unsafe-inline'`**:
  el único script inline de la app era el fragmento de Vercel Analytics
  (`window.va = ...`); se movió a `public/analytics.js` y la página lo
  carga con `<script defer src="/analytics.js">` antes del script de
  Insights, en el mismo orden, así que la cola sigue funcionando. El
  `<script type="application/ld+json">` (JSON-LD) no ejecuta código y no
  necesita permiso. No hay `onclick=` ni `eval(` en el código.
- `style-src 'unsafe-inline'`: las plantillas usan atributos
  `style="..."` (barras de progreso, skeletons) y hay un `<style>` dentro
  de `<noscript>` en `public/index.html`. Google Fonts se importa con
  `@import` en `src/styles.css`, de ahí `fonts.googleapis.com`.
- `connect-src`: Supabase (`*.supabase.co`, REST y realtime), captcha y
  Anam (`*.anam.ai`, https y wss) para la sesión en vivo de Nora. El AI
  Gateway (`ai-gateway.vercel.sh`) solo se llama desde el servidor, no
  desde el navegador, así que no va en la CSP.
- `frame-src`: los iframes de Turnstile y hCaptcha.
- `worker-src 'self'`: el worker de PDF es `/vendor/pdf.worker.mjs`.
- `frame-ancestors 'none'` + `X-Frame-Options: DENY`: la app nunca se
  incrusta en otra página; no hay ningún iframe legítimo que la contenga.
- `Permissions-Policy` permite cámara y micrófono solo para el propio
  origen porque la sesión en vivo de Nora (Anam) los necesita.

### 3. Límite de peticiones por IP en /api/*

Módulo nuevo `src/security/rate-limit.js`: ventana deslizante en
memoria por IP (`x-forwarded-for` o la IP del socket), con respuesta
429 + cabecera `Retry-After` en segundos.

**Hallazgo importante**: la mayor parte de /api/* YA tenía límite. El
tutor y el planner ya limitaban a 30 peticiones/10 min por IP, auth a
8/10 min, documents a 12/10 min y anam-session a 8/10 min. El ejemplo
del encargo (60/min en el tutor) habría AFLOJADO el límite del tutor
(30/10 min = 3/min), así que no se tocó: los límites existentes se
conservan y solo se añadió límite donde no había:

| Ruta | Límite nuevo | Motivo |
|---|---|---|
| `/api/tutor/config` | 120 / 10 min | GET de configuración, se pide al arrancar |
| `/api/cfdi/config` | 120 / 10 min | GET de configuración + captcha, se pide al arrancar |
| `/api/tools` | 60 / 10 min | Lecturas y escrituras en Supabase; se comprueba ANTES de la autenticación para acotar el abuso sin gastar trabajo |

El límite de `/api/tools` corre antes de la autenticación a propósito:
una IP que inunde el endpoint recibe 429 sin tocar Supabase.

**Limitación documentada**: el contador vive en la memoria del
proceso. En Vercel cada instancia serverless lleva su propio contador,
así que el límite es aproximado, no un límite global exacto. La
protección real de la cuota del AI Gateway sigue siendo el servicio de
admisión por cuenta (`src/cfdi/ai/ai-admission.js`, con respaldo en
Redis cuando está configurado); el límite por IP es la primera línea de
defensa.

### 4. Captcha listo para reactivar

Verificado sin tocar Supabase ni Vercel: con `CAPTCHA_PROVIDER=turnstile`
y `TURNSTILE_SITEKEY` válido, `/api/cfdi/config` devuelve
`captchaProvider: "turnstile"` y el sitekey; `setCaptchaConfig` +
`captchaMarkup()` en `src/auth/captcha.js` muestran el widget en los
formularios. Sin variables, devuelve `captchaProvider: ""` (estado
actual). Para reactivar falta: PATCH en Supabase
(`security_captcha_enabled=true`) + variable `CAPTCHA_PROVIDER` en
Vercel + redespliegue (lo hace el padre).

### 5. Hallazgo al margen: /api/cfdi/planner no existía en local

El cliente (`src/cfdi/ai/planner-api.js`) llama a `/api/cfdi/planner`
y en Vercel lo sirve `api/cfdi/planner.js`, pero `server.js` no tenía
esa ruta (404 en desarrollo local). Se añadió la ruta en `server.js`
con el mismo manejador. No cambia producción.

## Verificación

- `npm test`: **856/856** (842 + 14 nuevos en
  `tests/block44-security-headers.test.js`), 0 fallos.
- `npm run build:vercel`: OK. El build copia `public/analytics.js` a
  `dist/analytics.js`.
- Playwright contra el servidor local: la portada carga con CSP activa
  sin errores de CSP en consola, `window.va` definido, demo CFDI
  funciona ($1,160), modal de login se abre, CSP presente en `/` y en
  `/api/cfdi/config`, vídeo de la demo carga (`loadeddata`).
- Nota de la verificación: en el sandbox las peticiones a
  `fonts.googleapis.com` y `cdn.vercel-insights.com` fallan con
  `ERR_TUNNEL_CONNECTION_FAILED` (el sandbox bloquea la salida a
  internet), no por la CSP — la CSP permite esos orígenes y en
  producción cargan con normalidad. El vídeo de la demo mostró un
  `ERR_ABORTED` incidental en la primera pasada (aborto de una petición
  de rango al hacer clic); verificado aparte, el elemento `<video>`
  carga sin errores de CSP.

## Archivos

- `src/security/headers.js` (nuevo), `src/security/rate-limit.js` (nuevo)
- `server.js` (cabeceras en todas las respuestas, ruta `/analytics.js`,
  ruta `/api/cfdi/planner`), `vercel.json` (bloque `headers`)
- `public/index.html` (fragmento de Analytics a archivo externo),
  `public/analytics.js` (nuevo)
- `src/cfdi/server.js`, `src/tools/server.js`, `src/tutor/server.js`
  (cabeceras + límites nuevos), `src/documents/server.js`,
  `src/auth/server.js`, `src/tutor/anam-session.js` (solo cabeceras)
- `tests/block44-security-headers.test.js` (nuevo, 14 tests)
- `BLOCK44.md`
