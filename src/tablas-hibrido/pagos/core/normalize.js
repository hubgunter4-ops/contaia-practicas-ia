// Sección 0, Función 4, Paso 5 — Normalizador común de entrada.
//
// Convierte cualquier entrada ya parseada (hoy XML; mañana filas de
// CSV o .xlsx) al mismo modelo de datos del Paso 2 de esta sección
// (complementos, operaciones, documentos, más el reporte de errores
// por archivo), aplicando las mismas normalizaciones de importes y
// fechas. Es el ÚNICO sitio donde se decide cómo se redondea un
// importe o cómo se interpreta una fecha (spec §7 paso 5:
// "Importes a centavos, fechas a ISO, claves de catálogo sin
// espacios. Campos faltantes quedan en null y alimentan
// validaciones; nunca se inventa un valor").
//
// Regla de redondeo (decidida aquí, para todo el motor): todo
// importe queda a dos decimales, mitad hacia afuera de cero
// (2.675 -> 2.68; -1.005 -> -1.01). El redondeo se hace con
// aritmética exacta sobre el texto decimal, nunca con el flotante:
// Math.round(x * 100) / 100 redondea mal 1.005 (da 1.00) porque el
// flotante que guarda 1.005 es en realidad 1.004999... La Fase 4
// (aggregate.js) usa esta misma regla para los porcentajes.
//
// Regla de fechas (decidida aquí): toda fecha queda en ISO 8601
// con "T" ("2026-01-15T10:30:00"). Se aceptan la fecha sola
// ("2026-01-15"), la fecha con hora separada por espacio
// ("2026-01-15 10:30:00", forma habitual de una fila de CSV), la
// forma con barras día/mes/año ("15/01/2026", convención mexicana,
// con hora opcional) y año/mes/día con barras ("2026/01/15").
// Una fecha que no se puede leer es null (sin dato, nunca se
// inventa), igual que un campo ausente: la V6 la cuenta como no
// verificable, no como error.
//
// Regla de claves de catálogo (spec §7 paso 5): formaPago, moneda
// y monedaDR van sin espacios alrededor (" 03 " es la clave "03").
// La caja no se toca: la V8 ya compara monedas sin distinguir
// mayúsculas y la vista muestra la moneda original.
//
// Lo que este archivo NO hace:
// - No lee XML, CSV ni .xlsx: recibe entradas YA parseadas con la
//   forma del parser (la de parseComplementoPago / parsePagosLote).
//   Los lectores de CSV y .xlsx son de pasos posteriores y deben
//   entregar esa misma forma.
// - No valida importes ni saldos (eso son las validaciones V1–V8,
//   Fase 2) ni recalcula ningún insoluto: el insoluto que trae la
//   entrada se normaliza como importe y se deja tal cual.
// - No muta la entrada: normalizarEntrada y normalizarLote
//   devuelven copias nuevas.
// - No toca el navegador, la red, el almacenamiento de sesión ni Supabase.

/**
 * Redondea un número finito a dos decimales, mitad hacia afuera de
 * cero, con aritmética exacta sobre su texto decimal (sin pasar por
 * el flotante). Es la regla de redondeo del motor: la Fase 4 la usa
 * también para los porcentajes.
 *
 * @param {number} numero el número a redondear.
 * @returns {number} el número a dos decimales (1.005 -> 1.01;
 *   2.675 -> 2.68; 0.125 -> 0.13; -0.125 -> -0.13; 100.004 -> 100).
 * @throws {TypeError} si no es un número finito: eso es un error de
 *   uso del llamador, no un dato.
 */
export function redondearADosDecimales(numero) {
  if (typeof numero !== "number" || !Number.isFinite(numero)) {
    throw new TypeError("redondearADosDecimales espera un número finito.");
  }
  // toFixed(10) recupera el decimal que el usuario escribió: el
  // flotante de 1.005 es 1.004999..., y a diez decimales vuelve a
  // ser "1.0050000000", así que el redondeo cae donde debe.
  return redondearTextoADosDecimales(numero.toFixed(10));
}

/**
 * Normaliza un importe a número con dos decimales, o null si no hay
 * importe que normalizar.
 *
 * @param {string | number | null | undefined} valor el importe
 *   como viene de la entrada ya parseada: texto ("1,234.56",
 *   "1234.56", "100.005") o número (1500.5). Las comas son
 *   separadores de miles y solo valen en grupos de tres
 *   ("1,234,567.89"); una coma fuera de su sitio ("12,34") no es
 *   un importe válido. Los espacios alrededor se ignoran; un
 *   espacio dentro ("1 234.56") tampoco es un importe válido.
 * @returns {number | null} el importe a dos decimales, mitad hacia
 *   afuera de cero ("1,234.56" -> 1234.56; "2.675" -> 2.68;
 *   "0" -> 0; "-0.00" -> 0, nunca -0). null cuando el valor es
 *   null, undefined, texto vacío o no numérico: sin dato, nunca se
 *   inventa un valor (igual que el parser: el que falte o no sea
 *   número queda en null).
 */
export function normalizarImporte(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return null;
    return redondearTextoADosDecimales(valor.toFixed(10));
  }
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (texto === "") return null;
  if (!esTextoImporteValido(texto)) return null;
  return redondearTextoADosDecimales(texto.replaceAll(",", ""));
}

/**
 * Normaliza una fecha a ISO 8601 con "T", o null si no hay fecha
 * que normalizar.
 *
 * @param {string | null | undefined} valor la fecha como viene de
 *   la entrada ya parseada: "2026-01-15T10:30:00",
 *   "2026-01-15 10:30:00", "2026-01-15", "15/01/2026" (con hora
 *   opcional) o "2026/01/15". La hora se conserva: una fecha con
 *   hora no se recorta a solo fecha.
 * @returns {string | null} la fecha en ISO ("2026-01-15 10:30:00"
 *   -> "2026-01-15T10:30:00"; "15/01/2026" -> "2026-01-15").
 *   null cuando el valor es null, undefined, texto vacío o una
 *   fecha que no se puede leer ("no-fecha", "2026-02-30"): sin
 *   dato, nunca se inventa.
 */
export function normalizarFecha(valor) {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (texto === "") return null;
  const iso = texto.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?([Zz]|[+-]\d{2}:?\d{2})?)?$/,
  );
  if (iso) {
    const anio = Number(iso[1]);
    const mes = Number(iso[2]);
    const dia = Number(iso[3]);
    const hora = iso[4] === undefined ? null : Number(iso[4]);
    const minuto = iso[5] === undefined ? null : Number(iso[5]);
    const segundo = iso[6] === undefined ? null : Number(iso[6]);
    if (!diaValido(anio, mes, dia) || !horaValida(hora, minuto, segundo)) {
      return null;
    }
    let canonica = `${iso[1]}-${iso[2]}-${iso[3]}`;
    if (hora !== null) {
      canonica += `T${iso[4]}:${iso[5]}`;
      if (segundo !== null) canonica += `:${iso[6]}`;
      if (iso[7] !== undefined) canonica += `.${iso[7]}`;
      if (iso[8] !== undefined) canonica += normalizarZona(iso[8]);
    }
    return fechaLegible(canonica) ? canonica : null;
  }
  const barras = texto.match(
    /^(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})\/(\d{2})\/(\d{2}))(?:[Tt ](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (barras) {
    const dia = Number(barras[1] ?? barras[6]);
    const mes = Number(barras[2] ?? barras[5]);
    const anio = Number(barras[3] ?? barras[4]);
    const hora = barras[7] === undefined ? null : Number(barras[7]);
    const minuto = barras[8] === undefined ? null : Number(barras[8]);
    const segundo = barras[9] === undefined ? null : Number(barras[9]);
    if (!diaValido(anio, mes, dia) || !horaValida(hora, minuto, segundo)) {
      return null;
    }
    let canonica =
      `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-` +
      `${String(dia).padStart(2, "0")}`;
    if (hora !== null) {
      canonica += `T${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
      if (segundo !== null) canonica += `:${String(segundo).padStart(2, "0")}`;
    }
    return fechaLegible(canonica) ? canonica : null;
  }
  return null;
}

/**
 * Normaliza una clave de catálogo: sin espacios alrededor, o null
 * si no hay clave.
 *
 * @param {string | null | undefined} valor la clave como viene de
 *   la entrada ya parseada (" 03 ", "MXN").
 * @returns {string | null} la clave sin espacios (" 03 " -> "03").
 *   null cuando el valor es null, undefined, no es texto o queda
 *   vacío al quitar los espacios.
 */
export function normalizarClave(valor) {
  if (typeof valor !== "string") return null;
  const clave = valor.trim();
  return clave === "" ? null : clave;
}

/**
 * Normaliza una entrada ya parseada (la forma de
 * parseComplementoPago) y devuelve una copia nueva con los importes
 * a dos decimales, las fechas a ISO y las claves de catálogo sin
 * espacios. Cualquier entrada futura (una fila de CSV o de .xlsx ya
 * parseada con esta misma forma) produce el mismo modelo que el XML
 * equivalente.
 *
 * @param {ReturnType<import("./parser.js").parseComplementoPago>} entrada
 *   la entrada ya parseada: `{ aplica: true, uuid, fecha, ... }` o
 *   `{ aplica: false, motivo }`.
 * @returns {ReturnType<import("./parser.js").parseComplementoPago>}
 *   una copia nueva con los mismos campos y la misma forma, con
 *   total, montos e importes normalizados, fechas normalizadas y
 *   claves sin espacios. Un resultado `{ aplica: false }` pasa tal
 *   cual (copiado, no el mismo objeto). Si la entrada trae `name`
 *   (el nombre del archivo que pone el lote), se conserva. La
 *   entrada no se muta.
 * @throws {TypeError} si la entrada no es un objeto o si `aplica`
 *   no es booleano: eso es un error de uso del llamador, no un dato.
 */
export function normalizarEntrada(entrada) {
  if (!entrada || typeof entrada !== "object" || typeof entrada.aplica !== "boolean") {
    throw new TypeError(
      "normalizarEntrada espera una entrada ya parseada ({ aplica: true/false, ... }).",
    );
  }
  if (entrada.aplica === false) {
    const noAplica = { aplica: false, motivo: entrada.motivo ?? null };
    if (typeof entrada.name === "string") noAplica.name = entrada.name;
    return noAplica;
  }
  const pagos = Array.isArray(entrada.pagos) ? entrada.pagos : [];
  const normalizado = {
    aplica: true,
    uuid: entrada.uuid ?? null,
    fecha: normalizarFecha(entrada.fecha),
    rfcEmisor: entrada.rfcEmisor ?? null,
    rfcReceptor: entrada.rfcReceptor ?? null,
    total: normalizarImporte(entrada.total),
    pagos: pagos.map((pago) => normalizarPago(pago)),
  };
  // El nombre del archivo no es del parseo: lo pone el lote
  // (parsePagosLote) para rastrear cada cifra hasta su XML, y el
  // normalizador lo conserva cuando viene (sin él, buildPagosModel
  // dejaría `archivo` vacío).
  if (typeof entrada.name === "string") normalizado.name = entrada.name;
  return normalizado;
}

/**
 * Normaliza un lote ya parseado (la forma de parsePagosLote) y
 * devuelve una copia nueva con cada resultado normalizado y el
 * reporte de errores tal cual (los errores no se normalizan: ya
 * nombran su archivo y su motivo).
 *
 * @param {{ resultados: Array, errores?: Array }} lote la salida de
 *   parsePagosLote: los resultados parseados y los errores por
 *   archivo.
 * @returns {{ resultados: Array, errores: Array }} el lote con la
 *   misma forma, cada resultado normalizado y los errores copiados.
 *   La entrada no se muta.
 * @throws {TypeError} si `lote` no es un objeto, si `resultados`
 *   no es una lista, o si `errores` está presente y no es una
 *   lista: eso es un error de uso del llamador, no un dato del lote.
 */
export function normalizarLote(lote) {
  if (!lote || typeof lote !== "object" || !Array.isArray(lote.resultados)) {
    throw new TypeError(
      "normalizarLote espera la salida de parsePagosLote ({ resultados, errores }).",
    );
  }
  const errores = lote.errores === undefined ? [] : lote.errores;
  if (!Array.isArray(errores)) {
    throw new TypeError("normalizarLote espera errores como lista (o ausente).");
  }
  return {
    resultados: lote.resultados.map((resultado) => normalizarEntrada(resultado)),
    errores: [...errores],
  };
}

// Un pago ya parseado, normalizado: importes a dos decimales,
// fechas a ISO y claves de catálogo sin espacios. Los demás campos
// (identificadores y datos bancarios) pasan tal cual: el
// normalizador no juzga identificadores.
function normalizarPago(pago) {
  const documentos = pago && Array.isArray(pago.documentos) ? pago.documentos : [];
  return {
    fechaPago: normalizarFecha(pago?.fechaPago),
    formaPago: normalizarClave(pago?.formaPago),
    moneda: normalizarClave(pago?.moneda),
    monto: normalizarImporte(pago?.monto),
    numOperacion: pago?.numOperacion ?? null,
    rfcEmisorCtaOrd: pago?.rfcEmisorCtaOrd ?? null,
    nomBancoOrdExt: pago?.nomBancoOrdExt ?? null,
    ctaOrdenante: pago?.ctaOrdenante ?? null,
    rfcEmisorCtaBen: pago?.rfcEmisorCtaBen ?? null,
    ctaBeneficiario: pago?.ctaBeneficiario ?? null,
    documentos: documentos.map((docto) => ({
      idDocumento: docto?.idDocumento ?? null,
      serie: docto?.serie ?? null,
      folio: docto?.folio ?? null,
      monedaDR: normalizarClave(docto?.monedaDR),
      numParcialidad: docto?.numParcialidad ?? null,
      impSaldoAnt: normalizarImporte(docto?.impSaldoAnt),
      impPagado: normalizarImporte(docto?.impPagado),
      impSaldoInsoluto: normalizarImporte(docto?.impSaldoInsoluto),
    })),
  };
}

// ¿Es este texto un importe válido? Signo opcional, dígitos con
// grupos de miles opcionales (las comas solo valen en grupos de
// tres: "1,234,567") y parte decimal opcional con punto. Un texto
// con dos puntos ("1.2.3"), con una coma fuera de su sitio
// ("12,34") o con un espacio dentro ("1 234.56") no es un importe.
function esTextoImporteValido(texto) {
  const sinSigno =
    texto.startsWith("-") || texto.startsWith("+") ? texto.slice(1) : texto;
  if (sinSigno === "") return false;
  const partes = sinSigno.split(".");
  if (partes.length > 2) return false;
  const [enteros, fraccion] = partes;
  if (fraccion !== undefined && !/^\d*$/.test(fraccion)) return false;
  if (enteros.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+$/.test(enteros)) return false;
  } else if (enteros !== "" && !/^\d+$/.test(enteros)) {
    return false;
  }
  if (enteros === "" && (fraccion === undefined || fraccion === "")) return false;
  return true;
}

// Redondea un texto decimal ya validado (/^-?\d+(\.\d+)?$/) a dos
// decimales, mitad hacia afuera de cero, con aritmética exacta
// sobre el texto: mira el tercer decimal y suma un centavo cuando
// es 5 o más, con acarreo ("999.995" -> "1000.00"). Nunca pasa por
// el flotante, así que 1.005 redondea a 1.01 y no a 1.00.
function redondearTextoADosDecimales(texto) {
  const negativo = texto.startsWith("-");
  const sinSigno =
    negativo || texto.startsWith("+") ? texto.slice(1) : texto;
  const punto = sinSigno.indexOf(".");
  const enteros = punto === -1 ? sinSigno : sinSigno.slice(0, punto);
  const fraccion = punto === -1 ? "" : sinSigno.slice(punto + 1);
  if (fraccion.length <= 2) {
    const valor = Number(
      `${negativo ? "-" : ""}${enteros || "0"}${fraccion ? `.${fraccion}` : ""}`,
    );
    return valor === 0 ? 0 : valor;
  }
  const tercerDigito = fraccion.charCodeAt(2) - 48;
  let centesimas = fraccion.slice(0, 2);
  let enterosFinal = enteros || "0";
  if (tercerDigito >= 5) {
    let n = Number(centesimas) + 1;
    if (n === 100) {
      n = 0;
      enterosFinal = sumarUnoTexto(enterosFinal);
    }
    centesimas = String(n).padStart(2, "0");
  }
  const valor = Number(`${negativo ? "-" : ""}${enterosFinal}.${centesimas}`);
  return valor === 0 ? 0 : valor;
}

// Suma 1 a un entero en texto ("999" -> "1000"), con acarreo.
function sumarUnoTexto(enteros) {
  const digitos = enteros.split("");
  let i = digitos.length - 1;
  while (i >= 0 && digitos[i] === "9") {
    digitos[i] = "0";
    i -= 1;
  }
  if (i < 0) return `1${digitos.join("")}`;
  digitos[i] = String(Number(digitos[i]) + 1);
  return digitos.join("");
}

// ¿Es este día válido en este mes y año? Febrero tiene 29 días en
// año bisiesto y 28 en el resto; "2026-02-30" no es una fecha.
function diaValido(anio, mes, dia) {
  if (mes < 1 || mes > 12 || dia < 1) return false;
  const diasPorMes = [
    31, esBisiesto(anio) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
  ];
  return dia <= diasPorMes[mes - 1];
}

function esBisiesto(anio) {
  return anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
}

// ¿Es esta hora válida? La hora es null cuando la fecha no trae
// hora (fecha sola); con hora, 00–23, minutos y segundos 00–59.
function horaValida(hora, minuto, segundo) {
  if (hora === null) return true;
  if (hora < 0 || hora > 23 || minuto < 0 || minuto > 59) return false;
  return segundo === null || (segundo >= 0 && segundo <= 59);
}

// Normaliza una zona horaria a la forma con dos puntos ("+0600" ->
// "+06:00"; "Z" queda "Z"): la misma hora, una sola escritura.
function normalizarZona(zona) {
  if (zona === "Z" || zona === "z") return "Z";
  const signo = zona[0];
  const digitos = zona.slice(1).replace(":", "");
  return `${signo}${digitos.slice(0, 2)}:${digitos.slice(2, 4)}`;
}

// ¿Se puede leer esta fecha ISO ya canónica? Última comprobación
// antes de devolverla: un texto que pasa el patrón pero no es una
// fecha real no sale de aquí como fecha.
function fechaLegible(canonica) {
  return Number.isFinite(new Date(canonica).getTime());
}
