# Bloque 15 — Cada ficha, descripción y tarjeta anima ante scroll (difuminado + salto)

## Qué se hizo

El Bloque 14 dejó el difuminado (opacidad + translateY + blur) a nivel de
sección. El Bloque 15 lo extiende a cada elemento por separado y le suma un
salto suave al asentarse:

1. **Salto suave (bounce) en el CSS** (`src/styles.css`): la transición de
   `transform` del reveal ahora usa `cubic-bezier(.34, 1.56, .64, 1)` — una
   curva con overshoot leve (y2 = 1.56): el elemento pasa un poco de su
   posición final y se asienta. Es sutil y premium, no un rebote
   exagerado. El estado oculto ganó también `scale(.985)`. Opacidad y blur
   se siguen disipando con `ease` normal, en 0,8 s.
2. **Cada ficha técnica anima por filas** (`src/tools/panel.js`,
   `renderToolTechSheet`): el título "Ficha técnica" y cada una de las 5
   filas (Fundamento, Qué necesitas, Pasos, Qué verifica, Qué NO hace)
   llevan su propio `data-reveal`, escalonado de 60 en 60 ms (0–300 ms).
   La regla CSS del reveal solo vive bajo `.public-landing--dark`, así que
   en el panel in-app y en `/descripcion/*` (sistema claro) el marcado no
   tiene efecto visual; la cadena "Siguiente herramienta" y el contenido
   de la ficha no cambian.
3. **Cada descripción y tarjeta de la landing anima por separado**
   (`src/main.js`):
   - **Flujo:** cada paso anima icono, epígrafe, título, insignias,
     descripción y detalle por separado (retardos 0–240 ms); la cabecera
     del flujo anima epígrafe, título y descripción por separado.
   - **Hero:** kicker, título neón, descripción, acciones y arte de Nora,
     escalonados (0–240 ms).
   - **Registro:** copia y formulario por separado.
   - **Productos:** cada tarjeta (Herramientas / Aprende) con su propio
     reveal, escalonadas 0/120 ms.
   - **Demo CFDI:** epígrafe, título, descripción, botón, resultado y
     enlace, escalonados (0–320 ms).
   - **Confianza:** epígrafe, título, contador y cada columna (Qué hace /
     Qué NO hace) por separado.
   - **Avisos:** soporte de Nora, nota de privacidad y disclaimer, cada
     uno con su reveal.
   - **Recordatorio:** texto y botón por separado.
   - **FAQ:** cabecera y cada una de las 5 preguntas, escalonadas de 80
     en 80 ms (0–320 ms).
   - **Pie:** con su propio reveal.
4. **Sin cambios en `src/landing/reveal.js`**: el escalonado sigue siendo
   `data-reveal-delay` (0–400 ms, recortado) y el observer es el mismo.

## Garantías que se mantienen

- Sin JavaScript nada queda oculto (la regla solo vive bajo `.js-reveal`).
- Con `prefers-reduced-motion` no hay animación, ni blur, ni salto: todo
  visible de inmediato.
- Centrado del Bloque 14 y cadena "Siguiente herramienta" intactos.

## Verificación

- `npm test`: **481/481** (475 previas + 6 nuevas en
  `tests/block15-scroll-bounce.test.js`; se actualizaron 2 aserciones del
  test del Bloque 14 por la nueva curva y por la cabecera dividida).
- `npm run build:vercel`: OK.
- Servidor local con `dist/`: `/`, `/src/styles.css`, `/src/main.js`,
  `/src/tools/panel.js` y `/src/landing/reveal.js` devuelven 200.

## No verificado

- Sin pasada visual en navegador real: el salto suave, el escalonado por
  elemento y que nada quede oculto conviene revisarlos en vivo en el
  próximo despliegue en producción.
- Nota de rendimiento (del Bloque 14, sigue vigente): el blur sobre
  secciones grandes es más costoso en GPU; si en un móvil modesto se
  nota tirón, se puede bajar a `blur(6px)` o acortar la transición.
