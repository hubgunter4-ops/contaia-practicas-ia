# Bloque 13 — Icono de CFDI como micro vídeo

El icono de la tarjeta **CFDI 4.0** del flujo de la landing (el recuadro
redondeado con el icono de documento, encima de "PASO 1 · COMPROBANTES")
ya no es el SVG animado: es el micro vídeo del cubo de cristal neón
cian/violeta del que salen archivos de código, subido por el usuario.

## Activos

- `public/brand/cfdi-icon.mp4` — **145.796 B (~142 KB)**, 480×480,
  h264, 5,21 s, 24 fps, sin audio, `faststart`.
- `public/brand/cfdi-icon.webp` — **15.554 B (~15 KB)**, póster fijo
  (frame a los 3,5 s, mismo recorte).

Origen: `workspace/user/media_library/video/b3/b3bb45150660761f6291a9e291cce88f61a65f9a40bb47bebac3cdaf9f8ac26a.mp4`
(1344×768, 5,17 s, 4,3 MB). Optimización con ffmpeg: recorte cuadrado
centrado en el cubo (`crop=768:768:288:0`), escala a 480×480, CRF 28,
sin audio.

## El bucle

El vídeo original no es un bucle limpio: el cubo crece de tenue a
brillante en los dos primeros segundos y hay brillo/movimiento continuo
después (PSNR entre frames a 2 s, 4 s y 5 s: solo 15–18 dB, no hay tramo
estático). Se aplicó un **crossfade de 0,8 s** del final hacia el inicio
(`xfade`), así el salto del bucle es una disolución suave en lugar de
un corte brusco. En el tamaño del icono (40–72 px) el cambio de
luminosidad se percibe como un pulso suave, no como un salto.

## Comportamiento

- **Bucle continuo y sin opciones de parada**: el vídeo es
  `autoplay muted loop playsinline`, sin atributo `controls` y sin
  ningún botón de pausa ni control visible (aclaración del usuario).
- **Carga diferida**: sin `src` inicial; `initToolVideoIcons()` lo carga
  solo cuando el icono entra en el viewport (IntersectionObserver,
  margen 200 px), mismo patrón que la mascota de Nora.
- **Movimiento reducido**: con `prefers-reduced-motion` el vídeo no se
  descarga; queda el póster fijo.
- **Fallback**: si el vídeo falla, el icono muestra el SVG de escaneo
  anterior (con su animación de escaneo y check). Antes de cargar, se ve
  el póster.
- El icono es decorativo (`aria-hidden="true"`).

## Dónde aparece

- **Landing**: `renderPublicToolFlow()` en `src/main.js` usa
  `toolAnimatedIconHTML("cfdi")` dentro del recuadro `.public-flow-icon`
  de la tarjeta CFDI 4.0 (Paso 1).
- **Panel de herramientas**: `toolIcon("cfdi")` en
  `src/tools/panel.js` devuelve el mismo marcado (tarjeta CFDI, resumen
  "ACTIVIDAD Y ALERTAS"). Los demás iconos siguen siendo SVG de línea.
- `server.js` sirve `/brand/cfdi-icon.mp4` y `/brand/cfdi-icon.webp`
  (whitelist de `/brand/`); el build copia `public/` a `dist/`.
- El fondo de la tarjeta CFDI en el panel pasó a negro para que el
  fondo del vídeo no se note.

## Archivos

- Nuevos: `public/brand/cfdi-icon.mp4`, `public/brand/cfdi-icon.webp`,
  `tests/block13-cfdi-video-icon.test.js` (10 tests), `BLOCK13.md`.
- Modificados: `src/landing/tool-icons.js` (vídeo + `initToolVideoIcons`),
  `src/tools/panel.js`, `src/main.js` (init en `render()`),
  `src/styles.css`, `src/tools/tools.css`, `server.js`,
  `tests/server-paths.test.js` (rutas 200), `tests/tools-panel.test.js`
  (el test de iconos por herramienta acepta el vídeo para CFDI).

## Verificación

- `npm test`: **467/467** (455 previas + 10 nuevas + 2 de rutas
  actualizadas; se actualizó un test de `tools-panel` que esperaba SVG
  para CFDI).
- `npm run build:vercel`: OK; `dist/brand/cfdi-icon.mp4` y `.webp`
  presentes.
- Servidor local: `/`, `/brand/cfdi-icon.mp4`, `/brand/cfdi-icon.webp`
  y `/src/landing/tool-icons.js` devuelven 200.

## No verificado

- Sin pasada visual en navegador real: el vídeo en el recuadro de la
  tarjeta CFDI 4.0, el bucle con crossfade y el fallback conviene
  revisarlos en vivo en el próximo despliegue en producción.
