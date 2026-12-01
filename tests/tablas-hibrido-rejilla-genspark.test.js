// G1 — Rejilla editable tipo Genspark dentro de Detalle.
//
// Motor puro (src/tablas-hibrido/pagos/rejilla.js), modelo efectivo,
// ida y vuelta del borrador con ediciones y modo, render de Detalle
// con la rejilla y modo Híbrido/IA de Nora.
//
// Los datos de prueba son literales (no del video): tres documentos
// con saldos redondos, uno de ellos incoherente en el XML (insoluto
// 999 frente a 500 − 100 = 400) para fijar que el modelo efectivo
// conserva el insoluto del XML donde no hay edición.

import test from "node:test";
import assert from "node:assert/strict";
import {
  aplicarBarraFormulas,
  cancelarEdicion,
  celdasEnRango,
  confirmarEdicion,
  contarEdicionesInvalidas,
  crearEstadoRejilla,
  deshacer,
  direccionCelda,
  etiquetaRango,
  fijarSeleccion,
  iniciarEdicion,
  limpiarSeleccion,
  copiarSeleccion,
  modeloEfectivoPagos,
  moverSeleccion,
  pegarTSV,
  puedeDeshacer,
  puedeRehacer,
  rehacer,
  rellenarAbajo,
  sincronizarFilasRejilla,
  valorEfectivoRejilla,
  COLUMNAS_REJILLA_PAGOS,
  REJILLA_MAX_HISTORIAL,
} from "../src/tablas-hibrido/pagos/rejilla.js";

function modeloFixture() {
  return {
    complementos: [{ id: 0, uuid: "comp-uuid-0" }],
    operaciones: [{ id: 0, complementoId: 0 }],
    documentos: [
      { id: 1, operacionId: 0, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600, estado: "con saldo" },
      { id: 2, operacionId: 0, idDocumento: "doc-2", serie: "A", folio: "1002", numParcialidad: 2, impSaldoAnt: 600, impPagado: 600, impSaldoInsoluto: 0, estado: "liquidado" },
      { id: 3, operacionId: 0, idDocumento: "doc-3", serie: "A", folio: "1003", numParcialidad: 3, impSaldoAnt: 500, impPagado: 100, impSaldoInsoluto: 999, estado: "con saldo" },
    ],
  };
}

// Valores que muestra la rejilla, por fila y columna (A–G): los que
// leería quien renderiza (efectivos, o el texto crudo si hay edición).
const VALORES = [
  ["A-1001", "comp-uuid-0", "1", "1000", "400", "600", "con saldo"],
  ["A-1002", "comp-uuid-0", "2", "600", "600", "0", "liquidado"],
  ["A-1003", "comp-uuid-0", "3", "500", "100", "999", "con saldo"],
];

function estadoFixture() {
  const estado = crearEstadoRejilla({ idsFila: [1, 2, 3] });
  return estado;
}

function leerValor(fila, columna) {
  return VALORES[fila]?.[columna] ?? "";
}

// --- Direcciones A1 -------------------------------------------------------

test("rejilla: las direcciones A1 empiezan en la fila 2 (la 1 es el encabezado)", () => {
  assert.equal(direccionCelda(0, 0), "A2");
  assert.equal(direccionCelda(0, 3), "D2");
  assert.equal(direccionCelda(2, 6), "G4");
  assert.equal(etiquetaRango({ r1: 0, c1: 3, r2: 0, c2: 3 }), "D2");
  assert.equal(etiquetaRango({ r1: 0, c1: 3, r2: 1, c2: 4 }), "D2:E3");
  assert.equal(etiquetaRango({ r1: 1, c1: 4, r2: 0, c2: 3 }), "D2:E3", "el rango se normaliza aunque venga invertido");
  assert.equal(celdasEnRango({ r1: 0, c1: 3, r2: 1, c2: 4 }), 4);
  assert.equal(celdasEnRango({ r1: 0, c1: 0, r2: 0, c2: 0 }), 1);
  assert.equal(COLUMNAS_REJILLA_PAGOS.length, 7, "las 7 columnas reales A–G");
  assert.deepEqual(COLUMNAS_REJILLA_PAGOS.filter((col) => col.editable).map((col) => col.letra), ["D", "E"]);
});

// --- Selección y navegación ----------------------------------------------

test("rejilla: la selección se fija, se mueve con flechas y se recorta en los bordes", () => {
  const estado = estadoFixture();
  assert.deepEqual(estado.seleccion, { r1: 0, c1: 0, r2: 0, c2: 0 });
  assert.equal(fijarSeleccion(estado, 2, 6), true);
  assert.deepEqual(estado.seleccion, { r1: 2, c1: 6, r2: 2, c2: 6 });
  assert.equal(fijarSeleccion(estado, 9, 9), false, "fuera de la rejilla no hay cambio");
  assert.equal(moverSeleccion(estado, { dr: 1 }), false, "en la última fila, bajar no mueve");
  assert.equal(moverSeleccion(estado, { dr: -1, dc: -1 }), true);
  assert.deepEqual(estado.seleccion, { r1: 1, c1: 5, r2: 1, c2: 5 });
  assert.equal(moverSeleccion(estado, { dc: -9 }), true);
  assert.equal(estado.seleccion.c2, 0, "a la izquierda se recorta en la A");
  assert.equal(moverSeleccion(estado, { dr: -9 }), true);
  assert.equal(estado.seleccion.r2, 0, "arriba se recorta en la primera fila");
});

test("rejilla: con extender, el rango crece desde el ancla (shift)", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 0, 3);
  assert.equal(moverSeleccion(estado, { dr: 2, dc: 1, extender: true }), true);
  assert.deepEqual(estado.seleccion, { r1: 0, c1: 3, r2: 2, c2: 4 });
  assert.equal(etiquetaRango(estado.seleccion), "D2:E4");
  assert.equal(fijarSeleccion(estado, 1, 1, true), true, "shift + clic extiende desde el ancla");
  assert.deepEqual(estado.seleccion, { r1: 0, c1: 3, r2: 1, c2: 1 });
});

test("rejilla: sincronizar las filas recorta la selección y no toca el overlay", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 2, 4);
  iniciarEdicion(estado, 2, 4);
  confirmarEdicion(estado, "50", 100);
  assert.equal(estado.overlay.documentos[3].impPagado, "50");
  assert.equal(sincronizarFilasRejilla(estado, [1, 2]), true);
  assert.deepEqual(estado.idsFila, [1, 2]);
  assert.equal(estado.seleccion.r2, 1, "la selección se recorta a la rejilla nueva");
  assert.equal(estado.edicion, null, "la edición abierta fuera de la rejilla se cierra");
  assert.equal(estado.overlay.documentos[3].impPagado, "50", "el overlay sobrevive al filtro");
  assert.equal(sincronizarFilasRejilla(estado, [1, 2]), false, "sin cambio de filas no hay cambio");
});

// --- Edición y validación -------------------------------------------------

test("rejilla: solo D y E se editan; el resto (UUID, folio, fechas, insoluto, estado) no", () => {
  const estado = estadoFixture();
  assert.equal(iniciarEdicion(estado, 0, 3), true, "D es editable");
  assert.equal(cancelarEdicion(estado), true);
  assert.equal(iniciarEdicion(estado, 0, 4), true, "E es editable");
  assert.equal(cancelarEdicion(estado), true);
  for (const columna of [0, 1, 2, 5, 6]) {
    assert.equal(iniciarEdicion(estado, 0, columna), false, `la columna ${COLUMNAS_REJILLA_PAGOS[columna].letra} no es editable`);
  }
  assert.equal(iniciarEdicion(estado, 0, 3), true);
  assert.equal(iniciarEdicion(estado, 0, 4), false, "con una edición abierta no se abre otra");
});

test("rejilla: confirmar una edición válida escribe el overlay y entra en el historial", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 0, 4);
  iniciarEdicion(estado, 0, 4);
  const resultado = confirmarEdicion(estado, "450.50", 400);
  assert.deepEqual(resultado, { ok: true, valido: true, etiqueta: "Edición manual en E2" });
  assert.equal(estado.overlay.documentos[1].impPagado, "450.50");
  assert.equal(estado.deshacer.length, 1);
  assert.equal(estado.deshacer[0].etiqueta, "Edición manual en E2");
  assert.equal(estado.registro[0].etiqueta, "Edición");
  assert.match(estado.registro[0].texto, /E2 ahora vale/);
  assert.equal(estado.edicion, null);
});

test("rejilla: un importe no válido se guarda crudo, marca la celda y no entra en el modelo", () => {
  const estado = estadoFixture();
  iniciarEdicion(estado, 0, 3);
  const negativo = confirmarEdicion(estado, "-5", 1000);
  assert.equal(negativo.ok, true);
  assert.equal(negativo.valido, false);
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "-5", "lo escrito no se pierde");
  assert.equal(valorEfectivoRejilla(estado.overlay, 1, "impSaldoAnt", 1000), null);
  assert.equal(contarEdicionesInvalidas(estado.overlay), 1);
  iniciarEdicion(estado, 1, 4);
  confirmarEdicion(estado, "abc", 600);
  assert.equal(contarEdicionesInvalidas(estado.overlay), 2);
  const efectivo = modeloEfectivoPagos(modeloFixture(), estado.overlay);
  assert.equal(efectivo.documentos[0].impSaldoAnt, null);
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 600, "sin sumandos no se recalcula: queda el del XML");
});

test("rejilla: vacío significa sin valor, y repetir el mismo valor no toca el historial", () => {
  const estado = estadoFixture();
  iniciarEdicion(estado, 0, 4);
  confirmarEdicion(estado, "", 400);
  assert.equal(estado.overlay.documentos[1].impPagado, "");
  assert.equal(valorEfectivoRejilla(estado.overlay, 1, "impPagado", 400), null);
  assert.equal(estado.deshacer.length, 1);
  iniciarEdicion(estado, 0, 4);
  const sinCambio = confirmarEdicion(estado, "", null);
  assert.equal(sinCambio.ok, true);
  assert.equal(estado.deshacer.length, 1, "vaciar lo ya vacío no es un cambio");
  iniciarEdicion(estado, 1, 3);
  confirmarEdicion(estado, "600", 600);
  assert.equal(estado.deshacer.length, 1, "escribir el valor vigente no es un cambio");
});

test("rejilla: la barra de fórmulas confirma sobre la celda activa", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 1, 3);
  const resultado = aplicarBarraFormulas(estado, "700", 600);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.valido, true);
  assert.equal(estado.overlay.documentos[2].impSaldoAnt, "700");
  assert.equal(estado.deshacer[0].etiqueta, "Edición desde barra de fórmulas en D3");
  fijarSeleccion(estado, 1, 0);
  assert.deepEqual(aplicarBarraFormulas(estado, "x"), { ok: false, valido: false, etiqueta: "" });
});

// --- Deshacer / rehacer ---------------------------------------------------

test("rejilla: deshacer y rehacer comparten una sola pila con etiquetas", () => {
  const estado = estadoFixture();
  assert.equal(puedeDeshacer(estado), false);
  assert.equal(puedeRehacer(estado), false);
  assert.deepEqual(deshacer(estado), { ok: false, etiqueta: "" });
  iniciarEdicion(estado, 0, 4);
  confirmarEdicion(estado, "450", 400);
  iniciarEdicion(estado, 0, 3);
  confirmarEdicion(estado, "1100", 1000);
  assert.equal(estado.overlay.documentos[1].impPagado, "450");
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "1100");
  const undo = deshacer(estado);
  assert.deepEqual(undo, { ok: true, etiqueta: "Edición manual en D2" });
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, undefined, "el deshacer quita la última edición");
  assert.equal(estado.overlay.documentos[1].impPagado, "450", "la anterior sigue");
  assert.equal(puedeRehacer(estado), true);
  const redo = rehacer(estado);
  assert.deepEqual(redo, { ok: true, etiqueta: "Edición manual en D2" });
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "1100");
  assert.equal(puedeRehacer(estado), false);
  deshacer(estado);
  deshacer(estado);
  assert.deepEqual(estado.overlay.documentos, {}, "dos deshacer vacían el overlay");
  assert.equal(puedeDeshacer(estado), false);
});

test("rejilla: el historial tiene tope 60 y una edición nueva vacía el rehacer", () => {
  const estado = estadoFixture();
  for (let i = 0; i < 61; i += 1) {
    iniciarEdicion(estado, 0, 4);
    confirmarEdicion(estado, String(400 + i), 400 + i - 1);
  }
  assert.equal(estado.deshacer.length, REJILLA_MAX_HISTORIAL);
  deshacer(estado);
  assert.equal(puedeRehacer(estado), true);
  iniciarEdicion(estado, 0, 4);
  confirmarEdicion(estado, "999", 460);
  assert.equal(puedeRehacer(estado), false, "editar tras deshacer descarta el rehacer");
  assert.equal(estado.deshacer.length, REJILLA_MAX_HISTORIAL);
});

// --- TSV: copiar, cortar, pegar ------------------------------------------

test("rejilla: copiar TSV lleva la selección entera, incluidas las columnas de solo lectura", () => {
  const estado = estadoFixture();
  estado.seleccion = { r1: 0, c1: 0, r2: 1, c2: 4 };
  const tsv = copiarSeleccion(estado, leerValor);
  assert.equal(tsv, "A-1001\tcomp-uuid-0\t1\t1000\t400\nA-1002\tcomp-uuid-0\t2\t600\t600");
  assert.equal(estado.portapapeles, tsv);
  assert.equal(estado.deshacer.length, 0, "copiar no toca el historial");
});

test("rejilla: cortar borra solo las celdas editables y entra en el historial", () => {
  const estado = estadoFixture();
  estado.seleccion = { r1: 0, c1: 0, r2: 0, c2: 6 };
  const tsv = copiarSeleccion(estado, leerValor, { cortar: true });
  assert.equal(tsv, "A-1001\tcomp-uuid-0\t1\t1000\t400\t600\tcon saldo");
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "");
  assert.equal(estado.overlay.documentos[1].impPagado, "");
  assert.equal(estado.deshacer[0].etiqueta, "Cortar A2:G2");
  assert.equal(deshacerRestaurado(estado), true);
  function deshacerRestaurado(s) {
    deshacer(s);
    return s.overlay.documentos[1] === undefined;
  }
});

test("rejilla: pegar TSV escribe solo en D y E, desde la celda activa, y crece la selección", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 1, 3);
  const resultado = pegarTSV(estado, "700\t650\n800\t750");
  assert.deepEqual(resultado, { ok: true, celdas: 4 });
  assert.equal(estado.overlay.documentos[2].impSaldoAnt, "700");
  assert.equal(estado.overlay.documentos[2].impPagado, "650");
  assert.equal(estado.overlay.documentos[3].impSaldoAnt, "800");
  assert.equal(estado.overlay.documentos[3].impPagado, "750");
  assert.deepEqual(estado.seleccion, { r1: 1, c1: 3, r2: 2, c2: 4 });
  assert.equal(estado.deshacer[0].etiqueta, "Pegar en D3");
});

test("rejilla: pegar salta las columnas de solo lectura sin desplazar el resto", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 0, 0);
  const resultado = pegarTSV(estado, "X\tY\tZ\t111\t222");
  assert.deepEqual(resultado, { ok: true, celdas: 2 });
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "111", "la cuarta columna del TSV cae en D");
  assert.equal(estado.overlay.documentos[1].impPagado, "222", "la quinta cae en E");
  assert.equal(estado.overlay.documentos[1].factura, undefined, "la factura no se pega");
});

test("rejilla: pegar fuera de la rejilla se recorta y pegar vacío no hace nada", () => {
  const estado = estadoFixture();
  fijarSeleccion(estado, 2, 4);
  const resultado = pegarTSV(estado, "1\t2\n3\t4\n5\t6");
  assert.equal(resultado.celdas, 1, "solo cabe la primera fila: no se crean filas");
  assert.equal(estado.overlay.documentos[3].impPagado, "1");
  assert.deepEqual(pegarTSV(estado, ""), { ok: false, celdas: 0 });
  assert.deepEqual(pegarTSV(estado, "\n\n"), { ok: false, celdas: 0 });
});

// --- Rellenar y limpiar ----------------------------------------------------

test("rejilla: rellenar hacia abajo copia la primera fila a las demás, solo en D y E", () => {
  const estado = estadoFixture();
  estado.seleccion = { r1: 0, c1: 0, r2: 2, c2: 6 };
  const resultado = rellenarAbajo(estado, leerValor);
  assert.deepEqual(resultado, { ok: true, celdas: 4 });
  assert.equal(estado.overlay.documentos[2].impSaldoAnt, "1000");
  assert.equal(estado.overlay.documentos[2].impPagado, "400");
  assert.equal(estado.overlay.documentos[3].impSaldoAnt, "1000");
  assert.equal(estado.overlay.documentos[3].impPagado, "400");
  assert.equal(estado.deshacer[0].etiqueta, "Rellenar hacia abajo A2:G4");
  const unaFila = estadoFixture();
  unaFila.seleccion = { r1: 0, c1: 3, r2: 0, c2: 4 };
  assert.deepEqual(rellenarAbajo(unaFila, leerValor), { ok: false, celdas: 0 });
});

test("rejilla: limpiar borra las editables de la selección y deja las demás", () => {
  const estado = estadoFixture();
  estado.seleccion = { r1: 0, c1: 3, r2: 1, c2: 4 };
  const resultado = limpiarSeleccion(estado, leerValor);
  assert.deepEqual(resultado, { ok: true, celdas: 4 });
  assert.equal(estado.overlay.documentos[1].impSaldoAnt, "");
  assert.equal(estado.overlay.documentos[2].impPagado, "");
  const vacio = estadoFixture();
  vacio.seleccion = { r1: 0, c1: 0, r2: 0, c2: 2 };
  assert.deepEqual(limpiarSeleccion(vacio, leerValor), { ok: false, celdas: 0 }, "sin celdas editables no hay cambio");
  const yaVacio = estadoFixture();
  yaVacio.seleccion = { r1: 0, c1: 3, r2: 0, c2: 3 };
  assert.deepEqual(limpiarSeleccion(yaVacio, () => ""), { ok: false, celdas: 0 }, "una celda ya vacía no genera historial");
});

// --- Modelo efectivo -------------------------------------------------------

test("modeloEfectivo: sin ediciones, el modelo efectivo es el cargado", () => {
  const modelo = modeloFixture();
  assert.equal(modeloEfectivoPagos(modelo, { documentos: {}, operaciones: {} }), modelo);
  assert.equal(modeloEfectivoPagos(modelo, null), modelo);
  assert.equal(modeloEfectivoPagos(null, {}), null);
});

test("modeloEfectivo: una edición recalcula el insoluto y re-deriva el estado", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: { 1: { impPagado: "1000" } }, operaciones: {} });
  assert.notEqual(efectivo, modelo, "el modelo efectivo es una copia");
  assert.equal(modelo.documentos[0].impPagado, 400, "el cargado no se toca");
  assert.equal(modelo.documentos[0].impSaldoInsoluto, 600, "el cargado no se toca");
  assert.equal(efectivo.documentos[0].impPagado, 1000);
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 0, "1000 − 1000 = 0");
  assert.equal(efectivo.documentos[0].estado, "liquidado", "el estado se re-deriva del insoluto efectivo");
  assert.equal(efectivo.documentos[1], modelo.documentos[1], "los documentos sin edición son los mismos");
  assert.equal(efectivo.operaciones, modelo.operaciones);
  assert.equal(efectivo.complementos, modelo.complementos);
});

test("modeloEfectivo: editar el saldo anterior recalcula con redondeo a dos decimales", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: { 2: { impSaldoAnt: "600.005" } }, operaciones: {} });
  assert.equal(efectivo.documentos[1].impSaldoAnt, 600.005);
  assert.equal(efectivo.documentos[1].impSaldoInsoluto, 0.01, "600.005 − 600 = 0.005 → 0.01");
});

test("modeloEfectivo: el documento incoherente del XML conserva su insoluto mientras no se edite", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: { 1: { impPagado: "400" } }, operaciones: {} });
  assert.equal(efectivo.documentos[2].impSaldoInsoluto, 999, "sin edición en esa fila, el XML manda");
  assert.equal(efectivo.documentos[2].estado, "con saldo");
  const editado = modeloEfectivoPagos(modelo, { documentos: { 3: { impPagado: "100" } }, operaciones: {} });
  assert.equal(editado.documentos[2].impSaldoInsoluto, 400, "al editarlo, el insoluto se recalcula y V2 ya no lo marca");
});

test("modeloEfectivo: una edición no válida deja el campo en null y conserva el insoluto", () => {
  const modelo = modeloFixture();
  const efectivo = modeloEfectivoPagos(modelo, { documentos: { 1: { impSaldoAnt: "abc" } }, operaciones: {} });
  assert.equal(efectivo.documentos[0].impSaldoAnt, null);
  assert.equal(efectivo.documentos[0].impSaldoInsoluto, 600, "sin sumandos no se recalcula");
  assert.equal(efectivo.documentos[0].estado, "con saldo");
});

// --- Borrador: ediciones y modo ------------------------------------------

import {
  loadTablasHibridoSession,
  pickPagosDraftState,
  saveTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";

function almacenamientoFake() {
  const datos = new Map();
  return {
    getItem: (clave) => (datos.has(clave) ? datos.get(clave) : null),
    setItem: (clave, valor) => { datos.set(clave, String(valor)); },
    removeItem: (clave) => { datos.delete(clave); },
  };
}

test("borrador: pickPagosDraftState guarda el overlay y el modo, saneados", () => {
  const picked = pickPagosDraftState({
    sesion: { id: "sesion-1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" },
    ediciones: {
      documentos: { 1: { impPagado: "450.50", impSaldoAnt: "1000", uuid: "no-debe-pasar" }, 2: { impPagado: "-5" } },
      operaciones: { 7: { monto: "100", nomBancoOrdExt: "Banco X", folio: "no-debe-pasar" } },
    },
    modo: "ia",
  });
  // G3 — El overlay lleva además los conjuntos de Nora (pins y
  // marcas): el saneado los devuelve vacíos cuando no vienen.
  assert.deepEqual(picked.ediciones, {
    documentos: { 1: { impPagado: "450.50", impSaldoAnt: "1000" }, 2: { impPagado: "-5" } },
    operaciones: { 7: { monto: "100", nomBancoOrdExt: "Banco X" } },
    insolutosRecalculados: [],
    marcas: { documentos: [], operaciones: [] },
  });
  assert.equal(picked.modo, "ia");
});

test("borrador: un borrador viejo sin ediciones ni modo da overlay vacío e híbrido", () => {
  const picked = pickPagosDraftState({ sesion: null, sesiones: {} });
  assert.deepEqual(picked.ediciones, { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } });
  assert.equal(picked.modo, "hibrido");
  assert.equal(pickPagosDraftState({ modo: "otro" }).modo, "hibrido", "un modo desconocido cae a híbrido");
  assert.equal(pickPagosDraftState(null), null);
});

test("borrador: el saneado descarta valores no textuales y recorta textos largos", () => {
  const picked = pickPagosDraftState({
    ediciones: {
      documentos: { 1: { impPagado: { numero: 5 }, impSaldoAnt: "x".repeat(100) }, 2: { impPagado: 450 } },
      operaciones: { 3: { nomBancoOrdExt: "b".repeat(300) } },
    },
  });
  assert.deepEqual(picked.ediciones.documentos, { 1: { impSaldoAnt: "x".repeat(40) }, 2: { impPagado: "450" } });
  assert.equal(picked.ediciones.operaciones[3].nomBancoOrdExt.length, 200);
});

test("borrador: el overlay y el modo sobreviven a guardar y cargar el borrador", () => {
  const storage = almacenamientoFake();
  const ediciones = { documentos: { 1: { impPagado: "450.50" } }, operaciones: {} };
  const guardado = saveTablasHibridoSession(storage, {
    template: "vacia",
    columns: [],
    period: "all",
    clientId: "",
    pagos: { sesion: null, sesiones: {}, pestana: "detalle", filtro: "todas", operacionDetalle: null, validacionesActivas: undefined, carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" }, ediciones, modo: "ia" },
  });
  assert.equal(guardado, true);
  const cargado = loadTablasHibridoSession(storage);
  assert.deepEqual(cargado.pagos.ediciones, { ...ediciones, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } });
  assert.equal(cargado.pagos.modo, "ia");
});

// --- Render de Detalle con la rejilla --------------------------------------

import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { computeValidationsPagos } from "../src/tablas-hibrido/pagos/core/validations.js";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarModoNoraPagos,
  contenidoRejillaVentanaPagos,
  etiquetaModeloIa,
  renderContenidoPestanaPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  responderNoraLocal,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { crearEstadoRejillaFlotante } from "../src/tablas-hibrido/pagos/views/rejilla-flotante.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

async function modeloZipFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

// Dos documentos coherentes: V2 y V3 limpios. V3 agrupa por
// IdDocumento (una factura, varias parcialidades): los dos son la
// misma factura, parcialidad 1 y 2, y el segundo saldo anterior
// continúa el insoluto del primero.
function modeloLimpio() {
  return {
    complementos: [{ id: 0, uuid: "comp-uuid-0" }],
    operaciones: [{ id: 0, complementoId: 0 }],
    documentos: [
      { id: 1, operacionId: 0, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 1, impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 600, estado: "con saldo" },
      { id: 2, operacionId: 0, idDocumento: "doc-1", serie: "A", folio: "1001", numParcialidad: 2, impSaldoAnt: 600, impPagado: 600, impSaldoInsoluto: 0, estado: "liquidado" },
    ],
  };
}

function renderDetalle(modelo, ediciones = { documentos: {}, operaciones: {} }) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosEdicionesRejilla = ediciones;
  try {
    const args = {
      pestana: "detalle",
      breadcrumb: breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" }),
      carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
    };
    // F2 — La rejilla ya no va incrustada en la pestaña: el ayudante
    // dibuja la pestaña y la rejilla de la ventana flotante, como
    // las ve el usuario con la ventana abierta.
    return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
  } finally {
    resetTablasHibridoWorkspace();
  }
}

test("render: Detalle es la rejilla con toolbar, barra de fórmulas y las 7 columnas A–G", () => {
  const html = renderDetalle(modeloFixture());
  for (const boton of ["data-th-rejilla-deshacer", "data-th-rejilla-rehacer", "data-th-rejilla-cortar", "data-th-rejilla-copiar", "data-th-rejilla-pegar", "data-th-rejilla-limpiar", "data-th-rejilla-rellenar", "data-th-rejilla-pantalla", "data-th-rejilla-enviar-nora"]) {
    assert.ok(html.includes(boton), `el toolbar trae ${boton}`);
  }
  assert.ok(html.includes("data-th-rejilla-fx"), "la barra de fórmulas está");
  assert.ok(html.includes(">A2<"), "el namebox muestra la celda activa A2");
  for (const titulo of ["Factura", "Complemento", "Parcialidad", "Saldo anterior", "Importe pagado", "Saldo insoluto", "Estado"]) {
    assert.ok(html.includes(titulo), `la columna ${titulo} está`);
  }
  assert.ok(html.includes("data-th-pagos-detalle"), "la tabla conserva el marcador de Detalle");
  assert.ok(html.includes("doc-1 (A-1001)"), "la fila muestra la factura con su serie y folio");
  assert.ok(html.includes("comp-uuid-0"), "la fila muestra el complemento");
  assert.ok(html.includes("$1,000.00"), "los importes sin editar se muestran con formato de moneda");
});

test("render: una edición se ve en la rejilla, recalcula el insoluto y marca la celda", () => {
  const html = renderDetalle(modeloFixture(), { documentos: { 2: { impPagado: 500 } }, operaciones: {} });
  assert.ok(html.includes("is-editada"), "la celda editada queda marcada");
  assert.match(html, /<td[^>]*>500<\/td>/, "el importe pagado muestra el valor crudo editado");
  assert.ok(html.includes("$100.00"), "el insoluto se recalcula: 600 − 500 = 100");
  assert.ok(html.includes("con saldo"), "el estado se re-deriva: el documento deja de estar liquidado");
  assert.ok(html.includes("$1,699.00"), "la franja suma el insoluto efectivo (600 + 100 + 999)");
});

test("render: un importe no válido marca la celda y no entra en el modelo", () => {
  const html = renderDetalle(modeloFixture(), { documentos: { 1: { impPagado: "abc" } }, operaciones: {} });
  assert.ok(html.includes("is-invalida"), "la celda no válida queda marcada");
  assert.match(html, /<td[^>]*>abc<\/td>/, "la celda muestra el texto crudo");
  assert.ok(html.includes("$600.00"), "el insoluto conserva el del XML mientras la edición no es válida");
  assert.ok(html.includes("Con observaciones V1–V8"), "la píldora marca observaciones por la celda no válida");
  assert.ok(html.includes("1 celda con importe no válido"), "la franja cuenta la celda no válida");
});

test("render: la píldora dice Lista para exportar sin incidencias y Con observaciones con V2", () => {
  assert.ok(renderDetalle(modeloLimpio()).includes("Lista para exportar"), "el modelo limpio está listo");
  assert.ok(renderDetalle(modeloFixture()).includes("Con observaciones V1–V8"), "el incoherente del XML tiene observaciones");
});

test("render: la franja resume operaciones, total pagado e insoluto", () => {
  const html = renderDetalle(modeloLimpio());
  assert.ok(html.includes("Operaciones: <b>2</b>"), "dos documentos visibles");
  assert.ok(html.includes("Total pagado: <b>$1,000.00</b>"), "total pagado 400 + 600");
  assert.ok(html.includes("Saldo insoluto: <b>$600.00</b>"), "saldo insoluto 600 + 0");
  assert.ok(html.includes("Validaciones V1–V8 sin observaciones"), "sin incidencias");
});

test("validaciones: editar el saldo anterior rompe V3 y V2 no marca el documento editado", () => {
  const ediciones = { documentos: { 1: { impSaldoAnt: 900 } }, operaciones: {} };
  const efectivo = modeloEfectivoPagos(modeloLimpio(), ediciones);
  const lista = computeValidationsPagos(efectivo);
  assert.equal(lista.reglas[1].conError, 0, "V2 no marca el editado: su insoluto ES 900 − 400");
  assert.equal(lista.reglas[2].conError, 1, "V3 marca la continuidad rota: el segundo saldo anterior ya no es 500");
  const html = renderDetalle(modeloLimpio(), ediciones);
  assert.ok(html.includes("data-th-pagos-validacion-v3"), "el bloque de V3 se ve junto a la rejilla");
  assert.ok(html.includes("doc-1 (A-1001): saldo anterior $600.00"), "el bloque de V3 nombra el documento afectado con su saldo anterior");
});

// --- Modo Híbrido / IA -----------------------------------------------------

test("modo: cambiarModoNoraPagos cambia entre híbrido e IA y solo acepta esos dos", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(tablasHibridoState.pagosModoNora, "hibrido", "híbrido por defecto");
    assert.equal(cambiarModoNoraPagos("ia"), true);
    assert.equal(tablasHibridoState.pagosModoNora, "ia");
    assert.equal(cambiarModoNoraPagos("ia"), false, "repetir el modo activo no cambia nada");
    assert.equal(cambiarModoNoraPagos("otro"), false, "un modo desconocido no se acepta");
    assert.equal(tablasHibridoState.pagosModoNora, "ia", "el modo desconocido no mueve el activo");
    assert.equal(cambiarModoNoraPagos("hibrido"), true);
    assert.equal(tablasHibridoState.pagosModoNora, "hibrido");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("modo: etiquetaModeloIa etiqueta proveedor y modelo tal cual están configurados", () => {
  assert.equal(etiquetaModeloIa({ proveedor: "OpenAI", modelo: "openai/gpt-4.1-mini", estado: "unapproved" }), "OpenAI · openai/gpt-4.1-mini");
  assert.equal(etiquetaModeloIa(null), "");
  assert.equal(etiquetaModeloIa({}), "");
  assert.equal(etiquetaModeloIa({ modelo: "openai/gpt-4.1-mini" }), "openai/gpt-4.1-mini");
});

test("modo híbrido: una pregunta de Pagos se resuelve con el tutor local y no sugiere IA", async () => {
  const modelo = await modeloZipFixture();
  const resultado = responderNoraLocal("¿qué facturas quedan con saldo?", { modelo, rfc: "AAA010101AAA", sesion: "Prueba Paso 8" });
  assert.ok(resultado.texto.length > 0, "el tutor local responde");
  assert.notEqual(resultado.intent, "desconocido", "la pregunta está en su ámbito");
  assert.equal(resultado.sugerirIa, false, "resuelta no sugiere cambiar a IA");
});

test("modo híbrido: una pregunta fuera de ámbito da desconocido y sugiere IA", async () => {
  const modelo = await modeloZipFixture();
  const resultado = responderNoraLocal("¿qué significa la palabra serendipia?", { modelo, rfc: "AAA010101AAA", sesion: "Prueba Paso 8" });
  assert.equal(resultado.intent, "desconocido", "la señal de rechazo es el intent desconocido");
  assert.equal(resultado.sugerirIa, true, "sin resolver, sugiere cambiar a IA");
});

test("modo híbrido: una pregunta de límite se niega sin sugerir IA", async () => {
  const modelo = await modeloZipFixture();
  const resultado = responderNoraLocal("¿me puedes dar terapia para mi ansiedad?", { modelo, rfc: "AAA010101AAA", sesion: "Prueba Paso 8" });
  assert.equal(resultado.intent, "limite", "el límite es una negativa programada, no incapacidad");
  assert.equal(resultado.sugerirIa, false, "una negativa por política no sugiere IA");
});

// --- propose() y el panel único --------------------------------------------

class FakeForm {
  closest(selector) {
    if (selector === "[data-th-nora-form]") return this;
    return null;
  }
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

function enviarPregunta(host, pregunta) {
  host.querySelector = (selector) => (selector === "[data-th-nora-input]" ? { value: pregunta } : null);
  globalThis.Element = FakeForm;
  try {
    host.handlers.submit({ target: new FakeForm(), preventDefault: () => {} });
  } finally {
    delete globalThis.Element;
  }
}

test("modo híbrido: propose responde con el tutor local y nunca llama a onAssistantSend", async () => {
  const modelo = await modeloZipFixture();
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
  tablasHibridoState.pagosSesion = { id: "s1", nombre: "Prueba Paso 8", tipo: "sesion", rfc: "AAA010101AAA" };
  const host = fakeHost();
  const enviados = [];
  const dispose = bindTablasHibridoWorkspace(host, {
    onAssistantSend: (message) => { enviados.push(message); },
    onUpdate: () => {},
  });
  try {
    assert.equal(tablasHibridoState.pagosModoNora, "hibrido", "el modo por defecto es híbrido");
    enviarPregunta(host, "¿qué facturas quedan con saldo?");
    assert.equal(enviados.length, 0, "en híbrido no se llama a la ruta remota");
    assert.equal(tablasHibridoState.assistant.messages.length, 2, "la pregunta y la respuesta local quedan en el panel");
    assert.equal(tablasHibridoState.assistant.messages[0].role, "user");
    assert.equal(tablasHibridoState.assistant.messages[1].role, "assistant");
    assert.equal(tablasHibridoState.pagosSugerenciaIa, null, "resuelta no deja sugerencia");
  } finally {
    dispose();
    resetTablasHibridoWorkspace();
  }
});

test("modo híbrido: ante el rechazo local, propose deja la sugerencia de cambiar a IA", async () => {
  const modelo = await modeloZipFixture();
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
  const host = fakeHost();
  const enviados = [];
  const dispose = bindTablasHibridoWorkspace(host, {
    onAssistantSend: (message) => { enviados.push(message); },
    onUpdate: () => {},
  });
  try {
    enviarPregunta(host, "¿qué significa la palabra serendipia?");
    assert.equal(enviados.length, 0, "la sugerencia no cambia de modo sola");
    assert.deepEqual(tablasHibridoState.pagosSugerenciaIa, { pregunta: "¿qué significa la palabra serendipia?" });
    assert.equal(tablasHibridoState.pagosModoNora, "hibrido", "el modo no cambia automáticamente");
  } finally {
    dispose();
    resetTablasHibridoWorkspace();
  }
});

test("modo IA: propose sí va por onAssistantSend con la pregunta tal cual", async () => {
  const modelo = await modeloZipFixture();
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" };
  cambiarModoNoraPagos("ia");
  const host = fakeHost();
  const enviados = [];
  const dispose = bindTablasHibridoWorkspace(host, {
    onAssistantSend: (message) => { enviados.push(message); },
    onUpdate: () => {},
  });
  try {
    enviarPregunta(host, "¿qué facturas quedan con saldo?");
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0], "¿qué facturas quedan con saldo?");
  } finally {
    dispose();
    resetTablasHibridoWorkspace();
  }
});

test("panel único: en Detalle con carga y la ventana abierta, el panel de Nora se pinta una sola vez en la ventana junto a la rejilla", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "AAA010101AAA";
    tablasHibridoState.pagosSesion = { id: "s1", nombre: "Cobranza enero", tipo: "sesion", rfc: "AAA010101AAA" };
    tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo: modeloFixture(), errores: [], error: "" };
    tablasHibridoState.pagosPestana = "detalle";
    tablasHibridoState.pagosRejillaFlotante = crearEstadoRejillaFlotante();
    const html = renderTablasHibridoWorkspace({
      usuario: "manuel",
      profiles: [{ id: "AAA010101AAA", name: "Comercial Ficticia", rfc: "AAA010101AAA", regimen: "" }],
      selectedProfileId: "AAA010101AAA",
    });
    assert.equal((html.match(/data-th-nora-form/g) || []).length, 1, "un solo formulario de Nora en todo el workspace");
    assert.ok(html.includes(`class="th-rejilla-flotante"`), "la ventana flotante acoge rejilla y Nora");
    assert.ok(html.includes("Selección actual"), "la tarjeta de selección se ve con la rejilla montada");
    assert.ok(html.includes("Híbrido"), "el selector de modo está en la cabecera del panel");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("panel único: en Detalle sin carga, el panel queda en su sitio de siempre", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosPestana = "detalle";
    const html = renderTablasHibridoWorkspace({});
    assert.equal((html.match(/data-th-nora-form/g) || []).length, 1, "un solo formulario de Nora también sin carga");
    assert.ok(!html.includes("th-pagos-detalle-layout"), "sin rejilla no hay layout de Detalle");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
