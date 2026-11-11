# Bloque 33 — Vídeo explicativo del Asistente, solo la primera vez

## Qué se hizo

El vídeo explicativo del Asistente IA CFDI (presentadora con el orbe de Nora:
fundamento CFF Arts. 29 y 29-A, pasos —subir XML o ZIP, revisar el lote y
sus alertas, consultar el resumen—; qué verifica —totales, versión 4.0, IVA,
relaciones de pago del lote—; qué NO hace —no valida ante el SAT, no emite
dictámenes) ahora aparece dentro de la app, en el panel del Asistente
(sección `advisor`, `renderOpenAssistant()` en `src/main.js`), **solo la
primera vez que se entra a ese panel en ese navegador**. Su contenido coincide
con la herramienta real (verificado contra `src/tools/catalog.js`, id
`cfdi-ai`, `legalBasis` "CFF Arts. 29 y 29-A"); no se corrigió nada de lo que
dice.

## Activos

| Archivo | Tamaño | Formato |
|---|---|---|
| `public/brand/asistente-video.mp4` | 1.106.509 B | 480×480, h264, CRF 28, faststart, 15,08 s, **con audio AAC** (la narración; los iconos de los Bloques 30-32 iban sin audio, este no) |
| `public/brand/asistente-video.webp` | 14.942 B | Póster del cuadro inicial (el orbe) |

Sin crossfade de bucle: no es un icono en bucle, es un vídeo narrativo de
15 s. Ambos archivos están en la whitelist de `server.js` y en `dist/brand/`
tras `npm run build:vercel`.

## Flujo (lo acordado con el usuario)

1. **Primera vez**: al montar el panel del Asistente, si la marca no existe
   en localStorage, se muestra la tarjeta del vídeo encima del log del chat.
2. **Cierre**: la × o el botón "Entendido" marcan el vídeo como visto y lo
   ocultan. Se marca al cerrar, no al empezar a verlo: si alguien lo cierra
   sin verlo, no se le vuelve a insistir.
3. **Recarga o nuevo inicio de sesión**: la marca persiste en localStorage,
   así que el vídeo no vuelve a aparecer. Por eso la marca es localStorage y
   no sessionStorage (sessionStorage se borra al cerrar sesión o pestaña).
4. **Reapertura**: un enlace discreto "Ver cómo funciona" en la cabecera del
   panel vuelve a abrir el vídeo bajo demanda, sin borrar la marca. Al
   cerrarlo desde esa reapertura tampoco se borra nada (la marca ya existía;
   si se abrió sin marca, cerrarlo la crea). La reapertura es transitoria: al
   salir de la sección se resetea, y la siguiente entrada depende solo de la
   marca.
5. **Sin reproducción automática**: el vídeo lleva narración, así que se
   muestra con `controls`, `preload="none"`, `playsinline` y `poster`; el
   usuario pulsa reproducir. No hay `autoplay` en ningún caso (tampoco bajo
   `prefers-reduced-motion`).

## Implementación

- **Nuevo módulo puro** `src/assistant/intro-video.js` (testeable en Node sin
  DOM): `shouldShowIntroVideo(storage)`, `markIntroVideoSeen(storage)`,
  `resolveIntroVideoVisible({ storage, reopened })`,
  `introVideoCardHTML()`, `introVideoReopenButtonHTML()`.
- **Clave de localStorage**: `contaia.asistente-video-visto` (valor `"1"`).
- **Fallback en memoria**: todo acceso al storage va en try/catch. Si el
  storage no está disponible o lanza (modo privado), una marca en memoria lo
  muestra como mucho una vez por carga de página, nunca en bucle. La memoria
  solo se consulta cuando el storage falla; con un storage sano la marca es
  solo la de localStorage. `resetIntroVideoSeenMemory()` existe solo para
  tests.
- **Cableado en `src/main.js`**: import del módulo; campo transitorio
  `state.openAssistant.introVideoReopened`; la tarjeta se inserta en
  `renderOpenAssistant()` tras la cabecera del chat; acciones
  `assistant-intro-close` y `assistant-intro-reopen` en el despachador de
  clics; reset de `introVideoReopened` al salir de la sección.
- **Estilos** en `src/styles.css` (`.assistant-intro-video`, cabecera, vídeo
  a 100% con `max-width: 480px` y `aspect-ratio: 1 / 1`, nota y botón).
- **No tocado**: la lógica del chat, el planner, el gateway, los handoffs, la
  burbuja flotante de Nora (Bloque 25), el icono del Paso 2 (el orbe en bucle
  se queda) ni la ficha pública `/descripcion/asistente`.

## Límites honestos

- La marca es **por navegador**: en otro dispositivo o navegador el vídeo
  aparece una vez. Borrar los datos del sitio o usar modo incógnito pierde
  la marca (en incógnito el fallback en memoria lo muestra como mucho una
  vez por carga).
- Si se quisiera una sola vez **por cuenta** en cualquier dispositivo, habría
  que guardar la marca en Supabase ligada al usuario. **No implementado en
  este bloque**; solo vale la pena si el usuario lo pide.
- Si algo dispara un re-render completo de la vista mientras se está viendo
  el vídeo (p. ej. llega una respuesta), el elemento `<video>` se recrea y
  la reproducción se reinicia. Es el mismo comportamiento de re-render del
  resto del panel; no se consideró un problema para un vídeo de 15 s con
  controles.

## Verificación

- Tests: **717/717 en verde** (707 + 10 nuevos: 8 en
  `tests/block33-assistant-intro-video.test.js` y 2 rutas nuevas en
  `tests/server-paths.test.js`). Cubre: marca ausente muestra el vídeo; tras
  marcar visto no se muestra; recarga simulada con la misma marca no lo
  muestra; el cierre marca visto; la reapertura no borra la marca; markup
  con `controls`, sin `autoplay`, `preload="none"`, `playsinline` y `poster`;
  storage roto no rompe el montaje; cableado en `main.js`; activos con
  formato acordado y presentes en `dist/brand/`.
- `npm run build:vercel` OK; las dos rutas nuevas devuelven 200 en servidor
  local (cubierto por `tests/server-paths.test.js`).

## Sin verificar en vivo

El panel del Asistente vive detrás de inicio de sesión: no se ha visto el
vídeo en el navegador ni probado el flujo primera vez / cierre / reapertura
en la app real. Queda para la revisión visual tras el despliegue.
