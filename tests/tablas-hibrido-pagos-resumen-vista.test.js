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
//
// Fase 4, Paso 5 — Gráfico del Resumen (barras por forma de pago):
// un solo gráfico cuya medida (importe, conteo o porcentaje) sale
// de la configuración efectiva de la sesión (`resumenGraficoMedida`,
// por defecto "importe"). Cambiar el parámetro cambia el gráfico y
// su título, sin tocar los datos: las barras son las filas de la
// distribución tal cual, sin recalcular nada. Con varias monedas
// cada moneda tiene su propio grupo con su propia escala.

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
  medidaGraficoResumen,
  renderContenidoPestanaPagos,
  renderGraficoDistribucionPagos,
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
  assert.ok(!html.includes(`data-th-pagos-pestana="catalogo" disabled`), "Catálogo ya no está deshabilitado: se activa en la Fase 5, Paso 3");
});

// Fase 4, Paso 5 — Gráfico del Resumen (barras por forma de pago).

function barra(html, clave) {
  const inicio = html.indexOf(`data-th-pagos-grafico-barra="${clave}"`);
  assert.ok(inicio >= 0, `la barra ${clave} existe`);
  const fin = html.indexOf("</li>", inicio);
  assert.ok(fin > inicio, `la barra ${clave} se cierra`);
  return html.slice(inicio, fin);
}

function anchoEsperado(valor, maximo) {
  return ((valor / maximo) * 100).toFixed(2);
}

test("grafico: con el fixture y la medida por defecto, 3 barras y la mayor es la 03 con su importe", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const resumen = resumenPagos(modelo);
    assert.equal(medidaGraficoResumen(null), "importe", "sin config la medida es la de por defecto");
    const html = renderGraficoDistribucionPagos(resumen);
    assert.ok(html.includes(`data-th-pagos-grafico`), "con filas, el gráfico se dibuja");
    assert.ok(html.includes(`data-th-pagos-grafico-medida="importe"`), "la medida por defecto es importe");
    assert.ok(html.includes("Distribución por forma de pago — Importe"), "el título dice la medida");
    const nombres = { "01": "Efectivo", "02": "Cheque nominativo", "03": "Transferencia electrónica de fondos" };
    const importes = ["01", "02", "03"].map((clave) => ESPERADO.porFormaPago[clave].importe);
    const maxImporte = Math.max(...importes);
    for (const clave of ["01", "02", "03"]) {
      const fila = ESPERADO.porFormaPago[clave];
      const trozo = barra(html, clave);
      assert.ok(trozo.includes(`${clave} — ${nombres[clave]}`), `la barra ${clave} lleva clave y nombre del catálogo`);
      assert.ok(trozo.includes(`${ESPERADO.moneda} ${money(fila.importe)}`), `la barra ${clave} muestra su importe del esperado`);
      assert.ok(trozo.includes(`width:${anchoEsperado(fila.importe, maxImporte)}%`), `la barra ${clave} escala sobre el máximo`);
    }
    assert.ok(barra(html, "03").includes("width:100.00%"), "la barra mayor (03) va al 100%");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("grafico: con la medida conteo, las barras muestran operaciones y la mayor es la 03 con 8", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const resumen = resumenPagos(modelo);
    const html = renderGraficoDistribucionPagos(resumen, { resumenGraficoMedida: "conteo" });
    assert.ok(html.includes(`data-th-pagos-grafico-medida="conteo"`), "la medida es conteo");
    assert.ok(html.includes("Distribución por forma de pago — Operaciones"), "el título cambia con la medida");
    assert.ok(!html.includes("Distribución por forma de pago — Importe"), "el título ya no dice Importe");
    const conteos = ["01", "02", "03"].map((clave) => ESPERADO.porFormaPago[clave].operaciones);
    const maxConteo = Math.max(...conteos);
    for (const clave of ["01", "02", "03"]) {
      const fila = ESPERADO.porFormaPago[clave];
      const trozo = barra(html, clave);
      assert.ok(trozo.includes(`>${fila.operaciones}<`), `la barra ${clave} muestra su conteo del esperado`);
      assert.ok(trozo.includes(`width:${anchoEsperado(fila.operaciones, maxConteo)}%`), `la barra ${clave} escala sobre el máximo`);
    }
    assert.ok(barra(html, "03").includes(">8<"), "la barra mayor (03) muestra 8 operaciones");
    assert.ok(barra(html, "03").includes("width:100.00%"), "la barra mayor (03) va al 100%");
    assert.ok(!html.includes("$3,920.00"), "con la medida conteo no se muestra ningún importe");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("grafico: con la medida porcentaje, las barras muestran el porcentaje y la mayor es la 03 con 50.89%", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const resumen = resumenPagos(modelo);
    const html = renderGraficoDistribucionPagos(resumen, { resumenGraficoMedida: "porcentaje" });
    assert.ok(html.includes(`data-th-pagos-grafico-medida="porcentaje"`), "la medida es porcentaje");
    assert.ok(html.includes("Distribución por forma de pago — Porcentaje"), "el título cambia con la medida");
    const porcentajes = ["01", "02", "03"].map((clave) => ESPERADO.porFormaPago[clave].porcentaje);
    const maxPorcentaje = Math.max(...porcentajes);
    for (const clave of ["01", "02", "03"]) {
      const fila = ESPERADO.porFormaPago[clave];
      const trozo = barra(html, clave);
      assert.ok(trozo.includes(`${fila.porcentaje.toFixed(2)}%`), `la barra ${clave} muestra su porcentaje del esperado`);
      assert.ok(trozo.includes(`width:${anchoEsperado(fila.porcentaje, maxPorcentaje)}%`), `la barra ${clave} escala sobre el máximo`);
    }
    assert.ok(barra(html, "03").includes("50.89%"), "la barra mayor (03) muestra 50.89%");
    assert.ok(barra(html, "03").includes("width:100.00%"), "la barra mayor (03) va al 100%");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("grafico: una medida inválida o ausente es la medida por defecto, nunca un error", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const resumen = resumenPagos(modelo);
    for (const invalida of [null, undefined, {}, { resumenGraficoMedida: "operaciones" }, { resumenGraficoMedida: null }, { resumenGraficoMedida: 42 }, { resumenGraficoMedida: "IMPORTE" }, "importe", []]) {
      assert.equal(medidaGraficoResumen(invalida), "importe", `medida inválida ${JSON.stringify(invalida)} → importe`);
    }
    assert.equal(medidaGraficoResumen({ resumenGraficoMedida: "conteo" }), "conteo", "la medida válida se respeta");
    const html = renderGraficoDistribucionPagos(resumen, { resumenGraficoMedida: "operaciones" });
    assert.ok(html.includes(`data-th-pagos-grafico-medida="importe"`), "con medida inválida el gráfico usa importe");
    assert.ok(html.includes("Distribución por forma de pago — Importe"), "con medida inválida el título dice Importe");
    assert.ok(barra(html, "03").includes("width:100.00%"), "con medida inválida el gráfico se dibuja igual");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("grafico: con varias monedas, cada moneda tiene su grupo con su propia escala", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const clon = JSON.parse(JSON.stringify(modelo));
    const primera = clon.operaciones[0];
    const montoUsd = primera.monto;
    const formaUsd = primera.formaPago;
    primera.moneda = "USD";
    const resumen = resumenPagos(clon);
    assert.equal(resumen.totalPagado, null, "con dos monedas no hay total único");
    const html = renderGraficoDistribucionPagos(resumen);
    assert.ok(html.includes(`data-th-pagos-grafico-moneda="MXN"`), "el grupo MXN existe");
    assert.ok(html.includes(`data-th-pagos-grafico-moneda="USD"`), "el grupo USD existe aparte");
    const inicioUsd = html.indexOf(`data-th-pagos-grafico-moneda="USD"`);
    const grupoUsd = html.slice(inicioUsd);
    assert.ok(grupoUsd.includes(`data-th-pagos-grafico-barra="${formaUsd}"`), "la barra en USD está en su grupo");
    assert.ok(grupoUsd.includes(`USD ${money(montoUsd)}`), "la barra en USD muestra su importe en USD");
    assert.ok(grupoUsd.includes("width:100.00%"), "la única barra en USD es el 100% de su grupo");
    const inicioMxn = html.indexOf(`data-th-pagos-grafico-moneda="MXN"`);
    const grupoMxn = html.slice(inicioMxn, inicioUsd);
    assert.ok(!grupoMxn.includes(`USD ${money(montoUsd)}`), "el grupo MXN no mezcla el importe en USD");
    assert.ok(grupoMxn.includes("width:100.00%"), "el grupo MXN tiene su propio máximo al 100%");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("grafico: sin filas no hay gráfico, ni en el tablero", () => {
  const vacio = {
    complementos: 0,
    cfdiRelacionados: 0,
    operaciones: 0,
    documentos: 0,
    totalPagado: 0,
    totalPagadoPorMoneda: {},
    liquidados: 0,
    conSaldo: 0,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [],
  };
  assert.equal(renderGraficoDistribucionPagos(vacio), "", "sin filas el gráfico es vacío");
  assert.equal(renderGraficoDistribucionPagos(null), "", "sin resumen el gráfico es vacío");
  const html = renderResumenPagos(vacio);
  assert.ok(html.includes(`data-th-pagos-resumen`), "con el modelo vacío el tablero sí se dibuja (ceros del plan)");
  assert.ok(!html.includes("th-pagos-grafico"), "sin filas no hay gráfico en el tablero");
});

test("grafico: el gráfico no recalcula nada, muestra los valores de la distribución tal cual", () => {
  const resumen = {
    complementos: 1,
    cfdiRelacionados: 1,
    operaciones: 3,
    documentos: 2,
    totalPagado: 150,
    totalPagadoPorMoneda: { MXN: 150 },
    liquidados: 0,
    conSaldo: 2,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [
      { formaPago: "03", moneda: "MXN", operaciones: 2, importe: 100, porcentaje: 99.99 },
      { formaPago: "01", moneda: "MXN", operaciones: 1, importe: 50, porcentaje: 1.00 },
    ],
  };
  // Si el gráfico recalculara, la 03 mostraría 66.67% (100 de 150)
  // y la 01 33.33%: aquí muestran los porcentajes de la fila.
  const html = renderGraficoDistribucionPagos(resumen, { resumenGraficoMedida: "porcentaje" });
  assert.ok(barra(html, "03").includes("99.99%"), "la barra muestra el porcentaje de la fila, no uno recalculado");
  assert.ok(barra(html, "03").includes("width:100.00%"), "la barra mayor es la del porcentaje mayor de la fila");
  assert.ok(barra(html, "01").includes("1.00%"), "la barra 01 muestra su porcentaje de la fila");
  assert.ok(!html.includes("66.67%"), "ningún porcentaje recalculado aparece");
  const htmlImporte = renderGraficoDistribucionPagos(resumen);
  assert.ok(barra(htmlImporte, "03").includes("MXN $100.00"), "en importe la barra muestra el importe de la fila");
  assert.ok(barra(htmlImporte, "01").includes("width:50.00%"), "en importe la barra 01 escala sobre la 03");
});

test("grafico: una clave fuera del catálogo se muestra solo con su clave y la fila sin moneda va en su grupo", () => {
  const resumen = {
    complementos: 1,
    cfdiRelacionados: 1,
    operaciones: 2,
    documentos: 2,
    totalPagado: null,
    totalPagadoPorMoneda: {},
    liquidados: 0,
    conSaldo: 2,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [
      { formaPago: "77", moneda: "MXN", operaciones: 1, importe: 100, porcentaje: 100 },
      { formaPago: "03", moneda: null, operaciones: 1, importe: 100, porcentaje: null },
    ],
  };
  const html = renderGraficoDistribucionPagos(resumen);
  assert.ok(barra(html, "77").includes(">77<"), "la clave desconocida se muestra tal cual");
  assert.ok(!html.includes("77 —"), "a la clave desconocida no se le inventa un nombre");
  assert.ok(html.includes(`data-th-pagos-grafico-moneda="Sin moneda"`), "la fila sin moneda tiene su propio grupo");
  const trozo = barra(html, "03");
  assert.ok(trozo.includes("$100.00"), "sin moneda el importe va sin código");
  const htmlPorcentaje = renderGraficoDistribucionPagos(resumen, { resumenGraficoMedida: "porcentaje" });
  assert.ok(barra(htmlPorcentaje, "03").includes("—"), "sin porcentaje la barra muestra —");
  assert.ok(barra(htmlPorcentaje, "03").includes("width:0.00%"), "sin porcentaje la barra va en cero");
});

test("grafico: el contenido de la pestaña Resumen recibe la medida por config y el render completo muestra el gráfico", async () => {
  conSesion();
  try {
    const modelo = await modeloFixture();
    const carga = { estado: "lista", modelo };
    const htmlConteo = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: breadcrumbCompleto(), carga, config: { resumenGraficoMedida: "conteo" } });
    assert.ok(htmlConteo.includes(`data-th-pagos-grafico-medida="conteo"`), "la medida llega al gráfico por config");
    assert.ok(htmlConteo.includes("Distribución por forma de pago — Operaciones"), "el título cambia con la config");
    assert.ok(barra(htmlConteo, "03").includes(">8<"), "con conteo la barra mayor muestra 8 operaciones");
    const htmlDefecto = renderContenidoPestanaPagos({ pestana: "resumen", breadcrumb: breadcrumbCompleto(), carga });
    assert.ok(htmlDefecto.includes(`data-th-pagos-grafico-medida="importe"`), "sin config la medida es la de por defecto");
    assert.ok(htmlDefecto.includes("Distribución por forma de pago — Importe"), "sin config el título dice Importe");
    const cargado = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(cargado, "la carga del fixture queda lista en el estado");
    cambiarPestanaPagos("resumen");
    const completo = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    assert.ok(completo.includes(`data-th-pagos-grafico`), "el render completo muestra el gráfico con la carga del fixture");
    assert.ok(completo.includes(`data-th-pagos-grafico-medida="importe"`), "el render completo usa la medida por defecto");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
