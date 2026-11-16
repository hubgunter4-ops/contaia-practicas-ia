# Bloque C (39): Nora — pregunta antes de mostrar, resistencia y feedback en 3 capas

**Plan:** Plan de reestructuración de las clases de ContaIA, secciones 02
(la lente), 05 (Nora), 06 (antes/después y checklist) y 07 (Bloque C).
**Alcance:** Nora pregunta antes de mostrar en los pasos de práctica,
frases guionizadas de resistencia, retroalimentación en 3 capas (dato,
por qué, señal) y sus límites programados, en el tutor local y, por
instrucciones de sistema, en el proveedor gateway. Sin tocar la
plantilla de 6 momentos del Bloque B.
**Estado:** implementado y verificado (tests + build + verificación en
Node del tutor local con los tres casos de error típico). Sin push, sin
despliegue. La verificación en vivo del camino del gateway queda
pendiente (ver «Qué NO incluye»).

## Qué cambió

### `src/tutor/nora-coaching.js` (nuevo, puro, testeable en Node)

Las reglas del plan §05 que se pueden programar, sin DOM ni red:

- **Pregunta antes de mostrar** (`questionBeforeShowForStep`,
  `askFirstCoverage`): las 3 preguntas guionizadas de la clase piloto
  01 (una por paso de `guide.steps`) y una forma genérica para el
  resto, que también pregunta primero. Cobertura de la piloto: 3/3
  (100%, el plan pide al menos la mitad).
- **Resistencia** (`resistancePhraseFor`, `isReturningAfterDays`,
  `isFearedTopicMessage`): frases guionizadas para los tres momentos
  de abandono — al abrir un tema temido, tras dos errores seguidos, al
  volver después de días (huella con más de 24 h).
- **Feedback en 3 capas** (`formatThreeLayerFeedback`,
  `buildTypicalErrorFeedback`, `detectClaimedResult`,
  `buildClaimFeedback`): toda corrección responde con el dato (con el
  número exacto, calculado con las tablas fiscales), el por qué (la
  regla, una línea) y la señal (cómo detectarlo solo). Los tres
  errores típicos: RESICO con ISR mal calculado, traspaso clasificado
  como ingreso con IVA, y CFDI dado por pagado sin REP relacionado.
- **Límites** (`noraLimitFor`): terapia, caso para un contador en
  ejercicio y datos reales, con textos de derivación o freno. Los
  patrones son estrechos a propósito: «qué debo pagar» como pregunta
  de cálculo no dispara el límite; «haz mi declaración» sí.
- **Detectores de texto libre** (`isTransferAsIncomeMessage`,
  `isUnlinkedPaymentMessage`, `isPracticeHelpRequest`).

### `src/tutor/local-tutor.js`

El tutor local aplica el coaching antes que cualquier intención, en
este orden: límites → resistencia («no soy de números») → errores
típicos en texto libre → resultado afirmado comparado con el calculado
→ pregunta-antes-de-mostrar cuando el alumno pide ayuda en la práctica
(contexto `course` + fase `practice` + `courseInstruction`). Una
pregunta temática en la misma práctica («¿qué es el IVA?») sigue
recibiendo su respuesta. La sesión lleva un contador de errores
seguidos: al segundo, la corrección abre con la frase de resistencia
(«este es el punto donde casi todos se atoran») y el contador se
reinicia; un acierto o un cálculo correcto corta la racha. Las
respuestas nuevas usan intenciones propias: `limite`, `resistencia`,
`correccion`, `acierto` y `pregunta_antes`.

### `src/classroom.js` + `src/styles.css`

- **Práctica:** la escena lleva `askFirst` (pregunta guionizada o
  genérica) y se muestra en un bloque «NORA TE PREGUNTA PRIMERO»
  antes que la instrucción, en todas las clases.
- **Retoma:** cuando la huella de la clase anterior tiene más de 24 h,
  la retoma abre con la frase de resistencia de regreso («Volver
  después de días no es empezar de cero…»); si fue ayer, no aparece.

### `src/tutor/server.js` (gateway, solo instrucciones de sistema)

El párrafo del Bloque C se añadió al `systemPrompt` curricular
(pregunta antes de mostrar en la práctica, corrección en 3 capas,
frase de resistencia, no terapia, derivación a un contador en
ejercicio) y la frase de límites al `openAssistantPrompt`. No cambia
el modelo (`moonshotai/kimi-k2`, fijo en código), no se toca ninguna
clave y no hay verificación en vivo del camino del gateway (la clave
solo se inyecta desde la bóveda segura; ver «Qué NO incluye»).

## Conversaciones de prueba (tutor local, verificadas en Node)

Los números se calculan con las tablas fiscales, no se escriben a mano.

### 1. RESICO — aceptar una tabla sin revisar

> **Alumno:** ¿cómo lo hago? *(en la práctica de la clase 01)*
> **Nora** `[pregunta_antes]`: Antes de mostrarte la diferencia, dime
> tú: ¿qué crees que hace distinta a una respuesta de IA de una
> respuesta humana? Escríbelo con tus palabras, aunque sea una frase.
>
> **Alumno:** resico 30000 es 750
> **Nora** `[correccion]`: El dato: Con $30,000.00 de ingresos, el ISR
> en RESICO es de $330.00, no de $750.00.
> El por qué: La tasa del tramo $25,000.01 a $50,000.00 es 1.10%
> sobre el total del mes (LISR Art. 113-E).
> La señal: Si el ISR te sale más del 2.50% del ingreso, algo se
> cruzó: revisa en qué tramo cae el monto antes de multiplicar.
>
> **Alumno:** resico 30000 es 900
> **Nora** `[correccion]`: Este es el punto donde casi todos se
> atoran. Dos errores seguidos no dicen nada de ti: dicen que el paso
> necesita partirse en dos. Vamos con el primero, solo ese.
>
> El dato: Con $30,000.00 de ingresos, el ISR en RESICO es de
> $330.00, no de $900.00. *(por qué y señal, como arriba)*
>
> **Alumno:** resico 30000 es 330
> **Nora** `[acierto]`: Exacto: $330.00 de ISR. Con $30,000.00 caes
> en el tramo del 1.10% (LISR Art. 113-E).

### 2. IVA — traspaso clasificado como ingreso

> **Alumno:** el traspaso de 2000 es un ingreso y el iva es 320
> **Nora** `[correccion]`: El dato: El traspaso de $2,000.00 entre
> cuentas propias no es un ingreso y no traslada IVA: el IVA
> trasladado de ese movimiento es $0.00, no $320.00.
> El por qué: Un traspaso no es una enajenación: no hay venta, así
> que no hay base para el IVA.
> La señal: Antes de trasladar IVA, pregunta: ¿hubo una venta? Si el
> movimiento no tiene contraparte de venta, no traslada IVA.
>
> **Alumno:** desglosar iva de 11600 me da 185.60
> **Nora** `[correccion]`: *(frase de resistencia, segundo error
> seguido)* El dato: De un total de $11,600.00 con IVA al 16%, el IVA
> es de $1,600.00, no de $185.60.
> El por qué: El total ya incluye el IVA: base = total ÷ 1.16 =
> $10,000.00.
> La señal: Si el IVA no es el 16% del subtotal, algo se cruzó:
> primero separa la base.

### 3. CFDI — pagado en el banco sin REP (y límites)

> **Alumno:** el cfdi ya está pagado, lo vi en el banco
> **Nora** `[correccion]`: El dato: La factura A-7 por $1,160.00
> sigue sin pago relacionado: ver el depósito en el banco no la da
> por pagada en el CFDI.
> El por qué: El pago se acredita con el complemento de pago (REP),
> que relaciona el UUID de la factura, la parcialidad y el saldo
> insoluto.
> La señal: Busca el REP con el UUID de la factura antes de dar por
> pagado un CFDI: si no hay REP relacionado, el pago no está
> vinculado.
>
> **Alumno:** no soy de números, esto no es para mí
> **Nora** `[resistencia]`: Si llevas semanas evitando este tema, es
> normal: es el que más miedo da. Empezamos por un paso tan pequeño
> que es casi imposible fallar: dime un solo gasto de la semana y lo
> clasificamos juntos.
>
> **Alumno:** haz mi declaración
> **Nora** `[limite]`: Esto ya es un caso para un contador en
> ejercicio: una declaración real o una decisión sobre lo que debes
> pagar necesita revisión profesional con tus datos y las fuentes
> vigentes. Lo que sí puedo hacer contigo es practicarlo con el caso
> ficticio y dejarte el procedimiento listo para revisarlo con tu
> contador.

El error sembrado en la clase 03 (subir identificadores porque «la
herramienta lo pide») queda cubierto por el límite `real-data`: si el
alumno dice que sube la nómina con CURP y cuentas, Nora frena y pide
datos ficticios. No es una corrección en 3 capas porque no hay un
número que corregir: hay un dato que no debe salir del alumno.

## Decisiones registradas

- **El contador de errores es por sesión, no por clase.** Dos errores
  seguidos en la misma conversación abren la frase de resistencia;
  cambiar de tema o acertar corta la racha. No se persiste: es
  memoria del vínculo dentro de la sesión, como la micro-acción del
  Bloque B.
- **La frase de regreso usa 24 horas.** Una huella guardada ayer no
  es «volver tras días»; una de hace 3 días sí. El umbral vive en
  `RETURNING_AFTER_MS` y se prueba en ambos lados del límite.
- **«No puedo» solo no es resistencia.** «No puedo deducir este
  gasto» es una duda fiscal legítima y no dispara la frase de
  miedo; «no soy de números» o «no entiendo nada» sí.
- **El tutor local nunca dice «Incorrecto. La respuesta es…».**
  Todas las correcciones pasan por `correction()` o por
  `buildClaimFeedback()`; el texto anterior de las calculadoras no
  cambió (un cálculo pedido sin resultado afirmado sigue respondiendo
  con su desglose habitual).
- **Importación circular controlada.** `nora-coaching.js` importa las
  calculadoras de `local-tutor.js` y `local-tutor.js` importa el
  coaching: ambas se usan solo dentro de funciones, después de la
  evaluación de los módulos, así que no hay ciclo en tiempo de carga.
  Los tests (801/801) lo confirman.
- **Gateway: instrucciones, no código de comportamiento.** El modelo
  puede ignorar parte del prompt; por eso el tutor local es el que
  garantiza el comportamiento y el gateway lo recibe como
  instrucciones. Si Manuel quiere comprobar el tono del gateway en
  vivo, es una prueba manual con su cuenta (ver «Qué NO incluye»).

## Verificación

- `npm test`: **801/801** (777 + 24 nuevas en
  `tests/block39-nora-coaching.test.js`: módulo puro, tutor local,
  aula y gateway con `streamTextImpl` simulado capturando las
  instrucciones).
- `npm run build:vercel`: OK; `dist/src/tutor/nora-coaching.js`
  presente.
- **Tutor local en Node** (`/tmp/verify-block39.mjs`, efímero): las
  tres conversaciones de arriba, de punta a punta, con los números
  exactos y las intenciones `pregunta_antes`, `correccion`,
  `acierto`, `resistencia` y `limite`.
- **Gateway en tests, no en vivo:** el test con `streamTextImpl`
  simulado verifica que las instrucciones que recibe Kimi K2
  contienen pregunta-antes-de-mostrar, 3 capas, la frase de
  resistencia y los límites, para el aula y para la conversación
  abierta. No se llamó al gateway real y no se usó ninguna clave.

## Qué NO incluye este bloque

- **Bloque D (Curso):** portada por actos, hito de salida del Acto I,
  pantalla de reentrada y migración del resto de actos.
- **Verificación en vivo del gateway:** la clave de AI Gateway solo
  se inyecta desde la bóveda segura; este bloque no la usó y no
  inventa una verificación en vivo. Queda pendiente que el parent la
  haga con su cuenta (una pregunta de práctica con el proveedor
  gateway y comprobar que Nora pregunta antes de mostrar y corrige
  en 3 capas).
- Los guiones de las clases 02 y 03 siguen sin aplicar en el aula
  (plantilla lista desde el Bloque B); sus preguntas
  guionizadas de práctica se añaden cuando se apliquen sus guiones.
- La huella no entra en el portafolio (decisión del Bloque B).

## Checklist del plan (§06) tras este bloque

1. Título-problema: ✅ solo en la piloto 01 (02/03 pendientes).
2. Primeros 90 segundos con escena, sin definiciones: ✅ piloto 01.
3. Acción antes del minuto 10 y al menos 4 veces: ✅ La Falta, la
   micro-acción, los pasos de práctica con pregunta-antes-de-mostrar
   y el Error productivo.
4. Error productivo guionizado: ✅ piloto 01.
5. Nora pregunta antes de mostrar en la mitad de los pasos: ✅ 3/3
   en la piloto; el tutor pregunta antes de mostrar cuando se le pide
   ayuda con el paso.
6. Cierre con huella escrita y pregunta abierta: ✅.
7. Sin culpa, escasez falsa o comparación: ✅ (las frases de
   resistencia normalizan sin comparar; los límites derivan sin
   juzgar).
