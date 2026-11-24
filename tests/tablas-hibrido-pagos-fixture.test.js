// Fase 1, Paso 11 — Guardar el fixture y su hoja de números esperados.
//
// El ZIP de demostración del video (reconstruido con XML sintéticos
// en tests/fixtures/generar-pagos-demo.mjs, porque no se dispone de
// los XML originales) pasa por zip.js + parser.js + model.js y debe
// producir exactamente los números de la hoja
// tests/fixtures/pagos-demo.esperado.json.
//
// Los números esperados se leen SIEMPRE de ese JSON: este test no
// escribe ninguna cifra del video como valor esperado. La única
// excepción es el último test, que lista las cifras solo como
// patrones para detectarlas en código de producción, donde están
// prohibidas (spec §6, principio 6: "Sin números de la demo en el
// código").

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture.
async function modeloDelFixture() {
  const { files, errors: erroresZip } = await extractXmlEntries(ZIP_BYTES);
  const lote = parsePagosLote(files);
  const modelo = buildPagosModel(lote);
  return { files, erroresZip, lote, modelo };
}

// Suma de montos de una lista de operaciones, agrupada por forma.
function porFormaPago(operaciones) {
  const porForma = {};
  for (const operacion of operaciones) {
    const forma = operacion.formaPago;
    porForma[forma] ??= { operaciones: 0, importe: 0 };
    porForma[forma].operaciones += 1;
    porForma[forma].importe += operacion.monto;
  }
  return porForma;
}

// Porcentaje con dos decimales, como en la hoja de números esperados.
function porcentaje(importe, total) {
  return Math.round((importe / total) * 100 * 100) / 100;
}

test("fixture: el ZIP trae 15 XML en orden y ningún error de extracción", async () => {
  const { files, errors: erroresZip } = await extractXmlEntries(ZIP_BYTES);
  assert.deepEqual(erroresZip, []);
  assert.equal(files.length, 15);
  assert.deepEqual(
    files.map((f) => f.name),
    Array.from({ length: 15 }, (_, i) => `pago-${String(i + 1).padStart(2, "0")}.xml`),
  );
});

test("fixture: los 15 XML parsean sin errores y los 15 aplican", async () => {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const { resultados, errores } = parsePagosLote(files);
  assert.deepEqual(errores, []);
  assert.equal(resultados.length, 15);
  assert.ok(resultados.every((r) => r.aplica === true));
});

test("fixture: el modelo da 15 complementos, 11 operaciones y 10 documentos", async () => {
  const { modelo } = await modeloDelFixture();
  assert.equal(modelo.complementos.length, ESPERADO.complementos);
  assert.equal(modelo.operaciones.length, ESPERADO.operaciones);
  assert.equal(modelo.documentos.length, ESPERADO.documentos);
  assert.deepEqual(modelo.errores, []);
  assert.deepEqual(modelo.noAplica, []);
});

test("fixture: el total pagado es el esperado, con la tolerancia de defaults.js", async () => {
  const { modelo } = await modeloDelFixture();
  const totalOperaciones = modelo.operaciones.reduce((suma, o) => suma + o.monto, 0);
  const totalComplementos = modelo.complementos.reduce((suma, c) => suma + c.total, 0);
  assert.ok(
    Math.abs(totalOperaciones - ESPERADO.totalPagado) <= PAGOS_DEFAULTS.tolerancia,
    `total de operaciones ${totalOperaciones}, esperado ${ESPERADO.totalPagado}`,
  );
  assert.ok(
    Math.abs(totalComplementos - ESPERADO.totalPagado) <= PAGOS_DEFAULTS.tolerancia,
    `total de complementos ${totalComplementos}, esperado ${ESPERADO.totalPagado}`,
  );
  assert.equal(modelo.complementos.every((c) => c.total !== null), true);
});

test("fixture: por forma de pago, operaciones, importe y porcentaje coinciden", async () => {
  const { modelo } = await modeloDelFixture();
  const porForma = porFormaPago(modelo.operaciones);
  assert.deepEqual(Object.keys(porForma).sort(), ["01", "02", "03"]);
  for (const [forma, esperado] of Object.entries(ESPERADO.porFormaPago)) {
    const real = porForma[forma];
    assert.equal(real.operaciones, esperado.operaciones, `forma ${forma}: operaciones`);
    assert.ok(
      Math.abs(real.importe - esperado.importe) <= PAGOS_DEFAULTS.tolerancia,
      `forma ${forma}: importe ${real.importe}, esperado ${esperado.importe}`,
    );
    assert.equal(
      porcentaje(real.importe, ESPERADO.totalPagado),
      esperado.porcentaje,
      `forma ${forma}: porcentaje`,
    );
  }
  const sumaPorcentajes = Object.values(ESPERADO.porFormaPago).reduce(
    (suma, f) => suma + f.porcentaje,
    0,
  );
  assert.equal(sumaPorcentajes, 100);
});

test("fixture: 10 CFDI relacionados y estados 7 liquidado / 3 con saldo", async () => {
  const { modelo } = await modeloDelFixture();
  // Un CFDI relacionado es un DoctoRelacionado: el conteo es el mismo.
  assert.equal(modelo.documentos.length, ESPERADO.cfdiRelacionados);
  const estados = { liquidado: 0, conSaldo: 0 };
  for (const documento of modelo.documentos) {
    if (documento.estado === "liquidado") estados.liquidado += 1;
    if (documento.estado === "con saldo") estados.conSaldo += 1;
  }
  assert.equal(estados.liquidado, ESPERADO.estados.liquidado);
  assert.equal(estados.conSaldo, ESPERADO.estados.conSaldo);
  assert.equal(
    modelo.documentos.filter((d) => d.estado === null).length,
    0,
    "todos los documentos del fixture traen insoluto",
  );
});

test("fixture: cada complemento total es la suma de sus pagos", async () => {
  const { modelo } = await modeloDelFixture();
  for (const complemento of modelo.complementos) {
    const sumaPagos = complemento.operaciones.reduce((suma, operacionId) => {
      const operacion = modelo.operaciones.find((o) => o.id === operacionId);
      return suma + operacion.monto;
    }, 0);
    assert.ok(
      Math.abs(complemento.total - sumaPagos) <= PAGOS_DEFAULTS.tolerancia,
      `complemento ${complemento.archivo}: total ${complemento.total}, suma de pagos ${sumaPagos}`,
    );
  }
});

test("fixture: los 15 UUID son distintos y los 10 IdDocumento son distintos", async () => {
  const { modelo } = await modeloDelFixture();
  assert.equal(new Set(modelo.complementos.map((c) => c.uuid)).size, 15);
  assert.equal(new Set(modelo.documentos.map((d) => d.idDocumento)).size, 10);
  // El comprobante con dos pagos y el pago con dos documentos existen.
  assert.equal(Math.max(...modelo.complementos.map((c) => c.operaciones.length)), 2);
  assert.equal(Math.max(...modelo.operaciones.map((o) => o.documentos.length)), 2);
});

test("fixture: la hoja de números esperados tiene la forma del contrato", () => {
  assert.deepEqual(Object.keys(ESPERADO).sort(), [
    "cfdiRelacionados",
    "complementos",
    "documentos",
    "estados",
    "fuente",
    "moneda",
    "operaciones",
    "porFormaPago",
    "totalPagado",
  ]);
  assert.deepEqual(Object.keys(ESPERADO.porFormaPago).sort(), ["01", "02", "03"]);
  for (const esperado of Object.values(ESPERADO.porFormaPago)) {
    assert.deepEqual(Object.keys(esperado).sort(), [
      "forma",
      "importe",
      "operaciones",
      "porcentaje",
    ]);
  }
  assert.deepEqual(Object.keys(ESPERADO.estados).sort(), ["conSaldo", "liquidado"]);
  assert.equal(ESPERADO.moneda, "MXN");
});

// Las cifras del video solo existen en la hoja de números esperados
// (tests/fixtures/) y en el generador del fixture, nunca en código de
// producción: si el sistema "funcionara" solo con el ZIP de
// demostración, este test lo delata. Las cifras aparecen aquí solo
// como patrones de búsqueda, no como valores esperados (esos se leen
// del JSON).
test("fixture: ninguna cifra del video está escrita en código de producción", () => {
  const patrones = ["7703.45", "1283.45", "3920.00", "2500.00"];
  const raiz = new URL("../src/tablas-hibrido/pagos/", import.meta.url);
  const archivos = [];
  const recorrer = (url) => {
    for (const nombre of readdirSync(url)) {
      const hijo = new URL(nombre, url.href.endsWith("/") ? url : `${url}/`);
      if (statSync(hijo).isDirectory()) recorrer(hijo);
      else archivos.push(hijo);
    }
  };
  recorrer(raiz);
  assert.ok(archivos.length > 0, "el módulo debe tener archivos que revisar");
  for (const archivo of archivos) {
    const contenido = readFileSync(archivo, "utf8");
    for (const patron of patrones) {
      assert.ok(
        !contenido.includes(patron),
        `${archivo.pathname} contiene la cifra del fixture ${patron}`,
      );
    }
  }
});
