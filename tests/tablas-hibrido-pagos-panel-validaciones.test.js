// Fase 2, Paso 20 — Panel de validaciones con la presentación común.
//
// El panel presenta V1–V8 en un solo sitio, con el formato de
// computeValidations (spec §9): por regla, si aplica o no aplica,
// cuántas filas afecta y el salto a la primera fila afectada en
// Detalle o Registro. Las reglas desactivadas por la configuración
// de la sesión se muestran como "desactivada en esta sesión" y
// nunca desaparecen. El criterio de cierre de la Fase 2 también se
// fija aquí: ninguna regla dispara como error en el fixture limpio
// (solo el aviso documentado de V3).
//
// Los datos de prueba se construyen aquí mismo: modelos a mano y
// el ZIP del fixture del Paso 11 con su hoja de números esperados.
// Este test no escribe ninguna cifra del video como valor esperado
// en el código de producción: los conteos del fixture se leen de
// la hoja o del modelo construido desde el fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  renderContenidoPestanaPagos,
  renderPanelValidacionesPagos,
  renderValidacionV1Pagos,
  renderValidacionV2Pagos,
  resetTablasHibridoWorkspace,
  saltarAValidacionPagos,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  computeValidationsPagos,
  primeraFilaAfectadaPagos,
} from "../src/tablas-hibrido/pagos/core/validations.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture.
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const modelo = buildPagosModel(parsePagosLote(files));
  return modelo;
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

function complemento(id, { uuid = null, fecha = "2026-01-15T10:00:00", total = null, archivo = "prueba.xml", operaciones = [] } = {}) {
  return { id, archivo, uuid, fecha, rfcEmisor: null, rfcReceptor: null, total, operaciones };
}

function operacion(id, { complementoId = 0, monto = 490, fechaPago = "2026-01-14T10:00:00", formaPago = "03", moneda = "MXN", numOperacion = `OP-2026-${String(id).padStart(3, "0")}`, documentos = [] } = {}) {
  return {
    id, complementoId, fechaPago, formaPago, moneda, monto, numOperacion,
    rfcEmisorCtaOrd: null, nomBancoOrdExt: null, ctaOrdenante: null,
    rfcEmisorCtaBen: null, ctaBeneficiario: null, documentos,
  };
}

function documento(id, operacionId, { idDocumento = `doc-${id}`, serie = "A", folio = String(1000 + id), monedaDR = "MXN", numParcialidad = 1, impSaldoAnt = 490, impPagado = 490, impSaldoInsoluto = 0 } = {}) {
  return {
    id, operacionId, idDocumento, serie, folio, monedaDR, numParcialidad,
    impSaldoAnt, impPagado, impSaldoInsoluto,
  };
}

function modelo(complementos, operaciones, documentos) {
  return { complementos, operaciones, documentos, errores: [], noAplica: [] };
}

// Un modelo mínimo con una sola operación y su documento, que cuadra
// en todas las reglas salvo que se indique lo contrario: V1 con
// monto igual a la suma de sus documentos, V2 con insoluto igual a
// Ant menos Pagado, V3 en parcialidad 1, V4 con clave 03, V6 con el
// pago antes que su comprobante y V8 con la misma moneda en pago y
// documento. V5 y V7 no aplican: el complemento no trae total ni UUID.
function modeloLimpio() {
  const doc = documento(0, 0);
  const op = operacion(0, { documentos: [0] });
  return modelo([complemento(0, { operaciones: [0] })], [op], [doc]);
}

// El mismo modelo limpio, pero con la operación sin cuadrar en V1:
// su documento paga 400 de un monto de 490.
function modeloConErrorV1() {
  const doc = documento(0, 0, { impSaldoAnt: 400, impPagado: 400, impSaldoInsoluto: 0 });
  const op = operacion(0, { monto: 490, documentos: [0] });
  return modelo([complemento(0, { operaciones: [0] })], [op], [doc]);
}

// El mismo modelo limpio, pero con el documento incoherente en V2:
// Ant 1000, Pagado 400, Insoluto 999 (el esperado es 600).
function modeloConErrorV2() {
  const doc = documento(0, 0, { impSaldoAnt: 1000, impPagado: 400, impSaldoInsoluto: 999 });
  const op = operacion(0, { monto: 400, documentos: [0] });
  return modelo([complemento(0, { operaciones: [0] })], [op], [doc]);
}

function lineasPanel(html) {
  return html.match(/data-th-pagos-panel-regla="/g) || [];
}

function botonesSalto(html) {
  return html.match(/data-th-pagos-salto-validacion="/g) || [];
}

test("computeValidationsPagos devuelve las ocho reglas en el orden numerado V1–V8", async () => {
  const resultado = computeValidationsPagos(await modeloDelFixture());
  assert.deepEqual(
    resultado.reglas.map((item) => item.regla),
    ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"],
  );
  for (const item of resultado.reglas) {
    assert.equal(item.desactivada, undefined, `${item.regla} no va desactivada por defecto`);
  }
});

test("criterio de cierre de la Fase 2: ninguna regla dispara como error en el fixture limpio", async () => {
  const resultado = computeValidationsPagos(await modeloDelFixture());
  const porRegla = new Map(resultado.reglas.map((item) => [item.regla, item]));
  // Correctas por regla, contra la hoja de números esperados: las
  // operaciones y los documentos del fixture son 11 y 10; los
  // complementos, 15.
  assert.equal(porRegla.get("V1").correctas, 9);
  assert.equal(porRegla.get("V1").operaciones, 9);
  assert.equal(porRegla.get("V2").correctas, 10);
  assert.equal(porRegla.get("V2").documentos, 10);
  assert.equal(porRegla.get("V3").correctas, 9);
  assert.equal(porRegla.get("V3").documentos, 10);
  assert.equal(porRegla.get("V4").correctas, 11);
  assert.equal(porRegla.get("V4").operaciones, 11);
  assert.equal(porRegla.get("V5").correctas, 10);
  assert.equal(porRegla.get("V5").complementos, 10);
  assert.equal(porRegla.get("V6").correctas, 11);
  assert.equal(porRegla.get("V6").operaciones, 11);
  assert.equal(porRegla.get("V7").correctas, 15);
  assert.equal(porRegla.get("V7").complementos, 15);
  assert.equal(porRegla.get("V8").correctas, 10);
  assert.equal(porRegla.get("V8").documentos, 10);
  // Ninguna regla dispara como error en el fixture limpio; el único
  // aviso es el documentado de V3 (la A-1002 en parcialidad 2).
  for (const item of resultado.reglas) {
    assert.equal(item.conError, 0, `${item.regla} no debe tener errores en el fixture`);
    assert.equal(item.noVerificables, item.regla === "V1" ? 2 : item.regla === "V5" ? 5 : 0);
  }
  assert.equal(porRegla.get("V3").conAviso, 1);
  for (const item of resultado.reglas) {
    if (item.regla !== "V3") assert.equal(item.conAviso || 0, 0, `${item.regla} no debe tener avisos en el fixture`);
  }
  assert.equal(ESPERADO.complementos, 15);
  assert.equal(ESPERADO.operaciones, 11);
  assert.equal(ESPERADO.documentos, 10);
});

test("una regla desactivada no se ejecuta y las demás no cambian", async () => {
  const modeloFixture = await modeloDelFixture();
  const base = computeValidationsPagos(modeloFixture);
  const conV2Off = computeValidationsPagos(modeloFixture, {
    validacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas, V2: false },
  });
  assert.deepEqual(conV2Off.reglas[1], {
    regla: "V2",
    aplica: false,
    desactivada: true,
    documentos: 0,
    correctas: 0,
    conError: 0,
    conAviso: 0,
    noVerificables: 0,
    fallos: [],
    avisos: [],
  });
  for (let i = 0; i < 8; i += 1) {
    if (i !== 1) assert.deepEqual(conV2Off.reglas[i], base.reglas[i], `la regla ${i + 1} no debe cambiar al desactivar V2`);
  }
});

test("sin configuración, o con claves ausentes, todas las reglas están activas", async () => {
  const modeloFixture = await modeloDelFixture();
  const base = computeValidationsPagos(modeloFixture);
  assert.deepEqual(computeValidationsPagos(modeloFixture, {}), base);
  assert.deepEqual(computeValidationsPagos(modeloFixture, { validacionesActivas: {} }), base);
  assert.deepEqual(
    computeValidationsPagos(modeloFixture, { validacionesActivas: { V2: false } }),
    computeValidationsPagos(modeloFixture, { validacionesActivas: { V1: true, V2: false, V3: true, V4: true, V5: true, V6: true, V7: true, V8: true } }),
  );
});

test("computeValidationsPagos no cambia el modelo", async () => {
  const modeloFixture = await modeloDelFixture();
  const antes = JSON.stringify(modeloFixture);
  computeValidationsPagos(modeloFixture);
  computeValidationsPagos(modeloFixture, { validacionesActivas: { V1: false } });
  assert.equal(JSON.stringify(modeloFixture), antes);
});

test("computeValidationsPagos exige el modelo", () => {
  assert.throws(() => computeValidationsPagos(null), TypeError);
  assert.throws(() => computeValidationsPagos("un modelo"), TypeError);
  assert.throws(() => computeValidationsPagos(undefined), TypeError);
});

test("primeraFilaAfectadaPagos: las reglas de Registro saltan a Registro", () => {
  const v1 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloConErrorV1()).reglas[0],
    modeloConErrorV1(),
  );
  assert.deepEqual(v1, { pestana: "registro", operacionId: 0, documentoId: null, complementoId: 0 });
  // V4 con la clave 99 (aviso) y V6 con el pago después de su
  // comprobante también saltan a Registro, a la operación.
  const op99 = operacion(0, { formaPago: "99", documentos: [0] });
  const modelo99 = modelo([complemento(0, { operaciones: [0] })], [op99], [documento(0, 0)]);
  const v4 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modelo99).reglas[3],
    modelo99,
  );
  assert.deepEqual(v4, { pestana: "registro", operacionId: 0, documentoId: null, complementoId: 0 });
  const opTarde = operacion(0, { fechaPago: "2026-01-20T10:00:00", documentos: [0] });
  const modeloTarde = modelo([complemento(0, { operaciones: [0] })], [opTarde], [documento(0, 0)]);
  const v6 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloTarde).reglas[5],
    modeloTarde,
  );
  assert.deepEqual(v6, { pestana: "registro", operacionId: 0, documentoId: null, complementoId: 0 });
});

test("primeraFilaAfectadaPagos: las reglas de Detalle saltan a Detalle", () => {
  const v2 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloConErrorV2()).reglas[1],
    modeloConErrorV2(),
  );
  assert.deepEqual(v2, { pestana: "detalle", operacionId: 0, documentoId: 0, complementoId: null });
  // V3 con aviso (parcialidad 2 sin su 1) y V8 con aviso (documento
  // en USD bajo un pago MXN) también saltan a Detalle, al documento.
  const docV3 = documento(0, 0, { numParcialidad: 2 });
  const modeloV3 = modelo([complemento(0, { operaciones: [0] })], [operacion(0, { documentos: [0] })], [docV3]);
  const v3 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloV3).reglas[2],
    modeloV3,
  );
  assert.deepEqual(v3, { pestana: "detalle", operacionId: 0, documentoId: 0, complementoId: null });
  const docV8 = documento(0, 0, { monedaDR: "USD" });
  const modeloV8 = modelo([complemento(0, { operaciones: [0] })], [operacion(0, { documentos: [0] })], [docV8]);
  const v8 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloV8).reglas[7],
    modeloV8,
  );
  assert.deepEqual(v8, { pestana: "detalle", operacionId: 0, documentoId: 0, complementoId: null });
});

test("primeraFilaAfectadaPagos: V5 y V7 resuelven la primera operación del complemento", () => {
  // V5: el complemento 0 tiene total 490 y dos pagos que suman 400.
  const opA = operacion(0, { monto: 200, documentos: [] });
  const opB = operacion(1, { monto: 200, documentos: [] });
  const modeloV5 = modelo(
    [complemento(0, { total: 490, operaciones: [0, 1] })],
    [opA, opB],
    [],
  );
  const v5 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloV5).reglas[4],
    modeloV5,
  );
  assert.deepEqual(v5, { pestana: "registro", operacionId: 0, documentoId: null, complementoId: 0 });
  // V7: el complemento 1 es la segunda copia del UUID del 0 y trae
  // dos operaciones; el salto lleva a su primera operación.
  const opC = operacion(2, { complementoId: 1, monto: 100, documentos: [] });
  const opD = operacion(3, { complementoId: 1, monto: 100, documentos: [] });
  const modeloV7 = modelo(
    [
      complemento(0, { uuid: "AAAA-1", operaciones: [0] }),
      complemento(1, { uuid: "aaaa-1", operaciones: [2, 3] }),
    ],
    [operacion(0, { monto: 100, documentos: [] }), opC, opD],
    [],
  );
  const v7 = primeraFilaAfectadaPagos(
    computeValidationsPagos(modeloV7).reglas[6],
    modeloV7,
  );
  assert.deepEqual(v7, { pestana: "registro", operacionId: 2, documentoId: null, complementoId: 1 });
});

test("primeraFilaAfectadaPagos: sin fila afectada devuelve null", async () => {
  const modeloFixture = await modeloDelFixture();
  const resultado = computeValidationsPagos(modeloFixture);
  assert.equal(primeraFilaAfectadaPagos(resultado.reglas[0], modeloFixture), null);
  assert.equal(primeraFilaAfectadaPagos(null, modeloFixture), null);
  assert.equal(primeraFilaAfectadaPagos({ regla: "V9", aplica: true, fallos: [{ operacionId: 0 }] }, modeloFixture), null);
  const desactivada = computeValidationsPagos(modeloConErrorV1(), {
    validacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas, V1: false },
  }).reglas[0];
  assert.equal(primeraFilaAfectadaPagos(desactivada, modeloConErrorV1()), null);
});

test("el panel con el fixture muestra las ocho reglas y solo V3 lleva botón de salto", async () => {
  const modeloFixture = await modeloDelFixture();
  const panel = renderPanelValidacionesPagos(
    computeValidationsPagos(modeloFixture),
    modeloFixture,
  );
  assert.match(panel, /data-th-pagos-panel-validaciones/);
  assert.equal(lineasPanel(panel).length, 8);
  for (const regla of ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"]) {
    assert.match(panel, new RegExp(`data-th-pagos-panel-regla="${regla}"`), `el panel muestra ${regla}`);
  }
  assert.match(panel, /V1 — Monto del pago cuadra: 9 de 9 operaciones cuadran\./);
  assert.match(panel, /V3 — Parcialidades secuenciales: 9 de 10 documentos cuadran\. 1 aviso\./);
  assert.match(panel, /V5 — Totales del complemento: 10 de 10 complementos cuadran\./);
  assert.match(panel, /V7 — UUID de complemento no duplicado: 15 de 15 complementos cuadran\./);
  assert.equal(botonesSalto(panel).length, 1, "solo V3, con su aviso, lleva salto en el fixture");
  assert.match(panel, /data-th-pagos-salto-validacion="V3"/);
});

test("el panel con V1 manipulada muestra el error con su botón, y V5 y V7 no aplican", () => {
  const panel = renderPanelValidacionesPagos(
    computeValidationsPagos(modeloConErrorV1()),
    modeloConErrorV1(),
  );
  assert.equal(lineasPanel(panel).length, 8);
  assert.match(panel, /V1 — Monto del pago cuadra: 1 de 1 operaciones no cuadran\./);
  assert.match(panel, /data-th-pagos-salto-validacion="V1"/);
  assert.equal(botonesSalto(panel).length, 1);
  assert.match(panel, /V2 — Saldo insoluto coherente: 1 de 1 documentos cuadran\./);
  assert.match(panel, /V5 — Totales del complemento: no aplica, no hay complementos para revisar\./);
  assert.match(panel, /V7 — UUID de complemento no duplicado: no aplica, no hay complementos para revisar\./);
});

test("el panel con V2 desactivada la muestra como desactivada y sin botón", () => {
  const panel = renderPanelValidacionesPagos(
    computeValidationsPagos(modeloConErrorV2(), {
      validacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas, V2: false },
    }),
    modeloConErrorV2(),
  );
  assert.match(panel, /V2 — Saldo insoluto coherente: desactivada en esta sesión\./);
  assert.doesNotMatch(panel, /data-th-pagos-salto-validacion="V2"/);
  assert.match(panel, /V1 — Monto del pago cuadra: 1 de 1 operaciones cuadran\./);
  assert.equal(botonesSalto(panel).length, 0, "V2 desactivada no tiene salto y el resto cuadra");
});

test("el bloque de una regla desactivada dice que está desactivada, y el contenido no marca sus filas", () => {
  const desactivadaV1 = computeValidationsPagos(modeloConErrorV1(), {
    validacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas, V1: false },
  }).reglas[0];
  assert.match(
    renderValidacionV1Pagos(desactivadaV1),
    /V1 — Monto del pago cuadra: desactivada en esta sesión\./,
  );
  const desactivadaV2 = computeValidationsPagos(modeloConErrorV2(), {
    validacionesActivas: { ...PAGOS_DEFAULTS.validacionesActivas, V2: false },
  }).reglas[1];
  assert.match(
    renderValidacionV2Pagos(desactivadaV2),
    /V2 — Saldo insoluto coherente: desactivada en esta sesión\./,
  );
  // Con V2 activa, Detalle marca la fila del documento incoherente;
  // con V2 desactivada, el bloque dice que está desactivada y la
  // tabla no lleva ninguna marca de error.
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosValidacionesActivas = {
    ...PAGOS_DEFAULTS.validacionesActivas,
    V2: false,
  };
  const carga = { estado: "lista", modelo: modeloConErrorV2() };
  const contenido = renderContenidoPestanaPagos({
    pestana: "detalle",
    breadcrumb: breadcrumbCompleto(),
    carga,
  });
  assert.match(contenido, /V2 — Saldo insoluto coherente: desactivada en esta sesión\./);
  assert.doesNotMatch(contenido, /<tr class="is-error"/);
  resetTablasHibridoWorkspace();
});

test("saltarAValidacionPagos: V1 activa Registro y V2 filtra Detalle a la operación", () => {
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo: modeloConErrorV1(), errores: [], error: "" };
  tablasHibridoState.pagosPestana = "detalle";
  assert.equal(saltarAValidacionPagos("V1"), true);
  assert.equal(tablasHibridoState.pagosPestana, "registro");
  assert.equal(saltarAValidacionPagos("V1"), false, "ya en Registro, no hay cambio");
  assert.equal(saltarAValidacionPagos("V2"), false, "V2 cuadra en este modelo: no hay fila");
  resetTablasHibridoWorkspace();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 1, total: 1, modelo: modeloConErrorV2(), errores: [], error: "" };
  tablasHibridoState.pagosPestana = "registro";
  assert.equal(saltarAValidacionPagos("V2"), true);
  assert.equal(tablasHibridoState.pagosPestana, "detalle");
  assert.equal(tablasHibridoState.pagosOperacionDetalle, 0);
  assert.equal(saltarAValidacionPagos("V2"), false, "misma operación con Detalle ya activo, no hay cambio");
  resetTablasHibridoWorkspace();
});

test("saltarAValidacionPagos: el aviso de V3 del fixture salta a Detalle, y sin fila, sin modelo o con regla desconocida no cambia nada", async () => {
  resetTablasHibridoWorkspace();
  const modeloFixture = await modeloDelFixture();
  tablasHibridoState.pagosCarga = { estado: "lista", procesados: 15, total: 15, modelo: modeloFixture, errores: [], error: "" };
  tablasHibridoState.pagosPestana = "registro";
  assert.equal(saltarAValidacionPagos("V3"), true);
  assert.equal(tablasHibridoState.pagosPestana, "detalle");
  const aviso = modeloFixture.documentos.find((item) => item.serie === "A" && item.folio === "1002");
  assert.equal(tablasHibridoState.pagosOperacionDetalle, aviso.operacionId);
  assert.equal(saltarAValidacionPagos("V1"), false, "V1 no tiene errores en el fixture");
  assert.equal(saltarAValidacionPagos("V9"), false, "regla desconocida");
  resetTablasHibridoWorkspace();
  assert.equal(saltarAValidacionPagos("V1"), false, "sin modelo no hay salto");
});
