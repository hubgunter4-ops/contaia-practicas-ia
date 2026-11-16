// ContaIA · Validador de CFDI ante el SAT (Bloque 47).
//
// Consulta el estado de un CFDI en el web service público del SAT
// (ConsultaCFDIService), sin PAC, sin e.firma y sin permiso: el servicio
// es público y cualquiera puede consultar un CFDI si tiene sus datos.
// La consulta confirma que el folio fue autorizado y su estado actual
// (Vigente o Cancelado); NO confirma que los importes estén bien.
//
// Este módulo es puro (sin DOM ni Node): se puede importar en el
// navegador y en los tests de Node. El llamado HTTP vive en el
// manejador del servidor (`handleCfdiValidar`, en src/cfdi/server.js),
// porque el SAT no envía cabeceras CORS y el navegador no puede
// llamarlo directamente.

export const SAT_CONSULTA_URL = "https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc";
export const SAT_CONSULTA_SOAP_ACTION = "http://tempuri.org/IConsultaCFDIService/Consulta";
export const SAT_CONSULTA_TIMEOUT_MS = 15_000;
// Pausa entre llamadas al validar un lote, para no saturar al SAT.
export const SAT_BATCH_DELAY_MS = 600;
// Clave del caché de validaciones en sessionStorage (Bloque 37: solo
// sesión, ámbito por usuario, se borra al cerrar sesión o cambiar de
// usuario; ver `clearSatValidations`).
export const SAT_VALIDATIONS_STORAGE_KEY = "contaia.cfdi.sat-validations.v1";
export const SAT_VALIDATIONS_MAX_ENTRIES = 500;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// RFC persona moral (12) o física (13): letras, fecha (AAMMDD) y homoclave.
const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i;

const escapeXml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Últimos 8 caracteres del sello del emisor (parámetro `fe` del SAT). */
export function selloFin(sello) {
  const value = String(sello || "").trim();
  return value ? value.slice(-8) : "";
}

/**
 * Valida y normaliza la entrada de una consulta. Devuelve
 * `{ uuid, rfcEmisor, rfcReceptor, total, selloFin }` o lanza un
 * Error con `status` 400 y mensaje en español. Acepta el sello
 * completo (`sello`) o solo sus últimos 8 caracteres (`selloFin`):
 * el SAT solo necesita esos 8 caracteres, así que el sello completo
 * nunca tiene que guardarse ni viajar más de lo necesario.
 */
export function validateSatInput(body) {
  const fail = (message) => {
    const error = new Error(message);
    error.status = 400;
    throw error;
  };
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("El cuerpo de la solicitud debe ser un objeto JSON.");
  const uuid = String(body.uuid || "").trim();
  if (!UUID_RE.test(uuid)) fail("El UUID debe tener el formato con guiones (8-4-4-4-12 caracteres hexadecimales).");
  const rfcEmisor = String(body.rfcEmisor || "").trim().toUpperCase();
  const rfcReceptor = String(body.rfcReceptor || "").trim().toUpperCase();
  if (!RFC_RE.test(rfcEmisor) || rfcEmisor.length < 12 || rfcEmisor.length > 13) fail("El RFC del emisor debe tener 12 o 13 caracteres con el formato habitual.");
  if (!RFC_RE.test(rfcReceptor) || rfcReceptor.length < 12 || rfcReceptor.length > 13) fail("El RFC del receptor debe tener 12 o 13 caracteres con el formato habitual.");
  const total = Number(body.total);
  if (!Number.isFinite(total) || total <= 0) fail("El total debe ser un número mayor que cero.");
  const selloValue = selloFin(body.sello) || String(body.selloFin || "").trim();
  if (!selloValue) fail("Falta el sello del comprobante: sin sus últimos 8 caracteres no se puede consultar al SAT.");
  if (selloValue.length !== 8) fail("El sello debe aportar sus últimos 8 caracteres.");
  return { uuid: uuid.toLowerCase(), rfcEmisor, rfcReceptor, total, selloFin: selloValue };
}

/**
 * Arma la expresión impresa del SAT (la misma del código QR del CFDI).
 * El total va con 6 decimales, como lo pide el SAT para esta consulta.
 */
export function buildExpresionImpresa({ uuid, rfcEmisor, rfcReceptor, total, selloFin: fe }) {
  const totalText = Number(total).toFixed(6);
  const params = new URLSearchParams({
    id: uuid,
    re: rfcEmisor,
    rr: rfcReceptor,
    tt: totalText,
    fe,
  });
  return `?${params.toString()}`;
}

/** Sobre SOAP 1.1 para la operación `Consulta` del servicio del SAT. */
export function buildConsultaSoapEnvelope(expresionImpresa) {
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tem="http://tempuri.org/"><soap:Body><tem:Consulta><tem:expresionImpresa>${escapeXml(expresionImpresa)}</tem:expresionImpresa></tem:Consulta></soap:Body></soap:Envelope>`;
}

function extractTag(xml, field) {
  const match = new RegExp(`<(?:\\w+:)?${field}[^>]*>([^<]*)</(?:\\w+:)?${field}>`, "i").exec(xml);
  return match ? match[1].trim() : "";
}

/**
 * Extrae los campos de la respuesta SOAP del SAT. Devuelve null si el
 * XML trae una falla SOAP o no trae los campos de la consulta (en ese
 * caso el manejador responde 502: el SAT no devolvió algo utilizable).
 * No inventa valores: si el SAT no devuelve Estado, el estado queda
 * como "No encontrado" solo cuando hay CodigoEstatus; sin
 * CodigoEstatus no hay nada que interpretar y se devuelve null.
 */
export function parseConsultaResponse(xmlText) {
  if (typeof xmlText !== "string" || !xmlText) return null;
  if (/<(?:\w+:)?Fault[\s>]/i.test(xmlText)) return null;
  const codigoEstatus = extractTag(xmlText, "CodigoEstatus");
  if (!codigoEstatus) return null;
  const estadoRaw = extractTag(xmlText, "Estado");
  const estado = estadoRaw === "Vigente"
    ? "Vigente"
    : estadoRaw === "Cancelado"
      ? "Cancelado"
      : "No encontrado";
  return {
    codigoEstatus,
    estado,
    esCancelable: extractTag(xmlText, "EsCancelable"),
    estatusCancelacion: extractTag(xmlText, "EstatusCancelacion"),
    validacionEfos: extractTag(xmlText, "ValidacionEFOS"),
  };
}

/** Clave estable del caché: el UUID en minúsculas. */
export function satValidationKey(uuid) {
  return String(uuid || "").trim().toLowerCase();
}

/** Lee el caché de validaciones de la sesión ({} si no hay o no es válido). */
export function loadSatValidations(storage, scope = null) {
  if (!storage) return {};
  let raw = null;
  try { raw = storage.getItem(SAT_VALIDATIONS_STORAGE_KEY); } catch { return {}; }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    if (scope !== null && parsed.scope !== scope) return {};
    const entries = parsed.validations;
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) return {};
    return entries;
  } catch { return {}; }
}

/**
 * Guarda el caché de validaciones en la sesión. Solo se guardan
 * resultados reales (Vigente/Cancelado/No encontrado); los errores de
 * red ("sin_respuesta") no se cachean: reintentan siempre. Nunca lanza.
 */
export function saveSatValidations(storage, { validations = {}, scope = null } = {}) {
  if (!storage) return { ok: false, reason: "unavailable" };
  const entries = {};
  for (const [key, value] of Object.entries(validations)) {
    if (!value || typeof value !== "object") continue;
    if (!["Vigente", "Cancelado", "No encontrado"].includes(value.estado)) continue;
    entries[key] = value;
  }
  const keys = Object.keys(entries).slice(-SAT_VALIDATIONS_MAX_ENTRIES);
  const trimmed = Object.fromEntries(keys.map((key) => [key, entries[key]]));
  try {
    storage.setItem(SAT_VALIDATIONS_STORAGE_KEY, JSON.stringify({ scope, validations: trimmed }));
    return { ok: true, count: keys.length };
  } catch { return { ok: false, reason: "unavailable" }; }
}

/** Borra el caché de validaciones (cierre de sesión o cambio de usuario). */
export function clearSatValidations(storage) {
  if (!storage) return;
  try { storage.removeItem(SAT_VALIDATIONS_STORAGE_KEY); } catch { /* sin almacén */ }
}

const formatConsultadoEn = (value) => {
  if (!value) return "";
  try { return new Intl.DateTimeFormat("es-MX", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)); } catch { return String(value); }
};

const SAT_STATE_LABELS = Object.freeze({
  Vigente: "Vigente ante el SAT",
  Cancelado: "Cancelado ante el SAT",
  "No encontrado": "No encontrado en el SAT",
  sin_respuesta: "El SAT no respondió",
  consultando: "Consultando al SAT…",
  sin_sello: "Sin sello en el XML",
});

/**
 * HTML del estado de validación de un CFDI para la tabla de facturas.
 * Puro (devuelve texto): el workspace lo inserta y delega los clics.
 * `validation` es el resultado guardado o null; `validating` indica
 * consulta en curso; `batchBusy` deshabilita los botones durante el
 * lote. No muestra nada del sello.
 */
export function renderSatValidationCell({ invoice, validation, validating = false, batchBusy = false } = {}) {
  const uuid = satValidationKey(invoice?.uuid);
  const hasSello = Boolean(selloFin(invoice?.sello) || invoice?.selloFin);
  if (validating) return `<span class="cfdi-sat-badge is-pending" role="status">${escapeHtml(SAT_STATE_LABELS.consultando)}</span>`;
  if (!validation) {
    if (!hasSello) return `<span class="cfdi-sat-badge is-unknown">${escapeHtml(SAT_STATE_LABELS.sin_sello)}</span><small>No se puede validar sin el sello del comprobante.</small>`;
    return `<button type="button" class="cfdi-sat-btn" data-cfdi-sat-validate="${escapeHtml(uuid)}" ${batchBusy ? "disabled" : ""}>Validar ante el SAT</button><small>Solo se consulta el estado del folio.</small>`;
  }
  const estado = validation.estado;
  if (estado === "sin_respuesta") {
    return `<span class="cfdi-sat-badge is-error" role="alert">${escapeHtml(SAT_STATE_LABELS.sin_respuesta)}</span><small>El servicio del SAT no respondió; no se guardó este intento.</small><button type="button" class="cfdi-sat-btn" data-cfdi-sat-retry="${escapeHtml(uuid)}" ${batchBusy ? "disabled" : ""}>Reintentar</button>`;
  }
  const badgeClass = estado === "Vigente" ? "is-vigente" : estado === "Cancelado" ? "is-cancelado" : "is-unknown";
  const consultado = validation.consultadoEn ? `<small>Consultado ${escapeHtml(formatConsultadoEn(validation.consultadoEn))}</small>` : "";
  const notFoundNote = estado === "No encontrado"
    ? `<small>Un CFDI recién emitido puede tardar en aparecer en el SAT; reintenta más tarde.</small>`
    : "";
  const cancelable = validation.esCancelable ? `<small>${escapeHtml(validation.esCancelable)}</small>` : "";
  return `<span class="cfdi-sat-badge ${badgeClass}">${escapeHtml(SAT_STATE_LABELS[estado] || estado)}</span>${consultado}${notFoundNote}${cancelable}<button type="button" class="cfdi-sat-btn is-quiet" data-cfdi-sat-retry="${escapeHtml(uuid)}" ${batchBusy ? "disabled" : ""}>Reintentar</button>`;
}
