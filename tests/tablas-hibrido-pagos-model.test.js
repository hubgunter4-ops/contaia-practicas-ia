// Fase 1, Paso 8 — Construir complementos, operaciones y documentos.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos y sin leer ningún archivo del disco. Son XML de pago
// realistas pero anonimizados (RFC genéricos AAA010101AAA /
// BBB010101BBB, UUID inventados, importes de ejemplo): ninguna cifra
// de la fixture del video aparece aquí ni en el código de producción.
// El modelo se construye siempre desde la salida de parsePagosLote,
// como lo hará el motor: nunca se fabrica un resultado del parser a
// mano salvo para probar el TypeError de entrada inválida.

import test from "node:test";
import assert from "node:assert/strict";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, numOperacion?, doctos?: [{ id, serie?, folio?,
// parcialidad, ant, pagado, insoluto, moneda? }] }. Un pago en
// efectivo no trae datos bancarios: el constructor no los emite.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}"${p.numOperacion ? ` NumOperacion="${p.numOperacion}"` : ""}>` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}"${d.serie ? ` Serie="${d.serie}"` : ""}${d.folio ? ` Folio="${d.folio}"` : ""} MonedaDR="${d.moneda || "MXN"}" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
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
const UN_PAGO_UN_DOCTO = [
  {
    forma: "03",
    monto: "1500.00",
    doctos: [
      {
        id: "11111111-2222-3333-4444-555555555555",
        serie: "A",
        folio: "100",
        parcialidad: "1",
        ant: "1500.00",
        pagado: "1500.00",
        insoluto: "0.00",
      },
    ],
  },
];

// CFDI de ingreso (sin complemento de pagos): parsea bien, pero
// "no aplica" — no es un error.
const XML_INGRESO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" Total="1160.00" TipoDeComprobante="I">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
</cfdi:Comprobante>`;

const UUID_1 = "A1B2C3D4-E5F6-4789-ABCD-EF0123456789";
const UUID_2 = "B2C3D4E5-F6A7-4890-BCDE-F01234567890";
const UUID_3 = "C3D4E5F6-A7B8-4901-CDEF-012345678901";

// El truncado del Paso 7: el mismo XML de pago cortado antes de
// cerrar el Complemento (XML mal formado).
const XML_TRUNCADO = xmlPago(UUID_1, "1500.00", UN_PAGO_UN_DOCTO).slice(
  0,
  xmlPago(UUID_1, "1500.00", UN_PAGO_UN_DOCTO).indexOf("</cfdi:Complemento>"),
);

// Verificación inmediata del plan (Paso 8): con el lote del Paso 7
// (tres XML buenos y uno truncado), los conteos y los enlaces
// coinciden: cada documento cuelga de su operación y cada operación
// de su complemento.
test("modelo: el lote del Paso 7 da 3 complementos, 3 operaciones y 3 documentos enlazados", () => {
  const lote = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00", UN_PAGO_UN_DOCTO) },
    { name: "pago-2.xml", text: xmlPago(UUID_2, "900.50", UN_PAGO_UN_DOCTO) },
    { name: "malo.xml", text: XML_TRUNCADO },
    { name: "pago-3.xml", text: xmlPago(UUID_3, "800.25", UN_PAGO_UN_DOCTO) },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 3);
  assert.equal(modelo.operaciones.length, 3);
  assert.equal(modelo.documentos.length, 3);
  assert.deepEqual(
    modelo.complementos.map((c) => c.operaciones),
    [[0], [1], [2]],
  );
  assert.deepEqual(
    modelo.operaciones.map((o) => o.documentos),
    [[0], [1], [2]],
  );
  assert.deepEqual(
    modelo.operaciones.map((o) => o.complementoId),
    [0, 1, 2],
  );
  assert.deepEqual(
    modelo.documentos.map((d) => d.operacionId),
    [0, 1, 2],
  );
  assert.equal(modelo.errores.length, 1);
  assert.equal(modelo.errores[0].name, "malo.xml");
  assert.deepEqual(modelo.noAplica, []);
});

test("modelo: un complemento con dos pagos (1 + 2 documentos) y otro sin documentos", () => {
  const lote = parsePagosLote([
    {
      name: "pago-a.xml",
      text: xmlPago(UUID_1, "1900.00", [
        {
          forma: "01",
          monto: "400.00",
          doctos: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              parcialidad: "1",
              ant: "400.00",
              pagado: "400.00",
              insoluto: "0.00",
            },
          ],
        },
        {
          forma: "03",
          monto: "1500.00",
          numOperacion: "OP-7",
          doctos: [
            {
              id: "22222222-3333-4444-5555-666666666666",
              serie: "B",
              folio: "50",
              parcialidad: "1",
              ant: "900.00",
              pagado: "900.00",
              insoluto: "0.00",
            },
            {
              id: "33333333-4444-5555-6666-777777777777",
              parcialidad: "2",
              ant: "1200.00",
              pagado: "600.00",
              insoluto: "600.00",
            },
          ],
        },
      ]),
    },
    {
      name: "pago-b.xml",
      text: xmlPago(UUID_2, "100.00", [{ forma: "01", monto: "100.00", doctos: [] }]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 2);
  assert.equal(modelo.operaciones.length, 3);
  assert.equal(modelo.documentos.length, 3);
  assert.deepEqual(modelo.complementos[0].operaciones, [0, 1]);
  assert.deepEqual(modelo.complementos[1].operaciones, [2]);
  assert.deepEqual(modelo.operaciones[0].documentos, [0]);
  assert.deepEqual(modelo.operaciones[1].documentos, [1, 2]);
  assert.deepEqual(modelo.operaciones[2].documentos, []);
  assert.equal(modelo.operaciones[2].complementoId, 1);
  assert.equal(modelo.documentos[2].operacionId, 1);
  assert.equal(modelo.operaciones[1].numOperacion, "OP-7");
});

test("modelo: la estructura es navegable en los dos sentidos sin ambigüedad", () => {
  const lote = parsePagosLote([
    {
      name: "pago-a.xml",
      text: xmlPago(UUID_1, "1500.00", [
        {
          forma: "03",
          monto: "1500.00",
          doctos: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              serie: "A",
              folio: "100",
              parcialidad: "1",
              ant: "1500.00",
              pagado: "1500.00",
              insoluto: "0.00",
            },
            {
              id: "22222222-3333-4444-5555-666666666666",
              parcialidad: "1",
              ant: "900.00",
              pagado: "900.00",
              insoluto: "0.00",
            },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  // Del documento al complemento, por los enlaces: documento 1 ->
  // operación 0 -> complemento 0 (el UUID del XML).
  const documento = modelo.documentos[1];
  const operacion = modelo.operaciones[documento.operacionId];
  const complemento = modelo.complementos[operacion.complementoId];
  assert.equal(complemento.uuid, UUID_1);
  assert.equal(complemento.archivo, "pago-a.xml");
  // Del complemento a sus documentos, por los enlaces: complemento 0
  // -> operación 0 -> documentos 0 y 1, y solo esos.
  const doctosDelComplemento = complemento.operaciones.flatMap(
    (id) => modelo.operaciones[id].documentos,
  );
  assert.deepEqual(doctosDelComplemento, [0, 1]);
  assert.deepEqual(
    doctosDelComplemento.map((id) => modelo.documentos[id].idDocumento),
    ["11111111-2222-3333-4444-555555555555", "22222222-3333-4444-5555-666666666666"],
  );
});

test("modelo: los enlaces son por índice interno, no por texto (mismo folio y mismo UUID no se cruzan)", () => {
  // Misma factura (mismo IdDocumento) pagada en dos complementos
  // distintos, y los dos complementos con el mismo UUID: si los
  // enlaces fueran por texto, las filas se cruzarían. Por índice no.
  const mismoDocto = {
    id: "11111111-2222-3333-4444-555555555555",
    serie: "A",
    folio: "100",
    parcialidad: "1",
    ant: "1500.00",
    pagado: "1500.00",
    insoluto: "0.00",
  };
  const lote = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00", [{ forma: "03", monto: "1500.00", doctos: [mismoDocto] }]) },
    { name: "pago-2.xml", text: xmlPago(UUID_1, "1500.00", [{ forma: "03", monto: "1500.00", doctos: [mismoDocto] }]) },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 2);
  assert.equal(modelo.complementos[0].uuid, UUID_1);
  assert.equal(modelo.complementos[1].uuid, UUID_1);
  assert.equal(modelo.documentos.length, 2);
  assert.notEqual(modelo.documentos[0].id, modelo.documentos[1].id);
  assert.equal(modelo.documentos[0].operacionId, 0);
  assert.equal(modelo.documentos[1].operacionId, 1);
  assert.equal(modelo.operaciones[0].complementoId, 0);
  assert.equal(modelo.operaciones[1].complementoId, 1);
  assert.deepEqual(modelo.complementos[0].operaciones, [0]);
  assert.deepEqual(modelo.complementos[1].operaciones, [1]);
});

test("modelo: un 'no aplica' no entra en las tablas y se reporta por tipo", () => {
  const lote = parsePagosLote([
    { name: "ingreso.xml", text: XML_INGRESO },
    { name: "nota.xml", text: "<nota><texto>Hola</texto></nota>" },
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00", UN_PAGO_UN_DOCTO) },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.operaciones.length, 1);
  assert.equal(modelo.documentos.length, 1);
  assert.deepEqual(modelo.noAplica, [
    { name: "ingreso.xml", motivo: "sin-complemento" },
    { name: "nota.xml", motivo: "no-cfdi" },
  ]);
  assert.deepEqual(modelo.errores, []);
});

test("modelo: los errores del parser se pasan tal cual y ese archivo no entra en las tablas", () => {
  const lote = parsePagosLote([
    { name: "pago-1.xml", text: xmlPago(UUID_1, "1500.00", UN_PAGO_UN_DOCTO) },
    { name: "malo.xml", text: XML_TRUNCADO },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.errores.length, 1);
  assert.equal(modelo.errores[0].name, "malo.xml");
  assert.equal(modelo.errores[0].code, "XML_MAL_FORMADO");
  assert.equal(modelo.errores[0], lote.errores[0]);
  assert.deepEqual(modelo.noAplica, []);
});

test("modelo: un lote vacío da las tres tablas, los errores y los no-aplica vacíos", () => {
  assert.deepEqual(buildPagosModel({ resultados: [], errores: [] }), {
    complementos: [],
    operaciones: [],
    documentos: [],
    errores: [],
    noAplica: [],
  });
  assert.deepEqual(buildPagosModel({ resultados: [] }), {
    complementos: [],
    operaciones: [],
    documentos: [],
    errores: [],
    noAplica: [],
  });
});

test("modelo: los campos se copian tal cual del parser y el documento trae su estado derivado", () => {
  const lote = parsePagosLote([
    {
      name: "pago-1.xml",
      text: xmlPago(UUID_1, "1500.00", [
        {
          forma: "01",
          monto: "1500.00",
          doctos: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              serie: "A",
              folio: "100",
              parcialidad: "1",
              ant: "1500.00",
              pagado: "1500.00",
              insoluto: "0.00",
            },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  assert.deepEqual(modelo.complementos[0], {
    id: 0,
    archivo: "pago-1.xml",
    uuid: UUID_1,
    fecha: "2026-01-15T10:30:00",
    rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB",
    total: 1500,
    operaciones: [0],
  });
  // El pago en efectivo no trae datos bancarios: quedan en null,
  // nunca un error y nunca un valor inventado.
  assert.deepEqual(modelo.operaciones[0], {
    id: 0,
    complementoId: 0,
    fechaPago: "2026-01-14T09:00:00",
    formaPago: "01",
    moneda: "MXN",
    monto: 1500,
    numOperacion: null,
    rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null,
    ctaOrdenante: null,
    rfcEmisorCtaBen: null,
    ctaBeneficiario: null,
    documentos: [0],
  });
  assert.deepEqual(modelo.documentos[0], {
    id: 0,
    operacionId: 0,
    idDocumento: "11111111-2222-3333-4444-555555555555",
    serie: "A",
    folio: "100",
    monedaDR: "MXN",
    numParcialidad: 1,
    impSaldoAnt: 1500,
    impPagado: 1500,
    impSaldoInsoluto: 0,
    // Único derivado de esta fase (Fase 1, Paso 9): insoluto 0 es
    // liquidado dentro de la tolerancia de defaults.js.
    estado: "liquidado",
  });
  // Ni totales ni validaciones en esta fase: el único derivado es el
  // estado del documento (Fase 1, Paso 9). Las claves de cada fila
  // son exactamente las del contrato, ni una más.
  assert.deepEqual(Object.keys(modelo.complementos[0]), [
    "id",
    "archivo",
    "uuid",
    "fecha",
    "rfcEmisor",
    "rfcReceptor",
    "total",
    "operaciones",
  ]);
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

test("modelo: la entrada que no es la salida del parser lanza TypeError", () => {
  assert.throws(() => buildPagosModel(null), TypeError);
  assert.throws(() => buildPagosModel({}), TypeError);
  assert.throws(() => buildPagosModel({ resultados: "texto" }), TypeError);
  assert.throws(() => buildPagosModel({ resultados: [], errores: "texto" }), TypeError);
  assert.throws(
    () => buildPagosModel({ resultados: [{ name: "x.xml" }], errores: [] }),
    TypeError,
  );
});

test("modelo: un complemento sin pagos sigue siendo una fila, con operaciones vacías", () => {
  const lote = parsePagosLote([
    { name: "vacio.xml", text: xmlPago(UUID_1, "0.00", []) },
  ]);
  const modelo = buildPagosModel(lote);
  assert.equal(modelo.complementos.length, 1);
  assert.deepEqual(modelo.complementos[0].operaciones, []);
  assert.deepEqual(modelo.operaciones, []);
  assert.deepEqual(modelo.documentos, []);
});
