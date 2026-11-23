// Validador de lenguaje de contador técnico
import { containsBannedJargon } from "./schema.js";
import { FISCAL_GLOSSARY } from "./fiscal-glossary.js";

export function validateTechnicalLanguage(text) {
  const banned = containsBannedJargon(text);
  return { ok: banned.length === 0, banned };
}

export function findTermsInText(text) {
  const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const n = norm(text);
  return FISCAL_GLOSSARY.filter((e) => {
    const t = norm(e.term);
    return n.includes(t) || t.split(/\s+/).some((w) => w.length >= 4 && n.includes(w));
  });
}

export function templateAnswer(ficha, { mode = "educativo" } = {}) {
  const lines = [];
  lines.push(ficha.answer.trim());
  if (ficha.fundamento && ficha.fundamento !== "—") lines.push(`Fundamento: ${ficha.fundamento}.`);
  if (ficha.ejemplo) lines.push(`Ejemplo: ${ficha.ejemplo}`);
  if (ficha.senal) lines.push(`Señal: ${ficha.senal}`);
  if (ficha.siguientePaso) lines.push(ficha.siguientePaso);
  if (mode === "cliente-real") lines.push("Requiere revisión humana antes de registrar, declarar o pagar.");
  return lines.join("\n\n");
}
