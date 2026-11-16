# Bloque 49: el arreglo de contraste llega ya (versión en la URL del CSS)

## Problema

El Bloque 48 arregló el contraste del enlace «Ver el flujo completo» y
el CSS nuevo estaba en producción (verificado con curl, incluso con
`Cache-Control: no-cache`), pero tres revisiones visuales seguidas lo
seguían viendo blanco sobre blanco, también tras recarga forzada. El
diagnóstico con el navegador (18:10–18:12 CST) lo cerró: la copia de
`/src/styles.css` que cargaba ese navegador tenía 257 KB y NO contenía la
regla `.public-tool-feature .public-secondary-cta` (sí tenía `123b43` en
otras reglas, como `--landing-ink`), mientras el archivo nuevo mide
262,561 bytes (el viejo 262,313). Es decir: el navegador cargaba el CSS
viejo.

## Causa raíz

`/src/styles.css` se sirve con `Cache-Control: public, max-age=14400`
(4 h). Quien visitó el sitio recientemente —incluido el navegador de
revisión, que lo había cargado a las 17:54— sigue recibiendo la copia
vieja hasta 4 h, y la recarga normal no la invalida. La recarga forzada
tampoco la invalidó en ese navegador. El HTML, en cambio, se sirve con
`max-age=0, must-revalidate`: cada visita trae el HTML fresco.

## Arreglo

`public/index.html`: la hoja principal pasa de `/src/styles.css` a
`/src/styles.css?v=48`. Una URL distinta es un fallo de caché en todos
los niveles (navegador y Cloudflare), así que el CSS nuevo llega en la
siguiente visita sin esperar a que caduque la caché vieja.

Convención que queda: **cada vez que cambie `src/styles.css`, se sube el
número de `?v=` en `public/index.html`** (y el test lo exige). Solo se
versiona la hoja principal, que es la que cambió; las demás hojas quedan
igual.

Pendiente conocido, fuera de este bloque: los módulos `/src/*.js` se
sirven con la misma ventana de 4 h, así que un cambio de JS también puede
tardar en verse en quien visitó recientemente. Si eso bloquea alguna vez
un cambio visible, la solución general es versionar las importaciones o
usar nombres con hash de contenido.

## Tests

Nuevo `tests/block49-css-cache.test.js`: exige que `public/index.html`
referencie `styles.css?v=N` con N ≥ 48 y que `src/styles.css` traiga la
regla del Bloque 48.

## Verificación

- `npm test`: 890/890 en verde (889 del Bloque 48 + 1 nuevo).
- `npm run build:vercel`: en verde.
- Pendiente: verificación visual en producción de `/descripcion/cfdi`
  (el enlace debe verse en tinta oscura junto al botón verde).
