# Bloque 42: registro y recuperación atascados en «Conectando…»

## El fallo

Dos revisiones independientes con navegador (2026-11-11 16:46 y 16:54–17:01
CST) confirmaron que en producción `/registro` y `/recuperar-contrasena`
se quedan con todos los campos deshabilitados y el botón en
«Conectando…», incluso tras recargar y esperar 20 segundos. El modal de
inicio de sesión en la portada SÍ habilitaba sus campos, y la tarjeta de
pre-registro de la portada también.

## Causa raíz

No era que el cliente de auth no se inicializara: `initializeAuthClient()`
completaba y `authState.ready` quedaba en `true`. El problema era de
repintado:

1. El primer `render()` del arranque dibuja las puertas con
   `connecting = !authState.ready || !window.__contaiaAuth?.client` en
   `true` (cliente aún no creado), así que los campos salen deshabilitados.
2. Cuando el cliente queda listo, `setAuthClient()` emite
   `contaia:auth-updated`, pero el manejador de ese evento en `src/main.js`
   (rama del Bloque 37) hacía `return` sin repintar cuando no había
   usuario, no había cierre explícito y no había `.app-shell` montado —
   justo el caso de las rutas públicas. Nada volvía a pintar la puerta.
3. El modal sí funcionaba porque se abre bajo demanda: se renderiza
   después de que el cliente ya está listo, así que su primer pintado ya
   lo ve habilitado.

Peor: si el inicio del cliente fallaba (config no disponible, clave
inválida, red), el `catch` llamaba `setAuthClient(null, null)` — listo en
`true`, cliente en `null` — y la puerta quedaba bloqueada para siempre
sin ninguna explicación.

## Qué se hizo

### Puertas que se habilitan solas

- `src/main.js`, manejador de `contaia:auth-updated`: en la rama sin
  cáscara, si `authState.ready` es `true` y la ruta es una puerta pública
  (`/registro`, `/recuperar-contrasena`, `/confirmar-correo`), se hace
  `render()` una sola vez, guardado por `authState.publicGateRenderedReady`.
  Una sola vez: las notificaciones posteriores no repintan, así que lo
  tecleado no se borra. La gracia del Bloque 36 ante pérdida transitoria
  de sesión y la protección de la restauración del Bloque 37 no cambian.

### Error visible + reintento

- `src/auth/client.js`: `authState.initError` registra por qué falló el
  inicio (config no legible, acceso no habilitado, clave con formato no
  esperado, fallo de red/importación traducido a texto legible).
- `authInitErrorHTML()` devuelve el mensaje + botón
  `Reintentar conexión` (`data-action="auth-retry-init"`); vacío cuando
  no hay fallo o el cliente ya está listo.
- `renderRegistrationGate()`: muestra el error bajo el formulario y el
  botón pasa a decir «Sin conexión» cuando el inicio ya falló (antes
  decía «Conectando…» para siempre).
- `renderPublicInfoPage()` en `src/main.js`: el formulario de
  `/recuperar-contrasena` muestra el mismo error + reintento.
- `retryAuthInit()` resetea la promesa memorizada, `ready`, `initError` y
  la marca de repintado, y vuelve a llamar a `initializeAuthClient()`;
  el clic `auth-retry-init` lo dispara en `src/main.js`. Cuando el nuevo
  inicio termina, la puerta se repinta sola por el manejador de arriba.
- No se tocó el flujo de login del modal, ni el captcha (sigue
  desactivado), ni las reglas de Supabase.

## Añadido: logo animado en el modal de inicio de sesión

`renderAuthPanel()` en `src/auth/client.js` no llevaba la marca: solo el
texto «ACCESO PRIVADO · CONTAIA». La revisión visual en vivo lo confirmó
(ni el emblema nuevo ni la «C» antigua; el modal nunca llevó marca).
Ahora lleva la misma marca animada que las puertas de auth
(`.auth-panel-brand` con `.auth-brand-mark` + `brandLogoHTML()`), con
regla de espaciado en `src/auth/auth.css`. Nada más del modal cambió.

## Añadido: el logo nuevo se ve en la cabecera y va en bucle

El usuario mandó una captura de su teléfono: el logo nuevo no se veía en
la cabecera (rectángulo oscuro con una forma apenas visible) y pidió que
se viera y que fuera en bucle.

Causa: el escudo azul marino se pierde sobre la cabecera oscura (#0A1F24)
porque el vídeo del Bloque 41 se generó sobre ese mismo fondo petróleo
oscuro.

### Bucle

El `<video>` de `brandLogoHTML()` en `src/brand/logo.js` ya llevaba
`loop` (además de `autoplay`, `muted` y `playsinline`); no hizo falta
cambiarlo. El GIF ya es en bucle por naturaleza. Se verificó con
Playwright que el vídeo sigue animando pasados 5,2 s (el `currentTime`
envuelve el bucle en vez de terminar).

### Visibilidad

Dos cambios, ambos sin tocar los colores del emblema (balanza, flecha
verde y escudo azul marino se quedan):

1. **Animación regenerada sobre marfil.** El vídeo original del Bloque
   41 no se guardó en el repo, así que la animación se reconstruyó cuadro
   a cuadro desde el PNG transparente (PIL + ffmpeg): rotación en Y de
   ±22° (efecto 3D), respiración leve y sombra suave que se mueve en
   sentido contrario, sobre fondo marfil #F5F4EC pleno. El bucle es
   exacto (ángulo 0 en t=0 y t=T, sin fundido). `contaia-logo.mp4` nuevo:
   480×480, 5,21 s, sin audio, **55.574 B** (antes 191.617 B); el GIF
   baja de 3.540.705 B a **2.419.414 B** (fondo plano comprime mejor);
   el póster webp es el cuadro a t=1,0 s del vídeo nuevo.
2. **Disco marfil en la UI.** `.brand-logo` en `src/styles.css` ahora
   tiene `background: #F5F4EC` y `border-radius: 50%`: el emblema queda
   dentro de un disco marfil en la cabecera (38 px), en las puertas de
   auth (44 px) y en el modal. El fondo claro está en la UI, no solo en
   el vídeo, así que el PNG fijo con transparencia (fallback y movimiento
   reducido) también se lee. La topbar no necesitó cambio: su fondo ya
   es claro.

Verificación de visibilidad: composite del emblema a 38 y 44 px sobre
#0A1F24 — sin disco el brillo medio de la zona del escudo es 51/255
(casi invisible); con disco, 185–187/255. Capturas reales de la
cabecera y de la puerta lo confirman a simple vista.

## Verificación

- `tests/block42-auth-gates.test.js` (10 tests nuevos): puerta
  deshabilitada antes de listo, habilitada al estar listo, error + reintento
  si la config no se lee / no está habilitada / la clave no tiene formato,
  reseteo del reintento, logo en el modal, `loop` en el markup, disco
  marfil en CSS, cableado en `main.js`.
- `tests/block41-logo.test.js`: el conteo de usos de `brandLogoHTML()` en
  `client.js` pasa de 3 a 4 (3 puertas + modal).
- `npm test`: **837/837**, 0 fallos. `npm run build:vercel`: OK.
- Playwright contra `dist/` local (servidor `server.js` en el puerto
  8140), **18/18**:
  - Sin config de Supabase: `/registro` y `/recuperar-contrasena`
    muestran el error («El acceso privado no está disponible en este
    momento…»), el botón de reintento y los campos deshabilitados con el
    botón en «Sin conexión».
  - Reintento tras levantar el servidor con config: `/registro` habilita
    los campos, botón «Crear cuenta», `clientReady: true`; lo tecleado
    se conserva tras 3 s de notificaciones.
  - `/recuperar-contrasena` habilita campo y botón «Enviar enlace».
  - El modal lleva el logo animado; el vídeo tiene `loop` y sigue
    animando pasados 5,2 s (`currentTime` 2,01 → 2,79 tras 6 s de espera,
    con el bucle envolviendo).
  - Disco marfil medido en captura real de la cabecera: bordes
    (245,244,235); emblema legible a 38 px y a 44 px en la puerta.
  - Sin desbordamiento horizontal en `/registro` ni
    `/recuperar-contrasena`.

## Archivos (10)

`BLOCK42.md`, `public/brand/contaia-logo.mp4`, `contaia-logo.gif`,
`contaia-logo.webp` (regenerados), `src/auth/auth.css`,
`src/auth/client.js`, `src/main.js`, `src/styles.css`,
`tests/block41-logo.test.js`, `tests/block42-auth-gates.test.js` (nuevo).

## Pendiente

- Despliegue a producción y revisión visual en vivo en el teléfono del
  usuario: `/registro` y `/recuperar-contrasena` habilitados, y el logo
  visible en la cabecera.
- Queda fuera de este bloque: el modal sigue mostrando «El acceso
  privado todavía está conectando con Supabase.» si el inicio falla
  (mismo patrón de mensaje estancado, pero el modal no estaba en el
  alcance); el 404 de `/descripcion/asistente-ia` y
  `/descripcion/papeles` y el resto de la barrida de brechas del
  2026-11-11 siguen pendientes.
