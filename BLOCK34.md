# Bloque 34 — Generador de reglas de contabilización, solo a petición explícita

## Qué se entregó

Sección "Reglas de contabilización" dentro de **Pólizas sugeridas** (Paso 4).
No es una herramienta nueva: no se renumera el flujo, no se añade tarjeta
en la landing y el contador de herramientas no cambia.

## Regla central: solo mediante petición explícita

- Las propuestas **solo existen tras pulsar "Generar regla"** con facturas
  CFDI seleccionadas. Importar el módulo, cargar un análisis o montar el
  workspace **nunca** genera propuestas: `buildRuleProposal` es la única
  puerta de entrada y no hay efectos secundarios fuera de ella.
- Cada propuesta exige **confirmación** del usuario (Confirmar / Rechazar /
  Editar cuenta, con motivo opcional de 200 caracteres como en Conciliación).
- **Nada se contabiliza solo**: una regla confirmada solo sugiere cuentas en
  CFDI futuros del mismo patrón dentro de la sesión; cada póliza sigue
  exigiendo confirmación.

## Módulo puro: `src/journal/rule-generator.js`

- **Clave de patrón** `rule-pattern-v1`: tipo de comprobante (I/E), método
  PUE/PPD, huella opaca (FNV-1a) del RFC emisor, clave ProdServ +
  descripción normalizada del concepto, tasa de IVA (16/8/0/sin-iva),
  moneda. La clave y la etiqueta mostrada **nunca contienen el RFC ni el
  UUID** (DLP como en el resto de la app).
- **Cuentas sugeridas**: venta (emisor, tipo I) → Cargo 105-CLIENTES
  (total), Abono 401-VENTAS (base) + IVA trasladado; compra (receptor,
  tipo I) → Cargo 501-GASTOS (base) + IVA acreditable, Abono
  201-PROVEEDORES (total). Tipo E invierte los lados. Tipo P/N/T no genera
  regla (los complementos se contabilizan desde el ciclo CFDI).
- **Cuadre**: todo en centavos (BigInt). Se verifica que el total del CFDI
  sea subtotal − descuento + impuestos y que Debe = Haber; si no cuadra,
  **no se emite propuesta** (`invoice_amounts_inconsistent`,
  `unbalanced`). La verificación de cuadre opera sobre importes ya en
  centavos (un bug inicial reconvertía y multiplicaba por cien; corregido
  y cubierto con test).
- **Confianza (0–100)**: base 50; +30 si hay regla confirmada para el
  patrón exacto; +10 si el papel de la empresa se confirmó explícitamente;
  −20 si el concepto es nuevo. Rango 5–95.
- **Cobertura**: % del lote actual que coincide con el patrón.
- **Ambigüedad**: candidatas de reglas confirmadas con el mismo concepto
  (puntaje 40 + 20 mismo concepto + 10 mismo tipo). Si alguna queda a 10
  puntos o menos de la sugerida, la propuesta se marca ambigua y exige que
  el usuario elija la cuenta; la herramienta no elige sola.
- **Papel de la empresa**: se usa el `companySide` explícito o el RFC de
  la empresa (emisor → venta, receptor → compra). Sin ninguno, la
  propuesta se bloquea (`missing_company_side`): el motor no infiere el
  papel desde el tipo de CFDI.
- **Bloqueos honestos**: sin cuenta de IVA/IEPS en el catálogo
  (`missing_tax_account`, con el nombre de la cuenta que falta y la
  indicación de agregarla en la pestaña Catálogo), con retenciones
  (`retentions_not_supported`), sin importes utilizables, sin cuentas
  principales activas.
- **Motor local por reglas, sin modelo**: la "IA" es el motor de patrones
  local (como el tutor local). No se llama al gateway ni a OpenAI/Anthropic
  para decidir cuentas.

## Métricas de sesión (solo sesión)

En memoria + sessionStorage (`contaia.journal.rule-generator.v1`,
ligado a `companyLocalId`; al cambiar de empresa se limpia y no se
restaura). Contadores: propuestas generadas, confirmadas, rechazadas,
editadas, **precisión de la primera sugerencia** (% de veces que la cuenta
propuesta es la que el usuario confirma al final), **aceptación**
(confirmadas + editadas / decididas) y **reutilización** (veces que una
regla confirmada se aplica sin cambios). Las reglas confirmadas guardan
patrón, cuentas, contador de reutilización y motivo de confirmación.

## UI (workspace de Pólizas)

- Sección en la pestaña "Contexto y pólizas", con botón **"Generar regla"**
  (deshabilitado sin facturas seleccionadas; una propuesta por patrón
  distinto, máx. 10) y texto que dice que solo se genera cuando el usuario
  lo pide.
- Cada propuesta: patrón en lenguaje llano, líneas Debe/Haber con
  importes, confianza, cobertura, cuadre en centavos, desplegables de
  Cargo/Abono para editar, motivo opcional, Confirmar regla / Rechazar.
- Lista de reglas confirmadas con su contador de reutilización y
  estadísticas de la sesión. Aviso visible: no valida ante el SAT, no
  emite dictámenes, todo queda solo en esta sesión.
- Si hay una regla confirmada para un patrón seleccionado, la sección lo
  indica antes de generar.

## Catálogo y ficha

- `src/tools/catalog.js` (Pólizas): el detalle menciona el generador y la
  petición explícita; nuevo paso "Pide una regla solo cuando la necesites
  y confirma sus cuentas"; `notDoes` ahora dice que no genera reglas
  automáticamente. Etiqueta sigue en **"Revisión local"**. Flujo,
  contador y demás fichas intactos.

## Verificación

- Tests: **734/734 en verde** (717 + 17 nuevos en
  `tests/block34-rule-generator.test.js`). Se actualizó
  `tests/block5-flow.test.js:121` al nuevo texto de `notDoes`.
- `npm run build:vercel` OK.
- Verificación de flujo en Node (efímera, `/tmp/verify-block34.mjs`):
  montar la isla con una factura de venta IVA 16% → sin cuenta de IVA en
  el catálogo, 0 propuestas y bloqueo `missing_tax_account` visible en el
  HTML; con cuentas de IVA, 1 propuesta (confianza 30, cobertura 100%,
  Debe = Haber = 116000 centavos) con tarjeta y botón "Confirmar regla" en
  el HTML y métricas generadas = 1.

## Límites honestos

- Sin modelo: las sugerencias vienen de patrones y de reglas confirmadas
  por el usuario, no de un modelo.
- Sin SAT: no valida ante el SAT ni emite dictámenes.
- Solo sesión: reglas y métricas se pierden al cambiar de empresa o de
  pestaña (sessionStorage); guardar fuera de la sesión requeriría
  Supabase (fase 3, solo si el usuario lo pide).
- El catálogo de cuentas es el del usuario: sin cuenta de IVA/IEPS no hay
  propuesta con impuestos; las cuentas editadas por el usuario en el
  catálogo son las que usa el generador.
- Las retenciones no se representan en las líneas propuestas.
- Sin verificar en vivo: el workspace vive detrás de inicio de sesión; el
  flujo completo (Generar regla → confirmar → reutilización) no se ha
  probado en el navegador real.
