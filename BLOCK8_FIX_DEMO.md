# Fix demo CFDI en vivo de la landing (Bloque 8)

## Síntoma verificado en vivo

En `contaia.site`, al pulsar "Analizar ejemplo ficticio" aparecía siempre
"No se pudo analizar el ejemplo en este navegador. Puedes abrir el
analizador con tus archivos." (3 intentos, incluso tras recargar). En Node
la demo funcionaba (1 factura, $1,160.00, IVA 16% $160.00).

## Causa raíz

`src/landing/cfdi-demo.js` hacía `await import("../cfdi/parser.js")`, es
decir, importaba el fuente crudo del parser. Ese archivo tiene imports
desnudos que el navegador no puede resolver:

- `src/cfdi/parser.js`: `import JSZip from "jszip"`
- `src/cfdi/xml-dom.js` (importado por el parser): `import { XMLParser,
  XMLValidator } from "fast-xml-parser"`

Los navegadores solo resuelven imports desnudos con un import map y la
app no tiene ninguno (0 ocurrencias de `importmap` en `dist/index.html`).
El build (`scripts/build-site.js`) copia `src/` tal cual a `dist/` y solo
empaqueta con esbuild las entradas del vendor. Por eso el import dinámico
fallaba en producción y `runPublicCfdiDemo()` (en `src/main.js`) caía en
el `catch` que muestra el mensaje genérico.

En Node el import funcionaba porque Node resuelve los desnudos vía
`node_modules`, así que el test del Bloque 8 pasaba y ocultaba el fallo.

Reproducción del fallo (sin navegador): se copiaron los archivos
servidos (`dist/src/cfdi/*` + `dist/src/landing/cfdi-demo.js`) a un
directorio aislado sin `node_modules` y se importó la demo en Node:

```
FALLO REPRODUCIDO: Error - Cannot find package 'jszip' imported from
/tmp/browser-sim/src/cfdi/parser.js
```

El analizador real de la app no tenía este problema porque corre dentro
de un Web Worker (`src/workers/cfdi-parser.worker.js`) que importa el
bundle `/vendor/cfdi-parser.js`, ya empaquetado con esbuild.

El objeto simulado `{ name, size, async text() }` NO era la causa:
`parseFiles` solo usa `name`/`size`/`text()` para un `.xml`. Aun así se
sustituyó por un `File` real (ver "Arreglo").

## Arreglo

`src/landing/cfdi-demo.js` (`runCfdiDemo()`):

1. El parser se carga desde el bundle del vendor,
   `import("/vendor/cfdi-parser.js")`, el mismo que usa el worker CFDI.
   El lazy-load se mantiene: sigue siendo un `import()` diferido.
2. El análisis sigue importándose por ruta relativa
   (`../cfdi/analysis.js`): su cadena (`relations.js`) no tiene imports
   desnudos, así que es segura en el navegador.
3. El ejemplo se entrega como un `File` real
   (`new File([SAMPLE_CFDI_XML], "ejemplo-ficticio.xml",
   { type: "text/xml" })`), con tamaño en bytes correcto y `text()` /
   `arrayBuffer()`, igual que hace el worker CFDI.
4. `parserUrl` es inyectable solo para los tests en Node, donde la ruta
   absoluta `/vendor/...` no existe como archivo. En producción siempre
   usa `/vendor/cfdi-parser.js`.

No se inventó ningún resultado: la demo sigue ejecutando el analizador
real y muestra lo que este calcula. Si el analizador cambiara, la demo
cambiaría con él.

## Tests

- `tests/cfdi-demo.test.js` (nuevo, 2 tests):
  - Regresión estática: la demo no debe importar el fuente crudo
    `../cfdi/parser.js` y debe referenciar `/vendor/cfdi-parser.js`.
    Este test falla con el código original.
  - Integración: `runCfdiDemo()` con el parser empaquetado con esbuild
    (la misma entrada que `scripts/build-site.js`) devuelve 1 factura,
    total 1160, IVA 16% 160, serie-folio A-7, sin alertas.
- `tests/cfdi-demo-bundle-helper.js` (nuevo): empaqueta el parser con
  esbuild a un archivo temporal para los tests.
- `tests/block8-landing.test.js`: el test de la demo ahora pasa la URL
  del bundle empaquetado (en Node la ruta `/vendor/...` no existe).

Verificación: `npm test` 423/423 en verde; `npm run build:vercel` OK.
Con los artefactos reales de `dist/` (bundle del vendor + análisis +
`File` real): 1 factura, total 1160, IVA16 160, serie-folio A-7,
0 alertas. Servidor local: `/`, `/src/landing/cfdi-demo.js`,
`/vendor/cfdi-parser.js` y `/src/cfdi/analysis.js` devuelven 200.

## Cómo verificarlo en vivo

Desplegar la rama en producción vía API (como los Bloques 4-8) y en
`contaia.site` pulsar "Analizar ejemplo ficticio": debe mostrar
"Resultado del ejemplo ficticio" con 1 factura CFDI 4.0, serie y folio
A-7, total facturado $1,160.00 MXN, IVA 16% $160.00 y "Sin alertas en
este ejemplo". Sin pasada visual en navegador real en este fix: la
verificación en vivo queda pendiente del despliegue.
