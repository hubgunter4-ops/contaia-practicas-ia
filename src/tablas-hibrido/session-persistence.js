import { TEMPLATES } from "./table.js";
import { PAGOS_DEFAULTS } from "./pagos/core/defaults.js";
import { CAMPOS_EDITABLES } from "./pagos/views/excel-modal.js";
import { sanearArtefactosCreados } from "./pagos/nora-creacion.js";

export const TABLAS_HIBRIDO_SESSION_KEY = "contaia.tablas-hibrido.draft.v1";
export const TABLAS_HIBRIDO_SCHEMA_VERSION = "contaia.tablas-hibrido.draft.v1";
export const TABLAS_HIBRIDO_MAX_BYTES = 2 * 1024 * 1024;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampText(value, max = 4000) {
  return String(value ?? "").slice(0, max);
}

export function pickTablasHibridoState(state = {}) {
  const source = isPlainObject(state) ? state : {};
  const template = Object.hasOwn(TEMPLATES, source.template) ? source.template : "cfdi";
  const knownCols = new Set(Object.keys(TEMPLATES[template] || []));
  // Las columnas se validan contra los campos conocidos al guardar/cargar:
  // se conservan solo claves de campo válidas y sin duplicados.
  return {
    template,
    columns: (Array.isArray(source.columns) ? source.columns : [])
      .map((key) => String(key || ""))
      .filter((key, index, list) => key && list.indexOf(key) === index),
    period: clampText(source.period || "all", 40),
    clientId: clampText(source.clientId || "", 120),
    pagos: pickPagosDraftState(source.pagos),
  };
}

// --- Estado de Pagos en el mismo borrador ---
//
// Espejo del borrador híbrido para la sesión de Pagos: sesión activa,
// lista de sesiones por RFC, pestaña, filtro, configuración de
// validaciones y carga con su modelo. Es lo que el flush de destroy()
// guarda antes de salir, para que al volver a la isla la sesión siga
// donde estaba sin volver a subir el ZIP. No se guarda nada transitorio:
// ni la ventana de Excel (borrador en memoria que se descarta al
// cerrar) ni la copia de Restablecer (se consume al recuperarla).
// Un borrador viejo, sin `pagos`, da `pagos: null` y no restaura nada.

const PAGOS_PESTANAS = ["resumen", "detalle", "registro", "creados"];
const PAGOS_FILTROS = ["todas", "liquidadas", "con saldo"];
const PAGOS_SESIONES_MAX_RFC = 50;
const PAGOS_SESIONES_MAX_POR_RFC = 50;
const PAGOS_CARGA_ERRORES_MAX = 200;

function enteroNoNegativo(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function pickPagosSesion(value) {
  if (!isPlainObject(value)) return null;
  // Los nombres se normalizan al crear la sesión (sin espacios de
  // más); al leer el borrador se recorta igual, por si un borrador
  // viejo trae el nombre sin normalizar.
  const id = clampText(String(value.id || "").trim(), 120);
  if (!id) return null;
  // Reparación M — El id remoto es la evidencia que la purga de L2
  // necesita: sin él, una sesión remota que vuelve del borrador
  // local se ve como local sin atestiguar y la purga la conserva.
  // Se conserva solo si es una cadena no vacía (el id remoto del
  // servidor es un UUID; un borrador viejo sin el campo queda igual).
  const remotaId = typeof value.remotaId === "string" && value.remotaId.trim()
    ? clampText(value.remotaId.trim(), 120)
    : "";
  return {
    id,
    nombre: clampText(String(value.nombre || "").trim(), 200),
    tipo: value.tipo === "clasificacion" ? "clasificacion" : "sesion",
    rfc: clampText(String(value.rfc || "").trim(), 120),
    ...(remotaId ? { remotaId } : {}),
  };
}

function pickPagosSesiones(value) {
  if (!isPlainObject(value)) return {};
  const out = {};
  for (const [rfc, lista] of Object.entries(value)) {
    if (Object.keys(out).length >= PAGOS_SESIONES_MAX_RFC) break;
    if (!Array.isArray(lista)) continue;
    const sesiones = lista.map(pickPagosSesion).filter(Boolean).slice(0, PAGOS_SESIONES_MAX_POR_RFC);
    if (sesiones.length) out[clampText(rfc, 120)] = sesiones;
  }
  return out;
}

function pickPagosValidacionesActivas(value) {
  const defaults = PAGOS_DEFAULTS.validacionesActivas;
  const source = isPlainObject(value) ? value : {};
  const out = {};
  for (const key of Object.keys(defaults)) {
    out[key] = key in source ? Boolean(source[key]) : defaults[key];
  }
  return out;
}

function pickPagosCarga(value) {
  const source = isPlainObject(value) ? value : {};
  const estadoBruto = source.estado === "lista" || source.estado === "error" ? source.estado : "vacia";
  // "procesando" nunca se persiste: una carga a medias no es un estado
  // que se pueda restaurar, y al volver la vista debe pedir el ZIP.
  const modelo = estadoBruto === "lista" && isPlainObject(source.modelo) ? source.modelo : null;
  const estado = estadoBruto === "lista" && !modelo ? "vacia" : estadoBruto;
  return {
    estado,
    procesados: enteroNoNegativo(source.procesados),
    total: enteroNoNegativo(source.total),
    modelo,
    errores: (Array.isArray(source.errores) ? source.errores : [])
      .slice(0, PAGOS_CARGA_ERRORES_MAX)
      .map((error) => (isPlainObject(error)
        ? { name: clampText(error.name || "", 120), code: clampText(error.code || "", 40), message: clampText(error.message || "", 400) }
        : null))
      .filter(Boolean),
    error: clampText(source.error || "", 400),
  };
}

export function pickPagosDraftState(pagos = {}) {
  if (!isPlainObject(pagos)) return null;
  return {
    sesion: pickPagosSesion(pagos.sesion),
    sesiones: pickPagosSesiones(pagos.sesiones),
    pestana: PAGOS_PESTANAS.includes(pagos.pestana) ? pagos.pestana : "detalle",
    filtro: PAGOS_FILTROS.includes(pagos.filtro) ? pagos.filtro : "todas",
    operacionDetalle: Number.isInteger(pagos.operacionDetalle) && pagos.operacionDetalle >= 0
      ? pagos.operacionDetalle
      : null,
    validacionesActivas: pickPagosValidacionesActivas(pagos.validacionesActivas),
    carga: pickPagosCarga(pagos.carga),
    // G1 — Ediciones de la rejilla (overlay en memoria) y modo de
    // Nora. El overlay viaja en el borrador por las rutas que ya
    // existen (local y remoto): un borrador viejo, sin el campo, da
    // el overlay vacío y el modo "hibrido". El saneado es el mismo
    // contrato que la ventana de Excel (CAMPOS_EDITABLES): solo los
    // campos editables, con tope de entradas y de longitud por valor
    // para que un borrador manipulado no infle el guardado.
    ediciones: pickPagosEdiciones(pagos.ediciones),
    modo: pagos.modo === "ia" ? "ia" : "hibrido",
    // C1 — Artefactos creados por Nora (propuestas de creación
    // aplicadas): contenido congelado al aplicar, saneado con tope
    // de filas y de artefactos; un borrador viejo, sin el campo, da
    // la lista vacía.
    artefactos: sanearArtefactosCreados(pagos.artefactos),
  };
}

// Sanea el overlay de ediciones de la rejilla: misma forma que el
// borrador de la ventana de Excel (`{ documentos: {}, operaciones: {} }`,
// valores crudos por id de documento u operación). Solo los campos
// del contrato CAMPOS_EDITABLES; un valor que no sea texto ni número
// se descarta, y un id sin campos válidos no se guarda.
// G3 — El overlay lleva además los conjuntos de Nora: los pins de
// insoluto recalculado (`insolutosRecalculados`, ids de documento) y
// las marcas de fila (`marcas: { documentos: [], operaciones: [] }`).
// Se sanean como listas de ids enteros (únicos, con tope): un
// borrador viejo, sin estos campos, da las listas vacías.
const PAGOS_EDICIONES_MAX_ENTRADAS = 1000;
const PAGOS_EDICIONES_MAX_TEXTO = 40;
const PAGOS_EDICIONES_MAX_TEXTO_LIBRE = 200;

function pickPagosIds(valor) {
  if (!Array.isArray(valor)) return [];
  const ids = [];
  for (const id of valor) {
    if (ids.length >= PAGOS_EDICIONES_MAX_ENTRADAS) break;
    const numero = typeof id === "number" ? id : (typeof id === "string" && /^\d+$/.test(id.trim()) ? Number(id.trim()) : null);
    if (numero === null || !Number.isInteger(numero) || numero < 0) continue;
    if (!ids.includes(numero)) ids.push(numero);
  }
  return ids;
}

function pickPagosEdicionesBolsa(valor, hoja) {
  if (!isPlainObject(valor)) return {};
  const campos = CAMPOS_EDITABLES[hoja] || {};
  const out = {};
  for (const [id, camposEditados] of Object.entries(valor)) {
    if (Object.keys(out).length >= PAGOS_EDICIONES_MAX_ENTRADAS) break;
    if (!isPlainObject(camposEditados)) continue;
    const claveId = clampText(String(id || "").trim(), 120);
    if (!claveId) continue;
    const guardados = {};
    for (const [campo, valorCampo] of Object.entries(camposEditados)) {
      const tipo = campos[campo];
      if (!tipo) continue;
      if (typeof valorCampo !== "string" && typeof valorCampo !== "number") continue;
      guardados[campo] = clampText(String(valorCampo), tipo === "texto" ? PAGOS_EDICIONES_MAX_TEXTO_LIBRE : PAGOS_EDICIONES_MAX_TEXTO);
    }
    if (Object.keys(guardados).length) out[claveId] = guardados;
  }
  return out;
}

function pickPagosEdiciones(value) {
  if (!isPlainObject(value)) return { documentos: {}, operaciones: {}, insolutosRecalculados: [], marcas: { documentos: [], operaciones: [] } };
  return {
    documentos: pickPagosEdicionesBolsa(value.documentos, "detalle"),
    operaciones: pickPagosEdicionesBolsa(value.operaciones, "registro"),
    insolutosRecalculados: pickPagosIds(value.insolutosRecalculados),
    marcas: {
      documentos: pickPagosIds(value.marcas?.documentos),
      operaciones: pickPagosIds(value.marcas?.operaciones),
    },
  };
}

function cargaVaciaPagos() {
  return { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" };
}

export function buildTablasHibridoSessionPayload(state = {}, savedAt = new Date().toISOString()) {
  return {
    schemaVersion: TABLAS_HIBRIDO_SCHEMA_VERSION,
    savedAt,
    state: pickTablasHibridoState(state),
  };
}

export function parseTablasHibridoSessionPayload(payload) {
  if (!isPlainObject(payload)) return null;
  if (payload.schemaVersion !== TABLAS_HIBRIDO_SCHEMA_VERSION) return null;
  if (!isPlainObject(payload.state)) return null;
  return pickTablasHibridoState(payload.state);
}

export function saveTablasHibridoSession(storage, state = {}) {
  if (!storage) return false;
  try {
    const picked = pickTablasHibridoState(state);
    let text = JSON.stringify(buildTablasHibridoSessionPayload(picked));
    if (new TextEncoder().encode(text).length > TABLAS_HIBRIDO_MAX_BYTES) {
      // El modelo cargado no cabe en el borrador: se guarda la sesión
      // sin él (la carga queda vacía y el salto, que apuntaba a sus
      // ids, también). La sesión, la vista y la configuración sí se
      // conservan: perder el modelo obliga a volver a subir el ZIP,
      // pero no a recrear la sesión. Sin este repliegue, un modelo
      // grande impediría guardar nada, como el híbrido original.
      const sinModelo = picked.pagos
        ? { ...picked, pagos: { ...picked.pagos, operacionDetalle: null, carga: cargaVaciaPagos() } }
        : picked;
      text = JSON.stringify(buildTablasHibridoSessionPayload(sinModelo));
      if (new TextEncoder().encode(text).length > TABLAS_HIBRIDO_MAX_BYTES) return false;
    }
    storage.setItem(TABLAS_HIBRIDO_SESSION_KEY, text);
    return true;
  } catch {
    return false;
  }
}

export function loadTablasHibridoSession(storage) {
  if (!storage) return null;
  try {
    const text = storage.getItem(TABLAS_HIBRIDO_SESSION_KEY);
    if (!text) return null;
    return parseTablasHibridoSessionPayload(JSON.parse(text));
  } catch {
    return null;
  }
}

export function clearTablasHibridoSession(storage) {
  if (!storage) return false;
  try {
    storage.removeItem(TABLAS_HIBRIDO_SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}

export const __test = {
  knownCols: () => Object.keys(TEMPLATES),
};
