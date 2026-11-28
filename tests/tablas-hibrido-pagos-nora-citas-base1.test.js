// Reparación I, parte 2 — Las citas de Nora en base 1.
//
// El follow-up que el PR #156 dejó anotado: `citarFila` nombraba las
// filas por su id interno del modelo (base 0, en orden de llegada),
// no por la fila que el usuario cuenta en la vista. El resumen por
// forma ya era base 1 (Reparación H, `filasRegistro`); aquí se
// extiende a las demás citas: el libro diario cita su operación por
// su posición en Registro, la anomalía y la factura citan por
// `posicionesCita`, y la lista de saldos cita por su posición en
// Detalle. Sin posiciones (o sin la fila en el mapa) la cita cae al
// id interno, que es lo único que hay: la referencia estable no se
// pierde, solo deja de ser la que se lee en pantalla.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  buildNoraPagosContext, citarFila, citarHallazgo,
  libroDiarioEnContexto, posicionesCita,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";

const ZIP_FIXTURE = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

// Un contexto mínimo a mano: sin XML, solo las filas que ordenan
// las vistas. Operación 1 sin fecha (va al final de Registro) y
// documento 1 sin parcialidad (va al final de su complemento en
// Detalle).
function contextoBorde() {
  return {
    documentos: [
      { tabla: "documentos", id: 0, folio: "1001", serie: "A", parcialidad: 2, operacionId: 0 },
      { tabla: "documentos", id: 1, folio: "1002", serie: "A", parcialidad: null, operacionId: 0 },
      { tabla: "documentos", id: 2, folio: "1003", serie: "A", parcialidad: 1, operacionId: 2 },
    ],
    operaciones: [
      { tabla: "operaciones", id: 0, fechaPago: "2026-01-06T09:00:00", complementoId: 0 },
      { tabla: "operaciones", id: 1, fechaPago: null, complementoId: 1 },
      { tabla: "operaciones", id: 2, fechaPago: "2026-01-05T09:00:00", complementoId: 0 },
    ],
    complementos: [
      { tabla: "complementos", id: 0, uuid: "11111111-aaaa-1111-aaaa-111111111111" },
      { tabla: "complementos", id: 1, uuid: "22222222-bbbb-2222-bbbb-222222222222" },
    ],
  };
}

async function contextoFixture() {
  const { files } = await extractXmlEntries(ZIP_FIXTURE);
  const modelo = buildPagosModel(parsePagosLote(files));
  return buildNoraPagosContext(modelo, { rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

test("posicionesCita ordena Registro por fechaPago descendente y Detalle por complemento y parcialidad", () => {
  const posiciones = posicionesCita(contextoBorde());
  // Registro: 01-06, 01-05, sin fecha al final.
  assert.equal(posiciones.registro.get(0), 1);
  assert.equal(posiciones.registro.get(2), 2);
  assert.equal(posiciones.registro.get(1), 3);
  // Detalle: mismo complemento (0) por parcialidad 1, 2, y la nula
  // al final.
  assert.equal(posiciones.detalle.get(2), 1);
  assert.equal(posiciones.detalle.get(0), 2);
  assert.equal(posiciones.detalle.get(1), 3);
});

test("posicionesCita con el fixture: A-1002 es la fila 2 de Detalle y la operación 0 es la 11 de Registro", async () => {
  const contexto = await contextoFixture();
  const posiciones = posicionesCita(contexto);
  assert.equal(posiciones.detalle.get(1), 2);
  assert.equal(posiciones.detalle.get(7), 8);
  assert.equal(posiciones.registro.get(0), 11);
  assert.equal(posiciones.registro.get(10), 1);
  assert.equal(posiciones.registro.get(9), 2);
});

test("citarFila con posiciones cita la fila de la vista; sin posiciones cae al id interno", () => {
  const contexto = contextoBorde();
  const posiciones = posicionesCita(contexto);
  assert.equal(citarFila(contexto.documentos[0], posiciones), "Detalle, documento 2 (folio A-1001)");
  assert.equal(citarFila(contexto.documentos[1], posiciones), "Detalle, documento 3 (folio A-1002)");
  assert.equal(citarFila(contexto.operaciones[1], posiciones), "Registro, operación 3");
  // Sin posiciones, el contrato anterior no cambia.
  assert.equal(citarFila(contexto.documentos[0]), "Detalle, documento 0 (folio A-1001)");
  assert.equal(citarFila(contexto.operaciones[0]), "Registro, operación 0");
  // Con posiciones pero sin la fila en el mapa, cae al id.
  assert.equal(
    citarFila({ tabla: "operaciones", id: 99 }, posiciones),
    "Registro, operación 99",
  );
});

test("citarHallazgo cita con posiciones y el complemento sigue por id y UUID", () => {
  const contexto = contextoBorde();
  assert.equal(
    citarHallazgo(contexto, { regla: "V1", fila: { tabla: "operaciones", id: 1 }, mensaje: "" }),
    "Registro, operación 3",
  );
  assert.equal(
    citarHallazgo(contexto, { regla: "V3", fila: { tabla: "documentos", id: 0 }, mensaje: "" }),
    "Detalle, documento 2 (folio A-1001)",
  );
  assert.equal(
    citarHallazgo(contexto, { regla: "V7", fila: { tabla: "complementos", id: 1 }, mensaje: "" }),
    "complemento 1 (UUID 22222222-bbbb-2222-bbbb-222222222222)",
  );
});

test("libroDiarioEnContexto con el fixture: filaRegistro 11 a 1 en orden de libro", async () => {
  const contexto = await contextoFixture();
  const libro = libroDiarioEnContexto(contexto, null);
  assert.equal(libro.asientos.length, 11);
  assert.deepEqual(libro.asientos.map((asiento) => asiento.operacionId), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(libro.asientos.map((asiento) => asiento.filaRegistro), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
});
