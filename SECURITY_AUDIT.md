# Auditoría de seguridad — Bloques 62–63 + beta (ContaIA Escritorio)

Fecha: 2026-11-17. Alcance: la app de escritorio (Electron), el flujo de
licencias (servidor + escritorio), el empaquetado (fuses + MSIX) y la
CSP de la web en lo que el aula ya usaba; la beta (v0.2.1-beta.1) se
audita en la sección "Beta" de este documento. Método: revisión del código,
greps de secretos sobre `dist/` y `electron/`, tests unitarios de los
controles nuevos, lectura de fuses sobre el paquete y humo de la app
empaquetada bajo xvfb con Playwright vía CDP. No se probó en máquina
real de usuario ni en la app instalada (ver Pendientes).

## Hallazgos corregidos en el Bloque 63

| # | Hallazgo | Corrección |
|---|---|---|
| B1 | Los fuses de Electron no estaban activados (`@electron/fuses` solo era dependencia transitiva). | Configuración `electronFuses` en `electron/package.json` (dependencia directa 1.8.0): `runAsNode: false`, `enableCookieEncryption: true`, `enableNodeOptionsEnvironmentVariable: false`, `enableNodeCliInspectArguments: false`, `enableEmbeddedAsarIntegrityValidation: true`, `onlyLoadAppFromAsar: true`, `grantFileProtocolExtraPrivileges: false`. Verificado con `npx @electron/fuses read` sobre el paquete (Electron 45.3.4, no afectada por CVE-2025-55305). Corrección a la lista de Manuel: `EnableCookieEncryption` debe estar ACTIVADO (cifra las cookies); desactivarlo las dejaría sin cifrar. |
| B2 | El MSIX de Windows se habría podido construir sin firmar (o no construirse nunca por no existir el target en la configuración). | Target `appx` (en electron-builder 26 no hay target `msix` separado) junto al NSIS, con capacidades explícitas `runFullTrust` + `internetClient` y nada más. Puerta de firma `electron/require-msix-signing.mjs` (reutiliza `resolveWindowsSigning` del Bloque 62): sin firma configurada falla antes de empaquetar; nunca produce un MSIX sin firmar en silencio. Paso en CI (`windows-latest`, tag `desktop-v*`). |
| B3 | La ventana podía navegar a cualquier origen dentro de la app (`will-navigate` no existía; solo `setWindowOpenHandler` para ventanas nuevas). | `will-navigate` en `main.js` (módulo puro `electron/navigation.js`): solo el origen local (`127.0.0.1` o `CONTAIA_DESKTOP_URL`); lo externo http(s) se abre en el navegador del sistema y se cancela en la app; cualquier otro esquema se deniega. `setWindowOpenHandler` no se duplicó. |
| B4 | La CSP solo existía por cabeceras; sin ellas (o en el servidor local, si fallaban) no había segunda capa. Y la propia CSP de cabeceras bloqueaba los vídeos de clases de Drive (iframe y `<video>` nativo sin origen permitido). | Meta CSP en `public/index.html`: la política de cabeceras sin `frame-ancestors` (la meta la ignora), sin `unsafe-inline` ni `unsafe-eval` en `script-src`; sin scripts en línea (el único es el JSON-LD, que no se ejecuta). Los orígenes de Drive (`drive.google.com` en `frame-src`, `drive.usercontent.google.com` en `media-src`) entran en la política de cabeceras (las tres copias: `src/security/headers.js`, `vercel.json`, `electron/security-headers.js`) y en la meta. Test de paridad meta ↔ cabeceras. |
| B5 | Los IPC del proceso principal no validaban el remitente: un iframe o sitio externo cargado en la ventana habría podido llamar a los canales de licencia. | `isTrustedSender(event)` en `main.js` (lógica pura en `electron/navigation.js`): solo acepta frames del origen local vigente; `senderFrame` nulo o `file://`/`about:blank` se deniegan (fallo cerrado). Aplicado a los 4 handlers (`desktop-info`, `license-status`, `license-activate`, `license-deactivate`) con rechazo silencioso y genérico (misma forma que "sin licencia" o "datos no válidos"). Segunda capa tras `will-navigate`. |
| B6 | El preload reenviaba los argumentos de activación sin validar: la única validación vivía en `main.js`. | Validación en el preload antes del `invoke` (correo y llave strings no vacíos, correo ≤254, llave ≤64; mismo criterio que `main.js`, que se queda como segunda capa). Hallazgo del humo: el validador NO puede compartirse con `require()` desde el preload — con `sandbox: true` el preload no puede hacer `require()` de un módulo local relativo (fallaba con `module not found` y `CONTAIA_DESKTOP` quedaba sin definir) — así que el validador va incrustado en `preload.cjs` y el test fija su paridad con `electron/license-args.cjs` (el que usa `main.js`). Sin canal `guardarArchivo` (no existe ni se crea). |

## Beta (bypass de licencia solo de tiempo de construcción)

La beta (v0.2.1-beta.1, ver `BETA.md`) desactiva la puerta de licencia
**solo en builds beta**. Constancia de diseño, verificada:

- **La bandera es de tiempo de construcción, no de ejecución.** No hay
  ningún interruptor en la app instalada que active el bypass: el
  proceso principal lee `electron/beta.json` al arrancar y solo acepta
  `beta: true` como booleano (`"true"` o `1` no valen; cualquier error
  → `false`, fallo cerrado). El archivo va commiteado en `false`.
- **Los builds de release nunca la llevan.** Solo los scripts beta
  (`pack:beta`/`dist:beta`) la encienden, y la restauran a `false`
  preservando el código de salida aunque el build falle. Los scripts
  de release (`pack`/`dist`) nunca la tocan y corren
  `--assert-off` antes de empaquetar (también cubre el camino de firma,
  que no pasa por `npm run dist`); con la bandera encendida la release
  falla. Tests en `tests/beta-desktop.test.js` (9 nuevos): bandera
  apagada por defecto en todos los casos de fallo, encendida solo con
  booleano `true`, empaquetado incluye los archivos beta y solo los
  scripts beta tocan la bandera, workflow con `--assert-off`.
- **El bypass no debilita los demás controles.** En beta, el handler
  `license-status` devuelve `active` **después** de `isTrustedSender`
  (un remitente no local sigue rechazado); no toca el almacén cifrado
  ni la red (cero llamadas a `/api/license/validate` al arrancar,
  verificado en el humo). Fuses leídos sobre el paquete beta: los
  mismos que en el Bloque 63 (RunAsNode Disabled, cookie encryption
  Enabled, etc.). `sandbox`, `contextIsolation`, `nodeIntegration:
  false`, CSP, `will-navigate` e IPC intactos.
- **La beta es identificable.** Título de ventana `ContaIA — BETA`,
  distintivo ámbar `· BETA` en la barra superior y línea `BETA:` en el
  log del proceso principal. El humo CDP en la ventana real lo verifica
  (puente `isBeta: true`, `getStatus()` → `active`/`plan: "beta"`,
  herramientas visibles sin `.license-gate`).
- **Riesgo aceptado y acotado.** La beta permite usar las herramientas
  sin llave: es su propósito, no un descuido. No debe distribuirse como
  release. El NSIS de la beta va sin firmar (honesto, no silencioso) y
  el MSIX se omite sin firma configurada (en release el gate sigue
  exigiendo firma y falla sin ella).

## Hallazgos corregidos en el Bloque 62

| # | Hallazgo | Corrección |
|---|---|---|
| A1 | La llave de licencia no tenía dónde vivir: el diseño inicial la habría guardado en texto plano. | La llave solo existe como hash SHA-256 en Supabase (`licenses.key_hash`); se deriva con HMAC-SHA256 del id de sesión de Stripe + `LICENSE_KEY_SECRET` (solo servidor). El canje la vuelve a derivar; el texto plano nunca se escribe en la base de datos (tests: el hash llega a Supabase, la llave no). |
| A2 | El webhook de Stripe es el punto de entrada de dinero: sin verificación, cualquiera podría crear licencias. | La firma se verifica con el cuerpo crudo antes de confiar en el JSON (HMAC-SHA256, esquema v1, tolerancia 5 min, comparación en tiempo constante, se prueban todas las firmas v1). Firma inválida → 400. Tests con firma válida, manipulada, vieja y sin secreto. |
| A3 | La validación de licencia podía ser un oráculo (distinguir correo de llave incorrectos) y un blanco de fuerza bruta. | Siempre 200 `{ valid: false }` ante cualquier fallo de coincidencia; límite 30/10 min por IP (Bloque 44). La llave se consulta por su hash, nunca en texto plano. |
| A4 | Los datos locales de la app (llave, caché de validación) no tenían cifrado. | Nuevo `electron/secure-store.js`: AES-256-GCM con la llave de datos protegida por Electron `safeStorage` (DPAPI/Keychain/libsecret); archivos con permiso 0600. La llave de licencia vive ahí. Datos corruptos o manipulados → almacén vacío (fail-closed). Sin `safeStorage` disponible → no se guarda nada y la app revalida en línea en cada arranque (fail-closed, sin caída a texto plano). |
| A5 | El renderer podía llegar a tocar secretos si el puente IPC crecía sin control. | El preload solo expone estado/activación/desactivación por IPC; el proceso principal valida tipos y longitudes de los argumentos; la llave guardada nunca se expone al renderer. `contextIsolation` + `sandbox` + `nodeIntegration: false` intactos. |
| A6 | El instalador de Windows se construía sin firmar (SmartScreen avisaba de editor desconocido). | Configuración de firma por variables de entorno (nunca hardcodeadas): certificado .pfx (`WIN_CSC_LINK` + `CSC_KEY_PASSWORD`, decodificado en CI desde el secreto `WIN_CERT_PFX_B64`) o Microsoft Trusted Signing (`win.azureSignOptions`, electron-builder 26.18, con credenciales de Azure Identity por variables). El workflow pasa los secretos y comprueba el modo antes de empaquetar. Sin secretos, el instalador sigue sin firmar (honesto, no silencioso). |

## Verificado y limpio (sin cambios)

| # | Control | Evidencia |
|---|---|---|
| V1 | Sin secretos en el paquete | Grep sobre `dist/` y `electron/` (sin `node_modules`): solo menciones por nombre en comentarios y código de librería (`AI_GATEWAY_API_KEY` como nombre de variable en `src/tutor/server.js`; `service_role` en un comentario de `src/usage/usage.js` y 21 menciones dentro del bundle `dist/vendor/supabase.js`, que es código de la librería). Ningún valor secreto. Sin `.env` en `dist/`. |
| V2 | Sin secretos en logs | `withApiLogging` solo registra método, ruta, estado, duración y requestId: nunca cuerpos, cabeceras ni tokens. La llave nunca se registra. |
| V3 | Transporte | La API va por HTTPS (`https://contaia.site` por defecto; `http` solo en desarrollo local con `CONTAIA_API_BASE`). El proxy de escritorio fija el destino al origen validado: la ruta viene de la petición, el host no (sin SSRF); cabeceras hop-by-hop eliminadas; timeout 30 s. |
| V4 | CSP | Bloque 63: meta CSP en `index.html` (política de cabeceras sin `frame-ancestors`, sin `unsafe-inline`/`unsafe-eval` en `script-src`); la política de cabeceras suma los orígenes de Drive que el aula ya usaba (iframe `/preview` y `<video>` nativo) en sus tres copias (`src/security/headers.js`, `vercel.json`, `electron/security-headers.js`). Tests de paridad (Bloques 44, 61 y 63). La página `/licencia-exito` no usa scripts inline (su JS es `/licencia-exito.js`, `'self'`). |
| V8 | Fuses en el paquete | `npx @electron/fuses read` sobre `dist-desktop/linux-unpacked/contaia-desktop`: RunAsNode Disabled, EnableCookieEncryption Enabled, EnableNodeOptionsEnvironmentVariable Disabled, EnableNodeCliInspectArguments Disabled, EnableEmbeddedAsarIntegrityValidation Enabled, OnlyLoadAppFromAsar Enabled, GrantFileProtocolExtraPrivileges Disabled. |
| V9 | Navegación e IPC | `will-navigate` + `isTrustedSender` en los 4 handlers IPC, con tests (local permitido, externo desviado, resto denegado; remitente local aceptado, externo/`file://`/nulo rechazado). Humo CDP en la ventana real: el puente existe y `license.getStatus()` devuelve el resultado real del almacén. |
| V10 | MSIX | Configuración `appx` con capacidades exactas validadas contra la lista de electron-builder; gate de firma probado sin firma (falla), con Azure (pasa) y con `.pfx` existente (pasa) / ausente (falla). Construcción en Windows pendiente (ver L8). |
| V5 | Dependencias nuevas | Ninguna. Stripe se llama con `fetch` + `node:crypto` (sin SDK); Supabase ya era dependencia; el cifrado es `node:crypto`. |
| V6 | RLS de `licenses` | Migración `20261117000000_licenses.sql`: RLS activa; `authenticated` solo `select` de sus propias filas (`user_id`); insertar/actualizar/borrar solo el servidor (`service_role`, que no pasa por RLS). La validación y el webhook usan `service_role` solo en el servidor. |
| V7 | Alcance | Sin CONTPAQi y sin aula en el flujo de licencia (grep: ninguna referencia nueva). La licencia desbloquea solo las 9 herramientas. |

## Limitaciones conocidas (no corregidas aquí, documentadas)

| # | Limitación | Mitigación / siguiente paso |
|---|---|---|
| L1 | El `sessionStorage`/`localStorage` del renderer vive en el perfil de Chromium de la app sin cifrado propio: los borradores de herramientas sin conexión quedan en disco en texto plano. | Mitigación actual: permisos del perfil de usuario del SO. Siguiente paso: canalizar la persistencia de escritorio por el almacén cifrado (`secure-store.js`) en vez del almacenamiento del renderer. |
| L2 | El código del aula sigue dentro de `dist/` (código muerto en escritorio, Bloque 61). | Inaccesible por UI y por rutas del servidor local; quitarlo del build exigiría importes dinámicos (trabajo aparte si Manuel lo pide). |
| L3 | Turnstile (captcha) en escritorio con origen `127.0.0.1` sigue pendiente de verificar (Bloque 61). | La activación de licencia no usa captcha (usa límite por IP); el inicio de sesión en escritorio sigue pendiente de esa verificación. |
| L4 | Corrección a la nota previa: **EV ya no da confianza inmediata en SmartScreen desde 2024** (Microsoft lo quitó). OV y EV construyen reputación con las descargas; EV sigue siendo obligatorio para drivers de kernel y algunos pliegos empresariales. Ver BLOCK62.md (tabla de certificados con precios verificados en octubre de 2026). | Elegir OV o Trusted Signing salvo que se necesite EV por otro motivo. |
| L5 | La llave se entrega en `/licencia-exito`, no por correo (no hay remitente cableado en el repo; el dominio ya tiene DKIM de Resend). | Siguiente paso: `RESEND_API_KEY` + envío desde el webhook (ver BLOCK62.md). |
| L6 | `licenses.user_id` es nulo hasta vincular la cuenta del comprador. | Siguiente paso: flujo de vinculación (el usuario inicia sesión y reclama su licencia por correo). |
| L7 | La interacción con el formulario de activación no se pudo ejercer en la ventana real en esta VM: sin `safeStorage` disponible (sin libsecret ni keyring desbloqueado) la app muestra "Este equipo no puede guardar la licencia" sin formulario, por diseño. Crear el keyring "login" exige responder a un diálogo gráfico de contraseña que no se puede completar en headless (y con el keyring bloqueado el proceso principal se queda esperando y la sesión CDP se congela); `--password-store=basic` no cambia nada (Electron lo considera sin cifrado). | Cubierto por el test dinámico del preload (el `preload.cjs` real con un Electron falso; los inválidos no hacen `invoke`, con paridad con el módulo compartido) y por el humo CDP (puente presente, `getStatus()` real, puerta de licencia renderizada). En un equipo real con keyring desbloqueado el formulario aparece (estado `inactive`). |
| L8 | El MSIX no se puede construir en esta VM Linux (necesita Windows + `makeappx.exe` + `signtool`): la construcción y la verificación de la firma quedan para CI (`windows-latest`, tag `desktop-v*`). | El paso está en `desktop-release.yml` con el gate de firma antes de empaquetar; lo verificado en local es la configuración, el esquema y el gate (ver B2 y V10). |
