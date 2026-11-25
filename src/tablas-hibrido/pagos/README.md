# Módulo Pagos 2.0 — `src/tablas-hibrido/pagos/`

Motor determinista y parametrizable del Creador de tablas híbrido para el
Complemento de Recepción de Pagos 2.0: convierte un ZIP de XML de pagos en
el modelo de datos (complementos, operaciones, documentos) que consumen
las vistas, las validaciones, el Resumen, el Excel y Nora. Sin entrenar
ningún modelo: mismo ZIP, mismo resultado, siempre, y cada cifra se
rastrea hasta su XML, su regla y su fórmula.

El módulo nace **desconectado**: nadie lo importa todavía salvo sus
propios tests, salvo `workspace.js`, que desde la Fase 2, Paso 1 lo
importa para la subida del ZIP. Las vistas Detalle/Registro, la API
interna y Supabase se conectan en los pasos siguientes.

## Estado

- **Fase 1, Paso 3 — `core/zip.js` CERRADO.** Su API está congelada y
  documentada abajo. La Fase 1 continúa con `parser.js` sin volver a
  abrirlo.
- **Fase 1, Pasos 4–9 — `core/parser.js` y `core/model.js`
  construidos.** El parser extrae complemento, pagos y documentos, con
  errores por archivo; el modelo construye las tres tablas y deriva el
  estado de cada documento con la tolerancia única de `defaults.js`.
- **Fase 1, Paso 10 — `core/model.js` CERRADO.** El modelo final está
  congelado y documentado abajo, como contrato para las Fases 2 a 5.
- **Fase 1, Paso 11 — Fixture de aceptación guardado.** El ZIP de
  demostración (reconstruido con XML sintéticos en
  `tests/fixtures/generar-pagos-demo.mjs`) vive en
  `tests/fixtures/pagos-demo.zip` junto a su hoja de números
  esperados `pagos-demo.esperado.json`; el test del fixture corre
  zip.js + parser.js + model.js sobre el ZIP y comprueba los conteos
  y el total contra esa hoja, sin ninguna cifra en código de
  producción.
- **Fase 1, Paso 12 — Pagos registrado por el mecanismo común.**
  `TPL_REQUIRES.pagos` declara los campos que una fuente Pagos aporta
  (fecha, emisor, receptor, uuid, formaPago, total) y
  `deriveTablasHibrido` calcula `uploadedByTemplate['pagos']` con el
  mismo patrón que las demás fuentes. Pagos no es plantilla del
  selector todavía (eso es la Fase 6): el toolbar no cambia. Con este
  paso la **Fase 1 queda cerrada**.
- **Fase 2, Paso 1 — Botón único de subida con sus tres estados.**
  El área de Pagos en `workspace.js` muestra un solo botón, "Subir
  ZIP de Pagos": sin sesión activa está deshabilitado con el motivo
  "Elige o crea una sesión primero", con sesión está habilitado y
  procesando está deshabilitado con progreso por archivo. La subida
  entrega el archivo a `zip.js` y el resultado al motor
  (`parsePagosLote` + `buildPagosModel`), en cliente por ahora, y
  deja el modelo en el estado para las vistas de los pasos
  siguientes. La sesión la crea el selector del Paso 5; el mapeo del
  modelo a filas canónicas (`sourceRows.pagos`) es de un paso
  posterior de la Fase 2, no de este.
- **Fase 2, Paso 2 — Reporte de parseo tras cada carga.** Tras una
  carga completa, un panel fijo muestra archivos leídos,
  complementos creados, operaciones, documentos, archivos con error
  (nombre y motivo) y archivos "no aplica". El panel se alimenta del
  reporte del motor (`reporteParseoPagos`, sobre `pagosCarga`), no
  de conteos recalculados en la vista, y no muestra validaciones:
  cada archivo del ZIP está contabilizado exactamente una vez
  (entró, erró o no aplica). Sin carga no hay panel.
- **Fase 2, Paso 3 — Breadcrumb siempre visible: Usuario, RFC,
  Sesión.** En la cabecera del área de Pagos, un breadcrumb
  permanente con los tres niveles en orden. Si falta un nivel, se
  muestra como pendiente con su motivo (el que las pestañas del
  Paso 6 usarán para quedarse vacías con ese motivo). Ningún nivel
  se inventa: sin login no hay identidad de usuario en cliente (la
  aporta el contexto interno de ContaIA, en servidor, Fase 3) y la
  sesión la crea el selector del Paso 5.
- **Fase 2, Paso 4 — Selector de RFC que cambia la empresa entera.**
  El área de Pagos tiene su selector de RFC (los perfiles fiscales
  del cliente; en la Fase 3 vendrá de `GET /api/pagos/empresas`),
  que comparte el `clientId` con el selector del toolbar, así que
  los dos cambian la empresa entera por el mismo camino
  (`cambiarRfcPagos`): al cambiar se limpian la sesión activa y la
  carga (modelo y reporte) del RFC anterior, en ese orden, antes de
  repintar con el nuevo; si el RFC no cambia, no se limpia nada. En
  esta fase Pagos no tiene Resumen (Fase 4) ni borrador persistente
  (Fase 3), así que de esos dos no hay nada que limpiar. Una carga
  en curso pertenece a la sesión que la inició: si el RFC cambia en
  mitad de ella, su resultado se descarta y nunca aparece bajo el
  RFC nuevo. El catálogo de empresas no se cambia en este paso.
- **Fase 2, Paso 5 — Selector de sesión o clasificación, con
  creación.** Junto al selector de RFC, el selector de sesión lista
  las sesiones y clasificaciones del RFC activo y marca siempre cuál
  es la activa; crear una nueva pide solo un nombre (por ejemplo
  "Cobranza enero") y la deja vacía y activa, sin heredar datos,
  borrador ni configuración de otra. La forma de la sesión que define
  este paso es `{ id, nombre, tipo, rfc }`: id local único dentro del
  RFC, nombre dado por el usuario (único por usuario y RFC, sin
  distinguir mayúsculas ni espacios de más), tipo `"sesion"` o
  `"clasificacion"` (la creación desde la interfaz pide solo un nombre
  y crea tipo `"sesion"`) y rfc del RFC al que pertenece; es la forma
  que la Fase 3 persistirá en `pagos_sesiones`. Al cambiar de sesión
  se limpia la carga de la sesión anterior: dos sesiones del mismo
  RFC no comparten ni una fila. Sin RFC no se puede crear ninguna
  sesión; sin sesión activa no se sube, no se ve ni se guarda
  borrador (el botón de subida sigue deshabilitado con su motivo).
  En esta fase las sesiones viven solo en cliente, en memoria, y la
  carga no se guarda por sesión: al volver a una sesión anterior, su
  carga ya no está y hay que volver a subir el ZIP (la persistencia
  por sesión es la Fase 3). No se permite renombrar ni borrar
  sesiones en esta fase.
- **Fase 2, Paso 6 — Pestañas Detalle y Registro (Resumen y Catálogo
  llegan después).** El área de Pagos muestra siempre las cuatro
  pestañas, en el orden del spec §8 (Resumen, Detalle, Registro,
  Catálogo): Detalle y Registro están activas en esta fase y Resumen
  y Catálogo visibles pero deshabilitadas con su motivo (\"Llega en
  la Fase 4\" y \"Llega en la Fase 5\"), nunca ocultas en silencio. La
  pestaña activa vive en `pagosPestana` y cambia con
  `cambiarPestanaPagos`. Con la jerarquía incompleta, la pestaña
  queda vacía con el motivo del breadcrumb (ya calculado, sin
  recalcularlo); sin carga, vacía con su motivo; con carga, decía
  cuándo llega su tabla, porque las tablas se construían en los
  Pasos 7 (Detalle) y 9 (Registro): la de Detalle llegó en el Paso 7
  y la de Registro llegó en el Paso 9. Nunca se inventan filas.
- **Fase 2, Paso 7 — Columnas y orden de Detalle.** La pestaña
  Detalle muestra una fila por documento del modelo, con las siete
  columnas del plan en su orden: factura (IdDocumento, Serie-Folio),
  complemento que la paga (su UUID), parcialidad, saldo anterior,
  importe pagado, saldo insoluto (el del XML, nunca el recalculado:
  el recalculado es la validación V2, no una columna) y estado
  derivado (liquidado / con saldo). Orden por defecto: por
  complemento y parcialidad. La tabla lee el modelo tal cual, sin
  renombrar campos; la moneda del documento (monedaDR) vive en el
  modelo pero no es columna en este paso (el plan no la pide y la V8
  la comprobará después). Sin carga, la pestaña queda vacía con su
  motivo; con carga, Registro muestra su tabla (Paso 9).
- **Fase 2, Paso 8 — Filtro rápido por estado.** Sobre Detalle, tres
  botones ("Todas", "Liquidadas" y "Con saldo") que filtran por el
  estado ya derivado del modelo, sin recalcular nada en la vista;
  cada botón muestra su conteo y los dos filtros suman el total de
  filas, cuadrando con el reporte de parseo. Un documento sin estado
  derivado solo aparece en "Todas". Sin carga, la pestaña queda
  vacía con su motivo, sin filtro ni tabla; el filtro es solo de
  Detalle y no se añade ningún otro en esta fase.
- **Fase 2, Paso 9 — Columnas y orden de Registro.** La pestaña
  Registro muestra una fila por operación del modelo, con las ocho
  columnas del plan en su orden: fecha de pago, forma de pago (clave
  SAT y nombre del catálogo c_FormaPago), moneda, monto, número de
  operación y datos bancarios (banco, cuenta ordenante y
  beneficiaria). Orden por defecto: por fechaPago descendente. La
  forma de pago sin nombre en el catálogo se muestra solo con su
  clave, sin inventar un nombre (la V4 juzgará si la clave es
  válida). Las cuentas se ven enmascaradas en pantalla (últimos 4
  dígitos, spec §9 Vista 3); el UUID del comprobante, el emisor y el
  receptor no son columnas en este paso (el plan no los lista). No se
  agrupa ni se totaliza en esta vista: los totales son del Resumen
  (Fase 4). Sin carga, la pestaña queda vacía con su motivo.
- **Fase 2, Paso 10 — Salto de Registro a Detalle.** Al seleccionar
  una operación en Registro (su número de operación es el botón del
  salto; sin número, el botón dice "Ver documentos"), Detalle se
  filtra a los documentos de esa operación y la pestaña activa cambia
  a Detalle; el breadcrumb interno muestra "viendo documentos de
  esta operación" con un botón para quitar el filtro, y al quitarlo
  Detalle vuelve a mostrar todos sus documentos. El filtro usa los
  enlaces del modelo (operacionId), nunca folios de texto, y se
  compone con el filtro rápido por estado (Paso 8): con un salto
  activo, la barra del filtro cuenta solo los documentos de esa
  operación. El salto apunta a los ids del modelo cargado, así que se
  limpia cuando el modelo se reemplaza (nueva carga, cambio de RFC o
  de sesión). Sin carga o con la jerarquía incompleta no hay salto ni
  tabla.
- **Fase 2, Paso 11 — Restablecer con confirmación y retorno.** El
  botón Restablecer de Pagos descarta la carga y el borrador de la
  sesión activa (solo de esa sesión) y deja la sesión vacía y lista
  para otra carga. Descartar nunca es un clic sin retorno: el botón
  primero pide confirmación explicando qué se descarta, y antes de
  descartar guarda una copia recuperable del estado descartado
  (la carga y la vista asociada: pestaña, filtro y salto) dentro de
  la misma sesión, recuperable desde el propio aviso durante la
  sesión de trabajo. La copia se consume al recuperarla y se limpia
  al cargar un ZIP nuevo o al cambiar de RFC o de sesión: el alcance
  es exactamente una sesión. Sin carga, o con una carga en curso, el
  botón queda deshabilitado con su motivo. En esta fase no hay un
  borrador persistente de Pagos (llega en la Fase 3,
  pagos_borradores): el estado descartado es la carga en el estado
  de la página (spec §14). El resto del Creador (plantilla,
  columnas, periodo, RFC activo, sesiones creadas) no se toca.
- **Fase 2, Paso 12 — V1: la suma de documentos iguala el monto del
  pago.** Primera validación, en `core/validations.js` (`validarV1`,
  función pura sobre el modelo): por cada operación, la suma de
  ImpPagado de sus documentos debe igualar su Monto dentro de la
  tolerancia única de `defaults.js`. Cada fallo trae la operación
  exacta con su diferencia exacta en centavos; Registro muestra el
  bloque de V1 (aplica o no aplica, cuántas cuadran y cuáles no) y
  marca la fila infractora junto a su monto. Una operación sin
  documentos, sin Monto o sin ImpPagado no es un error: se cuenta
  aparte como sin datos para revisar (el fixture trae dos pagos sin
  documentos y sale limpio: 9 juzgadas, 0 errores). La V1 del plan
  es la V2 del spec §9 ("Monto del pago cuadra"); la V1 del spec
  ("Saldo insoluto correcto") es la V2 del plan y llega en el
  Paso 13. El panel completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 13 — V2: saldo insoluto coherente (anterior menos
  pagado).** Segunda validación, en `core/validations.js`
  (`validarV2`, función pura sobre el modelo): por cada documento,
  el ImpSaldoInsoluto del XML debe igualar ImpSaldoAnt menos
  ImpPagado dentro de la tolerancia única de `defaults.js`. Cada
  fallo trae el documento exacto con su diferencia exacta en
  centavos; Detalle muestra el bloque de V2 (aplica o no aplica,
  cuántos cuadran y cuáles no) y marca la fila incoherente junto a
  su insoluto. El insoluto se toma tal como viene en el XML, nunca
  se recalcula: la celda sigue mostrando el dato del XML y la marca
  muestra el esperado. Un documento sin ImpSaldoAnt, sin ImpPagado
  o sin ImpSaldoInsoluto no se puede juzgar: se cuenta aparte como
  sin datos para revisar (el fixture sale limpio: 10 juzgados, 0
  errores). La V2 del plan es la V1 del spec §9 ("Saldo insoluto
  correcto"); la V1 del plan ("Monto del pago cuadra") es la V2
  del spec. El panel completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 14 — V3: parcialidades secuenciales sin saltos.**
  Tercera validación, en `core/validations.js` (`validarV3`,
  función pura sobre el modelo): por cada IdDocumento, las
  parcialidades dentro de la sesión deben ser 1, 2, 3... sin saltos
  ni repetidos, y el saldo anterior de cada una debe continuar el
  insoluto de la anterior cuando ambas están en la sesión (esa
  continuidad se juzga con la tolerancia única de `defaults.js`).
  Cada fallo trae el documento exacto con su motivo ("repetida",
  "salto" o "saldo-anterior") y la parcialidad esperada; Detalle
  muestra el bloque de V3 (aplica o no aplica, cuántos cuadran,
  cuáles no y cuántos avisos) y marca la fila con error junto a su
  parcialidad. Empezar después de la 1 es un aviso, no un error: la
  parcialidad que falta puede estar en otra sesión. Un documento
  sin IdDocumento o sin una parcialidad entera positiva no se puede
  juzgar: se cuenta aparte como sin datos para revisar (el fixture
  trae un documento en parcialidad 2 sin su 1 en la sesión, así que
  sale con 9 correctas, 0 errores y 1 aviso). La V3 del plan es la
  V3 del spec §9 ("Parcialidad secuencial"), misma numeración en
  ambos. El panel completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 15 — V4: forma de pago dentro del catálogo SAT
  c_FormaPago.** Cuarta validación, en `core/validations.js`
  (`validarV4`, función pura sobre el modelo): por cada operación,
  su FormaDePagoP debe existir en el catálogo c_FormaPago
  versionado en el módulo (`core/formas-pago.js`, al que se
  promueve el mapa desde `workspace.js` para que la validación lo
  reutilice sin ciclo; `workspace.js` lo reexporta y la vista sigue
  igual). La clave "03" cuadra con su nombre, la "99" ("Por
  definir") es válida pero se marca como aviso, y una clave fuera
  del catálogo es un error. Cada fallo y cada aviso trae la
  operación exacta con su clave y su nombre; Registro muestra el
  bloque de V4 (aplica o no aplica, cuántas cuadran, cuáles no y
  cuántos avisos) y marca la fila con error junto a su forma de
  pago y la fila por definir como aviso. Una operación sin forma de
  pago no se puede juzgar: se cuenta aparte como sin datos para
  revisar (el fixture sale limpio: 11 juzgadas, 0 errores, 0
  avisos). La V4 del plan es la V4 del spec §9 ("Forma de pago
  válida"), misma numeración en ambos. El panel completo de V1–V8
  es el Paso 20.
- **Fase 2, Paso 16 — V5: el total del complemento iguala la suma
  de sus pagos.** Quinta validación, en `core/validations.js`
  (`validarV5`, función pura sobre el modelo): por cada
  complemento, su total (MontoTotalPagos del nodo Totales) debe
  igualar la suma de los Monto de sus subnodos Pago dentro de la
  tolerancia única de `defaults.js`. Cada fallo trae el complemento
  exacto con su UUID, su total, la suma de sus pagos y su
  diferencia; el juicio es solo dentro del mismo complemento,
  nunca con sumas cruzadas. Registro muestra el bloque de V5
  (aplica o no aplica, cuántos cuadran y cuáles no) y el descuadre
  se señala en el complemento, no en las operaciones: V5 no marca
  ninguna fila de Registro. Un complemento sin total, sin pagos, o
  con un pago sin Monto no se puede juzgar: se cuenta aparte como
  sin datos para revisar (el fixture sale limpio: 10 juzgados, 0
  errores, 5 sin datos). La V5 del plan es la V5 del spec §9
  ("Totales del complemento"), misma numeración en ambos. El panel
  completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 17 — V6: fechas coherentes (el pago no precede a
  la factura).** Sexta validación, en `core/validations.js`
  (`validarV6`, función pura sobre el modelo): por cada operación,
  su FechaPago no debe ser posterior a la Fecha de su complemento
  (un comprobante no puede emitirse antes del pago que documenta).
  Cada fallo trae la operación exacta con su FechaPago y la Fecha
  de su comprobante; Registro muestra el bloque de V6 y la fila
  queda marcada junto a la fecha de pago. Una operación sin
  FechaPago, o con su complemento sin Fecha, o con una fecha que no
  se puede leer, no se puede juzgar: se cuenta aparte como sin
  datos para revisar (el fixture sale limpio: 11 juzgadas, 0
  errores, 0 sin datos). Desviación documentada respecto al plan:
  la comparación literal del plan (FechaPago contra la fecha de
  emisión de la factura) no se puede juzgar en esta fase porque esa
  fecha no está en los datos cargados (el DoctoRelacionado no trae
  Fecha y el modelo congelado no la lleva), y su dirección literal
  marcaría como error todo pago real (en el fixture, pagos del 5
  al 14 de enero con comprobantes del 15); la V6 del plan además no
  tiene contraparte en el spec §9 (la V6 del spec es "UUIDs
  presentes y únicos"). El panel completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 18 — V7: UUID de complemento no duplicado en la
  sesión.** Séptima validación, en `core/validations.js`
  (`validarV7`, función pura sobre el modelo): el mismo UUID de
  complemento no puede aparecer dos veces en la misma sesión; se
  conserva la primera copia y cada copia posterior es un fallo con
  su UUID, su archivo y cuántas operaciones y documentos trae.
  Registro muestra el bloque de V7 y las filas de las operaciones
  de la copia duplicada quedan marcadas junto al número de
  operación; la primera copia no se marca. La segunda copia queda
  excluida de los conteos (las correctas son solo las primeras
  copias) y el bloque lo dice; el reporte de parseo sigue contando
  el archivo como leído, porque el archivo sí se leyó. Un
  complemento sin UUID no se puede juzgar: se cuenta aparte como
  sin datos para revisar (el fixture sale limpio: 15 juzgados, 0
  errores, 0 sin datos). La unicidad es por sesión: el mismo UUID
  en dos sesiones distintas no se marca. La V7 del plan es parte de
  la V6 del spec §9 ("UUIDs presentes y únicos"); el formato UUID
  de uuidPago e IdDocumento que el spec también pide no se juzga en
  este paso. El panel completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 19 — V8: monedas coherentes entre pago y
  documentos.** Octava y última validación, en
  `core/validations.js` (`validarV8`, función pura sobre el modelo):
  por cada documento, su MonedaDR debe ser coherente con la MonedaP
  de su pago; si un pago es en MXN, sus documentos en otra moneda se
  marcan para revisión, y si MonedaDR difiere entre documentos del
  mismo pago, también se marca. Las dos condiciones son avisos,
  nunca errores: un documento en otra moneda puede ser legítimo con
  tipo de cambio (el spec §9 acepta "MonedaDR igual a MonedaP o
  conversión con TipoCambio presente"), y el modelo no lleva
  TipoCambioP, así que la conversión no se puede confirmar aquí. No
  se hace ninguna conversión de moneda en esta regla ni en esta fase
  y los importes no se tocan. Detalle muestra el bloque de V8 y la
  fila del documento marcado queda como aviso junto a su factura,
  con las dos monedas; Detalle no tiene columna de moneda (el plan
  fija siete columnas), así que la marca vive en la celda de la
  factura. Un documento sin moneda, o con su pago sin moneda y sin
  hermanos con los que discrepar, no se puede juzgar: se cuenta
  aparte como sin datos para revisar (el fixture sale limpio: 10
  juzgados, 0 errores, 0 avisos). La V8 del plan es la V8 del spec
  §9 ("Moneda consistente"), misma numeración en ambos. El panel
  completo de V1–V8 es el Paso 20.
- **Fase 2, Paso 20 — Panel de validaciones con la presentación
  común.** `computeValidationsPagos` (en `core/validations.js`,
  función pura sobre el modelo) ejecuta V1–V8 en el orden numerado
  y devuelve sus resultados en el formato común de computeValidations
  (spec §9): por regla, si aplica o no aplica y cuántas filas
  afecta. El panel (`renderPanelValidacionesPagos`, en
  `workspace.js`) presenta las ocho reglas en un solo sitio, antes
  de las pestañas, y cada regla con error o aviso lleva su botón
  "Ir a la primera fila": V2, V3 y V8 filtran Detalle a la
  operación del documento y V1, V4, V5, V6 y V7 activan Registro,
  donde la fila queda marcada. La configuración de la sesión
  (`validacionesActivas` de `defaults.js`, en el estado como
  `pagosValidacionesActivas`) decide qué reglas se juzgan: una
  desactivada no se ejecuta y se muestra como "desactivada en esta
  sesión", nunca desaparece, y su bloque junto a la tabla dice lo
  mismo. Con este paso la **Fase 2 queda cerrada**: el fixture sale
  sin errores en ninguna regla (V1 9 de 9, V2 10 de 10, V3 9 de 10
  con 1 aviso, V4 11 de 11, V5 10 de 10, V6 11 de 11, V7 15 de 15,
  V8 10 de 10).
- **Sección 0, Paso 5 — Resolución de configuración por jerarquía.**
  `core/resolve-config.js` (`resolvePagosConfig`, función pura)
  recibe tres capas (sistema, RFC, sesión) y devuelve la
  configuración efectiva del motor, donde la sesión manda sobre el
  RFC y el RFC sobre el sistema, clave por clave: una capa que toca
  `validacionesActivas.V3` no borra las demás reglas, y una que toca
  `umbralesAnomalia.montoMaximoPago` no borra
  `saldoInsolutoNegativo`; las listas (`entradasAdmitidas`) se
  reemplazan enteras, no se concatenan. Las claves conocidas son
  exactamente las de `PAGOS_DEFAULTS`, leídas de ahí y no duplicadas;
  una clave desconocida en cualquier capa y nivel produce
  `PagosConfigError` (`CLAVE_DESCONOCIDA`), nunca se ignora en
  silencio; una capa ausente se ignora. El resultado es una copia
  nueva: mutarlo no toca ninguna capa ni `PAGOS_DEFAULTS`. En este
  paso no se persiste configuración (llega en la Fase 3) ni se crea
  interfaz para editarla: quien la llama pasa como capa `sistema` el
  `PAGOS_DEFAULTS` vigente. Con este paso la **Sección 0, motor,
  queda cerrada salvo las 7 funciones de Genspark** (ver pendientes).
- **Sección 0, Función 1, Paso 1 — Interfaz única de fuente.**
  `adapters/sources/source.js` define la interfaz que toda fuente debe
  cumplir: un objeto con `tipo` (texto no vacío) y `leer(entrada,
  opciones?)`, que devuelve una promesa con `{ files, errors }`, donde
  `files` es la lista (nombre + texto XML) que consume el motor — la
  misma que devuelve `extractXmlEntries` — y `errors` lleva los fallos
  por entrada sin abortar a las demás. `leerFuente` es la puerta única:
  valida la fuente (`FUENTE_INVALIDA` si no cumple la interfaz) y la
  forma de su salida (`SALIDA_INVALIDA` si no es `{ files, errors }`
  con entradas bien formadas). Solo está implementada la fuente ZIP
  (`crearFuenteZip`, que delega en `extractXmlEntries` sin traducir
  nada: su salida es la de `zip.js` tal cual, y un fallo total del ZIP
  se propaga como `PagosZipError`); además hay una fuente en memoria
  (`crearFuenteMemoria`, para los tests y para quien ya tenga los XML
  leídos), cuya salida tiene exactamente la misma forma. No hay PDF,
  CSV ni .xlsx en este paso, y nada busca datos en la web ni en
  finanzas en vivo. La comprobación de la interfaz es estructural: el
  conjunto de fuentes está abierto y añadir una no toca el motor; qué
  fuentes están admitidas en una sesión es el registro del Paso 2
  (`entradasAdmitidas`), no este.
- **Sección 0, Función 1, Paso 2 — Registro de fuentes por
  parámetro.** `leerFuente` acepta la configuración efectiva en
  `opciones.config` (la que devuelve `resolvePagosConfig`, con
  `sistema: PAGOS_DEFAULTS`): si el `tipo` de la fuente no está en
  `entradasAdmitidas`, la fuente no se lee y la salida es `{ files:
  [], errors }` con un error `ENTRADA_NO_ADMITIDA` por archivo de
  entrada (con el nombre del archivo, el tipo rechazado y la lista
  admitida). Es un rechazo por archivo, no un fallo general: no se
  lanza ninguna excepción y el resto de la carga no se ve afectado.
  Sin `config` no hay puerta. Una `config` sin `entradasAdmitidas`
  como lista es `CONFIG_INVALIDA`, nunca un silencio. Por defecto
  solo ZIP está activa: no se habilita ninguna fuente nueva (ni CSV,
  ni PDF, ni .xlsx). `esEntradaAdmitida(tipo, config)` expone la
  comprobación como función pura para quien la necesite (Fase 3).
- **Sección 0, Función 2, Paso 3 — Punto de análisis reservado en
  el motor.** `core/analyze.js` (`analizarPagos`, función pura)
  recibe el modelo ya parseado y devuelve la lista de hallazgos
  como datos; por ahora devuelve la lista vacía: no implementa
  ninguna regla, ningún pronóstico contable ni ninguna decisión
  automática sobre los datos — el análisis marca, nunca corrige
  solo. La forma del hallazgo queda fijada (`{ regla, fila,
  mensaje }`, con `fila` como referencia `{ tabla, id }` a la fila
  del modelo por sus ids internos, o `null` si el hallazgo es del
  modelo completo) y `crearHallazgo` la construye, así que la
  implementación real no puede derivarla entre reglas. Esa
  implementación usará las validaciones V1–V8 de la Fase 2 y los
  umbrales de `defaults.js`, y Nora podrá consumir la salida
  después sin cambios de forma.
- **Sección 0, Función 3, Paso 4 — Catálogo cerrado de fórmulas
  permitidas.** `core/formulas.js` es el único sitio del motor que
  genera fórmulas de Excel: seis funciones puras (`suma`,
  `contarSi`, `sumarSi`, `si`, `porcentaje`, `promedio`) que reciben
  celdas y devuelven la cadena de fórmula. Las cadenas usan la forma
  almacenada del archivo XLSX (nombres de función en inglés y comas
  como separadores, la misma que ya emite `excel.js`); Excel las
  muestra localizadas al abrir el archivo (SUMA, SI, PROMEDIO). Toda
  fórmula empieza por `=` y nunca es un valor pegado: el criterio de
  texto va entre comillas (así "03" sigue siendo texto) y el
  porcentaje es la división por cien sobre el total
  (`=B2/B7*100`), así la celda contiene el porcentaje como número
  sin depender del formato. La Fase 4 conecta el catálogo con la
  exportación; este paso no toca `excel.js` ni construye ningún
  libro.
- **Sección 0, Función 4, Paso 5 — Normalizador común de entrada.**
  `core/normalize.js` es el único sitio del motor donde se decide
  cómo se redondea un importe o cómo se interpreta una fecha (spec
  §7 paso 5: "Importes a centavos, fechas a ISO, claves de catálogo
  sin espacios"): `normalizarImporte` deja todo importe a dos
  decimales, mitad hacia afuera de cero, con aritmética exacta sobre
  el texto decimal (nunca con el flotante: 1.005 queda en 1.01, no
  en 1.00), admite el separador de miles ("1,234.56" → 1234.56) y
  deja en null lo que no es número; `normalizarFecha` deja toda
  fecha en ISO con "T" (fecha con hora separada por espacio,
  día/mes/año con barras y año/mes/día con barras pasan a ISO, y la
  hora se conserva); `normalizarClave` deja formaPago, moneda y
  monedaDR sin espacios; `redondearADosDecimales` expone la regla
  de redondeo para que la Fase 4 la reuse en los porcentajes.
  `normalizarEntrada` y `normalizarLote` convierten cualquier
  entrada ya parseada (hoy XML; mañana filas de CSV o .xlsx con
  esta misma forma) al mismo modelo: una fila de CSV normalizada da
  el mismo modelo que su XML equivalente. El parser usa el
  normalizador desde este paso (corrección funcional: antes leía
  "1,234.56" con parseFloat y daba 1 en silencio, así que el mismo
  importe daba distinto según entrara por ZIP o por CSV). No se
  implementan lectores de CSV ni de .xlsx en este paso.
- **Sección 0, Función 5, Paso 6 — Edición manual fuera del motor,
  por escrito.** Decisión: la edición manual de celdas (pendiente
  P2-1) y los gráficos no forman parte del motor ni de las Fases 1 a
  5. El motor es de solo lectura sobre el modelo: produce datos,
  validaciones y fórmulas, y ninguna de sus funciones muta una celda
  editada por el usuario ni recibe un valor editado por el usuario
  (verificado por grep en `core/`: cero funciones que reciban valores
  editados). Cuando la edición manual llegue (después de la Fase 6),
  se construirá encima del motor, no dentro de él. No se implementa
  ninguna celda editable ni ningún gráfico en este paso.
- **Sección 0, Función 6, Paso 7 — Filtro de alcance como función
  pura.** Nuevo `core/scope.js`: `aplicarAlcance(modelo, alcance)`
  devuelve el subconjunto exacto del modelo dentro del alcance, con
  la misma forma del modelo: toda la sesión (`{ tipo: "sesion" }`),
  una factura por su IdDocumento (`{ tipo: "factura", idDocumento }`)
  o un rango de filas de una tabla (`{ tipo: "filas", tabla, desde,
  hasta }`, con sus filas enlazadas). El subconjunto es un modelo
  válido por sí solo: conserva los ids internos (sin renumerar) y
  recorta las listas de enlaces a lo presente, sin referencias
  colgando; las filas se copian y el original nunca se muta. Es la
  pieza que Nora usará en la Fase 5 para responder solo sobre lo
  seleccionado: el alcance se aplica sobre los datos antes de que
  ella los reciba. No se toca a Nora en este paso ni se crea interfaz
  de selección. Corrección funcional respecto al plan: el plan dice
  que el alcance por factura "devuelve solo sus documentos y
  operaciones", pero sin los complementos que contienen esas
  operaciones el subconjunto no sería un modelo válido (los
  `complementoId` quedarían colgando y se perdería el UUID de la
  factura), así que el subconjunto trae también esos complementos,
  con sus listas recortadas. `errores` y `noAplica` son reportes de
  carga de la sesión, no filas: solo el alcance de sesión los
  conserva; un alcance más estrecho los devuelve vacíos, para que
  Nora no vea archivos fuera del alcance.
- **Sección 0, Función 7, Paso 8 — Contrato de exportación del
  motor.** Nuevo `adapters/export-contract.js`:
  `crearContratoExportacion(modelo, config)` declara qué necesita
  la exportación — el modelo, la configuración efectiva y el
  catálogo cerrado de fórmulas — sin generar ningún archivo: la
  generación es la Fase 4 (`workbook.js`). Las cuatro hojas van
  declaradas en el orden del spec §8 (`Resumen_Ejecutivo`,
  `Detalle_DoctosRelacionados`, `Registro_Pagos_CFD`,
  `Catalogo_Escenarios`) como intención, con su vista, su fuente
  de datos y si llevan fórmulas vivas; `archivo` es `null` hasta
  que la Fase 4 lo escriba. El contrato falla rápido si la
  configuración efectiva no trae lo que la exportación necesita
  (`tolerancia` y `resumenGraficoMedida`): la Fase 4 nunca descubre
  a mitad de camino que le falta un dato. Convertir a Slides queda
  fuera de alcance y así queda escrito en el contrato
  (`FORMATOS_EXCLUIDOS`), para que nadie lo reintroduzca. Con este
  paso la **Sección 0 queda cerrada**: las 7 funciones de Genspark
  tienen su pieza creada o su exclusión escrita en este README.
- Pendientes: de la Sección 0 (motor parametrizado) ya están
  ejecutados el Paso 4 (`core/defaults.js`) y el Paso 5
  (`core/resolve-config.js`), y de las 7 funciones de Genspark la
  Función 1 tiene hechos los Pasos 1 y 2 (interfaz de fuente y
  registro por parámetro), la Función 2 tiene hecho el Paso 3
  (punto de análisis reservado, `core/analyze.js`), la Función 3
  tiene hecho el Paso 4 (catálogo cerrado de fórmulas permitidas,
  `core/formulas.js`) y la Función 4 tiene hecho el Paso 5
  (normalizador común de entrada, `core/normalize.js`) y la Función 5
  tiene hecho el Paso 6 (la edición manual queda fuera del motor, por
  escrito en este README) y la Función 6 tiene hecho el Paso 7
  (filtro de alcance como función pura, `core/scope.js`) y la Función 7
  tiene hecho el Paso 8 (contrato de exportación,
  `adapters/export-contract.js`). Los Pasos 1–3 del motor
  (`index.js` con `createPagosEngine`, contrato en `index.js`,
  subcarpetas `core/` y `adapters/`) no se ejecutaron literales: su
  sustancia la cubrió la Fase 1 al construir el módulo real (el
  módulo existe, el contrato de entrada y salida quedó fijado por
  `parsePagosLote` + `buildPagosModel` y sus tests, y `core/` es
  lógica pura), así que no se rellenan con un motor vacío; `adapters/`
  existe desde la Función 1, Paso 1 con `sources/source.js`. Con el
  Paso 8 la **Sección 0 queda cerrada**: el motor parametrizado está
  completo (parámetros, resolución por capas, las 7 funciones) y el
  siguiente trabajo es la Fase 3 (Supabase interno).

## Estructura

```text
src/tablas-hibrido/pagos/
  README.md        — este documento (API congelada de zip.js y modelo congelado)
  core/
    zip.js         — leer el ZIP y extraer solo los XML (CERRADO, Paso 3)
    parser.js      — parsear cada XML: complemento, pagos, documentos (Pasos 4–7); desde la Sección 0, Función 4, Paso 5 normaliza importes y fechas con normalize.js (el único sitio donde se decide el redondeo y la interpretación de fechas)
    normalize.js — normalizador común de entrada: importes a dos decimales, fechas a ISO y claves de catálogo sin espacios; convierte cualquier entrada ya parseada (hoy XML; mañana filas de CSV o .xlsx) al mismo modelo (Sección 0, Función 4, Paso 5)
    model.js       — construir las tres tablas y derivar el estado (Pasos 8–10, CERRADO)
    defaults.js    — parámetros del motor: tolerancia única y resto (Sección 0, Paso 4)
    resolve-config.js — resolución de la configuración por jerarquía sistema > RFC > sesión, clave por clave (Sección 0, Paso 5)
    validations.js — validaciones V1–V8, una función pura por regla, más computeValidationsPagos y primeraFilaAfectadaPagos (Fase 2, desde el Paso 12; panel en el Paso 20)
    formas-pago.js — catálogo SAT c_FormaPago versionado en el módulo (Fase 2, Paso 15)
    analyze.js — punto de análisis: recibe el modelo ya parseado y devuelve la lista de hallazgos `{ regla, fila, mensaje }`; por ahora devuelve la lista vacía, sin implementar ninguna regla (Sección 0, Función 2, Paso 3; la implementación real usa V1–V8 y los umbrales de defaults.js)
    formulas.js — catálogo cerrado de fórmulas permitidas: seis funciones puras que reciben celdas y devuelven la cadena de fórmula (suma, contarSi, sumarSi, si, porcentaje, promedio); toda fórmula empieza por `=` y nunca es un valor pegado (Sección 0, Función 3, Paso 4; la Fase 4 lo conecta con la exportación)
    scope.js — filtro de alcance como función pura: `aplicarAlcance(modelo, alcance)` devuelve el subconjunto exacto del modelo dentro del alcance (toda la sesión, una factura por IdDocumento, o un rango de filas con sus filas enlazadas), como modelo válido y sin mutar el original; Nora lo usará en la Fase 5 para responder solo sobre lo seleccionado (Sección 0, Función 6, Paso 7)
  adapters/
    export-contract.js — contrato de exportación del motor: `crearContratoExportacion(modelo, config)` declara qué necesita la exportación (el modelo, la configuración efectiva y el catálogo cerrado de fórmulas) sin generar ningún archivo; las cuatro hojas van declaradas como intención en el orden del spec §8 (Sección 0, Función 7, Paso 8; la generación es la Fase 4)
    sources/
      source.js — interfaz única de fuente: toda fuente recibe su entrada y devuelve { files, errors } con la misma forma; solo ZIP implementada (delega en core/zip.js), más una fuente en memoria para los tests (Sección 0, Función 1, Pasos 1 y 2: la interfaz, más el registro por `entradasAdmitidas` en `leerFuente`)
```

`core/` es lógica pura: sin DOM, sin red, sin `sessionStorage` y sin
Supabase. Sus tests corren en Node, sin navegador ni servidor.

## Contrato de `core/analyze.js`

Reserva del punto de análisis del motor (Sección 0, Función 2,
Paso 3): fija la forma de los hallazgos antes de escribir ninguna
regla, para que Nora pueda consumirlos después sin cambios de forma.

### `analizarPagos(modelo)`

Recibe el modelo ya parseado (el que construye `buildPagosModel`) y
devuelve la lista de hallazgos. Por ahora devuelve la lista vacía:
ninguna regla está implementada todavía. Cada llamada devuelve una
lista nueva y no toca el modelo que recibe. Lanza `TypeError` si el
modelo no es un objeto.

### El hallazgo — `{ regla, fila, mensaje }`

| Campo | Tipo | Significado |
|---|---|---|
| `regla` | `string` | Id de la regla que produjo el hallazgo ("V1"–"V8" en la implementación real; otros ids de anomalía después). |
| `fila` | `{ tabla, id } \| null` | Referencia a la fila afectada: `tabla` es una de las tres tablas del modelo ("complementos", "operaciones" o "documentos") e `id` es su id interno (entero desde 0). Nunca UUID ni folio de texto. `null` cuando el hallazgo es del modelo completo. |
| `mensaje` | `string` | Texto legible para el contador. |

`crearHallazgo(regla, fila, mensaje)` construye un hallazgo con
exactamente esa forma (y copia la `fila`); la implementación real
construirá sus hallazgos con esta función.

### Lo que `analyze.js` NO hace

- No implementa ninguna regla, ningún pronóstico contable ni ninguna
  decisión automática sobre los datos: el análisis marca, nunca
  corrige solo. Su implementación real usa las validaciones V1–V8 de
  la Fase 2 y los umbrales de `defaults.js`.
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## Catálogo de `core/formulas.js`

Catálogo cerrado de fórmulas permitidas (Sección 0, Función 3,
Paso 4): el único sitio del motor que genera fórmulas de Excel. Son
seis funciones puras; cada una recibe celdas y devuelve la cadena de
fórmula, que siempre empieza por `=` y es visible y editable en la
celda. Ninguna otra cadena de fórmula puede aparecer en la
exportación: la Fase 4 construye todas sus fórmulas con este
catálogo.

| Función | Recibe | Devuelve (ejemplo) |
|---|---|---|
| `suma(rango)` | Un rango (`"A2:A12"`, `"Registro!B2:B12"`) | `=SUM(A2:A12)` |
| `contarSi(rango, criterio)` | Un rango y un criterio (texto o número) | `=COUNTIF(Registro!C2:C12,"03")` |
| `sumarSi(rangoCriterio, criterio, rangoSuma)` | Dos rangos y un criterio (texto o número) | `=SUMIF(Registro!C2:C12,"03",Registro!B2:B12)` |
| `si(condicion, valorVerdadero, valorFalso)` | La condición como fragmento (`"A2>0"`) y dos valores (texto o número) | `=IF(A2>0,"Sí","No")` |
| `porcentaje(parte, total)` | Dos celdas (`"B2"`, `"B7"`) | `=B2/B7*100` |
| `promedio(rango)` | Un rango | `=AVERAGE(A2:A12)` |

### La forma de las cadenas

Las cadenas usan la forma almacenada del archivo XLSX: nombres de
función en inglés y comas como separadores. Es la misma forma que ya
emite `excel.js` (`{ f: "SUM(...)" }`) y la que usa la especificación
para COUNTIF y SUMIF; Excel las muestra localizadas al abrir el
archivo (SUMA, SI, PROMEDIO). Escribir `SUMA` o `SI` en la cadena
almacenada rompería el libro, así que el catálogo no lo hace: los
nombres en español viven en las funciones de este módulo, no en las
cadenas.

El criterio de texto va entre comillas, con las comillas internas
duplicadas como las escapa Excel (`"a""b"`): así la clave "03" sigue
siendo texto y Excel no la convierte en 3, que es justo lo que
rompería los COUNTIF y SUMIF por clave en la Fase 4. El criterio
numérico va sin comillas.

El porcentaje es la división por cien sobre el total
(`=B2/B7*100`): la celda contiene el porcentaje como número (de 0 a
100), sin depender del formato de la celda, así la Fase 4 no necesita
aplicar formato % para que el número sea el porcentaje.

Los rangos son una celda o un rango, con prefijo de hoja opcional
(`"Registro!B2:B12"`), letras de columna en mayúsculas y nombre de
hoja sin espacios: las hojas de la Fase 4 no los tienen. Cada función
lanza `TypeError` si recibe algo que no es un rango, una celda, un
criterio o un valor válido.

### Lo que `formulas.js` NO hace

- No toca `excel.js` ni construye ningún libro: solo el catálogo.
  La Fase 4 lo conecta con la exportación.
- No genera valores pegados: toda salida empieza por `=` y es una
  fórmula viva. Un total que salga de aquí recalcula cuando cambia
  el dato que referencia.
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## Contrato de `core/normalize.js`

Normalizador común de entrada (Sección 0, Función 4, Paso 5; spec
§7 paso 5): el único sitio del motor donde se decide cómo se
redondea un importe o cómo se interpreta una fecha. Convierte
cualquier entrada ya parseada (hoy XML; mañana filas de CSV o
.xlsx con la misma forma que entrega el parser) al mismo modelo
de datos del Paso 2 de esta sección, así que una fila de CSV
normalizada produce el mismo modelo que su XML equivalente.

### La regla de redondeo

Todo importe queda a dos decimales, mitad hacia afuera de cero
(2.675 → 2.68; -1.005 → -1.01). El redondeo se hace con
aritmética exacta sobre el texto decimal, nunca con el flotante:
`Math.round(x * 100) / 100` redondea mal 1.005 (da 1.00) porque el
flotante que guarda 1.005 es en realidad 1.004999... `redondearADosDecimales`
expone esta regla para que la Fase 4 la reuse en los porcentajes.
La tolerancia sigue viviendo solo en `defaults.js`: la regla de
redondeo y la tolerancia son dos cosas distintas (una decide el
valor, la otra decide si dos valores cuadran).

### `normalizarImporte(valor)`

| Entrada | Salida |
|---|---|
| `"1,234.56"`, `"1,234,567.89"` | `1234.56`, `1234567.89` (las comas son separadores de miles, solo en grupos de tres) |
| `"1234.56"`, `1234.56` | `1234.56` |
| `"2.675"`, `1.005` (número) | `2.68`, `1.01` (mitad hacia afuera de cero, sin el artefacto del flotante) |
| `"0"`, `"0.00"`, `"-0.00"` | `0` (nunca -0) |
| `null`, `undefined`, `""`, `"abc"`, `"12,34"`, `"1 234.56"`, `NaN` | `null` (sin dato, nunca se inventa un valor) |

Una coma fuera de su sitio ("12,34") no es un importe válido: es
null, no una adivinanza. El cero es cero: un importe en cero queda
en 0 y alimenta las validaciones como dato, no como ausencia.

### `normalizarFecha(valor)`

| Entrada | Salida |
|---|---|
| `"2026-01-15T10:30:00"`, `"2026-01-15"` | igual (ya está en ISO) |
| `"2026-01-15 10:30:00"` | `"2026-01-15T10:30:00"` (el espacio pasa a "T"; la hora se conserva, no se recorta a solo fecha) |
| `"15/01/2026"`, `"15/01/2026 10:30:00"` | `"2026-01-15"`, `"2026-01-15T10:30:00"` (día/mes/año, convención mexicana) |
| `"2026/01/15"` | `"2026-01-15"` |
| `null`, `""`, `"no-fecha"`, `"2026-02-30"`, `"2026-13-01"` | `null` (sin dato, nunca se inventa; la V6 la cuenta como no verificable) |

El 29 de febrero solo vale en año bisiesto. Una fecha con zona
horaria (`"2026-01-15T10:30:00-06:00"`) se conserva tal cual.

### `normalizarClave(valor)` y `normalizarEntrada` / `normalizarLote`

`normalizarClave` deja formaPago, moneda y monedaDR sin espacios
alrededor (`" 03 "` → `"03"`); la caja no se toca. `normalizarEntrada`
recibe una entrada ya parseada (la forma de `parseComplementoPago`)
y devuelve una copia nueva con los importes, las fechas y las
claves normalizados, sin mutar la entrada; un resultado
`{ aplica: false }` pasa tal cual, copiado. `normalizarLote`
hace lo mismo con la salida de `parsePagosLote` (cada resultado
normalizado, los errores tal cual). El `name` del archivo se
conserva cuando viene, para que `buildPagosModel` siga dejando
`archivo` con su XML.

### Lo que `normalize.js` NO hace

- No lee XML, CSV ni .xlsx: recibe entradas ya parseadas. Los
  lectores de CSV y .xlsx son de pasos posteriores y deben entregar
  la forma del parser.
- No valida importes ni saldos (eso son las validaciones V1–V8,
  Fase 2) ni recalcula ningún insoluto: el insoluto que trae la
  entrada se normaliza como importe y se deja tal cual.
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## Contrato de `core/scope.js`

Filtro de alcance como función pura (Sección 0, Función 6, Paso 7):
`aplicarAlcance(modelo, alcance)` devuelve el subconjunto exacto del
modelo dentro del alcance, con la misma forma del modelo. Nora lo
usará en la Fase 5 para responder solo sobre lo seleccionado: el
alcance se aplica sobre los datos antes de que ella los reciba, así
que nunca puede ver fuera del alcance.

### Las tres formas de alcance

| Alcance | Qué devuelve |
|---|---|
| `{ tipo: "sesion" }` | El modelo completo, copiado (las tres tablas, `errores` y `noAplica`). |
| `{ tipo: "factura", idDocumento }` | Los documentos con ese IdDocumento (comparación exacta), sus operaciones y los complementos que las contienen. Una factura en dos pagos trae los documentos de los dos. |
| `{ tipo: "filas", tabla, desde, hasta }` | Las filas de `tabla` (`"complementos"`, `"operaciones"` o `"documentos"`) con id interno en [desde, hasta] (ambos incluidos), más sus filas enlazadas en las otras dos tablas. |

### Reglas del subconjunto

- **Modelo válido por sí solo.** Las filas conservan sus ids internos
  (no se renumeran: las referencias `{ tabla, id }` de los hallazgos
  siguen valiendo) y las listas de enlaces (`operaciones` de un
  complemento, `documentos` de una operación) solo mencionan filas
  presentes en el subconjunto. Un complemento sin pagos sigue siendo
  fila, con su lista vacía.
- **Copias, nunca el original.** Cada llamada devuelve filas nuevas:
  mutar el resultado no toca el modelo, y el modelo nunca se muta
  (comprobado con el modelo congelado en los tests).
- **Alcance vacío, vacío sin error.** Un alcance que no casa con nada
  (una factura inexistente, un rango más allá del final, un modelo
  vacío) devuelve las tres tablas vacías, sin error. Un rango con
  `hasta` más allá del final devuelve lo que hay; `desde > hasta`
  es un alcance mal formado, no un rango vacío.
- **`errores` y `noAplica` solo van con la sesión.** Son reportes de
  carga de la sesión (por archivo), no filas del modelo: un alcance
  más estrecho los devuelve vacíos, para que un error no le muestre
  a Nora un archivo fuera del alcance.
- **Mal formado es `TypeError`, nunca silencio.** Un `tipo`
  desconocido, una factura sin `idDocumento` (o vacío, o no texto),
  una `tabla` que no es del modelo, o un rango con `desde` negativo,
  no entero o mayor que `hasta`, lanza `TypeError`: un alcance con
  una errata no debe parecer "alcance vacío". Lo mismo vale para un
  modelo sin las tres tablas como listas.

### Lo que `scope.js` NO hace

- No toca a Nora (eso es la Fase 5) ni crea ninguna interfaz de
  selección: no decide qué alcance usar, solo lo aplica.
- No valida importes ni saldos (eso son las validaciones V1–V8,
  Fase 2) ni recalcula ningún insoluto: las filas se copian tal cual.
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## Contrato de `adapters/export-contract.js`

Contrato de exportación del motor (Sección 0, Función 7, Paso 8):
declara qué necesita la exportación antes de que la Fase 4
escriba ningún archivo. Con este paso la **Sección 0 queda
cerrada**: las 7 funciones de Genspark tienen su pieza creada o su
exclusión escrita en este README.

### `crearContratoExportacion(modelo, config)`

Recibe el modelo ya parseado (el que construye `buildPagosModel`,
o un subconjunto válido de `aplicarAlcance` si la exportación
cubre solo una parte) y la configuración efectiva (la que devuelve
`resolvePagosConfig`, con `sistema: PAGOS_DEFAULTS`), y devuelve
el contrato congelado:

| Campo | Contenido |
|---|---|
| `formato` | `"xlsx"`, el único formato admitido. |
| `hojas` | Las cuatro hojas declaradas, en el orden del spec §8, como intención (no su contenido). |
| `modelo` | El modelo, por referencia: la Fase 4 lo lee, nunca lo muta. |
| `config` | Una copia de la configuración efectiva. |
| `formulas` | El catálogo cerrado de `core/formulas.js` (las seis funciones). |
| `archivo` | `null`: aún no generado; la Fase 4 lo escribe. |

### Las cuatro hojas

| Hoja | Vista | Fuente de sus datos | Fórmulas vivas |
|---|---|---|---|
| `Resumen_Ejecutivo` | resumen | El agregado del periodo, que calcula la Fase 4 (`aggregate.js`) sobre el modelo | Sí (COUNTIF/SUMIF sobre Registro y referencias cruzadas) |
| `Detalle_DoctosRelacionados` | detalle | `modelo.documentos` (una fila por documento) | Sí (el insoluto es `=SaldoAnt - Pagado`, nunca un valor) |
| `Registro_Pagos_CFD` | registro | `modelo.operaciones` (una fila por operación) | Sí (totales; es la fuente de los COUNTIF/SUMIF del Resumen) |
| `Catalogo_Escenarios` | catalogo | Estática (referencia SAT, sin datos del modelo) | No (hoja estática, sin fórmulas) |

### Falla rápido si falta un dato

La configuración efectiva debe traer `tolerancia` (número finito)
y `resumenGraficoMedida` (texto no vacío): son lo que la
exportación necesita para juzgar los totales y saber qué medida
graficar en el Resumen. Si falta alguna, `crearContratoExportacion`
lanza `TypeError` nombrándola: la Fase 4 nunca descubre a mitad
de camino que le falta un dato. Un modelo sin las tres tablas como
listas también es `TypeError`, como en `aplicarAlcance`.

### Lo que `export-contract.js` NO hace

- No genera ningún archivo ni toca `excel.js`: `archivo` es `null`
  hasta que la Fase 4 lo escriba.
- No convierte a Slides: `FORMATO_EXPORTACION` es `"xlsx"` y
  `FORMATOS_EXCLUIDOS` es `["slides"]`. No es un pendiente: es una
  exclusión escrita para que nadie la reintroduzca como si fuera
  un hueco del contrato.
- No calcula ningún total ni agrega nada (eso es `aggregate.js`,
  Fase 4) ni valida importes ni saldos (eso son las validaciones
  V1–V8, Fase 2).
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## API congelada de `core/zip.js`

A partir de aquí, quien usa `zip.js` no mira su interior. Cambiar esta
API exige actualizar este README y el test de congelación
(`tests/tablas-hibrido-pagos-zip-api.test.js`) en el mismo PR. No se
añaden opciones ni parámetros nuevos "por si acaso".

### `listZipEntries(input, options?)`

Lista las entradas de un ZIP **sin descomprimir** su contenido.

- **Entrada:** `input` es `Uint8Array`, `ArrayBuffer` o `Blob`/`File`
  (cualquier objeto con `arrayBuffer()`). `options` admite solo
  `{ maxBytes }`: tamaño máximo del ZIP en bytes.
- **Salida:** `Promise<Array<{ name: string, size: number }>>`, una
  entrada por registro del directorio central, en el orden del ZIP.
  `size` es el tamaño **sin comprimir** declarado en el directorio
  central. Las carpetas (nombres terminados en `/`) se listan tal cual:
  filtrarlas es trabajo de la extracción, no de este.
- **Sin dependencias:** se lee con `DataView` sobre el directorio
  central. No filtra por extensión, no descomprime y no interpreta
  ningún XML.
- **Lanza `PagosZipError`** (ver códigos abajo): `NOT_A_ZIP`,
  `EMPTY_ZIP` o `ZIP_TOO_LARGE`. Lanza `TypeError` si la entrada no es
  `Uint8Array`, `ArrayBuffer` ni `Blob`.

### `extractXmlEntries(input, options?)`

Extrae **solo los XML** de un ZIP, con límite de tamaño por archivo.

- **Entrada:** igual que `listZipEntries`. `options` admite solo
  `{ maxBytes, maxFileBytes }`: tamaño máximo del ZIP y tamaño máximo
  por entrada `.xml`, en bytes.
- **Salida:**
  `Promise<{ files: Array<{ name: string, text: string }>, errors: Array<{ name: string, code: string, message: string }> }>`.
  `files` es la entrada del motor según el contrato de la Sección 0
  (lista de XML ya leídos, nombre + texto), en el orden del ZIP, con el
  texto decodificado como UTF-8 por JSZip. `errors` es un elemento por
  cada entrada `.xml` que no se pudo extraer; un error de entrada
  **nunca aborta** a las demás.
- **Qué se extrae:** solo entradas terminadas en `.xml`, sin distinguir
  mayúsculas (`.XML` es el mismo formato). Se ignoran en silencio — no
  aparecen ni en `files` ni en `errors` — las carpetas, las rutas
  `__MACOSX`, los archivos de resource fork `._*` (basura del Finder de
  macOS: su contenido es binario AppleDouble, no XML) y los archivos
  no-XML.
- **Límite por archivo:** se comprueba con el tamaño declarado en el
  directorio central, **antes de descomprimir**: la entrada grande
  nunca se descomprime.
- **Lanza `PagosZipError`** solo ante un fallo total del ZIP
  (`NOT_A_ZIP`, `EMPTY_ZIP` o `ZIP_TOO_LARGE`, reutilizando la
  validación de `listZipEntries`). Lanza `TypeError` si la entrada no
  es `Uint8Array`, `ArrayBuffer` ni `Blob`.
- **No interpreta ningún XML:** el texto se entrega tal cual. Eso es
  `parser.js`.

### Constantes exportadas

| Constante | Valor | Significado |
|---|---|---|
| `PAGOS_ZIP_MAX_BYTES` | `25 * 1024 * 1024` (25 MB) | Tamaño máximo del ZIP. |
| `PAGOS_XML_MAX_BYTES` | `5 * 1024 * 1024` (5 MB) | Tamaño máximo por entrada `.xml`. |

Ambos son **valores iniciales** del spec (§7 paso 1): quedan pendientes
de confirmar con los lotes reales de Manuel. Desde la Sección 0,
Paso 4 viven en `core/defaults.js` (`PAGOS_DEFAULTS.limites`) y `zip.js`
los reexporta con los mismos nombres y valores, **sin cambiar su API**.
Ninguna cifra de la fixture de aceptación del video aparece en el
código de producción.

### `PagosZipError`

Error con código propio, distinto de una excepción sin capturar del
lector:

```js
class PagosZipError extends Error {
  constructor(code, message) { /* this.name = "PagosZipError"; this.code = code; */ }
}
```

### Códigos de error

| Código | Tipo | Cuándo |
|---|---|---|
| `NOT_A_ZIP` | Total (lanza) | Sin registro EOCD, directorio central truncado o corrupto, ZIP multidisco, o JSZip no puede cargar un ZIP cuyo directorio central era válido. Un archivo de 0 bytes es `NOT_A_ZIP`, no `EMPTY_ZIP`. |
| `EMPTY_ZIP` | Total (lanza) | ZIP válido con 0 entradas. |
| `ZIP_TOO_LARGE` | Total (lanza) | El archivo supera `PAGOS_ZIP_MAX_BYTES`. |
| `XML_TOO_LARGE` | Por entrada (en `errors`) | Una entrada `.xml` supera `PAGOS_XML_MAX_BYTES`. |
| `XML_NOT_FOUND` | Por entrada (en `errors`) | La entrada está en el directorio central pero JSZip no la encuentra al extraerla. |

## Modelo congelado de `core/model.js`

A partir de aquí, el modelo es un **contrato para las Fases 2 a 5**:
cualquier cambio posterior exige actualizar este documento y el test de
congelación (`tests/tablas-hibrido-pagos-modelo-congelado.test.js`) en el
mismo PR. No se añaden campos "para el futuro".

### `buildPagosModel(lote)`

Construye el modelo a partir de la salida de `parsePagosLote`
(`{ resultados, errores }`).

- **Entrada:** la salida del parser. No lee el ZIP ni archivos: el ZIP
  es trabajo de `zip.js` y el parseo, de `parser.js`.
- **Salida:** `{ complementos, operaciones, documentos, errores,
  noAplica }`, siempre en el orden de entrada. Las tres tablas se
  enlazan **por índice interno** generado aquí (`id` enteros
  secuenciales por tabla, 0, 1, 2...), nunca por UUID ni folio de
  texto: dos facturas pueden compartir folio en series distintas y
  cruzarse. Los `id` solo son estables dentro de una construcción: no
  son identidad persistente (eso es Supabase, Fase 3).
- **Lanza `TypeError`** solo ante mal uso del llamador: `lote` no es
  un objeto, `resultados` no es una lista, `errores` presente y no es
  una lista, o un resultado sin `aplica` booleano.
- **Cada campo tiene origen conocido:** un atributo del XML o un
  derivado documentado en las tablas de abajo. No hay campos
  huérfanos: si un campo no se puede rastrear a uno de esos dos
  orígenes, no va en el modelo.

### Tabla `complementos` — una fila por CFDI de pago (`{ aplica: true }`)

| Campo | Tipo | Origen |
|---|---|---|
| `id` | `number` | Derivado: índice interno de la tabla. |
| `archivo` | `string` | Derivado: nombre del XML en el lote, para rastrear cada cifra hasta su XML. |
| `uuid` | `string \| null` | TimbreFiscalDigital / `@UUID` (spec §6: `uuidPago`). |
| `fecha` | `string \| null` | Comprobante / `@Fecha` (spec §6: `fechaEmision`). |
| `rfcEmisor` | `string \| null` | Comprobante / Emisor / `@Rfc` (spec §6: `emisorRfc`). |
| `rfcReceptor` | `string \| null` | Comprobante / Receptor / `@Rfc` (spec §6: `receptorRfc`). |
| `total` | `number \| null` | Pagos / Totales / `@MontoTotalPagos` (spec §6: `totales.MontoTotalPagos`). |
| `operaciones` | `Array<number>` | Derivado: lista de `id` de sus operaciones, en el orden del XML. |

Un complemento sin pagos sigue siendo una fila, con `operaciones: []`:
la ausencia no borra la fila.

### Tabla `operaciones` — una fila por subnodo `pago20:Pago`

| Campo | Tipo | Origen |
|---|---|---|
| `id` | `number` | Derivado: índice interno de la tabla. |
| `complementoId` | `number` | Derivado: `id` del complemento al que pertenece. |
| `fechaPago` | `string \| null` | Pago / `@FechaPago`. |
| `formaPago` | `string \| null` | Pago / `@FormaDePagoP` (clave `c_FormaPago`). |
| `moneda` | `string \| null` | Pago / `@MonedaP`. |
| `monto` | `number \| null` | Pago / `@Monto`. |
| `numOperacion` | `string \| null` | Pago / `@NumOperacion` (opcional). |
| `rfcEmisorCtaOrd` | `string \| null` | Pago / `@RfcEmisorCtaOrd` (spec §6: `rfcCtaOrd`). |
| `nomBancoOrdExt` | `string \| null` | Pago / `@NomBancoOrdExt` (spec §6: `bancoOrd`). |
| `ctaOrdenante` | `string \| null` | Pago / `@CtaOrdenante`. |
| `rfcEmisorCtaBen` | `string \| null` | Pago / `@RfcEmisorCtaBen` (spec §6: `rfcCtaBen`). |
| `ctaBeneficiario` | `string \| null` | Pago / `@CtaBeneficiario`. |
| `documentos` | `Array<number>` | Derivado: lista de `id` de sus documentos, en el orden del XML. |

Un pago sin documentos sigue siendo una operación, con
`documentos: []`. Los datos bancarios son opcionales: el que falte
queda en `null`, nunca un error y nunca un valor inventado.

### Tabla `documentos` — una fila por `pago20:DoctoRelacionado`

| Campo | Tipo | Origen |
|---|---|---|
| `id` | `number` | Derivado: índice interno de la tabla. |
| `operacionId` | `number` | Derivado: `id` de la operación a la que pertenece. |
| `idDocumento` | `string \| null` | DoctoRelacionado / `@IdDocumento`. |
| `serie` | `string \| null` | DoctoRelacionado / `@Serie` (opcional). |
| `folio` | `string \| null` | DoctoRelacionado / `@Folio` (opcional). |
| `monedaDR` | `string \| null` | DoctoRelacionado / `@MonedaDR`. |
| `numParcialidad` | `number \| null` | DoctoRelacionado / `@NumParcialidad`. |
| `impSaldoAnt` | `number \| null` | DoctoRelacionado / `@ImpSaldoAnt`. |
| `impPagado` | `number \| null` | DoctoRelacionado / `@ImpPagado`. |
| `impSaldoInsoluto` | `number \| null` | DoctoRelacionado / `@ImpSaldoInsoluto`, tal como viene en el XML, sin recalcularlo (la comprobación es la validación V1 de la Fase 2). |
| `estado` | `"liquidado" \| "con saldo" \| null` | Derivado (Fase 1, Paso 9): `"liquidado"` si `\|impSaldoInsoluto\|` es cero dentro de la tolerancia única de `defaults.js`, `"con saldo"` en caso contrario, `null` si el XML no trae insoluto. Es el **único** campo derivado con valor del modelo. |

### `errores` y `noAplica` — lo que no entra en las tablas

| Clave | Forma | Origen |
|---|---|---|
| `errores` | `Array<{ name, code, message }>` | Se pasa tal cual viene del parser (Paso 7): un XML malo no entra en ninguna tabla, pero tampoco se pierde. |
| `noAplica` | `Array<{ name, motivo }>` | Un elemento por cada resultado `{ aplica: false }`, con `motivo` `"no-cfdi"` o `"sin-complemento"` (spec §7 paso 3: se cuentan y se reportan por tipo). |

### Correspondencia con el spec §6 (nombres)

Los campos se copian tal cual los entrega el parser, **sin
renombrarlos** a los nombres del spec §6: el modelo no inventa nombres
nuevos. La correspondencia es esta — si Manuel decide renombrar, va en
un paso posterior con sus tests actualizados, sin tocar la forma de las
tablas:

| Nombre en el spec §6 | Nombre en el código |
|---|---|
| `uuidPago` | `uuid` |
| `emisorRfc` | `rfcEmisor` |
| `receptorRfc` | `rfcReceptor` |
| `fechaEmision` | `fecha` |
| `totales.MontoTotalPagos` | `total` |
| `rfcCtaOrd` | `rfcEmisorCtaOrd` |
| `bancoOrd` | `nomBancoOrdExt` |
| `rfcCtaBen` | `rfcEmisorCtaBen` |

Campos del spec §6 que el modelo **no trae** (pendientes de decisión,
no de este paso): `emisorNombre` / `receptorNombre` (el parser solo lee
`@Rfc`), `totales.TotalTrasladosBaseIVA16` /
`totales.TotalTrasladosImpuestoIVA16` (solo se extrae
`MontoTotalPagos`), `@TipoCambioP` (obligatorio si la moneda no es
MXN) y `@ObjetoImpDR` (si es 02, trae nodo `ImpuestosDR`).

### Lo que `model.js` NO hace

- No calcula totales ni porcentajes (eso es `aggregate.js`, Fase 4).
- No valida importes ni saldos (eso son las validaciones V1–V8, Fase 2).
- No toca el DOM, la red, `sessionStorage` ni Supabase.

## La edición manual queda fuera del motor

Decisión de la Sección 0, Función 5, Paso 6 (edición manual como
Excel, complejidad alta, al final): la edición manual de celdas
(pendiente P2-1) y los gráficos no forman parte del motor ni de las
Fases 1 a 5.

El motor es de solo lectura sobre el modelo: produce datos,
validaciones y fórmulas, y ninguna de sus funciones muta una celda
editada por el usuario. Ninguna función de `core/` recibe un valor
editado por el usuario: los grep de verificación ("editado",
"valorEditado", "celdaEditada") dan cero resultados en `core/` y en
`adapters/`; las únicas menciones a "editar" son comentarios (editar
el archivo del catálogo de formas de pago, no crear interfaz para
editar la configuración, y que la fórmula emitida es visible y
editable en la celda de Excel). Las `.push()` de `core/` construyen
listas nuevas de salida, nunca mutan una entrada recibida.

Cuando la edición manual llegue (después de la Fase 6), se
construirá encima del motor, no dentro de él: el motor seguirá
produciendo el modelo, las validaciones y las fórmulas, y la capa de
edición aplicará los cambios del usuario sobre ese modelo, sin que
el motor tenga que saber qué celda se editó. Lo mismo vale para los
gráficos: no son del motor ni de las Fases 1 a 5; llegan con la
edición manual, después de la Fase 6, construidos sobre el modelo.

### Lo que este paso NO hace

- No implementa ninguna celda editable ni ningún gráfico.
- No cambia ninguna función del motor: la frontera es solo esta
  decisión escrita, y el grep de verificación la comprueba.

## Lo que `zip.js` NO hace

- No interpreta el contenido de los XML (eso es `parser.js`).
- No valida importes ni saldos (eso son las validaciones V1–V8, Fase 2).
- No toca el DOM, la red, `sessionStorage` ni Supabase.
- No decide qué sesión, RFC o usuario es el dueño de los datos (eso es
  la jerarquía de la Fase 3).
