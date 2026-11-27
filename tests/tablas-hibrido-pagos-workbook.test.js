// Fase 4, Paso 6 — Esqueleto del libro de Excel de Pagos 2.0.
// Fase 4, Paso 7 — El insoluto de Detalle es una fórmula de resta
// viva de su misma fila (el resto de columnas y de hojas siguen
// como valores: Pasos 8–9).
// Fase 4, Paso 8 — La columna de forma de pago de Registro es
// estable y nombrada (COLUMNAS_REGISTRO.FORMA_PAGO) y la clave
// siempre llega como texto ("03", no 3); sin totales al pie.
//
// El libro tiene exactamente las cuatro hojas del contrato, en
// orden fijo, con los datos del fixture como valores (salvo el
// insoluto de Detalle, que es fórmula desde el Paso 7). Los números
// esperados se leen SIEMPRE de `pagos-demo.esperado.json`, nunca se
// escriben a mano. La salida se verifica con SheetJS de verdad: se
// escribe el libro y se vuelve a leer, como lo abriría Excel.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import XLSX from "xlsx";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import { resta } from "../src/tablas-hibrido/pagos/core/formulas.js";
import { HOJAS_EXPORTACION } from "../src/tablas-hibrido/pagos/adapters/export-contract.js";
import {
  buildPagosWorkbookSpec,
  COLUMNAS_DETALLE,
  COLUMNAS_REGISTRO,
  HOJA_CATALOGO,
  HOJA_DETALLE,
  HOJA_REGISTRO,
  HOJA_RESUMEN,
  NOMBRES_HOJAS,
  NOMBRE_ARCHIVO_PAGOS,
  NOTA_CATALOGO_EN_CONSTRUCCION,
} from "../src/tablas-hibrido/pagos/adapters/workbook.js";
import {
  buildTablasHibridoWorkbook,
  buildTablasHibridoWorkbookDownload,
} from "../src/tablas-hibrido/excel.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture.
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

function configEfectiva() {
  return { ...PAGOS_DEFAULTS };
}

function hojaPorNombre(spec, nombre) {
  return spec.sheets.find((hoja) => hoja.name === nombre);
}

// Ninguna celda de estas hojas es una fórmula: los valores van
// como valores. Detalle queda fuera desde el Paso 7 (su insoluto
// es una fórmula de resta); las fórmulas del Resumen llegan en el
// Paso 9.
function afirmarSinFormulas(hojas) {
  for (const hoja of hojas) {
    for (const fila of hoja.rows) {
      for (const celda of fila) {
        assert.ok(
          !(celda && typeof celda === "object" && "f" in celda),
          `la hoja ${hoja.name} no lleva fórmulas todavía`,
        );
      }
    }
  }
}

// El .xlsx es un zip: para afirmar que una fórmula llega al archivo
// (y no solo a la especificación en memoria) se descomprimen sus
// entradas y se busca la fórmula en el XML. SheetJS al leer
// descarta las celdas de fórmula sin valor en caché, así que el
// viaje de vuelta no puede afirmarlas: el XML sí.
function xmlDelLibro(bytes) {
  const buf = Buffer.from(bytes);
  const textos = [];
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const metodo = buf.readUInt16LE(offset + 8);
    const tamComprimido = buf.readUInt32LE(offset + 18);
    const tamNombre = buf.readUInt16LE(offset + 26);
    const tamExtra = buf.readUInt16LE(offset + 28);
    const inicio = offset + 30 + tamNombre + tamExtra;
    const datos = buf.subarray(inicio, inicio + tamComprimido);
    textos.push(metodo === 8 ? inflateRawSync(datos).toString("utf8") : datos.toString("utf8"));
    offset = inicio + tamComprimido;
  }
  return textos.join("\n");
}

test("workbook: las cuatro hojas van en el orden del contrato, con sus nombres", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  assert.deepEqual(
    spec.sheets.map((hoja) => hoja.name),
    HOJAS_EXPORTACION.map((hoja) => hoja.nombre),
  );
  assert.deepEqual(NOMBRES_HOJAS, [
    "Resumen_Ejecutivo",
    "Detalle_DoctosRelacionados",
    "Registro_Pagos_CFD",
    "Catalogo_Escenarios",
  ]);
  assert.equal(spec.fileName, NOMBRE_ARCHIVO_PAGOS);
  assert.equal(spec.fileName, "pagos.xlsx");
});

test("workbook: Catalogo_Escenarios nace solo con su título y la nota de en construcción", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const catalogo = hojaPorNombre(spec, HOJA_CATALOGO);
  assert.deepEqual(catalogo.rows, [
    ["Catálogo de Escenarios"],
    [NOTA_CATALOGO_EN_CONSTRUCCION],
  ]);
  assert.equal(
    NOTA_CATALOGO_EN_CONSTRUCCION,
    "En construcción: la Fase 5 rellena esta hoja con la matriz de 15 escenarios.",
  );
});

test("workbook: Detalle lleva una fila por documento, con el insoluto como fórmula de resta", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const detalle = hojaPorNombre(spec, HOJA_DETALLE);
  assert.deepEqual(detalle.rows[1], [
    "Factura",
    "Complemento",
    "Parcialidad",
    "Saldo anterior",
    "Importe pagado",
    "Saldo insoluto",
    "Estado",
  ]);
  const filas = detalle.rows.slice(2);
  assert.equal(filas.length, ESPERADO.documentos);
  for (const fila of filas) {
    assert.equal(fila.length, 7);
  }
  // La primera fila es el primer documento del modelo (complemento
  // 0, parcialidad 1): factura con su Serie-Folio, UUID del
  // complemento y saldos del XML. El insoluto es la fórmula de
  // resta de su misma fila (D3-E3), no el valor del XML.
  assert.deepEqual(filas[0], [
    "20000000-0000-4000-8000-000000000001 (A-1001)",
    "10000000-0000-4000-8000-000000000001",
    1,
    683.45,
    683.45,
    { f: "D3-E3" },
    "liquidado",
  ]);
  // Cada fila lleva su insoluto como fórmula viva, con las celdas
  // de su misma fila y las columnas de COLUMNAS_DETALLE (saldo
  // anterior D, importe pagado E): la cadena es la del catálogo
  // (`resta`), sin el "=" que SheetJS no escribe en `f`.
  for (const [indice, fila] of filas.entries()) {
    const filaExcel = indice + 3;
    const celdaInsoluto = fila[COLUMNAS_DETALLE.SALDO_INSOLUTO];
    assert.deepEqual(celdaInsoluto, {
      f: resta(`D${filaExcel}`, `E${filaExcel}`).slice(1),
    });
    assert.equal(celdaInsoluto.f, `D${filaExcel}-E${filaExcel}`);
  }
  // Las demás columnas de Detalle siguen como valores fieles al
  // modelo: los importes pagados suman lo que el modelo trae, sin
  // inventar ni perder nada.
  const sumaPagado = filas
    .map((fila) => fila[COLUMNAS_DETALLE.IMPORTE_PAGADO])
    .reduce((a, b) => a + b, 0);
  const sumaModelo = modelo.documentos.reduce((a, d) => a + (d.impPagado ?? 0), 0);
  assert.equal(Math.round(sumaPagado * 100), Math.round(sumaModelo * 100));
  // Las demás hojas siguen sin fórmulas en este paso (el Resumen
  // las lleva en el Paso 9).
  afirmarSinFormulas(
    spec.sheets.filter((hoja) => hoja.name !== HOJA_DETALLE),
  );
});

test("workbook: con un operando ausente el insoluto es '—' y no una fórmula sobre texto", async () => {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  // Un documento sin saldo anterior y otro sin importe pagado: el
  // XML no trae el dato y no hay insoluto que calcular.
  clon.documentos[0].impSaldoAnt = null;
  clon.documentos[1].impPagado = null;
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  const filas = hojaPorNombre(spec, HOJA_DETALLE).rows.slice(2);
  assert.equal(filas.length, ESPERADO.documentos);
  // Las filas con un operando ausente llevan "—" (el marcador de
  // valor ausente del libro), no una fórmula que Excel mostraría
  // como #VALUE!.
  assert.equal(filas[0][COLUMNAS_DETALLE.SALDO_INSOLUTO], "—");
  assert.equal(filas[0][COLUMNAS_DETALLE.SALDO_ANTERIOR], "—");
  assert.equal(filas[1][COLUMNAS_DETALLE.SALDO_INSOLUTO], "—");
  assert.equal(filas[1][COLUMNAS_DETALLE.IMPORTE_PAGADO], "—");
  // El resto de filas sigue con su fórmula de resta.
  for (const [indice, fila] of filas.entries()) {
    if (indice === 0 || indice === 1) continue;
    const filaExcel = indice + 3;
    assert.deepEqual(fila[COLUMNAS_DETALLE.SALDO_INSOLUTO], {
      f: `D${filaExcel}-E${filaExcel}`,
    });
  }
});

test("workbook: Registro lleva una fila por operación, por fecha descendente, con la clave como texto", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const registro = hojaPorNombre(spec, HOJA_REGISTRO);
  assert.deepEqual(registro.rows[1], [
    "Fecha de pago",
    "Forma de pago",
    "Moneda",
    "Monto",
    "Número de operación",
    "Banco",
    "Cuenta ordenante",
    "Cuenta beneficiaria",
  ]);
  const filas = registro.rows.slice(2);
  assert.equal(filas.length, ESPERADO.operaciones);
  for (const fila of filas) {
    assert.equal(fila.length, 8);
  }
  // Las fechas van en orden descendente, como la vista.
  const fechas = filas.map((fila) => fila[COLUMNAS_REGISTRO.FECHA_PAGO]);
  const ordenadas = [...fechas].sort().reverse();
  assert.deepEqual(fechas, ordenadas);
  // La clave de forma de pago es texto ("03", no 3): conserva el
  // cero inicial para los COUNTIF/SUMIF de los Pasos 8 y 9.
  const formas = filas.map((fila) => fila[COLUMNAS_REGISTRO.FORMA_PAGO]);
  assert.ok(formas.every((forma) => typeof forma === "string"));
  assert.deepEqual([...new Set(formas)].sort(), ["01", "02", "03"]);
  // Los montos suman el total pagado del esperado.
  const sumaMonto = filas
    .map((fila) => fila[COLUMNAS_REGISTRO.MONTO])
    .reduce((a, b) => a + b, 0);
  assert.equal(Math.round(sumaMonto * 100), Math.round(ESPERADO.totalPagado * 100));
  // Las cuentas van COMPLETAS en el Excel, no enmascaradas como en
  // la vista: la operación con cuenta ordenante del fixture lleva
  // sus diez dígitos.
  const filaConCuenta = filas.find(
    (fila) => fila[COLUMNAS_REGISTRO.CTA_ORDENANTE] === "1234567890",
  );
  assert.ok(filaConCuenta, "una operación del fixture trae su cuenta ordenante");
  assert.equal(filaConCuenta[COLUMNAS_REGISTRO.CTA_BENEFICIARIO], "0987654321");
  assert.equal(filaConCuenta[COLUMNAS_REGISTRO.BANCO], "BANCO EJEMPLO");
});

test("workbook: Registro fija la clave por la constante, como texto, y no lleva totales al pie", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const registro = hojaPorNombre(spec, HOJA_REGISTRO);
  // La columna de forma de pago es estable y nombrada: una sola
  // constante (plan, Paso 8). Las fórmulas del Paso 9 la
  // referencian por esta constante, no por su letra.
  assert.equal(COLUMNAS_REGISTRO.FORMA_PAGO, 1);
  const filas = registro.rows.slice(2);
  // Una fila por operación, sin totales al pie: los totales viven
  // en el Resumen y referencian esta hoja.
  assert.equal(filas.length, ESPERADO.operaciones);
  assert.equal(registro.rows.length, 2 + ESPERADO.operaciones);
  const ultima = filas[filas.length - 1];
  assert.equal(typeof ultima[COLUMNAS_REGISTRO.MONTO], "number");
  assert.equal(typeof ultima[COLUMNAS_REGISTRO.FORMA_PAGO], "string");
  assert.ok(!registro.rows.some((fila) => String(fila[0]).startsWith("Total")));
  // La clave es texto en todas las filas, por la constante.
  const formas = filas.map((fila) => fila[COLUMNAS_REGISTRO.FORMA_PAGO]);
  assert.ok(formas.every((forma) => typeof forma === "string"));
  assert.deepEqual([...new Set(formas)].sort(), ["01", "02", "03"]);
  // Y sigue siendo texto en el archivo: al leerlo de vuelta cada
  // celda de la columna es de tipo texto, con su cero inicial. La
  // letra se deriva de la constante, no se escribe a mano.
  const letraForma = String.fromCharCode(65 + COLUMNAS_REGISTRO.FORMA_PAGO);
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "array" });
  const hoja = libro.Sheets[HOJA_REGISTRO];
  for (let fila = 3; fila < 3 + ESPERADO.operaciones; fila += 1) {
    assert.equal(hoja[`${letraForma}${fila}`].t, "s");
  }
});

test("workbook: una clave numérica llega a Registro como texto '03' y sin clave la celda es '—'", async () => {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  // Una clave como número (como la dejaría un CSV que infiere
  // tipos), una ausente y una de un dígito como texto: el libro no
  // depende de que el modelo traiga la clave como texto de dos
  // dígitos. Las filas se buscan por su fecha de pago, no por su
  // posición: el orden es descendente.
  clon.operaciones[0].formaPago = 3;
  clon.operaciones[1].formaPago = null;
  clon.operaciones[2].formaPago = " 02 ";
  clon.operaciones[3].formaPago = "3";
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  const filas = hojaPorNombre(spec, HOJA_REGISTRO).rows.slice(2);
  assert.equal(filas.length, ESPERADO.operaciones);
  const filaDe = (fecha) =>
    filas.find((fila) => fila[COLUMNAS_REGISTRO.FECHA_PAGO] === fecha);
  // El número 3 se reexpande a su forma canónica "03": el tipo
  // número no puede llevar el cero inicial.
  assert.equal(filaDe("2026-01-05T09:00:00")[COLUMNAS_REGISTRO.FORMA_PAGO], "03");
  // Sin clave, la celda es "—", el marcador de valor ausente.
  assert.equal(filaDe("2026-01-06T09:00:00")[COLUMNAS_REGISTRO.FORMA_PAGO], "—");
  // Con espacios se recorta, como el parser.
  assert.equal(filaDe("2026-01-07T09:00:00")[COLUMNAS_REGISTRO.FORMA_PAGO], "02");
  // Una clave de texto de un dígito se respeta tal cual: el libro
  // es fiel al modelo (el agregado la agrupa con esa misma clave).
  assert.equal(filaDe("2026-01-08T09:00:00")[COLUMNAS_REGISTRO.FORMA_PAGO], "3");
  // Y en el archivo todas son texto, con su tipo almacenado.
  const letraForma = String.fromCharCode(65 + COLUMNAS_REGISTRO.FORMA_PAGO);
  const letraFecha = String.fromCharCode(65 + COLUMNAS_REGISTRO.FECHA_PAGO);
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "array" });
  const hoja = libro.Sheets[HOJA_REGISTRO];
  const filaEnArchivo = (fecha) => {
    for (let fila = 3; fila < 3 + ESPERADO.operaciones; fila += 1) {
      if (hoja[`${letraFecha}${fila}`].v === fecha) return fila;
    }
    return -1;
  };
  for (const [fecha, esperado] of [
    ["2026-01-05T09:00:00", "03"],
    ["2026-01-06T09:00:00", "—"],
    ["2026-01-07T09:00:00", "02"],
    ["2026-01-08T09:00:00", "3"],
  ]) {
    const fila = filaEnArchivo(fecha);
    assert.ok(fila > 0, `la operación del ${fecha} está en el archivo`);
    const celda = hoja[`${letraForma}${fila}`];
    assert.equal(celda.t, "s");
    assert.equal(celda.v, esperado);
  }
});

test("workbook: una operación sin fecha va al final de Registro con '—' y las fechas siguen siendo texto", async () => {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  clon.operaciones[0].fechaPago = null;
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  const filas = hojaPorNombre(spec, HOJA_REGISTRO).rows.slice(2);
  assert.equal(filas.length, ESPERADO.operaciones);
  const ultima = filas[filas.length - 1];
  assert.equal(ultima[COLUMNAS_REGISTRO.FECHA_PAGO], "—");
  // Las demás fechas son el texto ISO del modelo, en orden
  // descendente, como la vista. El plan no ordena fechas de Excel
  // en este paso y ninguna fórmula del Paso 9 depende de ellas.
  const fechas = filas.slice(0, -1).map((fila) => fila[COLUMNAS_REGISTRO.FECHA_PAGO]);
  assert.ok(fechas.every((fecha) => typeof fecha === "string"));
  const ordenadas = [...fechas].sort().reverse();
  assert.deepEqual(fechas, ordenadas);
});

test("workbook: Resumen lleva los siete KPI y la distribución del esperado, como valores", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  assert.deepEqual(resumen.rows[1], ["Concepto", "Valor"]);
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.equal(kpi["Complementos"], ESPERADO.complementos);
  assert.equal(kpi["CFDI relacionados"], ESPERADO.cfdiRelacionados);
  assert.equal(kpi["Operaciones"], ESPERADO.operaciones);
  assert.equal(kpi["Documentos"], ESPERADO.documentos);
  assert.equal(kpi["Total pagado"], ESPERADO.totalPagado);
  assert.equal(kpi["Liquidados"], ESPERADO.estados.liquidado);
  assert.equal(kpi["Con saldo"], ESPERADO.estados.conSaldo);
  // La distribución: una fila por clave, con su conteo, su importe
  // y su porcentaje del esperado.
  const indiceDistribucion = resumen.rows.findIndex(
    (fila) => fila[0] === "Forma de pago",
  );
  assert.ok(indiceDistribucion > 0);
  const distribucion = resumen.rows.slice(indiceDistribucion + 1);
  assert.equal(distribucion.length, 3);
  for (const [clave, fila] of [["01", distribucion[0]], ["02", distribucion[1]], ["03", distribucion[2]]]) {
    const esperado = ESPERADO.porFormaPago[clave];
    assert.equal(fila[0], clave);
    assert.equal(typeof fila[0], "string");
    assert.equal(fila[1], esperado.operaciones);
    assert.equal(fila[2], esperado.importe);
    assert.equal(fila[3], esperado.porcentaje);
  }
});

test("workbook: el libro se escribe y se vuelve a leer con las cuatro hojas en orden", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const { bytes, fileName } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  assert.equal(fileName, "pagos.xlsx");
  assert.ok(bytes.byteLength > 1000);
  // En el libro en memoria, el insoluto es la fórmula de su misma
  // fila (D3-E3 en la primera, D12-E12 en la última).
  const enMemoria = buildTablasHibridoWorkbook(XLSX, spec);
  assert.equal(enMemoria.Sheets[HOJA_DETALLE]["F3"].f, "D3-E3");
  assert.equal(
    enMemoria.Sheets[HOJA_DETALLE][`F${2 + ESPERADO.documentos}`].f,
    `D${2 + ESPERADO.documentos}-E${2 + ESPERADO.documentos}`,
  );
  // Y la fórmula llega al archivo: el XML del .xlsx la lleva
  // (`<f>D3-E3</f>`). Al leerlo de vuelta con SheetJS la celda de
  // fórmula sin valor en caché no aparece (la librería la descarta
  // al leer), así que el viaje de vuelta no puede afirmar su `v`:
  // el XML sí, y LibreOffice la calcula al abrir (ver PARCHE).
  const xml = xmlDelLibro(bytes);
  assert.ok(xml.includes("<f>D3-E3</f>"), "el archivo lleva la fórmula de la primera fila");
  assert.ok(
    xml.includes(`<f>D${2 + ESPERADO.documentos}-E${2 + ESPERADO.documentos}</f>`),
    "el archivo lleva la fórmula de la última fila",
  );
  const libro = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(libro.SheetNames, NOMBRES_HOJAS);
  const resumen = libro.Sheets[HOJA_RESUMEN];
  assert.equal(resumen["B3"].v, ESPERADO.complementos);
  assert.equal(resumen["B7"].v, ESPERADO.totalPagado);
  const detalle = libro.Sheets[HOJA_DETALLE];
  assert.equal(detalle["A3"].v, "20000000-0000-4000-8000-000000000001 (A-1001)");
  const registro = libro.Sheets[HOJA_REGISTRO];
  // La clave "03" sobrevive al viaje como texto, con su cero.
  const formas = [];
  for (let fila = 3; fila < 3 + ESPERADO.operaciones; fila += 1) {
    const celda = registro[`B${fila}`];
    assert.equal(celda.t, "s");
    formas.push(celda.v);
  }
  assert.deepEqual([...new Set(formas)].sort(), ["01", "02", "03"]);
  const catalogo = libro.Sheets[HOJA_CATALOGO];
  assert.equal(catalogo["A2"].v, NOTA_CATALOGO_EN_CONSTRUCCION);
});

test("workbook: con el modelo vacío las cuatro hojas existen, con encabezados y sin filas", async () => {
  const modelo = { complementos: [], operaciones: [], documentos: [], errores: [], noAplica: [] };
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  assert.equal(spec.sheets.length, 4);
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.deepEqual(kpi, {
    Complementos: 0,
    "CFDI relacionados": 0,
    Operaciones: 0,
    Documentos: 0,
    "Total pagado": 0,
    Liquidados: 0,
    "Con saldo": 0,
  });
  assert.deepEqual(hojaPorNombre(spec, HOJA_DETALLE).rows.length, 2);
  assert.deepEqual(hojaPorNombre(spec, HOJA_REGISTRO).rows.length, 2);
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(libro.SheetNames, NOMBRES_HOJAS);
});

test("workbook: un duplicado lista sus filas pero no mueve los KPI del Resumen", async () => {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  const complemento = { ...clon.complementos[0], id: 15, operaciones: [11] };
  const operacion = { ...clon.operaciones[0], id: 11, complementoId: 15, documentos: [10] };
  const documento = { ...clon.documentos[0], id: 10, operacionId: 11 };
  clon.complementos.push(complemento);
  clon.operaciones.push(operacion);
  clon.documentos.push(documento);
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  // Detalle y Registro listan todas las filas del modelo, incluida
  // la copia duplicada: el libro es fiel a la sesión.
  assert.equal(hojaPorNombre(spec, HOJA_DETALLE).rows.length - 2, ESPERADO.documentos + 1);
  assert.equal(hojaPorNombre(spec, HOJA_REGISTRO).rows.length - 2, ESPERADO.operaciones + 1);
  // El Resumen excluye la copia (V7), como la vista: los KPI no se
  // mueven y el aviso de duplicados aparece.
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.equal(kpi["Complementos"], ESPERADO.complementos);
  assert.equal(kpi["Total pagado"], ESPERADO.totalPagado);
  const aviso = resumen.rows.find((fila) => fila[0] === "Duplicados excluidos");
  assert.deepEqual(aviso, ["Duplicados excluidos", 1]);
});

test("workbook: con varias monedas el total no se suma y cada moneda lleva su fila", async () => {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  clon.operaciones[0].moneda = "USD";
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.equal(kpi["Total pagado"], "—");
  const porMoneda = resumen.rows.filter((fila) => String(fila[0]).startsWith("Total pagado ("));
  assert.equal(porMoneda.length, 2);
  assert.ok(porMoneda.some((fila) => fila[0] === "Total pagado (MXN)"));
  assert.ok(porMoneda.some((fila) => fila[0] === "Total pagado (USD)"));
  // La distribución separa la fila en USD de las de MXN.
  const indiceDistribucion = resumen.rows.findIndex((fila) => fila[0] === "Forma de pago");
  const distribucion = resumen.rows.slice(indiceDistribucion + 1);
  assert.ok(distribucion.some((fila) => fila[0] === "01" && fila[2] === 683.45));
});

test("workbook: no muta el modelo ni la configuración", async () => {
  const modelo = await modeloDelFixture();
  const config = configEfectiva();
  const antesModelo = JSON.stringify(modelo);
  const antesConfig = JSON.stringify(config);
  buildPagosWorkbookSpec(modelo, config);
  assert.equal(JSON.stringify(modelo), antesModelo);
  assert.equal(JSON.stringify(config), antesConfig);
});

test("workbook: rechaza el modelo mal formado, la configuración incompleta y el nombre vacío", async () => {
  const modelo = await modeloDelFixture();
  assert.throws(() => buildPagosWorkbookSpec(null, configEfectiva()), TypeError);
  assert.throws(() => buildPagosWorkbookSpec({ complementos: [] }, configEfectiva()), TypeError);
  assert.throws(() => buildPagosWorkbookSpec(modelo, {}), TypeError);
  assert.throws(() => buildPagosWorkbookSpec(modelo, { tolerancia: 0.01 }), TypeError);
  assert.throws(
    () => buildPagosWorkbookSpec(modelo, configEfectiva(), { fileName: "" }),
    TypeError,
  );
  assert.equal(
    buildPagosWorkbookSpec(modelo, configEfectiva(), { fileName: "Pagos-AAA010101AAA-Cobranza enero.xlsx" }).fileName,
    "Pagos-AAA010101AAA-Cobranza enero.xlsx",
  );
});

test("excel: moneyCols formatea solo las columnas de importe y la descarga exige hojas válidas", () => {
  const spec = {
    sheets: [
      {
        name: "Prueba",
        rows: [["Título"], ["Texto", "Importe"], ["a", 12.5]],
        cols: [{ wch: 10 }, { wch: 15 }],
        headerRow: 2,
        titleRow: 1,
        moneyFormat: "#,##0.00",
        moneyCols: [1],
      },
    ],
    fileName: "prueba.xlsx",
  };
  // En el libro en memoria, el formato vive en `z`: solo la
  // columna de importe lo lleva (la de texto, no).
  const enMemoria = buildTablasHibridoWorkbook(XLSX, spec);
  assert.equal(enMemoria.Sheets.Prueba["B3"].z, "#,##0.00");
  assert.equal(enMemoria.Sheets.Prueba["A3"].z, undefined);
  // Tras escribir y volver a leer, SheetJS no devuelve `z`: lo que
  // sobrevive es el texto formateado `w` ("12.50" con formato,
  // "12.5" sin él).
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "array" });
  const hoja = libro.Sheets.Prueba;
  assert.equal(hoja["B3"].w, "12.50");
  // Sin moneyCols, el comportamiento anterior sigue: la celda
  // numérica lleva el formato de moneda.
  const specSinLista = {
    sheets: [
      {
        name: "Prueba",
        rows: [["Título"], ["Texto", "Importe"], ["a", 12.5]],
        cols: [{ wch: 10 }, { wch: 15 }],
        headerRow: 2,
        titleRow: 1,
        moneyFormat: "#,##0.00",
      },
    ],
    fileName: "prueba.xlsx",
  };
  const enMemoriaSinLista = buildTablasHibridoWorkbook(XLSX, specSinLista);
  assert.equal(enMemoriaSinLista.Sheets.Prueba["B3"].z, "#,##0.00");
  const libroSinLista = XLSX.read(
    buildTablasHibridoWorkbookDownload(XLSX, specSinLista).bytes,
    { type: "array" },
  );
  assert.equal(libroSinLista.Sheets.Prueba["B3"].w, "12.50");
  // Con moneyCols vacío, ninguna columna lleva el formato.
  const specVacia = {
    sheets: [
      {
        name: "Prueba",
        rows: [["Título"], ["Texto", "Importe"], ["a", 12.5]],
        cols: [{ wch: 10 }, { wch: 15 }],
        headerRow: 2,
        titleRow: 1,
        moneyFormat: "#,##0.00",
        moneyCols: [],
      },
    ],
    fileName: "prueba.xlsx",
  };
  const libroVacia = XLSX.read(
    buildTablasHibridoWorkbookDownload(XLSX, specVacia).bytes,
    { type: "array" },
  );
  assert.equal(libroVacia.Sheets.Prueba["B3"].w, "12.5");
  // La descarga rechaza especificaciones sin hojas, sin nombre o
  // con nombres repetidos.
  assert.throws(() => buildTablasHibridoWorkbook({}), TypeError);
  assert.throws(() => buildTablasHibridoWorkbook({ sheets: [] }), TypeError);
  assert.throws(
    () => buildTablasHibridoWorkbook({ sheets: [{ name: "", rows: [] }] }),
    TypeError,
  );
  assert.throws(
    () =>
      buildTablasHibridoWorkbook({
        sheets: [
          { name: "A", rows: [] },
          { name: "A", rows: [] },
        ],
      }),
    TypeError,
  );
});
