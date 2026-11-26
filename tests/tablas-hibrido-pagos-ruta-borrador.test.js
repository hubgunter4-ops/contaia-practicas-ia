// Fase 3, Paso 18 — Test de ruta GET y PUT /api/pagos/borrador.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que las rutas de empresas, sesiones, uploads, detalle,
// registro y libro-diario de los Pasos 12-17), así que no necesitan
// proyecto en vivo ni claves reales: la verificación contra NoraCFDI
// queda como paso manual pendiente con los comandos exactos en el
// PARCHE.
//
// Lo que fija este test:
// - PUT guarda el estado de trabajo de la sesión activa con un
//   upsert sobre la unicidad (usuario_ref, rfc, sesion_id): el
//   primer PUT crea una fila y el segundo actualiza la misma (sigue
//   habiendo una sola, con el mismo id y el mismo created_at, el
//   estado nuevo y `updated_at` estampado de nuevo). GET lo
//   recupera íntegro al abrir la sesión; sin borrador devuelve 200
//   con { data: null }, no un error.
// - `estado` debe ser un objeto plano: null, lista, texto, número
//   o booleano se rechazan con 400; un objeto vacío {} se guarda
//   (es el reset del borrador). El estado se guarda tal cual, con
//   tipos variados anidados.
// - La ruta exige la jerarquía completa: sin token 401, sin RFC o
//   sin sesión 400, con una sesión de otro RFC o de otro usuario
//   400, y ningún dato en todos los casos; no se guarda ningún
//   borrador sin sesión activa. Dos sesiones del mismo RFC y dos
//   RFC del mismo usuario no se mezclan.
// - El usuario dueño lo fija el servidor desde el token: un
//   `usuario_ref` declarado por el cliente en el cuerpo se ignora.
// - El cuerpo tiene tope propio (256 KB): por encima responde 413.
// - Solo GET y PUT: POST y DELETE responden 405; OPTIONS 204.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// El cliente falso imita una semántica de la base que los tests de
// rutas anteriores no necesitaban: el `upsert` con `onConflict`.
// Como en Postgres, si una fila coincide en las columnas del
// conflicto se actualiza en su sitio (conserva id y created_at) y
// si no, se inserta. Limitación conocida del falso (igual que en
// los pasos anteriores): su `select()` no proyecta columnas, así
// que la respuesta del test trae la fila entera guardada, incluido
// `usuario_ref`; en producción el cliente proyecta
// BORRADOR_COLUMNS. Los tests afirman sobre los campos que la ruta
// devuelve, no sobre la ausencia de los demás.
//
// Ninguna cifra del fixture aparece en este test: el borrador es
// estado de trabajo sintético, no datos del fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePagosBorrador, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const { validarEstadoBorrador } = __test;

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
const SESION_3 = "ses-3";

// Cliente Supabase falso en memoria: implementa solo la cadena que
// usa el manejador (from/select/eq/upsert/single/maybeSingle) y el
// getUser del token. El upsert aplica de verdad el UNIQUE de
// pagos_borradores (usuario_ref, rfc, sesion_id), así el
// "segundo PUT actualiza, no duplica" es conductual y no un error
// prefabricado.
class ConsultaFalsa {
  constructor(tienda, tabla) {
    this.tienda = tienda;
    this.tabla = tabla;
    this.filtros = [];
    this.orden = null;
    this.limite = null;
    this.columnas = "*";
    this.pendientes = null;
    this.pendientesUpsert = null;
  }

  select(columnas) { this.columnas = columnas; return this; }

  eq(columna, valor) { this.filtros.push([columna, valor, "eq"]); return this; }

  limit(n) { this.limite = n; return this; }

  insert(filas) {
    this.pendientes = Array.isArray(filas) ? filas : [filas];
    return this;
  }

  upsert(fila, opciones = {}) {
    this.pendientesUpsert = { fila, onConflict: opciones.onConflict || "" };
    return this;
  }

  filasFiltradas() {
    let filas = [...this.tienda[this.tabla]];
    for (const [columna, valor, tipo] of this.filtros) {
      filas = filas.filter((fila) => fila[columna] === valor);
    }
    if (this.limite !== null) filas = filas.slice(0, this.limite);
    return filas;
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
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  async single() {
    if (this.pendientesUpsert) {
      // .single() devuelve la fila, no la lista: igual que el
      // cliente real tras un upsert con .select().single().
      const resultado = this.aplicarUpsert();
      return { data: resultado.data[0] ?? null, error: resultado.error };
    }
    if (this.pendientes) {
      return { data: this.pendientes[0] ?? null, error: null };
    }
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  then(resolver, rechazar) {
    if (this.pendientesUpsert) {
      return Promise.resolve(this.aplicarUpsert()).then(resolver, rechazar);
    }
    return Promise.resolve({ data: this.filasFiltradas(), error: null }).then(resolver, rechazar);
  }
}

class ClienteFalso {
  constructor(tienda, url, clave) {
    this.tienda = tienda;
    this.url = url;
    this.clave = clave;
    this.auth = {
      getUser: async (token) => (
        token === TOKEN_VALIDO
          ? { data: { user: { id: USUARIO_1 } }, error: null }
          : { data: { user: null }, error: { message: "invalid token" } }
      ),
    };
  }

  from(tabla) {
    return new ConsultaFalsa(this.tienda, tabla);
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
      { id: SESION_3, usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: RFC_1, nombre: "Cobranza febrero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-5", usuario_ref: USUARIO_2, empresa_id: "emp-3", rfc: "CCCC010101CCC", nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      // Misma RFC que el usuario 1 pero de otro usuario: la jerarquía
      // la debe rechazar aunque el RFC exista, porque la sesión no es
      // de quien pide.
      { id: "ses-9", usuario_ref: USUARIO_2, empresa_id: "emp-1", rfc: RFC_1, nombre: "Sesión ajena", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_borradores: [],
  };
}

function fakeRequest({ method = "GET", url = "/api/pagos/borrador", headers = {}, body = null } = {}) {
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

async function llamarRuta({ tienda, method = "GET", url, token = TOKEN_VALIDO, body = null, sinReset = false } = {}) {
  if (!sinReset) resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body });
  const response = fakeResponse();
  await handlePagosBorrador(request, response, ENV, { createClientImpl: () => cliente });
  return { response, cliente, json: JSON.parse(response.body || "{}") };
}

function cuerpoBorrador({ rfc = RFC_1, sesionId = SESION_1, estado } = {}) {
  const body = {};
  if (rfc !== null) body.rfc = rfc;
  if (sesionId !== null) body.sesion_id = sesionId;
  if (estado !== undefined) body.estado = estado;
  return body;
}

const URL_BORRADOR = `/api/pagos/borrador?rfc=${RFC_1}&sesion_id=${SESION_1}`;

// Los validadores puros.
test("validarEstadoBorrador acepta un objeto plano, incluido {} y anidado", () => {
  assert.deepEqual(validarEstadoBorrador({}), {});
  assert.deepEqual(validarEstadoBorrador({ pestana: "detalle", filtro: "con saldo", validacionesActivas: { V1: true, V2: false }, copia: null }), { pestana: "detalle", filtro: "con saldo", validacionesActivas: { V1: true, V2: false }, copia: null });
});

test("validarEstadoBorrador rechaza null, lista, texto, número y booleano con 400", () => {
  for (const invalido of [null, undefined, [], ["detalle"], "detalle", 5, true]) {
    assert.throws(() => validarEstadoBorrador(invalido), (error) => error.status === 400, String(invalido));
  }
});

// La ruta.
test("GET /api/pagos/borrador sin borrador devuelve 200 con { data: null }, no un error", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: URL_BORRADOR });
  assert.equal(response.status, 200);
  assert.deepEqual(json, { data: null });
});

test("PUT /api/pagos/borrador crea el borrador: 200, estado íntegro y updated_at estampado", async () => {
  const tienda = tiendaInicial();
  const estado = { pestana: "detalle", filtro: "con saldo", validacionesActivas: { V1: true, V2: false } };
  const { response, json } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado }) });
  assert.equal(response.status, 200);
  assert.equal(json.data.rfc, RFC_1);
  assert.equal(json.data.sesion_id, SESION_1);
  assert.deepEqual(json.data.estado, estado);
  assert.equal(typeof json.data.updated_at, "string");
  assert.match(json.data.updated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  assert.equal(typeof json.data.created_at, "string");
  assert.equal(tienda.pagos_borradores.length, 1);
});

test("PUT segunda vez actualiza la misma fila: sigue una sola, mismo id, estado nuevo", async () => {
  const tienda = tiendaInicial();
  const primero = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: { pestana: "detalle" } }) });
  assert.equal(primero.response.status, 200);
  const segundo = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: { pestana: "registro", filtro: "todas" } }) });
  assert.equal(segundo.response.status, 200);
  assert.equal(tienda.pagos_borradores.length, 1);
  assert.equal(segundo.json.data.id, primero.json.data.id);
  assert.equal(segundo.json.data.created_at, primero.json.data.created_at);
  assert.deepEqual(segundo.json.data.estado, { pestana: "registro", filtro: "todas" });
  assert.ok(segundo.json.data.updated_at >= primero.json.data.updated_at, "updated_at se estampa en cada guardado");
});

test("PUT con estado {} se guarda: el borrador vacío es el reset", async () => {
  const tienda = tiendaInicial();
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: { pestana: "detalle" } }) });
  const { response, json } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: {} }) });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.estado, {});
  assert.equal(tienda.pagos_borradores.length, 1);
});

test("PUT guarda el estado tal cual, con tipos variados anidados", async () => {
  const tienda = tiendaInicial();
  const estado = { pestana: "registro", conteos: { liquidadas: 7, conSaldo: 3 }, montos: [123.45, 678.9], activo: true, nota: null };
  const { response, json } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado }) });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.estado, estado);
  const leido = await llamarRuta({ tienda, url: URL_BORRADOR });
  assert.deepEqual(leido.json.data.estado, estado);
});

test("PUT sin estado o con estado no-objeto responde 400 y no guarda nada", async () => {
  const tienda = tiendaInicial();
  for (const estado of [undefined, null, [], "detalle", 5, true]) {
    const { response } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado }) });
    assert.equal(response.status, 400, `estado ${String(estado)} debe dar 400, dio ${response.status}`);
  }
  assert.equal(tienda.pagos_borradores.length, 0);
});

test("PUT sin RFC o sin sesión responde 400 y no guarda nada", async () => {
  const tienda = tiendaInicial();
  const sinRfc = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ rfc: null }) });
  assert.equal(sinRfc.response.status, 400);
  const sinSesion = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: null }) });
  assert.equal(sinSesion.response.status, 400);
  const sesionVacia = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: "   " }) });
  assert.equal(sesionVacia.response.status, 400);
  assert.equal(tienda.pagos_borradores.length, 0);
});

test("PUT sin token o con token inválido responde 401 y no guarda nada", async () => {
  const tienda = tiendaInicial();
  const sinToken = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({}), token: null });
  assert.equal(sinToken.response.status, 401);
  const tokenMalo = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({}), token: "token-invalido" });
  assert.equal(tokenMalo.response.status, 401);
  assert.equal(tienda.pagos_borradores.length, 0);
});

test("PUT con sesión de otro RFC o de otro usuario responde 400 y no guarda nada", async () => {
  const tienda = tiendaInicial();
  // ses-2 es del mismo usuario pero de RFC_2: pedirla con RFC_1 rompe la cadena.
  const otroRfc = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: "ses-2" }) });
  assert.equal(otroRfc.response.status, 400);
  // ses-9 es de otro usuario aunque lleve RFC_1.
  const otroUsuario = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: "ses-9" }) });
  assert.equal(otroUsuario.response.status, 400);
  // RFC que no existe para este usuario.
  const rfcInexistente = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ rfc: "ZZZ010101ZZZ" }) });
  assert.equal(rfcInexistente.response.status, 400);
  assert.equal(tienda.pagos_borradores.length, 0);
});

test("PUT ignora usuario_ref declarado por el cliente: la fila queda con el usuario del token", async () => {
  const tienda = tiendaInicial();
  const body = cuerpoBorrador({ estado: { pestana: "detalle" } });
  body.usuario_ref = "usuario-ajeno";
  const { response } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body });
  assert.equal(response.status, 200);
  assert.equal(tienda.pagos_borradores.length, 1);
  assert.equal(tienda.pagos_borradores[0].usuario_ref, USUARIO_1);
});

test("GET devuelve el borrador guardado íntegro al abrir la sesión", async () => {
  const tienda = tiendaInicial();
  const estado = { pestana: "registro", filtro: "liquidadas", validacionesActivas: { V3: false } };
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado }) });
  const { response, json } = await llamarRuta({ tienda, url: URL_BORRADOR });
  assert.equal(response.status, 200);
  assert.equal(json.data.sesion_id, SESION_1);
  assert.deepEqual(json.data.estado, estado);
});

test("Dos sesiones del mismo RFC no se mezclan: cada una ve solo su borrador", async () => {
  const tienda = tiendaInicial();
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: SESION_1, estado: { pestana: "detalle" } }) });
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ sesionId: SESION_3, estado: { pestana: "registro" } }) });
  assert.equal(tienda.pagos_borradores.length, 2);
  const primera = await llamarRuta({ tienda, url: URL_BORRADOR });
  assert.deepEqual(primera.json.data.estado, { pestana: "detalle" });
  const tercera = await llamarRuta({ tienda, url: `/api/pagos/borrador?rfc=${RFC_1}&sesion_id=${SESION_3}` });
  assert.deepEqual(tercera.json.data.estado, { pestana: "registro" });
});

test("Dos RFC del mismo usuario no se mezclan", async () => {
  const tienda = tiendaInicial();
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ rfc: RFC_1, sesionId: SESION_1, estado: { pestana: "detalle" } }) });
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ rfc: RFC_2, sesionId: "ses-2", estado: { pestana: "registro" } }) });
  assert.equal(tienda.pagos_borradores.length, 2);
  const segundoRfc = await llamarRuta({ tienda, url: `/api/pagos/borrador?rfc=${RFC_2}&sesion_id=ses-2` });
  assert.deepEqual(segundoRfc.json.data.estado, { pestana: "registro" });
  assert.equal(segundoRfc.json.data.rfc, RFC_2);
});

test("GET exige la jerarquía completa y no devuelve nada sin ella", async () => {
  const tienda = tiendaInicial();
  await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: { pestana: "detalle" } }) });
  const sinRfc = await llamarRuta({ tienda, url: `/api/pagos/borrador?sesion_id=${SESION_1}` });
  assert.equal(sinRfc.response.status, 400);
  const sinSesion = await llamarRuta({ tienda, url: `/api/pagos/borrador?rfc=${RFC_1}` });
  assert.equal(sinSesion.response.status, 400);
  const sinToken = await llamarRuta({ tienda, url: URL_BORRADOR, token: null });
  assert.equal(sinToken.response.status, 401);
  // Sesión ajena (de otro usuario) aunque el RFC exista.
  const ajena = await llamarRuta({ tienda, url: `/api/pagos/borrador?rfc=${RFC_1}&sesion_id=ses-9` });
  assert.equal(ajena.response.status, 400);
});

test("PUT con cuerpo mayor que el tope responde 413 y no guarda nada", async () => {
  const tienda = tiendaInicial();
  const estado = { relleno: "x".repeat(300_000) };
  const { response } = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado }) });
  assert.equal(response.status, 413);
  assert.equal(tienda.pagos_borradores.length, 0);
});

test("POST y DELETE a /api/pagos/borrador responden 405; OPTIONS responde 204", async () => {
  const tienda = tiendaInicial();
  const post = await llamarRuta({ tienda, method: "POST", url: "/api/pagos/borrador", body: cuerpoBorrador({}) });
  assert.equal(post.response.status, 405);
  const borrado = await llamarRuta({ tienda, method: "DELETE", url: URL_BORRADOR });
  assert.equal(borrado.response.status, 405);
  const options = await llamarRuta({ tienda, method: "OPTIONS", url: URL_BORRADOR });
  assert.equal(options.response.status, 204);
});

test("la clave de servicio nunca aparece en ninguna respuesta del borrador", async () => {
  const tienda = tiendaInicial();
  const guardado = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: { pestana: "detalle" } }) });
  assert.equal(guardado.response.status, 200);
  assert.ok(!guardado.response.body.includes(CLAVE_FALSA), "la respuesta del PUT no debe llevar la clave");
  const leido = await llamarRuta({ tienda, url: URL_BORRADOR });
  assert.ok(!leido.response.body.includes(CLAVE_FALSA), "la respuesta del GET no debe llevar la clave");
  const sinBorrador = await llamarRuta({ tienda, url: `/api/pagos/borrador?rfc=${RFC_2}&sesion_id=ses-2` });
  assert.ok(!sinBorrador.response.body.includes(CLAVE_FALSA), "la respuesta sin borrador no debe llevar la clave");
  const error = await llamarRuta({ tienda, method: "PUT", url: "/api/pagos/borrador", body: cuerpoBorrador({ estado: null }) });
  assert.equal(error.response.status, 400);
  assert.ok(!error.response.body.includes(CLAVE_FALSA), "la respuesta de error no debe llevar la clave");
});
