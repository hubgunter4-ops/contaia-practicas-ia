# Bloque 60 — Catálogos oficiales del SAT en el analizador de CFDI y en Pólizas

Fase 4 del plan sin costo. Orden de Manuel (2026-11-17): **solo integrar
los catálogos del SAT**. El Bloque 59 (exportar) quedó cancelado por él;
este bloque no toca exportación, contabilización, balanza ni estados
financieros, y no toca autenticación, conexión bancaria, timbrado ni
descarga del SAT.

## Qué problema resolvía

El parser de CFDI extraía los códigos tal cual, sin validarlos contra
nada: `FormaPago` tenía un mapa fijo de 22 entradas en el código (sin
fuente registrada), `MetodoPago`, `Moneda`, `TipoDeComprobante`,
`ClaveProdServ`, `ClaveUnidad`, `Impuesto`, `TipoFactor`, `TasaOCuota`,
`TipoRelacion` y `ObjetoImp` eran cadenas opacas, y `UsoCFDI` y
`RegimenFiscal` (emisor y receptor) ni siquiera se extraían. Un código
inexistente se aceptaba en silencio. En Pólizas, el catálogo de cuentas
es local y ficticio (y la UI lo dice); los filtros de auditoría usaban
listas fijas diminutas (Tipo [I,E,P], Método [PUE,PPD], Moneda [MXN]).

## Catálogos integrados (14)

Solo los que las herramientas usan de verdad. No se embebió todo el
catálogo del SAT: fuera quedan c_Estado, c_Meses, c_Periodicidad
(complemento de Nómina, sin uso aquí), c_CodigoPostal/Colonia/Localidad/
Municipio y c_CodigoAgrupador (Anexo 24, balanza — fuera de alcance).

| Catálogo | Entradas | Fuente y versión |
|---|---|---|
| c_FormaPago | 22 | @cfdi/catalogos v4.0.17 (ver nota de procedencia) |
| c_MetodoPago | 2 | @cfdi/catalogos v4.0.17 |
| c_TipoDeComprobante | 5 | @cfdi/catalogos v4.0.17 |
| c_Impuesto | 3 | @cfdi/catalogos v4.0.17 |
| c_TipoFactor | 3 | @cfdi/catalogos v4.0.17 |
| c_Moneda | 183 | @cfdi/catalogos v4.0.17 |
| c_Pais | 250 | @cfdi/catalogos v4.0.17 |
| c_RegimenFiscal | 23 | @cfdi/catalogos v4.0.17 |
| c_UsoCFDI | 25 | @cfdi/catalogos v4.0.17 |
| c_TipoRelacion | 9 | @cfdi/catalogos v4.0.17 |
| c_ObjetoImp | 8 | @cfdi/catalogos v4.0.17 |
| c_Exportacion | 4 | @cfdi/catalogos v4.0.17 |
| c_TasaOCuota | 19 filas | catCFDI.xls oficial, v2 rev. 2, pub. 2020-12-29 |
| c_ClaveUnidad | 2.418 | catCFDI.xls oficial, v2 rev. 0 |
| c_ClaveProdServ | 52.513 | catCFDI.xls oficial, v4 rev. 0, pub. 2020-12-29 |

### Procedencia, con honestidad

- **El portal del SAT está bloqueado desde este entorno**: `sat.gob.mx`
  (rutas de trámites y de catálogos) devuelve 403 (Akamai/proxy). No se
  reintentó la descarga directa y no se presenta como descarga oficial
  lo que no lo es.
- **Catálogos pequeños (12)**: paquete npm `@cfdi/catalogos` v4.0.17
  (MIT, repo MisaelMa/node-cfdi, publicado 2026-04-29). Su README
  declara que sus archivos se auto-generan con
  `@cfdi/catalogos-codegen` a partir de los archivos oficiales
  `catCFDI.xsd` y `catCFDI.xlsx` del SAT; el README del codegen
  (consultado en raw.githubusercontent.com) confirma que descarga
  ambos archivos oficiales y los cruza, y lista los catálogos
  excluidos por tamaño (c_ClaveProdServ, c_ClaveUnidad, códigos
  postales, etc.). Los conteos se verificaron por importación
  (22/2/5/3/3/183/250/23/25/9/8/4).
- **Catálogos enormes (3)**: libro oficial `catCFDI.xls` del SAT
  (37.061.120 B, última grabación 2021-01-18), copia incluida en el
  repo público `jcruzrey/catCFDI` (`src/main/resources/origen/
  catCFDI.xls`, actualizado 2021-01-25). Copia local de trabajo en
  `~/workspace/catCFDI-fuente.xls` (37 MB, **no** se commitea).
  18 hojas; no trae los catálogos 4.0 (sin c_ObjetoImp, c_Exportacion,
  c_Periodicidad, c_Meses).
- **Verificación cruzada**: c_ClaveProdServ 52.513 filas; 8 códigos de
  prueba correctos (01010101, 10101500, 10101504, 50181905, 50202306,
  84111506, 90101501, 60121001). c_ClaveUnidad 2.418 filas, el conteo
  oficial vigente (facturopolis, oct. 2026); H87/E48/ACT/KGM/EA/MTR
  correctos. El CSV de Carta Porte (`GbrlLyl/Verificar-ClaveProdServCP`,
  48.757 entradas, vigencia 2024-07-17) es solo un subconjunto de
  bienes —sin códigos 84 ni 90— y **no** se usó como fuente; sí sirvió
  para medir obsolescencia: 0 códigos de bienes del CSV 2024 faltan
  en el XLS 2021 (sin altas de bienes 2021→2024). Deriva XLS 2021 vs
  paquete 2026 en catálogos pequeños: Moneda 178 vs 183 (el paquete
  añade CNH, ESD, NIC, UYP, VES); RegimenFiscal del XLS no trae el
  626 (RESICO) y conserva los retirados 609/628/629/630; el resto son
  solo ceros a la izquierda (el XLS guarda 1,2,3; el paquete 01,02,03).
  Conclusión: el paquete (2026) para los pequeños, el XLS solo para
  los 3 grandes.
- **c_TasaOCuota**: el XLS guarda el impuesto por nombre ("IVA",
  "IEPS", "ISR"); el extractor lo traduce al código de c_Impuesto
  (002/003/001; "IVA Crédito aplicado del 50%" → 002). IVA traslado
  fijo 0, 0.16, 0.08; IVA retención rango 0–0.16; IEPS tasa fijos
  0.265, 0.3, 0.53, 0.5, 1.6, 0.304, 0.25, 0.09, 0.08, 0.07, 0.06,
  0.03, 0; IEPS cuota rango 0–55.0852; ISR tasa retención rango
  0–0.35. IEPS 0.16 **no** es una tasa válida (buen caso de prueba).

## Decisión de tamaño

- **Catálogos pequeños + c_TasaOCuota**: completos y ansiosos en
  `src/sat-catalogs/catalogs.js` (52.377 B; 8.229 B gzip). El parser
  los lleva dentro del bundle del Worker (`dist/vendor/cfdi-parser.js`,
  378.470 B); las descripciones en la UI no añaden peticiones.
- **c_ClaveProdServ (52.513) y c_ClaveUnidad (2.418)**: módulos propios
  con una cadena compacta `código|descripción` por línea,
  `src/sat-catalogs/clave-prod-serv.js` (2.286.263 B; 533.256 B gzip)
  y `src/sat-catalogs/clave-unidad.js` (70.562 B; 20.294 B gzip).
  Se cargan con `import()` dinámico **solo** cuando hay un análisis
  con conceptos; el build les aplica `?v=59` como al resto de assets.
  Sin conceptos cargados, el paquete inicial no crece por ellos.
- `dist/` total: 24 MB (el incremento atribuible al bloque es ~2,4 MB
  en crudo, casi todo el módulo perezoso de productos/servicios).

## Archivos

- `scripts/extract-sat-catalogs.mjs` — regenera los 3 archivos de datos
  desde el paquete y el XLS. No corre en build ni en tests. Uso:
  `node scripts/extract-sat-catalogs.mjs --package <dist/index.mjs de
  @cfdi/catalogos> --xls <catCFDI.xls>`. Requiere `xlsx` (ya estaba en
  devDependencies) para leer el XLS; `XLSX.readFile` falla en este
  sandbox, se lee con `fs.readFileSync` + `XLSX.read(buf)`.
- `src/sat-catalogs/catalogs.js` — generado (12 catálogos + TasaOCuota
  + metadatos de fuente).
- `src/sat-catalogs/clave-prod-serv.js`, `clave-unidad.js` — generados
  (cadenas compactas).
- `src/sat-catalogs/lookups.js` — `describeCatalog`, `isKnownCatalogCode`,
  `isDeprecatedCatalogCode`, `formatCatalogCode`, `isValidTasaOCuota`.
- `src/sat-catalogs/big-catalogs.js` — `loadClaveProdServ`,
  `loadClaveUnidad` (con caché), `loadBigCatalogs`,
  `describeClaveProdServ`, `describeClaveUnidad`,
  `searchClaveProdServ` (por prefijo de código o palabras).
- `src/cfdi/catalog-validation.js` — `validateAnalysisCatalogs(analysis,
  resolvers)`: valida formaPago, metodoPago, tipo, moneda, usoCFDI,
  regímenes ×2, exportación, tipoRelacion, objetoImp, impuesto, factor
  y tasas/cuotas (c_TasaOCuota); ClaveProdServ/Unidad solo si se pasan
  los resolvers cargados. Agrupa por (ámbito, campo, valor) con
  `occurrences`. El IVA a tasa no se duplica: lo cubre ya la alerta
  `tax_rate_unsupported` del parser (tasas 0/8/16).
- `src/cfdi/parser.js` — el mapa fijo de 22 formas de pago se sustituye
  por c_FormaPago; extrae `usoCFDI`, `regimenFiscalEmisor`,
  `regimenFiscalReceptor` y `exportacion` en las facturas.
- `src/cfdi/analysis.js` — `buildCfdiAnalysis` añade la alerta
  `catalog_code_unknown` (severidad `review`, con los 5 primeros
  hallazgos en `details`).
- `src/cfdi/workspace.js` — la tabla de facturas muestra descripciones
  oficiales (Tipo, Moneda, Emisor/Receptor con régimen y uso, Total
  con FormaPago + MétodoPago, Exportación cuando ≠ "01"); la de pagos
  añade FormaPago y Moneda del complemento; la de conceptos muestra
  ClaveProdServ + ClaveUnidad con descripción (o "código no encontrado
  en c_ClaveProdServ/Unidad", o "Cargando catálogo del SAT…" mientras
  llega el módulo); los totales por moneda llevan su descripción; la
  alerta de catálogo muestra su detalle. `ensureCatalogData()` descarga
  los módulos enormes en segundo plano al analizar o al restaurar un
  análisis con conceptos, recalcula la alerta incluyendo conceptos y
  vuelve a pintar la vista.
- `src/journal/workspace.js` — los filtros de auditoría parcial usan
  los catálogos: Tipo `I · Ingreso / E · Egreso / P · Pago`, Método con
  descripción oficial, Moneda = monedas presentes en las fuentes
  cargadas (más MXN por defecto) con descripción. La lógica de filtrado
  (`audit-filters.js`) no cambia: compara el código exacto.
- `ASSET_VERSION` 58 → 59 (pin actualizado en
  `tests/block56-assistant-panel.test.js`).

## Cómo se verificó

- `npm test`: **1032/1032** (9 tests nuevos en
  `tests/block60-sat-catalogs.test.js`: conteos, descripciones,
  obsoletos, c_TasaOCuota con IVA 10% e IEPS 16% inválidos, carga y
  búsqueda de los catálogos enormes, extracción de los campos nuevos,
  análisis válido sin hallazgos, alerta con detalle y agrupación por
  ocurrencias, filtro de auditoría agnóstico al valor con USD).
- `npm run build:vercel`: exit 0, assets v59; el import dinámico sale
  versionado (`clave-prod-serv.js?v=59`); el catálogo pequeño queda
  dentro del bundle del Worker.
- E2E nuevo `tests/e2e/block60-sat-catalogs.spec.js`: **2/2 chromium y
  2/2 mobile-chromium**. (a) XML válido muestra "Transferencia
  electrónica de fondos", "Peso Mexicano", "Gastos en general",
  "Régimen Simplificado de Confianza", sin alerta; en Conceptos
  aparecen "Visón" y "Pieza" tras la carga perezosa. (b) XML con
  forma 77, producto 99999999, unidad ZZZ e IEPS 16% produce la
  alerta con el detalle de cada código y los conceptos marcan
  "código no encontrado"; la alerta se recalcula al llegar los
  catálogos enormes.
- Regresión E2E: `cfdi-worker.spec.js` y `journal-audit.spec.js`
  (chromium) en verde. Ningún servidor quedó corriendo.

## Límites y pendientes

- Los catálogos grandes vienen del XLS oficial de 2021: la deriva
  medida es baja (0 altas de bienes 2021→2024; los pequeños se toman
  del paquete 2026), pero el XLS no trae los catálogos 4.0 y la
  vigencia de c_ClaveProdServ/Unidad depende de esa copia. Al
  regenerar, conviene buscar primero el `catCFDI.xlsx` vigente del
  SAT (bloqueado desde aquí) o un paquete más reciente.
- La exportación XLSX del analizador (`src/cfdi/exporter.js`, hoja
  Conceptos) sigue mostrando solo los códigos, sin descripciones:
  quedó fuera del alcance mínimo; se puede añadir cuando el exportador
  reciba los resolvers cargados.
- c_CodigoAgrupador (Anexo 24, balanza) no se integró: la balanza era
  parte del Bloque 59 cancelado.
- Un código obsoleto (p. ej. régimen 630, TipoRelacion 09) se señala
  como obsoleto, no como desconocido; es una señal de revisión, no un
  dictamen fiscal. La alerta dice "Conviene revisar", como las demás.
