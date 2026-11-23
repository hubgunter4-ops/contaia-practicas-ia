import { toolById } from "../tools/catalog.js";

const MAX_LENGTHS = Object.freeze({
  id: 80,
  title: 160,
  intro: 500,
  scenario: 700,
  question: 400,
  hint: 500,
  label: 180,
});

function limit(value, length) {
  return String(value ?? "").trim().slice(0, length);
}

function safeLabels(rubric = []) {
  return Array.isArray(rubric)
    ? rubric.map((criterion) => limit(criterion?.label, MAX_LENGTHS.label)).filter(Boolean).slice(0, 12)
    : [];
}

function reconciliationSummary(exercise) {
  const bankCount = Array.isArray(exercise?.bank) ? exercise.bank.length : 0;
  const ledgerCount = Array.isArray(exercise?.ledger) ? exercise.ledger.length : 0;
  return [
    bankCount ? `${bankCount} movimientos en el extracto simulado` : "",
    ledgerCount ? `${ledgerCount} movimientos en el libro auxiliar simulado` : "",
  ].filter(Boolean).join("; ");
}

/**
 * Normaliza un ejercicio sin DOM, red ni datos de respuesta del estudiante.
 * La solución modelo solo entra en el contexto después de la etapa compare.
 */
export function toTutorContext(exercise, stage = "attempt") {
  const source = exercise && typeof exercise === "object" ? exercise : {};
  const kind = ["prompt", "written", "quiz", "reconciliation"].includes(source.kind) ? source.kind : "unknown";
  const isRevealed = stage === "compare";
  return Object.freeze({
    id: limit(source.id, MAX_LENGTHS.id),
    title: limit(source.title, MAX_LENGTHS.title),
    kind,
    intro: limit(source.intro, MAX_LENGTHS.intro),
    scenario: limit(source.scenario, MAX_LENGTHS.scenario) || reconciliationSummary(source),
    question: limit(source.question, MAX_LENGTHS.question),
    stage: limit(stage, 40),
    hint: limit(source.hint, MAX_LENGTHS.hint),
    rubricLabels: safeLabels(source.rubric),
    hasModelExplanation: Boolean(source.explanation || source.solution),
    modelExplanation: isRevealed ? limit(source.explanation || source.solution, 900) : "",
  });
}

export { MAX_LENGTHS };

// Fase 4 — ayuda contextual de Nora por herramienta: el texto cambia
// según la herramienta y según los datos disponibles en esta sesión.
// `data.hasAnalysis` indica que existe un análisis de CFDI local;
// `data.hasData` indica que la herramienta tiene datos en esta sesión
// (borradores, archivo cargado, operaciones preparadas o alertas).
// Sin herramienta conocida, el texto es genérico y no inventa datos.
const NORA_TOOL_COPY = Object.freeze({
  cfdi: Object.freeze({
    withData: "Tienes un análisis listo. Pregunta por sus alertas, pagos y siguientes pasos; la respuesta usa solo el análisis local.",
    withoutData: "Analiza un lote de CFDI para preguntar a Nora por sus alertas y pagos.",
  }),
  "cfdi-ai": Object.freeze({
    withData: "Pregunta por las alertas y los pagos del análisis local; el texto proviene del archivo, no de registros de la nube.",
    withoutData: "Analiza primero un CFDI para que Nora pueda explicarte sus alertas y pagos.",
  }),
  reconciliation: Object.freeze({
    withData: "Tienes un archivo cargado. Pregunta por las diferencias entre banco y libro antes de conciliar.",
    withoutData: "Carga tu archivo de movimientos para preguntar a Nora por las diferencias entre banco y libro.",
  }),
  accounting: Object.freeze({
    withData: "Tienes borradores de pólizas. Pregunta por sus cuentas y su cuadre antes de contabilizar.",
    withoutData: "Genera un borrador desde CFDI para preguntar a Nora por sus cuentas y su cuadre.",
  }),
  ledger: Object.freeze({
    withData: "Tienes asientos en esta sesión. Pregunta por su balanza y por los movimientos de una cuenta.",
    withoutData: "Crea un asiento para preguntar a Nora por su balanza y por los movimientos de una cuenta.",
  }),
  diot: Object.freeze({
    withData: "Tienes operaciones preparadas. Pregunta por el archivo oficial y por los datos que le faltan.",
    withoutData: "Selecciona CFDI con IVA para preparar la DIOT y preguntar a Nora por su archivo oficial.",
  }),
  workpapers: Object.freeze({
    withData: "Tienes un papel de trabajo en esta sesión. Pregunta por sus cifras y por la evidencia que lo respalda.",
    withoutData: "Autoriza tus CFDI para construir un papel de trabajo y preguntar a Nora por sus cifras.",
  }),
  payroll: Object.freeze({
    withData: "Tienes un cálculo de nómina. Pregunta por su ISR, subsidio e IMSS.",
    withoutData: "Calcula un neto mensual para preguntar a Nora por su desglose de ISR, subsidio e IMSS.",
  }),
  monitor: Object.freeze({
    withData: "Tienes señales en esta sesión. Pregunta por su severidad y por su origen.",
    withoutData: "Sin señales en esta sesión: el Monitor muestra «Sin datos» hasta que una herramienta registre alertas.",
  }),
  "pagos-tabla": Object.freeze({
    withData: "Tienes filas en la tabla de complementos de pago. Pregunta por la diferencia aritmética (saldo anterior − pagado − insoluto) y por qué filas quedan en «Revisar».",
    withoutData: "Genera la tabla desde el análisis CFDI, captura filas a mano o pídele a Nora que la cree: te devuelve las filas en JSON y tú las revisas antes de descargar el Excel.",
  }),
  "tablas-hibrido": Object.freeze({
    withData: "Tienes una tabla en armado con totales y validaciones. Pregunta por qué filas quedan en «Revisar» o pide otra propuesta de plantilla y columnas.",
    withoutData: "Selecciona celdas de la hoja de origen y conviértelas en columnas, o pídele a Nora una propuesta: te devuelve plantilla y columnas en JSON y tú las revisas antes de exportar.",
  }),
});

export function noraToolContext(toolId, data = {}) {
  const tool = toolById(toolId);
  if (!tool) {
    return Object.freeze({
      title: "Nora te acompaña con contexto",
      description: "Pregunta sobre el uso de esta herramienta o pide orientación educativa. Abrir el asistente no comparte tus datos ni tus archivos.",
    });
  }
  const copy = NORA_TOOL_COPY[tool.id];
  const hasData = tool.id === "cfdi" || tool.id === "cfdi-ai" ? data?.hasAnalysis === true : data?.hasData === true;
  return Object.freeze({
    title: `Nora te acompaña en ${tool.title}`,
    description: copy ? (hasData ? copy.withData : copy.withoutData) : "Pregunta sobre el uso de esta herramienta o pide orientación educativa.",
  });
}
