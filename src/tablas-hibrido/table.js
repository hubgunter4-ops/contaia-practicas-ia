// Creador de tablas híbrido — núcleo puro (sin DOM, sin red).
// Puerto del Space v3 (~/workspace/space-versions/creador-de-tablas-hibrido/v3/tree/index.html)
// adaptado a datos reales: cada plantilla toma sus filas de una fuente real de
// ContaIA (análisis CFDI, Conciliación, Pólizas, Libro diario) y el gating de
// botones se calcula sobre los campos realmente presentes en esa fuente.
// Sin datos de una fuente → filas vacías; nunca se inventan datos.

export const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function r2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function numOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function minorToNumber(minor, scale = 2) {
  const text = String(minor ?? "");
  if (!/^-?\d+$/.test(text)) return null;
  const factor = 10 ** (Number.isInteger(scale) ? scale : 2);
  return Number(text) / factor;
}

function parseDecimalText(text) {
  const value = String(text ?? "").trim();
  if (!/^-?\d+(\.\d+)?$/.test(value)) return null;
  return Number(value);
}

// ---------- Campos (FIELDS del Space, adaptados a filas canónicas) ----------
// Fila canónica: {cliente, mes, fecha, emisor, receptor, uuid, concepto,
// cuenta, formaPago, subtotal, iva, total, banco, debe, haber, saldoCorrido,
// origin}. Todo nullable salvo donde aplica; `origin` etiqueta la fuente
// ("cfdi" | "conciliacion" | "polizas" | "libro").

export const FIELDS = Object.freeze({
  fecha: Object.freeze({ label: "Fecha", kind: "date", get: (r) => r.fecha }),
  emisor: Object.freeze({ label: "RFC emisor", kind: "rfc", get: (r) => r.emisor }),
  receptor: Object.freeze({ label: "RFC receptor", kind: "rfc", get: (r) => r.receptor }),
  uuid: Object.freeze({ label: "UUID", kind: "uuid", get: (r) => r.uuid }),
  concepto: Object.freeze({ label: "Concepto", kind: "text", get: (r) => r.concepto }),
  cuenta: Object.freeze({ label: "Cuenta", kind: "text", get: (r) => r.cuenta }),
  formaPago: Object.freeze({ label: "Forma de pago", kind: "text", get: (r) => r.formaPago }),
  subtotal: Object.freeze({ label: "Subtotal", kind: "money", sum: true, get: (r) => r.subtotal }),
  iva: Object.freeze({ label: "IVA", kind: "money", sum: true, get: (r) => r.iva }),
  total: Object.freeze({ label: "Total", kind: "money", sum: true, get: (r) => r.total }),
  banco: Object.freeze({ label: "Banco", kind: "money", sum: true, get: (r) => r.banco }),
  diferencia: Object.freeze({
    label: "Diferencia", kind: "money", sum: true,
    get: (r) => (r.banco != null && r.total != null ? r2(r.banco - r.total) : null),
  }),
  debe: Object.freeze({
    label: "Debe", kind: "money", sum: true,
    get: (r) => r.debe ?? r.total,
  }),
  haber: Object.freeze({
    label: "Haber", kind: "money", sum: true,
    get: (r) => r.haber ?? (r.subtotal != null && r.iva != null ? r2(r.subtotal + r.iva) : null),
  }),
  saldo: Object.freeze({
    label: "Saldo", kind: "money", saldo: true,
    get: (r) => r.saldoCorrido ?? r.total,
  }),
  var_rfc: Object.freeze({ label: "RFC cliente", kind: "rfc", variable: "{{RFC}}", get: (_r, c) => c?.rfc || "" }),
  var_cliente: Object.freeze({ label: "Cliente", kind: "text", variable: "{{CLIENTE}}", get: (_r, c) => c?.name || "" }),
  var_regimen: Object.freeze({ label: "Régimen", kind: "text", variable: "{{REGIMEN}}", get: (_r, c) => c?.regimen || "" }),
  var_periodo: Object.freeze({ label: "Periodo", kind: "text", variable: "{{PERIODO}}", get: (_r, _c, p) => p || "" }),
});

export function cellValue(key, row, ctx, clientCtx = {}, periodLabel = "") {
  const field = FIELDS[key];
  if (!field) return "";
  if (field.saldo) {
    if (row.saldoCorrido != null) return row.saldoCorrido;
    const base = row.total ?? 0;
    const next = r2((ctx.saldo ?? 0) + base);
    ctx.saldo = next;
    return next;
  }
  return field.get(row, clientCtx, periodLabel);
}

// ---------- Plantillas (TEMPLATES/TPL_NAMES/TPL_REQUIRES del Space) ----------

export const TEMPLATES = Object.freeze({
  cfdi: Object.freeze(["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]),
  conciliacion: Object.freeze(["fecha", "concepto", "banco", "total", "diferencia"]),
  polizas: Object.freeze(["fecha", "cuenta", "concepto", "debe", "haber", "uuid"]),
  libro: Object.freeze(["fecha", "concepto", "cuenta", "debe", "haber", "saldo"]),
  vacia: Object.freeze([]),
});

export const TPL_NAMES = Object.freeze({
  cfdi: "CFDI",
  conciliacion: "Conciliación",
  polizas: "Pólizas",
  libro: "Libro diario",
  vacia: "En blanco",
});

// Fase 6, Paso 1 — Plantillas que el selector ofrece. CFDI deja de
// ofrecerse: sus datos ya cargados se conservan (TEMPLATES, TPL_REQUIRES
// y el código interno de CFDI no se tocan; el borrado de su definición
// llega en el Paso 9), pero ya no se pueden crear tablas nuevas con esa
// plantilla en este apartado. Cada paso de la Fase 6 quita una entrada
// de esta lista; "vacia" es la última en irse (el Paso 5 cierra el
// selector). La lista es la única fuente de lo ofrecible: el toolbar,
// la propuesta de Nora y el clic de plantilla la consultan, así que un
// retiro no deja ningún camino de creación abierto.
// Fase 6, Paso 2 — Conciliación deja de ofrecerse con el mismo cambio:
// fuera del selector y del toolbar, sin borrar su código interno; sus
// datos ya cargados se conservan igual que los de CFDI.
// Fase 6, Paso 3 — Pólizas deja de ofrecerse con el mismo cambio: fuera
// del selector y del toolbar, sin borrar su código interno; sus datos ya
// cargados se conservan igual que los de CFDI y Conciliación.
// Fase 6, Paso 4 — Libro diario deja de ofrecerse con el mismo cambio:
// fuera del selector y del toolbar, sin borrar su código interno; sus
// datos ya cargados se conservan igual que los de CFDI, Conciliación y
// Pólizas. El concepto no desaparece: cambia de plantilla manual a tabla
// derivada (Fase 3), y AVISO_LIBRO_DERIVADO dice a dónde fue. El aviso
// no es una plantilla: no se puede aplicar ni crea ninguna tabla.
export const AVISO_LIBRO_DERIVADO = "El libro diario ahora se genera solo, desde tus pagos, y se consulta por RFC y sesión dentro de Pagos 2.0";
// Fase 6, Paso 5 — En blanco deja de ofrecerse y el selector se
// cierra: TEMPLATES_OFRECIDAS queda vacía, así que ya no se ofrece
// ninguna plantilla. La lista se conserva (vacía) como única fuente
// de lo ofrecible: el gate isNoraProposalValid la sigue consultando
// como respaldo y el clic de plantilla también, así que cualquier
// propuesta o clic programático se rechaza. "vacia" sigue existiendo
// en TEMPLATES como estado interno "sin plantilla" (la plantilla
// inicial y la de un borrador guardado con En blanco), pero ya no es
// una acción: no hay botón que la aplique ni propuesta que la pida.
export const TEMPLATES_OFRECIDAS = Object.freeze([]);
// Fase 6, Paso 5 — Aviso de retirada de las plantillas: lo que ve el
// usuario cuando pide una tabla a Nora y la propuesta no puede
// existir. Con la lista ofrecida vacía, toda propuesta inválida lo es
// por el retiro, así que el mensaje genérico de antes ("no coincide
// con los campos…") se sustituye por este: dice que se retiraron y a
// dónde ir (Pagos 2.0). Es el mismo texto que usa propose() cuando
// noraPropose no devuelve nada y el que muestra la rama inválida del
// panel de Nora.
export const AVISO_PLANTILLAS_RETIRADAS = "Las plantillas de tabla se retiraron: el Creador ahora abre directo en Pagos 2.0. Elige un RFC y una sesión y sube el ZIP con los complementos.";
// Fase 6, Paso 6 — Aviso de borrador retirado: lo que ve el usuario
// cuando el Creador abre con un borrador guardado de una plantilla
// retirada que todavía tiene columnas. El aviso de la Fase 5 anuncia
// el retiro de las plantillas, pero no dice que las tablas guardadas
// con ellas se pierdan, y "el aviso del Paso 8" del plan no existe (el
// Paso 8 es la verificación en incógnito): sin este aviso, el usuario
// descubriría la pérdida cuando la tabla ya no estuviera. El aviso no
// se muestra antes del corte (no hay ningún despliegue previo al
// corte en el proceso), sino en el momento en que el borrador todavía
// está delante del usuario y se puede exportar: esa es la mejor
// opción disponible. Por eso el texto depende de si la hoja tiene
// filas que exportar: la exportación ("Exportar a Excel (.xlsx)" y
// "Descargar CSV") solo funciona con filas cargadas — el borrador
// guarda plantilla y columnas, no filas; las filas vienen de los
// datos de origen cargados en la pestaña. Si la hoja está vacía, el
// aviso dice dónde volver a cargar esos datos (títulos de
// src/tools/catalog.js) en vez de prometer una exportación que el
// botón no puede cumplir en silencio. "vacia" no tiene herramienta de
// origen ni filas nunca (activeRows siempre es []): su variante no
// promete exportación. El texto nombra la plantilla (TPL_NAMES) para
// que el usuario sepa de qué tabla se trata. No lleva fechas ni
// promete que el borrador se borrará un día concreto: solo que
// dejará de verse.
export const HERRAMIENTA_ORIGEN_POR_PLANTILLA = Object.freeze({
  cfdi: "CFDI 4.0",
  conciliacion: "Conciliación bancaria",
  polizas: "Pólizas sugeridas",
  libro: "Libro diario",
  vacia: "",
});
export function avisoBorradorRetirado(template, tieneFilas) {
  const nombre = TPL_NAMES[template];
  if (!nombre) return "";
  const herramienta = HERRAMIENTA_ORIGEN_POR_PLANTILLA[template] || "";
  if (tieneFilas && herramienta) {
    return `Esta tabla (${nombre}) es de una plantilla retirada y dejará de verse. Expórtala a Excel (.xlsx) o CSV antes de cerrar la pestaña.`;
  }
  if (herramienta) {
    return `Esta tabla (${nombre}) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en ${herramienta} y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña.`;
  }
  // "vacia" nunca tiene filas (activeRows siempre es []), así que su
  // variante es siempre la de sin filas, tenga o no el llamador filas:
  // no promete una exportación que no puede existir.
  return `Esta tabla (${nombre}) es de una plantilla retirada y dejará de verse. No tiene filas que exportar.`;
}

export const TPL_SUBTITLES = Object.freeze({
  cfdi: "Ingresos y egresos",
  conciliacion: "Banco vs CFDI",
  polizas: "Debe = Haber",
  libro: "Con saldo corrido",
  vacia: "Arma desde la selección",
});

// Campos requeridos para mostrar el botón de plantilla. Adaptación respecto
// al Space: en el Space debe/haber/saldo se derivaban de columnas CFDI
// subidas, así que Pólizas exigía subtotal/iva/total/uuid y Libro exigía
// total. Aquí cada plantilla lee su propia fuente (journal/ledger traen
// debe/haber directos), así que los requisitos son los campos que esa fuente
// aporta de verdad.
export const TPL_REQUIRES = Object.freeze({
  cfdi: Object.freeze(["fecha", "emisor", "receptor", "uuid", "subtotal", "iva", "total"]),
  conciliacion: Object.freeze(["fecha", "concepto", "banco", "total"]),
  polizas: Object.freeze(["fecha", "cuenta", "concepto", "debe", "haber"]),
  libro: Object.freeze(["fecha", "concepto", "cuenta", "debe", "haber"]),
  // Fase 1, Paso 12 — Pagos se registra por el mecanismo común. Los
  // campos están en el vocabulario canónico de la fila (el que comparten
  // TPL_REQUIRES, uploadedFields y matchesUploaded): fecha y formaPago y
  // monto del pago, emisor y receptor y uuid del complemento. Es lo que
  // una fuente Pagos aporta, expresado como las demás fuentes.
  // Correspondencia con el spec §6 (vocabulario del modelo): fechaPago
  // es fecha, monto es total, uuidPago es uuid (el modelo congelado en
  // el Paso 10 usa `uuid`; el renombrado a nombres del spec sigue
  // pendiente de Manuel). Los campos de documento (idDocumento,
  // numParcialidad, impSaldoAnt, impPagado, impSaldoInsoluto) son del
  // modelo, no de la fila canónica: la fuente los aporta en sus tablas
  // y la Fase 2 los expone en Detalle. Pagos NO está en TEMPLATES: no
  // es plantilla del selector todavía (eso es la Fase 6).
  pagos: Object.freeze(["fecha", "emisor", "receptor", "uuid", "formaPago", "total"]),
  vacia: Object.freeze([]),
});

// Ejemplos del Space con la misma adaptación (Pólizas ya no depende de
// subtotal/iva/total porque el diario trae debe/haber directos).
export const EXAMPLE_REQUIRES = Object.freeze({
  pagos: Object.freeze(["fecha", "receptor", "formaPago", "total"]),
  iva: Object.freeze(["subtotal", "iva", "total"]),
  polizas: Object.freeze(["cuenta", "debe", "haber"]),
  concilia: Object.freeze(["banco", "total"]),
});

export const EXAMPLES = Object.freeze([
  Object.freeze({ id: "pagos", label: "Pagos de noviembre con RFC y monto" }),
  Object.freeze({ id: "iva", label: "Desglose de IVA por cliente" }),
  Object.freeze({ id: "polizas", label: "Pólizas del mes con Debe y Haber" }),
  Object.freeze({ id: "concilia", label: "Conciliar banco contra CFDI" }),
]);

// Campos que puede mostrar la hoja de origen, en orden canónico. En el Space
// la hoja era fija (SHEET_COLS CFDI); aquí es dinámica porque cada fuente
// trae campos distintos (un diario no tiene UUID ni banco).
export const SHEET_FIELD_ORDER = Object.freeze([
  "fecha", "emisor", "receptor", "uuid", "concepto", "cuenta", "formaPago",
  "subtotal", "iva", "total", "banco", "diferencia", "debe", "haber", "saldo",
]);

const UPLOADED_RAW_KEYS = Object.freeze([
  "fecha", "emisor", "receptor", "uuid", "concepto", "cuenta", "formaPago",
  "subtotal", "iva", "total", "banco", "debe", "haber", "saldoCorrido",
]);

// Campos presentes en las filas (o derivables). En el Space UPLOADED_FIELDS
// era estático desde SHEET_COLS; aquí es dinámico desde las filas activas,
// porque las filas ya no vienen de una hoja fija sino de fuentes reales.
export function uploadedFields(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const present = (key) => list.some((row) => row?.[key] != null && row[key] !== "");
  const uploaded = {};
  for (const key of UPLOADED_RAW_KEYS) {
    if (present(key)) uploaded[key] = true;
  }
  if (uploaded.banco && uploaded.total) uploaded.diferencia = true;
  if (uploaded.total || uploaded.debe) uploaded.debe = true;
  if ((uploaded.subtotal && uploaded.iva) || uploaded.haber) uploaded.haber = true;
  if (uploaded.total || uploaded.saldoCorrido) uploaded.saldo = true;
  return uploaded;
}

export function matchesUploaded(keys = [], uploaded = {}) {
  return keys.every((key) => Boolean(uploaded[key]) || Boolean(FIELDS[key]?.variable));
}

export function sheetCols(rows = []) {
  const uploaded = uploadedFields(rows);
  return SHEET_FIELD_ORDER.filter((key) => uploaded[key]);
}

// ---------- Correlación: filas desde fuentes reales (sin UI nueva) ----------

export function rowsFromCfdiAnalysis(analysis = {}) {
  const facturas = Array.isArray(analysis?.facturas) ? analysis.facturas : [];
  const conceptos = Array.isArray(analysis?.conceptos) ? analysis.conceptos : [];
  const conceptoByUuid = new Map();
  for (const concepto of conceptos) {
    if (concepto?.uuid && !conceptoByUuid.has(concepto.uuid)) {
      conceptoByUuid.set(concepto.uuid, concepto.descripcion || "");
    }
  }
  return facturas.map((factura) => {
    const fecha = String(factura?.fecha || "").slice(0, 10);
    const ivaParts = [factura?.iva16, factura?.iva8, factura?.iva0]
      .filter((value) => value != null && value !== "");
    const iva = ivaParts.length
      ? r2(ivaParts.reduce((acc, value) => acc + Number(value), 0))
      : null;
    return {
      cliente: "",
      mes: /^\d{4}-\d{2}/.test(fecha) ? fecha.slice(0, 7) : "",
      fecha,
      emisor: factura?.rfcEmisor || "",
      receptor: factura?.rfcReceptor || "",
      uuid: factura?.uuid || "",
      concepto: conceptoByUuid.get(factura?.uuid) || "",
      cuenta: "",
      formaPago: factura?.formaPagoCode || factura?.metodoPago || "",
      subtotal: numOrNull(factura?.subtotal),
      iva,
      total: numOrNull(factura?.total),
      banco: null,
      debe: null,
      haber: null,
      saldoCorrido: null,
      origin: "cfdi",
    };
  });
}

export function rowsFromJournalDrafts(drafts = [], { accountLabel = (id) => id } = {}) {
  const rows = [];
  for (const draft of Array.isArray(drafts) ? drafts : []) {
    const created = String(draft?.createdAt || "").slice(0, 10);
    const period = String(draft?.period || "").slice(0, 10);
    const fecha = /^\d{4}-\d{2}-\d{2}/.test(created) ? created : period;
    const mes = /^\d{4}-\d{2}/.test(fecha)
      ? fecha.slice(0, 7)
      : (/^\d{4}-\d{2}/.test(period) ? period.slice(0, 7) : "");
    for (const line of Array.isArray(draft?.lines) ? draft.lines : []) {
      const amount = minorToNumber(line?.amount?.minor, line?.amount?.scale);
      const side = line?.side;
      rows.push({
        cliente: "",
        mes,
        fecha,
        emisor: "",
        receptor: "",
        uuid: "",
        concepto: String(line?.concept || ""),
        cuenta: accountLabel(line?.accountId || ""),
        formaPago: "",
        subtotal: null,
        iva: null,
        total: null,
        banco: null,
        debe: side === "debit" ? amount : null,
        haber: side === "credit" ? amount : null,
        saldoCorrido: null,
        origin: "polizas",
      });
    }
  }
  return rows;
}

export function rowsFromLedgerEntries(entries = [], { accountLabel = (id) => id } = {}) {
  const rows = [];
  let saldo = 0;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const fecha = String(entry?.date || "").slice(0, 10);
    const period = String(entry?.period || "").slice(0, 10);
    const mes = /^\d{4}-\d{2}/.test(fecha)
      ? fecha.slice(0, 7)
      : (/^\d{4}-\d{2}/.test(period) ? period.slice(0, 7) : "");
    for (const line of Array.isArray(entry?.lines) ? entry.lines : []) {
      const amount = parseDecimalText(line?.amountText);
      const debe = line?.side === "debit" ? amount : null;
      const haber = line?.side === "credit" ? amount : null;
      saldo = r2(saldo + (debe || 0) - (haber || 0));
      rows.push({
        cliente: "",
        mes,
        fecha,
        emisor: "",
        receptor: "",
        uuid: "",
        concepto: String(line?.concept || entry?.concept || ""),
        cuenta: accountLabel(line?.accountId || ""),
        formaPago: "",
        subtotal: null,
        iva: null,
        total: null,
        banco: null,
        debe,
        haber,
        saldoCorrido: saldo,
        origin: "libro",
      });
    }
  }
  return rows;
}

export function rowsFromReconciliationResults(results = []) {
  return (Array.isArray(results) ? results : []).map((row) => {
    const movement = row || {};
    const fecha = String(movement.dateIso || "").slice(0, 10);
    const candidates = Array.isArray(movement.candidates) ? movement.candidates : [];
    const best = candidates[0];
    const bancoCents = movement.signedAmountCents ?? movement.amountCents;
    return {
      cliente: "",
      mes: /^\d{4}-\d{2}/.test(fecha) ? fecha.slice(0, 7) : "",
      fecha,
      emisor: "",
      receptor: "",
      uuid: "",
      concepto: String(movement.description || ""),
      cuenta: "",
      formaPago: "",
      subtotal: null,
      iva: null,
      total: best?.amountCents != null ? Number(best.amountCents) / 100 : null,
      banco: bancoCents != null ? Number(bancoCents) / 100 : null,
      debe: null,
      haber: null,
      saldoCorrido: null,
      origin: "conciliacion",
    };
  });
}

// ---------- Periodo ----------

const MONTH_NAMES = Object.freeze([
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]);

export function monthLabel(mes) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(mes || ""));
  if (!match) return "";
  const month = MONTH_NAMES[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : "";
}

export function periodOptions(rows = []) {
  const years = new Set();
  const months = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (/^\d{4}-\d{2}$/.test(row?.mes || "")) {
      months.add(row.mes);
      years.add(row.mes.slice(0, 4));
    }
  }
  const year = [...years].sort().pop() || new Date().getFullYear().toString();
  const options = [{ value: "all", label: `Ejercicio ${year}` }];
  for (const mes of [...months].sort().reverse()) {
    options.push({ value: mes, label: monthLabel(mes) });
  }
  return options;
}

export function periodLabelFor(rows = [], periodValue = "all") {
  const options = periodOptions(rows);
  const found = options.find((option) => option.value === periodValue);
  return found ? found.label : options[0].label;
}

export function filterRowsByPeriod(rows = [], periodValue = "all") {
  const list = Array.isArray(rows) ? rows : [];
  if (periodValue === "all") return list;
  return list.filter((row) => row?.mes === periodValue);
}

// ---------- Totales y validaciones (puerto del Space con guardas null) ----------

export function computeTotals(rows = [], cols = [], clientCtx = {}, periodLabel = "") {
  const list = Array.isArray(rows) ? rows : [];
  const ctx = {};
  const totals = {};
  for (const key of cols) {
    if (FIELDS[key]?.sum) {
      totals[key] = r2(list.reduce((acc, row) => acc + (cellValue(key, row, ctx, clientCtx, periodLabel) || 0), 0));
    }
  }
  const debe = FIELDS.debe ? r2(list.reduce((acc, row) => acc + (FIELDS.debe.get(row) || 0), 0)) : 0;
  const haber = FIELDS.haber ? r2(list.reduce((acc, row) => acc + (FIELDS.haber.get(row) || 0), 0)) : 0;
  return { ...totals, _descuadre: r2(debe - haber) };
}

export function computeValidations(rows = [], cols = [], clientCtx = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const has = (key) => cols.includes(key);
  const validations = [];

  if (has("emisor") || has("receptor") || has("var_rfc")) {
    const ok = list.length > 0 && list.every((row) =>
      RFC_RE.test(row.emisor || "") && RFC_RE.test(row.receptor || "") && RFC_RE.test(clientCtx?.rfc || ""));
    validations.push({
      ok,
      na: list.length === 0,
      title: "RFC con formato válido",
      detail: ok
        ? "Emisor, receptor y RFC del cliente cumplen el formato."
        : "Revisa RFC de emisor, receptor y cliente.",
    });
  }

  if (has("iva")) {
    const bad = list.filter((row) =>
      row.subtotal != null && row.iva != null && Math.abs(row.iva - r2(row.subtotal * 0.16)) > 0.51);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "IVA = 16% del subtotal",
      detail: bad.length
        ? `${bad.length} fila(s) con IVA distinto del 16%.`
        : "IVA calculado al 16% en todas las filas.",
    });
  }

  if (has("subtotal") && has("iva") && has("total")) {
    const bad = list.filter((row) =>
      row.subtotal != null && row.iva != null && row.total != null
      && Math.abs(r2(row.subtotal + row.iva) - row.total) > 0.51);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "Subtotal + IVA = Total",
      detail: bad.length
        ? `${bad.length} fila(s) no cuadran subtotal + IVA.`
        : "Subtotal más IVA igual al total.",
    });
  }

  if (has("debe") || has("haber")) {
    const debe = list.reduce((acc, row) => acc + (FIELDS.debe.get(row) || 0), 0);
    const haber = list.reduce((acc, row) => acc + (FIELDS.haber.get(row) || 0), 0);
    const ok = Math.abs(debe - haber) <= 0.005;
    validations.push({
      ok,
      na: list.length === 0,
      title: "Debe = Haber",
      detail: ok
        ? `Debe y Haber cuadran en ${money(debe)}.`
        : `Descuadre de ${money(Math.abs(debe - haber))} entre Debe y Haber.`,
    });
  }

  if (has("uuid")) {
    const seen = new Set();
    let dupes = 0;
    for (const row of list) {
      const uuid = row.uuid || "";
      if (!uuid) continue;
      if (seen.has(uuid)) dupes += 1;
      seen.add(uuid);
    }
    validations.push({
      ok: dupes === 0,
      na: list.length === 0,
      title: "UUID sin duplicados",
      detail: dupes
        ? `${dupes} UUID repetido(s).`
        : "Sin UUID duplicados en la tabla.",
    });
  }

  if (has("diferencia")) {
    const bad = list.filter((row) =>
      row.banco != null && row.total != null && Math.abs(row.banco - row.total) > 0.005);
    validations.push({
      ok: bad.length === 0,
      na: list.length === 0,
      title: "Conciliación sin diferencias",
      detail: bad.length
        ? `${bad.length} fila(s) con diferencia banco vs CFDI.`
        : "Banco y CFDI coinciden en todas las filas.",
    });
  }

  return validations;
}

export function money(n) {
  const value = Number(n) || 0;
  return value.toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtCell(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return money(value);
  return String(value);
}

// ---------- Nora: propuesta por palabras clave (puerto del Space) ----------

// Fase 6, Paso 5 — Nora ya no puede proponer tablas: las cinco
// plantillas se retiraron y no queda ninguna ofrecida (la lista
// TEMPLATES_OFRECIDAS está vacía), así que no hay plantilla a la que
// pueda apuntar ninguna propuesta. Devolver cualquier tpl — incluida
// "vacia" — mantendría viva una plantilla retirada sin mantenimiento,
// y devolver una propuesta con columnas y sin plantilla sería mentir
// sobre lo que se puede aplicar. Por eso noraPropose devuelve null:
// "no hay propuesta". El llamador (propose, en workspace.js) lo trata
// como aviso de retirada, no como error; el gate isNoraProposalValid
// queda como respaldo para la ruta del asistente real, que valida
// cualquier JSON que devuelva con la misma lista vacía. La función se
// conserva (misma firma) para no borrar el camino en este paso: su
// borrado es el Paso 9.
export function noraPropose(text = "", periodLabel = "") {
  void text;
  void periodLabel;
  return null;
}

// ---------- Nora: propuesta vía asistente real (JSON revisable) ----------

// Fase 6, Paso 5 — El asistente real ya no propone tablas: las cinco
// plantillas se retiraron y el enum "<cfdi|conciliacion|polizas|libro|
// vacia>" con la forma JSON exacta era el camino por el que Nora podía
// devolver una plantilla retirada. El prompt ahora dice que no proponga
// ninguna tabla ni devuelva JSON con plantillas, y que responda solo
// con texto claro orientando al flujo de Pagos 2.0 o a la pregunta del
// usuario sobre sus datos. La firma se conserva (availableFields y
// rowCount ya no se usan en el cuerpo: el prompt ya no pide una tabla
// y no necesita ni claves ni conteos) para no tocar al llamador; si el
// asistente devolviera JSON con una plantilla de todos modos,
// parseNoraProposal lo extraería igual, pero syncPendingProposal lo
// validaría con isNoraProposalValid y el gate (lista ofrecida vacía)
// lo rechazaría. La función se conserva: su borrado es el Paso 9.
export function buildNoraProposalPrompt({ text = "", availableFields = [], rowCount = 0, periodLabel = "" } = {}) {
  void availableFields;
  void rowCount;
  return [
    "Eres Nora, asistente fiscal de ContaIA. Las plantillas de tabla del Creador se retiraron: el Creador ahora abre directo en Pagos 2.0 (elegir un RFC y una sesión y subir el ZIP con los complementos).",
    `Mensaje del usuario: «${String(text || "").trim()}»`,
    `Periodo: ${periodLabel || "Ejercicio"}.`,
    "No propongas ninguna tabla ni devuelvas JSON con plantillas: responde solo con texto claro, orientando al usuario al flujo de Pagos 2.0 o respondiendo su pregunta sobre sus datos.",
  ].join("\n");
}

export function parseNoraProposal(text = "") {
  const raw = String(text || "");
  const candidates = [];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fence) candidates.push(fence[1]);
  const brace = /\{[\s\S]*\}/.exec(raw);
  if (brace) candidates.push(brace[0]);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (!parsed || typeof parsed !== "object") continue;
      const tpl = String(parsed.tpl || "");
      if (!Object.hasOwn(TEMPLATES, tpl)) continue;
      const cols = [...new Set((Array.isArray(parsed.cols) ? parsed.cols : [])
        .map((key) => String(key || ""))
        .filter((key) => Object.hasOwn(FIELDS, key)))];
      if (!cols.length) continue;
      const why = (Array.isArray(parsed.why) ? parsed.why : [])
        .map((line) => String(line || "").trim())
        .filter(Boolean);
      return { tpl, cols, why };
    } catch {
      // Se intenta el siguiente candidato; nunca lanza.
    }
  }
  return null;
}

// ---------- Exportación (AOA + CSV; XLSX en excel.js) ----------

export const INTERNAL_TITLE_TEMPLATE = "Tabla de {{CLIENTE}} · RFC {{RFC}} · {{PERIODO}}";

export function resolveTitle(template, clientCtx = {}, periodLabel = "") {
  return INTERNAL_TITLE_TEMPLATE
    .replaceAll("{{CLIENTE}}", clientCtx?.name || "Cliente")
    .replaceAll("{{RFC}}", clientCtx?.rfc || "sin RFC")
    .replaceAll("{{PERIODO}}", periodLabel || "");
}

export function buildTableAoa(rows = [], cols = [], clientCtx = {}, periodLabel = "") {
  const list = Array.isArray(rows) ? rows : [];
  const ctx = {};
  const aoa = [[resolveTitle("x", clientCtx, periodLabel)]];
  aoa.push(cols.map((key) => FIELDS[key].label));
  for (const row of list) {
    aoa.push(cols.map((key) => cellValue(key, row, ctx, clientCtx, periodLabel)));
  }
  const totals = computeTotals(list, cols, clientCtx, periodLabel);
  const totalsRow = cols.map((key, index) => {
    if (index === 0) return "TOTALES";
    return FIELDS[key]?.sum ? totals[key] : "";
  });
  aoa.push(totalsRow);
  return { aoa, totals };
}

export function buildTableCsv(aoa = []) {
  const lines = aoa.map((row) => row.map((cell) => {
    const text = cell == null ? "" : String(cell);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(","));
  return "﻿" + lines.join("\n");
}

export function fileBase(template = "cfdi", clientCtx = {}, periodLabel = "") {
  const rfc = clientCtx?.rfc || "sin-rfc";
  const period = String(periodLabel || "ejercicio").replace(/\s+/g, "-");
  return `tabla-${template}-${rfc}-${period}`;
}

export const __test = {
  numOrNull,
  minorToNumber,
  parseDecimalText,
};
