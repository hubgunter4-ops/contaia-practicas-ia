// Contrato de ficha de conocimiento para Nora (clientes reales)
// Valida fichas y aplica reglas de modo educativo vs cliente real.

export const REVIEW_STATUSES = Object.freeze(["draft", "reviewed", "approved"]);
export const KINDS = Object.freeze(["fiscal", "contable", "glosario", "procedimiento"]);
export const MODES = Object.freeze(["educativo", "herramientas", "cliente-real"]);

const ID_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;
const FUNDAMENTO_RE = /\b(LISR|LIVA|CFF|LFT|NIF|CINIF|Art\.|Arts\.)\b/i;

export function normalizeText(value) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!.,;:()"]/g, " ").replace(/\s+/g, " ").trim();
}

export function validateFicha(ficha) {
  const errors = [];
  if (!ficha || typeof ficha !== "object") return ["ficha debe ser objeto"];
  if (typeof ficha.id !== "string" || !ID_RE.test(ficha.id)) errors.push("id inválido (kebab-case)");
  if (typeof ficha.title !== "string" || !ficha.title.trim()) errors.push("title requerido");
  if (!KINDS.includes(ficha.kind)) errors.push("kind inválido");
  if (!Array.isArray(ficha.keywords) || ficha.keywords.length === 0) errors.push("keywords requerido");
  if (typeof ficha.answer !== "string" || ficha.answer.trim().length < 20) errors.push("answer requerido (>=20 caracteres)");
  if (ficha.kind === "fiscal" && (typeof ficha.fundamento !== "string" || !FUNDAMENTO_RE.test(ficha.fundamento))) {
    errors.push("fundamento con artículo requerido para kind fiscal");
  }
  if (!REVIEW_STATUSES.includes(ficha.reviewStatus)) errors.push("reviewStatus inválido");
  if (ficha.reviewStatus === "approved") {
    if (!ficha.reviewer || !String(ficha.reviewer).trim()) errors.push("approved requiere reviewer");
    if (!ficha.reviewedAt || !/^\d{4}-\d{2}-\d{2}$/.test(ficha.reviewedAt)) errors.push("approved requiere reviewedAt ISO");
    if (!Array.isArray(ficha.mode) || !ficha.mode.includes("cliente-real")) errors.push("approved debe incluir mode cliente-real");
  }
  return errors;
}

export function validateKB(fichas) {
  const errors = [];
  const seen = new Set();
  for (const f of fichas) {
    if (seen.has(f.id)) errors.push(`id duplicado: ${f.id}`);
    seen.add(f.id);
    for (const e of validateFicha(f)) errors.push(`${f.id}: ${e}`);
  }
  return errors;
}

export function fichasForMode(fichas, mode) {
  if (mode === "cliente-real") return fichas.filter((f) => f.reviewStatus === "approved" && Array.isArray(f.mode) && f.mode.includes("cliente-real"));
  return fichas; // educativo y herramientas: todas (herramientas marca revisión humana)
}

export function shouldAbstain({ ficha, mode, hasRequiredContext = true }) {
  if (!ficha) return { abstain: true, reason: "sin-ficha" };
  if (mode === "cliente-real") {
    if (ficha.reviewStatus !== "approved") return { abstain: true, reason: "no-aprobada" };
    if (!hasRequiredContext) return { abstain: true, reason: "falta-contexto" };
  }
  if (mode === "herramientas" && !hasRequiredContext) return { abstain: false, reason: "falta-contexto-requiere-revision" };
  return { abstain: false, reason: null };
}

export function buildAnswer(ficha, { mode = "educativo" } = {}) {
  const parts = [ficha.answer.trim()];
  if (ficha.fundamento) parts.push(`Fundamento: ${ficha.fundamento}.`);
  if (ficha.ejemplo) parts.push(`Ejemplo: ${ficha.ejemplo}`);
  if (ficha.senal) parts.push(`Señal: ${ficha.senal}`);
  if (ficha.siguientePaso) parts.push(ficha.siguientePaso);
  if (mode === "cliente-real" || mode === "herramientas") parts.push("Requiere revisión humana antes de registrar, declarar o pagar.");
  return parts.join("\n\n");
}

export const BANNED_JARGON = Object.freeze([
  "router determinista", "planner remoto", "cfdi.summary", "web worker", "rls", "id local opaco", "modo: openai",
]);

export function containsBannedJargon(text) {
  const n = normalizeText(text);
  return BANNED_JARGON.filter((j) => n.includes(normalizeText(j)));
}
