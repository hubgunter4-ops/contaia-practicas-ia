// Orden de presentación = flujo de trabajo recomendado (Bloque 5).
// Paso 1..6: recorrido disponible. Paso 7: Nómina (revisión local desde
// el Bloque 55) y Monitor fiscal (revisión local).
// El paso 4 agrupa Pólizas sugeridas y Libro diario (Bloque 9): el creador
// manual de asientos es la continuación del paso contable, con el mismo
// motor de validación y el mismo catálogo; por eso comparte paso en vez de
// renumerar el flujo 1..7.
export const TOOL_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: "cfdi", icon: "XML", group: "documents", flowStep: 1, descriptionSlug: "cfdi", section: "cfdi", appHash: "cfdi", eyebrow: "PASO 1 · COMPROBANTES", title: "CFDI 4.0", shortLabel: "CFDI",
    description: "Importa XML o ZIP, revisa el lote y analiza comprobantes localmente antes de decidir qué hacer.",
    availability: "ready", actionLabel: "Abrir analizador", detail: "XML y ZIP · análisis local · validación SAT a petición · revisión humana",
    legalBasis: "CFF Arts. 29 y 29-A",
    needs: "Archivos XML o ZIP de CFDI.",
    steps: Object.freeze(["Sube tus XML o ZIP", "Revisa el lote y sus alertas", "Valida el estado de cada CFDI ante el SAT si lo necesitas", "Consulta el resumen y decide qué verificar"]),
    verifies: "Totales, versión 4.0, IVA y relaciones de pago del lote; estado del CFDI ante el SAT (Vigente/Cancelado) cuando lo pides.",
    notDoes: "No emite dictámenes; la validación ante el SAT confirma el estado del folio, no que los importes estén bien.",
  }),
  Object.freeze({
    id: "cfdi-ai", icon: "AI", group: "documents", flowStep: 2, descriptionSlug: "asistente", section: "advisor", appHash: "nora", eyebrow: "PASO 2 · ASISTENCIA", title: "Asistente IA CFDI", shortLabel: "Asistente IA CFDI",
    description: "Consulta alertas, pagos y siguientes pasos después de un análisis local; las herramientas calculan el resultado en tu navegador.",
    availability: "ready", actionLabel: "Abrir asistente", detail: "Análisis en tu navegador · revisión humana",
    legalBasis: "CFF Arts. 29 y 29-A; respuestas locales, revisión humana",
    needs: "Un lote CFDI ya analizado en esta sesión.",
    steps: Object.freeze(["Analiza un lote CFDI", "Pregunta sobre alertas o pagos", "Revisa la respuesta y verifica el dato"]),
    verifies: "Alertas, pagos y siguientes pasos del análisis local.",
    notDoes: "No sustituye la revisión humana ni valida ante el SAT.",
  }),
  Object.freeze({
    id: "pagos-tabla", icon: "▦", group: "reports", flowStep: 2, descriptionSlug: "tablas-pagos", section: "pagos", appHash: "tablas-pagos", eyebrow: "PASO 2 · COMPLEMENTOS", title: "Tablas de complementos de pago", shortLabel: "Tablas de pagos",
    description: "Crea la tabla Excel de complementos de pago (CFDI tipo P) con tus columnas: emisión, emisor, pago, IVA 16%, documento relacionado con serie y folio, parcialidad y saldos.",
    availability: "local-review", actionLabel: "Crear tabla Excel", detail: "Ya puedes: generar la tabla desde el análisis CFDI de la sesión, capturarla a mano fila por fila o pedirle a Nora que la cree (te devuelve las filas en JSON y tú las revisas antes de exportar). El Excel trae fórmulas reales de diferencia y totales, hoja de resumen e instrucciones; también descarga CSV de respaldo. Todo se crea en tu navegador.",
    legalBasis: "CFDI 4.0 complemento de pago (Pago20); hoja de trabajo local, revisión humana",
    needs: "Complementos de pago analizados en esta sesión, o captura manual, o una solicitud a Nora.",
    steps: Object.freeze(["Genera desde el análisis CFDI, captura a mano o pídele a Nora que cree la tabla", "Revisa diferencias: saldo anterior − pagado − insoluto debe ser 0.00", "Descarga el Excel (.xlsx) con fórmulas o el CSV de respaldo"]),
    verifies: "Diferencia aritmética por parcialidad (saldo anterior − pagado − insoluto) y totales con fórmulas en el Excel.",
    notDoes: "No es declaración ni presentación ante el SAT; Nora propone filas y tú confirmas antes de exportar.",
  }),
  Object.freeze({
    id: "tablas-hibrido", icon: "▦", group: "reports", flowStep: 2, descriptionSlug: "tablas-hibrido", section: "hibrido", appHash: "tablas-hibrido", eyebrow: "PASO 2 · PAGOS 2.0", title: "Creador de Pagos 2.0", shortLabel: "Pagos 2.0",
    description: "Elige RFC y sesión, sube el ZIP de complementos de pago (CFDI tipo P) y trabaja las cuatro vistas — Resumen, Detalle, Registro y Catálogo — con validaciones V1–V8, libro diario derivado y Excel con fórmulas vivas. Nora responde solo con los datos de tu sesión activa.",
    availability: "local-review", actionLabel: "Abrir Pagos 2.0", detail: "Ya puedes: elegir el RFC y la sesión o clasificación, subir el ZIP y ver el Resumen con sus indicadores, el Detalle con saldos e insolutos, el Registro de pagos y el Catálogo de escenarios; preguntarle a Nora qué facturas quedan con saldo, el resumen por forma de pago, qué dice el libro diario de un periodo o que explique una anomalía; y descargar el Excel (.xlsx) con fórmulas vivas o ver la tabla en la ventana de Excel. Todo se revisa con los datos de tu sesión activa: nada de otra sesión ni de otro RFC entra en las respuestas de Nora. Aviso: en la Fase 6, las plantillas CFDI, Conciliación, Pólizas, Libro diario y En blanco se retiran del Creador y Pagos 2.0 queda como único flujo.",
    legalBasis: "CFDI 4.0 complemento de pago (Pago20); hoja de trabajo local, revisión humana",
    needs: "Un RFC y una sesión o clasificación activos, y el ZIP con los complementos de pago de esa sesión.",
    steps: Object.freeze(["Elige el RFC y la sesión o clasificación", "Sube el ZIP con los complementos de pago", "Revisa las cuatro vistas — Resumen, Detalle, Registro y Catálogo — y pregunta a Nora", "Descarga el Excel (.xlsx) con fórmulas vivas o abre la ventana de Excel"]),
    verifies: "Validaciones V1–V8 por fila (diferencias de importe, duplicados, forma de pago, moneda y fechas), saldos e insolutos por documento, distribución por forma de pago y libro diario derivado con Debe = Haber.",
    notDoes: "No es declaración ni presentación ante el SAT; Nora responde solo con los datos de tu sesión activa y tú confirmas antes de exportar.",
  }),
  Object.freeze({
    id: "reconciliation", icon: "↔", group: "operations", flowStep: 3, descriptionSlug: "conciliacion", section: "reconciliation", appHash: "conciliacion", eyebrow: "PASO 3 · BANCOS", title: "Conciliación bancaria", shortLabel: "Conciliación bancaria",
    description: "Carga CSV o Excel en el navegador y revisa candidatos provisionales contra facturas o pagos CFDI ya analizados, con un tablero de retiros contra complementos de pago.",
    availability: "local-review", actionLabel: "Abrir carga local", detail: "Ya puedes: cargar, mapear y revisar sugerencias, confirmar o rechazar cada candidata, guardar lo cargado en tu cuenta y descargar las decisiones en CSV; y cruzar los retiros del estado de cuenta con los complementos de pago (tipo P) en el tablero de Retiros, con confirmación y pase a Pólizas solo de lo confirmado.",
    legalBasis: "Compara importe, fecha (±3 días) y referencia; compara el signo cargo/abono; no conecta al banco; retiros contra complementos de pago por importe exacto y fecha",
    needs: "Archivo CSV o Excel de movimientos y CFDI ya analizados.",
    steps: Object.freeze(["Carga el archivo de movimientos", "Revisa los candidatos contra CFDI", "Cruza los retiros con complementos de pago en el tablero de Retiros", "Verifica importe, fecha y signo antes de decidir"]),
    verifies: "Importe, fecha (±3 días), referencia y signo cargo/abono; retiros contra complementos de pago por importe exacto y fecha.",
    notDoes: "No conecta al banco ni valida pagos ante el SAT.",
  }),
  Object.freeze({
    id: "accounting", icon: "P", group: "operations", flowStep: 4, descriptionSlug: "polizas", section: "journal", appHash: "polizas", eyebrow: "PASO 4 · CONTABILIDAD", title: "Pólizas sugeridas", shortLabel: "Contabilidad",
    description: "Genera borradores locales desde CFDI y movimientos seleccionados, configura cuentas y revisa cargos = abonos antes de aprobar.",
    availability: "local-review", actionLabel: "Abrir borradores locales", detail: "Ya puedes: generar borradores del ciclo CFDI o con plantillas manuales y guardarlos en tu cuenta, auditar el ciclo CFDI y generar reglas de contabilización solo cuando tú lo pides. Cada regla propuesta muestra sus cuentas al Debe y al Haber, su confianza, su cobertura del lote y su cuadre en centavos; una confirmada se guarda por perfil fiscal y se reutiliza como sugerencia en CFDI del mismo patrón para ese perfil. Al contabilizar una póliza aprobada se crea su asiento en Libro diario con el mismo cuadre en centavos y el UUID del CFDI de origen; además puedes ver el cierre del mes con lo pendiente y los totales por cuenta, moneda e IVA por tasa.",
    featureHighlight: "Nuevo · Generar regla: solo cuando tú lo pides. Cada propuesta muestra sus cuentas, su confianza, su cobertura y su cuadre, y exige tu confirmación.",
    legalBasis: "Partida doble, NIF A-2; cargos = abonos en centavos",
    needs: "CFDI y movimientos seleccionados en la sesión.",
    steps: Object.freeze(["Selecciona CFDI y movimientos", "Genera el borrador y revisa las cuentas", "Pulsa «Generar regla» solo cuando la necesites: revisa sus cuentas, su confianza, su cobertura y su cuadre", "Confirma, rechaza o edita la regla; una confirmada se reutiliza como sugerencia en el mismo patrón", "Audita cargos = abonos antes de aprobar"]),
    verifies: "Que cargos = abonos en centavos, el ciclo CFDI, y que cada regla propuesta muestre confianza, cobertura y cuadre.",
    notDoes: "No contabiliza, no exporta pólizas, no genera reglas automáticamente, no contabiliza solo, no usa un modelo para decidir cuentas, no valida ante el SAT.",
  }),
  Object.freeze({
    id: "ledger", icon: "▤", group: "operations", flowStep: 4, descriptionSlug: "libro-diario", section: "ledger", appHash: "libro-diario", eyebrow: "PASO 4 · CONTABILIDAD", title: "Libro diario", shortLabel: "Libro diario",
    description: "Crea asientos de diario a mano, línea por línea, con la balanza Debe = Haber en vivo y cuentas T antes de guardar el borrador.",
    availability: "local-review", actionLabel: "Abrir creador local", detail: "Ya puedes: crear asientos manuales o desde CFDI y guardar borradores en tu cuenta. Falta: exportar asientos y contabilizar.",
    legalBasis: "Partida doble, NIF A-2; cargos = abonos en centavos",
    needs: "Cuentas del catálogo y, si es desde CFDI, un lote analizado en esta sesión.",
    steps: Object.freeze(["Elige origen manual o un CFDI analizado", "Agrega líneas de debe y haber con cuentas del catálogo", "Revisa la balanza y las cuentas T", "Confirma y guarda el borrador en tu cuenta"]),
    verifies: "Que cargos = abonos en centavos, cuentas del catálogo y periodo.",
    notDoes: "No contabiliza ni exporta asientos.",
  }),
  Object.freeze({
    id: "diot", icon: "IVA", group: "compliance", flowStep: 5, descriptionSlug: "diot", section: "diot", appHash: "diot", eyebrow: "PASO 5 · IVA", title: "DIOT", shortLabel: "DIOT",
    description: "Prepara localmente operaciones con terceros e IVA desde CFDI seleccionados y descarga el archivo oficial en formato del SAT para presentarlo en su portal.",
    availability: "local-review", actionLabel: "Abrir preparación local", detail: "Ya puedes: preparar en 5 pasos, reconocer proveedor global dentro de límites y descargar el archivo oficial (.txt, 54 campos) para el portal del SAT. Falta: presentación ante el SAT.",
    legalBasis: "LIVA Art. 32, fracción VIII",
    needs: "CFDI seleccionados con IVA de operaciones con terceros.",
    steps: Object.freeze(["Selecciona los CFDI", "Revisa operaciones con terceros e IVA", "Descarga el archivo oficial para el portal del SAT"]),
    verifies: "Operaciones con terceros, IVA y datos faltantes; el archivo oficial sigue el layout de 54 campos del instructivo del SAT.",
    notDoes: "No presenta declaraciones ni valida el archivo ante el SAT.",
  }),
  Object.freeze({
    id: "workpapers", icon: "▤", group: "reports", flowStep: 6, descriptionSlug: "papeles-trabajo", section: "workpapers", appHash: "papeles-trabajo", eyebrow: "PASO 6 · REPORTES", title: "Papeles de trabajo IA", shortLabel: "Papeles de trabajo IA",
    description: "Construye papeles de IVA, auditoría y caja con tus CFDI autorizados, con cálculo en centavos, fórmulas reales y exportación XLSX. Es Fase 2 real en el navegador; la demo con datos ficticios sigue como modo «Práctica».",
    availability: "local-review", actionLabel: "Abrir Papeles de trabajo", detail: "Ya puedes: construir papeles de IVA, auditoría y caja con tus CFDI (fuentes autorizadas, cálculo en centavos, fórmulas reales y procedencia por celda) y descargar el XLSX.",
    legalBasis: "Papel local en tu cuenta; IVA neto = trasladado − acreditable",
    needs: "CFDI analizados en esta sesión y tu RFC para separar ventas y compras.",
    steps: Object.freeze(["Autoriza tus CFDI", "Elige periodo, tipo de papel y RFC", "Revisa el papel y su procedencia", "Descarga el XLSX con fórmulas y confirma el papel en tu cuenta"]),
    verifies: "Papeles de IVA, auditoría y caja en Fase 2 real: IVA por tasa (0/8/16%), IVA neto derivado, hallazgos de revisión, cobros y pagos, y procedencia por celda.",
    notDoes: "No contabiliza.",
  }),
  Object.freeze({
    id: "payroll", icon: "N", group: "operations", flowStep: 7, descriptionSlug: "nomina", section: "payroll", appHash: "nomina", eyebrow: "PASO 7 · REVISIÓN LOCAL", title: "Nómina", shortLabel: "Nómina",
    description: "Calcula el neto mensual de un trabajador: ISR con la tarifa 2026, subsidio para el empleo y cuota obrera IMSS, con el desglose completo.",
    availability: "local-review", actionLabel: "Abrir calculadora", detail: "Ya puedes: calcular el neto mensual con ISR (tarifa 2026), subsidio para el empleo y cuota obrera IMSS, ver el desglose por ramo y guardar el borrador en tu cuenta. Falta: exenciones de prima vacacional y horas extras y periodos menores a un mes prorrateados.",
    legalBasis: "LISR Art. 96 (tarifa mensual 2026) y Art. 93; LSS Arts. 25, 28, 36, 106, 107, 147 y 168; decreto de subsidio para el empleo (DOF 31-12-2025)",
    needs: "Salario diario o mensual y días trabajados; horas extras y prima vacacional son opcionales.",
    steps: Object.freeze(["Captura el salario diario o mensual y los días trabajados", "Agrega horas extras, prima vacacional y otras deducciones", "Calcula y revisa el desglose de ISR, subsidio e IMSS", "El borrador se guarda en tu cuenta al calcular"]),
    verifies: "ISR por renglón de la tarifa mensual 2026, subsidio para el empleo hasta $11,492.66 de base, cuotas obreras IMSS por ramo sobre el SBC y neto a pagar en centavos.",
    notDoes: "No timbra recibos, no genera CFDI de nómina, no presenta nada ante el SAT ni el IMSS, y no aplica las exenciones de ley a prima vacacional ni a horas extras.",
  }),
  Object.freeze({
    id: "monitor", icon: "!", group: "compliance", flowStep: 7, descriptionSlug: "monitor", section: "monitor", appHash: "monitor", eyebrow: "PASO 7 · REVISIÓN LOCAL", title: "Monitor fiscal", shortLabel: "Monitor fiscal",
    description: "El Monitor agrega las alertas y vencimientos reales de esta sesión en una sola vista: señales del análisis CFDI, hallazgos abiertos de Pólizas, decisiones pendientes de Conciliación, bloqueos de DIOT y advertencias de Papeles, más los vencimientos del calendario fiscal general.",
    availability: "local-review", actionLabel: "Abrir Monitor", detail: "Ya puedes: ver las alertas reales de CFDI, Pólizas, Conciliación, DIOT y Papeles con su severidad y su herramienta de origen, filtrar por severidad y origen, y consultar los vencimientos del calendario fiscal general. Con sesión iniciada, las alertas se guardan en tu cuenta y se restauran al volver. Falta: validar ante el SAT.",
    legalBasis: "Señales locales en sesión: no se valida ante el SAT ni se presentan declaraciones.",
    needs: "Señales reales registradas en esta sesión por al menos una herramienta.",
    steps: Object.freeze(["Abre el Monitor desde Herramientas", "Revisa el tablero de contadores por severidad y los vencimientos próximos", "Filtra por severidad u origen para localizar cada alerta", "Abre cada alerta en su herramienta de origen y decide qué hacer"]),
    verifies: "Alertas del análisis CFDI, hallazgos de Pólizas, pendientes de Conciliación, bloqueos de DIOT, advertencias de Papeles y vencimientos del calendario fiscal general.",
    notDoes: "No valida ante el SAT, no presenta declaraciones y no contabiliza; sin datos cargados muestra «Sin datos», no inventa alertas.",
  }),
]);

// Agrupación histórica por objetivo; la página de Herramientas ya no la usa
// para ordenar (el orden lo da flowStep), se conserva por compatibilidad.
export const TOOL_GROUPS = Object.freeze([
  Object.freeze({ id: "documents", eyebrow: "DOCUMENTOS Y ANÁLISIS", title: "Empieza por tus comprobantes", description: "Revisa archivos en el navegador y consulta hallazgos antes de continuar." }),
  Object.freeze({ id: "operations", eyebrow: "OPERACIÓN CONTABLE Y PERSONAS", title: "Preparación de operaciones", description: "Estos módulos muestran su alcance y estado; Nómina ya calcula ISR e IMSS en revisión local y el resto aún no contabiliza." }),
  Object.freeze({ id: "compliance", eyebrow: "CUMPLIMIENTO Y SEGUIMIENTO", title: "Revisión fiscal", description: "La disponibilidad se actualizará cuando haya flujos y datos verificables." }),
  Object.freeze({ id: "reports", eyebrow: "REPORTES Y TRAZABILIDAD", title: "Convierte revisiones en papeles de trabajo", description: "Explora el formato de hoja, la procedencia y las reglas antes de conectar fuentes locales autorizadas." }),
]);

export const TOOL_AVAILABILITY = Object.freeze({
  ready: Object.freeze({ label: "Listo", className: "is-ready" }),
  "local-review": Object.freeze({ label: "Revisión local", className: "is-local-review" }),
  demo: Object.freeze({ label: "Demo", className: "is-demo" }),
  requires_setup: Object.freeze({ label: "Requiere configuración", className: "is-setup" }),
  preparation: Object.freeze({ label: "En preparación", className: "is-preparation" }),
  review: Object.freeze({ label: "Requiere revisión", className: "is-review" }),
  error: Object.freeze({ label: "Error", className: "is-error" }),
});

// Pasos del flujo en orden, con los títulos de las herramientas de cada paso.
// El paso 4 agrupa Pólizas sugeridas y Libro diario; el paso 7 agrupa
// Nómina (revisión local desde el Bloque 55) y Monitor fiscal (revisión local).
export const TOOL_FLOW_STEPS = Object.freeze(
  [...new Set(TOOL_DEFINITIONS.map((tool) => tool.flowStep))].sort((a, b) => a - b).map((flowStep) => {
    const tools = TOOL_DEFINITIONS.filter((tool) => tool.flowStep === flowStep);
    return Object.freeze({
      step: flowStep,
      title: tools.map((tool) => tool.title).join(" y "),
      toolIds: Object.freeze(tools.map((tool) => tool.id)),
    });
  }),
);

// Siguiente herramienta del flujo (null en el paso 7, el último).
export function nextToolInFlow(toolId) {
  const index = TOOL_DEFINITIONS.findIndex((tool) => tool.id === toolId);
  if (index < 0) return null;
  const current = TOOL_DEFINITIONS[index];
  if (current.flowStep >= 7) return null;
  return TOOL_DEFINITIONS[index + 1] ?? null;
}

// Página pública /descripcion/<slug> de cada herramienta y sección in-app
// a la que lleva el destino tras el registro (destino = descriptionSlug).
export const TOOL_DESCRIPTION_SLUGS = Object.freeze(TOOL_DEFINITIONS.map((tool) => tool.descriptionSlug));

// Contador de herramientas por estado, desde el catálogo (misma fuente
// que el panel de Herramientas, las fichas de /descripcion/* y la
// portada). Las categorías en cero se omiten, para no anunciar «0 demo».
export function formatToolCounts() {
  const parts = [
    [TOOL_DEFINITIONS.filter((tool) => tool.availability === "ready").length, "Listo"],
    [TOOL_DEFINITIONS.filter((tool) => tool.availability === "local-review").length, "revisión local"],
    [TOOL_DEFINITIONS.filter((tool) => tool.availability === "demo").length, "demo"],
    [TOOL_DEFINITIONS.filter((tool) => tool.availability === "preparation").length, "en preparación"],
  ].filter(([count]) => count > 0);
  return parts.map(([count, label]) => `${count} ${label}`).join(" · ");
}

export function toolById(toolId) {
  return TOOL_DEFINITIONS.find((tool) => tool.id === toolId) ?? null;
}

// Etiqueta corta de una herramienta (p. ej. "Contabilidad" para Pólizas
// sugeridas). Fuente única para panel, shell e indicadores: antes vivía
// duplicada en src/tools/panel.js (TOOL_LABELS).
export function toolShortLabel(toolId) {
  const tool = toolById(toolId);
  return tool?.shortLabel ?? tool?.title ?? null;
}

// Encabezado del shell para una herramienta, desde el catálogo. El shell
// usa estos valores por defecto; cada workspace puede sobrescribir
// eyebrow, title o description cuando su vista lo necesita.
export function toolShellHeader(toolId) {
  const tool = toolById(toolId);
  if (!tool) return null;
  return Object.freeze({
    eyebrow: tool.eyebrow,
    title: tool.title,
    description: tool.description,
    actionLabel: tool.actionLabel,
  });
}

export function toolByDescriptionSlug(slug) {
  return TOOL_DEFINITIONS.find((tool) => tool.descriptionSlug === slug) ?? null;
}

