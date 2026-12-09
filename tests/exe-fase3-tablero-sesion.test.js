// ContaIA · Fase 3 — tablero conectado a la sesión activa.
// Los valores de verificación son los del plan (capturas de
// referencia v0.0.54): General Jun 2026 con 112 emitidas, 19
// recibidas y total $67,641.50; Periodo Jul 2026 con cobrado
// $1,460.25 y pagado $395.56. El fixture es sintético y solo
// codifica esos valores del plan; no son datos fiscales reales.

import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePeriodo,
  fechaEnPeriodo,
  normalizarSesionExe,
  breadcrumbSesion,
  filtrarComprobantesPorSesion,
  filtrarPagosPorSesion,
  filtrarConceptosPorSesion,
  filtrarAnalysisPorSesion,
  resumenGeneral,
  resumenPeriodo,
  esEntornoExe,
  obtenerSesionExe,
  cambiarSesionExe,
} from "../src/exe/sesion-tablero.js";
import { buildCfdiAnalysis } from "../src/cfdi/analysis.js";
import { canCreateRfc, canCreateContador } from "../beta/build/app/start-state.js";

const RFC = "AAA010101AAA";
const OTRO_RFC = "BBB010101BBB";

const SESION_JUN = {
  contadorId: "contador-1",
  contadorNombre: "Juan Pérez",
  rfc: RFC,
  sesionId: "sesion-jun",
  sesion: { id: "sesion-jun", nombre: "Jun 2026", periodo: "Jun 2026" },
};
const SESION_JUL = {
  contadorId: "contador-1",
  contadorNombre: "Juan Pérez",
  rfc: RFC,
  sesionId: "sesion-jul",
  sesion: { id: "sesion-jul", nombre: "Jul 2026", periodo: "Jul 2026" },
};

// 112 emitidas de Jun: 111 x 600.00 + 1 x 1,041.50 = 67,641.50 total;
// subtotal 111 x 520.00 + 591.72 = 58,311.72 (valores del plan).
function facturaJun(i) {
  const ultimo = i === 111;
  return {
    uuid: `jun-emitida-${i}`,
    serieFolio: `A-${i}`,
    rfcEmisor: RFC,
    rfcReceptor: OTRO_RFC,
    fecha: `2026-06-${String((i % 28) + 1).padStart(2, "0")}T12:00:00`,
    tipo: "I",
    moneda: "MXN",
    subtotal: ultimo ? 591.72 : 520,
    total: ultimo ? 1041.5 : 600,
    iva16: 0,
  };
}

function fixtureJunJul() {
  const emitidasJun = Array.from({ length: 112 }, (_, i) => facturaJun(i));
  const recibidasJun = Array.from({ length: 19 }, (_, i) => ({
    uuid: `jun-recibida-${i}`,
    serieFolio: `B-${i}`,
    rfcEmisor: OTRO_RFC,
    rfcReceptor: RFC,
    fecha: `2026-06-${String((i % 28) + 1).padStart(2, "0")}T12:00:00`,
    tipo: "I",
    moneda: "MXN",
    subtotal: 100,
    total: 100,
    iva16: 0,
  }));
  const emitidaJul = {
    uuid: "jul-emitida-1",
    serieFolio: "C-1",
    rfcEmisor: RFC,
    rfcReceptor: OTRO_RFC,
    fecha: "2026-07-10T12:00:00",
    tipo: "I",
    moneda: "MXN",
    subtotal: 1000,
    total: 1000,
    iva16: 160,
  };
  const recibidaJul = {
    uuid: "jul-recibida-1",
    serieFolio: "C-2",
    rfcEmisor: OTRO_RFC,
    rfcReceptor: RFC,
    fecha: "2026-07-12T12:00:00",
    tipo: "I",
    moneda: "MXN",
    subtotal: 500,
    total: 500,
    iva16: 0,
  };
  const ajenaJul = {
    uuid: "jul-ajena-1",
    serieFolio: "C-3",
    rfcEmisor: "CCC010101CCC",
    rfcReceptor: "DDD010101DDD",
    fecha: "2026-07-15T12:00:00",
    tipo: "I",
    moneda: "MXN",
    subtotal: 999,
    total: 999,
    iva16: 0,
  };
  const facturas = [...emitidasJun, ...recibidasJun, emitidaJul, recibidaJul, ajenaJul];
  const pagos = [
    // Cobrado en Jul: pago de la factura que el RFC emitió.
    { docRelacionado: "jul-emitida-1", impPagado: 1460.25, saldoAnterior: 1460.25, saldoInsoluto: 0, moneda: "MXN" },
    // Pagado en Jul: pago de la factura que el RFC recibió.
    { docRelacionado: "jul-recibida-1", impPagado: 395.56, saldoAnterior: 395.56, saldoInsoluto: 0, moneda: "MXN" },
    // Pago de Jun: no debe aparecer en el periodo Jul.
    { docRelacionado: "jun-emitida-0", impPagado: 600, saldoAnterior: 600, saldoInsoluto: 0, moneda: "MXN" },
    // Pago sin comprobante relacionado: no se puede atribuir a ninguna sesión.
    { docRelacionado: "", impPagado: 12345, saldoAnterior: 12345, saldoInsoluto: 0, moneda: "MXN" },
  ];
  const conceptos = [
    { descripcion: "Concepto Jun", serieFolio: "A-0", emisor: "Empresa", importe: 600, moneda: "MXN" },
    { descripcion: "Concepto Jul", serieFolio: "C-1", emisor: "Empresa", importe: 1000, moneda: "MXN" },
    { descripcion: "Concepto sin folio", serieFolio: "", emisor: "Empresa", importe: 1, moneda: "MXN" },
  ];
  return { facturas, pagos, conceptos };
}

test("parsePeriodo entiende los formatos de sesión del .exe", () => {
  assert.deepEqual(parsePeriodo("Jul 2026"), { anio: 2026, mes: 7 });
  assert.deepEqual(parsePeriodo("Julio 2026"), { anio: 2026, mes: 7 });
  assert.deepEqual(parsePeriodo("jun 2026"), { anio: 2026, mes: 6 });
  assert.deepEqual(parsePeriodo("2026-07"), { anio: 2026, mes: 7 });
  assert.deepEqual(parsePeriodo("07/2026"), { anio: 2026, mes: 7 });
  assert.equal(parsePeriodo("sin periodo"), null);
  assert.equal(parsePeriodo(""), null);
  assert.equal(parsePeriodo(null), null);
});

test("fechaEnPeriodo compara año y mes, no el día", () => {
  assert.equal(fechaEnPeriodo("2026-07-01T00:00:00", { anio: 2026, mes: 7 }), true);
  assert.equal(fechaEnPeriodo("2026-07-31T23:59:00", { anio: 2026, mes: 7 }), true);
  assert.equal(fechaEnPeriodo("2026-06-30T12:00:00", { anio: 2026, mes: 7 }), false);
  assert.equal(fechaEnPeriodo("no-fecha", { anio: 2026, mes: 7 }), false);
});

test("3.2 General Jun 2026: 112 emitidas, 19 recibidas, total $67,641.50", () => {
  const { facturas } = fixtureJunJul();
  const filtradas = filtrarComprobantesPorSesion(facturas, SESION_JUN);
  assert.equal(filtradas.length, 131);
  assert.ok(filtradas.every((f) => f.fecha.startsWith("2026-06")));
  const resumen = resumenGeneral(filtradas, RFC);
  assert.equal(resumen.emitidas, 112);
  assert.equal(resumen.recibidas, 19);
  assert.equal(resumen.subtotal, 58311.72);
  assert.equal(resumen.total, 67641.5);
});

test("3.2 Con sesión Jul 2026 no aparecen los 112 de Jun 2026", () => {
  const { facturas } = fixtureJunJul();
  const filtradas = filtrarComprobantesPorSesion(facturas, SESION_JUL);
  assert.equal(filtradas.length, 2);
  assert.ok(filtradas.every((f) => f.fecha.startsWith("2026-07")));
  const resumen = resumenGeneral(filtradas, RFC);
  assert.equal(resumen.emitidas, 1);
  assert.equal(resumen.recibidas, 1);
});

test("3.2 Sin sesión activa no se devuelve ningún dato", () => {
  const { facturas } = fixtureJunJul();
  assert.equal(filtrarComprobantesPorSesion(facturas, null), null);
  assert.equal(resumenPeriodo(facturas, [], null), null);
  assert.equal(filtrarAnalysisPorSesion(buildCfdiAnalysis(fixtureJunJul()), null), null);
});

test("3.2 Dos RFC no cruzan datos: la factura ajena queda fuera", () => {
  const { facturas } = fixtureJunJul();
  const filtradas = filtrarComprobantesPorSesion(facturas, SESION_JUL);
  assert.ok(!filtradas.some((f) => f.uuid === "jul-ajena-1"));
  const pagos = filtrarPagosPorSesion(fixtureJunJul().pagos, filtradas);
  assert.equal(pagos.length, 2);
  assert.ok(!pagos.some((p) => p.impPagado === 12345));
});

test("3.3 Periodo Jul 2026: cobrado $1,460.25 y pagado $395.56", () => {
  const { facturas, pagos } = fixtureJunJul();
  const resumen = resumenPeriodo(facturas, pagos, SESION_JUL);
  assert.equal(resumen.comprobantes, 2);
  assert.equal(resumen.pagos, 2);
  assert.equal(resumen.facturado, 1500);
  assert.equal(resumen.cobrado, 1460.25);
  assert.equal(resumen.pagado, 395.56);
  assert.equal(resumen.ivaTrasladado16, 160);
});

test("3.3 El análisis filtrado recalcula el resumen con la lógica existente", () => {
  const analysis = buildCfdiAnalysis(fixtureJunJul());
  assert.equal(analysis.summary.invoiceCount, 134);
  const filtrado = filtrarAnalysisPorSesion(analysis, SESION_JUN);
  assert.equal(filtrado.summary.invoiceCount, 131);
  assert.equal(filtrado.summary.paymentCount, 1);
  assert.equal(filtrado.facturas.length, 131);
  assert.ok(filtrado.facturas.every((f) => f.fecha.startsWith("2026-06")));
  // Los conceptos sin serie-folio no se pueden atribuir y quedan fuera.
  assert.equal(filtrado.conceptos.length, 1);
  assert.equal(filtrado.conceptos[0].descripcion, "Concepto Jun");
  const filtradoJul = filtrarAnalysisPorSesion(analysis, SESION_JUL);
  assert.equal(filtradoJul.summary.invoiceCount, 2);
  assert.equal(filtradoJul.conceptos[0].descripcion, "Concepto Jul");
});

test("3.1 Breadcrumb: Contador > RFC > Sesión", () => {
  const crumb = breadcrumbSesion(SESION_JUL);
  assert.equal(crumb.texto, "Juan Pérez > AAA010101AAA > Jul 2026");
  assert.equal(crumb.contador, "Juan Pérez");
  assert.equal(crumb.rfc, "AAA010101AAA");
  assert.equal(breadcrumbSesion(null), null);
  const sinNombre = normalizarSesionExe({
    contadorId: "c-1", rfc: "aaa010101aaa", sesionId: "s-1",
    sesion: { nombre: "Cobranza enero", periodo: "Ene 2026" },
  });
  assert.equal(breadcrumbSesion(sinNombre).texto, "c-1 > AAA010101AAA > Cobranza enero (Ene 2026)");
});

test("obtenerSesionExe es null fuera del .exe y normaliza dentro", async () => {
  assert.equal(esEntornoExe(), false);
  assert.equal(await obtenerSesionExe(), null);
  const anterior = globalThis.window;
  try {
    globalThis.window = {
      contaiaSesion: {
        getActiva: async () => ({
          contadorId: "c-1", contadorNombre: "Juan Pérez", rfc: "aaa010101aaa",
          sesionId: "s-1", sesion: { id: "s-1", nombre: "Jul 2026", periodo: "Jul 2026" },
        }),
      },
    };
    assert.equal(esEntornoExe(), true);
    assert.deepEqual(await obtenerSesionExe(), {
      contadorId: "c-1", contadorNombre: "Juan Pérez", rfc: "AAA010101AAA",
      sesionId: "s-1", nombre: "Jul 2026", periodo: "Jul 2026",
    });
    assert.equal(normalizarSesionExe({ rfc: RFC }), null);
  } finally {
    if (anterior === undefined) delete globalThis.window;
    else globalThis.window = anterior;
  }
});

test("3.5 cambiarSesionExe guarda la vista antes de pedir el cambio", async () => {
  assert.equal(await cambiarSesionExe({ seccion: "cfdi" }), false);
  const orden = [];
  const anterior = globalThis.window;
  try {
    globalThis.window = {
      contaiaSesion: {
        saveViewState: async (vista) => { orden.push(["guardar", vista]); },
        cambiarSesion: async (vista) => { orden.push(["cambiar", vista]); },
      },
    };
    assert.equal(await cambiarSesionExe({ seccion: "cfdi", tab: "overview" }), true);
    assert.deepEqual(orden, [
      ["guardar", { seccion: "cfdi", tab: "overview" }],
      ["cambiar", { seccion: "cfdi", tab: "overview" }],
    ]);
  } finally {
    if (anterior === undefined) delete globalThis.window;
    else globalThis.window = anterior;
  }
});

test("3.4 La licencia se valida en la capa: al llegar a 1 de 1 no deja crear el 2º", () => {
  assert.equal(canCreateRfc(0).ok, true);
  assert.equal(canCreateRfc(1).ok, false);
  assert.equal(canCreateRfc(1).code, "limite-licencia");
  assert.equal(canCreateContador(0).ok, true);
  assert.equal(canCreateContador(1).ok, false);
  assert.equal(canCreateContador(1).code, "limite-licencia");
});
