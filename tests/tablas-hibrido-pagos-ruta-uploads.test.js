// Fase 3, Paso 14 — Test de ruta POST /api/pagos/uploads.
//
// La ruta vive en el servidor (src/pagos/server.js) y habla con
// Supabase solo con la clave de servicio; el navegador nunca toca
// Supabase directo. Estos tests ejercen el manejador con un cliente
// Supabase falso en memoria (inyectado por deps.createClientImpl,
// igual que /api/tools y que las rutas de empresas y sesiones de los
// Pasos 12-13), así que no necesitan proyecto en vivo ni claves
// reales: la verificación contra NoraCFDI queda como paso manual
// pendiente con los comandos exactos en el PARCHE.
//
// Lo que fija este test:
// - La ingesta completa con el fixture: la respuesta reproduce
//   15 / 11 / 10 (complementos / operaciones / documentos, spec §7),
//   el reporte de parseo con la misma forma que reporteParseoPagos
//   (Fase 2, Paso 2) y las filas existen en base con el mismo
//   sesion_id, el mismo upload_id y la misma jerarquía; el ZIP queda
//   en el bucket pagos-zip en su ruta por usuario, RFC y sesión.
// - El libro diario se genera en la ingesta (Paso 17): un asiento por
//   operación — Debe a Bancos, Haber a Clientes, fecha igual a
//   fecha_pago, concepto con receptor, UUID del documento y
//   parcialidad, folio secuencial por RFC y periodo compartido por
//   las dos filas — e idempotente por referencia_id.
// - La ingesta es atómica por ZIP: con un ZIP corrupto no queda
//   ninguna fila (falla antes de insertar) y con un fallo a mitad de
//   las inserciones el rollback borra lo insertado y quita el ZIP del
//   bucket; re-subir el mismo ZIP se detecta antes de escribir nada
//   (Paso 17) y se reporta como duplicado (409) sin duplicar nada; el
//   UNIQUE de complementos por sesión queda como segundo cerrojo.
// - La jerarquía se exige completa: sin token 401, sin RFC o sin
//   sesión 400, con una sesión de otro RFC o de otro usuario 400, y
//   ningún dato en todos los casos; el usuario dueño lo fija el
//   servidor desde el token.
// - El insoluto de pagos_documentos no se escribe a mano: es
//   GENERATED ALWAYS en la base (Paso 6); la ruta no lo manda.
// - La clave de servicio nunca aparece en ninguna respuesta.
//
// Las cifras 15 / 11 / 10 y el total pagado del fixture viven solo
// en este test, como valores esperados del fixture (igual que el test
// del fixture de la Fase 1): ninguna cifra del fixture aparece en el
// código de producción de la ruta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { handlePagosUploads, __test } from "../src/pagos/server.js";
import { resetSharedRateLimiters } from "../src/security/rate-limit.js";

const {
  validarNombreArchivoZip,
  decodificarZipBase64,
  rutaBucketPagos,
  construirReporteParseo,
  calcularTotalPagado,
  generarAsientosLibroDiario,
  buscarComplementosDuplicados,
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
const RFC_1 = "AAA010101AAA";
const RFC_2 = "BBBB010101BBB";
const SESION_1 = "ses-1";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_FIXTURE = readFileSync(join(root, "tests/fixtures/pagos-demo.zip"));
const ZIP_FIXTURE_BASE64 = ZIP_FIXTURE.toString("base64");

// Cliente Supabase falso en memoria: implementa solo la cadena que
// usa el manejador (from/select/eq/in/order/limit/insert/delete/
// single/maybeSingle y storage.from/upload/remove) y el getUser del
// token. El insert aplica de verdad los UNIQUE (empresas,
// pagos_sesiones y pagos_complementos por sesión), así los rechazos
// por duplicado son conductuales y no errores prefabricados. El
// insert por lote devuelve todas las filas creadas en el orden de
// entrada, como un INSERT ... RETURNING de Postgres.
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
      creadas.push({
        ...fila,
        id: fila.id ?? `id-falso-${this.tienda.__siguienteId}`,
        created_at: "2026-11-25T00:00:00.000Z",
      });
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
    ],
    pagos_uploads: [],
    pagos_complementos: [],
    pagos_operaciones: [],
    pagos_documentos: [],
    libro_diario: [],
    pagos_borradores: [],
  };
}

function cuerpoSubida({ rfc = RFC_1, sesionId = SESION_1, nombreArchivo = "pagos-demo.zip", archivo = ZIP_FIXTURE_BASE64 } = {}) {
  // null significa "omitir la clave", para probar el cuerpo incompleto:
  // con undefined el valor por defecto entraría y no sería el caso.
  const body = {};
  if (rfc !== null) body.rfc = rfc;
  if (sesionId !== null) body.sesion_id = sesionId;
  if (nombreArchivo !== null) body.nombre_archivo = nombreArchivo;
  if (archivo !== null) body.archivo = archivo;
  return body;
}

function fakeRequest({ method = "POST", url = "/api/pagos/uploads", headers = {}, body = null } = {}) {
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

async function llamar({ tienda, env = ENV, method = "POST", url = "/api/pagos/uploads", token = TOKEN_VALIDO, body = null, sinReset = false } = {}) {
  if (!sinReset) resetSharedRateLimiters();
  const cliente = new ClienteFalso(tienda, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const request = fakeRequest({ method, url, headers, body });
  const response = fakeResponse();
  await handlePagosUploads(request, response, env, { createClientImpl: () => cliente });
  return { response, cliente, json: JSON.parse(response.body || "{}") };
}

function filasVacias(tienda) {
  for (const tabla of ["pagos_uploads", "pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario", "pagos_borradores"]) {
    assert.equal(tienda[tabla].length, 0, `${tabla} debe quedar vacía`);
  }
}

// Los validadores puros del cuerpo.
test("validarNombreArchivoZip acepta .zip sin distinguir caja y recorta; rechaza lo demás", () => {
  assert.equal(validarNombreArchivoZip("pagos-demo.zip"), "pagos-demo.zip");
  assert.equal(validarNombreArchivoZip("  LOTE.ZIP  "), "LOTE.ZIP");
  assert.throws(() => validarNombreArchivoZip(""), (error) => error.status === 400 && /obligatorio/.test(error.message));
  assert.throws(() => validarNombreArchivoZip("pagos.pdf"), (error) => error.status === 400 && /\.zip/.test(error.message));
  assert.throws(() => validarNombreArchivoZip(42), (error) => error.status === 400);
  assert.throws(() => validarNombreArchivoZip("x".repeat(252) + ".zip"), (error) => error.status === 400 && /largo/.test(error.message));
});

test("decodificarZipBase64 decodifica y rechaza el vacío y el ZIP de más de 25 MB", () => {
  assert.equal(decodificarZipBase64(ZIP_FIXTURE_BASE64).equals(ZIP_FIXTURE), true);
  assert.throws(() => decodificarZipBase64(""), (error) => error.status === 400 && /obligatorio/.test(error.message));
  assert.throws(() => decodificarZipBase64(null), (error) => error.status === 400);
  const grande = Buffer.alloc(26 * 1024 * 1024).toString("base64");
  assert.throws(() => decodificarZipBase64(grande), (error) => error.status === 413 && /supera el máximo/.test(error.message));
});

test("rutaBucketPagos sigue la convención {usuario_ref}/{rfc}/{sesion_id}/{upload_id}/archivo", () => {
  assert.equal(
    rutaBucketPagos({ usuarioRef: "usuario-1", rfc: RFC_1, sesionId: "ses-1", uploadId: "up-1" }),
    "usuario-1/AAA010101AAA/ses-1/up-1/archivo",
  );
});

test("construirReporteParseo tiene la misma forma que reporteParseoPagos (Fase 2, Paso 2)", () => {
  const reporte = construirReporteParseo({
    modelo: { complementos: [{}, {}], operaciones: [{}], documentos: [], noAplica: [{ name: "a.xml", motivo: "sin-complemento" }] },
    errores: [{ name: "b.xml", code: "XML_MAL_FORMADO", message: "roto" }],
    total: 4,
  });
  assert.deepEqual(Object.keys(reporte).sort(), ["archivosLeidos", "complementos", "conError", "contabilizados", "cuadra", "documentos", "noAplica", "operaciones"]);
  assert.equal(reporte.archivosLeidos, 4);
  assert.equal(reporte.complementos, 2);
  assert.equal(reporte.operaciones, 1);
  assert.equal(reporte.documentos, 0);
  assert.equal(reporte.contabilizados, 4);
  assert.equal(reporte.cuadra, true);
  assert.deepEqual(reporte.conError, [{ name: "b.xml", code: "XML_MAL_FORMADO", message: "roto" }]);
  assert.deepEqual(reporte.noAplica, [{ name: "a.xml", motivo: "sin-complemento" }]);
  // Una entrada rechazada en la extracción no se cuenta en el total:
  // contabilizados supera al total y cuadra es falso, igual que en cliente.
  const sinCuadre = construirReporteParseo({
    modelo: { complementos: [{}], operaciones: [], documentos: [], noAplica: [] },
    errores: [{ name: "c.xml", code: "XML_TOO_LARGE", message: "grande" }],
    total: 1,
  });
  assert.equal(sinCuadre.contabilizados, 2);
  assert.equal(sinCuadre.cuadra, false);
});

test("calcularTotalPagado suma en centavos enteros, sin polvo de flotante", () => {
  assert.equal(calcularTotalPagado([{ monto: 0.1 }, { monto: 0.2 }]), 0.3);
  assert.equal(calcularTotalPagado([{ monto: 100.005 }, { monto: null }, { monto: "50" }]), 100.01);
  assert.equal(calcularTotalPagado([]), 0);
  assert.equal(calcularTotalPagado([{ monto: 7703.45 }]), 7703.45);
});

test("errorMessage traduce el 23505 de la ingesta como ZIP ya subido a la sesión", () => {
  assert.match(errorMessage({ code: "23505" }, "upload"), /ya se subió a esta sesión/);
  assert.match(errorMessage({ code: "23505" }, "sesion"), /Ya existe una sesión/);
  assert.match(errorMessage({ code: "23505" }), /Ya existe un RFC/);
});

// La verificación del plan: la respuesta reproduce 15 / 11 / 10 y
// las filas existen en base con el mismo sesion_id.
test("POST con el fixture: 201, reporte 15/11/10, filas con el mismo sesion_id y ZIP en el bucket", async () => {
  const tienda = tiendaInicial();
  const { response, json, cliente } = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(response.status, 201);
  assert.equal(json.data.reporte.archivosLeidos, 15);
  assert.equal(json.data.reporte.complementos, 15);
  assert.equal(json.data.reporte.operaciones, 11);
  assert.equal(json.data.reporte.documentos, 10);
  assert.equal(json.data.reporte.cuadra, true);
  assert.deepEqual(json.data.reporte.conError, []);
  assert.deepEqual(json.data.reporte.noAplica, []);
  assert.equal(json.data.upload.file_name, "pagos-demo.zip");
  assert.equal(json.data.upload.total_xml, 15);
  assert.equal(json.data.upload.total_pagado, 7703.45);
  assert.equal(json.data.upload.sesion_id, SESION_1);
  assert.equal(json.data.upload.rfc, RFC_1);
  assert.equal(tienda.pagos_uploads.length, 1);
  assert.equal(tienda.pagos_complementos.length, 15);
  assert.equal(tienda.pagos_operaciones.length, 11);
  assert.equal(tienda.pagos_documentos.length, 10);
  assert.equal(json.data.asientos, 22, "11 operaciones x 2 filas de asiento");
  assert.equal(tienda.libro_diario.length, 22);
  const uploadId = tienda.pagos_uploads[0].id;
  assert.equal(tienda.pagos_uploads[0].empresa_id, "emp-1", "la empresa se resuelve desde la jerarquía");
  for (const tabla of ["pagos_complementos", "pagos_operaciones", "pagos_documentos", "libro_diario"]) {
    assert.equal(tienda[tabla].every((fila) => fila.sesion_id === SESION_1), true, `${tabla} con el mismo sesion_id`);
    assert.equal(tienda[tabla].every((fila) => fila.rfc === RFC_1), true, `${tabla} con el mismo RFC`);
    assert.equal(tienda[tabla].every((fila) => fila.usuario_ref === USUARIO_1), true, `${tabla} con el mismo usuario`);
  }
  assert.equal(tienda.pagos_complementos.every((fila) => fila.upload_id === uploadId), true, "los complementos comparten el upload");
  assert.equal(tienda.pagos_complementos.every((fila) => fila.empresa_id === "emp-1"), true);
  // Los enlaces se resuelven: cada operación cuelga de su complemento
  // y cada documento de su operación, sin huérfanos.
  const idsComplementos = new Set(tienda.pagos_complementos.map((fila) => fila.id));
  assert.equal(tienda.pagos_operaciones.every((fila) => idsComplementos.has(fila.complemento_id)), true);
  const idsOperaciones = new Set(tienda.pagos_operaciones.map((fila) => fila.id));
  assert.equal(tienda.pagos_documentos.every((fila) => idsOperaciones.has(fila.operacion_id)), true);
  // El ZIP quedó en el bucket privado, en su ruta por usuario, RFC y
  // sesión, con el id del lote en la ruta.
  assert.equal(cliente.storage.archivos.size, 1);
  const [[ruta, guardado]] = [...cliente.storage.archivos.entries()];
  assert.equal(ruta, `${USUARIO_1}/${RFC_1}/${SESION_1}/${uploadId}/archivo`);
  assert.equal(guardado.bucket, "pagos-zip");
  assert.equal(guardado.contentType, "application/zip");
  assert.equal(guardado.contenido.equals(ZIP_FIXTURE), true, "el ZIP guardado es el recibido");
  assert.equal(response.body.includes(CLAVE_FALSA), false, "la clave de servicio no sale en la respuesta");
});

test("el libro diario generado cuadra por asiento: Debe a Bancos, Haber a Clientes, mismo folio y concepto", async () => {
  const tienda = tiendaInicial();
  const { response } = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(response.status, 201);
  const porOperacion = new Map();
  for (const fila of tienda.libro_diario) {
    const lista = porOperacion.get(fila.referencia_id) || [];
    lista.push(fila);
    porOperacion.set(fila.referencia_id, lista);
  }
  assert.equal(porOperacion.size, 11, "un asiento por operación");
  let secuencia = 0;
  for (const operacion of tienda.pagos_operaciones) {
    const filas = porOperacion.get(operacion.id);
    assert.equal(filas.length, 2, "dos filas por asiento");
    const [debe, haber] = filas[0].cuenta === "Bancos" ? filas : [filas[1], filas[0]];
    assert.equal(debe.cuenta, "Bancos");
    assert.equal(haber.cuenta, "Clientes");
    assert.equal(debe.debe, operacion.monto);
    assert.equal(debe.haber, null);
    assert.equal(haber.haber, operacion.monto);
    assert.equal(haber.debe, null);
    assert.equal(debe.fecha, operacion.fecha_pago, "fecha igual a fecha_pago");
    assert.equal(haber.fecha, operacion.fecha_pago);
    assert.equal(debe.folio, haber.folio, "las dos filas comparten el folio del asiento");
    assert.equal(debe.referencia_tipo, "pago");
    assert.equal(debe.sesion_id, SESION_1);
    // Folio secuencial por RFC y periodo: el periodo es el mes de la
    // fecha de pago y la secuencia sigue el orden de las operaciones.
    secuencia += 1;
    const periodo = String(operacion.fecha_pago).slice(0, 7);
    assert.equal(debe.folio, `${RFC_1}-${periodo}-${String(secuencia).padStart(3, "0")}`);
    // Concepto con receptor, UUID del documento y parcialidad.
    const complemento = tienda.pagos_complementos.find((fila) => fila.id === operacion.complemento_id);
    const documentos = tienda.pagos_documentos.filter((fila) => fila.operacion_id === operacion.id);
    const esperado = documentos.length
      ? `Pago de ${complemento.rfc_receptor} — ${documentos.map((d) => `${d.id_documento} parcialidad ${d.num_parcialidad}`).join(", ")}`
      : `Pago de ${complemento.rfc_receptor}`;
    assert.equal(debe.concepto, esperado);
    assert.equal(haber.concepto, esperado);
  }
  // El insoluto no se escribió a mano: la columna es generada en la
  // base y la ruta no la manda (el falso no la inventa).
  assert.equal(tienda.pagos_documentos.every((fila) => !("imp_saldo_insoluto" in fila)), true);
});

test("re-subir el mismo ZIP: 409 con mensaje claro y sin duplicar nada", async () => {
  const tienda = tiendaInicial();
  const primera = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(primera.response.status, 201);
  const segunda = await llamar({ tienda, body: cuerpoSubida(), sinReset: true });
  assert.equal(segunda.response.status, 409);
  assert.match(segunda.json.error, /ya se subió a esta sesión/);
  assert.equal(tienda.pagos_uploads.length, 1, "el reintento no dejó una segunda fila de auditoría");
  assert.equal(tienda.pagos_complementos.length, 15);
  assert.equal(tienda.pagos_operaciones.length, 11);
  assert.equal(tienda.pagos_documentos.length, 10);
  assert.equal(tienda.libro_diario.length, 22, "los asientos tampoco se duplicaron");
  assert.equal(segunda.cliente.storage.archivos.size, 1, "el reintento no dejó un segundo archivo en el bucket");
});

// La verificación del plan (Paso 17): ejecutar la ingesta del fixture
// dos veces seguidas contra la misma sesión y contar — mismos
// complementos, mismas operaciones y mismos asientos que con una sola
// ejecución, y el segundo intento reportado como duplicado. La
// diferencia con el Paso 14: el duplicado se detecta ANTES de escribir
// nada, así que el reintento no sube el ZIP, no inserta y no hay nada
// que revertir.
test("reintento de la ingesta (Paso 17): dos ejecuciones seguidas, mismos conteos y segundo intento reportado como duplicado", async () => {
  const tienda = tiendaInicial();
  const primera = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(primera.response.status, 201);
  assert.equal(primera.cliente.storage.subidas, 1, "la primera subida sí subió el ZIP");
  const segunda = await llamar({ tienda, body: cuerpoSubida(), sinReset: true });
  assert.equal(segunda.response.status, 409);
  assert.match(segunda.json.error, /ya se subió a esta sesión/);
  assert.equal(tienda.pagos_uploads.length, 1, "una sola fila de auditoría");
  assert.equal(tienda.pagos_complementos.length, 15, "mismos complementos que con una sola ejecución");
  assert.equal(tienda.pagos_operaciones.length, 11, "mismas operaciones que con una sola ejecución");
  assert.equal(tienda.pagos_documentos.length, 10);
  assert.equal(tienda.libro_diario.length, 22, "mismos asientos que con una sola ejecución");
  assert.equal(segunda.cliente.storage.archivos.size, 1, "un solo archivo en el bucket");
  assert.equal(segunda.cliente.storage.subidas, 1, "el reintento no subió el ZIP al bucket");
  assert.equal(segunda.cliente.storage.borrados.length, 0, "nada que quitar: el reintento no escribió nada");
  assert.equal(segunda.cliente.inserts, 0, "el reintento no intentó ningún insert");
});

// El duplicado se detecta por UUID, no por nombre de archivo ni por
// el ZIP entero: un ZIP distinto que trae un comprobante ya subido
// también se rechaza; el mismo comprobante en otra sesión sí entra.
test("un ZIP con un comprobante ya subido se reporta como duplicado; en otra sesión sí entra", async () => {
  const tienda = tiendaInicial();
  const zipFixture = await JSZip.loadAsync(ZIP_FIXTURE);
  const pago01 = await zipFixture.file("pago-01.xml").async("nodebuffer");
  const zipPequeno = new JSZip();
  zipPequeno.file("pago-01.xml", pago01);
  const bufferPequeno = await zipPequeno.generateAsync({ type: "nodebuffer" });
  const primera = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(primera.response.status, 201);
  const repetido = await llamar({ tienda, body: cuerpoSubida({ archivo: bufferPequeno.toString("base64") }), sinReset: true });
  assert.equal(repetido.response.status, 409);
  assert.match(repetido.json.error, /ya se subió a esta sesión/);
  assert.equal(tienda.pagos_complementos.length, 15);
  assert.equal(tienda.libro_diario.length, 22);
  assert.equal(repetido.cliente.storage.subidas, 1, "el ZIP repetido ni se subió");
  const otraSesion = await llamar({ tienda, body: cuerpoSubida({ rfc: RFC_2, sesionId: "ses-2", archivo: bufferPequeno.toString("base64") }) });
  assert.equal(otraSesion.response.status, 201, "el mismo comprobante en otra sesión es otro dato");
  assert.equal(tienda.pagos_complementos.length, 16);
  assert.equal(tienda.pagos_operaciones.length, 12);
  assert.equal(tienda.libro_diario.length, 24, "la otra sesión genera sus propios asientos");
});

test("buscarComplementosDuplicados encuentra solo los UUID que ya están en esa sesión", async () => {
  const tienda = tiendaInicial();
  tienda.pagos_complementos.push(
    { id: "comp-1", usuario_ref: USUARIO_1, rfc: RFC_1, sesion_id: SESION_1, uuid_cfdi: "uuid-ya-subido", created_at: "2026-11-25T00:00:00.000Z" },
    { id: "comp-2", usuario_ref: USUARIO_1, rfc: RFC_2, sesion_id: "ses-2", uuid_cfdi: "uuid-otra-sesion", created_at: "2026-11-25T00:00:00.000Z" },
  );
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const encontrados = await buscarComplementosDuplicados(cliente, {
    usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1,
    uuids: ["uuid-ya-subido", "uuid-otra-sesion", "uuid-nuevo", null, "uuid-ya-subido"],
  });
  assert.deepEqual(encontrados.map((fila) => fila.uuid_cfdi), ["uuid-ya-subido"]);
  assert.deepEqual(await buscarComplementosDuplicados(cliente, {
    usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1, uuids: ["uuid-nuevo"],
  }), []);
  assert.deepEqual(await buscarComplementosDuplicados(cliente, {
    usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1, uuids: [],
  }), []);
});

test("ZIP corrupto: 400 y ninguna fila ni archivo", async () => {
  const tienda = tiendaInicial();
  const corrupto = Buffer.from("esto no es un zip", "utf8").toString("base64");
  const { response, cliente } = await llamar({ tienda, body: cuerpoSubida({ archivo: corrupto }) });
  assert.equal(response.status, 400);
  assert.match(response.body, /ZIP válido/);
  filasVacias(tienda);
  assert.equal(cliente.storage.archivos.size, 0, "ni el archivo huérfano queda");
  assert.equal(cliente.inserts, 0, "falla antes de insertar nada");
});

test("ZIP vacío: 400 y ninguna fila ni archivo", async () => {
  const tienda = tiendaInicial();
  const vacio = await new JSZip().generateAsync({ type: "nodebuffer" });
  const { response, cliente } = await llamar({ tienda, body: cuerpoSubida({ archivo: vacio.toString("base64") }) });
  assert.equal(response.status, 400);
  assert.match(response.body, /vacío/);
  filasVacias(tienda);
  assert.equal(cliente.storage.archivos.size, 0);
});

test("ZIP sin XML: 201 con reporte vacío, solo la fila de auditoría", async () => {
  const tienda = tiendaInicial();
  const zip = new JSZip();
  zip.file("hola.txt", "nada que ver");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  const { response, json, cliente } = await llamar({ tienda, body: cuerpoSubida({ archivo: buffer.toString("base64") }) });
  assert.equal(response.status, 201);
  assert.equal(json.data.reporte.archivosLeidos, 0);
  assert.equal(json.data.reporte.complementos, 0);
  assert.equal(json.data.reporte.cuadra, true);
  assert.equal(json.data.upload.total_xml, 0);
  assert.equal(json.data.upload.total_pagado, 0);
  assert.equal(tienda.pagos_uploads.length, 1);
  assert.equal(tienda.pagos_complementos.length, 0);
  assert.equal(tienda.libro_diario.length, 0);
  assert.equal(cliente.storage.archivos.size, 1, "el ZIP sí se guarda aunque no traiga XML");
});

test("ZIP con un XML mal formado: 201 con el error en el reporte y sin filas de datos", async () => {
  const tienda = tiendaInicial();
  const zip = new JSZip();
  zip.file("malo.xml", "<esto no es xml");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  const { response, json } = await llamar({ tienda, body: cuerpoSubida({ archivo: buffer.toString("base64") }) });
  assert.equal(response.status, 201);
  assert.equal(json.data.reporte.archivosLeidos, 1);
  assert.equal(json.data.reporte.complementos, 0);
  assert.equal(json.data.reporte.conError.length, 1);
  assert.equal(json.data.reporte.conError[0].name, "malo.xml");
  assert.equal(json.data.reporte.cuadra, true);
  assert.equal(tienda.pagos_uploads.length, 1, "la auditoría registra el lote aunque falle su contenido");
  assert.equal(tienda.pagos_uploads[0].total_xml, 1);
  assert.equal(tienda.pagos_uploads[0].total_pagado, 0);
  assert.equal(tienda.pagos_complementos.length, 0);
  assert.equal(tienda.libro_diario.length, 0);
});

test("un fallo a mitad de las inserciones revierte todo: ni filas ni archivo", async () => {
  const tienda = tiendaInicial();
  tienda.__fallarEn = "pagos_documentos";
  const { response, cliente } = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(response.status, 500);
  filasVacias(tienda);
  assert.equal(cliente.storage.archivos.size, 0, "el ZIP también se quita del bucket");
  assert.equal(cliente.storage.borrados.length, 1);
});

test("POST sin token o con token inválido responde 401 y no sube ni inserta nada", async () => {
  const tienda = tiendaInicial();
  for (const token of [null, "token-roto"]) {
    const { response, cliente } = await llamar({ tienda, token, body: cuerpoSubida() });
    assert.equal(response.status, 401, String(token));
    assert.equal(cliente.inserts, 0, String(token));
    assert.equal(cliente.storage.archivos.size, 0, String(token));
  }
  filasVacias(tienda);
});

test("POST sin RFC, con RFC inválido o con RFC que no existe responde 400 sin subir ni insertar", async () => {
  const tienda = tiendaInicial();
  for (const body of [
    cuerpoSubida({ rfc: null }),
    cuerpoSubida({ rfc: "ABC123" }),
    cuerpoSubida({ rfc: "CCCC010101CCC" }),
  ]) {
    const { response, cliente } = await llamar({ tienda, body });
    assert.equal(response.status, 400, JSON.stringify(body.rfc));
    assert.equal(cliente.inserts, 0, JSON.stringify(body.rfc));
    assert.equal(cliente.storage.archivos.size, 0, JSON.stringify(body.rfc));
  }
  filasVacias(tienda);
});

test("POST sin sesión, con sesión inexistente o de otro RFC o usuario responde 400 sin subir ni insertar", async () => {
  const tienda = tiendaInicial();
  for (const body of [
    cuerpoSubida({ sesionId: null }),
    cuerpoSubida({ sesionId: "ses-no-existe" }),
    cuerpoSubida({ sesionId: "ses-2" }),
    cuerpoSubida({ sesionId: "ses-5" }),
  ]) {
    const { response, cliente } = await llamar({ tienda, body });
    assert.equal(response.status, 400, JSON.stringify(body.sesion_id));
    assert.equal(cliente.inserts, 0, JSON.stringify(body.sesion_id));
    assert.equal(cliente.storage.archivos.size, 0, JSON.stringify(body.sesion_id));
  }
  filasVacias(tienda);
});

test("POST sin nombre de archivo, sin .zip o sin archivo responde 400 sin subir ni insertar", async () => {
  const tienda = tiendaInicial();
  for (const body of [
    cuerpoSubida({ nombreArchivo: null }),
    cuerpoSubida({ nombreArchivo: "pagos.pdf" }),
    cuerpoSubida({ archivo: null }),
    cuerpoSubida({ archivo: "" }),
  ]) {
    const { response, cliente } = await llamar({ tienda, body });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(cliente.inserts, 0, JSON.stringify(body));
    assert.equal(cliente.storage.archivos.size, 0, JSON.stringify(body));
  }
  filasVacias(tienda);
});

test("POST con JSON inválido responde 400", async () => {
  const tienda = tiendaInicial();
  const { response } = await llamar({ tienda, body: "{no-json" });
  assert.equal(response.status, 400);
});

test("POST con ZIP de más de 25 MB responde 413 sin subir ni insertar", async () => {
  const tienda = tiendaInicial();
  const grande = Buffer.alloc(26 * 1024 * 1024).toString("base64");
  const { response, cliente } = await llamar({ tienda, body: cuerpoSubida({ archivo: grande }) });
  assert.equal(response.status, 413);
  assert.match(response.body, /supera el máximo/);
  assert.equal(cliente.inserts, 0);
  assert.equal(cliente.storage.archivos.size, 0);
});

test("GET, PUT, DELETE y PATCH responden 405: la ingesta es solo POST", async () => {
  const tienda = tiendaInicial();
  for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
    const { response } = await llamar({ tienda, method, token: null, body: null });
    assert.equal(response.status, 405, method);
  }
});

test("OPTIONS responde 204 con POST permitido", async () => {
  const tienda = tiendaInicial();
  const { response } = await llamar({ tienda, method: "OPTIONS", token: null, body: null });
  assert.equal(response.status, 204);
  assert.match(response.headers["access-control-allow-methods"] || "", /POST/);
});

test("POST sin configuración de Supabase responde 500 genérico, sin detalles ni claves", async () => {
  const tienda = tiendaInicial();
  const { response, json } = await llamar({ tienda, body: cuerpoSubida(), env: { SUPABASE_URL: ENV.SUPABASE_URL } });
  assert.equal(response.status, 500);
  assert.equal(typeof json.error, "string");
  assert.equal(response.body.includes(CLAVE_FALSA), false);
  assert.equal(response.body.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("el límite por IP es propio de la ingesta: a la undécima llamada responde 429", async () => {
  const tienda = tiendaInicial();
  let ultimo;
  await llamar({ tienda, body: {} });
  for (let i = 0; i < 10; i += 1) ultimo = await llamar({ tienda, body: {}, sinReset: true });
  assert.equal(ultimo.response.status, 429);
  assert.match(ultimo.json.error, /Demasiadas peticiones/);
  assert.equal(typeof ultimo.response.headers["retry-after"], "string");
});

test("ninguna respuesta contiene la clave de servicio", async () => {
  const tienda = tiendaInicial();
  for (const args of [
    { body: cuerpoSubida() },
    { body: cuerpoSubida({ rfc: "MAL" }) },
    { body: cuerpoSubida({ archivo: Buffer.from("no-zip", "utf8").toString("base64") }) },
    { token: null, body: cuerpoSubida() },
  ]) {
    const { response } = await llamar({ tienda, ...args });
    assert.equal(response.body.includes(CLAVE_FALSA), false);
  }
});

// La numeración de folios continúa la que ya exista en la sesión.
test("el folio continúa la numeración que ya existe en la sesión y el periodo", async () => {
  const tienda = tiendaInicial();
  tienda.libro_diario.push({
    id: "lib-0", usuario_ref: USUARIO_1, rfc: RFC_1, sesion_id: SESION_1, fecha: "2026-01-03",
    cuenta: "Bancos", concepto: "asiento anterior", debe: 100, haber: null,
    referencia_tipo: "pago", referencia_id: "op-anterior", folio: `${RFC_1}-2026-01-005`,
    created_at: "2026-11-25T00:00:00.000Z",
  });
  const { response } = await llamar({ tienda, body: cuerpoSubida() });
  assert.equal(response.status, 201);
  const folios = [...new Set(tienda.libro_diario.filter((fila) => fila.id !== "lib-0").map((fila) => fila.folio))].sort();
  assert.equal(folios[0], `${RFC_1}-2026-01-006`);
  assert.equal(folios[folios.length - 1], `${RFC_1}-2026-01-016`);
});

// La idempotencia del generador (Paso 17): generar dos veces los
// asientos de las mismas operaciones no duplica ninguno.
test("generarAsientosLibroDiario no duplica el asiento de una operación que ya lo tiene", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const entradas = [{
    operacion: { monto: 100, fechaPago: "2026-01-05", documentos: [1] },
    operacionId: "op-1",
    complemento: { rfcReceptor: RFC_1 },
    documentos: [{ idDocumento: "uuid-doc-1", numParcialidad: 1 }],
  }];
  const primera = await generarAsientosLibroDiario(cliente, { usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1, entradas });
  assert.equal(primera.creados.length, 2);
  assert.equal(primera.duplicados, 0);
  const segunda = await generarAsientosLibroDiario(cliente, { usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1, entradas });
  assert.equal(segunda.creados.length, 0);
  assert.equal(segunda.duplicados, 1);
  assert.equal(tienda.libro_diario.length, 2);
});

test("generarAsientosLibroDiario omite la operación sin monto y no escribe asiento sin importe", async () => {
  const tienda = tiendaInicial();
  const cliente = new ClienteFalso(tienda, ENV.SUPABASE_URL, CLAVE_FALSA);
  const resultado = await generarAsientosLibroDiario(cliente, {
    usuarioRef: USUARIO_1, rfc: RFC_1, sesionId: SESION_1,
    entradas: [
      { operacion: { monto: null, fechaPago: "2026-01-05" }, operacionId: "op-sin-monto", complemento: { rfcReceptor: RFC_1 }, documentos: [] },
      { operacion: { monto: 50, fechaPago: "2026-01-06" }, operacionId: "op-2", complemento: { rfcReceptor: RFC_1 }, documentos: [] },
    ],
  });
  assert.equal(resultado.omitidos, 1);
  assert.equal(resultado.creados.length, 2);
  assert.equal(tienda.libro_diario.length, 2);
  assert.equal(tienda.libro_diario.every((fila) => fila.referencia_id === "op-2"), true);
});
