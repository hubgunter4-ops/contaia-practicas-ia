# Bloque 26 — Tablero Retiros ↔ Complementos de pago en Conciliación

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones` (sobre `f604fc9`, Bloque 25)
- **Pedido del usuario:** crear o integrar una función para relacionar el estado de cuenta con el complemento de pago y hacer la conciliación bancaria de los retiros, con un dashboard bien estructurado.

## Decisión de diseño

Integrar en **Conciliación como un tablero dedicado** ("Retiros ↔ Complementos de pago", segunda pestaña de la vista de resultados), no como herramienta aparte. El flujo de 7 pasos no cambia: Conciliación sigue siendo el Paso 3. La etiqueta sigue siendo **"Revisión local"**.

## Qué se reutilizó

- `src/reconciliation/parser.js` + `matching.js`: la carga del estado de cuenta y `normalizeBankRows` (los retiros son los movimientos normalizados con importe negativo; la convención de signo ya estaba resuelta en el Bloque 4, incluida `debit-positive`).
- `src/reconciliation/decisions.js` (Bloque 21): confirmar/rechazar por fila con motivo opcional, contadores, sessionStorage y la misma clave de fila (`rowNumber`). **Las decisiones son por movimiento bancario y se comparten entre la vista general y el tablero de retiros**: confirmar un retiro en el tablero lo marca confirmado también en la vista general (es el mismo movimiento). El CSV de cada vista exporta solo sus propias filas.
- El parser CFDI ya manejaba los complementos tipo P (`src/cfdi/parser.js:171`): `analysis.pagos` trae una entrada por `DoctoRelacionado`, con `Monto`, `ImpPagado`, `NumParcialidad`, `rfcEmisor`/`rfcReceptor` y `MonedaDR`/`MonedaP`. `src/cfdi/relations.js` ya enriquece cada pago con su factura vinculada (`linkedInvoiceTotal`).
- `bankSourceId` de `src/app/source-capabilities.js` para el handoff a Pólizas (mismo mecanismo que el Bloque 21, con el índice del movimiento en el extracto completo).

## Motor de cruce (`src/reconciliation/withdrawals.js`, puro, todo en centavos)

`groupPaymentComplements(pagos, facturas)` agrupa las entradas planas de `analysis.pagos` por UUID del REP. Cada complemento conserva: UUID, serie-folio, FechaPago, moneda, Monto (de `Pago/Monto`; si falta, la suma de `ImpPagado` de sus documentos, y se marca en la evidencia), RFC emisor (quien cobró) y receptor (quien pagó), forma de pago y sus `DoctoRelacionado` (UUID, serie-folio de la factura vinculada, importe pagado, saldo insoluto, parcialidad). Los complementos sin importe, fecha o moneda válidos se descartan y se cuentan (`invalidComplements`, con aviso en la UI).

`buildWithdrawalRows(movements, analysis, { dateToleranceDays })`:

1. **Retiros** = movimientos normalizados `ready` con importe negativo. Los abonos no aparecen aquí (se revisan en la vista general).
2. **Misma moneda**, nunca se mezclan.
3. **Importe exacto en centavos** como criterio principal (retiro en valor absoluto contra Monto del complemento).
4. **Fecha cercana**: FechaPago dentro de **±3 días** por defecto — la misma ventana que la comparación general, ajustable en el mapeo del paso 02 y visible en el tablero. No es una regla fiscal.
5. **Referencia exacta opcional**: la referencia del movimiento contiene el UUID (primeros 8 caracteres) o la serie-folio del complemento; refuerza el cruce y permite detectar un pago parcial.

El **RFC no es criterio de cruce**: el estado de cuenta no trae RFC. Se muestra como evidencia de dirección (receptor = quien pagó, emisor = quien cobró).

### Estados por fila

| Estado | Cuándo |
|---|---|
| Conciliado | 1 complemento, importe exacto, fecha en ventana |
| Pago parcial | Importe distinto, fecha en ventana y referencia exacta; la evidencia dice cuánto falta o cuánto sobra |
| Diferencia de importe | Importe distinto, fecha en ventana, sin referencia (se muestra el complemento en ventana más cercano en importe) |
| Fuera de fecha | Importe exacto pero FechaPago fuera de ±3 días |
| Ambiguo | Dos o más complementos empatan como mejor candidato, o el mismo complemento es el mejor de dos retiros |
| Sin complemento | Ningún complemento en esa moneda dentro de la ventana |
| Complemento sin retiro | Fila informativa (sin movimiento bancario): un REP sin retiro asociado; no es decidible |

Un retiro muestra su mejor complemento y los demás en "complementos posibles". Un complemento usado por una fila no vuelve a aparecer como "sin retiro".

## El tablero (vista `Retiros ↔ Complementos de pago`)

- **KPIs reales** calculados de los datos cargados: retiros en el periodo, importe total (por moneda, sin mezclar), conciliados, pendientes, sin complemento, complementos sin retiro. Si no hay estado de cuenta o no hay análisis, el tablero **no muestra ceros**: explica qué falta y ofrece el botón al Analizador CFDI y a la carga del estado de cuenta. Si el análisis no trae complementos tipo P, avisa y los retiros quedan como "Sin complemento".
- **Filtros por estado** (todos, conciliados, parciales, sin complemento, diferencia de importe, fuera de fecha, ambiguos, complementos sin retiro).
- **Tabla de cruce**: retiro (fecha, fila, importe, referencia, descripción) · complemento REP (UUID corto, serie-folio, fecha de pago, importe, RFC emisor/receptor, forma de pago) · facturas que paga (UUID + serie-folio + importe + parcialidad + saldo insoluto) · estado y evidencia · decisión (Confirmar/Rechazar con motivo, reutilizando la columna del Bloque 21).
- **Sección aparte**: complementos de pago sin retiro en el banco, con la sugerencia de revisar otra cuenta, otro periodo o un extracto incompleto.
- **Cierre del flujo**: contadores Confirmados/Rechazados/Pendientes, exportación CSV de las decisiones reales del tablero (`conciliacion-retiros-decisiones-<fecha>.csv`, esquema `contaia-reconciliation-withdrawals-v1`) y handoff a Pólizas **solo con los retiros confirmados** (sin confirmados no manda nada y avisa). Decisiones en sessionStorage, como el resto de Conciliación.
- **Advertencia visible en el tablero**: el cruce compara importes, fechas y RFC entre dos fuentes locales; no afirma que un pago sea válido ante el SAT, que el complemento esté vigente ni que la factura esté pagada en su totalidad.

## Ficha

`src/tools/catalog.js` (Conciliación): la descripción y el detalle mencionan el tablero de retiros; se añadió un 4.º paso ("Cruza los retiros con complementos de pago en el tablero de Retiros"); `notDoes` ahora dice "No conecta al banco, no valida pagos ante el SAT ni guarda conciliaciones fuera de la sesión." El `legalBasis` conserva el texto que afirma el test del Bloque 5 y añade el cruce de retiros. El flujo de 7 pasos y los números de paso no cambian.

## Tests

`tests/block26-retiros-dashboard.test.js` (17 tests nuevos): agrupación de DoctoRelacionado, Monto ausente (suma de ImpPagado), complemento inválido descartado, exacto, tolerancia ±3 en el límite (3 días sí, 4 no), fuera de fecha, diferencia de importe, parcial (falta/sobra), sin complemento, complemento sin retiro, monedas sin mezclar, abonos e inválidos excluidos, ambiguo por empate y por doble uso, resumen por moneda, CSV, decisiones + handoff solo-confirmados, render del tablero (pestañas, KPIs, aviso de alcance, botones) y ficha. Se actualizaron dos aserciones de texto de ficha en `tests/block5-flow.test.js` y `tests/tools-panel.test.js`.

Dos fallos encontrados durante el desarrollo y corregidos en el motor (no en los tests): `toCents("")` devolvía 0 en vez de nulo (un REP sin Monto nunca caía en la suma de ImpPagado) y la regla de candidatos era tan estricta que un complemento en ventana con importe distinto nunca aparecía como "diferencia de importe".

## Verificación

- `npm test`: **609/609 en verde** (592 antes del bloque + 17 nuevos).
- `npm run build:vercel`: OK.
- Ningún servidor quedó corriendo.

## Sin verificar en vivo

Todo lo de dentro de la app vive detrás del inicio de sesión: el tablero, los KPIs, los filtros, la confirmación por fila, el CSV y el handoff a Pólizas **no se revisaron en un navegador real**. Queda pendiente desplegar en producción y revisarlo con datos reales del usuario (estado de cuenta + lote CFDI con complementos tipo P).

## Decisiones y límites conocidos

- Las decisiones se comparten entre la vista general y el tablero (misma clave por fila de movimiento). Si eso confunde, una opción futura es separarlas por vista con claves distintas.
- No se implementó la suma de varios complementos contra un solo retiro (dos REP que juntos cubren un retiro): hoy cada retiro casa con un solo complemento; los demás se ven como alternativas.
- La tolerancia ±3 días es la misma de la comparación general; cambiarla en el mapeo afecta a ambas vistas.
- No hay persistencia fuera de la sesión; no hay validación ante el SAT; no hay formato oficial ni presentación.
