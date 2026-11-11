# Bloque A — Guiones reestructurados del Acto I (módulos 1–3)

**Plan:** Plan de reestructuración de las clases de ContaIA, secciones 02 (la lente
psicoanalítica), 03 (los 6 momentos), 06 (antes/después y checklist de atractivo)
y 07 (Bloque A).
**Alcance:** solo guiones. Reescribe título, apertura, momento de La Falta y cierre
de las clases del Acto I. **Sin tocar código.** Ningún archivo de `src/`, `tests/`
ni ningún otro archivo se modifica en este bloque.
**Estado:** guiones para aprobación de Manuel. La implementación en la plantilla de
clase (Bloque B), en el tutor (Bloque C) y en la portada por actos (Bloque D)
requiere autorización por separado.

## Mapeo del Acto I a los módulos reales

El plan agrupa en el Acto I «Fundamentos y e.firma, RESICO, CFDI 4.0», con hito
«Su primera declaración mensual lista y un CFDI emitido y validado» y frase de
identidad «Ya no le tengo miedo al SAT». **Esas etiquetas no corresponden a los
módulos reales del curso.** El propio plan (§04) dice que si el mapeo difiere del
temario vigente, se ajusta el mapeo, no la idea. El mapeo aplicado aquí es:

| Acto I (plan) | Módulo real (`src/course.js`) | Título actual |
|---|---|---|
| Fundamentos | 01 · `modulo-01` | Qué es la IA y qué es un prompt |
| Fundamentos | 02 · `modulo-02` | Diseño de instrucciones contables |
| Fundamentos | 03 · `modulo-03` | Herramientas, privacidad y uso seguro |

**Consecuencia registrada:** el hito y la frase de identidad del Acto I del plan
tampoco corresponden a estos tres módulos (ninguno enseña declaraciones
mensuales ni CFDI). Hito y frase ajustados propuestos para el Acto I real,
pendientes de confirmación en el Bloque D:

- **Hito de salida (mostrable):** tu primera plantilla de prompt revisada con
  criterios visibles y tu checklist de privacidad antes de compartir nada.
- **Frase de identidad:** «Ya sé pedirle a la IA y proteger mis datos.»

Los ejemplos de antes/después del plan (§06: RESICO, IVA, CFDI) tampoco
corresponden a títulos reales del curso; los guiones de este documento usan los
módulos reales 01–03 y sus datos.

## Sustancia técnica conservada (nada de esto cambia)

Cada guion conserva intactos el `focus`, el `outcome`, los conceptos de
`teachFirst`, el `toolkit`, el `demonstration` (antes/después y por qué) y el
`context` de su módulo en `src/course.js`. Lo que cambia es solo el encuadre:
título-problema + subtítulo técnico, apertura como escena, La Falta como
mini-caso y cierre con huella y pregunta abierta.

| Módulo | Focus (intacto) | Outcome (intacto) | Conceptos `teachFirst` (intactos) |
|---|---|---|---|
| 01 | Entender qué es la IA generativa, qué es un prompt y por qué una respuesta necesita revisión profesional. | Explicar con sus propias palabras qué es un prompt y distinguir una instrucción clara de una petición ambigua. | IA generativa, Prompt, Respuesta |
| 02 | Construir prompts con contexto, datos permitidos, tarea, formato, restricciones y verificación; iterar con una rúbrica. | Entregar una plantilla de prompt y una versión revisada con criterios visibles. | Prompt, Contexto, Restricción |
| 03 | Comparar herramientas según la tarea, reconocer datos personales y confidenciales, y revisar permisos antes de compartir información. | Completar una matriz de selección de herramienta y una lista de control de privacidad. | Dato personal, Minimización, Permiso |

También se conservan: el `demonstration` de cada módulo (su antes/después, que
sigue siendo el ejemplo de referencia del momento de Concepto), el `toolkit`
(NotebookLM y Claude en 01 y 02; NotebookLM y n8n en 03) y el `context`
(documentos, campos obligatorios y regla de protección con datos ficticios).

## Nota sobre los tiempos

El plan (§03) reparte los 6 momentos en 80 minutos (Síntoma 0–5, Falta 5–12,
Concepto 12–30, Práctica 30–58, Error productivo 58–70, Huella 70–80). La
sesión semanal actual (`courseSessionFlow` en `src/course.js`) dura 180 minutos
(15 + 35 + 80 + 40 + 10). Este documento usa los minutos del plan porque son
los del encargo, y deja constancia de la diferencia: **el encaje exacto de los
6 momentos en las 5 fases actuales (Activación, Concepto, Práctica guiada,
Revisión, Cierre) se resuelve en el Bloque B (Estructura), no aquí.** Los
guiones de apertura, Falta y cierre son independientes de ese encaje.

## Cómo leer cada guion

Cada clase trae, en este orden: título-problema + subtítulo técnico; guion
literal de la apertura (Síntoma, 0–5 min, sin definiciones); mini-caso de La
Falta (5–12 min) con sus datos ficticios, la consigna y el hueco exacto; guion
literal del cierre (Huella, 70–80 min) con la consigna de huella escrita y la
pregunta abierta; el checklist de atractivo del plan (§06) aplicado con nota
de cumplimiento; y qué se conserva del guion actual y dónde vive ahora.

Todos los datos de los mini-casos son ficticios (empresa, personas, RFC e
importes inventados), coherentes con la regla del curso: nunca se usan datos
reales de clientes.

---
## Clase 01 — Módulo 01 «Qué es la IA y qué es un prompt»

**Título-problema:** «Le pediste ayuda a la IA y te contestó con total seguridad. ¿Cómo sabes si es verdad?»
**Subtítulo técnico:** Qué es la IA generativa y qué es un prompt — y por qué toda respuesta necesita revisión profesional.

### Apertura — El Síntoma (0–5 min, guion literal de Nora)

> Son las once de la noche. Tu cliente, el dueño de la Comercial Ficticia del
> Centro, te escribe: «¿Ya quedó la clasificación de mis gastos de esta semana?».
> Tú abriste una herramienta de IA, pegaste la lista y escribiste «analiza esto».
> En tres segundos te devolvió una tabla perfecta, con categorías, totales y
> hasta una conclusión. Se ve profesional. Se ve terminada. Y hay una sola
> pregunta que nadie te hizo todavía: ¿cómo sabes si algo de eso es verdad?
>
> Hoy no vamos a empezar definiendo nada. Vamos a empezar por esa noche, por
> esa tabla y por esa pregunta. Porque si aprendes a hacerla, ya no dependes
> de que la IA acierte: dependes de tu criterio. Y eso, justamente, es lo que
> esta clase te deja.

Sin definiciones en los primeros 90 segundos: solo la escena, el cliente
ficticio y la pregunta. La resistencia se nombra sin juzgar: «Si alguna vez
mandaste una respuesta de IA sin revisarla, no es descuido: es que nadie te
había enseñado a revisarla. Hoy sí.»

### La Falta (5–12 min, mini-caso)

**Datos ficticios — gastos de la semana de Comercial Ficticia del Centro
S.A. de C.V. (RFC AAA010101AAA):**

| Fecha ficticia | Concepto | Importe |
|---|---|---|
| 03 nov 2026 | Papelería para la oficina | $450.00 |
| 04 nov 2026 | Café para una reunión con un cliente | $320.00 |
| 05 nov 2026 | Suscripción mensual de software contable | $1,200.00 |

**Consigna (Nora pregunta antes de mostrar):** «Tienes estos tres gastos y una
herramienta de IA. Pídele que los clasifique. Escríbele lo primero que se te
ocurra, como lo harías hoy, sin pensar demasiado. Cuando tengas su respuesta,
no me digas si te gustó: dime cómo sabrías si se equivocó en algo.»

**El hueco exacto:** el alumno obtiene una respuesta que parece correcta, pero
no puede responder a tres preguntas: qué le pidió exactamente a la IA, con qué
datos, y cómo comprobaría la respuesta. El caso está diseñado para que el hueco
sea visible: con «analiza esto» la herramienta no sabe si el café es gasto de
representación o gasto personal, ni qué criterio usar, ni quién revisará el
resultado. Nora no rescata todavía: «Guarda esa incomodidad. Es exactamente
el hueco que la clase va a llenar: un prompt es la instrucción que orienta la
respuesta, y una respuesta es una propuesta que se revisa, no una verdad
automática.»

**Qué se conserva:** el `guide.opening` actual («Antes de diseñar un prompt,
Nora te explica qué significa pedir algo a una IA y qué puede salir mal») deja
de ser la apertura y pasa a ser la primera frase del momento de Concepto
(12–30 min), donde sí llega la teoría: IA generativa, prompt y respuesta, con
el ejemplo «ayúdame con contabilidad» frente a «explica esta diferencia usando
solo estos datos ficticios».

### Cierre — La Huella (70–80 min, guion literal de Nora)

> Antes de irte, escríbelo en una línea, con tus palabras: ¿qué sabes hacer
> ahora que hace 80 minutos no sabías? No me escribas la definición del libro.
> Escríbeme lo que harías distinto la próxima vez que una IA te conteste con
> total seguridad.
>
> Y te dejo una pregunta para la próxima clase, sin responder todavía: si un
> prompt es una instrucción… ¿qué partes tiene que tener para que la respuesta
> se pueda revisar por otra persona? Tráela pensada. La próxima clase existe
> para contestarla.

**Consigna de huella escrita:** una línea del alumno, por ejemplo: «Ahora sé
explicar qué es un prompt y distinguir una petición ambigua de una instrucción
clara.» La huella queda guardada como evidencia de la clase.
**Pregunta abierta para la clase 02:** «¿Qué partes tiene que tener un prompt
para que la respuesta se pueda revisar?»

### Checklist de atractivo — Clase 01

| # | Ítem del plan (§06) | Cumplimiento |
|---|---|---|
| 1 | El título nombra un problema o un deseo del alumno, no solo un tema. | ✅ Sí. «¿Cómo sabes si es verdad?» nombra el miedo a confiar en una respuesta sin revisar. |
| 2 | Los primeros 90 segundos muestran una escena real, sin definiciones. | ✅ Sí. La escena del cliente a las 11 de la noche; la primera definición llega en el minuto 12. |
| 3 | El alumno actúa antes del minuto 10 y al menos 4 veces en la clase. | ⚠️ Parcial en este guion. La Falta es la acción antes del minuto 10. Las otras 3+ acciones viven en los pasos de práctica actuales (`guide.steps`) y su ritmo se garantiza en el Bloque B. |
| 4 | Hay un error productivo guionizado, con su explicación de por qué se comete. | ⚠️ Parcial en este guion. La Falta siembra el error típico (pedir «analiza esto» y aceptar la tabla sin revisar). El momento completo de Error productivo (58–70 min) se estructura en el Bloque B. |
| 5 | Nora pregunta antes de mostrar en al menos la mitad de los pasos de práctica. | ⚠️ Parcial en este guion. La Falta y el cierre ya usan pregunta-antes-de-mostrar. La cobertura completa de los pasos de práctica es el Bloque C. |
| 6 | El cierre produce una huella escrita por el alumno y una pregunta abierta. | ✅ Sí. Huella en una línea + pregunta abierta para la clase 02. |
| 7 | Ningún recurso apela a culpa, escasez falsa o comparación con otros. | ✅ Sí. La resistencia se normaliza («no es descuido») y no hay comparación con otros alumnos. |

---
## Clase 02 — Módulo 02 «Diseño de instrucciones contables»

**Título-problema:** «"Haz un prompt mejor" no es una instrucción»
**Subtítulo técnico:** Diseño de instrucciones contables: contexto, datos, tarea, formato, restricciones y verificación.

### Apertura — El Síntoma (0–5 min, guion literal de Nora)

> La semana pasada dejaste una pregunta abierta: ¿qué partes tiene que tener
> un prompt para que la respuesta se pueda revisar? Hoy te toca vivir por qué
> importa.
>
> Imagina esto. Son las diez de la mañana. Tienes enfrente cuatro movimientos
> del banco de la Comercial Ficticia del Centro. Le escribes a la IA: «analiza
> esto». En segundos te devuelve una tabla impecable: cada movimiento con su
> categoría, su explicación y un total al final. Se la mandas a tu cliente.
> Y dos días después te das cuenta de algo: la tabla inventó una categoría
> para la comisión, sumó un traspaso como si fuera un ingreso y nunca te dijo
> que le faltaban datos. Nadie te mintió. Tú no le pediste que no lo hiciera.
>
> La diferencia entre esa tabla y una que sí se puede revisar no está en la
> herramienta. Está en la instrucción. Hoy la vas a construir tú.

La pregunta abierta de la clase 01 se retoma al abrir (memoria del vínculo,
Bloque C). La resistencia se nombra sin juzgar: «Si alguna vez te pasó algo
así, no es que no sepas: es que nadie te había dado una plantilla para pedir.
Hoy la construyes.»

### La Falta (5–12 min, mini-caso)

**Datos ficticios — movimientos del banco de Comercial Ficticia del Centro
S.A. de C.V. (RFC AAA010101AAA), noviembre de 2026:**

| Fecha ficticia | Movimiento | Importe |
|---|---|---|
| 03 nov 2026 | Pago a proveedor Papelería La Hoja | $1,150.00 |
| 04 nov 2026 | Depósito de cliente Tienda El Faro | $4,800.00 |
| 05 nov 2026 | Comisión bancaria por manejo de cuenta | $38.00 |
| 06 nov 2026 | Traspaso entre cuentas propias | $2,000.00 |

**Consigna (Nora pregunta antes de mostrar):** «Clasifica estos cuatro
movimientos con ayuda de la IA. Pero escríbele la instrucción como lo harías
hoy, sin plantilla: lo primero que se te ocurra. Cuando tengas su tabla,
respóndeme esto: ¿tu instrucción permite distinguir hechos, supuestos y datos
faltantes? ¿O solo te devolvió algo que se ve bien?»

**El hueco exacto:** la instrucción del alumno no dice rol, ni contexto, ni
qué datos están permitidos, ni qué formato quiere, ni qué límites tiene, ni
cómo verificar. El caso está diseñado para que el hueco duela: el traspaso
entre cuentas propias se clasifica como ingreso, la comisión se explica con
una causa inventada y nada en la respuesta marca lo que falta. El alumno no
puede distinguir qué es hecho y qué es supuesto. Nora no rescata todavía:
«Ese es el hueco: una instrucción clara reduce la ambigüedad y hace que la
respuesta sea revisable. Todavía no tienes la plantilla. En veinte minutos,
sí.»

**Qué se conserva:** el `demonstration` del módulo sigue siendo el ejemplo de
referencia del momento de Concepto (12–30 min): antes «Haz un prompt mejor.»,
después «Actúa como tutor contable. Con estos datos ficticios, redacta un
prompt que pida clasificación, formato de tabla y una lista de datos faltantes.
No inventes información.» Los conceptos intactos son Prompt, Contexto y
Restricción; el `toolkit` sigue siendo Claude (construir instrucciones) y
NotebookLM (anclar conceptos).

### Cierre — La Huella (70–80 min, guion literal de Nora)

> Ya tienes tu plantilla y tu versión revisada. Antes de irte, escríbelo en
> una línea, con tus palabras: ¿qué sabes hacer ahora que hace 80 minutos no
> sabías? Por ejemplo: «Ahora sé escribir un prompt con contexto, tarea,
> formato, límites y verificación, y revisarlo con una rúbrica.»
>
> Y te dejo una pregunta para la próxima clase, sin responder todavía: ya
> sabes pedir bien… pero ¿qué pasa cuando la herramienta te pide subir los
> datos de alguien real? ¿Qué le das y qué no le das nunca? Tráela pensada.

**Consigna de huella escrita:** una línea del alumno, por ejemplo: «Ahora sé
entregar una plantilla de prompt y una versión revisada con criterios
visibles.» La huella queda guardada como evidencia de la clase.
**Pregunta abierta para la clase 03:** «¿Qué datos le das a una herramienta
y cuáles no le das nunca?»

### Checklist de atractivo — Clase 02

| # | Ítem del plan (§06) | Cumplimiento |
|---|---|---|
| 1 | El título nombra un problema o un deseo del alumno, no solo un tema. | ✅ Sí. «"Haz un prompt mejor" no es una instrucción» nombra la frustración de pedir sin plantilla. |
| 2 | Los primeros 90 segundos muestran una escena real, sin definiciones. | ✅ Sí. La escena del cliente y la tabla inventada; la teoría llega en el minuto 12. |
| 3 | El alumno actúa antes del minuto 10 y al menos 4 veces en la clase. | ⚠️ Parcial en este guion. La Falta es la acción antes del minuto 10. Las otras 3+ acciones viven en los pasos de práctica actuales y su ritmo se garantiza en el Bloque B. |
| 4 | Hay un error productivo guionizado, con su explicación de por qué se comete. | ⚠️ Parcial en este guion. La Falta siembra el error típico (clasificar el traspaso como ingreso y aceptar la causa inventada de la comisión). El momento completo de Error productivo (58–70 min) se estructura en el Bloque B. |
| 5 | Nora pregunta antes de mostrar en al menos la mitad de los pasos de práctica. | ⚠️ Parcial en este guion. La Falta y el cierre ya usan pregunta-antes-de-mostrar. La cobertura completa de los pasos de práctica es el Bloque C. |
| 6 | El cierre produce una huella escrita por el alumno y una pregunta abierta. | ✅ Sí. Huella en una línea + pregunta abierta para la clase 03. |
| 7 | Ningún recurso apela a culpa, escasez falsa o comparación con otros. | ✅ Sí. El error se presenta como falta de plantilla, no como falta de capacidad; sin comparación con otros alumnos. |

---
## Clase 03 — Módulo 03 «Herramientas, privacidad y uso seguro»

**Título-problema:** «La herramienta te pide la nómina. ¿Se la das?»
**Subtítulo técnico:** Herramientas, privacidad y uso seguro: qué datos nunca se comparten.

### Apertura — El Síntoma (0–5 min, guion literal de Nora)

> La semana pasada dejaste una pregunta abierta: ¿qué datos le das a una
> herramienta y cuáles no le das nunca? Hoy vas a sentir por qué esa pregunta
> vale dinero — y vale confianza.
>
> Imagina esto. Tienes en pantalla la nómina de la Comercial Ficticia del
> Centro. Son solo seis personas, todo ficticio, pero la tabla está completa:
> nombres, CURP, RFC, cuentas, salarios. La herramienta te dice: «Sube el
> archivo para que lo revise». Y tu dedo se queda quieto sobre el botón.
> No es miedo a la tecnología. Es que sabes algo que la herramienta no sabe:
> que detrás de cada fila hay una persona. Y que una vez que esos datos salen,
> ya no vuelven.
>
> Ese segundo de duda es tu mejor herramienta. Hoy vas a convertirlo en una
> regla escrita: qué se comparte, qué no se comparte nunca y quién tiene que
> aprobarlo.

La pregunta abierta de la clase 02 se retoma al abrir. La resistencia se
nombra sin juzgar: «Si alguna vez subiste un archivo y después te preocupaste,
no es que seas exagerado: es que nadie te había dado un checklist antes de
subir nada. Hoy lo escribes tú.»

### La Falta (5–12 min, mini-caso)

**Datos ficticios — nómina de práctica de Comercial Ficticia del Centro
S.A. de C.V. (RFC AAA010101AAA), noviembre de 2026. Personas, CURP, RFC,
cuentas y salarios inventados; ningún dato real:**

| Empleada/o ficticio | CURP ficticia | RFC ficticio | Cuenta ficticia | Salario quincenal ficticio |
|---|---|---|---|---|
| María Ejemplo | EJMM900101MDFXMP01 | EJMM900101AAA | 0123456789 | $7,500.00 |
| Juan Prueba | PRJJ880515HDFXNP02 | PRJJ880515BBB | 9876543210 | $8,200.00 |

**Consigna (Nora pregunta antes de mostrar):** «La herramienta quiere revisar
esta nómina. Decide tú, campo por campo, qué necesita para la tarea y qué no.
No te pido la respuesta correcta todavía: te pido que me digas, por cada
campo, por qué sería necesario. Cuando termines, dime también: ¿qué harías si
en medio del archivo apareciera un dato personal que nadie te pidió?»

**El hueco exacto:** el alumno no puede justificar campo por campo qué es
necesario y qué es un identificador personal; la herramienta pide el archivo
completo y no hay una regla escrita de minimización ni una ruta de
escalamiento. El caso está diseñado para que el hueco sea concreto: la CURP
y la cuenta bancaria no hacen falta para practicar una revisión, pero vienen
en el archivo y nada las detiene. Nora no rescata todavía: «Ese es el hueco:
la herramienta adecuada no compensa compartir datos que no son necesarios o
seguros. La regla se escribe antes de subir, no después.»

**Qué se conserva:** el `demonstration` del módulo sigue siendo el ejemplo de
referencia del momento de Concepto (12–30 min): antes «Sube la nómina para que
la IA la revise.», después «Usa campos ficticios y elimina identificadores.
Detén el flujo si aparece un dato personal y solicita revisión humana.» Los
conceptos intactos son Dato personal, Minimización y Permiso; el `toolkit`
sigue siendo NotebookLM (ordenar políticas) y n8n (diseñar controles).

### Cierre — La Huella (70–80 min, guion literal de Nora)

> Ya tienes tu matriz de herramienta y tu checklist de privacidad. Antes de
> irte, escríbelo en una línea, con tus palabras: ¿qué sabes hacer ahora que
> hace 80 minutos no sabías? Por ejemplo: «Ahora sé decidir qué datos
> compartir, con qué permiso y con qué aprobación, antes de subir nada.»
>
> Y te dejo una pregunta para la próxima clase, sin responder todavía: ya
> sabes proteger los datos… ¿y si los datos llegan desordenados, duplicados
> o incompletos? ¿Qué haces primero: clasificar o limpiar? Tráela pensada.
> La próxima clase existe para contestarla.

**Consigna de huella escrita:** una línea del alumno, por ejemplo: «Ahora sé
completar una matriz de selección de herramienta y una lista de control de
privacidad.» La huella queda guardada como evidencia de la clase.
**Pregunta abierta para la clase 04:** «Cuando los datos llegan
desordenados, ¿qué haces primero: clasificar o limpiar?»

### Checklist de atractivo — Clase 03

| # | Ítem del plan (§06) | Cumplimiento |
|---|---|---|
| 1 | El título nombra un problema o un deseo del alumno, no solo un tema. | ✅ Sí. «¿Se la das?» nombra la decisión real frente a la herramienta. |
| 2 | Los primeros 90 segundos muestran una escena real, sin definiciones. | ✅ Sí. La escena del dedo quieto sobre el botón de subir; la teoría llega en el minuto 12. |
| 3 | El alumno actúa antes del minuto 10 y al menos 4 veces en la clase. | ⚠️ Parcial en este guion. La Falta es la acción antes del minuto 10. Las otras 3+ acciones viven en los pasos de práctica actuales y su ritmo se garantiza en el Bloque B. |
| 4 | Hay un error productivo guionizado, con su explicación de por qué se comete. | ⚠️ Parcial en este guion. La Falta siembra el error típico (subir el archivo completo con identificadores porque «la herramienta lo pide»). El momento completo de Error productivo (58–70 min) se estructura en el Bloque B. |
| 5 | Nora pregunta antes de mostrar en al menos la mitad de los pasos de práctica. | ⚠️ Parcial en este guion. La Falta y el cierre ya usan pregunta-antes-de-mostrar. La cobertura completa de los pasos de práctica es el Bloque C. |
| 6 | El cierre produce una huella escrita por el alumno y una pregunta abierta. | ✅ Sí. Huella en una línea + pregunta abierta para la clase 04. |
| 7 | Ningún recurso apela a culpa, escasez falsa o comparación con otros. | ✅ Sí. La duda se presenta como criterio profesional («tu mejor herramienta»), no como miedo ni como culpa; sin comparación con otros alumnos. |

---
## Reglas aplicadas en los tres guiones

**Del plan §02 (la lente):**

- **Deseo:** cada clase abre con una falta sentida (no saber si creerle a la
  IA; una tabla inventada que se mandó a un cliente; el dedo quieto sobre el
  botón de subir), no con el temario.
- **Resistencia:** nombrada y normalizada en cada apertura («no es descuido»,
  «no es que no sepas», «no es que seas exagerado»), con el primer paso
  bajado hasta hacerlo casi imposible de fallar (intentar un mini-caso de
  tres o cuatro datos, no resolver la clase entera).
- **Transferencia:** Nora retoma la pregunta abierta de la clase anterior al
  abrir la siguiente (01 → 02 → 03 → 04) y pregunta antes de mostrar en La
  Falta y en el cierre. Sus límites se respetan: tutora, no terapeuta ni
  autoridad infalible; cuando un caso supera lo educativo, se deriva (eso se
  guioniza en el Bloque C).
- **Repetición:** cada Falta siembra el error típico del tema (aceptar sin
  revisar; clasificar un traspaso como ingreso; subir identificadores
  porque «la herramienta lo pide») para desarmarlo en el momento de Error
  productivo del Bloque B, no solo corregir la respuesta.
- **Identificación:** cada cierre produce una frase propia del alumno sobre lo
  que ya sabe hacer; el progreso se expresa como identidad («ya sé pedirle
  a la IA y proteger mis datos»), no como porcentaje.

**Del plan §03 (ritmo):** ningún guion introduce definiciones antes del
minuto 12; La Falta pone al alumno a actuar entre los minutos 5 y 12; el
cierre siempre deja una pregunta abierta que es el puente a la siguiente
clase.

**Límite ético (§02):** ningún guion usa escasez falsa, culpa, comparación
con otros alumnos ni mensajes que exploten una inseguridad. Todo lo propuesto
puede explicarse abiertamente al alumno sin que se sienta engañado: el deseo
se despierta mostrando el problema real y el camino real.

## Qué NO incluye este bloque

- **Bloque B (Estructura):** los 6 momentos como plantilla de clase en
  Aprende; el encaje exacto de los 80 minutos del plan en la sesión semanal
  actual de 180 minutos; la huella escrita y la pregunta abierta persistentes
  por sesión y en el progreso; el momento completo de Error productivo.
- **Bloque C (Nora):** pregunta-antes-de-mostrar en todos los pasos de
  práctica, frases guionizadas de resistencia y retroalimentación en 3 capas
  (dato, por qué, señal) en el tutor local y, si aplica, en el gateway.
- **Bloque D (Curso):** portada por actos, hito de salida del Acto I
  (propuesto arriba, pendiente de confirmación), pantalla de reentrada y
  migración del resto de actos.
- **Sin código:** ningún cambio en `src/`, `tests/` ni en ningún otro archivo.
  Los guiones de este documento son el entregable completo del Bloque A y
  quedan pendientes de aprobación de Manuel antes de programar nada.

## Verificación del documento

- Cada guion conserva `focus`, `outcome`, conceptos de `teachFirst`,
  `toolkit`, `demonstration` y `context` de su módulo en `src/course.js`
  (ver tabla «Sustancia técnica conservada»).
- Cada clase tiene título-problema + subtítulo, apertura literal (Síntoma),
  mini-caso de La Falta con datos ficticios y hueco exacto, cierre literal
  (Huella) con pregunta abierta, y checklist de 7 ítems con nota de
  cumplimiento — incluidas las marcas ⚠️ parciales, que dependen de los
  Bloques B y C y no se presentan como cumplidas.
- Ningún dato real: empresa, personas, RFC, CURP, cuentas e importes de los
  mini-casos son ficticios.
