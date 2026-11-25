// Sección 0, Función 2, Paso 3 — Reservar el punto de análisis en el motor.
//
// `analizarPagos(modelo)` recibe el modelo ya parseado y devuelve la
// lista de hallazgos como datos; por ahora devuelve la lista vacía,
// sin implementar ninguna regla: el análisis marca, nunca corrige solo.
// La forma del hallazgo (`{ regla, fila, mensaje }`) queda fijada por
// `crearHallazgo`, así que Nora podrá consumirla después sin cambios
// de forma.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos: son XML de pago realistas pero anonimizados (RFC genéricos
// AAA010101AAA / BBB010101BBB, UUID inventados, importes de ejemplo):
// ninguna cifra de la fixture del video aparece aquí ni en el código
// de producción. El modelo se construye siempre desde la salida de
// parsePagosLote, como lo hará el motor.

import test from "node:test";
import assert from "node:assert/strict";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import {
  analizarPagos,
  crearHallazgo,
} from "../src/tablas-hibrido/pagos/core/analyze.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, numOperacion?, doctos?: [{ id, parcialidad, ant,
// pagado, insoluto }] }.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}" MonedaDR="MXN" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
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

// Un pago con un documento liquidado, el caso más común.
const UN_PAGO_LIQUIDADO = [
  {
    name: "pago-01.xml",
    text: xmlPago("11111111-2222-3333-4444-555555555555", "800.00", [
      {
        forma: "03",
        monto: "800.00",
        doctos: [
          {
            id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
            parcialidad: "1",
            ant: "800.00",
            pagado: "800.00",
            insoluto: "0.00",
          },
        ],
      },
    ]),
  },
];

// Un pago incoherente a propósito: el insoluto del XML (999.00) no es
// anterior menos pagado (1000.00 - 400.00 = 600.00) y el monto del pago
// (500.00) tampoco es la suma de sus documentos (400.00). Las reglas
// V1 y V2 lo marcarían; el punto reservado todavía no juzga nada.
const UN_PAGO_INCOHERENTE = [
  {
    name: "pago-02.xml",
    text: xmlPago("22222222-3333-4444-5555-666666666666", "500.00", [
      {
        forma: "03",
        monto: "500.00",
        doctos: [
          {
            id: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff",
            parcialidad: "1",
            ant: "1000.00",
            pagado: "400.00",
            insoluto: "999.00",
          },
        ],
      },
    ]),
  },
];

function modeloDesdeXml(archivos) {
  return buildPagosModel(parsePagosLote(archivos));
}

function congelarProfundo(valor) {
  if (valor && typeof valor === "object") {
    for (const v of Object.values(valor)) congelarProfundo(v);
    Object.freeze(valor);
  }
  return valor;
}

test("modelo válido del pipeline produce una lista (vacía, por ahora)", () => {
  const modelo = modeloDesdeXml(UN_PAGO_LIQUIDADO);
  assert.equal(modelo.operaciones.length, 1);
  const hallazgos = analizarPagos(modelo);
  assert.ok(Array.isArray(hallazgos));
  assert.equal(hallazgos.length, 0);
});

test("modelo vacío produce una lista vacía", () => {
  const modelo = {
    complementos: [],
    operaciones: [],
    documentos: [],
    errores: [],
    noAplica: [],
  };
  assert.deepEqual(analizarPagos(modelo), []);
});

test("un modelo que una regla marcaría sigue devolviendo lista vacía: ninguna regla corre todavía", () => {
  const modelo = modeloDesdeXml(UN_PAGO_INCOHERENTE);
  assert.equal(modelo.documentos.length, 1);
  assert.deepEqual(analizarPagos(modelo), []);
});

test("cada llamada devuelve una lista nueva", () => {
  const modelo = modeloDesdeXml(UN_PAGO_LIQUIDADO);
  const primera = analizarPagos(modelo);
  primera.push({ regla: "V1", fila: null, mensaje: "inventado" });
  assert.equal(primera.length, 1);
  assert.deepEqual(analizarPagos(modelo), []);
});

test("no toca el modelo que recibe", () => {
  const modelo = congelarProfundo(modeloDesdeXml(UN_PAGO_LIQUIDADO));
  assert.deepEqual(analizarPagos(modelo), []);
  assert.equal(modelo.operaciones.length, 1);
  assert.equal(modelo.documentos[0].impSaldoInsoluto, 0);
});

test("rechaza entradas que no son el modelo", () => {
  for (const invalido of [null, undefined, "modelo", 42, true, []]) {
    assert.throws(() => analizarPagos(invalido), TypeError);
  }
});

test("crearHallazgo devuelve exactamente regla, fila y mensaje", () => {
  const hallazgo = crearHallazgo("V1", { tabla: "operaciones", id: 0 }, "El monto no cuadra con sus documentos.");
  assert.deepEqual(hallazgo, {
    regla: "V1",
    fila: { tabla: "operaciones", id: 0 },
    mensaje: "El monto no cuadra con sus documentos.",
  });
  assert.deepEqual(Object.keys(hallazgo).sort(), ["fila", "mensaje", "regla"]);
});

test("crearHallazgo acepta fila null para un hallazgo del modelo completo", () => {
  assert.deepEqual(crearHallazgo("V5", null, "El complemento no trae pagos."), {
    regla: "V5",
    fila: null,
    mensaje: "El complemento no trae pagos.",
  });
});

test("crearHallazgo copia la fila: mutar la original no cambia el hallazgo", () => {
  const fila = { tabla: "documentos", id: 2 };
  const hallazgo = crearHallazgo("V2", fila, "El insoluto no es anterior menos pagado.");
  fila.tabla = "operaciones";
  fila.id = 99;
  assert.deepEqual(hallazgo.fila, { tabla: "documentos", id: 2 });
});

test("crearHallazgo rechaza regla inválida", () => {
  for (const regla of ["", 42, null, undefined]) {
    assert.throws(
      () => crearHallazgo(regla, null, "mensaje"),
      TypeError,
    );
  }
});

test("crearHallazgo rechaza mensaje inválido", () => {
  for (const mensaje of ["", 7, null, undefined]) {
    assert.throws(
      () => crearHallazgo("V1", null, mensaje),
      TypeError,
    );
  }
});

test("crearHallazgo rechaza fila inválida", () => {
  const fila = { tabla: "operaciones", id: 0 };
  for (const invalida of [
    "texto",
    3,
    { tabla: "", id: 0 },
    { tabla: "operaciones", id: -1 },
    { tabla: "operaciones", id: 1.5 },
    { tabla: "resumen", id: 0 },
    { tabla: "operaciones" },
    { id: 0 },
  ]) {
    assert.throws(() => crearHallazgo("V1", invalida, "mensaje"), TypeError);
  }
  // La fila válida de control sí se acepta.
  assert.deepEqual(crearHallazgo("V1", fila, "mensaje").fila, fila);
});
