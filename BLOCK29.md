# Bloque 29 — Monitor fiscal (MVP honesto)

## Qué se hizo

### 0. Arreglo previo: ficha de Papeles de trabajo

Hallazgo de la revisión en vivo del Bloque 28: la ficha pública de Papeles
(`/descripcion/papeles-trabajo`) tenía el encabezado y la tarjeta
"Privacidad y alcance" con el texto viejo de demo ("una demo para explorar",
"no consulta fuentes reales"), contradiciendo su propia ficha técnica
actualizada. Se actualizaron ambos en `PUBLIC_FEATURES` (`src/main.js`):

- Título: "Papeles de trabajo: el papel de IVA ya es real."
- Resumen: el papel de IVA se construye con CFDI autorizados, con cálculo en
  centavos y procedencia por celda; la demo ficticia sigue disponible solo
  como modo «Práctica».
- Nota: "Papel local en sesión: no genera archivos, no guarda fuera de la
  sesión ni contabiliza. Falta: exportación XLSX, tipos auditoría y caja."

No se cambió nada más de Papeles.

### 1. Monitor fiscal MVP (nuevo módulo `src/monitor/`)

Vista operativa de solo lectura, Paso 7 (compartido con Nómina, que sigue sin
existir). Agrega señales **reales** de esta sesión, sin inventar ninguna.

**Arquitectura — por qué un almacén de señales.** Cada isla resetea su estado
al desmontarse (`disposeCfdiIsland()` → `resetCfdiWorkspace()`, y lo mismo en
journal, diot, reconciliation y workpapers), así que el Monitor no puede leer
el estado en vivo de las demás herramientas tras navegar. La solución:

- `src/monitor/signals.js` — almacén en `sessionStorage`
  (`contaia.monitor.signals.v1`, con fallback en memoria en Node). Cada
  herramienta registra su señal al abandonar su vista, en el `destroy` de su
  isla, **antes** de que `scope.run` limpie el estado. Un payload `null` no
  toca nada (la fuente no tenía datos y no se borra lo anterior). Al cerrar
  sesión o cambiar de cuenta, `clearAllMonitorSignals()` borra todo (llamado
  desde el handler `contaia:auth-updated` en `src/main.js`). Las islas NO
  registran cuando la razón es `auth-signout` o `session-change`
  (`shouldRecordMonitorSignals`). El registro está en `try/catch`: el Monitor
  nunca debe romper la navegación.
- `src/monitor/aggregator.js` — agregador puro: convierte las señales en una
  lista única de alertas con severidad y origen, agrupa repetidas por
  código+severidad, ordena por severidad, y calcula los vencimientos del
  calendario fiscal general (mismas reglas que `data/feed.json`).

**Señales que agrega (de dónde sale cada una):**

| Origen | Colector | Señal |
|---|---|---|
| CFDI | `collectCfdiMonitorSignals()` (`src/cfdi/workspace.js`) | `analysis.summary.alerts` del último análisis: `tax_rate_unsupported`, `amount_missing`, `duplicate_uuid`, `payment_without_invoice`, `payment_balance_difference`, `payment_exceeds_invoice`, `estimated_tax_unmatched`, `payment_tax_missing`, con su severidad (`caution` se muestra como "Revisar"). Se borra al pulsar "Retirar resultado" (`[data-cfdi-reset]`). |
| Pólizas | `collectJournalMonitorSignals()` (`src/journal/workspace.js`) | Hallazgos **abiertos** de `buildAuditView("global")` (`src/journal/audit-engine.js`): `code`, `severity` (`blocking`/`high`/`review`/`info`), `message` y `recommendedAction`. Sin fuentes, `audit.status === "empty"` → null. |
| Conciliación | `collectReconciliationMonitorSignals()` (`src/reconciliation/workspace.js`) | Pendientes de decidir de `summarizeDecisions`: movimientos generales y retiros del tablero (`withdrawalRows` con `kind === "withdrawal"`). Se borra al retirar el extracto (`[data-recon-clear-file]`). |
| DIOT | `collectDiotMonitorSignals()` (`src/diot/workspace.js`) | Errores y advertencias de `validateDiotPreparation` sobre las fuentes seleccionadas: filas que impiden la descarga (`rfc_missing`, `global_limit_exceeded`, …) como bloqueantes y advertencias (`derived_amount`, …) como "Revisar". Sin fuentes seleccionadas → null. |
| Papeles | `collectWorkpapersMonitorSignals()` (`src/workpapers/workspace.js`) | Advertencias del papel real (`book.warnings`: `id`, `severity`, `message`). La demo del modo "Práctica" no genera señales: es ficticia. Sin papel → null. |

**Vencimientos.** Reglas genéricas del calendario fiscal (sin inventar fechas
ni comunicados del SAT): declaración mensual y DIOT el día 17 del mes
siguiente; anual de morales 31 de marzo; anual de físicas 30 de abril;
aguinaldo 20 de diciembre; PTU morales 31 de mayo; PTU físicas 30 de junio.
Se muestra el próximo vencimiento de cada regla, ordenado por fecha, con los
días que faltan ("Hoy" si es hoy). Nota visible: si el día cae en día inhábil,
la fecha se recorre al siguiente día hábil; verificar en el portal del SAT.

**La vista** (`src/monitor/workspace.js` + `src/monitor/island.js` +
`src/monitor/monitor.css`):

- Cabecera con `renderToolHeader` (PASO 7 · REVISIÓN LOCAL) y
  `renderToolGuidance` con la advertencia visible: no valida ante el SAT, no
  presenta declaraciones, no contabiliza y no guarda fuera de la sesión.
- Tablero de contadores por severidad (Bloqueantes / Alta / A revisar /
  Informativas) + vencimientos próximos (30 días).
- Filtros por severidad y origen + botón **Actualizar** (relee las señales de
  la sesión).
- Lista de alertas: severidad, origen, título, descripción en lenguaje claro,
  contador (× N), fecha de registro y botón "Abrir en <herramienta>".
- Sección de vencimientos y sección "Fuentes de esta sesión" (qué tiene datos,
  qué está vacío y qué falta cargar).
- **Sin datos: muestra "Sin datos"** y explica qué cargar; no hay alertas
  falsas ni ceros engañosos. Los vencimientos se muestran siempre (son reglas
  del calendario, no datos).

**Integración.** Isla nueva con el contrato real del `IslandManager`
(`mountIsland({ host, islandId, session, signal, capabilities })` →
`{ update, destroy, sessionEpoch }`, mismo patrón que Papeles). El `bind` usa
delegación en el host vía `cleanupScope.addEventListener` (los listeners
directos se perderían al re-renderizar con `innerHTML`). En `src/main.js`:
registro `monitorIslandRegistry` + `syncMonitorIsland()`, host
`[data-monitor-island-host]`, sección en `RESTORABLE_SECTIONS` y `VIEW_HASHES`
(hash `#monitor`), listas de secciones (topbar, menú, nav móvil, `pageLabel`,
`tutorPanel`, tema fiscal), rama `data-tool-action="monitor"` y limpieza en
cierre de sesión. CSS enlazado en `public/index.html` (antes de
`island-frame.css`).

**Catálogo y textos.** `src/tools/catalog.js`: Monitor pasa a
`availability: "local-review"`, `section: "monitor"`, `appHash: "monitor"`,
`actionLabel: "Abrir Monitor"`, con línea "Ya puedes / Falta", pasos reales,
`verifies` y `notDoes` honestos. El contador queda en
"2 operativa · 5 revisión local · 1 demo · 1 en preparación". La landing y el
FAQ ya no dicen que Monitor "no existe": ahora dicen que muestra alertas y
vencimientos reales en sesión y que **Nómina** sigue en preparación.
`TOOL_ANIMATED_ICON_PREPARATION_IDS` queda en `["payroll"]`. El distintivo del
Paso 7 en el panel ahora muestra las disponibilidades mezcladas
("En preparación · Revisión local") en vez de tomar solo la primera
herramienta (`src/tools/panel.js`).

## Qué NO hace

- No valida ante el SAT, no presenta declaraciones, no contabiliza, no
  modifica pólizas ni CFDI.
- No inventa alertas: sin datos cargados muestra "Sin datos".
- No guarda fuera de la sesión: todo vive en `sessionStorage` y se borra al
  cerrar sesión o cambiar de cuenta.
- No consume handoffs CFDI (no es un destino de `handleCfdiSourceHandoff`).
- No toca Nómina: sigue en preparación, sin módulo.

## Decisiones

- **Señales al salir, no en vivo.** Por el reseteo de estado al desmontar
  cada isla, cada herramienta registra su señal al destruirse, antes de
  limpiar el estado. El Monitor lee el almacén en cada render y el botón
  "Actualizar" permite releerlo.
- **El RFC no es criterio de nada aquí.** El Monitor solo agrega señales que
  ya existen; no cruza datos ni re-identifica contribuyentes.
- **Los vencimientos son reglas genéricas**, no fechas del SAT: las mismas del
  feed (`data/feed.json`), con la advertencia de verificar en el portal.
- **La demo de Papeles no genera señales.** Solo el papel real aporta
  advertencias; lo ficticio no se mezcla con lo real.

## Tests

- `tests/block29-monitor.test.js` (19 pruebas nuevas): cada fuente aporta sus
  alertas con severidad; agrupación de repetidas; estado vacío sin datos; el
  resumen por severidad y origen; vencimientos derivados de las reglas (con
  fechas exactas desde 2026-11-11 y el caso borde del 31 de marzo); el almacén
  de señales (registrar/leer/borrar por fuente, `null` no toca nada,
  razones de registro); la vista con y sin datos; el catálogo en revisión
  local; la landing y la ficha de Papeles actualizadas; el montaje real de la
  isla con un host falso (montar, re-render por delegación, filtro, destruir
  limpio).
- Tests actualizados que afirmaban que Monitor estaba en preparación:
  `tests/block5-flow.test.js` (contador, flujo, ficha técnica, hashes),
  `tests/tools-panel.test.js` (disponibilidad, contador, nombre del test),
  `tests/block6-feature-pages.test.js` (ficha de Nómina sola + ficha nueva de
  Monitor), `tests/block8-landing.test.js` (ids en preparación),
  `tests/ledger.test.js` (contador "5 revisión local").
- **Total: 657/657 en verde.** `npm run build:vercel` OK; los 5 archivos de
  `src/monitor/` están en `dist/`.
- Verificación extra en Node (fuera de la suite): los 5 colectores cargan y
  devuelven `null` sin datos; el de CFDI extrae las alertas reales de un
  `buildCfdiAnalysis` (UUID duplicado, importe faltante, impuestos de
  complemento faltantes) con su severidad.

## Sin verificar visualmente

- Todo lo de dentro de la app vive detrás de login: la vista del Monitor, sus
  contadores, filtros y botones no se han visto en el navegador. La isla se
  probó en Node con un host falso (montaje, render, delegación, destrucción),
  no en el navegador real.
- No se ha probado con datos reales el recorrido completo (analizar CFDI →
  navegar al Monitor → ver la alerta registrada), ni con las cinco fuentes a
  la vez.
- La landing, la ficha `/descripcion/monitor` y el panel de Herramientas con
  el nuevo contador quedan pendientes de revisión visual en vivo tras el
  despliegue.
