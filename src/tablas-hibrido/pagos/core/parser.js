// Fase 1, Paso 4 — Parsear el complemento y el timbre.
// Fase 1, Paso 5 — Extraer cada subnodo Pago.
// Fase 1, Paso 6 — Extraer cada DoctoRelacionado de cada pago.
//
// Crea core/parser.js: parsea un texto XML y extrae solo el nivel
// complemento: UUID del timbre, fecha, RFC emisor, RFC receptor y
// total (MontoTotalPagos). Si el XML no es un CFDI 4.0 o no trae
// complemento de Pagos 2.0, devuelve un resultado "no aplica"
// distinguible de un error: en un ZIP mixto, un CFDI sin complemento
// no es un fallo.
//
// El Paso 5 añade a ese resultado la lista `pagos`: un objeto por
// cada subnodo pago20:Pago, con FechaPago, FormaDePagoP, MonedaP,
// Monto, NumOperacion y los datos bancarios (RfcEmisorCtaOrd,
// NomBancoOrdExt, CtaOrdenante, RfcEmisorCtaBen, CtaBeneficiario).
// Todo dato bancario es opcional: su ausencia deja el campo en null,
// nunca un error — que falte el banco en un pago en efectivo no
// pierde el pago entero: es el caso más común, no el borde.
//
// Resolución por namespace URI, nunca por prefijo (spec §7 paso 4):
// el prefijo varía por PAC (cfdi:, cfd:, c: ...), así que cada
// elemento se busca por su nombre local y por el URI declarado en el
// raíz (xmlns:cfdi, xmlns:pago20, xmlns:tfd o el xmlns por defecto).
// Un Comprobante con otro URI (p. ej. CFDI 3.3) no es un CFDI 4.0 y
// da "no aplica".
//
// Campos faltantes quedan en null (spec §7 paso 5): nunca se inventa
// un valor. El total es MontoTotalPagos del nodo Pagos/Totales cuando
// existe; si falta o no es un número, es null. Lo mismo para el
// Monto de cada Pago. Desde la Sección 0, Función 4, Paso 5, los
// importes y las fechas pasan por core/normalize.js, el único sitio
// donde se decide cómo se redondea un importe (a dos decimales,
// mitad hacia afuera de cero) o cómo se interpreta una fecha (a
// ISO): un importe con separador de miles ("1,234.56") ya no se
// lee como 1 por parseFloat, y una fecha con hora en otra escritura
// ("2026-01-15 10:30:00") queda en ISO. Las claves de catálogo
// (formaPago, moneda, monedaDR) van sin espacios.
//
// El Paso 6 añade a cada pago su lista `documentos`: un objeto por
// cada subnodo pago20:DoctoRelacionado, con IdDocumento, Serie,
// Folio, MonedaDR, NumParcialidad, ImpSaldoAnt, ImpPagado e
// ImpSaldoInsoluto tal como vienen en el XML, sin recalcular nada:
// si el XML trae un insoluto mal, hay que verlo y marcarlo en la
// Fase 2 (validación V1), no esconderlo en el parser.
//
// El Paso 7 añade parsePagosLote: envuelve el parseo de cada XML de
// un lote, así que un XML mal formado o truncado produce un error
// con su nombre de archivo y su motivo, y el resto de la lista
// continúa. El resultado del lote es siempre aciertos más errores,
// nunca una excepción del lote. "No aplica" sigue sin ser un error:
// un CFDI sin complemento va a resultados, no a errores.
//
// NO SE TOCA en este paso: no se calcula ni se corrige ningún saldo
// en el parser, no se valida ningún importe (Fase 2) y no se toca el
// ZIP (eso es zip.js, CERRADO en el Paso 3). El XML mal formado
// lanza en parseComplementoPago (parseXmlDocument); parsePagosLote
// (Paso 7) lo envuelve por archivo: un XML malo da un error con su
// nombre de archivo y su motivo sin tumbar el lote.
//
// Reutiliza parseXmlDocument de src/cfdi/xml-dom.js (dependencia ya
// declarada del repo, fast-xml-parser ^5.12.0): en el navegador usa
// DOMParser real y en Node un shim DOM equivalente, así los tests
// corren en Node sin navegador.

import { parseXmlDocument } from "../../../cfdi/xml-dom.js";
import {
  normalizarClave,
  normalizarFecha,
  normalizarImporte,
} from "./normalize.js";

// URIs de los namespaces SAT que resuelve este parser.
export const CFDI_NAMESPACE = "http://www.sat.gob.mx/cfd/4";
export const PAGOS_NAMESPACE = "http://www.sat.gob.mx/Pagos20";
export const TIMBRE_NAMESPACE = "http://www.sat.gob.mx/TimbreFiscalDigital";

/**
 * Parsea un texto XML y extrae el nivel complemento y sus pagos.
 *
 * @param {string} xmlText el texto del XML (ya extraído del ZIP por
 *   extractXmlEntries).
 * @returns {{ aplica: true, uuid: string | null, fecha: string | null,
 *   rfcEmisor: string | null, rfcReceptor: string | null,
 *   total: number | null, pagos: Array<{ fechaPago: string | null,
 *   formaPago: string | null, moneda: string | null,
 *   monto: number | null, numOperacion: string | null,
 *   rfcEmisorCtaOrd: string | null, nomBancoOrdExt: string | null,
 *   ctaOrdenante: string | null, rfcEmisorCtaBen: string | null,
 *   ctaBeneficiario: string | null, documentos: Array<{
 *   idDocumento: string | null, serie: string | null,
 *   folio: string | null, monedaDR: string | null,
 *   numParcialidad: number | null, impSaldoAnt: number | null,
 *   impPagado: number | null, impSaldoInsoluto: number | null }> }
 *   | { aplica: false,
 *   motivo: "no-cfdi" | "sin-complemento" }} Si el XML trae
 *   complemento de Pagos 2.0, `aplica` es true con sus cinco campos
 *   del complemento (uuid del timbre, fecha del comprobante, RFC
 *   emisor, RFC receptor y total MontoTotalPagos; el que falte queda
 *   en null) y `pagos`, un objeto por cada subnodo Pago en el orden
 *   del XML (los datos bancarios que falten quedan en null; el
 *   Monto que falte o no sea número queda en null), cada uno con su
 *   lista `documentos`, un objeto por cada DoctoRelacionado en el
 *   orden del XML, con sus ocho campos tal como vienen en el XML
 *   (el ImpSaldoInsoluto NO se recalcula: la comprobación es la
 *   validación V1 de la Fase 2). Si no es un
 *   CFDI 4.0, `motivo` es "no-cfdi"; si es un CFDI 4.0 sin Pagos 2.0
 *   (ingreso, o con Pagos 1.0), `motivo` es "sin-complemento".
 *   Ninguno de los dos casos lanza: "no aplica" no es un error.
 * @throws {Error} si el XML está vacío o mal formado (parseXmlDocument).
 *   parsePagosLote (Paso 7) lo envuelve por archivo: ahí un XML malo
 *   es un error con nombre y motivo, no una excepción del lote.
 * @throws {TypeError} si la entrada no es un string.
 */
export function parseComplementoPago(xmlText) {
  if (typeof xmlText !== "string") {
    throw new TypeError("parseComplementoPago espera el texto XML como string.");
  }
  const doc = parseXmlDocument(xmlText);
  const root = doc.documentElement;
  if (!root || localNameOf(root) !== "Comprobante") {
    return { aplica: false, motivo: "no-cfdi" };
  }
  // Los namespaces se leen de las declaraciones del raíz, donde el SAT
  // los emite (xmlns:cfdi, xmlns:pago20, xmlns:tfd o el xmlns por
  // defecto). Sin la declaración del URI de CFDI 4.0 no es un CFDI 4.0.
  const xmlns = xmlnsMap(root);
  if (namespaceUriOf(root, xmlns) !== CFDI_NAMESPACE) {
    return { aplica: false, motivo: "no-cfdi" };
  }
  const complemento = findChild(root, "Complemento", CFDI_NAMESPACE, xmlns);
  const pagos = complemento
    ? findChild(complemento, "Pagos", PAGOS_NAMESPACE, xmlns)
    : null;
  if (!pagos) {
    return { aplica: false, motivo: "sin-complemento" };
  }
  const timbre = findChild(complemento, "TimbreFiscalDigital", TIMBRE_NAMESPACE, xmlns);
  const emisor = findChild(root, "Emisor", CFDI_NAMESPACE, xmlns);
  const receptor = findChild(root, "Receptor", CFDI_NAMESPACE, xmlns);
  const totales = findChild(pagos, "Totales", PAGOS_NAMESPACE, xmlns);
  const totalRaw = attributeValue(totales, "MontoTotalPagos");
  const total = normalizarImporte(totalRaw);
  return {
    aplica: true,
    uuid: attributeValue(timbre, "UUID"),
    fecha: normalizarFecha(attributeValue(root, "Fecha")),
    rfcEmisor: attributeValue(emisor, "Rfc"),
    rfcReceptor: attributeValue(receptor, "Rfc"),
    total,
    pagos: findChildren(pagos, "Pago", PAGOS_NAMESPACE, xmlns).map((pago) =>
      parsePagoNode(pago, xmlns),
    ),
  };
}

/**
 * Parsea un lote de XML ya extraídos y devuelve siempre aciertos más
 * errores, nunca una excepción del lote (plan Paso 7; spec principio 5:
 * "Error por archivo, nunca total").
 *
 * @param {Array<{ name: string, text: string }>} files la lista de
 *   XML ya leídos (nombre + texto), tal como la devuelve
 *   extractXmlEntries de zip.js.
 * @returns {{ resultados: Array<{ name: string } & ReturnType<typeof
 *   parseComplementoPago>>, errores: Array<{ name: string,
 *   code: "XML_MAL_FORMADO" | "ENTRADA_INVALIDA", message: string }> }}
 *   `resultados` trae un objeto por cada archivo que se pudo parsear,
 *   en el orden de entrada, con su `name` y el resultado de
 *   parseComplementoPago (incluido `{ aplica: false, motivo }`: "no
 *   aplica" es un parseo correcto, no un error, así que va a
 *   resultados, no a errores). `errores` trae un objeto por cada
 *   archivo cuyo parseo lanzó, en el orden de entrada, con su `name`,
 *   su código y su `message` (el motivo del fallo): `XML_MAL_FORMADO`
 *   cuando el XML está vacío o mal formado, `ENTRADA_INVALIDA`
 *   cuando el texto no es un string. Un archivo sin `name` se
 *   reporta con `name: ""`: nunca se inventa un nombre.
 * @throws {TypeError} si `files` no es una lista: eso es un error
 *   de uso del llamador, no un error por archivo.
 */
export function parsePagosLote(files) {
  if (!Array.isArray(files)) {
    throw new TypeError("parsePagosLote espera una lista de archivos { name, text }.");
  }
  const resultados = [];
  const errores = [];
  for (const file of files) {
    const name = file && typeof file.name === "string" ? file.name : "";
    try {
      resultados.push({ name, ...parseComplementoPago(file?.text) });
    } catch (error) {
      errores.push({
        name,
        code: error instanceof TypeError ? "ENTRADA_INVALIDA" : "XML_MAL_FORMADO",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { resultados, errores };
}

// Un subnodo pago20:Pago como objeto plano (spec §6, Entidad B).
// Los datos bancarios son opcionales: su ausencia deja el campo en
// null, nunca un error. El Monto que falte o no sea número es null,
// igual que el total del complemento. Los importes y la fecha pasan
// por normalize.js (Sección 0, Función 4, Paso 5): el Monto se
// redondea a dos decimales y la FechaPago queda en ISO. Cada pago
// trae su lista `documentos` (Paso 6): un objeto por cada
// DoctoRelacionado, en el orden del XML; un pago sin documentos trae
// `documentos: []`. Los importes del documento se extraen tal como
// vienen en el XML, sin recalcular el insoluto (Fase 2, V1). No se
// valida ningún importe (Fase 2).
function parsePagoNode(pago, xmlns) {
  const montoRaw = attributeValue(pago, "Monto");
  return {
    fechaPago: normalizarFecha(attributeValue(pago, "FechaPago")),
    formaPago: normalizarClave(attributeValue(pago, "FormaDePagoP")),
    moneda: normalizarClave(attributeValue(pago, "MonedaP")),
    monto: normalizarImporte(montoRaw),
    numOperacion: attributeValue(pago, "NumOperacion"),
    rfcEmisorCtaOrd: attributeValue(pago, "RfcEmisorCtaOrd"),
    nomBancoOrdExt: attributeValue(pago, "NomBancoOrdExt"),
    ctaOrdenante: attributeValue(pago, "CtaOrdenante"),
    rfcEmisorCtaBen: attributeValue(pago, "RfcEmisorCtaBen"),
    ctaBeneficiario: attributeValue(pago, "CtaBeneficiario"),
    documentos: findChildren(pago, "DoctoRelacionado", PAGOS_NAMESPACE, xmlns).map(
      (docto) => parseDoctoRelacionadoNode(docto),
    ),
  };
}

// Un subnodo pago20:DoctoRelacionado como objeto plano (spec §6,
// Entidad C; plan Paso 6: los ocho campos tal como vienen en el
// XML). Serie y Folio son opcionales. Los tres importes pasan por
// normalize.js (Sección 0, Función 4, Paso 5): a dos decimales, con
// separador de miles admitido; el que falte o no sea número queda en
// null. El ImpSaldoInsoluto se extrae tal como viene: NO se
// recalcula como ImpSaldoAnt - ImpPagado — si el XML trae un
// insoluto mal, la evidencia debe verse y marcarse en la Fase 2
// (V1), no esconderse en el parser. NumParcialidad es un entero
// secuencial (1, 2, 3...); si falta o no es número, queda en null.
function parseDoctoRelacionadoNode(docto) {
  return {
    idDocumento: attributeValue(docto, "IdDocumento"),
    serie: attributeValue(docto, "Serie"),
    folio: attributeValue(docto, "Folio"),
    monedaDR: normalizarClave(attributeValue(docto, "MonedaDR")),
    numParcialidad: numberAttribute(docto, "NumParcialidad"),
    impSaldoAnt: normalizarImporte(attributeValue(docto, "ImpSaldoAnt")),
    impPagado: normalizarImporte(attributeValue(docto, "ImpPagado")),
    impSaldoInsoluto: normalizarImporte(attributeValue(docto, "ImpSaldoInsoluto")),
  };
}

// Nombre local del elemento (sin prefijo): "cfdi:Comprobante" -> "Comprobante".
function localNameOf(element) {
  if (!element) return "";
  if (typeof element.localName === "string" && element.localName) return element.localName;
  return String(element.nodeName || "").split(":").pop();
}

// Prefijo del elemento ("cfdi:Comprobante" -> "cfdi"; sin prefijo -> "").
function prefixOf(element) {
  const name = String(element.nodeName || "");
  const index = name.indexOf(":");
  return index === -1 ? "" : name.slice(0, index);
}

// Mapa prefijo -> URI con las declaraciones xmlns del elemento raíz.
function xmlnsMap(root) {
  const map = {};
  for (const [name, value] of readAttributes(root)) {
    if (name === "xmlns") map[""] = String(value);
    else if (name.startsWith("xmlns:")) map[name.slice("xmlns:".length)] = String(value);
  }
  return map;
}

// URI del namespace de un elemento según su prefijo y el mapa del raíz.
function namespaceUriOf(element, xmlns) {
  return xmlns[prefixOf(element)] ?? null;
}

// Hijos elemento (nodeType 1) de un elemento, igual en DOM real y en el
// shim de xml-dom.js (que expone .children como array).
function elementChildren(element) {
  if (!element) return [];
  const children = element.children ?? element.childNodes ?? [];
  return Array.from(children).filter((node) => node && node.nodeType === 1);
}

// Primer hijo con ese nombre local y ese namespace URI (undefined =
// cualquier namespace; aquí siempre se pasa el URI esperado).
function findChild(parent, localName, namespaceUri, xmlns) {
  return elementChildren(parent).find(
    (child) =>
      localNameOf(child) === localName && namespaceUriOf(child, xmlns) === namespaceUri,
  );
}

// Todos los hijos con ese nombre local y ese namespace URI, en el
// orden del XML (para los subnodos Pago, que son varios por
// complemento).
function findChildren(parent, localName, namespaceUri, xmlns) {
  return elementChildren(parent).filter(
    (child) =>
      localNameOf(child) === localName && namespaceUriOf(child, xmlns) === namespaceUri,
  );
}

// Valor numérico de un atributo o null si el elemento o el
// atributo no existen, o si el valor no es un número (nunca se
// inventa un valor).
function numberAttribute(element, name) {
  const raw = attributeValue(element, name);
  if (raw === null) return null;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

// Valor de un atributo o null si el elemento o el atributo no existen
// (en el shim, getAttribute devuelve "" cuando falta; en DOM real,
// null: ambos se normalizan a null, nunca se inventa un valor).
function attributeValue(element, name) {
  if (!element || typeof element.getAttribute !== "function") return null;
  const value = element.getAttribute(name);
  return value === null || value === undefined || value === "" ? null : String(value);
}

// Pares [nombre, valor] de los atributos de un elemento: en el shim de
// xml-dom.js, .attributes es un objeto plano; en DOM real es un
// NamedNodeMap con .length.
function readAttributes(element) {
  const attributes = element ? element.attributes : null;
  if (!attributes) return [];
  if (typeof attributes === "object" && !("length" in attributes)) {
    return Object.entries(attributes);
  }
  return Array.from(attributes, (attribute) => [attribute.name, attribute.value]);
}
