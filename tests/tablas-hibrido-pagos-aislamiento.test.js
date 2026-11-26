// Fase 3, Paso 19 — Batería de aislamiento: la batería completa, automatizada.
//
// La suite de integración del plan (p. 32) contra el proyecto de
// prueba, con los cinco casos:
//   (1) dos usuarios con el mismo RFC no se ven entre sí;
//   (2) un usuario con dos RFC ve cada uno por separado en detalle,
//       registro, libro y borrador;
//   (3) un RFC con dos sesiones no mezcla ni una fila entre ellas;
//   (4) pedir cualquier ruta sin un nivel de la jerarquía devuelve
//       error y cero datos;
//   (5) con la clave de acceso directo, ninguna tabla devuelve filas.
//
// La batería corre contra un cliente Supabase falso en memoria
// (inyectado por deps.createClientImpl), como las rutas de los
// Pasos 12-18: un solo falso para las siete rutas, con la unión de
// lo que cada manejador usa (from/select/eq/in/gte/lt/order/limit/
// insert/upsert/delete/single/maybeSingle y storage.from/upload/
// remove), los UNIQUE de verdad, la columna GENERATED ALWAYS de
// pagos_documentos y la columna `date` de fecha_pago. La siembra se
// hace con las rutas reales (POST empresas, POST sesiones, POST
// uploads con el fixture, PUT borrador), así los datos que leen
// detalle, registro, libro y borrador son los que escribió la
// ingesta de verdad.
//
// El caso (5) se ejecuta de dos formas. El falso tiene un modo de
// acceso directo: un cliente construido con cualquier clave que no
// sea la de servicio responde 42501 ("permission denied for table")
// en todas las tablas y en el bucket, que es el modelo en memoria
// de RLS en modo denegar sin políticas (Fase 3, Paso 10). Las rutas
// se llaman con esa clave en el entorno y ninguna devuelve filas:
// fallan cerradas con 500 genérico, sin datos. Ese comportamiento
// es el que se prueba aquí; el bloqueo real contra NoraCFDI ya se
// verificó en vivo en el Paso 11 (anon REST: 401 "permission
// denied for table" en SELECT y POST) y su re-verificación queda
// como paso manual pendiente con los comandos exactos en el PARCHE.
//
// La suite es un archivo de test más de la suite creciente, así que
// corre con `node --test tests/*.test.js` y en el trabajo de CI que
// ya ejecuta esa suite en cada PR. No se añaden casos de
// rendimiento en esta suite: el aislamiento es el tema (plan).
//
// Las cifras 15 / 11 / 10 y el total pagado del fixture viven solo
// en este test, como valores esperados del fixture (igual que el
// test del fixture de la Fase 1): ninguna cifra del fixture aparece
// en el código de producción de las rutas.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import {
  handlePagosEmpresas,
  handlePagosSesiones,
  handlePagosUploads,
  handlePagosDetalle,
  handlePagosRegistro,
  handlePagosLibroDiario,
  handlePagosBorrador,
} from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

// La clave de servicio de estos tests es falsa a propósito: larga
// y sin espacios (lo que exige el validador de configuración) pero
// sin formato `sb_secret_...` ni JWT, para que ni una guarda de
// secretos la confunda con una clave real. La clave de acceso
// directo es falsa del mismo modo: larga y sin espacios, pero sin
// el formato `sb_publishable_...` de una clave real.
const CLAVE_FALSA = "clave-de-servicio-de-prueba-sin-formato-real";
const CLAVE_ACCESO_DIRECTO = "clave-de-acceso-directo-falsa-sin-formato-real";
const ENV = {
  SUPABASE_URL: "https://rjdhfajtttejskhuplzq.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: CLAVE_FALSA,
};
const ENV_ACCESO_DIRECTO = {
  SUPABASE_URL: "https://rjdhfajtttejskhuplzq.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: CLAVE_ACCESO_DIRECTO,
};
const TOKEN_USUARIO_1 = "token-de-sesion-valido";
const TOKEN_USUARIO_2 = "token-de-sesion-segundo-usuario";
const USUARIO_1 = "usuario-1";
const USUARIO_2 = "usuario-2";
const RFC_1 = "AAA010101AAA";
const RFC_2 = "BBBB010101BBB";
const RFC_OTRO_USUARIO = "CCCC010101CCC";
const SESION_1 = "ses-1";
const SESION_2 = "ses-2";
const SESION_3 = "ses-3";
const SESION_9 = "ses-9";
const SESION_5 = "ses-5";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_FIXTURE = readFileSync(join(root, "tests/fixtures/pagos-demo.zip"));
const ZIP_FIXTURE_BASE64 = ZIP_FIXTURE.toString("base64");

// Cliente Supabase falso en memoria: la unión de lo que usan las
// siete rutas. El insert aplica de verdad los UNIQUE (empresas,
// pagos_sesiones y pagos_complementos por sesión), la columna
// GENERATED ALWAYS de pagos_documentos y la columna `date` de
// fecha_pago y de fecha de libro_diario. El upsert aplica de verdad
// el UNIQUE de pagos_borradores con onConflict. Con una clave que
// no es la de servicio, el cliente entra en modo de acceso directo:
// todas las tablas y el bucket responden 42501, como RLS en modo
// denegar sin políticas; el getUser del token sigue resolviendo,
// como en Supabase real (la clave publicable sí autentica, pero no
// lee ni escribe tablas).
const ERROR_ACCESO_DIRECTO = { code: "42501", message: "permission denied for table" };

class ConsultaFalsa {
  constructor(tienda, tabla, denegar = false) {
    this.tienda = tienda;
    this.tabla = tabla;
    this.denegar = denegar;
    this.filtros = [];
    this.orden = null;
    this.limite = null;
    this.columnas = "*";
    this.pendientes = null;
    this.pendientesUpsert = null;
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

  upsert(fila, opciones = {}) {
    this.pendientesUpsert = { fila, onConflict: opciones.onConflict || "" };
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
      // La columna fecha de libro_diario es `date` (Paso 7): igual.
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

  aplicarUpsert() {
    if (this.tienda.__fallarEn === this.tabla) throw new Error(`fallo inyectado en ${this.tabla}`);
    const { fila, onConflict } = this.pendientesUpsert;
    const claves = onConflict.split(",").map((columna) => columna.trim()).filter(Boolean);
    const existente = this.tienda[this.tabla].find((otra) => claves.every((columna) => otra[columna] === fila[columna]));
    if (existente) {
      // Actualización en su sitio: conserva id y created_at, como
      // Postgres con ON CONFLICT ... DO UPDATE sin tocarlos.
      const { id, created_at, ...resto } = fila;
      Object.assign(existente, resto);
      return { data: [existente], error: null };
    }
    this.tienda.__siguienteId += 1;
    const creada = {
      ...fila,
      id: fila.id ?? `id-falso-${this.tienda.__siguienteId}`,
      created_at: "2026-11-25T00:00:00.000Z",
    };
    this.tienda[this.tabla].push(creada);
    return { data: [creada], error: null };
  }

  async maybeSingle() {
    if (this.denegar) return { data: null, error: ERROR_ACCESO_DIRECTO };
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  async single() {
    if (this.denegar) return { data: null, error: ERROR_ACCESO_DIRECTO };
    if (this.pendientesUpsert) {
      const resultado = this.aplicarUpsert();
      return { data: resultado.data[0] ?? null, error: resultado.error };
    }
    if (this.pendientes) {
      const resultado = this.aplicarInsert();
      return resultado.error ? { data: null, error: resultado.error } : { data: resultado.data[0], error: null };
    }
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  then(resolver, rechazar) {
    if (this.denegar) return Promise.resolve({ data: null, error: ERROR_ACCESO_DIRECTO }).then(resolver, rechazar);
    if (this.borrado) {
      const borradas = this.filasFiltradas();
      this.tienda[this.tabla] = this.tienda[this.tabla].filter((fila) => !borradas.includes(fila));
      return Promise.resolve({ data: borradas, error: null }).then(resolver, rechazar);
    }
    if (this.pendientesUpsert) {
      const resultado = this.aplicarUpsert();
      return Promise.resolve(resultado).then(resolver, rechazar);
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

  from(bucket, denegar = false) {
    const yo = this;
    return {
      async upload(ruta, contenido, opciones = {}) {
        if (denegar) return { data: null, error: { code: "42501", message: "permission denied for table" } };
        yo.subidas += 1;
        if (opciones.upsert === false && yo.archivos.has(ruta)) {
          return { data: null, error: { message: "El archivo ya existe.", statusCode: "409" } };
        }
        yo.archivos.set(ruta, { bucket, contenido, contentType: opciones.contentType || null });
        return { data: { path: ruta }, error: null };
      },
      async remove(rutas) {
        if (denegar) return { data: null, error: { code: "42501", message: "permission denied for table" } };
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
    // El acceso directo es cualquier clave que no sea la de servicio:
    // ese cliente no lee ni escribe tablas ni bucket.
    this.accesoDirecto = clave !== CLAVE_FALSA;
    // El bucket es estado compartido, como la tienda: dos llamadas
    // seguidas ven el mismo bucket, no uno nuevo por cliente.
    if (!tienda.__almacen) tienda.__almacen = new AlmacenFalso();
    const almacen = tienda.__almacen;
    const denegar = this.accesoDirecto;
    this.storage = { from: (bucket) => almacen.from(bucket, denegar) };
    this.auth = {
      getUser: async (token) => {
        if (token === TOKEN_USUARIO_1) return { data: { user: { id: USUARIO_1 } }, error: null };
        if (token === TOKEN_USUARIO_2) return { data: { user: { id: USUARIO_2 } }, error: null };
        return { data: { user: null }, error: { message: "invalid token" } };
      },
    };
  }

  from(tabla) {
    const consulta = new ConsultaFalsa(this.tienda, tabla, this.accesoDirecto);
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
      // El mismo RFC que el usuario 1, pero de otro usuario: la
      // partición es usuario + RFC, así que es otra empresa.
      { id: "emp-3", usuario_ref: USUARIO_2, rfc: RFC_1, razon_social: "Empresa de otro usuario", created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_sesiones: [
      { id: SESION_1, usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: RFC_1, nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: SESION_2, usuario_ref: USUARIO_1, empresa_id: "emp-2", rfc: RFC_2, nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: SESION_3, usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: RFC_1, nombre: "Cobranza febrero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: SESION_9, usuario_ref: USUARIO_2, empresa_id: "emp-3", rfc: RFC_1, nombre: "Sesión ajena", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: SESION_5, usuario_ref: USUARIO_2, empresa_id: "emp-3", rfc: RFC_OTRO_USUARIO, nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_uploads: [],
    pagos_complementos: [],
    pagos_operaciones: [],
    pagos_documentos: [],
    libro_diario: [],
    pagos_borradores: [],
  };
}

function fakeRequest({ method = "GET", url = "/", headers = {}, body = null } = {}) {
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

async function llamar({ tienda, handler, method = "GET", url, token = TOKEN_USUARIO_1, body = null, env = ENV, sinReset = false } = {}) {
  if (!sinReset) resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body });
  const response = fakeResponse();
  await handler(request, response, env, { createClientImpl: () => cliente });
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

function urlDetalle(rfc, sesionId) {
  return `/api/pagos/detalle?rfc=${rfc}&sesion_id=${sesionId}`;
}

function urlRegistro(rfc, sesionId) {
  return `/api/pagos/registro?rfc=${rfc}&sesion_id=${sesionId}`;
}

function urlLibro(rfc, sesionId) {
  return `/api/pagos/libro-diario?rfc=${rfc}&sesion_id=${sesionId}`;
}

function urlBorrador(rfc, sesionId) {
  return `/api/pagos/borrador?rfc=${rfc}&sesion_id=${sesionId}`;
}

// Siembra el fixture con la ruta de ingesta (Paso 14): así los datos
// que leen detalle, registro y libro son los que escribió la ingesta
// de verdad, con sus enlaces y sus asientos.
async function sembrarFixture(tienda, { token = TOKEN_USUARIO_1, rfc = RFC_1, sesionId = SESION_1 } = {}) {
  const { response, json } = await llamar({
    tienda, handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads",
    token, body: cuerpoSubida({ rfc, sesionId }),
  });
  assert.equal(response.status, 201, `la siembra del fixture debe dar 201, dio ${response.status}: ${response.body}`);
  assert.equal(json.data.reporte.complementos, 15);
  assert.equal(json.data.reporte.operaciones, 11);
  assert.equal(json.data.reporte.documentos, 10);
  return json;
}

// Siembra un solo comprobante (pago-01.xml del fixture): 1
// complemento, 1 operación, 1 documento y 2 asientos. Sirve para
// distinguir dos RFC o dos sesiones por sus conteos.
async function sembrarPequeno(tienda, { token = TOKEN_USUARIO_1, rfc = RFC_1, sesionId = SESION_1 } = {}) {
  const zipFixture = await JSZip.loadAsync(ZIP_FIXTURE);
  const pago01 = await zipFixture.file("pago-01.xml").async("nodebuffer");
  const zipPequeno = new JSZip();
  zipPequeno.file("pago-01.xml", pago01);
  const bufferPequeno = await zipPequeno.generateAsync({ type: "nodebuffer" });
  const { response, json } = await llamar({
    tienda, handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads",
    token, body: cuerpoSubida({ rfc, sesionId, archivo: bufferPequeno.toString("base64") }),
  });
  assert.equal(response.status, 201, `la siembra pequeña debe dar 201, dio ${response.status}: ${response.body}`);
  assert.equal(json.data.reporte.complementos, 1);
  assert.equal(json.data.reporte.operaciones, 1);
  assert.equal(json.data.reporte.documentos, 1);
  return json;
}

async function ponerBorrador(tienda, { token = TOKEN_USUARIO_1, rfc = RFC_1, sesionId = SESION_1, estado }) {
  const { response, json } = await llamar({
    tienda, handler: handlePagosBorrador, method: "PUT", url: "/api/pagos/borrador",
    token, body: { rfc, sesion_id: sesionId, estado },
  });
  assert.equal(response.status, 200, `el PUT del borrador debe dar 200, dio ${response.status}: ${response.body}`);
  return json;
}

function filasVacias(tienda) {
  for (const tabla of ["pagos_uploads", "pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario", "pagos_borradores"]) {
    assert.equal(tienda[tabla].length, 0, `${tabla} debe quedar vacía`);
  }
}

function sinDatos(json) {
  // Una respuesta de error no trae filas: ni `data` con filas ni
  // `data.asientos`, y el error es un texto.
  assert.equal(json.data, undefined, `la respuesta no debe traer datos: ${JSON.stringify(json)}`);
  assert.equal(typeof json.error, "string");
}

// ---------------------------------------------------------------------------
// Caso (1) — Dos usuarios con el mismo RFC no se ven entre sí.
// ---------------------------------------------------------------------------

test("caso 1: dos usuarios con el mismo RFC listan solo sus empresas y sus sesiones", async () => {
  const tienda = tiendaInicial();
  // GET empresas: cada uno ve solo las suyas.
  const empresas1 = await llamar({ tienda, handler: handlePagosEmpresas, method: "GET", url: "/api/pagos/empresas", token: TOKEN_USUARIO_1 });
  assert.equal(empresas1.response.status, 200);
  assert.deepEqual(empresas1.json.data.map((fila) => fila.rfc), [RFC_1, RFC_2]);
  const empresas2 = await llamar({ tienda, handler: handlePagosEmpresas, method: "GET", url: "/api/pagos/empresas", token: TOKEN_USUARIO_2 });
  assert.equal(empresas2.response.status, 200);
  assert.equal(empresas2.json.data.length, 1, "el usuario 2 tiene una sola empresa");
  assert.equal(empresas2.json.data[0].rfc, RFC_1);
  assert.equal(empresas2.json.data[0].id, "emp-3", "es su empresa, no la del usuario 1");
  // POST empresas con el mismo RFC que ya tiene ese usuario: 409.
  const repetida = await llamar({
    tienda, handler: handlePagosEmpresas, method: "POST", url: "/api/pagos/empresas",
    token: TOKEN_USUARIO_2, body: { rfc: RFC_1, razon_social: "Otra vez" },
  });
  assert.equal(repetida.response.status, 409);
  // POST sesiones: el usuario 2 crea "Cobranza febrero" bajo el mismo
  // RFC que el usuario 1, sin chocar con su "Cobranza enero".
  const creada = await llamar({
    tienda, handler: handlePagosSesiones, method: "POST", url: "/api/pagos/sesiones",
    token: TOKEN_USUARIO_2, body: { rfc: RFC_1, nombre: "Cobranza febrero", tipo: "sesion" },
  });
  assert.equal(creada.response.status, 201);
  // GET sesiones del mismo RFC: cada uno ve solo las suyas.
  const sesiones1 = await llamar({ tienda, handler: handlePagosSesiones, method: "GET", url: `/api/pagos/sesiones?rfc=${RFC_1}`, token: TOKEN_USUARIO_1 });
  assert.equal(sesiones1.response.status, 200);
  assert.deepEqual(sesiones1.json.data.map((fila) => fila.id), [SESION_1, SESION_3]);
  const sesiones2 = await llamar({ tienda, handler: handlePagosSesiones, method: "GET", url: `/api/pagos/sesiones?rfc=${RFC_1}`, token: TOKEN_USUARIO_2 });
  assert.equal(sesiones2.response.status, 200);
  assert.equal(sesiones2.json.data.length, 2);
  assert.deepEqual(sesiones2.json.data.map((fila) => fila.id).sort(), [SESION_9, creada.json.data.id].sort());
  assert.equal(sesiones2.json.data.some((fila) => fila.id === SESION_1), false, "la sesión del usuario 1 no aparece");
});

test("caso 1: el fixture de un usuario no se ve desde el otro, ni cruzando la sesión", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_1, sesionId: SESION_1 });
  await sembrarFixture(tienda, { token: TOKEN_USUARIO_2, rfc: RFC_1, sesionId: SESION_9 });
  // Cada uno lee lo suyo: mismos conteos, filas distintas.
  const detalle1 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_1), token: TOKEN_USUARIO_1 });
  const detalle2 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_9), token: TOKEN_USUARIO_2 });
  assert.equal(detalle1.json.data.length, 10);
  assert.equal(detalle2.json.data.length, 10);
  const registro1 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_1), token: TOKEN_USUARIO_1 });
  const registro2 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_9), token: TOKEN_USUARIO_2 });
  assert.equal(registro1.json.data.length, 11);
  assert.equal(registro2.json.data.length, 11);
  const libro1 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_1), token: TOKEN_USUARIO_1 });
  const libro2 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_9), token: TOKEN_USUARIO_2 });
  assert.equal(libro1.json.data.asientos.length, 22);
  assert.equal(libro1.json.data.totales.debe, 7703.45);
  assert.equal(libro2.json.data.asientos.length, 22);
  assert.equal(libro2.json.data.totales.debe, 7703.45);
  // Cruzar la sesión del otro es 400 con cero datos, en las tres
  // lecturas y en los dos sentidos.
  for (const [handler, url, token] of [
    [handlePagosDetalle, urlDetalle(RFC_1, SESION_9), TOKEN_USUARIO_1],
    [handlePagosDetalle, urlDetalle(RFC_1, SESION_1), TOKEN_USUARIO_2],
    [handlePagosRegistro, urlRegistro(RFC_1, SESION_9), TOKEN_USUARIO_1],
    [handlePagosRegistro, urlRegistro(RFC_1, SESION_1), TOKEN_USUARIO_2],
    [handlePagosLibroDiario, urlLibro(RFC_1, SESION_9), TOKEN_USUARIO_1],
    [handlePagosLibroDiario, urlLibro(RFC_1, SESION_1), TOKEN_USUARIO_2],
  ]) {
    const { response, json } = await llamar({ tienda, handler, method: "GET", url, token });
    assert.equal(response.status, 400, `${handler.name} ${url}`);
    sinDatos(json);
  }
  // En la tienda, las filas de cada usuario son conjuntos disjuntos:
  // mismos UUID de comprobante, ids distintos, sin una fila compartida.
  for (const tabla of ["pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario"]) {
    const de1 = tienda[tabla].filter((fila) => fila.usuario_ref === USUARIO_1).map((fila) => fila.id);
    const de2 = tienda[tabla].filter((fila) => fila.usuario_ref === USUARIO_2).map((fila) => fila.id);
    assert.equal(de1.length, tabla === "pagos_complementos" ? 15 : tabla === "pagos_operaciones" ? 11 : tabla === "pagos_documentos" ? 10 : 22, tabla);
    assert.equal(de2.length, de1.length, tabla);
    assert.equal(de1.some((id) => de2.includes(id)), false, `${tabla}: ni un id compartido`);
  }
});

// ---------------------------------------------------------------------------
// Caso (2) — Un usuario con dos RFC ve cada uno por separado en detalle,
// registro, libro y borrador.
// ---------------------------------------------------------------------------

test("caso 2: un usuario con dos RFC ve cada uno por separado en detalle, registro, libro y borrador", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_1, sesionId: SESION_1 });
  await sembrarPequeno(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_2, sesionId: SESION_2 });
  await ponerBorrador(tienda, { rfc: RFC_1, sesionId: SESION_1, estado: { pestana: "detalle" } });
  await ponerBorrador(tienda, { rfc: RFC_2, sesionId: SESION_2, estado: { pestana: "registro" } });
  const detalle1 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_1) });
  const detalle2 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_2, SESION_2) });
  assert.equal(detalle1.json.data.length, 10);
  assert.equal(detalle2.json.data.length, 1);
  const registro1 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_1) });
  const registro2 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_2, SESION_2) });
  assert.equal(registro1.json.data.length, 11);
  assert.equal(registro2.json.data.length, 1);
  const libro1 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_1) });
  const libro2 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_2, SESION_2) });
  assert.equal(libro1.json.data.asientos.length, 22);
  assert.equal(libro1.json.data.totales.debe, 7703.45);
  assert.equal(libro1.json.data.totales.haber, 7703.45);
  assert.equal(libro2.json.data.asientos.length, 2);
  assert.equal(libro2.json.data.totales.debe, registro2.json.data[0].monto, "el libro del segundo RFC es solo su operación");
  assert.equal(libro2.json.data.totales.haber, registro2.json.data[0].monto);
  const borrador1 = await llamar({ tienda, handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_1, SESION_1) });
  const borrador2 = await llamar({ tienda, handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_2, SESION_2) });
  assert.deepEqual(borrador1.json.data.estado, { pestana: "detalle" });
  assert.deepEqual(borrador2.json.data.estado, { pestana: "registro" });
  // En la tienda, las filas de cada RFC son conjuntos disjuntos.
  for (const tabla of ["pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario", "pagos_uploads", "pagos_borradores"]) {
    const de1 = tienda[tabla].filter((fila) => fila.rfc === RFC_1).map((fila) => fila.id);
    const de2 = tienda[tabla].filter((fila) => fila.rfc === RFC_2).map((fila) => fila.id);
    assert.equal(de1.some((id) => de2.includes(id)), false, `${tabla}: ni un id compartido entre RFC`);
  }
  assert.equal(tienda.pagos_complementos.filter((fila) => fila.rfc === RFC_1).length, 15);
  assert.equal(tienda.pagos_complementos.filter((fila) => fila.rfc === RFC_2).length, 1);
});

// ---------------------------------------------------------------------------
// Caso (3) — Un RFC con dos sesiones no mezcla ni una fila entre ellas.
// ---------------------------------------------------------------------------

test("caso 3: un RFC con dos sesiones no mezcla ni una fila entre ellas", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_1, sesionId: SESION_1 });
  await sembrarPequeno(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_1, sesionId: SESION_3 });
  await ponerBorrador(tienda, { rfc: RFC_1, sesionId: SESION_1, estado: { pestana: "detalle" } });
  await ponerBorrador(tienda, { rfc: RFC_1, sesionId: SESION_3, estado: { pestana: "registro" } });
  // Las dos sesiones se listan juntas para el RFC, pero sus datos no
  // se mezclan: cada lectura ve solo su sesión.
  const sesiones = await llamar({ tienda, handler: handlePagosSesiones, method: "GET", url: `/api/pagos/sesiones?rfc=${RFC_1}` });
  assert.deepEqual(sesiones.json.data.map((fila) => fila.id), [SESION_1, SESION_3]);
  const detalle1 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_1) });
  const detalle3 = await llamar({ tienda, handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_3) });
  assert.equal(detalle1.json.data.length, 10);
  assert.equal(detalle3.json.data.length, 1);
  const registro1 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_1) });
  const registro3 = await llamar({ tienda, handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_3) });
  assert.equal(registro1.json.data.length, 11);
  assert.equal(registro3.json.data.length, 1);
  const libro1 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_1) });
  const libro3 = await llamar({ tienda, handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_3) });
  assert.equal(libro1.json.data.asientos.length, 22);
  assert.equal(libro1.json.data.totales.debe, 7703.45);
  assert.equal(libro3.json.data.asientos.length, 2);
  assert.equal(libro3.json.data.totales.debe, registro3.json.data[0].monto);
  const borrador1 = await llamar({ tienda, handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_1, SESION_1) });
  const borrador3 = await llamar({ tienda, handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_1, SESION_3) });
  assert.deepEqual(borrador1.json.data.estado, { pestana: "detalle" });
  assert.deepEqual(borrador3.json.data.estado, { pestana: "registro" });
  // En la tienda: cada fila lleva su sesion_id, con los conteos
  // exactos por sesión y sin un id compartido.
  const porSesion = (tabla, sesionId) => tienda[tabla].filter((fila) => fila.sesion_id === sesionId);
  assert.equal(porSesion("pagos_complementos", SESION_1).length, 15);
  assert.equal(porSesion("pagos_complementos", SESION_3).length, 1);
  assert.equal(porSesion("pagos_operaciones", SESION_1).length, 11);
  assert.equal(porSesion("pagos_operaciones", SESION_3).length, 1);
  assert.equal(porSesion("pagos_documentos", SESION_1).length, 10);
  assert.equal(porSesion("pagos_documentos", SESION_3).length, 1);
  assert.equal(porSesion("libro_diario", SESION_1).length, 22);
  assert.equal(porSesion("libro_diario", SESION_3).length, 2);
  assert.equal(porSesion("pagos_uploads", SESION_1).length, 1);
  assert.equal(porSesion("pagos_uploads", SESION_3).length, 1);
  assert.equal(porSesion("pagos_borradores", SESION_1).length, 1);
  assert.equal(porSesion("pagos_borradores", SESION_3).length, 1);
  for (const tabla of ["pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario"]) {
    const ids1 = porSesion(tabla, SESION_1).map((fila) => fila.id);
    const ids3 = porSesion(tabla, SESION_3).map((fila) => fila.id);
    assert.equal(ids1.some((id) => ids3.includes(id)), false, `${tabla}: ni un id compartido entre sesiones`);
  }
});

// ---------------------------------------------------------------------------
// Caso (4) — Pedir cualquier ruta sin un nivel de la jerarquía devuelve
// error y cero datos.
// ---------------------------------------------------------------------------

test("caso 4: sin token, las siete rutas responden 401 y no devuelven ni guardan nada", async () => {
  const tienda = tiendaInicial();
  const casos = [
    { handler: handlePagosEmpresas, method: "GET", url: "/api/pagos/empresas", nombre: "GET empresas" },
    { handler: handlePagosSesiones, method: "GET", url: `/api/pagos/sesiones?rfc=${RFC_1}`, nombre: "GET sesiones" },
    { handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads", body: cuerpoSubida(), nombre: "POST uploads" },
    { handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_1), nombre: "GET detalle" },
    { handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_1), nombre: "GET registro" },
    { handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_1), nombre: "GET libro-diario" },
    { handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_1, SESION_1), nombre: "GET borrador" },
    { handler: handlePagosBorrador, method: "PUT", url: "/api/pagos/borrador", body: { rfc: RFC_1, sesion_id: SESION_1, estado: { pestana: "detalle" } }, nombre: "PUT borrador" },
  ];
  for (const { handler, method, url, body = null, nombre } of casos) {
    const { response, json } = await llamar({ tienda, handler, method, url, token: null, body });
    assert.equal(response.status, 401, nombre);
    sinDatos(json);
  }
  filasVacias(tienda);
  assert.equal(tienda.__almacen?.archivos.size ?? 0, 0, "sin token no sube ningún archivo");
});

test("caso 4: sin RFC, las rutas que lo exigen responden 400 y cero datos", async () => {
  const tienda = tiendaInicial();
  const casos = [
    { handler: handlePagosSesiones, method: "GET", url: "/api/pagos/sesiones", nombre: "GET sesiones sin rfc" },
    { handler: handlePagosDetalle, method: "GET", url: `/api/pagos/detalle?sesion_id=${SESION_1}`, nombre: "GET detalle sin rfc" },
    { handler: handlePagosRegistro, method: "GET", url: `/api/pagos/registro?sesion_id=${SESION_1}`, nombre: "GET registro sin rfc" },
    { handler: handlePagosLibroDiario, method: "GET", url: `/api/pagos/libro-diario?sesion_id=${SESION_1}`, nombre: "GET libro-diario sin rfc" },
    { handler: handlePagosBorrador, method: "GET", url: `/api/pagos/borrador?sesion_id=${SESION_1}`, nombre: "GET borrador sin rfc" },
    { handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads", body: cuerpoSubida({ rfc: null }), nombre: "POST uploads sin rfc" },
    { handler: handlePagosBorrador, method: "PUT", url: "/api/pagos/borrador", body: { sesion_id: SESION_1, estado: { pestana: "detalle" } }, nombre: "PUT borrador sin rfc" },
  ];
  for (const { handler, method, url, body = null, nombre } of casos) {
    const { response, json } = await llamar({ tienda, handler, method, url, body });
    assert.equal(response.status, 400, nombre);
    sinDatos(json);
  }
  filasVacias(tienda);
  assert.equal(tienda.__almacen?.archivos.size ?? 0, 0, "sin RFC no sube ningún archivo");
});

test("caso 4: sin sesión, con sesión inexistente, de otro RFC o de otro usuario, 400 y cero datos", async () => {
  const tienda = tiendaInicial();
  const lecturas = [
    { handler: handlePagosDetalle, base: "/api/pagos/detalle", nombre: "detalle" },
    { handler: handlePagosRegistro, base: "/api/pagos/registro", nombre: "registro" },
    { handler: handlePagosLibroDiario, base: "/api/pagos/libro-diario", nombre: "libro-diario" },
    { handler: handlePagosBorrador, base: "/api/pagos/borrador", nombre: "borrador" },
  ];
  // Sin sesión, sesión inexistente, sesión de otro RFC y sesión de
  // otro usuario, en las cuatro lecturas; y un RFC que existe pero
  // no es del usuario, con su sesión.
  const variantes = [
    { rfc: RFC_1, sesionId: null, nombre: "sin sesión" },
    { rfc: RFC_1, sesionId: "ses-no-existe", nombre: "sesión inexistente" },
    { rfc: RFC_1, sesionId: SESION_2, nombre: "sesión de otro RFC" },
    { rfc: RFC_1, sesionId: SESION_9, nombre: "sesión de otro usuario" },
    { rfc: RFC_OTRO_USUARIO, sesionId: SESION_5, nombre: "RFC de otro usuario" },
  ];
  for (const { handler, base, nombre } of lecturas) {
    for (const { rfc, sesionId, nombre: variante } of variantes) {
      const url = sesionId === null
        ? `${base}?rfc=${rfc}`
        : `${base}?rfc=${rfc}&sesion_id=${sesionId}`;
      const { response, json } = await llamar({ tienda, handler, method: "GET", url });
      assert.equal(response.status, 400, `${nombre}: ${variante}`);
      sinDatos(json);
    }
  }
  // Lo mismo en las dos escrituras: POST uploads y PUT borrador.
  for (const { sesionId, nombre: variante } of [
    { sesionId: null, nombre: "sin sesión" },
    { sesionId: "ses-no-existe", nombre: "sesión inexistente" },
    { sesionId: SESION_2, nombre: "sesión de otro RFC" },
    { sesionId: SESION_9, nombre: "sesión de otro usuario" },
  ]) {
    const subida = await llamar({ tienda, handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads", body: cuerpoSubida({ sesionId }) });
    assert.equal(subida.response.status, 400, `uploads: ${variante}`);
    sinDatos(subida.json);
    const borrador = await llamar({
      tienda, handler: handlePagosBorrador, method: "PUT", url: "/api/pagos/borrador",
      body: { rfc: RFC_1, sesion_id: sesionId, estado: { pestana: "detalle" } },
    });
    assert.equal(borrador.response.status, 400, `borrador: ${variante}`);
    sinDatos(borrador.json);
  }
  const rfcAjeno = await llamar({ tienda, handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads", body: cuerpoSubida({ rfc: RFC_OTRO_USUARIO, sesionId: SESION_5 }) });
  assert.equal(rfcAjeno.response.status, 400, "uploads: RFC de otro usuario");
  sinDatos(rfcAjeno.json);
  filasVacias(tienda);
  assert.equal(tienda.__almacen?.archivos.size ?? 0, 0, "sin jerarquía no sube ningún archivo");
});

// ---------------------------------------------------------------------------
// Caso (5) — Con la clave de acceso directo, ninguna tabla devuelve filas.
// ---------------------------------------------------------------------------

test("caso 5: con la clave de acceso directo, ninguna ruta devuelve filas: fallan cerradas sin datos", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda, { token: TOKEN_USUARIO_1, rfc: RFC_1, sesionId: SESION_1 });
  await ponerBorrador(tienda, { rfc: RFC_1, sesionId: SESION_1, estado: { pestana: "detalle" } });
  const antes = {
    uploads: tienda.pagos_uploads.length,
    complementos: tienda.pagos_complementos.length,
    operaciones: tienda.pagos_operaciones.length,
    documentos: tienda.pagos_documentos.length,
    libro: tienda.libro_diario.length,
    borradores: tienda.pagos_borradores.length,
    archivos: tienda.__almacen.archivos.size,
  };
  assert.deepEqual(antes, { uploads: 1, complementos: 15, operaciones: 11, documentos: 10, libro: 22, borradores: 1, archivos: 1 });
  const lecturas = [
    { handler: handlePagosEmpresas, method: "GET", url: "/api/pagos/empresas", nombre: "GET empresas" },
    { handler: handlePagosSesiones, method: "GET", url: `/api/pagos/sesiones?rfc=${RFC_1}`, nombre: "GET sesiones" },
    { handler: handlePagosDetalle, method: "GET", url: urlDetalle(RFC_1, SESION_1), nombre: "GET detalle" },
    { handler: handlePagosRegistro, method: "GET", url: urlRegistro(RFC_1, SESION_1), nombre: "GET registro" },
    { handler: handlePagosLibroDiario, method: "GET", url: urlLibro(RFC_1, SESION_1), nombre: "GET libro-diario" },
    { handler: handlePagosBorrador, method: "GET", url: urlBorrador(RFC_1, SESION_1), nombre: "GET borrador" },
  ];
  for (const { handler, method, url, nombre } of lecturas) {
    const { response, json } = await llamar({ tienda, handler, method, url, env: ENV_ACCESO_DIRECTO });
    assert.notEqual(response.status, 200, `${nombre}: con acceso directo no hay 200`);
    sinDatos(json);
    assert.equal(response.body.includes(CLAVE_FALSA), false, `${nombre}: la clave de servicio no sale`);
    assert.equal(response.body.includes(CLAVE_ACCESO_DIRECTO), false, `${nombre}: la clave de acceso directo no sale`);
  }
  // Las escrituras tampoco escriben nada con acceso directo.
  const subida = await llamar({ tienda, handler: handlePagosUploads, method: "POST", url: "/api/pagos/uploads", body: cuerpoSubida(), env: ENV_ACCESO_DIRECTO });
  assert.notEqual(subida.response.status, 201, "POST uploads con acceso directo no hay 201");
  sinDatos(subida.json);
  const borrador = await llamar({
    tienda, handler: handlePagosBorrador, method: "PUT", url: "/api/pagos/borrador",
    body: { rfc: RFC_1, sesion_id: SESION_1, estado: { pestana: "registro" } }, env: ENV_ACCESO_DIRECTO,
  });
  assert.notEqual(borrador.response.status, 200, "PUT borrador con acceso directo no hay 200");
  sinDatos(borrador.json);
  // La tienda quedó intacta: ni una fila ni un archivo de más, y el
  // borrador sigue con el estado de antes.
  assert.deepEqual({
    uploads: tienda.pagos_uploads.length,
    complementos: tienda.pagos_complementos.length,
    operaciones: tienda.pagos_operaciones.length,
    documentos: tienda.pagos_documentos.length,
    libro: tienda.libro_diario.length,
    borradores: tienda.pagos_borradores.length,
    archivos: tienda.__almacen.archivos.size,
  }, antes);
  assert.deepEqual(tienda.pagos_borradores[0].estado, { pestana: "detalle" });
});

test("caso 5: el cliente de acceso directo no lee ni escribe ninguna de las ocho tablas ni el bucket", async () => {
  const tienda = tiendaInicial();
  const clienteServicio = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const clienteDirecto = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_ACCESO_DIRECTO);
  // Cordura: con la clave de servicio, las tablas sí se leen.
  const empresas = await clienteServicio.from("empresas").select("*");
  assert.equal(empresas.error, null);
  assert.equal(empresas.data.length, 3);
  // Con la clave de acceso directo, ninguna tabla devuelve filas:
  // todas responden 42501, el mismo bloqueo que RLS en modo denegar
  // sin políticas (Paso 10, verificado en vivo en el Paso 11).
  for (const tabla of ["empresas", "pagos_sesiones", "pagos_uploads", "pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario", "pagos_borradores"]) {
    const lectura = await clienteDirecto.from(tabla).select("*");
    assert.equal(lectura.data, null, `${tabla}: sin filas`);
    assert.equal(lectura.error?.code, "42501", tabla);
    const escritura = await clienteDirecto.from(tabla).insert({ usuario_ref: USUARIO_1, rfc: RFC_1 });
    assert.equal(escritura.data, null, `${tabla}: sin insert`);
    assert.equal(escritura.error?.code, "42501", tabla);
  }
  const upsert = await clienteDirecto.from("pagos_borradores")
    .upsert({ usuario_ref: USUARIO_1, rfc: RFC_1, sesion_id: SESION_1, estado: {} }, { onConflict: "usuario_ref,rfc,sesion_id" })
    .select("*").single();
  assert.equal(upsert.data, null);
  assert.equal(upsert.error?.code, "42501");
  const subida = await clienteDirecto.storage.from("pagos-zip").upload("a/b/archivo", Buffer.from("x"));
  assert.equal(subida.data, null);
  assert.equal(subida.error?.code, "42501");
  const borrado = await clienteDirecto.storage.from("pagos-zip").remove(["a/b/archivo"]);
  assert.equal(borrado.data, null);
  assert.equal(borrado.error?.code, "42501");
  // Y la tienda no cambió por los intentos de acceso directo.
  assert.equal(tienda.empresas.length, 3);
  assert.equal(tienda.pagos_borradores.length, 0);
});
