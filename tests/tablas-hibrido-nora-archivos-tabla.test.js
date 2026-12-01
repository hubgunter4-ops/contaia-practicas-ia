// N2 — Tabla adjunta en el chat de Nora (XLSX/CSV): lectura con
// el lector de conciliación, estado de tabla, emparejamiento por
// folio con el modelo efectivo y propuesta "edicion" (G3) con su
// lote y su entrada única en la pila de deshacer.
//
// La propuesta de la tabla no se cablea aquí (vive en la isla,
// `procesarArchivoTablaNora`): aquí se prueba el módulo puro y la
// cadena módulo -> propuesta -> lote -> motor, que es lo que la isla
// usa.

import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  contextoArchivoNora,
  crearArchivoNoraTabla,
  detectarColumnasTabla,
  emparejarFilasTablaNora,
  NORA_ARCHIVO_TABLA_MAX_FILAS,
  resumenArchivoNora,
  respuestaArchivoLocal,
} from "../src/tablas-hibrido/pagos/nora-archivos.js";
import {
  crearPropuestaRejilla,
  loteDesdePropuesta,
} from "../src/tablas-hibrido/pagos/nora-propuestas.js";
import {
  aplicarLoteRejilla,
  crearEstadoRejilla,
  deshacer,
} from "../src/tablas-hibrido/pagos/rejilla.js";
import { readBankFile } from "../src/reconciliation/parser.js";
import { createLocalTutor } from "../src/tutor/local-tutor.js";

// Filas del modelo efectivo (como las de `filasDetallePagos` /
// `filasRegistroPagos`): la tabla se empareja contra estos valores
// vigentes (con las ediciones ya aplicadas).
const FILAS_DETALLE = [
  { id: 1, operacionId: 10, folio: "1002", serie: "A", numParcialidad: 2, impSaldoAnt: 750, impPagado: 600, impSaldoInsoluto: 150 },
  { id: 2, operacionId: 11, folio: "1004", serie: "A", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 900, impSaldoInsoluto: 100 },
];
const FILAS_REGISTRO = [
  { id: 10, monto: 600, nomBancoOrdExt: "Banco A", fechaPago: "2026-01-15", formaPago: "03" },
  { id: 11, monto: 900, nomBancoOrdExt: "Banco B", fechaPago: "2026-01-16", formaPago: "01" },
];
// Posiciones de cita 1-based (la primera fila visible es la 2 en
// A1: D2/E2 en Detalle, D2/F2 en Registro).
const POSICIONES = {
  detalle: new Map([[1, 1], [2, 2]]),
  registro: new Map([[10, 1], [11, 2]]),
};

function tablaFixture() {
  return crearArchivoNoraTabla({
    tipo: "csv",
    rawRows: [
      ["Folio", "Saldo anterior", "Pagado", "Monto", "Banco"],
      ["1002", 700, 650, 650, "Banco C"],
      ["A-1004", "1,000.00", 900, 900, "Banco B"],
      ["9999", 100, 100, 100, "Banco X"],
    ],
  });
}

test("detectarColumnasTabla casa por alias, sin acentos y sin importar mayúsculas", () => {
  const columnas = detectarColumnasTabla(["Folio", "NÚMERO DE PARCIALIDAD", "Saldo ant.", "Monto pagado", "Banco ordenante"]);
  assert.equal(columnas.folio, 0);
  assert.equal(columnas.parcialidad, 1);
  assert.equal(columnas.saldoAnt, 2);
  assert.equal(columnas.pagado, 3);
  assert.equal(columnas.banco, 4);
  assert.equal(columnas.serie, -1);
  assert.equal(columnas.monto, -1);
  const serie = detectarColumnasTabla(["Serie", "Folio", "ImpSaldoAnt"]);
  assert.equal(serie.serie, 0);
  assert.equal(serie.folio, 1);
  assert.equal(serie.saldoAnt, 2);
});

test("crearArchivoNoraTabla salta filas vacías, recorta celdas y topa en 500 filas", () => {
  const tabla = tablaFixture();
  assert.equal(tabla.tipo, "csv");
  assert.deepEqual(tabla.tabla.columnas, ["Folio", "Saldo anterior", "Pagado", "Monto", "Banco"]);
  assert.equal(tabla.tabla.totalFilas, 3);
  assert.equal(tabla.tabla.truncado, false);
  assert.equal(tabla.tabla.filas[0][0], "1002");
  const conVacia = crearArchivoNoraTabla({
    tipo: "xlsx",
    rawRows: [["Folio", "Pagado"], ["1002", 600], ["", ""], ["1004", 900]],
  });
  assert.equal(conVacia.tabla.totalFilas, 2, "la fila vacía no cuenta");
  const filas = Array.from({ length: NORA_ARCHIVO_TABLA_MAX_FILAS + 1 }, (_, i) => [`F-${i}`, i]);
  const grande = crearArchivoNoraTabla({ tipo: "csv", rawRows: [["Folio", "Pagado"], ...filas] });
  assert.equal(grande.tabla.filas.length, NORA_ARCHIVO_TABLA_MAX_FILAS);
  assert.equal(grande.tabla.totalFilas, NORA_ARCHIVO_TABLA_MAX_FILAS + 1);
  assert.equal(grande.tabla.truncado, true);
  assert.throws(() => crearArchivoNoraTabla({ tipo: "csv", rawRows: [["Folio"], ["1002"]] }), /al menos dos columnas/);
  assert.throws(() => crearArchivoNoraTabla({ tipo: "csv", rawRows: [["Folio", "Pagado"]] }), /al menos una fila de encabezados/);
  assert.throws(() => crearArchivoNoraTabla({ tipo: "csv", rawRows: [["Folio", "Pagado"], ["", ""]] }), /no trae filas con datos/);
});

test("readBankFile lee un CSV con delimitador automático (coma y punto y coma) y comillas", async () => {
  const coma = { name: "tabla.csv", size: 60, text: async () => "Folio,Saldo anterior,Pagado\n1002,750,600\n" };
  const lecturaComa = await readBankFile(coma);
  assert.equal(lecturaComa.kind, "csv");
  assert.deepEqual(lecturaComa.rawRows, [["Folio", "Saldo anterior", "Pagado"], ["1002", "750", "600"]]);
  const puntoYComa = {
    name: "tabla.csv",
    size: 80,
    text: async () => 'Folio;Banco;Pagado\n1002;"Banco, S.A.";600\n',
  };
  const lecturaPuntoYComa = await readBankFile(puntoYComa);
  assert.equal(lecturaPuntoYComa.delimiter, ";");
  assert.deepEqual(lecturaPuntoYComa.rawRows[1], ["1002", "Banco, S.A.", "600"]);
});

test("readBankFile lee la primera hoja de un XLSX real con SheetJS", async () => {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    libro,
    XLSX.utils.aoa_to_sheet([
      ["Folio", "Saldo anterior", "Pagado"],
      ["1002", 750, 600],
      ["1004", 1000, 900],
    ]),
    "Hoja1",
  );
  const bytes = XLSX.write(libro, { type: "buffer", bookType: "xlsx" });
  const archivo = { name: "tabla.xlsx", size: bytes.length, arrayBuffer: async () => bytes };
  const lectura = await readBankFile(archivo, { loadXlsx: () => import("xlsx") });
  assert.equal(lectura.kind, "excel");
  assert.deepEqual(lectura.sheetNames, ["Hoja1"]);
  assert.deepEqual(lectura.rawRows, [
    ["Folio", "Saldo anterior", "Pagado"],
    ["1002", 750, 600],
    ["1004", 1000, 900],
  ]);
});

test("emparejarFilasTablaNora propone solo las celdas que cambian, con su ref A1", () => {
  const tabla = tablaFixture();
  const resultado = emparejarFilasTablaNora(tabla, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.equal(resultado.motivo, "");
  assert.equal(resultado.emparejadas.length, 1, "solo 1002 empareja con cambios; A-1004 ya trae los valores vigentes y 9999 no existe");
  assert.equal(resultado.totalCeldas, 4, "1002 cambia 4 celdas; A-1004 ninguna (sus valores ya son los vigentes)");
  assert.deepEqual(
    resultado.sinEmparejar,
    [
      { indiceFila: 1, motivo: "sin cambios" },
      { indiceFila: 2, motivo: "sin coincidencia" },
    ],
  );
  const celdas = resultado.emparejadas[0].celdas;
  assert.deepEqual(
    celdas.map(({ ref, hoja, tabla, id, columna, campo, anterior, nuevo }) => ({ ref, hoja, tabla, id, columna, campo, anterior, nuevo })),
    [
      { ref: "D2", hoja: "Detalle", tabla: "documentos", id: 1, columna: 3, campo: "impSaldoAnt", anterior: 750, nuevo: 700 },
      { ref: "E2", hoja: "Detalle", tabla: "documentos", id: 1, columna: 4, campo: "impPagado", anterior: 600, nuevo: 650 },
      { ref: "D2", hoja: "Registro", tabla: "operaciones", id: 10, columna: 3, campo: "monto", anterior: 600, nuevo: 650 },
      { ref: "F2", hoja: "Registro", tabla: "operaciones", id: 10, columna: 5, campo: "nomBancoOrdExt", anterior: "Banco A", nuevo: "Banco C" },
    ],
  );
});

test("emparejarFilasTablaNora: folio ambiguo, sin columna de folio y sin columnas editables", () => {
  const ambiguo = crearArchivoNoraTabla({
    tipo: "csv",
    rawRows: [["Folio", "Pagado"], ["1002", 650]],
  });
  const conDos = emparejarFilasTablaNora(ambiguo, {
    filasDetalle: [
      ...FILAS_DETALLE,
      { id: 3, operacionId: 12, folio: "1002", serie: "B", numParcialidad: 1, impSaldoAnt: 500, impPagado: 400, impSaldoInsoluto: 100 },
    ],
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.deepEqual(conDos.sinEmparejar, [{ indiceFila: 0, motivo: "ambiguo" }]);
  assert.equal(conDos.totalCeldas, 0);
  // Con la serie en la tabla, el mismo folio se desempata.
  const conSerie = crearArchivoNoraTabla({
    tipo: "csv",
    rawRows: [["Serie", "Folio", "Pagado"], ["B", "1002", 450]],
  });
  const desempate = emparejarFilasTablaNora(conSerie, {
    filasDetalle: [
      ...FILAS_DETALLE,
      { id: 3, operacionId: 12, folio: "1002", serie: "B", numParcialidad: 1, impSaldoAnt: 500, impPagado: 400, impSaldoInsoluto: 100 },
    ],
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.equal(desempate.emparejadas.length, 1);
  assert.equal(desempate.emparejadas[0].documentoId, 3);
  const sinFolio = emparejarFilasTablaNora(
    { columnas: ["Pagado", "Monto"], filas: [[650, 650]] },
    { filasDetalle: FILAS_DETALLE, filasRegistro: FILAS_REGISTRO },
  );
  assert.equal(sinFolio.motivo, "sin-columna-folio");
  const sinEditables = emparejarFilasTablaNora(
    { columnas: ["Folio", "Serie"], filas: [["1002", "A"]] },
    { filasDetalle: FILAS_DETALLE, filasRegistro: FILAS_REGISTRO },
  );
  assert.equal(sinEditables.motivo, "sin-columnas-editables");
});

test("emparejarFilasTablaNora normaliza importes con $ y comas antes de comparar", () => {
  const tabla = crearArchivoNoraTabla({
    tipo: "csv",
    rawRows: [["Folio", "Pagado"], ["1002", "$1,234.56"]],
  });
  const resultado = emparejarFilasTablaNora(tabla, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  assert.equal(resultado.totalCeldas, 1);
  assert.equal(resultado.emparejadas[0].celdas[0].nuevo, 1234.56);
  // Sin posiciones, la ref queda en null y la celda sigue siendo
  // aplicable (el lote no usa `ref`).
  const sinPosiciones = emparejarFilasTablaNora(tabla, {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
  });
  assert.equal(sinPosiciones.emparejadas[0].celdas[0].ref, null);
});

test("contextoArchivoNora lleva la tabla como objetos por fila, como el saneador del servidor", () => {
  const tabla = tablaFixture();
  const fragmento = contextoArchivoNora(tabla);
  assert.equal(fragmento.tipo, "csv");
  assert.equal("columnas" in fragmento, false, "la forma anterior (columnas + filas) nunca llegaba al servidor");
  assert.equal("filas" in fragmento, false);
  assert.ok(Array.isArray(fragmento.tabla));
  assert.equal(fragmento.tabla.length, 3);
  assert.deepEqual(fragmento.tabla[0], { Folio: "1002", "Saldo anterior": 700, Pagado: 650, Monto: 650, Banco: "Banco C" });
  assert.equal(fragmento.totalFilas, 3);
  assert.equal(fragmento.truncado, false);
  assert.match(resumenArchivoNora(tabla), /3 filas × 5 columnas/);
});

test("respuestaArchivoLocal responde la tabla desde su fragmento", () => {
  const fragmento = contextoArchivoNora(tablaFixture());
  const respuesta = respuestaArchivoLocal("¿qué trae la tabla que adjunté?", fragmento, {
    rfc: "XAXX010101000",
    sesion: "Prueba Paso 8",
  });
  assert.equal(respuesta.intent, "pagos_archivo_tabla");
  assert.match(respuesta.texto, /3 filas × 5 columnas/);
  const tutor = createLocalTutor();
  const delTutor = tutor.answer("¿qué trae la tabla que adjunté?", {
    pagosContext: {
      sesion: { rfc: "XAXX010101000", nombre: "Prueba Paso 8" },
      archivo: fragmento,
    },
  });
  assert.equal(delTutor.intent, "pagos_archivo_tabla");
});

test("propuesta edicion: accionable, lote por bolsa y una sola entrada de deshacer", () => {
  const resultado = emparejarFilasTablaNora(tablaFixture(), {
    filasDetalle: FILAS_DETALLE,
    filasRegistro: FILAS_REGISTRO,
    posiciones: POSICIONES,
  });
  const celdas = resultado.emparejadas.flatMap((pareja) => pareja.celdas);
  const propuesta = crearPropuestaRejilla({
    tipo: "edicion",
    titulo: "Aplicar la tabla adjunta",
    descripcion: "2 filas emparejadas · 4 celdas que cambian.",
    ambito: { hoja: "Detalle", tipo: "toda", etiqueta: "Detalle y Registro" },
    celdas,
  });
  assert.equal(propuesta.accionable, true, "la edición de tabla se aplica como el recálculo y las marcas");
  assert.equal(propuesta.estado, "pendiente");
  const lote = loteDesdePropuesta(propuesta);
  assert.deepEqual(lote.celdas, [
    { bolsa: "documentos", id: 1, campo: "impSaldoAnt", valor: 700 },
    { bolsa: "documentos", id: 1, campo: "impPagado", valor: 650 },
    { bolsa: "operaciones", id: 10, campo: "monto", valor: 650 },
    { bolsa: "operaciones", id: 10, campo: "nomBancoOrdExt", valor: "Banco C" },
  ]);
  const overlay = { documentos: {}, operaciones: {} };
  const estado = crearEstadoRejilla({ idsFila: [1, 2], overlay, hoja: "Detalle" });
  const aplicado = aplicarLoteRejilla(estado, lote, "Nora: Aplicar la tabla adjunta");
  assert.deepEqual(aplicado, { ok: true, celdas: 4, pins: 0, marcas: 0 });
  assert.equal(estado.deshacer.length, 1, "las 4 celdas entran juntas en una sola entrada");
  assert.equal(overlay.documentos[1].impSaldoAnt, 700);
  assert.equal(overlay.documentos[1].impPagado, 650);
  assert.equal(overlay.operaciones[10].monto, 650);
  assert.equal(overlay.operaciones[10].nomBancoOrdExt, "Banco C");
  assert.equal(deshacer(estado).ok, true, "un solo deshacer revierte la tabla entera");
  assert.equal(overlay.documentos[1], undefined);
  assert.equal(overlay.operaciones[10], undefined);
});
