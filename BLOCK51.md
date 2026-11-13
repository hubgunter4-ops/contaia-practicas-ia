# Bloque 51: versionado de assets en el build (los cambios de JS llegan ya)

## Problema

El Bloque 50 estaba correcto en origen (el despliegue
`dpl_EJpwNwk2sYaqZibo4bshL6b6LrPv` READY/PROMOTED servía los textos
nuevos), pero el navegador de revisión mostraba los textos viejos en la
landing y las fichas, incluso tras recargar: había cargado los
`/src/*.js` viejos en caché. Los módulos se sirven con
`Cache-Control: public, max-age=14400` (4 h), no hay service worker y la
ficha se renderiza en cliente. Es el mismo problema que tuvo el CSS en el
Bloque 48, resuelto en el Bloque 49 versionando la URL en
`public/index.html`; aquí el problema eran los módulos JS, que se
importan entre sí con rutas relativas y no se podían versionar a mano en
la fuente.

## Mecanismo elegido

**Una única fuente de versión: el archivo `ASSET_VERSION` en la raíz
del repo (entero, ahora `51`).** `scripts/build-site.js` lo lee, exige
que sea un entero y aplica `?v=<VERSION>` **solo en `dist/`**, en
tiempo de build. `src/` queda limpio: Node ESM no admite query strings
en imports relativos de archivos y `npm test` se rompería (los tests
importan directamente desde `src/`).

Qué reescribe el build en `dist/`:

- `dist/src/**/*.js` — specifiers locales en posiciones de código:
  `import`/`export ... from "..."`, `import("...")` dinámico,
  `new URL("...", import.meta.url)` (así se cargan los workers, y la
  query **no** se hereda de `import.meta.url`, por eso la URL del worker
  lleva su propia versión) y asignaciones de constantes de URL de vendor
  (`CFDI_PARSER_VENDOR_URL`, `XLSX_VENDOR_URL`, `workerSrc` de pdf.js).
  Solo rutas relativas `.js`/`.mjs` y absolutas `/vendor/*.js|mjs`;
  los specifiers bare (`jszip`, `xlsx`, `pdfjs-dist/...`) y las URLs
  externas NO se tocan. Un specifier que ya lleve query no se vuelve a
  versionar.
- `dist/vendor/*.js` — solo la cadena `/vendor/pdf.worker.mjs` que el
  bundle de `document-reader.js` lleva dentro como `workerSrc` (es la
  única referencia a `/vendor/` dentro de los bundles generados por
  esbuild). La URL del bundle en sí se versiona en el punto que lo
  importa, así que al cambiar el bundle el navegador lo vuelve a pedir.
- `dist/index.html` — la entrada `/src/main.js?v=<VERSION>` y **todas**
  las hojas locales `/src/**/*.css?v=<VERSION>` con la misma versión.
  La principal sustituye el `?v=48` fijo del Bloque 49. No se tocan
  `/analytics.js`, `/tutor-config.js`, el CDN ni los iconos.

`public/index.html` conserva su `?v=48` en la fuente como respaldo por
si `public/` se sirviera sin pasar por el build; el test del Bloque 49
se actualizó para verificar ese respaldo (el valor canónico en `dist/`
lo verifica el test del Bloque 51).

## Cómo subir la versión la próxima vez

1. Haz el cambio en `src/` (o en un bundle de vendor).
2. Sube el número de `ASSET_VERSION` (un entero, sin más formato).
3. `npm run build:vercel` y `npm test` en verde; el test del Bloque 51
   exige que `dist/index.html` y los specifiers lleven esa versión.
4. Despliega. El HTML se sirve con `max-age=0`, así que la URL
   versionada llega en la siguiente visita y es un fallo de caché en
   todos los niveles.

## Qué NO se versiona (limitaciones conocidas)

- Las imágenes de Nora (`public/assets/nora/*.webp`) se cargan con
  `new URL(`../assets/nora/${filename}`, import.meta.url)` (literal de
  plantilla con variable) en `src/main.js`: no se pueden versionar por
  regex estático y la query no se hereda de `import.meta.url`. Cambian
  rara vez; si alguna vez cambian y hace falta invalidarlas, habrá que
  versionarlas a mano en ese punto.
- El `@import url('./design-tokens.css')` dentro de `src/styles.css`
  tampoco se versiona (es una importación CSS interna). Si
  `design-tokens.css` cambia, su caché de 4 h sigue aplicando.
- Los módulos `/src/*.js` servidos sin pasar por el build (por ejemplo
  en un entorno que sirva `public/` + `src/` directamente) no llevan
  versión; el mecanismo solo cubre `dist/`, que es lo que sirve
  producción.

## Tests

Nuevo `tests/block51-asset-version.test.js` (5 tests; corre el build
real una sola vez y verifica su salida; es el único test que
reconstruye `dist/`):

- (d) la versión tiene una única fuente: `ASSET_VERSION` es un entero
  ≥ 51.
- (a) `dist/index.html` referencia `main.js?v=N` y `styles.css?v=N`
  con el mismo N, igual a `ASSET_VERSION`, y todas las hojas locales
  `/src/*.css` llevan ese N.
- (b) muestra de `dist/src/` con specifiers versionados: `main.js`,
  `tools/panel.js`, `diot/workspace.js` y `workpapers/workspace.js`
  (archivos del Bloque 50), `app/worker-bridge.js` (URL del worker),
  `landing/cfdi-demo.js`, `reconciliation/parser.js`,
  `tutor/document-reader.js` y `cfdi/workspace.js` (URLs de vendor);
  sin doble versionado.
- (c) ningún specifier de `src/` lleva `?v=` (la única aparición de
  `?v=` en `src/` es un ID de vídeo de YouTube en los datos de
  `src/knowledge-data.js`, que no es un specifier).
- el bundle `dist/vendor/document-reader.js` versiona su `workerSrc`.

## Incidencia durante el bloque

La primera versión del rewrite tenía un bug: el specifier iba en un
grupo no capturador (`(?:...)`) dentro del patrón, así que el callback
de `replace` recibía la comilla de cierre y el offset como grupos y
producía `from ""?v=5198;` (specifier comido). Se detectó antes de
commitear al verificar las muestras de `dist/src/` y se corrigió
capturando el specifier (`(${LOCAL_SPECIFIER})`); después se verificó
que todos los `dist/src/**/*.js` pasan `node --check` y que no queda
ningún specifier local sin versionar en `dist/src/`.

## Verificación

- `npm test`: 914/914 en verde (909 del Bloque 50 + 5 nuevos).
- `npm run build:vercel`: en verde; `dist/index.html` referencia
  `/src/main.js?v=51` y `/src/styles.css?v=51`.
- Pendiente: verificación en vivo tras el despliegue (ver abajo).

## Cómo verificar en vivo que el contenido del Bloque 50 ya se ve

```bash
# 1. El HTML sirve la entrada versionada:
curl -s https://contaia.site/ | grep -o 'src="/src/main.js[^"]*"'
# debe dar: src="/src/main.js?v=51"

# 2. El catálogo servido (con la versión nueva) trae la Fase 2 real:
curl -s "https://contaia.site/src/tools/catalog.js?v=51" | grep -c "Fase 2 real"
# debe dar ≥ 1; y esto debe dar 0:
curl -s "https://contaia.site/src/tools/catalog.js?v=51" | grep -c "No genera el formato oficial"
```

En el navegador (visitante sin sesión, tras recargar): la landing debe
mostrar Papeles como revisión local (no «Demo») y las fichas
`/descripcion/diot` y `/descripcion/papeles-trabajo` deben mostrar los
textos de la Fase 2 (DIOT en formato oficial del SAT, XLSX con fórmulas
reales). Si el navegador había cargado el sitio antes del despliegue,
la URL versionada nueva (`?v=51`) es un fallo de caché y trae el
contenido nuevo sin esperar las 4 h.
