import test from "node:test";
import assert from "node:assert/strict";
import {
  TERMS_SECTIONS,
  COOKIE_SECTIONS,
  CONTACT_TOPICS,
  COOKIE_CONSENT_KEY,
  CONTACT_STORAGE_KEY,
  readCookieConsent,
  saveCookieConsent,
  readContactMessages,
  saveContactMessage,
} from "../src/legal/legal-pages.js";

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

test("los términos cubren los temas exigidos y no venden nada", () => {
  const text = TERMS_SECTIONS.map((s) => `${s.title} ${s.paragraphs.join(" ")}`).join(" ");
  for (const required of [
    "Qué es ContaIA",
    "NO ofrece asesoría",
    "Cuentas",
    "Uso aceptable",
    "Propiedad intelectual",
    "Limitación de responsabilidad",
    "Cambios",
    "Ley aplicable",
    "México",
  ]) {
    assert.ok(text.includes(required), `falta en términos: ${required}`);
  }
  assert.equal(TERMS_SECTIONS.length, 9);
  assert.ok(!/\$\d+|comprar|precio|suscripción/i.test(text), "los términos no deben mostrar precios ni compras");
});

test("la política de cookies dice que no hay cookies de terceros de publicidad", () => {
  const text = COOKIE_SECTIONS.map((s) => `${s.title} ${s.paragraphs.join(" ")}`).join(" ");
  assert.match(text, /no usa cookies de terceros/i);
  assert.match(text, /publicidad/i);
  assert.ok(COOKIE_SECTIONS.length >= 3);
});

test("el consentimiento de cookies se guarda y se lee en localStorage", () => {
  const storage = memoryStorage();
  assert.equal(readCookieConsent(storage), null);
  assert.equal(saveCookieConsent("accepted", storage), "accepted");
  assert.equal(storage.getItem(COOKIE_CONSENT_KEY), "accepted");
  assert.equal(readCookieConsent(storage), "accepted");
  saveCookieConsent("rejected", storage);
  assert.equal(readCookieConsent(storage), "rejected");
  assert.throws(() => saveCookieConsent("tal-vez", storage), /accepted o rejected/);
});

test("el formulario de contacto valida y guarda solo en local", () => {
  const storage = memoryStorage();
  assert.deepEqual(readContactMessages(storage), []);
  assert.throws(() => saveContactMessage({ name: "", email: "a@b.com", topic: "curso", message: "Hola, tengo una duda." }, storage), /nombre/);
  assert.throws(() => saveContactMessage({ name: "Ana", email: "no-es-correo", topic: "curso", message: "Hola, tengo una duda." }, storage), /correo/);
  assert.throws(() => saveContactMessage({ name: "Ana", email: "ana@correo.com", topic: "curso", message: "Hola" }, storage), /10 caracteres/);
  const entry = saveContactMessage({ name: "Ana", email: "ana@correo.com", topic: "curso", message: "Hola, tengo una duda sobre el módulo 2." }, storage);
  assert.equal(entry.sent, false);
  assert.match(entry.note, /solo en este navegador/);
  const saved = readContactMessages(storage);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].email, "ana@correo.com");
  assert.equal(storage.getItem(CONTACT_STORAGE_KEY).includes("ana@correo.com"), true);
});

test("los temas de contacto están definidos", () => {
  assert.deepEqual(CONTACT_TOPICS.map(([value]) => value), ["cuenta", "cfdi", "curso", "nora", "otro"]);
});
