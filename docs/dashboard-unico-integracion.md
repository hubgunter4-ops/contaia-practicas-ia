# Dashboard único — integración del funcionamiento real (rama preview)

Rama: `preview/dashboard-unico` · PR #166 (borrador, no fusionar).
Base verificada: main `733a5f27`, ASSET_VERSION 122 → 123 en esta rama.

## Fase 0 — Inventario contra main real

Verificado por API de GitHub contra main (no contra copias locales):
`src/main.js` (5342 líneas), `src/tools/catalog.js` (SHA
`a952d4360c0c000f45c9de5e96878b6c1bf8a888`), `src/tools/workspace.js`,
`src/app/tool-state-store.js`, `src/app/island-manager.js`,
`src/app/island-registry.js`, `src/cfdi/island.js`, `src/app/source-capabilities.js`,
`public/index.html`, `vercel.json`, `scripts/build-site.js`.

### Cómo funciona contaia.site hoy

- La app es un SPA en `src/main.js`. `state.section` decide la vista;
  cada herramienta tiene hash: `#cfdi`, `#nora` (Asistente IA CFDI),
  `#conciliacion`, `#polizas` (Pólizas), `#libro-diario`, `#diot`,
  `#papeles-trabajo`, `#monitor`, `#nomina`, `#tablas-pagos`,
  `#tablas-hibrido` (Creador de Pagos 2.0), `#herramientas`, `#descargas`.
- Cada herramienta es una isla: `mountIsland({ host, islandId, mountId,
  session, bus, capabilities, signal })`, montada por
  `createIslandManager` + `createIslandRegistry` (un solo `import()` por
  isla). Solo se renderiza UNA sección a la vez; al cambiar de sección el
  gestor destruye la isla (`clearSession("route-change")`).
- Estado compartido real: `toolsWorkspace` (perfiles fiscales; la selección
  se persiste en la nube en `tool_states`, clave `"tools"`, con cadena de
  reintentos E–K), `cfdiState.analysis` (la fuente CFDI; el proveedor se
  registra una vez en `main.js` para toda la sesión), `journalState`,
  `ledgerState`, `reconciliationState` (en `main.js`) y
  `tablasHibridoState.pagosSesion` con `nombreSesionPagos` /
  `breadcrumbPagos` (Usuario → RFC → Sesión, sin inventar niveles).
- Guardado: sessionStorage inmediato en cada render + copia en servidor
  (`tool_states`) con debounce de 1 s (`scheduleToolStateSave`) + flush al
  destruir la isla (`flushToolStateSave`, PR #136) en journal, ledger,
  diot, pagos-tabla, hibrido y resto. No hay `beforeunload`: el flush de
  salida es la destrucción de la isla. Por eso cambiar de pestaña NO
  pierde el borrador.
- Nora: sección `advisor` + panel flotante + burbuja; cada isla recibe
  `onAskNora` por capacidades.
- Saltos entre herramientas ya existen en `main.js` (`pendingJournalHandoff`,
  `pendingLedgerHandoff`, `pendingDiotHandoff`, `pendingWorkpapersHandoff`,
  `handleReconciliationSourceHandoff`…): lo confirmado en Conciliación
  llega a Pólizas y la póliza aprobada crea su asiento en Libro.
- Navegación: `data-section` tiene lista blanca SIN pagos/hibrido/payroll;
  esas tres se abren con `data-tool-action` (`pagos-tabla`,
  `tablas-hibrido`, `payroll`; `accounting` → Pólizas, `ledger` → Libro).
- Supabase es solo backend interno por rutas `api/*`; nada sin sesión
  activa. La página estática anterior (`public/dashboard-unico/`, mockup
  con datos ficticios) no usaba nada de esto.

### Ajuste mínimo funcional decidido

Duplicar el cableado (auth, perfiles, handoffs, Nora, estados) en una
página estática aparte exigiría reimplementar gran parte de `main.js` y
divergiría en cada cambio. En su lugar, el tablero es un **modo del SPA
real**: la misma app, las mismas islas, con una barra de contexto y
pestañas Pasos 1–7 persistentes encima del contenido. La página
`/dashboard-unico/` pasa a redirigir a `/#dashboard`.

Consecuencia honesta: NO hay keep-alive con las 11 islas montadas a la
vez — las islas asumen un solo host activo y `destroy()` al salir. El
borrador sobrevive por sessionStorage + flush al destruir, que es el
comportamiento real ya verificado de la app. Montar todo a la vez queda
como trabajo futuro, no como parte de esta integración.

## Qué se integró (Fases 1–3)

- `src/dashboard/dashboard.js`: pestañas Pasos 1–7 con las 11 herramientas
  del catálogo, cada una con el mecanismo de navegación real que le
  corresponde; entrada `#dashboard`; barra Usuario → RFC → Sesión con
  `breadcrumbPagos` (mismos valores del Creador); indicador de guardado
  en vivo (leyendo los guardados pendientes de `tool-state-store`).
- `src/dashboard/dashboard.css`: escritorio (barra fija, pestañas en fila)
  y móvil (≤760 px: contexto apilado, pestañas con scroll horizontal).
- `src/main.js`: `state.dashboardMode`, persistencia en vista y hash
  (`#dashboard`), barra renderizada en `renderView`, salida del modo al
  navegar fuera de Herramientas, re-render de la barra ante
  `contaia:tools-updated`.
- `src/app/tool-state-store.js`: `hasPendingToolStateSaves()` para el
  indicador (Guardando… / Guardado / sin sesión).
- `public/dashboard-unico/index.html`: redirige a `/#dashboard`; se
  eliminó el `app.js` del mockup.
- `ASSET_VERSION` 122 → 123 (cambiaron assets `/src`); test de AV
  actualizado en consecuencia.

## Pendiente (no incluido)

- Keep-alive real (11 islas montadas a la vez): requiere cambiar el ciclo
  de vida de las islas en `main.js`; fuera de alcance aquí.
- Verificación en vivo con sesión real en el preview (la hace el agente
  principal con navegador): subir ZIP en CFDI, cambiar de pestaña y
  comprobar que el borrador sigue; confirmar un candidato en
  Conciliación y verlo en Pólizas; aprobar una póliza y ver su asiento
  en Libro; Monitor como resumen.
- Decisión de pasar a main: solo con la palabra de Manuel; este PR sigue
  en borrador y no se fusiona.
