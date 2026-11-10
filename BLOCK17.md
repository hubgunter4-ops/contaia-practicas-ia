# Bloque 17 — Iconos neón del usuario en 5 herramientas

El usuario subió 5 imágenes neón y pidió integrarlas como iconos en cada
herramienta correspondiente. Sustituyen al SVG animado del Bloque 8 en la
landing y en el panel de herramientas in-app, con el SVG original como
fallback.

## Hallazgo importante: no son GIFs animados

Los 5 archivos llegaron con extensión `.gif`, pero **los 5 son JPEG de un
solo cuadro**: verificado con `file` (JFIF standard 1.01) y con PIL
(`format: JPEG`, `n_frames: 1`, `is_animated: False`). No hay animación
que conservar, así que se guardan con su extensión real (`.jpg`) y el
icono es una **imagen fija**. Si el usuario sube después GIFs animados
reales, basta con sustituir estos archivos por los animados: el marcado
(`<img>` con `data-src`) ya los reproduciría en bucle.

## Correspondencia

| Herramienta | id | Archivo en `public/brand/` | Origen | Tamaño | Peso |
|---|---|---|---|---|---|
| Asistente IA CFDI (Paso 2) | `cfdi-ai` | `asistente-icon.jpg` | `cfdi_paso2_asistente_neon_4_08ra.gif` | 512×512 | 45.680 B |
| Conciliación bancaria (Paso 3) | `reconciliation` | `conciliacion-icon.jpg` | `cfdi_paso3_bancos_neon_optimizado_1_71cc.gif` | 256×256 | 14.752 B |
| Pólizas sugeridas (Paso 4) | `accounting` | `polizas-icon.jpg` | `cfdi_paso4_contabilidad_neon_optimizado_3_r7hh.gif` | 256×256 | 16.362 B |
| Libro diario (Paso 4) | `ledger` | `libro-diario-icon.jpg` | `cfdi_paso4_libro_diario_alt_neon_optimizado_2_54bz.gif` | 256×256 | 16.409 B |
| DIOT (Paso 5) | `diot` | `diot-icon.jpg` | `cfdi_paso5_diot_neon_optimizado__1__0_nz7b.gif` | 256×256 | 16.822 B |

No hizo falta optimizar: todos pesan menos de 50 KB y la baldosa del
icono es de 120 px (96 px en móvil).

## Qué no cambia

- CFDI sigue con su micro vídeo del cubo neón (Bloque 13).
- Papeles de trabajo, Nómina y Monitor fiscal siguen con SVG animado.
- Sin cambios de diseño, flujo ni autenticación.

## Implementación

- `src/landing/tool-icons.js`: mapa `TOOL_IMAGE_ICONS` (id → URL),
  `toolImageIconHTML()` y `initToolImageIcons()`, espejo del patrón del
  vídeo de CFDI: la `<img>` no lleva `src` inicial; `initToolImageIcons`
  lo pone al entrar en viewport (IntersectionObserver, 200 px); con
  `prefers-reduced-motion` la imagen no se descarga y queda el SVG;
  si la imagen falla, el icono marca `has-error` y muestra el SVG.
  Todo `aria-hidden`.
- `src/main.js`: importa y llama `initToolImageIcons(app)` junto a
  `initToolVideoIcons(app)`.
- `src/tools/panel.js`: `toolIcon()` devuelve el marcado de imagen para
  las 5 herramientas (igual que ya hacía con el vídeo de CFDI).
- `server.js`: los 5 `.jpg` se añaden a la whitelist de `/brand/`.
- `src/styles.css` y `src/tools/tools.css`: reglas `.tool-anim-image`
  (mismo patrón que `.tool-anim-video`: imagen oculta hasta `is-ready`,
  SVG visible como fallback).

## Verificación

- `npm test`: **503/503** en verde (488 previas + 10 nuevas del Bloque 17
  + 5 rutas nuevas en `server-paths`).
- `npm run build:vercel`: OK; `dist/brand/` contiene los 5 `.jpg`.
- Servidor local: `/`, las 5 rutas `/brand/*-icon.jpg` (200,
  `image/jpeg`), `/src/landing/tool-icons.js`, `/src/styles.css` y
  `/src/tools/tools.css` devuelven 200; el panel renderiza la imagen
  en las 5 tarjetas. Ningún servidor queda corriendo.

## No verificado

- Sin pasada visual en navegador real: las 5 imágenes dentro de sus
  baldosa, la carga diferida y el fallback conviene revisarlos en vivo
  en el próximo despliegue en producción.

## Corrección 2026-11-10: las dos imágenes del Paso 4 estaban intercambiadas

Revisión en vivo (a65bd46): los nombres de los archivos del usuario eran
engañosos. El archivo `cfdi_paso4_contabilidad_neon` muestra en realidad un
libro abierto, y `cfdi_paso4_libro_diario_alt_neon` muestra una hoja
contable con pluma. El mapeo por nombre dejó Pólizas con el libro y Libro
diario con la hoja. Se intercambiaron los contenidos de los archivos para
que cada herramienta muestre su motivo correcto: `polizas-icon.jpg` = hoja
contable con pluma, `libro-diario-icon.jpg` = libro abierto. El mapeo en
`TOOL_IMAGE_ICONS` no cambia.
