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
//   herramienta expone; DIOT y Nómina no aportan movimientos:
//   el estado de DIOT solo trae su revisión y Nómina no guarda
//   estado — se marca como no disponible, no se inventa).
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
import { normalizeBankRows } from "../../reconciliation/matching.js";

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
// `notas` es el recuento por fuente que deja el ejecutor (qué aportó
// cada herramienta y qué no pudo aportar): va en la descripción.
export function crearTablaDinamica({ movimientos = [], agruparPor = "fuente", notas = "" } = {}) {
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
  const descripcionBase = filas.length
    ? `${totales.movimientos} movimiento${totales.movimientos === 1 ? "" : "s"} de las herramientas, agrupados por ${agruparPor}.`
    : "No hay movimientos en las herramientas para resumir: la tabla queda vacía, sin movimientos inventados.";
  return construirArtefacto({
    creadorId: "dinamica",
    titulo: "Tabla dinámica",
    descripcion: typeof notas === "string" && notas ? `${descripcionBase} ${notas}` : descripcionBase,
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

// C4 — Movimientos de Conciliación desde su estado guardado: el
// estado guarda las ENTRADAS de la comparación (el extracto ya
// leído `rawRows`, la fila de encabezados, el mapeo de columnas y
// los ajustes), no el resultado. La normalización es la del propio
// módulo de Conciliación (`normalizeBankRows`): el importe se lee
// con su convención de signo y la fecha con su formato; solo se
// resumen las filas que ese módulo considera válidas (`ready`): una
// fila con importe o fecha no válidos se descarta y se cuenta, no se
// inventa. Un abono bancario (dinero que entra, importe positivo)
// aumenta Bancos: va al Debe; un cargo (dinero que sale, importe
// negativo) disminuye Bancos: va al Haber. Sin mapeo de fecha e
// importe no hay lectura posible: `sinMapeo` lo dice y no se cuenta
// ninguna fila como descartada. El mapeo guardado trae los índices
// como texto (valores de los selectores): se convierten a número,
// como hace el propio workspace de Conciliación.
export function movimientosConciliacionDesdeEstado(estado) {
  const vacio = { movimientos: [], validos: 0, descartados: 0, archivo: "", sinMapeo: false };
  if (!esObjetoPlano(estado)) return vacio;
  const archivo = typeof estado.fileName === "string" ? estado.fileName : "";
  const rawRows = Array.isArray(estado.rawRows) ? estado.rawRows : [];
  const headerRow = Number.isInteger(estado.headerRow) && estado.headerRow >= 0 ? estado.headerRow : 0;
  const headers = Array.isArray(rawRows[headerRow]) ? rawRows[headerRow] : [];
  const filas = rawRows.slice(headerRow + 1).filter((fila) => Array.isArray(fila));
  const mapeoGuardado = esObjetoPlano(estado.mapping) ? estado.mapping : {};
  const mapping = Object.fromEntries(Object.entries(mapeoGuardado).map(([clave, valor]) => [clave, valor === "" ? "" : Number(valor)]));
  if (!Number.isInteger(mapping.date) || !Number.isInteger(mapping.amount)) {
    return { ...vacio, archivo, sinMapeo: true };
  }
  const ajustes = esObjetoPlano(estado.settings) ? estado.settings : {};
  const normalizados = normalizeBankRows(filas, headers, mapping, { ...ajustes, firstDataRowNumber: headerRow + 2 });
  const movimientos = [];
  let descartados = 0;
  for (const fila of normalizados) {
    if (fila.status !== "ready" || fila.amountCents === null) { descartados += 1; continue; }
    const importe = fila.amountCents / 100;
    const mes = typeof fila.dateIso === "string" && fila.dateIso ? fila.dateIso.slice(0, 7) : "sin mes";
    movimientos.push({
      fuente: "Conciliación",
      grupo: mes,
      mes,
      debe: importe > 0 ? importe : 0,
      haber: importe < 0 ? -importe : 0,
      monto: Math.abs(importe),
    });
  }
  return { movimientos, validos: movimientos.length, descartados, archivo, sinMapeo: false };
}

// C4 — Resumen de la revisión guardada de DIOT: su estado solo trae
// el contexto (periodo), las fuentes seleccionadas y las
// confirmaciones — NO trae renglones ni importes (las filas se
// derivan del análisis CFDI vigente en cada render). No hay
// movimientos que resumir: el ejecutor solo deja constancia de la
// revisión en la descripción de la dinámica.
export function resumenDiotDesdeEstado(estado) {
  if (!esObjetoPlano(estado)) return null;
  const contexto = esObjetoPlano(estado.context) ? estado.context : {};
  return {
    periodo: typeof contexto.period === "string" ? contexto.period : "",
    fuentes: Array.isArray(estado.selectedSourceIds) ? estado.selectedSourceIds.length : 0,
  };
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

// C3 — Depreciación y amortización: dos modos, una sola función.
//
// MODO TASAS (sin `activos`): la tabla oficial de la LISR — las
// tasas máximas anuales del art. 34 por tipo de bien (26 renglones),
// del art. 35 por actividad (14) y los topes de monto deducible del
// art. 36 (3) — con su fuente y su vigencia (ejercicio 2026). Es la
// que crea el ejecutor: el libro diario no tiene registro de activos
// fijos, así que no hay activos de la sesión de donde armar una
// cédula; la tabla de tasas es el artefacto pedido.
//
// MODO CÉDULA (con `activos` explícitos): cada activo es
// `{ descripcion, costo, tasa?, tipoActivo?, montoDeducible? }` y se
// programa en línea recta, una fila por activo y año: Activo, Año,
// Depreciación anual, Depreciación acumulada, Valor en libros. La
// tasa se toma explícita (decimal, p. ej. 0.30) o se resuelve contra
// la tabla verificada por fracción exacta del art. 34 ("VII") o por
// nombre del bien ("computadora"); sin tasa verificable el activo
// NO se programa y se cuenta en la descripción — no se inventa una
// tasa. `montoDeducible` es la base cuando difiere del costo (p. ej.
// el tope del art. 36 para automóviles): los topes NO se aplican
// solos, porque la fracción no basta para clasificar (la VI cubre
// automóviles, autobuses y camiones, y el tope solo aplica a los
// automóviles); quien conoce la clase del activo pasa la base con
// tope. La deducción anual es `base * tasa`, con el último año por
// diferencia para que la suma cuadre con la base (centavos).
// Los intangibles se amortizan igual cuando traen su tasa explícita
// o su fracción; la LISR no publica una tabla de amortización de
// intangibles como la del art. 34.
//
// `tasas`: `{ art34, art35, topes, meta }` (ver
// `datos/tasas-depreciacion-lisr.js`, LISR arts. 34–36, DOF
// 01-04-2024, vigencia 2026).
function porcentajeMaximo(tasa) {
  const pct = tasa * 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2)}%`;
}

function redondearCentavos(valor) {
  return Math.round(valor * 100) / 100;
}

export function tasaDepreciacionPorFraccion(fraccion, tasas) {
  const clave = String(fraccion ?? "").trim().toUpperCase();
  if (!clave) return null;
  const art34 = tasas?.art34 ?? [];
  const art35 = tasas?.art35 ?? [];
  const fila34 = (Array.isArray(art34) ? art34 : []).find((fila) => String(fila.fraccion ?? "").toUpperCase() === clave);
  if (fila34) return fila34.tasa;
  const fila35 = (Array.isArray(art35) ? art35 : []).find((fila) => String(fila.fraccion ?? "").toUpperCase() === clave);
  return fila35 ? fila35.tasa : null;
}

export function tasaDepreciacionPorBien(nombre, tasas) {
  const clave = normalizarTexto(nombre ?? "");
  if (!clave) return null;
  const art34 = Array.isArray(tasas?.art34) ? tasas.art34 : [];
  const fila = art34.find((fila) => normalizarTexto(fila.bien ?? "").includes(clave));
  return fila ? fila.tasa : null;
}

function resolverTasaActivo(activo, tasas) {
  if (typeof activo.tasa === "number" && Number.isFinite(activo.tasa) && activo.tasa > 0 && activo.tasa <= 1) return activo.tasa;
  if (typeof activo.tipoActivo === "string" && activo.tipoActivo.trim()) {
    const porFraccion = tasaDepreciacionPorFraccion(activo.tipoActivo, tasas);
    if (porFraccion !== null) return porFraccion;
    const porBien = tasaDepreciacionPorBien(activo.tipoActivo, tasas);
    if (porBien !== null) return porBien;
  }
  return null;
}

export function crearTablaDepreciacion({ activos = null, tasas = null } = {}) {
  const art34 = Array.isArray(tasas?.art34) ? tasas.art34 : [];
  const art35 = Array.isArray(tasas?.art35) ? tasas.art35 : [];
  const topes = Array.isArray(tasas?.topes) ? tasas.topes : [];
  const meta = tasas?.meta ?? {};
  const fuente = typeof meta.fuente === "string" ? meta.fuente : "";
  const vigencia = typeof meta.vigencia === "string" ? meta.vigencia : "";
  const listaActivos = Array.isArray(activos) ? activos : [];

  if (!listaActivos.length) {
    const filas = [
      ...art34.map((fila) => ["Art. 34", fila.fraccion, fila.bien, porcentajeMaximo(fila.tasa), ""]),
      ...art35.map((fila) => ["Art. 35", fila.fraccion, fila.actividad, porcentajeMaximo(fila.tasa), ""]),
      ...topes.map((fila) => ["Art. 36", fila.fraccion, fila.concepto, "—", fila.topeMxn]),
    ];
    return construirArtefacto({
      creadorId: "depreciacion",
      titulo: "Depreciación y amortización — tasas LISR",
      descripcion: `${filas.length} renglones de la LISR: tasas máximas del art. 34 por tipo de bien (${art34.length}), del art. 35 por actividad (${art35.length}) y topes del art. 36 (${topes.length}). Los por cientos son máximos autorizados: se puede aplicar un por ciento menor, nunca mayor. Antes de usar para 2027, re-verificar el texto consolidado (decreto DOF 13-11-2026).`,
      columnas: [
        { clave: "articulo", etiqueta: "Artículo", tipo: "texto" },
        { clave: "fraccion", etiqueta: "Fracción", tipo: "texto" },
        { clave: "bien", etiqueta: "Bien o actividad", tipo: "texto" },
        { clave: "tasa", etiqueta: "Tasa máxima anual", tipo: "texto" },
        { clave: "tope", etiqueta: "Tope deducible (MXN)", tipo: "dinero" },
      ],
      filas,
      totales: { renglones: filas.length, articulo34: art34.length, articulo35: art35.length, topes: topes.length },
      fuente,
      vigencia,
      origen: "Libro diario",
    });
  }

  const filas = [];
  let costoTotal = 0;
  let depreciacionPrimerAno = 0;
  let sinTasa = 0;
  let sinCosto = 0;
  for (const activo of listaActivos) {
    if (!esObjetoPlano(activo) || typeof activo.descripcion !== "string" || !activo.descripcion.trim()) { sinCosto += 1; continue; }
    const costo = typeof activo.costo === "number" && Number.isFinite(activo.costo) && activo.costo > 0 ? activo.costo : null;
    if (costo === null) { sinCosto += 1; continue; }
    const tasa = resolverTasaActivo(activo, tasas);
    if (tasa === null) { sinTasa += 1; continue; }
    const base = typeof activo.montoDeducible === "number" && Number.isFinite(activo.montoDeducible) && activo.montoDeducible > 0 && activo.montoDeducible <= costo
      ? activo.montoDeducible
      : costo;
    const anos = Math.ceil(1 / tasa);
    let acumulada = 0;
    for (let ano = 1; ano <= anos; ano += 1) {
      const anual = ano === anos ? redondearCentavos(base - acumulada) : redondearCentavos(base * tasa);
      acumulada = redondearCentavos(acumulada + anual);
      if (ano === 1) depreciacionPrimerAno = redondearCentavos(depreciacionPrimerAno + anual);
      filas.push([activo.descripcion.trim(), ano, anual, acumulada, redondearCentavos(base - acumulada)]);
    }
    costoTotal = redondearCentavos(costoTotal + base);
  }
  const notaSinTasa = sinTasa ? ` ${sinTasa} activo${sinTasa === 1 ? "" : "s"} sin tasa verificada en la LISR no se program${sinTasa === 1 ? "ó" : "aron"}: no se inventó ninguna tasa.` : "";
  const notaSinCosto = sinCosto ? ` ${sinCosto} activo${sinCosto === 1 ? "" : "s"} sin costo válido no se program${sinCosto === 1 ? "ó" : "aron"}.` : "";
  return construirArtefacto({
    creadorId: "depreciacion",
    titulo: "Depreciación y amortización — cédula en línea recta",
    descripcion: filas.length
      ? `Cédula en línea recta con las tasas máximas de la LISR (art. 34): ${filas.length} renglón${filas.length === 1 ? "" : "es"} de depreciación anual.${notaSinTasa}${notaSinCosto}`
      : `Ningún activo pudo programarse: sin tasa verificada en la LISR o sin costo válido, la cédula queda vacía, sin tasas ni activos inventados.${notaSinTasa}${notaSinCosto}`,
    columnas: [
      { clave: "activo", etiqueta: "Activo", tipo: "texto" },
      { clave: "ano", etiqueta: "Año", tipo: "numero" },
      { clave: "anual", etiqueta: "Depreciación anual", tipo: "dinero" },
      { clave: "acumulada", etiqueta: "Depreciación acumulada", tipo: "dinero" },
      { clave: "valorLibros", etiqueta: "Valor en libros", tipo: "dinero" },
    ],
    filas,
    totales: { activos: filas.length ? new Set(filas.map((fila) => fila[0])).size : 0, costoTotal, depreciacionPrimerAno },
    fuente,
    vigencia,
    origen: "Libro diario",
  });
}

// C5 — Retenciones e impuestos: la tabla oficial de retenciones
// vigentes 2026 (ISR e IVA) con su retenedor, su base y su
// fundamento. A BASE DE NÓMINA Y DE DIOT/CFDI, como pidió Manuel:
// la retención por salarios no tiene tasa fija — usa la tarifa
// mensual del Anexo 8, la misma que ya usa Nómina
// (`src/payroll/tables.js`, ISR_MONTHLY_TARIFF, verificada
// 2026-11-13): el artefacto la cita y el test comprueba que ambas
// tablas calculan lo mismo (base $20,000 → ISR $2,383.65). Las
// tasas de IVA (16% general, 0%, exento, 8% fronterizo por
// estímulo) van en la descripción, no como renglones: el 8% no es
// una tasa de la LIVA, es un crédito del 50%.
// `retenciones`: `{ filas, meta }` (ver `datos/retenciones.js`,
// LISR/LIVA/RLIVA/LIF 2026, vigencia 2026).
// `calcularRetencion` calcula el importe para una retención de tasa
// fija (honorarios, arrendamiento, RESICO, dividendos, IVA 2/3,
// autotransporte, extranjero): devuelve null cuando no hay tasa
// única que aplicar — salarios (tarifa progresiva), intereses
// (tasa ANUAL del 0.90%: falta la proporción del tiempo, que el
// dato verificado no fija) y desperdicios (porcentaje no
// verificado). La retención derogada del 6% por subcontratación
// (LIVA 1-A-IV, DOF 23-04-2021) NO está en la tabla: se documenta
// en el archivo de datos para no aplicarla por error.
function tasaRetencionTexto(retencion) {
  if (retencion.id === "iva-dos-terceras-partes") return "2/3 del IVA trasladado";
  if (retencion.id === "iva-extranjero-sin-establecimiento") return "100% del IVA trasladado";
  if (typeof retencion.tasa !== "number" || !Number.isFinite(retencion.tasa)) return "—";
  return porcentajeMaximo(retencion.tasa);
}

export function crearTablaRetenciones({ retenciones = null } = {}) {
  const filasDatos = Array.isArray(retenciones?.filas) ? retenciones.filas : [];
  const meta = retenciones?.meta ?? {};
  const filas = filasDatos.map((retencion) => [
    retencion.impuesto ?? "",
    retencion.concepto ?? "",
    retencion.retenedor ?? "",
    retencion.retenido ?? "",
    tasaRetencionTexto(retencion),
    retencion.base ?? "—",
    retencion.fundamento ?? "",
  ]);
  const totalIsr = filasDatos.filter((retencion) => retencion.impuesto === "ISR").length;
  const totalIva = filasDatos.filter((retencion) => retencion.impuesto === "IVA").length;
  return construirArtefacto({
    creadorId: "retenciones",
    titulo: "Retenciones e impuestos 2026",
    descripcion: `${filas.length} retenciones vigentes 2026 (${totalIsr} ISR, ${totalIva} IVA) con retenedor, base y fundamento. Salarios: tarifa mensual del Anexo 8, sin tasa fija (la misma que usa Nómina). IVA 6% por subcontratación derogado (DOF 23-04-2021). Tasas IVA: 16% general, 0%, exento; 8% fronterizo es crédito del 50% hasta 31-12-2026.`,
    columnas: [
      { clave: "impuesto", etiqueta: "Impuesto", tipo: "texto" },
      { clave: "concepto", etiqueta: "Concepto", tipo: "texto" },
      { clave: "retenedor", etiqueta: "Retenedor", tipo: "texto" },
      { clave: "retenido", etiqueta: "Retenido", tipo: "texto" },
      { clave: "tasa", etiqueta: "Tasa", tipo: "texto" },
      { clave: "base", etiqueta: "Base", tipo: "texto" },
      { clave: "fundamento", etiqueta: "Fundamento", tipo: "texto" },
    ],
    filas,
    totales: { retenciones: filas.length, isr: totalIsr, iva: totalIva },
    fuente: "LISR arts. 54, 96, 106, 113-J, 116, 140; LIVA arts. 1, 1-A; RLIVA art. 3; LIF 2026 art. 24; Anexo 8 RMF 2026",
    vigencia: typeof meta.vigencia === "string" ? meta.vigencia : "",
    origen: "Nómina · DIOT · CFDI",
  });
}

export function calcularRetencion({ retencion = null, base = null } = {}) {
  if (!esObjetoPlano(retencion)) return null;
  if (typeof base !== "number" || !Number.isFinite(base) || base <= 0) return null;
  if (typeof retencion.tasa !== "number" || !Number.isFinite(retencion.tasa)) return null;
  // Intereses del sistema financiero: la tasa del 0.90% es ANUAL y
  // se aplica proporcionalmente al tiempo de la inversión; el dato
  // verificado no fija la convención de días, así que no se calcula
  // un importe aquí (se calcularía con días y base de días).
  if (retencion.id === "isr-intereses-sistema-financiero") return null;
  return redondearCentavos(base * retencion.tasa);
}

export { dineroPropuesta };
