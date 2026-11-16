# Bloque 37: el análisis CFDI y la sesión persisten al cambiar de página

## Encargo

La información cargada en el CFDI (y la sesión de trabajo) debe persistir
aunque se cambie de página: se puede estar estudiando las clases y
realizando acciones en las herramientas sin perder el análisis cargado.

## Qué persiste y dónde (todo solo en `sessionStorage`, nada en Supabase)

| Qué | Clave | Módulo |
| --- | --- | --- |
| Análisis CFDI saneado | `contaia.cfdi.analysis.v1` | `src/cfdi/session-persistence.js` |
| Ámbito de sesión (id de usuario o `anonymous`) | `contaia.session.scope.v1` | `src/app/session-scope.js` |
| Borradores y contexto de Pólizas | `contaia.journal.drafts.v1` | `src/journal/session-persistence.js` |
| Revisión DIOT (contexto, selección, confirmaciones de proveedor global) | `contaia.diot.review.v1` | `src/diot/session-persistence.js` |
| Libro diario (asiento en curso, borradores, folio, catálogo, lado de la empresa) | `contaia.ledger.workspace.v1` | `src/ledger/session-persistence.js` |
| Entradas de la comparación de Conciliación (extracto, encabezados, mapeo, ajustes) | `contaia.reconciliation.inputs.v1` | `src/reconciliation/session-persistence.js` |
| Decisiones de Conciliación (Bloque 21/26, ahora con ámbito) | `contaia.reconciliation.decisions.v1` | `src/reconciliation/decisions.js` |
| Borrador pendiente del Asistente abierto (pregunta + resumen CFDI) | `contaia.open-assistant.draft.v1` | `src/assistant/session-draft.js` |
| Libro de Papeles (ya existía, Bloque 28) | `contaia.workpapers.book.v1` | `src/workpapers/store.js` |
| Señales del Monitor (ya existían, Bloque 29) | `contaia.monitor.signals.v1` | `src/monitor/signals.js` |
| Reglas confirmadas del generador de Pólizas (ya existían, Bloque 34) | `contaia.journal.rule-generator.v1` | `src/journal/rule-generator.js` |

Todas las claves quedan ligadas al usuario activo: el ámbito es el id del
usuario autenticado o `anonymous` antes de iniciar sesión. Los almacenes
lo leen al guardar y al cargar; un registro de otro usuario nunca se
restaura. Los registros sin ámbito (anteriores al Bloque 37) solo se
aceptan con ámbito `anonymous`.

## Cómo funciona

- **CFDI**: al analizar un lote (o al cargar un resultado del historial),
  el análisis saneado se guarda en la sesión. Al arrancar la app y al
  montar la isla CFDI se restaura (`restoreCfdiSessionAnalysis`), así
  `getAnalysis()` lo devuelve en todas las herramientas. La vista indica
  «Análisis restaurado de esta sesión · N archivo(s) · guardado <fecha>»
  con el botón «Cargar otros archivos»; «Quitar resultado de esta sesión»
  borra también lo guardado. La navegación por hash y la recarga completa
  dentro de la misma pestaña conservan el análisis.
- **Pólizas, DIOT, Libro diario**: cada isla restaura su estado antes del
  handoff y lo guarda al renderizar. Pólizas y DIOT reconstruyen sus
  fuentes desde el análisis vivo en cada render (`syncSources`), así que
  las fuentes reaparecen solas; los borradores, las selecciones, el RFC,
  el periodo y las confirmaciones se restauran desde su clave. Si el
  análisis cambió, los borradores sin aprobar quedan como sustituidos por
  el mecanismo existente (Bloque 22).
- **Conciliación**: se guardan las *entradas* (extracto ya leído, fila de
  encabezados, mapeo y ajustes), no el resultado: al montar, la
  comparación se vuelve a calcular con el análisis vigente
  (`restoreReconciliationInputs`). Solo se re-ejecuta si el mapeo está
  completo y hay análisis; si no, el extracto queda cargado con el aviso
  «Extracto restaurado de esta sesión. Revisa el mapeo y genera las
  sugerencias.» — nunca se inventan resultados. Las decisiones guardadas
  reaparecen porque la huella de la comparación es la misma.
- **Libro diario**: es la única herramienta que necesita re-autorización
  explícita, porque sus fuentes CFDI solo llegan por lease (no lee el
  análisis vivo). Cuando hay un análisis guardado y no hay fuentes, el
  paso 1 muestra «Usar el análisis CFDI guardado»; al pulsarlo, el shell
  emite y consume un lease nuevo en esa misma acción y llegan las
  facturas. La factura seleccionada se conserva solo si sigue existiendo.
- **Papeles**: no necesita botón: el formulario de autorización ya
  describía el análisis vivo (`liveAnalysis()` / `snapshotFromLiveAnalysis()`)
  y el libro ya se restauraba desde su store. Se extrajo
  `acceptWorkpapersCfdiHandoff` del consumo del lease para que el shell
  pueda entregar el snapshot también por re-autorización.
- **Asistente**: la pregunta sin enviar (y la petición preparada desde
  CFDI con su resumen) se guarda al teclear; al enviar o al quitar el
  resumen se borra. El borrador se restaura al arrancar.
- **Monitor**: sin cambios: sus señales ya vivían en la sesión y se
  registran al desmontar cada isla.

## El lease y la re-autorización

El lease sigue siendo el control de seguridad: un solo uso, 30 s, ligado
a la huella del análisis, y solo se emite con acción explícita del usuario
(`explicitUserAction`). Lo que cambia:

- El proveedor de fuentes CFDI ya no lo registra la isla CFDI (moría al
  desmontarla): vive toda la sesión en `main.js`, así que la
  re-autorización funciona aunque el Analizador no esté montado.
- `reauthorizeSavedAnalysis(target)` (en `main.js`): limpia los leases
  pendientes, pide un lease nuevo con acción explícita, lo consume en esa
  misma acción y entrega el snapshot a la herramienta destino. Un lease
  caducado nunca entrega nada; si el análisis cambió desde que se emitió
  un lease anterior, ese lease sigue caducado y la re-autorización
  explícita es la única vía. No hay transferencia silenciosa ni ceros.
- Pólizas, DIOT y Papeles no necesitan el botón porque leen el análisis
  vivo directamente; el Libro diario sí, y solo él lo muestra.

## Privacidad y seguridad

- Nunca se guarda XML crudo ni nombres locales de archivo: el análisis se
  sanea (`fileName`, `rawXml`, `xml`, `sourcePath`, `localPath` se
  eliminan en todos los niveles) y un contenido con campos prohibidos no
  se guarda. Verificado en tests y en Playwright (lo guardado no contiene
  `rawXml` ni el nombre del archivo).
- Tope de ~2 MB por clave (`SESSION_ITEM_MAX_BYTES` / `*_MAX_BYTES`): un
  snapshot mayor queda solo en memoria. En CFDI la vista muestra el aviso
  «El análisis es demasiado grande para conservarlo en esta sesión»;
  en Conciliación, «El extracto supera el tope de ~2 MB para la sesión».
  Nunca es un fallo silencioso.
- Limpieza al cerrar sesión explícitamente y al cambiar de usuario: el
  handler `contaia:auth-updated` borra todas las claves solo-sesión
  (análisis, extracto, borradores, revisión DIOT, libro, decisiones,
  libro de Papeles, señales del Monitor y borrador del Asistente) y
  escribe el ámbito nuevo. Los reseteos de cada isla solo limpian la
  memoria; la limpieza del almacén vive en ese handler.

## Dos correcciones que la verificación sacó a la luz

1. **El ámbito al arrancar.** El arranque escribía `anonymous` en la
   clave de ámbito antes de restaurar, así que la restauración no
   encontraba nada (lo guardado llevaba el id real del usuario) y el
   evento de autenticación lo interpretaba como cambio de usuario y lo
   borraba todo. Ahora el ámbito activo arranca del valor guardado en la
   sesión y el arranque no escribe nada: una recarga con el mismo usuario
   no es un cambio de usuario.
2. **El evento nulo al arrancar.** `setAuthClient(client, null)` notifica
   con usuario nulo antes de que `getSession()` resuelva, y la gracia de
   1,5 s del Bloque 36 solo aplicaba con la cáscara montada (que aún no
   existe al arrancar), así que el handler limpiaba en cada recarga.
   Ahora: sin cáscara montada, un evento sin usuario y sin cierre
   explícito se ignora (sesión aún no resuelta); y vencida la gracia,
   el cierre solo se dispara si había un usuario previo (ámbito distinto
   de `anonymous`), para no borrar el trabajo anónimo. La condición de
   gracia del Bloque 36 queda intacta (su test sigue en verde).

## Qué NO persiste y por qué

- **El XML crudo y los nombres locales de archivo**: privacidad; solo el
  análisis saneado. Para volver a analizar hay que subir los archivos.
- **El guardado explícito en Supabase (`cfdi_analysis_runs`)**: no se
  toca; sigue siendo opt-in por análisis y fuera de la sesión (decisión
  vigente: Supabase solo en fase 3 y solo si el usuario lo pide).
- **El RFC y el periodo tecleados en Papeles antes de construir el
  papel**: viven solo mientras la isla está montada; una vez construido,
  el libro (que ya lleva el RFC dentro) sí persiste. Re-teclear dos
  campos es el coste aceptado; no se añadió otro almacén para eso.
- **El progreso del curso, el chat de Nora y los formularios de
  herramientas**: fuera de este bloque (el progreso ya tenía su propia
  sincronización; el chat guarda solo el borrador pendiente, no el
  historial).
- **Nada fuera de la pestaña**: al cerrar la pestaña, `sessionStorage`
  desaparece y todo se pierde. Esa es la decisión vigente (fases 1–2).

## Tests

`tests/block37-session-persistence.test.js` (15 tests): guardar/restaurar
el análisis CFDI, sin XML crudo ni nombres de archivo, ámbito y época,
tope de tamaño, huella, limpieza de todas las claves, Pólizas/DIOT/Libro
con ámbito, borrador del Asistente, decisiones ligadas al usuario,
entradas de Conciliación (tope y entradas inválidas), reglas del lease
(un solo uso, acción explícita, destino distinto, caducidad por época y
re-emisión), y restauración de la comparación (re-ejecución con análisis
vigente; sin mapeo completo o sin análisis no inventa resultados).

`npm test`: **762/762** (747 + 15 nuevos). `npm run build:vercel`: OK.

## Verificación Playwright (contra `dist/` local, 390 y 980 px)

Montaje como en el Bloque 36: servidor local de `dist/` con stub de
`/api/cfdi/config` apuntando a `fakeproj.supabase.co` y sesión sembrada
en `localStorage` (`sb-fakeproj-auth-token`, JWT sin firmar). Nada de
esto toca el sitio vivo ni la Supabase real. **30/30 comprobaciones en
verde** en ambos viewports:

- El analizador monta con la sesión falsa; el usuario `test@local` visible.
- Subir el XML sintético (`ejemplo-ficticio.xml`, A-7, $1,160) deja el
  análisis guardado en `sessionStorage` (1.876 bytes, sin XML crudo).
- Tras recargar: «Análisis restaurado de esta sesión · 1 archivo(s) ·
  guardado …» y el resultado A-7 visible.
- Tras ir a #clases (clic en Aprende) y volver a #cfdi: el aviso de
  restaurado sigue.
- Sin desbordamiento horizontal en #cfdi (scrollWidth == innerWidth).
- Libro diario: aparece «Usar el análisis CFDI guardado» y al pulsarlo
  llega la factura A-7.
- Pólizas: la fuente A-7 aparece sola, sin pulsar nada.
- Tras cerrar sesión (evento explícito): las claves solo-sesión quedan
  borradas y el ámbito vuelve a `anonymous`.

## Qué queda para probar en el teléfono

- Todo lo anterior con datos reales (varios CFDI, extracto bancario con
  su mapeo, borradores de Pólizas y un papel de Papeles): en el sandbox
  las vistas con sesión solo se pueden verificar con la sesión falsa y
  el ejemplo sintético A-7.
- El cierre de sesión real con la Supabase verdadera (en el sandbox la
  llamada de red de `signOut()` no puede completarse contra el proyecto
  falso; el handler que limpia es el mismo y se verificó con su evento).
- La restauración de la comparación de Conciliación con un extracto real
  (en el sandbox se verificó la lógica en tests unitarios, no en el
  navegador).
- Que al cambiar de usuario en la misma pestaña no aparezcan datos del
  anterior (cubierto por tests unitarios de ámbito y por la limpieza del
  handler; sin segundo usuario real para probarlo en vivo).
