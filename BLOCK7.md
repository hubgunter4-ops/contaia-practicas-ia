# Bloque 7 — Mascota de Nora rediseñada

Nora deja de ser la robotita morada y pasa a su rediseño aprobado por el
usuario: mismo personaje (saludo, antena, estrella en el pecho, ojos
grandes), con la paleta Confianza fiscal — cuerpo marfil, detalles jade y
petróleo — y un bucle de vídeo de 3 s sin audio (saluda, parpadea, la
antena se mueve).

## Activos

| Archivo | Uso |
|---|---|
| `public/brand/nora-redesign.webp` (110 KB, 1040×2352) | Máster del rediseño, tal como se generó. No lo referencia el código. |
| `public/brand/nora-idle-3s.mp4` (243 KB, 576×860, 3.000 s, sin audio) | Bucle en reposo. Recortado al personaje (el generado medía 576×1312 con marfil vacío). |
| `public/assets/nora/nora-{idle,thinking,explaining,celebrating}.webp` (55 KB c/u, 852×1396) | Imagen fija del rediseño, recortada al personaje. Sustituye a las cuatro imágenes moradas anteriores. |

Los cuatro estados usan la misma imagen fija: solo existe un rediseño y
cambiar de color entre estados (morado ↔ jade) se vería roto. Los estados
se distinguen por el texto ("Nora está pensando…", etc.), la animación del
bucle y las clases CSS que ya existían. Trabajo futuro: generar variantes
del rediseño por estado (p. ej. celebrando con los brazos arriba).

## Dónde aparece

- **Panel/chat de Nora** (`src/main.js`, `renderTutorPanel`): el avatar
  circular usa el componente mascota. El avatar Anam en vivo no se toca:
  es un flujo distinto (vídeo en directo) y sigue intacto.
- **Cabecera de clases** (`src/classroom.js`, `renderClassroom`): la
  figura de Nora usa el componente mascota; el `<video data-anam-video>`
  y el `figcaption` no cambian.
- **Tarjetas de ayuda contextual** (`src/tools/tool-shell.js`,
  `renderNoraContextCard`): sin cambio de código; al sustituir los
  archivos de estado muestran el rediseño automáticamente.

## Componente — `src/mascot/nora-mascot.js`

- `noraMascotHTML({ state })`: `<span data-nora-mascot>` con `<video>`
  (solo en `idle` y `thinking`) + `<img>` póster/fallback.
  El vídeo lleva `autoplay muted loop playsinline preload="none"` y **no**
  lleva `src` inicial: `initNoraMascots()` lo pone cuando la mascota entra
  en el viewport (IntersectionObserver, margen 200 px).
- `thinking` usa el mismo bucle que `idle` + el indicador textual que ya
  mostraba el panel ("Nora está pensando…"); no se inventó texto nuevo.
- `shouldAnimateMascot(state, { reducedMotion })`: decide si el estado
  anima.
- Enganches: `initNoraMascots(app)` en `render()`, `initNoraMascots(panel)`
  en `refreshTutorPanel()` (el panel se re-renderiza en cada cambio de
  estado) y sincronización del vídeo en `refreshClassroomVisual()` (se
  oculta fuera de idle/thinking y con Anam en vivo).

## Accesibilidad

- Imagen con `alt="Nora, tutora de ContaIA"`; el vídeo es decorativo
  (`aria-hidden="true"`, `tabindex="-1"`), sin sonido.
- `prefers-reduced-motion`: el vídeo no se descarga ni se muestra, solo
  la imagen fija (lógica en JS + respaldo en CSS).
- Si el vídeo falla, la clase `has-error` deja visible la imagen fija.

## Rendimiento

- El vídeo (243 KB) no se descarga hasta entrar en viewport y nunca con
  movimiento reducido; la imagen fija lleva `loading="lazy"`.
- `server.js` sirve `/brand/nora-*` (antes solo los logos) y ya servía
  `/assets/nora/*`; el vídeo tiene soporte de rangos (206).
- Estilos en `src/styles.css` con tokens Confianza fiscal
  (`--color-jade-soft`); sin cambios de paleta.

## Verificación

- `npm test`: **412/412** (401 previas + 7 nuevas en
  `tests/nora-mascot.test.js` + 4 casos nuevos en
  `tests/server-paths.test.js`).
- `npm run build:vercel`: OK; `dist/` incluye `brand/nora-*`,
  `assets/nora/*` y `src/mascot/nora-mascot.js`.
- Servidor local (puerto 3103, apagado al terminar): `/brand/nora-idle-3s.mp4`,
  `/brand/nora-redesign.webp`, `/assets/nora/nora-idle.webp` y
  `/src/mascot/nora-mascot.js` devuelven 200; el vídeo admite rangos (206).
- Render de `renderClassroom` comprobado en Node: mascota y vídeo
  presentes, vídeo Anam intacto, imagen morada anterior ausente.
- Sin pasada visual en navegador real: la animación se verifica por tests,
  build y servidor local. Conviene revisar en vivo antes de mergear a
  `main` (los previews de rama se cancelan por el Ignored Build Step de
  Vercel; la revisión visual requeriría desplegar la rama en producción
  vía API, como con los Bloques 4–6).
