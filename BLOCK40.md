# Bloque D (40): Curso — portada por actos, hitos y reentrada

Fecha: 2026-11-11. Rama: `muse/actualizaciones`. Último bloque del plan
de reestructuración de las clases (`plan-reestructuracion-clases-contaia.pdf`,
§04 y §07). Cierra los Bloques A (guiones), B (estructura, 6 momentos) y
C (Nora). No toca el tutor ni la plantilla de 6 momentos salvo lo necesario
para la portada y la reentrada; no cambia la sustancia técnica de los
módulos; no añade gamificación ni presión.

## Qué cambió

### 1. Portada por actos

Aprende ya no abre con una lista plana de 10 módulos. Abre con el **acto
en curso**: su nombre, su frase de identidad, su **hito de salida** y lo
que falta para alcanzarlo («Te faltan N de M clases · siguiente: …», con
barra de avance). Las clases del acto se listan dentro de él, con su
estado (Completada ✓ / En curso / Pendiente) y su título-problema donde
existe. Los otros dos actos se muestran compactos (en un `<details>` con
su hito, su frase y su avance), no como lista plana.

### 2. Mapeo aplicado (ajustado al temario real)

El plan proponía los actos sobre RESICO/CFDI; el temario real es otro.
Aplicando la misma regla del plan ya usada en el Acto I (se ajusta el
mapeo, no la idea), los 3 actos agrupan los 10 módulos reales:

| Acto | Módulos reales | Hito de salida (producto real del alumno) |
| --- | --- | --- |
| I · Sobrevivir (01–03) | 01 Qué es la IA y qué es un prompt · 02 Diseño de instrucciones contables · 03 Herramientas, privacidad y uso seguro | **Tu primera plantilla de prompt revisada con criterios visibles y tu checklist de privacidad** antes de compartir nada. Frase: «Ya sé pedirle a la IA y proteger mis datos.» (hito ajustado del Bloque A, confirmado aquí) |
| II · Operar (04–07) | 04 Preparación de datos y clasificación · 05 Conciliación y automatización de flujos · 06 Balanzas e indicadores financieros · 07 Reportes y comunicación ejecutiva | **Un mes de práctica cerrado**: datos ordenados y clasificados, conciliación documentada, revisión con hipótesis y reporte ejecutivo de una página. Frase: «Llevo mi contabilidad, no la persigo.» |
| III · Dominar (08–10) | 08 Auditoría, excepciones y anomalías · 09 Investigación fiscal responsable en México · 10 Asistentes, gobernanza y proyecto integrador | **Tu cierre de práctica**: una anomalía documentada con su evidencia pendiente y tu flujo gobernado con resumen ejecutivo, listos para revisión profesional. Frase: «Puedo cobrar por esto.» |

Cada hito se arma con los `deliverable` reales de los módulos del acto
(`src/course.js`): el Acto II compone clasificar (04) + conciliar (05) +
revisar (06) + reportar (07); el Acto III compone la ficha de anomalía
(08) con el flujo gobernado del integrador (10). Ningún acto cierra solo
con teoría acumulada. El test `tests/block40-course-acts.test.js`
verifica que cada hito menciona los productos de sus módulos.

### 3. Pantalla de reentrada

Quien vuelve tras **más de 24 h** con avance guardado (al menos una clase
completada o una fase recorrida) no regresa a «donde iba»: ve una tarjeta
breve («VOLVISTE · SIN PRISA») con **dónde se quedó** (clase y fase, con
el título-problema cuando existe), **qué huella dejó escrita** (la última,
de la sesión, solo si existe; si no hay, no se inventa ninguna) y **cuál
es el siguiente paso de 10 minutos** (la acción concreta de la fase en
curso, tomada de los pasos reales de la guía). Dos botones: «Seguir donde
iba» (descarta la tarjeta y baja al escenario de la clase) y «Ver el
acto» (la descarta y muestra la portada).

Sin culpa por haber faltado, sin comparación, sin presión: la tarjeta
**nunca cuenta los días de ausencia** (no hay «llevas N días sin
entrar») y no hay rachas ni puntos. El umbral de 24 h es el mismo que la
frase de regreso del Bloque C. La reentrada se muestra una sola vez por
vista (descartarla no la vuelve a abrir hasta recargar); sin avance no
aparece. Reutiliza la persistencia en sesión del Bloque B: progreso en
`localStorage` (ámbito por usuario, `updatedAt` ya guardada por
`persistProgress`) y huellas en `sessionStorage`. Nada sale del
navegador, nada se guarda en Supabase.

### 4. Títulos-problema

Donde ya existe guion aprobado (Acto I) se muestra el título-problema
con su subtítulo técnico, en el encabezado del escenario, en la ruta
actual y en la portada del acto:

- 01 — del guion piloto completo (Bloque A/B, sin cambios).
- 02 — «"Haz un prompt mejor" no es una instrucción» / «Diseño de
  instrucciones contables: contexto, datos, tarea, formato, restricciones
  y verificación.»
- 03 — «La herramienta te pide la nómina. ¿Se la das?» / «Herramientas,
  privacidad y uso seguro: qué datos nunca se comparten.»

Para las clases 04–10 la plantilla queda lista sin inventar guiones
nuevos (eso sería alcance del Bloque A): siguen con su título técnico y
`problemTitleFor()` devuelve `null` para ellas (verificado en test).

## Archivos

- **Nuevo `src/classroom/acts.js`** (puro, sin DOM): `COURSE_ACTS`
  (3 actos con `moduleIds`, `milestone`, `identity`, `deliverable`),
  `COURSE_PHASES` (las 5 fases; duplicadas a propósito para no importar
  `classroom.js` y crear un ciclo — un test vigila que no se desvíen de
  `CLASSROOM_PHASES`), `actForModuleId`, `actProgress`, `currentAct`
  (acto de la siguiente clase sin completar; último acto si todo está
  completo), `nextStepFor` (paso de 10 minutos por fase: en Práctica usa
  el paso real de `guide.steps`; si la clase activa ya está completa
  apunta a la siguiente; si todo está completo propone repasar la
  última), `shouldShowReentry` (fecha válida + más de 24 h + avance),
  `REENTRY_AFTER_MS`.
- **`src/classroom/moments.js`**: `PROBLEM_TITLES` con los títulos
  aprobados de 02 y 03 + `problemTitleFor(moduleId)` (null para 01, cuyo
  título vive en su guion completo, y para 04–10).
- **`src/classroom.js`**: `problemFor(module)` (guion > título aprobado
  > null), `renderActCover()` (acto en curso + otros actos compactos),
  `renderReentry()`; `renderClassroom` inserta la reentrada arriba del
  todo y la portada después del encabezado, y el encabezado del escenario
  y la ruta actual usan el título-problema. La plantilla de 6 momentos,
  las fases y el guion piloto no se tocan.
- **`src/main.js`**: estado `progressUpdatedAt` (se alimenta al arrancar,
  en `persistProgress()` y en `applyProgress()`, y se limpia en
  `clearLearningProgress()`) y `classroomReentryDismissed`; acciones
  `classroom-reentry-continue` / `classroom-reentry-dismiss` en
  `handleLearningClick` (ambas descartan la tarjeta y refrescan la isla;
  continuar además baja a `#classroom-stage`).
- **`src/styles.css`**: `.classroom-act-cover`, `.classroom-act-module`,
  `.classroom-other-acts`, `.classroom-reentry` en la paleta del aula;
  ajuste responsive a ≤1000 px. Sin animaciones nuevas.
- **`tests/block40-course-acts.test.js`** (13 tests): actos y mapeo,
  hitos con sus productos reales, `actProgress`/`currentAct`,
  `nextStepFor` por fase + casos límite, `shouldShowReentry` en el
  borde de 24 h, `problemTitleFor`, portada (acto, hito, falta, otros
  actos), avance de acto, encabezado de la 02/03/04, reentrada (con y
  sin huella, oculta sin avance/reciente/descartada, sin contar días),
  y que ninguna escena de clase expone duraciones.
- **`tests/block38-classroom-moments.test.js`**: un test actualizado —
  su premisa («02 y 03 sin título-problema») quedó superada por este
  bloque: la 02 ya muestra su título aprobado en el encabezado y el
  título de la 01 aparece solo en la lista de la portada del acto.

## Verificación

- `npm test`: **814/814** (801 + 13 nuevos), 0 fallos.
- `npm run build:vercel`: OK.
- Playwright contra `dist/` local (servidor `server.js` con config
  `fakeproj`, sesión sembrada, progreso de hace 3 días + huella de la
  clase 01): **20/20 comprobaciones en verde** — portada con acto,
  hito, frase y «Te faltan 2 de 3 clases»; reentrada con dónde se quedó
  + huella + paso de 10 minutos; descartar y seguir donde iba ocultan
  la tarjeta (seguir baja al escenario); sin desbordamiento horizontal
  a **390 px y 980 px** (`scrollWidth == innerWidth`); sin progreso no
  hay reentrada y la portada dice «Te faltan 3 de 3 clases». El script
  temporal (`.tmp-verify-block40.mjs`) se borró antes del commit.
- Incidencia durante el desarrollo: el primer edit colocó el cálculo
  del título dentro de `problemFor()` en vez de en `renderClassroom`
  (recursión detectada por los tests); se corrigió antes del commit,
  sin tocar los tests para esconderla.

## Pendiente (para el usuario, detrás de inicio de sesión)

La portada por actos y la reentrada viven en Aprende (#clases): hay que
probarlas en el teléfono — abrir Aprende con el acto I y su hito,
completar la clase 01, volver días después y comprobar que la reentrada
muestra dónde se quedó, su huella y el siguiente paso de 10 minutos.
Los guiones de las clases 04–10 siguen pendientes (alcance del Bloque A,
no de este): cuando se aprueben, bastará añadirlos a `PROBLEM_TITLES`
o al guion piloto para que aparezcan en portada y encabezado.
