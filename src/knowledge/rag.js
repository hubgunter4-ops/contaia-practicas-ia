// RAG para Nora con conexión: recuperación + contexto con citas + DLP
import { retrieveForMode } from "./retrieval.js";
import { buildAnswer } from "./schema.js";

const SENSITIVE_PATTERNS = [
  /\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b/i, // RFC
  /\b[A-Z]{4}\d{6}[A-Z]{6}\d{2}\b/i, // CURP-ish
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/, // cuenta
  /<cfdi:Comprobante/i,
  /\bUUID\b.*[0-9a-f-]{36}/i,
];

export function dlpCheck(text) {
  const hits = SENSITIVE_PATTERNS.filter((re) => re.test(String(text ?? "")));
  return { blocked: hits.length > 0, hits: hits.length };
}

export function buildRagContext(fichas, query, { mode = "educativo", topK = 4, moduleId = null } = {}) {
  let results = retrieveForMode(fichas, query, mode, { topK: topK + 2 });
  if (moduleId) {
    results = results.map((r) => ({ ...r, score: r.score + (r.ficha.related?.includes(moduleId) ? 2 : 0) })).sort((a, b) => b.score - a.score).slice(0, topK);
  } else {
    results = results.slice(0, topK);
  }
  const citations = results.map((r, i) => ({
    n: i + 1,
    id: r.ficha.id,
    title: r.ficha.title,
    fundamento: r.ficha.fundamento,
    vigencia: r.ficha.vigencia,
    score: r.score,
  }));
  const contextText = results.map((r, i) => {
    const f = r.ficha;
    return `[${i + 1}] ${f.title} — ${f.fundamento} (${f.vigencia})\n${f.answer}\nEjemplo: ${f.ejemplo ?? ""}\nSeñal: ${f.senal ?? ""}`;
  }).join("\n\n");
  return { results, citations, contextText };
}

export function ragSystemInstruction({ mode = "educativo" } = {}) {
  const base = "Usa exclusivamente el contexto recuperado. No inventes normas, artículos, tasas ni fechas. Cita el fundamento cuando afirmes una norma. Si falta régimen, ejercicio o periodo, dilo y pide el dato. Distingue orientación de asesoría profesional.";
  if (mode === "cliente-real") return base + " Modo cliente real: solo fichas aprobadas, marca revisión humana requerida, abstente si no hay ficha aprobada.";
  if (mode === "herramientas") return base + " Modo herramientas: apoyo operativo para clientes reales, da pasos concretos y cálculos, marca revisión humana requerida antes de registrar, declarar o pagar.";
  return base + " Modo educativo: usa datos ficticios, pregunta antes de mostrar en práctica, corrige en 3 capas.";
}
