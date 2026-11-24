# Módulo Pagos 2.0 — `src/tablas-hibrido/pagos/`

Motor determinista y parametrizable del Creador de tablas híbrido para el
Complemento de Recepción de Pagos 2.0: convierte un ZIP de XML de pagos en
el modelo de datos (complementos, operaciones, documentos) que consumen
las vistas, las validaciones, el Resumen, el Excel y Nora. Sin entrenar
ningún modelo: mismo ZIP, mismo resultado, siempre, y cada cifra se
rastrea hasta su XML, su regla y su fórmula.

El módulo nace **desconectado**: nadie lo importa todavía salvo sus
propios tests. Las vistas, la API interna y Supabase se conectan en las
Fases 2 y 3.

## Estado

- **Fase 1, Paso 3 — `core/zip.js` CERRADO.** Su API está congelada y
  documentada abajo. La Fase 1 continúa con `parser.js` sin volver a
  abrirlo.
- Pendientes: `core/parser.js` (Pasos 4–7), `core/model.js` (Pasos 8–10),
  el fixture de aceptación (Paso 11) y el registro en `TPL_REQUIRES`
  (Paso 12). De la Sección 0 (motor parametrizado) ya está ejecutado el
  Paso 4 (`core/defaults.js`); falta `resolve-config.js` (Paso 5).

## Estructura

```text
src/tablas-hibrido/pagos/
  README.md        — este documento (API congelada de zip.js)
  core/
    zip.js         — leer el ZIP y extraer solo los XML (CERRADO)
```

`core/` es lógica pura: sin DOM, sin red, sin `sessionStorage` y sin
Supabase. Sus tests corren en Node, sin navegador ni servidor.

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

## Lo que `zip.js` NO hace

- No interpreta el contenido de los XML (eso es `parser.js`).
- No valida importes ni saldos (eso son las validaciones V1–V8, Fase 2).
- No toca el DOM, la red, `sessionStorage` ni Supabase.
- No decide qué sesión, RFC o usuario es el dueño de los datos (eso es
  la jerarquía de la Fase 3).
