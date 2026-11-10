# Bloque 12 — Micro video del título del hero con bordes neón

## Qué se pidió

Convertir el titular del hero, «Dos maneras de avanzar con ContaIA.»,
en un micro video con resaltados de bordes neón, sin perder que sea
texto real.

## Decisión

Como en el Bloque 8 (iconos animados SVG+CSS en lugar de vídeo real),
el efecto es **animación en vivo sobre el titular real, no un archivo
de vídeo**: el titular sigue siendo un `<h1>` con su texto exacto
(SEO, accesibilidad, E2E), y el «micro video» es CSS puro.

## Qué se hizo

- **Marco neón animado** (`src/main.js`, `src/styles.css`): el `<h1>`
  queda dentro de `.hero-title-neon` (`data-testid="hero-title-neon"`).
  Su `::before` dibuja solo el borde con un `conic-gradient` cian
  `#22d3ee` → violeta `#a78bfa` que recorre el marco en bucle (6 s,
  `@property --neon-angle`), recortado con máscara para que el centro
  quede transparente y se vea el fondo oscuro del hero. Un `::after`
  añade un halo violeta suave. Sin soporte de `@property`, el borde
  queda fijo con el mismo gradiente.
- **Barrido luminoso en las palabras clave**: «Dos maneras» y
  «ContaIA» van en `<span class="hero-title-word">` con el gradiente
  recortado al texto (`background-clip: text`) que barre cian →
  violeta en ciclo de 5 s; «ContaIA» lleva `animation-delay: 2.5s`
  para que se iluminen por turnos.
- **Control de pausa** (patrón del Bloque 11): botón discreto bajo
  las acciones del hero, `data-action="hero-title-neon-toggle"`,
  con `aria-pressed` y etiqueta que cambia entre «Pausar animación
  ❚❚» y «Reanudar animación ▶». Alterna la clase `is-paused` en el
  marco, que congela borde y barrido (`animation-play-state: paused`).
- **Movimiento reducido**: con `prefers-reduced-motion: reduce` no
  hay animación; el borde queda fijo y tenue (`opacity: .55`) y las
  palabras, en color plano.

## Archivos

- `src/main.js`: marco del titular, spans de palabras clave, botón
  de pausa y su rama en el despachador de `data-action`.
- `src/styles.css`: variables neón, `@property`, keyframes
  `hero-neon-rotate` / `hero-neon-sweep`, reglas del marco, las
  palabras y la pausa; bloque de movimiento reducido.
- `tests/block12-hero-title-neon.test.js`: 5 tests nuevos.
- `BLOCK12.md`: este documento.

## Verificación

- `npm test`: **455/455** (450 previas + 5 nuevas).
- `npm run build:vercel`: OK.
- Servidor local (puerto 3123, ya detenido): `/`, `/src/styles.css`
  y `/src/main.js` devuelven 200; el marcado del marco y el botón
  se sirven.

## No verificado

- Sin pasada visual en navegador real: el recorrido del borde, el
  barrido por turnos y el botón de pausa conviene revisarlos en vivo
  en el próximo despliegue en producción (los previews de rama se
  cancelan por el Ignored Build Step de Vercel).
- El `<h1>` estático de `public/index.html` (respaldo para
  buscadores y sin JavaScript) no lleva el efecto: la app lo
  sustituye al cargar.
