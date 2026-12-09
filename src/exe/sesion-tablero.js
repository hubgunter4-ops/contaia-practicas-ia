// ContaIA · Sesión activa del .exe en el tablero web (Fase 3).
//
// El .exe abre la app web (dist/) solo con una sesión activa
// (Contador -> RFC -> Sesión, Fase 2). Este módulo es la costura del
// lado web: lee esa sesión del puente `window.contaiaSesion`
// (main-preload.js, solo lectura) y filtra lo que el tablero muestra,
// sin tocar los cálculos existentes.
//
// Reglas (plan Fase 3):
//   - Sin sesión activa no se devuelve ningún dato: null, ni ceros.
//   - Dos RFC / dos sesiones no cruzan datos en ninguna vista: el
//     filtro es por RFC de la sesión Y por su periodo.
//   - El cálculo no se toca: los totales y el reporte de impuestos se
//     reconstruyen con `buildCfdiAnalysis` / `buildCfdiTaxReport`, los
//     mismos constructores del análisis original.
//   - En la web no hay puente (`window.contaiaSesion` no existe) y el
//     módulo es un no-op: devuelve null / la vista sin filtrar.
//
// Desviación documentada (no un error a corregir en esta fase): el
// repo no tiene fórmulas de ISR a pagar ni de flujo del mes, y el
// IVA a cargo de las capturas (v0.0.54, otra app, solo referencia)
// no se puede reproducir desde el código. El resumen de periodo usa
// solo magnitudes que sí existen en el modelo del repo: comprobantes
// del periodo, total facturado, cobrado, pagado e IVA trasladado 16%
// (el mismo campo que ya usa el reporte de impuestos existente).

import { buildCfdiAnalysis } from "../cfdi/analysis.js";

const MESES_ES = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4,
  may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8,
  sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

const round2 = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

function numeroValido(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function quitarAcentos(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Normaliza un RFC (mayúsculas, sin espacios) o "" si no es texto. */
export function normalizarRfc(rfc) {
  return typeof rfc === "string" ? rfc.trim().toUpperCase() : "";
}

/**
 * Parsea el periodo de una sesión ("Jul 2026", "Julio 2026",
 * "2026-07", "07/2026") a { anio, mes }. null si no se entiende:
 * en ese caso el filtro solo usa el RFC, nunca inventa un periodo.
 */
export function parsePeriodo(periodo) {
  if (typeof periodo !== "string") return null;
  const texto = periodo.trim();
  const iso = /^(\d{4})-(\d{1,2})$/.exec(texto);
  if (iso) {
    const mes = Number(iso[2]);
    if (mes >= 1 && mes <= 12) return { anio: Number(iso[1]), mes };
    return null;
  }
  const barra = /^(\d{1,2})\/(\d{4})$/.exec(texto);
  if (barra) {
    const mes = Number(barra[1]);
    if (mes >= 1 && mes <= 12) return { anio: Number(barra[2]), mes };
    return null;
  }
  const mesNombre = /^([A-Za-záéíóúñ]+)\s+(\d{4})$/.exec(quitarAcentos(texto).toLowerCase());
  if (mesNombre) {
    const mes = MESES_ES[mesNombre[1]];
    if (mes) return { anio: Number(mesNombre[2]), mes };
  }
  return null;
}

/** ¿La fecha (ISO o Date) cae dentro del periodo { anio, mes }? */
export function fechaEnPeriodo(fecha, periodo) {
  if (!periodo) return false;
  const date = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === periodo.anio && date.getMonth() + 1 === periodo.mes;
}

/**
 * Normaliza la sesión cruda del proceso principal a la forma plana
 * que usa el tablero. null si no trae RFC o sesión (puerta: sin
 * sesión activa no hay datos).
 */
export function normalizarSesionExe(sesion) {
  if (!sesion || typeof sesion !== "object") return null;
  const rfc = normalizarRfc(sesion.rfc);
  const sesionId = typeof sesion.sesionId === "string" && sesion.sesionId ? sesion.sesionId : null;
  if (!rfc || !sesionId) return null;
  const detalle = sesion.sesion && typeof sesion.sesion === "object" ? sesion.sesion : {};
  return {
    contadorId: typeof sesion.contadorId === "string" ? sesion.contadorId : null,
    contadorNombre: typeof sesion.contadorNombre === "string" && sesion.contadorNombre ? sesion.contadorNombre : null,
    rfc,
    sesionId,
    nombre: typeof detalle.nombre === "string" ? detalle.nombre : (typeof sesion.nombre === "string" ? sesion.nombre : ""),
    periodo: typeof detalle.periodo === "string" ? detalle.periodo : (typeof sesion.periodo === "string" ? sesion.periodo : ""),
  };
}

/** ¿Corre dentro del .exe (hay puente de sesión)? En la web, false. */
export function esEntornoExe() {
  try {
    return Boolean(globalThis.window?.contaiaSesion?.getActiva);
  } catch {
    return false;
  }
}

/**
 * Lee la sesión activa del .exe. null en la web y si el puente
 * falla: el tablero se comporta como antes (sin filtro).
 */
export async function obtenerSesionExe() {
  try {
    const puente = globalThis.window?.contaiaSesion;
    if (typeof puente?.getActiva !== "function") return null;
    return normalizarSesionExe(await puente.getActiva());
  } catch {
    return null;
  }
}

/**
 * Cambia de sesión con autoguardado (paso 3.5): primero guarda el
 * estado de la vista de la sesión actual y luego pide al proceso
 * principal que reabra la pantalla de inicio. false fuera del .exe
 * o si el puente falla (la ventana no se cierra a medias).
 */
export async function cambiarSesionExe(vista) {
  try {
    const puente = globalThis.window?.contaiaSesion;
    if (typeof puente?.cambiarSesion !== "function") return false;
    if (typeof puente.saveViewState === "function") await puente.saveViewState(vista ?? {});
    await puente.cambiarSesion(vista ?? {});
    return true;
  } catch {
    return false;
  }
}

/**
 * Breadcrumb de la sesión activa para Inicio, Tablero y General
 * (paso 3.1): "Contador > RFC > Sesión". null sin sesión.
 */
export function breadcrumbSesion(sesion) {
  const normalizada = normalizarSesionExe(sesion);
  if (!normalizada) return null;
  const contador = normalizada.contadorNombre || normalizada.contadorId || "Contador";
  const sesionTexto = normalizada.nombre && normalizada.periodo && normalizada.nombre !== normalizada.periodo
    ? `${normalizada.nombre} (${normalizada.periodo})`
    : (normalizada.nombre || normalizada.periodo);
  return {
    contador,
    rfc: normalizada.rfc,
    sesion: sesionTexto,
    periodo: normalizada.periodo,
    texto: `${contador} > ${normalizada.rfc} > ${sesionTexto}`,
  };
}

/**
 * Comprobantes de la sesión activa (pasos 3.2 y 3.3): solo los que
 * tienen al RFC como emisor o receptor Y caen en el periodo de la
 * sesión. Sin sesión, null (puerta: no se devuelve ningún dato).
 * Si el periodo no se entiende, se filtra solo por RFC.
 */
export function filtrarComprobantesPorSesion(facturas, sesion) {
  const normalizada = normalizarSesionExe(sesion);
  if (!normalizada) return null;
  const periodo = parsePeriodo(normalizada.periodo);
  const lista = Array.isArray(facturas) ? facturas : [];
  return lista.filter((factura) => {
    if (!factura || typeof factura !== "object") return false;
    const emisor = normalizarRfc(factura.rfcEmisor) === normalizada.rfc;
    const receptor = normalizarRfc(factura.rfcReceptor) === normalizada.rfc;
    if (!emisor && !receptor) return false;
    return !periodo || fechaEnPeriodo(factura.fecha, periodo);
  });
}

/**
 * Pagos de la sesión: solo los vinculados (docRelacionado) a un
 * comprobante filtrado. Un pago sin comprobante relacionado no se
 * puede atribuir a la sesión y queda fuera.
 */
export function filtrarPagosPorSesion(pagos, facturasFiltradas) {
  if (!Array.isArray(facturasFiltradas)) return [];
  const uuids = new Set(
    facturasFiltradas
      .map((factura) => String(factura?.uuid || "").trim().toLowerCase())
      .filter(Boolean)
  );
  return (Array.isArray(pagos) ? pagos : []).filter((pago) => {
    if (!pago || typeof pago !== "object") return false;
    const referencia = String(pago.docRelacionado || "").trim().toLowerCase();
    return Boolean(referencia) && uuids.has(referencia);
  });
}

/**
 * Conceptos de la sesión: solo los que llevan el serie-folio de un
 * comprobante filtrado. Un concepto sin serie-folio no se puede
 * atribuir a la sesión y queda fuera (regla conservadora de la
 * puerta: ante la duda, no se muestra).
 */
export function filtrarConceptosPorSesion(conceptos, facturasFiltradas) {
  if (!Array.isArray(facturasFiltradas)) return [];
  const folios = new Set(
    facturasFiltradas
      .map((factura) => String(factura?.serieFolio || "").trim())
      .filter(Boolean)
  );
  return (Array.isArray(conceptos) ? conceptos : []).filter((concepto) => {
    if (!concepto || typeof concepto !== "object") return false;
    const folio = String(concepto.serieFolio || "").trim();
    return Boolean(folio) && folios.has(folio);
  });
}

/**
 * Análisis completo filtrado por la sesión activa. Reutiliza
 * `buildCfdiAnalysis`, el mismo constructor del análisis original,
 * así que totales, alertas y relaciones se recalculan con la lógica
 * existente, solo sobre los comprobantes de la sesión. Sin sesión
 * o sin análisis, null.
 */
export function filtrarAnalysisPorSesion(analysis, sesion) {
  if (!analysis || typeof analysis !== "object") return null;
  const facturas = filtrarComprobantesPorSesion(analysis.facturas, sesion);
  if (facturas === null) return null;
  const pagos = filtrarPagosPorSesion(analysis.pagos, facturas);
  const conceptos = filtrarConceptosPorSesion(analysis.conceptos, facturas);
  const reconstruido = buildCfdiAnalysis({ facturas, pagos, conceptos });
  if (analysis.zipSummary) reconstruido.zipSummary = analysis.zipSummary;
  return reconstruido;
}

/**
 * Resumen General por sesión (paso 3.2): emitidas = el RFC es emisor,
 * recibidas = el RFC es receptor. La tabla de General lista las
 * emitidas (112 registros en la referencia), así que subtotal y total
 * se suman sobre las emitidas; las recibidas solo se cuentan. No se
 * toca el cálculo en sí: suma los mismos campos (total, subtotal)
 * del análisis original.
 */
export function resumenGeneral(facturas, rfc) {
  const normalizado = normalizarRfc(rfc);
  const lista = Array.isArray(facturas) ? facturas : [];
  let emitidas = 0;
  let recibidas = 0;
  let subtotal = 0;
  let subtotalConocido = false;
  let total = 0;
  for (const factura of lista) {
    if (!factura || typeof factura !== "object") continue;
    const esEmisor = normalizarRfc(factura.rfcEmisor) === normalizado;
    const esReceptor = normalizarRfc(factura.rfcReceptor) === normalizado;
    if (esEmisor) emitidas += 1;
    else if (esReceptor) recibidas += 1;
    else continue;
    if (!esEmisor) continue;
    const sub = numeroValido(factura.subtotal);
    if (sub !== null) { subtotal += sub; subtotalConocido = true; }
    const tot = numeroValido(factura.total);
    if (tot !== null) total += tot;
  }
  return {
    emitidas,
    recibidas,
    subtotal: subtotalConocido ? round2(subtotal) : null,
    total: round2(total),
  };
}

/**
 * Resumen de Periodo por sesión (paso 3.3), solo con magnitudes del
 * modelo del repo: comprobantes del periodo, total facturado, cobrado
 * (pagos de facturas que el RFC emitió) y pagado (pagos de facturas
 * que el RFC recibió), e IVA trasladado 16% (el mismo campo del
 * reporte de impuestos existente). ISR a pagar y flujo del mes no
 * tienen fórmula en el repo y no se inventan aquí.
 */
export function resumenPeriodo(facturas, pagos, sesion) {
  const normalizada = normalizarSesionExe(sesion);
  if (!normalizada) return null;
  const listaFacturas = filtrarComprobantesPorSesion(facturas, normalizada) ?? [];
  const porUuid = new Map(
    listaFacturas.map((factura) => [String(factura?.uuid || "").trim().toLowerCase(), factura])
  );
  const listaPagos = filtrarPagosPorSesion(pagos, listaFacturas);
  let facturado = 0;
  let ivaTrasladado16 = 0;
  for (const factura of listaFacturas) {
    const tot = numeroValido(factura.total);
    if (tot !== null) facturado += tot;
    const iva = numeroValido(factura.iva16);
    if (iva !== null) ivaTrasladado16 += iva;
  }
  let cobrado = 0;
  let pagado = 0;
  for (const pago of listaPagos) {
    const importe = numeroValido(pago.impPagado);
    if (importe === null) continue;
    const factura = porUuid.get(String(pago.docRelacionado || "").trim().toLowerCase());
    if (!factura) continue;
    if (normalizarRfc(factura.rfcEmisor) === normalizada.rfc) cobrado += importe;
    else if (normalizarRfc(factura.rfcReceptor) === normalizada.rfc) pagado += importe;
  }
  return {
    comprobantes: listaFacturas.length,
    pagos: listaPagos.length,
    facturado: round2(facturado),
    cobrado: round2(cobrado),
    pagado: round2(pagado),
    ivaTrasladado16: round2(ivaTrasladado16),
  };
}
