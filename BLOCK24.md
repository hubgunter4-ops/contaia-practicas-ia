# Bloque 24 — Asistente IA CFDI sin callejones sin salida

Cierra P1-5 (tax_report y explain_result) y la parte de P2-10 listada en la
auditoría (`AUDIT_TOOLS.md` §2.2 y §5), más el arreglo de texto de una línea en
la ficha de DIOT pendiente de la revisión en vivo del Bloque 23.

## Qué cambió

### P1-5a — tax_report ya no pide un RFC que nadie envía

El orquestador exigía `toolInput.businessRfc` y el workspace nunca lo enviaba,
así que preguntar por ventas/compras/IVA terminaba en `needs_input`.

- El chat ahora **pide el RFC en el flujo** cuando falta: formulario inline en
  el resultado del asistente (`src/cfdi/workspace.js`), con validación de
  formato (`isValidBusinessRfc`, 12–13 caracteres, letras + fecha +
  homoclave). El RFC se guarda solo en el estado de la pestaña
  (`cfdiState.aiRfcValue`, `aiRfcQuery`, `aiRfcError`) y se reenvía con la
  pregunta guardada; el RFC nunca se envía a Nora ni al planner.
- **No se pide el RFC si el análisis ya lo trae**: `deriveBusinessRfc`
  (`src/cfdi/ai/cfdi-tools.js`) lo toma del análisis cuando hay un único
  emisor, un único receptor, o ambos coinciden; si hay varios, devuelve los
  candidatos y el chat pregunta. El reporte advierte que el RFC se tomó del
  análisis.
- Un RFC con formato inválido devuelve `needs_input` con código
  `business_rfc_invalid` y el formulario vuelve a pedirlo con el error visible.
- `cfdi.tax_report` es ahora **model-callable** y está en el catálogo del
  planner (`PLANNER_INTENTS`): el fallback remoto también lo cubre. El
  planner nunca impone el RFC: el orquestador descarta cualquier
  `businessRfc` que traiga el plan y lo deriva del análisis o lo pide en el
  chat. Un plan manipulado con un RFC inventado ya no ejecuta el reporte
  (0 ejecuciones, `missingInput: "businessRfc"`).
- La herramienta tolera `businessRfc` ausente (`String(businessRfc || "")`)
  y su esquema de entrada lo marca opcional (sigue validando patrón y
  longitud cuando viene).

### P1-5b — explain_result explica el último análisis de verdad

El atajo del orquestador que devolvía `needs_input` ("se implementa en una
fase posterior") se quitó.

- Nueva herramienta local de solo lectura `cfdi.explain_result`
  (`modelCallable: false`), que construye `buildCfdiExplanation(analysis)`:
  resumen en lenguaje claro de cuántos comprobantes y pagos, totales por
  moneda, IVA trasladado al 16%/8%/0% e IEPS, pagos vinculados y saldos
  pendientes, y la lista de alertas con su etiqueta y severidad. Salida
  `cfdi-explanation-v1`. No incluye RFCs ni UUIDs (verificado en test).
- El router ya apunta `cfdi.explain_result` a esta herramienta (antes a
  `cfdi.safe_context`, que devolvía el contexto crudo para Nora).
- **Sin análisis en curso** devuelve `needs_input` con la acción
  "Analizar un CFDI primero" (`open_cfdi`, desplaza a la tarjeta de carga)
  y "Pedir apoyo a Nora" (`ask_nora`). Lo mismo aplica a `tax_report` sin
  análisis.
- La explicación se renderiza en el chat (`renderCfdiAiArtifact`) como lista
  de líneas, y una explicación con alertas añade la acción "Revisar alertas".

### P2-10 — ambigüedad elegible y fallo del planner con acciones

- **Consulta ambigua**: el router ya marcaba `ambiguous` y el orquestador
  ya exponía los candidatos en `nextActions`, pero el chat solo los mostraba
  como texto. Ahora se renderizan como **botones elegibles**
  (`data-cfdi-ai-choice`, `cfdiAiChoicePrompt(intentId)`), que re-ejecutan la
  pregunta canónica de la intención elegida. Candidatos: alertas, revisión de
  pagos, reporte fiscal, resumen, siguiente paso y explicación del resultado.
- **Fallo del planner**: el `catch` del orquestador ya no deja `nextActions`
  vacío; siempre incluye al menos **"Revisar alertas"** (`open_alerts`) y
  **"Pedir apoyo a Nora"** (`ask_nora`). Lo mismo en el `catch` genérico del
  orquestador.
- La acción `open_cfdi` ya se filtra y se maneja en el chat (antes solo
  existía en la lista de acciones del orquestador).

### Texto DIOT (una línea)

La ficha de DIOT en `src/tools/catalog.js` ahora dice en "Qué NO hace":
"No genera el formato oficial, no presenta declaraciones ni guarda fuera de
la sesión." — igual que ya decían Conciliación y Libro diario. Test
actualizado en `tests/block5-flow.test.js`.

## Qué NO cambió

- El router de intents solo cambió la herramienta de `cfdi.explain_result`;
  los patrones y la ambigüedad son los mismos.
- Las herramientas locales siguen siendo de solo lectura; el DLP gate,
  la admisión y las cuotas no se tocaron. El asistente sigue sin contabilizar
  ni timbrar nada.
- El `explain_safe_summary` (la explicación segura que se envía a Nora) sigue
  igual; solo cambió el camino local de `explain_result`.

## Qué sigue pendiente en el Asistente (según la auditoría)

- **`launch-approval`**: el punto de lanzamiento donde un humano aprueba qué
  puede hacer el asistente antes de ejecutar. No se tocó en este bloque.
- **`synthetic-canary`**: las consultas sintéticas que detectan si el modelo
  intenta salirse del catálogo cerrado. No se tocó en este bloque.
- La explicación local (`cfdi-explanation-v1`) cubre totales, IVA, alertas y
  relaciones pago↔factura del análisis en curso; no explica todavía
  complementos de pago con errores de estructura ni desglosa por RFC cuando
  el análisis trae varios emisores.

## Verificación

- `npm test`: **581/581** en verde (14 tests nuevos en
  `tests/block24-assistant.test.js`).
- `npm run build:vercel`: OK.
- Render del chat comprobado en Node (sin navegador): botones de ambigüedad,
  formulario RFC y lista de explicación se generan con el HTML esperado.
- El test `tutor-server.test.js` que usaba `cfdi.tax_report` como ejemplo de
  herramienta no callable se actualizó a `cfdi.safe_context`, que sigue sin
  ser callable; el rechazo 502 se verifica igual.
- **Sin pasada visual en navegador real**: los comportamientos del chat viven
  detrás del inicio de sesión y no se creó cuenta ni se navegó en vivo.

## Archivos

- `src/cfdi/ai/cfdi-tools.js` — `isValidBusinessRfc`, `deriveBusinessRfc`,
  `buildCfdiExplanation`, herramientas `cfdi.business_rfc` y
  `cfdi.explain_result`, `cfdi.tax_report` model-callable y tolerante a RFC
  ausente.
- `src/cfdi/ai/intent-router.js` — `cfdi.explain_result` apunta a su
  herramienta.
- `src/cfdi/ai/planner.js` — `cfdi.tax_report` en el catálogo del planner.
- `src/cfdi/ai/cfdi-ai-orchestrator.js` — resolución de RFC (derivar o
  pedir), explicación local, acciones de respaldo no vacías, `open_cfdi` en
  las acciones.
- `src/cfdi/workspace.js` — formulario RFC guiado, opciones de ambigüedad,
  render de la explicación, acción `open_cfdi`, estado `aiRfcQuery` /
  `aiRfcValue` / `aiRfcError`, `cfdiAiChoicePrompt`.
- `src/cfdi/cfdi.css` — estilos `.cfdi-ai-choices`, `.cfdi-ai-rfc-form`,
  `.cfdi-ai-explanation` (tema oscuro + overrides claros).
- `src/tools/catalog.js` — línea de no guardar en la ficha DIOT.
- `tests/block24-assistant.test.js` — 14 tests nuevos.
- `tests/cfdi-ai-orchestrator.test.js` — 4 tests actualizados al nuevo
  comportamiento.
- `tests/block5-flow.test.js` — aserción del texto DIOT.
- `tests/tutor-server.test.js` — herramienta no callable de ejemplo.
- `BLOCK24.md` — este documento.
