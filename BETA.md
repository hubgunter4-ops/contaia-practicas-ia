# ContaIA Escritorio — versión beta (v0.2.1-beta.1)

Fecha: 2026-11-17. Base: rama `muse/actualizaciones`, commit local
`4b1963f1` (remoto `538ced11`, versión web 62 → 63 por el distintivo BETA,
app de escritorio v0.2.1). **Build local solamente: sin push, sin tag,
sin despliegue.** El tag lo crea el responsable tras verificar
(`desktop-v0.2.1-beta.1`).

## Qué lleva la beta

Lo mismo que los Bloques 62–63 (licencias + auditoría + fuses + MSIX +
CSP + IPC) con UNA diferencia: **la puerta de licencia está desactivada
en tiempo de construcción**. La app abre las herramientas sin pedir
correo ni llave, y muestra un distintivo visible **BETA**.

## Por qué existe el bypass

Stripe no está conectado y no hay forma de emitir licencias ahora (los
endpoints de licencias en producción devuelven 500 por un error de ruta
de importación; la reparación — Bloque 64 — está aplazada por Manuel
hasta conectar Stripe). Con la puerta activa, la beta no abriría las
herramientas y no serviría para probar. Por eso la beta lleva el bypass
y la release no.

## Cómo funciona la bandera

La bandera es **de tiempo de construcción, no de ejecución**: no hay
ningún interruptor que el usuario pueda activar en la app instalada.

- `electron/beta.js` (módulo puro, testeado): `readBetaFlag` devuelve
  `true` solo si el archivo `beta.json` existe, parsea como JSON y
  contiene `beta: true` (booleano; `"true"` o `1` NO valen). Cualquier
  error → `false` (fallo cerrado: la puerta queda puesta).
- `electron/beta.json` va commiteado como `{"beta": false}`.
- `scripts/make-desktop-beta-flag.mjs` enciende (`--on`, por defecto),
  apaga (`--off`) o comprueba que está apagada y falla si no (`--assert-off`,
  guarda de release). Acepta `CONTAIA_BETA_FLAG_PATH` para tests.
- `electron/main.js` la lee al arrancar (`app.getAppPath()`):
  - si está encendida, registra en el log
    `BETA: bypass de licencia activo (solo compilación beta; las herramientas abren sin licencia)`,
    el título de la ventana es `ContaIA — BETA` y el handler
    `license-status` devuelve `{ state: "active", email: "", plan: "beta", beta: true }`
    **después** de la validación del remitente (`isTrustedSender`), sin
    tocar el almacén ni la red (no llama a `/api/license/validate` al
    arrancar). Los handlers `activate`/`deactivate` no cambian (el
    formulario nunca se muestra en beta).
  - si está apagada, el comportamiento es el de los Bloques 62–63.
- `electron/preload.cjs` expone `isBeta` en `CONTAIA_DESKTOP`.
- `src/app/connectivity.js` devuelve `isBeta` en `getDesktopInfo()`.
- `src/main.js` guarda `state.desktop.isBeta` y la barra superior añade
  `· BETA` al distintivo de escritorio (clase `desktop-badge--beta`,
  ámbar, en `src/styles.css`).

El bypass **no debilita nada más**: fuses, `sandbox: true`,
`contextIsolation: true`, `nodeIntegration: false`, la CSP (meta +
cabeceras), `will-navigate` + `setWindowOpenHandler` y la validación IPC
(`isTrustedSender`) quedan intactos. Los fuses leídos sobre el paquete
beta son los mismos que los del Bloque 63 (ver `SECURITY_AUDIT.md`).

## Cómo se construye

Local:

```bash
npm run desktop:pack:beta   # construye el sitio + instala + empaqueta con la bandera
```

`pack:beta`/`dist:beta` encienden la bandera, construyen y la restauran
a `false` preservando el código de salida (aunque el build falle, el
árbol queda con la bandera apagada). `pack`/`dist` (release) nunca la
tocan. Antes de empaquetar, la release corre `--assert-off` y falla si
la bandera está encendida (también cubre el camino de firma, que no
pasa por `npm run dist`).

CI (`.github/workflows/desktop-release.yml`): un tag que contenga
`beta` se detecta por el nombre (`[[ "${GITHUB_REF_NAME}" == *beta* ]]`)
y produce un GitHub release **prerelease** con el instalador Windows
NSIS (**sin firmar**: aún no hay certificado — honesto, no silencioso)
+ AppImage/deb de Linux. El paso MSIX es condicional: si hay firma
configurada (`require-msix-signing.mjs --quiet` pasa) se construye el
MSIX también en beta; si no, se omite con una línea `::notice::`
("MSIX omitido: build beta sin firma configurada… la beta publica solo
el instalador NSIS"). En release sin beta el gate de firma sigue
fallando como hoy.

## Cómo se promueve a release

1. Nada que cambiar en el código: la release es el mismo árbol con la
   bandera apagada (`electron/beta.json` commiteado en `false`).
2. Crear el tag **sin** `beta` (p. ej. `desktop-v0.2.1`) tras verificar
   que la bandera está apagada (`node scripts/make-desktop-beta-flag.mjs --assert-off`).
3. CI construye la release: NSIS + AppImage/deb (+ MSIX solo con firma
   configurada; sin firma, el gate falla y no hay release).
4. Antes de la release real hay que conectar Stripe y reparar los
   endpoints de licencias (Bloque 64, aplazado): la release sin licencias
   funcionando no puede emitir ni validar llaves.

## Verificación (2026-11-17, esta VM)

- `npm test`: **1100/1100** (1091 del Bloque 63 + 9 nuevos en
  `tests/beta-desktop.test.js`: bandera apagada por defecto — archivo
  ausente, JSON roto, `beta` false/`"true"`/`1`, sin argumentos —;
  encendida solo con booleano `true`; `beta.json` commiteado en false;
  script on/off/assert-off/argumento desconocido; `getDesktopInfo`
  pasa `isBeta` (true/false/no booleano → false; web → null); bypass
  en el proceso principal tras validación del remitente + log BETA +
  título; preload expone `isBeta` + distintivo + CSS; empaquetado
  incluye los archivos beta y solo los scripts beta tocan la bandera;
  workflow detecta tag beta, prerelease, omisión MSIX, `--assert-off`).
  Un test preexistente se actualizó: `tests/block61-desktop.test.js`
  (`getDesktopInfo` ahora espera `isBeta: false`).
- `npm run build:vercel` en verde (assets **v63**; `ASSET_VERSION`
  62→63 por el distintivo).
- `npm run desktop:pack:beta`: paquete Linux de 297 MB
  (`dist-desktop/linux-unpacked`); `beta.json` dentro del asar =
  `{"beta": true}`; en el árbol queda `false`. Fuses leídos sobre el
  paquete beta: RunAsNode Disabled, EnableCookieEncryption Enabled,
  EnableNodeOptionsEnvironmentVariable Disabled,
  EnableNodeCliInspectArguments Disabled,
  EnableEmbeddedAsarIntegrityValidation Enabled, OnlyLoadAppFromAsar
  Enabled, GrantFileProtocolExtraPrivileges Disabled (igual que el
  Bloque 63).
- Humo bajo xvfb (Playwright vía CDP en la ventana real, con inicio de
  sesión falso como en los E2E del Bloque 58, sin red ni sesión real):
  `CONTAIA_DESKTOP` = `{ isDesktop: true, isBeta: true, version: "0.2.1" }`;
  `license.getStatus()` = `{ state: "active", email: "", plan: "beta", beta: true }`;
  **cero llamadas a `/api/license/`**; sin `.license-gate`; distintivo
  `App de escritorio · v0.2.1 · BETA` presente; centro de herramientas
  visible (CFDI 4.0, Conciliación bancaria, Pólizas sugeridas); línea
  `BETA:` en el log de la app; sin procesos huérfanos.
- **Dos intentos de humo previos fallaron antes de llegar a la app por
  el entorno, no por el código**: el primer selector (`.desktop-badge,
  .license-gate`) no existe sin sesión — la landing de escritorio sin
  sesión no lleva barra superior — y el montaje en frío tarda en esta
  VM; el humo final espera al montaje y hace login falso. El FATAL de
  GPU que aparece en el log al apagar es un artefacto del apagado (el
  renderer no se cae: el humo lo comprueba con el evento `crash` de
  Playwright). Los 502 del proxy a contaia.site son el ruido habitual
  del sandbox (MITM), igual que en el Bloque 63.

## Reparación tras el primer run de CI (2026-11-17)

El primer run de la beta (`44189275987`, tag `desktop-v0.2.1-beta.1`)
falló en los dos jobs y no hubo release. Tres causas, las tres
reparadas aquí:

- **Icono**: electron-builder exige un icono de al menos 256×256 y
  `electron/icon.ico` solo tenía 192×192. Regenerado desde
  `public/brand/contaia-logo.png` (512×512, el mismo emblema:
  diferencia media 2,3/255 contra el 192) — **reducción real, sin
  re-escalado hacia arriba** — con los tamaños 16/32/48/64/128/192/256.
  `electron/icon.png` (Linux) también se regeneró a 512×512 (antes
  192). Un test nuevo en `tests/block61-desktop.test.js` pilla que el
  .ico incluya 256×256 y que el .png sea 512×512.
- **39 tests solo-Windows**: (a) 11 archivos de test calculaban la raíz
  del repo con `new URL("..", import.meta.url).pathname`, que en
  Windows da `/D:/a/...` y Node lo resuelve como `D:\D:\a\...`
  (ENOENT y `existsSync` en falso); ahora usan
  `fileURLToPath(new URL("..", import.meta.url))`. (b) Los regex con
  `\n` literales fallaban porque el checkout de Windows convierte LF
  en CRLF: nuevo helper `tests/read-text.js` (lee y normaliza a LF),
  usado en `block25`, `block54` y `block56`, y `.gitattributes` con
  `* text=auto eol=lf` para que el checkout sea LF en todas partes.
  (c) `resolveDesktopPath` devolvía `src\main.js` en Windows por
  `path.normalize`; ahora normaliza y devuelve siempre `/`.
- **Cuota de artefactos llena**: los 7 artefactos viejos de Playwright
  (10–11 nov, ~517 MB) se borraron por API; la cuota quedó libre
  (0 artefactos). El helper de la API se queja del 204 vacío, pero el
  borrado sí se aplicó (verificado por listado).

## Limitaciones honestas de la beta

- **Sin licencias**: cualquiera que instale la beta usa las herramientas
  sin llave. Es el propósito de la beta, no un descuido — pero la beta
  **no debe distribuirse como si fuera la release**.
- **NSIS sin firmar**: Windows mostrará la advertencia de editor
  desconocido (SmartScreen) hasta que haya certificado (ver BLOCK62.md,
  precios verificados: OV desde ~$129/año).
- **MSIX omitido** en beta sin firma (por diseño; en release el gate
  sigue exigiendo firma).
- Turnstile en escritorio (origen `127.0.0.1`) sigue pendiente de
  verificar (Bloque 61); el inicio de sesión en escritorio y la
  confirmación por correo siguen necesitando la web.
- Sin `safeStorage` en esta VM la app muestra "no puede guardar la
  licencia" en release; en beta ese estado no aparece porque el bypass
  no toca el almacén.
