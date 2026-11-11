# Bloque 31: vídeo del libro del Libro diario en la portada y GIF animado en Herramientas

El usuario subió dos archivos del libro abierto neón del Libro diario (el
icono actual era una imagen fija, `public/brand/libro-diario-icon.jpg`) y
pidió: **el vídeo como icono en la página principal (portada)** y **el GIF
en la sección de Herramientas**. Mismas condiciones que el orbe del
Asistente (Bloque 30).

## Sustitución de la primera versión por la nueva (2026-11-11)

El Bloque 31 se entregó primero con el vídeo del libro neón con líneas
(`workspace/user/media_library/video/76/76f6b32e39ac4dfc9b7a708f3bca93580df4a464f6be23b0ef65943276487a74.mp4`,
480×480, 5,21 s, 449.866 B; optimizado: 236.160 B, 121 cuadros, 5,25 s; GIF
469.316 B, 54 cuadros). Después el usuario mandó una segunda versión del
vídeo — el libro con la tabla FECHA / CONCEPTO / DEBE / HABER — y eligió
esta nueva como la definitiva. Los tres archivos generados
(`libro-diario-icon.mp4`, `.webp` y `.gif`) se regeneraron desde el vídeo
nuevo con exactamente el mismo pipeline; los tamaños y cuadros de este
documento ya son los de la versión nueva. La primera versión no queda en el
repo: los archivos se sobrescribieron con los nuevos. No cambió nada de
código (las rutas, el marcado y los tests genéricos son los mismos).

## Dónde quedó cada archivo

| Archivo | Dónde se ve | Tamaño final |
|---|---|---|
| `public/brand/libro-diario-icon.mp4` | Portada, tarjeta **Paso 4 · Libro diario** (landing) | 240.118 B |
| `public/brand/libro-diario-icon.webp` | Póster del vídeo (y fallback visual) | 19.068 B |
| `public/brand/libro-diario-icon.gif` | Panel de Herramientas, tarjeta del Libro diario (dentro de la app) | 446.336 B |
| `public/brand/libro-diario-icon.jpg` | Póster/fallback del GIF en el panel (imagen fija original) | sin cambios |

## Hallazgo: el "GIF" subido era un JPEG de un solo cuadro

El archivo `Libro_diario_ne_n__GIF_480x480__5.2s_5_aee3.gif` **no es un GIF
animado**: verificado con `file` y PIL, es un **JPEG JFIF de un solo cuadro,
480×480, 34.547 B**. Es el mismo caso que el orbe del Bloque 30 y los 5
iconos neón del Bloque 17 (llegaron como `.gif` y eran JPEG fijos). Por eso
no se trató como animación: el **GIF animado real se generó desde el vídeo
del usuario** (ver abajo), y la imagen fija original queda como
póster/fallback del GIF en el panel. Este documento no afirma en ningún
sitio que el archivo subido fuera animado.

## El vídeo de la portada (mismo patrón que el cubo y el orbe)

Origen: `workspace/user/media_library/video/43/4307d3fc1f0497aa41918cb9ba824a27ba6556ce35ad2ef91fac39e3d98539d8.mp4`
(480×480, h264, 24 fps, 5,21 s, **con pista de audio AAC**, 456.224 B;
120 cuadros).

Optimización con ffmpeg: sin audio, CRF 28, 480×480, faststart, 121 cuadros,
5,25 s. El primer y el último cuadro del original **no coinciden**
(diferencia media por canal 49,1/58,3/52,5 sobre 255), así que se aplicó el
**crossfade de bucle de 0,8 s** (`xfade`, igual que el cubo y el orbe): el
final se disuelve hacia el inicio. Tras el fade, la diferencia último→primer
cuadro baja a 3,2/3,8/3,9; a tamaño de icono (64–84 px) se percibe como un
pulso suave, no como un salto.

Póster: cuadro a los 2,6 s del vídeo optimizado, WebP 480×480.

Comportamiento (mismo que el cubo y el orbe): `autoplay muted loop
playsinline`, `preload="none"`, sin `src` inicial — lo pone
`initToolVideoIcons()` al entrar en viewport (IntersectionObserver, 200 px).
Con `prefers-reduced-motion` no se descarga el vídeo y queda el póster; si
el vídeo falla, queda el SVG del libro. Sin controles ni botón de pausa
(decisión del usuario en el Bloque 13 para el cubo; aquí se aplica el mismo
patrón). El vídeo es solo el icono del Libro diario: el cubo de CFDI, el
orbe del Asistente, la mascota Nora y los demás iconos no se tocaron.

## El GIF del panel (generado desde el vídeo)

`ffmpeg -i libro-diario-icon.mp4 -vf "fps=10,scale=128:128,split;palettegen=max_colors=128;paletteuse" -loop 0`:
**128×128, 10 fps, 57 cuadros, en bucle, 446.336 B**. Calidad verificada
cuadro a cuadro: el libro con su tabla FECHA / CONCEPTO / DEBE / HABER se
distingue a 128 px, sin banding visible.

El panel usa `toolPanelIconHTML("ledger")` (generalizado en
`src/landing/tool-icons.js` con `TOOL_GIF_STILL_ICONS` por herramienta, ya
que el Bloque 30 dejaba fija la imagen del Asistente en `toolGifIconHTML`),
que devuelve el GIF con el mismo marcado de imagen diferida que las
imágenes neón: `data-tool-image` + `data-src`, carga por viewport con
`initToolImageIcons()`, nada con movimiento reducido (queda la imagen fija),
y sin `loading="lazy"` (regresión del Bloque 17: la `<img>` nace con
`display:none` y con lazy Chrome nunca la descargaría). La imagen fija
original es el póster/fallback visible dentro del mismo marcado.

**La ficha pública `/descripcion/libro-diario` no hereda el GIF**: verificado
en código y con test — `renderToolFeatureSheet` (en `src/tools/panel.js`) no
renderiza ningún icono, solo texto. La ficha no cambió.

## Cambios de código

- `src/landing/tool-icons.js`: el Libro diario se añadió a
  `TOOL_VIDEO_ICONS` (`ledger`) y a `TOOL_GIF_ICONS`; salió de
  `TOOL_IMAGE_ICONS` (quedan 3 imágenes neón: Conciliación, Pólizas y
  DIOT); `toolGifIconHTML()` ahora usa `TOOL_GIF_STILL_ICONS` por
  herramienta en vez del fijo del Asistente.
- `src/tools/panel.js`: `toolIcon("ledger")` usa `toolPanelIconHTML` (GIF);
  el resto del panel no cambia.
- `server.js`: MIME `.gif` ya existía (Bloque 30); whitelist de `/brand/`
  con `libro-diario-icon.mp4`, `libro-diario-icon.webp` y
  `libro-diario-icon.gif` (la `.jpg` ya estaba).
- No se cambió el catálogo (título, pasos, disponibilidad) ni los textos
  de la landing.

## Verificación

- Tests: **680/680 en verde** (669 + 11 nuevos en
  `tests/block31-ledger-icon.test.js`: vídeo en la landing con el patrón
  del cubo/orbe, vídeo 480×480 sin audio vía ffprobe, GIF89a con más de un
  cuadro y en bucle, GIF en el panel con la imagen fija como póster, ficha
  sin GIF, server.js, movimiento reducido sin descarga y carga por viewport).
  Tras la sustitución por la nueva versión (2026-11-11) los tests siguen
  **680/680 en verde sin cambios**: ninguno afirmaba valores exactos de los
  archivos viejos (cuadros o tamaños); solo se actualizó el comentario de
  `src/landing/tool-icons.js` que citaba 54 cuadros.
- Tests actualizados: `block13-cfdi-video-icon` (el Libro diario ya no es
  imagen), `block17-tool-image-icons` (3 imágenes, no 4; el panel usa el
  GIF para el Libro diario), `block30-assistant-icon` (3 vídeos y 2 GIFs),
  `server-paths` (3 rutas nuevas).
- `npm run build:vercel`: OK; los 4 archivos están en `dist/brand/`.
- Servidor local: las 3 rutas nuevas devuelven 200 (cubierto por
  `tests/server-paths.test.js`).

## Sin verificar en vivo

- El icono del panel (GIF) vive detrás de inicio de sesión: no se ha visto
  en el navegador ni probado su animación en la app real.
- El vídeo de la landing (portada, Paso 4) queda pendiente de revisión
  visual en el navegador tras el despliegue.
