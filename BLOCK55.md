# Bloque 55 — Nómina v1: motor de cálculo (solo cálculo)

Fase 3 del plan de software sin costo, primer incremento. Autorizado por
Manuel el 2026-11-13. Solo cálculo local: sin timbrado, sin CFDI de nómina,
sin PAC, sin llamadas externas. El motor es determinista y exacto en
centavos (nunca flotantes para saldos, como el resto de ContaIA).

## Qué hace

- Calcula el neto mensual de un trabajador: percepciones (sueldo base +
  horas extras + prima vacacional), ISR con la tarifa mensual 2026 menos
  subsidio para el empleo (con piso en 0), cuota obrera IMSS por ramo
  sobre el SBC, otras deducciones y neto a pagar, con desglose completo.
- Flujo guiado en tres pasos (Datos → Percepciones → Resultado) con la
  vista `src/payroll/workspace.js`, montada como isla con el patrón DIOT
  (`src/payroll/island.js`).
- El borrador se guarda en la cuenta (`tool_states`, clave `payroll`,
  mismo patrón y tope de 900 KB del Bloque 53) y en sesión como caché
  inmediato; al volver, el borrador se restaura. Descartar borra la sesión
  y la fila del servidor.
- El ejemplo cargable está etiquetado como cifras ficticias.
- Contadores: **2 Listo · 7 revisión local** (ya no hay herramientas en
  preparación). Nómina pasa de `preparation` a `local-review`, con sección
  y hash propios (`payroll` / `nomina`).

## Tablas 2026 (verificadas el 2026-11-13)

Fuentes oficiales públicas; las cifras se copian tal como se publican,
no se recalculan a partir de otras.

- **Tarifa mensual de ISR, LISR Art. 96, Anexo 8 de la RMF 2026 (DOF
  28-12-2025, factor de inflación 1.1321).** 11 renglones (límite inferior
  – límite superior / cuota fija / %): 0.01–844.59 / 0.00 / 1.92%;
  844.60–7,168.51 / 16.22 / 6.40%; 7,168.52–12,598.02 / 420.95 / 10.88%;
  12,598.03–14,644.64 / 1,011.68 / 16.00%; 14,644.65–17,533.64 /
  1,339.14 / 17.92%; 17,533.65–35,362.83 / 1,856.84 / 21.36%;
  35,362.84–55,736.68 / 5,665.16 / 23.52%; 55,736.69–106,410.50 /
  10,457.09 / 30.00%; 106,410.51–141,880.66 / 25,659.23 / 32.00%;
  141,880.67–425,641.99 / 37,009.69 / 34.00%; 425,642.00 en adelante /
  133,488.54 / 35.00%. Ejemplo publicado verificado: $18,000.00 → ISR
  $1,956.45. Nota: las cuotas fijas se usan tal como se publican; si se
  recalculan desde los renglones anteriores, el renglón 6 difiere en 1
  centavo (1,856.85 calculado vs 1,856.84 publicado).
- **Subsidio para el empleo 2026: $535.65 mensuales fijos** (15.02% de la
  UMA mensual $3,566.22), tope de base gravable $11,492.66, decreto DOF
  31-12-2025. Enero 2026 fue $536.21 (15.59% transitorio): el motor aplica
  el valor de febrero–diciembre y el valor de enero queda registrado como
  pendiente en `tables.js`.
- **UMA diaria 2026: $117.31** (INEGI, vigente 2026-02-01–2027-01-31);
  UMA mensual $3,566.22. **Salario mínimo general 2026: $315.04/día**
  (CONASAMI).
- **Cuotas obreras IMSS (LSS) sobre el SBC:** EM prestaciones en dinero
  0.25% (Art. 107-II), EM gastos médicos de pensionados 0.375% (Art. 25),
  Invalidez y vida 0.625% (Art. 147), Cesantía y vejez 1.125% (Art.
  168-II-b), EM excedente de 3 UMA 0.40% (Art. 106-II). Base: 2.375% del
  SBC + 0.40% sobre el excedente de 3 UMA. Factor de integración del SBC
  1.0493 (mínimo, primer año), tope 25 UMA/día = $2,932.75 (Art. 28 LSS).
  Umbral mensual de 3 UMA (30 días): $10,557.90.
- **Exención por salario mínimo:** diario ≤ $315.04 → ISR 0 (Art. 96
  LISR) e IMSS 0 (Art. 36 LSS).

## Archivos

Nuevos:

- `src/payroll/tables.js` — tablas 2026 con fuente y fecha de
  verificación en comentarios.
- `src/payroll/engine.js` — `calculatePayroll`, `computeIsrDetermined`,
  `computeEmploymentSubsidy`, `computeImssWorkerQuota`,
  `calculateSbcDailyCents`; redondeo mitad hacia arriba (`roundHalfUpDiv`),
  tasas en por-100k, conversión mensual→diario /30.4.
- `src/payroll/session-persistence.js` — `pickPayrollState` /
  `savePayrollSession` / `loadPayrollSession` / `clearPayrollSession`,
  clave `contaia.payroll.draft.v1`, tope 2 MB.
- `src/payroll/workspace.js` — flujo guiado, `renderPayrollWorkspace` /
  `bindPayrollWorkspace` / `runPayrollCalculation` /
  `applySavedPayrollState`, ejemplo ficticio etiquetado.
- `src/payroll/island.js` — `mountIsland` (patrón DIOT), clave
  `"payroll"`.
- `src/payroll/payroll.css` — estilos mínimos con tokens Confianza fiscal.
- `tests/block55-payroll-engine.test.js` — 14 pruebas con fixtures
  calculados a mano (la aritmética está en los comentarios).
- `tests/block55-payroll-persistence.test.js` — 4 pruebas (sesión,
  recorte del estado, `tool_states` con cliente simulado, contadores).
- `tests/block55-payroll-texts.test.js` — 5 pruebas (sin textos de
  «en preparación», ficha real, vista guiada y ejemplo ficticio).

Editados:

- `src/app/tool-state-store.js` — `"payroll"` en `TOOL_STATE_KEYS`.
- `ASSET_VERSION` 54 → 55; `public/index.html` — CSS de nómina.
- `src/tools/catalog.js` — ficha de Nómina (descripción, detalle, base
  legal, necesidades, pasos, qué verifica, qué NO hace), disponibilidad
  `local-review`, sección `payroll`, hash `nomina`, acción
  «Abrir calculadora».
- `src/main.js` — isla de nómina (`payrollIslandRegistry`,
  `syncPayrollIsland`), rutas y hashes, textos públicos (flujo, tarjeta,
  FAQ «¿Qué módulos están disponibles hoy?»).
- `src/tools/panel.js` — cierre del flujo por herramienta.
- `src/landing/tool-icons.js` — `TOOL_ANIMATED_ICON_PREPARATION_IDS`
  vacía (ninguna herramienta en preparación); el SVG de Nómina conserva
  su anillo de pulso suave sin la variante.
- `src/legal/legal-pages.js` — Términos §2: Nómina ya es revisión local.
- Tests viejos que afirmaban el estado anterior (bloques 5, 6, 8, 29, 32,
  45, 50, `ledger`, `tools-panel`): contadores 6→7 revisión local y
  1→0 en preparación, ficha, hashes, variante del icono y textos
  actualizados al estado real.

## Límites honestos (v1)

- La tarifa mensual se aplica sin prorrateo en periodos menores a 30
  días: el Anexo 8 publica tarifas por periodo, así que el resultado de
  un periodo corto es una aproximación (la vista lo advierte).
- Todas las percepciones se tratan como gravables: no se aplican las
  exenciones de ley a prima vacacional ni a horas extras.
- Sin timbrado, sin CFDI de nómina, sin presentación ante el SAT ni el
  IMSS, sin incidencias (faltas, incapacidades, vacaciones).
- El SBC usa el factor mínimo de integración del primer año (1.0493);
  no hay antigüedad ni prestaciones superiores.
- El subsidio de enero 2026 ($536.21) no se aplica; el motor usa el
  valor de febrero–diciembre ($535.65).

## Pruebas

`npm test`: **967/967 en verde** (944 del Bloque 54 + 23 nuevas).
`npm run build:vercel`: verde; `dist/index.html` referencia
`main.js?v=55`.

## Queda para un incremento posterior

- Tarifas por periodo del Anexo 8 para prorratear periodos < 30 días.
- Exenciones de ley a prima vacacional y horas extras (LISR Art. 93).
- Incidencias: faltas, incapacidades, vacaciones, séptimo día.
- Recibos de nómina y timbrado vía PAC tercero (cuando se decida).
- Presentación y reportes (DIOT ya existe; nómina aún no tiene
  exportación).
