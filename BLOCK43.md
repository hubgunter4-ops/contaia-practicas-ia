# Bloque 43 — Navegación y aula en web y móvil

Vídeo del usuario (2026-11-11, teléfono 1080×2400, 18 s): el logo de la barra
no llevaba a inicio, Clases y Herramientas no desplegaban, el aula y #nora se
veían cortadas por la derecha y al navegar entre secciones la pantalla quedaba
en blanco ~1 s. Alcance: los 4 puntos, en web y móvil, a 390, 980 y 1280 px
(el teléfono del usuario renderiza a ~980 px, vista de escritorio; el añadido
del usuario pidió sumar el escritorio de PC a 1280 px).

## 1. El logo no llevaba a inicio

**Causa raíz (dos capas).** La barra usaba un `<div class="breadcrumb">` con la
imagen y el texto CONTAIA, sin enlace ni botón. Y aunque el shell ya tenía
botones `data-nav="home"` (marca del sidebar, «Inicio» de la navegación móvil
inferior), **el manejador de clics del shell no tenía ninguna rama `data-nav`**:
el único `data-nav` vivía en `handleLearningClick`, que solo recibe clics
dentro de la isla de aprendizaje. Verificado en vivo antes del arreglo: a
390 px el «Inicio» móvil era visible y clicable pero no hacía nada (se quedaba
en #nora); lo mismo valía para la marca del sidebar. La portada pública ya lo
tenía como enlace y no se tocó.

**Arreglo.** La marca de la barra es ahora `<button class="topbar-brand"
data-nav="home">` (logo + CONTAIA, 38 px) y el manejador del shell ganó una
rama `data-nav` que replica la de la isla (panel principal o práctica,
`render()`, foco y scroll arriba). La marca queda visible también a ≤760 px
(antes `.breadcrumb { display: none; }` en dos bloques): solo se ocultan el
separador `/` y la etiqueta de la vista.

## 2. Clases y Herramientas no desplegaban

**Causas raíz (cuatro, no una).**

1. **Recorte.** Son `<details>` nativos dentro de `.section-tabs`, que a
   ≤1000 px tiene `overflow-x: auto`; el desplegable absoluto quedaba
   recortado por ese contenedor. Reproducido a 980 px: `open: true`,
   `position: absolute`, pero `elementFromPoint` devolvía el contenido de
   detrás. A 390 px el CSS ya los fijaba (`position: fixed`) y se veían; a
   1280 px el absoluto se veía.
2. **Sin cierre.** No existía JS de cierre: Escape no cerraba en ningún ancho
   y tocar fuera solo cerraba de forma incidental (el clic caía en algo que
   re-renderizaba).
3. **Elegir una clase no navegaba.** Los elementos del menú usan
   `data-class-module`, que también solo se resolvía dentro de la isla.
   Verificado en vivo antes del arreglo: clicar «modulo-02» en la barra no
   cambiaba la clase ni cerraba el menú. (Los elementos de Herramientas usan
   `data-section` y sí funcionaban cuando el desplegable era visible.)
4. **Sin estado accesible.** Los resúmenes no tenían `aria-expanded` y el
   desplegable de Clases no tenía `id` para `aria-controls`.

**Arreglo.** `anchorNavMenu()` ancla el desplegable como `fixed` bajo su
pestaña a ≤1000 px (medido con `getBoundingClientRect`, con clamp a 10 px de
los bordes); a >1000 px manda el CSS absoluto habitual. Un respaldo CSS fija
los desplegables a 761–1000 px (`top: 108px`) por si el JS no corre. El
`toggle` sincroniza `aria-expanded` y cierra el otro menú. Cierre al tocar
fuera (listener de documento en captura), con Escape (devuelve el foco al
resumen), al elegir un elemento (el `render()` destruye el menú) y al hacer
scroll de página (la barra no es sticky y el desplegable fijo quedaría
flotando; no se cierra al desplazar dentro del propio desplegable). Al
desplazar las pestañas en horizontal se re-ancla en vez de flotar. El
manejador del shell ganó una rama `data-class-module` que replica la de la
isla (cambio de clase con reinicio de fase y `persistProgress()`), con
`render()` en vez de `refreshLearningIsland()` porque desde el shell la
sección puede no ser ya el curso.

## 3. El aula y #nora se desbordaban en horizontal

**Lo que NO se reprodujo.** El desbordamiento del vídeo no se reprodujo en
ninguna simulación: barrido de anchos 360–1280 px, progreso sembrado (1 clase
hecha, huella, reentrada forzada), escalado de fuente 1,3×/1,5×/1,8× con
simulación correcta en dos pasadas (la primera simulación, en una sola pasada,
componía por herencia y daba un `scrollWidth` falso de 2193 px: artefacto,
no real). En todos los casos `document.documentElement.scrollWidth` era igual
al ancho del viewport en #clases y #nora. Hipótesis restantes sin confirmar:
zoom por pellizco en el teléfono u otro estado no replicado. El criterio del
encargo (`scrollWidth <= innerWidth` a 390, 980 y 1280 px) ya se cumplía antes
del arreglo; el bloque lo endurece y lo deja cubierto por regresión.

**Defectos reales encontrados al medir.**

- El botón «Abrir Analizador CFDI» de #nora quedaba cortado a 390 px
  (`right=496`): `.open-starters` pasaba a `flex-wrap: nowrap` con scroll
  horizontal a ≤460 px. Ahora envuelve y los 4 botones quedan visibles.
- Los grids del aula propagaban el mínimo automático de contenido:
  `.classroom-heading` a ≤1000 px era `grid-template-columns: 1fr` (sin
  `minmax(0, …)`), `.classroom-course-progress` era `1fr auto` con hijos
  (párrafos, botones, ruta) cayendo alternados en la columna auto, y
  `.classroom-primary-route` no declaraba columnas. Ahora: encabezado
  `minmax(0, 1fr)` en ambas columnas, progreso `minmax(0, 1fr) auto` con
  `min-width: 0` en cada hijo y todo lo que no es etiqueta ni contador en
  fila completa, ruta principal con `minmax(0, 1fr)`.
- Red de seguridad: `.app-shell { overflow-x: clip; }` (mismo patrón que la
  red del Bloque 36): la página de la app ya no puede desplazar en
  horizontal aunque algún contenido futuro lo intentara; los desplegables
  fijos y la navegación móvil inferior (también fijos) no se ven afectados.

## 4. Pantalla en blanco al navegar

**Causa raíz.** `render()` aplicaba la animación `contaia-page-enter`
(opacidad 0→1, 280 ms) a `#contenido` o, si no existía, a
`app.firstElementChild` (todo `.app-shell`). En las secciones de aprendizaje
`renderView()` solo deja el host del esqueleto (sin `#contenido`) y la isla
monta después, así que la animación caía sobre todo el shell: barra incluida
en opacidad 0 hasta que llegaba el contenido. Muestreado en vivo: opacidad
del shell `"0"` al inicio de la navegación, isla montada a ~52 ms.

**Arreglo.** Sin respaldo a `app.firstElementChild`: si no hay `#contenido`
ni `.auth-gate`, no se anima nada y la barra con el esqueleto quedan visibles
durante la carga. Muestreado tras el arreglo (asesor → curso): opacidad del
shell `"1"` y barra visible en todas las muestras (53–335 ms).

## Verificación

- `npm test`: **842/842** (5 tests nuevos en
  `tests/block43-nav-aula.test.js`; se actualizó una aserción del Bloque 36
  que exigía el selector antiguo `.classroom-heading > div:first-child`).
- `npm run build:vercel` en verde.
- Playwright contra `dist/` local, a **390, 980 y 1280 px**, sesión sembrada:
  logo → `#practicas` + panel principal en los tres anchos, marca visible a
  390; «Inicio» móvil funciona a 390; menú Clases abre fijo y visible al
  punto (390/980; absoluto y visible a 1280), Escape cierra y devuelve el
  foco al resumen, tocar fuera cierra, elegir la clase 03 navega (el título
  cambia de la clase 01 a «La herramienta te pide la nómina. ¿Se la das?»)
  y el menú se cierra; menú Herramientas abre fijo y visible, elegir CFDI
  navega a `#cfdi` y se cierra; sin desbordamiento (`scrollWidth ==
  innerWidth`, 0 infractores) en curso (arriba y escenario) y asesor en los
  tres anchos, también con fuente escalada 1,3×/1,5×/1,8× a 980 px; los 4
  botones de ideas para iniciar dentro del viewport a 390 px; opacidad del
  shell `"1"` durante toda la navegación asesor → curso.
- Nota de la verificación: al entrar a CFDI, el cliente falso de auth
  sembrado en el test se pierde (el island CFDI completa el
  `initializeAuthClient` real y lo sustituye por la sesión real nula) y la
  app cae a la landing. **Preexistente**: reproducido igual en el código base
  `e740335` sin los cambios del bloque. En producción con sesión real no
  ocurre; en los tests se evitó navegando a CFDI al final de cada pasada.

## Archivos

- `src/main.js`: botón de marca en `topbar()`, ramas `data-nav` y
  `data-class-module` en el manejador del shell, `anchorNavMenu` /
  `bindNavMenus` / `closeNavMenus` + listeners globales (Escape, clic fuera
  en captura, resize, scroll), `bindNavMenus(app)` en `render()`, sin
  animación de todo el shell al navegar.
- `src/styles.css`: `.topbar-brand`, marca visible a ≤760 px, desplegables
  fijos a 761–1000 px, endurecimiento de grids del aula, ideas para iniciar
  que envuelven, `.app-shell { overflow-x: clip; }`.
- `tests/block43-nav-aula.test.js`: regresión de los 4 puntos.
- `tests/block36-mobile-overflow.test.js`: aserción actualizada al selector
  `.classroom-heading > div`.
