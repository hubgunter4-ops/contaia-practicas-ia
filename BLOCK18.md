# Bloque 18 — Video de fondo en la landing oscura

## Qué se hizo

La landing pública oscura (`/`, clase `.public-landing--dark`) ahora tiene
como fondo el vídeo de aurora teal/cian con partículas que subió el
usuario, en bucle y sin sonido, detrás de todo el contenido.

## El vídeo

- Fuente: vídeo del usuario (1920×1080, 5.2 s, h264 + AAC, 1.053.724 B).
- Optimizado a **`public/brand/landing-bg.mp4` — 234.680 B, 1280×720,
  5.2 s, h264, CRF 28, sin audio, faststart** (claramente por debajo
  de 1 MB).
- **Crossfade de bucle de 0.8 s (sí, aplicado)**: el vídeo original se
  oscurece al final — luminancia media 27.4 en el primer cuadro frente
  a 17.1 en el último — así que el salto del bucle se notaría. Con el
  crossfade (mismo patrón que el icono de CFDI del Bloque 13) el último
  cuadro queda en 25.7, casi igual que el primero. El primer intento
  de crossfade dio un vídeo de 9.6 s (xfade suma la duración del
  segundo tramo); se corrigió recortando el segundo tramo a 0.8 s para
  que la duración final sea 5.2 s.
- Póster: **`public/brand/landing-bg.webp` — 7.796 B** (cuadro a 2.6 s,
  verificado visualmente: se ve la aurora teal, no es un cuadro negro).

## Alcance exacto del fondo

- El vídeo es `position: fixed`, `inset: 0`, `object-fit: cover`,
  `z-index: 0`, detrás del contenido de **toda la landing** (hero,
  registro, flujo 1..7, demo CFDI, confianza, FAQ, recordatorio y pie).
- El contenido (header, main, pie) lleva `position: relative;
  z-index: 1` para quedar por encima. El banner de cookies y el panel
  de autenticación no se tocan (tienen su propio apilado).
- **Matiz**: las secciones de la landing son transparentes (flujo,
  hero, FAQ), así que el vídeo se ve en toda la página; las tarjetas
  con fondo sólido propio (registro, demo CFDI, fichas técnicas,
  confianza) lo tapan localmente, como es propio de una tarjeta. Los
  gradientes radiales de la raíz `.public-landing--dark` quedan
  cubiertos por el vídeo mientras se reproduce (el vídeo es hijo de
  la raíz y pinta por encima de su fondo); el `#0A1F24` de esa misma
  regla queda como respaldo detrás y es lo que se ve si el vídeo
  falla o no se carga.
- **No se tocó nada dentro de la app** (solo la landing pública) ni
  el hero neón, la demo CFDI, los iconos ni el resto de la landing.
- No se cambió ningún color de texto. El vídeo es oscuro (luminancia
  media ~27), y además aparece un velo sutil `rgba(10, 31, 36, .28)`
  solo cuando el vídeo ya puede reproducirse, para que el texto se
  siga leyendo igual de bien.

## Movimiento reducido y fallos

- Con `prefers-reduced-motion`, `initLandingBackground()` no pone ni
  el `src` ni el `poster`: **no se descarga nada** y la landing queda
  exactamente como antes (fondo oscuro sólido). La regla CSS también
  oculta el vídeo y el velo en ese caso.
- Sin JavaScript el vídeo no tiene `src`, así que se ve el fondo
  oscuro actual.
- Si el vídeo falla al cargar, queda marcado `has-error` y se ve el
  fondo oscuro (sin pantallas rotas).

## Archivos

- Nuevos: `public/brand/landing-bg.mp4`, `public/brand/landing-bg.webp`,
  `src/landing/landing-bg.js` (`landingBackgroundHTML()`,
  `initLandingBackground()`), `tests/block18-landing-bg.test.js`
  (7 tests), `BLOCK18.md`.
- Modificados: `src/main.js` (import, marcado como primer hijo de la
  raíz de la landing, `initLandingBackground(app)` en `render()`),
  `src/styles.css` (reglas del vídeo, velo y apilado), `server.js`
  (whitelist de `/brand/` para el `.mp4` y el `.webp`),
  `tests/server-paths.test.js` (2 rutas nuevas).

## Verificación

- `npm test`: **512/512** (503 previas + 7 nuevas + 2 rutas nuevas).
- `npm run build:vercel`: OK; `dist/brand/` contiene ambos archivos.
- Servidor local (ya detenido): `/`, `/brand/landing-bg.mp4`,
  `/brand/landing-bg.webp`, `/src/landing/landing-bg.js` y
  `/src/styles.css` devuelven 200; el `main.js` servido contiene las
  3 referencias al nuevo módulo. La `/` es el shell estático de la
  SPA: el marcado del vídeo lo genera `renderPublicLanding()` en JS,
  como el resto de la landing.
- **Sin pasada visual en navegador real**: el vídeo fijo, el velo y
  la legibilidad del texto conviene revisarlos en vivo en el próximo
  despliegue en producción (los previews de rama se cancelan por el
  Ignored Build Step de Vercel; requeriría desplegar la rama en
  producción vía API, como con los Bloques 4–17).
