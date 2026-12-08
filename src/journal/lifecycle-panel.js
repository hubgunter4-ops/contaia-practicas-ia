import { JOURNAL_ACCOUNT_ROLES, PAYMENT_FORM_LABELS } from "./cfdi-policy.js";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));

// Fase 3 · Mapa de la p. 4 del plan (contrato): cada campo actual aparece
// una sola vez, con su mismo nombre y su mismo valor guardado; solo
// cambia el contenedor. Orden exacto del plan, por categoría.
// Bancos en orden EXPLÍCITO 01, 02, 03, 04, 28, 29: nunca
// Object.entries(PAYMENT_FORM_LABELS), que pinta 28, 29, 01, 02, 03, 04
// (las claves numéricas canónicas van primero).
export const LIFECYCLE_ACCOUNT_CATEGORIES = Object.freeze([
  Object.freeze({ id: "ingresos", title: "Ingresos y clientes", fields: Object.freeze(["sales", "receivable", "salesDiscount"]) }),
  Object.freeze({ id: "compras", title: "Compras y proveedores", fields: Object.freeze(["purchases", "payable", "purchasesDiscount", "adjustmentSettlement"]) }),
  Object.freeze({ id: "iva", title: "IVA", fields: Object.freeze(["outputVat", "outputVatPending", "inputVat", "inputVatPending", "outputVatAdjustment", "inputVatAdjustment"]) }),
  Object.freeze({ id: "bancos", title: "Bancos por forma de pago", fields: Object.freeze(["payment:01", "payment:02", "payment:03", "payment:04", "payment:28", "payment:29"]) }),
]);

function categoryFieldConfigured(accounts, field) {
  if (field.startsWith("payment:")) return Boolean(accounts?.paymentForms?.[field.slice(8)]);
  return Boolean(accounts?.[field]);
}

export function countCategoryConfigured(accounts, category) {
  const entry = typeof category === "string"
    ? LIFECYCLE_ACCOUNT_CATEGORIES.find((item) => item.id === category)
    : category;
  if (!entry) return 0;
  return entry.fields.filter((field) => categoryFieldConfigured(accounts, field)).length;
}

// Fase 4 · Categorías incompletas, en el orden del mapa congelado.
// Cada entrada: { id, title, missing, total }. Las completas no
// aparecen. Cálculo puro, sin estado: el aviso de Revisar y aprobar
// se alimenta de aquí.
export function missingLifecycleAccountsByCategory(accounts) {
  return LIFECYCLE_ACCOUNT_CATEGORIES
    .map((category) => {
      const configured = countCategoryConfigured(accounts, category);
      return { id: category.id, title: category.title, missing: category.fields.length - configured, total: category.fields.length };
    })
    .filter((entry) => entry.missing > 0);
}

// Fase 3 · Por defecto solo el primer acordeón incompleto abierto; si
// todo está completo, todos cerrados.
export function defaultConfigOpenCategories(accounts) {
  for (const category of LIFECYCLE_ACCOUNT_CATEGORIES) {
    if (countCategoryConfigured(accounts, category) < category.fields.length) return [category.id];
  }
  return [];
}

function selector(state, key, label, selected) {
  const options = state.catalog.accounts.map((account) => `<option value="${escapeHtml(account.accountId)}" ${account.accountId === selected ? "selected" : ""} ${!account.active || !account.imputable ? "disabled" : ""}>${escapeHtml(account.codeText)} · ${escapeHtml(account.name)}</option>`).join("");
  return `<label class="journal-field"><span>${escapeHtml(label)}</span><select data-journal-lifecycle-account="${key}"><option value="">Sin configurar</option>${options}</select></label>`;
}

function fieldLabel(field) {
  if (field.startsWith("payment:")) {
    const code = field.slice(8);
    return `${code} · ${PAYMENT_FORM_LABELS[code]}`;
  }
  return JOURNAL_ACCOUNT_ROLES[field];
}

function fieldValue(accounts, field) {
  if (field.startsWith("payment:")) return accounts.paymentForms[field.slice(8)];
  return accounts[field];
}

export function renderLifecycleConfiguration(state, openCategories) {
  const open = openCategories ?? defaultConfigOpenCategories(state.lifecycleAccounts);
  const openSet = new Set(Array.isArray(open) ? open : [open].filter(Boolean));
  const categories = LIFECYCLE_ACCOUNT_CATEGORIES.map((category) => {
    const configured = countCategoryConfigured(state.lifecycleAccounts, category);
    const isOpen = openSet.has(category.id);
    return `<section class="journal-config-category" data-config-category="${category.id}"><button type="button" class="journal-config-category-head" data-journal-config-category="${category.id}" aria-expanded="${isOpen}" aria-controls="journal-config-body-${category.id}"><span class="journal-config-category-title">${escapeHtml(category.title)} · ${configured}/${category.fields.length}</span><span class="journal-config-category-chevron" aria-hidden="true">${isOpen ? "▾" : "▸"}</span></button><div class="journal-config-category-body" id="journal-config-body-${category.id}" ${isOpen ? "" : "hidden"}><div class="journal-form-grid">${category.fields.map((field) => selector(state, field, fieldLabel(field), fieldValue(state.lifecycleAccounts, field))).join("")}</div></div></section>`;
  }).join("");
  return `<section class="journal-rule-stage" aria-labelledby="journal-lifecycle-title">
    <div class="journal-section-heading"><div><p class="eyebrow">02 · MOTOR CFDI LOCAL</p><h2 id="journal-lifecycle-title">Reconocimiento y liquidación separados</h2><p>PUE propone contado; PPD propone saldo de Clientes/Proveedores; REP liquida ese saldo sin duplicar ventas ni gastos.</p></div></div>
    <div class="journal-form-grid"><label class="journal-field"><span>RFC de la empresa · confirmación explícita</span><input data-journal-business-rfc value="${escapeHtml(state.businessRfc)}" maxlength="13" placeholder="AAA010101AAA" ${state.profileId ? "disabled" : ""}/>${state.profileId ? `<small>El RFC viene del perfil fiscal seleccionado; cámbialo en Herramientas.</small>` : ""}</label><label class="journal-field"><span>Periodo del evento</span><input type="month" data-journal-period value="${escapeHtml(state.period)}"/></label></div>
    <p class="journal-config-help">Selecciona cuentas explícitamente. Para notas de crédito configura descuentos, ajustes de IVA y devolución/compensación. Si necesitas una cuenta adicional, agrégala en Catálogo de cuentas. No se asignan cuentas por inferencia.</p>
    ${categories}
    <p class="journal-inline-note">MXN · IVA explícito 0%/16% · IVA PPD pendiente. REP reclasifica solo impuestos DR originales. Una nota de crédito requiere relación 01, cuentas configuradas y aplicación humana. No acredita impuestos, no infiere devolución y no convierte FormaPago en banco/efectivo.</p>
  </section>`;
}
