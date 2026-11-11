# Bloque 27 — Feed público de avisos en la landing

## Qué se hizo

Sección nueva **"Avisos y calendario fiscal"** en la página principal pública
(antes del registro), entre la demo CFDI en vivo y el flujo de 7 pasos.
Sin registro, sin sesión, sin formularios.

### Base actualizable — `data/feed.json`

La base es un JSON en el repo: `{ "version": 1, "items": [...] }`. El build
(`scripts/build-site.js`) ya copia `data/` a `dist/data/`, así que el archivo
se sirve en `/data/feed.json` sin tocar el build. Cada ítem:

| Campo | Requerido | Descripción |
| --- | --- | --- |
| `id` | sí | Identificador estable y único. |
| `fecha` | sí | Fecha de publicación, ISO (`AAAA-MM-DD`). |
| `categoria` | sí | Valor cerrado: `Aviso`, `Calendario fiscal`, `Cambio fiscal`, `Consejo`. |
| `titulo` | sí | Título corto. |
| `resumen` | sí | 1–3 frases. |
| `enlace` | no | Solo rutas internas (`/descripcion/...`) o `https://www.sat.gob.mx`; cualquier otro enlace se descarta en la normalización y nunca se renderiza. |
| `fijado` | no | `true` lo pone primero. |
| `vigenteHasta` | no | Fecha ISO; el ítem se oculta automáticamente a partir del día siguiente (el día de vencimiento sigue visible). |

**Cómo actualizar el feed:** añadir o editar un ítem en `data/feed.json` y
desplegar. No hace falta tocar código. Una fase futura podría mover la base
a Supabase para editarla sin desplegar; eso no está prometido ni
implementado en este bloque.

### Render — `src/landing/feed.js` (módulo puro, probado en Node)

- `normalizeFeedItems(items, now)`: valida, descarta ítems inválidos y
  enlaces no permitidos, filtra vencidos por `vigenteHasta`, ordena fijados
  primero y luego fecha descendente (id como desempate estable).
- `renderFeedSection(items, { expanded })`: muestra los 5 más recientes
  (`FEED_VISIBLE_COUNT = 5`) y un botón **"Ver todos los avisos (7)"** que
  expande el resto en la misma página (los ítems extra ya están en el DOM
  con `hidden`; no hay navegación ni recarga). Todo el HTML de los ítems se
  escapa con `escapeHtml`; los enlaces externos llevan
  `target="_blank" rel="noopener noreferrer"`.
- `loadFeedItems(fetchImpl)`: trae `/data/feed.json` con `cache: "no-store"`.
  Si el archivo falta, no es JSON válido o la red falla, devuelve `[]`:
  la landing muestra el estado vacío honesto ("Aún no hay avisos
  publicados…"), nunca un error.

### Cableado — `src/main.js` y `src/styles.css`

- `renderPublicLanding()` incluye la sección `<section class="public-feed"
  id="avisos">` con un hueco `[data-feed-host]` ("Cargando avisos…").
- `loadPublicFeed()` (junto a `runPublicCfdiDemo()`) carga el módulo con
  `import()` dinámico, rellena el hueco y vuelve a llamar a
  `initPublicReveal(app)` para que el reveal al hacer scroll funcione con
  el contenido cargado. Se invoca en `render()` tras `initPublicReveal(app)`
  y no hace nada si no hay hueco de feed (otras rutas) o si ya cargó.
- El clic en `feed-show-all` / `feed-show-less` muestra u oculta los ítems
  extra y actualiza `aria-expanded` y el texto del botón.
- CSS en `src/styles.css` (`.public-feed*`): misma superficie oscura que la
  demo, tarjetas con insignia de categoría por color (Aviso jade, Calendario
  fiscal ámbar, Cambio fiscal violeta, Consejo coral). El reveal y
  `prefers-reduced-motion` los hereda del sistema existente (Bloques 14–15):
  sin JS o con movimiento reducido, nada queda oculto.

### Contenido inicial (7 ítems, `fecha: 2026-11-11`)

Solo reglas fiscales estables y de conocimiento general en México,
redactadas como reglas generales ("cada mes…", "cada año…") para no
inventar fechas ni anuncios:

1. **Declaración mensual: a más tardar el día 17** (Calendario fiscal, fijado).
2. **DIOT: información mensual de operaciones con terceros** (Calendario fiscal; enlace interno a `/descripcion/diot`).
3. **Declaración anual: marzo para personas morales, abril para personas físicas** (Calendario fiscal; `vigenteHasta: 2027-04-30`).
4. **Aguinaldo: debe pagarse antes del 20 de diciembre** (Aviso; `vigenteHasta: 2026-12-20`).
5. **PTU: se reparte en mayo (personas morales) y junio (personas físicas)** (Aviso; `vigenteHasta: 2027-06-30`).
6. **Verifica siempre fechas y obligaciones en el portal del SAT** (Consejo, fijado; enlace a `https://www.sat.gob.mx`).
7. **Guarda tus CFDI y relaciona cada complemento de pago con su factura** (Consejo; enlace interno a `/descripcion/conciliacion`).

La sección lleva la nota visible: *"Información general, no es un aviso
oficial del SAT; verifica fechas y obligaciones en el portal del SAT"*
con enlace a sat.gob.mx. No se inventaron reformas, montos, fechas
específicas de 2026 ni comunicados del SAT.

## Verificación

- `npm test`: **619/619 en verde** (609 + 10 nuevos en
  `tests/block27-feed.test.js`: orden, fijados primero, vencidos, categorías
  válidas, escape de HTML, estado vacío, carga tolerante, validez del JSON
  inicial y cableado en `main.js`/`styles.css`).
- `npm run build:vercel`: OK; `dist/data/feed.json` existe y se sirve.
- Render comprobado en Node: 7 ítems, fijados primero, botón "Ver todos
  los avisos (7)" y 2 ítems extra ocultos hasta expandir.
- Ningún servidor quedó corriendo.

## Sin verificar en vivo

No se hizo pasada visual en navegador real: la sección, los colores de las
insignias y el botón "Ver todos los avisos" deben revisarse en
contaia.site tras el despliegue. El padre debe ofrecer el despliegue y
hacer la revisión en vivo (landing intacta + feed visible entre la demo y
el flujo, con los 5 primeros ítems y el botón de expandir).

## Decisiones

- El feed se carga con `fetch` en tiempo de ejecución (no importado en el
  bundle): así actualizar `data/feed.json` y desplegar basta para cambiar
  el contenido, sin reconstruir el JS.
- El feed va entre la demo CFDI y el flujo de 7 pasos: es contenido
  informativo de consulta rápida, visible sin desplazar demasiado, y no
  toca el hero, la tarjeta de registro, el flujo, la demo ni el pie.
- No se añadió enlace "Avisos" al menú de navegación pública para no
  tocar un área con tests de estructura; la sección tiene id `avisos`
  (`/#avisos` llega a ella si se enlaza en el futuro).
