// Fase 3, Paso 12 — Test de ruta GET y POST /api/pagos/empresas.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que /api/tools), así que no necesitan proyecto en vivo ni
// claves reales: la verificación contra NoraCFDI queda como paso
// manual pendiente con los comandos exactos en el PARCHE.
//
// Lo que fija este test:
// - Sin sesión válida no hay datos: 401 sin token y con token
//   inválido, y el listado nunca mezcla RFC de otro usuario.
// - El RFC se valida en servidor ANTES de tocar la base, con el
//   mismo patrón que el CHECK de la migración (12 o 13 caracteres,
//   3 alfanuméricos al final, no 2): el formato inválido se rechaza
//   con mensaje claro y sin insertar nada; el repetido se rechaza
//   por UNIQUE traducido a mensaje claro.
// - La identidad del usuario dueño la fija el servidor desde el
//   token: el cliente no puede declararla ni falsificarla.
// - El ayudante de jerarquía (compartido por todas las rutas
//   /api/pagos/*) comprueba RFC y sesión bajo ese usuario y RFC.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// Los RFC de prueba son genéricos y anonimizados (AAA010101AAA y
// compañía, como en los tests de alcance): ninguna cifra de la
// fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handlePagosEmpresas, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const { validarRfcPagos, validarJerarquiaPagos } = __test;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = "supabase/migrations/20261125120000_pagos.sql";
const sql = readFileSync(join(root, MIGRACION), "utf8");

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
// el UNIQUE(usuario_ref, rfc), así el rechazo por duplicado es
// conductual y no un error prefabricado.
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
        const duplicado = this.tienda[this.tabla].some(
          (existente) => existente.usuario_ref === fila.usuario_ref && existente.rfc === fila.rfc,
        );
        if (duplicado) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "empresas_usuario_rfc_unique"' } };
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
      { id: "ses-1", usuario_ref: USUARIO_1, rfc: "AAA010101AAA", nombre: "Cobranza enero", tipo: "sesion" },
      { id: "ses-2", usuario_ref: USUARIO_1, rfc: "BBBB010101BBB", nombre: "Cobranza enero", tipo: "sesion" },
    ],
  };
}

function fakeRequest({ method = "GET", headers = {}, body = null } = {}) {
  const chunks = body === null ? [] : [Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8")];
  return {
    method,
    url: "/api/pagos/empresas",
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

async function llamar({ tienda, env = ENV, method = "GET", token = TOKEN_VALIDO, body = null } = {}) {
  resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, headers, body });
  const response = fakeResponse();
  await handlePagosEmpresas(request, response, env, { createClientImpl: () => cliente });
  return { response, cliente, json: JSON.parse(response.body || "{}") };
}

test("GET sin token responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, token: null });
  assert.equal(response.status, 401);
  assert.equal(typeof json.error, "string");
  assert.equal(json.data, undefined, "sin nivel de usuario no hay datos");
});

test("GET con token inválido responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, token: "token-roto" });
  assert.equal(response.status, 401);
  assert.match(json.error, /Sesión no válida/);
  assert.equal(json.data, undefined);
});

test("GET devuelve solo los RFC del usuario del token, ordenados por RFC", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data.map((fila) => fila.rfc), ["AAA010101AAA", "BBBB010101BBB"]);
  assert.equal(json.data.some((fila) => fila.rfc === "CCCC010101CCC"), false, "el RFC del otro usuario no se ve");
  assert.equal(json.data[0].razon_social, "Empresa Uno");
});

test("GET de un usuario sin empresas devuelve lista vacía, no un error", async () => {
  const tienda = { empresas: [], pagos_sesiones: [] };
  const { response, json } = await llamar({ tienda });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, []);
});

test("GET sin configuración de Supabase responde 500 genérico, sin detalles ni claves", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, env: { SUPABASE_URL: ENV.SUPABASE_URL } });
  assert.equal(response.status, 500);
  assert.equal(typeof json.error, "string");
  assert.equal(response.body.includes(CLAVE_FALSA), false);
  assert.equal(response.body.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("POST con RFC válido registra la empresa del usuario del token", async () => {
  const tienda = tiendaInicial();
  const { response, json, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "XAXX010101000", razon_social: "Público en general" },
  });
  assert.equal(response.status, 201);
  assert.equal(json.data.rfc, "XAXX010101000");
  assert.equal(json.data.razon_social, "Público en general");
  assert.equal(cliente.inserts, 1);
  const guardada = tienda.empresas.find((fila) => fila.rfc === "XAXX010101000");
  assert.equal(guardada?.usuario_ref, USUARIO_1, "el usuario lo estampa el servidor, no el cuerpo");
});

test("POST normaliza el RFC en minúsculas a mayúsculas", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({
    tienda, method: "POST", body: { rfc: "xaxx010101000" },
  });
  assert.equal(response.status, 201);
  assert.equal(json.data.rfc, "XAXX010101000");
  assert.equal(json.data.razon_social, null, "razon_social es opcional");
});

test("POST con RFC inválido se rechaza con mensaje claro y sin tocar la base", async () => {
  const tienda = tiendaInicial();
  const { response, json, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "ABC123", razon_social: "Basura" },
  });
  assert.equal(response.status, 400);
  assert.match(json.error, /formato válido/);
  assert.equal(cliente.inserts, 0, "el formato se valida antes de insertar");
  assert.equal(tienda.empresas.length, 3);
});

test("POST con RFC de 11 caracteres se rechaza: el CHECK exige 3 al final, no 2", async () => {
  // La holgura del formulario de perfil (grupo final {2,3}) admite
  // RFC de 11 caracteres, pero el CHECK de la migración exige
  // exactamente 3: la ruta sigue a la base, no al formulario.
  const tienda = tiendaInicial();
  const { response, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AA" },
  });
  assert.equal(response.status, 400);
  assert.equal(cliente.inserts, 0);
});

test("POST con RFC de 14 caracteres y con patrón roto se rechaza sin insertar", async () => {
  const tienda = tiendaInicial();
  for (const rfc of ["AAAAA010101AAA", "AAA01010AAAA", "AAA010101AA!"]) {
    const { response, cliente } = await llamar({ tienda, method: "POST", body: { rfc } });
    assert.equal(response.status, 400, rfc);
    assert.equal(cliente.inserts, 0, rfc);
  }
  assert.equal(tienda.empresas.length, 3);
});

test("POST sin RFC se rechaza con mensaje claro y sin insertar", async () => {
  const tienda = tiendaInicial();
  const { response, cliente } = await llamar({ tienda, method: "POST", body: { razon_social: "Sin RFC" } });
  assert.equal(response.status, 400);
  assert.equal(cliente.inserts, 0);
});

test("POST con RFC repetido para el mismo usuario responde 409 con mensaje claro", async () => {
  const tienda = tiendaInicial();
  const { response, json, cliente } = await llamar({
    tienda, method: "POST", body: { rfc: "AAA010101AAA", razon_social: "Otra vez" },
  });
  assert.equal(response.status, 409);
  assert.match(json.error, /Ya existe un RFC/);
  assert.equal(tienda.empresas.length, 3, "el UNIQUE no dejó duplicado");
  assert.equal(cliente.inserts, 1, "el intento sí llegó a la base y fue la base quien lo rechazó");
});

test("POST sin token responde 401 y no inserta nada", async () => {
  const tienda = tiendaInicial();
  const { response, cliente } = await llamar({
    tienda, method: "POST", token: null, body: { rfc: "XAXX010101000" },
  });
  assert.equal(response.status, 401);
  assert.equal(cliente.inserts, 0);
});

test("POST con JSON inválido responde 400", async () => {
  const tienda = tiendaInicial();
  const { response } = await llamar({ tienda, method: "POST", body: "{no-json" });
  assert.equal(response.status, 400);
});

test("PUT y DELETE responden 405: en esta fase no se edita ni se borra ninguna empresa", async () => {
  const tienda = tiendaInicial();
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const { response } = await llamar({ tienda, method, token: null });
    assert.equal(response.status, 405, method);
  }
});

test("ninguna respuesta contiene la clave de servicio", async () => {
  const tienda = tiendaInicial();
  for (const args of [
    {},
    { method: "POST", body: { rfc: "XAXX010101000" } },
    { method: "POST", body: { rfc: "MAL" } },
  ]) {
    const { response } = await llamar({ tienda, ...args });
    assert.equal(response.body.includes(CLAVE_FALSA), false);
  }
});

// El ayudante de jerarquía que comparten todas las rutas /api/pagos/*.
test("validarJerarquiaPagos acepta el RFC que existe para ese usuario", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const jerarquia = await validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "aaa010101aaa" });
  // Paso 13: el ayudante devuelve también el id de la empresa, para
  // que las rutas que crean filas hijas lo estampen sin otra consulta.
  assert.deepEqual(jerarquia, { usuarioRef: USUARIO_1, rfc: "AAA010101AAA", sesionId: null, empresaId: "emp-1" });
});

test("validarJerarquiaPagos rechaza el RFC que no existe para ese usuario", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  await assert.rejects(
    validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "CCCC010101CCC" }),
    (error) => error.status === 400 && /no existe para este usuario/.test(error.message),
  );
});

test("validarJerarquiaPagos acepta la sesión bajo ese usuario y RFC, y rechaza la de otro RFC", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const ok = await validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "AAA010101AAA", sesionId: "ses-1" });
  assert.equal(ok.sesionId, "ses-1");
  await assert.rejects(
    validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "AAA010101AAA", sesionId: "ses-2" }),
    (error) => error.status === 400 && /no existe para este usuario y RFC/.test(error.message),
  );
  await assert.rejects(
    validarJerarquiaPagos(cliente, { usuarioRef: USUARIO_1, rfc: "AAA010101AAA", sesionId: "ses-inexistente" }),
    (error) => error.status === 400,
  );
});

test("validarJerarquiaPagos sin usuario responde 401: falta el primer nivel", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  await assert.rejects(
    validarJerarquiaPagos(cliente, { usuarioRef: "", rfc: "AAA010101AAA" }),
    (error) => error.status === 401,
  );
});

// El validador de la ruta contra el CHECK de la migración, caso por caso.
test("el validador de RFC de la ruta coincide con el CHECK de la migración", () => {
  const patronSql = sql.match(/rfc ~\* '([^']+)'/);
  assert.ok(patronSql, "la migración debe declarar el patrón de RFC con ~*");
  const patron = new RegExp(patronSql[1], "i");
  const veredictoSql = (rfc) => patron.test(rfc) && (rfc.length === 12 || rfc.length === 13);
  const veredictoRuta = (rfc) => {
    try { validarRfcPagos(rfc); return true; } catch { return false; }
  };
  const casos = [
    "AAA010101AAA", "AAAA010101AAA", "XAXX010101000", "X&X010101000",
    "aaa010101aaa", "AÑA010101AAA", "AAA010101AA", "AAAAA010101AAA",
    "AAA01010AAAA", "AAA010101AA!", "",
  ];
  for (const rfc of casos) {
    assert.equal(veredictoRuta(rfc), veredictoSql(rfc), `el veredicto debe coincidir para ${JSON.stringify(rfc)}`);
  }
  // Los espacios alrededor son normalización de la ruta (recorta
  // antes de validar, igual que /api/tools): el CHECK no los admite
  // en crudo, así que no entran en la batería de arriba y se fijan
  // aparte como recorte intencionado, no como desacuerdo.
  assert.equal(validarRfcPagos(" AAA010101AAA "), "AAA010101AAA");
  assert.equal(patronSql[1], "^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$", "el patrón SAT queda fijado literalmente");
});
