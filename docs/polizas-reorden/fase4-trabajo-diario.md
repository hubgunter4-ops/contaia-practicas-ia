# Pólizas — Fase 4 · El trabajo diario (Revisar y aprobar: borradores sin estorbos)

Fase 4 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
p. 9). Objetivo: que Revisar y aprobar no estorbe el trabajo diario —
el bloque de revisión, el botón Generar y las exportaciones ya estaban
ahí desde las Fases 1–3; esta fase solo añade el aviso con enlace cuando
falten cuentas del ciclo CFDI.

- **Base:** rama `polizas/fase-4-trabajo-diario` (desde
  `polizas/fase-3-reorden` @ `f0ca743e`), sobre `main` `0711efb46`,
  ASSET_VERSION **163 → 164**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** solo se añade el aviso de cuentas faltantes.
  El motor, las partidas que genera, las exportaciones y los estados
  vacíos no cambian: el ciclo completo debe salir igual que antes.

## 1. Qué se hizo

### 1a. Pasos 1–4 del plan: ya hechos, verificados sin mover nada

Las Fases 1–3 dejaron dentro de `renderDraftsTab()` en
`src/journal/workspace.js`:

- el bloque «Revisa antes de aprobar» con el botón Generar;
- las exportaciones Exportar contabilizadas (XLSX) y (CSV), sin
  cambiar su salida;
- lista de borradores a la izquierda y detalle de partidas y
  validaciones a la derecha;
- los estados vacíos «Aún no hay borradores» y «Aún no hay pólizas
  contabilizadas».

El test 3 de esta fase lo vuelve a comprobar en el estado de
referencia (las 4 líneas del aviso no desplazan nada de lo anterior)
y el test 6 recorre el ciclo completo contra ese mismo
`renderDraftsTab()`. Ninguno de esos bloques se movió.

### 1b. Cálculo puro — `src/journal/lifecycle-panel.js`

Nueva `missingLifecycleAccountsByCategory(accounts)`: devuelve, en el
orden del mapa congelado `LIFECYCLE_ACCOUNT_CATEGORIES` (ingresos 3,
compras 4, IVA 6, bancos 6), las categorías incompletas como
`[{ id, title, missing, total }]`. Reutiliza `countCategoryConfigured`
(ya exportada; los bancos se cuentan por `paymentForms`, campos
`payment:XX`). Las categorías completas no aparecen. `null` o
`undefined` se tratan como cuentas vacías (4 entradas). Función pura,
sin estado.

### 1c. Aviso — `src/journal/workspace.js`

Nueva `renderMissingAccountsNotice()` (exportada para tests):

- Devuelve `""` si `generationMode !== "lifecycle"`: en modo manual
  las 19 cuentas no aplican (ahí manda el selector de regla).
- Devuelve `""` si no falta ninguna cuenta (19/19).
- Si faltan: un `<div class="journal-missing-accounts" role="status">`
  con UNA línea por categoría incompleta: texto «Faltan n cuentas en
  [categoría]» (singular «Falta 1 cuenta en …» cuando n=1) + botón
  «Ir a Configuración» con `data-journal-goto-config-category="<id>"`.

Se inserta en `renderDraftsTab()` justo después de
`renderJournalNotices()` y antes de la sección
`<section class="journal-review-stage">`, para que se vea arriba de
Revisar y aprobar. Aviso, nunca bloqueo silencioso: Generar sigue
disponible con cuentas incompletas (el motor ya pedía cuentas por
partida; el aviso solo señala dónde faltan).

### 1d. Manejador de clic — `src/journal/workspace.js`

En el `addListener("click", …)` de `bindJournalWorkspace`, junto al
toggle de acordeón de la Fase 3 y ANTES del manejador genérico
`data-journal-tab`: al pulsar `[data-journal-goto-config-category]`,
pone `journalState.activeTab = "config"`,
`journalState.configOpenCategories = [id]` (ese acordeón abierto; los
demás cerrados) y re-renderiza con `onUpdate()`. El acordeón se
renderiza abierto (`aria-expanded="true"`, cuerpo sin `hidden`) al
llegar por este enlace, porque `renderLifecycleConfiguration` respeta
`openConfigCategories()`.

### 1e. CSS — `src/journal/journal.css`

Clases `.journal-missing-accounts` (bloque) y
`.journal-missing-accounts p` (línea: texto + botón en flex, con
salto). Reutiliza el lenguaje visual de advertencia existente
(`.journal-validation`: borde izquierdo de 3px en
`var(--fiscal-validation)`, fondo `#fff9e8`, texto `#66561a`). Nada de
rediseño.

### 1f. Versión

- `ASSET_VERSION` **163 → 164** (archivo raíz, una línea).
- `tests/block56-assistant-panel.test.js:206-208`: «ASSET_VERSION es
  164».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/lifecycle-panel.js` | `missingLifecycleAccountsByCategory(accounts)` exportada |
| `src/journal/workspace.js` | Import de `missingLifecycleAccountsByCategory`; `renderMissingAccountsNotice()` exportada e insertada en `renderDraftsTab()`; manejador de clic `[data-journal-goto-config-category]` |
| `src/journal/journal.css` | Estilos `.journal-missing-accounts` + `.journal-missing-accounts p` |
| `ASSET_VERSION` | 163 → 164 |
| `tests/block56-assistant-panel.test.js` | Test de versión 163 → 164 |
| `tests/block-polizas-trabajo-diario-fase4.test.js` | **Nuevo.** 7 tests (ver § 3) |
| `docs/polizas-reorden/fase4-trabajo-diario.md` | **Nuevo.** Este documento |

No se toca `session-persistence.js` ni `cfdi-policy.js` ni el
`AGENTS.md` del repo. Ningún test previo necesitó ajuste: el aviso es
aditivo y ningún test existente suponía su ausencia en Revisar y
aprobar.

### 2a. Desviaciones encontradas y corregidas (solo en tests, no en código de producción)

1. **El borrador del ciclo se marcaba «Sustituida» al renderizar.**
   Causa: `renderJournalWorkspace()` re-sincroniza las fuentes en
   cada render desde `analysis`/`handoffAnalysis`; el test asignaba
   `journalState.sources` directamente con la huella en `""`, así que
   el primer render vaciaba las fuentes y sustituía el borrador sin
   aprobar. **Corrección (test):** alimentar las fuentes por
   `journalState.handoffAnalysis` —el camino real desde el Analizador
   CFDI— y hacer un primer render antes de generar, para que
   `syncSources` fije la huella; solo después se genera el borrador.
   Lección para tests futuros de Pólizas: nunca asignar
   `journalState.sources` a mano y renderizar después.
2. **Regex del test de líneas del aviso.** La primera versión usaba
   `Falt[ao]`, que no casa con «Faltan». **Corrección (test):**
   `(?:Falta \d+ cuenta|Faltan \d+ cuentas)`.
3. **Botón de aprobar antes de reconocer advertencias.** El borrador
   PUE trae 2 advertencias; sin reconocerlas el botón dice «Resolver
   bloqueos para aprobar», no «Aprobar esta revisión».
   **Corrección (test):** reconocerlas primero
   (`warningsAcknowledged = true`, como haría el usuario con la
   casilla) y comprobar el cambio de texto en ambos estados.

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-trabajo-diario-fase4.test.js` — 7 tests, en verde:

1. `missingLifecycleAccountsByCategory`: cuentas vacías → 4 entradas
   (faltan 3/4/6/6 en ese orden); 19/19 → `[]`; `null`/`undefined`
   como vacío.
2. Parcial (solo `sales` y `payment:28` configuradas) → conteos
   correctos por categoría (2/4/6/5 faltantes); una categoría
   completa desaparece de la lista (solo falta 1 en IVA → solo esa
   entrada).
3. Aviso en referencia (lifecycle, 0/19): 4 líneas «Faltan n cuentas
   en …» cada una con su botón `data-journal-goto-config-category`;
   un solo bloque con `role="status"`, antes de la etapa de revisión;
   Generar, ambas exportaciones y los estados vacíos siguen ahí.
4. Singular «Falta 1 cuenta en IVA»; sin aviso con 19/19 ni en modo
   manual (aunque falten las 19).
5. Enlace: con el estado que el manejador pondría (`activeTab =
   "config"`, `configOpenCategories = ["iva"]`), Configuración
   renderiza el acordeón IVA abierto (`aria-expanded="true"`, cuerpo
   sin `hidden`) y los demás cerrados.
6. Ciclo completo (paso 6 / puerta de salida): con las 19 cuentas
   configuradas con los IDs reales del catálogo por defecto, generar
   desde una factura PUE de $1,160.00 (base $1,000 + IVA 16% $160,
   forma de pago 03) produce 1 borrador `sale_cash` con las 3 partidas
   exactas — `payment:03` cargo $1,160.00, `sales` abono $1,000.00,
   `outputVat` abono $160.00 —; el detalle muestra las partidas y el
   botón Aprobar (habilitado tras reconocer advertencias); aprobado y
   contabilizado, exporta en CSV (1 fila, `1160.00`) y en XLSX
   (hojas Resumen/Pólizas, 3 partidas con cargo $1,160.00 y abonos
   $1,000.00/$160.00); la página muestra «1 póliza(s)
   contabilizada(s)» con ambas exportaciones habilitadas y sin aviso.
7. CSS: `.journal-missing-accounts` con el borde y fondo de
   advertencia existentes.

Sobre el ciclo (paso 6): ningún test existente carga el lote
`tests/fixtures/pagos-demo.zip` en las fuentes de Pólizas, así que el
ciclo usa los fixtures CFDI sintéticos de
`tests/journal-lifecycle.test.js` (la misma factura PUE y el mismo
`fixtureUuid`), con los valores exactos que usa el botón Generar de
la página (`generateLifecycleDrafts` con `journalState`). El motor no
cambia en esta fase: las partidas se comprueban una por una contra lo
que ya generaba la página. Los tests existentes de exportación
(`tests/phase5-posting.test.js`) siguen en verde sin tocarlos.

El manejador de clic (§ 1d) no se prueba con un clic real: en node no
hay DOM, igual que el toggle de acordeón de la Fase 3 (que se probó
vía su función pura). Queda cubierto por el test 5 (el estado que el
manejador deja) y por la verificación manual 11.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con los añadidos de las Fases 1–3 y estos dos:

11. (1 min) Revisar y aprobar con 0/19: el aviso muestra las 4
    líneas con su botón; pulsar «Ir a Configuración» en la línea de
    IVA abre Configuración con el acordeón IVA abierto y los demás
    cerrados. Con 19/19 el aviso desaparece. En modo manual no
    aparece nunca.
12. (2 min) Ciclo con el lote de referencia: generar, abrir el
    borrador, ver partidas, aprobar y exportar en XLSX y CSV; el
    XLSX y el CSV llevan la póliza contabilizada con sus partidas.

## Checklist de la Fase 4

- [x] El aviso aparece solo en modo lifecycle y solo si falta alguna
      cuenta; una línea por categoría incompleta, en el orden del
      mapa.
- [x] Texto exacto «Faltan n cuentas en [categoría]» / «Falta 1
      cuenta en …»; cada línea con su botón «Ir a Configuración».
- [x] El enlace abre Configuración con ese acordeón abierto y los
      demás cerrados.
- [x] El aviso no bloquea: Generar sigue disponible; los estados
      vacíos y las exportaciones siguen donde estaban.
- [x] El ciclo completo (generar → abrir → ver partidas → aprobar →
      exportar XLSX y CSV) sale partida por partida igual que antes;
      el motor y las exportaciones no cambian.
- [x] ASSET_VERSION subido (163 → 164) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 3 (2818
      tests / 2809 pass / 9 fallos preexistentes) → con esta fase
      2825 tests / 2816 pass / 9 fallos (los 7 tests nuevos en verde;
      los 9 son los mismos 9 de la base, por nombre).
- [x] Verificación de 19 campos repetida contra la rama: 19/19.

**Puerta de salida:** generar, abrir un borrador, ver partidas,
aprobar y exportar en ambos formatos con el lote de referencia,
partida por partida igual que antes, y el aviso con enlace cuando
falten cuentas.

**Rollback:** revertir el PR quita el aviso y deja Revisar y aprobar
como estaba en la Fase 3; como el guardado y el motor no cambiaron,
ninguna cuenta ni borrador se pierde.

## Qué sigue

Fase 5 · (según el plan, p. 9 y ss.): el plan de reordenamiento
continúa con las fases siguientes del documento; esta fase cierra el
bloque de Revisar y aprobar. El coordinador hace el push de la rama
`polizas/fase-4-trabajo-diario` y el PR (AV 164).
