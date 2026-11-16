# Bloque 41: logo nuevo de ContaIA — balanza y escudo animados

## Qué se pidió

El usuario subió un logo nuevo (JPEG 1280×720, fondo blanco: balanza de la
justicia + flecha verde ascendente + escudo azul marino, con el texto
«CONTAIA HERRAMIENTAS FISCALES» debajo) y pidió cambiar el icono actual
«C» por este, con animación, GIF de 5.2 s y 480×480 px, efecto 3D, y
subirlo.

## Qué se hizo

### 1. Emblema estático (sin texto)

- Recorte del emblema solo (balanza + flecha + escudo): en el JPG original
  ocupa x 450–830, y 87–436; el texto «CONTAIA» (y 454–535) y
  «HERRAMIENTAS FISCALES» (y 556–581) quedan fuera, con un hueco limpio de
  18 px entre emblema y texto. El texto ya vive en la UI junto al logo
  («ContaIA» en la cabecera y en las puertas de auth), así que no se duplica.
- Fondo blanco a transparente con PIL (rampa de alfa + *unmultiply* para
  quitar el halo blanco de los bordes). Verificado con composites sobre
  fondo oscuro (#0A1F24) y claro (marfil): sin halo blanco.
- `public/brand/contaia-logo.png` nuevo: 512×512, RGBA, esquinas
  transparentes, centro opaco. Regenerados `contaia-logo-64.png` (favicon)
  y `contaia-logo-192.png` (apple-touch-icon) desde el emblema nuevo.

### 2. Animación 3D (vídeo + GIF)

- Vídeo generado a partir del emblema sobre fondo petróleo oscuro
  (#0A1F24, el fondo de la cabecera y de las puertas de auth): rotación
  3D suave con profundidad y brillo, sin texto, sin personas, sin marca de
  agua. El original generado dura 10 s (960×960) y empieza con un fundido
  desde negro (~0,3 s).
- `public/brand/contaia-logo.mp4`: 480×480, h264, **5,21 s, sin audio,
  191.617 B**, faststart, CRF 28. Ventana 0,5–5,7 s (fuera del fundido
  inicial) + crossfade de bucle de 0,8 s (patrón de los Bloques 30–32).
  Primer y último cuadro brillantes y casi frontales (diferencia media
  16,2/255 tras el fundido, mismo orden que los demás iconos).
- `public/brand/contaia-logo.gif`: **480×480, 42 cuadros, ≈5,5 s en bucle**
  (8 fps, paleta de 128 colores), **3.540.705 B**. Es el GIF pedido.
- `public/brand/contaia-logo.webp`: póster 480×480 (10.290 B), cuadro a
  t=1,0 s del mp4.

#### Decisión documentada: la UI usa el mp4, no el GIF

El GIF de 480×480 pesa 3,5 MB (incluso optimizado a 8 fps y 128 colores:
el fondo con degradado y brillo cambia en cada cuadro y el GIF no lo
comprime bien; a 10 fps y 256 colores eran 5,6 MB). El mp4 con el mismo
contenido pesa 192 KB, 18× menos, para un logo que se muestra a 38–44 px
en cada carga de página. Por eso la cabecera y las puertas de auth usan el
mp4 (mismo patrón que el cubo de CFDI del Bloque 13), con póster webp y
PNG fijo como fallback. El GIF queda como entregable en el repo y servido
en `/brand/contaia-logo.gif`.

### 3. Cableado

- Nuevo módulo puro `src/brand/logo.js` (`brandLogoHTML()`,
  `initBrandLogos()`), mismo patrón que `initToolVideoIcons`: el `<video>`
  no lleva `src` inicial; lo pone el init al entrar en viewport
  (rootMargin 200 px); antes se ve el póster; si el vídeo falla, la imagen
  fija; con `prefers-reduced-motion`, solo la imagen fija y el vídeo no se
  descarga. Idempotente.
- La marca animada sustituye al PNG en la cabecera pública (3 variantes en
  `src/main.js`) y en las puertas de auth (login, registro y confirmación
  de correo en `src/auth/client.js`). El PNG nuevo queda como
  estático/fallback y sigue siendo el favicon (64) y el apple-touch-icon
  (192). La topbar sigue usando `contaia-logo-64.png` (ahora con el
  emblema nuevo).
- `server.js`: whitelist de `/brand/` ampliada con `contaia-logo.mp4`,
  `contaia-logo.webp` y `contaia-logo.gif`.
- CSS (`src/styles.css` y `src/auth/auth.css`): estados del logo
  (`.is-ready`, `.is-still`, `.has-error`), caja de 38 px en cabecera
  (32 px en móvil) y 100 % dentro de la marca de auth. La animación CSS de
  respiración (`contaia-logo-breathe`) no se tocó: solo afecta a las
  `<img>` de fallback y queda anulada con movimiento reducido.
- Incidencia encontrada y corregida en verificación: la primera versión del
  CSS tenía un conflicto de especificidad (`.brand-logo video, .brand-logo
  img` ganaba a `.brand-logo-video { display: none; }`) y la imagen fija
  quedaba visible bajo el vídeo. Se corrigió prefijando las reglas de
  estado con `.brand-logo ` y se re-verificó: con el vídeo listo solo se ve
  el vídeo; con movimiento reducido solo la imagen fija.

### 4. Héroe

- `public/brand/contaia-logo-home.jpg` (622×549) **ya mostraba el emblema
  nuevo** (balanza + escudo + «CONTAIA HERRAMIENTAS FISCALES»), no la «C»
  antigua: no hizo falta regenerarlo. Sigue siendo `og:image` y
  `twitter:image`.

## Verificación

- `tests/block41-logo.test.js` (9 tests nuevos): markup del logo, PNG
  512×512 RGBA con esquinas transparentes y variantes 64/192, mp4 480×480
  5,2 s sin audio < 300 KB, GIF 480×480 con 42 cuadros ≈5,5 s < 4 MB,
  whitelist en `server.js`, cableado en `main.js`/`client.js` (3 usos cada
  uno, sin `src="/brand/contaia-logo.png"` restante), y mini-DOM de
  `initBrandLogos` (movimiento reducido, carga en viewport, error →
  imagen fija). `tests/server-paths.test.js`: 4 casos nuevos (mp4, webp,
  gif, png del logo, 200).
- `npm test`: **827/827** (814 + 13 nuevos), 0 fallos.
  `npm run build:vercel`: OK; `dist/brand/` contiene los 7 archivos del
  logo.
- Playwright contra `dist/` local (servidor `server.js`): **5/5** — la
  cabecera muestra solo el vídeo cuando está listo (reproduciendo, t>0,
  480 px de ancho, caja de 38 px, póster e imagen fija ocultos); la puerta
  de registro usa el mismo logo animado; con movimiento reducido solo se ve
  la imagen fija y el vídeo no se descarga.

## Archivos (13, +~1.100/−~15 más binarios)

`BLOCK41.md`, `public/brand/contaia-logo.png`, `contaia-logo-64.png`,
`contaia-logo-192.png` (modificados), `contaia-logo.mp4`,
`contaia-logo.gif`, `contaia-logo.webp` (nuevos), `server.js`,
`src/brand/logo.js` (nuevo), `src/auth/auth.css`,
`src/auth/client.js`, `src/main.js`, `src/styles.css`,
`tests/block41-logo.test.js` (nuevo), `tests/server-paths.test.js`.

No se commitea el vídeo original generado (10 s, 3,4 MB) ni los
`.thumbnails`/JSON auxiliares del pipeline de medios: se borraron antes
del commit.

## Pendiente

- Despliegue a producción y revisión visual en vivo (cabecera y puertas de
  auth con el logo animado; favicon nuevo).
- El usuario debe confirmar en su teléfono que el emblema se ve bien a
  38 px en la cabecera y a 44 px en las puertas de auth.
