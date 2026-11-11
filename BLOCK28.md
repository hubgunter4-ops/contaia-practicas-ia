# Bloque 28 — Papeles de trabajo, Fase 1 (WP2: motor local + fuentes reales)

Fecha: 2026-11-11. Rama `muse/actualizaciones` (head previo: `e35ab6e`, Bloque 27).
Tests: **638/638** (619 previos + 19 nuevos en `tests/block28-workpapers-phase1.test.js`).
Build: `npm run build:vercel` OK.

## Qué hace este bloque

Papeles de trabajo deja de ser solo una demo ficticia: el tipo **IVA ya es real**.
Con CFDI autorizados en la sesión, construye el papel de IVA con cálculo en
centavos enteros, fórmulas evaluadas y verificadas, procedencia por celda y
confirmación explícita. La demo ficticia se conserva como modo **"Práctica"**
separado, en la misma isla, sin mezclar jamás cifras ficticias con papeles
reales en la misma vista.

Fuera de este bloque (fase 2): exportación XLSX con fórmulas reales, tipos
`audit` y `cash` operacionales, persistencia fuera de la sesión. La etiqueta
del catálogo sigue siendo **"Demo"** hasta la fase 2; el texto de la ficha ya
dice que el IVA es real y que falta el resto.

## Las 5 decisiones aplicadas (aceptadas por el usuario el 2026-11-11)

1. **Cálculo en el navegador** (local-first): motor, fórmulas y reglas corren
   en el cliente; nada se envía a un servidor.
2. **Solo en sesión en fases 1–2**: el libro vive en `sessionStorage`
   (`contaia.workpapers.book.v1`) y expira al cambiar de sesión o de análisis.
   Sin Supabase ahora.
3. **XLSX con fórmulas reales como formato principal**: es la fase 2, no esta.
   Aquí las fórmulas ya se evalúan y verifican en el navegador.
4. **Demo ficticia conservada como modo "Práctica" separado**: mismo
   interruptor de modo en la isla; la demo no toca fuentes reales.
5. **Orden de tipos `vat` → `audit` → `cash`**: solo `vat` es funcional;
   `audit` y `cash` se muestran como "en preparación (fase 2)".

## Arquitectura

```
CFDI (analizador) ──handoff 1 uso / TTL 30 s──▶ broker ──▶ isla Papeles
                                                        │
Análisis en vivo (getAnalysis) ─────────────────────────┘
                                                        ▼
                              sources.js  normalizeCfdiSnapshot (filas en centavos)
                                                        ▼
                              rules.js    applyVatRules (IVA no acreditable, duplicados…)
                                                        ▼
                              engine.js   buildVatSheet (Detalle + Resumen, fórmulas)
                                                        ▼
                              book.js     buildWorkpaperBook (workpaper-book-v1)
                                                        ▼
                              store.js    save/load en sesión (huella + época)
```

Nuevos ficheros en `src/workpapers/`:

| Fichero | Responsabilidad |
|---|---|
| `formulas.js` | Parser/evaluador mínimo y seguro: `SUM`, `+ - * /`, paréntesis, rangos `Hoja!A1:A5`. Sin `eval` ni `Function`, lista blanca. Todo en centavos enteros (BigInt); los literales se tratan como racionales y el resultado se redondea al centavo (mitad hacia arriba). `evaluateFormula` y `verifyCellFormula` (fórmula ↔ total). |
| `sources.js` | `decimalToCents` (parseo como texto, sin float; redondeo solo si cambia el centavo; artefactos de float absorbidos sin aviso), `isValidBusinessRfc`/`normalizeBusinessRfc` (normaliza a mayúsculas), `describeCfdiSnapshot` (periodos, monedas, conteos por tipo, para la pantalla de autorización sin pedir el RFC), `normalizeCfdiSnapshot` (clasifica venta/compra por RFC, excluye duplicados por UUID, tipo E y filas incompletas — nunca rellena con ceros), `fingerprintForSnapshot` (FNV de conteo + UUIDs + totales). |
| `rules.js` | 5 reglas versionadas para `vat`: `vat-rate-split-v1`, `vat-non-creditable-v1`, `vat-duplicate-uuid-v1`, `vat-type-e-v1`, `vat-unclassified-v1`. Estado `applied` siempre; la revisión humana es la confirmación a nivel de papel (un papel confirmado con advertencias queda en `needs_review`, nunca como cerrado). |
| `engine.js` | `buildVatSheet`: una moneda por libro; Detalle con una fila por comprobante (ventas y luego compras; base e IVA por tasa 0/8/16%, columna de IVA no acreditable); Resumen con ventas/compras por tasa, IVA trasladado, IVA acreditable, **IVA neto derivado como trasladado − acreditable, nunca fijo**, y totales. Cada celda del Resumen se verifica fórmula ↔ total; si difiere, advertencia `formula_mismatch` bloqueante. |
| `book.js` | Modelo `workpaper-book-v1`: construir/serializar/parsear, estados `draft` / `needs_review` / `ready`, procedencia por celda (`Resumen!D<row>`), confirmación explícita. |
| `store.js` | Persistencia solo en sesión: guarda el libro con su huella y la época de sesión; al cargar exige época y huella iguales, si no devuelve `null` (sin ceros engañosos). El libro guardado solo contiene agregados y referencias opacas, nunca XML ni extractos. |

Reescritos: `src/workpapers/workspace.js` (dos modos: real por defecto y
Práctica; selector de tipo; autorización explícita con conteo y calidad;
hoja con fórmulas evaluadas y procedencia; confirmación explícita) e
`src/workpapers/island.js` (ahora solicita `getAnalysis` y
`consumeSourceHandoff` reales).

Integración:

- `src/app/source-capabilities.js`: `"workpapers"` en `ALLOWED_TARGETS`;
  `buildCfdiSourceSnapshot` incluye los pagos cuando el destino es `journal`
  o `workpapers` (el papel de caja de la fase 2 los necesitará; el de IVA
  solo usa facturas). El snapshot sigue siendo mínimo (campos permitidos) y
  el XML crudo nunca viaja (`pick` lo elimina; la validación de claves
  prohibidas rechaza explícitamente un snapshot que lo traiga).
- `src/main.js`: `pendingWorkpapersHandoff`, `handleCfdiSourceHandoff("workpapers")`
  (lease de un solo uso, 30 s, `state.section = "workpapers"`),
  `syncWorkpapersIsland` pasa `getAnalysis` y `consumeSourceHandoff` reales.
- `src/cfdi/workspace.js`: cuarto botón en "Usar esta lectura en otra
  herramienta": **"Usar en Papeles"** (`data-cfdi-handoff="workpapers"`).
- `src/tools/catalog.js`: ficha de Papeles actualizada (el IVA ya es real;
  falta XLSX, auditoría, caja y guardar fuera de la sesión). La etiqueta
  sigue en `"demo"` hasta la fase 2.
- `src/workpapers/workpapers.css`: estilos de los componentes nuevos del
  papel real (selector de modo/tipo, autorización, libro, chip de estado,
  listas de advertencias y reglas, tarjeta de confirmación).

Reutilizado sin tocar: `src/journal/money.js` (`formatMinor` para mostrar
centavos), el broker de capacidades (`createSourceCapabilityBroker`,
`buildCfdiSourceSnapshot`, lease de 30 s de un solo uso), `renderToolGuidance`
y `renderToolHeader` para la guía y la cabecera de la isla.

## Reglas de cruce y tolerancias

- **Lado (venta/compra)**: por RFC de la empresa capturado en la
  autorización (12–13 caracteres, se normaliza a mayúsculas). Emisor =
  venta, receptor = compra; si el RFC es emisor y receptor a la vez, o
  ninguno, el comprobante queda **sin clasificar** y no entra a los totales
  (advertencia `vat-unclassified`).
- **Tasas**: 0/8/16% por separado; la base e IVA de cada tasa se suman en
  centavos. Una tasa no soportada en el análisis genera advertencia
  **bloqueante** (`vat-unsupported-rate`) y su IVA no se suma a ningún total.
- **IVA no acreditable**: en compras, si hay IVA pero la base es desconocida
  (`taxBaseKnown` en falso) o todos los `taxObjectCodes` son distintos de
  `"02"`, ese IVA se excluye del IVA acreditable y se muestra en la columna
  de IVA no acreditable del Detalle.
- **Duplicados**: mismo UUID dos veces → se cuenta una sola vez
  (advertencia `vat-duplicate-uuid`).
- **Tipo E (notas de crédito)**: se tratan como ajustes, **no se restan
  automáticamente** de ventas ni compras (advertencia `vat-type-e`).
- **Filas incompletas**: importe faltante o no numérico → se excluyen de los
  totales y se listan aparte; nunca se rellenan con ceros.
- **Periodo**: mes de la fecha del comprobante (`YYYY-MM`); se puede elegir
  un periodo o "Todo el análisis".
- **Moneda**: un papel, una moneda; las filas de otra moneda no se mezclan
  (se excluyen del libro; con otra moneda se construye otro papel).
- **Redondeo**: a centavos, mitad hacia arriba, solo cuando el valor trae
  más de 2 decimales con peso real. No hay tolerancia de diferencia: la
  fórmula evaluada debe coincidir **exacta** con el total mostrado o hay
  advertencia bloqueante.
- **Sin fuentes autorizadas**: estado `unavailable`; no se muestran ceros
  ni totales. Sin selección explícita no se construye nada.
- **Sesión**: el libro se restaura al volver a la isla solo si la época de
  sesión y la huella del análisis coinciden; si no, expira y el estado
  vuelve a `unavailable`.

## Corrección de la demo (cierra P1-2)

`demo-data.js` ya no fija el IVA neto: se deriva como
`outputVat − inputVat` en cada periodo. Valores corregidos:

| Periodo | Trasladado | Acreditable | IVA neto (antes → ahora) |
|---|---|---|---|
| Sep 2026 | $23,230.34 | $12,342.07 | $12,630 → **$10,888.27** |
| Oct 2026 | $25,423.45 | $13,324.14 | $14,172 → **$12,099.31** |
| Ejercicio 2026 | $281,928.28 | $149,257.93 | $153,820 → **$132,670.35** |

Fórmulas de la demo corregidas: la fila de IVA neto era `=B7-B8`, ahora
`=C7-C8` (también en la procedencia `Resumen!F9`). El test de consistencia
fórmula ↔ total está en `tests/block28-workpapers-phase1.test.js`.

## Criterio de aceptación (verificado en Node antes de commitear)

Script: `/tmp/acceptance-block28.mjs` (efímero, no forma parte del repo).
Con un análisis CFDI realista (factura I $1,000 + IVA 16% = $1,160 como
venta, compra $500 + IVA 8% = $540):

1. Handoff de un solo uso desde el analizador; la isla muestra la
   autorización con conteo real (2 comprobantes) sin construir nada ni
   mostrar ceros.
2. El papel `vat` muestra base/IVA/total derivados del snapshot;
   **IVA neto = $160.00 − $40.00 = $120.00 exacto a centavos**; cada fila del
   Resumen verifica fórmula ↔ total y cada total tiene procedencia.
3. Al salir de la isla y volver dentro de la misma sesión, el papel sigue
   ahí (restaurado por huella + época).
4. Al cambiar de sesión, las referencias expiran y el estado vuelve a
   `unavailable` sin ceros engañosos.
5. Una lease expirada muestra "La autorización expiró" y no construye nada.

## Tests

`tests/block28-workpapers-phase1.test.js` (19 tests): fórmulas (SUM, rangos,
aritmética, lista blanca, fórmula ≠ total), fuentes (redondeo a centavos,
RFC, descripción sin RFC, clasificación/duplicados/notas/incompletos),
reglas (IVA no acreditable, tasa no soportada bloqueante), motor (caso de
aceptación, IVA 0%, monedas sin mezclar, `sin_filas`, IVA no acreditable
fuera del acreditable), libro y tienda (serialización `workpaper-book-v1`,
estados draft/needs_review/ready, expiración por sesión), handoff
(destino permitido, pagos incluidos, rechazo de XML crudo, lease de un solo
uso y expiración al cambiar de sesión), y consistencia de la demo corregida
en los 3 periodos.

Tests actualizados por la reescritura: `tests/workpapers-demo.test.js`
(modo Práctica explícito + nueva forma del estado), `tests/tool-guidance.test.js`
(modo Práctica explícito), `tests/block5-flow.test.js` (nuevo `legalBasis` y
`notDoes` de Papeles), `tests/e2e/workpapers-island.spec.js` (clic a modo
Práctica tras montar; estado esperado tras destruir con la nueva forma).

## Qué queda sin verificar visualmente

Todo lo que vive dentro de la app está detrás de inicio de sesión: el panel
de autorización, la hoja del papel real, la procedencia, la confirmación y
el botón "Usar en Papeles" del analizador no se revisaron en navegador.
Queda pendiente probarlo en vivo con datos reales (CFDI con IVA 8% y 16%,
tipo E y duplicados) y con la cuenta del usuario.

## Pendiente (fase 2)

Exportador XLSX con fórmulas reales (6 hojas), tipos `audit` y `cash`
operacionales, persistencia en sesión del papel ya construido (existe) y
cambio de etiqueta a `local-review` cuando existan exportación + cierre de
flujo. Fase 3 (solo si se pide): persistencia en Supabase.
