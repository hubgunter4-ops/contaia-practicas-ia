// Fase 4, Paso 6 — Esqueleto del libro de Excel de Pagos 2.0.
// Fase 4, Paso 7 — El insoluto de Detalle es una fórmula de resta
// viva de su misma fila (el resto de columnas y de hojas siguen
// como valores: Pasos 8–9).
// Fase 4, Paso 8 — La columna de forma de pago de Registro es
// estable y nombrada (COLUMNAS_REGISTRO.FORMA_PAGO) y la clave
// siempre llega como texto ("03", no 3); sin totales al pie.
// Fase 4, Paso 9 — El Resumen entero son fórmulas vivas
// (COUNTIF/COUNTIFS/SUMIF/SUMIFS/SUMA sobre Detalle y Registro y
// divisiones sobre el total de la propia hoja): ningún número del
// Resumen va como valor pegado (la puerta de la fase). Detalle y
// Registro se construyen sobre el modelo conservado (sin las
// copias duplicadas que V7 excluye) para que las fórmulas
// reproduzcan `resumenPagos`.
// Fase 4, Paso 10 — Verificación externa: dos sesiones exportan
// dos libros sin datos cruzados (el libro solo lleva los datos de
// su sesión).
//
// El libro tiene exactamente las cuatro hojas del contrato, en
// orden fijo, con los datos del fixture como valores (salvo el
// insoluto de Detalle, que es fórmula desde el Paso 7, y el
// Resumen, que es fórmula desde el Paso 9). Los números esperados
// se leen SIEMPRE de `pagos-demo.esperado.json`, nunca se escriben
// a mano. La salida se verifica con SheetJS de verdad: se escribe
// el libro y se vuelve a leer, como lo abriría Excel.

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
import {
  contarSi,
  contarSiConjunto,
  porcentaje,
  suma,
  sumarSi,
  sumarSiConjunto,
} from "../src/tablas-hibrido/pagos/core/formulas.js";
import { HOJAS_EXPORTACION } from "../src/tablas-hibrido/pagos/adapters/export-contract.js";
import {
  buildPagosWorkbookSpec,
  COLUMNAS_BLOQUE_CFDI,
  COLUMNAS_BLOQUE_COMPLEMENTOS,
  COLUMNAS_CATALOGO,
  COLUMNAS_DETALLE,
  COLUMNAS_DISTRIBUCION,
  COLUMNAS_REGISTRO,
  COLUMNAS_RESUMEN,
  HOJA_CATALOGO,
  HOJA_DETALLE,
  HOJA_REGISTRO,
  HOJA_RESUMEN,
  NOMBRES_HOJAS,
  NOMBRE_ARCHIVO_PAGOS,
} from "../src/tablas-hibrido/pagos/adapters/workbook.js";
import {
  ESCENARIOS_PAGOS,
  REGLAS_CATALOGO,
} from "../src/tablas-hibrido/pagos/core/catalogo.js";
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
// es una fórmula de resta) y el Resumen desde el Paso 9 (todos sus
// números son fórmulas vivas); solo Registro y Catálogo siguen sin
// fórmulas.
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

test("workbook: Catalogo_Escenarios trae la matriz de 15 escenarios desde catalogo.js", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const catalogo = hojaPorNombre(spec, HOJA_CATALOGO);
  assert.deepEqual(catalogo.rows[0], ["Catálogo de Escenarios"]);
  assert.deepEqual(catalogo.rows[1], [
    "Escenario",
    "Nombre",
    "Descripción",
    "Qué debería pasar",
    ...REGLAS_CATALOGO,
  ]);
  assert.equal(catalogo.rows.length, 2 + ESCENARIOS_PAGOS.length, "título + encabezado + una fila por escenario");
  assert.equal(ESCENARIOS_PAGOS.length, 15, "la matriz tiene 15 escenarios");
  // Las filas son la matriz tal cual, en su orden, con el veredicto
  // esperado de cada regla en su columna: la hoja no resume ni
  // traduce nada, y no lleva la nota de en construcción.
  for (let i = 0; i < ESCENARIOS_PAGOS.length; i += 1) {
    const escenario = ESCENARIOS_PAGOS[i];
    const fila = catalogo.rows[2 + i];
    assert.equal(fila[COLUMNAS_CATALOGO.ESCENARIO], escenario.id);
    assert.equal(fila[COLUMNAS_CATALOGO.NOMBRE], escenario.nombre);
    assert.equal(fila[COLUMNAS_CATALOGO.DESCRIPCION], escenario.descripcion);
    assert.equal(fila[COLUMNAS_CATALOGO.DEBERIA_PASAR], escenario.deberiaPasar);
    for (const regla of REGLAS_CATALOGO) {
      assert.equal(
        fila[COLUMNAS_CATALOGO[regla]],
        escenario.validaciones[regla],
        `${escenario.id} lleva en ${regla} el veredicto de la matriz`,
      );
    }
  }
  assert.ok(
    !catalogo.rows.flat().some((celda) => typeof celda === "string" && celda.includes("En construcción")),
    "la nota de en construcción ya no está en la hoja",
  );
});

test("workbook: la hoja de catálogo es la misma desde cualquier sesión (sin datos del modelo)", async () => {
  const delFixture = hojaPorNombre(
    buildPagosWorkbookSpec(await modeloDelFixture(), configEfectiva()),
    HOJA_CATALOGO,
  );
  const vacio = { complementos: [], operaciones: [], documentos: [], errores: [], noAplica: [] };
  const delVacio = hojaPorNombre(buildPagosWorkbookSpec(vacio, configEfectiva()), HOJA_CATALOGO);
  assert.deepEqual(delVacio.rows, delFixture.rows, "exportar desde cualquier sesión produce la misma hoja de catálogo");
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
  // Las demás hojas siguen sin fórmulas en este paso (Registro y
  // Catálogo: el Resumen las lleva desde el Paso 9).
  afirmarSinFormulas(
    spec.sheets.filter(
      (hoja) => hoja.name !== HOJA_DETALLE && hoja.name !== HOJA_RESUMEN,
    ),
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

test("workbook: Resumen lleva los siete KPI y la distribución como fórmulas vivas, no como valores", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  assert.deepEqual(resumen.rows[1], ["Concepto", "Valor"]);
  // El diseño del Resumen del fixture, en filas de Excel: KPI en
  // B3..B9, fila en blanco en la 10, encabezado de la distribución
  // en la 11, sus tres filas en la 12..14, fila en blanco en la 15,
  // título de complementos en la 16, su encabezado en la 17 y sus
  // 15 UUID en la 18..32, fila en blanco en la 33, título de CFDI
  // en la 34, su encabezado en la 35 y sus 10 IdDocumento en la
  // 36..45. Las fórmulas se afirman con las cadenas del catálogo,
  // sin el "=" que SheetJS no escribe en `f`.
  const f = (cadena) => ({ f: cadena.slice(1) });
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.deepEqual(kpi["Complementos"], f(contarSi("B18:B32", "Incluido")));
  assert.deepEqual(kpi["CFDI relacionados"], f(contarSi("A36:A45", "<>")));
  assert.deepEqual(
    kpi["Operaciones"],
    f(contarSi("Registro_Pagos_CFD!A3:A13", "<>")),
  );
  assert.deepEqual(
    kpi["Documentos"],
    f(contarSi("Detalle_DoctosRelacionados!A3:A12", "<>")),
  );
  assert.deepEqual(kpi["Total pagado"], f(suma("Registro_Pagos_CFD!D3:D13")));
  assert.deepEqual(
    kpi["Liquidados"],
    f(contarSi("Detalle_DoctosRelacionados!G3:G12", "liquidado")),
  );
  assert.deepEqual(
    kpi["Con saldo"],
    f(contarSi("Detalle_DoctosRelacionados!G3:G12", "con saldo")),
  );
  // La distribución: una fila por clave, con su conteo como
  // COUNTIFS (forma y moneda), su importe como SUMIFS y su
  // porcentaje como división sobre el total de la propia hoja
  // (B7, el total pagado).
  const indiceDistribucion = resumen.rows.findIndex(
    (fila) => fila[0] === "Forma de pago",
  );
  assert.equal(indiceDistribucion, 10);
  const distribucion = resumen.rows.slice(indiceDistribucion + 1, indiceDistribucion + 4);
  assert.equal(distribucion.length, 3);
  const esperadoPorClave = [
    ["01", 12],
    ["02", 13],
    ["03", 14],
  ];
  for (const [clave, filaExcel] of esperadoPorClave) {
    const fila = distribucion[filaExcel - 12];
    assert.equal(fila[0], clave);
    assert.equal(typeof fila[0], "string");
    assert.deepEqual(
      fila[1],
      f(contarSiConjunto(
        "Registro_Pagos_CFD!B3:B13",
        clave,
        "Registro_Pagos_CFD!C3:C13",
        "MXN",
      )),
    );
    assert.deepEqual(
      fila[2],
      f(sumarSiConjunto(
        "Registro_Pagos_CFD!D3:D13",
        "Registro_Pagos_CFD!B3:B13",
        clave,
        "Registro_Pagos_CFD!C3:C13",
        "MXN",
      )),
    );
    assert.deepEqual(
      fila[3],
      f(porcentaje(`C${filaExcel}`, "B7")),
    );
  }
  // El formato de moneda va celda a celda: el total pagado (fila 7,
  // columna B) y los importes de la distribución (filas 12..14,
  // columna C); los conteos y los porcentajes, no. `moneyCells`
  // va en coordenadas de la especificación final (el título es la
  // fila 1, así que la fila de Excel n es el índice n - 1).
  assert.deepEqual(resumen.moneyCells, [[6, 1], [11, 2], [12, 2], [13, 2]]);
});

// Puerta de la Fase 4 — ningún número del Resumen va como valor
// pegado en el Excel: cada celda numérica del Resumen es una
// fórmula viva (COUNTIF, COUNTIFS, SUM, SUMIFS o división) o el
// marcador "—" cuando no hay dato. Un número como valor aquí es
// una regresión que impediría cerrar la fase.
// El XML del .xlsx escapa las comillas y los ángulos de las
// fórmulas: para afirmar que una fórmula llega al archivo hay que
// buscar su forma escapada.
function escaparXml(texto) {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function afirmarResumenSinValoresPegados(resumen) {
  for (const [indiceFila, fila] of resumen.rows.entries()) {
    for (const [indiceColumna, celda] of fila.entries()) {
      assert.notEqual(
        typeof celda,
        "number",
        `el Resumen no lleva valores pegados: fila ${indiceFila + 1}, columna ${indiceColumna + 1} es ${celda}`,
      );
      if (celda !== null && typeof celda === "object") {
        // En la especificación, `f` es la fórmula sin el "=" que
        // SheetJS no escribe: una celda objeto del Resumen solo
        // puede ser una fórmula viva.
        assert.ok(
          typeof celda.f === "string" && celda.f.length > 0,
          `toda celda objeto del Resumen es una fórmula viva: fila ${indiceFila + 1}, columna ${indiceColumna + 1} es ${JSON.stringify(celda)}`,
        );
      }
    }
  }
}

test("workbook: la puerta de la fase — ningún número del Resumen va como valor pegado, en el fixture, en vacío, con varias monedas y con un duplicado", async () => {
  const modeloConDuplicado = await duplicadoDelFixture();
  const casos = [
    ["fixture", await modeloDelFixture()],
    ["vacío", { complementos: [], operaciones: [], documentos: [], errores: [], noAplica: [] }],
    ["varias monedas", await variasMonedasDelFixture()],
    ["duplicado", modeloConDuplicado],
  ];
  for (const [nombre, modelo] of casos) {
    const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
    const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
    assert.ok(resumen.rows.length > 2, `${nombre}: el Resumen tiene filas`);
    afirmarResumenSinValoresPegados(resumen);
    // Y la puerta también vale en el archivo: cada fórmula del
    // Resumen llega al XML del .xlsx (SheetJS al leer descarta las
    // celdas de fórmula sin valor en caché, así que el viaje de
    // vuelta no puede afirmarlas: el XML sí, como en el Paso 7).
    // Además, ninguna celda que sobrevive al viaje lleva un número
    // como valor.
    const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
    const xml = xmlDelLibro(bytes);
    for (const fila of resumen.rows) {
      for (const celda of fila) {
        if (celda !== null && typeof celda === "object") {
          // En el XML del .xlsx, las comillas y los ángulos de la
          // fórmula van escapados (&quot;, &lt;, &gt;).
          assert.ok(
            xml.includes(`<f>${escaparXml(celda.f)}</f>`),
            `${nombre}: la fórmula ${celda.f} llega al archivo`,
          );
        }
      }
    }
    const libro = XLSX.read(bytes, { type: "array" });
    for (const [direccion, celda] of Object.entries(libro.Sheets[HOJA_RESUMEN])) {
      if (!/^[A-Z]+\d+$/.test(direccion)) continue;
      assert.notEqual(
        typeof celda.v,
        "number",
        `${nombre}: tras el round-trip, la celda ${direccion} del Resumen sigue sin valores pegados (es ${celda.v})`,
      );
    }
  }
});

// Los dos modelos de los casos de la puerta: el fixture con una
// operación en USD (varias monedas) y el fixture con una copia
// duplicada de un complemento (V7). Los mismos que usan los tests
// de varias monedas y de duplicado, más abajo.
async function variasMonedasDelFixture() {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  clon.operaciones[0].moneda = "USD";
  return clon;
}

async function duplicadoDelFixture() {
  const modelo = await modeloDelFixture();
  const clon = structuredClone(modelo);
  const complemento = { ...clon.complementos[0], id: 15, operaciones: [11] };
  const operacion = { ...clon.operaciones[0], id: 11, complementoId: 15, documentos: [10] };
  const documento = { ...clon.documentos[0], id: 10, operacionId: 11 };
  clon.complementos.push(complemento);
  clon.operaciones.push(operacion);
  clon.documentos.push(documento);
  return clon;
}

// Los dos bloques de texto al pie del Resumen: todos los UUID de
// la sesión (con su marca) y los IdDocumento distintos de los
// documentos conservados. Son texto, no números: es lo que permite
// que Complementos y CFDI sean COUNTIF sin pegar ningún valor.
test("workbook: el Resumen lista los complementos con su marca y los CFDI distintos como texto", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const indiceComplementos = resumen.rows.findIndex(
    (fila) => fila[0] === "Complementos de la sesión",
  );
  assert.ok(indiceComplementos > 0);
  assert.deepEqual(resumen.rows[indiceComplementos + 1], ["UUID", "Estado"]);
  const complementos = resumen.rows.slice(indiceComplementos + 2, indiceComplementos + 2 + ESPERADO.complementos);
  assert.equal(complementos.length, ESPERADO.complementos);
  for (const [uuid, estado] of complementos) {
    assert.equal(typeof uuid, "string");
    assert.equal(estado, "Incluido");
  }
  assert.deepEqual(
    complementos.map(([uuid]) => uuid),
    modelo.complementos.map((complemento) => complemento.uuid),
  );
  const indiceCfdi = resumen.rows.findIndex(
    (fila) => fila.length === 1 && fila[0] === "CFDI relacionados",
  );
  assert.ok(indiceCfdi > indiceComplementos);
  assert.deepEqual(resumen.rows[indiceCfdi + 1], ["IdDocumento"]);
  const cfdis = resumen.rows.slice(indiceCfdi + 2, indiceCfdi + 2 + ESPERADO.cfdiRelacionados).map(([id]) => id);
  assert.equal(cfdis.length, ESPERADO.cfdiRelacionados);
  assert.equal(new Set(cfdis).size, cfdis.length);
  for (const id of cfdis) assert.equal(typeof id, "string");
  // Y el KPI de CFDI cuenta exactamente ese bloque.
  assert.deepEqual(
    resumen.rows[3][1],
    { f: contarSi(`A${indiceCfdi + 3}:A${indiceCfdi + 2 + cfdis.length}`, "<>").slice(1) },
  );
});

test("workbook: el libro se escribe y se vuelve a leer con las cuatro hojas en orden", async () => {
  const modelo = await modeloDelFixture();
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  const { bytes, fileName } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  assert.equal(fileName, "pagos.xlsx");
  assert.ok(bytes.byteLength > 1000);
  // En el libro en memoria, el insoluto es la fórmula de su misma
  // fila (D3-E3 en la primera, D12-E12 en la última) y el Resumen
  // lleva sus KPI como fórmulas vivas (B3 cuenta los complementos
  // incluidos del bloque de texto, B7 suma los montos de Registro).
  const enMemoria = buildTablasHibridoWorkbook(XLSX, spec);
  assert.equal(enMemoria.Sheets[HOJA_DETALLE]["F3"].f, "D3-E3");
  assert.equal(
    enMemoria.Sheets[HOJA_DETALLE][`F${2 + ESPERADO.documentos}`].f,
    `D${2 + ESPERADO.documentos}-E${2 + ESPERADO.documentos}`,
  );
  assert.equal(
    enMemoria.Sheets[HOJA_RESUMEN]["B3"].f,
    'COUNTIF(B18:B32,"Incluido")',
  );
  assert.equal(
    enMemoria.Sheets[HOJA_RESUMEN]["B7"].f,
    "SUM(Registro_Pagos_CFD!D3:D13)",
  );
  // Y las fórmulas llegan al archivo: el XML del .xlsx las lleva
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
  assert.ok(
    xml.includes('<f>COUNTIF(B18:B32,&quot;Incluido&quot;)</f>'),
    "el archivo lleva la fórmula de Complementos del Resumen",
  );
  assert.ok(
    xml.includes("<f>SUM(Registro_Pagos_CFD!D3:D13)</f>"),
    "el archivo lleva la fórmula del total pagado del Resumen",
  );
  const libro = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(libro.SheetNames, NOMBRES_HOJAS);
  const resumen = libro.Sheets[HOJA_RESUMEN];
  // Tras el viaje, el Resumen no lleva ningún número pegado: sus
  // celdas numéricas eran fórmulas y SheetJS las descarta sin
  // valor en caché; solo quedan sus textos.
  for (const [direccion, celda] of Object.entries(resumen)) {
    if (/^[A-Z]+\d+$/.test(direccion)) {
      assert.notEqual(typeof celda.v, "number", `la celda ${direccion} no lleva un número pegado`);
    }
  }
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
  // Título en la 1, encabezado en la 2, la matriz desde la 3.
  assert.equal(catalogo["A2"].v, "Escenario");
  assert.equal(catalogo["A3"].v, "ESC-01");
  assert.equal(catalogo["L3"].v, "correcta", "el veredicto de V8 del primer escenario viaja al archivo");
});

test("workbook: con el modelo vacío las cuatro hojas existen, con encabezados y sin filas", async () => {
  const modelo = { complementos: [], operaciones: [], documentos: [], errores: [], noAplica: [] };
  const spec = buildPagosWorkbookSpec(modelo, configEfectiva());
  assert.equal(spec.sheets.length, 4);
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  // Los KPI son fórmulas vivas sobre rangos vacíos, no ceros
  // pegados: un COUNTIF o un SUM sobre un rango vacío da 0 al
  // recalcular, sin que el libro pegue ningún número.
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  const f = (cadena) => ({ f: cadena.slice(1) });
  assert.deepEqual(kpi["Complementos"], f(contarSi("B15:B15", "Incluido")));
  assert.deepEqual(kpi["CFDI relacionados"], f(contarSi("A18:A18", "<>")));
  assert.deepEqual(kpi["Operaciones"], f(contarSi("Registro_Pagos_CFD!A3:A3", "<>")));
  assert.deepEqual(kpi["Documentos"], f(contarSi("Detalle_DoctosRelacionados!A3:A3", "<>")));
  assert.deepEqual(kpi["Total pagado"], f(suma("Registro_Pagos_CFD!D3:D3")));
  assert.deepEqual(kpi["Liquidados"], f(contarSi("Detalle_DoctosRelacionados!G3:G3", "liquidado")));
  assert.deepEqual(kpi["Con saldo"], f(contarSi("Detalle_DoctosRelacionados!G3:G3", "con saldo")));
  // Sin distribución, sin totales por moneda, sin aviso de
  // duplicados: la hoja es el título, el encabezado, los siete
  // KPI y los dos bloques vacíos (16 filas + título = 17).
  assert.equal(resumen.rows.length, 17);
  assert.deepEqual(hojaPorNombre(spec, HOJA_DETALLE).rows.length, 2);
  assert.deepEqual(hojaPorNombre(spec, HOJA_REGISTRO).rows.length, 2);
  // El Catálogo no depende del modelo: con el modelo vacío trae
  // igual sus 15 escenarios (título + encabezado + 15 filas).
  assert.deepEqual(hojaPorNombre(spec, HOJA_CATALOGO).rows.length, 17);
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "array" });
  assert.deepEqual(libro.SheetNames, NOMBRES_HOJAS);
});

test("workbook: un duplicado no lista sus filas y no mueve los KPI del Resumen", async () => {
  const clon = await duplicadoDelFixture();
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  // Detalle y Registro se construyen sobre el modelo conservado:
  // la copia duplicada no lista sus filas (Paso 9, cambio por
  // diseño respecto al Paso 6: si la copia listara sus filas, el
  // SUM de Registro no reproduciría el total del Resumen).
  assert.equal(hojaPorNombre(spec, HOJA_DETALLE).rows.length - 2, ESPERADO.documentos);
  assert.equal(hojaPorNombre(spec, HOJA_REGISTRO).rows.length - 2, ESPERADO.operaciones);
  // El Resumen excluye la copia (V7), como la vista: las fórmulas
  // de los KPI son las mismas que sin duplicado (mismos rangos,
  // mismos criterios) y el aviso de duplicados es una fórmula
  // sobre el bloque de complementos.
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const f = (cadena) => ({ f: cadena.slice(1) });
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  // Con la copia, el bloque de complementos tiene 16 UUID y el
  // aviso de duplicados desplaza todo un renglón: los conteos
  // miran B19:B34 y los CFDI A38:A47.
  assert.deepEqual(kpi["Complementos"], f(contarSi("B19:B34", "Incluido")));
  assert.deepEqual(kpi["CFDI relacionados"], f(contarSi("A38:A47", "<>")));
  assert.deepEqual(kpi["Total pagado"], f(suma("Registro_Pagos_CFD!D3:D13")));
  const aviso = resumen.rows.find((fila) => fila[0] === "Duplicados excluidos");
  assert.deepEqual(aviso, ["Duplicados excluidos", f(contarSi("B19:B34", "Duplicado"))]);
  // Y el bloque de complementos lista los 16 UUID, con la copia
  // marcada como duplicada: es la fuente auditable del aviso.
  const indiceComplementos = resumen.rows.findIndex(
    (fila) => fila[0] === "Complementos de la sesión",
  );
  const complementos = resumen.rows.slice(
    indiceComplementos + 2,
    indiceComplementos + 2 + ESPERADO.complementos + 1,
  );
  assert.equal(complementos.length, ESPERADO.complementos + 1);
  assert.equal(complementos.filter(([, estado]) => estado === "Duplicado").length, 1);
  assert.equal(complementos.filter(([, estado]) => estado === "Incluido").length, ESPERADO.complementos);
  // Los CFDI siguen siendo 10: la copia no añade ninguno.
  const indiceCfdi = resumen.rows.findIndex(
    (fila) => fila.length === 1 && fila[0] === "CFDI relacionados",
  );
  assert.equal(resumen.rows.slice(indiceCfdi + 2).length, ESPERADO.cfdiRelacionados);
});

test("workbook: con varias monedas el total no se suma y cada moneda lleva su fila", async () => {
  const clon = await variasMonedasDelFixture();
  const spec = buildPagosWorkbookSpec(clon, configEfectiva());
  const resumen = hojaPorNombre(spec, HOJA_RESUMEN);
  const f = (cadena) => ({ f: cadena.slice(1) });
  const kpi = Object.fromEntries(resumen.rows.slice(2, 9).map(([etiqueta, valor]) => [etiqueta, valor]));
  assert.equal(kpi["Total pagado"], "—");
  // Los totales por moneda son SUMIF sobre la columna de moneda
  // de Registro (nunca se suman monedas distintas): una fila por
  // moneda, con su criterio exacto.
  const porMoneda = resumen.rows.filter((fila) => String(fila[0]).startsWith("Total pagado ("));
  assert.equal(porMoneda.length, 2);
  const totalMxn = porMoneda.find((fila) => fila[0] === "Total pagado (MXN)");
  const totalUsd = porMoneda.find((fila) => fila[0] === "Total pagado (USD)");
  assert.deepEqual(
    totalMxn[1],
    f(sumarSi("Registro_Pagos_CFD!C3:C13", "MXN", "Registro_Pagos_CFD!D3:D13")),
  );
  assert.deepEqual(
    totalUsd[1],
    f(sumarSi("Registro_Pagos_CFD!C3:C13", "USD", "Registro_Pagos_CFD!D3:D13")),
  );
  // La distribución separa la fila en USD de las de MXN: cada fila
  // lleva su moneda como segundo criterio del COUNTIFS/SUMIFS y su
  // porcentaje divide entre el total de su propia moneda (la fila
  // de "Total pagado (MXN)" o la de USD), nunca entre el total
  // único (que es "—").
  const indiceDistribucion = resumen.rows.findIndex((fila) => fila[0] === "Forma de pago");
  const distribucion = resumen.rows.slice(indiceDistribucion + 1, indiceDistribucion + 5);
  assert.equal(distribucion.length, 4);
  const filaTotalMxn = resumen.rows.indexOf(totalMxn) + 1;
  const filaTotalUsd = resumen.rows.indexOf(totalUsd) + 1;
  const esperadoDistribucion = [
    ["01", "MXN", `B${filaTotalMxn}`],
    ["02", "MXN", `B${filaTotalMxn}`],
    ["03", "MXN", `B${filaTotalMxn}`],
    ["01", "USD", `B${filaTotalUsd}`],
  ];
  for (const [posicion, [clave, moneda, total]] of esperadoDistribucion.entries()) {
    const fila = distribucion[posicion];
    const filaExcel = indiceDistribucion + 2 + posicion;
    assert.equal(fila[0], clave);
    assert.deepEqual(
      fila[1],
      f(contarSiConjunto(
        "Registro_Pagos_CFD!B3:B13",
        clave,
        "Registro_Pagos_CFD!C3:C13",
        moneda,
      )),
    );
    assert.deepEqual(
      fila[2],
      f(sumarSiConjunto(
        "Registro_Pagos_CFD!D3:D13",
        "Registro_Pagos_CFD!B3:B13",
        clave,
        "Registro_Pagos_CFD!C3:C13",
        moneda,
      )),
    );
    assert.deepEqual(fila[3], f(porcentaje(`C${filaExcel}`, total)));
  }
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

// Fase 4, Paso 9 — `moneyCells`: el formato de moneda celda a
// celda, para las hojas que mezclan conteos e importes en una
// misma columna (el Resumen). Solo las celdas listadas lo llevan,
// y solo si su valor es un número o una fórmula: un "—" o un
// conteo no se formatea como moneda.
test("excel: moneyCells formatea solo las celdas listadas, sin tocar el resto de la columna", () => {
  const spec = {
    sheets: [
      {
        name: "Prueba",
        rows: [
          ["Título"],
          ["Concepto", "Valor"],
          ["Conteos", 15],
          ["Importe", { f: "SUM(B5:B6)" }],
          ["Ausente", "—"],
          ["Otro importe", 12.5],
        ],
        cols: [{ wch: 12 }, { wch: 15 }],
        headerRow: 2,
        titleRow: 1,
        moneyFormat: "#,##0.00",
        // Sin moneyCols, el formato iría a todas las celdas
        // numéricas (el comportamiento anterior): con la lista
        // vacía, solo mandan las celdas sueltas.
        moneyCols: [],
        moneyCells: [[3, 1], [5, 1]],
      },
    ],
    fileName: "prueba.xlsx",
  };
  // En el libro en memoria, el formato vive en `z`: la fórmula y
  // el número listados lo llevan; el conteo y el "—", no.
  const enMemoria = buildTablasHibridoWorkbook(XLSX, spec);
  assert.equal(enMemoria.Sheets.Prueba["B4"].z, "#,##0.00");
  assert.equal(enMemoria.Sheets.Prueba["B6"].z, "#,##0.00");
  assert.equal(enMemoria.Sheets.Prueba["B3"].z, undefined);
  assert.equal(enMemoria.Sheets.Prueba["B5"].z, undefined);
  // Y `moneyCells` se combina con `moneyCols`: una celda en una
  // columna listada también lleva el formato aunque no esté en la
  // lista de celdas, y una celda suelta con número lo lleva aunque
  // su columna no esté listada.
  const specCombinado = {
    sheets: [
      {
        name: "Prueba",
        rows: [["Título"], ["Texto", "Importe"], [7, 12.5], ["b", 7]],
        cols: [{ wch: 10 }, { wch: 15 }],
        headerRow: 2,
        titleRow: 1,
        moneyFormat: "#,##0.00",
        moneyCols: [1],
        moneyCells: [[2, 0]],
      },
    ],
    fileName: "prueba.xlsx",
  };
  const enMemoriaCombinado = buildTablasHibridoWorkbook(XLSX, specCombinado);
  assert.equal(enMemoriaCombinado.Sheets.Prueba["B3"].z, "#,##0.00");
  assert.equal(enMemoriaCombinado.Sheets.Prueba["B4"].z, "#,##0.00");
  assert.equal(enMemoriaCombinado.Sheets.Prueba["A3"].z, "#,##0.00");
  assert.equal(enMemoriaCombinado.Sheets.Prueba["A4"].z, undefined);
});

test("workbook: dos sesiones exportan dos libros sin datos cruzados", async () => {
  // Paso 10, punto (5) del plan: el archivo no contiene datos de
  // ninguna otra sesión. La sesión B es el mismo fixture con dos
  // marcadores únicos que la sesión A no tiene: un UUID centinela
  // y un monto centinela. El libro se construye solo desde el
  // modelo que recibe, así que ningún marcador puede cruzar.
  const modeloA = await modeloDelFixture();
  const modeloB = structuredClone(modeloA);
  const uuidCentinela = "11111111-2222-3333-4444-555555555555";
  const montoCentinela = 12345.67;
  modeloB.complementos[0].uuid = uuidCentinela;
  modeloB.operaciones[0].monto = montoCentinela;
  const uuidOriginal = modeloA.complementos[0].uuid;
  const montoOriginal = modeloA.operaciones[0].monto;

  const specA = buildPagosWorkbookSpec(modeloA, configEfectiva());
  const specB = buildPagosWorkbookSpec(modeloB, configEfectiva());

  // Nivel especificación: ninguna celda de A lleva los marcadores
  // de B, y ninguna celda de B lleva el UUID original de A (el
  // workbook resuelve el UUID del complemento desde la tabla de
  // complementos, así que el cambio propaga a Detalle y al bloque
  // del Resumen).
  const celdasA = specA.sheets.flatMap((hoja) => hoja.rows.flat());
  const celdasB = specB.sheets.flatMap((hoja) => hoja.rows.flat());
  assert.ok(!celdasA.includes(uuidCentinela));
  assert.ok(!celdasA.includes(montoCentinela));
  assert.ok(!celdasB.includes(uuidOriginal));
  // El monto original no va en el Registro de B: la operación
  // cambió. En el Detalle de B sí sigue (683.45 es el importe
  // pagado del documento, que no cambió: solo cambió la operación),
  // así que el monto se afirma solo sobre la columna MONTO de
  // Registro, no sobre todo el libro.
  const montosRegistro = (spec) =>
    hojaPorNombre(spec, HOJA_REGISTRO).rows.slice(2).map((fila) => fila[COLUMNAS_REGISTRO.MONTO]);
  assert.ok(!montosRegistro(specA).includes(montoCentinela));
  assert.ok(!montosRegistro(specB).includes(montoOriginal));
  assert.ok(montosRegistro(specB).includes(montoCentinela));

  // Nivel archivo: los marcadores tampoco cruzan en el .xlsx, y
  // cada libro sí lleva los suyos (control positivo: el test no
  // es verdadero por vacío).
  const { bytes: bytesA } = buildTablasHibridoWorkbookDownload(XLSX, specA);
  const { bytes: bytesB } = buildTablasHibridoWorkbookDownload(XLSX, specB);
  const xmlA = xmlDelLibro(bytesA);
  const xmlB = xmlDelLibro(bytesB);
  assert.ok(!xmlA.includes(uuidCentinela));
  assert.ok(!xmlA.includes(String(montoCentinela)));
  assert.ok(!xmlB.includes(uuidOriginal));
  assert.ok(xmlB.includes(uuidCentinela));
  assert.ok(xmlB.includes(String(montoCentinela)));
  assert.ok(xmlA.includes(uuidOriginal));
});
