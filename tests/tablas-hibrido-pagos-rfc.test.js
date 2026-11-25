// Fase 2, Paso 4 — Selector de RFC que cambia la empresa entera.
//
// El selector de RFC lista los RFC del usuario (por ahora, de los
// datos en cliente: los perfiles fiscales; en la Fase 3 vendrá de
// GET /api/pagos/empresas). Al cambiar: se limpian sesión activa,
// tablas, resumen y borrador en pantalla antes de cargar lo del
// nuevo RFC, en ese orden, para que nunca convivan en pantalla datos
// de dos RFC. En esta fase Pagos no tiene Resumen (Fase 4) ni
// borrador persistente (Fase 3), así que de esos dos no hay nada que
// limpiar; la limpieza es de la sesión y de la carga. El selector de
// Pagos y el del toolbar comparten el mismo clientId, así que los dos
// cambian la empresa entera por el mismo camino.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos salvo el ZIP del fixture del Paso 11, y los números
// esperados se leen de su hoja tests/fixtures/pagos-demo.esperado.json:
// este test no escribe ninguna cifra del video como valor esperado.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  cambiarRfcPagos,
  cargarZipPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

const PERFIL_A = { id: "a", name: "Empresa A SA de CV", rfc: "AAA010101AAA", regimen: "601" };
const PERFIL_B = { id: "b", name: "Empresa B SA de CV", rfc: "BBB010101BBB", regimen: "601" };
const PERFIL_SIN_NOMBRE = { id: "c", rfc: "CCC010101CCC" };
const PERFILES = [PERFIL_A, PERFIL_B];

// Estado de Pagos con sesión activa y una carga completa (el modelo
// es un sustituto mínimo: lo que importa es que la limpieza lo
// retire entero; la carga real con el fixture se prueba aparte).
function conSesionYCarga() {
  tablasHibridoState.clientId = "a";
  tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
  tablasHibridoState.pagosCarga = {
    estado: "lista",
    procesados: 2,
    total: 2,
    modelo: { complementos: [{ id: 1 }], operaciones: [{ id: 1 }], documentos: [{ id: 1 }] },
    errores: [{ name: "malo.xml", code: "XML_MAL_FORMADO", message: "XML mal formado" }],
    error: "",
  };
}

function selectorPagosRfc(html) {
  const match = html.match(/<select data-th-pagos-rfc[^>]*>(.*?)<\/select>/s);
  assert.ok(match, "el área de Pagos tiene su selector de RFC");
  return match[0];
}

test("rfc: cambiar a otro RFC limpia la sesión y la carga y cambia el clientId", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    assert.equal(cambiarRfcPagos("b"), true);
    assert.equal(tablasHibridoState.clientId, "b");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.deepEqual(tablasHibridoState.pagosCarga, {
      estado: "vacia",
      procesados: 0,
      total: 0,
      modelo: null,
      errores: [],
      error: "",
    });
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: cambiar al mismo RFC no limpia nada", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    const sesionAntes = tablasHibridoState.pagosSesion;
    const cargaAntes = tablasHibridoState.pagosCarga;
    assert.equal(cambiarRfcPagos("a"), false);
    assert.equal(tablasHibridoState.clientId, "a");
    assert.equal(tablasHibridoState.pagosSesion, sesionAntes);
    assert.equal(tablasHibridoState.pagosCarga, cargaAntes);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: cambiar al mismo RFC con una carga en curso tampoco limpia", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "a";
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    tablasHibridoState.pagosCarga = {
      estado: "procesando",
      procesados: 3,
      total: 15,
      modelo: null,
      errores: [],
      error: "",
    };
    assert.equal(cambiarRfcPagos("a"), false);
    assert.equal(tablasHibridoState.pagosCarga.estado, "procesando");
    assert.equal(tablasHibridoState.pagosCarga.procesados, 3);
    assert.ok(tablasHibridoState.pagosSesion);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: cambiar sin sesión ni carga también cambia el clientId", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(cambiarRfcPagos("b"), true);
    assert.equal(tablasHibridoState.clientId, "b");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: un valor que no es texto se normaliza a sin RFC", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    assert.equal(cambiarRfcPagos(null), true);
    assert.equal(tablasHibridoState.clientId, "");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: el cambio no toca plantilla, columnas ni periodo", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    tablasHibridoState.template = "polizas";
    tablasHibridoState.columns = ["cuenta", "debe", "haber"];
    tablasHibridoState.period = "2026-01";
    cambiarRfcPagos("b");
    assert.equal(tablasHibridoState.template, "polizas");
    assert.deepEqual(tablasHibridoState.columns, ["cuenta", "debe", "haber"]);
    assert.equal(tablasHibridoState.period, "2026-01");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: el selector de Pagos lista los RFC con el activo seleccionado", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({ profiles: PERFILES, selectedProfileId: "a" });
    const select = selectorPagosRfc(html);
    assert.ok(select.includes('<option value="a" selected>'), "el RFC activo está seleccionado");
    assert.ok(select.includes('<option value="b"'), "el otro RFC está en la lista");
    assert.ok(select.includes("Empresa A SA de CV"), "la lista muestra el nombre del RFC A");
    assert.ok(select.includes("Empresa B SA de CV"), "la lista muestra el nombre del RFC B");
    const sinNombre = renderTablasHibridoWorkspace({ profiles: [PERFIL_SIN_NOMBRE] });
    assert.ok(
      selectorPagosRfc(sinNombre).includes("CCC010101CCC"),
      "un perfil sin nombre se lista por su RFC",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: sin perfiles, el selector queda deshabilitado con Sin perfil fiscal", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({});
    const select = selectorPagosRfc(html);
    assert.ok(select.includes("Sin perfil fiscal"), "sin perfiles no hay RFC que listar");
    assert.ok(select.includes("disabled"), "sin perfiles el selector queda deshabilitado");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: con dos RFC cargados, cambiar de uno a otro no deja visible ni una fila del anterior", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "a";
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(modelo.complementos.length, ESPERADO.complementos);
    const antes = renderTablasHibridoWorkspace({ profiles: PERFILES });
    assert.ok(antes.includes("Reporte de parseo"), "con la carga, el reporte está visible");
    assert.ok(
      antes.includes(`Archivos leídos: ${ESPERADO.complementos}`),
      "con la carga, el reporte trae los conteos del RFC anterior",
    );
    assert.equal(cambiarRfcPagos("b"), true);
    const despues = renderTablasHibridoWorkspace({ profiles: PERFILES });
    assert.ok(!despues.includes("Reporte de parseo"), "tras el cambio no queda el reporte del RFC anterior");
    assert.ok(!despues.includes("Carga completa"), "tras el cambio no queda la línea de carga anterior");
    assert.ok(!despues.includes("Archivos leídos"), "tras el cambio no queda ningún conteo anterior");
    assert.ok(despues.includes("data-th-pagos-subir disabled"), "sin sesión el botón vuelve a deshabilitado");
    assert.ok(despues.includes("Elige o crea una sesión primero"), "sin sesión el botón dice por qué");
    assert.ok(despues.includes("RFC: BBB010101BBB"), "el breadcrumb muestra el RFC nuevo");
    assert.ok(despues.includes("Sesión: pendiente"), "la sesión del RFC anterior ya no está");
    assert.ok(
      selectorPagosRfc(despues).includes('<option value="b" selected>'),
      "el selector muestra el RFC nuevo",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: el toolbar y el breadcrumb siguen al RFC nuevo por el mismo clientId", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    cambiarRfcPagos("b");
    const html = renderTablasHibridoWorkspace({ profiles: PERFILES });
    assert.ok(html.includes("RFC BBB010101BBB · Régimen 601"), "el toolbar muestra el RFC nuevo");
    const seleccionados = html.match(/<option value="b" selected>/g) || [];
    assert.equal(seleccionados.length, 2, "los dos selectores (toolbar y Pagos) marcan el RFC nuevo");
    assert.ok(html.includes("RFC: BBB010101BBB"), "el breadcrumb muestra el RFC nuevo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// El bind se prueba con un host falso mínimo: registra los listeners
// y dispara el change con un objetivo falso. Node no tiene Element,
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

function dispararCambio(host, selector, value) {
  const ElementPrevio = globalThis.Element;
  globalThis.Element = class Element {};
  try {
    class Objetivo extends globalThis.Element {
      constructor() {
        super();
        this.value = value;
      }
      matches(sel) {
        return sel === selector;
      }
    }
    const cambiar = host.listeners.change[0];
    assert.ok(cambiar, "el bind registra el change");
    cambiar({ target: new Objetivo() });
  } finally {
    if (ElementPrevio === undefined) delete globalThis.Element;
    else globalThis.Element = ElementPrevio;
  }
}

test("rfc: cambiar el selector de Pagos limpia el estado y repinta", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    dispararCambio(host, "[data-th-pagos-rfc]", "b");
    assert.equal(tablasHibridoState.clientId, "b");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: cambiar el selector del toolbar limpia por el mismo camino", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesionYCarga();
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    dispararCambio(host, "[data-th-client]", "b");
    assert.equal(tablasHibridoState.clientId, "b");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    assert.equal(avisos, 1, "el cambio repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("rfc: cambiar de RFC en mitad de una carga descarta su resultado", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "a";
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    let cambiado = false;
    const modelo = await cargarZipPagos(ZIP_BYTES, {
      onUpdate: () => {
        if (!cambiado && tablasHibridoState.pagosCarga.procesados >= 1) {
          cambiado = true;
          cambiarRfcPagos("b");
        }
      },
    });
    assert.equal(cambiado, true, "el cambio ocurrió en mitad de la carga");
    assert.equal(modelo, null, "la carga del RFC anterior no devuelve modelo");
    assert.equal(tablasHibridoState.clientId, "b");
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    assert.equal(tablasHibridoState.pagosCarga.procesados, 0);
  } finally {
    resetTablasHibridoWorkspace();
  }
});
