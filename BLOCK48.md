# Bloque 48: contraste del enlace «Ver el flujo completo» en las fichas

## Problema

La revisión visual del Bloque 47 (2026-11-12 17:54–17:56 CST) encontró un
defecto de contraste, no de carga, en las fichas públicas de herramientas
(`/descripcion/cfdi`, `/descripcion/asistente` y las demás): el enlace
«Ver el flujo completo», junto al botón verde «Abrir en Herramientas», se
veía casi blanco sobre fondo blanco, prácticamente invisible. El enlace
existe en el documento; solo era ilegible.

## Causa raíz

La regla base `.public-secondary-cta` (`src/styles.css`) está pensada para
fondos oscuros: `color: #fff`, borde `rgba(255,255,255,.28)`. El héroe de
las páginas de información es oscuro (gradiente `#123B43 → #16866F`), así
que ahí el enlace se ve bien. Pero la ficha técnica
`.public-tool-feature` (`src/tools/panel.js`, `renderToolFeatureSheet`)
usa fondo claro (`rgba(255,255,255,.75)`), y el mismo enlace heredaba el
texto blanco sobre blanco.

## Arreglo

Variante con alcance solo a la ficha, en `src/styles.css`, junto a
`.public-tool-feature-actions`:

- Reposo: `color: #123b43` (tinta del sitio, contraste ~11:1 sobre
  blanco), borde `rgba(18,59,67,.35)`, fondo transparente.
- Hover: `color: #16866f` (jade, mismo color que el enlace «Siguiente
  herramienta» de la ficha), borde jade, fondo `rgba(22,134,111,.08)`.

No se tocó la regla base: los enlaces secundarios sobre fondos oscuros
(héroe de la landing, héroe de las páginas de información) quedan igual.

## Tests

Nuevo test en `tests/block6-feature-pages.test.js` («Bloque 48: el enlace
secundario de la ficha es legible sobre su tarjeta clara»): exige que
exista la regla `.public-tool-feature .public-secondary-cta` con color
oscuro (y no blanco) y su hover en jade.

## Verificación

- `npm test`: 889/889 en verde (888 del Bloque 47 + 1 nuevo).
- `npm run build:vercel`: en verde.
- Pendiente: verificación visual en producción de `/descripcion/cfdi` y
  `/descripcion/asistente` (el enlace debe verse en tinta oscura junto al
  botón verde).
