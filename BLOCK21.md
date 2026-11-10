# Bloque 21 — Conciliación: confirmar, rechazar y exportar (P1-6 + P1-9)

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones` (sobre `6a2b4e6`, Bloque 20)
- **Auditoría:** `AUDIT_TOOLS.md` §2.4 y §5 (P1-6, P1-9)

## Problema

Conciliación era solo un visor: las sugerencias se podían mirar pero no
cerrar. No había forma de confirmar ni rechazar una candidata, no se
exportaba nada, y el pase a Pólizas mandaba **todos** los movimientos sin
filtrar (filas inválidas o sin candidato llegaban como "revisadas").

## Qué cambió

### Decisión por fila

Cada movimiento con candidato (sugerido, diferencia o ambiguo) tiene
botones **Confirmar** y **Rechazar** en una nueva columna "Decisión" de la
tabla. Una vez decidida, la fila muestra la insignia (Confirmado /
Rechazado), un campo de **motivo opcional** (máx. 200 caracteres) y un
botón "Quitar decisión". Las filas sin candidato (sin coincidencia o con
datos inválidos) no se pueden decidir y muestran "Sin candidato para
decidir".

### Contadores

El resumen suma una segunda fila de tarjetas: **Confirmados /
Rechazados / Pendientes de decidir** (solo sobre filas con candidato).
Se actualiza al decidir. El botón de pase muestra el número:
"Usar movimientos confirmados en Pólizas (n)".

### Exportación CSV

Botón "Descargar decisiones (CSV)" junto al pase. Descarga un CSV real
con **cada movimiento analizado**: fila, fecha, importe en decimal,
moneda, referencia, descripción, resultado de la sugerencia, estado de
revisión (Confirmado / Rechazado / Pendiente), candidato CFDI emparejado
(`Factura · A-100`) y motivo. Solo contiene lo que está en la sesión; no
se inventa ningún dato. Las celdas con comas, comillas o saltos se
escapan como en el exportador de DIOT.

### Handoff a Pólizas corregido (P1-9)

Al pasar a Pólizas, viajan **solo los movimientos confirmados**. Los ids
se calculan con la misma función que usa el snapshot de fuentes
(`bankSourceId`, ahora exportada desde `src/app/source-capabilities.js`),
así que el broker los valida como subconjunto de las fuentes disponibles.
Si no hay ningún confirmado, **no se manda nada** y aparece el aviso en
la interfaz: "Confirma al menos un movimiento para pasarlo a Pólizas".

### Persistencia en sesión

Las decisiones se guardan en `sessionStorage`
(`contaia.reconciliation.decisions.v1`) y sobreviven a navegar dentro de
la sección y a recargar la pestaña: tras recargar, se vuelve a cargar el
mismo archivo y al regenerar con los mismos datos las decisiones
reaparecen. La restauración exige la **huella exacta** de la comparación
(archivo, fila de encabezado, mapeo y ajustes): si cualquiera cambia,
las decisiones guardadas no se reutilizan, porque los candidatos pueden
ser distintos. Cambiar el mapeo o los ajustes limpia las decisiones de
la comparación en curso.

## Qué NO cambió

- La lógica de matching y el parseo no se tocaron: las sugerencias son
  las mismas de antes.
- La etiqueta sigue siendo **"Revisión local"**. La persistencia en
  sesión no es persistencia permanente: al cerrar la pestaña las
  decisiones se pierden, y Pólizas sigue sin contabilizar.
- El texto honesto se actualizó en el catálogo y en la landing:
  "Ya puedes: cargar, mapear y revisar sugerencias, confirmar o rechazar
  cada candidata y descargar las decisiones en CSV. Falta: guardar fuera
  de la sesión." / "No conecta al banco ni guarda conciliaciones fuera
  de la sesión."

## Archivos

- **Nuevo:** `src/reconciliation/decisions.js` (puro, sin DOM: estado,
  resumen, CSV, huella, sessionStorage, ids confirmados),
  `tests/block21-reconciliation-decisions.test.js` (6 tests).
- **Modificados:** `src/reconciliation/workspace.js` (columna Decisión,
  contadores, exportar, handoff con confirmados, persistencia),
  `src/reconciliation/reconciliation.css` (botones, insignias, motivo,
  tarjetas de decisión; la tabla pasa a 7 columnas),
  `src/app/source-capabilities.js` (`bankSourceId` exportada y usada por
  el snapshot), `src/tools/catalog.js` (texto honesto),
  `src/main.js` (nota y bullets de la ficha de conciliación),
  `tests/block5-flow.test.js` y `tests/tools-panel.test.js` (afirmaciones
  del texto viejo actualizadas).

## Verificación

- `npm test`: **544/544** (538 previas + 6 nuevas).
- `npm run build:vercel`: OK; `dist/src/reconciliation/decisions.js`
  presente.
- Servidor local: `/` 200, `/src/reconciliation/decisions.js` 200.
- Sin pasada visual en navegador real.

## Qué falta aún en Conciliación (según la auditoría)

- **Persistencia fuera de la sesión** (IndexedDB/Supabase): hoy todo se
  pierde al cerrar la pestaña. Es, junto con el cierre del flujo, lo que
  separa "Revisión local" de "Listo" (`TODO.md:127`).
- **P1-4 (compartido con Pólizas/DIOT):** entrar directo a Pólizas
  muestra la vista vacía; el handoff sigue siendo de un solo uso con
  lease de 30 s.
- **P2-8:** solo coincidencia exacta (sin parciales ni referencia
  difusa); `.xls` sin cobertura de tests; el parser hace `trim()` a cada
  campo; cambiar la fila de encabezado resetea el mapeo.
- **P2-3/P2-5 (CFDI, fuera de este bloque):** `estimatedTax` es código
  muerto y el historial descarga el JSONB completo.
- El módulo sigue sin distinguir factura emitida de recibida por RFC
  (P0-1 ya compara el signo, pero el rol emisor/receptor queda
  pendiente).
