// C1 — Funciones de creación de Nora: artefactos contables bajo
// demanda, dentro del Creador de Pagos 2.0 real.
//
// El usuario las pide desde Nora (prompt) o desde una acción de las
// tablas; Nora/tablas CREAN el artefacto como propuesta estructurada
// con vista previa (como las propuestas G3: Aplicar/Descartar,
// deshacer), nunca se impone sin aceptación explícita.
//
// A BASE DE LAS HERRAMIENTAS QUE INTEGRA CONTAIA (precisión de
// Manuel): cada función se construye sobre los datos y flujos de las
// 11 herramientas — nada de datos inventados ni de fuentes externas
// a las herramientas. Las tablas oficiales del SAT solo aportan los
// parámetros (agrupadores, tarifas, tasas) con su fuente y vigencia
// verificadas. En concreto:
// - Catálogo de cuentas y esquemas de mayor: de las cuentas y
//   asientos del Libro diario / Pólizas (catálogo de Pólizas +
//   libro diario de la sesión).
// - Naturaleza de las cuentas: del mismo catálogo.
// - Tablas dinámicas: resumen de movimientos de Conciliación,
//   Libro diario, Nómina y DIOT (los estados guardados que cada
//   herramienta expone; Nómina no guarda estado: se marca como no
//   disponible, no se inventa).
// - Retenciones e impuestos: de Nómina (ISR, tablas ya verificadas
//   en `src/payroll/tables.js`) y DIOT/CFDI (IVA).
//
// Módulo puro: sin DOM y sin estado global, como
// `nora-propuestas.js` (G3). Todo lo que necesita lo recibe
// explícito (datos de las herramientas, parámetros oficiales). La
// isla (`workspace.js`) lo cablea al panel de Nora, carga los estados
// guardados de las demás herramientas y persiste los artefactos
// aplicados por las rutas de borrador existentes; este módulo nunca
// toca el estado.
//
// Artefacto: `{ id, creadorId, titulo, descripcion, columnas,
// filas, totales, fuente, vigencia, origen, creadoEn }`.
// - `columnas`: `[{ clave, etiqueta }]`; `filas`: arrays de celdas
//   (texto o número) alineadas con `columnas`.
// - `fuente`: la tabla oficial o herramienta que parametriza el
//   artefacto, con su vigencia (`vigencia`).
// - `origen`: las herramientas de ContaIA de las que salen los
//   datos (p. ej. "Pólizas · Libro diario").
// - El contenido queda congelado al aplicar (lo aprobado en la vista
//   previa); se guarda saneado en el borrador por las rutas que ya
//   existen, con tope de filas.

import { dineroPropuesta } from "./nora-propuestas.js";

// Los 6 creadores, en el orden en que Manuel los pidió.
// `requiereCarga` dice si necesita una carga de Pagos lista en la
// sesión activa; los de solo parámetros o catálogo no la necesitan.
// `fuentes` nombra las herramientas de ContaIA que alimentan cada
// función (lo que el panel muestra como origen).
export const CREADORES_NORA = Object.freeze([
  Object.freeze({
    id: "catalogo",
    titulo: "Catálogo de cuentas",
    descripcion: "Lista ordenada y codificada de las cuentas de la empresa, alineada con los agrupadores del SAT para la contabilidad electrónica.",
    requiereCarga: false,
    fuentes: "Pólizas · Libro diario",
  }),
  Object.freeze({
    id: "mayor",
    titulo: "Esquemas de mayor (cuentas T)",
    descripcion: "Aumentos y disminuciones de cada cuenta con el Debe a la izquierda y el Haber a la derecha.",
    requiereCarga: true,
    fuentes: "Libro diario · Pólizas",
  }),
  Object.freeze({
    id: "naturaleza",
    titulo: "Naturaleza de las cuentas",
    descripcion: "Si cada cuenta aumenta o disminuye con un cargo o un abono.",
    requiereCarga: false,
    fuentes: "Pólizas · Libro diario",
  }),
  Object.freeze({
    id: "depreciacion",
    titulo: "Depreciación y amortización",
    descripcion: "Distribución del costo de activos fijos e intangibles a lo largo de su vida útil, con las tasas de la LISR.",
    requiereCarga: false,
    fuentes: "Libro diario",
  }),
  Object.freeze({
    id: "dinamica",
    titulo: "Tabla dinámica",
    descripcion: "Resumen, filtro y análisis de los movimientos de la sesión por cuenta, fuente, mes o forma de pago.",
    requiereCarga: true,
    fuentes: "Conciliación · Libro diario · Nómina · DIOT",
  }),
  Object.freeze({
    id: "retenciones",
    titulo: "Retenciones e impuestos",
    descripcion: "Tablas oficiales de ISR e IVA para deducciones, pagos provisionales y retenciones.",
    requiereCarga: false,
    fuentes: "Nómina · DIOT · CFDI",
  }),
]);

export function creadorNoraPorId(id) {
  return CREADORES_NORA.find((creador) => creador.id === id) ?? null;
}

// Topes del artefacto guardado en el borrador: el borrador tiene
// tope de 256 KB en la ruta; un artefacto no lo acerca.
export const ARTEFACTOS_MAX = 50;
export const ARTEFACTO_MAX_FILAS = 200;
export const ARTEFACTO_MAX_COLUMNAS = 12;
export const ARTEFACTO_MAX_TEXTO = 200;

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function sanearCelda(valor) {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (valor === null || valor === undefined) return "";
  return String(valor).slice(0, ARTEFACTO_MAX_TEXTO);
}

function sanearColumnas(columnas) {
  if (!Array.isArray(columnas)) return [];
  return columnas.slice(0, ARTEFACTO_MAX_COLUMNAS).map((columna, indice) => ({
    clave: typeof columna?.clave === "string" && columna.clave ? columna.clave.slice(0, 40) : `col${indice + 1}`,
    etiqueta: typeof columna?.etiqueta === "string" && columna.etiqueta ? columna.etiqueta.slice(0, ARTEFACTO_MAX_TEXTO) : `Columna ${indice + 1}`,
    // Tipo de celda para el formato en la vista: "dinero" (moneda),
    // "numero" (conteo) o "texto". Sin tipo, texto.
    tipo: columna?.tipo === "dinero" || columna?.tipo === "numero" ? columna.tipo : "texto",
  }));
}

// Sanea UN artefacto completo (contenido congelado al aplicar) para
// guardarlo en el borrador por las rutas existentes. Un artefacto
// viejo o manipulado, sin columnas ni filas válidas, se descarta.
export function sanearArtefacto(artefacto) {
  if (!esObjetoPlano(artefacto)) return null;
  const creador = creadorNoraPorId(artefacto.creadorId);
  if (!creador) return null;
  const columnas = sanearColumnas(artefacto.columnas);
  if (!columnas.length) return null;
  const filas = (Array.isArray(artefacto.filas) ? artefacto.filas : [])
    .slice(0, ARTEFACTO_MAX_FILAS)
    .filter((fila) => Array.isArray(fila))
    .map((fila) => columnas.map((_, indice) => sanearCelda(fila[indice])));
  return {
    id: typeof artefacto.id === "string" && artefacto.id ? artefacto.id.slice(0, 80) : `art-${artefacto.creadorId}`,
    creadorId: creador.id,
    titulo: typeof artefacto.titulo === "string" && artefacto.titulo ? artefacto.titulo.slice(0, ARTEFACTO_MAX_TEXTO) : creador.titulo,
    descripcion: typeof artefacto.descripcion === "string" ? artefacto.descripcion.slice(0, 400) : "",
    columnas,
    filas,
    totales: esObjetoPlano(artefacto.totales) ? artefacto.totales : null,
    fuente: typeof artefacto.fuente === "string" ? artefacto.fuente.slice(0, ARTEFACTO_MAX_TEXTO) : "",
    vigencia: typeof artefacto.vigencia === "string" ? artefacto.vigencia.slice(0, 80) : "",
    origen: typeof artefacto.origen === "string" ? artefacto.origen.slice(0, ARTEFACTO_MAX_TEXTO) : "",
    creadoEn: typeof artefacto.creadoEn === "string" ? artefacto.creadoEn.slice(0, 40) : "",
  };
}

// Sanea la lista de artefactos creados del borrador: solo
// artefactos válidos, sin duplicar ids, con tope.
export function sanearArtefactosCreados(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  const out = [];
  for (const artefacto of lista) {
    const saneado = sanearArtefacto(artefacto);
    if (!saneado || vistos.has(saneado.id)) continue;
    vistos.add(saneado.id);
    out.push(saneado);
    if (out.length >= ARTEFACTOS_MAX) break;
  }
  return out;
}

let secuenciaArtefacto = 0;

// Construye un artefacto con su id único y su marca de creación.
// `filas` y `columnas` llegan ya calculadas por el creador.
export function construirArtefacto({ creadorId, titulo, descripcion = "", columnas = [], filas = [], totales = null, fuente = "", vigencia = "", origen = "" } = {}) {
  const creador = creadorNoraPorId(creadorId);
  if (!creador) throw new TypeError(`creador de Nora desconocido: ${String(creadorId)}`);
  secuenciaArtefacto += 1;
  const artefacto = {
    id: `art-${creadorId}-${secuenciaArtefacto}`,
    creadorId: creador.id,
    titulo: titulo || creador.titulo,
    descripcion,
    columnas: sanearColumnas(columnas),
    filas: (Array.isArray(filas) ? filas : []).slice(0, ARTEFACTO_MAX_FILAS),
    totales: esObjetoPlano(totales) ? totales : null,
    fuente,
    vigencia,
    origen: origen || creador.fuentes,
    creadoEn: new Date().toISOString(),
  };
  return artefacto;
}

let secuenciaPropuestaArtefacto = 0;

// La propuesta estructurada del artefacto, en el mismo estado que
// las propuestas G3 (`tablasHibridoState.propuestaRejilla`): la
// vista previa es la tabla del artefacto y Aplicar guarda el
// artefacto (congelado) en `artefactosCreados`; Descartar no guarda
// nada; tras aplicar, "Deshacer esta propuesta" retira el artefacto
// creado. `accionable` es true siempre que el artefacto tenga
// columnas: sin contenido no hay nada que aplicar.
export function crearPropuestaArtefacto({ artefacto } = {}) {
  const saneado = sanearArtefacto(artefacto);
  if (!saneado) return null;
  secuenciaPropuestaArtefacto += 1;
  return {
    id: `prop-artefacto-${saneado.creadorId}-${secuenciaPropuestaArtefacto}`,
    tipo: "artefacto",
    titulo: saneado.titulo,
    descripcion: saneado.descripcion,
    ambito: null,
    celdas: [],
    pins: [],
    marcasAgregar: [],
    hallazgos: [],
    filas: [],
    artefacto: saneado,
    accionable: true,
    estado: "pendiente",
    etiquetaPila: "",
  };
}

// ---------- Detección por prompt ----------------------------------------

// El usuario pide la creación en texto libre ("crea el catálogo de
// cuentas", "hazme una tabla dinámica por forma de pago"). La
// detección exige el verbo crear/generar/armar/hacer + el sustantivo
// de la función: un "¿qué es el ISR?" o "calcula el IVA de $1,000"
// no es una creación y sigue su ruta (tema o calculadora). Sin
// acentos, como `detectIntent` del tutor local.
function normalizarTexto(texto) {
  return String(texto ?? "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:()"]/g, " ")
    .replace(/\s+/g, " ").trim();
}

const VERBOS_CREAR = ["crea", "crear", "genera", "generar", "arma", "armar", "haz", "hacer", "prepara", "preparar", "construye", "construir"];

const CLAVES_CREACION = Object.freeze([
  Object.freeze({ id: "catalogo", claves: ["catalogo de cuentas", "catalogo cuentas", "catalogo contable"] }),
  Object.freeze({ id: "mayor", claves: ["esquema de mayor", "esquemas de mayor", "cuenta t", "cuentas t", "cuentas de mayor", "mayor contable"] }),
  Object.freeze({ id: "naturaleza", claves: ["naturaleza de las cuentas", "naturaleza de cuentas", "naturaleza cuentas"] }),
  Object.freeze({ id: "depreciacion", claves: ["depreciacion", "amortizacion", "tabla de depreciacion", "tabla de amortizacion"] }),
  Object.freeze({ id: "dinamica", claves: ["tabla dinamica", "tablas dinamicas", "tabla pivot", "tabla dinamica por"] }),
  Object.freeze({ id: "retenciones", claves: ["tabla de retenciones", "retenciones e impuestos", "tabla de isr", "tabla de iva", "tabla isr", "tabla iva"] }),
]);

// Devuelve el id del creador pedido en texto libre, o null. Solo
// cuenta cuando el mensaje trae un verbo de creación Y el sustantivo
// de una función.
export function detectarCreacionNora(texto) {
  const normalizado = normalizarTexto(texto);
  if (!normalizado) return null;
  const tieneVerbo = VERBOS_CREAR.some((verbo) => normalizado.includes(verbo));
  if (!tieneVerbo) return null;
  for (const { id, claves } of CLAVES_CREACION) {
    if (claves.some((clave) => normalizado.includes(clave))) return id;
  }
  return null;
}

// ---------- Catálogo de cuentas (C1) ------------------------------------

// El catálogo se escribe A BASE DE LAS HERRAMIENTAS: las cuentas del
// catálogo de Pólizas (`DEFAULT_JOURNAL_ACCOUNTS` + las que el usuario
// agregó en el estado guardado de Pólizas) UNIDAS con las cuentas que
// usa el libro diario de la sesión (la derivación local de Pagos y,
// cuando se lee, el estado guardado de Libro diario). Cada cuenta
// lleva su agrupador del SAT (parámetro oficial, verificado, con su
// vigencia): el agrupador se resuelve POR NOMBRE normalizado contra
// el mapa verificado — NUNCA por el prefijo del código de Pólizas,
// que es numeración interna de ContaIA y no es un código SAT
// (101-BANCO es Bancos, pero en el SAT 101 es Caja y Bancos es 102;
// 501-GASTOS es Gastos operativos, pero en el SAT 501 es Costo de
// venta y/o servicio). Una cuenta sin agrupador verificable se lista
// con agrupador "" y la nota lo dice: no se inventa un código SAT.
// La naturaleza NO la publica el Anexo 24: se toma del catálogo de
// Pólizas (cada cuenta la trae) y, para cuentas solo del libro, del
// mapa (por rubro contable).
//
// `catalogoDiario`: cuentas de Pólizas `[{ accountId, codeText,
// name, nature, active, imputable }]`.
// `cuentasLibro`: nombres de cuenta del libro diario de la sesión
// (strings, p. ej. "Bancos", "Clientes").
// `agrupadores`: `{ porNombre, fuente, vigencia }` (ver
// `datos/agrupadores-sat.js`, MAPA_CUENTAS_SAT).
export function crearCatalogoCuentas({ catalogoDiario = [], cuentasLibro = [], agrupadores = null } = {}) {
  const porNombre = agrupadores?.porNombre ?? {};
  const cuentas = new Map();
  const normalizarNombre = (nombre) => normalizarTexto(nombre ?? "");

  for (const cuenta of (Array.isArray(catalogoDiario) ? catalogoDiario : [])) {
    if (!cuenta || typeof cuenta.name !== "string" || !cuenta.name.trim()) continue;
    if (cuenta.active === false || cuenta.imputable === false) continue;
    const codigo = typeof cuenta.codeText === "string" && cuenta.codeText ? cuenta.codeText : (typeof cuenta.accountId === "string" ? cuenta.accountId : "");
    const clave = codigo || normalizarNombre(cuenta.name);
    if (cuentas.has(clave)) continue;
    // Resolución POR NOMBRE contra el mapa verificado (ver el
    // comentario de arriba): el prefijo del código de Pólizas no es
    // un código SAT y no se usa para resolver el agrupador.
    const agrupador = porNombre[normalizarNombre(cuenta.name)] ?? null;
    cuentas.set(clave, {
      codigo,
      cuenta: cuenta.name,
      naturaleza: cuenta.nature === "acreedora" ? "acreedora" : "deudora",
      agrupador: agrupador?.agrupador ?? "",
      agrupadorNombre: agrupador?.nombre ?? "",
      origen: "Pólizas",
    });
  }
  for (const nombre of (Array.isArray(cuentasLibro) ? cuentasLibro : [])) {
    if (typeof nombre !== "string" || !nombre.trim()) continue;
    const claveNombre = normalizarNombre(nombre);
    const yaExiste = [...cuentas.values()].some((cuenta) => normalizarNombre(cuenta.cuenta) === claveNombre);
    if (yaExiste) continue;
    const agrupador = porNombre[claveNombre] ?? null;
    cuentas.set(`libro:${claveNombre}`, {
      codigo: "",
      cuenta: nombre.trim(),
      naturaleza: agrupador?.naturaleza ?? "deudora",
      agrupador: agrupador?.agrupador ?? "",
      agrupadorNombre: agrupador?.nombre ?? "",
      origen: "Libro diario",
    });
  }
  const filas = [...cuentas.values()]
    .sort((a, b) => (a.codigo || "~~~").localeCompare(b.codigo || "~~~", "es") || a.cuenta.localeCompare(b.cuenta, "es"))
    .map((cuenta) => [
      cuenta.codigo || "—",
      cuenta.cuenta,
      cuenta.naturaleza === "acreedora" ? "Acreedora" : "Deudora",
      cuenta.agrupador || "sin agrupador verificado",
      cuenta.agrupadorNombre || "—",
      cuenta.origen,
    ]);
  const sinAgrupador = [...cuentas.values()].filter((cuenta) => !cuenta.agrupador).length;
  return construirArtefacto({
    creadorId: "catalogo",
    titulo: "Catálogo de cuentas",
    descripcion: filas.length
      ? `${filas.length} cuenta${filas.length === 1 ? "" : "s"} del catálogo de Pólizas y del libro diario de la sesión, con su naturaleza y su agrupador del SAT.${sinAgrupador ? ` ${sinAgrupador} sin agrupador verificado: no se inventó ningún código SAT.` : ""}`
      : "No hay cuentas en el catálogo de Pólizas ni en el libro diario de la sesión: el catálogo queda vacío, sin cuentas inventadas.",
    columnas: [
      { clave: "codigo", etiqueta: "Código", tipo: "texto" },
      { clave: "cuenta", etiqueta: "Cuenta", tipo: "texto" },
      { clave: "naturaleza", etiqueta: "Naturaleza", tipo: "texto" },
      { clave: "agrupador", etiqueta: "Agrupador SAT", tipo: "texto" },
      { clave: "agrupadorNombre", etiqueta: "Nombre del agrupador", tipo: "texto" },
      { clave: "origen", etiqueta: "Origen", tipo: "texto" },
    ],
    filas,
    fuente: agrupadores?.fuente ?? "",
    vigencia: agrupadores?.vigencia ?? "",
    origen: "Pólizas · Libro diario",
  });
}

// ---------- Tabla dinámica (C4, marco) ----------------------------------

// La tabla dinámica resume movimientos de las herramientas: cada
// movimiento llega normalizado como `{ fuente, grupo, debe, haber,
// monto }` (la isla normaliza cada herramienta a esa forma: Pagos
// aporta sus operaciones, Libro diario sus asientos, Conciliación
// sus movimientos y DIOT sus renglones; Nómina no guarda estado y no
// aporta movimientos). `agruparPor` es la clave de agrupación
// ("fuente" | "grupo" | "mes"); el resto de campos numéricos se
// suman. Sin movimientos, la tabla queda vacía con su motivo.
export function crearTablaDinamica({ movimientos = [], agruparPor = "fuente" } = {}) {
  const grupos = new Map();
  for (const movimiento of (Array.isArray(movimientos) ? movimientos : [])) {
    if (!esObjetoPlano(movimiento)) continue;
    const clave = agruparPor === "mes"
      ? String(movimiento.mes ?? movimiento.grupo ?? "sin mes")
      : String(movimiento[agruparPor] ?? movimiento.grupo ?? "sin grupo");
    const actual = grupos.get(clave) ?? { grupo: clave, movimientos: 0, debe: 0, haber: 0, monto: 0 };
    actual.movimientos += 1;
    if (typeof movimiento.debe === "number" && Number.isFinite(movimiento.debe)) actual.debe += movimiento.debe;
    if (typeof movimiento.haber === "number" && Number.isFinite(movimiento.haber)) actual.haber += movimiento.haber;
    if (typeof movimiento.monto === "number" && Number.isFinite(movimiento.monto)) actual.monto += movimiento.monto;
    grupos.set(clave, actual);
  }
  const filas = [...grupos.values()]
    .sort((a, b) => b.monto - a.monto || b.debe + b.haber - (a.debe + a.haber) || a.grupo.localeCompare(b.grupo, "es"))
    .map((grupo) => [grupo.grupo, grupo.movimientos, grupo.debe, grupo.haber, grupo.monto]);
  const totales = {
    movimientos: filas.reduce((suma, fila) => suma + fila[1], 0),
    debe: filas.reduce((suma, fila) => suma + fila[2], 0),
    haber: filas.reduce((suma, fila) => suma + fila[3], 0),
    monto: filas.reduce((suma, fila) => suma + fila[4], 0),
  };
  return construirArtefacto({
    creadorId: "dinamica",
    titulo: "Tabla dinámica",
    descripcion: filas.length
      ? `${totales.movimientos} movimiento${totales.movimientos === 1 ? "" : "s"} de las herramientas, agrupados por ${agruparPor}.`
      : "No hay movimientos en las herramientas para resumir: la tabla queda vacía, sin movimientos inventados.",
    columnas: [
      { clave: "grupo", etiqueta: agruparPor === "mes" ? "Mes" : agruparPor === "grupo" ? "Grupo" : "Fuente", tipo: "texto" },
      { clave: "movimientos", etiqueta: "Movimientos", tipo: "numero" },
      { clave: "debe", etiqueta: "Debe", tipo: "dinero" },
      { clave: "haber", etiqueta: "Haber", tipo: "dinero" },
      { clave: "monto", etiqueta: "Monto", tipo: "dinero" },
    ],
    filas,
    totales,
    fuente: "",
    vigencia: "",
    origen: "Conciliación · Libro diario · Nómina · DIOT",
  });
}

// C2 — Esquemas de mayor (cuentas "T"): una fila por cuenta con sus
// aumentos y disminuciones — el Debe a la izquierda y el Haber a la
// derecha, como la cuenta T — y su saldo. A BASE DEL LIBRO DIARIO de
// la sesión (la derivación local de Pagos; las cuentas sin
// movimientos no aparecen: el mayor registra movimientos, no el
// catálogo). `asientos`: filas del libro `{ cuenta, debe, haber }`
// (los importes null valen 0). El saldo es el lado que manda en la
// cuenta T (Debe mayor → saldo deudor, Haber mayor → saldo
// acreedor); `naturaleza` se resuelve por nombre contra el mapa
// verificado (por rubro contable) o, sin él, por defecto deudora con
// la nota en la descripción. Sin asientos, la tabla queda vacía con
// su motivo.
export function crearEsquemaMayor({ asientos = [], agrupadores = null } = {}) {
  const porNombre = agrupadores?.porNombre ?? {};
  const cuentas = new Map();
  for (const asiento of (Array.isArray(asientos) ? asientos : [])) {
    if (!asiento || typeof asiento.cuenta !== "string" || !asiento.cuenta.trim()) continue;
    const debe = typeof asiento.debe === "number" && Number.isFinite(asiento.debe) ? asiento.debe : 0;
    const haber = typeof asiento.haber === "number" && Number.isFinite(asiento.haber) ? asiento.haber : 0;
    const actual = cuentas.get(asiento.cuenta) ?? { cuenta: asiento.cuenta, movimientos: 0, debe: 0, haber: 0 };
    actual.movimientos += 1;
    actual.debe += debe;
    actual.haber += haber;
    cuentas.set(asiento.cuenta, actual);
  }
  const filas = [...cuentas.values()]
    .sort((a, b) => a.cuenta.localeCompare(b.cuenta, "es"))
    .map((cuenta) => {
      const mapeo = porNombre[normalizarTexto(cuenta.cuenta)] ?? null;
      const naturaleza = mapeo?.naturaleza ?? "deudora";
      // El saldo es el lado que manda en la cuenta T: si el Debe es
      // mayor, saldo deudor; si el Haber es mayor, saldo acreedor
      // (una cuenta deudora como Clientes puede quedar con saldo
      // acreedor cuando los abonos superan los cargos, como aquí:
      // los pagos reducen lo que deben los clientes). En cero, sin
      // lado.
      const saldoTipo = cuenta.debe > cuenta.haber ? "Deudor" : cuenta.haber > cuenta.debe ? "Acreedor" : "—";
      const saldo = Math.abs(cuenta.debe - cuenta.haber);
      return [
        cuenta.cuenta,
        naturaleza === "acreedora" ? "Acreedora" : "Deudora",
        cuenta.movimientos,
        cuenta.debe,
        cuenta.haber,
        saldoTipo,
        saldo,
      ];
    });
  const totales = {
    movimientos: filas.reduce((suma, fila) => suma + fila[2], 0),
    debe: filas.reduce((suma, fila) => suma + fila[3], 0),
    haber: filas.reduce((suma, fila) => suma + fila[4], 0),
  };
  return construirArtefacto({
    creadorId: "mayor",
    titulo: "Esquemas de mayor (cuentas T)",
    descripcion: filas.length
      ? `${filas.length} cuenta${filas.length === 1 ? "" : "s"} con movimientos en el libro diario de la sesión, con su Debe, su Haber y su saldo.`
      : "No hay asientos en el libro diario de la sesión: el mayor queda vacío, sin cuentas inventadas.",
    columnas: [
      { clave: "cuenta", etiqueta: "Cuenta", tipo: "texto" },
      { clave: "naturaleza", etiqueta: "Naturaleza", tipo: "texto" },
      { clave: "movimientos", etiqueta: "Movimientos", tipo: "numero" },
      { clave: "debe", etiqueta: "Debe", tipo: "dinero" },
      { clave: "haber", etiqueta: "Haber", tipo: "dinero" },
      { clave: "saldoTipo", etiqueta: "Saldo", tipo: "texto" },
      { clave: "saldo", etiqueta: "Importe del saldo", tipo: "dinero" },
    ],
    filas,
    totales,
    fuente: "",
    vigencia: "",
    origen: "Libro diario · Pólizas",
  });
}

// C2 — Tabla de naturaleza de las cuentas: si cada cuenta aumenta o
// disminuye con un cargo o un abono. A BASE DEL MISMO CATÁLOGO que
// el catálogo de cuentas (Pólizas + libro diario de la sesión): se
// construye sobre `crearCatalogoCuentas` y añade las dos columnas de
// movimiento. Una cuenta deudora aumenta con cargo (Debe) y
// disminuye con abono (Haber); una acreedora, al revés. La
// naturaleza es la del catálogo de Pólizas o, para cuentas solo del
// libro, la del mapa por rubro contable.
export function crearTablaNaturaleza({ catalogoDiario = [], cuentasLibro = [], agrupadores = null } = {}) {
  const catalogo = crearCatalogoCuentas({ catalogoDiario, cuentasLibro, agrupadores });
  const filas = catalogo.filas.map((fila) => {
    const naturaleza = fila[2] === "Acreedora" ? "Acreedora" : "Deudora";
    return [
      fila[0],
      fila[1],
      naturaleza,
      naturaleza === "Acreedora" ? "Abono (Haber)" : "Cargo (Debe)",
      naturaleza === "Acreedora" ? "Cargo (Debe)" : "Abono (Haber)",
      fila[3],
    ];
  });
  return construirArtefacto({
    creadorId: "naturaleza",
    titulo: "Naturaleza de las cuentas",
    descripcion: catalogo.descripcion,
    columnas: [
      { clave: "codigo", etiqueta: "Código", tipo: "texto" },
      { clave: "cuenta", etiqueta: "Cuenta", tipo: "texto" },
      { clave: "naturaleza", etiqueta: "Naturaleza", tipo: "texto" },
      { clave: "aumentaCon", etiqueta: "Aumenta con", tipo: "texto" },
      { clave: "disminuyeCon", etiqueta: "Disminuye con", tipo: "texto" },
      { clave: "agrupador", etiqueta: "Agrupador SAT", tipo: "texto" },
    ],
    filas,
    totales: null,
    fuente: catalogo.fuente,
    vigencia: catalogo.vigencia,
    origen: catalogo.origen,
  });
}

export { dineroPropuesta };
