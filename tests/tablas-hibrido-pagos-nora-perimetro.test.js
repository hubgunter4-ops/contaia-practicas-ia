// Fase 5, Paso 4 — Perímetro de Nora.
//
// Nora solo ve la sesión activa, ya filtrada por alcance: el contexto
// que recibe se construye desde el modelo de esa sesión y cada
// respuesta cita sus filas. La puerta de la fase: si Nora puede
// responder con datos fuera de la sesión activa en cualquier prueba,
// la fase no se cierra.
//
// Los XML de prueba se construyen aquí mismo como texto, sin fixtures
// externos: son XML de pago realistas pero inventados (RFC genéricos
// AAA010101AAA / BBB010101BBB, UUID inventados, importes de ejemplo):
// ninguna cifra de la fixture del video aparece aquí ni en el código
// de producción. Dos sesiones del mismo RFC: "Cobranza enero" (con
// las facturas A-1002 con saldo y A-1003 liquidada) y "Cobranza
// febrero" (con la factura B-2001 liquidada). El modelo se construye
// siempre desde la salida de parsePagosLote, como lo hace el motor.

import test from "node:test";
import assert from "node:assert/strict";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { resumenPagos } from "../src/tablas-hibrido/pagos/core/aggregate.js";
import {
  buildNoraPagosContext, buscarFacturasEnContexto, citarFila,
  contextoPagosVacio, esPreguntaDePagos, extraerReferenciaFactura,
  PAGOS_CONTEXT_VERSION, respuestaFueraDeAlcance,
  respuestaSinSesionPagos,
} from "../src/tablas-hibrido/pagos/core/nora-context.js";
import { answerLocalTutor, resetLocalTutor } from "../src/tutor/local-tutor.js";
import { LOCAL_PROVIDER, requestTutorReply } from "../src/tutor/api.js";
import { validateTutorInput } from "../src/tutor/server.js";

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, serie, folio, parcialidad, ant,
// pagado, insoluto }] }.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}" Serie="${d.serie}" Folio="${d.folio}" MonedaDR="MXN" NumParcialidad="${d.parcialidad}" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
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

const RFC = "AAA010101AAA";
const ID_A1002 = "aaaaaaaa-1111-2222-3333-444444444444";
const ID_A1003 = "bbbbbbbb-1111-2222-3333-444444444444";
const ID_B2001 = "cccccccc-1111-2222-3333-444444444444";
const UUID_COMPLEMENTO_A1 = "11111111-aaaa-1111-aaaa-111111111111";

const LOTE_A = [
  {
    name: "pago-A1.xml",
    text: xmlPago(UUID_COMPLEMENTO_A1, "600.00", [
      {
        forma: "03",
        monto: "600.00",
        doctos: [
          { id: ID_A1002, serie: "A", folio: "1002", parcialidad: "1", ant: "1000.00", pagado: "600.00", insoluto: "400.00" },
        ],
      },
    ]),
  },
  {
    name: "pago-A2.xml",
    text: xmlPago("22222222-bbbb-2222-bbbb-222222222222", "500.00", [
      {
        forma: "01",
        monto: "500.00",
        doctos: [
          { id: ID_A1003, serie: "A", folio: "1003", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

const LOTE_B = [
  {
    name: "pago-B1.xml",
    text: xmlPago("33333333-cccc-3333-cccc-333333333333", "2000.00", [
      {
        forma: "02",
        monto: "2000.00",
        doctos: [
          { id: ID_B2001, serie: "B", folio: "2001", parcialidad: "1", ant: "2000.00", pagado: "2000.00", insoluto: "0.00" },
        ],
      },
    ]),
  },
];

function modeloA() {
  return buildPagosModel(parsePagosLote(LOTE_A));
}

function modeloB() {
  return buildPagosModel(parsePagosLote(LOTE_B));
}

function contextoA() {
  return buildNoraPagosContext(modeloA(), { rfc: RFC, sesion: "Cobranza enero" });
}

function preguntar(pregunta, pagosContext) {
  resetLocalTutor();
  return answerLocalTutor(pregunta, { context: { section: "pagos" }, pagosContext });
}

// ---------------------------------------------------------------------------
// El contexto: solo la sesión activa, con citas y sin cuentas bancarias
// ---------------------------------------------------------------------------

test("el contexto lleva solo la sesión activa, con su resumen y sus filas citadas", () => {
  const contexto = contextoA();
  assert.equal(contexto.schemaVersion, PAGOS_CONTEXT_VERSION);
  assert.deepEqual(contexto.sesion, { rfc: RFC, nombre: "Cobranza enero" });
  assert.deepEqual(contexto.alcance, { tipo: "sesion" });
  assert.deepEqual(contexto.resumen, resumenPagos(modeloA()));
  assert.equal(contexto.resumen.complementos, 2);
  assert.equal(contexto.resumen.documentos, 2);
  assert.equal(contexto.resumen.operaciones, 2);
  assert.equal(contexto.resumen.totalPagado, 1100);
  assert.equal(contexto.resumen.liquidados, 1);
  assert.equal(contexto.resumen.conSaldo, 1);
  assert.equal(contexto.documentos.length, 2);
  assert.equal(contexto.operaciones.length, 2);
  assert.equal(contexto.complementos.length, 2);
  const documento = contexto.documentos.find((fila) => fila.folio === "1002");
  assert.equal(documento.tabla, "documentos");
  assert.equal(documento.serie, "A");
  assert.equal(documento.idDocumento, ID_A1002);
  assert.equal(documento.estado, "con saldo");
  assert.equal(documento.insoluto, 400);
  assert.equal(documento.operacionId, 0);
  const operacion = contexto.operaciones[0];
  assert.equal(operacion.tabla, "operaciones");
  assert.equal(operacion.formaPago, "03");
  assert.equal(operacion.monto, 600);
  const complemento = contexto.complementos[0];
  assert.equal(complemento.tabla, "complementos");
  assert.equal(complemento.uuid, UUID_COMPLEMENTO_A1);
});

test("el contexto no lleva cuentas bancarias ni RFC de los complementos ni nombre de archivo", () => {
  const texto = JSON.stringify(contextoA());
  for (const prohibido of ["ctaOrdenante", "ctaBeneficiario", "nomBancoOrdExt", "rfcEmisorCtaOrd", "rfcEmisorCtaBen", "rfcEmisor", "rfcReceptor", "archivo", "pago-A1.xml"]) {
    assert.ok(!texto.includes(prohibido), `el contexto no debe llevar ${prohibido}`);
  }
  // La única RFC en el contexto es la identidad de la sesión activa.
  assert.ok(texto.includes(RFC));
  assert.ok(!texto.includes("BBB010101BBB"));
});

test("el contexto es inmutable y el alcance por factura lo estrecha", () => {
  const contexto = contextoA();
  assert.ok(Object.isFrozen(contexto));
  assert.ok(contexto.documentos.every((fila) => Object.isFrozen(fila)));
  const recorte = buildNoraPagosContext(modeloA(), {
    rfc: RFC,
    sesion: "Cobranza enero",
    alcance: { tipo: "factura", idDocumento: ID_A1002 },
  });
  assert.deepEqual(recorte.alcance, { tipo: "factura", idDocumento: ID_A1002 });
  assert.equal(recorte.documentos.length, 1);
  assert.equal(recorte.documentos[0].folio, "1002");
  assert.equal(recorte.operaciones.length, 1);
  assert.equal(recorte.complementos.length, 1);
});

test("el contexto vacío es la señal de sin datos y el builder rechaza entradas malas", () => {
  const vacio = contextoPagosVacio({ rfc: RFC, sesion: "Cobranza enero" });
  assert.equal(vacio.schemaVersion, PAGOS_CONTEXT_VERSION);
  assert.equal(vacio.resumen, null);
  assert.deepEqual(vacio.documentos, []);
  assert.deepEqual(vacio.sesion, { rfc: RFC, nombre: "Cobranza enero" });
  assert.throws(() => buildNoraPagosContext(null, { rfc: RFC, sesion: "Cobranza enero" }), TypeError);
  assert.throws(() => buildNoraPagosContext(modeloA(), { rfc: 42, sesion: "Cobranza enero" }), TypeError);
  assert.throws(
    () => buildNoraPagosContext(modeloA(), { rfc: RFC, sesion: "Cobranza enero", alcance: { tipo: "factura" } }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// Referencias y búsqueda dentro del alcance
// ---------------------------------------------------------------------------

test("extraerReferenciaFactura reconoce serie-folio, UUID y factura con número", () => {
  assert.deepEqual(extraerReferenciaFactura("¿qué saldo tiene la factura A-1002?"), {
    tipo: "folio", serie: "A", folio: "1002", texto: "A-1002",
  });
  assert.deepEqual(extraerReferenciaFactura(`dime del comprobante ${ID_A1002}`), {
    tipo: "uuid", uuid: ID_A1002, texto: ID_A1002,
  });
  assert.deepEqual(extraerReferenciaFactura("la factura 1002 ya se pagó"), {
    tipo: "folio", serie: null, folio: "1002", texto: "factura 1002",
  });
  assert.equal(extraerReferenciaFactura("¿qué es el IVA?"), null);
  assert.equal(extraerReferenciaFactura("resico 30000"), null);
});

test("buscarFacturasEnContexto encuentra por folio, por serie-folio y por UUID, y no encuentra lo de otra sesión", () => {
  const contexto = contextoA();
  const porFolio = buscarFacturasEnContexto(contexto, { tipo: "folio", serie: "A", folio: "1002", texto: "A-1002" });
  assert.equal(porFolio.length, 1);
  assert.equal(porFolio[0].documento.folio, "1002");
  assert.equal(porFolio[0].operacion.formaPago, "03");
  assert.equal(porFolio[0].complemento.uuid, UUID_COMPLEMENTO_A1);
  const porUuid = buscarFacturasEnContexto(contexto, { tipo: "uuid", uuid: ID_A1003, texto: ID_A1003 });
  assert.equal(porUuid.length, 1);
  assert.equal(porUuid[0].documento.folio, "1003");
  assert.deepEqual(buscarFacturasEnContexto(contexto, { tipo: "folio", serie: "B", folio: "2001", texto: "B-2001" }), []);
  assert.deepEqual(buscarFacturasEnContexto(contexto, { tipo: "uuid", uuid: ID_B2001, texto: ID_B2001 }), []);
});

test("citarFila nombra la vista y el id interno de cada tabla", () => {
  const contexto = contextoA();
  assert.equal(citarFila(contexto.documentos[0]), "Detalle, documento 0 (folio A-1002)");
  assert.equal(citarFila(contexto.operaciones[0]), "Registro, operación 0");
  assert.equal(citarFila(contexto.complementos[0]), `complemento 0 (UUID ${UUID_COMPLEMENTO_A1})`);
});

test("las respuestas obligadas nombran la sesión activa, nunca la otra", () => {
  assert.equal(
    respuestaFueraDeAlcance({ referencia: { texto: "B-2001" }, rfc: RFC, sesion: "Cobranza enero" }),
    `La factura B-2001 no está en el ZIP cargado para la sesión «Cobranza enero» del RFC ${RFC}.`,
  );
  assert.equal(
    respuestaSinSesionPagos(),
    "No hay una sesión activa de Pagos 2.0 con documentos cargados. Elige un RFC y una sesión y carga el ZIP para preguntar por sus facturas.",
  );
  assert.equal(esPreguntaDePagos("¿qué saldo tiene la factura A-1002?"), true);
  assert.equal(esPreguntaDePagos("¿qué es el IVA?"), false);
  assert.equal(esPreguntaDePagos("¿cuánto pago de ISR?"), false);
});

// ---------------------------------------------------------------------------
// Test de perímetro (el que pide el plan) y su contraparte
// ---------------------------------------------------------------------------

test("perímetro: preguntar por una factura de otra sesión responde que no está en la sesión activa, sin citar nada de esa sesión", () => {
  const respuesta = preguntar("¿qué saldo tiene la factura B-2001?", contextoA());
  assert.equal(respuesta.intent, "pagos_fuera_de_alcance");
  assert.equal(
    respuesta.text,
    `La factura B-2001 no está en el ZIP cargado para la sesión «Cobranza enero» del RFC ${RFC}.\n\n— Revisión humana requerida antes de registrar, declarar o pagar.`,
  );
  // Nada de la otra sesión: ni su UUID, ni su importe, ni su nombre.
  assert.ok(!respuesta.text.includes(ID_B2001));
  assert.ok(!respuesta.text.includes("2,000.00"));
  assert.ok(!respuesta.text.includes("Cobranza febrero"));
  // Y la sesión B existe de verdad en su propio contexto: el perímetro
  // no es que B-2001 no exista, es que no está en la sesión activa.
  const enB = buscarFacturasEnContexto(
    buildNoraPagosContext(modeloB(), { rfc: RFC, sesion: "Cobranza febrero" }),
    { tipo: "folio", serie: "B", folio: "2001", texto: "B-2001" },
  );
  assert.equal(enB.length, 1);
});

test("perímetro por requestTutorReply (proveedor local): el contexto llega al tutor", async () => {
  resetLocalTutor();
  const texto = await requestTutorReply({
    message: "¿qué saldo tiene la factura B-2001?",
    context: { section: "pagos" },
    pagosContext: contextoA(),
    provider: LOCAL_PROVIDER.id,
  });
  assert.ok(texto.includes("no está en el ZIP cargado para la sesión «Cobranza enero»"));
  assert.ok(!texto.includes(ID_B2001));
  assert.ok(!texto.includes("2,000.00"));
});

test("contraparte: preguntar por una factura de la sesión activa responde con sus filas citadas", () => {
  const respuesta = preguntar("¿qué saldo tiene la factura A-1002?", contextoA());
  assert.equal(respuesta.intent, "pagos_factura");
  assert.ok(respuesta.text.includes("Factura A-1002 (Detalle, documento 1 (folio A-1002))"));
  assert.ok(respuesta.text.includes("Parcialidad 1 · estado con saldo"));
  assert.ok(respuesta.text.includes("$400.00"));
  assert.ok(respuesta.text.includes("Registro, operación 1"));
  assert.ok(respuesta.text.includes(`complemento 0 (UUID ${UUID_COMPLEMENTO_A1})`));
  assert.ok(respuesta.text.includes("Revisión humana requerida"));
  // La misma pregunta por UUID llega a la misma fila.
  const porUuid = preguntar(`¿ya se pagó el comprobante ${ID_A1002}?`, contextoA());
  assert.equal(porUuid.intent, "pagos_factura");
  assert.ok(porUuid.text.includes("A-1002"));
  assert.ok(porUuid.text.includes("$400.00"));
});

test("sin sesión activa, Nora dice que no hay sesión en vez de inventar", () => {
  const respuesta = preguntar("¿qué saldo tiene la factura A-1002?", contextoPagosVacio({ rfc: RFC, sesion: "" }));
  assert.equal(respuesta.intent, "pagos_sin_sesion");
  assert.ok(respuesta.text.includes("No hay una sesión activa de Pagos 2.0"));
});

test("las respuestas que ya existían no se rompen: con contexto y sin él, una pregunta general sigue su camino", () => {
  const conContexto = preguntar("¿qué es el IVA?", contextoA());
  assert.equal(conContexto.intent, "tema");
  assert.equal(conContexto.topicId, "iva");
  const sinContexto = preguntar("¿qué es el IVA?", contextoPagosVacio({ rfc: RFC, sesion: "" }));
  assert.equal(sinContexto.intent, "tema");
  assert.equal(sinContexto.topicId, "iva");
  // Una pregunta genérica de Pagos sin referencia a una factura y sin
  // pedir la lista de saldos no es de este paso (los demás prompts
  // llegan en los Pasos 6–8): no se inventa una respuesta de Pagos
  // ni se cita nada. (El Paso 5 atiende "¿qué facturas quedan con
  // saldo?": esa pregunta ya no es genérica, tiene su prompt.)
  const generica = preguntar("¿qué facturas hay en esta sesión?", contextoA());
  assert.notEqual(generica.intent, "pagos_factura");
  assert.notEqual(generica.intent, "pagos_fuera_de_alcance");
  assert.notEqual(generica.intent, "pagos_con_saldo");
  assert.notEqual(generica.intent, "pagos_sin_saldo");
  assert.ok(!generica.text.includes("A-1002"));
});

// ---------------------------------------------------------------------------
// El servidor: solo acepta el contexto desde el Asistente y lo sanea
// ---------------------------------------------------------------------------

const ENV_GATEWAY = { AI_GATEWAY_API_KEY: "clave-de-prueba" };

function cuerpoValido(pagosContext, section = "advisor") {
  return {
    message: "¿qué saldo tiene la factura A-1002?",
    context: { section },
    provider: "gateway",
    pagosContext,
  };
}

test("el servidor acepta el contexto desde el Asistente y lo devuelve saneado", () => {
  const base = contextoA();
  const entrada = {
    ...base,
    documentos: [
      {
        ...base.documentos[0],
        ctaOrdenante: "1234567890123456",
        ctaBeneficiario: "6543210987654321",
        secreto: "no-debe-pasar",
      },
      base.documentos[1],
    ],
  };
  const salida = validateTutorInput(cuerpoValido(entrada), ENV_GATEWAY);
  assert.equal(salida.pagosContext.schemaVersion, PAGOS_CONTEXT_VERSION);
  assert.deepEqual(salida.pagosContext.sesion, { rfc: RFC, nombre: "Cobranza enero" });
  assert.equal(salida.pagosContext.documentos.length, 2);
  assert.equal(salida.pagosContext.documentos[0].folio, "1002");
  assert.equal(salida.pagosContext.documentos[0].insoluto, 400);
  const texto = JSON.stringify(salida.pagosContext);
  for (const prohibido of ["ctaOrdenante", "ctaBeneficiario", "secreto", "rfcEmisor"]) {
    assert.ok(!texto.includes(prohibido), `el servidor no debe dejar pasar ${prohibido}`);
  }
  // N1 — `archivo` es ahora un campo saneado del contexto (el
  // fragmento del archivo adjunto a Nora: `tipo` + `resumen`), pero
  // el nombre del archivo nunca pasa, aunque el cliente lo envíe.
  const conArchivo = validateTutorInput(cuerpoValido({
    ...entrada,
    archivo: {
      tipo: "zip",
      resumen: "ZIP cargado: 15 complementos, 11 operaciones, 10 documentos (16 archivos leídos, 1 con error).",
      nombre: "pagos-demo.zip",
    },
  }), ENV_GATEWAY);
  assert.deepEqual(conArchivo.pagosContext.archivo, {
    tipo: "zip",
    resumen: "ZIP cargado: 15 complementos, 11 operaciones, 10 documentos (16 archivos leídos, 1 con error).",
  });
  assert.ok(!JSON.stringify(conArchivo.pagosContext).includes("pagos-demo.zip"), "el servidor no debe dejar pasar el nombre del archivo");
});

test("el servidor conserva los null (sin valor) en vez de convertirlos en 0", () => {
  const entrada = {
    ...contextoA(),
    resumen: { ...contextoA().resumen, totalPagado: null },
    documentos: [{ ...contextoA().documentos[0], insoluto: null }],
  };
  const salida = validateTutorInput(cuerpoValido(entrada), ENV_GATEWAY);
  assert.equal(salida.pagosContext.resumen.totalPagado, null);
  assert.equal(salida.pagosContext.documentos[0].insoluto, null);
});

test("el servidor acepta el contexto vacío y rechaza el contexto fuera del Asistente o mal formado", () => {
  const vacio = validateTutorInput(cuerpoValido(contextoPagosVacio({ rfc: RFC, sesion: "" })), ENV_GATEWAY);
  assert.equal(vacio.pagosContext.resumen, null);
  assert.deepEqual(vacio.pagosContext.documentos, []);
  assert.throws(
    () => validateTutorInput(cuerpoValido(contextoA(), "study"), ENV_GATEWAY),
    /Asistente de Nora/,
  );
  assert.throws(
    () => validateTutorInput(cuerpoValido({ ...contextoA(), schemaVersion: "otra-version" }), ENV_GATEWAY),
    /formato admitido/,
  );
  assert.throws(
    () => validateTutorInput(
      cuerpoValido({ ...contextoA(), sesion: { rfc: RFC, nombre: "x".repeat(20000) } }),
      ENV_GATEWAY,
    ),
    /tamaño permitido/,
  );
});

test("requestTutorReply remoto envía el contexto en el cuerpo, como cfdiContext", async () => {
  let cuerpoEnviado = null;
  const fetchImpl = async (url, init) => {
    cuerpoEnviado = JSON.parse(init.body);
    return {
      ok: true,
      headers: { get: () => "application/json" },
      json: async () => ({ reply: "respuesta remota" }),
    };
  };
  const texto = await requestTutorReply({
    message: "¿qué saldo tiene la factura A-1002?",
    context: { section: "advisor" },
    pagosContext: contextoA(),
    provider: "gateway",
    fetchImpl,
  });
  assert.equal(texto, "respuesta remota");
  assert.equal(cuerpoEnviado.pagosContext.schemaVersion, PAGOS_CONTEXT_VERSION);
  assert.equal(cuerpoEnviado.pagosContext.documentos.length, 2);
});
