# Bloque 57 — Navegación entre herramientas sin blanco, sesión que no salta a público y carga inicial sin texto plano

Fecha: 2026-11-16. Rama: `muse/actualizaciones` (sincronizada con `main` en e2fec66, commit `ae1003e`). Producción de referencia: e2fec66.

## Qué se encontró (video de Manuel, Chrome Android, logueado como wodahssndr@gmail.com)

1. **Blanco al cambiar de herramienta (0:02–0:05, en el video hasta ~6,5 s).** Al pasar de Conciliación bancaria a Pólizas sugeridas (#polizas), la pantalla queda en blanco —solo barra superior, navegación inferior y burbuja de Nora— unos 2 s (en el video, más: el esqueleto ni se llega a ver).
2. **Salto solo a la vista pública (0:08–0:09).** Estando logueado y con Pólizas ya renderizada, la app cambia sola a la vista pública (barra "Iniciar sesión", hero "Dos maneras de avanzar con ContaIA") aunque la URL sigue en #polizas.
3. **Flash de texto plano al recargar (0:16–0:17).** Al volver a cargar contaia.site, el texto del hero aparece primero plano/borroso, sin diseño, y luego salta a la versión diseñada.

## Causa raíz

### 1. El blanco tiene dos causas, no una

**1a. `destroyActive()` antes de cargar (el blanco del video).** `renderView()` pinta un esqueleto de carga en el host de la isla; `syncJournalIsland()` (y el resto de `sync*Island`) llama a `createIslandManager.navigate()`, que antes hacía `await destroyActive()` ANTES de `registry.load()` (la importación dinámica del módulo de la isla + sus dependencias, lenta en datos móviles). `destroyActive()` con ninguna isla activa ejecutaba `host.replaceChildren()`, borrando el esqueleto en la misma tarea en que se pintó, antes de que el navegador lo pintara. El host quedaba vacío durante toda la importación. La isla en sí renderiza síncrono una vez cargada; la persistencia del Bloque 53 (`restoreFromServer`) corre en segundo plano y no es la causa del retraso.

**1b. Limpieza cruzada entre gestores (el blanco permanente al cambiar directo).** Al reproducir el flujo en local (Conciliación → Pólizas en un solo cambio de hash) la isla de Pólizas no montaba NUNCA: el gestor saliente, al limpiar su sesión por el cambio de ruta (`clearSession("route-change")`), emite `session:will-clear` por el bus compartido (`document`, destino por defecto de `createEventBus()`), y el gestor entrante —a mitad de navegación, con solo el esqueleto— lo recibía: su `destroyAll()` abortaba la navegación pendiente y borraba el host con la rama `else { host.replaceChildren(); }`. En el video Pólizas sí llegó a renderizar (el usuario pasó por el panel de Herramientas entre medias, así que la limpieza ya había ocurrido), pero el cambio directo dejaba la herramienta en blanco para siempre.

### 2. La gracia del Bloque 36 era pasiva

El temporizador de 1,5 s ante pérdida transitoria de sesión solo miraba el usuario **en memoria** (`currentUser()`). La cadena real: una consulta a `tool_states` al restaurar Pólizas expone un token caducado → el cliente Supabase intenta refrescar → el refresco se rechaza de forma no reintentable con el token de acceso caducado → `_callRefreshToken` borra la sesión del almacén → emite `SIGNED_OUT` → `onAuthStateChange` llama a `updateAuthUser(null)` → el evento llega sin usuario → expira la gracia → se despacha `explicitSignOut` y la app se desmonta. La gracia esperaba un evento de recuperación que, una vez borrada la sesión del almacén, nunca puede llegar; y nunca verificaba la sesión contra el proveedor antes de desmontar. (Un fallo puro de red NO cierra la sesión en auth-js 2.117.3: el refresco se conserva; el salto implica un refresco rechazado, p. ej. token de refresco rotado entre las 45 pestañas de Chrome del usuario o caducado.)

### 3. El texto plano es el respaldo estático, sin clase que lo tape

El respaldo SEO/sin-JS dentro de `#app` en `public/index.html` es HTML plano por diseño (solo existe el hero diseñado después de que main.js —módulo diferido— monte y `render()` sustituya `#app`). El desenfoque posterior es la animación de entrada intencional (`reveal.js`, 0,8 s, con botón "Pausar animación"); el defecto es solo el texto plano visible antes del montaje.

## Qué se cambió

### `src/app/island-manager.js` (defecto 1)

- `navigate()`: primero se carga el módulo (`registry.load`) y después se destruye la isla activa. El esqueleto —o la isla anterior— sigue visible durante la carga y solo se sustituye cuando la isla nueva está lista para montar. El orden de eventos se conserva (before-unmount/destroyed antes de mounted).
- `destroyActive()`: sin isla activa no hace nada (antes borraba el host).
- `destroyAll()`: sin isla activa no hace nada —ni aborta la navegación pendiente ni borra el host—. La navegación pendiente se cancela por su propio ciclo (`navigate`/`dispose`), no por el aviso de limpieza de otra isla.

### `src/auth/client.js` + `src/main.js` (defecto 2)

- `recoverSessionIfAlive(client)`: llama a `client.auth.getSession()` (fuente de verdad: lee el almacén y puede refrescar) y devuelve el usuario si hay sesión viva, o `null` si no la hay, si falla o si el cliente no tiene `getSession`.
- `restoreAuthUser(user)`: restaura el usuario en memoria SIN notificar (notificar borraría los handoffs pendientes entre herramientas).
- La gracia de 1,5 s ahora llama a `verifyAuthLossBeforeSignOut()`: si hay usuario en memoria, nada; si no, verifica con `getSession`; si la sesión sigue viva, la restaura y solo vuelve a renderizar si un repintado durante la gracia ya mostró la vista pública; solo si la verificación confirma que no hay sesión se despacha `explicitSignOut` (con la excepción de ámbito `anonymous` del Bloque 37 intacta).

### `src/boot.js` (nuevo) + `public/index.html` + `scripts/build-site.js` + `ASSET_VERSION` 56 → 57 (defecto 3)

- `src/boot.js`: script clásico y síncrono en `<head>` (antes del primer pintado, compatible con la CSP sin `unsafe-inline` en `script-src`): añade la clase `contaia-js` a `<html>` y la retira a los 10 s si la app nunca monta (respaldo si main.js no carga).
- Regla inline en `<head>` (permitida: `style-src` admite `unsafe-inline`): `html.contaia-js:not(.contaia-app-mounted) #app > header, footer, main > :not(.boot-skeleton) { display: none; }` — oculta solo el texto estático y deja visible el esqueleto; sin JavaScript el texto sigue visible. El `:not(.contaia-app-mounted)` es esencial: sin él, la regla escondería también el `<main id="contenido">` de la app ya montada (misma etiqueta e id que el respaldo) — ese error se cometió en la primera versión de este bloque y lo cazó el test E2E (d).
- `main.js` `render()` añade `contaia-app-mounted` al inicio.
- `build-site.js` versiona también `/src/boot.js` (`?v=<ASSET_VERSION>`); `ASSET_VERSION` sube a 57. La animación de entrada del hero NO se toca (es diseño intencional).

## Archivos cambiados

- `src/app/island-manager.js` — orden carga-antes-de-destruir; `destroyActive`/`destroyAll` sin isla activa no borran.
- `src/auth/client.js` — `recoverSessionIfAlive`, `restoreAuthUser`.
- `src/main.js` — `verifyAuthLossBeforeSignOut`, gracia activa, `contaia-app-mounted`, import de los dos helpers.
- `src/boot.js` — nuevo.
- `public/index.html` — script `boot.js` + regla inline en `<head>`.
- `scripts/build-site.js` — versionado de `boot.js`.
- `ASSET_VERSION` — 56 → 57.
- `tests/block57-island-navigation.test.js` — nuevo (4 tests: esqueleto durante la carga, isla anterior visible, `destroyActive` sin isla, limpieza cruzada entre gestores).
- `tests/block57-auth-recovery.test.js` — nuevo (6 tests: `recoverSessionIfAlive` × 5 casos, `restoreAuthUser` × 2).
- `tests/block57-boot.test.js` — nuevo (4 tests: script en `<head>`, regla con `:not(.contaia-app-mounted)`, temporizador de 10 s, marca en `render()`).
- `tests/e2e/block57-navigation.spec.js` — nuevo (5 tests × 2 proyectos: esqueleto en navegador, recuperación de sesión, pérdida real que cierra, FOUC con main.js bloqueado, flujo Conciliación → Pólizas).
- `tests/block51-asset-version.test.js` — exige `/src/boot.js?v=<ASSET_VERSION>` en dist.
- `tests/block36-mobile-overflow.test.js` — la aserción de la gracia sigue la nueva forma (`verifyAuthLossBeforeSignOut`).
- `tests/block56-assistant-panel.test.js` — el pin de `ASSET_VERSION` pasa de 56 a 57.

## Cómo se verificó

- `npm run build:vercel` en verde (assets v57; `dist/index.html` referencia `/src/boot.js?v=57` y `/src/main.js?v=57`).
- `npm test`: **1013/1013 en verde** (996 de base + 14 nuevos del Bloque 57 + 3 actualizados).
- E2E nuevo `tests/e2e/block57-navigation.spec.js`: **10/10 en verde** (chromium + mobile-chromium): esqueleto visible durante la carga, sesión recuperada tras pérdida transitoria, pérdida real que cierra tras la gracia, texto estático oculto con main.js bloqueado, y Conciliación → Pólizas renderiza y sigue logueado.
- Suite E2E completa: NO re-corrida entera en este cierre. Los 2 tests mobile-chromium que quedaron sin confirmar (visual-phase7 matriz responsive, workpapers-island demo) se re-corrieron con y sin los cambios del Bloque 57: fallan igual en ambos casos (timeouts de carga/navegación —60 s en page.goto y 15 s en el test—, sin aserciones sobre el Bloque 57) — preexistentes/entorno, no una regresión del bloque. Baseline del PR #16: 72 chromium, 71 + 1 flaky mobile.
- Reproducción local con Playwright (viewport 390 px en mobile-chromium): el defecto 1b se reprodujo antes del arreglo (host de Pólizas vacío 5 s, sin esqueleto ni contenido, sin errores) y se confirmó resuelto después (workspace montado a los 0,2 s y estable). El defecto 1a se reprodujo en unit (el esqueleto desaparecía al llamar a `navigate()` con la carga pendiente). El defecto 2 se reprodujo con cliente falso (evento sin usuario + `getSession` con sesión viva → antes desmontaba, ahora no; + `getSession` sin sesión → cierra). El defecto 3 se reprodujo con main.js bloqueado (texto plano visible antes, oculto después, esqueleto visible).

## Límites honestos

- La causa última del `SIGNED_OUT` en el teléfono de Manuel (rotación del refresh token entre pestañas, token caducado, etc.) no se puede probar desde el video; lo que se corrige es el defecto de la app: desmontar sin verificar. Si vuelve a ocurrir, el registro que decide es si `getSession()` devuelve sesión en ese momento.
- La verificación real en el teléfono de Manuel sigue pendiente (como todos los bloques con sesión): navegar Conciliación → Pólizas directo, esperar, y recargar la página.
- No se tocó el flujo de autenticación real: los tests usan el login de pruebas que ya existe en los specs E2E (cliente falso + config desactivada); no se crearon cuentas ni se usaron credenciales reales.
