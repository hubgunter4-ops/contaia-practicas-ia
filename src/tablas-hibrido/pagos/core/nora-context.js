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
