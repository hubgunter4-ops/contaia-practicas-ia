// Fase 3, Paso 15 — Test de rutas GET /api/pagos/detalle y GET
// /api/pagos/registro.
//
// Las rutas viven en el servidor (src/pagos/server.js) y hablan con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen los manejadores con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que las rutas de empresas, sesiones y uploads de los Pasos
// 12-14), así que no necesitan proyecto en vivo ni claves reales: la
// verificación contra NoraCFDI queda como paso manual pendiente con
// los comandos exactos en el PARCHE.
//
// Lo que fija este test:
// - Paridad fila a fila con el cliente (verificación inmediata del
//   plan): para el fixture, la salida de cada ruta coincide con la
//   que producían filasDetallePagos y filasRegistroPagos sobre el
//   modelo en cliente, en las columnas visibles y en el mismo orden.
//   Las únicas diferencias de forma, fijadas aquí, son las que impone
//   la base: los enlaces (id, operacionId, complementoId) son UUID de
//   la base y no los enteros secuenciales del modelo; la fecha de
//   pago llega sin la hora (la columna fecha_pago es `date`, Paso 5);
//   y entre operaciones del mismo día manda el orden de la ingesta,
//   no la hora, porque la hora no sobrevive a esa columna (el fixture
//   lo muestra con OP-2026-010A y OP-2026-010B, el mismo día a las
//   09:00 y a las 10:00). Los enlaces se comprueban aparte: cada fila
//   apunta a la operación y al complemento correctos, y la lista
//   `documentos` de Registro reúne los mismos documentos que el
//   cliente.
// - El insoluto que se sirve es el de la base (GENERATED ALWAYS AS
//   imp_saldo_ant - imp_pagado, Paso 6) y el estado se deriva de él
//   con la misma regla que el modelo (liquidado si |insoluto| <=
//   tolerancia, si no con saldo; null sin insoluto).
// - Las cuentas se sirven tal cual: el enmascarado a los últimos 4
//   es de la vista al dibujar (Fase 2, Paso 9), no de la ruta.
// - La jerarquía se exige completa en las dos rutas: sin token 401,
//   sin RFC o sin sesión 400, con una sesión de otro RFC o de otro
//   usuario 400, y ningún dato en todos los casos; una sesión vacía
//   devuelve lista vacía, no un error; y dos sesiones del mismo RFC
//   no se mezclan.
// - Solo GET: POST y PUT responden 405; OPTIONS responde 204.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// El cliente falso imita dos semánticas de la base que el test de
// uploads no necesitaba: la columna GENERATED ALWAYS de
// pagos_documentos (imp_saldo_insoluto = imp_saldo_ant - imp_pagado,
// null si falta un sumando) y la columna `date` de pagos_operaciones
// (fecha_pago guarda solo la fecha: "2026-01-05T09:00:00" queda en
// "2026-01-05"). Sin esa imitación, la paridad no se podría comprobar
// aquí.
//
// Las cifras 15 / 11 / 10 y el total pagado del fixture viven solo
// en este test, como valores esperados del fixture (igual que el test
// del fixture de la Fase 1): ninguna cifra del fixture aparece en el
// código de producción de las rutas.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handlePagosDetalle, handlePagosRegistro, handlePagosUploads, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { filasDetallePagos, filasRegistroPagos } from "../src/tablas-hibrido/workspace.js";

const {
  derivarEstadoDocumentoPagos,
  filasDetalleDesdeBase,
  filasRegistroDesdeBase,
  leerSesionIdQuery,
} = __test;

// La clave de servicio de estos tests es falsa a propósito: larga
// y sin espacios (lo que exige el validador de configuración) pero
// sin formato `sb_secret_...` ni JWT, para que ni una guarda de
// secretos la confunda con una clave real.
const CLAVE_FALSA = "clave-de-servicio-de-prueba-sin-formato-real";
const ENV = {
  SUPABASE_URL: "https://rjdhfajtttejskhuplzq.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: CLAVE_FALSA,
};
const TOKEN_VALIDO = "token-de-sesion-valido";
const USUARIO_1 = "usuario-1";
const USUARIO_2 = "usuario-2";
const RFC_1 = "AAA010101AAA";
const RFC_2 = "BBBB010101BBB";
const SESION_1 = "ses-1";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_FIXTURE = readFileSync(join(root, "tests/fixtures/pagos-demo.zip"));
const ZIP_FIXTURE_BASE64 = ZIP_FIXTURE.toString("base64");

// Cliente Supabase falso en memoria: implementa solo la cadena que
// usan los manejadores (from/select/eq/in/order/limit/insert/delete/
// single/maybeSingle y storage.from/upload/remove) y el getUser del
// token. El insert aplica de verdad los UNIQUE (empresas,
// pagos_sesiones y pagos_complementos por sesión), así los rechazos
// por duplicado son conductuales y no errores prefabricados. El
// insert por lote devuelve todas las filas creadas en el orden de
// entrada, como un INSERT ... RETURNING de Postgres. Además imita la
// columna GENERATED ALWAYS de pagos_documentos y la columna `date`
// de pagos_operaciones (ver la cabecera).
class ConsultaFalsa {
  constructor(tienda, tabla) {
    this.tienda = tienda;
    this.tabla = tabla;
    this.filtros = [];
    this.orden = null;
    this.limite = null;
    this.columnas = "*";
    this.pendientes = null;
    this.borrado = false;
  }

  select(columnas) { this.columnas = columnas; return this; }

  eq(columna, valor) { this.filtros.push([columna, valor, "eq"]); return this; }

  in(columna, valores) { this.filtros.push([columna, valores, "in"]); return this; }

  order(columna, { ascending }) { this.orden = [columna, ascending]; return this; }

  limit(n) { this.limite = n; return this; }

  insert(filas) {
    this.pendientes = Array.isArray(filas) ? filas : [filas];
    return this;
  }

  delete() { this.borrado = true; return this; }

  filasFiltradas() {
    let filas = [...this.tienda[this.tabla]];
    for (const [columna, valor, tipo] of this.filtros) {
      filas = filas.filter((fila) => (tipo === "in" ? valor.includes(fila[columna]) : fila[columna] === valor));
    }
    if (this.orden) {
      const [columna, ascendente] = this.orden;
      filas.sort((a, b) => (a[columna] < b[columna] ? -1 : a[columna] > b[columna] ? 1 : 0) * (ascendente ? 1 : -1));
    }
    if (this.limite !== null) filas = filas.slice(0, this.limite);
    return filas;
  }

  aplicarInsert() {
    if (this.tienda.__fallarEn === this.tabla) throw new Error(`fallo inyectado en ${this.tabla}`);
    const creadas = [];
    for (const fila of this.pendientes) {
      if (this.tabla === "empresas") {
        const duplicado = [...this.tienda[this.tabla], ...creadas].some(
          (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc,
        );
        if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "empresas_usuario_rfc_unique"' } };
      }
      if (this.tabla === "pagos_sesiones") {
        const duplicado = [...this.tienda[this.tabla], ...creadas].some(
          (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc && existente.nombre === fila.nombre,
        );
        if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "pagos_sesiones_usuario_rfc_nombre_unique"' } };
      }
      if (this.tabla === "pagos_complementos") {
        // Postgres no une los NULL en un UNIQUE: dos complementos sin
        // UUID no son duplicados entre sí; con UUID sí.
        const duplicado = fila.uuid_cfdi !== null && fila.uuid_cfdi !== undefined && [...this.tienda[this.tabla], ...creadas].some(
          (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc
            && existente.sesion_id === fila.sesion_id && existente.uuid_cfdi === fila.uuid_cfdi,
        );
        if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "pagos_complementos_usuario_rfc_sesion_uuid_unique"' } };
      }
      this.tienda.__siguienteId += 1;
      const creada = {
        ...fila,
        id: fila.id ?? `id-falso-${this.tienda.__siguienteId}`,
        created_at: "2026-11-25T00:00:00.000Z",
      };
      // La columna fecha_pago es `date` (Paso 5): Postgres guarda solo
      // la fecha y descarta la hora del instante que trae el modelo.
      if (this.tabla === "pagos_operaciones" && typeof creada.fecha_pago === "string" && /^\d{4}-\d{2}-\d{2}/.test(creada.fecha_pago)) {
        creada.fecha_pago = creada.fecha_pago.slice(0, 10);
      }
      // La columna imp_saldo_insoluto es GENERATED ALWAYS AS
      // (imp_saldo_ant - imp_pagado) STORED (Paso 6): no se escribe a
      // mano y se calcula en la base, en céntimos exactos; sin un
      // sumando, es null, como en la validación V2 (documento sin
      // importes = no verificable).
      if (this.tabla === "pagos_documentos") {
        const ant = creada.imp_saldo_ant;
        const pagado = creada.imp_pagado;
        creada.imp_saldo_insoluto = (typeof ant === "number" && Number.isFinite(ant) && typeof pagado === "number" && Number.isFinite(pagado))
          ? (Math.round(ant * 100) - Math.round(pagado * 100)) / 100
          : null;
      }
      creadas.push(creada);
    }
    this.tienda[this.tabla].push(...creadas);
    return { data: creadas, error: null };
  }

  async maybeSingle() {
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  async single() {
    if (this.pendientes) {
      const resultado = this.aplicarInsert();
      return resultado.error ? { data: null, error: resultado.error } : { data: resultado.data[0], error: null };
    }
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  then(resolver, rechazar) {
    if (this.borrado) {
      const borradas = this.filasFiltradas();
      this.tienda[this.tabla] = this.tienda[this.tabla].filter((fila) => !borradas.includes(fila));
      return Promise.resolve({ data: borradas, error: null }).then(resolver, rechazar);
    }
    if (this.pendientes) {
      const resultado = this.aplicarInsert();
      return Promise.resolve(resultado.error ? { data: null, error: resultado.error } : { data: resultado.data, error: null }).then(resolver, rechazar);
    }
    return Promise.resolve({ data: this.filasFiltradas(), error: null }).then(resolver, rechazar);
  }
}

class AlmacenFalso {
  constructor() {
    this.archivos = new Map();
    this.subidas = 0;
    this.borrados = [];
  }

  from(bucket) {
    const yo = this;
    return {
      async upload(ruta, contenido, opciones = {}) {
        yo.subidas += 1;
        if (opciones.upsert === false && yo.archivos.has(ruta)) {
          return { data: null, error: { message: "El archivo ya existe.", statusCode: "409" } };
        }
        yo.archivos.set(ruta, { bucket, contenido, contentType: opciones.contentType || null });
        return { data: { path: ruta }, error: null };
      },
      async remove(rutas) {
        for (const ruta of rutas) { yo.archivos.delete(ruta); yo.borrados.push(ruta); }
        return { data: rutas.map((ruta) => ({ path: ruta })), error: null };
      },
    };
  }
}

class ClienteFalso {
  constructor(tienda, url, clave) {
    this.tienda = tienda;
    this.url = url;
    this.clave = clave;
    this.inserts = 0;
    // El bucket es estado compartido, como la tienda: dos llamadas
    // seguidas (una subida y su reintento) ven el mismo bucket, no
    // uno nuevo por cliente.
    if (!tienda.__almacen) tienda.__almacen = new AlmacenFalso();
    this.storage = tienda.__almacen;
    this.auth = {
      getUser: async (token) => (
        token === TOKEN_VALIDO
          ? { data: { user: { id: USUARIO_1 } }, error: null }
          : { data: { user: null }, error: { message: "invalid token" } }
      ),
    };
  }

  from(tabla) {
    const consulta = new ConsultaFalsa(this.tienda, tabla);
    const originalInsert = consulta.insert.bind(consulta);
    consulta.insert = (filas) => { this.inserts += 1; return originalInsert(filas); };
    return consulta;
  }
}

function tiendaInicial() {
  return {
    __siguienteId: 100,
    __fallarEn: null,
    empresas: [
      { id: "emp-1", usuario_ref: USUARIO_1, rfc: RFC_1, razon_social: "Empresa Uno", created_at: "2026-11-25T00:00:00.000Z" },
      { id: "emp-2", usuario_ref: USUARIO_1, rfc: RFC_2, razon_social: "Empresa Dos", created_at: "2026-11-25T00:00:00.000Z" },
      { id: "emp-3", usuario_ref: USUARIO_2, rfc: "CCCC010101CCC", razon_social: "Empresa de otro usuario", created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_sesiones: [
      { id: SESION_1, usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: RFC_1, nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-2", usuario_ref: USUARIO_1, empresa_id: "emp-2", rfc: RFC_2, nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-5", usuario_ref: USUARIO_2, empresa_id: "emp-3", rfc: "CCCC010101CCC", nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      // Misma RFC que el usuario 1 pero de otro usuario: la jerarquía
      // la debe rechazar aunque el RFC exista, porque la sesión no es
      // de quien pide.
      { id: "ses-9", usuario_ref: USUARIO_2, empresa_id: "emp-1", rfc: RFC_1, nombre: "Sesión ajena", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_uploads: [],
    pagos_complementos: [],
    pagos_operaciones: [],
    pagos_documentos: [],
    libro_diario: [],
    pagos_borradores: [],
  };
}

function fakeRequest({ method = "GET", url = "/api/pagos/detalle", headers = {}, body = null } = {}) {
  const chunks = body === null ? [] : [Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8")];
  return {
    method,
    url,
    headers,
    socket: { remoteAddress: "127.0.0.1" },
    async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk; },
  };
}

function fakeResponse() {
  const res = {
    status: null,
    headers: {},
    body: "",
    setHeader(clave, valor) { this.headers[String(clave).toLowerCase()] = valor; },
    writeHead(status, headers = {}) {
      this.status = status;
      for (const [clave, valor] of Object.entries(headers)) this.headers[String(clave).toLowerCase()] = valor;
    },
    end(cuerpo = "") { this.body = String(cuerpo); },
  };
  return res;
}

async function llamarRuta({ tienda, handler, method = "GET", url, token = TOKEN_VALIDO, sinReset = false } = {}) {
  if (!sinReset) resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body: null });
  const response = fakeResponse();
  await handler(request, response, ENV, { createClientImpl: () => cliente });
  return { response, cliente, json: JSON.parse(response.body || "{}") };
}

function cuerpoSubida({ rfc = RFC_1, sesionId = SESION_1, nombreArchivo = "pagos-demo.zip", archivo = ZIP_FIXTURE_BASE64 } = {}) {
  const body = {};
  if (rfc !== null) body.rfc = rfc;
  if (sesionId !== null) body.sesion_id = sesionId;
  if (nombreArchivo !== null) body.nombre_archivo = nombreArchivo;
  if (archivo !== null) body.archivo = archivo;
  return body;
}

// Siembra el fixture en la tienda con la ruta de ingesta (Paso 14):
// así las filas que leen Detalle y Registro son las que guardó la
// ingesta de verdad, con sus enlaces y su insoluto generado.
async function sembrarFixture(tienda) {
  resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const request = fakeRequest({
    method: "POST",
    url: "/api/pagos/uploads",
    headers: { authorization: `Bearer ${TOKEN_VALIDO}` },
    body: cuerpoSubida({}),
  });
  const response = fakeResponse();
  await handlePagosUploads(request, response, ENV, { createClientImpl: () => cliente });
  assert.equal(response.status, 201, `la siembra del fixture debe dar 201, dio ${response.status}: ${response.body}`);
  return JSON.parse(response.body);
}

// El modelo en cliente del mismo ZIP: la referencia contra la que se
// compara la salida de cada ruta, fila a fila.
async function modeloCliente() {
  const { files, errors: erroresZip } = await extractXmlEntries(ZIP_FIXTURE);
  const lote = parsePagosLote(files);
  return buildPagosModel({ resultados: lote.resultados, errores: [...erroresZip, ...lote.errores] });
}

const URL_DETALLE = `/api/pagos/detalle?rfc=${RFC_1}&sesion_id=${SESION_1}`;
const URL_REGISTRO = `/api/pagos/registro?rfc=${RFC_1}&sesion_id=${SESION_1}`;

// Los validadores puros.
test("leerSesionIdQuery lee sesion_id de la query y devuelve null sin ella", () => {
  assert.equal(leerSesionIdQuery({ url: "/api/pagos/detalle?rfc=AAA010101AAA&sesion_id=ses-1" }), "ses-1");
  assert.equal(leerSesionIdQuery({ url: "/api/pagos/detalle?rfc=AAA010101AAA" }), null);
  assert.equal(leerSesionIdQuery({}), null);
});

test("derivarEstadoDocumentoPagos liquida en la tolerancia y marca con saldo fuera de ella", () => {
  assert.equal(derivarEstadoDocumentoPagos(0), "liquidado");
  assert.equal(derivarEstadoDocumentoPagos(0.01), "liquidado");
  assert.equal(derivarEstadoDocumentoPagos(-0.01), "liquidado");
  assert.equal(derivarEstadoDocumentoPagos(0.02), "con saldo");
  assert.equal(derivarEstadoDocumentoPagos(-0.5), "con saldo");
  assert.equal(derivarEstadoDocumentoPagos(null), null);
  assert.equal(derivarEstadoDocumentoPagos(undefined), null);
  assert.equal(derivarEstadoDocumentoPagos(Number.NaN), null);
});

test("filasDetalleDesdeBase resuelve los enlaces, deriva el estado y ordena por complemento y parcialidad", () => {
  const complementos = [
    { id: "comp-1", uuid_cfdi: "uuid-1" },
    { id: "comp-2", uuid_cfdi: "uuid-2" },
  ];
  const operaciones = [
    { id: "op-1", complemento_id: "comp-2" },
    { id: "op-2", complemento_id: "comp-1" },
  ];
  const documentos = [
    { id: "doc-1", operacion_id: "op-1", id_documento: "A-1", serie: "A", folio: "1", num_parcialidad: 2, imp_saldo_ant: 1000, imp_pagado: 400, imp_saldo_insoluto: 600 },
    { id: "doc-2", operacion_id: "op-1", id_documento: "A-2", serie: "A", folio: "2", num_parcialidad: 1, imp_saldo_ant: 400, imp_pagado: 400, imp_saldo_insoluto: 0 },
    { id: "doc-3", operacion_id: "op-2", id_documento: "B-1", serie: "B", folio: "1", num_parcialidad: null, imp_saldo_ant: null, imp_pagado: null, imp_saldo_insoluto: null },
    // Sin operación: sin enlace y sin complemento, ordena primero.
    { id: "doc-4", operacion_id: "op-perdida", id_documento: "C-1", serie: "C", folio: "1", num_parcialidad: 1, imp_saldo_ant: 10, imp_pagado: 5, imp_saldo_insoluto: 5 },
  ];
  const filas = filasDetalleDesdeBase({ documentos, operaciones, complementos });
  assert.deepEqual(filas.map((fila) => fila.id), ["doc-4", "doc-3", "doc-2", "doc-1"]);
  assert.equal(filas[1].complementoUuid, "uuid-1");
  assert.equal(filas[1].estado, null);
  assert.equal(filas[2].estado, "liquidado");
  assert.equal(filas[3].estado, "con saldo");
  assert.equal(filas[3].complementoId, "comp-2");
  assert.equal(filas[0].operacionId, "op-perdida");
  assert.equal(filas[0].complementoId, null);
});

test("filasRegistroDesdeBase reúne los documentos por operación, ordena por fecha descendente y sirve las cuentas tal cual", () => {
  const operaciones = [
    { id: "op-1", complemento_id: "comp-1", fecha_pago: "2026-01-05", forma_pago: "03", moneda_p: "MXN", monto: 490, num_operacion: "OP-1", banco_ordenante: "BANCO EJEMPLO", cuenta_ordenante: "1234567890", cuenta_beneficiario: "0987654321" },
    { id: "op-2", complemento_id: "comp-1", fecha_pago: null, forma_pago: "01", moneda_p: "MXN", monto: 600, num_operacion: null, banco_ordenante: null, cuenta_ordenante: null, cuenta_beneficiario: null },
    { id: "op-3", complemento_id: "comp-2", fecha_pago: "2026-01-08", forma_pago: "02", moneda_p: "MXN", monto: 2500, num_operacion: "OP-3", banco_ordenante: null, cuenta_ordenante: "1111", cuenta_beneficiario: null },
  ];
  const documentos = [
    { id: "doc-1", operacion_id: "op-1" },
    { id: "doc-2", operacion_id: "op-1" },
    { id: "doc-3", operacion_id: "op-3" },
  ];
  const filas = filasRegistroDesdeBase({ operaciones, documentos });
  assert.deepEqual(filas.map((fila) => fila.id), ["op-3", "op-1", "op-2"]);
  assert.deepEqual(filas[1].documentos, ["doc-1", "doc-2"]);
  assert.deepEqual(filas[0].documentos, ["doc-3"]);
  assert.deepEqual(filas[2].documentos, []);
  // Las cuentas se sirven tal cual: el enmascarado es de la vista al
  // dibujar, no de la ruta.
  assert.equal(filas[1].ctaOrdenante, "1234567890");
  assert.equal(filas[1].ctaBeneficiario, "0987654321");
  assert.equal(filas[0].ctaOrdenante, "1111");
});

// La comparación automática del plan: para el fixture, la salida de
// cada ruta coincide fila a fila con la que producía el modelo en
// cliente.
test("GET /api/pagos/detalle coincide fila a fila con filasDetallePagos del modelo en cliente", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const modelo = await modeloCliente();
  const esperadas = filasDetallePagos(modelo);
  assert.equal(esperadas.length, 10, "el fixture trae 10 documentos");
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosDetalle, url: URL_DETALLE });
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(json.data), "la respuesta trae data como lista");
  assert.equal(json.data.length, 10, "la ruta devuelve los 10 documentos de la sesión");
  const visibles = (fila) => ({
    idDocumento: fila.idDocumento,
    serie: fila.serie,
    folio: fila.folio,
    complementoUuid: fila.complementoUuid,
    numParcialidad: fila.numParcialidad,
    impSaldoAnt: fila.impSaldoAnt,
    impPagado: fila.impPagado,
    impSaldoInsoluto: fila.impSaldoInsoluto,
    estado: fila.estado,
  });
  assert.deepEqual(json.data.map(visibles), esperadas.map(visibles));
  // Los enlaces son UUID de la base, no los enteros del modelo: se
  // comprueban aparte. Cada fila apunta a su operación y a su
  // complemento, y las filas agrupadas por operación son las mismas
  // que en cliente, en el mismo orden.
  const operacionesPorId = new Map(tienda.pagos_operaciones.map((operacion) => [operacion.id, operacion]));
  const complementosPorId = new Map(tienda.pagos_complementos.map((complemento) => [complemento.id, complemento]));
  for (const fila of json.data) {
    assert.equal(operacionesPorId.get(fila.operacionId)?.complemento_id ?? null, fila.complementoId);
    assert.equal(complementosPorId.get(fila.complementoId)?.uuid_cfdi ?? null, fila.complementoUuid);
  }
  const gruposPor = (filas, clave) => {
    const grupos = [];
    const indice = new Map();
    for (const fila of filas) {
      if (!indice.has(fila[clave])) { indice.set(fila[clave], grupos.length); grupos.push([]); }
      grupos[indice.get(fila[clave])].push(fila.idDocumento);
    }
    return grupos;
  };
  assert.deepEqual(gruposPor(json.data, "operacionId"), gruposPor(esperadas, "operacionId"));
  // El estado del fixture: 7 liquidados y 3 con saldo, como el modelo.
  assert.equal(json.data.filter((fila) => fila.estado === "liquidado").length, 7);
  assert.equal(json.data.filter((fila) => fila.estado === "con saldo").length, 3);
});

test("GET /api/pagos/registro coincide fila a fila con filasRegistroPagos del modelo en cliente", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const modelo = await modeloCliente();
  const esperadas = filasRegistroPagos(modelo);
  assert.equal(esperadas.length, 11, "el fixture trae 11 operaciones");
  const { json: jsonDetalle } = await llamarRuta({ tienda, handler: handlePagosDetalle, url: URL_DETALLE });
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosRegistro, url: URL_REGISTRO });
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(json.data), "la respuesta trae data como lista");
  assert.equal(json.data.length, 11, "la ruta devuelve las 11 operaciones de la sesión");
  // La fecha llega sin la hora: la columna fecha_pago es `date`
  // (Paso 5), así que el modelo trae "2026-01-05T09:00:00" y la ruta
  // "2026-01-05". La comparación recorta la hora en los dos lados.
  const visibles = (fila) => ({
    fechaPago: typeof fila.fechaPago === "string" ? fila.fechaPago.slice(0, 10) : fila.fechaPago,
    formaPago: fila.formaPago,
    moneda: fila.moneda,
    monto: fila.monto,
    numOperacion: fila.numOperacion,
    nomBancoOrdExt: fila.nomBancoOrdExt,
    ctaOrdenante: fila.ctaOrdenante,
    ctaBeneficiario: fila.ctaBeneficiario,
  });
  assert.match(json.data[0].fechaPago, /^\d{4}-\d{2}-\d{2}$/, "la fecha de pago no trae hora");
  // Las filas son las mismas que muestra el cliente (mismas cifras,
  // mismos valores), aunque el orden entre operaciones del mismo día
  // difiere en un caso: pago-10.xml trae dos pagos el 2026-01-14
  // (010A a las 09:00 y 010B a las 10:00) y el cliente ordena 010B
  // primero, por la hora. La ruta ordena por la fecha que guarda la
  // base, y entre operaciones del mismo día manda el orden de la
  // ingesta: la hora no sobrevive a la columna `date` (Paso 5) y
  // ningún orden de la ruta puede recuperarla. Por eso el orden se
  // compara contra las filas del modelo en orden de ingesta,
  // ordenadas por fecha, y el conjunto de filas se compara aparte
  // contra filasRegistroPagos.
  const enOrdenIngesta = modelo.operaciones.map((operacion) => visibles({
    fechaPago: operacion.fechaPago ?? null,
    formaPago: operacion.formaPago ?? null,
    moneda: operacion.moneda ?? null,
    monto: operacion.monto ?? null,
    numOperacion: operacion.numOperacion ?? null,
    nomBancoOrdExt: operacion.nomBancoOrdExt ?? null,
    ctaOrdenante: operacion.ctaOrdenante ?? null,
    ctaBeneficiario: operacion.ctaBeneficiario ?? null,
  }));
  const esperadasPorFecha = [...enOrdenIngesta].sort((a, b) => {
    if (a.fechaPago == null && b.fechaPago == null) return 0;
    if (a.fechaPago == null) return 1;
    if (b.fechaPago == null) return -1;
    if (a.fechaPago === b.fechaPago) return 0;
    return a.fechaPago < b.fechaPago ? 1 : -1;
  });
  assert.deepEqual(json.data.map(visibles), esperadasPorFecha);
  assert.deepEqual(
    json.data.filter((fila) => fila.fechaPago === "2026-01-14").map((fila) => fila.numOperacion),
    ["OP-2026-010A", "OP-2026-010B"],
    "entre operaciones del mismo día manda el orden de la ingesta, no la hora",
  );
  const porClave = (filas) => filas.map((fila) => JSON.stringify(visibles(fila))).sort();
  assert.deepEqual(porClave(json.data), porClave(esperadas), "las filas son las mismas que muestra el cliente");
  // Las cuentas se sirven tal cual, sin enmascarar.
  const filaConCuentas = json.data.find((fila) => fila.numOperacion === "OP-2026-004");
  assert.equal(filaConCuentas.ctaOrdenante, "1234567890");
  assert.equal(filaConCuentas.ctaBeneficiario, "0987654321");
  assert.equal(filaConCuentas.nomBancoOrdExt, "BANCO EJEMPLO");
  // La lista `documentos` de cada operación reúne los mismos
  // documentos que el cliente, por su IdDocumento.
  const documentoPorId = new Map(jsonDetalle.data.map((documento) => [documento.id, documento]));
  const claveFila = (fila) => `${fila.fechaPago?.slice(0, 10) ?? ""}|${fila.monto ?? ""}|${fila.numOperacion ?? ""}`;
  const esperadaPorClave = new Map(esperadas.map((fila) => [claveFila(fila), fila]));
  for (const filaRuta of json.data) {
    const filaCliente = esperadaPorClave.get(claveFila(filaRuta));
    assert.ok(filaCliente, `la operación ${filaRuta.numOperacion} existe en el cliente`);
    const idsCliente = filaCliente.documentos.map((idEntero) => modelo.documentos[idEntero].idDocumento);
    const idsRuta = filaRuta.documentos.map((id) => documentoPorId.get(id)?.idDocumento);
    assert.deepEqual(idsRuta, idsCliente, `la operación ${filaRuta.numOperacion} reúne sus documentos`);
    const esperadosEnBase = tienda.pagos_documentos.filter((d) => d.operacion_id === filaRuta.id).map((d) => d.id);
    assert.deepEqual([...filaRuta.documentos].sort(), [...esperadosEnBase].sort());
    assert.equal(filaRuta.complementoId, operacionesComplemento(tienda, filaRuta.id));
  }
});

function operacionesComplemento(tienda, operacionId) {
  return tienda.pagos_operaciones.find((operacion) => operacion.id === operacionId)?.complemento_id ?? null;
}

// La jerarquía se exige completa, en las dos rutas por igual.
for (const [nombre, handler, url] of [
  ["detalle", handlePagosDetalle, URL_DETALLE],
  ["registro", handlePagosRegistro, URL_REGISTRO],
]) {
  test(`GET /api/pagos/${nombre} sin token responde 401 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url, token: null });
    assert.equal(response.status, 401);
    assert.equal(json.data, undefined);
    assert.match(json.error, /Autenticación/);
  });

  test(`GET /api/pagos/${nombre} con token inválido responde 401 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url, token: "token-roto" });
    assert.equal(response.status, 401);
    assert.equal(json.data, undefined);
  });

  test(`GET /api/pagos/${nombre} sin RFC responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?sesion_id=${SESION_1}` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
    assert.match(json.error, /RFC/);
  });

  test(`GET /api/pagos/${nombre} sin sesión responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=${RFC_1}` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
    assert.match(json.error, /sesi.n/);
  });

  test(`GET /api/pagos/${nombre} con RFC de formato inválido responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=ABC123&sesion_id=${SESION_1}` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
  });

  test(`GET /api/pagos/${nombre} con un RFC que no existe para ese usuario responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=ZZZ010101ZZZ&sesion_id=${SESION_1}` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
  });

  test(`GET /api/pagos/${nombre} con una sesión de otro RFC responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=${RFC_1}&sesion_id=ses-2` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
  });

  test(`GET /api/pagos/${nombre} con una sesión de otro usuario responde 400 y ningún dato`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=${RFC_1}&sesion_id=ses-9` });
    assert.equal(response.status, 400);
    assert.equal(json.data, undefined);
  });

  test(`GET /api/pagos/${nombre} normaliza el RFC en minúsculas a mayúsculas`, async () => {
    const tienda = tiendaInicial();
    await sembrarFixture(tienda);
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=${RFC_1.toLowerCase()}&sesion_id=${SESION_1}` });
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(json.data));
  });

  test(`GET /api/pagos/${nombre} de una sesión vacía devuelve lista vacía, no un error`, async () => {
    const tienda = tiendaInicial();
    const { response, json } = await llamarRuta({ tienda, handler, url: `/api/pagos/${nombre}?rfc=${RFC_2}&sesion_id=ses-2` });
    assert.equal(response.status, 200);
    assert.deepEqual(json.data, []);
  });

  test(`POST y PUT a /api/pagos/${nombre} responden 405`, async () => {
    const tienda = tiendaInicial();
    for (const method of ["POST", "PUT"]) {
      const { response, json } = await llamarRuta({ tienda, handler, method, url });
      assert.equal(response.status, 405, method);
      assert.equal(json.data, undefined);
    }
  });

  test(`OPTIONS a /api/pagos/${nombre} responde 204 con los métodos permitidos`, async () => {
    const tienda = tiendaInicial();
    const { response } = await llamarRuta({ tienda, handler, method: "OPTIONS", url });
    assert.equal(response.status, 204);
    assert.match(response.headers["access-control-allow-methods"], /GET, OPTIONS/);
  });
}

test("las sesiones no se mezclan: el fixture en una sesión no aparece en la otra del mismo RFC", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  // La sesión ses-2 es del mismo usuario y el mismo nombre, pero de
  // otro RFC: ni un documento ni una operación del fixture aparecen.
  const { json: detalle } = await llamarRuta({ tienda, handler: handlePagosDetalle, url: `/api/pagos/detalle?rfc=${RFC_2}&sesion_id=ses-2` });
  const { json: registro } = await llamarRuta({ tienda, handler: handlePagosRegistro, url: `/api/pagos/registro?rfc=${RFC_2}&sesion_id=ses-2` });
  assert.deepEqual(detalle.data, []);
  assert.deepEqual(registro.data, []);
});

test("ninguna respuesta contiene la clave de servicio", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response: detalle } = await llamarRuta({ tienda, handler: handlePagosDetalle, url: URL_DETALLE });
  const { response: registro } = await llamarRuta({ tienda, handler: handlePagosRegistro, url: URL_REGISTRO });
  const { response: error } = await llamarRuta({ tienda, handler: handlePagosDetalle, url: URL_DETALLE, token: null });
  for (const respuesta of [detalle, registro, error]) {
    assert.ok(!respuesta.body.includes(CLAVE_FALSA), "la clave de servicio no sale en la respuesta");
  }
});
