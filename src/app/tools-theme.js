// ContaIA · Modo oscuro de Herramientas (Fase 5e).
//
// Opt-in, solo para las Herramientas, por defecto claro. La preferencia
// vive en localStorage (`contaia.tools.theme.v1` = "light" | "dark") y se
// aplica como atributo `data-tools-theme` en el `.app-shell--fiscal`
// que monta main.js; las variables oscuras viven en
// src/app/platform-theme.css bajo
// `.app-shell--fiscal[data-tools-theme="dark"]:has(.tools-page)`.
// No hay cambio automático por `prefers-color-scheme`: el usuario elige.
// Fuera de Herramientas (landing, Aula, Estudio, Nora) nada cambia.

export const TOOLS_THEME_STORAGE_KEY = "contaia.tools.theme.v1";
export const TOOLS_THEME_LIGHT = "light";
export const TOOLS_THEME_DARK = "dark";

/** Lee la preferencia guardada (localStorage por defecto); cualquier
 *  valor inválido o ausente es claro. */
export function readToolsTheme(storage = getStorage()) {
  try {
    const stored = storage?.getItem?.(TOOLS_THEME_STORAGE_KEY);
    return stored === TOOLS_THEME_DARK ? TOOLS_THEME_DARK : TOOLS_THEME_LIGHT;
  } catch {
    return TOOLS_THEME_LIGHT;
  }
}

function getStorage() {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function getShellElement() {
  try {
    if (typeof globalThis.document === "undefined") return null;
    return globalThis.document.querySelector(".app-shell--fiscal");
  } catch {
    return null;
  }
}

/** Tema vigente: el atributo del shell si existe, si no lo guardado. */
export function currentToolsTheme() {
  const shell = getShellElement();
  const attribute = shell?.getAttribute?.("data-tools-theme");
  if (attribute === TOOLS_THEME_DARK || attribute === TOOLS_THEME_LIGHT) return attribute;
  return readToolsTheme(getStorage());
}

/**
 * Aplica un tema: atributo en el shell + persistencia. Devuelve el tema
 * aplicado. Nunca lanza. Sin shell (por ejemplo, en tests de Node) solo
 * persiste la preferencia.
 */
export function applyToolsTheme(theme, { storage = getStorage() } = {}) {
  const next = theme === TOOLS_THEME_DARK ? TOOLS_THEME_DARK : TOOLS_THEME_LIGHT;
  try {
    storage?.setItem?.(TOOLS_THEME_STORAGE_KEY, next);
  } catch { /* La preferencia se puede volver a elegir. */ }
  const shell = getShellElement();
  try {
    shell?.setAttribute?.("data-tools-theme", next);
  } catch { /* Sin shell no hay nada que pintar. */ }
  syncToolsThemeButtons(next);
  return next;
}

/** Cambia claro ↔ oscuro y devuelve el tema nuevo. Nunca lanza. */
export function toggleToolsTheme() {
  return applyToolsTheme(currentToolsTheme() === TOOLS_THEME_DARK ? TOOLS_THEME_LIGHT : TOOLS_THEME_DARK);
}

/** Etiqueta del botón para el tema vigente. */
export function toolsThemeToggleLabel(theme = currentToolsTheme()) {
  return theme === TOOLS_THEME_DARK ? "Modo claro" : "Modo oscuro";
}

/** Sincroniza la etiqueta y aria-pressed de todos los botones del tema. */
export function syncToolsThemeButtons(theme = currentToolsTheme()) {
  try {
    if (typeof globalThis.document === "undefined") return;
    for (const button of globalThis.document.querySelectorAll("[data-tools-theme-toggle]")) {
      button.textContent = toolsThemeToggleLabel(theme);
      button.setAttribute("aria-pressed", theme === TOOLS_THEME_DARK ? "true" : "false");
    }
  } catch { /* Sin DOM no hay botones que sincronizar. */ }
}
