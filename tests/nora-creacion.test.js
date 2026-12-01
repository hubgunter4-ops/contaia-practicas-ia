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
  calcularRetencion,
  crearCatalogoCuentas,
  crearEsquemaMayor,
  crearPropuestaArtefacto,
  crearTablaDepreciacion,
  crearTablaDinamica,
  crearTablaNaturaleza,
  crearTablaRetenciones,
  creadorNoraPorId,
  detectarCreacionNora,
  movimientosConciliacionDesdeEstado,
  resumenDiotDesdeEstado,
  sanearArtefacto,
  sanearArtefactosCreados,
} from "../src/tablas-hibrido/pagos/nora-creacion.js";
import { DEFAULT_JOURNAL_ACCOUNTS } from "../src/journal/catalog.js";
import { MAPA_CUENTAS_SAT } from "../src/tablas-hibrido/pagos/datos/agrupadores-sat.js";
import { TASAS_DEPRECIACION_ART34, TASAS_DEPRECIACION_ART35, TASAS_DEPRECIACION_META, TOPES_DEDUCIBLES_ART36 } from "../src/tablas-hibrido/pagos/datos/tasas-depreciacion-lisr.js";
import { RETENCIONES_2026, RETENCIONES_META } from "../src/tablas-hibrido/pagos/datos/retenciones.js";
import { SUBSIDIO_EMPLEO_2026, TARIFA_ISR_MENSUAL_2026, calcularIsrTarifa } from "../src/tablas-hibrido/pagos/datos/tarifas-isr-2026.js";
import { EMPLOYMENT_SUBSIDY, ISR_MONTHLY_TARIFF } from "../src/payroll/tables.js";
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
  assert.equal(detectarCreacionNora("crea una tabla de amortización"), "depreciacion");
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
    assert.ok(propuesta.artefacto.descripcion.includes("Conciliación: sin estado guardado"), "la descripción dice que Conciliación no aportó nada");
    assert.ok(propuesta.artefacto.descripcion.includes("DIOT: sin estado guardado"), "la descripción dice que DIOT no aportó nada");
    assert.ok(propuesta.artefacto.descripcion.includes("Nómina: no guarda estado"), "la descripción dice que Nómina no guarda estado");
    assert.equal(aplicarPropuestaRejilla().ok, true);
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("Tabla dinámica"), "el artefacto aplicado se ve en Creados");
    assert.ok(contenido.includes("7,703.45"), "el total del fixture se ve");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("creacion: sin carga no se crea la dinámica ni el mayor", async () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(await ejecutarCreacionNora("dinamica"), null, "la dinámica necesita carga");
    assert.equal(await ejecutarCreacionNora("mayor"), null, "mayor necesita carga");
    assert.equal(await ejecutarCreacionNora("inexistente"), null);
    assert.equal(tablasHibridoState.propuestaRejilla, null, "sin artefacto no queda propuesta pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// C2 — Esquemas de mayor y naturaleza de las cuentas.

test("creacion: el mayor es una cuenta T por cuenta con su Debe, su Haber y su saldo", () => {
  const artefacto = crearEsquemaMayor({
    asientos: [
      { cuenta: "Bancos", debe: 7703.45, haber: null },
      { cuenta: "Clientes", debe: null, haber: 7703.45 },
      { cuenta: "Bancos", debe: 100, haber: 0 },
    ],
    agrupadores: MAPA_CUENTAS_SAT,
  });
  assert.equal(artefacto.creadorId, "mayor");
  assert.deepEqual(artefacto.filas, [
    ["Bancos", "Deudora", 2, 7803.45, 0, "Deudor", 7803.45],
    ["Clientes", "Deudora", 1, 0, 7703.45, "Acreedor", 7703.45],
  ]);
  assert.deepEqual(artefacto.totales, { movimientos: 3, debe: 7803.45, haber: 7703.45 });
  assert.ok(artefacto.origen.includes("Libro diario"), "el origen dice de qué herramienta sale");
  assert.equal(crearEsquemaMayor({ asientos: [] }).filas.length, 0, "sin asientos, el mayor queda vacío");
  assert.ok(crearEsquemaMayor({ asientos: [] }).descripcion.includes("queda vacío"), "sin asientos, el motivo lo dice");
});

test("creacion: la naturaleza dice con qué aumenta y con qué disminuye cada cuenta", () => {
  const artefacto = crearTablaNaturaleza({
    catalogoDiario: DEFAULT_JOURNAL_ACCOUNTS,
    cuentasLibro: [],
    agrupadores: MAPA_CUENTAS_SAT,
  });
  assert.equal(artefacto.creadorId, "naturaleza");
  assert.equal(artefacto.filas.length, 5);
  const porCuenta = Object.fromEntries(artefacto.filas.map((fila) => [fila[1], fila]));
  assert.deepEqual(porCuenta["Bancos"], ["101-BANCO", "Bancos", "Deudora", "Cargo (Debe)", "Abono (Haber)", "102"]);
  assert.deepEqual(porCuenta["Proveedores"], ["201-PROVEEDORES", "Proveedores", "Acreedora", "Abono (Haber)", "Cargo (Debe)", "201"]);
  assert.deepEqual(porCuenta["Ventas"], ["401-VENTAS", "Ventas", "Acreedora", "Abono (Haber)", "Cargo (Debe)", "401.01"]);
  assert.ok(artefacto.fuente.includes("Anexo 24"), "la fuente oficial va en el artefacto");
});

test("creacion: crear el mayor y la naturaleza desde Nora deja sus propuestas y se aplican en Creados", async () => {
  resetTablasHibridoWorkspace();
  try {
    const modelo = await modeloFixture();
    tablasHibridoState.clientId = RFC_A;
    const sesion = crearSesionPagos("Cobranza enero");
    assert.equal(sesion.ok, true);
    tablasHibridoState.pagosCarga = { estado: "lista", modelo };
    const mayor = await ejecutarCreacionNora("mayor");
    assert.ok(mayor, "el mayor se crea con la carga del fixture");
    assert.deepEqual(mayor.artefacto.filas, [
      ["Bancos", "Deudora", 11, 7703.45, 0, "Deudor", 7703.45],
      ["Clientes", "Deudora", 11, 0, 7703.45, "Acreedor", 7703.45],
    ]);
    assert.equal(aplicarPropuestaRejilla().ok, true);
    const naturaleza = await ejecutarCreacionNora("naturaleza");
    assert.ok(naturaleza, "la naturaleza se crea con la carga");
    assert.equal(naturaleza.artefacto.filas.length, 5);
    assert.equal(aplicarPropuestaRejilla().ok, true);
    assert.equal(tablasHibridoState.artefactosCreados.length, 2, "mayor y naturaleza quedan en Creados");
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("Esquemas de mayor"), "el mayor se ve en Creados");
    assert.ok(contenido.includes("Naturaleza de las cuentas"), "la naturaleza se ve en Creados");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("creacion: la naturaleza se crea sin carga, desde Pólizas", async () => {
  resetTablasHibridoWorkspace();
  try {
    const propuesta = await ejecutarCreacionNora("naturaleza");
    assert.ok(propuesta, "la naturaleza sale de Pólizas, sin carga");
    assert.equal(propuesta.artefacto.filas.length, 5);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// C3 — Depreciación y amortización (LISR arts. 34–36, vigencia 2026).

const TASAS_C3 = {
  art34: TASAS_DEPRECIACION_ART34,
  art35: TASAS_DEPRECIACION_ART35,
  topes: TOPES_DEDUCIBLES_ART36,
  meta: TASAS_DEPRECIACION_META,
};

test("creacion: la tabla de depreciación sin activos trae las tasas oficiales de la LISR", () => {
  const artefacto = crearTablaDepreciacion({ tasas: TASAS_C3 });
  assert.equal(artefacto.creadorId, "depreciacion");
  assert.equal(artefacto.filas.length, 43, "26 del art. 34 + 14 del art. 35 + 3 topes del art. 36");
  assert.deepEqual(artefacto.totales, { renglones: 43, articulo34: 26, articulo35: 14, topes: 3 });
  const porFraccion = Object.fromEntries(artefacto.filas.map((fila) => [`${fila[0]}-${fila[1]}`, fila]));
  assert.equal(porFraccion["Art. 34-VII"][3], "30%", "computadoras personales, 30% anual");
  assert.ok(porFraccion["Art. 34-VII"][2].includes("Computadoras"), "el bien es el del art. 34");
  assert.equal(porFraccion["Art. 35-X"][3], "20%", "restaurantes, 20% anual");
  assert.deepEqual(
    artefacto.filas.filter((fila) => fila[0] === "Art. 36").map((fila) => fila[4]),
    [175000, 250000, 8600000],
    "topes del art. 36: automóviles, eléctricos y aviones",
  );
  assert.ok(artefacto.fuente.includes("Impuesto sobre la Renta"), "la fuente oficial va en el artefacto");
  assert.equal(artefacto.vigencia, "2026-01-01/2026-12-31");
  assert.ok(artefacto.descripcion.includes("2027"), "la advertencia de 2027 va en la descripción");
});

test("creacion: la cédula en línea recta programa cada activo año por año con su tasa", () => {
  const artefacto = crearTablaDepreciacion({
    activos: [{ descripcion: "Laptop", costo: 20000, tasa: 0.30 }],
    tasas: TASAS_C3,
  });
  assert.equal(artefacto.creadorId, "depreciacion");
  assert.deepEqual(artefacto.filas, [
    ["Laptop", 1, 6000, 6000, 14000],
    ["Laptop", 2, 6000, 12000, 8000],
    ["Laptop", 3, 6000, 18000, 2000],
    ["Laptop", 4, 2000, 20000, 0],
  ]);
  assert.deepEqual(artefacto.totales, { activos: 1, costoTotal: 20000, depreciacionPrimerAno: 6000 });
});

test("creacion: la cédula resuelve la tasa por fracción de la LISR y no programa sin tasa verificada", () => {
  const artefacto = crearTablaDepreciacion({
    activos: [
      { descripcion: "Servidor", costo: 30000, tipoActivo: "VII" },
      { descripcion: "Cosa rara", costo: 5000, tipoActivo: "no existe" },
      { descripcion: "Sin costo", costo: 0, tasa: 0.25 },
    ],
    tasas: TASAS_C3,
  });
  assert.equal(artefacto.filas.length, 4, "solo el servidor se programa");
  assert.equal(artefacto.filas[0][2], 9000, "30% de 30000 el primer año");
  assert.equal(artefacto.filas[3][4], 0, "el último año el valor en libros llega a cero");
  assert.ok(artefacto.descripcion.includes("1 activo sin tasa verificada"), "el activo sin tasa se cuenta, no se inventa");
  assert.ok(artefacto.descripcion.includes("1 activo sin costo válido"), "el activo sin costo se cuenta");
  assert.deepEqual(artefacto.totales, { activos: 1, costoTotal: 30000, depreciacionPrimerAno: 9000 });
});

test("creacion: la cédula con tasa del 100% deprecia el activo en un solo año", () => {
  const artefacto = crearTablaDepreciacion({
    activos: [{ descripcion: "Toro", costo: 10000, tipoActivo: "IX" }],
    tasas: TASAS_C3,
  });
  assert.deepEqual(artefacto.filas, [["Toro", 1, 10000, 10000, 0]]);
});

test("creacion: crear la depreciación desde Nora deja la tabla de tasas sin carga, en Creados", async () => {
  resetTablasHibridoWorkspace();
  try {
    const propuesta = await ejecutarCreacionNora("depreciacion");
    assert.ok(propuesta, "la tabla de tasas se crea sin carga");
    assert.equal(propuesta.artefacto.creadorId, "depreciacion");
    assert.equal(propuesta.artefacto.filas.length, 43);
    assert.equal(aplicarPropuestaRejilla().ok, true);
    assert.equal(tablasHibridoState.artefactosCreados.length, 1);
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("Depreciación y amortización"), "la tabla de tasas se ve en Creados");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// C4 — Tabla dinámica con Conciliación y DIOT.

const ESTADO_CONCILIACION = {
  fileName: "estado-enero.csv",
  fileSize: 120,
  fileKind: "csv",
  delimiter: ",",
  sheetName: "",
  csvText: "",
  headerRow: 0,
  rawRows: [
    ["Fecha", "Descripción", "Importe"],
    ["05/01/2026", "Depósito cliente", "1,250.50"],
    ["06/01/2026", "Pago proveedor", "-300.00"],
    ["07/01/2026", "Sin importe", ""],
    ["08/01/2026", "Otro depósito", "500"],
  ],
  mapping: { date: "0", amount: "2", description: "1", reference: "", currency: "", direction: "" },
  settings: { dateFormat: "dmy", decimalMark: ".", amountConvention: "signed", defaultCurrency: "MXN", sourceType: "both" },
};

test("creacion: la dinámica lee los movimientos del extracto guardado de Conciliación", () => {
  const resultado = movimientosConciliacionDesdeEstado(ESTADO_CONCILIACION);
  assert.equal(resultado.archivo, "estado-enero.csv");
  assert.equal(resultado.validos, 3);
  assert.equal(resultado.descartados, 1, "la fila sin importe se descarta, no se inventa");
  assert.equal(resultado.sinMapeo, false);
  assert.deepEqual(resultado.movimientos, [
    { fuente: "Conciliación", grupo: "2026-01", mes: "2026-01", debe: 1250.5, haber: 0, monto: 1250.5 },
    { fuente: "Conciliación", grupo: "2026-01", mes: "2026-01", debe: 0, haber: 300, monto: 300 },
    { fuente: "Conciliación", grupo: "2026-01", mes: "2026-01", debe: 500, haber: 0, monto: 500 },
  ]);
  const dinamica = crearTablaDinamica({ movimientos: resultado.movimientos, agruparPor: "fuente" });
  assert.deepEqual(dinamica.filas, [["Conciliación", 3, 1750.5, 300, 2050.5]]);
  assert.deepEqual(dinamica.totales, { movimientos: 3, debe: 1750.5, haber: 300, monto: 2050.5 });
});

test("creacion: sin mapeo de fecha e importe la Conciliación no se lee ni se cuenta como descartada", () => {
  const resultado = movimientosConciliacionDesdeEstado({
    ...ESTADO_CONCILIACION,
    mapping: { date: "", amount: "", description: "", reference: "", currency: "", direction: "" },
  });
  assert.equal(resultado.sinMapeo, true);
  assert.equal(resultado.movimientos.length, 0);
  assert.equal(resultado.descartados, 0);
  assert.deepEqual(movimientosConciliacionDesdeEstado(null), { movimientos: [], validos: 0, descartados: 0, archivo: "", sinMapeo: false });
});

test("creacion: la revisión de DIOT solo trae su periodo y sus fuentes, sin movimientos", () => {
  assert.deepEqual(resumenDiotDesdeEstado({ context: { period: "2026-01" }, selectedSourceIds: ["a", "b"] }), { periodo: "2026-01", fuentes: 2 });
  assert.deepEqual(resumenDiotDesdeEstado({ context: {}, selectedSourceIds: [] }), { periodo: "", fuentes: 0 });
  assert.equal(resumenDiotDesdeEstado(null), null);
  assert.equal(resumenDiotDesdeEstado({}).periodo, "", "sin contexto, el periodo queda vacío");
});

// C5 — Retenciones e impuestos 2026 (LISR/LIVA/RLIVA/LIF, Anexo 8).

test("creacion: la tabla de retenciones trae las 10 vigentes 2026 con su tasa y su fundamento", () => {
  const artefacto = crearTablaRetenciones({ retenciones: { filas: RETENCIONES_2026, meta: RETENCIONES_META } });
  assert.equal(artefacto.creadorId, "retenciones");
  assert.equal(artefacto.filas.length, 10);
  assert.deepEqual(artefacto.totales, { retenciones: 10, isr: 6, iva: 4 });
  const porId = Object.fromEntries(RETENCIONES_2026.map((retencion, indice) => [retencion.id, artefacto.filas[indice]]));
  assert.equal(porId["isr-honorarios-pf-a-pm"][4], "10%", "honorarios PF a PM, 10% (art. 106)");
  assert.equal(porId["isr-arrendamiento-pf-a-pm"][4], "10%", "arrendamiento PF a PM, 10% (art. 116)");
  assert.equal(porId["isr-resico-pf-a-pm"][4], "1.25%", "RESICO PF a PM, 1.25% (art. 113-J)");
  assert.equal(porId["isr-dividendos"][4], "10%", "dividendos, 10% adicional (art. 140)");
  assert.equal(porId["isr-intereses-sistema-financiero"][4], "0.90%", "intereses, 0.90% anual (LIF 2026 art. 24)");
  assert.equal(porId["isr-salarios"][4], "—", "salarios no tiene tasa fija: tarifa progresiva");
  assert.equal(porId["iva-dos-terceras-partes"][4], "2/3 del IVA trasladado", "IVA 2/3 partes (RLIVA art. 3-I)");
  assert.equal(porId["iva-autotransporte-terrestre"][4], "4%", "autotransporte, 4% (RLIVA art. 3-II)");
  assert.equal(porId["iva-extranjero-sin-establecimiento"][4], "100% del IVA trasladado", "extranjero sin establecimiento, 100% (LIVA 1-A-III)");
  assert.equal(porId["iva-desperdicios"][4], "—", "desperdicios: porcentaje no verificado, sin tasa inventada");
  assert.ok(!artefacto.filas.some((fila) => String(fila[1]).includes("subcontratacion")), "la retención derogada del 6% no está en la tabla");
  assert.equal(artefacto.vigencia, "2026-01-01/2026-12-31");
  assert.ok(artefacto.descripcion.includes("derogado"), "la descripción advierte de la derogación del 6%");
});

test("creacion: calcularRetencion calcula las tasas fijas y no calcula sin tasa única", () => {
  const porId = Object.fromEntries(RETENCIONES_2026.map((retencion) => [retencion.id, retencion]));
  assert.equal(calcularRetencion({ retencion: porId["isr-honorarios-pf-a-pm"], base: 50000 }), 5000);
  assert.equal(calcularRetencion({ retencion: porId["isr-resico-pf-a-pm"], base: 80000 }), 1000);
  assert.equal(calcularRetencion({ retencion: porId["isr-dividendos"], base: 100000 }), 10000);
  assert.equal(calcularRetencion({ retencion: porId["iva-autotransporte-terrestre"], base: 10000 }), 400);
  assert.equal(calcularRetencion({ retencion: porId["iva-dos-terceras-partes"], base: 16000 }), 10666.67, "2/3 de $16,000 de IVA trasladado");
  assert.equal(calcularRetencion({ retencion: porId["iva-extranjero-sin-establecimiento"], base: 16000 }), 16000);
  assert.equal(calcularRetencion({ retencion: porId["isr-salarios"], base: 20000 }), null, "salarios usa la tarifa, no una tasa");
  assert.equal(calcularRetencion({ retencion: porId["isr-intereses-sistema-financiero"], base: 100000 }), null, "intereses: tasa anual, falta la proporción del tiempo");
  assert.equal(calcularRetencion({ retencion: porId["iva-desperdicios"], base: 10000 }), null, "desperdicios: porcentaje no verificado");
  assert.equal(calcularRetencion({ retencion: porId["isr-honorarios-pf-a-pm"], base: 0 }), null, "sin base no hay retención");
  assert.equal(calcularRetencion({ retencion: null, base: 10000 }), null);
});

test("creacion: la tarifa ISR mensual de Nómina y la del Anexo 8 calculan lo mismo", () => {
  // Base $20,000: renglón 6 (17,533.65–35,362.83), cuota 1,856.84 + 21.36% del excedente.
  const porTarifa = calcularIsrTarifa(20000, TARIFA_ISR_MENSUAL_2026);
  assert.ok(Math.abs(porTarifa - 2383.65) < 0.01, `la tarifa del Anexo 8 da $2,383.65 (dio ${porTarifa})`);
  const renglon = ISR_MONTHLY_TARIFF[5];
  const porNominaCents = renglon.fixedFeeCents + (renglon.ratePer100k / 100000) * (2000000 - renglon.lowerCents);
  assert.ok(Math.abs(porNominaCents / 100 - 2383.65) < 0.01, `el módulo de Nómina da $2,383.65 (dio ${porNominaCents / 100})`);
  assert.ok(Math.abs(porTarifa - porNominaCents / 100) < 0.01, "ambas tablas coinciden");
  assert.equal(SUBSIDIO_EMPLEO_2026.montoMensualFebDic, 535.65, "subsidio feb–dic 2026");
  assert.equal(EMPLOYMENT_SUBSIDY.monthlyCents, 53565, "Nómina trae el mismo subsidio, en centavos");
  assert.equal(TARIFA_ISR_MENSUAL_2026.length, 11, "la tarifa mensual tiene 11 renglones");
  assert.equal(ISR_MONTHLY_TARIFF.length, 11, "Nómina trae los mismos 11 renglones");
});

test("creacion: crear las retenciones desde Nora deja la tabla sin carga, en Creados", async () => {
  resetTablasHibridoWorkspace();
  try {
    const propuesta = await ejecutarCreacionNora("retenciones");
    assert.ok(propuesta, "la tabla de retenciones se crea sin carga");
    assert.equal(propuesta.artefacto.creadorId, "retenciones");
    assert.equal(propuesta.artefacto.filas.length, 10);
    assert.equal(aplicarPropuestaRejilla().ok, true);
    assert.equal(tablasHibridoState.artefactosCreados.length, 1);
    const contenido = renderContenidoPestanaPagos({ pestana: "creados" });
    assert.ok(contenido.includes("Retenciones e impuestos 2026"), "la tabla se ve en Creados");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
