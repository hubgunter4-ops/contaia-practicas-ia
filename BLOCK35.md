# Bloque 35 — El demo en vivo de la portada es solo demo sintética + video de uso, sin vía de uso real

Decisión del usuario (2026-11-11): la sección "El analizador, en vivo" de la landing
(portada) debe ser una demostración con datos sintéticos + un video de uso, y **no debe
permitir usar el analizador desde la portada**. El uso real del analizador vive solo
dentro de la app (Herramientas, tras inicio de sesión).

## Qué se quitó y por qué

- El enlace **"Abrir el analizador con tus archivos →"** (`src/main.js`, sección
  `#demo-cfdi`, antes a `/descripcion/cfdi`). Era la vía de uso real desde la portada;
  la decisión del usuario es que la portada solo exhiba, no opere.
- El mensaje de error de la demo ("Puedes abrir el analizador con tus archivos")
  se cambió por una mención en texto plano: "El analizador con tus archivos se usa
  dentro de Herramientas, tras iniciar sesión." Sin enlace.
- El CSS muerto de `.public-demo-cta` se eliminó con el enlace.
- No se tocó el enlace del hero "Probar el analizador →": apunta a la propia sección
  `#demo-cfdi` (la demostración), no a una vía de uso.

## Qué demo quedó

- El botón **"Analizar ejemplo ficticio"** y su resultado siguen intactos: ejecuta el
  analizador real (`parseFiles` + `buildCfdiAnalysis`) sobre un CFDI 4.0 ficticio en el
  navegador, sin registro y sin enviar nada al servidor: 1 factura CFDI 4.0, A-7,
  $1,160.00 MXN, IVA 16% $160.00, sin alertas.
- El texto de la sección ahora se lee como demostración: "Una demostración con un
  CFDI 4.0 ficticio, analizado aquí mismo con el mismo analizador de Herramientas.
  Nada se envía al servidor. El analizador con tus archivos se usa dentro de
  Herramientas, tras iniciar sesión."

## Sección de video (apagada por bandera)

- Nuevo `cfdiDemoVideoHTML()` en `src/landing/cfdi-demo.js`, cableado en la sección
  del demo en `src/main.js` (`${cfdiDemoVideoHTML()}`).
- **Bandera: `CFDI_DEMO_VIDEO_ENABLED = false`** en `src/landing/cfdi-demo.js`. Con
  false no se renderiza nada de la sección de video; con true se renderiza con
  `<video controls preload="none" playsinline poster="/brand/cfdi-demo-video.webp">`
  y `<source src="/brand/cfdi-demo-video.mp4" type="video/mp4">`. Sin autoplay.
- Estilos en `src/styles.css` (`.public-demo-video`, video a 480 px máx. en la
  superficie oscura de la landing).

## Qué falta (el video)

El video **aún no existe**: el usuario lo mandará después, como hizo con el video del
Asistente (Bloque 33). Para completar la sección hacen falta:

1. El archivo del usuario (se espera ~15 s, con narración).
2. Optimizarlo a `public/brand/cfdi-demo-video.mp4` (h264 + AAC con narración, 480×480,
   CRF 28, faststart, sin crossfade de bucle) y su póster
   `public/brand/cfdi-demo-video.webp`, como el video del Asistente.
3. Poner `CFDI_DEMO_VIDEO_ENABLED = true` en `src/landing/cfdi-demo.js`.
4. NO reutilizar el video del Asistente ni ningún otro activo.

Las rutas ya están en la whitelist de `server.js` para cuando el activo llegue.

## No tocado

El analizador dentro de la app, la ficha `/descripcion/cfdi`, el catálogo, el flujo
ni otras secciones de la landing.

## Verificación

- Tests: 740/740 en verde (735 + 5 nuevos en `tests/block35-landing-demo.test.js`).
  Cubren: ningún enlace/botón de uso real dentro de la sección del demo (ni el texto,
  ni href a `#cfdi`, ni a `/registro?destino=cfdi`, ni a `/descripcion/cfdi`); el botón
  y el resultado sintético siguen (A-7, $1,160, IVA16 $160, sin alertas); la sección
  de video no se renderiza con la bandera en false y sí con true (controles, sin
  autoplay, preload none, playsinline, póster); server.js sirve las rutas del video.
- Test actualizado: `tests/block15-scroll-bounce.test.js` (la aserción del enlace
  eliminado pasa a afirmar el cableado del video y la ausencia del texto).
- `npm run build:vercel` OK.

## Sin verificar en vivo

La portada se verifica tras el despliegue (la sección del demo y la ausencia del
enlace son públicas). La sección de video no puede verificarse hasta que llegue el
video del usuario y se active la bandera.
