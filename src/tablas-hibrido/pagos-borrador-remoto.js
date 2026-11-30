// Fase 6, Paso 6 — Migración de borradores de Pagos al servidor.
//
// El Creador guardaba el borrador solo en sessionStorage
// (contaia.tablas-hibrido.draft.v1): al cerrar la pestaña o cambiar
// de navegador, el trabajo de Pagos se perdía. Antes del corte, este
// módulo sube los borradores de Pagos a su sesión vía
// PUT /api/pagos/borrador, y el cambio de cliente dispara el mismo
// autoguardado (pendiente desde la Fase 3, Paso 18: el flush de
// destroy() y el autoguardado debían llamar a este PUT, y no se
// ejecutó entonces porque el cliente no tenía cómo llamar a las
// rutas /api/pagos/*).
//
// Por qué la migración necesita resolver la sesión en el servidor:
// el PUT exige que la sesión exista en pagos_sesiones bajo ese
// usuario y ese RFC (validarJerarquiaPagos, src/pagos/server.js):
// un PUT con el id local ("sesion-1") se rechaza con 400. Las
// sesiones del cliente viven solo en memoria y el servidor les
// asigna su id definitivo (UUID) al crearlas, así que la migración
// resuelve la sesión remota antes de subir el borrador: lista las
// sesiones del RFC y reutiliza la del mismo nombre (sin distinguir
// caja, como el cliente y la ruta), o la crea con POST
// /api/pagos/sesiones; si el RFC no existe en empresas, lo crea
// antes con POST /api/pagos/empresas (razon_social puede ir vacía:
// la columna lo admite y la ruta la normaliza a null). La
// correspondencia local → remota queda en la clave de migración
// (no se inventa ninguna sesión "por defecto": sin sesión elegida,
// el borrador espera).
//
// Los borradores de plantillas retiradas NO se migran: no tienen
// destino en el servidor. Tampoco se borran del borrador local:
// su pérdida no estaba avisada (el aviso de la Fase 5 anuncia el
// retiro de las plantillas, no la pérdida de borradores) y el plan
// prohíbe perder un borrador en silencio; siguen restaurándose en
// local hasta que el Paso 9 borre el código que los dibuja.
//
// El módulo es puro respecto al estado global: todas las funciones
// reciben storage, fetchImpl y getAccessToken, así que los tests
// las ejercen con dobles sin montar la isla.

import {
  TABLAS_HIBRIDO_SESSION_KEY,
  loadTablasHibridoSession,
  pickPagosDraftState,
} from "./session-persistence.js";

// Tope del cuerpo del PUT, el mismo del servidor
// (MAX_BORRADOR_BODY_BYTES, src/pagos/server.js, Fase 3 Paso 18).
export const PAGOS_BORRADOR_MAX_BYTES = 256 * 1024;
// Registro de la migración hecha: qué borrador local (RFC + id
// local de sesión) se subió, a qué sesión remota, y con qué
// contenido (hash del estado enviado). Si el borrador cambia, el
// hash cambia y la migración vuelve a subirlo; si no cambia, no se
// reintenta en cada apertura.
export const PAGOS_MIGRACION_KEY = "contaia.tablas-hibrido.migracion-pagos.v1";
// Borrador pendiente: el estado de Pagos de la sesión que se dejó
// al cambiar de cliente, guardado ANTES de limpiar el estado, para
// que un PUT fallido no lo pierda en silencio: la migración del
// próximo arranque lo reintenta.
export const PAGOS_BORRADOR_PENDIENTE_KEY = "contaia.tablas-hibrido.borrador-pendiente.v1";

const RFC_PATTERN = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampText(value, max = 4000) {
  return String(value ?? "").slice(0, max);
}

// El mismo patrón que validarRfcPagos (src/pagos/server.js): 12 o
// 13 caracteres. Es solo la comprobación local para decidir si hay
// destino al que migrar; el servidor valida de nuevo y rechaza lo
// que no cuadre.
export function esRfcValido(valor) {
  if (typeof valor !== "string") return false;
  const rfc = valor.trim().toUpperCase();
  return (rfc.length === 12 || rfc.length === 13) && RFC_PATTERN.test(rfc);
}

// El RFC al que pertenece la sesión de Pagos: el rfc guardado en la
// sesión cuando es un RFC válido; si no (el clientId es el id del
// perfil fiscal, no el RFC), el rfc del perfil; si tampoco, el
// clientId cuando es un RFC válido (en los tests el id del perfil ES
// el RFC). Sin RFC válido no hay destino: "" y el borrador espera.
export function resolverRfcPagos({ sesion = null, clientId = "", profiles = [] } = {}) {
  const lista = Array.isArray(profiles) ? profiles : [];
  if (esRfcValido(sesion?.rfc)) return sesion.rfc.trim().toUpperCase();
  // Reparación O (O2a) — El RFC de la sesión manda, sin depender del
  // orden de la lista: antes un solo `find` con
  // `profile.id === clientId || profile.id === sesion.rfc` dejaba que
  // ganara el primero de la lista cuando el clientId vivo y el RFC de
  // la sesión discrepaban, y la migración leía el borrador GUARDADO
  // (sesión XAXX + fixture) pero resolvía el RFC con el clientId VIVO
  // (AAA) en la ventana de 600 ms tras un cambio de RFC: creaba
  // «Prueba Paso 8» bajo AAA y le subía el fixture de XAXX por PUT.
  // Ahora la sesión se resuelve primero y el clientId vivo solo es
  // respaldo (sin sesión no hay nada que mandar: el vivo resuelve
  // como antes).
  const porSesion = typeof sesion?.rfc === "string" && sesion.rfc.trim()
    ? lista.find((profile) => profile?.id === sesion.rfc) || null
    : null;
  if (esRfcValido(porSesion?.rfc)) return porSesion.rfc.trim().toUpperCase();
  const porCliente = typeof clientId === "string" && clientId.trim()
    ? lista.find((profile) => profile?.id === clientId) || null
    : null;
  if (esRfcValido(porCliente?.rfc)) return porCliente.rfc.trim().toUpperCase();
  const porRfc = lista.find((profile) => esRfcValido(profile?.rfc) && profile?.rfc.trim().toUpperCase() === String(sesion?.rfc || "").trim().toUpperCase()) || null;
  if (porRfc) return porRfc.rfc.trim().toUpperCase();
  if (esRfcValido(clientId)) return clientId.trim().toUpperCase();
  return "";
}

// Reparación O (O2b) — ¿Pertenece el estado de un borrador descargado
// al RFC pedido? El estado trae la sesión con la que se guardó; si
// esa sesión resuelve a otro RFC que el pedido, el borrador es de
// otro RFC (la mezcla de v129: el fixture de XAXX bajo el encabezado
// AAA) y no se aplica. Si no resuelve a ningún RFC no se puede probar
// el desajuste y se aplica como antes (borradores viejos sin rfc).
export function estadoPagosPerteneceAlRfc({ estado = null, rfc = "", clientId = "", profiles = [] } = {}) {
  const rfcPedido = String(rfc || "").trim().toUpperCase();
  if (!esRfcValido(rfcPedido)) return true;
  const rfcEstado = resolverRfcPagos({ sesion: estado?.sesion || null, clientId, profiles });
  if (!rfcEstado) return true;
  return rfcEstado === rfcPedido;
}

// Razón social para crear la empresa en el servidor: el nombre
// legal del perfil de ese RFC; "" cuando no hay perfil (la ruta
// acepta razon_social ausente y la guarda null).
export function resolverRazonSocialPagos({ rfc = "", clientId = "", profiles = [] } = {}) {
  const lista = Array.isArray(profiles) ? profiles : [];
  const rfcNormalizado = String(rfc || "").trim().toUpperCase();
  const profile = lista.find((item) => String(item?.rfc || "").trim().toUpperCase() === rfcNormalizado && rfcNormalizado)
    || lista.find((item) => item?.id === clientId)
    || null;
  return typeof profile?.name === "string" ? profile.name.trim().slice(0, 300) : "";
}

function medirBytesJson(valor) {
  try {
    return new TextEncoder().encode(JSON.stringify(valor)).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

// FNV-1a de 32 bits sobre el JSON del estado: huellita síncrona y
// sin dependencias para saber si el borrador cambió desde la última
// migración. Una colisión solo dejaría de re-subir un cambio (el
// autoguardado al cambiar de cliente lo subiría después); nunca
// pierde datos.
export function hashEstadoBorrador(estado) {
  let hash = 0x811c9dc5;
  const texto = JSON.stringify(estado) || "";
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function cargaVaciaPagos() {
  return { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
}

// El estado que se sube: el estado de Pagos tal cual lo guarda el
// cliente (sesión, sesiones, pestaña, filtro, validaciones y carga
// con su modelo), con el id remoto de la sesión cuando ya se
// resolvió (para que la restauración futura sepa a qué sesión del
// servidor pertenece). Si no cabe en el tope del PUT, se sube sin
// el modelo — el mismo repliegue que saveTablasHibridoSession hace
// con el tope de 2 MB: la sesión, la vista y la configuración sí se
// conservan; perder el modelo obliga a volver a subir el ZIP, pero
// no a recrear la sesión. Si ni sin modelo cabe, null: no se sube
// nada y se reintenta en el próximo arranque.
export function construirEstadoBorradorPagos(pagos, sesionRemotaId = "") {
  const picked = pickPagosDraftState(pagos || {});
  if (!picked) return null;
  const estado = {
    ...picked,
    sesion: picked.sesion
      ? { ...picked.sesion, ...(sesionRemotaId ? { remotaId: sesionRemotaId } : {}) }
      : null,
  };
  if (medirBytesJson(estado) <= PAGOS_BORRADOR_MAX_BYTES) return estado;
  const sinModelo = { ...estado, operacionDetalle: null, carga: cargaVaciaPagos() };
  if (medirBytesJson(sinModelo) <= PAGOS_BORRADOR_MAX_BYTES) return sinModelo;
  return null;
}

function leerJsonStorage(storage, key) {
  if (!storage) return null;
  try {
    const text = storage.getItem(key);
    if (!text) return null;
    const parsed = JSON.parse(text);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function escribirJsonStorage(storage, key, value) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function quitarStorage(storage, key) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function leerRegistroMigracionPagos(storage) {
  const record = leerJsonStorage(storage, PAGOS_MIGRACION_KEY);
  if (!record || record.version !== 1) return null;
  if (typeof record.rfc !== "string" || typeof record.sesionLocalId !== "string") return null;
  return record;
}

function escribirRegistroMigracionPagos(storage, record) {
  return escribirJsonStorage(storage, PAGOS_MIGRACION_KEY, { version: 1, ...record });
}

export function leerBorradorPendientePagos(storage) {
  const pendiente = leerJsonStorage(storage, PAGOS_BORRADOR_PENDIENTE_KEY);
  if (!pendiente || pendiente.version !== 1) return null;
  if (!isPlainObject(pendiente.sesion) || !isPlainObject(pendiente.estado)) return null;
  if (typeof pendiente.rfc !== "string" || !pendiente.rfc) return null;
  return pendiente;
}

function escribirBorradorPendientePagos(storage, { rfc, sesion, estado }) {
  return escribirJsonStorage(storage, PAGOS_BORRADOR_PENDIENTE_KEY, {
    version: 1,
    rfc,
    sesion,
    estado,
  });
}

function quitarBorradorPendientePagosSiCoincide(storage, rfc, sesionLocalId) {
  const pendiente = leerBorradorPendientePagos(storage);
  if (!pendiente) return true;
  if (pendiente.rfc === rfc && pendiente.sesion?.id === sesionLocalId) {
    return quitarStorage(storage, PAGOS_BORRADOR_PENDIENTE_KEY);
  }
  return true;
}

// --- Cliente mínimo de /api/pagos/* ---
//
// El primer cliente del navegador que habla con las rutas de Pagos:
// hasta ahora todo era local y ningún módulo hacía fetch a /api/*.
// El token lo aporta quien monta (capability getAccessToken, que
// lee window.__contaiaAuth como getAiRemoteCredentials en main.js);
// sin token no se llama a la ruta. fetchImpl se inyecta para los
// tests; por defecto, el fetch global.

async function llamarRutaPagos({ fetchImpl, token, method, ruta, cuerpo }) {
  const impl = typeof fetchImpl === "function" ? fetchImpl : globalThis.fetch;
  if (typeof impl !== "function") return { ok: false, status: 0, error: "Sin fetch disponible." };
  if (typeof token !== "string" || !token.trim()) {
    return { ok: false, status: 401, error: "Sin sesión para llamar a Pagos." };
  }
  let response;
  try {
    response = await impl(`/api/pagos${ruta}`, {
      method,
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error?.message || "No se pudo llamar a Pagos." };
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, status: response.status, error: payload?.error || `Pagos respondió con HTTP ${response.status}.` };
  }
  return { ok: true, status: response.status, data: payload?.data ?? null };
}

export async function guardarBorradorPagosRemoto({ fetchImpl, token, rfc, sesionId, estado } = {}) {
  if (!esRfcValido(rfc)) return { ok: false, status: 400, error: "El RFC no tiene un formato válido." };
  if (typeof sesionId !== "string" || !sesionId.trim()) {
    return { ok: false, status: 400, error: "La sesión es obligatoria para guardar el borrador." };
  }
  if (!isPlainObject(estado)) {
    return { ok: false, status: 400, error: "El borrador debe ser un objeto con el estado de trabajo de la sesión." };
  }
  return llamarRutaPagos({
    fetchImpl,
    token,
    method: "PUT",
    ruta: "/borrador",
    cuerpo: { rfc: rfc.trim().toUpperCase(), sesion_id: sesionId.trim(), estado },
  });
}

// Resuelve la sesión remota de una sesión local: reutiliza la del
// mismo nombre en ese RFC (sin distinguir caja, como el cliente y
// la ruta) o la crea; si el RFC no existe en empresas, lo crea
// antes (la jerarquía lo exige). Devuelve el id remoto (UUID del
// servidor) o { ok: false, error }. No crea nada cuando la empresa
// o la sesión ya existen: GET primero, POST solo si falta.
export async function resolverSesionPagosRemota({ fetchImpl, token, rfc, razonSocial = "", sesion = {} } = {}) {
  const rfcNormalizado = String(rfc || "").trim().toUpperCase();
  if (!esRfcValido(rfcNormalizado)) return { ok: false, error: "El RFC no tiene un formato válido." };
  const nombre = typeof sesion?.nombre === "string" ? sesion.nombre.trim() : "";
  if (!nombre) return { ok: false, error: "Escribe un nombre para la sesión." };
  const tipo = sesion?.tipo === "clasificacion" ? "clasificacion" : "sesion";
  const empresas = await llamarRutaPagos({ fetchImpl, token, method: "GET", ruta: "/empresas" });
  if (!empresas.ok) return { ok: false, error: empresas.error };
  const listaEmpresas = Array.isArray(empresas.data) ? empresas.data : [];
  const existeEmpresa = listaEmpresas.some(
    (empresa) => String(empresa?.rfc || "").trim().toUpperCase() === rfcNormalizado,
  );
  if (!existeEmpresa) {
    const creada = await llamarRutaPagos({
      fetchImpl,
      token,
      method: "POST",
      ruta: "/empresas",
      cuerpo: { rfc: rfcNormalizado, ...(razonSocial ? { razon_social: razonSocial } : {}) },
    });
    if (!creada.ok) {
      // Carrera: otro arranque creó la empresa entre el GET y el
      // POST; el UNIQUE devuelve 409 y la empresa ya existe.
      if (creada.status !== 409) return { ok: false, error: creada.error };
      const relectura = await llamarRutaPagos({ fetchImpl, token, method: "GET", ruta: "/empresas" });
      if (!relectura.ok) return { ok: false, error: relectura.error };
      const ahoraExiste = (Array.isArray(relectura.data) ? relectura.data : []).some(
        (empresa) => String(empresa?.rfc || "").trim().toUpperCase() === rfcNormalizado,
      );
      if (!ahoraExiste) return { ok: false, error: creada.error };
    }
  }
  const sesiones = await llamarRutaPagos({
    fetchImpl,
    token,
    method: "GET",
    ruta: `/sesiones?rfc=${encodeURIComponent(rfcNormalizado)}`,
  });
  if (!sesiones.ok) return { ok: false, error: sesiones.error };
  const listaSesiones = Array.isArray(sesiones.data) ? sesiones.data : [];
  const existente = listaSesiones.find(
    (item) => typeof item?.nombre === "string" && item.nombre.trim().toLowerCase() === nombre.toLowerCase(),
  );
  if (existente?.id) return { ok: true, sesionRemotaId: String(existente.id), creado: false };
  const creada = await llamarRutaPagos({
    fetchImpl,
    token,
    method: "POST",
    ruta: "/sesiones",
    cuerpo: { rfc: rfcNormalizado, nombre, tipo },
  });
  if (!creada.ok) {
    if (creada.status !== 409) return { ok: false, error: creada.error };
    const relectura = await llamarRutaPagos({
      fetchImpl,
      token,
      method: "GET",
      ruta: `/sesiones?rfc=${encodeURIComponent(rfcNormalizado)}`,
    });
    if (!relectura.ok) return { ok: false, error: relectura.error };
    const ahoraExiste = (Array.isArray(relectura.data) ? relectura.data : []).find(
      (item) => typeof item?.nombre === "string" && item.nombre.trim().toLowerCase() === nombre.toLowerCase(),
    );
    if (!ahoraExiste?.id) return { ok: false, error: creada.error };
    return { ok: true, sesionRemotaId: String(ahoraExiste.id), creado: false };
  }
  if (!creada.data?.id) return { ok: false, error: "No se pudo leer la sesión creada." };
  return { ok: true, sesionRemotaId: String(creada.data.id), creado: true };
}

// Reparación C (Paso 8, "Usuario: pendiente") — Lectura desde el
// servidor: la migración y el autoguardado ya subían el borrador,
// pero nada lo leía de vuelta. Al cerrar sesión, main.js borra el
// borrador local por diseño (Bloque 37) y la sesión con su carga
// desaparecían aunque ya estuvieran en el servidor: había que
// recrear la sesión y volver a subir el ZIP. Estas tres funciones
// cierran el arco: listar las sesiones del RFC, descargar el
// borrador de una sesión y fusionar la lista remota con la local.

// Lista las sesiones y clasificaciones de un RFC en el servidor
// (GET /api/pagos/sesiones?rfc=...). Devuelve { ok: true, sesiones }
// con { id, nombre, tipo, rfc } saneados, o { ok: false, error }.
// Sin token no se llama a la ruta. No crea nada.
export async function listarSesionesPagosRemotas({ fetchImpl, token, rfc } = {}) {
  const rfcNormalizado = String(rfc || "").trim().toUpperCase();
  if (!esRfcValido(rfcNormalizado)) return { ok: false, error: "El RFC no tiene un formato válido.", sesiones: [] };
  const respuesta = await llamarRutaPagos({
    fetchImpl,
    token,
    method: "GET",
    ruta: `/sesiones?rfc=${encodeURIComponent(rfcNormalizado)}`,
  });
  if (!respuesta.ok) return { ok: false, error: respuesta.error, sesiones: [] };
  const lista = Array.isArray(respuesta.data) ? respuesta.data : [];
  const sesiones = lista
    .filter((item) => isPlainObject(item) && typeof item?.id === "string" && item.id.trim())
    .map((item) => ({
      id: String(item.id).trim(),
      nombre: typeof item.nombre === "string" ? item.nombre.trim() : "",
      tipo: item.tipo === "clasificacion" ? "clasificacion" : "sesion",
      rfc: typeof item.rfc === "string" && esRfcValido(item.rfc) ? item.rfc.trim().toUpperCase() : rfcNormalizado,
    }))
    .filter((item) => item.nombre);
  return { ok: true, sesiones };
}

// Descarga el borrador persistente de una sesión (GET
// /api/pagos/borrador?rfc=...&sesion_id=...). Devuelve
// { ok: true, estado } con el estado tal cual lo guarda el cliente
// (o estado: null cuando la sesión aún no tiene borrador: el
// servidor responde 200 con { data: null }), o { ok: false, error }.
// Sin token no se llama a la ruta.
export async function descargarBorradorPagosRemoto({ fetchImpl, token, rfc, sesionId } = {}) {
  const rfcNormalizado = String(rfc || "").trim().toUpperCase();
  if (!esRfcValido(rfcNormalizado)) return { ok: false, error: "El RFC no tiene un formato válido.", estado: null };
  if (typeof sesionId !== "string" || !sesionId.trim()) {
    return { ok: false, error: "La sesión es obligatoria para descargar el borrador.", estado: null };
  }
  const respuesta = await llamarRutaPagos({
    fetchImpl,
    token,
    method: "GET",
    ruta: `/borrador?rfc=${encodeURIComponent(rfcNormalizado)}&sesion_id=${encodeURIComponent(sesionId.trim())}`,
  });
  if (!respuesta.ok) return { ok: false, error: respuesta.error, estado: null };
  const estado = isPlainObject(respuesta.data?.estado) ? respuesta.data.estado : null;
  return { ok: true, estado };
}

// Id remoto de una sesión del Creador: el remotaId que la migración
// o la fusión le hayan puesto, o su propio id cuando ya es el UUID
// del servidor (las sesiones remotas entran a la lista local con su
// id remoto). "" cuando la sesión solo existe en cliente.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function idRemotoSesion(sesion = null) {
  if (!isPlainObject(sesion)) return "";
  if (typeof sesion.remotaId === "string" && sesion.remotaId.trim()) return sesion.remotaId.trim();
  if (typeof sesion.id === "string" && UUID_RE.test(sesion.id.trim())) return sesion.id.trim();
  return "";
}

// Reparación O (O2b) — Caché de la última lista remota vista por
// clientId: la registra la restauración al leer el servidor y la
// consulta el desplegable. Una entrada local con id remoto efectivo
// (remotaId o id con forma UUID) que no está en la lista remota de
// ESTE RFC es una copia mal archivada, aunque el mapa no traiga con
// qué atestiguarla (S2/S4: sin ids remotos bajo XAXX la homónima no
// delata nada) o lleve campo remotaId (S3: la homónima solo cubre
// entradas sin campo). Sin lista registrada para el cliente no se
// juzga nada: se conserva como antes. Solo se esconde en la vista;
// nada se borra.
const ultimasListasRemotasPorCliente = new Map();
export function registrarListaRemotaPagos(clientId = "", sesiones = []) {
  const clave = typeof clientId === "string" ? clientId : "";
  if (!clave) return;
  const ids = new Set();
  if (Array.isArray(sesiones)) {
    for (const sesion of sesiones) {
      if (isPlainObject(sesion) && typeof sesion.id === "string" && sesion.id.trim()) ids.add(sesion.id.trim());
    }
  }
  ultimasListasRemotasPorCliente.set(clave, ids);
}
export function idsRemotosVistosPorCliente(clientId = "") {
  const ids = ultimasListasRemotasPorCliente.get(typeof clientId === "string" ? clientId : "");
  return ids ? new Set(ids) : null;
}
export function limpiarCacheListasRemotasPagos() {
  ultimasListasRemotasPorCliente.clear();
}

// Reparación G (Problema 3) — Libro diario guardado de una sesión:
// GET /api/pagos/libro-diario?rfc=…&sesion_id=… devuelve los asientos
// que el servidor generó al ingerir el ZIP de esa sesión, con sus
// folios, totales y balanceado. El Creador parsea el ZIP en local y
// nunca ingiere en el servidor, así que para sus sesiones la ruta
// devuelve asientos vacíos: la pestaña del libro usa entonces la
// derivación local del modelo cargado (misma regla: Bancos Debe /
// Clientes Haber por operación) y solo prefiere las filas remotas
// cuando cuadran en número con la carga en pantalla.
export async function listarLibroDiarioPagosRemoto({ fetchImpl, token, rfc, sesionId }) {
  if (typeof token !== "string" || !token.trim()) return { ok: false, error: "Sin sesión" };
  if (typeof rfc !== "string" || !rfc.trim()) return { ok: false, error: "Falta el RFC" };
  if (typeof sesionId !== "string" || !sesionId.trim()) return { ok: false, error: "Falta la sesión" };
  const ruta = `/libro-diario?rfc=${encodeURIComponent(rfc.trim())}&sesion_id=${encodeURIComponent(sesionId.trim())}`;
  const resultado = await llamarRutaPagos({ fetchImpl, token, method: "GET", ruta });
  if (!resultado.ok) return { ok: false, error: resultado.error || "No se pudo consultar el libro diario" };
  const datos = resultado.data || {};
  return {
    ok: true,
    asientos: Array.isArray(datos.asientos) ? datos.asientos : [],
    totales: datos.totales && typeof datos.totales.debe === "number" && typeof datos.totales.haber === "number"
      ? { debe: datos.totales.debe, haber: datos.totales.haber }
      : null,
    balanceado: typeof datos.balanceado === "boolean" ? datos.balanceado : null,
    periodo: typeof datos.periodo === "string" ? datos.periodo : null,
  };
}

// Fusiona la lista remota de sesiones con la local del RFC, sin
// mutar ninguna de las dos. Función pura.
// - Una sesión remota con el mismo nombre que una local (sin
//   distinguir caja, como el cliente y la ruta) es la misma sesión:
//   se conserva la local y se le pone su remotaId.
// - Una sesión remota sin homónima local entra a la lista con su id
//   remoto como id local y su remotaId: así la restauración del
//   borrador local (que exige sesion.rfc === clientId) sigue
//   valiendo, porque su rfc es el clientId del perfil, la misma
//   convención que crearSesionPagos; el RFC verdadero se resuelve
//   por el perfil cuando hace falta (resolverRfcPagos).
// - El orden es el local primero y luego las remotas nuevas, en el
//   orden del servidor.
// Reparación M — Nombres de sesiones que el servidor atestigua
// bajo OTRO RFC: las entradas del mapa con id remoto (remotaId o
// id con forma de UUID) bajo una clave distinta del clientId. Una
// local sin remotaId cuyo nombre (sin distinguir mayúsculas) está
// en este conjunto es una copia mal archivada de una sesión de ese
// otro RFC (la contaminación pre-K2 se escribió sin remotaId y el
// borrador la borraba al persistir, así que L2 no la delataba). Una
// local sin remotaId y sin homónima atestiguada se conserva: es una
// local legítima sin migrar. Nada se borra: el conjunto solo
// esconde/suelta en la vista y en la fusión.
export function nombresSesionesAtestiguadasPorOtroRfc(mapaSesiones = {}, clientId = "") {
  const nombres = new Set();
  if (!isPlainObject(mapaSesiones)) return nombres;
  for (const [clave, lista] of Object.entries(mapaSesiones)) {
    if (clave === clientId || !Array.isArray(lista)) continue;
    for (const sesion of lista) {
      if (!isPlainObject(sesion) || typeof sesion.nombre !== "string") continue;
      if (!idRemotoSesion(sesion)) continue;
      const nombre = sesion.nombre.trim().toLowerCase();
      if (nombre) nombres.add(nombre);
    }
  }
  return nombres;
}

export function fusionarSesionesPagosRemotas(locales = [], remotas = [], clientId = "", mapaSesiones = {}) {
  const listaLocal = Array.isArray(locales) ? locales : [];
  const listaRemota = Array.isArray(remotas) ? remotas : [];
  // Reparación K — Soltar las locales de OTRO perfil antes de fusionar:
  // la fusión en vuelo (antes de K) escribía sesiones de XAXX bajo la
  // clave AAA y la fusión nunca eliminaba, así que la contaminación
  // persistía en el mapa y en el borrador. Una local pertenece a este
  // perfil si su rfc es el clientId, si no lleva marca (legado) o si
  // lleva un RFC válido (sin la lista de perfiles no se puede atribuir
  // a un perfil; la conserva el filtro de listarSesionesPagos). Un rfc
  // que no es el clientId ni un RFC válido es el id de otro perfil:
  // se suelta. El porNombre se construye con las conservadas para que
  // la homónima remota de ESTE RFC (mismo nombre, otro id) entre con
  // su propio id en vez de quedar fuera por el nombre de la soltada.
  // Reparación M — El 4º parámetro (mapa completo de sesiones) es
  // la señal de la homónima: una local SIN remotaId cuyo nombre el
  // servidor atestigua bajo OTRO RFC se suelta también (la
  // contaminación histórica se escribió sin remotaId, así que la
  // purga de L2 la conservaba por diseño). Sin el mapa se conserva
  // por compatibilidad (los tests antiguos llaman con 3 argumentos).
  const atestiguadosOtroRfc = nombresSesionesAtestiguadasPorOtroRfc(mapaSesiones, clientId);
  const conservadas = listaLocal.filter((sesion) => {
    if (!isPlainObject(sesion)) return true;
    const rfcSesion = typeof sesion.rfc === "string" ? sesion.rfc : "";
    // Reparación L — La lista remota del RFC es la autoridad: una
    // local con remotaId que NO está en la lista de este RFC no es
    // de este RFC, aunque su sello diga que sí. La fusión pre-K2
    // escribió sesiones de XAXX bajo la clave AAA y las selló con
    // rfc = clientId de AAA, así que ni el filtro de K2 (rfc ===
    // clientId) ni esta limpieza las delataban: en vivo v122 el
    // desplegable bajo AAA seguía ofreciendo "Prueba Paso 8" y
    // "Prueba Aislamiento" mientras "Q" (solo remota, nunca fusionada
    // bajo AAA) sí era exclusiva de XAXX. Solo el remotaId ausente
    // de la lista del RFC las delata. Sin remotaId se conserva: es
    // una local sin migrar y el servidor no puede atestiguarla. La
    // purga solo corre con fetch exitoso (el call site no fusiona si
    // !remotas.ok), así que un fallo de red no borra nada.
    // Reparación O (O2b) — La purga juzga por el id remoto EFECTIVO
    // (idRemotoSesion: campo remotaId o id con forma UUID), no solo
    // por el campo. La copia histórica lleva el UUID del servidor
    // como id local sin campo remotaId: con el campo solo, la purga
    // no la veía y la homónima tampoco cuando el mapa no traía ids
    // remotos bajo XAXX (S2/S4: sin atestiguación, las copias
    // sobrevivían tanto al desplegable como a la fusión). Los ids
    // locales son `sesion-N`, nunca UUID, así que un id con forma
    // UUID solo pudo venir del servidor. Cambia el control de N2b
    // («sin mapa se conserva»): la purga corre sobre la lista
    // remota, no sobre el mapa, así que una copia con id efectivo no
    // atestiguado se suelta aunque no haya mapa.
    const idEfectivo = idRemotoSesion(sesion);
    if (idEfectivo) {
      const enListaRemota = listaRemota.some(
        (item) => isPlainObject(item) && String(item?.id ?? "").trim() === idEfectivo,
      );
      if (!enListaRemota) return false;
    }
    // Reparación N + O (O2b) — La homónima se juzga por el CAMPO
    // remotaId: una entrada sin campo se esconde si el servidor
    // atestigua su nombre bajo otro RFC. La purga de arriba ya juzgó
    // por el id EFECTIVO (campo o id UUID): aquí solo quedan las
    // entradas sin id remoto efectivo (locales sin migrar, id
    // `sesion-N`) o las atestiguadas en la lista remota de este RFC.
    // Solo corre con el mapa (4º parámetro); sin mapa no hay señal y
    // se conserva.
    const tieneRemotaId = typeof sesion.remotaId === "string" && sesion.remotaId.trim();
    if (!tieneRemotaId && typeof sesion.nombre === "string") {
      const nombre = sesion.nombre.trim().toLowerCase();
      if (nombre && atestiguadosOtroRfc.has(nombre)) return false;
    }
    if (!rfcSesion) return true;
    if (rfcSesion === clientId) return true;
    if (esRfcValido(rfcSesion)) return true;
    return false;
  });
  const porNombre = new Map();
  for (const sesion of conservadas) {
    if (!isPlainObject(sesion) || typeof sesion?.nombre !== "string") continue;
    const clave = sesion.nombre.trim().toLowerCase();
    if (clave && !porNombre.has(clave)) porNombre.set(clave, sesion);
  }
  const fusionadas = conservadas.map((sesion) => {
    if (!isPlainObject(sesion)) return sesion;
    const clave = typeof sesion.nombre === "string" ? sesion.nombre.trim().toLowerCase() : "";
    const remota = clave ? listaRemota.find((item) => isPlainObject(item) && typeof item?.nombre === "string" && item.nombre.trim().toLowerCase() === clave) : null;
    if (!remota?.id) return { ...sesion };
    return { ...sesion, remotaId: String(remota.id).trim() };
  });
  for (const remota of listaRemota) {
    if (!isPlainObject(remota) || typeof remota?.nombre !== "string" || !remota.nombre.trim()) continue;
    const clave = remota.nombre.trim().toLowerCase();
    if (porNombre.has(clave)) continue;
    if (typeof remota.id !== "string" || !remota.id.trim()) continue;
    fusionadas.push({
      id: String(remota.id).trim(),
      nombre: remota.nombre.trim(),
      tipo: remota.tipo === "clasificacion" ? "clasificacion" : "sesion",
      rfc: typeof clientId === "string" ? clientId : "",
      remotaId: String(remota.id).trim(),
    });
  }
  return fusionadas;
}

// Sube un estado de Pagos ya saneado a su sesión remota: resuelve
// la sesión, construye el estado (sin modelo si no cabe) y hace el
// PUT. No inventa sesión: sin sesión local o sin RFC válido no hay
// destino. Devuelve { resultado, sesionRemotaId } con resultado en
// "migrada" | "fallida" | "demasiado-grande" | "sin-sesion" |
// "sin-rfc" | "sin-acceso".
async function subirEstadoPagosARemoto({ storage, fetchImpl, getAccessToken, rfc, razonSocial, sesion, pagos }) {
  const token = typeof getAccessToken === "function" ? await getAccessToken().catch(() => "") : "";
  if (typeof token !== "string" || !token.trim()) return { resultado: "sin-acceso", sesionRemotaId: null };
  const registro = leerRegistroMigracionPagos(storage);
  if (registro && registro.rfc === rfc && registro.sesionLocalId === sesion.id && registro.sesionRemotaId) {
    const estado = construirEstadoBorradorPagos(pagos, registro.sesionRemotaId);
    if (!estado) return { resultado: "demasiado-grande", sesionRemotaId: null };
    if (registro.estadoHash && registro.estadoHash === hashEstadoBorrador(estado)) {
      return { resultado: "ya-migrada", sesionRemotaId: registro.sesionRemotaId };
    }
    const guardado = await guardarBorradorPagosRemoto({
      fetchImpl,
      token,
      rfc,
      sesionId: registro.sesionRemotaId,
      estado,
    });
    if (!guardado.ok) return { resultado: "fallida", sesionRemotaId: null };
    escribirRegistroMigracionPagos(storage, {
      rfc,
      sesionLocalId: sesion.id,
      sesionRemotaId: registro.sesionRemotaId,
      estadoHash: hashEstadoBorrador(estado),
    });
    return { resultado: "migrada", sesionRemotaId: registro.sesionRemotaId };
  }
  // Sin registro: comprobar el tamaño ANTES de crear nada en el
  // servidor, para no dejar una empresa y una sesión vacías por un
  // borrador que no se puede subir. El estado sin remotaId ya dice
  // si cabe; la comprobación con remotaId se repite abajo (el id
  // añade unas decenas de bytes y puede rozar el tope).
  const estadoPrevio = construirEstadoBorradorPagos(pagos, "");
  if (!estadoPrevio) return { resultado: "demasiado-grande", sesionRemotaId: null };
  const resuelta = await resolverSesionPagosRemota({ fetchImpl, token, rfc, razonSocial, sesion });
  if (!resuelta.ok) return { resultado: "fallida", sesionRemotaId: null };
  const estado = construirEstadoBorradorPagos(pagos, resuelta.sesionRemotaId);
  if (!estado) return { resultado: "demasiado-grande", sesionRemotaId: null };
  const guardado = await guardarBorradorPagosRemoto({
    fetchImpl,
    token,
    rfc,
    sesionId: resuelta.sesionRemotaId,
    estado,
  });
  if (!guardado.ok) return { resultado: "fallida", sesionRemotaId: null };
  escribirRegistroMigracionPagos(storage, {
    rfc,
    sesionLocalId: sesion.id,
    sesionRemotaId: resuelta.sesionRemotaId,
    estadoHash: hashEstadoBorrador(estado),
  });
  return { resultado: "migrada", sesionRemotaId: resuelta.sesionRemotaId };
}

// Migración de un solo uso al abrir el Creador.
//
// Lee el borrador local (y el pendiente que haya dejado un
// autoguardado fallido al cambiar de cliente) y sube el de Pagos a
// su sesión. Resultados:
// - "migrada": el borrador de Pagos quedó en su sesión remota.
// - "ya-migrada": ese borrador ya estaba subido sin cambios.
// - "sin-pagos": el borrador no trae sesión de Pagos (plantilla
//   retirada o Creador vacío): no hay nada que subir, y no se
//   llama a ninguna ruta.
// - "esperando-sesion": hay estado de Pagos pero sin sesión activa:
//   espera a que el usuario elija su sesión; no se marca hecho y
//   el próximo arranque lo reintenta.
// - "sin-rfc": hay sesión pero no se pudo resolver un RFC válido.
// - "sin-acceso": sin token de sesión: no se llama a la ruta.
// - "fallida": la resolución o el PUT falló: el borrador local
//   sigue intacto y el próximo arranque lo reintenta.
// - "demasiado-grande": el estado no cabe ni sin modelo: no se
//   sube nada y se reintenta en el próximo arranque.
// El borrador local NO se borra ni se vacía: la migración solo
// añade la copia remota; el Creador sigue restaurando de
// sessionStorage hasta que el cambio de fuente de las vistas
// (siguiente paso del arco) lea del servidor.
export async function migrarBorradorPagos({
  storage,
  fetchImpl,
  getAccessToken,
  draft = null,
  profiles = [],
  clientId = "",
} = {}) {
  let pendiente = null;
  const pendienteGuardado = leerBorradorPendientePagos(storage);
  if (pendienteGuardado) {
    const rfcPendiente = pendienteGuardado.rfc;
    const razonSocialPendiente = resolverRazonSocialPagos({ rfc: rfcPendiente, clientId, profiles });
    const subido = await subirEstadoPagosARemoto({
      storage,
      fetchImpl,
      getAccessToken,
      rfc: rfcPendiente,
      razonSocial: razonSocialPendiente,
      sesion: pendienteGuardado.sesion,
      pagos: pendienteGuardado.estado,
    });
    if (subido.resultado === "migrada" || subido.resultado === "ya-migrada") {
      quitarBorradorPendientePagosSiCoincide(storage, rfcPendiente, pendienteGuardado.sesion?.id);
    }
    pendiente = { resultado: subido.resultado, rfc: rfcPendiente, sesionLocalId: pendienteGuardado.sesion?.id || "" };
  }
  const borrador = draft || loadTablasHibridoSession(storage);
  const pagos = borrador?.pagos || null;
  if (!pagos?.sesion) {
    return { resultado: pagos ? "esperando-sesion" : "sin-pagos", sesionRemotaId: null, pendiente };
  }
  const rfc = resolverRfcPagos({ sesion: pagos.sesion, clientId, profiles });
  if (!rfc) return { resultado: "sin-rfc", sesionRemotaId: null, pendiente };
  const razonSocial = resolverRazonSocialPagos({ rfc, clientId, profiles });
  const subido = await subirEstadoPagosARemoto({
    storage,
    fetchImpl,
    getAccessToken,
    rfc,
    razonSocial,
    sesion: pagos.sesion,
    pagos,
  });
  return { resultado: subido.resultado, sesionRemotaId: subido.sesionRemotaId, pendiente };
}

// Autoguardado al cambiar de cliente (RFC).
//
// Se llama ANTES de limpiar el estado del RFC anterior: guarda el
// estado de Pagos de la sesión que se deja en un pendiente local y
// luego intenta subirlo a su sesión remota. Si el PUT falla (o no
// hay sesión en el navegador), el pendiente queda y la migración
// del próximo arranque lo reintenta: el cambio de cliente nunca
// pierde el trabajo de la sesión anterior en silencio. Si el
// borrador ya estaba subido sin cambios, no se llama a la ruta.
// Sin sesión activa no hay nada que guardar.
//
// El pendiente solo hace falta cuando el estado local se va a
// limpiar (cambio de RFC o de sesión): si el PUT falla, el
// borrador local ya no tendría ese estado. En destroy() el
// borrador local se acaba de guardar con ese mismo estado y nadie
// lo limpia después, así que el pendiente es redundante y la
// migración del próximo arranque reintenta desde el borrador
// local: destroy() llama con escribirPendiente: false para no
// escribir de más (el flush local debe seguir siendo una sola
// escritura del borrador).
export async function guardarBorradorPagosAntesDeCambiarRfc({
  storage,
  fetchImpl,
  getAccessToken,
  pagos = null,
  rfc = "",
  razonSocial = "",
  profiles = [],
  clientId = "",
  escribirPendiente = true,
} = {}) {
  const picked = pickPagosDraftState(pagos || {});
  if (!picked?.sesion) return { resultado: "sin-pagos", sesionRemotaId: null };
  const rfcNormalizado = String(rfc || "").trim().toUpperCase();
  if (!esRfcValido(rfcNormalizado)) return { resultado: "sin-rfc", sesionRemotaId: null };
  const razon = razonSocial || resolverRazonSocialPagos({ rfc: rfcNormalizado, clientId, profiles });
  // El pendiente se escribe antes del PUT: si la pestaña se cierra
  // a mitad del guardado, el estado queda para el próximo arranque.
  if (escribirPendiente) {
    escribirBorradorPendientePagos(storage, {
      rfc: rfcNormalizado,
      sesion: picked.sesion,
      estado: picked,
    });
  }
  const subido = await subirEstadoPagosARemoto({
    storage,
    fetchImpl,
    getAccessToken,
    rfc: rfcNormalizado,
    razonSocial: razon,
    sesion: picked.sesion,
    pagos: picked,
  });
  if (escribirPendiente && (subido.resultado === "migrada" || subido.resultado === "ya-migrada")) {
    quitarBorradorPendientePagosSiCoincide(storage, rfcNormalizado, picked.sesion.id);
  }
  return subido;
}

// Reparación C — Al cerrar sesión se borra el borrador local por
// diseño (Bloque 37: nada debe restaurarse en la sesión de otro
// usuario). El registro de migración y el pendiente son claves de
// sessionStorage del mismo ámbito y deben borrarse con él: el
// pendiente guarda el estado de una sesión por su nombre y la
// migración del próximo arranque lo resolvería por nombre bajo el
// usuario que haya iniciado sesión, así que conservarlo podría subir
// el borrador de un usuario a la sesión homónima de otro. El
// registro, sin el pendiente, solo haría un PUT fallido (la
// jerarquía del servidor rechaza la sesión ajena), pero se borra
// con el mismo criterio: la resolución por nombre lo re-deriva
// para el mismo usuario sin él.
export function clearPagosRemotoSession(storage) {
  if (!storage) return false;
  let borrado = false;
  try {
    borrado = quitarStorage(storage, PAGOS_MIGRACION_KEY) || borrado;
    borrado = quitarStorage(storage, PAGOS_BORRADOR_PENDIENTE_KEY) || borrado;
  } catch {
    return false;
  }
  return borrado;
}

export const __test = {
  leerRegistroMigracionPagos,
  leerBorradorPendientePagos,
};
