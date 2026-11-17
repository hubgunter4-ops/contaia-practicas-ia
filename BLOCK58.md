# Bloque 58 — Clases para las herramientas: distribución y videos

Encargo de Manuel (2026-11-17): seguir con el diseño de las clases para
las herramientas, en distribución y en videos. El subdominio
`clases.contaia.site` ya existía y servía el mismo sitio que
`contaia.site`; este bloque hace la separación de contenido por host y
deja el inventario completo de videos con sus huecos planificados.

## Qué cambia

**Distribución por host** (detección en el cliente, `src/app/host.js`):
- `clases.contaia.site` (y cualquier `clases.*`, incluido
  `clases.localhost` para desarrollo) → el aula es la vista principal:
  la sección "Clases para las herramientas" lidera el escenario del
  aula y la portada pública pone Aprende primero (CTA "Ver las clases").
- `contaia.site` / `www.contaia.site` (y cualquier `tools.*`) → las
  herramientas siguen siendo la vista principal: una sesión nueva sin
  vista guardada ni hash abre el panel de herramientas; la portada
  pública no cambia (CTA "Probar el analizador", Herramientas primero).
- Cualquier otro host (localhost, 127.0.0.1, previews) → se comporta
  como el host de herramientas; nada se rompe si el host no es ninguno
  de los dos. La vista guardada en sesión y la de la URL (#hash) mandan
  sobre el host: si el usuario guardó "curso" en contaia.site, vuelve
  al curso.

**Clases para las herramientas** (`src/course/tool-classes.js` + aula):
- Una clase por herramienta (9), en el orden del flujo recomendado del
  catálogo. Cada clase toma objetivo y pasos del catálogo
  (`src/tools/catalog.js`), textuales: no se inventa ninguna función.
- La clase vive en el panel del curso ("Clases para las herramientas")
  y, al abrirla, sustituye la lección del módulo en el escenario, con
  botón de volver. Abrir una lección, cambiar de módulo o borrar el
  avance cierra la clase abierta.
- Cada clase tiene su video (cuando existe) o su hueco "Próximamente"
  con el guion (cuando no). Nunca hay un reproductor sin video.
- El enlace directo a la herramienta es un hash in-app (#cfdi,
  #polizas, …): el listener de hashchange existente navega a la
  sección. No se toca el flujo de autenticación.

**Versión**: `ASSET_VERSION` 57 → 58.

## Inventario de videos (39 huecos: 13 existen, 26 faltan)

Fuente de verdad en el código: `buildVideoInventory()` en
`src/course/tool-classes.js` (reusa `DRIVE_VIDEOS` e
`INSTRUCTION_GUIDES` de `src/course-videos.js`). Totales: módulos 30
huecos (11 existen, 19 faltan); herramientas 9 huecos (2 existen, 7
faltan).

### Módulos M1–M10 (apertura 60 s · cierre 30 s · instrucciones 60 s)

| Módulo | Apertura | Cierre | Instrucciones |
|---|---|---|---|
| M1 Qué es la IA y qué es un prompt | ✅ Drive | ✅ Drive | ✅ nativo |
| M2 Diseño de instrucciones contables | ✅ Drive | ✅ Drive | ✅ nativo |
| M3 Herramientas, privacidad y uso seguro | ✅ Drive | ✅ Drive | ✅ nativo |
| M4 Preparación de datos y clasificación | ✅ Drive | ❌ falta | ✅ nativo |
| M5 Conciliación y automatización de flujos | ❌ falta | ❌ falta | ❌ falta |
| M6 Balanzas e indicadores financieros | ❌ falta | ❌ falta | ❌ falta |
| M7 Reportes y comunicación ejecutiva | ❌ falta | ❌ falta | ❌ falta |
| M8 Auditoría, excepciones y anomalías | ❌ falta | ❌ falta | ❌ falta |
| M9 Investigación fiscal responsable en México | ❌ falta | ❌ falta | ❌ falta |
| M10 Asistentes, gobernanza y proyecto integrador | ❌ falta | ❌ falta | ❌ falta |

"Drive" = iframe `/preview` de Google Drive; "nativo" = `<video>` con
la URL directa de descarga (`drive.usercontent.google.com/download`).
Las lecciones de instrucciones de M5–M10 tampoco tienen aún su guía
escrita (`INSTRUCTION_GUIDES` solo cubre M1–M4): el texto de la guía
hay que escribirlo antes de grabar.

Plan para los 19 huecos de módulo (siguen el patrón de M1–M4, mismo
formato y duraciones; grabar con las funciones reales de la clase y
datos sintéticos):
- **M4 cierre (30 s, Drive)**: cierre del módulo 4, como los cierres
  de M1–M3: qué se practicó (clasificar una compra de oficina) y qué
  sigue en M5.
- **M5–M10 apertura (60 s, Drive)**: presentación del módulo y de su
  ejercicio (M5 "Encuentra la diferencia bancaria", M6 "Lee una
  balanza de comprobación", M7 "Prepara un reporte ejecutivo breve",
  M8 "Investiga una anomalía financiera", M9 "ISR: pide evidencia, no
  una respuesta inventada", M10 proyecto integrador).
- **M5–M10 cierre (30 s, Drive)**: cierre del módulo, como M1–M3.
- **M5–M10 instrucciones (60 s, nativo)**: recorrido paso a paso de
  la lección, como M1–M4, con su guía escrita primero.

### Herramientas (9)

| Herramienta | Clase | Módulo | Video |
|---|---|---|---|
| Validador CFDI | clase-cfdi | M4 | ✅ marca `/brand/cfdi-demo-video.mp4` (~15 s, grabado con el analizador real y un CFDI 4.0 ficticio) |
| Asistente IA CFDI (Nora) | clase-cfdi-ai | M10 | ✅ marca `/brand/asistente-video.mp4` (15 s) |
| Conciliación bancaria | clase-reconciliation | M5 | ❌ Próximamente (guion abajo) |
| Pólizas sugeridas | clase-accounting | M4 | ❌ Próximamente |
| Libro diario | clase-ledger | M6 | ❌ Próximamente |
| DIOT | clase-diot | M9 | ❌ Próximamente |
| Papeles de trabajo IA | clase-workpapers | M8 | ❌ Próximamente |
| Nómina | clase-payroll | M3 | ❌ Próximamente |
| Monitor fiscal | clase-monitor | M9 | ❌ Próximamente |

## Guiones de los 7 videos de herramienta que faltan

Borradores para grabar, no videos. Cada uno nombra las funciones
reales que la grabación debe usar (los pasos del catálogo, textuales;
el test lo fija con `assert.deepEqual(planned.functions, steps)`).
Duraciones estimadas. Datos sintéticos, como el demo del CFDI.

### Conciliación — "Concilia un mes sin perder ninguna diferencia" (~1 min)
Funciones: Carga el archivo de movimientos · Revisa los candidatos
contra CFDI · Cruza los retiros con complementos de pago en el tablero
de Retiros · Verifica importe, fecha y signo antes de decidir.
Beats: (1) Carga el estado de cuenta del mes. (2) Revisa los
candidatos contra tus CFDI. (3) Cruza los retiros con los complementos
de pago. (4) Confirma solo lo que ya verificaste.

### Pólizas — "De un CFDI a tu primera póliza" (~1 min)
Funciones: Selecciona CFDI y movimientos · Genera el borrador y revisa
las cuentas · Pulsa «Generar regla» solo cuando la necesites: revisa
sus cuentas, su confianza, su cobertura y su cuadre · Confirma, rechaza
o edita la regla; una confirmada se reutiliza como sugerencia en el
mismo patrón · Audita cargos = abonos antes de aprobar.
Beats: (1) Elige los CFDI ya analizados en la sesión. (2) Genera el
borrador y revisa las cuentas al Debe y al Haber. (3) Pide una regla y
revisa su confianza, su cobertura y su cuadre antes de confirmar.
(4) Guarda el borrador en tu cuenta.

### Libro diario — "Tu primer asiento, con balanza en vivo" (~1 min)
Funciones: Elige origen manual o un CFDI analizado · Agrega líneas de
debe y haber con cuentas del catálogo · Revisa la balanza y las cuentas
T · Confirma y guarda el borrador en tu cuenta.
Beats: (1) Elige el origen manual del asiento. (2) Agrega líneas de
debe y haber con cuentas del catálogo. (3) Revisa la balanza en vivo y
las cuentas T. (4) Guarda el borrador en tu cuenta.

### DIOT — "Tu archivo DIOT oficial, paso a paso" (~1 min)
Funciones: Selecciona los CFDI · Revisa operaciones con terceros e IVA
· Descarga el archivo oficial para el portal del SAT.
Beats: (1) Selecciona los CFDI con IVA del periodo. (2) Revisa las
operaciones con terceros. (3) Descarga el archivo oficial para el
portal del SAT. (4) La presentación se hace en el portal del SAT,
fuera de ContaIA.

### Papeles — "Un papel de trabajo con procedencia por celda" (~1 min)
Funciones: Autoriza tus CFDI · Elige periodo, tipo de papel y RFC ·
Revisa el papel y su procedencia · Descarga el XLSX con fórmulas y
confirma el papel en tu cuenta.
Beats: (1) Autoriza tus CFDI para el papel. (2) Elige el periodo, el
tipo de papel y tu RFC. (3) Revisa el papel y de dónde sale cada cifra.
(4) Descarga el XLSX con fórmulas y confirma el papel.

### Nómina — "Calcula un neto mensual con ISR e IMSS" (~1 min)
Funciones: Captura el salario diario o mensual y los días trabajados ·
Agrega horas extras, prima vacacional y otras deducciones · Calcula y
revisa el desglose de ISR, subsidio e IMSS · El borrador se guarda en
tu cuenta al calcular.
Beats: (1) Captura el salario y los días trabajados. (2) Agrega horas
extras y prima vacacional. (3) Revisa el desglose: ISR, subsidio y
cuotas IMSS. (4) El borrador queda guardado en tu cuenta.

### Monitor — "Todas tus alertas en una sola vista" (~45 s)
Funciones: Abre el Monitor desde Herramientas · Revisa el tablero de
contadores por severidad y los vencimientos próximos · Filtra por
severidad u origen para localizar cada alerta · Abre cada alerta en su
herramienta de origen y decide qué hacer.
Beats: (1) Abre el Monitor con datos cargados en la sesión. (2) Lee los
contadores por severidad. (3) Filtra una alerta y mira de qué
herramienta viene. (4) Resuélvela en su herramienta de origen.

## Archivos

- `src/app/host.js` (nuevo, puro): `CLASSES_HOST`, `TOOLS_HOST`,
  `normalizeHostname`, `getHostMode`, `isClassesHost`, `isToolsHost`.
- `src/course/tool-classes.js` (nuevo, puro): `TOOL_CLASSES` (9),
  `TOOL_CLASS_VIDEOS`, `PLANNED_TOOL_VIDEOS`, `toolClassById`,
  `toolClassByToolId`, `toolClassVideoStatus`, `buildVideoInventory()`.
- `src/classroom.js`: importa las clases; `defaultClassroomUi` gana
  `toolClassId` y `classesHost`; lista en el panel del curso y como
  vista principal en el host de clases; detalle de clase (video o
  hueco "Próximamente" con guion) que sustituye la lección.
- `src/main.js`: importa host y clases; estado
  `classroomToolClassId`; `renderCourse` pasa `toolClassId` y
  `classesHost`; arranque: vista principal "tools" en el host de
  herramientas solo si no se restauró vista ni hash; portada pública
  según host (CTA y orden de tarjetas); acciones
  `classroom-tool-class` / `classroom-tool-class-back`; la clase se
  cierra al elegir lección, cambiar de módulo o borrar el avance.
- `src/styles.css`: estilos `.tool-class-*` (paleta del aula, sin
  colores nuevos; responsive a 760 px).
- `ASSET_VERSION`: 57 → 58; pin actualizado en
  `tests/block56-assistant-panel.test.js`.
- `tests/block58-tool-classes.test.js` (nuevo, 10 tests): detección de
  host, 9 clases contra el catálogo, video XOR planificado, funciones
  del guion = pasos del catálogo, inventario (13 existen / 26 faltan),
  render de lista, detalle con video, detalle "Próximamente" sin
  reproductor, clase desconocida sin romper el aula.
- `tests/e2e/block58-tool-classes.spec.js` (nuevo, 5 tests): lista
  lidera el aula en `clases.localhost`, clase sin video, clase CFDI
  con video y navegación a #cfdi, vista principal de herramientas en
  `tools.localhost`, portada pública en ambos hosts. Login con el
  cliente Supabase falso del Bloque 57; los hosts `*.localhost`
  resuelven al servidor local (verificado con curl).

## Verificación

- `npm test`: **1023/1023 en verde** (1013 del Bloque 57 + 10 nuevos).
- `npm run build:vercel`: en verde, assets v58; `dist/` incluye
  `src/app/host.js` y `src/course/tool-classes.js`.
- E2E `tests/e2e/block58-tool-classes.spec.js`: **5/5 en chromium y
  5/5 en mobile-chromium**. Nota: en la primera pasada en chromium 2
  tests fallaron por timeout de 15 s (arranque en frío del webServer);
  al repetir, 5/5 en ambas pasadas y en móvil. No se cambió código
  entre medias.
- Sin servidor corriendo al terminar (el dev server del E2E lo
  gestiona Playwright y se detiene con la suite).

## Pendiente (fuera de este bloque)

- **Generar los 26 videos que faltan** (7 de herramienta + 19 de
  módulo): requiere autorización de Manuel y presupuesto aparte; la
  generación tiene costo. Este bloque solo deja los huecos planificados
  con guion; no se generó ningún video.
- Escribir las guías de instrucciones de M5–M10 (texto) antes de
  grabar sus videos de instrucciones.
- Probar en el teléfono de Manuel, con sesión real: el aula en
  `clases.contaia.site`, una clase de herramienta, y la vista
  principal de herramientas en `contaia.site`.
