# Pólizas — Fase 3 · La fase clave (Configuración por categorías, en acordeón)

Fase 3 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
pp. 7–8, mapa p. 4). Objetivo: que configurar deje de ser una pared de
19 desplegables y pase a ser 4 grupos con avance propio.

- **Base:** rama `polizas/fase-3-reorden` (apilada sobre Fase 2,
  `polizas/fase-2-fuentes` @ `7e5856e8`), sobre `main` `0711efb46`,
  ASSET_VERSION **162 → 163**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** solo se mueve la configuración del motor a
  Configuración. Cada campo conserva nombre, opciones y valor guardado;
  solo cambia su posición y agrupación. No se asigna nada por
  inferencia. El contenido de Revisar y aprobar que mueve la Fase 4 ya
  está ahí; la Fase 4 solo añadirá el aviso de cuentas faltantes.

## 1. Qué se hizo

### 1a. Mapa de categorías — `src/journal/lifecycle-panel.js`

`LIFECYCLE_ACCOUNT_CATEGORIES` (congelado), en el orden exacto del
mapa de la p. 4:

| Acordeón | Campos | Total |
|---|---|---|
| Ingresos y clientes | `sales`, `receivable`, `salesDiscount` | 3 |
| Compras y proveedores | `purchases`, `payable`, `purchasesDiscount`, `adjustmentSettlement` | 4 |
| IVA | `outputVat`, `outputVatPending`, `inputVat`, `inputVatPending`, `outputVatAdjustment`, `inputVatAdjustment` | 6 |
| Bancos por forma de pago | `payment:01`, `payment:02`, `payment:03`, `payment:04`, `payment:28`, `payment:29` | 6 |

Las etiquetas salen de `JOURNAL_ACCOUNT_ROLES` y de
`PAYMENT_FORM_LABELS` (`${code} · ${label}` para bancos). Los bancos
van en orden **explícito** 01, 02, 03, 04, 28, 29 — nunca
`Object.entries(PAYMENT_FORM_LABELS)`, que pinta 28, 29, 01, 02, 03, 04.

También exporta `countCategoryConfigured(accounts, category)` y
`defaultConfigOpenCategories(accounts)` (primer acordeón incompleto,
o `[]` si todo está completo).

### 1b. Render en acordeón — `renderLifecycleConfiguration(state, openCategories)`

- Conserva íntegro: encabezado (eyebrow «02 · MOTOR CFDI LOCAL», h2
  «Reconocimiento y liquidación separados», párrafo PUE/PPD/REP) y la
  rejilla RFC + periodo, arriba de la pestaña.
- Sustituye el `<details class="journal-lifecycle-accounts">` por 4
  acordeones. El texto de ayuda intocable #4 («Selecciona cuentas
  explícitamente. … No se asignan cuentas por inferencia.») va **una
  vez**, encima de los acordeones, íntegro y literal.
- Cada acordeón: `<section class="journal-config-category"
  data-config-category="<id>">` con `<button type="button"
  class="journal-config-category-head" data-journal-config-category="<id>"
  aria-expanded="true|false" aria-controls="journal-config-body-<id>">`
  que muestra título + « · » + avance («IVA · 1/6»), y `<div
  class="journal-config-category-body" id="journal-config-body-<id>" …>`
  con la `<div class="journal-form-grid">` de los `selector()` actuales
  (misma función, mismas etiquetas, mismos valores guardados).
- Desaparecen el `<summary>Configurar cuentas contables de esta
  empresa y sesión</summary>` y el `<h3>Cuenta de caja/banco por forma
  de pago</h3>` (el plan los sustituye por los acordeones; ninguno es
  texto intocable).
- Conserva íntegra al final la nota fiscal intocable #3 («MXN · IVA
  explícito 0%/16% · IVA PPD pendiente. REP reclasifica solo impuestos
  DR originales…»).
- `openCategories`: si es null/undefined, usa
  `defaultConfigOpenCategories(state.lifecycleAccounts)`. Función pura,
  sin mutar estado en el render.

### 1c. Estado abierto — `src/journal/workspace.js`

- `emptyState()`: añade `configOpenCategories: null` (null = sin
  elegir, se deriva el primer incompleto al renderizar). Solo UI en
  memoria: **no** se incluye en `snapshotProfileWorkspace` (al cambiar
  de perfil vuelve al defecto; eso es el paso 8 del plan). Se resetea
  a null en `freshProfileWorkspace()`, en `restoreProfileWorkspace()` y
  en el manejador de cambio de RFC (donde se vacía `lifecycleAccounts`).
- Nueva `renderConfigTab()`: avisos + (modo lifecycle ?
  `renderLifecycleConfiguration(state, openConfigCategories())` :
  `renderRuleSelector()`). `openConfigCategories()` =
  `journalState.configOpenCategories ??
  defaultConfigOpenCategories(journalState.lifecycleAccounts)`.
- Despacho en `renderJournalWorkspace()`: `resolvedTab === "config" ?
  renderConfigTab() : …` (Config ya **no** usa `renderDraftsTab()`).
- `renderDraftsTab()` (Revisar y aprobar): pierde la parte de
  configuración del motor (`renderLifecycleConfiguration` /
  `renderRuleSelector`); quedan avisos + etapa de revisión + sección
  de reglas. Así los 19 campos viven **solo** en Configuración
  (contrato del mapa: cada campo aparece una sola vez).
- Manejador de clic en `bindJournalWorkspace` (antes del genérico de
  pestaña): `[data-journal-config-category]` → alterna la categoría en
  `journalState.configOpenCategories` y `onUpdate()`. Función pura
  exportada `toggleConfigCategoryOpen(open, id, singleOpen)` para
  tests. En viewport angosto (≤760px, vía `window.matchMedia?.(
  "(max-width: 760px)").matches`, con guarda para node) abrir una
  cierra las demás; en escritorio se permite más de una. El re-render
  por cambio de un `<select>` no cierra el acordeón elegido (el abierto
  vive en el estado).

### 1d. CSS — `src/journal/journal.css`

Clases `.journal-config-category`, `.journal-config-category-head`
(botón a todo el ancho, título a la izquierda, avance + chevron a la
derecha), `.journal-config-category-body` y
`.journal-config-help` (el texto #4 conserva su estilo anterior).
Reutiliza los tokens y clases existentes (`.journal-form-grid`, que
ya colapsa a 1 columna a ≤700px). Sin scroll horizontal en móvil.
Las reglas del viejo `<details class="journal-lifecycle-accounts">`
se sustituyen por las nuevas (el elemento ya no existe).

### 1e. Versión

- `ASSET_VERSION` **162 → 163** (archivo raíz, una línea).
- `tests/block56-assistant-panel.test.js:206-208`: «ASSET_VERSION es
  163».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/lifecycle-panel.js` | `LIFECYCLE_ACCOUNT_CATEGORIES` (mapa congelado), `countCategoryConfigured`, `defaultConfigOpenCategories`, `renderLifecycleConfiguration(state, openCategories)` en 4 acordeones |
| `src/journal/workspace.js` | `configOpenCategories: null` en `emptyState()`, reseteos en `freshProfileWorkspace` / `restoreProfileWorkspace` / cambio de RFC / `applyFiscalProfile` (rama manual), `renderConfigTab()`, `openConfigCategories()`, `toggleConfigCategoryOpen()` exportada, manejador de clic del acordeón, `renderDraftsTab()` sin configuración del motor, despacho `config`, comentarios Fase 1/2 actualizados |
| `src/journal/journal.css` | Estilos `.journal-config-category*` + `.journal-config-help`; fuera las reglas del `<details>` viejo |
| `ASSET_VERSION` | 162 → 163 |
| `tests/block56-assistant-panel.test.js` | Test de versión 162 → 163 |
| `tests/block-polizas-reorden-fase3.test.js` | **Nuevo.** 10 tests (ver § 3) |
| `tests/block-polizas-inventario-fase0.test.js` | Test de textos intocables y de estado de referencia repartido por pestaña (ver § 2a) |
| `tests/block-polizas-estructura-fase1.test.js` | Test de reparto por pestaña: el motor vive solo en Configuración (ver § 2a) |
| `tests/journal.test.js` | «Catálogo de cuentas» se comprueba en Configuración (ver § 2a) |
| `docs/polizas-reorden/fase3-reorden.md` | **Nuevo.** Este documento |

No se toca `session-persistence.js` ni `cfdi-policy.js` ni el
`AGENTS.md` del repo.

### 2a. Tests previos actualizados (cambio de alcance previsto, no regresión)

Tres tests suponían la lista plana en Revisar y aprobar; la Fase 3 es
justo el movimiento que rompe ese supuesto (el plan lo ordena en
p. 8):

- **Fase 0, textos intocables:** el `<summary>` y el `<h3>` de bancos
  ya no se pintan (los sustituyen los acordeones; ninguno es texto
  intocable). Las aserciones de #3 y #4 siguen íntegras.
- **Fase 0, estado de referencia:** los 19 desplegables en
  «Sin configurar» se comprueban ahora en Configuración (y que en
  Revisar y aprobar ya no hay ninguno).
- **Fase 1, test de reparto:** Revisar y aprobar tiene 0 desplegables
  y ya no muestra «Reconocimiento y liquidación separados» ni la ayuda
  sin inferencia; Configuración tiene los 19 y ambos textos.
- **`tests/journal.test.js:71`:** «Catálogo de cuentas» (ayuda #4) se
  comprueba en Configuración. El comportamiento que comprueba no
  cambió; solo se fijó la pestaña donde vive el contenido.

### 2b. Desviación encontrada y corregida

El test 8 de la fase (paso 8 del plan: cambio de perfil con
acordeones abiertos no mezcla valores) falló en la primera corrida:
al cambiar del perfil A (con cuentas configuradas) a un perfil B
nuevo, B heredaba las cuentas de A en pantalla. Causa:
`freshProfileWorkspace()` conservaba `lifecycleAccounts` por diseño
documentado («El catálogo y las cuentas se conservan»), mientras que
el manejador de cambio de RFC —el otro camino de «cambiar de
empresa»— sí vacía las cuentas. Eso mezclaba valores entre perfiles,
justo lo que el paso 8 del plan prohíbe. **Corrección:** un perfil
nuevo empieza con `lifecycleAccounts` vacío
(`emptyLifecycleAccounts()`, `lifecycleConfigured = false`); el
catálogo se sigue conservando, y al volver al perfil anterior sus
cuentas se restauran desde su espacio guardado (el snapshot no
cambia). Ningún test previo dependía de heredar las cuentas (la suite
lo confirma). Comentario actualizado en el código.

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-reorden-fase3.test.js` — 10 tests, en verde:

1. Puerta de salida: en Config, 19/19 presentes cada uno una sola
   vez, en el orden del mapa por categoría; bancos en orden 01, 02,
   03, 04, 28, 29; los 4 acordeones en orden; sin `<summary>` plano
   ni `<h3>` de bancos.
2. Encabezados con avance en referencia: «Ingresos y clientes · 0/3»,
   «Compras y proveedores · 0/4», «IVA · 0/6», «Bancos por forma de
   pago · 0/6»; el mapa exportado es el contrato (orden, títulos,
   3/4/6/6, congelado).
3. Por defecto solo el primer incompleto abierto (referencia: solo
   Ingresos); con Ingresos completo, el abierto es Compras; con todo
   completo, todos cerrados.
4. El toggle sobrevive a un re-render (cambiar un select no cierra el
   acordeón elegido); la función pura de un-solo-abierto en angosto
   funciona (abrir una cierra las demás; en escritorio más de una;
   alternar una abierta la cierra).
5. Configurar una cuenta dentro de un acordeón guarda igual que antes
   (mismo `lifecycleAccounts`); la barra pasa de 0/19 a 2/19.
6. Revisar y aprobar ya NO muestra los 19 campos; sigue mostrando
   borradores, etapa de revisión y reglas.
7. Textos intocables #3 y #4 íntegros en Config (la ayuda #4 una sola
   vez); encabezado «Reconocimiento y liquidación separados» +
   explicación PUE/PPD/REP; RFC + periodo arriba de los acordeones.
8. Cambio de perfil con acordeones abiertos no mezcla valores (paso 8
   del plan): perfil A con cuentas y acordeones abiertos → cambio a
   perfil B → no aparecen las cuentas de A; los abiertos vuelven al
   defecto (solo Ingresos).
9. Modo manual: Config muestra el selector de regla y Revisar y
   aprobar no lo muestra.
10. CSS: acordeones con botón a todo el ancho y cuerpo con la rejilla
    existente.

Las pruebas de las Fases 0–2 siguen en verde con los ajustes de
§ 2a.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con los añadidos de las Fases 1–2 y estos dos:

11. (1 min) Configuración: 4 acordeones («Ingresos y clientes · 0/3»,
    «Compras y proveedores · 0/4», «IVA · 0/6», «Bancos por forma de
    pago · 0/6»); solo Ingresos abierto. Al configurar una cuenta, el
    avance sube (p. ej. «IVA · 1/6») y la barra dice «Cuentas 1/19»;
    al cambiar de pestaña y volver, el acordeón sigue abierto.
12. (1 min) Revisar y aprobar no muestra ningún desplegable de cuentas;
    en móvil (≤760px) abrir un acordeón cierra los demás y no hay
    scroll horizontal.

## Checklist de la Fase 3

- [x] Los 19 campos viven solo en Configuración, en 4 acordeones del
      mapa (3/4/6/6), cada uno una sola vez.
- [x] Bancos en orden 01, 02, 03, 04, 28, 29 (explícito, no
      `Object.entries`).
- [x] Cada acordeón muestra su avance («IVA · 1/6») y la barra el
      total (0/19 a 19/19); ambos coinciden siempre.
- [x] Por defecto solo el primer acordeón incompleto abierto; los
      completos entran cerrados.
- [x] Un valor guardado antes del cambio se ve igual después, en su
      nueva categoría (mismo `lifecycleAccounts`).
- [x] Encabezado, RFC + periodo, ayuda sin inferencia (#4) y nota
      fiscal (#3) íntegros en Configuración.
- [x] Revisar y aprobar ya no muestra la configuración del motor.
- [x] Cambio de perfil con acordeones abiertos no mezcla valores
      (paso 8; ver § 2b).
- [x] En viewport angosto, un solo acordeón abierto a la vez; en
      escritorio, más de uno.
- [x] ASSET_VERSION subido (162 → 163) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 2 (2808
      tests / 2799 pass / 9 fallos preexistentes) → con esta fase
      2818 tests / 2809 pass / 9 fallos (los 10 tests nuevos en verde;
      los 9 son los mismos 9 de la base, por nombre).
- [x] Verificación de 19 campos repetida contra la rama: 19/19.

**Puerta de salida:** configurar las 19 cuentas desde la pestaña
produce exactamente el mismo estado guardado que configurarlas hoy.

**Rollback:** revertir el PR restaura la lista plana; como el guardado
no cambió, ninguna cuenta configurada se pierde. (La corrección de
§ 2b también se revierte: un perfil nuevo volvería a heredar las
cuentas del anterior hasta que se reabra la fase.)

## Qué sigue

Fase 4 · El trabajo diario (Revisar y aprobar: borradores sin
estorbos): mueve el bloque «Revisa antes de aprobar» con su botón
Generar, deja las exportaciones XLSX/CSV, y añade el aviso con enlace
cuando falten cuentas («Faltan n cuentas en [categoría]», que abre
Configuración en ese acordeón). Trabaja sobre la rama de esta fase
(`polizas/fase-3-reorden`).
