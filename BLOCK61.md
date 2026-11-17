# Bloque 61 — ContaIA Escritorio (app de escritorio con Electron)

**Alcance (orden de Manuel, 2026-11-17): la app de escritorio es SOLO las
herramientas.** Se descarta el aula y las clases del soft: la app NO incluye
ni muestra el aula, la sección Aprende/clases, las lecciones ni los videos
de clases. Abre directamente en las herramientas (las 9) y oculta o quita
los puntos de entrada al aula en modo escritorio. **El sitio web NO cambia:**
el aula y las clases siguen en contaia.site y clases.contaia.site como están.

**Versión de escritorio: 0.1.0** (primer build). Sin CONTPAQi (nada de
exportación a CONTPAQi ni referencias a CONTPAQi en ningún sitio). **Sin
licencia en este bloque:** la app corre el sitio tal cual por ahora; la
licencia (llave ligada al correo, validación contra el servidor, emisión
vía webhook de Stripe → Supabase) es el bloque siguiente.

## Qué es

Una carcasa Electron que sirve el sitio ya construido (`dist/`) desde un
servidor local en `127.0.0.1` (puerto efímero) y lo muestra en una
`BrowserWindow`. El renderer es el sitio actual, casi sin modificar: solo
detección de modo escritorio, aviso de conectividad y el gating de
alcance (solo herramientas). Las llamadas `/api/*` van a un proxy del
servidor local que las reenvía a `https://contaia.site` (configurable con
`CONTAIA_API_BASE`); así el renderer sigue usando rutas relativas y no hay
problemas de CORS desde `127.0.0.1`.

## Archivos

### App Electron (`electron/`, con su propio `package.json`/`package-lock.json`)

| Archivo | Qué hace |
|---|---|
| `main.js` | Proceso principal: single-instance, ventana 1280×800 con estado guardado, `contextIsolation` + `sandbox` + `nodeIntegration: false`, enlaces externos al navegador del sistema, servidor local en loopback. |
| `preload.cjs` | Puente mínimo (CommonJS, patrón de preload con sandbox): expone solo `window.CONTAIA_DESKTOP = { isDesktop, version, apiBase }` vía `ipcRenderer.sendSync`. |
| `config.js` | Puro: `DESKTOP_VERSION "0.1.0"`, `APP_ID "site.contaia.desktop"`, `DEFAULT_API_BASE "https://contaia.site"`, `resolveApiBase()` (env `CONTAIA_API_BASE`, valida http(s)), `resolveDesktopUrl()` (override de desarrollo). |
| `static-server.js` | Servidor local: sirve `dist/`; `/api/*` → proxy con streaming (SSE del tutor funciona), timeout 30 s, 502 JSON `{error:"api_unreachable"}` si el servidor no responde; soporte `Range` para `.mp4`; mismas cabeceras de seguridad que la web (copia en `security-headers.js`); rutas = copia explícita de los `rewrites`/`redirects` de `vercel.json` (incluidas las dos redirecciones 308). **No sirve lecciones ni vídeos de clases** (ver Alcance). |
| `window-state.js` | Puro: límites 1280×800 / mínimo 960×600, `clampBounds`, carga/guardado tolerante del estado de ventana. |
| `security-headers.js` | **Copia** de `src/security/headers.js` (misma CSP). Es copia y no import porque electron-builder empaqueta los archivos de `electron/` en la raíz del asar y un import `../src/…` escaparía del asar en la app instalada (en desarrollo funcionaría y en producción no). El test del Bloque 61 compara la CSP exportada aquí con la de la web y falla si difieren. |
| `package.json` | `contaia-desktop` 0.1.0, electron ^45, electron-builder ^26. `files` reproduce la disposición del repo dentro del asar: `{from: ../dist, to: dist}` + los archivos de `electron/` en la raíz (el `main` debe quedar en la raíz del asar; electron-builder no reubica el entry). Windows: NSIS oneClick por usuario; Linux: AppImage + deb. Salida `../dist-desktop`. |
| `icon.ico` / `icon.png` | Generados por `scripts/make-desktop-icon.mjs` desde `public/brand/contaia-logo-192.png` (192×192, ICO PNG-in-ICO válido). |

### Integración en el sitio (mínima, solo escritorio)

- `src/app/connectivity.js` (nuevo, puro): clasificación
  `online | offline | unreachable`, mensajes honestos, `SERVER_FEATURES`
  (qué necesita internet: Nora por gateway, login/persistencia, validación
  SAT), `getDesktopInfo()` / `isDesktopEnvironment()`.
- `src/app/desktop-scope.js` (nuevo, puro): **el alcance solo-herramientas**.
  `DESKTOP_TOOL_SECTIONS` (tools, cfdi, advisor, reconciliation, journal,
  ledger, diot, workpapers, monitor, payroll), `DESKTOP_EXCLUDED_SECTIONS`
  (course, lab, study), `desktopSectionFor()` (aula → `"tools"`),
  `desktopToolClassSection()` (una clase de herramienta abre la herramienta
  misma).
- `src/main.js`: `state.desktop` + `state.connectivity`; aviso de
  conectividad tras la barra; insignia «App de escritorio · v0.1.0» en la
  barra; comprobación de `/api/health` (8 s, reintento 30 s sin conexión,
  repinta solo si cambia el estado). **Gating de alcance** (ver abajo).
- `src/auth/client.js`: sin conexión, inicio de sesión / registro / Google
  / recuperación muestran el mensaje honesto en vez de fallar en silencio.
- `src/cfdi/workspace.js`: sin conexión, la validación ante el SAT muestra
  el aviso en vez de fallar.
- `src/landing/signup-form.js`: `renderInterestForm({ desktop })` — en
  escritorio no ofrece la ruta Aprende.
- `src/styles.css`: `.desktop-badge` y `.connectivity-banner` (insignia
  oculta a ≤1000 px).
- `ASSET_VERSION` **59 → 60**: los assets web SÍ cambiaron en este bloque
  (main.js, styles.css, auth/client.js, cfdi/workspace.js, signup-form.js +
  connectivity.js y desktop-scope.js nuevos), y la regla del Bloque 51 exige
  el bump para no servir `main.js` en caché 4 h. El pin del test del
  Bloque 56 se actualizó a 60.

### CI (`.github/workflows/desktop-release.yml`)

Se dispara a mano (`workflow_dispatch`) o con un tag `desktop-v*`. No corre
en cada push: descargar Electron y empaquetar en cada cambio sería un coste
sin valor (los tests del escritorio ya corren en `tests.yml`). Matriz
`windows-latest` (NSIS) + `ubuntu-latest` (AppImage/deb): `npm ci`, build
del sitio, `npm test`, `npm --prefix electron ci`, `electron-builder`,
artefactos con `continue-on-error` y retención 3 días (lección del PR #16:
la cuota de artefactos). Con tag, crea el release en GitHub con los
instaladores. **Sin firmar en v0.1.0** (no hay certificado de firma de
código; es el único coste del plan y queda para después).

### Scripts de la raíz (`package.json`)

- `npm run desktop` — build + instala dependencias de `electron/` + arranca
  la app (`electron .` con cwd `electron/`).
- `npm run desktop:pack` — build + instala + `electron-builder --linux dir`
  (directorio sin empaquetar en `dist-desktop/linux-unpacked`).

## Alcance solo-herramientas: cómo se aplica el gating

Todo el gating cuelga de `state.desktop.isDesktop` (fijado en el arranque,
**antes del primer `render()`**, desde `window.CONTAIA_DESKTOP` del preload)
y de `src/app/desktop-scope.js`. En la web `CONTAIA_DESKTOP` no existe y
nada cambia.

| Punto | Comportamiento en escritorio |
|---|---|
| Vista inicial | Siempre las herramientas (`tools`), aunque la vista guardada o la URL apunten al aula. |
| Barra superior | Sin la pestaña «01 ContaIA Aprende» y sin el menú «02 Clases». El menú Herramientas muestra solo las 9 herramientas (el grupo «Práctica y estudio» —Laboratorio y Base de estudio— no se renderiza; el botón «Asesoría» pasa al grupo de herramientas). La etiqueta de edición es siempre «ContaIA Herramientas». |
| Landing (sin sesión) | Titular «Tus herramientas en tu escritorio.», sin enlace «Aprende», sin tarjeta Aprende (solo Herramientas), sin la pregunta frecuente de Aprende, y el formulario de interés solo ofrece Herramientas y Nora (sin la ruta «curso»). |
| Navegación | `data-nav` (logo/inicio/prácticas), `data-study-navigate`, `data-class-module` y `data-section` redirigen las secciones del aula a `tools`. Una clase de herramienta abre la herramienta misma (`desktopToolClassSection`). |
| Hashes | `#clases`, `#practicas` y `#estudio` (vía `syncViewFromUrl` y la restauración al arrancar) van a `tools`. Los hashes de herramientas (`#cfdi`, `#polizas`, …) pasan tal cual. |
| Destino público | `?destino=curso` y `/descripcion/curso` van a `tools` en vez de al aula. |
| Servidor local | No sirve `/docs/curso/*` (lecciones) ni `/videos/*` (vídeos de clases): 404. Los vídeos de clases no están en `dist/` (son enlaces externos de Drive); las lecciones sí están en `dist/docs/curso/` para la web, pero el servidor de escritorio no las entrega. |

**Límite honesto:** el código del aula (`src/classroom.js`, `src/course/*`,
`src/course-videos.js`) sigue dentro de `dist/` porque `src/main.js` lo
importa estáticamente; en escritorio es código muerto (inaccesible por la
UI y por las rutas). Quitarlo del build exigiría importes dinámicos y es
trabajo aparte si Manuel lo pide. Las páginas `/descripcion/*` (incluida
`/descripcion/curso`) se siguen sirviendo: son fichas descriptivas, no el
aula; la landing de escritorio ya no enlaza a la de Aprende.

## División online/offline

| Función | Sin internet |
|---|---|
| Herramientas locales (analizador CFDI, Conciliación, Pólizas, Libro, DIOT, Papeles, Nómina, Monitor) | Funcionan; el aviso lo dice. |
| Nora por gateway | Modo local (el tutor ya cae a local al fallar el gateway; sin re-cableado). |
| Inicio de sesión / registro / Google / recuperación | Mensaje honesto «necesita internet», sin intento de red. |
| Persistencia en Supabase | No disponible sin conexión (el guardado local en sesión sigue). |
| Validación de CFDI ante el SAT | Aviso honesto, sin intento de red. |

El aviso de conectividad solo aparece cuando no hay conexión o el servidor
no responde; las herramientas locales siguen funcionando y el texto lo dice.

## Verificado

- **Tests: 1047/1047 en verde** (`npm test`), incluidos 15 nuevos del
  Bloque 61 (`tests/block61-desktop.test.js`: config, conectividad, estado
  de ventana, rutas del servidor, paridad de la CSP, alcance
  solo-herramientas y formulario sin Aprende). Cinco guardas de texto fuente
  de bloques anteriores (10, 12, 15, 43) se actualizaron al código nuevo
  sin cambiar lo que verifican en la web.
- **Build: `npm run build:vercel` en verde**, assets v60, `dist/` con
  `connectivity.js` y `desktop-scope.js`.
- **Empaquetado local:** `npm run desktop:pack` → `dist-desktop/
  linux-unpacked` (274 MB, 322 archivos en el asar, `main.js` en la raíz y
  `dist/` dentro; verificado listando el asar). Dos errores reales se
  encontraron y corrigieron aquí: (1) el import `../src/security/headers.js`
  escapaba del asar → copia local con test de paridad; (2) el glob
  `../dist/**/*` no incluía `dist/` → mapeo `{from, to}`.
- **Humo local (app empaquetada bajo `xvfb-run`):** la ventana arranca
  («Ventana lista»), home local 200, `/api/health` con proxy a una API
  falsa local (método + cabecera + cuerpo reenviados), `connectivity.js`
  v60 200, `/polizas` 404 (igual que la web), redirecciones 308 con
  `Location` correcta, y sin procesos huérfanos al cerrar (matar solo
  `xvfb-run` dejaba la app viva con el candado single-instance: el
  single-instance funciona — la segunda instancia sale en silencio).
- **Landing de escritorio en navegador real (Playwright contra el servidor
  de la app empaquetada, `window.CONTAIA_DESKTOP` inyectado):** titular
  «Tus herramientas en tu escritorio.», navegación solo Herramientas +
  Nora, sin tarjeta Aprende, sin radio `curso`, sin FAQ de Aprende.
- **Sin CONTPAQi:** `grep -ri contpaqi` sobre `electron/`, `connectivity.js`,
  `main.js`, tests y workflow no devuelve nada.

## Pendiente (no es este bloque)

- **Licencia (bloque siguiente):** llave ligada al correo, validación
  contra el servidor, emisión vía webhook de Stripe → Supabase.
- **Instalador de Windows:** se construye en CI (`desktop-release.yml`);
  sin verificar hasta que corra el workflow (sin firmar en v0.1.0).
- **Verificación visual en máquina real:** la barra sin Clases y la
  apertura directa en herramientas con sesión iniciada están verificadas
  por tests unitarios y por la landing en navegador real, pero no con una
  sesión real en la app instalada (la E2E de la web no cubre el modo
  escritorio: `CONTAIA_DESKTOP` no existe ahí).
- **Turnstile (captcha):** el widget está ligado al dominio contaia.site;
  en el origen de escritorio (`127.0.0.1`) el reto puede no renderizar ni
  verificar, así que el inicio de sesión en escritorio está pendiente de
  verificar (el humo local solo comprobó que el modal se abre). El
  seguimiento es añadir el origen de escritorio a los dominios del widget
  en Cloudflare o una decisión de servidor para logins desde escritorio.
- **Confirmación por correo / recuperación de contraseña:** las URLs de
  redirección usan `location.origin` (sería `127.0.0.1` en escritorio, no
  admitido en Supabase); esos flujos necesitan la web.
- **Quitar el código del aula de `dist/`** en el build de escritorio (hoy
  es código muerto dentro del asar; ver «Límite honesto» arriba).
