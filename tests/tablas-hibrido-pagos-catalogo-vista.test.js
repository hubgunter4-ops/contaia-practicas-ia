// Fase 5, Paso 3 — Pestaña Catálogo y hoja Catalogo_Escenarios.
//
// La pestaña Catálogo muestra la matriz de `catalogo.js`: es la
// única vista sin filtro por usuario, RFC ni sesión, y su cabecera
// lo dice. La vista no depende de la sesión activa ni de ninguna
// carga: se ve igual con y sin sesión, con y sin carga, y nunca
// muestra en ella ningún dato de sesión. Las columnas son las de
// la matriz (id, nombre, descripción, qué debería pasar y una por
// regla V1–V8 con su veredicto esperado), las mismas que la hoja
// Catalogo_Escenarios del workbook: un solo módulo alimenta las
// dos superficies, así que no pueden divergir.
//
// Los veredictos esperados se leen de la matriz, no se escriben a
// mano: este test no repite lo que `catalogo.js` ya dice, lo
// comprueba fila a fila. Ninguna cifra del fixture aparece aquí:
// el catálogo describe casos, no el lote de pruebas.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  cambiarPestanaPagos,
  cargarZipPagos,
  crearSesionPagos,
  renderCatalogoPagos,
  renderContenidoPestanaPagos,
  renderPestanasPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  ESCENARIOS_PAGOS,
  REGLAS_CATALOGO,
} from "../src/tablas-hibrido/pagos/core/catalogo.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

const RFC_A = "AAA010101AAA";
const PERFIL = {
  id: RFC_A,
  name: "Empresa Ejemplo SA de CV",
  rfc: RFC_A,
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

// Las filas de la tabla, en orden, como listas de celdas: la
// primera es el encabezado, las demás son los escenarios.
function filasTabla(html) {
  const cuerpo = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  return cuerpo.split("<tr>").slice(1).map((fila) =>
    [...fila.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((celda) => celda[1]));
}

test("catalogo: la vista lista los 15 escenarios de la matriz, con sus datos", () => {
  const html = renderCatalogoPagos();
  assert.ok(html.includes(`data-th-pagos-catalogo`), "la vista Catálogo existe");
  assert.ok(
    html.includes("Esta vista no se filtra por usuario, RFC ni sesión"),
    "la cabecera dice que no tiene filtro por usuario, RFC ni sesión",
  );
  const encabezado = html.slice(html.indexOf("<thead>"), html.indexOf("</thead>"));
  for (const columna of ["Escenario", "Nombre", "Descripción", "Qué debería pasar", ...REGLAS_CATALOGO]) {
    assert.ok(encabezado.includes(`<th>${columna}</th>`), `el encabezado lleva la columna ${columna}`);
  }
  const filas = filasTabla(html);
  assert.equal(filas.length, ESCENARIOS_PAGOS.length, "una fila por escenario de la matriz");
  assert.equal(ESCENARIOS_PAGOS.length, 15, "la matriz tiene 15 escenarios");
  for (let i = 0; i < ESCENARIOS_PAGOS.length; i += 1) {
    const escenario = ESCENARIOS_PAGOS[i];
    const fila = filas[i];
    assert.equal(fila[0], escenario.id, `la fila ${i + 1} es ${escenario.id}`);
    assert.equal(fila[1], escenario.nombre);
    assert.equal(fila[2], escenario.descripcion);
    assert.equal(fila[3], escenario.deberiaPasar);
    for (let j = 0; j < REGLAS_CATALOGO.length; j += 1) {
      assert.equal(
        fila[4 + j],
        escenario.validaciones[REGLAS_CATALOGO[j]],
        `${escenario.id} lleva en ${REGLAS_CATALOGO[j]} el veredicto de la matriz`,
      );
    }
  }
});

test("catalogo: los veredictos que marcan algo son los de la matriz, sin resumir", () => {
  const html = renderCatalogoPagos();
  const filas = filasTabla(html);
  const porId = Object.fromEntries(filas.map((fila) => [fila[0], fila]));
  // Los seis escenarios que marcan algo, con su regla exacta: son
  // los únicos veredictos distintos de "correcta" de toda la
  // matriz, y la vista los muestra en su columna, no resumidos.
  assert.equal(porId["ESC-09"][4], "error", "ESC-09 marca V1");
  assert.equal(porId["ESC-11"][11], "aviso", "ESC-11 marca V8");
  assert.equal(porId["ESC-12"][6], "error", "ESC-12 marca V3");
  assert.equal(porId["ESC-12"][10], "error", "ESC-12 marca V7");
  assert.equal(porId["ESC-13"][5], "error", "ESC-13 marca V2");
  assert.equal(porId["ESC-14"][7], "aviso", "ESC-14 marca V4");
  assert.equal(porId["ESC-15"][8], "error", "ESC-15 marca V5");
  const marcados = filas.flat().filter((celda) => celda === "error" || celda === "aviso");
  assert.equal(marcados.length, 7, "solo siete celdas marcan algo en toda la matriz");
  assert.equal(filas.flat().filter((celda) => celda === "correcta").length, 15 * 8 - 7);
});

test("catalogo: la pestaña está activa y se puede elegir", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(cambiarPestanaPagos("catalogo"), true, "Catálogo se activa en la Fase 5, Paso 3");
    assert.equal(tablasHibridoState.pagosPestana, "catalogo");
    const html = renderPestanasPagos("catalogo");
    assert.ok(html.includes(`data-th-pagos-pestana="catalogo" aria-selected="true"`), "Catálogo es la activa");
    assert.ok(!html.includes(`data-th-pagos-pestana="catalogo" disabled`), "Catálogo ya no está deshabilitada");
    assert.ok(!html.includes("Llega en la Fase 5"), "Catálogo ya no explica cuándo llega: ya llegó");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("catalogo: el contenido se ve igual con y sin sesión, con y sin carga", async () => {
  const sinNada = renderContenidoPestanaPagos({ pestana: "catalogo", breadcrumb: breadcrumbPagos({}), carga: null });
  assert.ok(sinNada.includes(`data-th-pagos-catalogo`), "sin jerarquía ni carga, el Catálogo se muestra");
  assert.ok(sinNada.includes(`data-th-pagos-contenido="catalogo"`), "el contenido es el de Catálogo");
  assert.ok(!sinNada.includes("Falta identificar al usuario"), "sin jerarquía no hay motivo de breadcrumb");
  assert.ok(!sinNada.includes("Sin carga todavía"), "sin carga no hay motivo de carga");
  conSesion();
  try {
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo);
    const conTodo = renderContenidoPestanaPagos({
      pestana: "catalogo",
      breadcrumb: breadcrumbCompleto(),
      carga: { estado: "lista", modelo },
    });
    assert.equal(conTodo, sinNada, "con sesión y carga, el Catálogo es idéntico");
    assert.ok(!conTodo.includes(RFC_A), "el Catálogo no muestra el RFC de la sesión");
    assert.ok(!conTodo.includes("Cobranza enero"), "el Catálogo no muestra el nombre de la sesión");
    assert.ok(!conTodo.includes("manuel"), "el Catálogo no muestra el usuario");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("catalogo: con otra sesión, la vista es la misma (sin datos de sesión)", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "BBB010101BBB";
    const resultado = crearSesionPagos("Cobranza febrero");
    assert.equal(resultado.ok, true);
    const otra = renderContenidoPestanaPagos({
      pestana: "catalogo",
      breadcrumb: breadcrumbPagos({ usuario: "otra", rfc: "BBB010101BBB", sesion: "Cobranza febrero" }),
      carga: null,
    });
    const primera = renderContenidoPestanaPagos({ pestana: "catalogo", breadcrumb: breadcrumbPagos({}), carga: null });
    assert.equal(otra, primera, "el Catálogo no cambia con la sesión");
    assert.ok(!otra.includes("BBB010101BBB"), "el Catálogo no muestra el RFC de la otra sesión");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
