// C1 — Funciones de creación de Nora: artefactos contables bajo
// demanda, a base de las herramientas de ContaIA.
//
// La creación es determinista y solo cuando el usuario lo pide: el
// prompt o el botón dejan una propuesta estructurada con vista previa
// (Aplicar/Descartar, deshacer), como las propuestas G3. Los datos
// salen de las herramientas (el catálogo de Pólizas, el libro diario
// de la sesión); las tablas oficiales solo aportan los parámetros,
// verificados con su fuente y su vigencia (Anexo 24 RMF 2026 para
// los agrupadores). Nada se inventa: una cuenta sin agrupador
// verificable se lista sin agrupador.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos salvo el ZIP del fixture del Paso 11, y los números
// esperados se leen de su hoja tests/fixtures/pagos-demo.esperado.json.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CREADORES_NORA,
  crearCatalogoCuentas,
  crearPropuestaArtefacto,
  crearTablaDinamica,
  creadorNoraPorId,
  detectarCreacionNora,
  sanearArtefacto,
  sanearArtefactosCreados,
} from "../src/tablas-hibrido/pagos/nora-creacion.js";
import { DEFAULT_JOURNAL_ACCOUNTS } from "../src/journal/catalog.js";
import { MAPA_CUENTAS_SAT } from "../src/tablas-hibrido/pagos/datos/agrupadores-sat.js";
import {
  aplicarPropuestaRejilla,
  cambiarPestanaPagos,
  crearSesionPagos,
  deshacerPropuestaRejilla,
  ejecutarCreacionNora,
  renderArtefactosCreados,
  renderContenidoPestanaPagos,
  renderPestanasPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { pickPagosDraftState } from "../src/tablas-hibrido/session-persistence.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC_A = "AAA010101AAA";

function artefactoCatalogo() {
  return crearCatalogoCuentas({
    catalogoDiario: DEFAULT_JOURNAL_ACCOUNTS,
    cuentasLibro: ["Bancos", "Clientes"],
    agrupadores: MAPA_CUENTAS_SAT,
  });
}

async function modeloFixture() {
  const extraidos = await extractXmlEntries(ZIP_BYTES);
  const lote = parsePagosLote(extraidos.files);
  return buildPagosModel(lote);
}

test("creacion: el registro trae las seis funciones con sus fuentes y su requisito de carga", () => {
  assert.equal(CREADORES_NORA.length, 6);
  for (const id of ["catalogo", "mayor", "naturaleza", "depreciacion", "dinamica", "retenciones"]) {
    const creador = creadorNoraPorId(id);
    assert.ok(creador, `el creador ${id} existe`);
    assert.ok(typeof creador.fuentes === "string" && creador.fuentes.length, `el creador ${id} declara sus fuentes`);
    assert.equal(typeof creador.requiereCarga, "boolean", `el creador ${id} declara si necesita carga`);
  }
  assert.equal(creadorNoraPorId("catalogo").requiereCarga, false, "el catálogo sale de Pólizas, sin carga");
  assert.equal(creadorNoraPorId("dinamica").requiereCarga, true, "la dinámica resume la sesión cargada");
  assert.equal(creadorNoraPorId("inexistente"), null);
});

test("creacion: detectarCreacionNora exige verbo de creación más el sustantivo de la función", () => {
  assert.equal(detectarCreacionNora("crea el catálogo de cuentas"), "catalogo");
  assert.equal(detectarCreacionNora("¿me generas una tabla dinámica por forma de pago?"), "dinamica");
  assert.equal(detectarCreacionNora("hazme los esquemas de mayor"), "mayor");
  assert.equal(detectarCreacionNora("arma la tabla de naturaleza de las cuentas"), "naturaleza");
  assert.equal(detectarCreacionNora("prepara la tabla de depreciación"), "depreciacion");
  assert.equal(detectarCreacionNora("construye la tabla de retenciones e impuestos"), "retenciones");
  assert.equal(detectarCreacionNora("¿qué es el ISR?"), null, "una pregunta no crea nada");
  assert.equal(detectarCreacionNora("calcula el IVA de $1000"), null, "calcular no es crear una tabla");
  assert.equal(detectarCreacionNora("¿qué cuentas hay en el catálogo?"), null, "preguntar por el catálogo no lo crea");
  assert.equal(detectarCreacionNora("hola"), null);
  assert.equal(detectarCreacionNora(""), null);
});

test("creacion: el catálogo sale del catálogo de Pólizas con el agrupador SAT verificado por nombre", () => {
  const artefacto = artefactoCatalogo();
  assert.equal(artefacto.creadorId, "catalogo");
  assert.equal(artefacto.filas.length, 5, "las 5 cuentas por defecto de Pólizas");
  const porCuenta = Object.fromEntries(artefacto.filas.map((fila) => [fila[1], fila]));
  // La resolución es por nombre, nunca por el prefijo de Pólizas:
  // 101-BANCO es Bancos (en el SAT 101 es Caja y Bancos es 102) y
  // 501-GASTOS es Gastos operativos (en el SAT 501 es Costo de venta).
  assert.deepEqual(porCuenta["Bancos"], ["101-BANCO", "Bancos", "Deudora", "102", "Bancos", "Pólizas"]);
  assert.deepEqual(porCuenta["Clientes"], ["105-CLIENTES", "Clientes", "Deudora", "105", "Clientes", "Pólizas"]);
  assert.deepEqual(porCuenta["Proveedores"], ["201-PROVEEDORES", "Proveedores", "Acreedora", "201", "Proveedores", "Pólizas"]);
  assert.deepEqual(porCuenta["Ventas"], ["401-VENTAS", "Ventas", "Acreedora", "401.01", "Ventas y/o servicios gravados a la tasa general", "Pólizas"]);
  assert.deepEqual(porCuenta["Gastos operativos"], ["501-GASTOS", "Gastos operativos", "Deudora", "601", "Gastos generales", "Pólizas"]);
  assert.ok(artefacto.fuente.includes("Anexo 24"), "la fuente oficial va en el artefacto");
  assert.equal(artefacto.vigencia, "ejercicio fiscal 2026");
  assert.ok(artefacto.origen.includes("Pólizas"), "el origen dice de qué herramienta sale");
});

test("creacion: una cuenta sin agrupador verificable se lista sin agrupador, no se inventa", () => {
  const artefacto = crearCatalogoCuentas({
    catalogoDiario: [{ accountId: "999-OTRA", codeText: "999-OTRA", name: "Otra cuenta rara", nature: "deudora", active: true, imputable: true }],
    cuentasLibro: [],
    agrupadores: MAPA_CUENTAS_SAT,
  });
  assert.equal(artefacto.filas.length, 1);
  assert.equal(artefacto.filas[0][3], "sin agrupador verificado", "la celda lo dice, no se inventa un código SAT");
  assert.ok(!/^\d/.test(artefacto.filas[0][3]), "la celda no parece un código SAT");
  assert.ok(artefacto.descripcion.includes("sin agrupador verificado"), "la descripción lo dice");
});

test("creacion: la tabla dinámica resume por fuente con sus totales", () => {
  const artefacto = crearTablaDinamica({
    movimientos: [
      { fuente: "Pagos", grupo: "03", monto: 100 },
      { fuente: "Pagos", grupo: "03", monto: 50 },
      { fuente: "Pagos", grupo: "01", monto: 25 },
      { fuente: "Libro diario", grupo: "Bancos", debe: 150, haber: 0 },
      { fuente: "Libro diario", grupo: "Clientes", debe: 0, haber: 150 },
    ],
    agruparPor: "fuente",
  });
  assert.equal(artefacto.creadorId, "dinamica");
  assert.deepEqual(artefacto.filas, [
    ["Pagos", 3, 0, 0, 175],
    ["Libro diario", 2, 150, 150, 0],
  ]);
  assert.deepEqual(artefacto.totales, { movimientos: 5, debe: 150, haber: 150, monto: 175 });
  assert.equal(artefacto.columnas[1].tipo, "numero", "el conteo no se formatea como moneda");
  assert.equal(artefacto.columnas[2].tipo, "dinero");
});

test("creacion: la propuesta de artefacto tiene la forma de las propuestas G3", () => {
  const propuesta = crearPropuestaArtefacto({ artefacto: artefactoCatalogo() });
  assert.equal(propuesta.tipo, "artefacto");
  assert.equal(propuesta.estado, "pendiente");
  assert.equal(propuesta.accionable, true);
  assert.equal(propuesta.artefacto.creadorId, "catalogo");
  assert.equal(propuesta.artefacto.filas.length, 5);
  assert.equal(crearPropuestaArtefacto({ artefacto: null }), null);
  assert.equal(crearPropuestaArtefacto({ artefacto: { creadorId: "inexistente", titulo: "X", columnas: [], filas: [] } }), null, "un creador desconocido no propone nada");
});

test("creacion: el saneado pone tope a artefactos, filas, columnas y texto", () => {
  const base = artefactoCatalogo();
  const muchos = Array.from({ length: 51 }, (_, i) => ({ ...base, id: `artefacto-catalogo-${i}` }));
  assert.equal(sanearArtefactosCreados(muchos).length, 50);
  const filasLargas = Array.from({ length: 201 }, (_, i) => [`C${i}`, "Cuenta", "Deudora", "", "", "Pólizas"]);
  assert.equal(sanearArtefacto({ ...base, filas: filasLargas }).filas.length, 200);
  const textoLargo = "x".repeat(500);
  assert.equal(sanearArtefacto({ ...base, descripcion: textoLargo }).descripcion.length, 400);
  assert.deepEqual(sanearArtefactosCreados("no-es-una-lista"), []);
  assert.deepEqual(sanearArtefactosCreados([{ creadorId: "inexistente", titulo: "X", columnas: [], filas: [] }]), [], "un artefacto sin creador válido no se guarda");
});

test("creacion: el borrador guarda y restaura los artefactos; un borrador viejo da la lista vacía", () => {
  const artefacto = artefactoCatalogo();
  const picked = pickPagosDraftState({ artefactos: [artefacto] });
  assert.equal(picked.artefactos.length, 1);
  assert.equal(picked.artefactos[0].creadorId, "catalogo");
  assert.deepEqual(pickPagosDraftState({}).artefactos, []);
});

test("creacion: Creados es la sexta pestaña y sin artefactos queda vacía con su motivo", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(cambiarPestanaPagos("creados"), true);
    assert.equal(tablasHibridoState.pagosPestana, "creados");
    const html = renderPestanasPagos("creados");
    assert.ok(html.includes(`data-th-pagos-pestana="creados" aria-selected="true"`), "Creados es la activa");
    const orden = ["Resumen", "Detalle", "Registro", "Catálogo", "Libro diario", "Creados"];
    let ultimo = -1;
    for (const etiqueta of orden) {
      const posicion = html.indexOf(`>${etiqueta}`);
      assert.ok(posicion > ultimo, `la pestaña ${etiqueta} está en su sitio, en orden`);
      ultimo = posicion;
    }
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("data-th-pagos-creados"), "la vista Creados existe");
    assert.ok(contenido.includes("Sin artefactos creados todavía"), "sin artefactos, la vista queda vacía con su motivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("creacion: la vista Creados dibuja el artefacto con su tabla y su botón Eliminar", () => {
  const html = renderArtefactosCreados([artefactoCatalogo()]);
  assert.ok(html.includes("Catálogo de cuentas"), "el título del artefacto se ve");
  assert.ok(html.includes("Anexo 24"), "la fuente oficial se ve");
  assert.ok(html.includes("ejercicio fiscal 2026"), "la vigencia se ve");
  assert.ok(html.includes("102"), "el agrupador de Bancos se ve");
  assert.ok(html.includes("data-th-artefacto-eliminar="), "el botón Eliminar existe");
  assert.ok(!html.includes("$0.00"), "los conteos no se formatean como moneda");
});

test("creacion: crear el catálogo desde Nora deja la propuesta y Aplicar la guarda en Creados", async () => {
  resetTablasHibridoWorkspace();
  try {
    const propuesta = await ejecutarCreacionNora("catalogo");
    assert.ok(propuesta, "el catálogo se crea sin carga, desde Pólizas");
    assert.equal(propuesta.tipo, "artefacto");
    assert.equal(tablasHibridoState.propuestaRejilla, propuesta);
    const aplicado = aplicarPropuestaRejilla();
    assert.equal(aplicado.ok, true, "Aplicar guarda el artefacto");
    assert.equal(tablasHibridoState.artefactosCreados.length, 1);
    assert.equal(tablasHibridoState.artefactosCreados[0].creadorId, "catalogo");
    assert.equal(tablasHibridoState.propuestaRejilla.estado, "aplicada");
    const deshecho = deshacerPropuestaRejilla();
    assert.equal(deshecho.ok, true, "Deshacer esta propuesta retira el artefacto");
    assert.equal(tablasHibridoState.artefactosCreados.length, 0);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("creacion: la tabla dinámica del fixture resume Pagos y Libro diario con sus totales", async () => {
  resetTablasHibridoWorkspace();
  try {
    const modelo = await modeloFixture();
    tablasHibridoState.clientId = RFC_A;
    const sesion = crearSesionPagos("Cobranza enero");
    assert.equal(sesion.ok, true);
    tablasHibridoState.pagosCarga = { estado: "lista", modelo };
    const propuesta = await ejecutarCreacionNora("dinamica");
    assert.ok(propuesta, "la dinámica se crea con la carga del fixture");
    assert.deepEqual(propuesta.artefacto.filas, [
      ["Pagos", 11, 0, 0, 7703.45],
      ["Libro diario", 22, 7703.45, 7703.45, 0],
    ]);
    assert.deepEqual(propuesta.artefacto.totales, { movimientos: 33, debe: 7703.45, haber: 7703.45, monto: 7703.45 });
    assert.equal(aplicarPropuestaRejilla().ok, true);
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("Tabla dinámica"), "el artefacto aplicado se ve en Creados");
    assert.ok(contenido.includes("7,703.45"), "el total del fixture se ve");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("creacion: sin carga no se crea la dinámica y un creador sin implementar no crea nada", async () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(await ejecutarCreacionNora("dinamica"), null, "la dinámica necesita carga");
    assert.equal(await ejecutarCreacionNora("mayor"), null, "mayor llega en la C2, no se inventa");
    assert.equal(await ejecutarCreacionNora("inexistente"), null);
    assert.equal(tablasHibridoState.propuestaRejilla, null, "sin artefacto no queda propuesta pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
