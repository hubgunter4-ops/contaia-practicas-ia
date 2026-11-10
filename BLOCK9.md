# Bloque 9 — Creador visual de Libro diario

Asistente en 4 pasos para crear asientos de diario a mano, con la balanza
Debe = Haber en vivo y cuentas T. Todo local, en sesión: la confirmación
guarda el borrador en la pestaña, no contabiliza, no exporta y no persiste.

## Decisión de flujo: Paso 4, junto a Pólizas

Libro diario **comparte el Paso 4** con Pólizas sugeridas en vez de
convertirse en Paso 8. Criterio: es la continuación del mismo paso
contable — mismo motor de validación (`validateJournalDraft`), mismo
catálogo de cuentas, mismo origen CFDI — y renumerar el flujo 1..7 habría
roto fichas, rutas y la cadena "Siguiente herramienta" de los Bloques 5 y 6.

- El flujo sigue siendo **1..7 pasos**; el paso 4 agrupa
  "Pólizas sugeridas y Libro diario" (`TOOL_FLOW_STEPS` lo deriva solo).
- Cadena: Pólizas → Libro diario → DIOT.
- Contador: **2 operativa · 4 revisión local · 1 demo · 2 en preparación**
  (9 herramientas; antes 2 · 3 · 1 · 2).

## El asistente (4 pasos)

1. **Origen**: manual, o desde un CFDI analizado en la sesión. Con CFDI,
   la factura sugiere las líneas (emisor → Clientes contra Ventas;
   receptor → Gastos contra Proveedores, igual que las plantillas de
   Pólizas) y el usuario confirma el papel de la empresa.
2. **Líneas**: cuentas del catálogo (101-BANCO, 105-CLIENTES,
   201-PROVEEDORES, 401-VENTAS, 501-GASTOS), lado Cargo/Abono, importe en
   MXN; hasta 10 líneas, mínimo 2.
3. **Revisión**: barra Debe/Haber en vivo (se actualiza al teclear, sin
   re-render completo), errores y advertencias del motor, cuentas T y
   página de diario clásica (fecha, folio, concepto, debe, haber).
4. **Confirmación**: resumen del asiento y botón "Guardar borrador en
   sesión", deshabilitado hasta que el asiento cuadra. Al confirmar se
   guarda en `savedEntries` y el folio avanza (LD-0001, LD-0002…).

## Validación (reutilizada, no duplicada)

- El borrador se forma con `buildJournalDraft` y se valida con
  `validateJournalDraft`, el motor de Pólizas: catálogo, empresa y periodo
  mensual, ≥2 partidas, cuentas imputables, importes exactos positivos en
  centavos y **cargos = abonos por moneda**. El mensaje de desequilibrio
  es el del motor ("La póliza no cuadra en MXN: diferencia …").
- Las advertencias CFDI (el asiento manual no sustituye el ciclo
  PUE/PPD/REP) exigen reconocimiento explícito antes de confirmar.

## Archivos

Nuevos:

- `src/ledger/ledger.js` — lógica pura (totales en centavos, cuentas T,
  prefill CFDI, requisitos por paso, confirmación en sesión).
- `src/ledger/workspace.js` — render + eventos (patrón de Pólizas).
- `src/ledger/island.js` — isla (consume el handoff CFDI, resetea al
  desmontar).
- `src/ledger/ledger.css` — stepper, barra de balanza, cuentas T, página
  de diario, lista de guardados.
- `tests/ledger.test.js` — 12 tests.
- `BLOCK9.md` — este documento.

Modificados:

- `src/tools/catalog.js` — herramienta `ledger` (Paso 4, revisión local,
  ficha completa: partida doble, NIF A-2).
- `src/tools/panel.js` — icono SVG `ledger`, copia del flujo.
- `src/landing/tool-icons.js` — icono animado (libro que se abre, balanza
  que se equilibra; estático con movimiento reducido).
- `src/styles.css` — animaciones `.tool-anim-book` /
  `.tool-anim-balance-ledger`.
- `src/app/source-capabilities.js` — `"ledger"` en `ALLOWED_TARGETS`
  (los pagos siguen siendo solo de Pólizas).
- `src/cfdi/workspace.js` — tercer botón de handoff "Usar en Libro diario".
- `src/main.js` — isla, handoff pendiente, sección `ledger`, hash
  `libro-diario`, menú, `PUBLIC_FEATURES`, `FEATURE_TOOL`, regexes de ruta,
  copias del flujo/nota/FAQ.
- `src/auth/client.js` — `"libro-diario"` en `AUTH_DESTINATIONS`.
- `server.js`, `vercel.json`, `public/manus-routes.json`,
  `public/sitemap.xml` (19 URLs), `public/index.html` (ledger.css).
- Tests actualizados: `block5-flow`, `block6-feature-pages`,
  `block8-landing` (icono en el orden del flujo), `tools-panel`
  (9 herramientas; la lista de conexiones pasa de 8 a 10 filas porque
  Libro diario registra como Pólizas: 5 herramientas × 2 ambientes).

## Verificación

- `npm test`: **436/436** en verde (423 previos + 12 nuevos de Libro
  diario; el resto son ajustes de conteo en tests existentes).
- `npm run build:vercel`: OK; `dist/src/ledger/` contiene los 4 archivos.
- Servidor local (puerto 3000, detenido tras la prueba): `/`,
  `/descripcion/libro-diario`, `/src/ledger/{ledger,workspace,island}.js`,
  `/sitemap.xml`, `/robots.txt` y `/descripcion/cfdi` devuelven **200**;
  la shell servida enlaza `src/ledger/ledger.css`.

## No verificado

- Sin pasada visual en navegador real: el render del asistente (pasos,
  barra, cuentas T, página de diario) y el handoff CFDI → Libro diario
  en vivo no se han comprobado en contaia.site. Conviene revisar el
  próximo despliegue en producción antes de darlo por cerrado.

## Pendiente (fuera de este bloque)

- Persistencia, exportación (XLSX) y contabilización real: la ficha lo
  dice ("Falta: persistencia, exportación y contabilización real").
- El rediseño del registro (opción 2 de la misma petición) sigue en cola.
