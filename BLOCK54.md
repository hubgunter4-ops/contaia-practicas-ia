# Bloque 54 — Textos coherentes con la persistencia del Bloque 53

Fecha: 2026-11-12/13. Rama: `muse/actualizaciones`. Base: `7d47757` (Bloque 53).
Tests: 944/944 en verde (939 previos + 5 nuevos). Build `npm run build:vercel` en verde
(assets v54). Sin push (lo hace el agente principal).

## Qué hace

Solo textos y sus tests. Ningún cambio funcional, ninguna migración, ningún
cambio de insignias ni contadores. La revisión visual del Bloque 53 encontró
que las 5 fichas ya no decían «Falta: guardar fuera de la sesión», pero
quedaban textos de solo-sesión que contradecían el guardado en la cuenta.
Este bloque los corrige; donde el código demuestra que algo SIGUE siendo
solo-sesión, el texto se queda y se documenta abajo.

## Cambios de texto (antes → después)

### Libro diario
- Ficha (`src/main.js`, summary): «…y guarda el borrador en esta sesión.»
  → «…y guarda el borrador en tu cuenta.»
- Ficha (`src/main.js`, note): «Revisión local: el borrador solo vive en esta
  sesión. No contabiliza, no exporta asientos ni guarda fuera del navegador.»
  → «Revisión local: el borrador se guarda en tu cuenta. No contabiliza ni
  exporta asientos.»
- Botón de confirmación (`src/ledger/workspace.js`): «Guardar borrador en
  sesión» → «Guardar borrador en tu cuenta».
- Aviso bajo el botón: «El borrador guardado vive solo en esta sesión: al
  cambiar de sección se conserva mientras la pestaña siga abierta; no hay
  persistencia ni exportación todavía.» → «El borrador se guarda en tu cuenta
  y se conserva al volver a entrar. No hay exportación todavía.»
- Sección de guardados: «BORRADORES GUARDADOS · SOLO SESIÓN» →
  «BORRADORES GUARDADOS · EN TU CUENTA»; «Asientos guardados en esta sesión»
  → «Asientos guardados en tu cuenta»; insignia «Guardado en sesión» →
  «Guardado en tu cuenta».
- Aviso al confirmar (`src/ledger/ledger.js`): «Asiento LD-… guardado en esta
  sesión. No se contabilizó.» → «…guardado en tu cuenta. No se contabilizó.»
- Comentario obsoleto (`src/ledger/island.js`): «los borradores viven solo en
  la sesión» → nota de que la copia en la cuenta se restaura al volver
  (Bloque 53).

### Pólizas
- Ficha (`src/main.js`, note): «No contabiliza, no exporta pólizas ni guarda.
  Requiere aprobación humana.» → «No contabiliza ni exporta pólizas. Se
  guarda en tu cuenta. Requiere aprobación humana.»
- Catálogo (`src/tools/catalog.js`, «Ya puedes»): «generar borradores del
  ciclo CFDI o con plantillas manuales, auditar el ciclo CFDI en esta sesión
  y generar reglas…» → «generar borradores del ciclo CFDI o con plantillas
  manuales y guardarlos en tu cuenta, auditar el ciclo CFDI y generar
  reglas…». La reutilización de la regla «dentro de la sesión» NO cambia
  (ver «Lo que se queda»): las reglas confirmadas siguen siendo
  solo-sesión.
- Cartel de privacidad (`src/journal/workspace.js`): «Trabajo local de esta
  sesión. CFDI, movimientos, catálogo, hallazgos y borradores no se guardan
  ni se envían al abrir Nora.» → «Trabajo guardado en tu cuenta. CFDI,
  movimientos, catálogo, hallazgos y borradores no se envían a Nora al
  abrirla.»
- Aviso de nota de crédito: «La decisión queda solo en memoria.» → «La
  decisión se guarda en tu cuenta.»
- Avisos de guardado: «Aplicación de nota de crédito guardada solo en
  memoria.» → «…guardada en tu cuenta.»; «Decisión de auditoría guardada
  solo en memoria; …» → «…guardada en tu cuenta; …»; «Borrador marcado como
  rechazado en esta sesión.» → «Borrador marcado como rechazado.»

### Conciliación
- Ficha (`src/main.js`, summary): «…contra facturas o pagos CFDI de esta
  sesión.» → «…contra facturas o pagos CFDI ya analizados.»
- Ficha (`src/main.js`, note): «Es revisión local: las decisiones se guardan
  solo en esta pestaña. No solicita credenciales bancarias.» → «Es revisión
  local: el extracto se guarda en tu cuenta; las decisiones, solo en esta
  pestaña. No solicita credenciales bancarias.» (Ver «Matiz» abajo: las
  decisiones por fila siguen siendo solo-sesión por código.)
- Catálogo (`src/tools/catalog.js`): descripción «CFDI de esta sesión» →
  «CFDI ya analizados»; `needs` «CFDI de la sesión» → «CFDI ya analizados»;
  «Ya puedes» añade «guardar lo cargado en tu cuenta».
- Límite (`src/reconciliation/workspace.js`, guidance): «El archivo se
  procesa en esta pestaña; no se conecta a bancos ni guarda o confirma
  conciliaciones.» → «El archivo se procesa en esta pestaña; no se conecta
  a bancos. Lo cargado se guarda en tu cuenta.»
- Cartel de privacidad (`src/reconciliation/workspace.js`): «No se sube el
  extracto, no se guarda en la cuenta ni se envía a Nora. Quitar el archivo
  o cambiar/cerrar sesión limpia los datos temporales.» → «El extracto no se
  envía a Nora. Con sesión iniciada, lo cargado se guarda en tu cuenta; sin
  sesión, solo vive en esta pestaña.» (La frase sobre quitar el archivo se
  retira: la isla no borra la fila del servidor al quitarlo, así que no se
  afirma nada sobre eso.)

### DIOT
- Cartel de privacidad (`src/diot/workspace.js`): «Preparación local de esta
  sesión. CFDI, terceros, importes y descargas permanecen en este
  navegador.» → «Preparación guardada en tu cuenta. La revisión se guarda
  en tu cuenta; los XML no se suben y nada se envía al SAT.» (La revisión
  encontró la ficha coherente; este cartel sí contradecía la persistencia.)

### Papeles de trabajo
- Tarjeta del papel (`src/workpapers/workspace.js`, eyebrow): «PAPEL REAL ·
  AUDITORÍA · SOLO SESIÓN» (y caja/IVA) → «PAPEL REAL · AUDITORÍA» (sin el
  «SOLO SESIÓN»).
- Tarjeta de confirmación, papel confirmado: «Confirmado en esta sesión, sin
  advertencias abiertas.» → «Confirmado y guardado en tu cuenta, sin
  advertencias abiertas.»
- Botón «Quitar papel de la sesión» → «Quitar papel»: al quitarlo se borra
  también su fila del servidor (Bloque 53), así que «de la sesión» se
  quedaba corto.

## Lo que se queda como está (verificado contra el código)

- **Monitor**: sigue sin guardar fuera de la sesión, a propósito (decisión
  del Bloque 53). Su ficha y su catálogo conservan «no guarda fuera de la
  sesión».
- **Reglas confirmadas de Pólizas**: viven en `sessionStorage` con la clave
  del `companyLocalId` (`pickJournalState` no las incluye y el Bloque 53 no
  las guarda). Por eso el catálogo conserva «se reutiliza como sugerencia
  en CFDI del mismo patrón dentro de la sesión», el aviso del generador
  conserva «todo queda solo en esta sesión» y «Reglas confirmadas en esta
  sesión» no se toca.
- **Decisiones de Conciliación** (confirmar/rechazar por fila): `decisions.js`
  dice «La persistencia es solo sessionStorage (sesión de la pestaña); nada
  sale del navegador y nada se guarda en Supabase», y `saveStoredDecisions`
  escribe en `sessionStorage`. Por eso el aviso «La decisión queda guardada
  solo en esta pestaña.» (tabla y nota de revisión) no se toca.
- **Papel sin confirmar**: solo el papel confirmado se guarda en la cuenta;
  el aviso «La confirmación solo vive en esta sesión; al cerrar el navegador
  el papel se pierde.» sigue siendo verdad y no se toca.
- **Demo ficticia y modo Práctica**: solo-sesión por diseño. Su cartel («Demo
  local y ficticia… Al salir, se borra cada selección») y la mención «modo
  «Práctica»» no se tocan.
- **Extracto mayor de ~900 KB**: se conserva en la sesión pero no se guarda
  en la cuenta; su aviso («habrá que volver a cargarlo al cerrar sesión»)
  sigue siendo verdad y no se toca.
- **Análisis CFDI**: sigue siendo solo-sesión (Bloque 37); los «No hay
  fuentes en esta sesión» y «No hay CFDI en esta sesión» describen el
  conjunto de trabajo cargado, no dónde se guarda cada herramienta, y no se
  tocan. Lo mismo para «CFDI de la sesión» en `needs` de Asistente y Libro
  diario y para los textos del aula (huella) y del Monitor.

## Matiz: la nota de Conciliación

La revisión pedía quitar «las decisiones se guardan solo en esta pestaña»
por falso. El código demuestra que esa mitad es verdad: las decisiones por
fila no van a `tool_states`. Lo falso era el resto implícito: el extracto
sí se guarda en la cuenta. La nota nueva dice las dos cosas («el extracto
se guarda en tu cuenta; las decisiones, solo en esta pestaña»). Si en un
bloque futuro las decisiones también se guardan en la cuenta, esta nota, el
aviso de la tabla y `decisions.js` deberán cambiar juntos.

## Verificación

- `npm test`: 944/944 en verde (939 previos + 5 nuevos de
  `tests/block54-textos-persistencia.test.js`).
- `npm run build:vercel`: en verde (assets v54).
- Grep final en `dist/`: `dist/src/tools/catalog.js` sin ninguna afirmación
  solo-sesión; `dist/src/main.js` con una sola ocurrencia de «solo en esta
  pestaña», la de Conciliación («las decisiones, solo en esta pestaña»);
  los 5 workspaces en `dist/` sin «solo vive en esta sesión», «ni guarda»,
  «fuera del navegador», «guardada solo en memoria», «Confirmado en esta
  sesión», «SOLO SESIÓN» ni «Guardar borrador en sesión» — salvo los dos
  restos intencionados: el aviso del generador de reglas («todo queda solo
  en esta sesión») y el del papel sin confirmar («La confirmación solo vive
  en esta sesión…»). El Monitor conserva «no guarda fuera de la sesión».
  La demo conserva «DEMO INTERACTIVA · DATOS FICTICIOS» y «Práctica».

## Archivos

Nuevos: `tests/block54-textos-persistencia.test.js`, `BLOCK54.md`.
Modificados: `ASSET_VERSION` (53 → 54), `src/main.js`,
`src/tools/catalog.js`, `src/ledger/workspace.js`, `src/ledger/ledger.js`,
`src/ledger/island.js`, `src/journal/workspace.js`,
`src/reconciliation/workspace.js`, `src/diot/workspace.js`,
`src/workpapers/workspace.js`, `tests/ledger.test.js`,
`tests/journal.test.js`, `tests/block5-flow.test.js`,
`tests/tools-panel.test.js` (solo las afirmaciones de los textos que
cambió este bloque).
