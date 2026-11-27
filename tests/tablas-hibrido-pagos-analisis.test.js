// Sección 0, Función 2, Paso 3 — El punto de análisis en el motor.
//
// `analizarPagos(modelo)` recibe el modelo ya parseado y devuelve la
// lista de hallazgos como datos: cada fallo de V1–V8 es un hallazgo de
// error y cada aviso un hallazgo de aviso, con su fila exacta y su
// cifra exacta en el mensaje. La forma del hallazgo (`{ regla, fila,
// mensaje }`) queda fijada por `crearHallazgo`, así que Nora la
// consume sin cambios de forma (Fase 5, Paso 8).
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
// { forma, monto, numOperacion?, fecha?, doctos?: [{ id, parcialidad, ant,
// pagado, insoluto, moneda? }] }. `fecha` es la FechaPago del pago
// (por defecto 2026-01-14, antes de la Fecha del comprobante,
// 2026-01-15); `moneda` es la MonedaDR del documento (por defecto
// MXN, la misma del pago).
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="${p.fecha ?? "2026-01-14T09:00:00"}" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}" MonedaDR="${d.moneda ?? "MXN"}" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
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

test("modelo válido del pipeline produce una lista vacía: sin hallazgos, nada que marcar", () => {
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

// El modelo incoherente trae dos hallazgos, en el orden numerado de
// las reglas: V1 (el monto del pago no cuadra con sus documentos,
// diferencia -$100.00) y V2 (el insoluto no es anterior menos
// pagado, diferencia $399.00). La explicación y la validación dicen
// lo mismo porque leen la misma salida (Fase 5, Paso 8).
test("un modelo que una regla marca devuelve sus hallazgos con su fila y su cifra exacta", () => {
  const modelo = modeloDesdeXml(UN_PAGO_INCOHERENTE);
  assert.equal(modelo.documentos.length, 1);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V1",
      fila: { tabla: "operaciones", id: 0 },
      mensaje: "Error — el monto del pago ($500.00) no cuadra con la suma de sus documentos ($400.00): diferencia -$100.00.",
    },
    {
      regla: "V2",
      fila: { tabla: "documentos", id: 0 },
      mensaje: "Error — el insoluto del XML ($999.00) no es anterior menos pagado ($1,000.00 - $400.00 = $600.00): diferencia $399.00.",
    },
  ]);
});

test("cada llamada devuelve una lista nueva", () => {
  const modelo = modeloDesdeXml(UN_PAGO_INCOHERENTE);
  const primera = analizarPagos(modelo);
  assert.equal(primera.length, 2);
  primera.push({ regla: "V1", fila: null, mensaje: "inventado" });
  assert.equal(primera.length, 3);
  assert.equal(analizarPagos(modelo).length, 2);
});

test("no toca el modelo que recibe", () => {
  const modelo = congelarProfundo(modeloDesdeXml(UN_PAGO_INCOHERENTE));
  assert.equal(analizarPagos(modelo).length, 2);
  assert.equal(modelo.operaciones.length, 1);
  assert.equal(modelo.documentos[0].impSaldoInsoluto, 999);
});

// ---------------------------------------------------------------------------
// Un hallazgo por regla: cada mensaje lleva su causa y su cifra exacta
// ---------------------------------------------------------------------------

test("V3: la parcialidad repetida es un hallazgo de error en el documento repetido", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v3.xml",
      text: xmlPago("33333333-4444-5555-6666-777777777777", "800.00", [
        {
          forma: "03",
          monto: "800.00",
          doctos: [
            { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "800.00", pagado: "400.00", insoluto: "400.00" },
            { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "400.00", pagado: "400.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V3",
      fila: { tabla: "documentos", id: 1 },
      mensaje: "Error — la parcialidad 1 está repetida en esta factura.",
    },
  ]);
});

test("V3: empezar después de la 1 es un aviso, no un error", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v3-aviso.xml",
      text: xmlPago("44444444-5555-6666-7777-888888888888", "400.00", [
        {
          forma: "03",
          monto: "400.00",
          doctos: [
            { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "2", ant: "400.00", pagado: "400.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V3",
      fila: { tabla: "documentos", id: 0 },
      mensaje: "Aviso — la secuencia empieza en la parcialidad 2; la 1 puede estar en otra sesión.",
    },
  ]);
});

test("V4: la clave fuera del catálogo es un error y la 99 es un aviso", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v4.xml",
      text: xmlPago("55555555-6666-7777-8888-999999999999", "900.00", [
        { forma: "07", monto: "500.00", doctos: [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" }] },
        { forma: "99", monto: "400.00", doctos: [{ id: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff", parcialidad: "1", ant: "400.00", pagado: "400.00", insoluto: "0.00" }] },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V4",
      fila: { tabla: "operaciones", id: 0 },
      mensaje: "Error — la forma de pago 07 no está en el catálogo SAT c_FormaPago.",
    },
    {
      regla: "V4",
      fila: { tabla: "operaciones", id: 1 },
      mensaje: "Aviso — la forma de pago es 99 (Por definir): debe revisarse antes de que el Resumen la agrupe.",
    },
  ]);
});

test("V5: el total del complemento que no cuadra con sus pagos es un hallazgo en el complemento", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v5.xml",
      text: xmlPago("66666666-7777-8888-9999-aaaaaaaaaaaa", "805.00", [
        { forma: "03", monto: "800.00", doctos: [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" }] },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V5",
      fila: { tabla: "complementos", id: 0 },
      mensaje: "Error — el total del complemento ($805.00) no cuadra con la suma de sus pagos ($800.00): diferencia -$5.00.",
    },
  ]);
});

test("V6: el pago fechado después de su comprobante es un hallazgo en la operación", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v6.xml",
      text: xmlPago("77777777-8888-9999-aaaa-bbbbbbbbbbbb", "800.00", [
        {
          forma: "03",
          monto: "800.00",
          fecha: "2026-01-16T09:00:00",
          doctos: [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" }],
        },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V6",
      fila: { tabla: "operaciones", id: 0 },
      mensaje: "Error — la fecha de pago (2026-01-16T09:00:00) es posterior a la fecha del comprobante (2026-01-15T10:30:00).",
    },
  ]);
});

test("V7: la segunda copia del mismo UUID es un hallazgo en el complemento duplicado", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v7a.xml",
      text: xmlPago("88888888-9999-aaaa-bbbb-cccccccccccc", "800.00", [
        { forma: "03", monto: "800.00", doctos: [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" }] },
      ]),
    },
    {
      name: "pago-v7b.xml",
      text: xmlPago("88888888-9999-aaaa-bbbb-cccccccccccc", "800.00", [
        { forma: "03", monto: "800.00", doctos: [{ id: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00" }] },
      ]),
    },
  ]);
  const hallazgos = analizarPagos(modelo);
  assert.equal(hallazgos.length, 1);
  assert.equal(hallazgos[0].regla, "V7");
  assert.deepEqual(hallazgos[0].fila, { tabla: "complementos", id: 1 });
  assert.equal(
    hallazgos[0].mensaje,
    "Error — el UUID 88888888-9999-aaaa-bbbb-cccccccccccc ya aparece en esta sesión: esta copia está duplicada y sus 1 operación y 1 documento quedan excluidos de los conteos.",
  );
});

test("V8: el documento en otra moneda que su pago es un aviso en el documento", () => {
  const modelo = modeloDesdeXml([
    {
      name: "pago-v8.xml",
      text: xmlPago("99999999-aaaa-bbbb-cccc-dddddddddddd", "800.00", [
        {
          forma: "03",
          monto: "800.00",
          doctos: [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", parcialidad: "1", ant: "800.00", pagado: "800.00", insoluto: "0.00", moneda: "USD" }],
        },
      ]),
    },
  ]);
  assert.deepEqual(analizarPagos(modelo), [
    {
      regla: "V8",
      fila: { tabla: "documentos", id: 0 },
      mensaje: "Aviso — la moneda del documento (USD) es distinta de la del pago (MXN).",
    },
  ]);
});

test("una regla desactivada no produce hallazgos, como en el panel", () => {
  const modelo = modeloDesdeXml(UN_PAGO_INCOHERENTE);
  assert.equal(analizarPagos(modelo, { validacionesActivas: { V1: false } }).length, 1);
  assert.equal(analizarPagos(modelo, { validacionesActivas: { V1: false } })[0].regla, "V2");
  assert.deepEqual(analizarPagos(modelo, { validacionesActivas: { V1: false, V2: false } }), []);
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
