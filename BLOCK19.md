# Bloque 19 — Nora reacciona a la interacción (modo híbrido)

El usuario pidió que Nora en el analizador no sea una imagen que se mueve
en bucle, sino que se mueva solo en respuesta a la interacción. Eligió el
modo híbrido: **Anam en vivo si está conectado, mascota si no**.

## Referencia de estilo (vídeo del usuario, no usado como asset)

Archivo `workspace/user/media_library/video/9a/9adfa96db0ecc17b36b2a453ca30b2905fc23ee05ba2f576a68e4e660df7b401.mp4`
(1344×768, 5,2 s): un robotito 3D blanco con detalles teal, cara de
pantalla y antena, muy parecido a Nora. Saluda con la mano **una sola
vez**, luego se queda quieto en reposo, con un cambio sutil de expresión
al final. Ese es el estilo del bloque: **gestos cortos, amables y únicos;
después quietud total, nada de bucle**. El vídeo de referencia NO se usa
como asset: las reacciones usan el clip de 3 s existente (una sola
reproducción) y/o micro-animaciones CSS.

## Qué cambió

### 1. Nora quieta por defecto (mascota)

- El `<video>` de `noraMascotHTML()` ya **no lleva `loop`**: se reproduce
  una vez por reacción y vuelve a la imagen fija (`is-done`).
- En reposo (`idle`) el vídeo ni siquiera se descarga: solo la imagen
  fija. Los estados con vídeo (una sola reproducción) son `thinking`,
  `explaining`, `celebrating` y `greeting`. `listening`, `attention` y
  `review` usan solo la imagen fija con un gesto CSS breve.
- Se quitó la flotación infinita del avatar del panel en reposo
  (`.tutor-avatar-idle img`); `thinking`/`explaining` pasaron de bucle
  infinito a un solo ciclo. La flotación infinita de la escena de clases
  (`.classroom-character`) se dejó como estaba: es una animación propia
  de la escena, no del analizador.
- Con `prefers-reduced-motion` nunca se reproduce el vídeo ni hay
  gestos: siempre imagen fija. Si el vídeo falla, queda la imagen fija.

### 2. Reacciones de la mascota (Anam no conectado)

Tabla en `src/tutor/nora-reactions.js` (`NORA_REACTIONS`); el regreso a
reposo lo programa `scheduleMascotSettle()` (3,6 s) solo para estados
transitorios.

| Evento | Reacción de la mascota | Vuelve a reposo |
|---|---|---|
| Empieza a escribir en el chat | `listening` (inclinación, sin vídeo, sin re-render para no robar el foco) | Al enviar / al borrar el texto |
| Envía la pregunta | `thinking` (clip una vez) | Cuando llega la respuesta |
| Llega la respuesta | `explaining` (clip una vez) | Sí, a los 3,6 s |
| La respuesta es un cálculo/logro | `celebrating` (clip una vez + rebote CSS) | Sí |
| El análisis tiene alertas | `attention` (empujoncito CSS) + gesto en la tarjeta de Nora del analizador | Sí |
| El archivo no es válido | `review` (negación con la cabeza) | Sí |
| Toca a Nora | `greeting` (saludo con la mano, clip una vez) | Sí |
| El analizador recibe el archivo | `listening` (escucha mientras procesa) | Al terminar el análisis |

Enganches (sin duplicar lógica): el envío y la respuesta usan el flujo
existente de `sendTutorMessage`; la escritura se detecta en el listener
`input` de la app (solo pone/quita la clase `is-listening` sobre el DOM
actual); el analizador se escucha por el evento `contaia:cfdi-updated`
que ya disparaba el workspace (transiciones `processing → ready/error`);
el saludo llega por el evento `contaia:nora-greet` que dispara la
mascota al tocarla (solo en reposo y sin movimiento reducido).

En el analizador, el panel flotante del tutor no está montado (así es
por diseño: la sección CFDI no lo incluye), así que el gesto de
celebrar/avisar también se ve en la tarjeta de Nora del resultado
(`.cfdi-nora-handoff .nora-context-avatar`, clase de un solo ciclo que
se pone una vez tras el re-render de la isla y se quita al terminar).
Con archivo inválido no hay tarjeta (no hay resultado), así que el
gesto queda en el estado (visible al abrir el asistente) y en la voz de
Anam si está conectado; en el analizador se ve el cuadro de error.

### 3. Reacciones con Anam en vivo

- La mascota queda oculta como antes; el avatar Anam reacciona.
- Al enviar, la actividad marca "Nora está pensando…".
- Ante eventos del analizador, Anam dice una **frase corta de plantilla
  local** (texto fijo en `NORA_REACTIONS`, sin modelo) por el
  `talkStream` existente; no habla si el tutor está respondiendo:
  - Archivo recibido: "Recibí tu archivo, lo estoy revisando."
  - Sin alertas: "Tu CFDI está en orden, no encontré alertas."
  - Con alertas: "Encontré algunas alertas en tu análisis. Te las explico en el chat."
  - Archivo inválido: "No pude analizar ese archivo. Revisa que sea un XML de CFDI versión 4.0 e inténtalo de nuevo."
- No se tocó el botón "Conectar avatar Anam" ni el aviso de privacidad
  (micrófono/vídeo solo al pulsar conectar), ni el aspecto del avatar
  Anam (es la persona Anam configurada, distinta de la Nora rediseñada).

## Frases locales

Todas las frases que Anam dice están fijas en
`src/tutor/nora-reactions.js`. Ningún texto que Nora diga sale de un
modelo: las respuestas las produce el tutor local por reglas y Anam
solo les pone voz y cara. No se añadió ninguna llamada a modelos.

## Archivos

- Nuevos: `src/tutor/nora-reactions.js`, `tests/block19-nora-reactions.test.js` (7 tests), `BLOCK19.md`.
- Modificados: `src/mascot/nora-mascot.js` (sin loop, estados nuevos,
  saludo al tocar, `playMascotVideoOnce`/`syncMascotVideo`), `src/main.js`
  (reacciones, regreso a reposo, escucha al escribir, eventos CFDI y
  saludo, Anam habla las frases, imagen de clases a salvo con estados
  nuevos), `src/styles.css` (gestos de un solo ciclo, visibilidad del
  vídeo, sin flotación en reposo), `tests/nora-mascot.test.js`
  (reescrito para la semántica nueva).

## Verificación

- `npm test`: **525/525** en verde (513 previas + 12 nuevas).
- `npm run build:vercel`: OK.
- Servidor local (ya detenido): `/`, `/src/mascot/nora-mascot.js`,
  `/src/tutor/nora-reactions.js`, `/src/main.js`, `/src/styles.css` y
  `/brand/nora-idle-3s.mp4` devuelven 200; el módulo de la mascota no
  contiene `loop` fuera de un comentario.

## No verificado

- Sin pasada visual en navegador real (los subagentes genéricos no
  pueden operar el navegador): el gesto único, el regreso a reposo y la
  tarjeta del analizador conviene revisarlos en vivo en el próximo
  despliegue en producción.
- La parte de Anam en vivo no se puede probar sin conectar micrófono y
  vídeo; no se hizo. El código reusa el `talkStream` que ya habla las
  respuestas del tutor.
