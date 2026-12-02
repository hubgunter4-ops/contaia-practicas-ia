// Fase 4, Paso 11 — Ventana flotante con Excel.
//
// La ventana es un borrador en memoria sobre el modelo cargado:
// nunca toca el modelo, la sesión ni la base. Los números
// esperados se leen SIEMPRE de `pagos-demo.esperado.json`, nunca se
// escriben a mano. La descarga se verifica con SheetJS de verdad:
// se escribe el libro y se vuelve a leer, como lo abriría Excel.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import XLSX from "xlsx";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import { buildTablasHibridoWorkbookDownload } from "../src/tablas-hibrido/excel.js";
import {
  abrirExcelModal,
  cambiarHojaExcelModal,
  cambiarModoEdicionExcelModal,
  cambiarSeleccionHojaExcelModal,
  cambiarSeleccionTemaExcelModal,
  cancelarCerrarExcelModal,
  confirmarCerrarExcelModal,
  construirEspecificacionDescargaExcelModal,
  crearEstadoExcelModal,
  desmarcarTodoExcelModal,
  editarCeldaExcelModal,
  estadoBotonExcelModal,
  estadoDescargaExcelModal,
  filasDetalleExcelModal,
  filasRegistroExcelModal,
  hayEdicionesExcelModal,
  insolutoMostradoExcelModal,
  marcarTodoExcelModal,
  nombreArchivoExcelModal,
  pedirCerrarExcelModal,
  quitarSaltoExcelModal,
  reescribirFormulaExcelModal,
  renderBotonExcelModal,
  renderExcelModal,
  restablecerEdicionesExcelModal,
  saltoDetalleExcelModal,
  saltoRegistroExcelModal,
  seleccionEfectivaExcelModal,
} from "../src/tablas-hibrido/pagos/views/excel-modal.js";
import {
  bindTablasHibridoWorkspace,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  crearSesionPagos,
  renderContenidoPestanaPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { modeloEfectivoPagos } from "../src/tablas-hibrido/pagos/rejilla.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  return buildPagosModel(parsePagosLote(files));
}

function configEfectiva() {
  return { ...PAGOS_DEFAULTS };
}

// El fixture no trae duplicados: se clona un complemento con su
// mismo UUID (mismo patrón que el test del workbook).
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

function hojaPorNombre(spec, nombre) {
  return spec.sheets.find((hoja) => hoja.name === nombre);
}

function formulasDeLaHoja(hoja) {
  const formulas = [];
  hoja.rows.forEach((fila, indiceFila) => {
    fila.forEach((celda, indiceColumna) => {
      if (celda && typeof celda === "object" && typeof celda.f === "string") {
        formulas.push({ fila: indiceFila + 1, columna: indiceColumna + 1, f: celda.f });
      }
    });
  });
  return formulas;
}

function conRfc() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = "AAA010101AAA";
  return {
    usuario: "Manuel",
    clientId: "AAA010101AAA",
    profiles: [{ id: "AAA010101AAA", name: "Empresa ejemplo", rfc: "AAA010101AAA" }],
  };
}

function conSesion() {
  const ctx = conRfc();
  const sesion = crearSesionPagos("Cobranza enero");
  assert.equal(sesion.ok, true);
  return ctx;
}

async function conCarga() {
  const ctx = conSesion();
  const modelo = await cargarZipPagos(new File([ZIP_BYTES], "pagos-demo.zip", { type: "application/zip" }), {});
  assert.ok(modelo, "la carga del fixture funciona");
  return ctx;
}

function breadcrumbCompleto() {
  return { completo: true, motivo: "" };
}

function cargaDelFixture(modelo) {
  return { estado: "lista", procesados: ESPERADO.complementos, total: ESPERADO.complementos, modelo, errores: [], error: "" };
}

// El bind se prueba con un host falso mínimo (mismo patrón que el
// test de resumen-vista): registra los listeners y dispara el
// evento con un objetivo falso. Node no tiene Element, así que el
// test lo define de forma temporal y lo restaura.
function hostFalso() {
  const listeners = {};
  return {
    listeners,
    querySelector: () => null,
    addEventListener: (type, handler) => {
      (listeners[type] ||= []).push(handler);
    },
    removeEventListener: () => {},
  };
}

function conElemento(fn) {
  const ElementPrevio = globalThis.Element;
  globalThis.Element = class Element {};
  try {
    return fn();
  } finally {
    if (ElementPrevio === undefined) delete globalThis.Element;
    else globalThis.Element = ElementPrevio;
  }
}

function objetivoConAtributo(atributo, valor, deshabilitado = false) {
  const boton = {
    disabled: deshabilitado,
    getAttribute: (nombre) => (nombre === atributo ? valor : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === `[${atributo}]` ? boton : null;
    }
  }
  return new Objetivo();
}

// ---------- Botón "Ver tabla en Excel" ----------

test("boton: aparece en Detalle y en Registro con carga, habilitado", async () => {
  const modelo = await modeloDelFixture();
  const carga = cargaDelFixture(modelo);
  for (const pestana of ["detalle", "registro"]) {
    const html = renderContenidoPestanaPagos({ pestana, breadcrumb: breadcrumbCompleto(), carga });
    assert.ok(html.includes(`data-th-pagos-excel-abrir`), `el botón aparece en ${pestana}`);
    assert.ok(!html.includes(`data-th-pagos-excel-abrir disabled`), `el botón está habilitado en ${pestana}`);
  }
});

test("boton: deshabilitado con su motivo sin sesión activa o sin carga, nunca oculto", async () => {
  const modelo = await modeloDelFixture();
  const carga = cargaDelFixture(modelo);
  const sinSesion = renderBotonExcelModal({ breadcrumb: { completo: false, motivo: "Elige un RFC o cliente y una sesión." }, carga });
  assert.ok(sinSesion.includes("disabled"), "sin sesión el botón está deshabilitado");
  assert.ok(sinSesion.includes("Ver tabla en Excel"), "sin sesión el botón se ve, no se oculta");
  assert.ok(sinSesion.includes("Elige un RFC o cliente y una sesión"), "sin sesión el botón dice el motivo");
  const sinCarga = renderBotonExcelModal({
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
  });
  assert.ok(sinCarga.includes("disabled"), "sin carga el botón está deshabilitado");
  assert.ok(sinCarga.includes("Sube un ZIP de complementos"), "sin carga el botón dice el motivo");
  const estado = estadoBotonExcelModal({ breadcrumb: breadcrumbCompleto(), carga });
  assert.equal(estado.habilitado, true, "con sesión y carga el botón está habilitado");
});

test("boton: deshabilitado cuando el ZIP no trae documentos", async () => {
  const modelo = await modeloDelFixture();
  const vacio = structuredClone(modelo);
  vacio.documentos = [];
  vacio.operaciones = [];
  const estado = estadoBotonExcelModal({ breadcrumb: breadcrumbCompleto(), carga: cargaDelFixture(vacio) });
  assert.equal(estado.habilitado, false, "sin documentos el botón no se habilita");
  assert.match(estado.motivo, /documentos relacionados/, "el motivo nombra los documentos");
});

// ---------- Diálogo ----------

test("modal: abre como diálogo con el selector Detalle/Registro y cambia de hoja", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const htmlDetalle = renderExcelModal(estado, { modelo });
  assert.ok(htmlDetalle.includes(`role="dialog"`), "la ventana es un diálogo");
  assert.ok(htmlDetalle.includes(`data-th-pagos-excel-hoja="detalle" aria-selected="true"`), "Detalle es la hoja activa");
  assert.ok(htmlDetalle.includes(`data-th-pagos-excel-tabla="detalle"`), "se dibuja la tabla Detalle");
  assert.ok(htmlDetalle.includes("Qué exportar"), "la sección Qué exportar está en la ventana");
  assert.ok(cambiarHojaExcelModal(estado, "registro"), "cambiar a Registro funciona");
  const htmlRegistro = renderExcelModal(estado, { modelo });
  assert.ok(htmlRegistro.includes(`data-th-pagos-excel-hoja="registro" aria-selected="true"`), "Registro es la hoja activa");
  assert.ok(htmlRegistro.includes(`data-th-pagos-excel-tabla="registro"`), "se dibuja la tabla Registro");
  assert.equal(cambiarHojaExcelModal(estado, "catalogo"), false, "una hoja desconocida no cambia nada");
});

test("modal: no se dibuja sin estado, sin apertura o sin modelo", async () => {
  const modelo = await modeloDelFixture();
  assert.equal(renderExcelModal(null, { modelo }), "", "sin estado no hay ventana");
  const cerrado = crearEstadoExcelModal();
  cerrado.abierto = false;
  assert.equal(renderExcelModal(cerrado, { modelo }), "", "cerrada no hay ventana");
  assert.equal(renderExcelModal(crearEstadoExcelModal(), { modelo: null }), "", "sin modelo no hay ventana");
});

test("modal: las tablas llevan encabezado de dos filas con los temas", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const htmlDetalle = renderExcelModal(estado, { modelo });
  assert.ok(htmlDetalle.includes(`<th colspan="4" scope="colgroup">Documento relacionado</th>`), "Detalle agrupa el tema factura");
  assert.ok(htmlDetalle.includes(`<th colspan="4" scope="colgroup">Complemento de pago</th>`), "Detalle agrupa el tema complemento");
  assert.ok(htmlDetalle.includes(`<th colspan="3" scope="colgroup">Saldos</th>`), "Detalle agrupa el tema saldos");
  assert.ok(htmlDetalle.includes(`<th colspan="3" scope="colgroup">Correlación</th>`), "Detalle agrupa el tema correlación");
  assert.ok(htmlDetalle.includes(`<th scope="col">Saldo insoluto</th>`), "Detalle nombra la columna insoluto");
  cambiarHojaExcelModal(estado, "registro");
  const htmlRegistro = renderExcelModal(estado, { modelo });
  assert.ok(htmlRegistro.includes(`<th colspan="4" scope="colgroup">Pago</th>`), "Registro agrupa el tema pago");
  assert.ok(htmlRegistro.includes(`<th colspan="3" scope="colgroup">Datos bancarios</th>`), "Registro agrupa el tema bancos");
  assert.ok(htmlRegistro.includes(`<th colspan="2" scope="colgroup">Correlación</th>`), "Registro agrupa el tema correlación");
});

test("modal: muestra el modelo conservado con contexto y correlación", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const { filas: filasDetalle, excluidos } = filasDetalleExcelModal(modelo, estado);
  assert.equal(filasDetalle.length, ESPERADO.documentos, "Detalle muestra los documentos del fixture");
  assert.equal(excluidos.length, 0, "el fixture no trae duplicados");
  const primera = filasDetalle[0];
  assert.equal(primera.factura, "A-1001", "la primera fila es A-1001");
  assert.equal(primera.complemento, "10000000-0000-4000-8000-000000000001", "la fila lleva el UUID del complemento");
  assert.equal(primera.rfcEmisor, "AAA010101AAA", "la fila lleva el RFC emisor");
  assert.equal(primera.pagoQueLoCubre.formaPago, "01", "la correlación dice la forma del pago que la cubre");
  assert.ok(Number.isFinite(primera.filaRegistro), "la correlación dice la fila en Registro");
  const { filas: filasRegistro } = filasRegistroExcelModal(modelo, estado);
  assert.equal(filasRegistro.length, ESPERADO.operaciones, "Registro muestra las operaciones del fixture");
  const conDocumentos = filasRegistro.find((fila) => fila.numDocumentos > 0);
  assert.ok(conDocumentos, "hay operaciones con documentos");
  assert.match(conDocumentos.documentos[0].factura, /^A-\d+$/, "la correlación lista la factura que paga");
  const html = renderExcelModal(estado, { modelo });
  assert.ok(html.includes("10000000-0000-4000-8000-000000000001"), "la ventana muestra el UUID del complemento");
  cambiarHojaExcelModal(estado, "registro");
  const htmlRegistro = renderExcelModal(estado, { modelo });
  assert.ok(htmlRegistro.includes("•••• 7890"), "la ventana enmascara la cuenta ordenante");
  assert.ok(!htmlRegistro.includes("1234567890"), "la ventana nunca muestra la cuenta completa");
});

test("modal: con un duplicado, la ventana avisa y no lista sus filas", async () => {
  const modelo = await duplicadoDelFixture();
  const estado = crearEstadoExcelModal();
  const { filas: filasDetalle, excluidos } = filasDetalleExcelModal(modelo, estado);
  assert.equal(excluidos.length, 1, "el duplicado queda excluido");
  assert.equal(filasDetalle.length, ESPERADO.documentos, "la copia duplicada no lista sus filas");
  const { filas: filasRegistro } = filasRegistroExcelModal(modelo, estado);
  assert.equal(filasRegistro.length, ESPERADO.operaciones, "la copia duplicada no lista sus operaciones");
  const html = renderExcelModal(estado, { modelo });
  assert.ok(html.includes("1 complemento duplicado excluido"), "la ventana avisa del duplicado excluido");
});

// ---------- Edición (borrador en memoria) ----------

test("modal: la tabla abre en solo lectura y Modificar habilita solo importes y texto libre", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const htmlLectura = renderExcelModal(estado, { modelo });
  assert.ok(!htmlLectura.includes("data-th-pagos-excel-editar"), "en solo lectura no hay campos editables");
  assert.ok(cambiarModoEdicionExcelModal(estado), "Modificar cambia el modo");
  const camposEditables = (html) =>
    [...html.matchAll(/data-th-pagos-excel-editar="([^"]+)"/g)].map((m) => m[1].split(":")[2]);
  const campos = [...camposEditables(renderExcelModal(estado, { modelo }))];
  cambiarHojaExcelModal(estado, "registro");
  campos.push(...camposEditables(renderExcelModal(estado, { modelo })));
  assert.ok(campos.length > 0, "en edición hay campos editables");
  assert.deepEqual(
    [...new Set(campos)].sort(),
    ["impPagado", "impSaldoAnt", "monto", "nomBancoOrdExt"],
    "solo importes y el banco son editables",
  );
  assert.ok(!campos.some((campo) => ["uuid", "folio", "fechaPago", "formaPago", "moneda"].includes(campo)), "UUID, folio, fechas y claves SAT nunca son editables");
});

test("editar: editar un importe recalcula el insoluto con la fórmula del catálogo", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const { filas } = filasDetalleExcelModal(modelo, estado);
  const fila = filas.find((item) => item.factura === "A-1001");
  assert.equal(fila.saldoAnterior, 683.45, "el saldo anterior cargado es el del fixture");
  assert.equal(fila.importePagado, 683.45, "el importe pagado cargado es el del fixture");
  assert.equal(insolutoMostradoExcelModal(fila, estado), 0, "sin editar, el insoluto es el del XML");
  assert.equal(editarCeldaExcelModal(estado, { hoja: "detalle", id: fila.id, campo: "impPagado", valor: "283.45" }).ok, true);
  const { filas: filasEditadas } = filasDetalleExcelModal(modelo, estado);
  const editada = filasEditadas.find((item) => item.factura === "A-1001");
  assert.equal(editada.importePagado, 283.45, "el borrador lleva el importe editado");
  assert.equal(insolutoMostradoExcelModal(editada, estado), 400, "el insoluto recalcula: 683.45 − 283.45 = 400.00");
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  const filaExcel = detalle.rows.find((row) => row[0] === "A-1001");
  assert.equal(filaExcel[9], 283.45, "la descarga lleva el importe editado");
  assert.deepEqual(filaExcel[10], { f: "I4-J4" }, "el insoluto de la descarga es la fórmula de resta sobre las celdas nuevas");
});

test("editar: un importe no válido marca la celda y bloquea la descarga", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  cambiarModoEdicionExcelModal(estado);
  assert.equal(editarCeldaExcelModal(estado, { hoja: "detalle", id: 0, campo: "impPagado", valor: "-5" }).ok, true, "el valor se guarda tal cual para no perder lo escrito");
  const descarga = estadoDescargaExcelModal(estado);
  assert.equal(descarga.habilitado, false, "con un importe no válido no se puede descargar");
  assert.match(descarga.motivo, /importe no válido/, "el motivo nombra el importe no válido");
  const html = renderExcelModal(estado, { modelo });
  assert.ok(html.includes(`data-th-pagos-excel-editar="detalle:0:impPagado" class="is-error"`), "la celda no válida queda marcada");
  assert.ok(html.includes(`data-th-pagos-excel-descargar disabled`), "el botón de descarga está deshabilitado");
  assert.throws(
    () => construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" }),
    /importe no válido/,
    "el constructor tampoco descarga con un importe no válido",
  );
});

test("editar: Restablecer restaura los valores cargados", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  assert.equal(restablecerEdicionesExcelModal(estado), false, "sin ediciones no hay nada que restablecer");
  editarCeldaExcelModal(estado, { hoja: "detalle", id: 0, campo: "impPagado", valor: "283.45" });
  editarCeldaExcelModal(estado, { hoja: "registro", id: 0, campo: "nomBancoOrdExt", valor: "Banco cambiado" });
  assert.equal(hayEdicionesExcelModal(estado), true, "hay ediciones");
  assert.equal(restablecerEdicionesExcelModal(estado), true, "Restablecer descarta el borrador");
  assert.equal(hayEdicionesExcelModal(estado), false, "después de restablecer no hay ediciones");
  const { filas } = filasDetalleExcelModal(modelo, estado);
  assert.equal(filas[0].importePagado, 683.45, "el importe vuelve al valor cargado");
  const { filas: filasRegistro } = filasRegistroExcelModal(modelo, estado);
  assert.equal(filasRegistro.find((fila) => fila.id === 0)?.banco, null, "el banco vuelve al valor cargado (la operación 0 no trae banco)");
});

test("editar: el modelo original queda intacto tras editar y descargar", async () => {
  const modelo = await modeloDelFixture();
  const antes = JSON.stringify(modelo);
  const estado = crearEstadoExcelModal();
  editarCeldaExcelModal(estado, { hoja: "detalle", id: 0, campo: "impPagado", valor: "283.45" });
  editarCeldaExcelModal(estado, { hoja: "registro", id: 0, campo: "monto", valor: "100" });
  editarCeldaExcelModal(estado, { hoja: "registro", id: 0, campo: "nomBancoOrdExt", valor: "Banco cambiado" });
  construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.equal(JSON.stringify(modelo), antes, "editar y descargar no mutan el modelo");
  assert.equal(modelo.documentos[0].impPagado, 683.45, "el documento cargado sigue con su importe");
  assert.equal(modelo.operaciones[0].monto, 683.45, "la operación cargada sigue con su monto");
});

test("editar: una celda no editable se rechaza", async () => {
  const estado = crearEstadoExcelModal();
  assert.equal(editarCeldaExcelModal(estado, { hoja: "detalle", id: 0, campo: "factura", valor: "B-9999" }).ok, false, "la factura no es editable");
  assert.equal(editarCeldaExcelModal(estado, { hoja: "registro", id: 0, campo: "fechaPago", valor: "2026-02-01" }).ok, false, "la fecha de pago no es editable");
  assert.equal(editarCeldaExcelModal(estado, { hoja: "registro", id: 0, campo: "formaPago", valor: "99" }).ok, false, "la clave SAT no es editable");
  assert.equal(hayEdicionesExcelModal(estado), false, "los rechazos no dejan borrador");
});

// ---------- Cerrar con ediciones ----------

test("cerrar: con ediciones sin guardar pide confirmación; confirmar descarta, cancelar sigue", async () => {
  const estado = crearEstadoExcelModal();
  assert.equal(pedirCerrarExcelModal(estado), true, "sin ediciones cierra de inmediato");
  assert.equal(estado.abierto, false, "la ventana queda cerrada");
  const conEdiciones = crearEstadoExcelModal();
  editarCeldaExcelModal(conEdiciones, { hoja: "detalle", id: 0, campo: "impPagado", valor: "100" });
  assert.equal(pedirCerrarExcelModal(conEdiciones), true, "con ediciones pide confirmación");
  assert.equal(conEdiciones.abierto, true, "con ediciones no se cierra todavía");
  assert.equal(conEdiciones.confirmarCierre, true, "la confirmación está en pantalla");
  assert.equal(cancelarCerrarExcelModal(conEdiciones), true, "cancelar vuelve a la ventana");
  assert.equal(conEdiciones.confirmarCierre, false, "la confirmación desaparece");
  assert.equal(conEdiciones.abierto, true, "tras cancelar la ventana sigue abierta");
  assert.equal(hayEdicionesExcelModal(conEdiciones), true, "tras cancelar las ediciones siguen");
  pedirCerrarExcelModal(conEdiciones);
  assert.equal(confirmarCerrarExcelModal(conEdiciones), true, "confirmar cierra");
  assert.equal(conEdiciones.abierto, false, "la ventana queda cerrada");
  assert.equal(hayEdicionesExcelModal(conEdiciones), false, "al cerrar, el borrador se descarta");
  assert.equal(abrirExcelModal(conEdiciones), true, "reabrir crea un estado fresco");
  assert.equal(hayEdicionesExcelModal(conEdiciones), false, "al reabrir no hay ediciones");
});

// ---------- "Qué exportar" ----------

test("exportar: por defecto todo marcado y la descarga se puede hacer", async () => {
  const estado = crearEstadoExcelModal();
  assert.deepEqual(seleccionEfectivaExcelModal(estado), {
    hojas: { resumen: true, detalle: true, registro: true },
    temas: {
      detalle: { factura: true, complemento: true, saldos: true, correlacion: true },
      registro: { complemento: true, pago: true, operacion: true, bancos: true, correlacion: true },
    },
  });
  assert.equal(estadoDescargaExcelModal(estado).habilitado, true, "con todo marcado se puede descargar");
});

test("exportar: con el Resumen marcado, sus fuentes quedan bloqueadas", async () => {
  const estado = crearEstadoExcelModal();
  assert.equal(cambiarSeleccionHojaExcelModal(estado, "detalle").ok, false, "el Resumen bloquea desmarcar Detalle");
  assert.equal(cambiarSeleccionHojaExcelModal(estado, "registro").ok, false, "el Resumen bloquea desmarcar Registro");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "detalle", "factura").ok, false, "el Resumen bloquea desmarcar el tema Factura (sus fórmulas cuentan sobre él)");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "detalle", "saldos").ok, false, "el Resumen bloquea desmarcar el tema Saldos (el insoluto es fórmula)");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "registro", "pago").ok, false, "el Resumen bloquea desmarcar el tema Pago (sus fórmulas suman sobre él)");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "detalle", "correlacion").ok, true, "el tema Correlación es libre: ninguna fórmula lo usa");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "registro", "bancos").ok, true, "el tema Bancos es libre");
  const html = renderExcelModal(estado, { modelo: await modeloDelFixture() });
  assert.ok(html.includes(`data-th-pagos-excel-exportar-hoja="detalle" checked disabled`), "la casilla bloqueada se dibuja marcada y deshabilitada");
  assert.ok(html.includes("El Resumen la necesita"), "la casilla bloqueada dice su motivo");
});

test("exportar: sin el Resumen, las hojas y los temas se pueden desmarcar", async () => {
  const estado = crearEstadoExcelModal();
  assert.equal(cambiarSeleccionHojaExcelModal(estado, "resumen").ok, true, "desmarcar el Resumen siempre se puede");
  assert.equal(cambiarSeleccionHojaExcelModal(estado, "registro").ok, true, "sin Resumen se puede desmarcar Registro");
  assert.equal(cambiarSeleccionTemaExcelModal(estado, "detalle", "factura").ok, true, "sin Resumen se puede desmarcar el tema Factura");
  const seleccion = seleccionEfectivaExcelModal(estado);
  assert.equal(seleccion.hojas.registro, false, "Registro queda desmarcado");
  assert.equal(seleccion.temas.detalle.factura, false, "el tema Factura queda desmarcado");
  assert.equal(estadoDescargaExcelModal(estado).habilitado, true, "con Detalle marcado todavía se puede descargar");
});

test("exportar: Nada desmarca todo y bloquea la descarga; Todo lo vuelve a marcar", async () => {
  const estado = crearEstadoExcelModal();
  assert.equal(desmarcarTodoExcelModal(estado), true, "Nada desmarca todo");
  const descarga = estadoDescargaExcelModal(estado);
  assert.equal(descarga.habilitado, false, "sin nada marcado no se puede descargar");
  assert.match(descarga.motivo, /al menos una hoja/, "el motivo dice que hay que elegir al menos una hoja");
  assert.equal(marcarTodoExcelModal(estado), true, "Todo vuelve a marcar");
  assert.equal(estadoDescargaExcelModal(estado).habilitado, true, "con Todo se puede descargar otra vez");
});

test("exportar: la descarga solo lleva lo marcado, con sus temas", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  cambiarSeleccionHojaExcelModal(estado, "resumen");
  cambiarSeleccionHojaExcelModal(estado, "registro");
  cambiarSeleccionTemaExcelModal(estado, "detalle", "correlacion");
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.deepEqual(spec.sheets.map((hoja) => hoja.name), ["Detalle_DoctosRelacionados"], "solo se descarga Detalle");
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  assert.equal(detalle.cols.length, 11, "Detalle lleva 11 columnas (sin el tema Correlación)");
  assert.deepEqual(detalle.rows[2].slice(0, 4), ["Factura", "Moneda del documento", "Parcialidad", "Estado"], "el encabezado lleva solo los temas marcados");
  assert.ok(!detalle.rows[2].includes("Fila en Registro"), "sin el tema Correlación no hay columna de correlación");
  assert.equal(detalle.merges.length, 3, "solo los tres temas marcados se combinan");
});

test("exportar: sin Registro, la correlación de Detalle queda en '—' y sin hipervínculo", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  cambiarSeleccionHojaExcelModal(estado, "resumen");
  cambiarSeleccionHojaExcelModal(estado, "registro");
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  const fila = detalle.rows.find((row) => row[0] === "A-1001");
  assert.equal(fila[13], "—", "sin Registro no hay fila a la que enlazar");
});

test("exportar: el Catálogo de escenarios nunca se incluye", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.ok(!spec.sheets.some((hoja) => hoja.name === "Catalogo_Escenarios"), "el Catálogo no se ofrece en esta fase");
});

// ---------- Descarga ----------

test("descarga: el nombre es Pagos-{RFC}-{sesion}.xlsx", async () => {
  assert.equal(nombreArchivoExcelModal("AAA010101AAA", "Cobranza enero"), "Pagos-AAA010101AAA-Cobranza-enero.xlsx");
  assert.equal(nombreArchivoExcelModal("AAA 0101", "Cobranza/Enero 2026"), "Pagos-AAA-0101-CobranzaEnero-2026.xlsx", "los espacios se convierten en guiones y los especiales se quitan");
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.equal(spec.fileName, "Pagos-AAA010101AAA-Cobranza-enero.xlsx", "la especificación lleva el nombre de la definición");
});

test("descarga: las fórmulas del Resumen se reescriben sobre el diseño por temas", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const resumen = hojaPorNombre(spec, "Resumen_Ejecutivo");
  const formulas = Object.fromEntries(formulasDeLaHoja(resumen).map(({ fila, columna, f }) => [`${fila}:${columna}`, f]));
  assert.equal(formulas["3:2"], `COUNTIF(B18:B32,"Incluido")`, "las referencias de la propia hoja no se tocan");
  assert.equal(formulas["5:2"], `COUNTIF(Registro_Pagos_CFD!B4:B14,"<>")`, "Operaciones: la fecha de pago pasa de A a B y las filas suben 1");
  assert.equal(formulas["6:2"], `COUNTIF(Detalle_DoctosRelacionados!A4:A13,"<>")`, "Documentos: la factura sigue en A y las filas suben 1");
  assert.equal(formulas["7:2"], `SUM(Registro_Pagos_CFD!E4:E14)`, "Total: el monto pasa de D a E y las filas suben 1");
  assert.equal(formulas["8:2"], `COUNTIF(Detalle_DoctosRelacionados!D4:D13,"liquidado")`, "Liquidados: el estado pasa de G a D");
  assert.equal(formulas["9:2"], `COUNTIF(Detalle_DoctosRelacionados!D4:D13,"con saldo")`, "Con saldo: el estado pasa de G a D");
  assert.equal(formulas["12:2"], `COUNTIFS(Registro_Pagos_CFD!C4:C14,"01",Registro_Pagos_CFD!D4:D14,"MXN")`, "la distribución: la forma pasa de B a C y la moneda de C a D");
  assert.equal(formulas["12:3"], `SUMIFS(Registro_Pagos_CFD!E4:E14,Registro_Pagos_CFD!C4:C14,"01",Registro_Pagos_CFD!D4:D14,"MXN")`, "la distribución suma el monto en su columna nueva");
  assert.equal(formulas["12:4"], "C12/B7*100", "los porcentajes dividen sobre el total de la propia hoja, sin tocar");
  assert.deepEqual(resumen.moneyCells, [[6, 1], [11, 2], [12, 2], [13, 2]], "el formato de moneda del Resumen no se mueve");
});

test("descarga: la fila de temas combina sus columnas y el encabezado baja a la fila 3", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  for (const nombre of ["Detalle_DoctosRelacionados", "Registro_Pagos_CFD"]) {
    const hoja = hojaPorNombre(spec, nombre);
    assert.equal(hoja.headerRow, 3, `${nombre}: el encabezado está en la fila 3`);
    assert.equal(hoja.rows[1].filter(Boolean).length, hoja.merges.length + (nombre === "Registro_Pagos_CFD" ? 2 : 0), `${nombre}: la fila de temas nombra un tema por combinación`);
    assert.ok(hoja.rows[3], `${nombre}: los datos empiezan en la fila 4`);
  }
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  assert.deepEqual(detalle.merges, [
    { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
    { s: { r: 1, c: 4 }, e: { r: 1, c: 7 } },
    { s: { r: 1, c: 8 }, e: { r: 1, c: 10 } },
    { s: { r: 1, c: 11 }, e: { r: 1, c: 13 } },
  ], "Detalle combina sus cuatro temas en la fila 2");
  assert.deepEqual(detalle.moneyCols, [8, 9, 10], "el formato de moneda sigue a los importes en su columna nueva");
});

test("descarga: la correlación lleva hipervínculos entre hojas", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  const filaDetalle = detalle.rows.find((row) => row[0] === "A-1001");
  assert.deepEqual(
    filaDetalle[13],
    { v: 14, l: { Target: "#'Registro_Pagos_CFD'!A14" } },
    "Fila en Registro enlaza a la fila de su operación en Registro",
  );
  const registro = hojaPorNombre(spec, "Registro_Pagos_CFD");
  const filaRegistro = registro.rows.find((row) => Array.isArray(row) && row[4] === 683.45);
  assert.ok(filaRegistro, "hay una operación con monto 683.45");
  const documentos = filaRegistro[9];
  assert.equal(typeof documentos, "object", "Documentos que paga es una celda con hipervínculo");
  assert.equal(documentos.v, "A-1001", "la celda lista la factura que paga");
  assert.equal(documentos.l.Target, "#'Detalle_DoctosRelacionados'!A4", "el hipervínculo apunta a la primera fila de Detalle de esa factura");
  const sinDocumentos = registro.rows.find((row) => Array.isArray(row) && row[10] === 0);
  assert.equal(sinDocumentos[9], "—", "sin documentos que pagar la celda es '—'");
});

test("descarga: el libro se escribe y se lee con combinaciones, hipervínculos y valores editados", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  editarCeldaExcelModal(estado, { hoja: "detalle", id: 0, campo: "impPagado", valor: "283.45" });
  const spec = construirEspecificacionDescargaExcelModal({ modelo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  // Las fórmulas se fijan en la especificación (el test de las
  // fórmulas del Resumen y el del insoluto editado las cubren):
  // SheetJS descarta al leer las fórmulas sin valor en caché,
  // incluso con cellFormula: true (hallazgo del Paso 9), así que
  // en el libro leído solo se comprueba lo que sobrevive a la
  // lectura. Que las fórmulas recalculen lo verifica LibreOffice
  // fuera de ContaIA (verificación externa del paso).
  const detalleSpec = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  assert.deepEqual(detalleSpec.rows[3][10], { f: "I4-J4" }, "el insoluto va como fórmula viva en la especificación");
  const resumenSpec = hojaPorNombre(spec, "Resumen_Ejecutivo");
  assert.equal(formulasDeLaHoja(resumenSpec).find((item) => item.fila === 7 && item.columna === 2).f, "SUM(Registro_Pagos_CFD!E4:E14)", "el total va como fórmula viva en la especificación");
  const { bytes } = buildTablasHibridoWorkbookDownload(XLSX, spec);
  const libro = XLSX.read(bytes, { type: "buffer" });
  assert.deepEqual(libro.SheetNames, ["Resumen_Ejecutivo", "Detalle_DoctosRelacionados", "Registro_Pagos_CFD"], "el libro lleva solo las hojas marcadas, en orden");
  const detalle = libro.Sheets["Detalle_DoctosRelacionados"];
  assert.ok(detalle["!merges"].some((merge) => merge.s.r === 1 && merge.s.c === 0 && merge.e.r === 1 && merge.e.c === 3), "el tema factura sigue combinado en el libro escrito");
  assert.ok(detalle["!merges"].some((merge) => merge.s.r === 0), "la combinación del título sigue en el libro escrito");
  assert.equal(detalle["J4"].v, 283.45, "el importe editado llega al libro");
  // SheetJS devuelve la ubicación con las comillas escapadas
  // como en el XML (&apos;).
  assert.equal(detalle["N4"].l.location, "&apos;Registro_Pagos_CFD&apos;!A14", "el hipervínculo de correlación llega al libro");
});

test("descarga: dos sesiones no cruzan datos", async () => {
  const modeloA = await modeloDelFixture();
  const modeloB = structuredClone(modeloA);
  modeloB.complementos[0].uuid = "99999999-0000-4000-8000-000000000001";
  modeloB.operaciones[0].monto = 1111.11;
  const specA = construirEspecificacionDescargaExcelModal({ modelo: modeloA, config: configEfectiva(), estado: crearEstadoExcelModal(), rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const specB = construirEspecificacionDescargaExcelModal({ modelo: modeloB, config: configEfectiva(), estado: crearEstadoExcelModal(), rfc: "AAA010101AAA", sesion: "Cobranza febrero" });
  assert.equal(specA.fileName, "Pagos-AAA010101AAA-Cobranza-enero.xlsx", "la sesión A descarga con su nombre");
  assert.equal(specB.fileName, "Pagos-AAA010101AAA-Cobranza-febrero.xlsx", "la sesión B descarga con su nombre");
  const textoA = JSON.stringify(specA.sheets);
  const textoB = JSON.stringify(specB.sheets);
  assert.ok(!textoA.includes("99999999-0000-4000-8000-000000000001"), "la descarga de A no trae el UUID centinela de B");
  assert.ok(textoB.includes("99999999-0000-4000-8000-000000000001"), "la descarga de B trae su propio UUID centinela");
  assert.ok(!textoA.includes("1111.11"), "la descarga de A no trae el monto centinela de B");
});

// ---------- Reescritura de fórmulas ----------

test("reescribir: mueve los dos extremos del rango, deja la propia hoja y no toca las cadenas", () => {
  const mapas = {
    Detalle_DoctosRelacionados: { columnas: { A: "A", G: "D" }, desplazamientoFilas: 1 },
    Registro_Pagos_CFD: { columnas: { A: "B", B: "C", C: "D", D: "E" }, desplazamientoFilas: 1 },
  };
  assert.equal(
    reescribirFormulaExcelModal(`=COUNTIF(Detalle_DoctosRelacionados!A3:A12,"<>")`, mapas),
    `=COUNTIF(Detalle_DoctosRelacionados!A4:A13,"<>")`,
    "el rango mueve sus dos extremos",
  );
  assert.equal(
    reescribirFormulaExcelModal(`=COUNTIFS(Registro_Pagos_CFD!B3:B13,"03",Registro_Pagos_CFD!D3:D13,">0")`, mapas),
    `=COUNTIFS(Registro_Pagos_CFD!C4:C14,"03",Registro_Pagos_CFD!E4:E14,">0")`,
    "varias referencias cruzadas en una fórmula se mueven todas",
  );
  assert.equal(reescribirFormulaExcelModal("=C12/B7*100", mapas), "=C12/B7*100", "las referencias de la propia hoja no se tocan");
  assert.equal(
    reescribirFormulaExcelModal(`=COUNTIF(Detalle_DoctosRelacionados!A3:A12,"A3")`, mapas),
    `=COUNTIF(Detalle_DoctosRelacionados!A4:A13,"A3")`,
    "el texto entre comillas no se toca",
  );
  assert.equal(
    reescribirFormulaExcelModal("=SUM(OtraHoja!A1:A2)", mapas),
    "=SUM(OtraHoja!A1:A2)",
    "una hoja sin mapa no se toca",
  );
  assert.throws(
    () => reescribirFormulaExcelModal(`=COUNTIF(Detalle_DoctosRelacionados!F3:F12,"x")`, mapas),
    /no se exporta/,
    "una columna que no se exporta lanza, nunca escribe #REF!",
  );
});

// ---------- Correlación dentro de la ventana ----------

test("salto: pulsar la correlación cambia de hoja y filtra a la operación", async () => {
  const modelo = await modeloDelFixture();
  const estado = crearEstadoExcelModal();
  const { filas } = filasDetalleExcelModal(modelo, estado);
  const fila = filas.find((item) => item.factura === "A-1001");
  assert.equal(saltoRegistroExcelModal(estado, fila.operacionId), true, "el salto a Registro funciona");
  assert.equal(estado.hoja, "registro", "la ventana cambia a Registro");
  const htmlRegistro = renderExcelModal(estado, { modelo });
  assert.ok(htmlRegistro.includes("Quitar filtro"), "el salto muestra cómo quitar el filtro");
  assert.ok(!htmlRegistro.includes("A-1002"), "Registro filtrado no muestra otras operaciones");
  assert.equal(quitarSaltoExcelModal(estado), true, "quitar el filtro funciona");
  assert.equal(estado.salto, null, "el salto queda limpio");
  const { filas: filasRegistro } = filasRegistroExcelModal(modelo, estado);
  const operacion = filasRegistro.find((item) => item.numDocumentos > 0);
  assert.equal(saltoDetalleExcelModal(estado, operacion.id), true, "el salto a Detalle funciona");
  assert.equal(estado.hoja, "detalle", "la ventana cambia a Detalle");
  const htmlDetalle = renderExcelModal(estado, { modelo });
  assert.ok(htmlDetalle.includes(operacion.documentos[0].factura), "Detalle filtrado muestra los documentos de la operación");
});

// ---------- Integración con el workspace ----------

test("integracion: el clic en el botón abre la ventana y repinta una vez", async () => {
  const ctx = await conCarga();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; }, getContext: () => ctx });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoConAtributo("data-th-pagos-excel-abrir", "") });
    });
    assert.equal(tablasHibridoState.pagosExcelModal?.abierto, true, "el botón abre la ventana");
    assert.equal(avisos, 1, "abrir repinta una vez");
    const html = renderTablasHibridoWorkspace(ctx);
    assert.ok(html.includes(`data-th-pagos-excel-modal`), "el workspace dibuja la ventana abierta");
    conElemento(() => {
      host.listeners.keydown[0]({ key: "Escape" });
    });
    assert.equal(tablasHibridoState.pagosExcelModal?.abierto, false, "Esc cierra la ventana");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("integracion: cambiar de RFC o de sesión cierra la ventana", async () => {
  const ctx = await conCarga();
  try {
    tablasHibridoState.pagosExcelModal = crearEstadoExcelModal();
    assert.equal(cambiarSesionPagos("sesion-1"), false, "la sesión ya era la activa");
    assert.ok(tablasHibridoState.pagosExcelModal, "sin cambio de sesión la ventana sigue");
    crearSesionPagos("Cobranza febrero");
    assert.equal(tablasHibridoState.pagosExcelModal, null, "crear una sesión nueva cierra la ventana");
    tablasHibridoState.pagosExcelModal = crearEstadoExcelModal();
    cambiarRfcPagos("BBB010101BBB");
    assert.equal(tablasHibridoState.pagosExcelModal, null, "cambiar de RFC cierra la ventana");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// ---------- Ediciones de la rejilla en la ventana de Excel ----------
//
// Hallazgo AV 138 (verificado en vivo 2026-11-30): con E3 editado en
// la rejilla flotante (A-1002, impPagado 600 → 500, insoluto
// 150 → 250), la vista previa y la descarga mostraban los valores
// originales. La ventana leía el modelo cargado; ahora lee el modelo
// efectivo (rejilla + insoluto recalculado). La fila 1 de la rejilla
// es el encabezado, así que A-1002 es la fila E3/F3 aunque sea el
// segundo documento en orden de Detalle.

function edicionesRejillaE3() {
  return {
    documentos: { 1: { impPagado: "500" } },
    operaciones: { 0: { monto: "700" } },
  };
}

test("rejilla: la vista previa muestra las ediciones de la rejilla (E3 600→500, F3 150→250)", async () => {
  const ctx = await conCarga();
  try {
    tablasHibridoState.pagosEdicionesRejilla = edicionesRejillaE3();
    tablasHibridoState.pagosExcelModal = crearEstadoExcelModal();
    const html = renderTablasHibridoWorkspace(ctx);
    const inicioModal = html.indexOf('data-th-pagos-excel-tabla="detalle"');
    assert.ok(inicioModal >= 0, "la ventana de Excel se dibuja en Detalle");
    const modal = html.slice(inicioModal);
    const fila = modal.indexOf("A-1002");
    assert.ok(fila >= 0, "la vista previa trae A-1002");
    const renglon = modal.slice(Math.max(0, fila - 100), fila + 900);
    assert.ok(renglon.includes("$500.00"), "la vista previa muestra el importe editado ($500.00)");
    assert.ok(renglon.includes("$250.00"), "la vista previa muestra el insoluto recalculado ($250.00)");
    assert.ok(!renglon.includes("$600.00"), "la vista previa ya no muestra el importe original ($600.00)");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rejilla: la vista previa de Registro muestra el monto editado", async () => {
  const ctx = await conCarga();
  try {
    tablasHibridoState.pagosEdicionesRejilla = edicionesRejillaE3();
    const modal = crearEstadoExcelModal();
    tablasHibridoState.pagosExcelModal = modal;
    assert.equal(cambiarHojaExcelModal(modal, "registro"), true, "cambiar a Registro funciona");
    const html = renderTablasHibridoWorkspace(ctx);
    const inicioModal = html.indexOf('data-th-pagos-excel-tabla="registro"');
    assert.ok(inicioModal >= 0, "la ventana de Excel se dibuja en Registro");
    const segmento = html.slice(inicioModal);
    assert.ok(segmento.includes("$700.00"), "la vista previa de Registro muestra el monto editado ($700.00)");
    assert.ok(!segmento.includes("$683.45"), "la vista previa de Registro ya no muestra el monto original ($683.45)");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rejilla: la descarga lleva los valores editados y el insoluto recalculado", async () => {
  const modelo = await modeloDelFixture();
  const efectivo = modeloEfectivoPagos(modelo, edicionesRejillaE3());
  const estado = crearEstadoExcelModal();
  const spec = construirEspecificacionDescargaExcelModal({ modelo: efectivo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const detalle = hojaPorNombre(spec, "Detalle_DoctosRelacionados");
  const filaExcel = detalle.rows.find((row) => row[0] === "A-1002");
  assert.equal(filaExcel[9], 500, "la descarga lleva el importe editado");
  assert.deepEqual(filaExcel[10], { f: "I5-J5" }, "el insoluto de la descarga es la fórmula de resta sobre las celdas nuevas");
  const registro = hojaPorNombre(spec, "Registro_Pagos_CFD");
  const filaOp0 = registro.rows.find((row) => row[9]?.v === "A-1001");
  assert.equal(filaOp0[4], 700, "la descarga lleva el monto editado de la operación");
});

test("rejilla: una edición dentro de la ventana de Excel gana sobre la de la rejilla", async () => {
  const modelo = await modeloDelFixture();
  const efectivo = modeloEfectivoPagos(modelo, edicionesRejillaE3());
  const estado = crearEstadoExcelModal();
  assert.equal(editarCeldaExcelModal(estado, { hoja: "detalle", id: 1, campo: "impPagado", valor: "283.45" }).ok, true);
  const { filas } = filasDetalleExcelModal(efectivo, estado);
  const fila = filas.find((item) => item.factura === "A-1002");
  assert.equal(fila.importePagado, 283.45, "el borrador de la ventana manda sobre la edición de la rejilla");
  assert.equal(insolutoMostradoExcelModal(fila, estado), 466.55, "el insoluto recalcula sobre la edición de la ventana: 750 − 283.45");
});

test("rejilla: descargar con el modelo efectivo no muta el modelo cargado", async () => {
  const modelo = await modeloDelFixture();
  const antes = JSON.stringify(modelo);
  const efectivo = modeloEfectivoPagos(modelo, edicionesRejillaE3());
  const estado = crearEstadoExcelModal();
  construirEspecificacionDescargaExcelModal({ modelo: efectivo, config: configEfectiva(), estado, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.equal(JSON.stringify(modelo), antes, "el modelo cargado queda intacto");
  assert.equal(modelo.documentos[1].impPagado, 600, "el documento cargado sigue con su importe");
  assert.equal(modelo.operaciones[0].monto, 683.45, "la operación cargada sigue con su monto");
});
