# Bloque 63 — Endurecimiento del empaquetado: fuses, MSIX, navegación, CSP meta y blindaje IPC

Fecha: 2026-11-17. Alcance: solo la app de escritorio (Electron) y la
CSP de la web en lo que el aula ya usaba. Encargo directo de Manuel:
fuses de Electron al empaquetar, paquete MSIX con firma y permisos
explícitos, bloqueo de navegación no deseada, CSP como etiqueta
`<meta>` en `index.html`, validación del remitente en cada IPC y
validación de los datos en el preload. Sin cambios de funciones ni de
interfaz: la app sigue siendo solo las 9 herramientas, con licencia
(Bloque 62) y sin CONTPAQi ni aula.

## 1. Fuses de Electron

`@electron/fuses` 1.8.0 venía como dependencia transitiva de
electron-builder 26 pero sin ninguna configuración: los fuses no
estaban activados. Ahora es dependencia directa (`devDependencies`)
y la configuración vive en `electron/package.json` (`electronFuses`,
que electron-builder aplica con `@electron/fuses` y vuelve a firmar
después de cambiarlos).

| Fuse | Valor | Por qué |
|---|---|---|
| `runAsNode` | `false` | Bloquea arrancar la app como Node (`electron app.asar`) y con ello `child_process.fork` y el acceso a Node desde la ventana. Verificado: no hay `child_process` ni `.fork(` en `electron/*.js`/`*.cjs`/`src/` (test). |
| `enableCookieEncryption` | `true` | **Corrección a la lista de Manuel**: su último punto enumeraba `EnableCookieEncryption` entre las banderas a desactivar, pero según la documentación oficial de Electron ese fuse debe estar **activado**, porque cifra las cookies guardadas; desactivarlo las dejaría sin cifrar. |
| `enableNodeOptionsEnvironmentVariable` | `false` | `NODE_OPTIONS` no puede inyectar opciones en el proceso. |
| `enableNodeCliInspectArguments` | `false` | Sin `--inspect` ni `--inspect-brk` por CLI. |
| `enableEmbeddedAsarIntegrityValidation` | `true` | Valida la integridad del asar embebido al arrancar. |
| `onlyLoadAppFromAsar` | `true` | Sin el fallback de la ruta de búsqueda de código: la integridad anterior es burlable sin este fuse. Van juntos. |
| `grantFileProtocolExtraPrivileges` | `false` | La app nunca usa `file://` (sirve desde `http://127.0.0.1`); sin privilegios extra para ese esquema. |

Versión de Electron instalada: **45.3.4** (electron-builder 26.18.0).
La integridad ASAR en Windows exige Electron 30+ (cumplido) y el
bypass de CVE-2025-55305 afectaba a versiones <35.7.5 / <36.8.1 /
<37.3.1: 45.3.4 no está afectada, **no hizo falta subir Electron**.

Lectura real sobre el paquete (`npx @electron/fuses read --app
dist-desktop/linux-unpacked/contaia-desktop`, tras
`npm run desktop:pack`):

```
RunAsNode is Disabled
EnableCookieEncryption is Enabled
EnableNodeOptionsEnvironmentVariable is Disabled
EnableNodeCliInspectArguments is Disabled
EnableEmbeddedAsarIntegrityValidation is Enabled
OnlyLoadAppFromAsar is Enabled
LoadBrowserProcessSpecificV8Snapshot is Disabled
GrantFileProtocolExtraPrivileges is Disabled
WasmTrapHandlers is Enabled
```

## 2. Paquete MSIX para Windows (con firma y capacidades)

En electron-builder 26 **no existe un target `msix` separado**: el
target es **`appx`** y produce el paquete con el formato MSIX (el
mismo contenedor APPX/MSIX de Windows 10 1809+; la extensión del
artefacto es `.appx`). Se construye **junto** al NSIS actual, nunca
en su lugar: `npm run dist` sigue siendo solo NSIS (+ Linux) y el
MSIX tiene su propio script `npm run dist:msix`
(`electron-builder --win appx`).

### Firma (obligatoria)

Windows **no instala un `.msix` sin firmar**. La firma reutiliza la
configuración del Bloque 62 (`electron/signing.js`): certificado
`.pfx` por variables de entorno o Azure Artifact Signing. Antes de
empaquetar, `electron/require-msix-signing.mjs` comprueba
`resolveWindowsSigning`: sin firma configurada **falla de forma
honesta y nunca se produce un MSIX sin firmar en silencio**. El
`publisher` del manifiesto se deriva del certificado (no se fija a
mano). En CI (`desktop-release.yml`, paso `Package MSIX`, solo
`windows-latest`) el gate corre después de los pasos que preparan la
firma y antes de `electron-builder --win appx`; si no hay secretos,
el paso falla y el NSIS sin firmar del paso anterior sigue subiendo
como artefacto.

### Capacidades (solo lo necesario)

Configuración `appx` en `electron/package.json`:

- `applicationId`: `site.contaia.desktop` (igual que el `APP_ID`).
- `identityName`: `ContaIA.Desktop`.
- `displayName` / `publisherDisplayName`: `ContaIA`.
- `languages`: `es-MX` (por defecto), `en-US`.
- `capabilities`: **`runFullTrust` + `internetClient`**.

`runFullTrust` es obligatoria para apps Electron (sin ella no
corre); electron-builder la añade automáticamente si se omite, pero
aquí va explícita. `internetClient` es la salida a la API de
contaia.site y a Supabase. **Nada más**: el almacenamiento local de
la app no necesita capacidad, y con `runFullTrust` la app corre como
proceso Win32 de confianza plena, así que Chromium accede a
cámara/micrófono (Anam) por Win32 sin capacidades de dispositivo
UWP. Cada capacidad se valida contra la lista de electron-builder
(`isValidCapabilityName`, test).

### Verificación del MSIX (límite honesto)

El MSIX **no se puede construir en esta VM Linux** (necesita
Windows + `makeappx.exe` + `signtool`). Lo verificado en local:
configuración y esquema (`tests/block63-msix.test.js`), el gate de
firma con y sin secretos (falla sin firma, pasa con Azure y con
`.pfx` existente), y que el target NSIS sigue siendo el
predeterminado. La construcción y la verificación de la firma del
MSIX quedan para CI (`windows-latest`, tag `desktop-v*`).

## 3. Bloqueo de navegación no deseada (`will-navigate`)

`setWindowOpenHandler` ya existía en `electron/main.js` (http(s) al
navegador del sistema, resto denegado, sin ventanas nuevas) y **no
se duplicó**. Lo que faltaba era `will-navigate`: la navegación
dentro de la ventana solo permite el origen local de la app (el
servidor en `127.0.0.1` o, en desarrollo, `CONTAIA_DESKTOP_URL`);
cualquier navegación http(s) externa se abre en el navegador del
sistema con `shell.openExternal` y se cancela en la app
(`event.preventDefault()`); cualquier otro esquema (`file:`,
`javascript:`, `data:`, `about:blank`) se deniega. La decisión vive
en el módulo puro `electron/navigation.js` (`classifyNavigation`:
`allow` / `external` / `deny`). Las navegaciones por hash del SPA
no disparan `will-navigate` y no se ven afectadas.

## 4. CSP como etiqueta `<meta>` en `index.html`

La meta es la adaptación de la política de cabeceras del Bloque 44
(`src/security/headers.js` + `vercel.json`) **sin `frame-ancestors`**
(la meta la ignora; eso sigue por cabeceras). Sin `unsafe-inline`
ni `unsafe-eval` en `script-src`. La política literal del ejemplo
de Manuel (`default-src 'self'; script-src 'self';`) rompería el
sitio, así que la meta permite exactamente los orígenes que el
renderer ya usa y nada más: Supabase (auth + REST), Turnstile de
Cloudflare (script + frame), Anam (sesión de avatar por red) y los
vídeos de clases de Drive (ver abajo). El servidor local de
escritorio (`electron/security-headers.js`) **ya enviaba CSP por
cabecera**, así que en escritorio la meta es segunda capa; en la web
es defensa en profundidad donde no hay cabeceras.

### Hallazgo al revisar los recursos externos: la CSP bloqueaba los vídeos de clases

Al revisar `public/index.html` y `dist/index.html` no quedó ningún
`<script>` en línea (el único es el bloque JSON-LD
`application/ld+json`, que no se ejecuta y no lo afecta
`script-src`). Pero los vídeos de clases **sí** estaban fuera de la
lista: la apertura/cierre usa un iframe a
`https://drive.google.com/file/d/<id>/preview` y el vídeo de
instrucciones usa un `<video>` nativo con bytes desde
`https://drive.usercontent.google.com/download?id=<id>`; la
política de cabeceras no tenía ninguno de los dos orígenes, así que
**la CSP bloqueaba esos vídeos en la web** (el enlace externo al
Laboratorio ContaIA es un `<a target="_blank">` y no necesita
nada). Decisión: los vídeos de Drive son por diseño (el aula los
publica ahí) y no se pueden servir en local, así que los dos
orígenes entran en la lista — en la política de cabeceras
(`src/security/headers.js`, `vercel.json` y
`electron/security-headers.js`, las tres copias, con el test de
paridad del Bloque 61) y en la meta. Política final (sin
`frame-ancestors` en la meta):

```
default-src 'self';
script-src 'self' https://cdn.vercel-insights.com https://challenges.cloudflare.com https://js.hcaptcha.com;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
img-src 'self';
font-src 'self' https://fonts.gstatic.com;
connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://js.hcaptcha.com https://*.hcaptcha.com https://*.anam.ai wss://*.anam.ai;
frame-src https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com https://drive.google.com;
media-src 'self' https://drive.usercontent.google.com;
worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'
```

## 5. Validación del remitente en cada IPC

El ejemplo de Manuel comprobaba `event.senderFrame.url.startsWith('file://')`,
pero esta app **no carga desde `file://`**: carga desde el servidor
local en `http://127.0.0.1:<puerto>` (`localBaseUrl`) o, en
desarrollo, desde `desktopUrlOverride`. La comprobación correcta es
que `event.senderFrame.url` empiece por el origen local vigente de
la app; todo lo demás se rechaza, y si `senderFrame` es nulo también
(fallo cerrado, nunca abierto). Centralizado en
`isTrustedSender(event)` en `main.js` (lógica pura en
`electron/navigation.js`: `isTrustedSenderOrigin`), aplicado a los
cuatro handlers que existen hoy:

| Canal | Rechazo (silencioso, genérico) |
|---|---|
| `ipcMain.on('contaia:desktop-info', ...)` (síncrono) | Sin respuesta (el renderer recibe `undefined`). |
| `ipcMain.handle('contaia:license-status', ...)` | `{ state: "inactive", email: "" }` (misma forma que "sin licencia"). |
| `ipcMain.handle('contaia:license-activate', ...)` | `{ ok: false, error: "Correo o llave no válidos." }` (mismo error genérico que por argumentos malos). |
| `ipcMain.handle('contaia:license-deactivate', ...)` | `{ ok: false, error: "No disponible." }` |

La activación sigue validando tipos y longitudes **además** del
remitente (ahora con el validador compartido, §6). El
`will-navigate` del §3 ya impide cargar orígenes externos en la
ventana; esto es la segunda capa para los IPC.

## 6. Validación de los datos en el preload

`electron/preload.cjs` ya cumplía la regla en lo esencial:
`ipcRenderer` nunca se expone entero; solo se exponen funciones
específicas bajo `CONTAIA_DESKTOP` (versión, apiBase y
`license.getStatus/activate/deactivate` por `invoke`). **No se
añadió ningún canal de guardado de archivos**: el ejemplo de Manuel
trae `guardarArchivo`, pero la app no tiene ni necesita esa
función — no se creó.

Lo que faltaba y se añadió: la validación **en el preload** antes de
enviar: correo y llave deben ser strings no vacíos, correo ≤254,
llave ≤64. Lo que no cumple se rechaza en el preload con el mismo
error genérico, sin llegar al proceso principal. La validación en
`main.js` se queda como segunda capa; no se quitó. (El criterio
compartido añade "no vacío" respecto al `main.js` anterior, que solo
pedía tipo y longitud: un correo vacío llegaba al gestor y fallaba
igual, ahora se rechaza en la puerta.)

**Hallazgo del humo: el validador va incrustado en el preload, no con
`require()`.** El primer intento compartía el módulo con
`require("./license-args.cjs")` desde `preload.cjs`; en la app
empaquetada el preload fallaba con `module not found:
./license-args.cjs` aunque el archivo estaba en el asar, y
`window.CONTAIA_DESKTOP` quedaba sin definir (la ventana se
comportaba como la web: aparecía el landing con Aprende en vez de
las herramientas y la pantalla de activación). Causa: con
`sandbox: true` el preload no puede hacer `require()` de un módulo
local relativo; solo `electron` y los módulos internos. Por eso el
validador está incrustado en `preload.cjs` (mismo criterio que
`electron/license-args.cjs`, el que usa `main.js`, que sí puede
importarlo porque el proceso principal no está en sandbox) y el test
del Bloque 63 fija la paridad entre ambos con la misma matriz de
casos. Sin este humo, el fallo no se habría visto: los tests
unitarios ejecutan el preload en Node plano, donde el `require()`
relativo sí resuelve.

## Archivos

| Archivo | Cambio |
|---|---|
| `ASSET_VERSION` | 61 → **62** (meta CSP en `index.html` + orígenes de Drive en cabeceras). |
| `electron/package.json` | `electronFuses` (7 fuses), dependencia directa `@electron/fuses` 1.8.0, config `appx` (MSIX), script `dist:msix`, `license-args.cjs` y `navigation.js` en `build.files`, versión 0.2.0 → **0.2.1**. |
| `electron/package-lock.json` | `@electron/fuses` como dependencia directa. |
| `electron/config.js` | `DESKTOP_VERSION` 0.2.0 → 0.2.1. |
| `electron/main.js` | `will-navigate` + `isTrustedSender` en los 4 IPC + validador compartido en `license-activate`. |
| `electron/preload.cjs` | Validación de argumentos en `license.activate` antes del `invoke`. |
| `electron/navigation.js` | **Nuevo**: `classifyNavigation` + `isTrustedSenderOrigin` (puro, testeable). |
| `electron/license-args.cjs` | **Nuevo**: `isValidLicenseArgs` (puro, compartido preload/main). |
| `electron/require-msix-signing.mjs` | **Nuevo**: puerta de firma MSIX (falla sin firma, nunca MSIX sin firmar). |
| `electron/security-headers.js` | CSP con los orígenes de Drive (paridad con la web). |
| `src/security/headers.js` | CSP con los orígenes de Drive. |
| `vercel.json` | CSP (copia literal de cabeceras) con los orígenes de Drive. |
| `public/index.html` | Meta CSP adaptada (sin `frame-ancestors`). |
| `.github/workflows/desktop-release.yml` | Paso `Package MSIX (Windows, firmado)` tras el empaquetado NSIS; notas del release con v0.2.1 y MSIX. |
| `tests/block61-desktop.test.js` | Pin de versión 0.2.0 → 0.2.1. |
| `tests/block56-assistant-panel.test.js` | Pin `ASSET_VERSION` 61 → 62. |
| `tests/block63-fuses.test.js` | **Nuevo** (4): fuses exactos, dependencia directa, Electron ≥37.3.1, sin `child_process`/`fork`. |
| `tests/block63-msix.test.js` | **Nuevo** (7): config appx y capacidades exactas, capacidades válidas, formato de identidad, NSIS sigue por defecto, módulos nuevos en `build.files`, gate de firma (sin firma / Azure / `.pfx`). |
| `tests/block63-navigation.test.js` | **Nuevo** (6): navegación local/external/deny, remitente IPC, cableado en `main.js` sin duplicar `setWindowOpenHandler`. |
| `tests/block63-preload.test.js` | **Nuevo** (3): validador de argumentos, fuente del preload (sin `ipcRenderer` expuesto ni `guardarArchivo`), prueba dinámica del preload real con Electron falso (inválidos sin `invoke`). |
| `tests/block63-csp.test.js` | **Nuevo** (4): meta = cabeceras sin `frame-ancestors`, sin `unsafe-inline`/`unsafe-eval`, orígenes de Drive, meta antes de los scripts y sin scripts en línea. |
| `BLOCK63.md` | Este documento. |
| `SECURITY_AUDIT.md` | Actualizada (hallazgos B1–B6, verificación y limitaciones). |

## Verificado

- `npm test`: **1091/1091** (1067 + 24 nuevos del Bloque 63).
- `npm run build:vercel`: en verde (assets v62; `dist/index.html` con la meta CSP).
- `npm run desktop:pack`: en verde; paquete Linux `dist-desktop/linux-unpacked` (297 MB) con los fuses leídos arriba.
- Humo bajo xvfb de la app empaquetada (con fuses activos): arranca, home 200, meta CSP servida, `desktop-scope.js?v=62` y `connectivity.js?v=62` 200, título "ContaIA Herramientas", proceso vivo y sin huérfanos al cerrar.
- Humo con Playwright vía CDP en la ventana real (tras incrustar el validador en el preload): el puente existe (`CONTAIA_DESKTOP.isDesktop: true`, versión 0.2.1, `license.getStatus/activate/deactivate`); `license.getStatus()` devuelve el resultado real del almacén (`{state:"unavailable", reason:"secure-storage-unavailable"}`) — la validación de remitente acepta el frame local; tras recargar, `main.js` monta (`contaia-app-mounted`) y aparece la puerta de licencia (H1 "Este equipo no puede guardar la licencia", `.license-gate` presente). El primer montaje en frío es lento en esta VM (el contenido estático se ve unos segundos antes de montar); tras recargar con módulos en caché monta en <5 s.
- **Límite del humo (entorno, no de la app): el formulario de activación no se pudo ejercer en la ventana real.** Sin `safeStorage` disponible en esta VM (sin libsecret ni keyring desbloqueado) la app muestra la pantalla "no puede guardar" sin formulario, por diseño del Bloque 62. Se instaló `libsecret-1-0` + `gnome-keyring` + `libsecret-tools` para intentarlo, pero crear el keyring "login" exige responder a un diálogo gráfico de contraseña (SystemPrompter) que no se puede completar en headless, y con el keyring bloqueado el proceso principal se queda esperando y la sesión CDP se congela. `--password-store=basic` no cambia nada (Electron lo considera sin cifrado y `isEncryptionAvailable()` sigue en falso). La interacción con el formulario queda cubierta por el test dinámico del preload (`tests/block63-preload.test.js`: el `preload.cjs` real con un Electron falso; los inválidos no hacen `invoke`, con paridad con el módulo compartido). En un equipo real con keyring desbloqueado, el formulario aparece (estado `inactive`).
- `npx @electron/fuses read` sobre el paquete: los 6 fuses configurados quedan como se configuraron (ver §1).
- Workflow `desktop-release.yml` validado con `yaml.safe_load`.
- Errores de consola vistos solo en el humo y solo del entorno: `ERR_CERT_AUTHORITY_INVALID` en `cdn.vercel-insights.com` y `fonts.googleapis.com` (el proxy MITM del sandbox; su CA no está en el almacén de Electron) y algún 502 esporádico del proxy local en `/brand/*.mp4` (por curl el mismo archivo da 200). No son defectos de la app.
- No se dejó ningún servidor corriendo; no se commitearon `AUDIT_TOOLS.md` ni `WORKPAPERS_OPERATIONAL_PLAN.md`.

## Pendiente (no es este bloque)

- Construir y verificar la firma del MSIX en CI (`windows-latest`, tag `desktop-v*`): el paso está en el workflow, pero no se ha corrido (no se puede construir en esta VM Linux).
- Verificar el instalador de Windows en CI (pendiente desde el Bloque 61).
- Turnstile (captcha) en escritorio con origen `127.0.0.1` (pendiente desde el Bloque 61).
- L1 (borradores en `sessionStorage` sin cifrado propio) y resto de limitaciones de `SECURITY_AUDIT.md`.
