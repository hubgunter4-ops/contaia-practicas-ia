import { test } from "node:test";
import assert from "node:assert/strict";
import { FISCAL_KB } from "../src/knowledge/fiscal-kb.js";
import { validateKB } from "../src/knowledge/schema.js";
import { buildIndex, searchKB } from "../src/knowledge/retrieval.js";
import { answerLocalTutor } from "../src/tutor/local-tutor.js";

test("KB integrada valida", () => {
  assert.deepEqual(validateKB(FISCAL_KB), []);
  assert.ok(FISCAL_KB.length >= 18);
});

test("retrieval en repo encuentra RESICO", () => {
  const idx = buildIndex(FISCAL_KB);
  const r = searchKB(idx, "resico", { topK: 2 });
  assert.ok(r.length > 0);
  assert.equal(r[0].ficha.id, "resico");
});

test("tutor local sigue respondiendo temas conocidos", () => {
  const result = answerLocalTutor("qué es el RESICO");
  const txt = typeof result === "string" ? result : result.text;
  assert.match(txt, /RESICO|113-E/);
});
