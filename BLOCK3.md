# Bloque 3 — Animaciones skeleton

Skeletons de carga donde antes solo había texto ("Conectando con Nora…",
"Nora está respondiendo…", "Leyendo en este navegador…", "Preparando la
base de estudio…"). Una sola base reutilizable, sin datos inventados y con
accesibilidad.

## Base reutilizable

- `src/skeleton.js` — constructores puros que devuelven HTML (sin DOM ni
  red, probables con `node --test`):
  - `skeletonWrap(inner)`: contenedor con `aria-busy="true"`,
    `data-testid="skeleton"`, texto "Cargando…" solo para lector de pantalla
    y formas con `aria-hidden="true"`.
  - `skeletonHero()`, `skeletonLanding()`, `skeletonModuleList(n)`,
    `skeletonStudyList(n)`, `skeletonChatBubble()`, `skeletonTutorPanel()`,
    `skeletonCfdiResults()`, `skeletonTable(n)`, `skeletonList(n)`,
    `skeletonProgress()`.
  - Los skeletons son bloques genéricos (líneas, tarjetas, círculos): sin
    cifras, importes ni términos fiscales (probado en `tests/skeleton.test.js`).
- `src/styles.css` — clase `.skeleton` con shimmer suave (degradado
  marfil/arena, colores del sistema) y variantes `.skeleton-line`,
  `.skeleton-circle`, `.skeleton-block`, `.skeleton-cta`, `.skeleton-track`,
  más layouts `.skeleton-row`, `.skeleton-cards`, `.skeleton-table`, etc.
  Con `prefers-reduced-motion: reduce` la animación se apaga y quedan solo
  bloques grises estáticos.

## Dónde aparece cada skeleton

| Estado de carga | Skeleton | Enganche |
|---|---|---|
| Arranque de la app (antes de que `main.js` monte) | Hero (título, líneas, botón) | `public/index.html`: bloque `.boot-skeleton` `aria-hidden` dentro de `#app` (con `aria-busy="true"`); `render()` en `src/main.js` quita `aria-busy` y sustituye el contenido. Sin JS, el bloque se oculta con `<noscript>`. |
| Montaje de islas (curso/estudio/CFDI) | Lista de módulos / fichas de estudio / resultados CFDI | `renderView()` en `src/main.js`: el host de la isla (`data-learning-island-host`, `data-cfdi-island-host`) ya trae el skeleton; el montaje de la isla sustituye el `innerHTML`. |
| Base de estudio: `knowledge-data.js` (1,12 MB, `import()` dinámico) | Tarjetas de fichas (3) + línea en el contador de fichas | `initializeStudyDatabase()` marca `state.studyDbLoading` (true al empezar, false en `finally`); `renderStudyResults()` muestra `skeletonStudyList()` mientras carga. Si la apertura falla, se muestra el aviso de error real, no un skeleton infinito. |
| Nora: `configState === "loading"` | Panel (cabecera + 2 burbujas) | `renderTutorPanel()` y `renderOpenAssistantMessages()` en `src/main.js`. Al resolverse la config, `initializeTutorConfig()` → `refreshTutorPanel()` → `refreshOpenAssistant()` sustituye el skeleton por los mensajes reales. |
| Nora: respondiendo (`pending`) | Burbuja de chat | El mensaje `streaming` vacío de Nora se renderiza como `skeletonChatBubble()` en el panel y en el chat abierto; cuando llega texto se muestra el mensaje real. |
| CFDI: analizando archivo (`status === "processing"`) | Resumen (3 tarjetas) + tabla | `renderProcessingStatus()` en `src/cfdi/workspace.js`: el skeleton se añade bajo los pasos del análisis. |
| CFDI: cargando `/api/cfdi/config` (`configStatus === "loading"`) | Filas en el panel de historial y en el formulario de acceso | `renderStoragePanel()` y `renderHistory()` en `src/cfdi/workspace.js`. Al resolverse, el formulario/historial real sustituye el skeleton. |
| Progreso del curso en la home | Track de progreso + ruta de módulos | `renderHomeLearningDashboard()` muestra `skeletonProgress()` mientras `state.progressLoading` es true. Ese flag solo cubre la sincronización de la cuenta (`synchronizeAccountProgress()`): el progreso local se lee de forma síncrona al arrancar, así que no hay ventana de carga local que cubrir. |

## Sin skeletons huérfanos

En todos los casos el skeleton vive dentro de un contenedor cuyo `innerHTML`
se sustituye por el contenido real al resolver (montaje de isla, `render()`,
`refreshOpenAssistant()`, `refreshLearningIsland()`, re-render de
`renderCfdiWorkspace()`). El contenedor del skeleton lleva `aria-busy="true"`;
las formas llevan `aria-hidden="true"`.

## Pruebas

- `tests/skeleton.test.js` — 11 pruebas nuevas: cada builder con `aria-busy`/
  `aria-hidden`/`data-testid`, un solo contenedor `aria-busy` en los
  compuestos, conteos (listas, tarjetas, filas, burbujas), CFDI (resumen +
  tabla), progreso (track + ruta), sin datos inventados, CSS con shimmer y
  apagado con `prefers-reduced-motion`, y arranque (`#app` con `aria-busy`
  en `public/index.html`).
- Verificación adicional (no en tests): `renderCfdiWorkspace()` con
  `status="processing"` muestra skeleton; con `configStatus="loading"` muestra
  skeleton en historial/acceso; con `configStatus="ready"` no queda ningún
  skeleton.
- `npm test`: **374/374** (363 previas + 11 nuevas).
- `npm run build:vercel`: OK; `dist/` incluye `src/skeleton.js`, los estilos
  `.skeleton` y el `index.html` con `aria-busy`.

## Cómo probarlo a mano

1. `npm install && npm run dev` (o servir `dist/`).
2. Arranque: recarga con la caché vacía y observa el shimmer en el hero
   antes de que monte la app.
3. Estudio: abre Base de estudio con la red limitada; se ven las tarjetas
   skeleton mientras se descarga `knowledge-data.js`.
4. Nora: abre el chat abierto o el panel con la red limitada; se ven las
   burbujas skeleton mientras conecta y mientras responde.
5. CFDI: selecciona un XML grande; bajo los pasos del análisis aparece el
   skeleton de resultados. En el panel de historial, con la sesión cerrada,
   el formulario aparece como skeleton mientras carga la configuración.
6. Home: inicia sesión (con progreso en la cuenta) y observa el skeleton de
   progreso mientras sincroniza.
7. Movimiento reducido: activa "Reducir movimiento" en el sistema; los
   skeletons quedan como bloques grises estáticos, sin animación.

## Fuera de alcance (no tocado)

Precios, pagos, planes, lógica fiscal y configuración de Turnstile. Solo se
tocaron `main`, la rama `muse/actualizaciones`; sin push (lo sube el
responsable después).
