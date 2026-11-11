# Bloque 20 — Nora conversa por AI Gateway (Kimi K2, plan gratuito)

## Qué se hizo

La conversación de Nora ahora puede responder por Vercel AI Gateway con
`moonshotai/kimi-k2`, el modelo gratuito verificado en el setup (el
ejemplo lo comprobó: kimi-k3 devuelve 403 en el plan gratuito y kimi-k2
devuelve texto). El tutor local por reglas sigue siendo el fallback y
la insignia refleja el modo que respondió de verdad.

## Proveedor nuevo (servidor, `src/tutor/server.js`)

- Nuevo proveedor `gateway` en `providerDefinitions`: id `gateway`,
  etiqueta `AI Gateway · Kimi K2`, clave `AI_GATEWAY_API_KEY`, modelo
  **fijado en código** a `moonshotai/kimi-k2` (no hay `modelEnv`: el
  modelo no se elige por variable ni por el usuario).
- `configuredProviders` lo publica como cualquier proveedor y, sin una
  preferencia explícita de `AI_PROVIDER_DEFAULT`, lo pone como
  predeterminado cuando está configurado. `AI_PROVIDER_DEFAULT` sigue
  ganando si nombra otro proveedor configurado.
- El proveedor llama a AI Gateway con el **AI SDK** (`streamText` de
  `ai`, `maxOutputTokens: 450`, misma construcción de mensajes que el
  camino anterior, extraída a `buildTutorMessages`). Detalle del SDK v7:
  los mensajes `system` no van en `messages`; las instrucciones van en
  la opción `instructions` (si van en `messages`, el SDK rechaza la
  llamada con `InvalidPromptError`). Hay un test de regresión para eso.
- La clave se lee solo de `process.env` (`AI_GATEWAY_API_KEY`), como
  hace el SDK por defecto. La clave nunca está en el repo ni en
  `.env.local`.

## Decisión documentada: aprobación del modelo

OpenAI y Anthropic pasan por la matriz de aprobación
(`AI_MODEL_APPROVALS_JSON`). El gateway con el modelo gratuito fijado
en código **no pasa por la matriz**: el modelo no se elige por matriz
ni por variable, así que la matriz no tiene nada que gobernar sobre él;
su `approvalStatus` es `approved` por construcción y `selectProvider`
no exige entrada de matriz para `gateway:moonshotai/kimi-k2`. Los
proveedores remotos existentes mantienen el control exactamente como
antes. Si en el futuro el modelo dejara de estar fijado en código, hay
que volver a someterlo a la matriz.

## El planner CFDI no cambia de modelo

`callCfdiPlanner` necesita salida JSON con esquema estricto, así que
elige su proveedor con `plannerProviderId`: prefiere OpenAI o Anthropic
cuando están configurados y solo usa el predeterminado (gateway) si no
hay otro. Sin este cambio, el planner habría pasado a kimi-k2 al
convertirse el gateway en predeterminado.

## Fallback honesto (cliente, `src/tutor/api.js`)

- `requestTutorReply` acepta `onMode(mode, info)`. Cuando el proveedor
  es `gateway` y la llamada falla **antes de entregar ningún fragmento**
  (403, sin clave, sin red, límite), responde el tutor local por reglas
  y llama `onMode("local", { fallback: true })`. La cancelación del
  usuario nunca dispara el fallback.
- Si el gateway ya entregó algún fragmento, no se mezcla con el tutor
  local: el error se propaga como antes.
- OpenAI y Anthropic mantienen el comportamiento anterior: el error se
  propaga sin fallback local (el test que lo afirma sigue en verde).

## Insignia del modo real (cliente, `src/main.js`, `src/styles.css`)

- `state.tutor.lastMode` / `lastFallback` guardan el modo que respondió
  de verdad. La insignia y el estado del panel y del chat abierto usan
  ese modo (`tutorModeLabel` / `tutorModeBadgeHTML` en `api.js`):
  `Nora · AI Gateway (Kimi K2)` (`data-testid="nora-gateway-badge"`)
  cuando responde el gateway, `Modo local · sin modelo` cuando responde
  el local. Sin respuesta aún, muestran el proveedor seleccionado.
- Con fallback, además aparece la nota `El gateway no respondió; esta
  respuesta es del tutor local.` en el panel.
- Al cambiar de proveedor en el selector, `lastMode` se limpia para que
  la insignia vuelva a reflejar la selección hasta la próxima respuesta.

## Ejemplo (`examples/ai-gateway/index.ts`, `.env.local`)

- El modelo por defecto del ejemplo cambió a `moonshotai/kimi-k2`
  (antes kimi-k3, restringido en el plan gratuito). Verificado: corre y
  devuelve texto con exit 0. El comentario explica la restricción de
  kimi-k3 y cómo probar con otro modelo por variable.
- `.env.local` solo actualizó su comentario sobre el modelo. La clave
  real nunca va ahí: está en el almacenamiento seguro de Muse y se
  inyecta en ejecución.

## Variable en Vercel (ya puesta por el usuario)

`AI_GATEWAY_API_KEY` ya está como variable de entorno compartida del
equipo Nox (Team Environment Variables → Shared), vinculada al proyecto
`contaia-practicas-ia` para development, preview y producción (creada
2026-11-10 22:26 UTC, verificado por API). **Falta redesplegar para
que el nuevo valor entre en vigor en producción.** Sin esa variable el
servidor no lista el proveedor de gateway y Nora sigue en modo local;
con ella, el gateway es el predeterminado.

## Archivos

- Nuevos: `tests/block20-gateway-tutor.test.js` (13 tests), `BLOCK20.md`.
- Modificados: `src/tutor/server.js` (proveedor gateway, SDK, planner),
  `src/tutor/api.js` (constantes, insignia, fallback), `src/main.js`
  (modo real, insignia, nota de fallback), `src/styles.css`
  (`.tutor-gateway-badge`, `.tutor-fallback-note`),
  `examples/ai-gateway/index.ts` (modelo por defecto kimi-k2),
  `.env.local` (solo comentario; ignorado por Git, no se commitea).

## Verificación

- `npm test`: **538/538** en verde (525 previas + 13 nuevas).
- `npm run build:vercel`: OK.
- Camino real verificado con servidor local y la clave inyectada desde
  el almacén seguro: `GET /api/tutor/config` lista el gateway como
  predeterminado y `POST /api/tutor/stream` con proveedor `gateway`
  devuelve SSE con fragmentos reales de kimi-k2 y evento `done`.

## No verificado

- Sin pasada visual en navegador real: la insignia del gateway, la nota
  de fallback y el selector conviene revisarlos en vivo tras el
  redespliegue en producción.
- La llamada real en producción requiere el redespliegue (la variable
  ya está en Vercel, pero el despliegue actual no la tiene).
