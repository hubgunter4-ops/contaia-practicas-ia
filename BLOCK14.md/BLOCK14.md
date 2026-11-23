# Bloque 14 — Difuminado al hacer scroll, pasos centrados e iconos más grandes

Fecha: 2026-11-10 · Rama: `muse/actualizaciones` · Tests: 475/475 · Build: OK

## Qué pedía el usuario (landing oscura, página principal)

1. Efectos de desplazamiento que vayan difuminándose al mostrar las
   opciones o el texto.
2. Centrar los "pasos" del flujo "Siete pasos, en orden".
3. Agrandar el logo de las herramientas.

## 1. Difuminado al hacer scroll

El reveal del Bloque 8 era solo opacidad + desplazamiento. Ahora es un
difuminado real: el estado oculto es `opacity: 0; transform:
translateY(24px); filter: blur(10px)` y al entrar en el viewport se
disipan juntos opacidad, desplazamiento y desenfoque (`.8s`).

- `src/landing/reveal.js`: nuevo `data-reveal-delay="ms"` (0–400 ms,
  recortado) para escalonar la aparición dentro de una sección.
- `src/main.js` (`renderPublicToolFlow`): cada paso del flujo ahora
  difumina por separado su cabecera, su ficha técnica (retraso 120 ms)
  y sus acciones (retraso 200 ms), así texto y opciones no aparecen
  todos a la vez. La cadena "Siguiente herramienta" y la ficha del
  catálogo no cambian.
- Sin JavaScript nada queda oculto (la regla solo vive bajo `.js-reveal`).
- Con `prefers-reduced-motion` no hay animación ni blur: todo visible
  (`opacity: 1; transform: none; filter: none; transition: none`).

## 2. Pasos centrados

Solo la landing oscura (`.public-landing--dark`); la app interna y
`/descripcion/*` no cambian:

- `.public-flow-section`: `text-align: center`.
- `.public-flow-step-head`: `margin: 0 auto; text-align: center`.
- `.public-flow-icon`: `margin: 0 auto 24px`.
- `.public-flow-copy`: centrado; `.public-flow-actions`:
  `justify-content: center`.
- La ficha técnica (`.tools-card-tech`) se centra como bloque
  (`max-width: 720px; margin: auto`) pero mantiene el texto a la
  izquierda: es una tabla de datos y centrarla dañaría la lectura.

## 3. Iconos de herramientas más grandes

- Landing (flujo): recuadro del icono de 72 px a **120 px** (SVG de
  40 px a **84 px**). En móvil baja a 96 px / 64 px para no desbordar
  ni empujar el texto.
- Panel in-app (`src/tools/tools.css`): recuadro de la tarjeta de
  39/40 px a **64 px** y el icono de 22 px a **36 px**. En móvil baja
  a 48 px / 28 px. Los iconos de resumen (34/32 px) no cambian.
- El vídeo de CFDI del Bloque 13 llena el 100% del recuadro, así que
  crece solo con él; sigue en bucle, sin controles y con carga
  diferida. Los demás iconos siguen siendo SVG animados.

## Verificación

- `npm test`: **475/475** (467 previas + 8 nuevas en
  `tests/block14-landing-scroll.test.js`; se actualizó 1 aserción del
  Bloque 8 por el `filter: none` de movimiento reducido).
- `npm run build:vercel`: OK.
- Servidor local (puerto 3000, ya detenido): `/`, `/src/styles.css`,
  `/src/main.js`, `/src/tools/tools.css` y `/src/landing/reveal.js`
  devuelven 200. Ningún servidor queda corriendo.

## No verificado

- Sin pasada visual en navegador real: el difuminado, el centrado de
  los pasos y el tamaño de los iconos en escritorio y móvil conviene
  revisarlos en vivo en el próximo despliegue en producción (los
  previews de rama se cancelan por el Ignored Build Step de Vercel;
  requeriría desplegar la rama en producción vía API, como con los
  Bloques 4–13).
- El blur sobre secciones grandes es más costoso en GPU que el fundido
  anterior; si en un móvil modesto se nota tirón, se puede bajar a
  `blur(6px)` o acortar la transición.
