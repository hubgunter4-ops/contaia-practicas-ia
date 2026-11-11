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

## El video (segunda parte, 2026-11-11)

El video **ya existe y está integrado**: el usuario pidió generarlo a
partir de datos sintéticos pero usando realmente las funciones del CFDI
4.0, creando un espacio y grabando su uso desde ahí (en lugar de
mandar él el video).

- **Espacio**: página `ContaIA · El analizador CFDI 4.0, en vivo` (slug
  `contaia-el-analizador-cfdi-4-0-en-vivo`), publicada como artefacto
  web. Ejecuta el analizador real del repo: bundle esbuild
  (`parseFiles` + `buildCfdiAnalysis` + el XML ficticio de
  `src/landing/cfdi-demo.js`), sin reescribir el parser. Pasos con
  rótulos en pantalla: 1) Cargar el ejemplo ficticio, 2) Analizar con
  las funciones reales, 3) Resultado (A-7, $1,160, IVA16 $160, sin
  alertas). El espacio es también un entregable: se puede abrir y usar
  la demo desde ahí.
- **Grabación (screenrecord, no video generado)**: Playwright
  (`recordVideo`, viewport 480×480) contra la página del espacio
  servida en local (localhost; el Chromium del sandbox no llega a
  contaia.site por el proxy). Clic real en "Analizar ejemplo", espera
  al resultado real y plano fijo del resultado. Duración 15,4 s.
- **Narración en español** (voz Aria, TTS del entorno, velocidad 115):
  "El analizador CFDI 4.0 de ContaIA. Analizamos un ejemplo ficticio
  en tu navegador, sin enviar nada al servidor. Una factura, serie A,
  folio 7: mil ciento sesenta pesos, IVA dieciséis por ciento, ciento
  sesenta pesos. Sin alertas." (15,14 s).
- **Activos**: `public/brand/cfdi-demo-video.mp4` (275.120 B, 480×480,
  h264, AAC, 15,4 s, faststart, CRF 28) y póster
  `public/brand/cfdi-demo-video.webp` (19.290 B, cuadro del resultado,
  t=10 s). Verificados con ffprobe (480×480, h264 + AAC) y con
  volumedetect (narración presente: media −21,3 dB, máx. −4,2 dB).
- **Bandera: `CFDI_DEMO_VIDEO_ENABLED = true`** en
  `src/landing/cfdi-demo.js`: la sección "Mira cómo se usa el
  analizador" ya se renderiza en la portada (video con controles, sin
  autoplay, preload none, playsinline, póster).
- Honestidad: la pausa de ~1,8 s en "Analizando…" es ritmo de
  legibilidad para el video; el cálculo es real y tarda milisegundos.
- **Nota sobre dónde se grabó**: el video se grabó contra la copia
  local del espacio (misma página y mismo bundle real) mientras el
  artefacto aún se construía, porque el Chromium del sandbox no puede
  navegar a URLs públicas (proxy). El espacio publicado se verificó
  después de extremo a extremo con el mismo resultado real (A-7,
  $1,160, IVA16 $160, sin alertas). La única diferencia entre el
  bundle local y el del espacio es una línea del polyfill heredado de
  `setImmediate` dentro de JSZip (`new Function` sustituido por una
  función ordinaria, porque el runtime del artefacto rechaza código
  construido desde texto); esa rama nunca se ejecuta con el analizador
  y el resultado verificado es idéntico.
- El espacio local de grabación vivió en /tmp (efímero); el artefacto
  publicado es la versión durable del espacio.

## Sin verificar en vivo

La portada con el video se verifica tras el despliegue (el despliegue
lo hace el agente principal después).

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
