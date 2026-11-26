// Fase 3, Paso 12 — Primera ruta de servidor /api/pagos/*:
// GET y POST /api/pagos/empresas. Fase 3, Paso 13 — GET y POST
// /api/pagos/sesiones, reutilizando el mismo módulo, el mismo
// ayudante de jerarquía y el mismo patrón de envoltorio y cableado.
// Fase 3, Paso 14 — POST /api/pagos/uploads, la ingesta completa:
// recibe el ZIP, lo guarda en el bucket, lo parsea con el motor de
// la Fase 1 y escribe uploads, complementos, operaciones, documentos
// y asientos, en orden y con rollback si algo falla. Fase 3, Paso 15
// — GET /api/pagos/detalle y GET /api/pagos/registro: dos rutas de
// lectura que exigen la jerarquía completa y devuelven, respectivamente,
// los documentos y las operaciones de esa sesión, con el mismo orden y
// las mismas columnas que las vistas de la Fase 2 ya muestran.
// Fase 3, Paso 16 — GET /api/pagos/libro-diario: ruta de lectura del
// libro diario por sesión y por periodo (mes "AAAA-MM" o ejercicio
// "AAAA"). Solo LEE los asientos que generó la ingesta (Paso 14, con
// la especificación del Paso 17): no se edita ningún asiento desde
// ninguna ruta, el libro es derivado, no capturable. Devuelve los
// asientos con sus totales Debe y Haber; si no cuadran, la ruta lo
// dice como error de integridad (balanceado: false + diferencia), no
// lo maquilla ni fuerza los totales.
// Fase 3, Paso 17 — Generación del libro diario: idempotente o no
// vale. El generador (Paso 14) ya comprueba por referencia_id antes
// de insertar, y la ingesta detecta el duplicado antes de escribir
// nada: parsea el ZIP antes de subirlo y comprueba si alguno de sus
// UUID ya está en la sesión; si lo está, el reintento se reporta como
// duplicado (409) sin subir ni insertar nada. El UNIQUE de
// complementos por sesión queda como segundo cerrojo para la carrera
// entre dos llamadas simultáneas.
// Fase 3, Paso 18 — GET y PUT /api/pagos/borrador, el borrador
// persistente por sesión: PUT guarda el estado de trabajo de la
// sesión activa (upsert sobre la unicidad usuario, RFC, sesión de
// pagos_borradores, Paso 8) y GET lo recupera al abrir la sesión.
// Sin sesión activa no se guarda nada: el PUT se rechaza con el
// motivo. El cliente todavía no llama a estas rutas (no tiene fetch
// ni ayudante de token; el cambio de cliente es un paso coherente
// aparte, como el cambio de fuente del Paso 15): las rutas quedan
// con la forma exacta que el cliente consumirá, y el borrador
// general de sessionStorage (que solo guarda
// plantilla/columnas/periodo/clientId, nunca estado de Pagos) no se
// toca en este paso. La migración de borradores guardados es la
// Fase 6, Paso 6, como ordena el plan.
//
// Fase 4, Paso 3 — GET /api/pagos/resumen: ruta de lectura que
// exige la jerarquía completa y devuelve exactamente la salida de
// aggregate.js (resumenPagos) para esa sesión. La sesión guardada
// son filas (complementos, operaciones, documentos), no el modelo:
// modeloDesdeBase reconstruye el modelo congelado desde esas filas
// (la inversa exacta de la ingesta del Paso 14) y aggregate.js
// calcula sobre él, así que la ruta y el módulo nunca discrepan.
// La vista Resumen (Paso 4) y la exportación (Pasos 6–9) consumen
// esta ruta; el cálculo no se duplica en el servidor.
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
import { randomUUID } from "node:crypto";
import { applySecurityHeaders } from "../security/headers.js";
import { rateLimiterFor } from "../security/rate-limit.js";
import {
  extractXmlEntries,
  PagosZipError,
  PAGOS_ZIP_MAX_BYTES,
} from "../tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../tablas-hibrido/pagos/core/model.js";
import { resumenPagos } from "../tablas-hibrido/pagos/core/aggregate.js";
import { PAGOS_DEFAULTS } from "../tablas-hibrido/pagos/core/defaults.js";
import { redondearADosDecimales } from "../tablas-hibrido/pagos/core/normalize.js";

const MAX_BODY_BYTES = 32_000;
const RAZON_SOCIAL_MAX = 300;
const UPLOADS_COLUMNS = "id,file_name,total_xml,total_pagado,sesion_id,rfc,created_at";
// El cuerpo de la ingesta lleva el ZIP en base64: un ZIP de 25 MB son
// ~33,4 MB en base64, más el JSON que lo envuelve. 40 MB deja margen
// sin aceptar cuerpos absurdos. El límite de la plataforma (Vercel,
// 4,5 MB por petición a una función) queda por debajo: ver el PARCHE
// del Paso 14.
const MAX_UPLOAD_BODY_BYTES = 40_000_000;

// Fase 3, Paso 18 — El cuerpo del borrador es el estado de trabajo
// de la sesión activa, que el cliente guarda tal cual: puede llevar
// el modelo de la carga (el fixture serializado pesa 8.432 bytes;
// una sesión con varios ZIP pesa varias veces eso), así que el tope
// de 32 KB de las demás rutas se quedaría corto. 256 KB deja margen
// de sobra para el estado de trabajo sin aceptar cuerpos absurdos:
// el estado es trabajo de la sesión, no un archivo.
const MAX_BORRADOR_BODY_BYTES = 256_000;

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
// Fase 3, Paso 15 — Columnas que leen las rutas de Detalle y Registro:
// solo las que llevan las filas de las vistas de la Fase 2, más los
// enlaces entre tablas (operacion_id, complemento_id) para resolverlas
// en servidor. La moneda del documento (moneda_dr) no es columna de
// Detalle (Fase 2, Paso 7: el plan fija siete columnas), así que no se
// pide. FILAS_PAGOS_MAX es el tope de lectura por consulta: una sesión
// puede acumular varios ZIP (hasta 500 XML cada uno, Paso 14), así que
// el tope de 100 de las rutas de lista se quedaría corto; 1000 deja
// margen sin aceptar lecturas sin cota. Una sesión con más filas
// necesitará paginación, en un paso posterior.
const DETALLE_DOCUMENTOS_COLUMNS = "id,operacion_id,id_documento,serie,folio,num_parcialidad,imp_saldo_ant,imp_pagado,imp_saldo_insoluto";
const DETALLE_OPERACIONES_COLUMNS = "id,complemento_id";
const DETALLE_COMPLEMENTOS_COLUMNS = "id,uuid_cfdi";
const REGISTRO_OPERACIONES_COLUMNS = "id,complemento_id,fecha_pago,forma_pago,moneda_p,monto,num_operacion,banco_ordenante,cuenta_ordenante,cuenta_beneficiario";
const REGISTRO_DOCUMENTOS_COLUMNS = "id,operacion_id";
const FILAS_PAGOS_MAX = 1000;

// Fase 4, Paso 3 — Columnas que lee la ruta del resumen: las que
// necesita la reconstrucción del modelo (modeloDesdeBase), más los
// enlaces entre tablas (complemento_id, operacion_id) para resolver
// los ids internos. No se pide `folio` de complementos (la ingesta
// lo escribe siempre null y el modelo no lo lleva), ni `upload_id`,
// `empresa_id` o `created_at` (la partición y el orden no son datos
// del modelo). `fecha` del complemento sí se pide: es campo del
// modelo, aunque el Resumen no la use para totalizar.
const RESUMEN_COMPLEMENTOS_COLUMNS = "id,uuid_cfdi,fecha,rfc_emisor,rfc_receptor,total";
const RESUMEN_OPERACIONES_COLUMNS = "id,complemento_id,fecha_pago,forma_pago,moneda_p,monto,num_operacion,banco_ordenante,cuenta_ordenante,cuenta_beneficiario";
const RESUMEN_DOCUMENTOS_COLUMNS = "id,operacion_id,id_documento,serie,folio,num_parcialidad,imp_saldo_ant,imp_pagado,imp_saldo_insoluto,moneda_dr";

// Fase 3, Paso 16 — Columnas que lee la ruta del libro diario: las
// de la tabla libro_diario (spec §13), sin usuario_ref, rfc ni
// sesion_id (son la partición por la que ya se filtró) y sin
// created_at (no es columna del libro). Los enlaces
// (referencia_tipo, referencia_id) van para rastrear cada asiento
// hasta la operación que lo originó.
const LIBRO_DIARIO_COLUMNS = "id,fecha,cuenta,concepto,debe,haber,referencia_tipo,referencia_id,folio";

// Fase 3, Paso 18 — Columnas que leen y escriben las rutas del
// borrador: las de pagos_borradores (Paso 8), sin usuario_ref (la
// partición por la que ya se filtró; el cliente no necesita que se
// la devuelvan, igual que en empresas y sesiones) y sin empresa_id
// (la tabla no la tiene). `estado` es el jsonb con el estado de
// trabajo tal cual lo guarda el cliente; `updated_at` lo estampa la
// ruta en cada guardado, porque la columna no tiene valor por
// defecto.
const BORRADOR_COLUMNS = "id,rfc,sesion_id,estado,updated_at,created_at";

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
    // En la ingesta, el único UNIQUE que puede saltar es el de
    // complementos por sesión (usuario_ref, rfc, sesion_id, uuid_cfdi):
    // un ZIP cuyos comprobantes ya están en esa sesión. Es el segundo
    // cerrojo (Paso 17): el duplicado se detecta antes, en la ingesta;
    // el UNIQUE solo salta en la carrera entre dos llamadas simultáneas.
    if (contexto === "upload") return "Este ZIP ya se subió a esta sesión: uno de sus comprobantes ya existe ahí.";
    // El upsert del borrador (Paso 18) resuelve el conflicto por
    // diseño, así que un 23505 aquí solo podría salir de una carrera
    // que el UNIQUE resolviera después del upsert; el mensaje dice
    // lo que pasó sin hablar de RFC, que no es el duplicado de esta
    // ruta.
    if (contexto === "borrador") return "Ya existe un borrador para esta sesión.";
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

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += Buffer.byteLength(chunk);
    if (total > maxBytes) throw Object.assign(new Error("El cuerpo supera el límite permitido."), { status: 413 });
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

// Fase 3, Paso 15 — La sesión viaja en la query como `sesion_id`, el
// mismo nombre que lleva la columna de la base y el cuerpo de la
// ingesta (Paso 14), no `sesion`: un solo nombre para la sesión en
// toda la capa /api/pagos/*.
function leerSesionIdQuery(request) {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    return url.searchParams.get("sesion_id");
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

// Fase 3, Paso 14 — POST /api/pagos/uploads, la ingesta completa.
//
// La ruta recibe el ZIP con usuario, RFC y sesión activa, en el
// orden interno obligatorio del plan: (1) validar la jerarquía
// completa y el formato de RFC, tipo y tamaño del ZIP; (2) guardar el
// ZIP en el bucket pagos-zip en su ruta por usuario, RFC y sesión;
// (3) parsear con el parser de la Fase 1 ejecutado en servidor;
// (4) insertar la fila de auditoría en pagos_uploads; (5) insertar
// complementos, operaciones y documentos con su sesion_id; (6)
// generar el libro diario (Paso 17). Todo dentro de una transacción
// por ZIP: o entra completo o no entra.
//
// Supabase no expone transacciones multi-sentencia por su cliente JS,
// así que la atomicidad es por compensación: la ingesta anota cada
// fila que inserta y, si cualquier paso tras el primero falla, borra
// en orden inverso lo que insertó y quita el ZIP del bucket, de modo
// que no queden filas a medias ni archivos huérfanos. El ZIP corrupto
// falla en el paso (3), antes de insertar nada, así que tampoco deja
// filas; el archivo que ya subió al bucket se quita en ese caso.
//
// El cuerpo es JSON: { rfc, sesion_id, nombre_archivo, archivo }, con
// `archivo` como base64 del ZIP. Sin multipart: no hay dependencia de
// parseo de formularios en el repo y el base64 se lee con el mismo
// lector JSON de las demás rutas, con un tope mayor. El cliente
// (Fase 2) seguirá parseando en local hasta el paso que cambie su
// destino a esta ruta: la respuesta ya trae el reporte de parseo con
// la misma forma que reporteParseoPagos, para alimentarlo sin cambiar
// su interfaz.

// El nombre del archivo se valida como en el cliente (Fase 2, Paso 1:
// el input solo acepta .zip): debe terminar en .zip, sin distinguir
// caja. El contenido se comprueba después, con el motor.
function validarNombreArchivoZip(valor) {
  if (typeof valor !== "string" || !valor.trim()) throw Object.assign(new Error("El nombre del archivo es obligatorio."), { status: 400 });
  const nombre = valor.trim();
  if (nombre.length > 255) throw Object.assign(new Error("El nombre del archivo es demasiado largo."), { status: 400 });
  if (!/\.zip$/i.test(nombre)) throw Object.assign(new Error("El archivo debe ser un ZIP (.zip)."), { status: 400 });
  return nombre;
}

// Decodifica el ZIP en base64 y comprueba su tamaño contra el límite
// del plan (25 MB, PAGOS_DEFAULTS.limites.zipMaxBytes, el mismo que
// aplica zip.js al parsear). Un base64 con caracteres inválidos se
// decodifica a basura y lo rechaza el motor con NOT_A_ZIP; un base64
// vacío se rechaza aquí.
function decodificarZipBase64(valor) {
  if (typeof valor !== "string" || !valor.trim()) throw Object.assign(new Error("El archivo es obligatorio."), { status: 400 });
  const zipBytes = Buffer.from(valor.trim(), "base64");
  if (zipBytes.length === 0) throw Object.assign(new Error("El archivo está vacío."), { status: 400 });
  if (zipBytes.length > PAGOS_ZIP_MAX_BYTES) {
    throw Object.assign(new Error(`El ZIP pesa ${zipBytes.length} bytes y supera el máximo de ${PAGOS_ZIP_MAX_BYTES} bytes.`), { status: 413 });
  }
  return zipBytes;
}

// La ruta del ZIP en el bucket privado pagos-zip, convención del plan
// (Paso 9): {usuario_ref}/{rfc}/{sesion_id}/{upload_id}/archivo. El
// nombre original vive en pagos_uploads.file_name, no en la ruta; el
// upload_id es fresco por intento, así que dos subidas del mismo ZIP
// no colisionan en el bucket.
function rutaBucketPagos({ usuarioRef, rfc, sesionId, uploadId }) {
  return `${usuarioRef}/${rfc}/${sesionId}/${uploadId}/archivo`;
}

// El reporte de parseo con la misma forma que reporteParseoPagos
// (Fase 2, Paso 2): el cliente se alimenta de esta respuesta sin
// cambiar su interfaz. Vive aquí y no se importa de workspace.js,
// que es módulo de cliente y no puede entrar al servidor. `total` es
// el número de XML extraídos (como en procesarZipPagos): una entrada
// rechazada en la extracción no se cuenta, así que `cuadra` es falso
// en ese caso, igual que en cliente.
function construirReporteParseo({ modelo = null, errores = [], total = 0 } = {}) {
  const complementos = modelo?.complementos ?? [];
  const operaciones = modelo?.operaciones ?? [];
  const documentos = modelo?.documentos ?? [];
  const noAplica = modelo?.noAplica ?? [];
  const conError = errores.map(({ name, code, message }) => ({ name, code, message }));
  const contabilizados = complementos.length + conError.length + noAplica.length;
  return {
    archivosLeidos: total,
    complementos: complementos.length,
    operaciones: operaciones.length,
    documentos: documentos.length,
    conError,
    noAplica: noAplica.map(({ name, motivo }) => ({ name, motivo })),
    contabilizados,
    cuadra: contabilizados === total,
  };
}

// El total pagado del lote es la suma de los montos de sus
// operaciones, en centavos enteros para que el flotante no deje polvo
// de céntimos; el redondeo final es el único sitio que decide
// redondear (core/normalize.js, Sección 0, Función 4).
function calcularTotalPagado(operaciones) {
  let centavos = 0;
  for (const operacion of operaciones || []) {
    if (typeof operacion?.monto === "number" && Number.isFinite(operacion.monto)) centavos += Math.round(operacion.monto * 100);
  }
  return redondearADosDecimales(centavos / 100);
}

// Generación del libro diario (plan, Paso 17, ejecutada aquí como
// paso (6) de la ingesta del Paso 14): un asiento por cada operación
// insertada — Debe a Bancos por el monto, Haber a Clientes por el
// mismo monto, fecha igual a fecha_pago, con usuario, RFC, sesión y
// referencia a la operación. Las dos filas de un asiento comparten su
// folio.
//
// - Cuentas: "Bancos" (según la cuenta beneficiaria) y "Clientes"
//   (el receptor del pago), como fija el spec §13. El banco concreto
//   vive en pagos_operaciones (cuenta_beneficiario), no en el nombre
//   de la cuenta.
// - Concepto: cliente (receptor), UUID del documento y parcialidad
//   (spec §13): "Pago de {receptor} — {idDocumento} parcialidad {n}"
//   por cada documento de la operación; sin documentos, solo el
//   receptor. Sin receptor, "cliente".
// - Folio: secuencial por RFC y periodo (spec §13), "{RFC}-{AAAA-MM}-
//   {NNN}", continuando la numeración que ya exista en esa sesión y
//   ese periodo; las dos filas del asiento llevan el mismo folio. El
//   periodo es el mes de la fecha de pago; sin fecha de pago, el mes
//   en curso.
// - Idempotencia (Paso 17): antes de insertar se comprueba por
//   referencia_id si el asiento de esa operación ya existe en esa
//   sesión; si existe, no se duplica. Una operación sin monto no
//   genera asiento: sin importe no hay Debe ni Haber que escribir.
function conceptoAsientoPago(complemento, documentos) {
  const receptor = complemento?.rfcReceptor || "cliente";
  if (!documentos.length) return `Pago de ${receptor}`;
  const partes = documentos.map((documento) => `${documento?.idDocumento ?? "?"} parcialidad ${documento?.numParcialidad ?? "?"}`);
  return `Pago de ${receptor} — ${partes.join(", ")}`;
}

function periodoDeFecha(fechaPago) {
  const texto = typeof fechaPago === "string" ? fechaPago : "";
  if (/^\d{4}-\d{2}/.test(texto)) return texto.slice(0, 7);
  const ahora = new Date();
  return `${ahora.getUTCFullYear()}-${String(ahora.getUTCMonth() + 1).padStart(2, "0")}`;
}

function siguienteFolioLibro({ rfc, periodo, maximos }) {
  const siguiente = (maximos.get(periodo) || 0) + 1;
  maximos.set(periodo, siguiente);
  return `${rfc}-${periodo}-${String(siguiente).padStart(3, "0")}`;
}

async function generarAsientosLibroDiario(client, { usuarioRef, rfc, sesionId, entradas }) {
  const creados = [];
  let omitidos = 0;
  let duplicados = 0;
  const validas = (entradas || []).filter((entrada) => typeof entrada?.operacion?.monto === "number" && Number.isFinite(entrada.operacion.monto));
  omitidos = (entradas || []).length - validas.length;
  if (!validas.length) return { creados, omitidos, duplicados };
  // Los asientos que ya existen para estas operaciones en esta sesión
  // no se duplican (idempotencia, Paso 17): una sola consulta.
  const operacionIds = validas.map((entrada) => entrada.operacionId);
  const { data: existentes, error: errorExistentes } = await client.from("libro_diario")
    .select("referencia_id").in("referencia_id", operacionIds).eq("sesion_id", sesionId);
  if (errorExistentes) throw errorExistentes;
  const yaGenerados = new Set((existentes || []).map((fila) => fila.referencia_id));
  // La numeración de folios continúa la que ya exista en la sesión:
  // una sola consulta con los folios y fechas que hay.
  const { data: filasFolio, error: errorFolios } = await client.from("libro_diario")
    .select("folio,fecha").eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId);
  if (errorFolios) throw errorFolios;
  const patronFolio = new RegExp(`^${rfc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d{4}-\\d{2})-(\\d+)$`);
  const maximos = new Map();
  for (const fila of filasFolio || []) {
    const match = typeof fila?.folio === "string" ? patronFolio.exec(fila.folio) : null;
    if (!match) continue;
    const [, periodo, numero] = match;
    maximos.set(periodo, Math.max(maximos.get(periodo) || 0, Number.parseInt(numero, 10)));
  }
  for (const entrada of validas) {
    if (yaGenerados.has(entrada.operacionId)) { duplicados += 1; continue; }
    const { operacion, complemento } = entrada;
    const periodo = periodoDeFecha(operacion.fechaPago);
    const folio = siguienteFolioLibro({ rfc, periodo, maximos });
    const concepto = conceptoAsientoPago(complemento, entrada.documentos || []);
    const base = { usuario_ref: usuarioRef, sesion_id: sesionId, rfc, fecha: operacion.fechaPago ?? null, concepto, referencia_tipo: "pago", referencia_id: entrada.operacionId, folio };
    const filas = [
      { ...base, cuenta: "Bancos", debe: operacion.monto, haber: null },
      { ...base, cuenta: "Clientes", debe: null, haber: operacion.monto },
    ];
    const { data, error } = await client.from("libro_diario").insert(filas).select("id");
    if (error) throw error;
    creados.push(...(data || []));
  }
  return { creados, omitidos, duplicados };
}

// La compensación de la ingesta: borra en orden inverso lo que se
// insertó en este intento (asientos, documentos, operaciones,
// complementos, fila del lote) y quita el ZIP del bucket. Todo es
// "mejor esfuerzo": si un borrado falla, no se tapa el error original
// con otro. Las filas de intentos anteriores no se tocan: solo las
// ids que anotó esta ingesta.
async function revertirIngestaPagos(client, registro) {
  const borrar = async (tabla, ids) => {
    if (!ids.length) return;
    try { await client.from(tabla).delete().in("id", ids); } catch { /* mejor esfuerzo */ }
  };
  await borrar("libro_diario", registro.libroIds || []);
  await borrar("pagos_documentos", registro.documentoIds || []);
  await borrar("pagos_operaciones", registro.operacionIds || []);
  await borrar("pagos_complementos", registro.complementoIds || []);
  if (registro.uploadId) await borrar("pagos_uploads", [registro.uploadId]);
  if (registro.rutaBucket) {
    try { await client.storage.from("pagos-zip").remove([registro.rutaBucket]); } catch { /* mejor esfuerzo */ }
  }
}

// Fase 3, Paso 17 — La detección deliberada del duplicado: antes de
// escribir nada, comprobar si alguno de los UUID del ZIP ya está en
// esta sesión. Si lo está, el reintento se reporta como duplicado
// (409 con el mensaje del plan) sin subir el ZIP ni insertar nada: el
// UNIQUE de complementos por sesión queda como segundo cerrojo para
// la carrera entre dos llamadas simultáneas, no como el mecanismo que
// descubre el duplicado. Sin UUID no hay nada que comprobar (la base
// tampoco une los NULL en el UNIQUE, Paso 4): un ZIP sin
// comprobantes con UUID no se detecta aquí y sigue su curso normal.
// La consulta va en tandas de 100 UUID: un ZIP puede traer hasta 500
// XML (Paso 14) y la lista no cabe cómoda en una sola petición.
async function buscarComplementosDuplicados(client, { usuarioRef, rfc, sesionId, uuids }) {
  const lista = [...new Set((uuids || []).filter((uuid) => typeof uuid === "string" && uuid))];
  if (!lista.length) return [];
  const encontrados = [];
  for (let i = 0; i < lista.length; i += 100) {
    const { data, error } = await client.from("pagos_complementos")
      .select("uuid_cfdi").in("uuid_cfdi", lista.slice(i, i + 100))
      .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId);
    if (error) throw error;
    encontrados.push(...(data || []));
  }
  return encontrados;
}

// La ingesta en orden, pasos (2)-(6) del plan. El paso (1) — validar
// la jerarquía y el ZIP — ya lo hizo el manejador antes de llamar
// aquí. El uploadId se genera antes de subir al bucket porque la
// ruta del archivo lo lleva y la fila de auditoría lo estampa: así
// uploads, datos y asientos comparten upload y sesión (criterio del
// paso). El parseo va ANTES de la subida (Paso 17): con los UUID del
// modelo se detecta el duplicado antes de escribir nada, así que un
// reintento no sube el ZIP ni inserta la auditoría. Si cualquier paso
// falla tras la subida, la compensación borra lo insertado y quita el
// archivo: o entra completo o no entra.
async function ingestarZipPagos(client, { usuarioRef, rfc, sesionId, empresaId, nombreArchivo, zipBytes }) {
  const uploadId = randomUUID();
  const rutaBucket = rutaBucketPagos({ usuarioRef, rfc, sesionId, uploadId });
  // (3) parsear con el parser de la Fase 1 ejecutado en servidor.
  // Va antes de la subida (Paso 17): el duplicado se detecta con los
  // UUID del modelo, antes de escribir nada.
  const { files, errors: erroresZip } = await extractXmlEntries(zipBytes);
  const lote = parsePagosLote(files);
  const modelo = buildPagosModel({ resultados: lote.resultados, errores: [...erroresZip, ...lote.errores] });
  const totalPagado = calcularTotalPagado(modelo.operaciones);
  const duplicados = await buscarComplementosDuplicados(client, {
    usuarioRef, rfc, sesionId, uuids: modelo.complementos.map((complemento) => complemento.uuid),
  });
  if (duplicados.length) {
    throw Object.assign(new Error("Este ZIP ya se subió a esta sesión: uno de sus comprobantes ya existe ahí."), { status: 409 });
  }
  // (2) guardar el ZIP en el bucket en su ruta por usuario, RFC y sesión.
  const { error: errorSubida } = await client.storage.from("pagos-zip")
    .upload(rutaBucket, zipBytes, { contentType: "application/zip", upsert: false });
  if (errorSubida) throw Object.assign(new Error("No se pudo guardar el ZIP en el bucket."), { status: 500 });
  const registro = { libroIds: [], documentoIds: [], operacionIds: [], complementoIds: [], uploadId: null, rutaBucket };
  try {
    // (4) insertar la fila de auditoría en pagos_uploads.
    const { data: upload, error: errorUpload } = await client.from("pagos_uploads")
      .insert({ id: uploadId, usuario_ref: usuarioRef, sesion_id: sesionId, empresa_id: empresaId, rfc, file_name: nombreArchivo, total_xml: files.length, total_pagado: totalPagado })
      .select(UPLOADS_COLUMNS).single();
    if (errorUpload) throw errorUpload;
    if (!upload) throw Object.assign(new Error("No se pudo leer la fila del lote."), { status: 500 });
    registro.uploadId = upload.id ?? uploadId;
    // (5) insertar complementos, operaciones y documentos con su sesion_id.
    // Las inserciones son por lote y en orden de entrada: la base
    // devuelve las filas en ese mismo orden, así que el índice de cada
    // fila creada es el de su fila del modelo y los enlaces se resuelven
    // por posición (complementoId/operacionId internos del modelo).
    const mapaComplementos = new Map();
    if (modelo.complementos.length) {
      const filas = modelo.complementos.map((complemento) => ({
        usuario_ref: usuarioRef, sesion_id: sesionId, empresa_id: empresaId, rfc,
        rfc_emisor: complemento.rfcEmisor, rfc_receptor: complemento.rfcReceptor,
        uuid_cfdi: complemento.uuid, folio: null, fecha: complemento.fecha,
        total: complemento.total, upload_id: uploadId,
      }));
      const { data, error } = await client.from("pagos_complementos").insert(filas).select("id");
      if (error) throw error;
      const creados = data || [];
      if (creados.length !== filas.length) throw Object.assign(new Error("No se pudieron guardar todos los complementos."), { status: 500 });
      registro.complementoIds = creados.map((fila) => fila.id);
      modelo.complementos.forEach((complemento, i) => mapaComplementos.set(complemento.id, creados[i].id));
    }
    const mapaOperaciones = new Map();
    if (modelo.operaciones.length) {
      const filas = modelo.operaciones.map((operacion) => ({
        usuario_ref: usuarioRef, sesion_id: sesionId, rfc,
        complemento_id: mapaComplementos.get(operacion.complementoId) ?? null,
        fecha_pago: operacion.fechaPago, forma_pago: operacion.formaPago, moneda_p: operacion.moneda,
        monto: operacion.monto, num_operacion: operacion.numOperacion,
        banco_ordenante: operacion.nomBancoOrdExt, cuenta_ordenante: operacion.ctaOrdenante,
        cuenta_beneficiario: operacion.ctaBeneficiario,
      }));
      const { data, error } = await client.from("pagos_operaciones").insert(filas).select("id");
      if (error) throw error;
      const creados = data || [];
      if (creados.length !== filas.length) throw Object.assign(new Error("No se pudieron guardar todas las operaciones."), { status: 500 });
      registro.operacionIds = creados.map((fila) => fila.id);
      modelo.operaciones.forEach((operacion, i) => mapaOperaciones.set(operacion.id, creados[i].id));
    }
    if (modelo.documentos.length) {
      const filas = modelo.documentos.map((documento) => ({
        usuario_ref: usuarioRef, sesion_id: sesionId, rfc,
        operacion_id: mapaOperaciones.get(documento.operacionId) ?? null,
        id_documento: documento.idDocumento, serie: documento.serie, folio: documento.folio,
        num_parcialidad: documento.numParcialidad, imp_saldo_ant: documento.impSaldoAnt,
        imp_pagado: documento.impPagado, moneda_dr: documento.monedaDR,
        // imp_saldo_insoluto NO se escribe: es GENERATED ALWAYS AS
        // (imp_saldo_ant - imp_pagado) STORED en la base (Paso 6).
      }));
      const { data, error } = await client.from("pagos_documentos").insert(filas).select("id");
      if (error) throw error;
      const creados = data || [];
      if (creados.length !== filas.length) throw Object.assign(new Error("No se pudieron guardar todos los documentos."), { status: 500 });
      registro.documentoIds = creados.map((fila) => fila.id);
    }
    // (6) generar el libro diario (Paso 17).
    const documentosPorOperacion = new Map();
    for (const documento of modelo.documentos) {
      const lista = documentosPorOperacion.get(documento.operacionId) || [];
      lista.push(documento);
      documentosPorOperacion.set(documento.operacionId, lista);
    }
    const complementosPorId = new Map(modelo.complementos.map((complemento) => [complemento.id, complemento]));
    const entradas = modelo.operaciones.map((operacion) => ({
      operacion,
      operacionId: mapaOperaciones.get(operacion.id),
      complemento: complementosPorId.get(operacion.complementoId) || null,
      documentos: documentosPorOperacion.get(operacion.id) || [],
    }));
    const asientos = await generarAsientosLibroDiario(client, { usuarioRef, rfc, sesionId, entradas });
    registro.libroIds = asientos.creados.map((fila) => fila.id);
    const reporte = construirReporteParseo({ modelo, errores: modelo.errores, total: files.length });
    return { data: { upload, reporte, asientos: asientos.creados.length } };
  } catch (error) {
    await revertirIngestaPagos(client, registro);
    throw error;
  }
}

export async function handlePagosUploads(request, response, env = process.env, deps = {}) {
  // Cabeceras en todas las respuestas y límite por IP, ANTES de la
  // autenticación: la ingesta es la ruta más pesada de Pagos (un ZIP
  // de hasta 25 MB, parseo y cientos de inserciones), así que tiene su
  // propio límite, 10/10 min por IP, no el compartido de 60.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosUploads").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    const body = await readJson(request, MAX_UPLOAD_BODY_BYTES);
    const input = assertObject(body);
    // (1) validar la jerarquía completa y el formato de RFC, tipo y tamaño del ZIP.
    const rfc = validarRfcPagos(input.rfc);
    if (typeof input.sesion_id !== "string" || !input.sesion_id.trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para subir un ZIP."), { status: 400 });
    }
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc, sesionId: input.sesion_id });
    const nombreArchivo = validarNombreArchivoZip(input.nombre_archivo);
    const zipBytes = decodificarZipBase64(input.archivo);
    const resultado = await ingestarZipPagos(client, {
      usuarioRef, rfc, sesionId: jerarquia.sesionId, empresaId: jerarquia.empresaId,
      nombreArchivo, zipBytes,
    });
    return sendJson(response, 201, resultado);
  } catch (error) {
    // Un ZIP que no es ZIP, vacío o demasiado grande es error del
    // cliente (400/413) con el mensaje del motor, no un 500.
    if (error instanceof PagosZipError) {
      const status = error.code === "ZIP_TOO_LARGE" ? 413 : 400;
      return sendJson(response, status, { error: error.message });
    }
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    // Los errores que la ruta ya lanzó con estado y mensaje claro
    // (jerarquía, nombre, ZIP, duplicado deliberado) se devuelven tal
    // cual; solo los errores de la base se traducen a lenguaje llano.
    // El 409 de la base (la carrera entre dos llamadas simultáneas: un
    // comprobante del ZIP que ya está en la sesión) lleva el mensaje
    // de errorMessage con el contexto "upload".
    const mensaje = (status === 409 && Number.isInteger(error?.status))
      ? error.message
      : (status === 500 || status === 409 ? errorMessage(error, "upload") : error.message);
    return sendJson(response, status, { error: mensaje });
  }
}

// Fase 3, Paso 15 — GET /api/pagos/detalle y GET /api/pagos/registro.
//
// Dos rutas de lectura que exigen usuario, RFC y sesión, validan la
// cadena con el ayudante compartido y devuelven, respectivamente, los
// documentos y las operaciones de esa sesión, con el mismo orden y las
// mismas columnas que las vistas de la Fase 2 ya muestran. Las rutas
// sirven los datos guardados por la ingesta (Paso 14): no re-parsean
// el ZIP ni recalculan nada.
//
// - Detalle: una fila por documento, con los mismos doce campos que
//   filasDetallePagos (Fase 2, Paso 7): id, operacionId,
//   complementoId, idDocumento, serie, folio, complementoUuid,
//   numParcialidad, impSaldoAnt, impPagado, impSaldoInsoluto y estado.
//   Los enlaces (id, operacionId, complementoId) son los UUID de la
//   base, no los enteros secuenciales del modelo en cliente: el
//   modelo los numera por carga y la base los fija al insertar. Las
//   columnas visibles son las mismas, en el mismo orden.
// - Registro: una fila por operación, con los mismos once campos que
//   filasRegistroPagos (Fase 2, Paso 9): id, complementoId,
//   documentos, fechaPago, formaPago, moneda, monto, numOperacion,
//   nomBancoOrdExt, ctaOrdenante y ctaBeneficiario. Las cuentas se
//   sirven tal cual: el enmascarado a los últimos 4 es de la vista al
//   dibujar (Fase 2, Paso 9), no de la ruta.
// - El insoluto que se sirve es el de la base (GENERATED ALWAYS AS
//   imp_saldo_ant - imp_pagado, Paso 6), y el estado se deriva de él
//   con la misma regla que el modelo en cliente (Fase 1, Paso 9):
//   liquidado si |insoluto| <= tolerancia, si no con saldo; null sin
//   insoluto. Para el fixture, el insoluto del XML y el de la base
//   coinciden (V2 limpia), así que el estado coincide con el del
//   cliente fila a fila; si difirieran, la V2 del cliente lo marcaría,
//   no la ruta.
// - La fecha de pago se sirve como la guarda la base: la columna es
//   `date` (Paso 5, el plan la escribe así), así que la hora del XML
//   no sobrevive a la ingesta y la ruta devuelve la fecha ("2026-01-05")
//   donde el modelo en cliente lleva el instante ("2026-01-05T09:00:00").
//   Es la única diferencia de forma entre la salida de la ruta y la
//   fila del cliente, y el test de comparación la fija así. Con ella
//   va una segunda: entre operaciones del mismo día, el cliente
//   ordena por la hora y la ruta por el orden de la ingesta, porque la
//   hora ya no está en la base para desempatar. El fixture lo muestra
//   con OP-2026-010A (09:00) y OP-2026-010B (10:00) el mismo día.
// - Sin filtros nuevos en el servidor en este paso: primero paridad
//   exacta con lo que la Fase 2 ya hacía en cliente. El filtro por
//   estado de Detalle y el salto Registro→Detalle siguen viviendo en
//   el cliente, sobre estas filas.

// La misma regla que derivarEstadoDocumento en core/model.js (Fase 1,
// Paso 9), aplicada al insoluto que guarda la base. No se importa de
// model.js porque allí es interna; la tolerancia sí es la única, de
// PAGOS_DEFAULTS, para que ninguna regla acepte con una tolerancia lo
// que otra rechaza con otra.
function derivarEstadoDocumentoPagos(impSaldoInsoluto) {
  if (
    impSaldoInsoluto === null
    || impSaldoInsoluto === undefined
    || Number.isNaN(impSaldoInsoluto)
  ) {
    return null;
  }
  return Math.abs(impSaldoInsoluto) <= PAGOS_DEFAULTS.tolerancia
    ? "liquidado"
    : "con saldo";
}

// Construye las filas de Detalle desde las filas de la base, con la
// misma forma y el mismo orden que filasDetallePagos: por complemento
// (en el orden en que la base los devuelve, que es el orden de la
// ingesta) y parcialidad; la parcialidad sin valor va al final. Un
// documento sin operación o sin complemento queda sin enlace (null) y
// ordena como el -1 del cliente: primero. Función pura.
function filasDetalleDesdeBase({ documentos = [], operaciones = [], complementos = [] } = {}) {
  const operacionesPorId = new Map((operaciones || []).map((operacion) => [operacion.id, operacion]));
  const complementosPorId = new Map((complementos || []).map((complemento) => [complemento.id, complemento]));
  const indiceComplemento = new Map((complementos || []).map((complemento, indice) => [complemento.id, indice]));
  const filas = (documentos || []).map((documento) => {
    const operacion = operacionesPorId.get(documento.operacion_id) || null;
    const complemento = operacion ? complementosPorId.get(operacion.complemento_id) || null : null;
    return {
      id: documento.id ?? null,
      operacionId: documento.operacion_id ?? null,
      complementoId: complemento ? complemento.id ?? null : null,
      idDocumento: documento.id_documento ?? null,
      serie: documento.serie ?? null,
      folio: documento.folio ?? null,
      complementoUuid: complemento ? complemento.uuid_cfdi ?? null : null,
      numParcialidad: documento.num_parcialidad ?? null,
      impSaldoAnt: documento.imp_saldo_ant ?? null,
      impPagado: documento.imp_pagado ?? null,
      impSaldoInsoluto: documento.imp_saldo_insoluto ?? null,
      estado: derivarEstadoDocumentoPagos(documento.imp_saldo_insoluto ?? null),
    };
  });
  filas.sort((a, b) => {
    const ordenA = indiceComplemento.has(a.complementoId) ? indiceComplemento.get(a.complementoId) : -1;
    const ordenB = indiceComplemento.has(b.complementoId) ? indiceComplemento.get(b.complementoId) : -1;
    if (ordenA !== ordenB) return ordenA - ordenB;
    if (a.numParcialidad == null && b.numParcialidad == null) return 0;
    if (a.numParcialidad == null) return 1;
    if (b.numParcialidad == null) return -1;
    return a.numParcialidad - b.numParcialidad;
  });
  return filas;
}

// Construye las filas de Registro desde las filas de la base, con la
// misma forma y el mismo orden que filasRegistroPagos: por fechaPago
// descendente; la operación sin fecha va al final. Entre operaciones
// del mismo día manda el orden en que llegaron (la hora no sobrevive
// a la columna `date`, así que no hay con qué desempatar por hora
// como hace el cliente). `documentos` es la lista de UUID de los
// documentos de la operación, el enlace que el Paso 10 usa para saltar
// de Registro a Detalle. Función pura.
function filasRegistroDesdeBase({ operaciones = [], documentos = [] } = {}) {
  const documentosPorOperacion = new Map();
  for (const documento of documentos || []) {
    const lista = documentosPorOperacion.get(documento.operacion_id) || [];
    lista.push(documento.id);
    documentosPorOperacion.set(documento.operacion_id, lista);
  }
  const filas = (operaciones || []).map((operacion) => ({
    id: operacion.id ?? null,
    complementoId: operacion.complemento_id ?? null,
    documentos: documentosPorOperacion.get(operacion.id) || [],
    fechaPago: operacion.fecha_pago ?? null,
    formaPago: operacion.forma_pago ?? null,
    moneda: operacion.moneda_p ?? null,
    monto: operacion.monto ?? null,
    numOperacion: operacion.num_operacion ?? null,
    nomBancoOrdExt: operacion.banco_ordenante ?? null,
    ctaOrdenante: operacion.cuenta_ordenante ?? null,
    ctaBeneficiario: operacion.cuenta_beneficiario ?? null,
  }));
  filas.sort((a, b) => {
    if (a.fechaPago == null && b.fechaPago == null) return 0;
    if (a.fechaPago == null) return 1;
    if (b.fechaPago == null) return -1;
    if (a.fechaPago === b.fechaPago) return 0;
    return a.fechaPago < b.fechaPago ? 1 : -1;
  });
  return filas;
}

async function listarDetallePagos(client, { usuarioRef, rfc, sesionId }) {
  const { data: documentos, error: errorDocumentos } = await client.from("pagos_documentos")
    .select(DETALLE_DOCUMENTOS_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId).limit(FILAS_PAGOS_MAX);
  if (errorDocumentos) throw errorDocumentos;
  const { data: operaciones, error: errorOperaciones } = await client.from("pagos_operaciones")
    .select(DETALLE_OPERACIONES_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId).limit(FILAS_PAGOS_MAX);
  if (errorOperaciones) throw errorOperaciones;
  // Los complementos se piden en orden de creación: la ingesta los
  // escribe en el orden del modelo en una sola inserción, así que ese
  // orden es el orden por complemento de la vista de Detalle.
  const { data: complementos, error: errorComplementos } = await client.from("pagos_complementos")
    .select(DETALLE_COMPLEMENTOS_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId)
    .order("created_at", { ascending: true }).limit(FILAS_PAGOS_MAX);
  if (errorComplementos) throw errorComplementos;
  return { data: filasDetalleDesdeBase({ documentos: documentos || [], operaciones: operaciones || [], complementos: complementos || [] }) };
}

async function listarRegistroPagos(client, { usuarioRef, rfc, sesionId }) {
  const { data: operaciones, error: errorOperaciones } = await client.from("pagos_operaciones")
    .select(REGISTRO_OPERACIONES_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId).limit(FILAS_PAGOS_MAX);
  if (errorOperaciones) throw errorOperaciones;
  const { data: documentos, error: errorDocumentos } = await client.from("pagos_documentos")
    .select(REGISTRO_DOCUMENTOS_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId).limit(FILAS_PAGOS_MAX);
  if (errorDocumentos) throw errorDocumentos;
  return { data: filasRegistroDesdeBase({ operaciones: operaciones || [], documentos: documentos || [] }) };
}

export async function handlePagosDetalle(request, response, env = process.env, deps = {}) {
  // Cabeceras en todas las respuestas y límite por IP, ANTES de la
  // autenticación, como en las demás rutas: las lecturas reutilizan el
  // límite compartido pagosEmpresas (60/10 min por IP), no el de la
  // ingesta: son lecturas ligeras, sin ZIP ni inserciones.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    const rfcQuery = leerRfcQuery(request);
    const sesionIdQuery = leerSesionIdQuery(request);
    if (rfcQuery === null || rfcQuery === undefined) {
      throw Object.assign(new Error("El RFC es obligatorio para consultar el detalle."), { status: 400 });
    }
    if (sesionIdQuery === null || sesionIdQuery === undefined || !String(sesionIdQuery).trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para consultar el detalle."), { status: 400 });
    }
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery, sesionId: sesionIdQuery });
    return sendJson(response, 200, await listarDetallePagos(client, jerarquia));
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error) : error.message });
  }
}

export async function handlePagosRegistro(request, response, env = process.env, deps = {}) {
  // Mismo preámbulo que handlePagosDetalle: cabeceras, límite
  // compartido pagosEmpresas (60/10 min por IP) y origen, antes de la
  // autenticación.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    const rfcQuery = leerRfcQuery(request);
    const sesionIdQuery = leerSesionIdQuery(request);
    if (rfcQuery === null || rfcQuery === undefined) {
      throw Object.assign(new Error("El RFC es obligatorio para consultar el registro."), { status: 400 });
    }
    if (sesionIdQuery === null || sesionIdQuery === undefined || !String(sesionIdQuery).trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para consultar el registro."), { status: 400 });
    }
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery, sesionId: sesionIdQuery });
    return sendJson(response, 200, await listarRegistroPagos(client, jerarquia));
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error) : error.message });
  }
}

// Fase 4, Paso 3 — Reconstruye el modelo congelado (Fase 1, Paso 8)
// desde las filas de la base de una sesión: la inversa exacta de la
// ingesta del Paso 14, que escribió esas mismas filas desde el
// modelo. Función pura: recibe las tres tablas y devuelve el modelo
// con la misma forma que buildPagosModel, con ids internos
// secuenciales en el orden de entrada y enlaces por esos ids.
//
// Mapeo, campo por campo (lo que la ingesta guardó y lo que no):
// - Complemento: uuid <- uuid_cfdi, fecha <- fecha, rfcEmisor <-
//   rfc_emisor, rfcReceptor <- rfc_receptor, total <- total. `folio`
//   no se mapea: la ingesta lo escribe siempre null y el modelo no
//   lleva folio de comprobante. `archivo` no se puede recuperar: la
//   base no guarda el nombre del XML de cada complemento (solo el
//   nombre del ZIP, en pagos_uploads), así que es null; aggregate.js
//   solo lo usa en la lista de duplicados excluidos y el Resumen
//   devuelve el conteo, no la lista, así que no mueve ningún KPI.
// - Operación: fechaPago <- fecha_pago (columna `date`: la hora no
//   sobrevive a la ingesta, como ya documenta el Paso 15; el Resumen
//   no usa fechas), formaPago <- forma_pago, moneda <- moneda_p,
//   monto <- monto, numOperacion <- num_operacion, nomBancoOrdExt <-
//   banco_ordenante, ctaOrdenante <- cuenta_ordenante,
//   ctaBeneficiario <- cuenta_beneficiario. rfcEmisorCtaOrd y
//   rfcEmisorCtaBen son null: la tabla no los guarda (el plan no los
//   lista en el Paso 5; decisión abierta 10 de la Fase 3).
// - Documento: idDocumento <- id_documento, serie <- serie, folio <-
//   folio, monedaDR <- moneda_dr, numParcialidad <-
//   num_parcialidad, impSaldoAnt <- imp_saldo_ant, impPagado <-
//   imp_pagado, impSaldoInsoluto <- imp_saldo_insoluto (el generado
//   por la base, GENERATED ALWAYS AS imp_saldo_ant - imp_pagado:
//   el insoluto del XML no se guarda, así que el estado que deriva
//   el Resumen es el del insoluto aritmético, el mismo que sirven
//   Detalle y Registro; si el XML traía un insoluto distinto, la
//   validación V2 ya lo marcó en la carga y aquí no se re-juzga).
//   `estado` se deriva de ese insoluto con la misma regla que el
//   modelo (derivarEstadoDocumentoPagos, tolerancia única): el
//   estado no se guarda en la base, se deriva al reconstruir, como
//   lo deriva buildPagosModel al construir.
// - `errores` y `noAplica` son []: los errores de parseo de la
//   carga no son filas de la sesión guardada (la auditoría del
//   lote solo guarda conteos), así que no hay nada que reconstruir.
// - Filas huérfanas (operación sin complemento, documento sin
//   operación) no entran en el modelo: la FK de la base impide que
//   existan por ingesta, así que solo podrían venir de datos
//   corruptos a mano; se descartan en silencio, sin inventar un
//   enlace ni contar una fila sin dueño.
function modeloDesdeBase({ documentos = [], operaciones = [], complementos = [] } = {}) {
  const complementosModelo = [];
  const mapaComplementos = new Map();
  for (const complemento of complementos || []) {
    const id = complementosModelo.length;
    if (complemento?.id !== null && complemento?.id !== undefined) {
      mapaComplementos.set(complemento.id, id);
    }
    complementosModelo.push({
      id,
      archivo: null,
      uuid: complemento?.uuid_cfdi ?? null,
      fecha: complemento?.fecha ?? null,
      rfcEmisor: complemento?.rfc_emisor ?? null,
      rfcReceptor: complemento?.rfc_receptor ?? null,
      total: complemento?.total ?? null,
      operaciones: [],
    });
  }
  const operacionesModelo = [];
  const mapaOperaciones = new Map();
  for (const operacion of operaciones || []) {
    const complementoId = mapaComplementos.get(operacion?.complemento_id);
    if (complementoId === undefined) continue;
    const id = operacionesModelo.length;
    if (operacion?.id !== null && operacion?.id !== undefined) {
      mapaOperaciones.set(operacion.id, id);
    }
    operacionesModelo.push({
      id,
      complementoId,
      fechaPago: operacion?.fecha_pago ?? null,
      formaPago: operacion?.forma_pago ?? null,
      moneda: operacion?.moneda_p ?? null,
      monto: operacion?.monto ?? null,
      numOperacion: operacion?.num_operacion ?? null,
      rfcEmisorCtaOrd: null,
      nomBancoOrdExt: operacion?.banco_ordenante ?? null,
      ctaOrdenante: operacion?.cuenta_ordenante ?? null,
      rfcEmisorCtaBen: null,
      ctaBeneficiario: operacion?.cuenta_beneficiario ?? null,
      documentos: [],
    });
    complementosModelo[complementoId].operaciones.push(id);
  }
  const documentosModelo = [];
  for (const documento of documentos || []) {
    const operacionId = mapaOperaciones.get(documento?.operacion_id);
    if (operacionId === undefined) continue;
    const id = documentosModelo.length;
    documentosModelo.push({
      id,
      operacionId,
      idDocumento: documento?.id_documento ?? null,
      serie: documento?.serie ?? null,
      folio: documento?.folio ?? null,
      monedaDR: documento?.moneda_dr ?? null,
      numParcialidad: documento?.num_parcialidad ?? null,
      impSaldoAnt: documento?.imp_saldo_ant ?? null,
      impPagado: documento?.imp_pagado ?? null,
      impSaldoInsoluto: documento?.imp_saldo_insoluto ?? null,
      estado: derivarEstadoDocumentoPagos(documento?.imp_saldo_insoluto ?? null),
    });
    operacionesModelo[operacionId].documentos.push(id);
  }
  return { complementos: complementosModelo, operaciones: operacionesModelo, documentos: documentosModelo, errores: [], noAplica: [] };
}

async function listarResumenPagos(client, { usuarioRef, rfc, sesionId }) {
  // Los complementos se piden en orden de creación: la ingesta los
  // escribe en el orden del modelo en una sola inserción, así que ese
  // orden es el orden de los ids internos del modelo reconstruido.
  // Las operaciones y los documentos se piden igual, por la misma
  // razón. El orden no mueve ningún KPI (los conteos, las sumas y la
  // distribución no dependen del orden), pero el modelo reconstruido
  // queda con los mismos ids que el modelo de la carga.
  const { data: complementos, error: errorComplementos } = await client.from("pagos_complementos")
    .select(RESUMEN_COMPLEMENTOS_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId)
    .order("created_at", { ascending: true }).limit(FILAS_PAGOS_MAX);
  if (errorComplementos) throw errorComplementos;
  const { data: operaciones, error: errorOperaciones } = await client.from("pagos_operaciones")
    .select(RESUMEN_OPERACIONES_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId)
    .order("created_at", { ascending: true }).limit(FILAS_PAGOS_MAX);
  if (errorOperaciones) throw errorOperaciones;
  const { data: documentos, error: errorDocumentos } = await client.from("pagos_documentos")
    .select(RESUMEN_DOCUMENTOS_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId)
    .order("created_at", { ascending: true }).limit(FILAS_PAGOS_MAX);
  if (errorDocumentos) throw errorDocumentos;
  const modelo = modeloDesdeBase({ documentos: documentos || [], operaciones: operaciones || [], complementos: complementos || [] });
  return { data: resumenPagos(modelo) };
}

export async function handlePagosResumen(request, response, env = process.env, deps = {}) {
  // Mismo preámbulo que handlePagosDetalle: cabeceras, límite
  // compartido pagosEmpresas (60/10 min por IP) y origen, antes de la
  // autenticación: es una lectura ligera, sin ZIP ni inserciones.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    const rfcQuery = leerRfcQuery(request);
    const sesionIdQuery = leerSesionIdQuery(request);
    if (rfcQuery === null || rfcQuery === undefined) {
      throw Object.assign(new Error("El RFC es obligatorio para consultar el resumen."), { status: 400 });
    }
    if (sesionIdQuery === null || sesionIdQuery === undefined || !String(sesionIdQuery).trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para consultar el resumen."), { status: 400 });
    }
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery, sesionId: sesionIdQuery });
    return sendJson(response, 200, await listarResumenPagos(client, jerarquia));
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error) : error.message });
  }
}

function leerPeriodoQuery(request) {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    return url.searchParams.get("periodo");
  } catch { return null; }
}

// El periodo es un mes ("AAAA-MM") o un ejercicio ("AAAA"): el plan
// no fija el nombre del parámetro, así que es `periodo` con ese
// formato. Sin periodo no hay filtro de fecha (toda la sesión).
// Devuelve el rango [inicio, fin) en fechas ISO, para filtrar con
// .gte("fecha", inicio).lt("fecha", fin): la columna fecha es `date`
// (Paso 5), así que el límite superior exclusivo es el primer día del
// mes o del año siguiente. Un formato inválido es 400, no un rango
// inventado. La consulta usa el índice
// libro_diario_usuario_rfc_sesion_fecha_idx (Paso 7): partición más
// fecha, en ese orden.
function parsearPeriodoLibro(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const texto = String(valor).trim();
  const mes = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(texto);
  if (mes) {
    const ano = Number(mes[1]);
    const mesNum = Number(mes[2]);
    const siguiente = mesNum === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mesNum + 1).padStart(2, "0")}-01`;
    return { tipo: "mes", valor: texto, inicio: `${ano}-${String(mesNum).padStart(2, "0")}-01`, fin: siguiente };
  }
  const ejercicio = /^(\d{4})$/.exec(texto);
  if (ejercicio) {
    const ano = Number(ejercicio[1]);
    return { tipo: "ejercicio", valor: texto, inicio: `${ano}-01-01`, fin: `${ano + 1}-01-01` };
  }
  throw Object.assign(new Error("El periodo no es válido. Usa AAAA-MM para un mes o AAAA para un ejercicio."), { status: 400 });
}

// Los totales se suman en céntimos enteros, como calcularTotalPagado:
// sumar los decimales tal cual acumula el error del flotante
// (0.1 + 0.2 no es 0.3). Un debe o haber null es 0: el asiento existe
// aunque una de sus columnas no tenga importe. `diferencia` es
// debe − haber, en pesos con dos decimales.
function totalesLibroDiario(asientos) {
  let centavosDebe = 0;
  let centavosHaber = 0;
  for (const asiento of asientos || []) {
    if (typeof asiento?.debe === "number" && Number.isFinite(asiento.debe)) centavosDebe += Math.round(asiento.debe * 100);
    if (typeof asiento?.haber === "number" && Number.isFinite(asiento.haber)) centavosHaber += Math.round(asiento.haber * 100);
  }
  const debe = redondearADosDecimales(centavosDebe / 100);
  const haber = redondearADosDecimales(centavosHaber / 100);
  const diferencia = redondearADosDecimales((centavosDebe - centavosHaber) / 100);
  return { debe, haber, balanceado: centavosDebe === centavosHaber, diferencia };
}

// Las filas del libro en la forma que las consumirá quien lo lea: las
// columnas de la base en camelCase, en orden de libro — fecha
// ascendente, folio ascendente, y dentro de un folio el Debe (Bancos)
// antes que el Haber (Clientes). El asiento sin fecha va al final: en
// Postgres, ORDER BY fecha ASC deja los NULL al final, y el orden
// aquí lo reproduce. La consulta ya ordena por fecha (índice); el
// mapeador fija el orden completo, como en Detalle y Registro.
function asientosLibroDesdeBase({ asientos = [] } = {}) {
  const filas = (asientos || []).map((asiento) => ({
    id: asiento?.id ?? null,
    fecha: asiento?.fecha ?? null,
    cuenta: asiento?.cuenta ?? null,
    concepto: asiento?.concepto ?? null,
    debe: typeof asiento?.debe === "number" ? asiento.debe : null,
    haber: typeof asiento?.haber === "number" ? asiento.haber : null,
    referenciaTipo: asiento?.referencia_tipo ?? null,
    referenciaId: asiento?.referencia_id ?? null,
    folio: asiento?.folio ?? null,
  }));
  const porFecha = (fila) => (typeof fila.fecha === "string" && fila.fecha ? fila.fecha : "9999-12-31");
  filas.sort((a, b) => {
    if (porFecha(a) !== porFecha(b)) return porFecha(a) < porFecha(b) ? -1 : 1;
    if ((a.folio ?? "") !== (b.folio ?? "")) return (a.folio ?? "") < (b.folio ?? "") ? -1 : 1;
    if ((a.cuenta ?? "") !== (b.cuenta ?? "")) return (a.cuenta ?? "") < (b.cuenta ?? "") ? -1 : 1;
    return 0;
  });
  return filas;
}

async function listarLibroDiarioPagos(client, { usuarioRef, rfc, sesionId, periodo = null }) {
  let query = client.from("libro_diario")
    .select(LIBRO_DIARIO_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId);
  if (periodo) query = query.gte("fecha", periodo.inicio).lt("fecha", periodo.fin);
  const { data: asientos, error } = await query.order("fecha", { ascending: true }).limit(FILAS_PAGOS_MAX);
  if (error) throw error;
  const filas = asientosLibroDesdeBase({ asientos: asientos || [] });
  const totales = totalesLibroDiario(filas);
  return {
    data: {
      asientos: filas,
      totales: { debe: totales.debe, haber: totales.haber },
      balanceado: totales.balanceado,
      integridad: { ok: totales.balanceado, diferencia: totales.diferencia },
      periodo: periodo ? periodo.valor : null,
    },
  };
}

export async function handlePagosLibroDiario(request, response, env = process.env, deps = {}) {
  // Mismo preámbulo que handlePagosDetalle: cabeceras, límite
  // compartido pagosEmpresas (60/10 min por IP) y origen, antes de la
  // autenticación. Es una lectura ligera, sin ZIP ni inserciones.
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (request.method !== "GET") return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    const rfcQuery = leerRfcQuery(request);
    const sesionIdQuery = leerSesionIdQuery(request);
    if (rfcQuery === null || rfcQuery === undefined) {
      throw Object.assign(new Error("El RFC es obligatorio para consultar el libro diario."), { status: 400 });
    }
    if (sesionIdQuery === null || sesionIdQuery === undefined || !String(sesionIdQuery).trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para consultar el libro diario."), { status: 400 });
    }
    const periodo = parsearPeriodoLibro(leerPeriodoQuery(request));
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery, sesionId: sesionIdQuery });
    return sendJson(response, 200, await listarLibroDiarioPagos(client, { ...jerarquia, periodo }));
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error) : error.message });
  }
}

// Fase 3, Paso 18 — GET y PUT /api/pagos/borrador, el borrador
// persistente por sesión.
//
// PUT guarda el estado de trabajo de la sesión activa y GET lo
// recupera al abrir la sesión. Una sesión, un borrador: el UNIQUE
// (usuario_ref, rfc, sesion_id) de pagos_borradores (Paso 8) hace
// posible el upsert, y la actualización es el `ON CONFLICT` de esta
// ruta, que el plan ordena explícitamente: un segundo PUT no crea
// una segunda fila, actualiza la misma y estampa `updated_at` de
// nuevo (la columna no tiene valor por defecto: la ruta lo escribe
// en cada guardado, Paso 8).
//
// - `estado` es el estado de trabajo tal cual lo guarda el cliente,
//   sin esquema propio en la ruta: la ruta solo exige que sea un
//   objeto plano (ni null, ni lista, ni texto, ni número) y lo
//   guarda íntegro en el jsonb. El cliente es dueño de su forma y
//   evoluciona con las fases (pestaña, filtro, validaciones
//   activas, y el modelo de la carga si decide guardarlo: el
//   fixture serializado pesa 8.432 bytes, por eso el tope del
//   cuerpo es 256 KB y no los 32 KB de las demás rutas).
// - GET sin borrador devuelve 200 con `{ data: null }`, no un
//   error: la sesión existe y simplemente aún no tiene borrador.
//   GET de una sesión que no es la del usuario, o sin un nivel de
//   la jerarquía, devuelve error y ningún dato, como las demás rutas.
// - Sin sesión activa no se guarda nada (plan, NO SE TOCA): el PUT
//   exige `sesion_id` y que la sesión exista bajo ese usuario y ese
//   RFC; sin ella se rechaza con el motivo, nunca se inventa una
//   sesión "por defecto".
// - El usuario dueño lo fija el servidor desde el token, igual que
//   en los Pasos 12-17: un `usuario_ref` declarado por el cliente
//   en el cuerpo se ignora, nunca se estampa.

function validarEstadoBorrador(estado) {
  if (!estado || typeof estado !== "object" || Array.isArray(estado)) {
    throw Object.assign(new Error("El borrador debe ser un objeto con el estado de trabajo de la sesión."), { status: 400 });
  }
  return estado;
}

async function leerBorradorPagos(client, { usuarioRef, rfc, sesionId }) {
  const { data, error } = await client.from("pagos_borradores")
    .select(BORRADOR_COLUMNS)
    .eq("usuario_ref", usuarioRef).eq("rfc", rfc).eq("sesion_id", sesionId).maybeSingle();
  if (error) throw error;
  return { data: data ?? null };
}

async function guardarBorradorPagos(client, { usuarioRef, rfc, sesionId, estado }) {
  const { data, error } = await client.from("pagos_borradores")
    .upsert(
      { usuario_ref: usuarioRef, rfc, sesion_id: sesionId, estado, updated_at: new Date().toISOString() },
      { onConflict: "usuario_ref,rfc,sesion_id" },
    )
    .select(BORRADOR_COLUMNS).single();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("No se pudo leer el borrador guardado."), { status: 500 });
  return { status: 200, body: { data } };
}

export async function handlePagosBorrador(request, response, env = process.env, deps = {}) {
  // Mismo preámbulo que las demás rutas: cabeceras en todas las
  // respuestas y límite por IP, ANTES de la autenticación. El
  // borrador reutiliza el límite compartido pagosEmpresas (60/10 min
  // por IP): es una lectura o una escritura pequeña, sin ZIP ni
  // inserciones por lote, así que no necesita el límite propio de la
  // ingesta (Paso 12).
  applySecurityHeaders(response);
  const limit = rateLimiterFor("pagosEmpresas").check(request);
  if (!limit.allowed) {
    response.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return sendJson(response, 429, { error: "Demasiadas peticiones desde esta conexión; espera unos minutos." });
  }
  if (!originAllowed(request, env)) return sendJson(response, 403, { error: "Origen no autorizado." });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "Cache-Control": "no-store", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "X-Content-Type-Options": "nosniff" });
    return response.end();
  }
  if (!["GET", "PUT"].includes(request.method)) return sendJson(response, 405, { error: "Método no permitido." });
  try {
    const client = crearClientePagos(env, deps.createClientImpl || createClient);
    const usuarioRef = await resolverUsuarioPagos(client, request);
    if (request.method === "GET") {
      const rfcQuery = leerRfcQuery(request);
      const sesionIdQuery = leerSesionIdQuery(request);
      if (rfcQuery === null || rfcQuery === undefined) {
        throw Object.assign(new Error("El RFC es obligatorio para consultar el borrador."), { status: 400 });
      }
      if (sesionIdQuery === null || sesionIdQuery === undefined || !String(sesionIdQuery).trim()) {
        throw Object.assign(new Error("La sesión es obligatoria para consultar el borrador."), { status: 400 });
      }
      const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc: rfcQuery, sesionId: sesionIdQuery });
      return sendJson(response, 200, await leerBorradorPagos(client, jerarquia));
    }
    const body = await readJson(request, MAX_BORRADOR_BODY_BYTES);
    const input = assertObject(body);
    const rfc = validarRfcPagos(input.rfc);
    if (typeof input.sesion_id !== "string" || !input.sesion_id.trim()) {
      throw Object.assign(new Error("La sesión es obligatoria para guardar el borrador."), { status: 400 });
    }
    const jerarquia = await validarJerarquiaPagos(client, { usuarioRef, rfc, sesionId: input.sesion_id });
    const estado = validarEstadoBorrador(input.estado);
    const resultado = await guardarBorradorPagos(client, { ...jerarquia, estado });
    return sendJson(response, resultado.status || 200, resultado.body);
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "PGRST116" ? 404 : error?.code?.startsWith("23") ? 409 : 500;
    return sendJson(response, status, { error: status === 500 || status === 409 ? errorMessage(error, "borrador") : error.message });
  }
}

// Corrección del límite del plan Hobby de Vercel (máx. 12 funciones
// por despliegue): las 7 rutas /api/pagos/* vivían en 7 archivos
// finos en api/pagos/ y el proyecto sumaba 15 funciones, así que el
// despliegue de main@299cb80 falló el build con ese error. Desde
// aquí hay UNA sola función (api/pagos/[...ruta].js) que entra por
// este despachador, y el server.js raíz usa el mismo, para que el
// enrutado no diverja entre el desarrollo local y Vercel.
//
// El despachador solo enruta por el pathname exacto: no toca
// cabeceras, límite, origen, método ni cuerpo, porque cada handler
// ya hace todo eso primero (límite por IP antes de la autenticación,
// OPTIONS, 405 si el método no es el suyo). Por eso el límite de la
// ingesta (pagosUploads, 10/10 min) sigue siendo el suyo y las demás
// rutas siguen compartiendo pagosEmpresas (60/10 min): el
// despachador no conoce los buckets. Una ruta desconocida bajo
// /api/pagos/* responde 404 con la misma forma que el 404 de rutas
// desconocidas del server.js raíz ("No encontrado", texto plano),
// antes de tocar ningún handler y sin gastar límite ni consultar la
// base: en Vercel esa ruta no tenía función y también era 404.
const PAGOS_RUTAS = Object.freeze({
  "/api/pagos/empresas": handlePagosEmpresas,
  "/api/pagos/sesiones": handlePagosSesiones,
  "/api/pagos/uploads": handlePagosUploads,
  "/api/pagos/detalle": handlePagosDetalle,
  "/api/pagos/registro": handlePagosRegistro,
  "/api/pagos/resumen": handlePagosResumen,
  "/api/pagos/libro-diario": handlePagosLibroDiario,
  "/api/pagos/borrador": handlePagosBorrador,
});

export async function handlePagos(request, response, env = process.env, deps = {}) {
  let pathname = "";
  try {
    pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  } catch { pathname = ""; }
  const handler = PAGOS_RUTAS[pathname];
  if (!handler) {
    applySecurityHeaders(response);
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
    return response.end("No encontrado");
  }
  return handler(request, response, env, deps);
}

export const __test = {
  validarRfcPagos,
  normalizarRazonSocial,
  normalizarNombreSesionPagos,
  normalizarTipoSesionPagos,
  normalizarDescripcionSesionPagos,
  validarNombreArchivoZip,
  decodificarZipBase64,
  rutaBucketPagos,
  construirReporteParseo,
  calcularTotalPagado,
  generarAsientosLibroDiario,
  buscarComplementosDuplicados,
  ingestarZipPagos,
  derivarEstadoDocumentoPagos,
  filasDetalleDesdeBase,
  filasRegistroDesdeBase,
  listarDetallePagos,
  listarRegistroPagos,
  modeloDesdeBase,
  listarResumenPagos,
  leerPeriodoQuery,
  parsearPeriodoLibro,
  totalesLibroDiario,
  asientosLibroDesdeBase,
  listarLibroDiarioPagos,
  validarEstadoBorrador,
  leerBorradorPagos,
  guardarBorradorPagos,
  leerRfcQuery,
  leerSesionIdQuery,
  errorMessage,
  getBearerToken,
  getConfigPagos,
  validarJerarquiaPagos,
  resolverUsuarioPagos,
};
