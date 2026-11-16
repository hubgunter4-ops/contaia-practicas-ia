# Bloque B (38): Estructura — los 6 momentos como plantilla de clase

**Plan:** Plan de reestructuración de las clases de ContaIA, secciones 03
(los 6 momentos), 06 (antes/después y checklist) y 07 (Bloque B).
**Alcance:** la plantilla de 6 momentos en Aprende, la huella escrita y la
pregunta abierta persistentes por sesión, y el momento de Error productivo,
con los guiones aprobados del Acto I aplicados a la clase 01 como piloto.
**Estado:** implementado y verificado (tests + build + Playwright local).
Sin push, sin despliegue. La clase piloto es navegable de punta a punta;
las clases 02 y 03 quedan con la plantilla lista para sus guiones.

## El encaje: los 80 minutos del plan dentro de la sesión de 180

El plan (§03) reparte los 6 momentos en 80 minutos; la sesión semanal
actual (`courseSessionFlow`, 15+35+80+40+10) dura 180. No se alarga la
clase: las 5 fases se conservan como esqueleto de navegación (desbloqueo,
progreso, cierre) y cada fase aloja uno o dos momentos. Los minutos del
plan se conservan como mínimo dentro de cada momento:

| Momento | Fase que lo aloja | Minutos en la sesión | Mínimo del plan |
|---|---|---|---|
| 1. El Síntoma | Activación (15) | 5 | 5 |
| 2. La Falta | Activación (15) | 10 | 7 |
| 3. El Concepto | Concepto (35) | 35 | 18 |
| 4. La Práctica con Nora | Práctica guiada (80) | 80 | 28 |
| 5. El Error Productivo | Revisión (40) | 40 | 12 |
| 6. La Huella | Cierre (10) | 10 | 10 |
| **Total** | | **180** | **80** |

El tiempo extra respecto al arco de 80 minutos es profundidad de práctica
en la herramienta real (la fase de Práctica ya duraba 80), ejemplo
trabajado en el Concepto y verificación en la Revisión. El error típico se
comete en La Falta (el alumno escribe «analiza esto» y acepta la tabla) y
se desarma en la Revisión; la práctica no gana pasos nuevos. Los minutos
viven en `src/classroom/moments.js` y en la tira de momentos de la vista;
nunca se imprimen en el título, la introducción ni la narración de una
escena (la regla de `tests/classroom.test.js` sigue vigente).

## Qué cambió

### `src/classroom/moments.js` (nuevo, puro, testeable en Node)

- `CLASSROOM_MOMENTS`: los 6 momentos con id, etiqueta, fase, minutos y
  función emocional; `momentsForPhase()`, `momentStatus()`,
  `firstMomentNumberForPhase()`.
- `restructuredScriptFor(moduleId)`: el guion aprobado de la piloto
  (`modulo-01`) con título-problema, Síntoma literal, Falta (3 gastos
  ficticios: $450.00 / $320.00 / $1,200.00), Error productivo (la tabla
  que devolvió la IA; el error es la suscripción mensual clasificada
  como activo fijo; el café es un supuesto inventado), cierre, huella y
  pregunta abierta. Los módulos 02–10 devuelven `null`: plantilla sin
  contenido nuevo inventado.

### `src/classroom/footprints.js` (nuevo, patrón del Bloque 37)

- Huella y pregunta abierta en `sessionStorage`
  (`contaia.classroom.footprints.v1`), ámbito por usuario
  (`readSessionScope`), saneadas (recorte, tope 500 caracteres, sin
  caracteres de control), con `savedAt` por módulo. Solo se guarda el
  texto que el alumno escribe; nada sale del navegador, nada en
  Supabase. `save/load/clear/footprintFor/latestFootprint`.

### `src/classroom.js`

- `buildClassroomScene()` acepta un 4.º argumento opcional `context`
  (`{ script, footprint, previousFootprint, previousOpenQuestion,
  conceptChoice, errorChoice, nextModuleTitle }`); cada escena lleva su
  `moments`. Sin contexto, el comportamiento anterior es idéntico.
- **Activación:** en la piloto, título «El Síntoma», guion literal y
  mini-caso de La Falta con su tabla y consigna; en todas, retoma de la
  huella y la pregunta abierta de la clase anterior cuando existen.
- **Concepto:** micro-acción (regla de ritmo del plan) — elegir cuál de
  las dos peticiones (antes/después de la demostración del módulo) dice
  qué observar y con qué datos, con retroalimentación desde el porqué
  de la demostración. La narración no cambia.
- **Revisión:** momento de Error productivo. En la piloto, la tabla
  plantada con elección por fila y disección (por qué se comete, señal
  de detección, propuesta de referencia); en el resto, la demostración
  del módulo enmarcada como el error típico.
- **Cierre:** guion de cierre, formulario de huella (textarea + botón
  «Guardar huella») o huella guardada con su pregunta abierta; sin
  guion, la próxima clase por título, sin pregunta inventada.
- `renderClassroom()`: tira de 6 momentos con estado (actual/pasado/
  pendiente), título-problema + subtítulo técnico en la piloto,
  «MOMENTO 0X DE 06» en el encabezado, y «TU ÚLTIMA HUELLA» en el
  progreso cuando hay una guardada. La tira muestra los minutos por
  momento; las escenas no los muestran.

### `src/main.js`

- Estado: `classroomFootprints` (mapa de la sesión),
  `classroomConceptChoice` y `classroomErrorChoice` (solo memoria de
  esta vista). Se restauran al arrancar con el ámbito activo; se
  recargan en el cambio de autenticación; se borran al cerrar sesión o
  cambiar de usuario (junto al resto de claves solo-sesión del Bloque
  37) y al «Borrar avance local».
- Acciones nuevas: `classroom-concept-choice`, `classroom-error-choice`
  y `classroom-save-footprint` (la huella vacía no se guarda; la
  pregunta abierta guardada es la del guion, o vacía sin guion).

### `src/styles.css`

Estilos de la tira de momentos, subtítulo-problema, mini-caso y sus
tablas (con desplazamiento horizontal interno), micro-acción, error
productivo, retoma y huella. Paleta y tipografía del aula; sin
animaciones nuevas.

## Decisiones registradas

- **«Hace 80 minutos» no se muestra.** El guion aprobado del cierre dice
  «¿qué sabes hacer ahora que hace 80 minutos no sabías?», pero la
  sesión real dura 180 minutos: la frase sería falsa. La implementación
  dice «¿qué sabes hacer ahora que al empezar la clase no sabías?».
  El resto del guion de cierre es literal.
- **La micro-acción y la elección del error son solo memoria.** No se
  persisten: son comprobaciones de ritmo dentro de la clase, no
  evidencia. La huella sí persiste (es la evidencia de cierre).
- **La huella es solo-sesión, no se sincroniza con la cuenta.** El
  progreso de clases (localStorage + Supabase) sigue sin incluirla; la
  huella vive y muere con la pestaña, como el análisis CFDI del
  Bloque 37. Si Manuel pide que la huella viaje con la cuenta, es un
  cambio aparte (y con implicaciones de privacidad: es texto libre del
  alumno).
- **No hay gamificación ni presión.** Sin puntos, rachas ni
  comparaciones; la tira de momentos marca avance propio, no ranking.
  Sin escasez falsa ni culpa en ningún texto nuevo.

## Verificación

- `npm test`: **777/777** (762 + 15 nuevas en
  `tests/block38-classroom-moments.test.js`: momentos y encaje de 180
  minutos, guion piloto, saneado y persistencia de huellas con ámbito,
  escenas sin duraciones en todos los módulos y fases, y renders de la
  piloto, la micro-acción, el error productivo, la huella y la retoma).
- `npm run build:vercel`: OK; `dist/src/classroom/moments.js` y
  `dist/src/classroom/footprints.js` presentes.
- **Playwright contra `dist/` local (27/27, dos corridas seguidas):**
  servidor local con sesión falsa (patrón Bloques 36–37). Recorrido
  completo de la piloto 01: título-problema, tira de 6 momentos, tabla
  de La Falta, micro-acción (ANTES corrige, PROPUESTA celebra), Error
  productivo (la suscripción disecciona el error), huella guardada y
  visible en el progreso y en `sessionStorage`, persistencia tras
  recargar, retoma en la clase 02, clase 02 sin título-problema, y sin
  desbordamiento horizontal en las 5 fases a 390 px y 980 px.
- **Nota de la verificación (solo del script, no de la app):** tras
  varias transiciones rápidas de fase a 980 px, el clic de Playwright
  sobre el botón de paso esperaba de forma intermitente una estabilidad
  que la animación de entrada de la escena retrasa. Sonda aparte: el
  botón es estable (y=346, alto 44, sin movimiento en 6 s), visible y
  recibe el evento en su centro. El script de verificación confirma
  esos pasos con clic por JS; el flujo principal (clics reales de
  Playwright a 1280 px y 390 px) pasó sin ese rodeo.

## Qué NO incluye este bloque

- **Bloque C (Nora):** pregunta-antes-de-mostrar en todos los pasos de
  práctica, frases guionizadas de resistencia y retroalimentación en 3
  capas (dato, por qué, señal) en el tutor local y, si aplica, en el
  gateway.
- **Bloque D (Curso):** portada por actos, hito de salida del Acto I,
  pantalla de reentrada y migración del resto de actos.
- Los guiones de las clases 02 y 03 (existen en `GUIONES_ACTO_I.md` y
  están aprobados) **no** están aplicados: la plantilla está lista, pero
  el cableado de sus títulos-problema, Síntomas, Faltas y errores es
  trabajo aparte (o parte del Bloque D si Manuel lo decide así).
- La huella no entra en el portafolio descargable (se genera desde el
  progreso local, y la huella es solo-sesión).

## Checklist del plan (§06) tras este bloque

1. Título-problema: ✅ solo en la piloto 01 (02/03 pendientes).
2. Primeros 90 segundos con escena, sin definiciones: ✅ piloto 01.
3. Acción antes del minuto 10 y al menos 4 veces: ✅ La Falta es la
   acción temprana; la micro-acción del Concepto, los pasos de
   práctica y el Error productivo son las siguientes (la cobertura
   completa de pregunta-antes-de-mostrar es el Bloque C).
4. Error productivo guionizado: ✅ piloto 01; resto con su
   demostración enmarcada.
5. Nora pregunta antes de mostrar en la mitad de los pasos: ⚠️ parcial
   (La Falta y el cierre ya lo hacen; el resto es el Bloque C).
6. Cierre con huella escrita y pregunta abierta: ✅ en todas las
   clases (la pregunta es la del guion solo en la piloto).
7. Sin culpa, escasez falsa ni comparación: ✅.
