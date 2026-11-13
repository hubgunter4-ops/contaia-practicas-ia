# Bloque 50: DIOT en formato oficial del SAT + Papeles XLSX (Fase 2)

## Qué se hizo

### A. DIOT en formato oficial del SAT

- Nuevo módulo `src/diot/official.js` con el layout oficial verificado:
  54 campos separados por pipe (`|`), un renglón por tercero + tipo de
  operación, sin encabezados, sin pipe final, campos vacíos dejados vacíos
  entre pipes, UTF-8 sin BOM y terminación CRLF. Nombre de archivo
  `diot-YYYY-MM.txt` (el instructivo no fija nombre).
- El archivo se genera desde los registros ya clasificados de la
  herramienta, fusionando por tercero + operación oficial. Validación
  previa con errores claros y sin inventar valores por defecto: el
  manifiesto del campo 54 (01/02) es una elección explícita del usuario en
  la descarga; una importación sin tipo (aduana/intangibles), un extranjero
  sin país de 3 letras, un ZZZ sin lugar de jurisdicción, una fila en otra
  moneda o una fila exenta/tasa cero con IVA trasladado bloquean la
  descarga con su motivo.
- UI (`src/diot/workspace.js`): selector de manifiesto en el paso de
  descarga, botón «Descargar archivo oficial · .txt», vista previa con el
  nombre del archivo y su número de renglones (o el primer bloqueo), y dos
  campos nuevos por registro: tipo de importación (solo categoría
  importación) y lugar de jurisdicción fiscal (solo extranjero con país
  ZZZ). El manifiesto persiste en sesión (`session-persistence.js`, mismo
  patrón del Bloque 37: ámbito por usuario, se borra al cerrar sesión).
- Textos actualizados con el matiz honesto: la herramienta genera el
  archivo; la presentación y el acuse los hace el usuario en el portal del
  SAT; ContaIA no valida el archivo ante el SAT ni presenta la declaración
  por él. Ficha en `src/tools/catalog.js`, ficha pública en `src/main.js`,
  nota del paso de descarga, guía y pie de la herramienta.

### B. Papeles de trabajo, Fase 2 (XLSX)

- Exportador XLSX real (`src/workpapers/xlsx.js`) con **SheetJS 0.20.3**,
  la dependencia que ya usaba el Analizador CFDI (mismo patrón que
  `src/cfdi/exporter.js`: `utils.aoa_to_sheet` + `write(..., {type:
  "array"})`, cargado por importación dinámica desde
  `/vendor/reconciliation-xlsx.js`). El archivo es un .xlsx válido
  (ZIP OOXML) con 3 hojas — Resumen, Detalle y Procedencia — y las celdas
  de totales del Resumen llevan **fórmulas reales** (`=SUM(Detalle!...)`,
  `=B8+C8`, `=C8-C9`...) con su valor calculado en caché, así Excel y
  LibreOffice recalculan al abrir. No es un CSV renombrado ni valores
  pegados: los tests hacen round-trip con SheetJS y verifican `f` y `v` de
  cada total, y que la suma del Detalle cuadra con el Resumen. El Detalle
  conserva la posición de cada fila (`sheetRow`, con sus huecos entre
  bloques) porque las fórmulas del Resumen apuntan a esos rangos.
- Nuevos tipos de papel, con el mismo motor de fórmulas y verificación
  fórmula↔total que el papel de IVA:
  - `audit` (`src/workpapers/audit.js`): duplicados por UUID, sin
    clasificar, ajustes (tipo E), incompletos, IVA no acreditable y tasas
    no soportadas. Cada hallazgo es una fila del Detalle (casos = 1); el
    Resumen suma casos por categoría. Sin hallazgos muestra ceros, no una
    limpieza inventada.
  - `cash` (`src/workpapers/cash.js`): cobros y pagos de los complementos
    de pago (REP), lado por el RFC de la empresa, flujo neto = cobros −
    pagos (derivado) y saldo insoluto pendiente. Los pagos sin factura
    relacionada se señalan para revisión; las facturas sin complemento no
    aparecen (este papel solo cubre cobros y pagos registrados).
- `src/workpapers/sources.js`: `normalizeCfdiSnapshot` ahora devuelve
  `findings` (listas de duplicados, sin clasificar y ajustes con UUID,
  folio, fecha y moneda); nuevo `normalizePayments`; la huella
  (`fingerprintForSnapshot`) ahora incluye los pagos, así un papel de caja
  guardado se invalida si cambian los complementos.
- El motor de IVA (`engine.js`) expone ahora `valueLabels`, `valueKinds`
  (dinero/conteo), `detailColumns` y `metrics` en la hoja, que comparten
  la tabla de la UI y el XLSX. La tabla de detalle del papel de IVA
  muestra ahora las 10 columnas del motor (base e IVA por tasa, total, IVA
  no acreditable y lado al final), igual que el XLSX.
- Persistencia en sesión con el patrón del Bloque 37 (ya existía en
  `store.js`): el libro se guarda con su huella y época de sesión. Un
  papel guardado por la Fase 1 (sin `valueLabels`/`detailColumns`/
  `metrics`) se descarta al restaurar y se reconstruye en un clic
  (`isRestorableWorkpaperBook`).
- Etiqueta: Papeles pasa de `demo` a `local-review` en
  `src/tools/catalog.js`. Contadores: **2 Listo · 6 revisión local ·
  1 en preparación** (la categoría en cero se omite: nuevo helper
  `formatToolCounts()` en el catálogo, usado en `main.js` y en los tres
  sitios de `panel.js` que construían el contador a mano). Textos
  actualizados en toda la web: ficha del catálogo, ficha pública, nota de
  la portada, FAQ, guía, banner, pie y modo Práctica (la demo sigue como
  modo «Práctica»; guardar fuera de la sesión queda para la Fase 3).

## Archivos tocados

- Nuevos: `src/diot/official.js`, `src/workpapers/audit.js`,
  `src/workpapers/cash.js`, `src/workpapers/xlsx.js`,
  `tests/block50-diot-official.test.js`,
  `tests/block50-workpapers-xlsx.test.js`, `BLOCK50.md`.
- Modificados: `src/diot/workspace.js`, `src/diot/session-persistence.js`,
  `src/workpapers/engine.js`, `src/workpapers/sources.js`,
  `src/workpapers/workspace.js`, `src/tools/catalog.js`, `src/main.js`,
  `src/tools/panel.js`.
- Tests actualizados por el cambio de estado (no por regresiones):
  `tests/block45-copy.test.js`, `tests/block5-flow.test.js`,
  `tests/block6-feature-pages.test.js`, `tests/tools-panel.test.js`,
  `tests/block29-monitor.test.js`, `tests/diot.test.js`,
  `tests/ledger.test.js`, `tests/workpapers-demo.test.js`
  (contadores 5→6 revisión local, 1→0 demo; textos de Papeles Fase 2 y
  DIOT oficial; `xlsxBusy` en el estado inicial).

## Formato DIOT verificado (con fuentes)

- **SAT, «Instructivo para el armado del archivo de carga masiva DIOT»,
  V2 (enero 2025)**: 54 campos, pipe, sin encabezado, sin pipe final,
  UTF-8 sin BOM, CRLF. Anclas contrastadas contra el validador
  independiente de Contix (54 campos; campo 12 = valor de los actos al
  16%, 22 = IVA acreditable exclusivo del 16%, 48 = IVA retenido,
  54 = manifiesto) y la guía de elcontribuyente.mx (parcialmente
  inconsistente con el instructivo: otro desglose de IVA acreditable y un
  ejemplo de 33 campos; se descartó y se documentó la discrepancia en el
  código).
- Códigos: tercero 04 nacional / 05 extranjero / 15 global; operación
  02 bienes / 03 servicios profesionales / 06 uso o goce temporal /
  85 otros; importación nacional 08 / extranjera 07; global 87. RFC
  global: XAXX010101000. País: catálogo de 3 letras ISO (el instructivo
  dice «2 posiciones» en la columna de tipo, pero su propio catálogo usa
  AFG, DEU, USA…: manda el catálogo).
- Mapeo desde la preparación: gravado → campos 12/22; importación por
  aduana → 14/24; importación de intangibles y servicios → 16/26;
  exento → 50; tasa cero → 51; IVA retenido → 48; manifiesto → 54.

## Decisiones

- **Librería XLSX: SheetJS 0.20.3 (ya instalada).** El Analizador CFDI
  ya la usa en el navegador vía el bundle `/vendor/reconciliation-xlsx.js`
  (esbuild), así que no se añadió ninguna dependencia ni se implementó un
  generador ZIP/XML propio. Las fórmulas se escriben como celdas
  `{t: "n", f, v}` con su valor en caché, y los importes van en pesos con
  formato `#,##0.00` (las fórmulas del motor son agnósticas a la unidad).
- **Badge de Papeles: `local-review`.** Es la etiqueta que corresponde
  en la taxonomía del sitio a una herramienta real que solo vive en
  sesión, como Pólizas o DIOT. La demo ficticia sigue existiendo, pero
  como modo «Práctica» separado, no como el estado del módulo.
- **Contadores sin categoría en cero.** Con demo = 0, el contador
  «2 Listo · 6 revisión local · 0 demo · 1 en preparación» anunciaba una
  categoría vacía; `formatToolCounts()` omite las categorías en cero
  («2 Listo · 6 revisión local · 1 en preparación») y es la única fuente
  del contador en portada, fichas y panel.
- **IVA acreditable = IVA trasladado (suposición declarada).** El modelo
  de preparación no clasifica la proporción de acreditamiento, así que el
  IVA acreditable del archivo oficial se toma igual al trasladado de los
  CFDI (exclusivamente de actividades gravadas). Se advierte en la
  validación oficial y se documenta aquí y en el código; no es un dato
  del SAT.
- **La tabla de detalle del papel de IVA cambió de columnas.** Ahora
  muestra las 10 columnas del motor (base e IVA por tasa, total, IVA no
  acreditable, lado al final) en vez de base/IVA agregados, para que la UI
  y el XLSX muestren lo mismo que calculan las fórmulas.

## Pendiente

- **Huecos del formato DIOT (documentados, no inventados):** devoluciones,
  descuentos y bonificaciones (campos 9, 11, 13, 15, 17) y región
  fronteriza (8–11, 18–21, 28–35) quedan vacíos — la preparación no
  conserva notas de crédito aplicadas ni región; IVA no acreditable
  (28–47) queda vacío — el modelo no clasifica la proporción de
  acreditamiento; el catálogo completo de países no se validó contra el
  instructivo (solo formato de 3 letras); el instructivo no fija nombre
  de archivo (se usa `diot-YYYY-MM.txt`). Si alguno de estos datos
  aplica, debe capturarse en el portal del SAT.
- **Verificación en vivo con datos reales y presentación real en el
  portal del SAT (solo el usuario puede hacerla):** generar el .txt con
  CFDI reales, presentarlo en el portal y confirmar que el portal lo
  acepta; descargar el XLSX de cada tipo de papel con datos reales y
  abrirlo en Excel/LibreOffice para confirmar que las fórmulas
  recalculan.
- Guardar papeles fuera de la sesión (Fase 3) sigue pendiente, igual que
  Nómina y la persistencia fuera de sesión de Conciliación, Pólizas y
  DIOT.
