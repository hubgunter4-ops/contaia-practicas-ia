# Pólizas — Fase 5 · Vistas hermanas (Reglas fuera del final de la página)

Fase 5 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
p. 10). Objetivo: cerrar la duplicidad — cada vista hermana vive en su
pestaña y en ningún otro sitio. El bloque «Genera reglas cuando tú lo
pides» sale del final de «Contexto y pólizas» (en el código actual, el
final de Revisar y aprobar) y queda solo en la pestaña Reglas.

- **Base:** rama `polizas/fase-5-vistas-hermanas` (desde
  `polizas/fase-4-trabajo-diario` @ `1ae1a714`), sobre `main`
  `0711efb46`, ASSET_VERSION **164 → 165**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** solo se mueve el generador de reglas de
  pestaña. Borradores, configuración, exportaciones, fuentes y el
  motor no cambian: el ciclo completo debe salir igual que antes.

## 1. Qué se hizo

### 1a. Paso 1 del plan: quitar el bloque del final de Revisar y aprobar — `src/journal/workspace.js`

`renderDraftsTab()` ya no concatena `${renderRuleGeneratorSection()}`
al final de la etapa de revisión. Revisar y aprobar queda solo con lo
suyo: aviso de cuentas faltantes (Fase 4), «Revisa antes de aprobar»
con el botón Generar, exportaciones XLSX y CSV, lista de borradores y
detalle de partidas. Ninguno de esos bloques se movió ni cambió.

### 1b. Paso 2 del plan: el generador vive solo en Reglas — `src/journal/workspace.js`

`renderRulesTab()` ahora devuelve `${renderRuleGeneratorSection()}`
seguido de la sección «Plantillas editables» que ya vivía ahí. El
generador llega íntegro, sin tocarlo: botón «Generar regla»
(`data-rule-generate`, deshabilitado sin facturas seleccionadas) y sus
contadores actuales — propuestas, confirmadas, editadas, rechazadas,
aceptación, precisión de la primera sugerencia y reutilizaciones — más
la lista de reglas confirmadas y el texto honesto («No valida ante el
SAT, no emite dictámenes…»). El generador va antes que las plantillas.

Comentarios actualizados en `workspace.js` (cabecera de pestañas y
`renderJournalWorkspace`): desde esta fase el generador vive solo en
Reglas y ninguna otra pestaña lo arrastra.

### 1c. Paso 3 del plan: la regla de oro no cambia

Una regla se genera solo a petición, nunca al cargar un análisis, y
nada se contabiliza solo. No se tocó `rule-generator.js` ni ningún
manejador: el botón, las propuestas, la confirmación y las métricas
siguen exactamente igual, solo cambia la pestaña donde se ven. Los
tests de `tests/block34-rule-generator.test.js` que antes abrían la
pestaña `review` para ver el generador ahora abren `rules`
(§ 2a); el test «cargar el análisis no genera propuestas» sigue
comprobando la regla de oro en su nueva casa.

### 1d. Paso 4 del plan: las cinco vistas hermanas abren limpias

Notas de crédito, Cierre del mes, Auditoría global, Auditoría parcial
y Catálogo ya renderizaban solo su propio contenido (cada una con su
`render*Tab()`); esta fase lo comprueba por primera vez con tests
(§ 3, test 4): ninguna arrastra el generador de reglas, ni la etapa de
revisión, ni los acordeones de Configuración, ni el selector de
fuentes, ni la lista de borradores. No hizo falta tocar su código.

### 1e. Paso 5 del plan: ningún enlace interno ni marcador viejo queda roto

El enrutado por hash es por sección, no por pestaña: `#polizas`
(`appHash: "polizas"` en `src/tools/catalog.js`, herramienta
`accounting`, sección `journal`) sigue abriendo Pólizas, y las 9
pestañas siguen resolviendo por su id (`resolveJournalTab`) y
enlazándose por `data-journal-tab` en la fila de pestañas. La Fase 5
no toca `main.js` ni `catalog.js`. El test 6 (§ 3) lo fija: el
catálogo conserva `appHash "polizas"` → sección `journal`, los 9 ids
resuelven tal cual, `drafts` sigue resolviéndose por contexto y la
fila de pestañas enlaza exactamente los 9 ids.

### 1f. Paso 6 del plan: ir y volver conserva el estado

Las pestañas solo muestran u ocultan; el estado sigue siendo el único
que ya existe (`journalState`, diseño de la Fase 1). El test 5 (§ 3)
lo recorre: con fuentes seleccionadas, 19/19 cuentas y un borrador
abierto, pasar por Reglas, las cinco vistas hermanas, Configuración y
Fuentes y volver a Revisar y aprobar deja fuentes, selección, cuentas
y borrador activo intactos, y el borrador sigue en pantalla.

### 1g. Versión

- `ASSET_VERSION` **164 → 165** (archivo raíz, una línea, sin salto
  final, como antes).
- `tests/block56-assistant-panel.test.js`: «ASSET_VERSION es 165».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/workspace.js` | `renderDraftsTab()` sin `${renderRuleGeneratorSection()}`; `renderRulesTab()` con el generador antes de «Plantillas editables»; comentarios de reparto actualizados |
| `ASSET_VERSION` | 164 → 165 |
| `tests/block56-assistant-panel.test.js` | Test de versión 164 → 165 |
| `tests/block-polizas-estructura-fase1.test.js` | El test de reparto por pestaña ya no espera el generador en Revisar y aprobar (`doesNotMatch`, nota Fase 5) |
| `tests/block-polizas-reorden-fase3.test.js` | El test «Revisar y aprobar ya NO muestra los 19 campos» ya no espera el generador ni las confirmadas en esa pestaña |
| `tests/block-polizas-inventario-fase0.test.js` | El estado de referencia comprueba las confirmadas en Reglas, no en Revisar y aprobar |
| `tests/block34-rule-generator.test.js` | Los 2 tests que abrían `review` para ver el generador abren `rules` (comentarios Fase 5) |
| `tests/block-polizas-vistas-hermanas-fase5.test.js` | **Nuevo.** 6 tests (ver § 3) |
| `docs/polizas-reorden/fase5-vistas-hermanas.md` | **Nuevo.** Este documento |

No se toca `rule-generator.js`, `lifecycle-panel.js`,
`journal.css`, `session-persistence.js`, `cfdi-policy.js`,
`main.js`, `catalog.js` ni el `AGENTS.md` del repo.

### 2a. Desviaciones encontradas y corregidas (solo en tests, no en código de producción)

1. **Conteo de la sección del generador.** El primer test contaba
   la cadena `journal-rule-generator` y encontraba 3 en Reglas: la
   clase de la sección, su `id` y su `aria-labelledby` contienen la
   misma cadena. **Corrección (test):** contar la etiqueta exacta
   `<section class="journal-rule-generator"` (1 en Reglas, 0 en las
   demás) y el mismo patrón en el `doesNotMatch` de las vistas
   hermanas.
2. **Ajustes en tests de fases anteriores.** Tres tests fijaban el
   generador en Revisar y aprobar (Fase 1 reparto, Fase 3 «sigue
   mostrando … reglas», Fase 0 estado de referencia) y dos de
   `block34` abrían `review` para verlo: era el comportamiento que
   esta fase cambia, así que se actualizaron a la nueva ubicación
   (§ 2). Ningún otro test suponía el generador en Revisar y aprobar.

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-vistas-hermanas-fase5.test.js` — 6 tests, en verde:

1. Reglas aparece en un solo lugar: «Genera reglas cuando tú lo
   pides» aparece 1 vez en la pestaña Reglas y 0 en las otras 8
   (Fuentes, Revisar y aprobar, Configuración, Notas de crédito,
   Cierre del mes, Auditoría global, Auditoría parcial, Catálogo);
   lo mismo para la sección `journal-rule-generator`.
2. La pestaña Reglas conserva el botón Generar regla
   (`data-rule-generate`), la regla de oro («Solo se genera al
   pulsar»), los 6 contadores del plan (Propuestas, Confirmadas,
   Editadas, Rechazadas, Aceptación, Reutilizaciones), el estado
   vacío de confirmadas y las «Plantillas editables» después del
   generador.
3. Puerta de salida (conteo de la barra): con 0 reglas confirmadas
   la barra dice «Reglas 0» y Reglas muestra 0 tarjetas; con 1 regla
   confirmada la barra dice «Reglas 1» y Reglas muestra 1 tarjeta
   con su etiqueta y sus reutilizaciones.
4. Las cinco vistas hermanas abren limpias: cada una muestra su
   propio encabezado y ninguna contiene el generador, la etapa de
   revisión, los acordeones de Configuración, el selector de fuentes
   ni la lista de borradores.
5. Ir y volver entre vistas no pierde estado: con fuentes
   seleccionadas, 19/19 cuentas y un borrador abierto (generado del
   ciclo con la factura PUE de $1,160.00 de la Fase 4), recorrer
   Reglas, las cinco hermanas, Configuración y Fuentes y volver a
   Revisar y aprobar deja fuentes, selección, cuentas, borrador y
   borrador activo intactos; el borrador sigue en pantalla
   («Revisión 1», $1,160.00).
6. Ningún enlace ni marcador roto: el catálogo conserva `appHash
   "polizas"` → sección `journal` (herramienta `accounting`); los 9
   ids de pestaña resuelven tal cual; `drafts` sigue resolviéndose
   por contexto (0 fuentes → Fuentes); la fila de pestañas enlaza
   exactamente los 9 ids por `data-journal-tab`.

Sobre el ciclo (paso 6 del plan): el test 5 reutiliza el generador
del ciclo de la Fase 4 (`generateLifecycleDrafts` con los valores del
botón Generar y la factura PUE de $1,160.00), sin tocar el motor ni
las exportaciones; los tests de ciclo y exportación de la Fase 4
siguen en verde sin tocarlos.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con los añadidos de las Fases 1–4 y estos dos:

13. (1 min) Abrir Pólizas e ir a Reglas: el bloque «Genera reglas
    cuando tú lo pides» está ahí, con su botón y sus contadores.
    Ir a Revisar y aprobar: ya no está al final de la página. Las
    cinco vistas hermanas muestran solo lo suyo.
14. (2 min) Con un borrador abierto, cambiar de vista varias veces
    y volver: el borrador, las fuentes y las cuentas siguen donde
    estaban. Entrar con el marcador `#polizas`: abre Pólizas.

## Checklist de la Fase 5

- [x] Reglas aparece en un solo lugar: el generador solo en la
      pestaña Reglas, en ninguna otra (test 1).
- [x] La pestaña Reglas conserva botón Generar regla y los 6
      contadores del plan, más las plantillas editables (test 2).
- [x] La regla de oro se mantiene: solo a petición, nunca al cargar
      un análisis; nada se contabiliza solo (test 2 + block34).
- [x] Las cinco vistas hermanas abren limpias, sin bloques
      prestados (test 4).
- [x] Ningún enlace interno ni marcador viejo (`#polizas` y sus
      vistas) queda roto (test 6).
- [x] Ir y volver entre vistas conserva fuentes, cuentas y borrador
      abierto (test 5).
- [x] ASSET_VERSION subido (164 → 165) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 4 (2825
      tests / 2816 pass / 9 fallos preexistentes) → con esta fase
      2831 tests / 2822 pass / 9 fallos (los 6 tests nuevos en verde;
      los 9 son los mismos 9 de la base, por nombre — ver
      `fallos-fase5.txt`).
- [x] Verificación de 19 campos repetida contra la rama:
      **19/19 COINCIDE**; estructura Fase 5 OK (generador solo en
      Reglas: 2 llamadas a `renderRuleGeneratorSection` — definición
      + llamada en `renderRulesTab`; 0 en Revisar y aprobar).

**Puerta de salida:** no queda ningún bloque duplicado entre
pestañas y el conteo de reglas de la barra coincide con la pestaña
Reglas.

**Rollback:** revertir el PR restaura el bloque de reglas al final
de la página; las reglas guardadas no se tocan.

## Qué sigue

Fase 6 · Pulido y verificación (plan, p. 11, última fase): móvil,
recarga a mitad de trabajo, cambio de perfil y de sesión, regresión
completa de la Fase 0 sobre la página ya reordenada y verificación en
producción. El coordinador hace el push de la rama
`polizas/fase-5-vistas-hermanas` y el PR (AV 165).
