# Bloque 23 — DIOT: proveedor global reconocible, entrada directa y consistencia de exportación

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones` (sobre `a26d058`, Bloque 22)
- **Alcance:** P1-8 + P1-4 solo para DIOT + P2-6 consistencia (AUDIT_TOOLS.md §5). El Bloque 4 ya sumó iva16 + iva8 en DIOT, así que esa parte de P2-6 no se toca.

## P1-8 — Una fila de proveedor global ya no bloquea la descarga para siempre

- La fila global llevaba un error incondicional `global_not_determinable` (`src/diot/validation.js`). Ahora tiene vía de reconocimiento explícito:
  - Cada fila global muestra un checkbox en Clasificación: "Confirmo que esta operación es de proveedor global, que el periodo está completo para esta facilidad y que su base respeta los límites (10% del periodo y $50,000.00 MXN por proveedor)." (`data-diot-global-ack`, `src/diot/workspace.js`, estilo `.diot-global-ack` en `src/diot/diot.css`).
  - El reconocimiento se guarda como override por fila (`globalAcknowledged`) en `recordFromSource`, igual que la exclusión o los importes.
  - Sin reconocimiento, la fila sigue bloqueando la descarga con el mismo código de antes.
- Con reconocimiento, se verifican los límites de la regla (`schema.globalRule`):
  - **Por proveedor:** la base de la fila no puede superar $50,000.00 MXN (`global_limit_exceeded`, con el importe y el límite en el mensaje).
  - **Participación en el periodo:** el total de proveedor global reconocido no puede superar el 10% del total de bases incluidas (`global_share_exceeded`, con ambos totales en el mensaje).
  - En otra moneda el límite no es verificable y la fila sigue bloqueada (`global_limit_unverifiable`).
- La lógica de límites vive una sola vez en `checkGlobalLimits()` (`src/diot/aggregator.js`) y la usan tanto la validación como `summarizeGlobalEligibility()`, que ahora distingue `none`, `not_determinable`, `over_limit` y `acknowledged`. La tarjeta "Proveedor global · revisión separada" del paso Revisar muestra el mensaje según ese estado y aclara que los límites se verifican solo en filas con reconocimiento explícito.

## P1-4 (solo DIOT) — Entrar directo ya ve el análisis CFDI vivo

- `src/main.js` (`syncDiotIsland`) pasa `getAnalysis: () => cfdiState.analysis` en las capacidades, igual que Conciliación (Bloque 21) y Pólizas (Bloque 22). `src/diot/island.js` lo usa en cada render: `renderDiotWorkspace({ analysis: getAnalysis() })`.
- `renderDiotWorkspace` prefiere el análisis vivo cuando existe y usa el handoff como respaldo cuando no hay análisis vivo (`analysis || diotState.handoffAnalysis`). El handoff de un solo uso sigue funcionando y sigue mostrando su aviso.
- La vista vacía mantiene su aviso con el botón "Abrir Analizador CFDI": solo aparece cuando de verdad no hay análisis en la sesión.

## P2-6 — Consistencia de exportación, agrupación, identidad y fecha

- **Mismo filtro en CSV y JSON:** `buildDiotReviewJson` (`src/diot/exporter.js`) ya no incluye las filas excluidas; filtra igual que el CSV. El JSON conserva `excludedCount` para trazabilidad.
- **Agrupación sin calidad:** `groupKey` (`src/diot/aggregator.js`) ya no incluye `quality`. Dos filas iguales con distinta calidad se agrupan juntas; la calidad queda como bandera por registro (la del primer registro del grupo).
- **`sourceId` estable por UUID:** `src/diot/sources.js` deriva el id del UUID del CFDI (`diot-cfdi:<uuid>`); ya no lleva el índice post-filtro, así que el mismo CFDI conserva su id aunque cambie el filtro o el orden. Sin UUID usa serie/folio + fecha. Dos CFDI con el mismo UUID se desambiguan con serie/folio + fecha y siguen marcados como duplicados.
- **Fecha dentro del periodo:** la validación añade `date_outside_period` cuando la fecha del CFDI no cae dentro del periodo declarado. Sin fecha no se verifica (no se inventa).
- **Pagos:** DIOT no incluye pagos y así se queda. Decisión documentada: la DIOT de revisión se prepara desde facturas I/E; los complementos de pago no aportan base ni IVA trasladado a las operaciones con terceros y su inclusión cambiaría el alcance del esquema local `diot-review-cfdi-v1`. No se implementaron pagos en DIOT.

## Texto honesto

- Ficha de DIOT (`src/tools/catalog.js`): "Ya puedes: preparar en 5 pasos, reconocer proveedor global dentro de límites y descargar el archivo de revisión. Falta: formato oficial y presentación ante el SAT." La etiqueta sigue en "Revisión local".

## Qué sigue faltando en DIOT (según la auditoría)

- Persistencia fuera de la sesión: al salir de la sección se pierde todo; es lo que separa "Revisión local" de "Listo".
- Formato oficial del SAT y presentación: el esquema local `diot-review-cfdi-v1` sigue sin ser compatible y la descarga lo sigue diciendo.
- P2-6 no tocado aquí: el IVA solo iva16 ya se resolvió en el Bloque 4 (iva16 + iva8); queda pendiente decidir si DIOT incluye pagos (decisión tomada: no, ver arriba).

## Verificación

- `npm test`: **567/567** (553 previas + 14 nuevas: fila global sin reconocimiento bloquea, con reconocimiento y dentro de límites permite descargar, fuera de límite por proveedor bloquea con motivo, total global por encima del 10% bloquea con motivo, límites calculados sobre filas incluidas y reconocidas, CSV y JSON excluyen las mismas filas, agrupar no fragmenta por calidad, sourceId estable por UUID, duplicados con mismo UUID quedan distintos, fecha fuera de periodo da error, entrada directa con análisis vivo muestra fuentes, sin análisis la vista vacía enlaza a CFDI, handoff como respaldo y vivo manda, checkbox de reconocimiento visible en clasificación).
- `npm run build:vercel`: OK.
- Servidor local: `/`, `/src/diot/workspace.js`, `/src/diot/island.js`, `/descripcion/diot` → 200. Ningún servidor quedó corriendo.

## No verificado

- Sin pasada visual en navegador real: marcar el reconocimiento de proveedor global en una fila y descargar, y entrar directo a DIOT con un análisis vivo conviene revisarlos en vivo tras el despliegue.
