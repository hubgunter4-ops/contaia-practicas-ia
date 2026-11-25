import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveNoraMode, modeConfig } from "../src/knowledge/modes.js";
import { answerLocalTutor } from "../src/tutor/local-tutor.js";

test("Aprende es educativo", () => {
  assert.equal(resolveNoraMode({ section: "course", context: {} }), "educativo");
  assert.equal(resolveNoraMode({ section: "lab", context: {} }), "educativo");
  assert.equal(resolveNoraMode({ section: "study", context: {} }), "educativo");
});

test("Herramientas es herramientas", () => {
  assert.equal(resolveNoraMode({ section: "advisor", context: {}, returnSection: "journal" }), "herramientas");
  assert.equal(resolveNoraMode({ section: "advisor", context: { mode: "herramientas" } }), "herramientas");
  assert.equal(resolveNoraMode({ section: "advisor", context: { toolKey: "cfdi" } }), "herramientas");
});

test("advisor desde Aprende es educativo", () => {
  assert.equal(resolveNoraMode({ section: "advisor", context: {}, returnSection: "course" }), "educativo");
  assert.equal(resolveNoraMode({ section: "advisor", context: {} }), "educativo");
});

test("config por modo", () => {
  assert.equal(modeConfig("educativo").coaching, true);
  assert.equal(modeConfig("herramientas").coaching, false);
  assert.equal(modeConfig("herramientas").requireHumanReview, true);
});

test("tutor local marca modo", () => {
  const edu = answerLocalTutor("qué es el RESICO", { context: { section: "course" } });
  assert.equal(edu.noraMode, "educativo");
  const her = answerLocalTutor("qué es el RESICO", { context: { section: "advisor", mode: "herramientas", returnSection: "journal" } });
  assert.equal(her.noraMode, "herramientas");
  assert.match(her.text, /Revisión humana/);
});
