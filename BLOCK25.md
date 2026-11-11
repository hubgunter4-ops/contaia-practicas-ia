# Bloque 25: legibilidad del resultado CFDI + Nora como burbuja flotante

## Qué estaba mal (reporte del usuario, fotos 2026-11-10 20:04 CST)

Fotos: `~/workspace/user/files/58b5b8f5-51aa-4302-b4c0-373b2b481b6d_0_x86t.jpg`
(foto 1) y `~/workspace/user/files/b8583372-899a-4634-9052-2689aab54593_1_ft99.jpg`
(foto 2). Ambas muestran el analizador CFDI en el shell claro (Confianza fiscal).

1. **Texto apagado en las tarjetas oscuras (foto 1).** Las tarjetas
   "Hoja de cálculo fiscal avanzada" (`.cfdi-workbook-export`, gradiente
   `#12232c → #142b29`) y "Usar esta lectura en otra herramienta"
   (`.cfdi-source-handoff`, `#142832 → #172b2d`) eran las únicas del
   resultado que conservaban el gradiente oscuro del tema AuditPro: en el
   shell fiscal no tenían override claro (a diferencia de `tax-cta`,
   `tax-report` y `cfdi-ai-query`, que sí lo tenían desde los Bloques 20-24).
   Su texto era de **8-9 px** en grises apagados (`#a6bbb6`, `#91aaa5`,
   `#a9c0bb`, `#86a6a0`). En `src/cfdi/cfdi.css` casi todo el resultado
   estaba en 8-9 px (títulos 16 px, cuerpo 8-9 px, botones 9 px).
2. **La "imagen grande de Nora" solapando la tarjeta de handoff (foto 1).**
   Investigación: **ningún elemento del DOM puede renderizarla**. El único
   Nora del resultado era el avatar de la tarjeta inline
   (`renderNoraContextCard` → `<img class="nora-context-avatar">`), limitado
   a **38 px** por `src/tools/tools.css:353` y `src/styles.css:2620`
   (`object-fit: cover`); el vídeo de la mascota solo vive en el panel del
   tutor, el hero y las clases, nunca dentro del resultado. La forma de la
   foto —rectángulo claro con dos círculos oscuros, centrada en la pantalla,
   con un destello circular en la parte superior— corresponde al **reflejo
   del teléfono** con el que se tomó la foto en la pantalla brillante.
   No se encontró código que la produzca; la tarjeta que contenía ese avatar
   se elimina igualmente (punto 4), así que el avatar ya no existe en el
   resultado. Si el usuario vuelve a ver una imagen grande solapando algo,
   que avise: sería otro elemento distinto.
3. **Tarjeta "NORA · ACOMPAÑAMIENTO CFDI" pequeña y pie cortado (foto 2).**
   La tarjeta usaba texto de 8 px. El pie "ALCANCE DEL ANÁLISIS"
   (`.cfdi-disclaimer`) es un `<footer>` de ancho completo (hasta 1560 px)
   con el texto a 9 px: en pantallas anchas la frase completa (~300
   caracteres) cabe en **una sola línea** y la foto, que no captura toda la
   pantalla, la corta ("ni un dictamen profesi…"). Verificado en el CSS:
   **no hay `white-space: nowrap`** en el pie ni en sus ancestros; el corte
   es el ancho de línea, no un desbordamiento forzado.
4. **Animaciones de aparición descartadas como causa.** El reveal/blur de
   los Bloques 14-15 solo aplica a `.public-landing--dark` (landing); el
   resultado del CFDI no tiene reveal ni blur. El texto apagado era tamaño
   y contraste, no animación.

## Qué se cambió

### 1. Legibilidad del resultado (`src/cfdi/cfdi.css`, 105 reemplazos)

- Mínimos fijados: **cuerpo 12 px, títulos de sección 18 px, etiquetas
  pequeñas 11 px, mono diminuto 10 px**. Ya no queda ningún `font-size`
  de 7, 8 ni 9 px en el archivo (verificado por test).
- Contraste en el tema oscuro: los grises apagados suben
  (`#a6bbb6 → #c8d6d1`, `#91aaa5 → #bccdc7`, `#a9c0bb → #ccd9d4`,
  `#86a6a0 → #b0c4be`, `#aab8aa → #c9d6c9`, y análogos en métricas,
  tablas, alertas, totales y lotes).
- **Tema claro para las dos tarjetas oscuras** en el shell fiscal
  (`.app-shell--fiscal`): `cfdi-workbook-export` y `cfdi-source-handoff`
  pasan al degradado claro `#edf6ef → #f5f8f2` con texto petróleo/muted,
  como el resto del resultado. En la app siempre se sirve el shell fiscal,
  así que esto es lo que ve el usuario.
- Pie "ALCANCE DEL ANÁLISIS": párrafo limitado a `max-width: 80ch`,
  12 px, `overflow-wrap: break-word`; el footer lleva `min-width: 0`,
  `max-width: 100%` y `overflow-wrap`. Guarda extra:
  `.cfdi-results > * { min-width: 0; }` para que ningún hijo del resultado
  ensanche la página.
- No cambia lógica de cálculo, parser, alertas ni handoffs: solo
  presentación. El HTML generado sigue intacto (cubierto por test).

### 2. Nora como burbuja flotante (`src/nora/nora-bubble.js`, nuevo)

- Botón fijo **abajo a la derecha** (60 px escritorio, 56 px móvil),
  con la imagen fija de Nora (`/assets/nora/nora-idle.webp`, `object-fit:
  cover`, sin vídeo ni bucle), `aria-label`, `title`, foco visible con
  outline, `z-index: 60` (por debajo del panel tutor 1000 y de la
  navegación móvil 1400). En móvil queda por encima de la navegación
  inferior (`bottom: calc(var(--mobile-nav-height) + 14px + safe-area)`).
  `prefers-reduced-motion`: sin transiciones ni animación.
- Montada en **todas las rutas de `renderView`** (`src/main.js`):
  landing, fichas `/descripcion/*`, páginas de información, registro,
  confirmación de correo y dentro de la app (CFDI, Pólizas, Conciliación,
  DIOT, Libro diario, Herramientas).
- **No se muestra en dos casos** (decisión documentada):
  - Sección `advisor`: el chat ya está abierto a pantalla completa.
  - Aprende (`course`, `lab`, `study`): el panel persistente de Nora ya
    ocupa la esquina inferior derecha y colapsa a un avatar circular de
    Nora de 64 px que abre el mismo chat; una burbuja encima lo taparía.
    Es el mismo acompañamiento, sin duplicar botones.
- Al pulsarla **reutiliza el chat existente**, no inventa otro:
  - Sin sesión → abre el diálogo de inicio de sesión (igual que
    `auth-toggle`).
  - En el analizador con análisis en curso → prepara el mismo resumen
    depurado `cfdi-summary-v1` que preparaba la tarjeta inline (conteos,
    importes y alertas; **sin RFC, nombres, UUID, folios, archivo ni XML**)
    y abre el chat con la pregunta ya escrita para revisar antes de
    enviar. La regla DLP no se relaja: la burbuja solo cambia el punto
    de entrada (`resolveNoraBubbleAction` + `handleCfdiAskNora`).
  - En el resto de páginas → abre el chat normal con Nora.
- **Botón "Cerrar chat"**: el chat abierto desde la burbuja muestra
  "Cerrar ✕" en su cabecera y vuelve a la sección desde la que se abrió
  (`state.openAssistant.returnSection`); si se entra a Nora por la
  navegación normal no hay retorno que guardar y no aparece.
- **Anam**: la burbuja **no inicia Anam** ni toca su flujo (Bloque 19).
  El botón "Conectar avatar Anam" sigue viviendo dentro de la página del
  chat; si Anam ya está en vivo, la burbuja no lo interrumpe.

### 3. La tarjeta inline desaparece (`src/cfdi/workspace.js`)

- Se retira `renderNoraContextCard({ ..., className: "cfdi-nora-handoff" })`
  del resultado del CFDI y su rama muerta `data-cfdi-ask-nora` (el botón
  solo existía en esa tarjeta). El botón "Pedir ayuda a Nora" del error
  de parseo (`data-cfdi-ask-error`) se conserva.
- Se eliminan las reglas `.cfdi-nora-handoff` de `cfdi.css` (base,
  móvil, AuditPro y shell fiscal). Las demás tarjetas de contexto de Nora
  (Conciliación, Pólizas, Papeles, panel de herramientas) no se tocan:
  siguen usando `renderNoraContextCard` con sus propias clases.

## Verificación

- `tests/block25-cfdi-readability-bubble.test.js` (nuevo, 11 tests):
  visibilidad y destino de la burbuja, botón con imagen fija sin vídeo,
  acompañamiento CFDI, ausencia de la tarjeta inline en el HTML del
  resultado con el resto intacto, resumen DLP sin identificadores,
  tamaños mínimos y overrides claros en el CSS, pie con ajuste de texto,
  CSS global de la burbuja y cableado en `main.js`.
- `npm test`: **592/592 en verde** (581 del Bloque 24 + 11 nuevos).
  Un fallo intermedio en `block12-hero-title-neon.test.js`: ese test toma
  el *último* bloque `@media (prefers-reduced-motion: reduce)` de
  `styles.css` y exige las reglas del neón; mi primer intento añadió otro
  bloque después. Corregido metiendo las reglas de la burbuja dentro de
  ese mismo bloque final, sin tocar el test.
- `npm run build:vercel`: OK; la burbuja está en el bundle (`dist`).
- Ningún servidor quedó corriendo.

## Sin verificar visualmente

- Como siempre: el chat y la burbuja en el analizador viven detrás del
  inicio de sesión; no se creó cuenta ni se navegó en vivo. Queda
  pendiente la revisión en producción: que la burbuja aparezca en
  landing/fichas/herramientas, que en CFDI prepare el resumen y abra el
  chat, que el resultado se lea cómodo y que el pie ya no se corte.
- Matiz conocido: mientras el banner de cookies está visible en una
  pantalla estrecha, la burbuja (z-index 60, igual que el banner y
  después en el DOM) puede solapar una esquina del banner; al aceptar o
  rechazar las cookies desaparece. En escritorio no se solapan (el banner
  está centrado con ancho máximo).
