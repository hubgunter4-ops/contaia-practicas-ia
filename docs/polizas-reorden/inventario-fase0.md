# Pólizas — Inventario Fase 0

Fase 0 del plan de reordenamiento de Pólizas (`plan-reordenar-polizas.pdf`,
p. 5). Objetivo: saber exactamente qué hay hoy, para probar que nada se
perdió en las fases 1–6.

- **Base verificada:** `main` `0711efb46`, ASSET_VERSION 160.
- **Fecha del inventario:** 2026-12-08.
- **Herramienta:** «Pólizas sugeridas» (`accounting`), código en `src/journal/`.
- **Método:** lectura del código actual en `main` (no de la captura del
  29-11-2026) y cruce con el script
  `verificar-polizas-19-campos.py` (18/19 COINCIDE; el campo 18 difiere
  solo porque el plan original decía 20 y el código correcto es 28,
  ya corregido en el plan p. 4).
- **Regla de esta fase:** solo documentación + test de regresión. Ningún
  archivo de la página cambia y ASSET_VERSION no se toca.

## 1. Bloques actuales de la página, en orden

La página es `renderJournalWorkspace()` (`src/journal/workspace.js:581`).
La pestaña activa por defecto es `drafts` («Contexto y pólizas»,
`workspace.js:597`). Dentro de esa pestaña, `renderDraftsTab()`
(`workspace.js:438`) concatena los bloques en este orden exacto
(`workspace.js:442`):

| # | Bloque | Texto visible principal | Archivo · función · línea |
|---|---|---|---|
| 1 | Estado (encabezado + guía) | «Pólizas contables sugeridas» · estado «Fuentes pendientes» · siguiente paso | `src/journal/workspace.js:581` `renderJournalWorkspace()` (encabezado l. 596, guía l. 589; `renderToolHeader` / `renderToolGuidance` en `src/tools/tool-shell.js`) |
| 2 | Aviso de privacidad | «Trabajo guardado en tu cuenta.» (ver § 4, texto 1) | `src/journal/workspace.js:605` (dentro de `renderJournalWorkspace()`) |
| 3 | Barra de contexto | Cliente · RFC · Periodo · [Cambiar perfil] | `src/journal/workspace.js:602-604` (dentro de `renderJournalWorkspace()`) |
| 4 | Pestañas actuales (7) | Contexto y pólizas · Notas de crédito · Cierre del mes · Auditoría global · Auditoría parcial · Catálogo · Reglas | `src/journal/workspace.js:597` (dentro de `renderJournalWorkspace()`) |
| 5 | Fuentes | «01 · EVIDENCIA LOCAL — Selecciona las fuentes de esta revisión» · contador «0 seleccionada(s) · 0 disponible(s)» · botones «Abrir Analizador CFDI» / «Abrir Conciliación» | `src/journal/workspace.js:357` `renderSourceSelector()` |
| 6 | Modo de generación | «Modo de generación» · «Ciclo CFDI · PUE, PPD y complementos» / «Plantillas manuales de revisión» | `src/journal/workspace.js:439` (`modeSelector` dentro de `renderDraftsTab()`) |
| 7 | Motor / configuración | «02 · MOTOR CFDI LOCAL — Reconocimiento y liquidación separados» + RFC de la empresa, periodo del evento y los 19 desplegables (ver § 2). En modo manual, en su lugar: «02 · REGLA DECLARATIVA — Define la plantilla de borrador» | `src/journal/lifecycle-panel.js:11` `renderLifecycleConfiguration()` (modo ciclo); `src/journal/workspace.js:364` `renderRuleSelector()` (modo manual) |
| 8 | Borradores | «03 · BORRADORES LOCALES — Revisa antes de aprobar» · «Generar pólizas del ciclo CFDI» · «Exportar contabilizadas (XLSX)» / «(CSV)» · lista de borradores + detalle de partidas y validaciones · (si hay complementos P sin póliza: «Complementos de pago sin póliza») | `src/journal/workspace.js:442` (dentro de `renderDraftsTab()`); lista `workspace.js:392` `renderDraftList()`; detalle `workspace.js:397` `renderDraftDetail()`; sugerencias de pago `workspace.js:351` `renderPaymentSuggestions()` |
| 9 | Reglas | «REGLAS DE CONTABILIZACIÓN · SOLO A PETICIÓN — Genera reglas cuando tú lo pides» · botón «Generar regla» · contadores (propuestas, confirmadas, editadas, rechazadas, aceptación, reutilizaciones) | `src/journal/workspace.js:425` `renderRuleGeneratorSection()` |
| 10 | Asistente Nora | «Nora · Asistente — Ayuda contextual · no comparte tus fuentes al abrir» | `src/journal/workspace.js:576` `renderAssistantPanel()` |
| 11 | Pie de alcance | «Alcance de esta entrega» (ver § 4, texto 5) | `src/journal/workspace.js:605` (dentro de `renderJournalWorkspace()`) |

Vistas hermanas (pestañas 2–7, fuera de «Contexto y pólizas»): Notas de
crédito (`workspace.js:561`), Cierre del mes (`workspace.js:445`),
Auditoría global (`workspace.js:549`), Auditoría parcial
(`workspace.js:555`), Catálogo (`workspace.js:567`), Reglas
(`workspace.js:572`).

Notas sobre el orden real:

- El plan (p. 2) lista «estado, fuentes, modo, motor/configuración,
  borradores, reglas»: coincide con el orden del código una vez dentro
  de la pestaña «Contexto y pólizas» (bloques 5–9). El encabezado, el
  aviso de privacidad, la barra de contexto y la fila de pestañas
  (bloques 1–4) van antes y no los nombra el plan porque son marco,
  no contenido de la pestaña.
- El bloque 7 tiene dos variantes excluyentes según el modo de
  generación (bloque 6): ciclo CFDI (19 desplegables) o plantilla
  manual (regla declarativa). El inventario de 19 campos (§ 2) cubre
  la variante de ciclo, que es la de uso diario.
- No existe hoy un contador visible «Cuentas n/19»: el script de
  verificación lo confirma («Contador visible n/19 de cuentas: NO»).
  El 0/19 del estado de referencia (§ 3) es un conteo derivado:
  13 roles + 6 formas de pago con valor vacío en
  `lifecycleAccounts` (`emptyLifecycleAccounts()` en
  `src/journal/cfdi-policy.js:29`).
- El acordeón «Configurar cuentas contables de esta empresa y sesión»
  lleva `open` salvo que `state.lifecycleConfigured` sea verdadero
  (`lifecycle-panel.js:15`). Hoy nada en el código pone
  `lifecycleConfigured` en `true` (solo se restaura desde una sesión
  guardada y solo se escribe `false` en `workspace.js:796,809`): en
  la práctica el acordeón siempre abre desplegado.

## 2. Los 19 campos: nombre visible, identificador interno y ubicación

Fuente única de verdad en código: `src/journal/cfdi-policy.js`
(`JOURNAL_ACCOUNT_ROLES` l. 8, 13 roles; `PAYMENT_FORM_LABELS` l. 24,
6 formas de pago). Render: `src/journal/lifecycle-panel.js:11`
`renderLifecycleConfiguration()` — los 13 roles se pintan en
`lifecycle-panel.js:17` y las 6 formas de pago en
`lifecycle-panel.js:18`, cada uno como un `<select>` con atributo
`data-journal-lifecycle-account="<identificador>"` y opción inicial
«Sin configurar». Guardado: `workspace.js:804-808` (evento `change`:
`payment:<código>` → `lifecycleAccounts.paymentForms[código]`;
resto → `lifecycleAccounts[<clave>]`).

El orden de pintado NO es el orden del mapa del plan (p. 4) ni, en el
caso de los bancos, el orden de declaración en `cfdi-policy.js`:

- Los 13 roles se pintan en el orden de declaración de
  `JOURNAL_ACCOUNT_ROLES` (claves no numéricas: conservan el orden).
- Las 6 formas de pago se pintan con `Object.entries(PAYMENT_FORM_LABELS)`
  (`lifecycle-panel.js:18`): las claves numéricas canónicas van primero
  y ordenadas — **28, 29** — y después las claves con cero inicial
  («01»–«04», que no son índices enteros) en su orden de declaración.
  En pantalla el orden real es: **28 · Tarjeta de débito,
  29 · Tarjeta de servicios, 01 · Efectivo, 02 · Cheque,
  03 · Transferencia, 04 · Tarjeta de crédito**. La Fase 3 debe tenerlo
  en cuenta al construir el acordeón «Bancos por forma de pago» (si
  quiere el orden 01–04–28–29 del plan, tendrá que ordenar
  explícitamente; hoy el código no lo hace).

La tabla indica ambos órdenes: «# render» es la posición en pantalla
y «N.º en el plan» es el número de campo del mapa (p. 4).

Separador: el plan escribe los nombres con «—» y el código con «·»
(p. ej. plan «Ventas — base neta», código «Ventas · base neta»). Es
el mismo texto; el test de regresión (§ 5) fija la forma del código.

### 2a. Roles de cuenta (13) — `JOURNAL_ACCOUNT_ROLES`

| # render | Nombre visible (código) | Nombre en el plan (p. 4) | Identificador interno | Categoría (plan) |
|---|---|---|---|---|
| 1 | Ventas · base neta | Ventas — base neta | `sales` | Ingresos y clientes |
| 2 | Compras / inventario / gastos · base neta | Compras / inventario / gastos — base neta | `purchases` | Compras y proveedores |
| 3 | Clientes | Clientes | `receivable` | Ingresos y clientes |
| 4 | Proveedores | Proveedores | `payable` | Compras y proveedores |
| 5 | IVA trasladado cobrado | IVA trasladado cobrado | `outputVat` | IVA |
| 6 | IVA trasladado pendiente de cobro | IVA trasladado pendiente de cobro | `outputVatPending` | IVA |
| 7 | IVA pagado · revisión fiscal pendiente | IVA pagado — revisión fiscal pendiente | `inputVat` | IVA |
| 8 | IVA pendiente de pago | IVA pendiente de pago | `inputVatPending` | IVA |
| 9 | Descuentos / bonificaciones sobre ventas | Descuentos / bonificaciones sobre ventas | `salesDiscount` | Ingresos y clientes |
| 10 | Descuentos / bonificaciones sobre compras | Descuentos / bonificaciones sobre compras | `purchasesDiscount` | Compras y proveedores |
| 11 | Ajuste de IVA trasladado | Ajuste de IVA trasladado | `outputVatAdjustment` | IVA |
| 12 | Ajuste de IVA acreditable · revisión fiscal pendiente | Ajuste de IVA acreditable — revisión fiscal pendiente | `inputVatAdjustment` | IVA |
| 13 | Devolución o compensación · aplicación confirmada | Devolución o compensación — aplicación confirmada | `adjustmentSettlement` | Compras y proveedores |

### 2b. Cuentas de caja/banco por forma de pago (6) — `PAYMENT_FORM_LABELS`

La etiqueta visible se compone como «`<código> · <nombre>`»
(`lifecycle-panel.js:18`). El identificador interno es
`payment:<código>` (atributo `data-journal-lifecycle-account`).

| # render | Nombre visible (código) | Identificador interno | Código SAT c_FormaPago | N.º en el plan | Categoría (plan) |
|---|---|---|---|---|---|
| 14 | 28 · Tarjeta de débito | `payment:28` | 28 | 18 | Bancos por forma de pago |
| 15 | 29 · Tarjeta de servicios | `payment:29` | 29 | 19 | Bancos por forma de pago |
| 16 | 01 · Efectivo | `payment:01` | 01 | 14 | Bancos por forma de pago |
| 17 | 02 · Cheque | `payment:02` | 02 | 15 | Bancos por forma de pago |
| 18 | 03 · Transferencia | `payment:03` | 03 | 16 | Bancos por forma de pago |
| 19 | 04 · Tarjeta de crédito | `payment:04` | 04 | 17 | Bancos por forma de pago |

Corrección del campo 18 (ya aplicada en el plan p. 4): el plan
original decía código 20 para «Tarjeta de débito»; el código
correcto es **28** (SAT c_FormaPago: 28 = Tarjeta de débito; la
clave 20 no existe). El código ya trae 28
(`cfdi-policy.js:26`, `supportedPaymentForms` l. 4) y el script de
verificación con la expectativa vieja (20) marcaba este campo como
el único DIFIERE (18/19). Con la expectativa corregida a 28 el
resultado es 19/19.

Totales por categoría (plan p. 4): Ingresos y clientes 3, Compras y
proveedores 4, IVA 6, Bancos por forma de pago 6. Total 19.

## 3. Estado de prueba de referencia

El estado contra el que se compara cada fase (el mismo de la captura
base del plan, 29-11-2026):

- **Perfil:** Empresa Prueba Paso 8, RFC `XAXX010101000`.
- **Fuentes:** 0 seleccionadas, 0 disponibles → estado «Fuentes
  pendientes», mensaje «No hay fuentes seleccionables en esta
  sesión.» con botones «Abrir Analizador CFDI» y
  «Abrir Conciliación».
- **Cuentas:** 0/19 configuradas (los 19 desplegables en
  «Sin configurar»; acordeón «Configurar cuentas contables de esta
  empresa y sesión» abierto).
- **Borradores:** 0 → «Aún no hay borradores» y «Aún no hay pólizas
  contabilizadas: aprueba un borrador y pulsa «Contabilizar» para
  crear su asiento en Libro diario.»
- **Reglas:** 0 propuestas, 0 confirmadas → «Aún no hay reglas
  confirmadas para este perfil fiscal.»
- **Periodo:** sin elegir. **Modo de generación:** «Ciclo CFDI · PUE,
  PPD y complementos». **Pestaña activa:** «Contexto y pólizas».

Comprobación en código (sin navegador): con el perfil aplicado y
`renderJournalWorkspace()`, el HTML contiene «Empresa Prueba Paso 8»,
«RFC XAXX010101000», «Fuentes pendientes»,
«0 seleccionada(s) · 0 disponible(s)», «Aún no hay borradores» y
19 ocurrencias de «Sin configurar» (ver test § 5).

## 4. Textos que no pueden cambiar

Copiados literales del código. Si una fase los mueve de pestaña, el
texto se conserva íntegro; si falta o cambia una palabra, la fase
no pasa su puerta de salida.

1. **Aviso de privacidad** — `src/journal/workspace.js:605`
   (`renderJournalWorkspace()`, banner `journal-privacy-banner`):
   > «Trabajo guardado en tu cuenta. CFDI, movimientos, catálogo,
   > hallazgos y borradores no se envían a Nora al abrirla. La
   > aprobación significa “aprobada localmente; no contabilizada”.»
2. **Límite de la herramienta (guía de estado)** —
   `src/journal/workspace.js:589-594` (`renderJournalWorkspace()`,
   `boundary` de `renderToolGuidance`):
   > «Las propuestas son borradores locales; la aprobación no
   > contabiliza, no sustituye auditoría certificada ni asesoría
   > profesional.»
3. **Nota de IVA / REP** — `src/journal/lifecycle-panel.js:20`
   (`renderLifecycleConfiguration()`, `journal-inline-note`):
   > «MXN · IVA explícito 0%/16% · IVA PPD pendiente. REP
   > reclasifica solo impuestos DR originales. Una nota de crédito
   > requiere relación 01, cuentas configuradas y aplicación humana.
   > No acredita impuestos, no infiere devolución y no convierte
   > FormaPago en banco/efectivo.»
4. **Ayuda de cuentas sin inferencia** —
   `src/journal/lifecycle-panel.js:16`
   (`renderLifecycleConfiguration()`, dentro del `<details>` de
   cuentas):
   > «Selecciona cuentas explícitamente. Para notas de crédito
   > configura descuentos, ajustes de IVA y devolución/compensación.
   > Si necesitas una cuenta adicional, agrégala en Catálogo de
   > cuentas. No se asignan cuentas por inferencia.»
5. **Pie de alcance** — `src/journal/workspace.js:605`
   (`renderJournalWorkspace()`, `footer.journal-disclaimer`):
   > «Las plantillas y los reportes son locales y revisables. No
   > constituyen determinación fiscal ni auditoría certificada,
   > libro mayor, contabilidad electrónica ni asesoría profesional.»
6. **Privacidad del asistente** — `src/journal/workspace.js:31`
   (mensaje inicial) y `workspace.js:576` (`renderAssistantPanel()`):
   > «Puedo explicar la plantilla, el catálogo o el motivo de un
   > descuadre. Abrir esta ayuda no comparte tus fuentes; envía solo
   > la duda que escribas explícitamente.»
   > «Puedes preguntar sobre reglas, cuentas o descuadres. Esta ayuda
   > no recibe CFDI, movimientos, catálogo ni borradores
   > automáticamente.»
7. **Descargo del motor CFDI** —
   `src/journal/cfdi-policy.js:5` (`CFDI_JOURNAL_POLICY.disclaimer`,
   usado por la auditoría):
   > «Propuesta contable local; no determina acreditamiento fiscal
   > ni registra asientos.»
8. **Regla de oro de reglas** — `src/journal/workspace.js:435`
   (`renderRuleGeneratorSection()`):
   > «Una regla propone qué cuenta va al Debe y cuál al Haber para
   > CFDI del mismo patrón. Solo se genera al pulsar “Generar regla”;
   > nunca al cargar un análisis. Cada propuesta exige tu
   > confirmación y nada se contabiliza solo.»

## 5. Prueba de regresión

### 5a. Automatizada (red de seguridad)

`tests/block-polizas-inventario-fase0.test.js` — corre con la suite
(`node --test`). Afirma, contra el código actual y sin navegador:

1. `JOURNAL_ACCOUNT_ROLES` tiene exactamente 13 claves, en orden,
   con sus etiquetas; `PAYMENT_FORM_LABELS` tiene exactamente
   6 códigos (`01, 02, 03, 04, 28, 29`) con sus etiquetas.
2. `renderLifecycleConfiguration()` pinta los 19 campos, cada uno
   una sola vez, con su nombre visible y su identificador interno
   (`data-journal-lifecycle-account`).
3. El estado de referencia (§ 3) se lee igual: perfil Empresa
   Prueba Paso 8 / RFC XAXX010101000, «Fuentes pendientes»,
   0 fuentes, 19 desplegables en «Sin configurar», 0 borradores.
4. Los textos intocables 3 y 4 (§ 4) están presentes en el HTML
   renderizado.

Si una fase pierde, duplica o renombra un campo, o mueve un texto
intocable, este test falla antes que la revisión manual.

### 5b. Manual (5 minutos o menos, se repite en cada fase)

Con la cuenta de pruebas, perfil «Empresa Prueba Paso 8»
(RFC XAXX010101000), en `contaia.site/#polizas` (o en local):

1. (30 s) Abrir Pólizas: el encabezado dice «Pólizas contables
   sugeridas», el estado «Fuentes pendientes» y la barra de
   contexto «Empresa Prueba Paso 8 · RFC XAXX010101000 ·
   Periodo: sin elegir».
2. (30 s) Fuentes: «0 seleccionada(s) · 0 disponible(s)», mensaje
   «No hay fuentes seleccionables en esta sesión.» y los dos
   botones a Analizador CFDI y Conciliación.
3. (1 min) Configuración: el acordeón «Configurar cuentas
   contables de esta empresa y sesión» está abierto y muestra
   19 desplegables, todos en «Sin configurar». Contar: 13 de
   roles + 6 de «Cuenta de caja/banco por forma de pago», que en
   pantalla van en este orden: 28, 29, 01, 02, 03, 04 (el de
   «Tarjeta de débito» es el 28, no el 20).
4. (1 min) Borradores: «Aún no hay borradores» y «Aún no hay
   pólizas contabilizadas…». Reglas al final: «Aún no hay reglas
   confirmadas para este perfil fiscal.»
5. (1 min) Textos: buscar en la página «No se asignan cuentas por
   inferencia» y «REP reclasifica solo impuestos DR originales»;
   ambos deben estar. Buscar «Trabajo guardado en tu cuenta.» en
   el banner superior.
6. (1 min) Pestañas: las 7 pestañas responden (Contexto y pólizas,
   Notas de crédito, Cierre del mes, Auditoría global, Auditoría
   parcial, Catálogo, Reglas) y volver a «Contexto y pólizas»
   deja todo como estaba.

Pasa si los 6 pasos se ven exactamente como en § 3 y § 4. Falla si
falta un campo, cambia un texto intocable o una pestaña no abre.

## Checklist de la Fase 0

- [x] Inventario completo y firmado contra el código actual de `main`
      (bloques § 1, 19 campos § 2, estado § 3, textos § 4).
- [x] Los 19 campos identificados, sin duplicados (13 roles + 6 formas
      de pago; campo 18 corregido 20 → 28).
- [x] Prueba de regresión escrita en 5 minutos o menos (§ 5b) y
      automatizada (§ 5a, `tests/block-polizas-inventario-fase0.test.js`).
- [x] Suite completa sin fallos nuevos respecto a la base (ver PR).
      Base medida en esta fase sobre `main` `0711efb46`: 2784 tests,
      2774 pass, 10 fallos preexistentes. Son 4 menos que los 14 de la
      base del 2026-12-07 (medida sobre el `main` anterior): los 4 que
      ya no fallan son «el GIF pedido es 480×480…», «serves the brand
      logo GIF», «serves the Asistente intro video» y «static /src and
      /data routes remain inside their allowed roots» — los corrigieron
      los 15 rediseños fusionados el 2026-12-07, no esta fase. Los 10
      restantes son idénticos por nombre a la base anterior (5 flush,
      2 Nora, 1 activos 480×480, 1 Bloque 36, 1 guarda de secretos).
      Con el test nuevo de esta fase: 2790 tests, 2781 pass, 9 fallos
      (los 6 tests nuevos en verde; los 9 son un subconjunto de los 10
      de la base — «los activos existen con el formato acordado:
      480×480…» pasó en la corrida final y es intermitente, sin
      relación con esta fase).

**Puerta de salida:** el inventario coincide campo por campo con la
página actual (cruce con `verificar-polizas-19-campos.py`: 19/19 con
la expectativa del campo 18 corregida a 28).

**Rollback:** no hay código en esta fase; si el inventario no
coincide, se corrige el documento, no la página.
