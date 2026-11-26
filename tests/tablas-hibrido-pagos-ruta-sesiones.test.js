// Fase 3, Paso 13 — Test de ruta GET y POST /api/pagos/sesiones.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que /api/tools y que la ruta de empresas del Paso 12), así
// que no necesitan proyecto en vivo ni claves reales: la verificación
// contra NoraCFDI queda como paso manual pendiente con los comandos
// exactos en el PARCHE.
//
// Lo que fija este test:
// - GET exige usuario (token) y RFC: sin token 401, sin RFC 400 y
//   ningún dato en ambos casos; con un RFC que no existe para ese
//   usuario, 400 y ningún dato.
// - GET devuelve solo las sesiones de ese usuario y ese RFC,
//   ordenadas por nombre (sesiones y clasificaciones, sin filtrar
//   por tipo).
// - POST crea una sesión con nombre y tipo, validando la cadena
//   usuario-RFC (el RFC debe existir en empresas para ese usuario)
//   y la unicidad del nombre dentro de ese RFC: el mismo nombre en
//   otro RFC funciona; repetido en el mismo RFC falla con mensaje
//   claro. La unicidad no distingue caja (Fase 2, Paso 5): el
//   UNIQUE de la base sí distingue, así que la ruta comprueba antes
//   de insertar.
// - La sesión recién creada nace vacía: la ruta no copia datos,
//   borrador ni asientos de ninguna otra (las tablas hijas quedan
//   vacías) y estampa empresa_id desde la jerarquía, sin que el
//   cliente lo declare.
// - No se renombra ni se borra ninguna sesión (PUT/DELETE/PATCH
//   responden 405).
// - La identidad del usuario dueño la fija el servidor desde el
//   token: el cliente no puede declararla ni falsificarla.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// Los nombres y RFC de prueba son genéricos y anonimizados (AAA y
// compañía, como en los tests de alcance): ninguna cifra de la
// fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePagosSesiones, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const {
  validarJerarquiaPagos,
  normalizarNombreSesionPagos,
  normalizarTipoSesionPagos,
  normalizarDescripcionSesionPagos,
  errorMessage,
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

// Cliente Supabase falso en memoria: implementa solo la cadena que
// usa el manejador (from/select/eq/order/limit/insert/single/
// maybeSingle) y el getUser del token. El insert aplica de verdad
// los UNIQUE (empresas y pagos_sesiones), así los rechazos por
// duplicado son conductuales y no errores prefabricados.
class ConsultaFalsa {
  constructor(tienda, tabla) {
    this.tienda = tienda;
    this.tabla = tabla;
    this.filtros = [];
    this.orden = null;
    this.limite = null;
    this.columnas = "*";
    this.pendientes = null;
  }

  select(columnas) { this.columnas = columnas; return this; }

  eq(columna, valor) { this.filtros.push([columna, valor]); return this; }

  order(columna, { ascending }) { this.orden = [columna, ascending]; return this; }

  limit(n) { this.limite = n; return this; }

  insert(filas) {
    this.pendientes = Array.isArray(filas) ? filas : [filas];
    return this;
  }

  filasFiltradas() {
    let filas = [...this.tienda[this.tabla]];
    for (const [columna, valor] of this.filtros) filas = filas.filter((fila) => fila[columna] === valor);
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

  async single() {
    if (this.pendientes) {
      for (const fila of this.pendientes) {
        if (this.tabla === "empresas") {
          const duplicado = this.tienda[this.tabla].some(
            (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc,
          );
          if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "empresas_usuario_rfc_unique"' } };
        }
        if (this.tabla === "pagos_sesiones") {
          const duplicado = this.tienda[this.tabla].some(
            (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc && existente.nombre === fila.nombre,
          );
          if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "pagos_sesiones_usuario_rfc_nombre_unique"' } };
        }
      }
      const creadas = this.pendientes.map((fila, i) => ({
        id: `id-falso-${this.tienda[this.tabla].length + i + 1}`,
        ...fila,
        created_at: "2026-11-25T00:00:00.000Z",
      }));
      this.tienda[this.tabla].push(...creadas);
      return { data: creadas[0], error: null };
    }
    const filas = this.filasFiltradas();
    return { data: filas[0] ?? null, error: null };
  }

  then(resolver, rechazar) {
    // Await directo sobre la consulta (listado): devuelve todas las
    // filas filtradas, no una sola. maybeSingle/single son los que
    // resuelven una sola fila.
    return Promise.resolve({ data: this.filasFiltradas(), error: null }).then(resolver, rechazar);
  }
}

class ClienteFalso {
  constructor(tienda, url, clave) {
    this.tienda = tienda;
    this.url = url;
    this.clave = clave;
    this.inserts = 0;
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
    empresas: [
      { id: "emp-1", usuario_ref: USUARIO_1, rfc: "AAA010101AAA", razon_social: "Empresa Uno", created_at: "2026-11-25T00:00:00.000Z" },
      { id: "emp-2", usuario_ref: USUARIO_1, rfc: "BBBB010101BBB", razon_social: "Empresa Dos", created_at: "2026-11-25T00:00:00.000Z" },
      { id: "emp-3", usuario_ref: USUARIO_2, rfc: "CCCC010101CCC", razon_social: "Empresa de otro usuario", created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_sesiones: [
      { id: "ses-1", usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-2", usuario_ref: USUARIO_1, empresa_id: "emp-2", rfc: "BBBB010101BBB", nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-3", usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: "AAA010101AAA", nombre: "Cobranza febrero", tipo: "clasificacion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-4", usuario_ref: USUARIO_1, empresa_id: "emp-1", rfc: "AAA010101AAA", nombre: "Archivo 2025", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
      { id: "ses-5", usuario_ref: USUARIO_2, empresa_id: "emp-3", rfc: "CCCC010101CCC", nombre: "Cobranza enero", tipo: "sesion", descripcion: null, created_at: "2026-11-25T00:00:00.000Z" },
    ],
    pagos_uploads: [],
    pagos_complementos: [],
    pagos_operaciones: [],
    pagos_documentos: [],
    libro_diario: [],
    pagos_borradores: [],
  };
}

// Tienda sin sesiones, para la verificación del plan (crear el mismo
// nombre en dos RFC distintos) y para comprobar que la sesión nace
// vacía sin heredar nada.
function tiendaSinSesiones() {
  const tienda = tiendaInicial();
  tienda.pagos_sesiones = [];
  return tienda;
}

function fakeRequest({ method = "GET", url = "/api/pagos/sesiones", headers = {}, body = null } = {}) {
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

async function llamar({ tienda, env = ENV, method = "GET", url = "/api/pagos/sesiones", token = TOKEN_VALIDO, body = null } = {}) {
  resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body });
  const response = fakeResponse();
  await handlePagosSesiones(request, response, env, { createClientImpl: () => cliente });
  return { response, cliente, json: JSON.parse(response.body || "{}") };
}

test("GET sin token responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=AAA010101AAA", token: null });
  assert.equal(response.status, 401);
  assert.equal(typeof json.error, "string");
  assert.equal(json.data, undefined, "sin nivel de usuario no hay datos");
});

test("GET con token inválido responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=AAA010101AAA", token: "token-roto" });
  assert.equal(response.status, 401);
  assert.match(json.error, /Sesión no válida/);
  assert.equal(json.data, undefined);
});

test("GET sin RFC responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda });
  assert.equal(response.status, 400);
  assert.match(json.error, /RFC es obligatorio/);
  assert.equal(json.data, undefined, "sin RFC no se lista nada");
});

test("GET con RFC de formato inválido responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=ABC123" });
  assert.equal(response.status, 400);
  assert.match(json.error, /formato válido/);
  assert.equal(json.data, undefined);
});

test("GET con un RFC que no existe para ese usuario responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=CCCC010101CCC" });
  assert.equal(response.status, 400);
  assert.match(json.error, /no existe para este usuario/);
  assert.equal(json.data, undefined);
});

test("GET devuelve solo las sesiones de ese usuario y ese RFC, ordenadas por nombre", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=AAA010101AAA" });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.map((fila) => fila.nombre), ["Archivo 2025", "Cobranza enero", "Cobranza febrero"]);
  assert.equal(json.data.some((fila) => fila.tipo === "clasificacion"), true, "las clasificaciones también se listan");
  assert.equal(json.data.every((fila) => fila.rfc === "AAA010101AAA"), true);
  assert.equal(json.data.some((fila) => fila.id === "ses-2"), false, "la sesión del otro RFC no se ve");
  assert.equal(json.data.some((fila) => fila.id === "ses-5"), false, "la sesión del otro usuario no se ve");
  assert.equal(json.data[0].tipo, "sesion");
});

test("GET normaliza el RFC en minúsculas a mayúsculas", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=aaa010101aaa" });
  assert.equal(response.status, 200);
  assert.equal(json.data.length, 3);
});

test("GET de un usuario sin sesiones en ese RFC devuelve lista vacía, no un error", async () => {
  const tienda = tiendaSinSesiones();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=AAA010101AAA" });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, []);
});

test("GET sin configuración de Supabase responde 500 genérico, sin detalles ni claves", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, url: "/api/pagos/sesiones?rfc=AAA010101AAA", env: { SUPABASE_URL: ENV.SUPABASE_URL } });
  assert.equal(response.status, 500);
  assert.equal(typeof json.error, "string");
  assert.equal(response.body.includes(CLAVE_FALSA), false);
  assert.equal(response.body.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("POST crea \"Cobranza enero\" en dos RFC distintos: funciona en ambos", async () => {
  const tienda = tiendaSinSesiones();
  for (const rfc of ["AAA010101AAA", "BBBB010101BBB"]) {
    const { response, json } = await llamar({
      tienda, method: "POST", body: { rfc, nombre: "Cobranza enero", tipo: "sesion" },
    });
    assert.equal(response.status, 201, rfc);
    assert.equal(json.data.nombre, "Cobranza enero", rfc);
    assert.equal(json.data.rfc, rfc, rfc);
    assert.equal(json.data.tipo, "sesion", rfc);
    assert.equal(json.data.descripcion, null, rfc);
  }
  assert.equal(tienda.pagos_sesiones.length, 2, "el mismo nombre vive una vez por RFC");
  assert.notEqual(tienda.pagos_sesiones[0].id, tienda.pagos_sesiones[1].id);
});

test("POST crea la sesión vacía y activa: no copia datos, borrador ni asientos de ninguna otra", async () => {
  const tienda = tiendaSinSesiones();
  const { response, json, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion" },
  });
  assert.equal(response.status, 201);
  assert.equal(cliente.inserts, 1, "solo se inserta la fila de la sesión");
  const guardada = tienda.pagos_sesiones.find((fila) => fila.nombre === "Cobranza enero");
  assert.equal(guardada?.usuario_ref, USUARIO_1, "el usuario lo estampa el servidor, no el cuerpo");
  assert.equal(guardada?.empresa_id, "emp-1", "la empresa se resuelve desde la jerarquía, no se declara");
  assert.equal(guardada?.rfc, "AAA010101AAA");
  for (const tabla of ["pagos_uploads", "pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario", "pagos_borradores"]) {
    assert.equal(tienda[tabla].length, 0, `${tabla} sigue vacía: la sesión nace sin heredar nada`);
  }
});

test("POST con el nombre repetido en el mismo RFC responde 409 con mensaje claro", async () => {
  const tienda = tiendaInicial();
  const { response, json, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion" },
  });
  assert.equal(response.status, 409);
  assert.match(json.error, /Ya existe una sesión con ese nombre/);
  assert.equal(tienda.pagos_sesiones.length, 5, "el duplicado no dejó fila");
  assert.equal(cliente.inserts, 0, "la unicidad se comprueba antes de insertar");
});

test("POST con el nombre repetido sin distinguir caja responde 409: el UNIQUE de la base distingue caja, la ruta no", async () => {
  const tienda = tiendaInicial();
  for (const nombre of ["COBRANZA ENERO", "cobranza enero", "  Cobranza enero  "]) {
    const { response, json, cliente } = await llamar({
      tienda, method: "POST", body: { rfc: "AAA010101AAA", nombre, tipo: "sesion" },
    });
    assert.equal(response.status, 409, JSON.stringify(nombre));
    assert.match(json.error, /Ya existe una sesión con ese nombre/, JSON.stringify(nombre));
    assert.equal(cliente.inserts, 0, JSON.stringify(nombre));
  }
  assert.equal(tienda.pagos_sesiones.length, 5);
});

test("POST con nombre vacío o sin nombre se rechaza con mensaje claro y sin insertar", async () => {
  const tienda = tiendaSinSesiones();
  for (const body of [
    { rfc: "AAA010101AAA", nombre: "   ", tipo: "sesion" },
    { rfc: "AAA010101AAA", tipo: "sesion" },
    { rfc: "AAA010101AAA", nombre: 42, tipo: "sesion" },
  ]) {
    const { response, cliente } = await llamar({ tienda, method: "POST", body });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(cliente.inserts, 0, JSON.stringify(body));
  }
  assert.equal(tienda.pagos_sesiones.length, 0);
});

test("POST sin RFC, con RFC inválido o con RFC que no existe para ese usuario se rechaza sin insertar", async () => {
  const tienda = tiendaSinSesiones();
  for (const body of [
    { nombre: "Cobranza enero", tipo: "sesion" },
    { rfc: "ABC123", nombre: "Cobranza enero", tipo: "sesion" },
    { rfc: "CCCC010101CCC", nombre: "Cobranza enero", tipo: "sesion" },
  ]) {
    const { response, cliente } = await llamar({ tienda, method: "POST", body });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(cliente.inserts, 0, JSON.stringify(body));
  }
  assert.equal(tienda.pagos_sesiones.length, 0);
});

test("POST normaliza el RFC en minúsculas y recorta el nombre", async () => {
  const tienda = tiendaSinSesiones();
  const { response, json } = await llamar({
    tienda, method: "POST", body: { rfc: "aaa010101aaa", nombre: "  Cobranza marzo  ", tipo: "sesion" },
  });
  assert.equal(response.status, 201);
  assert.equal(json.data.rfc, "AAA010101AAA");
  assert.equal(json.data.nombre, "Cobranza marzo");
});

test("POST con tipo clasificacion la crea como clasificación; sin tipo o con tipo inválido, como sesión", async () => {
  // La regla es la del cliente (Fase 2, Paso 5, crearSesionPagos):
  // todo lo que no es "clasificacion" es "sesion".
  const tienda = tiendaSinSesiones();
  const casos = [
    [{ rfc: "AAA010101AAA", nombre: "Una clasificación", tipo: "clasificacion" }, "clasificacion"],
    [{ rfc: "AAA010101AAA", nombre: "Sin tipo" }, "sesion"],
    [{ rfc: "AAA010101AAA", nombre: "Tipo roto", tipo: "otro" }, "sesion"],
  ];
  for (const [body, esperado] of casos) {
    const { response, json } = await llamar({ tienda, method: "POST", body });
    assert.equal(response.status, 201, JSON.stringify(body));
    assert.equal(json.data.tipo, esperado, JSON.stringify(body));
  }
  assert.equal(tienda.pagos_sesiones.length, 3);
});

test("POST guarda la descripción recortada y la deja en null cuando no viene", async () => {
  const tienda = tiendaSinSesiones();
  const { response, json } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AAA", nombre: "Con nota", tipo: "sesion", descripcion: "  Cobranza de enero  " },
  });
  assert.equal(response.status, 201);
  assert.equal(json.data.descripcion, "Cobranza de enero");
  const { json: jsonSinNota } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AAA", nombre: "Sin nota", tipo: "sesion" },
  });
  assert.equal(jsonSinNota.data.descripcion, null);
});

test("POST sin token responde 401 y no inserta nada", async () => {
  const tienda = tiendaSinSesiones();
  const { response, cliente } = await llamar({
    tienda, method: "POST", token: null, body: { rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion" },
  });
  assert.equal(response.status, 401);
  assert.equal(cliente.inserts, 0);
});

test("POST con JSON inválido responde 400", async () => {
  const tienda = tiendaSinSesiones();
  const { response } = await llamar({ tienda, method: "POST", body: "{no-json" });
  assert.equal(response.status, 400);
});

test("PUT y DELETE responden 405: en esta fase no se renombra ni se borra ninguna sesión", async () => {
  const tienda = tiendaInicial();
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const { response } = await llamar({ tienda, method, url: "/api/pagos/sesiones?rfc=AAA010101AAA", token: null });
    assert.equal(response.status, 405, method);
  }
});

test("ninguna respuesta contiene la clave de servicio", async () => {
  const tienda = tiendaSinSesiones();
  for (const args of [
    { url: "/api/pagos/sesiones?rfc=AAA010101AAA" },
    { method: "POST", body: { rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion" } },
    { method: "POST", body: { rfc: "MAL", nombre: "Cobranza enero" } },
  ]) {
    const { response } = await llamar({ tienda, ...args });
    assert.equal(response.body.includes(CLAVE_FALSA), false);
  }
});

// Los normalizadores puros, igual que en el cliente (Fase 2, Paso 5).
test("normalizarNombreSesionPagos recorta y rechaza el vacío y lo que no es texto", () => {
  assert.equal(normalizarNombreSesionPagos("  Cobranza enero  "), "Cobranza enero");
  assert.throws(() => normalizarNombreSesionPagos("   "), (error) => error.status === 400 && /Escribe un nombre/.test(error.message));
  assert.throws(() => normalizarNombreSesionPagos(42), (error) => error.status === 400);
  assert.throws(() => normalizarNombreSesionPagos(null), (error) => error.status === 400);
});

test("normalizarTipoSesionPagos deja clasificacion y convierte todo lo demás en sesion", () => {
  assert.equal(normalizarTipoSesionPagos("clasificacion"), "clasificacion");
  assert.equal(normalizarTipoSesionPagos("sesion"), "sesion");
  assert.equal(normalizarTipoSesionPagos(undefined), "sesion");
  assert.equal(normalizarTipoSesionPagos("otro"), "sesion");
  assert.equal(normalizarTipoSesionPagos("CLASIFICACION"), "sesion", "el tipo se compara exacto, sin caja");
});

test("normalizarDescripcionSesionPagos deja null lo ausente o vacío y rechaza lo que no es texto o es demasiado largo", () => {
  assert.equal(normalizarDescripcionSesionPagos(undefined), null);
  assert.equal(normalizarDescripcionSesionPagos(null), null);
  assert.equal(normalizarDescripcionSesionPagos(""), null);
  assert.equal(normalizarDescripcionSesionPagos("  Nota  "), "Nota");
  assert.throws(() => normalizarDescripcionSesionPagos(42), (error) => error.status === 400);
  assert.throws(() => normalizarDescripcionSesionPagos("x".repeat(1001)), (error) => error.status === 400);
});

// El ayudante de jerarquía devuelve el id de la empresa: la ruta de
// sesiones lo estampa sin una segunda consulta.
test("validarJerarquiaPagos devuelve empresaId para el RFC y null sin RFC", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const conRfc = await validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "AAA010101AAA" });
  assert.equal(conRfc.empresaId, "emp-1");
  assert.equal(conRfc.rfc, "AAA010101AAA");
  const sinRfc = await validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1 });
  assert.equal(sinRfc.empresaId, null);
  assert.equal(sinRfc.rfc, null);
});

// La traducción del 23505 depende del contexto: el mensaje de
// sesiones habla de nombre, el de empresas de RFC.
test("errorMessage traduce el 23505 según el contexto", () => {
  assert.match(errorMessage({ code: "23505" }, "sesion"), /Ya existe una sesión con ese nombre/);
  assert.match(errorMessage({ code: "23505" }, "empresa"), /Ya existe un RFC/);
  assert.match(errorMessage({ code: "23505" }), /Ya existe un RFC/, "sin contexto, el de empresas (comportamiento del Paso 12)");
  assert.equal(errorMessage({ code: "23514" }, "sesion"), "Los datos no cumplen las reglas de validación.");
  assert.equal(errorMessage({ code: "23503" }, "sesion"), "La referencia indicada no existe.");
  assert.equal(errorMessage({ code: "XXXXX" }, "sesion"), "No se pudo completar la operación.");
});
