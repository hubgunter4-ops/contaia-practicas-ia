// Fase 4, Paso 4 — Activar la pestaña Resumen con los KPI.
//
// El tablero Resumen muestra las siete tarjetas de KPI y la tabla
// de distribución por forma de pago, alimentadas por `resumenPagos`
// (aggregate.js) sobre el modelo cargado: la vista nunca calcula
// sus propios KPI (plan, Fase 4, Paso 1; spec §8 Vista 1: "Todos
// los valores salen de aggregate.js sobre los datos reales del ZIP
// cargado"). Es la misma función que devuelve GET /api/pagos/resumen
// (Paso 3). Sin sesión activa, el tablero muestra el motivo y
// ningún número (ni ceros que parezcan datos); sin carga, queda
// vacío con su motivo. Con varias monedas el total único es null y
// la tarjeta muestra los totales por moneda, nunca un número sumado.
// Los duplicados que V7 excluye se avisan en el tablero.
//
// Los números esperados se leen de
// tests/fixtures/pagos-demo.esperado.json (este test no escribe
// ninguna cifra del video como valor esperado); los nombres de las
// formas de pago son los del catálogo SAT (core/formas-pago.js), no
// las etiquetas del esperado (la "03" del esperado dice
// "Transferencia electrónica" y el catálogo dice "Transferencia
// electrónica de fondos": la vista muestra el nombre del catálogo).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarPestanaPagos,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  crearSesionPagos,
  renderContenidoPestanaPagos,
  renderPestanasPagos,
  renderResumenPagos,
  renderTablaDistribucionPagos,
  renderTarjetasResumenPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { resumenPagos } from "../src/tablas-hibrido/pagos/core/aggregate.js";
import { money } from "../src/tablas-hibrido/table.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf-8"));

const RFC_A = "AAA010101AAA";
const RFC_B = "BBB010101BBB";
const PERFIL = {
  id: RFC_A,
  name: "Empresa Ejemplo SA de CV",
  rfc: RFC_A,
  regimen: "601",
};
const PERFIL_B = {
  id: RFC_B,
  name: "Otra Empresa SA de CV",
  rfc: RFC_B,
  regimen: "601",
};

function conSesion() {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = RFC_A;
  const resultado = crearSesionPagos("Cobranza enero");
  assert.equal(resultado.ok, true);
  return resultado.sesion;
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: RFC_A, sesion: "Cobranza enero" });
}

async function modeloFixture() {
  const extraidos = await extractXmlEntries(ZIP_BYTES);
  const lote = parsePagosLote(extraidos.files);
  return buildPagosModel(lote);
}

function tarjeta(html, clave, valor) {
  return html.includes(`data-th-pagos-kpi="${clave}"`)
    && html.includes(`<strong class="th-pagos-kpi-valor">${valor}</strong>`);
}

test("resumen: con carga del fixture, las tarjetas muestran los 7 KPI exactos", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const carga = { estado: "lista", modelo };
    const html = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: breadcrumbCompleto(), carga });
    assert.ok(html.includes(`data-th-pagos-resumen`), "con carga, Resumen muestra su tablero");
    assert.ok(html.includes(`data-th-pagos-contenido="resumen"`), "el contenido es el de Resumen");
    assert.ok(tarjeta(html, "complementos", String(ESPERADO.complementos)), "complementos del esperado");
    assert.ok(tarjeta(html, "cfdi", String(ESPERADO.cfdiRelacionados)), "CFDI relacionados del esperado");
    assert.ok(tarjeta(html, "operaciones", String(ESPERADO.operaciones)), "operaciones del esperado");
    assert.ok(tarjeta(html, "documentos", String(ESPERADO.documentos)), "documentos del esperado");
    assert.ok(
      tarjeta(html, "total", `${ESPERADO.moneda} ${money(ESPERADO.totalPagado)}`),
      "total pagado con su moneda",
    );
    assert.ok(tarjeta(html, "liquidados", String(ESPERADO.estados.liquidado)), "liquidados del esperado");
    assert.ok(tarjeta(html, "con-saldo", String(ESPERADO.estados.conSaldo)), "con saldo del esperado");
    assert.ok(!html.includes("duplicados excluidos"), "sin duplicados no hay aviso");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: la tabla de distribución trae las 3 filas con clave, nombre oficial, importe y porcentaje", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const carga = { estado: "lista", modelo };
    const html = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: breadcrumbCompleto(), carga });
    assert.ok(html.includes(`data-th-pagos-distribucion`), "con carga, Resumen muestra su tabla de distribución");
    // Nombres del catálogo SAT, no las etiquetas del esperado: la
    // "03" del esperado dice "Transferencia electrónica" y el
    // catálogo dice "Transferencia electrónica de fondos".
    const nombres = { "01": "Efectivo", "02": "Cheque nominativo", "03": "Transferencia electrónica de fondos" };
    for (const clave of ["01", "02", "03"]) {
      const fila = ESPERADO.porFormaPago[clave];
      const renglon = `<tr><td>${clave} — ${nombres[clave]}</td><td>${ESPERADO.moneda} ${money(fila.importe)}</td><td>${fila.porcentaje.toFixed(2)}%</td><td>${fila.operaciones}</td></tr>`;
      assert.ok(html.includes(renglon), `la fila ${clave} coincide con el esperado al centavo y al punto`);
    }
    assert.ok(html.includes("<th>Forma de pago</th><th>Monto</th><th>%</th><th>Ops</th>"), "las columnas van en el orden del spec §8 Vista 1");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: con la jerarquía incompleta, el contenido muestra el motivo y ningún número", () => {
  const sinSesion = breadcrumbPagos({ usuario: "manuel", rfc: RFC_A, sesion: null });
  assert.equal(sinSesion.motivo, "Falta elegir o crear una sesión");
  const html = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: sinSesion, carga: null });
  assert.ok(html.includes(sinSesion.motivo), "el contenido muestra el motivo del breadcrumb");
  assert.ok(html.includes(`data-th-pagos-contenido="resumen"`), "el contenido es el de Resumen");
  assert.ok(!html.includes("th-pagos-resumen"), "sin jerarquía no hay tablero");
  assert.ok(!html.includes("<table"), "sin jerarquía no hay tabla");
  assert.ok(!/[0-9]/.test(html), "sin jerarquía no aparece ningún número, ni ceros");
  const sinUsuario = breadcrumbPagos({});
  const htmlSinUsuario = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: sinUsuario, carga: null });
  assert.ok(htmlSinUsuario.includes("Falta identificar al usuario"), "el motivo es el del primer nivel que falta");
  assert.ok(!/[0-9]/.test(htmlSinUsuario), "sin usuario tampoco aparece ningún número");
});

test("resumen: con la jerarquía completa y sin carga, el contenido queda vacío con su motivo y ningún número", () => {
  const breadcrumb = breadcrumbCompleto();
  assert.equal(breadcrumb.completo, true);
  const html = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb, carga: { estado: "vacia", modelo: null } });
  assert.ok(html.includes("Sin carga todavía"), "Resumen queda vacío sin carga");
  assert.ok(html.includes("el resumen"), "el motivo dice qué se vería en Resumen");
  assert.ok(!html.includes("th-pagos-resumen"), "sin carga no hay tablero");
  assert.ok(!html.includes("<table"), "sin carga no hay tabla");
  assert.ok(!/[0-9]/.test(html), "sin carga no aparece ningún número, ni ceros");
  const procesando = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb, carga: { estado: "procesando", modelo: null } });
  assert.ok(procesando.includes("Sin carga todavía"), "procesando aún no hay resumen que mostrar");
});

test("resumen: con varias monedas, el total único es null y la tarjeta muestra los totales por moneda", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const clon = JSON.parse(JSON.stringify(modelo));
    const primera = clon.operaciones[0];
    const montoUsd = primera.monto;
    primera.moneda = "USD";
    const resumen = resumenPagos(clon);
    assert.equal(resumen.totalPagado, null, "con dos monedas no hay total único");
    const totalMxn = ESPERADO.totalPagado - montoUsd;
    const html = renderTarjetasResumenPagos(resumen);
    assert.ok(html.includes(`${ESPERADO.moneda} ${money(totalMxn)}`), "el total en MXN sigue ahí");
    assert.ok(html.includes(`USD ${money(montoUsd)}`), "el total en USD se muestra aparte");
    assert.ok(!html.includes(`${ESPERADO.moneda} ${money(ESPERADO.totalPagado)}`), "ya no hay un solo total con la cifra del fixture");
    // La distribución divide cada fila por el total de su moneda:
    // la única operación en USD es el 100% de su moneda.
    const tabla = renderTablaDistribucionPagos(resumen);
    assert.ok(tabla.includes(`USD ${money(montoUsd)}</td><td>100.00%</td>`), "la fila en USD es el 100% de su moneda");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: con duplicados, el aviso de excluidos se ve; sin duplicados, no hay aviso", async () => {
  conSesion();
  try {
    const extraidos = await extractXmlEntries(ZIP_BYTES);
    const lote = parsePagosLote(extraidos.files);
    const modelo = buildPagosModel({ resultados: [...lote.resultados, lote.resultados[0]], errores: [] });
    const resumen = resumenPagos(modelo);
    assert.equal(resumen.duplicadosExcluidos, 1, "el mismo XML dos veces deja un duplicado excluido");
    assert.equal(resumen.complementos, ESPERADO.complementos, "los conteos no cuentan la segunda copia");
    const html = renderResumenPagos(resumen);
    assert.ok(html.includes(`data-th-pagos-resumen-duplicados`), "el aviso de duplicados se ve en el tablero");
    assert.ok(html.includes("1 duplicado excluido de los conteos"), "el aviso dice cuántos se excluyeron");
    const limpio = renderResumenPagos(resumenPagos(await modeloFixture()));
    assert.ok(!limpio.includes("duplicados excluidos"), "sin duplicados no hay aviso");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: renderResumenPagos sin resumen muestra el motivo y ningún número", () => {
  for (const invalido of [null, undefined, "resumen", 42, []]) {
    const html = renderResumenPagos(invalido);
    assert.ok(html.includes("Sin resumen"), "sin resumen válido hay motivo, no tablero");
    assert.ok(!html.includes("th-pagos-resumen"), "sin resumen válido no hay tablero");
    assert.ok(!html.includes("<table"), "sin resumen válido no hay tabla");
    assert.ok(!/[0-9]/.test(html), "sin resumen válido no aparece ningún número");
  }
});

test("resumen: una clave fuera del catálogo se muestra solo con su clave, sin inventarle un nombre", () => {
  const resumen = {
    complementos: 1,
    cfdiRelacionados: 1,
    operaciones: 1,
    documentos: 1,
    totalPagado: 100,
    totalPagadoPorMoneda: { MXN: 100 },
    liquidados: 0,
    conSaldo: 1,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [
      { formaPago: "77", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 100 },
    ],
  };
  const html = renderTablaDistribucionPagos(resumen);
  assert.ok(html.includes("<td>77</td>"), "la clave desconocida se muestra tal cual");
  assert.ok(!html.includes("77 —"), "a la clave desconocida no se le inventa un nombre");
});

test("resumen: importe sin moneda y porcentaje null se muestran como —", () => {
  const resumen = {
    complementos: 1,
    cfdiRelacionados: 1,
    operaciones: 1,
    documentos: 1,
    totalPagado: null,
    totalPagadoPorMoneda: {},
    liquidados: 0,
    conSaldo: 1,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [
      { formaPago: "03", moneda: null, operaciones: 1, importe: 100, porcentaje: null },
    ],
  };
  const html = renderTablaDistribucionPagos(resumen);
  assert.ok(html.includes("<td>03 — Transferencia electrónica de fondos</td><td>$100.00</td><td>—</td><td>1</td>"), "sin moneda el importe va sin código y el porcentaje es —");
  const tarjetas = renderTarjetasResumenPagos(resumen);
  assert.ok(tarjetas.includes(`data-th-pagos-kpi="total"`), "la tarjeta de total pagado existe");
  assert.ok(tarjetas.includes("<strong class=\"th-pagos-kpi-valor\">—</strong>"), "sin totales por moneda el total es —, no un cero inventado");
});

test("resumen: la pestaña Resumen activa se marca y el render completo muestra el tablero", async () => {
  conSesion();
  try {
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo);
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    cambiarPestanaPagos("resumen");
    const html = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    assert.ok(html.includes(`data-th-pagos-pestana="resumen" aria-selected="true"`), "Resumen es la activa");
    assert.ok(html.includes(`data-th-pagos-resumen`), "con carga, el render muestra el tablero Resumen");
    assert.ok(html.includes(`data-th-pagos-distribucion`), "con carga, el render muestra la tabla de distribución");
    assert.ok(html.includes(`data-th-pagos-contenido="resumen"`), "el contenido es el de Resumen");
    assert.ok(!html.includes("Llega en la Fase 4"), "Resumen ya no explica cuándo llega");
    assert.ok(html.includes("15 archivo(s) procesados"), "el reporte de parseo sigue ahí");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: cambiar de RFC o de sesión limpia el tablero con la carga", async () => {
  conSesion();
  try {
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo);
    cambiarPestanaPagos("resumen");
    let html = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    assert.ok(html.includes(`data-th-pagos-resumen`), "antes del cambio, el tablero se ve");
    assert.equal(cambiarRfcPagos(RFC_B), true);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "cambiar de RFC limpia la carga");
    assert.equal(tablasHibridoState.pagosPestana, "resumen", "la pestaña sigue en Resumen");
    html = renderTablasHibridoWorkspace({ profiles: [PERFIL, PERFIL_B], usuario: "manuel" });
    assert.ok(!html.includes(`data-th-pagos-resumen`), "tras el cambio de RFC no hay tablero");
    assert.ok(!html.includes("$7,703.45"), "tras el cambio de RFC no queda ninguna cifra del RFC anterior");
    assert.ok(html.includes("Falta elegir o crear una sesión"), "tras el cambio de RFC el motivo es el de la jerarquía");
    const sesion = crearSesionPagos("Cobranza febrero");
    assert.equal(sesion.ok, true);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "crear sesión nace vacía");
    const otra = crearSesionPagos("Cobranza marzo");
    assert.equal(otra.ok, true);
    assert.equal(cambiarSesionPagos(sesion.sesion.id), true);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia", "cambiar de sesión limpia la carga");
    assert.equal(tablasHibridoState.pagosPestana, "resumen", "la pestaña sigue en Resumen tras cambiar de sesión");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// El bind se prueba con un host falso mínimo: registra los listeners
// y dispara el click con un objetivo falso. Node no tiene Element,
// así que el test lo define de forma temporal y lo restaura.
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

function objetivoPestana(clave, deshabilitada = false) {
  const boton = {
    disabled: deshabilitada,
    getAttribute: (nombre) => (nombre === "data-th-pagos-pestana" ? clave : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === "[data-th-pagos-pestana]" ? boton : null;
    }
  }
  return new Objetivo();
}

test("resumen: el clic en Resumen cambia la pestaña activa y repinta una vez", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoPestana("resumen") });
    });
    assert.equal(tablasHibridoState.pagosPestana, "resumen");
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("resumen: renderPestanasPagos marca Resumen como activa sin deshabilitarla", () => {
  const html = renderPestanasPagos("resumen");
  assert.ok(html.includes(`data-th-pagos-pestana="resumen" aria-selected="true"`), "Resumen es la activa");
  assert.ok(html.includes(`data-th-pagos-pestana="detalle" aria-selected="false"`), "Detalle no es la activa");
  assert.ok(!html.includes(`data-th-pagos-pestana="resumen" disabled`), "Resumen no está deshabilitada");
  assert.ok(!html.includes("Llega en la Fase 4"), "ya no aparece el motivo de llegada de Resumen");
  assert.ok(html.includes(`data-th-pagos-pestana="catalogo" disabled`), "Catálogo sigue deshabilitado");
});
