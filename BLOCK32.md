# Bloque 32: vídeos de los 6 iconos restantes en la portada y GIF animados en Herramientas

El usuario mandó los vídeos de los 6 iconos que faltaban y pidió
integrarlos con las mismas condiciones que el orbe del Asistente
(Bloque 30) y el Libro diario (Bloque 31): **el vídeo como icono en la
página principal (portada)** y **el GIF animado en la sección de
Herramientas**. Con este bloque las 9 herramientas del flujo usan
micro vídeo en la landing y GIF animado en el panel; ya no queda
ningún icono con imagen fija ni SVG plano.

## Dónde quedó cada archivo

| Icono | Paso | Vídeo (portada) | Póster webp | GIF (panel) | Respaldo del GIF |
|---|---|---|---|---|---|
| Conciliación | 3 | `conciliacion-icon.mp4` — 238.357 B | 14.704 B | `conciliacion-icon.gif` — 473.169 B, 56 cuadros | `conciliacion-icon.jpg` (fija original) |
| Pólizas | 4 | `polizas-icon.mp4` — 356.924 B | 32.018 B | `polizas-icon.gif` — 542.386 B, 60 cuadros | `polizas-icon.jpg` (fija original) |
| DIOT | 5 | `diot-icon.mp4` — 209.997 B | 24.350 B | `diot-icon.gif` — 509.357 B, 59 cuadros | `diot-icon.jpg` (fija original) |
| Papeles | 6 | `papeles-icon.mp4` — 440.466 B | 35.882 B | `papeles-icon.gif` — 541.727 B, 58 cuadros | `papeles-icon.webp` (póster) |
| Nómina | 7 | `nomina-icon.mp4` — 262.238 B | 12.322 B | `nomina-icon.gif` — 497.851 B, 58 cuadros | `nomina-icon.webp` (póster) |
| Monitor | 7 | `monitor-icon.mp4` — 310.930 B | 15.174 B | `monitor-icon.gif` — 468.475 B, 60 cuadros | `monitor-icon.webp` (póster) |

Todos los vídeos: 480×480, h264, sin audio, CRF 28, faststart,
5,29 s, con crossfade de bucle de 0,8 s. Todos los GIF: 128×128,
10 fps, en bucle (NETSCAPE2.0). Los nombres de archivo siguen la
convención visible del Bloque 17 (`conciliacion-icon`,
`polizas-icon`, `diot-icon`, `papeles-icon`, `nomina-icon`,
`monitor-icon`); en el código las claves son los ids del catálogo
(`reconciliation`, `accounting`, `diot`, `workpapers`, `payroll`,
`monitor`).

## Orígenes (verificados antes de usarlos)

| Icono | Origen | Tamaño original |
|---|---|---|
| Conciliación | `workspace/user/media_library/video/d0/d07e4e1c87317078f227bcd5ac0bb17de468b4d6aba207dfe63c92bb42471efd.mp4` | 480×480, 5,21 s, AAC, 482.094 B |
| Pólizas | `workspace/user/media_library/video/c1/c159ac6ed0e23a6fe91e07d111135231cbe0aeff7c3e2b411fe62fc5d784326a.mp4` | 480×480, 5,21 s, AAC, 671.883 B |
| DIOT | `workspace/user/media_library/video/5b/5bc773a263ddc9beb3e8df49b036a9ef3045d1af9251bb584d79d608ff15c3e2.mp4` | 480×480, 5,21 s, AAC, 423.649 B |
| Papeles | `workspace/user/media_library/video/6c/6c59d2fc06cfc9fc3fb1598c5bbcfba241069f28bc85289256565fc5ba5aebb2.mp4` | 480×480, 5,21 s, AAC, 821.226 B |
| Nómina | `workspace/user/media_library/video/41/410b58b581f5356cb44938ad860cf870145e220456fbaa8bdf25277f510882d1.mp4` | 480×480, 5,21 s, AAC, 500.370 B |
| Monitor | `workspace/user/media_library/video/a6/a6678a0757467f31d3981e7670966158ac2259fdb2e2e26590930a29d381925c.mp4` | 480×480, 5,21 s, AAC, 605.952 B |

En los 6 el primer y el último cuadro del original **no coinciden**
(diferencia media por canal entre 27 y 107 sobre 255), así que se
aplicó el **crossfade de bucle de 0,8 s** (`xfade`, igual que el
cubo, el orbe y el libro). Tras el fade, la diferencia
último→primer cuadro del optimizado queda en: Conciliación
6,2/7,2/9,3; Pólizas 10,2/11,0/11,9; DIOT 3,3/6,3/10,4; Papeles
14,1/15,7/15,3; Nómina 18,7/37,3/34,6; Monitor 11,0/16,3/32,4. En
Nómina y Monitor la diferencia es mayor porque el brillo gira
alrededor del anillo; a tamaño de icono (64–84 px) se percibe como
un pulso suave, no como un salto (se revisaron los cuadros inicial
y a 0,8 s de Nómina: la silueta y el anillo son los mismos, solo
gira el brillo). Mismo patrón que el cubo, el orbe y el libro:
`autoplay muted loop playsinline`, `preload="none"`, carga por
viewport, nada con `prefers-reduced-motion`, fallback al SVG
original si el vídeo falla, sin controles ni pausa.

## Nota: el texto recortado de la DIOT

El vídeo de la DIOT empieza con un zoom sobre el documento % y el
texto "DIOT / Declaración Informativa de IVA" **sí se ve completo
al final del vídeo** (a partir de ~3,9 s; a 5,1 s se lee entero). El
recorte que se ve en el cuadro a 2,6 s es solo un instante del zoom
de apertura, no del vídeo original: no se recortó nada ni se
inventó texto. Por eso el póster de la DIOT se tomó a **4,6 s** (no
a 2,6 s como los demás), y del **vídeo original**, no del
optimizado: a 4,6 s el optimizado ya está dentro del crossfade de
bucle y el cuadro sale con el inicio fundido encima (se detectó al
revisar el póster: se veía el documento fantasma sobre la escena).
El póster regenerado desde el original se ve limpio, con el texto
completo. Cubierto con test (compara el póster con los cuadros del
vídeo a 4,6 s y a 2,6 s).

## Cambios de código

- `src/landing/tool-icons.js`: los 6 se añadieron a
  `TOOL_VIDEO_ICONS` (las 9 herramientas usan vídeo en la landing)
  y a `TOOL_GIF_ICONS` + `TOOL_GIF_STILL_ICONS` (8 GIF en el
  panel; solo el CFDI usa el vídeo también en el panel).
  `TOOL_IMAGE_ICONS` queda **vacía**: ya no hay ninguna herramienta
  con imagen fija en la landing. Conciliación, Pólizas y DIOT
  conservan su imagen fija del Bloque 17 como póster/fallback del
  GIF; Papeles, Nómina y Monitor no tenían imagen fija, así que su
  póster/fallback es el cuadro webp de su propio vídeo. El SVG de
  fallback de Nómina conserva la variante en preparación
  (`tool-anim-icon--preparation`, ahora también en el fallback del
  vídeo): su disponibilidad sigue en preparación porque el módulo
  no existe; solo cambió su icono. `TOOL_ANIMATED_ICON_PREPARATION_IDS`
  sigue siendo `["payroll"]` — Monitor ya no estaba en esa lista
  desde el Bloque 29.
- `src/tools/panel.js`: `toolIcon()` ahora deriva los 8 GIF desde
  `TOOL_GIF_ICON_IDS` (antes solo Asistente y Libro diario iban por
  `toolPanelIconHTML`); el CFDI sigue con vídeo y "folder" sigue
  con su SVG de línea.
- `server.js`: whitelist de `/brand/` con los 18 archivos nuevos
  (6 mp4 + 6 webp + 6 gif); el MIME `.gif` ya existía (Bloque 30).
- No se cambió el catálogo (título, pasos, disponibilidades) ni
  los textos de la landing. **Las fichas públicas
  `/descripcion/*` no heredan los GIF**: verificado en código y con
  test — `renderToolFeatureSheet` no renderiza ningún icono, solo
  texto (igual que en los Bloques 30 y 31).

## Verificación

- Tests: **707/707 en verde** (680 + 27 nuevos: 9 en
  `tests/block32-remaining-icons.test.js` — vídeo en la landing con
  el patrón del cubo/orbe/libro, vídeos 480×480 sin audio vía
  ffprobe, GIF89a con más de 1 cuadro y en bucle, GIF en el panel
  con la imagen fija o el póster como respaldo, fichas sin GIF,
  server.js, póster de la DIOT a 4,6 s, movimiento reducido sin
  descarga y carga por viewport — y 18 casos nuevos en
  `tests/server-paths.test.js`).
- Tests actualizados: `block13-cfdi-video-icon` (las 9 usan vídeo;
  el panel usa GIF en las 8), `block17-tool-image-icons` (la lista
  de imágenes fijas queda vacía; el panel usa GIF en las 8),
  `block30-assistant-icon` y `block31-ledger-icon` (9 vídeos, 8 GIF).
- `npm run build:vercel`: OK; los 18 archivos están en `dist/brand/`.
- Servidor local: las 18 rutas nuevas devuelven 200 (cubierto por
  `tests/server-paths.test.js`).
- Calidad verificada cuadro a cuadro: los GIF de Papeles y Monitor
  se ven intactos a 128 px, sin banding visible.

## Sin verificar en vivo

- Los GIF del panel viven detrás de inicio de sesión: no se han
  visto en el navegador ni probado su animación en la app real.
- Los vídeos de la landing (portada, Pasos 3, 4, 5, 6 y 7) quedan
  pendientes de revisión visual en el navegador tras el despliegue.
