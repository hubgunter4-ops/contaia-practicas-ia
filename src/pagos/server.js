// Fase 3, Paso 12 — Primera ruta de servidor /api/pagos/*:
// GET y POST /api/pagos/empresas. Fase 3, Paso 13 — GET y POST
// /api/pagos/sesiones, reutilizando el mismo módulo, el mismo
// ayudante de jerarquía y el mismo patrón de envoltorio y cableado.
//
// Supabase es SOLO backend interno: el navegador nunca habla directo
// con Supabase; solo estas rutas hablan con Supabase, con la clave de
// servicio (rol de servicio, que pasa por encima de RLS por diseño).
// La clave de servicio vive SOLO en el servidor, en la variable de
// entorno SUPABASE_SERVICE_ROLE_KEY; nunca llega al navegador ni a
// ningún archivo de cliente. NO hay login de Supabase Auth en la app:
// la ruta reutiliza la sesión existente de ContaIA (el mismo token
// Bearer que ya usa /api/tools) y el servidor fija la propiedad.
//
// La identidad del usuario dueño la fija el servidor, nunca el
// cliente: usuario_ref sale del token validado con auth.getUser, no
// de ningún campo del cuerpo ni de la query. Sin sesión válida la
// ruta responde 401 y ningún dato, en todas por igual (spec §13:
// "el cliente no puede falsificarlos ni pedir datos de otro usuario").
//
// El ayudante de validación de jerarquía (validarJerarquiaPagos) es
// el único que comparten todas las rutas /api/pagos/*: comprueba que
// el RFC existe en empresas para ese usuario y que la sesión existe
// en pagos_sesiones bajo ese usuario y ese RFC. Si falta un nivel o
// la cadena no cuadra, la ruta responde error y ningún dato. Devuelve
// también el id de la empresa (empresaId), para que las rutas que
// crean filas hijas lo estampen sin una segunda consulta: es la
// referencia que une la sesión con su empresa.

import { createClient } from "@supabase/supabase-js";
import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";

const MAX_BODY_BYTES = 32_000;
const RAZON_SOCIAL_MAX = 300;

// El patrón SAT del CHECK de la migración
// (supabase/migrations/20261125120000_pagos.sql, Paso 1):
// 3 o 4 letras (con Ñ y &), 6 dígitos y 3 alfanuméricos; 12 o 13
// caracteres. El CHECK usa `~*` (sin distinguir caja); la ruta
// normaliza a mayúsculas antes de validar, igual que /api/tools, así
// que el patrón aquí es sensible a caja sobre el valor ya normalizado.
// El test de ruta comprueba que este patrón coincide con el del SQL
// caso por caso, para que no se desvíen en silencio.
const RFC = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/;

const EMPRESAS_COLUMNS = "id,rfc,razon_social,created_at";
const SESIONES_COLUMNS = "id,rfc,tipo,nombre,descripcion,created_at";
const DESCRIPCION_MAX = 1000;

const sendJson = (response, status, payload, headers = {}) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    ...headers,
  });
  response.end(JSON.stringify(payload));
};

// Los errores de integridad de Postgres se traducen a lenguaje para
// el usuario, igual que en /api/tools: el mensaje crudo de la base
// no es lenguaje para el usuario. El 23505 (UNIQUE) es el caso del
// plan: registrar un RFC repetido se rechaza con mensaje claro, y
// crear una sesión con un nombre repetido en el mismo RFC también.
// El contexto dice de qué duplicado se trata, porque el mensaje
// cambia: el de empresas habla de RFC y el de sesiones de nombre.
function errorMessage(error, contexto = "empresa") {
  if (error?.code === "23505") {
    return contexto === "sesion"
      ? "Ya existe una sesión con ese nombre para este RFC."
      : "Ya existe un RFC con esos datos para este usuario.";
  }
  if (error?.code === "23514") return "Los datos no cumplen las reglas de validación.";
  if (error?.code === "23503") return "La referencia indicada no existe.";
  return "No se pudo completar la operación.";
}

function originAllowed(request, env) {
  const origin = request.headers?.origin;
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  const protocol = request.headers["x-forwarded-proto"]?.split(",")[0]?.trim() || (request.socket?.encrypted ? "https" : "http");
  const sameOrigin = origin === `${protocol}://${request.headers.host}`;
  const allowed = String(env.TUTOR_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean).includes(origin);
  return sameOrigin || allowed || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
}

function getBearerToken(request) {
  const value = request.headers?.authorization || request.headers?.Authorization || "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(String(value));
  return match?.[1] || "";
}

function getConfigPagos(env) {
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  // La clave de servicio es la única que pasa por encima de RLS: sin
  // ella la ruta no puede leer ni escribir las tablas de Pagos, porque
  // RLS está en modo denegar sin políticas (Fase 3, Paso 10). No se
  // acepta la clave publicable aquí: con ella el cliente de Supabase
  // quedaría sometido al mismo bloqueo que el navegador.
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  let validUrl = false;
  try { validUrl = new URL(url).protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/i.test(new URL(url).hostname); } catch { /* configuración inválida */ }
  // La clave de servicio es un JWT heredado o una clave secreta
  // `sb_secret_...`: en ambos casos es larga y sin espacios. No se
  // fija el formato exacto para no romper la rotación de claves.
  const validKey = serviceKey.length >= 20 && !/\s/.test(serviceKey);
  if (!validUrl || !validKey) throw new Error("Supabase server no está configurado.");
  return { url, serviceKey };
}

function crearClientePagos(env, createClientImpl = createClient) {
  const { url, serviceKey } = getConfigPagos(env);
  return createClientImpl(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// La identidad del usuario dueño sale del token, validado contra el
// servidor de autenticación. Sin token o con token inválido no hay
// usuario y no hay datos: la ruta no acepta un usuario declarado por
// el cliente.
async function resolverUsuarioPagos(client, request) {
  const token = getBearerToken(request);
  if (!token) throw Object.assign(new Error("Autenticación requerida."), { status: 401 });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user?.id) throw Object.assign(new Error("Sesión no válida."), { status: 401 });
  return data.user.id;
}

// Valida el RFC en servidor ANTES de tocar la base, con el mismo
// patrón que el CHECK de la migración, y lo normaliza a mayúsculas.
// El error es un mensaje claro con la opción de corregir, no un
// error de base de datos (plan, Paso 12).
function validarRfcPagos(valor) {
  if (typeof valor !== "string") throw Object.assign(new Error("El RFC es obligatorio."), { status: 400 });
  const rfc = valor.trim().toUpperCase();
  if ((rfc.length !== 12 && rfc.length !== 13) || !RFC.test(rfc)) {
    throw Object.assign(new Error("El RFC no tiene un formato válido: 12 o 13 caracteres (3 o 4 letras, 6 dígitos y 3 caracteres al final)."), { status: 400 });
  }
  return rfc;
}

function normalizarRazonSocial(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || valor.trim().length > RAZON_SOCIAL_MAX) {
    throw Object.assign(new Error("razon_social no es válida."), { status: 400 });
  }
  return valor.trim();
}

function assertObject(value, name = "datos") {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Object.assign(new Error(`${name} debe ser un objeto.`), { status: 400 });
  return value;
}

async function readJson(request) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += Buffer.byteLength(chunk);
    if (total > MAX_BODY_BYTES) throw Object.assign(new Error("El cuerpo supera el límite permitido."), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("JSON inválido."), { status: 400 }); }
}

// El único ayudante de validación de jerarquía que comparten todas
// las rutas /api/pagos/* (plan, Fase 3, sección de rutas). Comprueba
// que el RFC existe en empresas para ese usuario y, si se pide una
// sesión, que existe en pagos_sesiones bajo ese usuario y ese RFC.
// Si falta un nivel o la cadena no cuadra, lanza error y la ruta no
// devuelve ningún dato. Devuelve la jerarquía normalizada para que
// la ruta la estampe en sus consultas e inserciones.
async function validarJerarquiaPagos(client, { usuarioRef, rfc = null, sesionId = null } = {}) {
  if (typeof usuarioRef !== "string" || !usuarioRef) {
    throw Object.assign(new Error("Falta identificar al usuario."), { status: 401 });
  }
  const rfcNormalizado = rfc === null || rfc === undefined ? null : validarRfcPagos(rfc);
  let empresaId = null;
  if (rfcNormalizado !== null) {
    const { data: empresa, error } = await client.from("empresas")
      .select("id").eq("usuario_ref", usuarioRef).eq("rfc", rfcNormalizado).maybeSingle();
    if (error) throw error;
    if (!empresa) throw Object.assign(new Error("El RFC no existe para este usuario."), { status: 400 });
    empresaId = empresa.id ?? null;
  }
  let sesionNormalizada = null;
  if (sesionId !== null && sesionId !== undefined) {
    if (typeof sesionId !== "string" || !sesionId.trim()) {
      throw Object.assign(new Error("La sesión no es válida."), { status: 400 });
    }
    sesionNormalizada = sesionId.trim();
    let query = client.from("pagos_sesiones").select("id")
      .eq("usuario_ref", usuarioRef).eq("id", sesionNormalizada);
    if (rfcNormalizado !== null) query = query.eq("rfc", rfcNormalizado);
    const { data: sesion, error } = await query.maybeSingle();
    if (error) throw error;
    if (!sesion) throw Object.assign(new Error("La sesión no existe para este usuario y RFC."), { status: 400 });
  }
  return { usuarioRef, rfc: rfcNormalizado, sesionId: sesionNormalizada, empresaId };
}

async function listarEmpresasPagos(client, usuarioRef) {
  const { data, error } = await client.from("empresas").select(EMPRESAS_COLUMNS)
    .eq("usuario_ref", usuarioRef).order("rfc", { ascending: true }).limit(100);
  if (error) throw error;
  return { data: data || [] };
}

async function registrarEmpresaPagos(client, usuarioRef, body) {
  const input = assertObject(body);
  const rfc = validarRfcPagos(input.rfc);
  const razonSocial = normalizarRazonSocial(input.razon_social);
  const { data, error } = await client.from("empresas")
    .insert({ usuario_ref: usuarioRef, rfc, razon_social: razonSocial })
    .select(EMPRESAS_COLUMNS).single();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("No se pudo leer la empresa creada."), { status: 500 });
  return { status: 201, body: { data } };
}

// Fase 3, Paso 13 — GET y POST /api/pagos/sesiones.
//
// GET lista las sesiones y clasificaciones de un usuario y un RFC
// (exige ambos: sin RFC no hay datos). POST crea una con nombre y
// tipo, validando la cadena usuario-RFC y la unicidad del nombre
// dentro de ese RFC. La sesión recién creada nace vacía: la ruta no
// copia datos, borrador ni asientos de ninguna otra. No se permite
// renombrar ni borrar sesiones desde estas rutas en esta fase.

// El nombre de la sesión se normaliza como en el cliente
// (Fase 2, Paso 5, normalizarNombreSesion): solo se recorta; un
// nombre vacío se rechaza con el mismo mensaje que allí.
function normalizarNombreSesionPagos(valor) {
  if (typeof valor !== "string") throw Object.assign(new Error("Escribe un nombre para la sesión."), { status: 400 });
  const nombre = valor.trim();
  if (!nombre) throw Object.assign(new Error("Escribe un nombre para la sesión."), { status: 400 });
  return nombre;
}

// El tipo se normaliza como en el cliente (Fase 2, Paso 5,
// crearSesionPagos): todo lo que no es "clasificacion" es "sesion".
// El CHECK de la migración admite solo esos dos valores, así que con
// esta regla el CHECK nunca puede fallar por el tipo.
function normalizarTipoSesionPagos(valor) {
  return valor === "clasificacion" ? "clasificacion" : "sesion";
}

function normalizarDescripcionSesionPagos(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || valor.trim().length > DESCRIPCION_MAX) {
    throw Object.assign(new Error("descripcion no es válida."), { status: 400 });
  }
  return valor.trim();
}

function leerRfcQuery(request) {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    return url.searchParams.get("rfc");
  } catch { return null; }
}

async function listarSesionesPagos(client, usuarioRef, rfcQuery) {
  if (rfcQuery === null || rfcQuery === undefined) {
    throw Object.assign(new Error("El RFC es obligatorio para listar las sesiones."), { status: 400 });
  }
  const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery });
  const { data, error } = await client.from("pagos_sesiones").select(SESIONES_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", jerarquia.rfc).order("nombre", { ascending: true }).limit(100);
  if (error) throw error;
  return { data: data || [] };
}

async function crearSesionPagos(client, usuarioRef, body) {
  const input = assertObject(body);
  const rfc = validarRfcPagos(input.rfc);
  const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc });
  const nombre = normalizarNombreSesionPagos(input.nombre);
  const tipo = normalizarTipoSesionPagos(input.tipo);
  const descripcion = normalizarDescripcionSesionPagos(input.descripcion);
  // Unicidad del nombre sin distinguir caja (Fase 2, Paso 5): el
  // UNIQUE de la base (usuario_ref, rfc, nombre) distingue caja,
  // así que "Cobranza enero" y "COBRANZA ENERO" serían dos filas
  // distintas para la base y una sola para el cliente, que compara
  // sin distinguir caja. La ruta comprueba antes de insertar con la
  // misma comparación del cliente, y el UNIQUE queda como segundo
  // cerrojo para el duplicado exacto (carrera entre dos llamadas).
  const { data: existentes, error: errorLista } = await client.from("pagos_sesiones")
    .select("nombre").eq("usuario_ref", usuarioRef).eq("rfc", rfc).limit(100);
  if (errorLista) throw errorLista;
  const duplicada = (existentes || []).some(
    (sesion) => typeof sesion?.nombre === "string" && sesion.nombre.trim().toLowerCase() === nombre.toLowerCase(),
  );
  if (duplicada) throw Object.assign(new Error("Ya existe una sesión con ese nombre para este RFC."), { status: 409 });
  const { data, error } = await client.from("pagos_sesiones")
    .insert({ usuario_ref: usuarioRef, empresa_id: jerarquia.empresaId, rfc, tipo, nombre, descripcion })
    .select(SESIONES_COLUMNS).single();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("No se pudo leer la sesión creada."), { status: 500 });
  return { status: 201, body: { data } };
}

export async function handlePagosEmpresas(request, response, env = process.env, deps = {}) {
  // Cabeceras en todas las respuestas y límite por IP, ANTES de la
  // autenticación para acotar el abuso sin gastar trabajo en
  // Supabase: 60/10 min por IP, igual que /api/tools.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  // No se edita ni se borra ninguna empresa en esta fase (plan, Paso 12).
  if (!["GET", "POST"].includes(request.method)) return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    if (request.method === "GET") return sendJson(response, 200, await listarEmpresasPagos(client, usuarioRef));
    const body = await readJson(request);
    const result = await registrarEmpresaPagos(client, usuarioRef, body);
    return sendJson(response, result.status || 200, result.body);
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    // Los conflictos de integridad (RFC duplicado) también se explican
    // en llano: el mensaje crudo de la base no es lenguaje para el
    // usuario.
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error) : error.message });
  }
}

export async function handlePagosSesiones(request, response, env = process.env, deps = {}) {
  // Mismo patrón que handlePagosEmpresas: cabeceras en todas las
  // respuestas y límite por IP, ANTES de la autenticación. Las rutas
  // /api/pagos/* comparten la entrada pagosEmpresas (60/10 min por
  // IP, igual que /api/tools) mientras ninguna necesite un límite
  // propio (Paso 12).
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  // No se renombra ni se borra ninguna sesión desde estas rutas en
  // esta fase (plan, Paso 13).
  if (!["GET", "POST"].includes(request.method)) return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    if (request.method === "GET") return sendJson(response, 200, await listarSesionesPagos(client, usuarioRef, leerRfcQuery(request)));
    const body = await readJson(request);
    const result = await crearSesionPagos(client, usuarioRef, body);
    return sendJson(response, result.status || 200, result.body);
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    // Los errores que la ruta ya lanzó con estado y mensaje claro
    // (jerarquía, nombre duplicado) se devuelven tal cual; solo los
    // errores de la base se traducen a lenguaje llano. El 409 que
    // lanza la comprobación de nombre lleva su propio mensaje, así
    // que no pasa por errorMessage: ahí solo caen los 409 de la base.
    const mensaje = (status === 409 && Number.isInteger(error?.status))
      ? error.message
      : (status === 500 || status === 409 ? errorMessage(error, "sesion") : error.message);
    return sendJson(response, status, { error: mensaje });
  }
}

export const __test = {
  validarRfcPagos,
  normalizarRazonSocial,
  normalizarNombreSesionPagos,
  normalizarTipoSesionPagos,
  normalizarDescripcionSesionPagos,
  leerRfcQuery,
  errorMessage,
  getBearerToken,
  getConfigPagos,
  validarJerarquiaPagos,
  resolverUsuarioPagos,
};
