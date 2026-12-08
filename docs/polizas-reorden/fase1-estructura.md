# Pólizas — Fase 1 · La estructura

Fase 1 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
p. 6). Objetivo: crear el esqueleto nuevo sin mover todavía el
contenido: primero el marco, después las piezas.

- **Base:** rama `polizas/fase-1-estructura` (apilada sobre Fase 0,
  `polizas/fase-0-inventario` @ `8046c063`), sobre `main` `0711efb46`,
  ASSET_VERSION **160 → 161**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** solo el marco (barra resumen + pestañas).
  Ningún bloque cambia de lugar ni de contenido; el contenido se mueve
  en las Fases 2–4.

## 1. Qué se hizo

### 1a. Barra resumen fija

`src/journal/workspace.js` (`renderJournalSummaryBar()`), estilos en
`src/journal/journal.css` (`.journal-summary-bar`).

- Va **después** de la barra de contexto (cliente/RFC/periodo +
  «Cambiar perfil») y **antes** de la fila de pestañas. El dibujo de
  la p. 3 se cumple así: título + contexto en la línea 1, resumen en
  la línea 2.
- `position: sticky`, `top: 59px` en escritorio / `45px` a ≤760px
  (la altura del topbar del sitio, `src/styles.css:64` y `:254`),
  z-index 50, bajo el topbar (sticky, z-index 900,
  `src/styles.css:3690-3696`).
- Contadores **Fuentes · Cuentas n/19 · Borradores · Reglas** +
  «Siguiente paso» (reutiliza el `nextStep` de la guía, única fuente
  de verdad: se calcula una sola vez en `renderJournalWorkspace()` y
  lo usan la guía y la barra).
- Los contadores se alimentan del estado que ya existe, sin un
  segundo estado:
  - **Fuentes** = fuentes seleccionadas (`selectedSourceIds.length`),
    como en el mockup.
  - **Cuentas** = configuradas de 19 (`countConfiguredLifecycleAccounts()`):
    13 roles + 6 formas de pago con valor no vacío en
    `lifecycleAccounts`. Se cuenta sobre los valores, **no** sobre el
    booleano `lifecycleConfigured` (que hoy nunca es `true`).
  - **Borradores** = `drafts.length`.
  - **Reglas** = `ruleGenerator.confirmedRules.length`.

### 1b. Tres pestañas principales + secundarias

`src/journal/workspace.js` (`MAIN_JOURNAL_TABS`,
`SECONDARY_JOURNAL_TABS`, `renderJournalWorkspace()`).

- Orden del plan p. 3: `1 · Fuentes` (id `sources`),
  `2 · Revisar y aprobar` (id `review`),
  `3 · Configuración` (id `config`), seguidas de las secundarias
  actuales en el orden del mockup: Reglas, Notas de crédito, Cierre
  del mes, Auditoría global, Auditoría parcial, Catálogo.
- En Fase 1 las tres **renderizan el contenido actual de
  `renderDraftsTab()` sin cambios**: solo el marco; el contenido se
  mueve en Fases 2–4.

### 1c. Resolución del id heredado `drafts`

`defaultMainTab()` y `resolveJournalTab()` en
`src/journal/workspace.js`, en tiempo de render. No se toca
`session-persistence.js`: el id persistido (`drafts` u otro) sigue
siendo válido y se resuelve al renderizar.

- 0 fuentes → `sources`.
- Hay borradores → `review`.
- Hay fuentes pero ninguna seleccionada → `sources`.
- Fuentes seleccionadas, sin borradores → `config`.

Los dos primeros casos son del plan; los dos últimos son la
interpretación documentada (el plan no los define). Los saltos
internos que ponen `activeTab = "drafts"` (ir a un borrador desde
Cierre del mes, generar póliza de pago, handoffs de CFDI/banco,
cambio de perfil) no se tocan: caen en la resolución por contexto.

El clic de pestaña ya era genérico (`data-journal-tab`), sin cambios.

### 1d. Textos actualizados

- Botones de estado vacío de las auditorías global y parcial:
  «Ir a Contexto y pólizas» → **«Ir a Fuentes»** con
  `data-journal-tab="sources"` (`workspace.js:552,558`).
- Guía: «Seleccionar al menos una fuente en Contexto y pólizas.» →
  **«…en Fuentes.»** (`workspace.js:645`).
- Ninguno de los 8 textos intocables de la Fase 0 (§ 4) se toca.

### 1e. Versión

- `ASSET_VERSION` **160 → 161** (archivo raíz, una línea; no existe
  `src/journal/ASSET_VERSION.js`).
- `tests/block56-assistant-panel.test.js:206`: «ASSET_VERSION es 160»
  → «ASSET_VERSION es 161».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/workspace.js` | Barra resumen, pestañas, resolución de `drafts`, textos (1d), `nextStep` único |
| `src/journal/journal.css` | Estilos `.journal-summary-bar` + `top: 45px` a ≤760px |
| `ASSET_VERSION` | 160 → 161 |
| `tests/block56-assistant-panel.test.js` | Test de versión 160 → 161 |
| `tests/block-polizas-estructura-fase1.test.js` | **Nuevo.** 11 tests (ver § 3) |
| `docs/polizas-reorden/fase1-estructura.md` | **Nuevo.** Este documento |

No se toca `session-persistence.js` ni `lifecycle-panel.js` ni
`cfdi-policy.js` ni el `AGENTS.md` del repo.

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-estructura-fase1.test.js` — 11 tests, en verde:

1. Puerta de salida: en el estado de referencia la barra dice
   «Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0» + el
   siguiente paso de la guía.
2. La barra va después de la barra de contexto y antes de la fila
   de pestañas.
3. Los contadores se alimentan del estado: 1 fuente seleccionada,
   2 cuentas, 1 borrador, 1 regla → «Fuentes 1 · Cuentas 2/19 ·
   Borradores 1 · Reglas 1».
4. `countConfiguredLifecycleAccounts()` cuenta 13 roles + 6 formas
   de pago, sin el booleano `lifecycleConfigured`.
5. Resolución de `drafts` por contexto (los 4 casos de § 1c).
6. Los ids conocidos pasan tal cual; uno desconocido se resuelve
   por contexto.
7. Fila de pestañas: 3 principales en orden y luego las 6
   secundarias; en el estado de referencia la activa es Fuentes.
8. Las tres principales muestran el contenido actual sin cambios:
   19 desplegables en «Sin configurar», fuentes, motor, borradores,
   reglas y textos intocables presentes.
9. La guía dice «Seleccionar al menos una fuente en Fuentes.».
10. Los estados vacíos de las auditorías enlazan a Fuentes.
11. CSS: la barra es sticky bajo el topbar (59px escritorio, 45px
    a ≤760px, z-index 50).

La prueba de la Fase 0 sigue en verde: los 19 campos se pintan una
sola vez y el estado de referencia se lee igual.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con dos añadidos:

7. (30 s) La barra resumen está fija al hacer scroll: dice
   «Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0» y el
   siguiente paso coincide con la guía.
8. (30 s) Las pestañas responden: «1 · Fuentes», «2 · Revisar y
   aprobar» y «3 · Configuración» muestran el mismo contenido de
   siempre; las 6 secundarias abren su vista.

## Checklist de la Fase 1

- [x] Barra resumen fija bajo el título, con los 4 contadores del
      estado existente + siguiente paso (plan p. 6).
- [x] Fila de pestañas principales (Fuentes, Revisar y aprobar,
      Configuración) + secundarias accesibles.
- [x] Contadores alimentados del estado que ya existe (sin segundo
      estado).
- [x] Pestaña inicial por contexto (Fuentes con 0 fuentes; Revisar
      y aprobar con fuentes y borradores en curso).
- [x] En móvil la barra no tapa contenido (top 45px) y las pestañas
      se recorren con el pulgar (scroll horizontal propio).
- [x] ASSET_VERSION subido (160 → 161) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 0 (2784
      tests / 2774 pass / 10 fallos preexistentes) → con esta fase
      2801 tests / 2792 pass / 9 fallos (los 11 tests nuevos en
      verde; los 9 son un subconjunto de los 10 de la base — el
      décimo, «los activos existen con el formato acordado:
      480×480…», pasó en esta corrida y es intermitente, sin
      relación con esta fase).
- [x] Verificación de 19 campos repetida contra la rama: 19/19.

**Puerta de salida:** con la página en su estado de referencia, la
barra dice «Fuentes 0 · Cuentas 0/19 · Borradores 0 · Reglas 0».

**Rollback:** revertir el PR de la fase devuelve la página a su
scroll único y a sus 7 pestañas; no hay migración de datos que
deshacer (la persistencia de `activeTab` no cambió de formato y el
id `drafts` sigue resolviéndose).

## Qué sigue

Fase 2 · Primera pestaña (Fuentes: solo la evidencia de esta
revisión): mueve el bloque de fuentes, el modo de generación y los
dos botones a la pestaña Fuentes. Trabaja sobre la rama de esta
fase (`polizas/fase-1-estructura`).
