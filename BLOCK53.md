# Bloque 53 — Persistencia fuera de la sesión

Fecha: 2026-11-12/13. Rama: `muse/actualizaciones`. Base: `13a10a6` (Bloque 52).
Tests: 939/939 en verde (914 previos + 14 nuevos + 11 afirmaciones actualizadas
en tests viejos por el cambio de textos). Build `npm run build:vercel` en verde
(assets v53). Sin push (lo hace el agente principal).

## Qué hace

Hoy Pólizas, Libro diario, Conciliación, DIOT y Papeles solo vivían en
`sessionStorage` y se borraban al cerrar sesión. Después de este bloque, con
sesión iniciada lo guardado sigue ahí cuando el usuario vuelve a entrar. Sin
sesión nada cambia: la demo ficticia y el modo Práctica siguen funcionando
solo en la sesión.

## Tablas creadas (Supabase, proyecto NoraCFDI `rjdhfajtttejskhuplzq`)

Migración `supabase/migrations/20261113032000_tool_states.sql`, aplicada en
remoto y verificada en vivo: tabla existe (6 columnas), RLS activo, 4
políticas solo para el dueño autenticado (`(select auth.uid()) = user_id`),
`anon` sin ningún permiso, sonda anónima por REST: GET 401 y POST 401
(`permission denied for table tool_states`).

Una sola tabla, por diseño (la especificación dejaba el diseño a criterio):
`public.tool_states` con una fila por usuario y herramienta. Cinco tablas
habrían duplicado la misma forma cinco veces; con una sola hay un único
patrón RLS y un único módulo cliente.

| Columna | Qué guarda |
|---|---|
| `id` uuid PK | Fila |
| `user_id` uuid → auth.users, on delete cascade | Dueño; un usuario nunca ve ni pisa los datos de otro |
| `tool_key` text | `journal`, `ledger`, `reconciliation`, `diot`, `workpapers` |
| `state` jsonb | El estado ya saneado por cada módulo (ver abajo), tope 900 KB por fila |
| `schema_version` text | La versión del formato guardado; si cambia, la copia vieja no se aplica |
| `updated_at` timestamptz | Fecha del último guardado; decide servidor-vs-sesión |
| unique `(user_id, tool_key)` | Un guardado por usuario y herramienta (upsert) |

Qué guarda cada `tool_key` (el mismo estado que ya se guardaba en sesión,
sin XML y sin el sello completo del CFDI):

- `journal`: borradores de Pólizas, fuentes seleccionadas, catálogo,
  aplicaciones de notas de crédito y decisiones de auditoría.
- `ledger`: asiento en curso, asientos confirmados (folio, fecha, periodo,
  líneas Debe/Haber), catálogo y lado de la empresa.
- `reconciliation`: entradas de la comparación (extracto leído, encabezados,
  mapeo y ajustes); el resultado se recalcula al montar, como antes.
- `diot`: revisión DIOT (contexto, fuentes seleccionadas, confirmaciones
  de proveedor global) incluida la elección del manifiesto (`01`/`02`).
- `workpapers`: el papel confirmado (agregados y referencias opacas, nunca
  XML ni extractos). Es la Fase 3 de Papeles, que estaba pendiente.

## Cómo decide el cliente entre servidor y caché

Capa compartida nueva: `src/app/tool-state-store.js` (misma pauta de acceso
directo a Supabase que `cfdi_analysis_runs`, con la llave publicable y RLS).

- **Guardar**: cada render sigue escribiendo primero en `sessionStorage`
  (síncrono, inmediato). Además programa una copia al servidor con debounce
  de 1 s, para no pegar a Supabase en cada tecleo. Sin sesión no se programa
  nada. Al desmontar la isla se cancela el pendiente.
- **Cargar**: al montar, primero se aplica la sesión (como antes). Después,
  si hay sesión y la copia del servidor es más reciente que la de la sesión
  **y** trae el mismo `schema_version`, se aplica encima y se repinta. Un
  handoff fresco (CFDI recién entregado) tiene prioridad: en ese caso no se
  restaura nada del servidor.
- **Papeles** es especial: el papel solo se restaura del servidor si el
  análisis CFDI vigente tiene la misma huella que el papel guardado; sin
  análisis vigente no se puede verificar la procedencia y no se restaura.
  Al quitar el papel se borra también su fila del servidor.
- **Cerrar sesión / cambiar de usuario**: `main.js` ya borraba solo las
  claves de sesión; eso no cambia y el servidor no se toca. Lo guardado
  sigue ahí para la próxima entrada. Un guardado con debounce que dispare
  después del cierre no puede escribir nada ajeno: la RLS exige
  `auth.uid() = user_id` y sin sesión no hay uid.
- **Sin conexión o fallo de Supabase**: el guardado devuelve el motivo y
  la sesión sigue funcionando; nada de esto lanza excepciones.

## Seguridad: el sello completo nunca se guarda (hallazgo del bloque)

Al revisar qué guarda Pólizas encontré que las fuentes de Pólizas traen el
CFDI completo desde el análisis en memoria, incluido el sello, y que
`saveJournalSession` lo persistía en `sessionStorage`. Nada en Pólizas lee
el sello (el SAT lo pide desde el análisis CFDI, no desde aquí). Se corrigió
en este bloque: `pickJournalState` quita `sello`, `xml`, `rawXml`,
`sourcePath` y `localPath` en cualquier profundidad, y `saveToolState`
vuelve a quitarlos como última defensa para las cinco herramientas.
`selloFin` (últimos 8 caracteres, lo único que pide el SAT) sí se conserva.

## Límites honestos

- **Tope de 900 KB por fila** (como `cfdi_analysis_runs`). Un extracto de
  Conciliación mayor se conserva en la sesión pero no se guarda en la
  cuenta: la app avisa con ese tope exacto al cargar el archivo. Un papel
  o un lote de Pólizas muy grande cae en el mismo caso (sin aviso en la
  app, solo en este documento).
- **El Monitor no persiste**: sus señales siguen siendo solo de la sesión,
  así que su ficha sigue diciendo que no guarda fuera de la sesión. Es
  verdad y se dejó así a propósito.
- **Nómina** no tiene módulo todavía; no hay nada que persistir ahí.
- **Sin precios ni botones de compra**: no se añadió nada de eso. Las
  insignias no cambian: persistencia no vuelve «Listo» a una herramienta
  que aún no contabiliza ni exporta; los contadores siguen en
  «2 Listo · 6 revisión local · 1 en preparación».

## Textos actualizados

Se quitó «Falta: guardar fuera de la sesión» de las fichas y notas de las
cinco herramientas (catálogo, tarjeta de Papeles en el panel, FAQ, página
de Papeles, y los textos dentro de Libro diario y Papeles que decían que
el trabajo se perdía al cerrar el navegador). Los tests viejos que
afirmaban esos textos se actualizaron al nuevo texto.

## Qué quedó fuera del alcance

- e.firma, CSD y contraseñas: nada de eso se guarda ni se toca.
- Conexión bancaria (punto 4, pausado) y timbrado por PAC: fuera de este
  bloque.
- Sincronización entre dispositivos en tiempo real: hay una sola fila por
  herramienta y gana la más reciente; dos pestañas a la vez pueden
  pisarse (la última en guardar gana).
- Respaldo/exportación masiva de lo guardado: no se añadió.
- `ASSET_VERSION` subió de 52 a 53 para que los módulos nuevos lleguen
  en la siguiente visita (mecanismo del Bloque 51).

## Qué debe verificar Manuel en la app (solo él puede)

Con su cuenta y datos reales, en cada herramienta:

1. Entrar, hacer algo (un borrador de Pólizas, un asiento, cargar un
   extracto en Conciliación, una revisión DIOT, confirmar un papel),
   cerrar sesión, volver a entrar y comprobar que sigue ahí.
2. En Papeles: el papel vuelve solo si antes se carga el mismo análisis
   CFDI (desde el historial del Analizador); sin el análisis, no se
   restaura porque no se puede verificar su procedencia.
3. Probar el cambio de usuario: lo guardado por una cuenta no debe
   aparecer en otra.
4. Probar sin conexión: la app debe seguir funcionando en sesión y
   guardar en el servidor al recuperar la conexión (tras el siguiente
   cambio).

## Archivos

Nuevos: `supabase/migrations/20261113032000_tool_states.sql`,
`src/app/tool-state-store.js`, `tests/block53-tool-state-persistence.test.js`,
`BLOCK53.md`. Modificados: `ASSET_VERSION` (52 → 53),
`src/journal/session-persistence.js`, `src/ledger/session-persistence.js`,
`src/diot/session-persistence.js`, `src/reconciliation/session-persistence.js`,
`src/journal/island.js`, `src/ledger/island.js`, `src/diot/island.js`,
`src/reconciliation/island.js`, `src/workpapers/workspace.js`,
`src/workpapers/island.js`, `src/tools/catalog.js`, `src/tools/panel.js`,
`src/main.js`, `src/ledger/workspace.js`, y los tests
`block5-flow`, `block24-assistant`, `block26-retiros-dashboard`,
`block29-monitor`, `block34-rule-generator`, `block45-copy`,
`tools-panel`, `workpapers-demo` (solo las afirmaciones de los textos
que cambió este bloque).
