# Bloque 8 — Landing oscura estilo Resend + iconos animados

La landing pública cambia a oscura (petróleo casi negro `#0A1F24`,
titulares grandes en serif del sistema, secciones amplias con reveal
al hacer scroll). La app interna (Herramientas, estudio, Nora) y las
páginas `/descripcion/*` mantienen el sistema claro Confianza fiscal:
todo el cambio va bajo `.public-landing--dark`, solo en
`renderPublicLanding()`.

## Qué cambió

- **Hero oscuro**: titular "Dos maneras de avanzar con ContaIA." en
  serif (pila del sistema Georgia, sin fuentes externas nuevas),
  subtítulo, dos CTA (Conoce los productos / Probar el analizador) y
  Nora rediseñada (Bloque 7) en una tarjeta marfil.
- **Demo CFDI en vivo sin registro** (`src/landing/cfdi-demo.js`):
  "Analizar ejemplo ficticio" ejecuta el analizador real
  (`parseFiles` + `buildCfdiAnalysis`, importados de forma diferida)
  sobre un CFDI 4.0 ficticio (Serie A, Folio 7, $1,160.00, IVA 16%
  $160.00, RFC AAA010101AAA). Muestra facturas, serie/folio, total,
  IVA y alertas calculados por el analizador, no valores escritos a
  mano. Nada se envía al servidor.
- **Flujo 1..7 como secciones grandes**: una por herramienta, con su
  icono animado, "Paso N de 7", estado, ficha técnica del catálogo
  (`renderToolTechSheet`, misma fuente que el panel) y enlace
  "Siguiente herramienta" encadenado 1..6 (paso 7 sin siguiente).
  Enlaces "Ver ficha completa" a `/descripcion/<slug>`.
- **Confianza**: sección "Lo que hace, y lo que no hace" con el
  contador del catálogo (2 operativa · 3 revisión local · 1 demo ·
  2 en preparación); las listas salen de `verifies`/`notDoes` del
  catálogo, sin textos duplicados.
- **Reveal** (`src/landing/reveal.js`): `IntersectionObserver` añade
  `is-visible` a `[data-reveal]`; con `prefers-reduced-motion`, sin
  observador o sin JS, todo queda visible (la clase `js-reveal` solo
  se añade cuando el módulo corre).
- Se conservan las tarjetas de producto, el formulario de ruta, el
  aviso educativo, las FAQ y el pie. Sin precios ni botones de compra.

## Iconos animados ("videoframes", `src/landing/tool-icons.js`)

SVG inline con animación CSS ligera, sin vídeos ni librerías nuevas,
decorativos (`aria-hidden`, `data-testid="tool-animated-icon-<id>"`):

| Herramienta | Animación |
|---|---|
| CFDI | documento que se escanea + check que se dibuja |
| Asistente/Nora | chispas que laten + órbita |
| Conciliación | dos flechas que se acercan y encajan |
| Pólizas | balanza que oscila hasta equilibrarse |
| DIOT | filas de tabla que se rellenan |
| Papeles | hojas que se apilan en abanico |
| Nómina | persona + anillo punteado, pulso suave |
| Monitor | escudo + anillo punteado, pulso suave |

Nómina y Monitor usan la variante `en preparación`: sin animación de
flujo, sin check ni éxito, para no prometer lo que no existe.
Con `prefers-reduced-motion` todos quedan estáticos.

## Verificación

- `npm test`: **421/421** (401 previas + 20 nuevas en
  `tests/block8-landing.test.js`: iconos por herramienta, variante en
  preparación, reveal con/sin movimiento reducido, demo real del
  analizador, landing oscura y rutas intactas).
- `npm run build:vercel`: OK; `dist/src/landing/` incluye los tres
  módulos nuevos. Servidor local (puerto 3103, apagado al terminar):
  `/`, `/src/landing/*`, `/brand/nora-idle-3s.mp4`,
  `/descripcion/cfdi` y `/sitemap.xml` devuelven 200.
- Demo verificada en Node contra el analizador real: 1 factura,
  $1,160.00, IVA 16% $160.00, sin alertas.

## No verificado

- Sin pasada visual en navegador real: la landing oscura, el reveal,
  los iconos y la demo se verifican por tests, build y servidor local.
  Conviene revisar en vivo antes de mergear a `main` (los previews de
  rama se cancelan por el Ignored Build Step de Vercel; la revisión
  visual requeriría desplegar la rama en producción vía API, como con
  los Bloques 4–6).
