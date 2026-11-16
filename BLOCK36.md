# Bloque 36: sin desbordamiento horizontal en móvil en la app + sin pantalla en blanco al navegar

## Evidencia

Video del usuario (33,4 s, 1080×2400, navegando la app con sesión):
`~/workspace/user/media_library/video/ca/ca4fe50c00198bbc3d8f1782f348a72942a7ca0bf2a2830c3b40b87cec785c82.mp4`.
Fotogramas a 1 fps en `/tmp/contaia-video2/` (claves: `f_02` #cfdi con el menú
Herramientas, `f_09` #nora con desbordamiento, `f_18` pantalla oscura,
`f_31` #clases con desbordamiento).

## Lo que la medición estableció antes de tocar código

El teléfono del usuario **no renderiza a ~390 px CSS, sino a ~980 px de
viewport de layout** (vista de escritorio). Prueba por dos medidas
independientes en `f_09`: la caja de línea del h1 "Resuelve tu duda" mide
~48 px de dispositivo (≈ 39 px CSS × escala ~1,1) y la banda de 3 líneas
del párrafo bajo el título mide ~64 px (≈ 15 px CSS × 1,45 × 3 × 1,1);
a 390 px CSS con DPR ~2,77 ambas medirían más del doble. Consecuencia:
las media queries de ≤760 px **no se aplican** en su teléfono; solo las
de ≤1000 px. Por eso las rejillas de dos columnas no se apilaban y la
barra superior no cabía, aunque en un viewport real de 390 px la app ya
se veía bien.

Medición local (Playwright headless shell, `dist/` servido en
localhost:8139, sesión falsa sembrada en localStorage — solo medición,
nada de esto va al repo): a 360 / 412 / 768 / 980 px,
`document.documentElement.scrollWidth == innerWidth` en las 10 rutas
(#cfdi, #nora, #clases, #conciliacion, #polizas, #libro-diario, #diot,
#papeles-trabajo, #monitor, #herramientas) **con las vistas vacías**,
pero con desbordamiento *visible* cero solo después de distinguir
recorte real de filas con desplazamiento interno (pestañas del Libro
diario, stepper DIOT, chips del Asistente: son `overflow-x: auto` por
diseño y se alcanzan deslizando; no es defecto). Los scripts de medición
vivieron en `/tmp/b36/`; las copias `.tmp-measure*.mjs` del árbol se
eliminaron antes de commitear.

## Defecto 1: desbordamiento horizontal

### Arreglos

- **Barra superior, `src/styles.css`**: nuevo bloque `@media (max-width:
  1000px)`: la barra envuelve en dos filas (migas + sesión en la primera,
  pestañas en la segunda con desplazamiento interno) y oculta solo la
  etiqueta "Edición". Antes la fila única no cabía a ~980 px y el correo
  y "Cerrar sesión" quedaban fuera del viewport.
- **Altura de la barra, `src/app/platform-theme.css`**: las tres cáscaras
  fijaban `height: 64px` (fiscal Herramientas, fiscal herramientas,
  plataforma). Sin `height: auto` a ≤1000 px, la segunda fila se
  superponía al contenido en vez de empujarlo (medido: pestañas en
  y=68–106 con la barra en 64 px). Ahora la barra mide 107 px a 980 px
  con las pestañas dentro.
- **Sesión siempre visible, `src/styles.css` + `src/auth/auth.css`**:
  se eliminaron los tres `display: none` que ocultaban la sesión en
  estrecho (barra ≤760 px, barra ≤400 px y `.auth-user` ≤760 px). En
  móvil no había forma de cerrar sesión desde la interfaz: la
  navegación inferior no tiene esa acción. Ahora el correo se recorta
  con puntos suspensivos (`max-width: 32vw`) y "Cerrar sesión" queda
  visible; en estrecho solo se ocultan "Edición" y el mini-progreso.
- **Encabezado del Asistente, `src/styles.css`**: `.open-assistant-heading`
  ahora tiene `flex-wrap: wrap` y su columna de título `min-width: 0`
  con `flex: 1 1 auto`. En la banda 761–1000 px el título (hasta 760 px)
  + la tarjeta "JURISDICCIÓN BASE · México" (mín. 218 px) + el hueco
  (24 px) sumaban ~1002 px y desbordaban; ahora la tarjeta baja a su
  propia fila.
- **Estado de Herramientas, `src/app/platform-theme.css`**: la píldora
  `.tool-shell-status` era `white-space: nowrap` solo en esa página
  (CFDI, DIOT, Pólizas, Conciliación y Monitor ya tenían la anulación);
  ahora envuelve su texto.
- **Red de seguridad, `src/styles.css`**: medios (`img`, `video`,
  `iframe`) con `max-width: 100%` dentro de `.content`, `pre` con
  desplazamiento interno, `overflow-wrap: break-word` en el escenario
  del aula y el registro del chat, y `min-width: 0` en la primera
  columna del encabezado del aula. Ningún contenido real (mensajes,
  ejercicios, nombres de archivo) puede ensanchar la página.

La portada pública no se tocó: ya se había verificado que no desborda y
ninguno de estos cambios la afecta (las reglas van bajo `.app-shell`,
`.topbar` de la app o media queries de la app).

## Defecto 2: pantalla oscura en blanco al navegar

Mecanismo comprobado en código: `contaia:auth-updated` llamaba a
`render()` siempre; `renderView()` monta la portada pública cuando
`!currentUser()`; la portada recién montada muestra solo el vídeo
aurora fijo mientras su contenido `[data-reveal]` sigue oculto
(~0,8–1,2 s de verde oscuro). La secuencia de fotogramas lo confirma:
f_15/f_16 vista #nora → f_17 portada revelada → f_18 portada recién
montada (oscura) → f_19 #nora de vuelta. Es decir, la sesión parpadeó
a nulo un instante (renovación de token) y la app se desmontó entera.

Arreglo (`src/main.js`, `src/auth/client.js`): periodo de gracia de
1,5 s. Si llega un evento sin usuario, no es un cierre explícito y la
cáscara de la app está montada, no se hace nada todavía; si a los
1,5 s sigue sin usuario, se re-dispara el evento como pérdida
explícita y se aplica el flujo completo (reseteos + portada). Si la
sesión vuelve antes, el temporizador se cancela (cualquier evento
posterior lo limpia y el re-disparo comprueba `currentUser()`). El
cierre explícito (`signOut()` → `notify({ explicitSignOut: true })`)
sigue yendo a la portada al instante, sin espera.

## Punto secundario: menú Herramientas casi ilegible

**Defecto real, corregido.** La regla fiscal
`.app-shell--fiscal:has(.tool-shell-header):not(:has(.tools-page))
.section-tab { color: #CFE3D6; }` (`platform-theme.css`) pinta todos
los `.section-tab` de la cáscara en menta claro, pensado para la barra
oscura, incluidos los del desplegable Herramientas, que tiene fondo
blanco. No existía anulación para ese ámbito (solo para la página
Herramientas y para la cáscara no fiscal). Medición de píxeles en
`f_02`: entre las filas de ítems inactivos no hay ningún píxel oscuro
(contraste ~1,2:1); solo se veían las etiquetas y el ítem activo verde.
Ahora el desplegable usa `color: var(--tools-ink)` (`#123B43`) con
estados hover/activo en cielo (`#BFD8CC` / `var(--tools-sky)`), igual
que en los demás ámbitos. Medido en vivo tras el arreglo: color
computado `rgb(18, 59, 67)`.

## Verificación

- `npm test`: **747/747** (740 + 7 nuevos en
  `tests/block36-mobile-overflow.test.js`: envoltura de la barra a
  1000 px y alturas `auto`, sesión nunca oculta, encabezado del
  Asistente, estado de Herramientas, contraste del desplegable,
  periodo de gracia de sesión, red de seguridad).
- `npm run build:vercel`: OK.
- Playwright contra `dist/` local, sesión falsa (vacía): **0 elementos
  con desbordamiento visible en las 10 rutas a 390 y a 980 px**;
  `scrollWidth == innerWidth` en todas. A 980 px la barra mide 107 px
  con las pestañas dentro (68–106); a 390 px mide 85 px con correo
  (211–268) y "Cerrar sesión" (273–372) visibles dentro del viewport;
  a 980 px, correo (786–842) y "Cerrar sesión" (851–951) visibles.
- Ningún servidor local quedó corriendo.

## Qué queda pendiente de probar en el teléfono del usuario

Las vistas con sesión no se pueden verificar en vivo desde aquí y la
medición local usó vistas **vacías**: el elemento exacto que
ensanchaba #clases y #cfdi con sus datos reales (historial CFDI con
archivos, aula con avance, chat con mensajes) no se reprodujo. Tras
desplegar, conviene que revise en su teléfono: #cfdi, #nora y #clases
sin desplazamiento lateral; correo y "Cerrar sesión" visibles; menú
Herramientas legible; y navegar entre secciones sin el flash oscuro.
Si alguna vista con datos reales sigue desbordando, la red de
seguridad impide que la página se ensanche, pero conviene grabarla
para localizar el elemento.
