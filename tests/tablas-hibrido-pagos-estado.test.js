// Fase 1, Paso 9 — Derivar el estado de cada documento.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.
// El modelo se construye siempre desde la salida de parsePagosLote,
// como lo hará el motor.
//
// La tolerancia nunca se escribe "a mano" en este archivo: los casos
// límite se construyen desde PAGOS_DEFAULTS.tolerancia, para que el
// criterio del grep (la tolerancia solo aparece escrita en
// defaults.js) no se rompa desde el propio test.

import test from "node:test";
import assert from "node:assert/strict";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, serie?, folio?, parcialidad, ant,
// pagado, insoluto?, moneda? }] }. Si `insoluto` es undefined, el
// atributo ImpSaldoInsoluto no se emite (el parser lo deja en null).
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}"${d.serie ? ` Serie="${d.serie}"` : ""}${d.folio ? ` Folio="${d.folio}"` : ""} MonedaDR="${d.moneda || "MXN"}" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}"${d.insoluto === undefined ? "" : ` ImpSaldoInsoluto="${d.insoluto}"`}/>`,
          )
          .join("") +
        `</pago20:Pago>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-01-15T10:30:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-01-15T10:31:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${total}"/>
      ${pagosXml}
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

const UUID_1 = "A1B2C3D4-E5F6-4789-ABCD-EF0123456789";

function modeloDeUnPago(doctos) {
  const lote = parsePagosLote([
    {
      name: "pago-1.xml",
      text: xmlPago(UUID_1, "1500.00", [{ forma: "03", monto: "1500.00", doctos }]),
    },
  ]);
  return buildPagosModel(lote);
}

function docto(id, parcialidad, ant, pagado, insoluto) {
  return { id, parcialidad, ant, pagado, insoluto };
}

// Verificación inmediata del plan (Paso 9): documento con insoluto
// 0, con 0.004 (dentro de tolerancia) y con 10.00: liquidado,
// liquidado y con saldo.
test("estado: insoluto 0, 0.004 y 10.00 dan liquidado, liquidado y con saldo", () => {
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", "0"),
    docto("22222222-3333-4444-5555-666666666666", "1", "900.00", "899.996", "0.004"),
    docto("33333333-4444-5555-6666-777777777777", "1", "1200.00", "1190.00", "10.00"),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "liquidado", "con saldo"],
  );
});

test("estado: vive solo en la fila del documento, ni en el complemento ni en la operación", () => {
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", "0"),
  ]);
  assert.ok(!("estado" in modelo.complementos[0]));
  assert.ok(!("estado" in modelo.operaciones[0]));
  assert.deepEqual(Object.keys(modelo.documentos[0]), [
    "id",
    "operacionId",
    "idDocumento",
    "serie",
    "folio",
    "monedaDR",
    "numParcialidad",
    "impSaldoAnt",
    "impPagado",
    "impSaldoInsoluto",
    "estado",
  ]);
});

// El límite de la tolerancia se construye desde defaults.js, sin
// escribir el valor a mano: un insoluto igual a la tolerancia es
// liquidado; el doble de la tolerancia ya es con saldo.
test("estado: el límite es la tolerancia de defaults.js (igual: liquidado; doble: con saldo)", () => {
  const { tolerancia } = PAGOS_DEFAULTS;
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", String(tolerancia)),
    docto("22222222-3333-4444-5555-666666666666", "1", "1500.00", "1500.00", String(tolerancia * 2)),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo"],
  );
});

test("estado: sin ImpSaldoInsoluto (ausente o no numérico) el estado es null, nunca inventado", () => {
  const lote = parsePagosLote([
    {
      name: "pago-1.xml",
      text: xmlPago(UUID_1, "1500.00", [
        {
          forma: "03",
          monto: "1500.00",
          doctos: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              parcialidad: "1",
              ant: "1500.00",
              pagado: "1500.00",
              // Sin insoluto: el atributo no se emite.
              insoluto: undefined,
            },
            {
              id: "22222222-3333-4444-5555-666666666666",
              parcialidad: "1",
              ant: "900.00",
              pagado: "900.00",
              insoluto: "abc",
            },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  assert.deepEqual(
    modelo.documentos.map((d) => d.impSaldoInsoluto),
    [null, null],
  );
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    [null, null],
  );
});

// El signo no se juzga aquí: un insoluto negativo dentro de
// tolerancia es liquidado y fuera de tolerancia es con saldo; su
// anomalía es trabajo de la Fase 2 / analyze.js, no del estado.
test("estado: el signo no se juzga (negativo dentro de tolerancia: liquidado; fuera: con saldo)", () => {
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.004", "-0.004"),
    docto("22222222-3333-4444-5555-666666666666", "1", "900.00", "910.00", "-10.00"),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo"],
  );
});

// El estado se deriva del insoluto tal como viene en el XML, sin
// recalcularlo como Ant − Pagado: un documento con Ant 1000, Pagado
// 400 e Insoluto 0 es liquidado aunque Ant − Pagado sea 600, y uno
// con Insoluto 999 es con saldo. La V1 de la Fase 2 marcará el
// primero; el estado no esconde la inconsistencia.
test("estado: se deriva del insoluto tal como viene, sin recalcular Ant menos Pagado", () => {
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1000.00", "400.00", "0"),
    docto("22222222-3333-4444-5555-666666666666", "1", "1000.00", "400.00", "999"),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo"],
  );
});

test("estado: los documentos de un mismo pago tienen estados independientes", () => {
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", "0"),
    docto("22222222-3333-4444-5555-666666666666", "1", "900.00", "400.00", "500.00"),
    docto("33333333-4444-5555-6666-777777777777", "2", "900.00", "899.996", "0.004"),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo", "liquidado"],
  );
});

test("estado: no cambia los conteos ni los enlaces del modelo", () => {
  const lote = parsePagosLote([
    {
      name: "pago-1.xml",
      text: xmlPago(UUID_1, "2400.00", [
        {
          forma: "03",
          monto: "1500.00",
          doctos: [docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", "0")],
        },
        {
          forma: "01",
          monto: "900.00",
          doctos: [
            docto("22222222-3333-4444-5555-666666666666", "1", "900.00", "400.00", "500.00"),
            docto("33333333-4444-5555-6666-777777777777", "1", "1200.00", "1200.00", "0"),
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.operaciones.length, 2);
  assert.equal(modelo.documentos.length, 3);
  assert.deepEqual(modelo.complementos[0].operaciones, [0, 1]);
  assert.deepEqual(modelo.operaciones[1].documentos, [1, 2]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo", "liquidado"],
  );
});

// El cero es el mismo en todo el sistema porque sale de defaults.js:
// la mitad de la tolerancia es liquidado y el doble es con saldo,
// sin escribir ningún valor de tolerancia en este test.
test("estado: el criterio de cero sale de defaults.js (mitad de la tolerancia: liquidado; doble: con saldo)", () => {
  const { tolerancia } = PAGOS_DEFAULTS;
  const modelo = modeloDeUnPago([
    docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", String(tolerancia / 2)),
    docto("22222222-3333-4444-5555-666666666666", "1", "1500.00", "1500.00", String(tolerancia * 2)),
  ]);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo"],
  );
});

test("estado: se deriva por fila (mismo IdDocumento en dos operaciones con insoluto distinto)", () => {
  const lote = parsePagosLote([
    {
      name: "pago-1.xml",
      text: xmlPago(UUID_1, "1500.00", [
        {
          forma: "03",
          monto: "1500.00",
          doctos: [docto("11111111-2222-3333-4444-555555555555", "1", "1500.00", "1500.00", "0")],
        },
      ]),
    },
    {
      name: "pago-2.xml",
      text: xmlPago("B2C3D4E5-F6A7-4890-BCDE-F01234567890", "1500.00", [
        {
          forma: "03",
          monto: "1500.00",
          doctos: [docto("11111111-2222-3333-4444-555555555555", "2", "1500.00", "1000.00", "500.00")],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.documentos.length, 2);
  assert.equal(modelo.documentos[0].idDocumento, modelo.documentos[1].idDocumento);
  assert.deepEqual(
    modelo.documentos.map((d) => d.estado),
    ["liquidado", "con saldo"],
  );
});
