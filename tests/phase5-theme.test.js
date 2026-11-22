// ContaIA · Fase 5e: modo oscuro de Herramientas.
// Cubre: preferencia por defecto clara, lectura/escritura en
// localStorage, cambio claro ↔ oscuro sin lanzar, y etiqueta del botón.
// El tema solo afecta a las Herramientas (.app-shell--fiscal con
// .tools-page); fuera de ellas nada cambia.
import test from "node:test";
import assert from "node:assert/strict";
import {
  TOOLS_THEME_STORAGE_KEY, applyToolsTheme, currentToolsTheme,
  readToolsTheme, toggleToolsTheme, toolsThemeToggleLabel,
} from "../src/app/tools-theme.js";
import { renderToolHeader } from "../src/tools/tool-shell.js";

function fakeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    _store: store,
  };
}

test("Fase 5e: sin preferencia guardada el tema es claro", () => {
  assert.equal(readToolsTheme(fakeStorage()), "light");
  assert.equal(readToolsTheme(null), "light");
});

test("Fase 5e: la preferencia guardada 'dark' se lee; valores inválidos son claro", () => {
  assert.equal(readToolsTheme(fakeStorage({ [TOOLS_THEME_STORAGE_KEY]: "dark" })), "dark");
  assert.equal(readToolsTheme(fakeStorage({ [TOOLS_THEME_STORAGE_KEY]: "auto" })), "light");
  assert.equal(readToolsTheme(fakeStorage({ [TOOLS_THEME_STORAGE_KEY]: "DARK" })), "light");
});

test("Fase 5e: aplicar un tema lo persiste y lo devuelve", () => {
  const storage = fakeStorage();
  assert.equal(applyToolsTheme("dark", { storage }), "dark");
  assert.equal(storage.getItem(TOOLS_THEME_STORAGE_KEY), "dark");
  assert.equal(applyToolsTheme("sepia", { storage }), "light");
  assert.equal(storage.getItem(TOOLS_THEME_STORAGE_KEY), "light");
});

test("Fase 5e: sin localStorage disponible no lanza y devuelve claro", () => {
  const broken = { getItem: () => { throw new Error("sin acceso"); }, setItem: () => { throw new Error("sin acceso"); } };
  assert.equal(readToolsTheme(broken), "light");
  assert.equal(applyToolsTheme("dark", { storage: broken }), "dark");
});

test("Fase 5e: la etiqueta del botón es la acción opuesta al tema vigente", () => {
  assert.equal(toolsThemeToggleLabel("light"), "Modo oscuro");
  assert.equal(toolsThemeToggleLabel("dark"), "Modo claro");
});

test("Fase 5e: el encabezado del shell incluye el interruptor de tema", () => {
  const html = renderToolHeader({
    id: "cfdi", eyebrow: "HERRAMIENTA", title: "CFDI",
    description: "Analiza comprobantes.", statusLabel: "Listo", statusKind: "ready",
  });
  assert.match(html, /data-tools-theme-toggle/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /Modo oscuro/);
});

test("Fase 5e: currentToolsTheme es claro sin DOM ni preferencia", () => {
  assert.equal(currentToolsTheme(), "light");
});

test("Fase 5e: toggleToolsTheme cambia y persiste sin DOM", () => {
  const storage = fakeStorage({ [TOOLS_THEME_STORAGE_KEY]: "light" });
  globalThis.localStorage = storage;
  try {
    assert.equal(toggleToolsTheme(), "dark");
    assert.equal(storage.getItem(TOOLS_THEME_STORAGE_KEY), "dark");
    assert.equal(toggleToolsTheme(), "light");
  } finally {
    delete globalThis.localStorage;
  }
});
