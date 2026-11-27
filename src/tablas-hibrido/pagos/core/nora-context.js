// Fase 5, Paso 4 — Perímetro de Nora: el contexto de Pagos que Nora
// recibe, ya filtrado por alcance.
//
// El perímetro se cumple por construcción de los datos, no por una
// frase en el prompt: este módulo toma el modelo de la sesión activa
// (el mismo que muestran las vistas) y le aplica el filtro de alcance
// de la Sección 0 (Función 6, `aplicarAlcance`) antes de que Nora lo
// vea. Lo que no está en ese alcance no está en el contexto, así que
// Nora no puede responder con datos de otra sesión ni de otro RFC:
// si le preguntan por una factura fuera del alcance, la respuesta
// obligada es que no está en el ZIP cargado para esa sesión de ese
// RFC (plan, Fase 5 Paso 4).
//
// El contexto es el mismo dato que sirven las rutas de la Fase 3
// (Detalle, Registro y Resumen: las filas llevan sus citas
// `{ tabla, id }`, las mismas de los hallazgos de `analyze.js`), pero
// construido en cliente desde el modelo cargado en memoria: la sesión
// activa hoy es local y las rutas exigen un `sesion_id` del servidor
// (decisión 11, diferida al cambio de cliente de la Fase 6, Paso 6).
// Cuando ese cambio llegue, el cliente podrá pedir el mismo contexto
// a las rutas; la forma del contexto no cambia.
//
// Qué lleva el contexto y qué NO lleva:
// - Sí: la identidad del alcance (RFC y nombre de la sesión activa),
//   el resumen de `aggregate.js` (los mismos números de la vista
//   Resumen), y las filas del alcance con sus citas: documento
//   (folio, serie, IdDocumento, parcialidad, estado, saldos),
//   operación (fecha de pago, forma, moneda, monto, número) y
//   complemento (UUID, fecha, total).
// - No: cuentas bancarias (ni ordenante ni beneficiaria, ni bancos ni
//   RFC de las cuentas: las vistas las enmascaran y ningún prompt de
//   la Fase 5 las necesita), RFC de emisor/receptor del complemento,
//   nombre del archivo XML, ni los reportes de carga (`errores` y
//   `noAplica` son reportes por archivo, no filas: `scope.js` solo
//   los conserva con el alcance de sesión y Nora no los necesita).
// - El usuario no está en el cliente (no hay login ni identidad en
//   el navegador), así que la jerarquía aquí es RFC → sesión y nunca
//   se inventa un usuario.
//
// El contexto es inmutable (congelado, como `toTutorContext`): si el
// llamador lo mutara, el perímetro dejaría de ser el que se verificó.

import { aplicarAlcance } from "./scope.js";
import { resumenPagos } from "./aggregate.js";
import { NOMBRES_FORMA_PAGO, nombreFormaPago } from "./formas-pago.js";

export const PAGOS_CONTEXT_VERSION = "pagos-context-v1";

function congelarFila(fila) {
  return Object.freeze({ ...fila });
}

function exigirTexto(valor, nombre) {
  if (typeof valor !== "string") {
    throw new TypeError(
      `buildNoraPagosContext espera ${nombre} como texto (o ausente).`,
    );
  }
  return valor;
}

// Normaliza el alcance que queda registrado en el contexto: solo el
// tipo y los datos que ese tipo necesita, nada más.
function normalizarAlcance(alcance) {
  if (alcance.tipo === "factura") {
    return Object.freeze({ tipo: "factura", idDocumento: alcance.idDocumento });
  }
  if (alcance.tipo === "filas") {
    return Object.freeze({
      tipo: "filas",
      tabla: alcance.tabla,
      desde: alcance.desde,
      hasta: alcance.hasta,
    });
  }
  return Object.freeze({ tipo: "sesion" });
}

/**
 * Construye el contexto de Pagos que recibe Nora para la sesión
 * activa, con el alcance ya aplicado.
 *
 * @param {{ complementos: Array, operaciones: Array, documentos: Array,
 *   errores?: Array, noAplica?: Array }} modelo el modelo Pagos de la
 *   sesión activa (el de `pagosCarga.modelo`).
 * @param {{ rfc?: string, sesion?: string, alcance?: { tipo: "sesion" } |
 *   { tipo: "factura", idDocumento: string } |
 *   { tipo: "filas", tabla: "complementos" | "operaciones" | "documentos",
 *   desde: number, hasta: number } }} opciones la identidad del alcance
 *   (RFC y nombre de la sesión activa; vacíos si no hay sesión) y el
 *   alcance a aplicar (por defecto toda la sesión).
 * @returns {{ schemaVersion: "pagos-context-v1",
 *   sesion: { rfc: string, nombre: string }, alcance: object,
 *   resumen: object, documentos: Array, operaciones: Array,
 *   complementos: Array }} el contexto congelado: solo las filas del
 *   alcance, con sus citas `{ tabla, id }`, sin cuentas bancarias.
 * @throws {TypeError} si el modelo no trae las tres tablas como listas,
 *   si el alcance está mal formado, o si `rfc`/`sesion` no son texto.
 */
export function buildNoraPagosContext(modelo, { rfc = "", sesion = "", alcance = { tipo: "sesion" } } = {}) {
  const rfcTexto = exigirTexto(rfc, "`rfc`");
  const sesionTexto = exigirTexto(sesion, "`sesion`");
  // `aplicarAlcance` valida el modelo y el alcance (TypeError si
  // están mal formados): un alcance con errata nunca parece vacío.
  const recortado = aplicarAlcance(modelo, alcance);
  return Object.freeze({
    schemaVersion: PAGOS_CONTEXT_VERSION,
    sesion: Object.freeze({ rfc: rfcTexto, nombre: sesionTexto }),
    alcance: normalizarAlcance(alcance),
    resumen: resumenPagos(recortado),
    documentos: recortado.documentos.map((documento) =>
      congelarFila({
        tabla: "documentos",
        id: documento.id,
        folio: documento.folio ?? null,
        serie: documento.serie ?? null,
        idDocumento: documento.idDocumento ?? null,
        moneda: documento.monedaDR ?? null,
        parcialidad: documento.numParcialidad ?? null,
        estado: documento.estado ?? null,
        saldoAnterior: documento.impSaldoAnt ?? null,
        impPagado: documento.impPagado ?? null,
        insoluto: documento.impSaldoInsoluto ?? null,
        operacionId: documento.operacionId,
      }),
    ),
    operaciones: recortado.operaciones.map((operacion) =>
      congelarFila({
        tabla: "operaciones",
        id: operacion.id,
        fechaPago: operacion.fechaPago ?? null,
        formaPago: operacion.formaPago ?? null,
        moneda: operacion.moneda ?? null,
        monto: operacion.monto ?? null,
        numOperacion: operacion.numOperacion ?? null,
        complementoId: operacion.complementoId,
        documentoIds: [...(operacion.documentos ?? [])],
      }),
    ),
    complementos: recortado.complementos.map((complemento) =>
      congelarFila({
        tabla: "complementos",
        id: complemento.id,
        uuid: complemento.uuid ?? null,
        fecha: complemento.fecha ?? null,
        total: complemento.total ?? null,
      }),
    ),
  });
}

/**
 * El contexto vacío: no hay sesión activa o no hay documentos
 * cargados. Es la señal de "sin datos" que Nora responde como tal,
 * sin inventar: existe como contexto (y no como `undefined`) para
 * que la pregunta hecha desde Pagos sin sesión reciba la respuesta
 * obligada en vez de caer en el "no entendí" genérico.
 */
export function contextoPagosVacio({ rfc = "", sesion = "" } = {}) {
  return Object.freeze({
    schemaVersion: PAGOS_CONTEXT_VERSION,
    sesion: Object.freeze({
      rfc: exigirTexto(rfc, "`rfc`"),
      nombre: exigirTexto(sesion, "`sesion`"),
    }),
    alcance: Object.freeze({ tipo: "sesion" }),
    resumen: null,
    documentos: [],
    operaciones: [],
    complementos: [],
  });
}

const UUID_RE = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/;
const SERIE_FOLIO_RE = /\b([A-Za-z]{1,4})-(\d{1,6})\b/;
const FACTURA_NUMERO_RE = /(?:factura|folio)\s+(?:serie\s+([A-Za-z]{1,4})\s+)?(\d{1,6})/i;

/**
 * Extrae de la pregunta la referencia a una factura, si la nombra:
 * su IdDocumento (UUID), su serie-folio ("A-1002") o "factura 1002"
 * (folio sin serie). Sin referencia no hay búsqueda que hacer: la
 * pregunta genérica no es de este paso (los prompts de los Pasos 5–8
 * la atenderán) y el tutor sigue su camino normal.
 *
 * @returns {{ tipo: "uuid", uuid: string, texto: string } |
 *   { tipo: "folio", serie: string | null, folio: string, texto: string } |
 *   null}
 */
export function extraerReferenciaFactura(mensaje) {
  const texto = String(mensaje ?? "");
  const uuid = UUID_RE.exec(texto);
  if (uuid) {
    return { tipo: "uuid", uuid: uuid[0], texto: uuid[0] };
  }
  const serieFolio = SERIE_FOLIO_RE.exec(texto);
  if (serieFolio) {
    return {
      tipo: "folio",
      serie: serieFolio[1].toUpperCase(),
      folio: serieFolio[2],
      texto: serieFolio[0],
    };
  }
  const numero = FACTURA_NUMERO_RE.exec(texto);
  if (numero) {
    return {
      tipo: "folio",
      serie: numero[1] ? numero[1].toUpperCase() : null,
      folio: numero[2],
      texto: numero[0],
    };
  }
  return null;
}

function exigirContexto(contexto) {
  if (
    !contexto ||
    typeof contexto !== "object" ||
    !Array.isArray(contexto.documentos) ||
    !Array.isArray(contexto.operaciones) ||
    !Array.isArray(contexto.complementos)
  ) {
    throw new TypeError(
      "buscarFacturasEnContexto espera un contexto de Pagos (buildNoraPagosContext o contextoPagosVacio).",
    );
  }
}

/**
 * Busca la factura en el contexto (solo en el alcance): devuelve
 * cada coincidencia con sus filas enlazadas y citadas, o lista vacía
 * si no está. Un folio sin serie puede coincidir en varias series
 * (dos facturas pueden compartir folio en series distintas), así que
 * el resultado es una lista: cero es "fuera de alcance", una es la
 * respuesta, varias se listan.
 *
 * @returns {Array<{ documento: object, operacion: object | null,
 *   complemento: object | null }>}
 */
export function buscarFacturasEnContexto(contexto, referencia) {
  exigirContexto(contexto);
  if (!referencia || typeof referencia !== "object") return [];
  const porId = new Map(contexto.operaciones.map((fila) => [fila.id, fila]));
  const complementosPorId = new Map(
    contexto.complementos.map((fila) => [fila.id, fila]),
  );
  const documentos = contexto.documentos.filter((documento) => {
    if (referencia.tipo === "uuid") {
      return (
        typeof documento.idDocumento === "string" &&
        documento.idDocumento.toLowerCase() === referencia.uuid.toLowerCase()
      );
    }
    if (referencia.tipo === "folio") {
      if (typeof documento.folio !== "string" || documento.folio !== referencia.folio) {
        return false;
      }
      if (referencia.serie) {
        return (
          typeof documento.serie === "string" &&
          documento.serie.toUpperCase() === referencia.serie
        );
      }
      return true;
    }
    return false;
  });
  return documentos.map((documento) => {
    const operacion = porId.get(documento.operacionId) ?? null;
    const complemento = operacion
      ? (complementosPorId.get(operacion.complementoId) ?? null)
      : null;
    return { documento, operacion, complemento };
  });
}

// Cómo se cita una fila en la respuesta: la vista y el id interno,
// que es la referencia estable (`{ tabla, id }`, igual que en los
// hallazgos de `analyze.js`).
export function citarFila(fila) {
  if (!fila || typeof fila !== "object") return "fila sin referencia";
  if (fila.tabla === "documentos") {
    const folio =
      fila.folio == null
        ? "sin folio"
        : `${fila.serie ? `${fila.serie}-` : ""}${fila.folio}`;
    return `Detalle, documento ${fila.id} (folio ${folio})`;
  }
  if (fila.tabla === "operaciones") {
    return `Registro, operación ${fila.id}`;
  }
  if (fila.tabla === "complementos") {
    return `complemento ${fila.id}${fila.uuid ? ` (UUID ${fila.uuid})` : ""}`;
  }
  return `fila ${fila.tabla ?? "?"} ${fila.id ?? "?"}`;
}

/**
 * La respuesta obligada del plan cuando el dato no está en el
 * alcance: se nombra la sesión activa (la que sí tiene datos), nunca
 * la otra. Sin RFC o sin nombre de sesión (no debería pasar: el
 * cableado solo construye el contexto desde Pagos), la frase cae a
 * la sesión activa sin nombrarla.
 */
export function respuestaFueraDeAlcance({ referencia, rfc = "", sesion = "" } = {}) {
  const texto = referencia?.texto ?? "esa factura";
  if (rfc && sesion) {
    return `La factura ${texto} no está en el ZIP cargado para la sesión «${sesion}» del RFC ${rfc}.`;
  }
  return `La factura ${texto} no está en la sesión activa de Pagos 2.0.`;
}

/**
 * La respuesta cuando se pregunta desde Pagos sin sesión activa o
 * sin documentos cargados: el vacío se responde como vacío.
 */
export function respuestaSinSesionPagos() {
  return "No hay una sesión activa de Pagos 2.0 con documentos cargados. Elige un RFC y una sesión y carga el ZIP para preguntar por sus facturas.";
}

const PALABRAS_PAGOS = [
  "factura",
  "complemento",
  "saldo",
  "insoluto",
  "parcialidad",
  "folio",
  "uuid",
  "libro diario",
  "forma de pago",
];

function normalizarPregunta(mensaje) {
  return String(mensaje ?? "")
    .toLowerCase()
    .normalize("NFD")
    // Las marcas de acento se quitan, no se convierten en espacio:
    // "cuáles" es "cuales", no "cua les" (con espacio, la palabra
    // partida ya no coincide con ningún término del detector).
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:()"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Si la pregunta es sobre Pagos (para el caso sin sesión). La lista
// es deliberadamente estrecha: "pago" solo no entra, porque también
// aparece en preguntas de calculadoras ("¿cuánto pago de ISR?") que
// el tutor ya atiende y este paso no debe robar.
export function esPreguntaDePagos(mensaje) {
  const normalizado = ` ${normalizarPregunta(mensaje)} `;
  return PALABRAS_PAGOS.some((palabra) => normalizado.includes(` ${palabra} `));
}

// Fase 5, Paso 5 — Prompt: qué facturas quedan con saldo.
//
// La pregunta por las facturas con saldo es una lectura del Detalle
// filtrado por estado "con saldo" (el mismo filtro rápido de la
// vista, `filtrarFilasDetallePagos` en `workspace.js`): lista
// factura, parcialidad e insoluto, en el orden del modelo, citando
// sus filas. El insoluto y el estado se leen del modelo, nunca se
// recalculan (Fase 1: el insoluto es el del XML).
//
// Cómo se distingue de la pregunta por una factura concreta del
// Paso 4: esa nombra una factura (serie-folio, UUID o "factura N")
// y la atiende la rama de factura, que va primero. Esta pregunta
// no nombra ninguna: pide la lista. El detector solo reconoce el
// tema; la precedencia la decide el tutor local, que consulta la
// referencia antes que este prompt.

// Palabras de saldo: lo que la pregunta pide ver (no un total: "¿cuánto
// saldo queda?" no es esta pregunta y no dispara el prompt). Con
// singular y plural: el match es por palabra completa.
const PALABRAS_SALDO_CON_SALDO = [
  "saldo",
  "saldos",
  "insoluto",
  "insolutos",
  "pendiente",
  "pendientes",
  "por pagar",
  "sin pagar",
  "sin liquidar",
];

// Sujeto de la lista: de qué se pide la lista. Sin sujeto no hay
// lista que hacer ("¿cuánto saldo queda?" pide un total, no facturas).
const SUJETOS_CON_SALDO = [
  "factura",
  "facturas",
  "documento",
  "documentos",
  "cfdi",
  "quedan",
  "cuales",
  "hay",
];

// Una pregunta de definición ("¿qué es el saldo insoluto?") habla
// del término, no pide la lista: sigue su camino normal. Solo cuando
// la pregunta define el término (artículo + saldo/insoluto/pendiente
// tras "qué es"); "¿qué es una factura con saldo?" sí pide la lista
// en la práctica y no se excluye.
const DEFINICION_SALDO_RE = /^(que es|que significa|que se entiende por) (el |la |un |una )?(saldo|insoluto|pendiente)\b/;

export function esPreguntaConSaldo(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  if (DEFINICION_SALDO_RE.test(normalizado)) return false;
  const conEspacios = ` ${normalizado} `;
  const pideSaldo = PALABRAS_SALDO_CON_SALDO.some((palabra) => conEspacios.includes(` ${palabra} `));
  if (!pideSaldo) return false;
  return SUJETOS_CON_SALDO.some((sujeto) => conEspacios.includes(` ${sujeto} `));
}

// Los documentos del contexto con estado "con saldo", en el orden del
// modelo. Es el Detalle filtrado por "con saldo": un documento sin
// estado derivado (insoluto ausente en el XML, estado null) no es ni
// liquidado ni con saldo, así que no entra en la lista. No recalcula
// nada: lee el estado que el modelo ya trae.
export function documentosConSaldoEnContexto(contexto) {
  exigirContexto(contexto);
  return contexto.documentos.filter((documento) => documento?.estado === "con saldo");
}

// La respuesta cuando la sesión activa no tiene ninguna factura con
// saldo: el vacío se responde como vacío, sin inventar. Nombra la
// sesión activa, como las demás respuestas obligadas de Pagos.
export function respuestaSinSaldo({ rfc = "", sesion = "" } = {}) {
  if (rfc && sesion) {
    return `No queda ninguna factura con saldo en la sesión «${sesion}» del RFC ${rfc}.`;
  }
  return "No queda ninguna factura con saldo en la sesión activa de Pagos 2.0.";
}

// Fase 5, Paso 6 — Prompt: resumen por forma de pago.
//
// La respuesta es una lectura de la distribución de `aggregate.js`
// (la misma de la vista Resumen y del Excel): conteo, importe y
// porcentaje por clave, nombrando la clave y su nombre SAT. Ninguna
// distribución se calcula dentro del prompt: los números salen de
// `contexto.resumen.distribucionPorFormaPago`, que `resumenPagos` ya
// calculó al construir el contexto (Paso 4). Cada renglón cita las
// operaciones de Registro que lo componen, filtradas con la misma
// regla de V7 que usa la distribución (la primera copia de cada UUID
// se conserva; las demás no cuentan ni se citan): sin ese filtro,
// una sesión con un complemento duplicado citaría una operación cuyo
// importe no está en el renglón.
//
// Cómo se distingue de los prompts anteriores: la pregunta por una
// factura concreta (Paso 4) va primero (nombrar una factura es más
// preciso que pedir el resumen) y la pregunta por saldos (Paso 5) va
// después de la factura y antes que esta. "¿qué saldo queda por
// forma de pago?" menciona la forma de pago pero el detector de
// saldos no la reconoce (pide un total por forma, no la lista de
// facturas), así que este prompt la responde con la distribución de
// lo pagado por forma: el plan no pide saldos desglosados por forma
// y el prompt no los calcula; el encabezado dice "Resumen por forma
// de pago" para no fingir que son saldos.

// Una pregunta de definición ("¿qué es la forma de pago?", "¿qué es
// un cheque?") habla del término, no pide el resumen: sigue su camino
// normal. La exclusión es para cualquier definición ("qué es / qué
// significa / qué se entiende por" + término), porque los nombres de
// las formas son palabras comunes ("cheque", "efectivo") que también
// aparecen en preguntas de definición; "¿qué es lo que se pagó en
// efectivo?" no es una definición ("lo que" no es el término) y sí
// dispara el prompt.
const DEFINICION_FORMA_PAGO_RE = /^(que es|que significa|que se entiende por) (?!lo que\b)(el |la |un |una |los |las |unos |unas )?\S/;

// Alias cortos de las formas de pago (nombres que el contador usa en
// la pregunta, sin la clave). "tarjeta" sola es ambigua (crédito,
// débito o servicios): apunta a las tres y la respuesta lista las que
// tengan pagos. "crédito" y "débito" solos no son alias: fuera de
// "tarjeta de …" pueden hablar de otra cosa ("¿qué es el crédito?").
const ALIAS_FORMA_PAGO = Object.freeze({
  efectivo: ["01"],
  cheque: ["02"],
  transferencia: ["03"],
  "tarjeta de credito": ["04"],
  "tarjeta de debito": ["28"],
  "tarjeta de servicios": ["29"],
  tarjeta: ["04", "28", "29"],
  monedero: ["05"],
  "dinero electronico": ["06"],
  vales: ["08"],
  dacion: ["12"],
  subrogacion: ["13"],
  consignacion: ["14"],
  condonacion: ["15"],
  compensacion: ["17"],
  novacion: ["23"],
  confusion: ["24"],
  remision: ["25"],
  prescripcion: ["26"],
  caducidad: ["26"],
  anticipos: ["30"],
  intermediario: ["31"],
  "por definir": ["99"],
});

const CLAVE_FORMA_PAGO_RE = /(?:forma|clave)(?: de pago)?\s+0?(\d{1,2})\b/;

// Las claves de forma de pago que la pregunta nombra, si nombra
// alguna: por nombre (completo del catálogo SAT o alias corto) o por
// clave ("forma 03", "clave 99"). En orden de clave, sin repetidas.
// El nombre completo del catálogo es la fuente de los nombres (la
// única copia del catálogo vive en `formas-pago.js`); los alias son
// vocabulario del detector, no del catálogo. El alias más largo gana:
// "tarjeta de crédito" se reconoce antes que "tarjeta", y cada
// coincidencia se borra del texto para que un alias corto dentro de
// uno largo no sume de más.
export function formasMencionadas(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  const claves = new Set();
  const candidatos = [];
  for (const [clave, nombre] of Object.entries(NOMBRES_FORMA_PAGO)) {
    candidatos.push([normalizarPregunta(nombre), [clave]]);
  }
  for (const [alias, lista] of Object.entries(ALIAS_FORMA_PAGO)) {
    candidatos.push([alias, lista]);
  }
  // Los de varias palabras primero ("tarjeta de credito" antes que
  // "tarjeta"); entre los de una palabra el orden no importa porque
  // cada uno se borra al coincidir.
  candidatos.sort((a, b) => b[0].length - a[0].length);
  let resto = ` ${normalizado} `;
  for (const [texto, lista] of candidatos) {
    const buscado = ` ${texto} `;
    const at = resto.indexOf(buscado);
    if (at === -1) continue;
    for (const clave of lista) claves.add(clave);
    resto = resto.slice(0, at) + " ".repeat(buscado.length) + resto.slice(at + buscado.length);
  }
  // "crédito" y "débito" solos solo cuentan junto a "tarjeta"
  // ("tarjeta de crédito o débito"): fuera de ahí pueden hablar de
  // otra cosa y no se mapean a una forma de pago. Con espacios a
  // ambos lados: la palabra puede ir al final de la pregunta.
  if (` ${normalizado} `.includes(" tarjeta ")) {
    if (` ${normalizado} `.includes(" credito ")) claves.add("04");
    if (` ${normalizado} `.includes(" debito ")) claves.add("28");
  }
  const porClave = CLAVE_FORMA_PAGO_RE.exec(normalizado);
  if (porClave) {
    const numero = Number(porClave[1]);
    if (numero >= 1 && numero <= 99) claves.add(String(numero).padStart(2, "0"));
  }
  return [...claves].sort();
}

// ¿La pregunta pide el resumen por forma de pago? Dispara con la
// frase ("resumen por forma de pago", "¿en qué forma se pagó?"), con
// la distribución ("¿cómo se distribuyen los pagos?") o nombrando
// una forma ("¿cuánto se pagó en efectivo?"). "¿cómo se pagó?" sin
// más no dispara: puede preguntar por el procedimiento, no por la
// forma, y el prompt no adivina.
export function esPreguntaFormaPago(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  if (DEFINICION_FORMA_PAGO_RE.test(normalizado)) return false;
  const conEspacios = ` ${normalizado} `;
  if (
    conEspacios.includes(" forma de pago ") ||
    conEspacios.includes(" formas de pago ")
  ) {
    return true;
  }
  if (
    /\bdistribu\w*\b/.test(normalizado) &&
    (conEspacios.includes(" pago ") || conEspacios.includes(" pagos "))
  ) {
    return true;
  }
  if (
    conEspacios.includes(" forma ") &&
    (conEspacios.includes(" se pago ") || conEspacios.includes(" se pagaron "))
  ) {
    return true;
  }
  return formasMencionadas(mensaje).length > 0;
}

// La clave de una forma de pago para agrupar, con la misma regla que
// `claveFormaPago` en `aggregate.js` (un número entero 1–99 se
// reexpande a dos dígitos; sin clave conocida, null). Y la clave de
// una moneda, con la misma regla que `claveMoneda` ahí (mayúsculas,
// sin espacios; null sin moneda conocida).
function claveFormaPagoDistribucion(formaPago) {
  if (typeof formaPago === "number") {
    if (!Number.isInteger(formaPago) || formaPago < 1 || formaPago > 99) return null;
    return String(formaPago).padStart(2, "0");
  }
  if (typeof formaPago !== "string") return null;
  const clave = formaPago.trim();
  return clave === "" ? null : clave;
}

function claveMonedaDistribucion(moneda) {
  if (typeof moneda !== "string") return null;
  const clave = moneda.trim().toUpperCase();
  return clave === "" ? null : clave;
}

// Las filas de la distribución del resumen, con las operaciones de
// Registro que compone cada renglón para citarlas. Los números
// (operaciones, importe, porcentaje) salen tal cual del resumen que
// ya calculó `resumenPagos`; aquí solo se buscan sus operaciones,
// agrupadas por (moneda, formaPago) como la distribución. No
// recalcula nada: si una fila del resumen no trae su conteo, se usa
// el de las operaciones citadas.
export function distribucionConCitas(contexto) {
  exigirContexto(contexto);
  const filas = Array.isArray(contexto.resumen?.distribucionPorFormaPago)
    ? contexto.resumen.distribucionPorFormaPago
    : [];
  // La misma regla de V7 que usa la distribución: la primera copia
  // de cada UUID se conserva y cada copia posterior se excluye; un
  // UUID nulo o vacío nunca es duplicado de otro.
  const vistos = new Set();
  const conservados = new Set();
  for (const complemento of contexto.complementos) {
    const uuid = complemento?.uuid ?? null;
    if (uuid === null || uuid === "") {
      conservados.add(complemento?.id);
      continue;
    }
    const clave = String(uuid).toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    conservados.add(complemento?.id);
  }
  return filas.map((fila) => {
    const moneda = claveMonedaDistribucion(fila?.moneda);
    const operacionIds = contexto.operaciones
      .filter(
        (operacion) =>
          conservados.has(operacion?.complementoId) &&
          claveFormaPagoDistribucion(operacion?.formaPago) === fila?.formaPago &&
          claveMonedaDistribucion(operacion?.moneda) === moneda,
      )
      .map((operacion) => operacion.id);
    return {
      formaPago: fila?.formaPago ?? null,
      moneda,
      operaciones:
        typeof fila?.operaciones === "number" ? fila.operaciones : operacionIds.length,
      importe: typeof fila?.importe === "number" ? fila.importe : null,
      porcentaje: typeof fila?.porcentaje === "number" ? fila.porcentaje : null,
      operacionIds,
    };
  });
}

// La respuesta cuando la forma pedida no tiene pagos en la sesión:
// el vacío se responde como vacío, sin inventar una fila en cero.
// `formas` son las claves pedidas (vacía: la pregunta era general y
// la sesión no trae ninguna forma registrada).
export function respuestaSinFormaPago({ rfc = "", sesion = "", formas = [] } = {}) {
  const donde =
    rfc && sesion
      ? `la sesión «${sesion}» del RFC ${rfc}`
      : "la sesión activa de Pagos 2.0";
  if (!formas.length) {
    return `En ${donde} no hay pagos con forma de pago registrada.`;
  }
  const nombres = formas.map((clave) => {
    const nombre = nombreFormaPago(clave);
    return nombre ? `${nombre} (${clave})` : `forma ${clave}`;
  });
  if (nombres.length === 1) {
    return `No hay pagos con ${nombres[0]} en ${donde}.`;
  }
  const ultimo = nombres[nombres.length - 1];
  const resto = nombres.slice(0, -1).join(", ");
  return `No hay pagos con ${resto} ni con ${ultimo} en ${donde}.`;
}

// La respuesta cuando la sesión activa no tiene pagos registrados.
export function respuestaSinPagos({ rfc = "", sesion = "" } = {}) {
  if (rfc && sesion) {
    return `No hay pagos registrados en la sesión «${sesion}» del RFC ${rfc}.`;
  }
  return "No hay pagos registrados en la sesión activa de Pagos 2.0.";
}
