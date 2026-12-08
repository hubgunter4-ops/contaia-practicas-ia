# Pólizas — Fase 6 · Pulido y verificación (móvil, recarga y producción)

Fase 6 y última del plan de reordenamiento de Pólizas
(`plan-reordenar-polizas.pdf`, p. 11). Objetivo: repasar la página
completa en ancho de teléfono, probar la recarga a mitad de trabajo y
el cambio de perfil y de sesión, repetir la regresión completa de la
Fase 0 sobre la página ya reordenada y verificar en producción.

- **Base:** rama `polizas/fase-6-pulido` (desde
  `polizas/fase-5-vistas-hermanas` @ `c9145505`), sobre `main`
  `0711efb46`, ASSET_VERSION **165 → 166**.
- **Fecha:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en
  `src/journal/`.
- **Regla de esta fase:** pulido y verificación; no se mueve ningún
  bloque ni cambia ningún flujo. Solo se corrige lo que la revisión
  encuentra roto y se fija con tests lo que ya funcionaba.

## 1. Qué se hizo

### 1a. Paso 1 del plan: móvil — una corrección real: la barra resumen quedaba tapada por el topbar — `src/journal/journal.css`

La revisión de móvil encontró un defecto real, no un repaso sin
hallazgos. La barra resumen fija de la Fase 1 se colocó con
`top: 59px` en escritorio y `top: 45px` a ≤760px, suponiendo un
topbar de una fila de 59px/45px. Ese supuesto ya no es verdad:

- El topbar es pegajoso (`position: sticky; top: 0; z-index: 900`,
  `src/styles.css:3690`, rediseño #223).
- A ≤1000px se reacomoda en **dos filas** (`styles.css`, Bloque 36:
  `.section-tabs` pasa a una fila propia de ancho completo,
  `order: 2; width: 100%`): la altura real es ~80px a 761–1000px
  (logo 38px + pestañas 38px + gap) y ~90px a ≤760px (padding 7px +
  logo 32px / controles de sesión ~36px + gap 4px + pestañas 36px +
  padding 7px).
- A ≤760px el `height: 45px` que cita el comentario de la Fase 1 ya
  no manda: una regla posterior del mismo media (Bloque 43) fija
  `height: auto; min-height: 78px`.

Con `top: 45px`, al hacer scroll en el teléfono la barra resumen se
pegaba 45px por debajo del topbar pegajoso de ~90px: quedaba
**tapada por el topbar** (z-index 900 > 50), justo la pieza central
de la Fase 1 («la barra resume el estado sin bajar la página»).

**Corrección (CSS, solo `journal.css`):** desplazamientos con margen
para que la barra siga visible sin adivinar el píxel exacto:

- `>1000px`: `top: 59px` (sin cambio; topbar de una fila, 59px).
- `≤1000px`: `top: 86px` (topbar de dos filas, ~80px).
- `≤760px`: `top: 98px` (topbar de dos filas, ~90px).

El mismo motivo tapaba el anclaje `#contenido`: su
`scroll-margin-top` global es 72px y tampoco libra las dos filas en
móvil. Se añade `#contenido.journal-page { scroll-margin-top: 98px }`
a ≤1000px, con la especificidad justa para vencer la regla global
sin tocar `styles.css`.

Límite conocido: si a ≤320px el topbar se reacomoda en tres filas
(migas + sesión no caben en una), 98px podría no librarlo. Es un
ancho residual, fuera del teléfono de referencia del plan; queda
anotado para la verificación visual en producción (§ 5).

Lo que ya estaba bien y solo se fija con tests (§ 3, tests 1–3):

- La fila de 9 pestañas hace scroll interno (`overflow-x: auto`,
  botones `nowrap`): no empuja la página.
- La página no fija ningún ancho mayor que el viewport
  (`width: min(100%, 1380px)`); las rejillas colapsan a una columna
  a ≤700px (fuentes, formulario, reglas) y la revisión a una columna
  con botones a todo el ancho.
- Las partidas dejan de ser tabla ancha y pasan a tarjetas a ≤700px;
  la tabla de catálogo (min-width 720px) vive dentro de un contenedor
  con scroll propio, no de la página.
- La barra de contexto y los totales también colapsan en columna;
  los acordeones de Configuración tienen botón a todo el ancho y
  título con salto de línea.

### 1b. Paso 2 del plan: recarga a mitad de trabajo — el mecanismo ya funcionaba; se fija con tests

No hizo falta tocar código. El mecanismo existe desde el Bloque 37
y la Fase 3 y se verificó por primera vez de punta a punta (§ 3,
tests 4–5):

- La isla guarda el estado en cada render (`island.js`:
  `saveJournalSession` a `sessionStorage` + copia al servidor con
  debounce de 1 s) y lo restaura al montar (`loadJournalSession` +
  `applySavedSessionState`, con el handoff fresco por encima).
- `pickJournalState` guarda lo que pide el plan: fuentes elegidas
  (`selectedSourceIds`), cuentas (`lifecycleAccounts`, incluida la
  cuenta a medio configurar), borradores y borrador abierto
  (`drafts`, `activeDraftId`), pestaña activa y perfil con sus
  espacios de trabajo. Las fuentes se re-sincronizan desde el
  análisis CFDI vigente, que vive en su propio almacén (Bloque 37).
- Los acordeones abiertos NO se guardan (Fase 3, solo UI en memoria):
  tras la recarga vuelven al defecto (primer incompleto). Lo que
  reaparece es el **valor** de la cuenta a medio configurar, que es
  lo que pide el plan; el test 5 lo fija así.

### 1c. Paso 3 del plan: cambio de perfil y de sesión — el mecanismo ya funcionaba; se fija con tests

No hizo falta tocar código. El mecanismo existe desde los Puntos 3
y 4 y la Fase 3 y se verifica ahora sobre la superficie visible
(§ 3, tests 6–7):

- Al cambiar de perfil, `applyFiscalProfile` guarda el espacio
  actual y restaura el del perfil nuevo (o empieza limpio: cuentas
  vacías, Fase 3); vacía la selección de fuentes, devuelve la
  pestaña al inicio del flujo (`drafts`, que se resuelve por
  contexto) y los acordeones abiertos al defecto (`null`).
- La barra de contexto, la barra resumen, las pestañas y los
  acordeones muestran solo datos del perfil activo (test 7: cambio
  A → B con acordeones abiertos y vuelta a A, con el HTML
  renderizado en cada paso).
- Cambio de sesión: el ámbito de `sessionStorage` es el usuario
  (`src/app/session-scope.js`); cargar con otro ámbito devuelve
  `null` y no se restaura nada (test 6). El trabajo de Pólizas vive
  por **perfil fiscal**, no por sesión de Pagos: dos sesiones de
  Pagos bajo el mismo perfil comparten el espacio de ese perfil por
  diseño (Pólizas no tiene selector de sesión propio); el cambio de
  sesión con otro perfil sí cambia todo el espacio. Queda anotado
  como límite de diseño, no como defecto.

### 1d. Paso 4 del plan: regresión completa de la Fase 0 sobre la página reordenada

Repetida en automatizado (§ 3, test 8) y en manual (§ 5b del
inventario + añadidos de las Fases 1–5 y de esta fase, abajo):

- El estado de referencia se lee igual: encabezado, «Fuentes
  pendientes», barra de contexto, contadores `Fuentes 0 · Cuentas
  0/19 · Borradores 0 · Reglas 0`, fuentes 0/0 con sus dos botones,
  19 desplegables en «Sin configurar» en Configuración, estados
  vacíos de borradores y de reglas, textos intocables.
- Las 9 pestañas abren con su contenido y volver a Fuentes deja
  todo como estaba.
- El generador de reglas ya NO está en Revisar y aprobar (Fase 5):
  solo en Reglas.
- Verificación de 19 campos repetida contra la rama (§ 4):
  **19/19 COINCIDE**.

### 1e. Paso 5 del plan: verificación en producción — PENDIENTE

No se pudo completar, y no se finge: producción sigue sirviendo
**AV 151** porque Vercel no creó ningún despliegue de los 15
rediseños fusionados en `main` (AV 160), y los 6 PRs de Pólizas
(#228–#233) siguen abiertos y sin fusionar. El paso queda pendiente
de las fusiones + el despliegue, con esa razón exacta. La
verificación local de los pasos 1–4 está completa (§ 3 y § 4).

### 1f. Versión

- `ASSET_VERSION` **165 → 166** (archivo raíz, una línea, sin salto
  final, como antes). La fase toca `src/journal/journal.css`, así
  que la guarda de versión exige subirla.
- `tests/block56-assistant-panel.test.js`: «ASSET_VERSION es 166».

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `src/journal/journal.css` | Barra resumen: `top: 86px` a ≤1000px y `top: 98px` a ≤760px (antes 45px); `#contenido.journal-page` con `scroll-margin-top: 98px` a ≤1000px; comentario Fase 6 con la causa |
| `ASSET_VERSION` | 165 → 166 |
| `tests/block56-assistant-panel.test.js` | Test de versión 165 → 166 |
| `tests/block-polizas-estructura-fase1.test.js` | El test de la barra resumen fija el nuevo desplazamiento Fase 6 (86px ≤1000px, 98px ≤760px; antes 45px) |
| `tests/block-polizas-pulido-fase6.test.js` | **Nuevo.** 8 tests (ver § 3) |
| `docs/polizas-reorden/fase6-pulido.md` | **Nuevo.** Este documento |

No se toca `workspace.js`, `lifecycle-panel.js`,
`session-persistence.js`, `island.js`, `styles.css`, `main.js`,
`catalog.js` ni el `AGENTS.md` del repo. Los pasos 2–4 no
necesitaron cambios de código: el mecanismo ya existía y esta fase
lo verifica y lo fija con tests.

### 2a. Desviaciones encontradas y corregidas (código, no solo tests)

1. **Barra resumen tapada en móvil.** `top: 45px` a ≤760px la
   dejaba bajo el topbar pegajoso de dos filas (~90px). **Corrección
   (CSS):** 86px a ≤1000px y 98px a ≤760px, con la causa documentada
   en el comentario y fijada por los tests 1–2.
2. **Anclaje `#contenido` tapado en móvil.** `scroll-margin-top:
   72px` global no libra las dos filas del topbar. **Corrección
   (CSS):** `#contenido.journal-page { scroll-margin-top: 98px }` a
   ≤1000px, sin tocar `styles.css`.
3. **Ajustes en tests de esta fase (no en código de producción).**
   - El test de la Fase 1 fijaba `top: 45px` a ≤760px: era el
     comportamiento que esta fase cambia, así que ahora fija 86px a
     ≤1000px y 98px a ≤760px (§ 2).
   - El texto «Revisa antes de aprobar» también vive en la
     descripción del encabezado: el test de cambio de perfil
     comprueba la sección (`journal-review-stage`), no la cadena.
   - La opción «Sin configurar» está en los 19 desplegables aunque
     uno tenga valor: el test de recarga cuenta los `selected` (1),
     no los «Sin configurar» (19).
   - Dos regex de CSS con `[^}]*` no cruzaban la primera `}` del
     bloque media: usan `[\s\S]*?`.

## 3. Prueba de regresión

### 3a. Automatizada

`tests/block-polizas-pulido-fase6.test.js` — 8 tests, en verde:

1. Premisa del arreglo (móvil): el topbar es de dos filas a ≤1000px
   (`.section-tabs` en fila propia), min-height 78px a ≤760px y
   pegajoso con z-index 900. Si el topbar cambia, el test recuerda
   revisar el desplazamiento de la barra.
2. Móvil, barra resumen: `sticky`, `top: 59px` en escritorio,
   `86px` a ≤1000px, `98px` a ≤760px; la regla vieja de 45px ya no
   existe; `#contenido.journal-page` con `scroll-margin-top: 98px`.
3. Móvil, sin scroll horizontal de página: ancho de página acotado,
   pestañas con scroll interno, rejillas a una columna a ≤700px,
   revisión a una columna con botones a todo el ancho, partidas
   como tarjetas, tabla de catálogo con scroll propio, contexto y
   totales en columna, acordeones a todo el ancho.
4. Recarga (Revisar y aprobar): con fuentes seleccionadas y un
   borrador abierto de $1,160.00, guardar → vaciar el estado →
   restaurar → renderizar reaparece la fuente seleccionada
   (checkbox marcado, «1 seleccionada(s) · 1 disponible(s)»), el
   borrador abierto («Revisión 1», $1,160.00) y la pestaña activa.
5. Recarga (Configuración): con solo Ventas configurada (1/19),
   guardar → vaciar → restaurar reaparece el valor (una sola
   opción `401-VENTAS` seleccionada, «Cuentas 1/19») y el acordeón
   abierto es el primer incompleto (Ingresos y clientes).
6. Cambio de sesión: guardar con ámbito `user-1` y cargar con
   `user-2` o `anonymous` devuelve `null`; con `user-1` restaura.
7. Cambio de perfil (A → B → A): con acordeones abiertos y una
   fuente seleccionada, B muestra solo sus datos (barra con su
   nombre/RFC/periodo, `Cuentas 0/19 · Borradores 0 · Reglas 0`,
   Fuentes como pestaña resuelta, 19 «Sin configurar», «Aún no hay
   borradores», selección vacía); al volver, A recupera barra,
   cuentas (1/19), borrador y regla.
8. Regresión Fase 0: el estado de referencia se lee igual en la
   página reordenada — encabezado, estado, barra, contadores,
   fuentes 0/0 con sus botones, textos intocables, las 9 pestañas
   con su contenido, 19 «Sin configurar» en Configuración con la
   nota de IVA/REP y la ayuda sin inferencia, estados vacíos de
   borradores y reglas (generador solo en Reglas), y vuelta a
   Fuentes sin cambios.

### 3b. Manual (repetir en cada fase)

La prueba de regresión manual de la Fase 0 (§ 5b del inventario),
con los añadidos de las Fases 1–5 y estos dos:

15. (2 min) En ancho de teléfono (la captura original es móvil):
    hacer scroll con la página cargada: la barra resumen queda
    visible bajo el topbar, sin taparse; las 9 pestañas se recorren
    con scroll interno sin scroll horizontal de página; los
    acordeones de Configuración abren a todo el ancho y sus
    desplegables caben en una columna.
16. (3 min) A mitad de trabajo (fuentes elegidas, una cuenta a
    medio configurar, un borrador abierto): recargar la página; todo
    reaparece. Cambiar de perfil fiscal en Herramientas y volver:
    cada perfil muestra solo sus datos. Cambiar de sesión: no se
    mezcla el trabajo de la sesión anterior.

## 4. Verificación de 19 campos

Script `verificar-19-campos-fase6.py` (variante del de la Fase 5,
contra `polizas/fase-6-pulido` por API): **19/19 COINCIDE**;
estructura Fase 6 OK (la corrección de la barra no toca los campos:
19 desplegables en 4 acordeones, orden del plan 01–04–28–29).

## Checklist de la Fase 6

- [x] Móvil: pestañas, acordeones y barra sin cortes ni scroll
      horizontal; la barra resumen ya no queda tapada por el topbar
      de dos filas (tests 1–3; corrección CSS).
- [x] Recarga a mitad de trabajo: fuentes elegidas, cuenta a medio
      configurar y borrador abierto reaparecen (tests 4–5).
- [x] Cambio de perfil y de sesión: barra, pestañas y acordeones
      muestran solo datos del perfil activo; otro ámbito no restaura
      nada (tests 6–7).
- [x] Regresión completa de la Fase 0 sobre la página ya reordenada
      (test 8 + verificación 19/19, § 4).
- [ ] Verificación en producción: **PENDIENTE** de fusiones +
      despliegue (producción sigue en AV 151; ver § 1e). No se finge
      ni se da por hecho.
- [x] ASSET_VERSION subido (165 → 166) y verificado con
      `node scripts/check-asset-version.mjs --changed-files …` (OK).
- [x] Suite completa sin fallos nuevos: base de la Fase 5 (2831
      tests / 2822 pass / 9 fallos preexistentes) → con esta fase
      2839 tests / 2830 pass / 9 fallos (los 8 tests nuevos en verde;
      los 9 son los mismos 9 de la base, por nombre — ver
      `fallos-fase6.txt`).

**Puerta de salida:** la página nueva hace todo lo que hacía la
anterior, con el trabajo diario a un toque de distancia.

**Rollback:** revertir el PR devuelve la barra resumen a `top:
45px` en móvil (tapada por el topbar) y quita los tests de la Fase 6;
ningún dato guardado se toca (la fase no cambia persistencia ni
estado).

## Cierre del plan (Fases 0–6)

| Fase | PR | Rama | Estado | AV |
|---|---|---|---|---|
| 0 · Inventario | #228 | `polizas/fase-0-inventario` | Abierto, sin fusionar | 160 |
| 1 · Estructura | #229 | `polizas/fase-1-estructura` | Abierto, sin fusionar | 161 |
| 2 · Fuentes | #230 | `polizas/fase-2-fuentes` | Abierto, sin fusionar | 162 |
| 3 · Reorden | #231 | `polizas/fase-3-reorden` | Abierto, sin fusionar | 163 |
| 4 · Trabajo diario | #232 | `polizas/fase-4-trabajo-diario` | Abierto, sin fusionar | 164 |
| 5 · Vistas hermanas | #233 | `polizas/fase-5-vistas-hermanas` | Abierto, sin fusionar | 165 |
| 6 · Pulido y verificación | #234 | `polizas/fase-6-pulido` | Abierto, sin fusionar (este PR) | 166 |

Las 7 fases están implementadas y verificadas en local; los 7 PRs
están abiertos y sin fusionar. La fusión y el despliegue a
producción (y con ellos el paso 5 de esta fase) esperan la palabra
de Manuel. La aceptación global del plan (p. 11) se comprueba en
producción cuando los PRs fusionen y Vercel despliegue: la barra
resume el estado sin bajar la página; las 19 cuentas viven en sus 4
categorías con el mismo guardado; el ciclo de borradores y las
exportaciones son idénticos a los de hoy; y ninguna vista hermana
muestra bloques duplicados.
