// Fase 4, Paso 3 — Test de la ruta GET /api/pagos/resumen.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que las rutas de Detalle y Registro del Paso 15), así que no
// necesitan proyecto en vivo ni claves reales: la verificación contra
// NoraCFDI queda como paso manual pendiente con los comandos exactos
// en el PARCHE.
//
// Lo que fija este test:
// - Paridad número a número con el módulo (verificación inmediata
//   del plan): para el fixture, el resumen que devuelve la ruta
//   coincide con resumenPagos(modeloCliente()) — la ruta y el módulo
//   son el mismo código, porque la ruta reconstruye el modelo desde
//   las filas de la sesión (modeloDesdeBase) y calcula con
//   aggregate.js, sin duplicar el cálculo.
// - La reconstrucción del modelo (modeloDesdeBase) es la inversa
//   exacta de la ingesta del Paso 14: cada campo de la fila va al
//   campo del modelo que la ingesta escribió desde él; lo que la
//   base no guarda llega como null (el nombre del XML por
//   complemento, los RFC de las cuentas) y el estado se deriva del
//   insoluto generado por la base, no del insoluto del XML (que no
//   sobrevive a la ingesta: la columna es GENERATED ALWAYS AS
//   imp_saldo_ant - imp_pagado, Paso 6). Las filas huérfanas no
//   entran en el modelo.
// - La jerarquía se exige completa: sin token 401, sin RFC o sin
//   sesión 400, con una sesión de otro RFC o de otro usuario 400, y
//   ningún dato en todos los casos; una sesión vacía devuelve el
//   resumen en ceros, no un error; y dos sesiones no se mezclan.
// - Solo GET: POST y PUT responden 405; OPTIONS responde 204.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// El cliente falso es el mismo de la ruta de Detalle y Registro
// (Paso 15): imita la columna GENERATED ALWAYS de pagos_documentos
// (imp_saldo_insoluto = imp_saldo_ant - imp_pagado, null si falta
// un sumando) y la columna `date` de pagos_operaciones (fecha_pago
// guarda solo la fecha). Sin esa imitación, la paridad no se podría
// comprobar aquí.
//
// Las cifras 15 / 10 / 11 / 10 y el total pagado del fixture viven
// solo en este test, como valores esperados del fixture (igual que el
// test de Detalle y Registro): ninguna cifra del fixture aparece en
// el código de producción de la ruta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handlePagosResumen, handlePagosUploads, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";
import { resumenPagos } from "../src/tablas-hibrido/pagos/core/aggregate.js";

const {
  modeloDesdeBase,
  listarResumenPagos,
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

function fakeRequest({ method = "GET", url = "/api/pagos/resumen", headers = {}, body = null } = {}) {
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

async function llamarRuta({ tienda, handler = handlePagosResumen, method = "GET", url, token = TOKEN_VALIDO, sinReset = false } = {}) {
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
// así las filas que lee el resumen son las que guardó la ingesta de
// verdad, con sus enlaces y su insoluto generado.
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
// compara la salida de la ruta, número a número.
async function modeloCliente() {
  const { files, errors: erroresZip } = await extractXmlEntries(ZIP_FIXTURE);
  const lote = parsePagosLote(files);
  return buildPagosModel({ resultados: lote.resultados, errores: [...erroresZip, ...lote.errores] });
}

const URL_RESUMEN = `/api/pagos/resumen?rfc=${RFC_1}&sesion_id=${SESION_1}`;

// El resumen de una sesión vacía: ceros de conteo, total 0 y lista
// de distribución vacía, no un error.
const RESUMEN_VACIO = {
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
};

// La función pura de reconstrucción.
test("modeloDesdeBase mapea cada campo de la fila a su campo del modelo, con ids secuenciales y enlaces", () => {
  const modelo = modeloDesdeBase({
    complementos: [
      { id: "comp-1", uuid_cfdi: "uuid-1", fecha: "2026-01-15T10:00:00", rfc_emisor: "AAA010101AAA", rfc_receptor: "BBB010101BBB", total: 1000 },
      { id: "comp-2", uuid_cfdi: null, fecha: null, rfc_emisor: null, rfc_receptor: null, total: null },
    ],
    operaciones: [
      { id: "op-1", complemento_id: "comp-2", fecha_pago: "2026-01-05", forma_pago: "03", moneda_p: "MXN", monto: 400, num_operacion: "OP-1", banco_ordenante: "BANCO EJEMPLO", cuenta_ordenante: "1234567890", cuenta_beneficiario: "0987654321" },
      { id: "op-2", complemento_id: "comp-1", fecha_pago: null, forma_pago: null, moneda_p: null, monto: null, num_operacion: null, banco_ordenante: null, cuenta_ordenante: null, cuenta_beneficiario: null },
    ],
    documentos: [
      { id: "doc-1", operacion_id: "op-1", id_documento: "A-1", serie: "A", folio: "1", num_parcialidad: 1, imp_saldo_ant: 400, imp_pagado: 400, imp_saldo_insoluto: 0, moneda_dr: "MXN" },
      { id: "doc-2", operacion_id: "op-1", id_documento: "A-2", serie: "A", folio: "2", num_parcialidad: 2, imp_saldo_ant: 1000, imp_pagado: 400, imp_saldo_insoluto: 600, moneda_dr: "MXN" },
      { id: "doc-3", operacion_id: "op-2", id_documento: "B-1", serie: "B", folio: "1", num_parcialidad: null, imp_saldo_ant: null, imp_pagado: null, imp_saldo_insoluto: null, moneda_dr: null },
    ],
  });
  // Los ids son secuenciales en el orden de entrada, como en
  // buildPagosModel, y los enlaces se resuelven por UUID de la base.
  assert.deepEqual(modelo.complementos.map((c) => c.id), [0, 1]);
  assert.deepEqual(modelo.operaciones.map((o) => o.id), [0, 1]);
  assert.deepEqual(modelo.documentos.map((d) => d.id), [0, 1, 2]);
  assert.deepEqual(modelo.complementos[1].operaciones, [0]);
  assert.deepEqual(modelo.complementos[0].operaciones, [1]);
  assert.deepEqual(modelo.operaciones[0].documentos, [0, 1]);
  assert.deepEqual(modelo.operaciones[1].documentos, [2]);
  assert.equal(modelo.operaciones[0].complementoId, 1);
  assert.equal(modelo.documentos[0].operacionId, 0);
  // Lo que la base no guarda llega como null, sin inventarse.
  assert.equal(modelo.complementos[0].archivo, null);
  assert.equal(modelo.operaciones[0].rfcEmisorCtaOrd, null);
  assert.equal(modelo.operaciones[0].rfcEmisorCtaBen, null);
  // Los campos que sí guarda llegan tal cual.
  assert.equal(modelo.complementos[0].uuid, "uuid-1");
  assert.equal(modelo.complementos[0].total, 1000);
  assert.equal(modelo.complementos[0].rfcEmisor, "AAA010101AAA");
  assert.equal(modelo.complementos[0].rfcReceptor, "BBB010101BBB");
  assert.equal(modelo.operaciones[0].nomBancoOrdExt, "BANCO EJEMPLO");
  assert.equal(modelo.operaciones[0].ctaOrdenante, "1234567890");
  assert.equal(modelo.operaciones[0].ctaBeneficiario, "0987654321");
  assert.equal(modelo.operaciones[0].fechaPago, "2026-01-05");
  assert.equal(modelo.documentos[0].idDocumento, "A-1");
  assert.equal(modelo.documentos[0].monedaDR, "MXN");
  // El estado se deriva del insoluto generado, con la misma regla
  // que el modelo: 0 es liquidado, 600 con saldo, null sin estado.
  assert.equal(modelo.documentos[0].estado, "liquidado");
  assert.equal(modelo.documentos[1].estado, "con saldo");
  assert.equal(modelo.documentos[2].estado, null);
  // Sin errores de parseo que reconstruir: la sesión guardada no
  // los lleva.
  assert.deepEqual(modelo.errores, []);
  assert.deepEqual(modelo.noAplica, []);
});

test("modeloDesdeBase descarta las filas huérfanas, sin inventar enlaces ni contarlas", () => {
  const modelo = modeloDesdeBase({
    complementos: [
      { id: "comp-1", uuid_cfdi: "uuid-1", fecha: null, rfc_emisor: null, rfc_receptor: null, total: 100 },
    ],
    operaciones: [
      { id: "op-1", complemento_id: "comp-1", fecha_pago: null, forma_pago: "03", moneda_p: "MXN", monto: 100, num_operacion: "OP-1", banco_ordenante: null, cuenta_ordenante: null, cuenta_beneficiario: null },
      // Sin complemento: la FK impide que exista por ingesta.
      { id: "op-huerfana", complemento_id: "comp-perdido", fecha_pago: null, forma_pago: "03", moneda_p: "MXN", monto: 999, num_operacion: "OP-9", banco_ordenante: null, cuenta_ordenante: null, cuenta_beneficiario: null },
    ],
    documentos: [
      { id: "doc-1", operacion_id: "op-1", id_documento: "A-1", serie: null, folio: null, num_parcialidad: 1, imp_saldo_ant: 100, imp_pagado: 100, imp_saldo_insoluto: 0, moneda_dr: "MXN" },
      // Sin operación: tampoco entra.
      { id: "doc-huerfano", operacion_id: "op-perdida", id_documento: "A-9", serie: null, folio: null, num_parcialidad: 1, imp_saldo_ant: 100, imp_pagado: 0, imp_saldo_insoluto: 100, moneda_dr: "MXN" },
      // De la operación huérfana: se va con ella.
      { id: "doc-huerfano-2", operacion_id: "op-huerfana", id_documento: "A-8", serie: null, folio: null, num_parcialidad: 1, imp_saldo_ant: 999, imp_pagado: 0, imp_saldo_insoluto: 999, moneda_dr: "MXN" },
    ],
  });
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.operaciones.length, 1);
  assert.equal(modelo.documentos.length, 1);
  // El resumen no mueve sus cifras por las filas huérfanas: el
  // monto 999 de la operación sin complemento no se suma.
  const resumen = resumenPagos(modelo);
  assert.equal(resumen.operaciones, 1);
  assert.equal(resumen.documentos, 1);
  assert.equal(resumen.totalPagado, 100);
});

test("modeloDesdeBase con las tablas vacías devuelve el modelo vacío", () => {
  const modelo = modeloDesdeBase({ complementos: [], operaciones: [], documentos: [] });
  assert.deepEqual(modelo, { complementos: [], operaciones: [], documentos: [], errores: [], noAplica: [] });
  assert.deepEqual(resumenPagos(modelo), RESUMEN_VACIO);
});

// La comparación automática del plan: para el fixture, el resumen
// de la ruta coincide número a número con resumenPagos sobre el
// modelo en cliente.
test("GET /api/pagos/resumen coincide número a número con resumenPagos del modelo en cliente", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const modelo = await modeloCliente();
  const esperado = resumenPagos(modelo);
  const { response, json } = await llamarRuta({ tienda, url: URL_RESUMEN });
  assert.equal(response.status, 200);
  assert.deepEqual(json, { data: esperado }, "la ruta devuelve exactamente la salida de aggregate.js");
  // Las cifras del fixture, por separado: 15, 10, 11, 10 y $7,703.45.
  assert.equal(json.data.complementos, 15);
  assert.equal(json.data.cfdiRelacionados, 10);
  assert.equal(json.data.operaciones, 11);
  assert.equal(json.data.documentos, 10);
  assert.equal(json.data.totalPagado, 7703.45);
  assert.deepEqual(json.data.totalPagadoPorMoneda, { MXN: 7703.45 });
  assert.equal(json.data.liquidados, 7);
  assert.equal(json.data.conSaldo, 3);
  assert.equal(json.data.duplicadosExcluidos, 0);
  assert.deepEqual(json.data.distribucionPorFormaPago, [
    { formaPago: "01", moneda: "MXN", operaciones: 2, importe: 1283.45, porcentaje: 16.66 },
    { formaPago: "02", moneda: "MXN", operaciones: 1, importe: 2500, porcentaje: 32.45 },
    { formaPago: "03", moneda: "MXN", operaciones: 8, importe: 3920, porcentaje: 50.89 },
  ]);
});

// La jerarquía se exige completa.
test("GET /api/pagos/resumen sin token responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: URL_RESUMEN, token: null });
  assert.equal(response.status, 401);
  assert.equal(json.data, undefined);
  assert.match(json.error, /Autenticación/);
});

test("GET /api/pagos/resumen con token inválido responde 401 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: URL_RESUMEN, token: "token-roto" });
  assert.equal(response.status, 401);
  assert.equal(json.data, undefined);
});

test("GET /api/pagos/resumen sin RFC responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?sesion_id=${SESION_1}` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
  assert.match(json.error, /RFC/);
});

test("GET /api/pagos/resumen sin sesión responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_1}` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
  assert.match(json.error, /sesi.n/);
});

test("GET /api/pagos/resumen con RFC de formato inválido responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=ABC123&sesion_id=${SESION_1}` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
});

test("GET /api/pagos/resumen con un RFC que no existe para ese usuario responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=ZZZ010101ZZZ&sesion_id=${SESION_1}` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
});

test("GET /api/pagos/resumen con una sesión de otro RFC responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_1}&sesion_id=ses-2` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
});

test("GET /api/pagos/resumen con una sesión de otro usuario responde 400 y ningún dato", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_1}&sesion_id=ses-9` });
  assert.equal(response.status, 400);
  assert.equal(json.data, undefined);
});

test("GET /api/pagos/resumen normaliza el RFC en minúsculas a mayúsculas", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_1.toLowerCase()}&sesion_id=${SESION_1}` });
  assert.equal(response.status, 200);
  assert.equal(json.data.complementos, 15);
});

test("GET /api/pagos/resumen de una sesión vacía devuelve el resumen en ceros, no un error", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_2}&sesion_id=ses-2` });
  assert.equal(response.status, 200);
  assert.deepEqual(json.data, RESUMEN_VACIO);
});

test("POST y PUT a /api/pagos/resumen responden 405", async () => {
  const tienda = tiendaInicial();
  for (const method of ["POST", "PUT"]) {
    const { response, json } = await llamarRuta({ tienda, method, url: URL_RESUMEN });
    assert.equal(response.status, 405, method);
    assert.equal(json.data, undefined);
  }
});

test("OPTIONS a /api/pagos/resumen responde 204 con los métodos permitidos", async () => {
  const tienda = tiendaInicial();
  const { response } = await llamarRuta({ tienda, method: "OPTIONS", url: URL_RESUMEN });
  assert.equal(response.status, 204);
  assert.match(response.headers["access-control-allow-methods"], /GET, OPTIONS/);
});

test("las sesiones no se mezclan: el fixture en una sesión no aparece en el resumen de la otra del mismo RFC", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  // La sesión ses-2 es del mismo usuario y el mismo nombre, pero de
  // otro RFC: ni un complemento ni un peso del fixture aparecen.
  const { json } = await llamarRuta({ tienda, url: `/api/pagos/resumen?rfc=${RFC_2}&sesion_id=ses-2` });
  assert.deepEqual(json.data, RESUMEN_VACIO);
});

// El estado del Resumen sale del insoluto generado por la base, no
// de un insoluto guardado a mano: si el XML traía un insoluto
// distinto de Ant − Pagado, la base genera el aritmético y el
// Resumen cuenta desde él, igual que Detalle y Registro (la
// validación V2 ya marcó esa diferencia en la carga; aquí no se
// re-juzga, porque el insoluto del XML no sobrevive a la ingesta).
test("el resumen deriva el estado del insoluto generado por la base", async () => {
  const tienda = tiendaInicial();
  tienda.pagos_complementos.push(
    { id: "comp-s", usuario_ref: USUARIO_1, sesion_id: SESION_1, empresa_id: "emp-1", rfc: RFC_1, rfc_emisor: RFC_1, rfc_receptor: "CCC010101CCC", uuid_cfdi: "uuid-sintetico", folio: null, fecha: "2026-01-15T10:00:00.000Z", total: 400, upload_id: "up-1", created_at: "2026-11-25T00:00:00.000Z" },
  );
  tienda.pagos_operaciones.push(
    { id: "op-s", usuario_ref: USUARIO_1, sesion_id: SESION_1, rfc: RFC_1, complemento_id: "comp-s", fecha_pago: "2026-01-05", forma_pago: "03", moneda_p: "MXN", monto: 400, num_operacion: "OP-S", banco_ordenante: null, cuenta_ordenante: null, cuenta_beneficiario: null, created_at: "2026-11-25T00:00:00.000Z" },
  );
  tienda.pagos_documentos.push(
    // Ant 400 − Pagado 400 = 0 generado: liquidado.
    { id: "doc-s1", usuario_ref: USUARIO_1, sesion_id: SESION_1, rfc: RFC_1, operacion_id: "op-s", id_documento: "S-1", serie: "S", folio: "1", num_parcialidad: 1, imp_saldo_ant: 400, imp_pagado: 400, imp_saldo_insoluto: 0, moneda_dr: "MXN", created_at: "2026-11-25T00:00:00.000Z" },
    // Ant 1000 − Pagado 400 = 600 generado: con saldo (aunque el XML
    // hubiera traído otro insoluto, la base guarda el aritmético).
    { id: "doc-s2", usuario_ref: USUARIO_1, sesion_id: SESION_1, rfc: RFC_1, operacion_id: "op-s", id_documento: "S-2", serie: "S", folio: "2", num_parcialidad: 1, imp_saldo_ant: 1000, imp_pagado: 400, imp_saldo_insoluto: 600, moneda_dr: "MXN", created_at: "2026-11-25T00:00:00.000Z" },
  );
  const { response, json } = await llamarRuta({ tienda, url: URL_RESUMEN });
  assert.equal(response.status, 200);
  assert.equal(json.data.complementos, 1);
  assert.equal(json.data.cfdiRelacionados, 2);
  assert.equal(json.data.operaciones, 1);
  assert.equal(json.data.documentos, 2);
  assert.equal(json.data.totalPagado, 400);
  assert.equal(json.data.liquidados, 1);
  assert.equal(json.data.conSaldo, 1);
  assert.deepEqual(json.data.distribucionPorFormaPago, [
    { formaPago: "03", moneda: "MXN", operaciones: 1, importe: 400, porcentaje: 100 },
  ]);
});

test("ninguna respuesta contiene la clave de servicio", async () => {
  const tienda = tiendaInicial();
  await sembrarFixture(tienda);
  const { response: resumen } = await llamarRuta({ tienda, url: URL_RESUMEN });
  const { response: error } = await llamarRuta({ tienda, url: URL_RESUMEN, token: null });
  for (const respuesta of [resumen, error]) {
    assert.ok(!respuesta.body.includes(CLAVE_FALSA), "la clave de servicio no sale en la respuesta");
  }
});
