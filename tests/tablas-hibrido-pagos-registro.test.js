// Fase 1, Paso 12 — Registrar Pagos en TPL_REQUIRES y uploadedByTemplate.
//
// Pagos se registra por el mecanismo común: TPL_REQUIRES.pagos declara
// los campos que una fuente Pagos aporta, y deriveTablasHibrido calcula
// uploadedByTemplate['pagos'] con uploadedFields sobre sourceRows.pagos,
// igual que hace con las demás fuentes. Nora y las validaciones ya pueden
// referirse a la fuente Pagos sin ningún camino especial.
//
// Los campos declarados están en el vocabulario canónico de la fila (el
// que comparten TPL_REQUIRES, uploadedFields y matchesUploaded), como
// todas las demás entradas: fecha, emisor, receptor, uuid, formaPago y
// total. Correspondencia con el spec §6 (vocabulario del modelo):
// fechaPago es fecha, monto es total, uuidPago es uuid (el modelo
// congelado en el Paso 10 usa `uuid`; el renombrado a nombres del spec
// sigue pendiente de Manuel). Los campos de documento (idDocumento,
// numParcialidad, impSaldoAnt, impPagado, impSaldoInsoluto) son del
// modelo, no de la fila canónica, y la Fase 2 los expone en Detalle.
//
// El mapeo de modelo a filas canónicas que usa este test es SOLO DE
// TEST, con forma de Registro (una fila por operación): fecha desde
// fechaPago, emisor/receptor/uuid desde su complemento, formaPago y
// total desde monto. La Fase 2 es dueña del mapeo de producción (vistas
// Detalle/Registro); aquí solo se comprueba que la fuente Pagos,
// expresada en filas canónicas, satisface el registro.
//
// Pagos NO está en TEMPLATES: no es plantilla del selector todavía (eso
// es la Fase 6), así que este paso no cambia el toolbar ni retira
// ninguna plantilla.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEMPLATES,
  TPL_REQUIRES,
  matchesUploaded,
  rowsFromCfdiAnalysis,
  uploadedFields,
} from "../src/tablas-hibrido/table.js";
import {
  deriveTablasHibrido,
  resetTablasHibridoWorkspace,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

resetTablasHibridoWorkspace();

// Mapeo SOLO DE TEST (ver cabecera): una fila canónica por operación.
function filasPagosCanónicas(modelo) {
  const complementoPorId = new Map(modelo.complementos.map((c) => [c.id, c]));
  return modelo.operaciones.map((op) => {
    const complemento = complementoPorId.get(op.complementoId) || {};
    return {
      fecha: String(op.fechaPago || complemento.fecha || "").slice(0, 10),
      emisor: complemento.rfcEmisor || "",
      receptor: complemento.rfcReceptor || "",
      uuid: complemento.uuid || "",
      formaPago: op.formaPago || "",
      total: op.monto,
      origin: "pagos",
    };
  });
}

// La fuente Pagos del fixture, como filas canónicas (11 operaciones).
async function filasPagosDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const modelo = buildPagosModel(parsePagosLote(files));
  return filasPagosCanónicas(modelo);
}

test("TPL_REQUIRES.pagos declara los campos que una fuente Pagos aporta", () => {
  assert.deepEqual(
    [...TPL_REQUIRES.pagos],
    ["fecha", "emisor", "receptor", "uuid", "formaPago", "total"],
  );
});

test("tras cargar el fixture, uploadedByTemplate['pagos'] contiene los campos declarados", async () => {
  const filas = await filasPagosDelFixture();
  assert.equal(filas.length, 11);
  const derived = deriveTablasHibrido({ sourceRows: { pagos: filas } });
  for (const campo of TPL_REQUIRES.pagos) {
    assert.equal(
      derived.uploadedByTemplate.pagos[campo],
      true,
      `falta el campo declarado ${campo} en uploadedByTemplate['pagos']`,
    );
  }
});

test("Nora y las validaciones pueden referirse a la fuente Pagos por el mecanismo común", async () => {
  const filas = await filasPagosDelFixture();
  const derived = deriveTablasHibrido({ sourceRows: { pagos: filas } });
  assert.equal(
    matchesUploaded(TPL_REQUIRES.pagos, derived.uploadedByTemplate.pagos),
    true,
  );
  // Y la misma comprobación directa, sin pasar por derive.
  assert.equal(matchesUploaded(TPL_REQUIRES.pagos, uploadedFields(filas)), true);
});

test("sin carga de Pagos, la fuente está registrada pero vacía", () => {
  const sinFuentes = deriveTablasHibrido({ sourceRows: {} });
  assert.deepEqual(sinFuentes.uploadedByTemplate.pagos, {});
  const sinCtx = deriveTablasHibrido();
  assert.deepEqual(sinCtx.uploadedByTemplate.pagos, {});
  assert.equal(
    matchesUploaded(TPL_REQUIRES.pagos, sinFuentes.uploadedByTemplate.pagos),
    false,
  );
});

test("una fuente Pagos incompleta no satisface el registro", () => {
  const incompletas = [{ fecha: "2026-01-05", formaPago: "01", total: 100, origin: "pagos" }];
  const derived = deriveTablasHibrido({ sourceRows: { pagos: incompletas } });
  assert.equal(derived.uploadedByTemplate.pagos.fecha, true);
  assert.equal(derived.uploadedByTemplate.pagos.formaPago, true);
  assert.equal(derived.uploadedByTemplate.pagos.uuid, undefined);
  assert.equal(
    matchesUploaded(TPL_REQUIRES.pagos, derived.uploadedByTemplate.pagos),
    false,
  );
});

test("el registro no cambia el toolbar: Pagos no es plantilla del selector", () => {
  assert.equal(Object.hasOwn(TEMPLATES, "pagos"), false);
  assert.deepEqual(Object.keys(TEMPLATES), ["cfdi", "conciliacion", "polizas", "libro", "vacia"]);
});

test("las demás fuentes no cambian con el registro", async () => {
  const cfdiRows = rowsFromCfdiAnalysis({
    facturas: [{ uuid: "U", fecha: "2026-11-01", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", subtotal: 1, iva16: 0.16, total: 1.16 }],
    conceptos: [],
  });
  const filasPagos = await filasPagosDelFixture();
  const derived = deriveTablasHibrido({ sourceRows: { cfdi: cfdiRows, pagos: filasPagos } });
  assert.deepEqual(
    Object.keys(derived.uploadedByTemplate),
    ["cfdi", "conciliacion", "polizas", "libro", "vacia", "pagos"],
  );
  for (const campo of TPL_REQUIRES.cfdi) {
    assert.equal(derived.uploadedByTemplate.cfdi[campo], true);
  }
  for (const campo of TPL_REQUIRES.pagos) {
    assert.equal(derived.uploadedByTemplate.pagos[campo], true);
  }
});
