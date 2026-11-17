# Bloque 62 — Licencias + auditoría de seguridad con cifrado + firma de Windows

**Orden de Manuel (2026-11-17):** «Añade las licencias y realiza una
auditoría de seguridad para que todo quede encriptado. Por seguridad
del usuario. Y para que no salten las alertas de Windows».

**Versión de escritorio: 0.2.0** (antes 0.1.0). **Assets web: v61**
(la pantalla de activación y los estilos cambiaron). Sin CONTPAQi y
sin aula: la licencia desbloquea solo las 9 herramientas.

## Flujo de licencia (de punta a punta)

1. **Compra** — En la pantalla de activación, «Comprar licencia»
   llama a `POST /api/license/checkout { email }`, que crea una sesión
   de Stripe Checkout (suscripción) y devuelve su URL; el pago se hace
   en la página alojada de Stripe (se abre en el navegador del
   sistema). Sin `STRIPE_SECRET_KEY` o `STRIPE_PRICE_ID` responde 503
   honesto.
2. **Emisión** — `POST /api/stripe/webhook` verifica la firma de
   Stripe con el cuerpo crudo y, al pago exitoso
   (`checkout.session.completed`), crea la fila en `public.licenses`.
   La llave se deriva de forma determinista del id de la sesión +
   `LICENSE_KEY_SECRET` (solo del servidor): en la base de datos solo
   vive su hash SHA-256, nunca el texto plano. Formato:
   `CTIA-XXXX-XXXX-XXXX-XXXX` (16 caracteres base32, 80 bits).
3. **Entrega** — La página de éxito `/licencia-exito` canjea la llave
   con `GET /api/license/redeem?session_id=...` (reintenta si el
   webhook aún no procesó el pago) y la muestra para copiarla, con los
   pasos de activación. **El envío por correo queda pendiente:** no hay
   remitente cableado en el repo (el dominio ya tiene DKIM de Resend);
   el siguiente paso es `RESEND_API_KEY` + envío desde el webhook.
4. **Activación** — La app de escritorio pide correo + llave al
   arrancar y valida con `POST /api/license/validate`. La llave se
   guarda cifrada en local (Electron `safeStorage`) y la validación se
   cachea con **gracia offline de 7 días**: sin internet, la app sigue
   funcionando hasta que caduca la gracia y entonces revalida sola con
   la llave guardada; si ya no es válida (o no hay red), pide activar
   de nuevo.
5. **Revocación** — Al cancelar la suscripción
   (`customer.subscription.deleted`) o al reembolsar el cargo
   (`charge.refunded`), el webhook marca la licencia como revocada.

**Comportamiento sin activar (decisión que Manuel puede cambiar):**
la app pide activación al arrancar y ofrece ir a la versión web
gratuita; no abre ninguna herramienta sin licencia. El cambio es solo
el gating en `src/main.js` (`renderView`).

## Archivos

### Servidor (`src/license/`, `api/`, migración)

| Archivo | Qué hace |
|---|---|
| `supabase/migrations/20261117000000_licenses.sql` | Tabla `licenses` (email, `key_hash` SHA-256 único, status, plan `desktop`, ids de Stripe, `stripe_session_id` único) + RLS (solo lectura de las propias por `user_id`; escritura solo servidor). **Pendiente de aplicar en NoraCFDI.** |
| `src/license/server.js` | Lógica pura (derivación/normalización/hash de la llave, verificación de firma de Stripe) + los 4 manejadores: validar, comprar, canjear, webhook. Sin SDK de Stripe: `fetch` + `node:crypto`. |
| `api/license/validate.js`, `checkout.js`, `redeem.js`, `api/stripe/webhook.js` | Envoltorios de Vercel (con `withApiLogging`, que no lee el cuerpo: el webhook lo necesita crudo). |
| `server.js` | Enruta las 4 rutas en local + sirve `/licencia-exito.html` y `/licencia-exito.js`. |
| `public/licencia-exito.html`, `public/licencia-exito.js` | Página de éxito del checkout (sin scripts inline, por la CSP): canjea la llave, la muestra para copiarla y explica la activación. |
| `src/security/rate-limit.js` | Límites nuevos: validar 30, comprar 10, canjear 30, webhook 120 (por IP / 10 min). |
| `.env.example` | Nuevas variables solo de servidor (ver Pendientes). |

### Escritorio (`electron/`)

| Archivo | Qué hace |
|---|---|
| `secure-store.js` | Almacén local cifrado: AES-256-GCM con la llave de datos protegida por `safeStorage`; archivos con permiso 0600. Sin `safeStorage` no guarda nada (fail-closed). |
| `license.js` | Gestor de licencia del proceso principal: activación, estado al arrancar (activa / en gracia / caducada / sin licencia / sin cifrado), revalidación con la llave guardada. |
| `signing.js` | Resolución pura de la firma de Windows por variables de entorno (ver abajo). |
| `main.js`, `preload.cjs` | IPC de licencia (estado/activar/desactivar; argumentos validados; la llave guardada nunca se expone al renderer). |
| `config.js`, `package.json` | Versión 0.2.0; `files` incluye los 3 módulos nuevos. |
| `static-server.js` | Sirve `/licencia-exito.html` y `/licencia-exito.js` en la app. |

### Renderer (web, solo escritorio)

- `src/app/license.js` (nuevo): normalización de la llave (misma regla
  que `electron/license.js`, fijada por test de paridad), puente del
  preload y `renderLicenseActivation()` (formulario, comprar, enlace a
  la web gratuita, estados checking/inactiva/caducada/sin cifrado).
- `src/main.js`: `state.license`, gating en `renderView()` (sin
  licencia activa, la pantalla de activación sustituye a todo) y
  `initializeDesktopLicense()` al arrancar; `wireLicenseActivation()`
  ata el formulario y la compra.
- `src/styles.css`: estilos `.license-*`. `ASSET_VERSION` 60 → 61.

### CI (`.github/workflows/desktop-release.yml`)

- Paso «Check Windows signing configuration»: imprime el modo de
  firma (sin secretos) antes de empaquetar.
- Certificado .pfx: si existe el secreto `WIN_CERT_PFX_B64`, se
  decodifica a un archivo temporal y se pasa `WIN_CSC_LINK` +
  `CSC_KEY_PASSWORD` al empaquetado.
- Azure Trusted Signing: si existen los secretos
  `AZURE_TRUSTED_SIGNING_*`, se instala el módulo PowerShell
  `TrustedSigning` y se pasa `win.azureSignOptions` con `--config`.
- Sin secretos: el instalador se construye sin firmar (como antes).
- Notas del release actualizadas (v0.2.0, con licencia).

## Auditoría de seguridad

Ver `SECURITY_AUDIT.md`: 6 hallazgos corregidos (llave solo como
hash, firma del webhook con cuerpo crudo, validación sin oráculo y con
límite, almacén local cifrado, puente IPC mínimo, firma de Windows) y
7 controles verificados limpios (sin secretos en el paquete, sin
secretos en logs, HTTPS, paridad CSP, sin dependencias nuevas, RLS de
`licenses`, alcance). Limitaciones documentadas ahí (L1–L6).

## Firma de Windows: opciones y costos (verificado en octubre de 2026)

| Opción | Costo aprox. | Qué hace |
|---|---|---|
| **Microsoft Trusted Signing** (recomendado) | ~9,99 USD/mes por cuenta + firmas | Firma en la nube de Microsoft, sin certificado que gestionar; el instalador gana reputación con las descargas. Es el camino ya cableado en el workflow. |
| **OV (Organization Validation)** | ~129–440 USD/año según CA (SSL.com ~129, Sectigo ~220, DigiCert ~439–696) | Certificado .pfx con verificación de la organización; quita el aviso de «editor desconocido» pero SmartScreen sigue pidiendo confirmación hasta ganar reputación. |
| **EV (Extended Validation)** | ~349–972 USD/año según CA (SSL.com ~349, Sectigo ~290–500, DigiCert ~620–972) + token físico | Verificación extendida de identidad; obligatorio para drivers de kernel y algunos pliegos empresariales. |

**Corrección importante (verificado en 2026): EV ya NO da confianza
inmediata en SmartScreen desde 2024** — Microsoft lo quitó. Tanto OV
como EV construyen reputación con las descargas; pagar el premium de
EV solo para evitar las alertas ya no está justificado (la nota previa
que decía lo contrario quedó desactualizada). Además, desde el 1 de
marzo de 2026 la vigencia máxima de un certificado es de 460 días.
Comprar el certificado exige verificación de identidad (de la empresa
o persona) ante la CA; la configuración ya está preparada, la compra
la hace Manuel.

## Verificado

- **Tests: 1067/1067 en verde** (`npm test`), incluidos 20 nuevos del
  Bloque 62 (`tests/block62-license.test.js`: llave, firma de Stripe,
  los 4 manejadores con Supabase/Stripe simulados, almacén seguro,
  gestor de licencia con gracia offline, firma de Windows en seco y
  pantalla de activación). Un test falló primero por un error mío al
  contar caracteres del caso de prueba (la llave de ejemplo tenía 15
  caracteres); el código estaba bien.
- **Build: `npm run build:vercel` en verde**, assets v61, `dist/` con
  `licencia-exito.html/.js` y `src/app/license.js`.
- **Humo local (servidor):** `/api/health` 200; validar/comprar/
  canjear sin configurar → 503 honesto; webhook con firma mala → 400;
  `/licencia-exito.html` y `.js` → 200; sin procesos huérfanos.
- **Empaquetado local:** `npm run desktop:pack` → `dist-desktop/
  linux-unpacked` (331 archivos en el asar; los 3 módulos nuevos, la
  pantalla de éxito y `src/app/license.js` dentro). Humo bajo xvfb:
  «Ventana lista», servidor local y `licencia-exito` 200 en la app.
- **Gating en navegador real (Playwright contra el servidor local,
  `window.CONTAIA_DESKTOP` inyectado):** sin licencia → pantalla de
  activación y llave con mal formato → error; con licencia activa →
  landing de escritorio sin formulario; en la web → sin gating.
- **Sin CONTPAQi:** el flujo de licencia no menciona CONTPAQi; el
  alcance sigue siendo solo herramientas.

## Pendiente (no es este bloque)

- **Aplicar la migración en Supabase (NoraCFDI)** y configurar en
  Vercel: `SUPABASE_SERVICE_ROLE_KEY`, `LICENSE_KEY_SECRET` (generar
  con `openssl rand -hex 32`; si cambia, todas las llaves dejan de
  validar), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_PRICE_ID`.
- **En Stripe:** crear el producto «ContaIA Escritorio» y su precio
  de suscripción (el `price_...` va a `STRIPE_PRICE_ID`), y registrar
  el webhook `https://contaia.site/api/stripe/webhook` con los eventos
  `checkout.session.completed`, `customer.subscription.deleted` y
  `charge.refunded` (el secreto `whsec_...` va a
  `STRIPE_WEBHOOK_SECRET`). Probar el flujo con una compra de prueba.
- **Envío de la llave por correo:** cablear Resend (`RESEND_API_KEY`)
  y enviar la llave desde el webhook (hoy solo se muestra en
  `/licencia-exito`).
- **Certificado de Windows:** comprarlo (ver tabla) y guardar los
  secretos en GitHub (para .pfx: `WIN_CERT_PFX_B64` + `WIN_CERT_PASSWORD`;
  para Trusted Signing: `AZURE_TRUSTED_SIGNING_ENDPOINT/ACCOUNT/PROFILE`
  + `AZURE_TENANT_ID/CLIENT_ID/CLIENT_SECRET`); verificar el instalador
  firmado en CI (tag `desktop-v*`).
- **Vinculación de cuenta:** `licenses.user_id` es nulo hasta que el
  comprador inicie sesión y reclame su licencia por correo.
- **L1 de la auditoría:** persistencia de escritorio por el almacén
  cifrado (hoy los borradores viven en el almacenamiento del renderer).
