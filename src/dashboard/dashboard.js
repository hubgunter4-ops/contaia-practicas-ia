// Dashboard único ContaIA — modo del SPA real (rama preview, no fusionar).
//
// El tablero NO es una página aparte ni una copia de las herramientas:
// es un modo de la app real (src/main.js). Cuando está activo, la cáscara
// muestra siempre la barra de contexto (Usuario → RFC → Sesión, con los
// mismos valores del Creador: breadcrumbPagos) y las pestañas Pasos 1–7;
// el contenido de cada pestaña es la sección real de la herramienta, con
// su isla real montada por el sincronizador de main.js. Por eso el
// guardado, Nora, los handoffs entre herramientas y el Monitor siguen
// siendo los de producción: nada se reimplementa aquí.
//
// Este módulo es deliberadamente puro (sin DOM salvo el actualizador del
// indicador de guardado) para poder probarlo con node --test sin navegador.
// La navegación usa los dos mecanismos que ya existen en main.js:
//  - data-section: para las secciones de su lista blanca (cfdi, advisor,
//    reconciliation, diot, workpapers, monitor, tools).
//  - data-tool-action: para pagos, hibrido y payroll, que NO están en esa
//    lista blanca y se abren desde el panel con data-tool-action
//    (pagos-tabla, tablas-hibrido, payroll, accounting → journal, ledger).

export const DASHBOARD_HASH = "dashboard";

// Pestañas en orden de flujo (Bloque 5 del catálogo). `tool` es el id de
// src/tools/catalog.js; `section` es la sección real de main.js.
export const DASHBOARD_TABS = Object.freeze([
  Object.freeze({ paso: 1, tool: "cfdi", label: "CFDI 4.0", section: "cfdi", navType: "section", navValue: "cfdi" }),
  Object.freeze({ paso: 2, tool: "cfdi-ai", label: "Asistente IA CFDI", section: "advisor", navType: "section", navValue: "advisor" }),
  Object.freeze({ paso: 2, tool: "pagos-tabla", label: "Tablas de complementos", section: "pagos", navType: "tool-action", navValue: "pagos-tabla" }),
  Object.freeze({ paso: 2, tool: "tablas-hibrido", label: "Creador de Pagos 2.0", section: "hibrido", navType: "tool-action", navValue: "tablas-hibrido" }),
  Object.freeze({ paso: 3, tool: "reconciliation", label: "Conciliación bancaria", section: "reconciliation", navType: "section", navValue: "reconciliation" }),
  Object.freeze({ paso: 4, tool: "accounting", label: "Pólizas sugeridas", section: "journal", navType: "tool-action", navValue: "accounting" }),
  Object.freeze({ paso: 4, tool: "ledger", label: "Libro diario", section: "ledger", navType: "tool-action", navValue: "ledger" }),
  Object.freeze({ paso: 5, tool: "diot", label: "DIOT", section: "diot", navType: "section", navValue: "diot" }),
  Object.freeze({ paso: 6, tool: "workpapers", label: "Papeles de trabajo IA", section: "workpapers", navType: "section", navValue: "workpapers" }),
  Object.freeze({ paso: 7, tool: "payroll", label: "Nómina", section: "payroll", navType: "tool-action", navValue: "payroll" }),
  Object.freeze({ paso: 7, tool: "monitor", label: "Monitor fiscal", section: "monitor", navType: "section", navValue: "monitor" }),
  Object.freeze({ paso: 0, tool: "tools", label: "Panel de herramientas", section: "tools", navType: "section", navValue: "tools" }),
]);

// Secciones en las que el modo tablero se mantiene. Fuera de ellas
// (Aprende, aula, estudio) el modo se apaga al navegar.
export const DASHBOARD_SECTIONS = Object.freeze([
  "tools", "advisor", "cfdi", "reconciliation", "journal", "ledger",
  "diot", "workpapers", "monitor", "payroll", "pagos", "hibrido",
]);

export function isDashboardSection(section) {
  return DASHBOARD_SECTIONS.includes(String(section || ""));
}

export function dashboardTabForSection(section) {
  return DASHBOARD_TABS.find((tab) => tab.section === section) ?? null;
}

// Entrada por URL: `#dashboard` enciende el modo y aterriza en la
// herramienta que ya estaba restaurada (o en CFDI, origen de la cadena).
// Cualquier otro hash no toca el modo.
export function resolveDashboardEntry({ hash = "", section = "" } = {}) {
  const clean = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  if (clean !== DASHBOARD_HASH) return { dashboardMode: false, section };
  return {
    dashboardMode: true,
    section: isDashboardSection(section) ? section : "cfdi",
  };
}

export function escapeHtmlDashboard(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Estado del indicador de guardado. "sin-sesion": sin usuario no hay
// guardado en la nube (los borradores viven solo en sessionStorage).
export function dashboardSaveLabel(saveState = "guardado") {
  if (saveState === "guardando") return "Guardando…";
  if (saveState === "sin-sesion") return "Sin sesión: se guarda solo en este navegador";
  return "Guardado";
}

function dashboardTabButton(tab, activeSection) {
  const active = tab.section === activeSection;
  const navAttr = tab.navType === "tool-action"
    ? `data-tool-action="${escapeHtmlDashboard(tab.navValue)}"`
    : `data-section="${escapeHtmlDashboard(tab.navValue)}"`;
  return `<li><button type="button" class="dashboard-tab${active ? " is-active" : ""}" ${navAttr} aria-current="${active ? "page" : "false"}"><span class="dashboard-tab-paso" aria-hidden="true">${tab.paso ? `Paso ${tab.paso}` : "Panel"}</span><span>${escapeHtmlDashboard(tab.label)}</span></button></li>`;
}

// `breadcrumb` es el resultado de breadcrumbPagos({ usuario, rfc, sesion })
// del Creador: los niveles que faltan se muestran como pendientes, nunca
// inventados; `saveState` es "guardado" | "guardando" | "sin-sesion".
export function renderDashboardBar({ breadcrumb = null, saveState = "guardado", activeSection = "cfdi" } = {}) {
  const niveles = Array.isArray(breadcrumb?.niveles) ? breadcrumb.niveles : [];
  const nivelesHtml = niveles.map((nivel) => {
    const valor = nivel.valor
      ? escapeHtmlDashboard(nivel.valor)
      : `<span class="dashboard-nivel-pendiente">pendiente</span>`;
    return `<li><span class="dashboard-nivel-etiqueta">${escapeHtmlDashboard(nivel.etiqueta)}</span><span class="dashboard-nivel-valor">${valor}</span></li>`;
  }).join(`<li class="dashboard-nivel-separador" aria-hidden="true">›</li>`);
  const motivo = breadcrumb && !breadcrumb.completo && breadcrumb.motivo
    ? `<p class="dashboard-motivo" role="status">${escapeHtmlDashboard(breadcrumb.motivo)}</p>`
    : "";
  const tabsHtml = DASHBOARD_TABS.map((tab) => dashboardTabButton(tab, activeSection)).join("");
  return `<section class="dashboard-bar" data-dashboard-bar aria-label="Tablero único ContaIA">`
    + `<div class="dashboard-context"><ol class="dashboard-breadcrumb" aria-label="Usuario, RFC y sesión">${nivelesHtml}</ol>`
    + `<span class="dashboard-save${saveState === "guardando" ? " is-saving" : ""}" data-dashboard-save role="status">${escapeHtmlDashboard(dashboardSaveLabel(saveState))}</span>`
    + `<button type="button" class="dashboard-exit" data-action="dashboard-exit">Salir del tablero</button></div>`
    + `${motivo}<nav class="dashboard-tabs-wrap" aria-label="Herramientas por paso"><ol class="dashboard-tabs">${tabsHtml}</ol></nav></section>`;
}

// Indicador de guardado en vivo: lee si hay guardados en servidor
// pendientes (debounce de 1 s de tool-state-store) y actualiza el texto
// del elemento [data-dashboard-save]. Devuelve la función para pararlo.
// Sin DOM (tests) devuelve un no-op.
export function startDashboardSaveIndicator(hasPending = () => false, { intervalMs = 700 } = {}) {
  if (typeof document === "undefined" || typeof setInterval !== "function") return () => {};
  const tick = () => {
    const element = document.querySelector("[data-dashboard-save]");
    if (!element) return;
    const pending = (() => { try { return Boolean(hasPending()); } catch { return false; } })();
    element.textContent = pending ? "Guardando…" : "Guardado";
    element.classList.toggle("is-saving", pending);
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
}
