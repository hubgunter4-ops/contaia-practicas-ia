# Pólizas — Fase 2 · Primera pestaña (Fuentes)

Fase 2 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
p. 7). Objetivo: que la primera pestaña responda una sola pregunta: ¿con
qué evidencia voy a generar?

- **Base:** rama `polizas/fase-2-fuentes` (apilada sobre Fase 1,
  `polizas/fase-1-estructura` @ `3cf18c59`), sobre `main` `0711efb46`,
  ASSET_VERSION **161 → 162**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** solo se mueve el contenido de Fuentes. El
  contenido de Revisar y aprobar y de Configuración se mueve en las
  Fases 3–4.

## 1. Qué se hizo

### 1a. Pestaña Fuentes con contenido propio

`src/journal/workspace.js` (`renderSourcesTab()`):

- El bloque «Selecciona las fuentes de esta revisión» (con su contador
  «n seleccionada(s) · m disponible(s)», su barra de herramientas y su
  rejilla de tarjetas) vive ahora solo en Fuentes. Con 0 fuentes
  muestra el mismo mensaje vacío y las mismas dos salidas que hoy:
  «Abrir Analizador CFDI» y «Abrir Conciliación».
- El modo de generación («Ciclo CFDI · PUE, PPD y complementos» /
  «Plantillas manuales de revisión») se mueve junto a las fuentes que
  alimenta, justo después del bloque de fuentes. Sin CSS nuevo: usa las
  clases existentes (`.journal-generation-mode`, margen 16px, máx.
  640px).
- Fuera de Fuentes ya no aparece ningún control de fuentes: ni el
  bloque, ni las tarjetas (`data-journal-source`), ni «Limpiar
  selección», ni el modo de generación, ni las dos salidas.
- Los manejadores no cambian: los eventos (`data-journal-source`,
  `data-journal-clear-selection`, `data-journal-generation-mode`,
  `data-journal-tab`) son delegados sobre el contenedor del workspace;
  mover los bloques entre pestañas no afecta a ningún manejador. El
  estado sigue siendo el único que ya existe (sin segundo estado).

### 1b. Avisos visibles también en Fuentes

`src/journal/workspace.js` (`renderJournalNotices()`, usado por
`renderSourcesTab()` y por `renderDraftsTab()`):

- Antes los avisos de error y nota vivían solo en `renderDraftsTab()`,
  que en Fase 1 renderizaban las tres pestañas. Al separar Fuentes, la
  confirmación de «Limpiar selección» («Selección vaciada localmente;
  las fuentes originales no se eliminaron.») se producía en Fuentes y
  no se veía. Ahora los avisos se muestran en las tres pestañas
  principales, como antes de la separación. Solo se renderiza una
  pestaña a la vez, así que no hay duplicados en el DOM.

### 1c. Revisar y aprobar / Configuración sin cambios de contenido

`renderDraftsTab()` pierde el bloque de fuentes y el modo; conserva
avisos, configuración del motor (`renderLifecycleConfiguration` o
`renderRuleSelector` según el modo), la etapa de revisión y la sección
de reglas. La configuración de las 19 cuentas sigue pintándose una
sola vez en estas dos pestañas (se verifica en § 3).

### 1d. Versión

- `ASSET_VERSION` **161 → 162** (archivo raíz, una línea).
- `tests/block56-assistant-panel.test.js:206-208`: «ASSET_VERSION es
  162».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/workspace.js` | `renderSourcesTab()` nueva, `renderJournalNotices()` extraído, `renderDraftsTab()` sin fuentes ni modo, despacho `sources` en `renderJournalWorkspace()`, comentarios Fase 1 actualizados |
| `ASSET_VERSION` | 161 → 162 |
| `tests/block56-assistant-panel.test.js` | Test de versión 161 → 162 |
| `tests/block-polizas-inventario-fase0.test.js` | Test de estado de referencia repartido por pestaña (ver § 2a) |
| `tests/block-polizas-estructura-fase1.test.js` | Test 8 sustituido por el reparto por pestaña (ver § 2a) |
| `tests/block-polizas-fuentes-fase2.test.js` | **Nuevo.** 7 tests (ver § 3) |
| `tests/block22-journal.test.js` | Fijar pestaña Fuentes en el test de sincronización de fuentes (§ 2b) |
| `tests/block34-rule-generator.test.js` | Fijar pestaña Revisar y aprobar en los 2 tests de la sección de reglas (§ 2b) |
| `tests/journal.test.js` | Fijar pestaña Revisar y aprobar en el test del workspace (§ 2b) |
| `docs/polizas-reorden/fase2-fuentes.md` | **Nuevo.** Este documento |

No se toca `session-persistence.js` ni `lifecycle-panel.js` ni
`cfdi-policy.js` ni `journal.css` ni el `AGENTS.md` del repo.

### 2a. Tests previos actualizados (cambio de alcance previsto, no regresión)

Dos tests de fases anteriores suponían que las tres pestañas
principales mostraban el mismo contenido; la Fase 2 es justo el
movimiento que rompe ese supuesto (el plan lo ordena en p. 7):

- **Fase 0, estado de referencia:** el render por defecto (Fuentes)
  conserva empresa, RFC, «Fuentes pendientes», «0 seleccionada(s) ·
  0 disponible(s)», el mensaje vacío y el banner de privacidad. Los
  borradores, las pólizas contabilizadas, las reglas confirmadas y los
  19 desplegables se comprueban ahora en la pestaña Revisar y aprobar.
- **Fase 1, test 8:** sustituido por «el contenido se reparte por
  pestaña»: en Fuentes están las fuentes y el modo (0 desplegables);
  en Revisar y aprobar están los 19 desplegables, el motor, los
  borradores y las reglas, sin bloque de fuentes.

### 2b. Desviación encontrada y corregida

La primera corrida de la suite completa dio 13 fallos: 4 nuevos, todos
por el mismo motivo — tests viejos que suponían el scroll único y
buscaban en el render por defecto contenido que ahora vive en otra
pestaña. El comportamiento que comprueban no cambió; solo se les fijó
la pestaña donde vive el contenido (sin tocar ninguna otra aserción):

- `tests/block22-journal.test.js:132` («las fuentes se sincronizan y
  los borradores quedan sustituidos»): la fuente nueva se comprueba en
  Fuentes tras `island.update()` con `activeTab = "sources"`.
- `tests/block34-rule-generator.test.js:188` («cargar el análisis no
  genera propuestas») y `:203` («la sección muestra estadísticas»): la
  sección de reglas se comprueba en Revisar y aprobar.
- `tests/journal.test.js:71` («el workspace comunica revisión humana,
  borradores locales y ayuda sin adjuntos»): «Catálogo de cuentas» se
  comprueba en Revisar y aprobar.

Tras la corrección, la suite vuelve a los 9 fallos preexistentes de la
base (ver § 3a).

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-fuentes-fase2.test.js` — 7 tests, en verde:

1. Puerta de salida: con 0 fuentes, la pestaña muestra el mismo
   mensaje vacío y las mismas dos salidas que hoy; la barra dice
   «Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0».
2. Con fuentes cargadas, el conteo coincide en barra y pestaña, y
   seleccionar/deseleccionar actualiza ambas al instante (0 → 1 → 0).
3. Fuera de Fuentes no aparece ningún control de fuentes (con fuentes
   cargadas y con 0 fuentes): ni bloque, ni tarjetas, ni «Limpiar
   selección», ni modo, ni las dos salidas.
4. El modo de generación vive en Fuentes, refleja el estado (lifecycle
   / manual) y se conserva al cambiar de pestaña y volver.
5. La promesa «Una fuente seleccionada no se modifica ni se envía al
   asistente.» sigue intacta en Fuentes.
6. Los avisos (error y nota) se ven también en Fuentes.
7. Los 19 campos siguen pintándose una sola vez en Configuración.

Las pruebas de las Fases 0 y 1 siguen en verde con los ajustes de
§ 2a.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con los añadidos de la Fase 1 (pasos 7–8) y estos dos:

9. (30 s) En Fuentes con 0 fuentes se ve el mismo mensaje vacío y
   los botones «Abrir Analizador CFDI» y «Abrir Conciliación»; al
   cargar una fuente y seleccionarla, la barra y la pestaña dicen
   «1 seleccionada(s) · 1 disponible(s)» al instante.
10. (30 s) En Revisar y aprobar y en Configuración no aparece ningún
    control de fuentes; el modo de generación solo está en Fuentes.

## Checklist de la Fase 2

- [x] El bloque «Selecciona las fuentes de esta revisión» vive solo
      en Fuentes, con su contador de seleccionadas y disponibles.
- [x] Las dos salidas actuales están en Fuentes («Abrir Analizador
      CFDI» y «Abrir Conciliación»).
- [x] El modo de generación está en Fuentes, junto a las fuentes que
      alimenta.
- [x] El mensaje vacío actual se conserva tal cual cuando no hay
      fuentes.
- [x] Seleccionar y deseleccionar una fuente actualiza al instante el
      contador de la barra resumen.
- [x] Una fuente seleccionada no se modifica ni se envía al asistente
      (texto intacto; no hay cambios en el guardado ni en el envío).
- [x] Fuera de Fuentes ya no aparece ningún control de fuentes.
- [x] El contador de la barra y el de la pestaña nunca difieren.
- [x] El estado vacío se entiende sin ayuda: dice el siguiente paso.
- [x] ASSET_VERSION subido (161 → 162) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 1 (2801
      tests / 2792 pass / 9 fallos preexistentes) → con esta fase
      2808 tests / 2799 pass / 9 fallos (los 7 tests nuevos en verde;
      los 9 son los mismos 9 de la base, por nombre).
- [x] Verificación de 19 campos repetida contra la rama: 19/19.

**Puerta de salida:** con 0 fuentes, la pestaña muestra el mismo
mensaje y las mismas dos salidas que hoy; con fuentes cargadas, el
conteo coincide en barra y pestaña.

**Rollback:** revertir el PR de la fase devuelve el bloque de fuentes
y el modo a su posición en el scroll único; las selecciones guardadas
no cambian de formato (el guardado no se tocó).

## Qué sigue

Fase 3 · La fase clave (Configuración por categorías, en acordeón):
mueve los 19 campos a los 4 acordeones del mapa de la p. 4. Trabaja
sobre la rama de esta fase (`polizas/fase-2-fuentes`).
