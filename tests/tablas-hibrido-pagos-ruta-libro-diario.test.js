// Fase 3, Paso 16 — Test de ruta GET /api/pagos/libro-diario.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que las rutas de empresas, sesiones, uploads, detalle y
// registro de los Pasos 12-15), así que no necesitan proyecto en vivo
// ni claves reales: la verificación contra NoraCFDI queda como paso
// manual pendiente con los comandos exactos en el PARCHE.
//
// Lo que fija este test:
// - La ruta exige la jerarquía completa: sin token 401, sin RFC o
//   sin sesión 400, con una sesión de otro RFC o de otro usuario 400,
//   y ningún dato en todos los casos; una sesión vacía devuelve lista
//   vacía y totales en cero, no un error; y dos sesiones del mismo RFC
//   no se mezclan.
// - El periodo es un mes ("AAAA-MM") o un ejercicio ("AAAA"): filtra
//   por fecha con el rango [inicio, fin); un formato inválido es 400.
//   Sin periodo se devuelve toda la sesión.
// - Para el fixture, el periodo 2026-01 (y el ejercicio 2026)
//   devuelve 22 asientos con Debe igual a Haber (7703.45), en orden
//   de libro: fecha ascendente, folio ascendente, Debe (Bancos) antes
//   que Haber (Clientes) dentro de cada folio.
// - Los totales se suman en céntimos exactos; si Debe y Haber no
//   cuadran, la ruta lo dice como error de integridad (balanceado:
//   false + diferencia) y devuelve los asientos igualmente, no los
//   maquilla ni fuerza los totales.
// - Solo GET: POST y PUT responden 405; OPTIONS responde 204.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// El cliente falso imita tres semánticas de la base: la columna
// GENERATED ALWAYS de pagos_documentos y la columna `date` de
// pagos_operaciones (como en el test del Paso 15), y la columna
// `date` de libro_diario (fecha guarda solo la fecha: el instante
// "2026-01-05T09:00:00" del modelo queda en "2026-01-05"). Además
// imita los operadores de rango .gte() y .lt() que la ruta usa para
// el filtro por periodo.
//
// Las cifras 15 / 11 / 10, los 22 asientos y el total 7703.45 del
// fixture viven solo en este test, como valores esperados del fixture
// (igual que el test del fixture de la Fase 1): ninguna cifra del
// fixture aparece en el código de producción de la ruta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handlePagosLibroDiario, handlePagosUploads, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const {
  leerPeriodoQuery,
  parsearPeriodoLibro,
  totalesLibroDiario,
  asientosLibroDesdeBase,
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

  // Operadores de rango para el filtro por periodo (Paso 16): las
  // fechas ISO se comparan como texto, como en Postgres sobre una
  // columna `date`. Un valor null no cumple ningún rango, igual que
  // en Postgres (NULL nunca es verdadero en una comparación).
  gte(columna, valor) { this.filtros.push([columna, valor, "gte"]); return this; }

  lt(columna, valor) { this.filtros.push([columna, valor, "lt"]); return this; }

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
      filas = filas.filter((fila) => {
        if (tipo === "in") return valor.includes(fila[columna]);
        if (tipo === "gte") return typeof fila[columna] === "string" && fila[columna] >= valor;
        if (tipo === "lt") return typeof fila[columna] === "string" && fila[columna] < valor;
        return fila[columna] === valor;
      });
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
      // La columna fecha de libro_diario es `date` (Paso 7):
      // Postgres guarda solo la fecha y descarta la hora del
      // instante que trae el modelo, igual que fecha_pago.
      if (this.tabla === "libro_diario" && typeof creada.fecha === "string" && /^\d{4}-\d{2}-\d{2}/.test(creada.fecha)) {
        creada.fecha = creada.fecha.slice(0, 10);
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

function fakeRequest({ method = "GET", url = "/api/pagos/libro-diario", headers = {}, body = null } = {}) {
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
// así los asientos que lee el libro diario son los que generó la
// ingesta de verdad, con sus folios y sus enlaces.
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

const URL_LIBRO = `/api/pagos/libro-diario?rfc=${RFC_1}&sesion_id=${SESION_1}`;
const URL_LIBRO_MES = `${URL_LIBRO}&periodo=2026-01`;
const URL_LIBRO_EJERCICIO = `${URL_LIBRO}&periodo=2026`;
const URL_LIBRO_VACIO = `${URL_LIBRO}&periodo=2026-02`;

// Los validadores puros.
test("leerPeriodoQuery lee periodo de la query y devuelve null sin él", () => {
  assert.equal(leerPeriodoQuery({ url: "/api/pagos/libro-diario?rfc=AAA010101AAA&sesion_id=ses-1&periodo=2026-01" }), "2026-01");
  assert.equal(leerPeriodoQuery({ url: "/api/pagos/libro-diario?rfc=AAA010101AAA&sesion_id=ses-1" }), null);
  assert.equal(leerPeriodoQuery({}), null);
});

test("parsearPeriodoLibro acepta un mes y devuelve su rango [inicio, fin)", () => {
  assert.deepEqual(parsearPeriodoLibro("2026-01"), { tipo: "mes", valor: "2026-01", inicio: "2026-01-01", fin: "2026-02-01" });
  assert.deepEqual(parsearPeriodoLibro("2026-12"), { tipo: "mes", valor: "2026-12", inicio: "2026-12-01", fin: "2027-01-01" });
});

test("parsearPeriodoLibro acepta un ejercicio y devuelve su rango [inicio, fin)", () => {
  assert.deepEqual(parsearPeriodoLibro("2026"), { tipo: "ejercicio", valor: "2026", inicio: "2026-01-01", fin: "2027-01-01" });
});

test("parsearPeriodoLibro sin periodo no filtra (toda la sesión)", () => {
  assert.equal(parsearPeriodoLibro(null), null);
  assert.equal(parsearPeriodoLibro(undefined), null);
  assert.equal(parsearPeriodoLibro(""), null);
});

test("parsearPeriodoLibro rechaza formatos inválidos con 400, no inventa un rango", () => {
  for (const invalido of ["2026-13", "2026-00", "2026-1", "enero", "2026-01-01", "2026/01", "26-01", "2026-01-"]) {
    assert.throws(() => parsearPeriodoLibro(invalido), (error) => error.status === 400, invalido);
  }
});

test("totalesLibroDiario suma en céntimos exactos y trata null como cero", () => {
  // 0.1 + 0.2 no es 0.3 en flotante: la suma debe ser exacta.
  assert.deepEqual(
    totalesLibroDiario([{ debe: 0.1, haber: null }, { debe: 0.2, haber: 0.3 }, { debe: null, haber: null }]),
    { debe: 0.3, haber: 0.3, balanceado: true, diferencia: 0 },
  );
  assert.deepEqual(totalesLibroDiario([]), { debe: 0, haber: 0, balanceado: true, diferencia: 0 });
});

test("totalesLibroDiario marca el desbalance y su diferencia, sin forzar los totales", () => {
  assert.deepEqual(
    totalesLibroDiario([{ debe: 100, haber: null }, { debe: null, haber: 40 }]),
    { debe: 100, haber: 40, balanceado: false, diferencia: 60 },
  );
});

test("asientosLibroDesdeBase ordena fecha, folio y cuenta, y manda el asiento sin fecha al final", () => {
  const filas = asientosLibroDesdeBase({ asientos: [
    { id: "a3", fecha: "2026-01-05", cuenta: "Clientes", concepto: "c3", debe: null, haber: 50, referencia_tipo: "pago", referencia_id: "op-1", folio: "AAA-2026-01-001" },
    { id: "a1", fecha: null, cuenta: "Bancos", concepto: "c1", debe: 10, haber: null, referencia_tipo: "pago", referencia_id: "op-0", folio: "AAA-2026-01-000" },
    { id: "a2", fecha: "2026-01-05", cuenta: "Bancos", concepto: "c2", debe: 50, haber: null, referencia_tipo: "pago", referencia_id: "op-1", folio: "AAA-2026-01-001" },
    { id: "a4", fecha: "2026-01-04", cuenta: "Bancos", concepto: "c4", debe: 20, haber: null, referencia_tipo: "pago", referencia_id: "op-2", folio: "AAA-2026-01-002" },
  ] });
  assert.deepEqual(filas.map((fila) => fila.id), ["a4", "a2", "a3", "a1"]);
  assert.equal(filas[1].referenciaTipo, "pago");
  assert.equal(filas[1].referenciaId, "op-1");
  assert.equal(filas[0].debe, 20);
});

// La verificación inmediata del plan: pedir el periodo del fixture
// devuelve sus asientos con Debe igual a Haber; pedir un periodo
// vacío devuelve lista vacía y totales en cero, no un error.
test("GET /api/pagos/libro-diario?periodo=2026-01 devuelve 22 asientos con Debe igual a Haber", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_MES });
  assert.equal(response.status, 200);
  assert.equal(json.data.asientos.length, 22, "11 operaciones, dos filas por asiento");
  assert.equal(json.data.totales.debe, 7703.45);
  assert.equal(json.data.totales.haber, 7703.45);
  assert.equal(json.data.balanceado, true);
  assert.deepEqual(json.data.integridad, { ok: true, diferencia: 0 });
  assert.equal(json.data.periodo, "2026-01");
  // Orden de libro: fecha ascendente, y dentro de cada folio el Debe
  // (Bancos) antes que el Haber (Clientes).
  assert.equal(json.data.asientos[0].fecha, "2026-01-05");
  assert.equal(json.data.asientos.at(-1).fecha, "2026-01-14");
  assert.match(json.data.asientos[0].folio, /^AAA010101AAA-2026-01-\d{3}$/);
  assert.equal(json.data.asientos[0].cuenta, "Bancos");
  assert.equal(json.data.asientos[1].cuenta, "Clientes");
  assert.equal(json.data.asientos[0].folio, json.data.asientos[1].folio);
  assert.match(json.data.asientos[0].concepto, /^Pago de .+ — .+ parcialidad \d+$/);
  // Cada folio aparece exactamente dos veces: un Debe y un Haber por
  // el mismo importe, y ningún asiento queda sin su pareja.
  const porFolio = new Map();
  for (const asiento of json.data.asientos) {
    if (!porFolio.has(asiento.folio)) porFolio.set(asiento.folio, []);
    porFolio.get(asiento.folio).push(asiento);
  }
  assert.equal(porFolio.size, 11);
  for (const [folio, filas] of porFolio) {
    assert.equal(filas.length, 2, folio);
    const debe = filas.find((fila) => fila.cuenta === "Bancos");
    const haber = filas.find((fila) => fila.cuenta === "Clientes");
    assert.equal(debe.debe, haber.haber, folio);
    assert.equal(debe.haber, null);
    assert.equal(haber.debe, null);
    assert.equal(debe.referenciaId, haber.referenciaId, folio);
  }
});

test("GET /api/pagos/libro-diario?periodo=2026 (ejercicio) devuelve los mismos 22 asientos", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_EJERCICIO });
  assert.equal(response.status, 200);
  assert.equal(json.data.asientos.length, 22);
  assert.equal(json.data.totales.debe, 7703.45);
  assert.equal(json.data.totales.haber, 7703.45);
  assert.equal(json.data.balanceado, true);
  assert.equal(json.data.periodo, "2026");
});

test("GET /api/pagos/libro-diario sin periodo devuelve toda la sesión", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO });
  assert.equal(response.status, 200);
  assert.equal(json.data.asientos.length, 22);
  assert.equal(json.data.totales.debe, 7703.45);
  assert.equal(json.data.periodo, null);
});

test("GET /api/pagos/libro-diario en un periodo vacío devuelve lista vacía y totales en cero, no un error", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_VACIO });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.asientos, []);
  assert.deepEqual(json.data.totales, { debe: 0, haber: 0 });
  assert.equal(json.data.balanceado, true);
  assert.deepEqual(json.data.integridad, { ok: true, diferencia: 0 });
  assert.equal(json.data.periodo, "2026-02");
});

test("GET /api/pagos/libro-diario con periodo inválido responde 400 sin datos", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  for (const periodo of ["2026-13", "enero", "2026-1"]) {
    const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: `${URL_LIBRO}&periodo=${periodo}` });
    assert.equal(response.status, 400, periodo);
    assert.equal(json.data, undefined);
  }
});

test("GET /api/pagos/libro-diario exige la jerarquía completa y no devuelve nada sin ella", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const casos = [
    ["sin token", { url: URL_LIBRO_MES, token: null }, 401],
    ["sin RFC", { url: `/api/pagos/libro-diario?sesion_id=${SESION_1}&periodo=2026-01` }, 400],
    ["sin sesión", { url: `/api/pagos/libro-diario?rfc=${RFC_1}&periodo=2026-01` }, 400],
    ["RFC inexistente", { url: `/api/pagos/libro-diario?rfc=ZZZZ010101ZZZ&sesion_id=${SESION_1}&periodo=2026-01` }, 400],
    ["sesión de otro RFC", { url: `/api/pagos/libro-diario?rfc=${RFC_1}&sesion_id=ses-2&periodo=2026-01` }, 400],
    ["sesión de otro usuario", { url: `/api/pagos/libro-diario?rfc=${RFC_1}&sesion_id=ses-9&periodo=2026-01` }, 400],
  ];
  for (const [nombre, opciones, esperado] of casos) {
    const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, ...opciones });
    assert.equal(response.status, esperado, nombre);
    assert.equal(json.data, undefined, nombre);
  }
});

test("GET /api/pagos/libro-diario no mezcla dos sesiones del mismo RFC", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({
    tienda,
    handler: handlePagosLibroDiario,
    url: `/api/pagos/libro-diario?rfc=${RFC_2}&sesion_id=ses-2&periodo=2026-01`,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.asientos, []);
  assert.deepEqual(json.data.totales, { debe: 0, haber: 0 });
});

test("GET /api/pagos/libro-diario dice el desbalance como error de integridad y devuelve los asientos igualmente", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  // Un asiento roto a mano, fuera de la ingesta: Debe 100 sin su Haber.
  tienda.libro_diario.push({
    id: "ld-roto", usuario_ref: USUARIO_1, rfc: RFC_1, sesion_id: SESION_1,
    fecha: "2026-01-10", cuenta: "Bancos", concepto: "Asiento roto a mano",
    debe: 100, haber: null, referencia_tipo: "pago", referencia_id: "op-rota",
    folio: "AAA010101AAA-2026-01-999", created_at: "2026-11-25T00:00:00.000Z",
  });
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_MES });
  assert.equal(response.status, 200);
  assert.equal(json.data.asientos.length, 23);
  assert.equal(json.data.totales.debe, 7803.45);
  assert.equal(json.data.totales.haber, 7703.45);
  assert.equal(json.data.balanceado, false);
  assert.deepEqual(json.data.integridad, { ok: false, diferencia: 100 });
});

test("GET /api/pagos/libro-diario cuadra con el modelo en cliente: 2 filas por operación y Debe igual a la suma de montos", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const modelo = await modeloCliente();
  assert.equal(modelo.operaciones.length, 11);
  const sumaMontos = modelo.operaciones.reduce(
    (acc, operacion) => acc + (typeof operacion.monto === "number" ? Math.round(operacion.monto * 100) : 0),
    0,
  ) / 100;
  const { response, json } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_MES });
  assert.equal(response.status, 200);
  assert.equal(json.data.totales.debe, sumaMontos);
  assert.equal(json.data.totales.haber, sumaMontos);
  assert.equal(json.data.asientos.length, modelo.operaciones.length * 2);
});

test("POST y PUT a /api/pagos/libro-diario responden 405; OPTIONS responde 204", async () => {
  const tienda = tiendaInicial();
  for (const method of ["POST", "PUT"]) {
    const { response } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, method, url: URL_LIBRO_MES });
    assert.equal(response.status, 405, method);
  }
  const { response } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, method: "OPTIONS", url: URL_LIBRO_MES });
  assert.equal(response.status, 204);
});

test("la clave de servicio nunca aparece en ninguna respuesta del libro diario", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response } = await llamarRuta({ tienda, handler: handlePagosLibroDiario, url: URL_LIBRO_MES });
  assert.equal(response.body.includes(CLAVE_FALSA), false);
});
