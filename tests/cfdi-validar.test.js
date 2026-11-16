// Bloque 47: validación de CFDI ante el SAT.
//
// El servicio real del SAT NUNCA se llama aquí: todas las respuestas del
// SAT llegan por `fetchImpl` mockeado. El llamado real solo se verifica
// en vivo desde producción (ver BLOCK47.md).
import test from "node:test";
import assert from "node:assert/strict";
import { handleCfdiValidar } from "../src/cfdi/server.js";
import {
  SAT_CONSULTA_SOAP_ACTION,
  SAT_CONSULTA_URL,
  buildConsultaSoapEnvelope,
  buildExpresionImpresa,
  clearSatValidations,
  loadSatValidations,
  parseConsultaResponse,
  renderSatValidationCell,
  saveSatValidations,
  validateSatInput,
} from "../src/cfdi/sat-validation.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

class ResponseMock {
  constructor() { this.headers = {}; this.statusCode = 0; this.body = ""; }
  setHeader(name, value) { this.headers[name] = value; }
  writeHead(status, headers = {}) { this.statusCode = status; Object.assign(this.headers, headers); }
  end(body = "") { this.body = body; }
}

const SELLO = "aB3dEfGhIjKlMnOpQrStUvWxYz0123456789+/==";
const VALID_BODY = {
  uuid: "11111111-2222-4333-8444-555555555555",
  rfcEmisor: "AAA010101AAA",
  rfcReceptor: "BBB010101BBB",
  total: 1160,
  sello: SELLO,
};

let ipCounter = 0;
const req = (body, ip = `127.0.0.${++ipCounter}`) => ({
  method: "POST",
  headers: { host: "localhost:3000" },
  socket: { remoteAddress: ip },
  body,
});

const soapResponse = ({ codigoEstatus = "S - Comprobante obtenido satisfactoriamente.", estado = "Vigente", esCancelable = "Cancelable sin aceptación", estatusCancelacion = "Cancelable sin aceptación", validacionEfos = "200" } = {}) => `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ConsultaResponse xmlns="http://tempuri.org/"><ConsultaResult><CodigoEstatus>${codigoEstatus}</CodigoEstatus><Estado>${estado}</Estado><EsCancelable>${esCancelable}</EsCancelable><EstatusCancelacion>${estatusCancelacion}</EstatusCancelacion><ValidacionEFOS>${validacionEfos}</ValidacionEFOS></ConsultaResult></ConsultaResponse></soap:Body></soap:Envelope>`;

const mockFetch = (xmlText, { ok = true, status = 200 } = {}) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok, status, text: async () => xmlText };
  };
  return { fetchImpl, calls };
};

async function postValidar(body, fetchImpl) {
  const response = new ResponseMock();
  await handleCfdiValidar(req(body), response, { env: {}, fetchImpl });
  return { response, payload: response.body ? JSON.parse(response.body) : {} };
}

test("la expresión impresa usa total con 6 decimales y los últimos 8 del sello", () => {
  const input = validateSatInput(VALID_BODY);
  assert.equal(input.selloFin, SELLO.slice(-8));
  assert.equal(
    buildExpresionImpresa(input),
    "?id=11111111-2222-4333-8444-555555555555&re=AAA010101AAA&rr=BBB010101BBB&tt=1160.000000&fe=" + encodeURIComponent(SELLO.slice(-8)),
  );
  const envelope = buildConsultaSoapEnvelope(buildExpresionImpresa(input));
  assert.match(envelope, /<tem:expresionImpresa>\?id=/);
  assert.equal(envelope.includes(SELLO), false, "el sello completo nunca viaja en el sobre SOAP");
});

test("validateSatInput rechaza UUID, RFC y total inválidos, y acepta selloFin", () => {
  assert.throws(() => validateSatInput({ ...VALID_BODY, uuid: "11111111222243338444555555555555" }), /UUID/);
  assert.throws(() => validateSatInput({ ...VALID_BODY, rfcEmisor: "AA1" }), /RFC del emisor/);
  assert.throws(() => validateSatInput({ ...VALID_BODY, rfcReceptor: "BBB010101BBB1" }), /RFC del receptor/);
  assert.throws(() => validateSatInput({ ...VALID_BODY, total: 0 }), /total/);
  assert.throws(() => validateSatInput({ ...VALID_BODY, total: "mil" }), /total/);
  assert.throws(() => validateSatInput({ ...VALID_BODY, sello: undefined }), /sello/);
  const byFin = validateSatInput({ uuid: VALID_BODY.uuid, rfcEmisor: VALID_BODY.rfcEmisor, rfcReceptor: VALID_BODY.rfcReceptor, total: 1160, selloFin: SELLO.slice(-8) });
  assert.equal(byFin.selloFin, SELLO.slice(-8));
});

test("parseConsultaResponse interpreta Vigente, Cancelado y No encontrado, y rechaza fallas SOAP", () => {
  assert.equal(parseConsultaResponse(soapResponse({ estado: "Vigente" })).estado, "Vigente");
  assert.equal(parseConsultaResponse(soapResponse({ estado: "Cancelado" })).estado, "Cancelado");
  assert.equal(parseConsultaResponse(soapResponse({ estado: "No Encontrado" })).estado, "No encontrado");
  assert.equal(parseConsultaResponse(soapResponse({ estado: "Vigente" })).esCancelable, "Cancelable sin aceptación");
  assert.equal(parseConsultaResponse(soapResponse({ estado: "Vigente" })).validacionEfos, "200");
  assert.equal(parseConsultaResponse("<soap:Envelope><soap:Body><soap:Fault><faultstring>Error</faultstring></soap:Fault></soap:Body></soap:Envelope>"), null);
  assert.equal(parseConsultaResponse("<soap:Envelope><soap:Body></soap:Body></soap:Envelope>"), null);
  assert.equal(parseConsultaResponse(""), null);
});

test("el endpoint devuelve Vigente con los campos del SAT y consultadoEn", async () => {
  const { fetchImpl, calls } = mockFetch(soapResponse({ estado: "Vigente" }));
  const { response, payload } = await postValidar(VALID_BODY, fetchImpl);
  assert.equal(response.statusCode, 200);
  assert.equal(payload.estado, "Vigente");
  assert.equal(payload.codigoEstatus, "S - Comprobante obtenido satisfactoriamente.");
  assert.equal(payload.esCancelable, "Cancelable sin aceptación");
  assert.equal(payload.estatusCancelacion, "Cancelable sin aceptación");
  assert.equal(payload.validacionEfos, "200");
  assert.match(payload.consultadoEn, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, SAT_CONSULTA_URL);
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers["Content-Type"], "text/xml; charset=utf-8");
  assert.equal(calls[0].options.headers.SOAPAction, SAT_CONSULTA_SOAP_ACTION);
  assert.match(calls[0].options.body, /tt=1160\.000000/);
});

test("el endpoint devuelve Cancelado y No encontrado según el SAT", async () => {
  const cancelado = await postValidar(VALID_BODY, mockFetch(soapResponse({ estado: "Cancelado", codigoEstatus: "S - Comprobante obtenido satisfactoriamente." })).fetchImpl);
  assert.equal(cancelado.response.statusCode, 200);
  assert.equal(cancelado.payload.estado, "Cancelado");

  const noEncontrado = await postValidar(VALID_BODY, mockFetch(soapResponse({ estado: "No Encontrado", codigoEstatus: "N - 602: Comprobante no encontrado.", esCancelable: "No cancelable", estatusCancelacion: "No cancelable", validacionEfos: "200" })).fetchImpl);
  assert.equal(noEncontrado.response.statusCode, 200);
  assert.equal(noEncontrado.payload.estado, "No encontrado");
});

test("timeout o error del SAT responde 502 con sat_sin_respuesta, sin colgar", async () => {
  const timeoutFetch = async () => { throw new Error("The operation timed out"); };
  const { response, payload } = await postValidar(VALID_BODY, timeoutFetch);
  assert.equal(response.statusCode, 502);
  assert.equal(payload.error, "sat_sin_respuesta");

  const httpError = await postValidar(VALID_BODY, mockFetch("Internal Server Error", { ok: false, status: 500 }).fetchImpl);
  assert.equal(httpError.response.statusCode, 502);
  assert.equal(httpError.payload.error, "sat_sin_respuesta");

  const fault = await postValidar(VALID_BODY, mockFetch("<soap:Envelope><soap:Body><soap:Fault><faultstring>Error</faultstring></soap:Fault></soap:Body></soap:Envelope>").fetchImpl);
  assert.equal(fault.response.statusCode, 502);
  assert.equal(fault.payload.error, "sat_sin_respuesta");
});

test("UUID, RFC o total inválidos responden 400 y no llaman al SAT", async () => {
  const { fetchImpl, calls } = mockFetch(soapResponse());
  for (const body of [
    { ...VALID_BODY, uuid: "no-es-un-uuid" },
    { ...VALID_BODY, rfcEmisor: "CORTO" },
    { ...VALID_BODY, rfcReceptor: "BBB010101BBB1" },
    { ...VALID_BODY, total: -5 },
    { ...VALID_BODY, sello: undefined },
  ]) {
    const { response, payload } = await postValidar(body, fetchImpl);
    assert.equal(response.statusCode, 400);
    assert.equal(typeof payload.error, "string");
  }
  assert.equal(calls.length, 0);
});

test("el límite es 30 validaciones cada 10 minutos por IP", async () => {
  resetSharedRateLimiters();
  const { fetchImpl } = mockFetch(soapResponse());
  const ip = "127.0.0.99";
  let lastStatus = 0;
  let lastPayload = {};
  for (let i = 0; i < 31; i++) {
    const response = new ResponseMock();
    await handleCfdiValidar(req(VALID_BODY, ip), response, { env: {}, fetchImpl });
    lastStatus = response.statusCode;
    lastPayload = response.body ? JSON.parse(response.body) : {};
    if (i < 30) assert.equal(lastStatus, 200, `la petición ${i + 1} debe pasar`);
  }
  assert.equal(lastStatus, 429);
  assert.match(lastPayload.error, /Demasiadas validaciones/);
  resetSharedRateLimiters();
});

test("el caché de sesión solo guarda resultados reales y se borra al cerrar sesión", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
  const key = VALID_BODY.uuid.toLowerCase();
  const saved = saveSatValidations(storage, {
    scope: "user-1",
    validations: {
      [key]: { uuid: key, estado: "Vigente", codigoEstatus: "S", esCancelable: "", estatusCancelacion: "", validacionEfos: "", consultadoEn: "2026-11-12T00:00:00.000Z" },
      "otro-uuid": { uuid: "otro-uuid", estado: "sin_respuesta", codigoEstatus: "", esCancelable: "", estatusCancelacion: "", validacionEfos: "", consultadoEn: "" },
    },
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.count, 1, "sin_respuesta no se cachea");
  assert.deepEqual(loadSatValidations(storage, "user-1")[key].estado, "Vigente");
  assert.deepEqual(loadSatValidations(storage, "user-2"), {}, "otro usuario no ve el caché");
  clearSatValidations(storage);
  assert.deepEqual(loadSatValidations(storage, "user-1"), {});
});

test("la celda de validación muestra botón, estado o Reintentar según el caso", () => {
  const invoice = { uuid: VALID_BODY.uuid, rfcEmisor: VALID_BODY.rfcEmisor, rfcReceptor: VALID_BODY.rfcReceptor, total: 1160, sello: SELLO };
  const pending = renderSatValidationCell({ invoice, validation: null });
  assert.match(pending, /Validar ante el SAT/);
  assert.match(pending, /Solo se consulta el estado del folio/);
  assert.equal(renderSatValidationCell({ invoice: { ...invoice, sello: "" }, validation: null }).includes("Sin sello"), true);
  const vigente = renderSatValidationCell({ invoice, validation: { estado: "Vigente", consultadoEn: "2026-11-12T18:00:00.000Z" } });
  assert.match(vigente, /Vigente ante el SAT/);
  assert.match(vigente, /Reintentar/);
  const noEncontrado = renderSatValidationCell({ invoice, validation: { estado: "No encontrado", consultadoEn: "2026-11-12T18:00:00.000Z" } });
  assert.match(noEncontrado, /No encontrado en el SAT/);
  assert.match(noEncontrado, /puede tardar en aparecer en el SAT/);
  const sinRespuesta = renderSatValidationCell({ invoice, validation: { estado: "sin_respuesta" } });
  assert.match(sinRespuesta, /El SAT no respondió/);
  assert.match(sinRespuesta, /Reintentar/);
});
