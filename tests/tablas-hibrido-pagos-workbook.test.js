// Fase 4, Paso 6 — Esqueleto del libro de Excel de Pagos 2.0.
//
// El libro tiene exactamente las cuatro hojas del contrato, en
// orden fijo, con los datos del fixture como valores (sin fórmulas
// todavía: Pasos 7–9). Los números esperados se leen SIEMPRE de
// `pagos-demo.esperado.json`, nunca se escriben a mano. La salida
// se verifica con SheetJS de verdad: se escribe el libro y se
// vuelve a leer, como lo abriría Excel.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import XLSX from "xlsx";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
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

// Ninguna celda del libro es una fórmula en el esqueleto: los
// valores van como valores y las fórmulas llegan en los Pasos 7–9.
function afirmarSinFormulas(spec) {
  for (const hoja of spec.sheets) {
    for (const fila of hoja.rows) {
      for (const celda of fila) {
        assert.ok(
          !(celda && typeof celda === "object" && "f" in celda),
          `la hoja ${hoja.name} no lleva fórmulas en el esqueleto`,
        );
      }
    }
  }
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

test("workbook: Detalle lleva una fila por documento, con los valores del modelo y el insoluto como valor", async () => {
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
  // complemento y saldos del XML.
  assert.deepEqual(filas[0], [
    "20000000-0000-4000-8000-000000000001 (A-1001)",
    "10000000-0000-4000-8000-000000000001",
    1,
    683.45,
    683.45,
    0,
    "liquidado",
  ]);
  // El insoluto es un valor numérico, no una fórmula (el Paso 7 lo
  // convierte en resta).
  const insolutos = filas.map((fila) => fila[COLUMNAS_DETALLE.SALDO_INSOLUTO]);
  assert.ok(insolutos.every((valor) => typeof valor === "number"));
  // Los importes pagados suman lo que el modelo trae, sin inventar
  // ni perder nada.
  const sumaPagado = filas
    .map((fila) => fila[COLUMNAS_DETALLE.IMPORTE_PAGADO])
    .reduce((a, b) => a + b, 0);
  const sumaModelo = modelo.documentos.reduce((a, d) => a + (d.impPagado ?? 0), 0);
  assert.equal(Math.round(sumaPagado * 100), Math.round(sumaModelo * 100));
  afirmarSinFormulas(spec);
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
  const libro = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(libro.SheetNames, NOMBRES_HOJAS);
  const resumen = libro.Sheets[HOJA_RESUMEN];
  assert.equal(resumen["B3"].v, ESPERADO.complementos);
  assert.equal(resumen["B7"].v, ESPERADO.totalPagado);
  const detalle = libro.Sheets[HOJA_DETALLE];
  assert.equal(detalle["A3"].v, "20000000-0000-4000-8000-000000000001 (A-1001)");
  assert.equal(detalle["F3"].v, 0);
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
