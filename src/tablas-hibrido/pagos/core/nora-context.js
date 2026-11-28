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
import { analizarPagos } from "./analyze.js";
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
 *   desde: number, hasta: number }, hallazgos?: boolean,
 *   validacionesActivas?: Record<string, boolean> }} opciones la identidad del alcance
 *   (RFC y nombre de la sesión activa; vacíos si no hay sesión), el
 *   alcance a aplicar (por defecto toda la sesión) y si se adjuntan
 *   los hallazgos de V1–V8 (`hallazgos: true`, Paso 8: solo se
 *   adjuntan cuando la pregunta es por una anomalía, como el libro
 *   del Paso 7) con la configuración de validaciones activas de la
 *   sesión (la misma del panel; sin ella, todas activas).
 * @returns {{ schemaVersion: "pagos-context-v1",
 *   sesion: { rfc: string, nombre: string }, alcance: object,
 *   resumen: object, documentos: Array, operaciones: Array,
 *   complementos: Array, hallazgos?: Array }} el contexto congelado: solo las filas del
 *   alcance, con sus citas `{ tabla, id }`, sin cuentas bancarias.
 * @throws {TypeError} si el modelo no trae las tres tablas como listas,
 *   si el alcance está mal formado, o si `rfc`/`sesion` no son texto.
 */
export function buildNoraPagosContext(modelo, { rfc = "", sesion = "", alcance = { tipo: "sesion" }, hallazgos = false, validacionesActivas } = {}) {
  const rfcTexto = exigirTexto(rfc, "`rfc`");
  const sesionTexto = exigirTexto(sesion, "`sesion`");
  // `aplicarAlcance` valida el modelo y el alcance (TypeError si
  // están mal formados): un alcance con errata nunca parece vacío.
  const recortado = aplicarAlcance(modelo, alcance);
  const contexto = {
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
  };
  // Fase 5, Paso 8 — Los hallazgos de V1–V8 viajan en el contexto
  // solo cuando se piden: `analizarPagos` corre sobre el modelo ya
  // recortado por el alcance, así que un hallazgo fuera del alcance
  // nunca entra en el contexto. La configuración es la misma del
  // panel: una regla desactivada en la sesión no produce hallazgos
  // aquí ni marca en el panel.
  if (hallazgos) {
    contexto.hallazgos = Object.freeze(
      analizarPagos(recortado, { validacionesActivas }).map((hallazgo) =>
        Object.freeze({
          regla: hallazgo.regla,
          fila: Object.freeze({ ...hallazgo.fila }),
          mensaje: hallazgo.mensaje,
        }),
      ),
    );
  }
  return Object.freeze(contexto);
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

// Cómo se cita una fila en la respuesta: la vista y su posición
// 1-based en ella, que es la fila que el usuario cuenta (`{ tabla,
// id }` sigue siendo la referencia estable, igual que en los
// hallazgos de `analyze.js`). `posiciones` es el resultado de
// `posicionesCita(contexto)`; sin él (o sin la fila en el mapa) la
// cita cae al id interno, que es lo único que hay.
//
// Reparación I (citas de Nora en base 0): sin posiciones, Detalle
// nombraba "documento 0" y Registro "operación 0" — el id interno
// del modelo, no la fila de la vista. Con posiciones, la cita usa
// la posición en la vista, igual que `filasRegistro` (Reparación H).
export function citarFila(fila, posiciones = null) {
  if (!fila || typeof fila !== "object") return "fila sin referencia";
  if (fila.tabla === "documentos") {
    const folio =
      fila.folio == null
        ? "sin folio"
        : `${fila.serie ? `${fila.serie}-` : ""}${fila.folio}`;
    const numero = posiciones?.detalle?.get(fila.id) ?? fila.id;
    return `Detalle, documento ${numero} (folio ${folio})`;
  }
  if (fila.tabla === "operaciones") {
    const numero = posiciones?.registro?.get(fila.id) ?? fila.id;
    return `Registro, operación ${numero}`;
  }
  if (fila.tabla === "complementos") {
    return `complemento ${fila.id}${fila.uuid ? ` (UUID ${fila.uuid})` : ""}`;
  }
  return `fila ${fila.tabla ?? "?"} ${fila.id ?? "?"}`;
}

/**
 * La cita de un hallazgo de `analizarPagos`: la fila del hallazgo
 * es solo `{ tabla, id }`, y `citarFila` necesita la fila completa
 * para nombrar el folio del documento o el UUID del complemento.
 * Se resuelve contra las filas del contexto (las mismas que ya
 * llevan serie/folio y UUID): si la fila no está en el contexto,
 * la cita cae a la forma corta de `citarFila`.
 */
export function citarHallazgo(contexto, hallazgo) {
  if (!hallazgo || typeof hallazgo !== "object") return "hallazgo sin referencia";
  const fila = hallazgo.fila;
  if (!fila || typeof fila !== "object") return "hallazgo sin referencia";
  const tabla =
    fila.tabla === "documentos"
      ? contexto?.documentos
      : fila.tabla === "operaciones"
        ? contexto?.operaciones
        : fila.tabla === "complementos"
          ? contexto?.complementos
          : null;
  const completa = Array.isArray(tabla) ? tabla.find((otra) => otra?.id === fila.id) : undefined;
  return citarFila(completa ?? fila, posicionesCita(contexto));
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

// La posición (1-based) de cada operación en Registro con su orden
// por defecto: fechaPago descendente, la misma de `filasRegistro`
// (src/tablas-hibrido/workspace.js). El id del modelo no es la fila
// que el usuario cuenta en Registro — el modelo va en orden de
// llegada y Registro ordena por fecha de pago descendente; en el
// fixture el modelo va en fecha ascendente, así que el id + 1
// apuntaría a otra fila. La cita usa la posición en la vista.
// Array.prototype.sort es estable: dos operaciones con la misma fecha
// mantienen el orden del modelo, igual que en la vista.
function posicionesRegistro(operaciones) {
  const ordenadas = [...operaciones].sort((a, b) => {
    if (a?.fechaPago == null && b?.fechaPago == null) return 0;
    if (a?.fechaPago == null) return 1;
    if (b?.fechaPago == null) return -1;
    if (a.fechaPago === b.fechaPago) return 0;
    return a.fechaPago < b.fechaPago ? 1 : -1;
  });
  const posicion = new Map();
  ordenadas.forEach((operacion, indice) => {
    if (operacion && typeof operacion.id === "number") posicion.set(operacion.id, indice + 1);
  });
  return posicion;
}

// La posición (1-based) de cada documento en Detalle con su orden
// por defecto: por complemento y parcialidad, la misma de la vista
// (src/tablas-hibrido/workspace.js: el complemento se resuelve por
// la operación del documento, la parcialidad nula va al final).
// El mismo aviso que en `posicionesRegistro`: el id del modelo no
// es la fila que el usuario cuenta en Detalle — el modelo va en
// orden de llegada y Detalle ordena por complemento y parcialidad;
// en el fixture A-1002 es el documento id 1 pero la fila 2 de
// Detalle, así que el id + 1 apuntaría a otra fila. La cita usa la
// posición en la vista. Array.prototype.sort es estable, igual que
// en la vista.
function posicionesDetalle(documentos, operaciones) {
  const complementoPorOperacion = new Map(
    (Array.isArray(operaciones) ? operaciones : []).map((operacion) => [
      operacion?.id,
      typeof operacion?.complementoId === "number" ? operacion.complementoId : -1,
    ]),
  );
  const ordenados = [...(Array.isArray(documentos) ? documentos : [])].sort((a, b) => {
    const complementoA = complementoPorOperacion.get(a?.operacionId) ?? -1;
    const complementoB = complementoPorOperacion.get(b?.operacionId) ?? -1;
    if (complementoA !== complementoB) return complementoA - complementoB;
    if (a?.parcialidad == null && b?.parcialidad == null) return 0;
    if (a?.parcialidad == null) return 1;
    if (b?.parcialidad == null) return -1;
    return a.parcialidad - b.parcialidad;
  });
  const posicion = new Map();
  ordenados.forEach((documento, indice) => {
    if (documento && typeof documento.id === "number") posicion.set(documento.id, indice + 1);
  });
  return posicion;
}

// Las posiciones (1-based) de cada fila en la vista que el usuario
// lee, para citarlas: Registro por operación y Detalle por
// documento. Los complementos no tienen vista propia, así que no
// llevan posición: su cita sigue siendo el id con el UUID.
export function posicionesCita(contexto) {
  const operaciones = Array.isArray(contexto?.operaciones) ? contexto.operaciones : [];
  const documentos = Array.isArray(contexto?.documentos) ? contexto.documentos : [];
  return {
    registro: posicionesRegistro(operaciones),
    detalle: posicionesDetalle(documentos, operaciones),
  };
}

// Las filas de la distribución del resumen, con las operaciones de
// Registro que compone cada renglón para citarlas. Los números
// (operaciones, importe, porcentaje) salen tal cual del resumen que
// ya calculó `resumenPagos`; aquí solo se buscan sus operaciones,
// agrupadas por (moneda, formaPago) como la distribución. No
// recalcula nada: si una fila del resumen no trae su conteo, se usa
// el de las operaciones citadas.
//
// Reparación H (resumen por forma en base 0): cada renglón lleva
// además `filasRegistro`, la posición 1-based de sus operaciones en
// Registro (ver `posicionesRegistro`). `operacionIds` sigue siendo el
// id interno del modelo (0-based, referencia estable); la cita que
// lee el usuario usa `filasRegistro`, no el id.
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
  const posicion = posicionesRegistro(contexto.operaciones);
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
    // La posición en Registro de cada operación citada, ordenada de
    // menor a mayor para leerla de arriba a abajo en la vista.
    const filasRegistro = operacionIds
      .map((id) => posicion.get(id))
      .filter((numero) => typeof numero === "number")
      .sort((a, b) => a - b);
    return {
      formaPago: fila?.formaPago ?? null,
      moneda,
      operaciones:
        typeof fila?.operaciones === "number" ? fila.operaciones : operacionIds.length,
      importe: typeof fila?.importe === "number" ? fila.importe : null,
      porcentaje: typeof fila?.porcentaje === "number" ? fila.porcentaje : null,
      operacionIds,
      filasRegistro,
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

// Fase 5, Paso 7 — Prompt: qué dice el libro diario de esta sesión
// y este periodo.
//
// La respuesta es una lectura del libro diario derivado de las
// operaciones de la sesión activa, con la misma derivación que la
// ruta GET /api/pagos/libro-diario (Fase 3, Pasos 16–17): un asiento
// por cada operación con importe — dos filas, Debe a Bancos y Haber
// a Clientes por el mismo monto, fecha igual a la fecha de pago —,
// totales Debe y Haber, y el pago que origina cada asiento citado
// (su operación de Registro). Ningún asiento se compone fuera de
// esa derivación: lo que no está en las operaciones del contexto no
// está en la respuesta.
//
// Por qué la derivación vive aquí y no en una llamada a la ruta
// (lectura documentada del plan, como la del Paso 4): el tutor local
// no hace peticiones de red y la sesión activa hoy es local, y las
// rutas exigen un `sesion_id` del servidor (decisión 11, diferida al
// cambio de cliente de la Fase 6, Paso 6). El cliente nunca llama a
// las rutas /api/pagos/*; el contexto se construye en cliente desde
// el modelo cargado en memoria. La derivación es la misma que la de
// la ruta y la paridad se verifica contra su test (22 asientos con
// Debe igual a Haber para el fixture); cuando llegue el cambio de
// cliente, la misma forma se podrá pedir a la ruta.
//
// Dos campos de la ruta NO se reproducen en cliente, a propósito:
// - El folio (`{RFC}-{AAAA-MM}-{NNN}`, secuencial por RFC y periodo
//   en el servidor): el cliente no conoce la numeración que ya
//   existe en esa sesión y ese periodo, así que no inventa una. La
//   cita que rastrea cada asiento hasta su pago es la operación de
//   Registro, que es lo que pide el plan.
// - El concepto (`Pago de {receptor} — {idDocumento} parcialidad
//   {n}`): lleva el RFC del receptor, que el perímetro del Paso 4
//   excluye del contexto de Nora. La respuesta cita el pago y el
//   folio del documento, no el concepto.
// El libro derivado es balanceado por construcción (cada asiento es
// Debe = Haber = monto de su operación); el indicador de integridad
// de la ruta existe para filas rotas a mano en la base, que esta
// derivación nunca produce.

// Una pregunta de definición ("¿qué es el libro diario?", "¿qué es
// un asiento?") habla del término, no pide el libro de la sesión:
// sigue su camino normal. La exclusión es para cualquier definición
// ("qué es / qué significa / qué se entiende por / cómo se define"
// + término), como en el Paso 6; "¿qué es lo que dice el libro
// diario de enero?" no es una definición ("lo que" no es el término)
// y sí dispara el prompt.
const DEFINICION_LIBRO_RE = /^(que es|que significa|que se entiende por|como se define) (?!lo que\b)(el |la |un |una |los |las |unos |unas )?\S/;

// Los meses por nombre, como los escribe el contador. "setiembre"
// es la variante aceptada de "septiembre".
const MESES_LIBRO = Object.freeze({
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
});

const NOMBRES_MES_LIBRO = Object.freeze([
  null,
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
]);

const MES_LIBRO_RE = new RegExp(
  `\\b(${Object.keys(MESES_LIBRO).join("|")})\\b`,
);

// ¿La pregunta pide el libro diario de la sesión? Dispara con la
// frase ("qué dice el libro diario", "el libro diario de enero"),
// con "libro" + "asientos" ("¿qué asientos tiene el libro?") o con
// "asientos" + un marcador de periodo o de sesión ("¿qué asientos
// hay en este periodo?", "asientos de enero", "asientos de 2026").
// "¿qué es un asiento?" es una definición y no dispara; "¿cómo se
// registra un asiento?" tampoco (pregunta por el procedimiento, no
// por el libro de esta sesión), y el prompt no adivina.
export function esPreguntaLibroDiario(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  if (DEFINICION_LIBRO_RE.test(normalizado)) return false;
  const conEspacios = ` ${normalizado} `;
  if (conEspacios.includes(" libro diario ")) return true;
  if (
    conEspacios.includes(" libro ") &&
    (conEspacios.includes(" asiento ") || conEspacios.includes(" asientos "))
  ) {
    return true;
  }
  if (
    conEspacios.includes(" asiento ") ||
    conEspacios.includes(" asientos ")
  ) {
    return (
      MES_LIBRO_RE.test(normalizado) ||
      /\b(19|20)\d{2}\b/.test(normalizado) ||
      conEspacios.includes(" este periodo ") ||
      conEspacios.includes(" este mes ") ||
      conEspacios.includes(" este ano ") ||
      conEspacios.includes(" esta sesion ") ||
      conEspacios.includes(" este ejercicio ")
    );
  }
  return false;
}

// La fecha de un asiento: solo la fecha de la fecha de pago, como
// la columna `date` de la ruta (Paso 16): el instante
// "2026-01-05T09:00:00" del modelo queda en "2026-01-05". Sin
// fecha de pago no hay fecha de asiento (null): la ruta lo deja
// fuera de cualquier filtro por periodo y al final del libro.
function fechaAsientoLibro(fechaPago) {
  if (typeof fechaPago !== "string") return null;
  const fecha = fechaPago.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null;
}

// Las operaciones que generan asiento, en el orden del modelo: las
// de la sesión con importe finito (Paso 17: una operación sin monto
// no genera asiento, sin importe no hay Debe ni Haber que escribir)
// y cuyo complemento no es una copia duplicada. La regla de V7 es
// la misma que `excluirDuplicados` en `aggregate.js` (la primera
// copia de cada UUID se conserva; un UUID nulo o vacío nunca es
// duplicado de otro): la ingesta rechaza el complemento duplicado,
// así que en la base no hay asiento para su operación y aquí
// tampoco. Para el fixture es un no-op (sus 15 UUID son distintos).
function operacionesConAsiento(contexto) {
  exigirContexto(contexto);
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
  return contexto.operaciones.filter(
    (operacion) =>
      conservados.has(operacion?.complementoId) &&
      typeof operacion?.monto === "number" &&
      Number.isFinite(operacion.monto),
  );
}

function periodoMesLibro(ano, mes) {
  const siguiente = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  return {
    tipo: "mes",
    valor: `${ano}-${String(mes).padStart(2, "0")}`,
    inicio: `${ano}-${String(mes).padStart(2, "0")}-01`,
    fin: siguiente,
    etiqueta: `${NOMBRES_MES_LIBRO[mes]} de ${ano}`,
  };
}

function periodoEjercicioLibro(ano) {
  return {
    tipo: "ejercicio",
    valor: `${ano}`,
    inicio: `${ano}-01-01`,
    fin: `${ano + 1}-01-01`,
    etiqueta: `${ano}`,
  };
}

// El periodo que pide la pregunta, en la forma de la ruta
// ("AAAA-MM" o "AAAA"). Sin periodo nombrado no hay filtro: todo el
// libro de la sesión, como la ruta sin `periodo`. Un mes sin año
// toma el año de los asientos de la sesión: si ese mes tiene
// asientos en un solo año, es ese; si los tiene en varios, la
// pregunta es ambigua y se devuelve el marcador para preguntar de
// qué año (el tutor no inventa el año); si no los tiene en ningún
// año, el mes queda sin año y el filtro no casa con nada (el vacío
// se responde como vacío, sin inventar). "este mes" y "este año"
// son el mes y el año en curso; "este periodo" es toda la sesión.
export function extraerPeriodoLibro(mensaje, contexto) {
  const normalizado = normalizarPregunta(mensaje);
  const conEspacios = ` ${normalizado} `;
  const mesAno = /\b(\d{4})-(0[1-9]|1[0-2])\b/.exec(normalizado);
  if (mesAno) return periodoMesLibro(Number(mesAno[1]), Number(mesAno[2]));
  const mesConAno = new RegExp(
    `\\b(${Object.keys(MESES_LIBRO).join("|")})\\s+(?:de\\s+|del\\s+)?((?:19|20)\\d{2})\\b`,
  ).exec(normalizado);
  if (mesConAno) {
    return periodoMesLibro(Number(mesConAno[2]), MESES_LIBRO[mesConAno[1]]);
  }
  const mesEsteAno = new RegExp(
    `\\b(${Object.keys(MESES_LIBRO).join("|")})\\s+(?:de\\s+|del\\s+)?este\\s+(?:ano|ejercicio)\\b`,
  ).exec(normalizado);
  if (mesEsteAno) {
    return periodoMesLibro(new Date().getFullYear(), MESES_LIBRO[mesEsteAno[1]]);
  }
  if (conEspacios.includes(" este mes ")) {
    const ahora = new Date();
    return periodoMesLibro(ahora.getFullYear(), ahora.getMonth() + 1);
  }
  if (conEspacios.includes(" este ano ") || conEspacios.includes(" este ejercicio ")) {
    return periodoEjercicioLibro(new Date().getFullYear());
  }
  const mesSolo = MES_LIBRO_RE.exec(normalizado);
  if (mesSolo) {
    const mes = MESES_LIBRO[mesSolo[1]];
    let anos = [];
    try {
      const fechas = operacionesConAsiento(contexto).map((operacion) =>
        fechaAsientoLibro(operacion.fechaPago),
      );
      anos = [
        ...new Set(
          fechas
            .filter((fecha) => fecha && Number(fecha.slice(5, 7)) === mes)
            .map((fecha) => Number(fecha.slice(0, 4))),
        ),
      ].sort((a, b) => a - b);
    } catch {
      anos = [];
    }
    if (anos.length === 1) return periodoMesLibro(anos[0], mes);
    if (anos.length > 1) {
      return {
        ambiguo: true,
        mes: NOMBRES_MES_LIBRO[mes],
        anos,
        etiqueta: NOMBRES_MES_LIBRO[mes],
      };
    }
    return { tipo: "mes", valor: null, mes, etiqueta: NOMBRES_MES_LIBRO[mes] };
  }
  const anoSolo = /\b((?:19|20)\d{2})\b/.exec(normalizado);
  if (anoSolo) return periodoEjercicioLibro(Number(anoSolo[1]));
  return null;
}

// El libro diario derivado del contexto, con la forma de la ruta:
// asientos (uno por operación, con sus dos filas implícitas),
// totales Debe y Haber y el indicador de balanceo. Cada asiento
// lleva su fecha, su monto y los documentos de su pago (folio y
// parcialidad) para citarlo. El folio del servidor y el concepto
// no viajan (ver la cabecera del paso): la cita es la operación de
// Registro. Los totales se suman en céntimos enteros, como
// `totalesLibroDiario` en la ruta. Un periodo filtra por fecha con
// el rango [inicio, fin); un asiento sin fecha no casa con ningún
// periodo (como el NULL de la ruta) y va al final del libro.
export function libroDiarioEnContexto(contexto, periodo = null) {
  exigirContexto(contexto);
  if (periodo?.ambiguo) {
    return Object.freeze({
      periodo: null,
      etiqueta: periodo.etiqueta ?? null,
      ambiguo: true,
      mes: periodo.mes ?? null,
      anos: [...(periodo.anos ?? [])],
      asientos: Object.freeze([]),
      totales: Object.freeze({ debe: 0, haber: 0 }),
      balanceado: true,
    });
  }
  const documentosPorId = new Map(
    contexto.documentos.map((documento) => [documento?.id, documento]),
  );
  const enPeriodo = (fecha) => {
    if (!periodo) return true;
    if (typeof fecha !== "string" || !fecha) return false;
    if (periodo.inicio && periodo.fin) return fecha >= periodo.inicio && fecha < periodo.fin;
    if (typeof periodo.mes === "number") return Number(fecha.slice(5, 7)) === periodo.mes;
    return true;
  };
  const posicionRegistro = posicionesRegistro(contexto.operaciones);
  const asientos = operacionesConAsiento(contexto)
    .map((operacion) => {
      const fecha = fechaAsientoLibro(operacion.fechaPago);
      const documentos = (operacion.documentoIds ?? [])
        .map((id) => documentosPorId.get(id))
        .filter(Boolean)
        .map((documento) => ({
          folio:
            documento.folio == null
              ? "sin folio"
              : `${documento.serie ? `${documento.serie}-` : ""}${documento.folio}`,
          parcialidad: documento.parcialidad ?? null,
        }));
      // Reparación I (citas del libro en base 0): el asiento cita
      // su operación por su posición 1-based en Registro (la fila
      // que el usuario cuenta), no por su id interno; `operacionId`
      // sigue siendo la referencia estable.
      return {
        operacionId: operacion.id,
        filaRegistro: posicionRegistro.get(operacion.id) ?? null,
        fecha,
        monto: operacion.monto,
        documentos,
      };
    })
    .filter((asiento) => enPeriodo(asiento.fecha));
  const porFecha = (asiento) => asiento.fecha ?? "9999-12-31";
  asientos.sort((a, b) => {
    if (porFecha(a) !== porFecha(b)) return porFecha(a) < porFecha(b) ? -1 : 1;
    return (a.operacionId ?? 0) - (b.operacionId ?? 0);
  });
  let centavos = 0;
  for (const asiento of asientos) centavos += Math.round(asiento.monto * 100);
  const total = Math.round(centavos) / 100;
  return Object.freeze({
    periodo: periodo?.valor ?? null,
    etiqueta: periodo?.etiqueta ?? null,
    ambiguo: false,
    asientos: Object.freeze(
      asientos.map((asiento) =>
        Object.freeze({
          ...asiento,
          documentos: Object.freeze(asiento.documentos.map((doc) => Object.freeze({ ...doc }))),
        }),
      ),
    ),
    totales: Object.freeze({ debe: total, haber: total }),
    balanceado: true,
  });
}

// La respuesta cuando el periodo pedido no tiene asientos: el vacío
// se responde como vacío, con la frase del plan, sin inventar una
// explicación. Es la verificación inmediata del Paso 7.
export function respuestaSinAsientosPeriodo() {
  return "No hay asientos en ese periodo para esta sesión.";
}

// La respuesta cuando la sesión activa no tiene asientos en su
// libro (operaciones sin importe): el vacío se responde como vacío.
export function respuestaSinAsientosLibro({ rfc = "", sesion = "" } = {}) {
  if (rfc && sesion) {
    return `No hay asientos en el libro diario de la sesión «${sesion}» del RFC ${rfc}.`;
  }
  return "No hay asientos en el libro diario de la sesión activa de Pagos 2.0.";
}

// La respuesta cuando el mes pedido tiene asientos en varios años:
// no se inventa el año, se pregunta (el tutor pregunta en vez de
// inventar cuando falta un dato).
export function respuestaLibroAmbiguo({ mes = "", anos = [] } = {}) {
  const lista = anos.map((ano) => `${mes} de ${ano}`);
  if (lista.length === 1) return `¿De qué año? En esta sesión hay asientos en ${lista[0]}.`;
  if (lista.length === 2) {
    return `¿De qué año? En esta sesión hay asientos en ${lista[0]} y en ${lista[1]}. Dime el año para listar el libro diario de ese mes.`;
  }
  const ultimo = lista[lista.length - 1];
  const resto = lista.slice(0, -1).join(", ");
  return `¿De qué año? En esta sesión hay asientos en ${resto} y en ${ultimo}. Dime el año para listar el libro diario de ese mes.`;
}

// Fase 5, Paso 8 — Prompt: explica esta anomalía (edición enfocada).
//
// Con una fila o un rango seleccionado, Nora explica los hallazgos de
// V1–V8 de esa selección, desde `analizarPagos` (la misma salida que
// lee el panel de validaciones): cada hallazgo con su regla, su
// severidad, su fila citada y su cifra exacta. La explicación y la
// validación dicen lo mismo porque leen la misma salida.
//
// De dónde sale la selección: las vistas de Detalle y Registro no
// tienen hoy un estado de selección de filas (las filas solo se
// marcan con su validación y se saltan con el panel), así que la
// selección se nombra en la pregunta: la factura (serie-folio, UUID
// o "factura N", como en el Paso 4), la operación de Registro (por
// su id o por su número visible, "operación OP-2026-009"), el
// documento de Detalle ("documento 1", "fila 1 de Detalle"), el
// complemento ("complemento 2") o un rango ("operaciones 3 a 5",
// "documentos 1 a 3", "filas 2 a 4 de Registro"). "Esta fila" o
// "esta anomalía" sin nombrar nada no es una selección: Nora
// pregunta qué fila revisar, no adivina. La fila se nombra por su
// id interno (el mismo número que muestra la cita: "Registro,
// operación 1", "Detalle, documento 1"), no por su posición visible
// bajo un filtro: el filtro rápido de Detalle cambia qué filas se
// ven, pero el id no se mueve.
//
// La selección se expande a sus filas enlazadas (el mismo enlace del
// Paso 4: el documento con su operación y su complemento; la
// operación con sus documentos y su complemento; el complemento con
// sus operaciones y sus documentos): un hallazgo de V2 en el
// documento de un pago es un hallazgo de ese pago, y un descuadre
// de V5 en su complemento también. Cada hallazgo cita su propia
// fila, así que la respuesta muestra exactamente a qué fila
// pertenece cada uno; si la pregunta usa datos fuera de la
// selección, eso no pasa: fuera de la selección no se explica nada
// (plan, NO SE TOCA).

// Una pregunta de definición ("¿qué es una anomalía?", "¿qué es un
// error de validación?") habla del término, no pide explicar una
// fila: sigue su camino normal. Una pregunta de procedimiento
// ("¿cómo se corrige un error?") tampoco: este prompt explica, no
// enseña a corregir.
const DEFINICION_ANOMALIA_RE = /^(que es|que significa|que se entiende por|como se define) (?!lo que\b)(el |la |un |una |los |las |unos |unas )?\S/;
const PROCEDIMIENTO_ANOMALIA_RE = /^(como se (corrige|arregla|soluciona)|como (corregir|arreglar|solucionar|evitar))\b/;

// ¿La pregunta pide explicar una anomalía? Dispara con la palabra
// ("anomalía", "error", "aviso", "advertencia", "marcada"), con
// "qué le pasa" o con "explica / por qué" sobre una fila. "¿qué
// errores hay en esta sesión?" dispara pero no nombra ninguna fila:
// el tutor pregunta cuál, no lista los hallazgos de toda la sesión
// (eso sería ampliar el alcance sin decirlo).
export function esPreguntaAnomalia(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  if (DEFINICION_ANOMALIA_RE.test(normalizado)) return false;
  if (PROCEDIMIENTO_ANOMALIA_RE.test(normalizado)) return false;
  const conEspacios = ` ${normalizado} `;
  if (/\banomali\w*\b/.test(normalizado)) return true;
  if (/\berror(es)?\b/.test(normalizado)) return true;
  if (/\bavisos?\b/.test(normalizado) || conEspacios.includes(" advertencia ")) return true;
  if (/\bmarcad\w*\b/.test(normalizado)) return true;
  if (
    conEspacios.includes(" que le pasa ") ||
    conEspacios.includes(" que tiene de malo ") ||
    conEspacios.includes(" que esta mal ")
  ) {
    return true;
  }
  if (/^(explica|explicame)\b/.test(normalizado)) {
    return (
      /\banomali\w*\b/.test(normalizado) ||
      /\berror(es)?\b/.test(normalizado) ||
      /\bavisos?\b/.test(normalizado) ||
      /\bmarcad\w*\b/.test(normalizado) ||
      /\b(esta|este|esto)\b/.test(normalizado) ||
      /\bv[1-8]\b/.test(normalizado) ||
      conEspacios.includes(" por que ")
    );
  }
  if (conEspacios.includes(" por que ")) {
    return (
      /\b(esta|este|esto)\b/.test(normalizado) ||
      /\bmarcad\w*\b/.test(normalizado) ||
      /\berror(es)?\b/.test(normalizado) ||
      /\bavisos?\b/.test(normalizado) ||
      /\banomali\w*\b/.test(normalizado) ||
      /\b(fila|operacion|documento|factura|complemento)\b/.test(normalizado)
    );
  }
  return false;
}

// La regla que la pregunta nombra ("explica la V1 de la operación
// 1"), si nombra alguna: los hallazgos se filtran a esa regla
// dentro de la selección. Nombrar solo la regla no es una selección.
export function extraerReglaAnomalia(mensaje) {
  const coincidencia = /\bv([1-8])\b/.exec(normalizarPregunta(mensaje));
  return coincidencia ? `V${coincidencia[1]}` : null;
}

const RANGO_ANOMALIA_RE = /\b(operaciones|documentos|complementos|filas)\s+(\d+)\s+a\s+(\d+)(?:\s+de\s+(registro|detalle))?\b/;
const OPERACION_NUMERO_RE = /\boperacion\s+([A-Za-z]+-\d{4}-\d+[A-Za-z]?)\b/;
const FILA_ANOMALIA_RE = /\bfila\s+(\d+)\s+de\s+(registro|detalle)\b/;
const OPERACION_ID_RE = /\b(?:operacion|pago)\s+(\d+)\b/;
const DOCUMENTO_ID_RE = /\bdocumento\s+(\d+)\b/;
const COMPLEMENTO_ID_RE = /\bcomplemento\s+(\d+)\b/;

// La selección que la pregunta nombra, si nombra alguna: primero
// las referencias explícitas a fila o rango (la operación por su
// número visible se mira antes que la factura, porque "OP-2026-009"
// también casa con el patrón serie-folio), y luego la factura. Sin
// referencia no hay selección que explicar.
export function extraerSeleccionAnomalia(mensaje) {
  const normalizado = normalizarPregunta(mensaje);
  const rango = RANGO_ANOMALIA_RE.exec(normalizado);
  if (rango) {
    let tabla = rango[1];
    if (tabla === "filas") {
      if (rango[4] === "registro") tabla = "operaciones";
      else if (rango[4] === "detalle") tabla = "documentos";
      else return null;
    }
    const desde = Math.min(Number(rango[2]), Number(rango[3]));
    const hasta = Math.max(Number(rango[2]), Number(rango[3]));
    return { tipo: "filas", tabla, desde, hasta };
  }
  const numero = OPERACION_NUMERO_RE.exec(normalizado);
  if (numero) return { tipo: "operacion-numero", numOperacion: numero[1].toUpperCase() };
  const fila = FILA_ANOMALIA_RE.exec(normalizado);
  if (fila) {
    return {
      tipo: "filas",
      tabla: fila[2] === "registro" ? "operaciones" : "documentos",
      desde: Number(fila[1]),
      hasta: Number(fila[1]),
    };
  }
  const operacion = OPERACION_ID_RE.exec(normalizado);
  if (operacion) {
    return { tipo: "filas", tabla: "operaciones", desde: Number(operacion[1]), hasta: Number(operacion[1]) };
  }
  const documento = DOCUMENTO_ID_RE.exec(normalizado);
  if (documento) {
    return { tipo: "filas", tabla: "documentos", desde: Number(documento[1]), hasta: Number(documento[1]) };
  }
  const complemento = COMPLEMENTO_ID_RE.exec(normalizado);
  if (complemento) {
    return { tipo: "filas", tabla: "complementos", desde: Number(complemento[1]), hasta: Number(complemento[1]) };
  }
  const referencia = extraerReferenciaFactura(mensaje);
  if (referencia) return { tipo: "factura", referencia };
  return null;
}

// Cómo se nombra la selección en la respuesta, con su artículo
// ("la operación 1 de Registro", "las operaciones 3 a 5 de
// Registro", "la factura A-1002", "el documento 1 de Detalle").
export function descripcionSeleccion(seleccion) {
  if (!seleccion || typeof seleccion !== "object") return "la fila";
  if (seleccion.tipo === "factura") return `la factura ${seleccion.referencia?.texto ?? "?"}`;
  if (seleccion.tipo === "operacion-numero") return `la operación ${seleccion.numOperacion}`;
  if (seleccion.tipo === "filas") {
    const { tabla, desde, hasta } = seleccion;
    if (tabla === "operaciones") {
      return desde === hasta
        ? `la operación ${desde} de Registro`
        : `las operaciones ${desde} a ${hasta} de Registro`;
    }
    if (tabla === "documentos") {
      return desde === hasta
        ? `el documento ${desde} de Detalle`
        : `los documentos ${desde} a ${hasta} de Detalle`;
    }
    return desde === hasta
      ? `el complemento ${desde}`
      : `los complementos ${desde} a ${hasta}`;
  }
  return "la fila";
}

function capitalizar(texto) {
  return texto ? texto[0].toUpperCase() + texto.slice(1) : texto;
}

function esSeleccionPlural(seleccion) {
  return seleccion?.tipo === "filas" && seleccion.desde !== seleccion.hasta;
}

// Las filas de la selección, con sus filas enlazadas, como claves
// "tabla:id": el documento con su operación y su complemento; la
// operación con sus documentos y su complemento; el complemento con
// sus operaciones y sus documentos. Una fila nombrada que no está en
// el contexto no aporta ninguna clave: la selección no existe en la
// sesión.
export function filasDeSeleccion(contexto, seleccion) {
  exigirContexto(contexto);
  const claves = new Set();
  if (!seleccion || typeof seleccion !== "object") return claves;
  const operacionesPorId = new Map(contexto.operaciones.map((fila) => [fila?.id, fila]));
  const documentosPorId = new Map(contexto.documentos.map((fila) => [fila?.id, fila]));
  const complementosPorId = new Map(contexto.complementos.map((fila) => [fila?.id, fila]));
  const operacionesPorComplemento = new Map();
  for (const operacion of contexto.operaciones) {
    if (operacion?.complementoId == null) continue;
    if (!operacionesPorComplemento.has(operacion.complementoId)) {
      operacionesPorComplemento.set(operacion.complementoId, []);
    }
    operacionesPorComplemento.get(operacion.complementoId).push(operacion);
  }
  const agregarOperacion = (id) => {
    const operacion = operacionesPorId.get(id);
    if (!operacion) return;
    claves.add(`operaciones:${id}`);
    for (const documentoId of operacion.documentoIds ?? []) {
      claves.add(`documentos:${documentoId}`);
    }
    if (operacion.complementoId != null) claves.add(`complementos:${operacion.complementoId}`);
  };
  const agregarDocumento = (id) => {
    const documento = documentosPorId.get(id);
    if (!documento) return;
    claves.add(`documentos:${id}`);
    if (documento.operacionId != null) agregarOperacion(documento.operacionId);
  };
  const agregarComplemento = (id) => {
    if (!complementosPorId.has(id)) return;
    claves.add(`complementos:${id}`);
    for (const operacion of operacionesPorComplemento.get(id) ?? []) {
      agregarOperacion(operacion.id);
    }
  };
  if (seleccion.tipo === "factura") {
    for (const { documento, operacion, complemento } of buscarFacturasEnContexto(contexto, seleccion.referencia)) {
      if (documento) agregarDocumento(documento.id);
      if (operacion) agregarOperacion(operacion.id);
      if (complemento) agregarComplemento(complemento.id);
    }
    return claves;
  }
  if (seleccion.tipo === "operacion-numero") {
    const operacion = contexto.operaciones.find(
      (fila) =>
        typeof fila?.numOperacion === "string" &&
        fila.numOperacion.toUpperCase() === String(seleccion.numOperacion).toUpperCase(),
    );
    if (operacion) agregarOperacion(operacion.id);
    return claves;
  }
  if (seleccion.tipo === "filas") {
    for (let id = seleccion.desde; id <= seleccion.hasta; id += 1) {
      if (seleccion.tabla === "operaciones") agregarOperacion(id);
      else if (seleccion.tabla === "documentos") agregarDocumento(id);
      else if (seleccion.tabla === "complementos") agregarComplemento(id);
    }
    return claves;
  }
  return claves;
}

// Los hallazgos de la selección, en el orden en que los produce
// `analizarPagos` (reglas V1–V8, y dentro de cada regla fallos y
// luego avisos): el mismo orden en que el panel presenta las
// validaciones. Con `regla`, solo los de esa regla. Un hallazgo sin
// fila no pertenece a ninguna selección.
export function hallazgosDeSeleccion(contexto, seleccion, regla = null) {
  exigirContexto(contexto);
  if (!Array.isArray(contexto.hallazgos)) {
    throw new TypeError(
      "hallazgosDeSeleccion espera un contexto de Pagos con sus hallazgos (buildNoraPagosContext con hallazgos: true).",
    );
  }
  const claves = filasDeSeleccion(contexto, seleccion);
  return contexto.hallazgos.filter((hallazgo) => {
    if (regla && hallazgo?.regla !== regla) return false;
    if (!hallazgo?.fila) return false;
    return claves.has(`${hallazgo.fila.tabla}:${hallazgo.fila.id}`);
  });
}

// El encabezado de la respuesta: la selección, cuántos hallazgos
// tiene (y de qué regla, si se pidió una) y la sesión activa.
export function encabezadoAnomalia(seleccion, cantidad, { rfc = "", sesion = "", regla = null } = {}) {
  const descripcion = capitalizar(descripcionSeleccion(seleccion));
  const conteo = cantidad === 1 ? "1 hallazgo" : `${cantidad} hallazgos`;
  const deRegla = regla ? ` de ${regla}` : "";
  const donde = rfc && sesion
    ? `en la sesión «${sesion}» del RFC ${rfc}`
    : "en la sesión activa de Pagos 2.0";
  return `${descripcion} — ${conteo}${deRegla} ${donde}:`;
}

// La respuesta cuando la selección no tiene ningún hallazgo: el
// vacío se responde como vacío, sin ir a buscar anomalías a otra
// parte de la sesión.
export function respuestaSinAnomaliasSeleccion(seleccion, { rfc = "", sesion = "" } = {}) {
  const descripcion = capitalizar(descripcionSeleccion(seleccion));
  const verbo = esSeleccionPlural(seleccion) ? "no tienen" : "no tiene";
  const donde = rfc && sesion
    ? `en la sesión «${sesion}» del RFC ${rfc}`
    : "en la sesión activa de Pagos 2.0";
  return `${descripcion} ${verbo} anomalías ${donde}.`;
}

// La respuesta cuando la fila nombrada no está en la sesión: como
// la de fuera de alcance del Paso 4, pero con la fila nombrada (no
// siempre es una factura).
export function respuestaSeleccionFueraDeAlcance(seleccion, { rfc = "", sesion = "" } = {}) {
  const descripcion = capitalizar(descripcionSeleccion(seleccion));
  const verbo = esSeleccionPlural(seleccion) ? "no están" : "no está";
  const donde = rfc && sesion
    ? `en la sesión «${sesion}» del RFC ${rfc}`
    : "en la sesión activa de Pagos 2.0";
  return `${descripcion} ${verbo} ${donde}.`;
}

// La respuesta cuando la pregunta es por una anomalía pero no nombra
// ninguna fila: Nora pregunta cuál revisar, no adivina.
export function respuestaSinSeleccionAnomalia() {
  return "Dime qué fila revisar: la factura (por ejemplo A-1002), la operación de Registro (por ejemplo la operación 1) o el documento de Detalle (por ejemplo el documento 1).";
}
