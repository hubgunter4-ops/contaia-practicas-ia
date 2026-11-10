# Bloque 4: P0 de Conciliación y CFDI + etiquetas honestas

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones` (sobre `e1f8643`, Bloque 3)
- **Origen:** `AUDIT_TOOLS.md` (P0-1, P0-2 y la contradicción de etiquetas; ese informe queda sin commitear en el working tree como referencia).

## P0-1 · Conciliación: el signo ya se compara

- `src/reconciliation/matching.js`: cada candidato CFDI lleva ahora `expectedSign: 1` y `directionLabel` ("Importe por cobrar · abono esperado (+)"). Un movimiento cargo (−) contra una factura de igual importe ya no se sugiere: el resultado baja a `difference` con la evidencia "Sentido contrario: movimiento cargo (−) · …; no se sugiere como match". Un abono (+) sí se sugiere. La evidencia muestra el sentido en cada fila en vez de "Sentido cargo/abono pendiente de revisión manual", y `renderCandidate` muestra el sentido del candidato.
- `src/reconciliation/workspace.js`: textos actualizados (la convención del signo ahora dice que se compara; la nota de revisión lo refleja).
- **Límite honesto:** el módulo no conoce el RFC del perfil fiscal, así que no distingue una factura emitida (cobro, abono esperado) de una recibida (pago, cargo esperado). La convención adoptada es: el total CFDI es un importe por cobrar. El contraste por rol emisor/receptor contra el RFC del perfil queda como trabajo futuro; no se finge que exista.

## P0-2 · CFDI: versión 4.0 exigida e IVA 8%

- `src/cfdi/parser.js`: `parsearXML` rechaza cualquier comprobante cuya `Version` no sea `"4.0"` con el error "Este comprobante es versión X, solo se admite CFDI 4.0." (sin versión: "versión sin versión"). `summarizeIvaTransfers` suma la rama 0.08 (`baseIva8`, `iva8`, `taxRates: "8"`, `taxBaseKnown.eight`) y registra tasas de IVA no contempladas en `unsupportedTaxRates` (por ejemplo `["10%"]`). Conceptos y pagos (TrasladoDR) también desglosan el 8%.
- `src/cfdi/analysis.js`: el reporte por moneda agrega el 8% (`eightRateInvoices`, `baseIva8`, `iva8`) y `buildCfdiAnalysis` emite la alerta `tax_rate_unsupported` (con las tasas y el conteo) cuando algún comprobante trae una tasa no contemplada.
- `src/cfdi/exporter.js` y `src/cfdi/workspace.js`: el XLSX gana las columnas Base/IVA 8% y Tasa 8% (Comprobantes pasa de 20 a 23 columnas) y una fila "IVA 8% · base" en Impuestos cuando hay comprobantes al 8%; la vista muestra los bloques de IVA 8% solo cuando existen.
- **DIOT no se rompe:** `src/diot/sources.js` suma `iva16 + iva8` como IVA trasladado (antes solo `iva16`, así que un CFDI al 8% llegaba con IVA en cero) y la advertencia de IVA positivo usa la misma suma.
- **Pólizas no se rompe:** `src/journal/journal-events.js` (`validateVatDetail`) acepta la tasa 0.08 y verifica base × 8% a centavos; antes la marcaba como "Factor o tasa IVA no soportado".
- `src/app/source-capabilities.js`: la lista de campos permitidos del snapshot incluye `baseIva8`, `iva8` y `unsupportedTaxRates`, para que el handoff CFDI → Pólizas/DIOT no los elimine.

## Etiquetas: "Revisión local"

- Nuevo estado `local-review` ("Revisión local", clase `is-local-review`) en `src/tools/catalog.js`, con estilo propio en `src/tools/tools.css`.
- Pólizas sugeridas, Conciliación bancaria y DIOT pasan de `preparation` a `local-review`. Su detalle dice en una línea qué sí funciona y qué falta:
  - Pólizas: "Ya puedes: generar borradores y auditar el ciclo CFDI en esta sesión. Falta: contabilizar, exportar pólizas y guardar."
  - Conciliación: "Ya puedes: cargar, mapear y revisar sugerencias. Falta: confirmar, exportar y guardar."
  - DIOT: "Ya puedes: preparar en 5 pasos y descargar el archivo de revisión. Falta: formato oficial y presentación ante el SAT."
- Nómina y Monitor fiscal se quedan en "En preparación" (no existe módulo) y su botón pasa de "Registrar pendiente" a "Registrar conexión pendiente" (sigue abriendo el formulario de conexión; ahora lo dice).
- `src/tools/panel.js`: el conteo es ahora "2 operativa · 3 revisión local · 1 demo · 2 en preparación" (antes "2 operativa · 1 demo · 5 en preparación").
- `README.md`, `src/legal/legal-pages.js` (Términos) y la landing en `src/main.js` dicen lo mismo que la página.
- `src/tools/ToolsPanel.jsx` eliminado: era código muerto (nadie lo importaba) y contaba distinto ("en preparación" agrupaba demo + preparación). Verificado con grep: ningún import ni test lo referencia.

## Skeletons en los hosts de isla vacíos

- `src/main.js`: los hosts de conciliación, pólizas, DIOT y papeles ya no son `<div>` vacíos; muestran `skeletonTable()` (conciliación, pólizas) y `skeletonModuleList()` (DIOT, papeles) hasta que la isla monta, como ya hacían CFDI y aprendizaje. Es el arreglo del pantallazo en blanco del video.

## Verificación

- `npm test`: **383/383** (374 previas + 9 nuevas: 2 de conciliación + 1 de sentido actualizado, 4 de parser CFDI, 1 de DIOT al 8%, 1 de pólizas al 8%, 1 de panel/etiquetas). Se actualizaron 3 expectativas viejas de forma (análisis por moneda con los campos 8%, autofiltro del XLSX `A1:T2` → `A1:W2`, columna Total del XLSX 16 → 18).
- `npm run build:vercel`: OK.
- Ningún servidor corriendo al terminar.

## Cómo probarlo a mano

1. Conciliación: carga un extracto con un cargo de −$1.250 y una factura A-100 de $1.250: la fila debe quedar como "Diferencia" con la evidencia de sentido contrario; con un abono de +$1.250 debe quedar como sugerencia.
2. CFDI: sube un XML 3.3: debe fallar con "Este comprobante es versión 3.3, solo se admite CFDI 4.0." Sube uno 4.0 al 8%: el resumen debe mostrar base e IVA 8%; uno con tasa 10% debe mostrar la alerta de tasa no soportada.
3. Herramientas: las tarjetas de Pólizas, Conciliación y DIOT dicen "Revisión local" con su línea de qué falta; Nómina y Monitor siguen en "En preparación" con el botón "Registrar conexión pendiente"; el contador dice "2 operativa · 3 revisión local · 1 demo · 2 en preparación".
4. Abrir #polizas, #conciliacion, #diot y #papeles-trabajo ya no muestra pantalla en blanco: aparece el skeleton hasta montar la isla.

## No verificado

- Render en navegador real (sin Chromium/Playwright en este entorno): los skeletons de isla y las etiquetas se verifican por tests y build, no visualmente. Conviene revisar el preview de la rama antes de mergear.
