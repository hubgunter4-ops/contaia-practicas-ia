// Sección 0, Función 6, Paso 7 — Filtro de alcance como función pura.
//
// `aplicarAlcance(modelo, alcance)` devuelve el subconjunto exacto del
// modelo dentro del alcance: toda la sesión, una factura por su
// IdDocumento, o un rango de filas de una tabla (con sus filas
// enlazadas). El subconjunto es un modelo válido por sí solo: conserva
// los ids internos, recorta las listas de enlaces a lo presente y
// nunca muta el original. Nora lo usará en la Fase 5 para responder
// solo sobre lo seleccionado.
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
import { aplicarAlcance } from "../src/tablas-hibrido/pagos/core/scope.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, parcialidad, ant, pagado, insoluto }] }.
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

const ID_A = "aaaaaaaa-1111-2222-3333-444444444444";
const ID_B = "bbbbbbbb-1111-2222-3333-444444444444";
const ID_C = "cccccccc-1111-2222-3333-444444444444";

// Tres complementos: A con dos pagos (la factura A aparece en los dos,
// parcialidades 1 y 2), B con un pago, C sin pagos.
const LOTE_TRES_COMPLEMENTOS = [
  {
    name: "pago-A.xml",
    text: xmlPago("11111111-aaaa-1111-aaaa-111111111111", "1100.00", [
      {
        forma: "03",
        monto: "800.00",
        doctos: [
          {
            id: ID_A,
            parcialidad: "1",
            ant: "800.00",
            pagado: "500.00",
            insoluto: "300.00",
          },
          {
            id: ID_B,
            parcialidad: "1",
            ant: "200.00",
            pagado: "200.00",
            insoluto: "0.00",
          },
        ],
      },
      {
        forma: "01",
        monto: "300.00",
        doctos: [
          {
            id: ID_A,
            parcialidad: "2",
            ant: "300.00",
            pagado: "300.00",
            insoluto: "0.00",
          },
        ],
      },
    ]),
  },
  {
    name: "pago-B.xml",
    text: xmlPago("22222222-bbbb-2222-bbbb-222222222222", "1000.00", [
      {
        forma: "02",
        monto: "1000.00",
        doctos: [
          {
            id: ID_C,
            parcialidad: "1",
            ant: "1000.00",
            pagado: "1000.00",
            insoluto: "0.00",
          },
        ],
      },
    ]),
  },
  {
    name: "pago-C.xml",
    text: xmlPago("33333333-cccc-3333-cccc-333333333333", "0.00", []),
  },
];

function modeloTresComplementos() {
  return buildPagosModel(parsePagosLote(LOTE_TRES_COMPLEMENTOS));
}

function ids(tabla) {
  return tabla.map((fila) => fila.id);
}

function congelarProfundo(valor) {
  if (valor && typeof valor === "object") {
    for (const v of Object.values(valor)) congelarProfundo(v);
    Object.freeze(valor);
  }
  return valor;
}

test("alcance de sesión devuelve todo el modelo", () => {
  const modelo = modeloTresComplementos();
  assert.deepEqual(ids(modelo.complementos), [0, 1, 2]);
  assert.deepEqual(ids(modelo.operaciones), [0, 1, 2]);
  assert.deepEqual(ids(modelo.documentos), [0, 1, 2, 3]);
  const recorte = aplicarAlcance(modelo, { tipo: "sesion" });
  assert.deepEqual(ids(recorte.complementos), [0, 1, 2]);
  assert.deepEqual(ids(recorte.operaciones), [0, 1, 2]);
  assert.deepEqual(ids(recorte.documentos), [0, 1, 2, 3]);
  assert.deepEqual(recorte, modelo);
});

test("alcance de sesión devuelve una copia: mutar el recorte no toca el modelo", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, { tipo: "sesion" });
  recorte.complementos.push({ id: 99 });
  recorte.operaciones[0].documentos.push(99);
  recorte.documentos[0].impPagado = 1;
  assert.equal(modelo.complementos.length, 3);
  assert.deepEqual(modelo.operaciones[0].documentos, [0, 1]);
  assert.equal(modelo.documentos[0].impPagado, 500);
});

test("alcance por factura devuelve solo sus documentos y operaciones (y sus complementos)", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, { tipo: "factura", idDocumento: ID_A });
  // La factura A tiene dos documentos (parcialidades 1 y 2) en dos
  // operaciones del mismo complemento.
  assert.deepEqual(ids(recorte.documentos), [0, 2]);
  assert.ok(recorte.documentos.every((d) => d.idDocumento === ID_A));
  assert.deepEqual(ids(recorte.operaciones), [0, 1]);
  assert.deepEqual(ids(recorte.complementos), [0]);
  assert.equal(recorte.complementos[0].uuid, "11111111-aaaa-1111-aaaa-111111111111");
  // Las listas de enlaces solo mencionan filas presentes.
  assert.deepEqual(recorte.complementos[0].operaciones, [0, 1]);
  assert.deepEqual(recorte.operaciones[0].documentos, [0]);
});

test("alcance por factura con un solo documento", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, { tipo: "factura", idDocumento: ID_B });
  assert.deepEqual(ids(recorte.documentos), [1]);
  assert.deepEqual(ids(recorte.operaciones), [0]);
  assert.deepEqual(ids(recorte.complementos), [0]);
});

test("alcance por factura sin coincidencias devuelve vacío sin error", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "factura",
    idDocumento: "dddddddd-1111-2222-3333-444444444444",
  });
  assert.deepEqual(recorte.complementos, []);
  assert.deepEqual(recorte.operaciones, []);
  assert.deepEqual(recorte.documentos, []);
  assert.deepEqual(recorte.errores, []);
  assert.deepEqual(recorte.noAplica, []);
});

test("alcance por filas de documentos arrastra operaciones y complementos", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "documentos",
    desde: 0,
    hasta: 1,
  });
  assert.deepEqual(ids(recorte.documentos), [0, 1]);
  assert.deepEqual(ids(recorte.operaciones), [0]);
  assert.deepEqual(ids(recorte.complementos), [0]);
  assert.deepEqual(recorte.operaciones[0].documentos, [0, 1]);
});

test("alcance por filas recorta las listas de enlaces a lo presente", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "documentos",
    desde: 0,
    hasta: 0,
  });
  assert.deepEqual(ids(recorte.documentos), [0]);
  assert.deepEqual(ids(recorte.operaciones), [0]);
  // La operación 0 tenía documentos [0, 1]: el 1 queda fuera.
  assert.deepEqual(recorte.operaciones[0].documentos, [0]);
  assert.deepEqual(recorte.complementos[0].operaciones, [0]);
});

test("alcance por filas de operaciones arrastra documentos y complementos", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "operaciones",
    desde: 1,
    hasta: 2,
  });
  assert.deepEqual(ids(recorte.operaciones), [1, 2]);
  assert.deepEqual(ids(recorte.documentos), [2, 3]);
  assert.deepEqual(ids(recorte.complementos), [0, 1]);
  // El complemento 0 tenía operaciones [0, 1]: la 0 queda fuera.
  assert.deepEqual(recorte.complementos[0].operaciones, [1]);
});

test("alcance por filas de complementos arrastra operaciones y documentos", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "complementos",
    desde: 1,
    hasta: 2,
  });
  assert.deepEqual(ids(recorte.complementos), [1, 2]);
  assert.deepEqual(ids(recorte.operaciones), [2]);
  assert.deepEqual(ids(recorte.documentos), [3]);
  // El complemento 2 no trae pagos: sigue siendo fila, con lista vacía.
  assert.deepEqual(recorte.complementos[1].operaciones, []);
});

test("alcance por filas con rango más allá del final no da error", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "documentos",
    desde: 3,
    hasta: 99,
  });
  assert.deepEqual(ids(recorte.documentos), [3]);
  assert.deepEqual(ids(recorte.operaciones), [2]);
  assert.deepEqual(ids(recorte.complementos), [1]);
});

test("alcance por filas con rango vacío devuelve vacío sin error", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "operaciones",
    desde: 10,
    hasta: 20,
  });
  assert.deepEqual(recorte.complementos, []);
  assert.deepEqual(recorte.operaciones, []);
  assert.deepEqual(recorte.documentos, []);
});

test("modelo vacío con cualquier alcance devuelve vacío sin error", () => {
  const vacio = {
    complementos: [],
    operaciones: [],
    documentos: [],
    errores: [],
    noAplica: [],
  };
  for (const alcance of [
    { tipo: "sesion" },
    { tipo: "factura", idDocumento: ID_A },
    { tipo: "filas", tabla: "documentos", desde: 0, hasta: 5 },
  ]) {
    assert.deepEqual(aplicarAlcance(vacio, alcance), vacio);
  }
});

test("no renumera: las filas conservan sus ids internos", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "filas",
    tabla: "documentos",
    desde: 2,
    hasta: 3,
  });
  assert.deepEqual(ids(recorte.documentos), [2, 3]);
  assert.deepEqual(ids(recorte.operaciones), [1, 2]);
  assert.deepEqual(ids(recorte.complementos), [0, 1]);
});

test("no muta el modelo que recibe", () => {
  const modelo = congelarProfundo(modeloTresComplementos());
  for (const alcance of [
    { tipo: "sesion" },
    { tipo: "factura", idDocumento: ID_A },
    { tipo: "filas", tabla: "operaciones", desde: 0, hasta: 1 },
  ]) {
    const recorte = aplicarAlcance(modelo, alcance);
    assert.ok(Array.isArray(recorte.documentos));
  }
  assert.equal(modelo.documentos.length, 4);
  assert.deepEqual(modelo.operaciones[0].documentos, [0, 1]);
});

test("errores y noAplica: la sesión los conserva, un alcance estrecho los vacía", () => {
  const lote = [
    ...LOTE_TRES_COMPLEMENTOS.slice(0, 1),
    { name: "roto.xml", text: "esto no es un XML" },
  ];
  const modelo = buildPagosModel(parsePagosLote(lote));
  assert.equal(modelo.errores.length, 1);
  const sesion = aplicarAlcance(modelo, { tipo: "sesion" });
  assert.equal(sesion.errores.length, 1);
  const factura = aplicarAlcance(modelo, { tipo: "factura", idDocumento: ID_A });
  assert.deepEqual(factura.errores, []);
  assert.deepEqual(factura.noAplica, []);
});

test("el alcance por factura compara el IdDocumento exacto", () => {
  const modelo = modeloTresComplementos();
  const recorte = aplicarAlcance(modelo, {
    tipo: "factura",
    idDocumento: ID_A.toUpperCase(),
  });
  assert.deepEqual(recorte.documentos, []);
});

test("rechaza un modelo que no es el modelo", () => {
  const alcance = { tipo: "sesion" };
  for (const invalido of [
    null,
    undefined,
    "modelo",
    42,
    true,
    [],
    { complementos: [] },
    { complementos: [], operaciones: [], documentos: "no" },
    {
      complementos: [],
      operaciones: [],
      documentos: [],
      errores: "no",
    },
  ]) {
    assert.throws(() => aplicarAlcance(invalido, alcance), TypeError);
  }
});

test("rechaza un alcance mal formado", () => {
  const modelo = modeloTresComplementos();
  for (const invalido of [
    null,
    undefined,
    "sesion",
    {},
    { tipo: "todo" },
    { tipo: "factura" },
    { tipo: "factura", idDocumento: "" },
    { tipo: "factura", idDocumento: 42 },
    { tipo: "filas" },
    { tipo: "filas", tabla: "resumen", desde: 0, hasta: 1 },
    { tipo: "filas", tabla: "documentos", desde: -1, hasta: 1 },
    { tipo: "filas", tabla: "documentos", desde: 1.5, hasta: 2 },
    { tipo: "filas", tabla: "documentos", desde: 2, hasta: 1 },
    { tipo: "filas", tabla: "documentos", desde: 0 },
  ]) {
    assert.throws(() => aplicarAlcance(modelo, invalido), TypeError);
  }
});
