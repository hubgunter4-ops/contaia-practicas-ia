import { test } from "node:test";
import assert from "node:assert/strict";
import { FISCAL_KB } from "../src/knowledge/fiscal-kb.js";
import { validateKB, containsBannedJargon } from "../src/knowledge/schema.js";
import { buildRagContext, dlpCheck } from "../src/knowledge/rag.js";
import { validateTechnicalLanguage } from "../src/knowledge/language.js";
import { answerLocalTutor } from "../src/tutor/local-tutor.js";
import { resolveNoraMode } from "../src/knowledge/modes.js";

// Batería de evaluación Fase 7: educativo vs herramientas, citas, DLP, lenguaje
const EDU_QUESTIONS = [
  { q: "qué es un prompt", expect: /prompt/i },
  { q: "qué es el RESICO", expect: /RESICO|113-E/ },
  { q: "qué es el IVA", expect: /IVA|16%/ },
  { q: "qué es una conciliación", expect: /conciliaci/i },
  { q: "qué es la balanza de comprobación", expect: /balanza/i },
];

const HER_QUESTIONS = [
  { q: "qué es el RESICO", expect: /Revisión humana/ },
  { q: "cómo calculo IVA de 10000", expect: /IVA|1600|11600/ },
  { q: "qué es un CFDI", expect: /CFDI|UUID/ },
];

test("KB completa valida y sin jerga", () => {
  assert.deepEqual(validateKB(FISCAL_KB), []);
  for (const f of FISCAL_KB) {
    assert.deepEqual(containsBannedJargon(f.answer + f.title), [], `${f.id} tiene jerga`);
    assert.equal(validateTechnicalLanguage(f.answer).ok, true, `${f.id} lenguaje`);
  }
});

test("modo educativo responde temas Aprende", () => {
  for (const { q, expect } of EDU_QUESTIONS) {
    const r = answerLocalTutor(q, { context: { section: "course", mode: "educativo" } });
    const txt = typeof r === "string" ? r : r.text;
    assert.match(txt, expect, q);
    assert.equal(r.noraMode, "educativo");
  }
});

test("modo herramientas marca revisión humana", () => {
  for (const { q, expect } of HER_QUESTIONS) {
    const r = answerLocalTutor(q, { context: { section: "advisor", mode: "herramientas", returnSection: "journal" } });
    const txt = typeof r === "string" ? r : r.text;
    assert.match(txt, expect, q);
    assert.equal(r.noraMode, "herramientas");
  }
});

test("RAG educativo devuelve citas con fundamento", () => {
  const { citations, contextText } = buildRagContext(FISCAL_KB, "RESICO", { mode: "educativo", topK: 2 });
  assert.ok(citations.length > 0);
  assert.ok(citations[0].fundamento);
  assert.match(contextText, /Fundamento|RESICO/);
});

test("RAG herramientas devuelve citas y no abstiene por draft", () => {
  const { citations } = buildRagContext(FISCAL_KB, "IVA", { mode: "herramientas", topK: 2 });
  assert.ok(citations.length > 0);
});

test("DLP bloquea datos sensibles", () => {
  assert.equal(dlpCheck("Mi RFC es ABC010101ABC").blocked, true);
  assert.equal(dlpCheck("hola qué es el IVA").blocked, false);
});

test("separación de modos por origen", () => {
  assert.equal(resolveNoraMode({ section: "course" }), "educativo");
  assert.equal(resolveNoraMode({ section: "advisor", returnSection: "cfdi" }), "herramientas");
  assert.equal(resolveNoraMode({ section: "advisor", returnSection: "course" }), "educativo");
});
