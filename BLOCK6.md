# Bloque 6 — Las páginas /descripcion/<herramienta> muestran la ficha técnica completa

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones`, sobre `cb508fc` (Bloque 5)
- **Problema:** las páginas públicas `/descripcion/cfdi` (y equivalentes) eran
  versiones cortas descriptivas y no mostraban la ficha técnica del Bloque 5
  (Paso N de 7, fundamento, qué necesitas, pasos, qué verifica, qué NO hace,
  Siguiente herramienta). El enlace "Explorar ContaIA Herramientas" de la
  landing lleva a `/descripcion/cfdi`, así que el visitante nunca llegaba a
  las fichas: la ficha completa solo vivía en el panel de Herramientas
  dentro de la app (que exige sesión).

## Qué cambió

**Una sola fuente de verdad (`src/tools/catalog.js`)**
- Cada herramienta lleva ahora `descriptionSlug`, `section` y `appHash`:
  CFDI → `cfdi`, Asistente → `asistente`, Conciliación → `conciliacion`,
  Pólizas → `polizas`, DIOT → `diot`, Papeles → `papeles-trabajo`,
  Nómina → `nomina`, Monitor → `monitor`.
- Nuevos helpers `toolById()`, `toolByDescriptionSlug()` y
  `TOOL_DESCRIPTION_SLUGS`. No se inventó ninguna ficha: Nómina y Monitor
  muestran su ficha honesta del catálogo ("no existe módulo / vista").

**Ficha pública reutilizable (`src/tools/panel.js`)**
- `renderToolTechSheet()` ahora es exportada.
- Nuevo `renderToolFeatureSheet(tool)`: cabecera con contador
  ("2 operativa · 3 revisión local · 1 demo · 2 en preparación"), "Paso N
  de 7", estado, ficha técnica completa, botón **"Abrir en Herramientas"**
  (`/registro?destino=<slug>`, que tras crear la sesión aterriza en la
  sección de la herramienta), enlace "Ver el flujo completo" (`/#herramientas`)
  y **"Siguiente herramienta"** encadenado 1..6 (el paso 7 no tiene siguiente).

**Páginas públicas (`src/main.js`)**
- `renderPublicFeaturePage()` inserta la ficha del catálogo cuando la página
  corresponde a una herramienta, y un enlace "Ver la ruta de Aprende en la
  página principal" (`/#aprende`) en `/descripcion/curso`. "Anam" comparte
  la ficha del Asistente.
- Nuevas rutas `/descripcion/conciliacion`, `/descripcion/polizas`,
  `/descripcion/diot`, `/descripcion/papeles-trabajo`, `/descripcion/nomina`
  y `/descripcion/monitor`, con sus entradas en `PUBLIC_FEATURES` (textos
  reutilizados del catálogo, sin prometer lo que no hay).
- El destino tras el registro/confirmación se resuelve desde el catálogo
  (`descriptionSlug` → `section`); `src/auth/client.js` admite los nuevos
  destinos en `AUTH_DESTINATIONS`.

**Rutas y SEO**
- `vercel.json` (rewrites), `server.js`, `public/manus-routes.json` y
  `public/sitemap.xml` incluyen las 6 rutas nuevas (sitemap: 18 URLs).
- Estilos `.public-tool-feature` en `src/styles.css`, sistema visual
  Confianza fiscal; reutiliza `.tools-card-tech` y `.tools-card-status`.

## Verificación

- `npm test`: **401/401** (395 previas + 6 nuevas en
  `tests/block6-feature-pages.test.js`: slugs/secciones, ficha completa por
  herramienta, encadenamiento del siguiente, honestidad de Nómina/Monitor,
  rutas en vercel/server/manus-routes/sitemap, y uso de la ficha en la
  página pública).
- `npm run build:vercel`: OK; `dist/` incluye la ficha y el sitemap con las
  10 rutas `/descripcion/`.
- Servidor local (puerto 3102, apagado al terminar): las 10 rutas
  `/descripcion/*`, `/sitemap.xml` y `/robots.txt` devuelven **200**.

## Cómo probarlo a mano

1. Abrir `https://contaia.site/descripcion/cfdi` sin sesión: debe verse la
   ficha completa (Paso 1 de 7, Listo, fundamento CFF 29 y 29-A, pasos,
   qué verifica y qué NO hace) y los botones "Abrir en Herramientas" y
   "Siguiente herramienta: Asistente IA CFDI".
2. Seguir la cadena: asistente → conciliación → pólizas → DIOT →
   papeles-trabajo → nómina/monitor (último paso, sin siguiente).
3. "Abrir en Herramientas" → registro con `?destino=<slug>`; tras crear la
   sesión, la app aterriza en la sección de esa herramienta.
4. `/descripcion/curso` muestra el enlace a `/#aprende`.

## No verificado

- Sin pasada visual en navegador real: la ficha se verifica por tests de
  HTML generado, build y servidor local, no visualmente. Conviene revisar
  en vivo antes de mergear a `main` (los previews de rama se cancelan por
  el Ignored Build Step de Vercel; la revisión visual requiere desplegar
  la rama en producción vía API, como con los Bloques 4 y 5).
