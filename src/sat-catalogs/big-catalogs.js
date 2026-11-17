// ContaIA · Bloque 60: catálogos enormes del SAT, bajo demanda.
// c_ClaveProdServ (52.513 entradas, 2,3 MB) y c_ClaveUnidad (2.418
// entradas, 71 KB) viven en módulos propios que solo se importan cuando
// el analizador muestra conceptos. Así el paquete inicial no crece:
// el módulo de productos pesa 533 KB comprimido y se descarga una sola
// vez, solo si hay conceptos que describir.
let prodServMap = null;
let prodServPromise = null;
let unidadMap = null;
let unidadPromise = null;

function mapFromData(data) {
  const map = new Map();
  for (const line of String(data).split("\n")) {
    const sep = line.indexOf("|");
    if (sep > 0) map.set(line.slice(0, sep), line.slice(sep + 1));
  }
  return map;
}

export function loadClaveProdServ() {
  if (prodServMap) return Promise.resolve(prodServMap);
  if (!prodServPromise) {
    prodServPromise = import("./clave-prod-serv.js").then(({ CLAVE_PROD_SERV_DATA }) => {
      prodServMap = mapFromData(CLAVE_PROD_SERV_DATA);
      return prodServMap;
    }).catch((error) => { prodServPromise = null; throw error; });
  }
  return prodServPromise;
}

export function loadClaveUnidad() {
  if (unidadMap) return Promise.resolve(unidadMap);
  if (!unidadPromise) {
    unidadPromise = import("./clave-unidad.js").then(({ CLAVE_UNIDAD_DATA }) => {
      unidadMap = mapFromData(CLAVE_UNIDAD_DATA);
      return unidadMap;
    }).catch((error) => { unidadPromise = null; throw error; });
  }
  return unidadPromise;
}

/** Carga ambos catálogos enormes en paralelo. Resuelve { prodServ, unidad }. */
export async function loadBigCatalogs() {
  const [prodServ, unidad] = await Promise.all([loadClaveProdServ(), loadClaveUnidad()]);
  return { prodServ, unidad };
}

const normalize = (text) => String(text ?? "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Descripción de una clave de producto/servicio, o null si no existe. */
export function describeClaveProdServ(map, code) {
  if (!map) return null;
  return map.get(String(code ?? "").trim().padStart(8, "0")) ?? null;
}

/** Nombre de una clave de unidad, o null si no existe. */
export function describeClaveUnidad(map, code) {
  if (!map) return null;
  return map.get(String(code ?? "").trim()) ?? null;
}

/**
 * Busca en c_ClaveProdServ por código (prefijo) o por palabras de la
 * descripción. Devuelve hasta `limit` resultados { code, description }.
 * El catálogo debe estar cargado (ver loadClaveProdServ).
 */
export function searchClaveProdServ(map, query, limit = 10) {
  if (!map) return [];
  const needle = normalize(query).trim();
  if (!needle) return [];
  const results = [];
  const digits = needle.replace(/\D/g, "");
  for (const [code, description] of map) {
    if (digits && code.startsWith(digits)) results.push({ code, description });
    else if (normalize(description).includes(needle)) results.push({ code, description });
    if (results.length >= limit) break;
  }
  return results;
}
