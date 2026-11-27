// Corrección del límite del plan Hobby de Vercel (máx. 12 funciones
// por despliegue): las 7 rutas /api/pagos/* vivían en 7 archivos
// finos en api/pagos/ y el proyecto sumaba 15 funciones, así que el
// despliegue de main@299cb80 falló el build con ese error. Desde
// aquí hay UNA sola función (api/pagos/[...ruta].js) que entra por el
// despachador handlePagos de src/pagos/server.js, y el server.js raíz
// usa el mismo.
//
// Lo que fija este test, contra el despachador (no contra cada
// handler por separado: eso ya lo fijan los tests de ruta de los
// Pasos 12-18, que siguen pasando sin cambios):
// - Cada uno de los 8 paths llega a su handler: mismo path, mismo
//   método, mismo estado y mismo envelope que antes.
// - Ruta desconocida bajo /api/pagos/* → 404 "No encontrado", sin
//   tocar la base ni gastar límite.
// - Método no admitido → 405 del handler, y OPTIONS → 204.
// - El límite de la ingesta sigue siendo el suyo (pagosUploads,
//   10/10 min) y no se mezcla con el compartido (pagosEmpresas,
//   60/10 min), en los dos sentidos.
// - vercel.json tiene 9 funciones y una sola de pagos.
// - El envoltorio catch-all api/pagos/[...ruta].js delega en el
//   despachador (un error de cableado ahí rompería producción aunque
//   todos los tests de handlers pasaran).
//
// El cliente falso es mínimo y solo para enrutar: una empresa, una
// sesión y el resto de tablas vacías. Los RFC de prueba son genéricos
// y anonimizados (AAA010101AAA y compañía, como en los tests de
// ruta): ninguna cifra del fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handlePagos } from "../src/pagos/server.js";
import pagosHandler from "../api/pagos/[...ruta].js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vercelJson = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));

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
const RFC = "AAA010101AAA";
const SESION_ID = "ses-1";

// Cliente Supabase falso en memoria, solo para enrutar: implementa
// la cadena que usan las lecturas y la jerarquía (from/select/eq/
// gte/lt/order/limit/maybeSingle y el await directo de la consulta)
// y el getUser del token. No implementa insert/upsert/delete: este
// test no escribe nada (las escrituras las cubren los tests de ruta).
class ConsultaFalsa {
  constructor(tienda, tabla) {
    this.tienda = tienda;
    this.tabla = tabla;
    this.filtros = [];
    this.orden = null;
    this.limite = null;
  }

  select() { return this; }

  eq(columna, valor) { this.filtros.push(["eq", columna, valor]); return this; }

  gte(columna, valor) { this.filtros.push(["gte", columna, valor]); return this; }

  lt(columna, valor) { this.filtros.push(["lt", columna, valor]); return this; }

  order(columna, { ascending }) { this.orden = [columna, ascending]; return this; }

  limit(n) { this.limite = n; return this; }

  filasFiltradas() {
    let filas = [...(this.tienda[this.tabla] || [])];
    for (const [tipo, columna, valor] of this.filtros) {
      if (tipo === "eq") filas = filas.filter((fila) => fila[columna] === valor);
      if (tipo === "gte") filas = filas.filter((fila) => fila[columna] >= valor);
      if (tipo === "lt") filas = filas.filter((fila) => fila[columna] < valor);
    }
    if (this.orden) {
      const [columna, ascendente] = this.orden;
      filas.sort((a, b) => (a[columna] < b[columna] ? -1 : a[columna] > b[columna] ? 1 : 0) * (ascendente ? 1 : -1));
    }
    if (this.limite !== null) filas = filas.slice(0, this.limite);
    return filas;
  }

  async maybeSingle() {
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  then(resolver, rechazar) {
    return Promise.resolve({ data: this.filasFiltradas(), error: null }).then(resolver, rechazar);
  }
}

class ClienteFalso {
  constructor(tienda) {
    this.tienda = tienda;
    this.consultas = 0;
    this.auth = {
      getUser: async (token) => (
        token === TOKEN_VALIDO
          ? { data: { user: { id: USUARIO_1 } }, error: null }
          : { data: { user: null }, error: { message: "invalid token" } }
      ),
    };
  }

  from(tabla) {
    this.consultas += 1;
    return new ConsultaFalsa(this.tienda, tabla);
  }
}

function tiendaInicial() {
  return {
    empresas: [
      { id: "emp-1", usuario_ref: USUARIO_1, rfc: RFC, razon_social: "Empresa Uno", created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_sesiones: [
      { id: SESION_ID, usuario_ref: USUARIO_1, rfc: RFC, nombre: "Cobranza enero", tipo: "sesion" },
    ],
    pagos_documentos: [],
    pagos_operaciones: [],
    pagos_complementos: [],
    libro_diario: [],
    pagos_borradores: [],
  };
}

function fakeRequest({ method = "GET", url = "/api/pagos/empresas", headers = {}, body = null } = {}) {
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
    writeHead(status, headers = {}) { this.status = status; Object.assign(this.headers, headers); },
    end(cuerpo = "") { this.body = String(cuerpo); },
  };
  return res;
}

async function llamar({ url, method = "GET", token = TOKEN_VALIDO, body = null, sinReset = false } = {}) {
  if (!sinReset) resetSharedRateLimiters();
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body });
  const response = fakeResponse();
  await handlePagos(request, response, ENV, { createClientImpl: () => cliente });
  // El 404 del despachador es texto plano ("No encontrado"), no
  // JSON: no se parsea.
  let json = null;
  try { json = JSON.parse(response.body || "{}"); } catch { json = null; }
  return { response, cliente, json };
}

const RUTAS_LECTURA = [
  { url: "/api/pagos/empresas", nombre: "empresas" },
  { url: `/api/pagos/sesiones?rfc=${RFC}`, nombre: "sesiones" },
  { url: `/api/pagos/detalle?rfc=${RFC}&sesion_id=${SESION_ID}`, nombre: "detalle" },
  { url: `/api/pagos/registro?rfc=${RFC}&sesion_id=${SESION_ID}`, nombre: "registro" },
  { url: `/api/pagos/resumen?rfc=${RFC}&sesion_id=${SESION_ID}`, nombre: "resumen" },
  { url: `/api/pagos/libro-diario?rfc=${RFC}&sesion_id=${SESION_ID}`, nombre: "libro-diario" },
  { url: `/api/pagos/borrador?rfc=${RFC}&sesion_id=${SESION_ID}`, nombre: "borrador" },
];

test("vercel.json: 9 funciones y una sola de pagos, con maxDuration 20", () => {
  const entradas = Object.keys(vercelJson.functions);
  assert.equal(entradas.length, 9, `funciones: ${entradas.join(", ")}`);
  const pagos = entradas.filter((entrada) => entrada.startsWith("api/pagos/"));
  assert.deepEqual(pagos, ["api/pagos/[...ruta].js"]);
  assert.equal(vercelJson.functions["api/pagos/[...ruta].js"].maxDuration, 20);
});

test("GET /api/pagos/empresas llega a su handler: 200 con solo los RFC del usuario", async () => {
  const { response, json } = await llamar({ url: "/api/pagos/empresas" });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.map((fila) => fila.rfc), [RFC]);
});

test("GET /api/pagos/sesiones llega a su handler: 200 con la sesión de ese RFC", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/sesiones?rfc=${RFC}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.map((fila) => fila.nombre), ["Cobranza enero"]);
});

test("POST /api/pagos/uploads llega a su handler: 400 del validador, no 404 ni 405", async () => {
  const { response, json } = await llamar({ url: "/api/pagos/uploads", method: "POST", body: {} });
  assert.equal(response.status, 400);
  assert.match(json.error, /El RFC es obligatorio/);
});

test("GET /api/pagos/detalle llega a su handler: 200 con lista vacía en sesión sin datos", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/detalle?rfc=${RFC}&sesion_id=${SESION_ID}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, []);
});

test("GET /api/pagos/registro llega a su handler: 200 con lista vacía en sesión sin datos", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/registro?rfc=${RFC}&sesion_id=${SESION_ID}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, []);
});

test("GET /api/pagos/resumen llega a su handler: 200 con el resumen en ceros en sesión sin datos", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/resumen?rfc=${RFC}&sesion_id=${SESION_ID}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, {
    complementos: 0,
    cfdiRelacionados: 0,
    operaciones: 0,
    documentos: 0,
    totalPagado: 0,
    totalPagadoPorMoneda: {},
    liquidados: 0,
    conSaldo: 0,
    duplicadosExcluidos: 0,
    distribucionPorFormaPago: [],
  });
});

test("GET /api/pagos/libro-diario llega a su handler: 200 con libro vacío y balanceado", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/libro-diario?rfc=${RFC}&sesion_id=${SESION_ID}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.asientos, []);
  assert.deepEqual(json.data.totales, { debe: 0, haber: 0 });
  assert.equal(json.data.balanceado, true);
  assert.equal(json.data.periodo, null);
});

test("GET /api/pagos/borrador llega a su handler: 200 con { data: null } sin borrador", async () => {
  const { response, json } = await llamar({ url: `/api/pagos/borrador?rfc=${RFC}&sesion_id=${SESION_ID}` });
  assert.equal(response.status, 200);
  assert.deepEqual(json, { data: null });
});

test("sin token, cada uno de los 8 paths responde 401: el despachador los enruta, no los rechaza él", async () => {
  const casos = [
    ...RUTAS_LECTURA.map((ruta) => ({ ...ruta, method: "GET" })),
    { url: "/api/pagos/uploads", nombre: "uploads", method: "POST", body: {} },
  ];
  for (const caso of casos) {
    const { response, json } = await llamar({ url: caso.url, method: caso.method, token: null, body: caso.body ?? null });
    assert.equal(response.status, 401, caso.nombre);
    assert.equal(json.data, undefined, caso.nombre);
  }
});

test("ruta desconocida bajo /api/pagos/* responde 404 sin tocar la base", async () => {
  const { response, cliente } = await llamar({ url: "/api/pagos/inexistente" });
  assert.equal(response.status, 404);
  assert.equal(response.body, "No encontrado");
  assert.equal(cliente.consultas, 0, "el 404 del despachador no consulta nada");
});

test("GET /api/pagos sin segmento responde 404", async () => {
  const { response, cliente } = await llamar({ url: "/api/pagos" });
  assert.equal(response.status, 404);
  assert.equal(cliente.consultas, 0);
});

test("ruta con más de un segmento bajo /api/pagos/* responde 404", async () => {
  const { response, cliente } = await llamar({ url: "/api/pagos/empresas/extra" });
  assert.equal(response.status, 404);
  assert.equal(cliente.consultas, 0);
});

test("método no admitido responde 405 del handler, no 404 del despachador", async () => {
  const casos = [
    { url: "/api/pagos/empresas", method: "PUT" },
    { url: "/api/pagos/sesiones", method: "DELETE" },
    { url: "/api/pagos/uploads", method: "GET" },
    { url: "/api/pagos/detalle", method: "POST" },
    { url: "/api/pagos/registro", method: "PUT" },
    { url: "/api/pagos/libro-diario", method: "POST" },
    { url: "/api/pagos/borrador", method: "DELETE" },
  ];
  for (const caso of casos) {
    const { response, json } = await llamar({ url: caso.url, method: caso.method });
    assert.equal(response.status, 405, `${caso.method} ${caso.url}`);
    assert.match(json.error, /Método no permitido/);
  }
});

test("OPTIONS llega al handler: 204 en /api/pagos/empresas", async () => {
  const { response } = await llamar({ url: "/api/pagos/empresas", method: "OPTIONS" });
  assert.equal(response.status, 204);
});

test("el límite de uploads sigue siendo el suyo: 10 POST agotan pagosUploads y empresas sigue en 200", async () => {
  resetSharedRateLimiters();
  for (let i = 0; i < 10; i++) {
    const intento = await llamar({ url: "/api/pagos/uploads", method: "POST", body: {}, sinReset: true });
    assert.equal(intento.response.status, 400, `ingesta ${i + 1}`);
  }
  const undecimo = await llamar({ url: "/api/pagos/uploads", method: "POST", body: {}, sinReset: true });
  assert.equal(undecimo.response.status, 429);
  const empresas = await llamar({ url: "/api/pagos/empresas", sinReset: true });
  assert.equal(empresas.response.status, 200, "agotar uploads no toca el bucket compartido");
});

test("el límite compartido sigue siendo el suyo: 60 GET agotan pagosEmpresas y uploads sigue en 400, no 429", async () => {
  resetSharedRateLimiters();
  for (let i = 0; i < 60; i++) {
    const intento = await llamar({ url: "/api/pagos/empresas", sinReset: true });
    assert.equal(intento.response.status, 200, `empresas ${i + 1}`);
  }
  const sexagesimaPrimera = await llamar({ url: "/api/pagos/empresas", sinReset: true });
  assert.equal(sexagesimaPrimera.response.status, 429);
  const subida = await llamar({ url: "/api/pagos/uploads", method: "POST", body: {}, sinReset: true });
  assert.equal(subida.response.status, 400, "agotar el bucket compartido no toca el de uploads");
});

test("el envoltorio catch-all api/pagos/[...ruta].js delega en el despachador", async () => {
  resetSharedRateLimiters();
  // El envoltorio no recibe env ni deps: usa process.env y el cliente
  // real. Sin configuración de Supabase, el handler responde 500
  // genérico; lo que fija este test es que la petición LLEGÓ al
  // handler de empresas a través del despachador (no 404). Se vacían
  // las dos variables solo durante la llamada para que el resultado
  // no dependa del entorno donde corren los tests. La importación
  // del envoltorio en la cabecera de este archivo ya fija que la
  // ruta del import es válida: si no lo fuera, este archivo ni
  // cargaría.
  const urlGuardada = process.env.SUPABASE_URL;
  const claveGuardada = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const request = fakeRequest({ url: "/api/pagos/empresas", headers: { authorization: `Bearer ${TOKEN_VALIDO}` } });
    const response = fakeResponse();
    await pagosHandler(request, response);
    assert.equal(response.status, 500);
    assert.match(JSON.parse(response.body).error, /No se pudo completar la operación/);
  } finally {
    if (urlGuardada !== undefined) process.env.SUPABASE_URL = urlGuardada;
    if (claveGuardada !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = claveGuardada;
  }
});
