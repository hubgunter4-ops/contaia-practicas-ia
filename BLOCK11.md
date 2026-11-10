# Bloque 11 — Nora como micro vídeo demostrativo

## Qué cambia

El avatar de Nora deja de ser solo una imagen/un bucle silencioso: ahora es
un **micro vídeo demostrativo** — el mismo bucle de 3 s sin audio
(`/brand/nora-idle-3s.mp4`, sin generar vídeo nuevo) acompañado de una
**descripción rotativa en texto real** (HTML, no quemada en el vídeo) de lo
que se puede hacer con Nora.

## Capacidades (reales, no inventadas)

Definidas en `NORA_CAPABILITIES` (`src/mascot/nora-mascot.js`):

| # | Capacidad | Enlace landing | Enlace app |
|---|-----------|----------------|------------|
| 1 | Pregunta por RESICO, IVA o CFDI | `#nora` | `#nora` (Asesoría) |
| 2 | Analiza un CFDI en tu navegador | `#demo-cfdi` | `#cfdi` |
| 3 | Calcula IVA e ISR | `#nora` | `#nora` (Asesoría) |
| 4 | Practica con el curso | `#aprende` | `#clases` |

El tutor local cubre RESICO, IVA y CFDI con calculadoras
(`src/tutor/local-tutor.js`); el analizador CFDI trabaja en el navegador;
el curso son 10 módulos / 40 horas. Los tests comprueban que cada destino
existe de verdad (anclas de la landing y hashes de `VIEW_HASHES`).

## Dónde aparece

- **Hero de la landing** (variante `hero`): tarjeta marfil más grande
  (360 px, vídeo a 320 px) con la descripción debajo: título + texto +
  enlace, puntos de navegación y botón de pausa.
- **Panel del tutor** (variante `compact`): una línea rotativa
  (título + enlace; el texto largo se oculta por CSS) al inicio del cuerpo
  del panel. Se reinicializa en `refreshTutorPanel()`.
- **Clases** (variante `compact`): una línea bajo la escena, ocupando todo
  el ancho del grid (`grid-column: 1 / -1`). Va **fuera** de la figura con
  `role="img"` para no esconder el enlace a los lectores de pantalla.

El avatar **Anam en vivo no se toca**: la descripción convive con él y el
vídeo en bucle sigue oculto cuando Anam está activo.

## Rotación y accesibilidad

- Un único temporizador global (5 s) avanza todas las descripciones
  visibles; se detiene solo cuando ya no queda ninguna conectada al
  documento, así no quedan intervalos huérfanos al re-renderizar el panel.
- Pausa al pasar el cursor por encima y con el botón (❚❚ / ▶,
  `aria-pressed`, etiqueta Pausar/Reanudar). Los puntos saltan a una
  capacidad concreta (`aria-current`).
- `aria-live="off"` en la descripción: la rotación no anuncia en lectores
  de pantalla (importante en clases, cuya escena es `aria-live="polite"`).
- Con `prefers-reduced-motion`: descripción estática — el hero muestra la
  lista completa de las 4 capacidades y la compacta solo la primera —, sin
  puntos ni pausa, y el vídeo no se descarga (igual que en el Bloque 7).
- Si el vídeo falla, queda la imagen fija (Bloque 7, sin cambios).

## Archivos

- `src/mascot/nora-mascot.js`: `NORA_CAPABILITIES`,
  `NORA_DEMO_INTERVAL_MS`, `noraDemoCaptionHTML()`,
  `initNoraDemoCaptions()`, `resetNoraDemoCaptions()` (solo tests).
- `src/main.js`: hero, panel del tutor, `initNoraDemoCaptions(app)` y
  `initNoraDemoCaptions(nextPanel)` en `refreshTutorPanel()`.
- `src/classroom.js`: descripción compacta tras la copia de la escena.
- `src/styles.css`: estilos `.nora-demo` (hero, compacta, puntos, pausa,
  lista estática) y hero más grande.
- `tests/nora-demo.test.js`: 9 tests nuevos.

## Verificación

- `npm test`: **450/450** (441 previas + 9 nuevas).
- `npm run build:vercel`: OK; `dist/` contiene la descripción y los
  estilos.
- Servidor local: `/`, `/src/mascot/nora-mascot.js`,
  `/brand/nora-idle-3s.mp4` y `/assets/nora/nora-idle.webp` devuelven 200.
  Ningún servidor queda corriendo.
- Sin pasada visual en navegador real: la rotación, la pausa al pasar el
  cursor y el aspecto de la tarjeta del hero conviene revisarlos en vivo
  en el próximo despliegue en producción.
