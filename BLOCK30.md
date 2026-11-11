# Bloque 30: vídeo del orbe del Asistente en la portada y GIF animado en Herramientas

El usuario subió dos archivos del orbe neón del Asistente IA CFDI (el icono
actual era una imagen fija, `public/brand/asistente-icon.jpg`, 512×512) y
pidió: **el vídeo como icono en la página principal (portada)** y **el GIF
en la sección de Herramientas**.

## Dónde quedó cada archivo

| Archivo | Dónde se ve | Tamaño final |
|---|---|---|
| `public/brand/asistente-icon.mp4` | Portada, tarjeta **Paso 2 · Asistente IA CFDI** (landing) | 513.617 B |
| `public/brand/asistente-icon.webp` | Póster del vídeo (y fallback visual) | 18.858 B |
| `public/brand/asistente-icon.gif` | Panel de Herramientas, tarjeta del Asistente (dentro de la app) | 550.860 B |
| `public/brand/asistente-icon.jpg` | Póster/fallback del GIF en el panel (imagen fija original) | 45.680 B (sin cambios) |

## Hallazgo: el "GIF" subido era un JPEG de un solo cuadro

El archivo `Nora_ne_n__GIF_480x480__5.2s_1_lya8.gif` **no es un GIF animado**:
verificado con `file` y PIL, es un **JPEG JFIF de un solo cuadro, 480×480,
37 KB**. Es el mismo caso que los 5 iconos neón del Bloque 17 (llegaron como
`.gif` y eran JPEG fijos). Por eso no se trató como animación: el **GIF
animado real se generó desde el vídeo del usuario** (ver abajo), y la imagen
fija original queda como póster/fallback del GIF en el panel. Este documento
no afirma en ningún sitio que el archivo subido fuera animado.

## El vídeo de la portada (mismo patrón que el cubo de CFDI, Bloque 13)

Origen: `workspace/user/media_library/video/9a/9ab17d22e74f2bd990d2162df53f0f03ea0c5ddebc85b7ddee4a523d4ef63b0d.mp4`
(480×480, h264, 24 fps, 5,21 s, **con pista de audio AAC**, 958.451 B).

Optimización con ffmpeg: sin audio, CRF 28, 480×480, faststart, 127 cuadros,
5,29 s. El primer y el último cuadro del original **no coinciden** (diferencia
media por canal 22/40/40 sobre 255), así que se aplicó el **crossfade de
bucle de 0,8 s** (`xfade`, igual que el cubo): el final se disuelve hacia el
inicio. Tras el fade, la diferencia último→primer cuadro baja a 13/25/19; a
tamaño de icono (64–84 px) se percibe como un pulso suave, no como un salto,
igual que el cubo de CFDI.

Póster: cuadro a los 2,6 s del vídeo optimizado, WebP 480×480.

Comportamiento (mismo que el cubo): `autoplay muted loop playsinline`,
`preload="none"`, sin `src` inicial — lo pone `initToolVideoIcons()` al
entrar en viewport (IntersectionObserver, 200 px). Con
`prefers-reduced-motion` no se descarga el vídeo y queda el póster; si el
vídeo falla, queda el SVG del orbe. Sin controles ni botón de pausa (decisión
del usuario en el Bloque 13 para el cubo; aquí se aplica el mismo patrón).
El vídeo es solo el icono del Asistente: el cubo de CFDI, la mascota Nora y
los demás iconos no se tocaron.

## El GIF del panel (generado desde el vídeo)

`ffmpeg -i asistente-icon.mp4 -vf "fps=10,scale=128:128,split;palettegen=max_colors=128;paletteuse" -loop 0`:
**128×128, 10 fps, 53 cuadros, en bucle, 550.860 B**. El primer intento a
256×256 pesaba 1.873.204 B y se descartó por pesado para una casilla de 64 px;
a 128×128 (2× la casilla, apto para retina) la calidad se verificó cuadro a
cuadro y el orbe se ve intacto, sin banding visible.

El panel usa `toolPanelIconHTML("cfdi-ai")` (nuevo en
`src/landing/tool-icons.js`), que devuelve el GIF con el mismo marcado de
imagen diferida que las imágenes neón: `data-tool-image` + `data-src`, carga
por viewport con `initToolImageIcons()`, nada con movimiento reducido (queda
la imagen fija), y sin `loading="lazy"` (regresión del Bloque 17: la `<img>`
nace con `display:none` y con lazy Chrome nunca la descargaría). La imagen
fija original es el póster/fallback visible dentro del mismo marcado.

**La ficha pública `/descripcion/asistente` no hereda el GIF**: verificado en
código y con test — `renderToolFeatureSheet` (en `src/tools/panel.js`) no
renderiza ningún icono, solo texto. La ficha no cambió.

## Cambios de código

- `src/landing/tool-icons.js`: el vídeo se generalizó a `TOOL_VIDEO_ICONS`
  (`cfdi` y `cfdi-ai`; las constantes `CFDI_ICON_*` se conservan); el
  Asistente salió de `TOOL_IMAGE_ICONS` (quedan 4 imágenes neón);
  `TOOL_GIF_ICONS` + `toolGifIconHTML()` + `toolPanelIconHTML()`.
- `src/tools/panel.js`: `toolIcon("cfdi-ai")` usa `toolPanelIconHTML` (GIF);
  el resto del panel no cambia.
- `server.js`: MIME `.gif` (`image/gif`) y whitelist de `/brand/` con
  `asistente-icon.mp4`, `asistente-icon.webp` y `asistente-icon.gif`
  (la `.jpg` ya estaba).
- No se cambió el catálogo (título, pasos, disponibilidad) ni los textos
  de la landing.

## Verificación

- Tests: **669/669 en verde** (658 + 11 nuevos en
  `tests/block30-assistant-icon.test.js`: vídeo en la landing con el patrón
  del cubo, vídeo 480×480 sin audio vía ffprobe, GIF89a con más de un cuadro
  y en bucle, GIF en el panel con la imagen fija como póster, ficha sin GIF,
  server.js, movimiento reducido sin descarga y carga por viewport).
- Tests actualizados: `block13-cfdi-video-icon` (el Asistente ya no es
  imagen), `block17-tool-image-icons` (4 imágenes, no 5; el panel usa el GIF
  para el Asistente), `server-paths` (3 rutas nuevas), `tools-panel`
  (comentario).
- `npm run build:vercel`: OK; los 4 archivos están en `dist/brand/`.
- Servidor local: las 3 rutas nuevas devuelven 200 (cubierto por
  `tests/server-paths.test.js`).

## Sin verificar en vivo

- El icono del panel (GIF) vive detrás de inicio de sesión: no se ha visto
  en el navegador ni probado su animación en la app real.
- El vídeo de la landing (portada, Paso 2) queda pendiente de revisión
  visual en el navegador tras el despliegue.
