# Bloque 56 — Asistente de Nora como panel flotante, con Anam dentro

Autorizado por Manuel el 2026-11-13. La burbuja de Nora ya no navega a la
página completa del Asistente: abre el chat como panel flotante en el mismo
lugar, visible en cualquier página, con el avatar Anam dentro. La página
completa del Asistente sigue existiendo y se alcanza por la pestaña «Nora»
y los enlaces `data-section="advisor"`.

## Decisión de diseño: un solo punto de entrada por vista

- **Páginas públicas y herramientas**: la burbuja es la entrada. Al
  pulsarla se abre el panel flotante en el mismo lugar, sin navegación.
- **Aprende (course, lab, study)**: la entrada sigue siendo el avatar del
  panel persistente de Nora (el tutor de la esquina). La burbuja NO
  aparece ahí: taparía el avatar y habría dos botones para lo mismo.
- **Asistente ya abierto** (panel flotante o página completa): no hay
  burbuja. Nunca hay dos formas visibles de abrir el asistente a la vez.
- El panel se cierra con su botón ✕, con Escape o al entrar en la página
  completa; al cerrarse se vuelve a la página de debajo, sin navegar.

## Qué cambió

- **Nuevo módulo puro `src/nora/assistant-panel.js`**: `isAssistantOpen`,
  `anamPanelHTML` (figura Anam + botón + estado, compartida por la página
  completa y el panel), `assistantCfdiNoticeHTML` y
  `renderFloatingAssistantPanel`. El panel comparte la conversación
  `state.openAssistant` con la página completa: no es una copia, es el
  mismo chat.
- **`src/nora/nora-bubble.js`**: `shouldShowNoraBubble(section,
  { assistantOpen })` oculta la burbuja con el panel abierto;
  `resolveNoraBubbleAction` devuelve `open-panel` con sesión (antes
  `open-advisor` / `open-cfdi-context`) y `none` si ya está abierto.
- **`src/main.js`**: `state.assistantPanel = { open: false }`;
  `renderFloatingAssistant()` montado en `renderView` en las cuatro ramas
  (info pública, confirmación de correo, landing/registro y cáscara de la
  app), fuera del contenido de cada vista, así que sobrevive a la
  navegación dentro de la app. `handleCfdiAskNora` abre el panel en el
  mismo lugar (el resumen sigue siendo el `cfdi-summary-v1` depurado: sin
  RFC, nombres, UUID, folios, archivo ni XML). El formulario flotante
  envía a la conversación abierta, conserva el borrador en sesión y
  limpia el borrador al enviar, igual que la página completa. El
  streaming, la transcripción de voz y el foco llegan al panel aunque la
  sección de debajo haya cambiado.
- **Anam funcionaba en el servidor y el botón estaba muerto**: el
  endpoint `/api/tutor/anam-session` devuelve 200 con `sessionToken` y
  las variables `ANAM_API_KEY` / `ANAM_AVATAR_ID` / `ANAM_VOICE_ID`
  existen en producción; pero `startAnamSession` no se llamaba desde
  ningún sitio y `data-action="anam-toggle"` no tenía manejador (tampoco
  en `handleLearningClick`, donde la isla detiene la propagación). Ahora
  existe `toggleAnamSession()` con manejador en la app y en la isla: el
  botón «Conectar avatar Anam» funciona en el aula, en la página completa
  y en el panel.
- **Un solo `<video id="nora-live-video">` en el DOM**: la figura Anam es
  la misma en la página completa y en el panel; el aula no renderiza su
  propio vídeo mientras el panel está abierto (`src/classroom.js`,
  `panelOpen`). `renderView` conserva la sesión con el panel abierto en
  cualquier sección y la detiene al cerrarlo (misma regla que
  course/advisor). La isla de aprendizaje recreaba su HTML y destruía el
  vídeo: ahora se guarda en `preservedAnamVideo` y se re-ancla tras cada
  `update()` / `navigate()` (y `renderView` lo recupera si un montaje
  falla). `refreshClassroomVisual` actualiza TODOS los paneles Anam, sus
  estados y sus botones (antes solo el primero).
- **Navegación**: toda la navegación interna ya pasaba por `render()` →
  `renderView()`. Se añadió la red de seguridad `syncViewFromUrl` con
  `hashchange` / `popstate`: un cambio real de hash (atrás/adelante del
  navegador, bfcache o URL editada) vuelve a montar la cáscara, la
  burbuja y el panel. Solo actúa con sesión iniciada: en las páginas
  públicas los hashes (`#nora`, `#herramientas`, `#aprende`…) son anclas
  de desplazamiento de la landing, no vistas.

## Anam: el error exacto se ve en el panel

Dato nuevo durante el bloque: Manuel intentó iniciar Anam en la sección
Asistente (advisor), donde el elemento de vídeo **sí existe**. El fallo
NO es por falta del elemento. La configuración del servidor no se tocó
(funciona). Lo que faltaba era ver el error: antes el fallo se mostraba
solo como texto de estado sin destacar, y el botón volvía a decir
«Conectar» como si nada hubiera pasado.

- El error exacto (`state.anam.error`) se muestra visible bajo el botón
  en el panel, en la página completa y en el aula: clase `is-error`,
  `role="alert"` y «⚠» al inicio. El botón pasa a **«Reintentar
  conexión»** tras un fallo.
- `describeAnamStartError` da a cada causa su mensaje con remedio:
  - **Límite de intentos (429, 8 en 10 min)**: «Se alcanzó el límite de
    intentos (8 en 10 minutos). Espera unos minutos antes de reintentar:
    cada intento cuenta, incluso los fallidos.» El mensaje del servidor
    no decía cuánto esperar.
  - **Micrófono denegado** (`NotAllowedError` o evento
    `MIC_PERMISSION_DENIED` del SDK): permitirlo en la configuración del
    navegador o seguir por chat.
  - **Sin red** (`TypeError` / `Failed to fetch` al pedir el token o al
    cargar el SDK): revisar la conexión a internet.
  - **WebRTC en el teléfono** (ICE / peer connection / «Failed to start
    session» del SDK): revisar el permiso de micrófono y que la red
    permita videollamadas (algunas Wi-Fi las bloquean); si sigue
    fallando, usar el chat escrito.
  - Los mensajes del servidor que ya son específicos (configuración,
    Anam no disponible) pasan tal cual.
- El botón se deshabilita mientras conecta, y `startAnamSession` ignora
  inicios duplicados: no se pueden quemar intentos con doble toque.

## Límites honestos

- Anam sigue necesitando permiso de micrófono y una ruta de red que
  funcione hasta Anam desde el navegador del usuario; el panel no cambia
  el proveedor de tutor ni la configuración del servidor.
- El fallo concreto de Manuel en el Asistente **no se pudo diagnosticar
  desde aquí** (sin acceso a su teléfono ni a la consola del navegador).
  La superficie para diagnosticarlo es ahora el mensaje visible del
  panel: al reintentarlo, ese texto dice cuál de las causas es (límite,
  micrófono, red o WebRTC). Si el mensaje es el de WebRTC, conviene
  probar en otra red (datos móviles en vez de Wi-Fi) y revisar el permiso
  de micrófono del navegador.
- El panel no incluye adjuntar documentos (eso sigue en la página
  completa). La figura Anam del panel es compacta (16/10, máx. 230 px)
  para que quepan el vídeo, el chat y el formulario.
- La sesión se detiene al cerrar el panel, al salir del aula o del
  Asistente y al cerrar la pestaña (`pagehide`).

## Pruebas

`npm test`: **989/989** (eran 967; +22 del bloque). `npm run
build:vercel` en verde (assets v56, `main.js?v=56`). Nuevas:
`tests/block56-assistant-panel.test.js` (panel, Anam dentro, error
visible, una sola entrada por vista, cableado en `main.js`, inicio
robusto, CSS y versión) y actualización de
`tests/block25-cfdi-readability-bubble.test.js` (destino `open-panel`,
burbuja oculta con el panel abierto, cableado nuevo).

## Pendiente (solo Manuel puede)

- Probar el panel en el teléfono: abrirlo desde una herramienta y desde
  Aprende, cambiar de página con el panel abierto (debe seguir ahí),
  cerrarlo con ✕ y con Escape.
- Reintentar Anam desde el panel y decir qué mensaje exacto aparece si
  vuelve a fallar (ese texto es el diagnóstico).
- Probar el chat del panel con datos reales y el guardado del borrador
  (pendiente general de los Bloques 53/55).
