# Bloque 5 — Rediseño A+D+E: flujo de trabajo + un solo sistema visual

Fecha: 2026-11-10 · Rama: `muse/actualizaciones` (sobre `6d7b9ae`) · Sin push, sin merge a `main`.

## Qué cambió

### A+D) Orden por flujo de trabajo

El orden de presentación de las 8 herramientas pasa a ser el flujo recomendado:

| Paso | Herramienta | Estado |
| --- | --- | --- |
| 1 | Analizador CFDI (sube tus CFDI) | Listo |
| 2 | Asistente IA CFDI / Pregunta a Nora | Listo |
| 3 | Conciliación bancaria | Revisión local |
| 4 | Pólizas sugeridas | Revisión local |
| 5 | DIOT | Revisión local |
| 6 | Papeles de trabajo IA (demo) | Demo |
| 7 | Nómina y Monitor fiscal | En preparación (no existen como módulo) |

- `src/tools/catalog.js`: `TOOL_DEFINITIONS` reordenado a ese flujo. Cada herramienta
  lleva `flowStep` (1..7; Nómina y Monitor comparten el 7), `legalBasis`, `needs`
  (Qué necesitas), `steps` (pasos 1-2-3), `verifies` (Qué verifica) y `notDoes`
  (Qué NO hace). Nuevos exports: `TOOL_FLOW_STEPS` (7 pasos) y `nextToolInFlow(id)`.
  `TOOL_GROUPS` se conserva exportado por compatibilidad, pero la página ya no
  ordena por grupos.
- `src/tools/panel.js`: la página de Herramientas ya no agrupa por objetivo; muestra
  una cabecera de flujo («Sigue el flujo, paso a paso» + una línea que explica el
  recorrido + lista de los 7 pasos) y una sola rejilla con las 8 tarjetas en orden.
  Cada tarjeta muestra «Paso N de 7», su ficha técnica y un botón
  «Siguiente: <título> →» que abre la siguiente herramienta; las del paso 7 no
  tienen siguiente. El contador sigue siendo
  «2 operativa · 3 revisión local · 1 demo · 2 en preparación».
- `src/main.js`: el desplegable de Herramientas sigue el mismo orden
  (Herramientas → Analizador CFDI → Pregunta a Nora → Conciliación → Pólizas →
  DIOT → Papeles), y la landing pública tiene una sección «Siete pasos, en orden»
  (`renderPublicToolFlow`, generada desde el mismo catálogo) después de los dos
  productos. La navegación inferior móvil no lista herramientas (solo el botón
  «Herramientas»), así que no necesitó cambios.
- Hashes y rutas intactos: `#cfdi`, `#conciliacion`, `#polizas`, `#diot`,
  `#papeles-trabajo`, `#nora`, `#herramientas` y los `data-testid` existentes no cambian.

### Fichas técnicas (sin inventar nada)

| Herramienta | Fundamento legal |
| --- | --- |
| CFDI 4.0 | CFF Arts. 29 y 29-A |
| Asistente IA CFDI | CFF Arts. 29 y 29-A; respuestas locales, revisión humana |
| Conciliación | Compara importe, fecha (±3 días) y referencia; compara el signo cargo/abono; no conecta al banco |
| Pólizas | Partida doble, NIF A-2; cargos = abonos en centavos |
| DIOT | LIVA Art. 32, fracción VIII |
| Papeles de trabajo | Demo con datos ficticios, fórmulas solo visuales |
| Nómina | No existe módulo: no se calculan ni timbran recibos |
| Monitor fiscal | No existe vista ni alertas |

Cada tarjeta añade además «Qué necesitas», pasos 1-2-3, «Qué verifica» y
«Qué NO hace» (p. ej. CFDI no valida ante el SAT; Pólizas no contabiliza;
DIOT no presenta declaraciones; Conciliación no confirma ni guarda).
Se mantienen los avisos de no asesoría y la honestidad de estados.

### E) Un solo sistema visual: Confianza fiscal

- **Nuevo `src/design-tokens.css`** (fuente canónica), importado desde
  `src/styles.css` (`@import`) y enlazado en `public/index.html` antes de las
  demás hojas. Variables `:root`:

  | Token | Valor |
  | --- | --- |
  | `--color-petrol` | `#123B43` |
  | `--color-jade` | `#16866F` |
  | `--color-ivory` | `#F5F4EC` |
  | `--color-sand` | `#E4E6D8` |
  | `--color-coral` | `#E98268` |
  | `--color-amber` | `#D9B84C` |

  Además: derivados (`--color-petrol-deep`, `--color-jade-ink`, `--color-jade-soft`,
  `--color-sand-soft`, `--color-coral-soft`, `--color-amber-soft`, etc.),
  texto/línea (`--color-ink`, `--color-muted`, `--color-text-secondary`,
  `--color-line`, `--color-surface`), tipografía (una sola familia: la que ya
  cargaba el proyecto, Alegreya Sans + DM Mono; **sin fuentes externas nuevas**),
  espaciados, radios, sombras y badges de estado, más alias `--fiscal-*` para
  compatibilidad con las reglas `.app-shell--fiscal` existentes.
- **Badges de estado**: Listo = jade (`#EAF5F0` / `#126A57`); Revisión local =
  amarillo (`#FBF6DF` / `#695516`, borde superior de tarjeta ámbar); Demo = coral
  (`#FBEDE8` / `#883F30`); En preparación = neutro arena/gris (`#F2F4EE` /
  `#587075`).
- **Botones**: primario jade con texto blanco; secundario borde petróleo sobre
  blanco. **Encabezados**: petróleo. **Texto**: petróleo sobre marfil/arena
  (contraste AA verificado por los tests existentes de `island-visual`).
- **Paletas neutralizadas**: en `src/styles.css` el `:root` legado (`--wine`,
  `--gold`, `--paper`, `--ink`, etc.) ahora apunta a los tokens; la variante
  «bosque y lima» de la portada pública y los restos azul oscuro/lavanda de la
  landing (`#171d34`, `#151d2d`, `#5b51c8`, `#aa91ff`) se remapearon a
  petróleo/jade/ámbar. En `src/tools/tools.css` la base editorial cálida y la
  sección «bosque y lima» se remapearon a tokens. En
  `src/app/platform-theme.css` toda la paleta azul marino/azul CFDI
  (`#0b2a55`, `#1266c9`, `#145da8`, `#f3f6fb`, …) se remapeó a
  petróleo/jade/marfil/arena; los nombres internos `--tools-navy`/`--tools-blue`
  se conservan como alias por compatibilidad (ahora resuelven a `#123B43` /
  `#16866F`). Landing y Herramientas comparten el mismo fondo marfil `#F5F4EC`.
- `prefers-reduced-motion` se respeta: no se quitaron los bloques existentes y
  los estilos nuevos (`.tools-card-next`, `.public-flow`) incluyen su variante.
- No se tocó lógica fiscal, cálculos, los P0 del Bloque 4, Turnstile, ni se
  añadieron precios o botones de compra.

### Alcance no cubierto (a propósito)

- Los CSS propios de cada módulo (`src/cfdi/cfdi.css`, `diot`, `journal`,
  `reconciliation`, `workpapers`) conservan acentos locales (p. ej. lima
  `#b2d96d` en CFDI); el shell de esas vistas (cabecera, botones, foco) ya es
  Confianza fiscal vía `platform-theme.css`, pero no se hizo una migración
  línea por línea de esos archivos.
- La tarjeta decorativa «paper-sheet» del hero del curso conserva su aspecto
  de papel; es ilustración, no un fondo de vista.
- Sin pasada visual en navegador real (ver «Cómo probarlo»).

## Tests

- Nuevos: `tests/block5-flow.test.js` — **12 tests**: orden del flujo 1..7,
  encadenamiento de «Siguiente», etiquetas y contador, paso y siguiente en cada
  tarjeta, cabecera de flujo, fundamentos legales y ficha técnica en cada
  tarjeta, límites honestos (qué NO hace) + P0 del Bloque 4 intactos, existencia
  de tokens y su carga, un solo sistema visual sin azul CFDI, landing + menú en
  orden, `prefers-reduced-motion`, hashes/rutas sin cambios.
- Actualizados: `tests/tools-panel.test.js` (orden de iconos según el flujo) y
  `tests/platform-theme.test.js` (valores de paleta ahora fiscales + ausencia de
  azul marino/azul CFDI).
- Resultado: **395/395 en verde** (antes 383/383). `npm run build:vercel` OK
  (`dist/src/design-tokens.css` incluido). Ningún servidor quedó corriendo.

## Cómo probarlo a mano

1. `npm run dev` (o servir `dist/` tras `npm run build:vercel`) y abrir la landing:
   bajo los dos productos debe aparecer «Siete pasos, en orden» con los pasos
   1–7 y sus estados.
2. Iniciar sesión → Herramientas: cabecera «Sigue el flujo, paso a paso»,
   lista de 7 pasos y tarjetas en orden CFDI → Asistente → Conciliación →
   Pólizas → DIOT → Papeles → Nómina → Monitor.
3. En cada tarjeta: «Paso N de 7», badge con su estado (Listo jade, Revisión
   local amarillo, Demo coral, En preparación neutro), ficha técnica con
   fundamento, qué necesitas, pasos 1-2-3, qué verifica y qué NO hace; botón
   «Siguiente: … →» salvo en Nómina y Monitor.
4. Desplegable «Herramientas» de la barra superior: mismo orden, con
   «Pregunta a Nora» en segundo lugar.
5. Comprobar que landing y Herramientas comparten fondo marfil y que no queda
   azul `#145da8` ni fondo oscuro lavanda en ninguna vista.

## Archivos

- Creados: `src/design-tokens.css`, `tests/block5-flow.test.js`, `BLOCK5.md`.
- Modificados: `src/tools/catalog.js`, `src/tools/panel.js`, `src/main.js`,
  `src/styles.css`, `src/tools/tools.css`, `src/app/platform-theme.css`,
  `public/index.html`, `tests/tools-panel.test.js`,
  `tests/platform-theme.test.js`.
