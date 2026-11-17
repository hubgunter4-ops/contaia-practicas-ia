// ContaIA · Bloque 62: licencia de la app de escritorio (renderer).
//
// Módulo puro (sin DOM directo salvo lo que se le pasa) para poder
// probarlo en Node. La app de escritorio no abre ninguna herramienta
// sin licencia activada: al arrancar, main.js consulta el estado por
// el puente del preload (window.CONTAIA_DESKTOP.license) y, si no está
// activa, renderiza la pantalla de activación de este módulo en vez
// del centro de herramientas.
//
// La llave se valida en el servidor (POST /api/license/validate) y se
// guarda cifrada en el proceso principal (safeStorage); el renderer
// nunca la persiste. La validación se cachea con gracia offline de 7
// días: sin internet, la app sigue funcionando hasta que caduca la
// gracia y entonces pide revalidar.
//
// Sin licencia no hay CONTPAQi ni aula: el alcance sigue siendo solo
// herramientas (Bloque 61). La decisión de pedir activación al
// arrancar (en vez de dejar usar las herramientas y avisar) la puede
// cambiar Manuel: es solo este gating en main.js.

export const LICENSE_OFFLINE_GRACE_DAYS = 7;
export const LICENSE_KEY_RE = /^CTIA-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/;
export const LICENSE_WEB_URL = "https://contaia.site";

// Misma regla que electron/license.js (el proceso principal no puede
// importar ../src porque escaparía del asar): el test del Bloque 62
// fija que ambas coincidan en los mismos casos.
export function normalizeLicenseKey(input) {
  if (typeof input !== "string") return "";
  const alnum = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = alnum.startsWith("CTIA") ? alnum.slice(4) : alnum;
  if (body.length !== 16 || !/^[A-Z2-7]{16}$/.test(body)) return "";
  return `CTIA-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
}

export function isLicenseKeyFormat(key) {
  return typeof key === "string" && LICENSE_KEY_RE.test(key);
}

export function isValidEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

// Puente de licencia del preload (window.CONTAIA_DESKTOP.license).
// En la web no existe y devuelve null: la web no pide licencia.
export function licenseBridge(env = globalThis) {
  const bridge = env?.CONTAIA_DESKTOP?.license;
  if (!bridge || typeof bridge.getStatus !== "function" || typeof bridge.activate !== "function") return null;
  return bridge;
}

export function licenseStatusLabel(status) {
  if (status === "active") return "Licencia activa";
  if (status === "expired") return "Validación caducada";
  if (status === "unavailable") return "Cifrado no disponible";
  if (status === "checking") return "Comprobando licencia…";
  return "Sin activar";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Pantalla de activación de la app de escritorio (sustituye al centro
// de herramientas mientras no hay licencia activa). `status` es
// "checking" | "inactive" | "expired" | "unavailable"; `email` es el
// correo de la última licencia conocida (para prellenar); `error` es
// el mensaje del último intento; `busy` desactiva el formulario
// mientras se valida.
export function renderLicenseActivation({ status = "inactive", email = "", error = "", busy = false } = {}) {
  const heading = status === "checking"
    ? "Comprobando tu licencia…"
    : status === "expired"
      ? "Tu licencia necesita revalidarse"
      : status === "unavailable"
        ? "Este equipo no puede guardar la licencia"
        : "Activa ContaIA Escritorio";
  const intro = status === "checking"
    ? "Estamos comprobando si este equipo ya tiene una licencia activa."
    : status === "expired"
      ? "La última validación caducó hace más de 7 días. Vuelve a validar con el mismo correo y la misma llave; no necesitas comprar de nuevo."
      : status === "unavailable"
        ? "El cifrado del sistema no está disponible en este equipo, así que la llave no se puede guardar cifrada. Activa la licencia en otro equipo o instala el soporte de cifrado del sistema (libsecret en Linux) y vuelve a intentarlo."
        : "Escribe el correo con el que compraste la licencia y la llave que recibiste al pagar. Las 9 herramientas se desbloquean en este equipo.";
  const form = status === "checking" || status === "unavailable" ? "" : `
    <form data-license-form novalidate>
      <label class="license-field">
        <span>Correo de la compra</span>
        <input type="email" name="email" autocomplete="email" placeholder="tu@correo.com" value="${escapeHtml(email)}" required ${busy ? "disabled" : ""}>
      </label>
      <label class="license-field">
        <span>Llave de licencia</span>
        <input type="text" name="key" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CTIA-XXXX-XXXX-XXXX-XXXX" required ${busy ? "disabled" : ""}>
      </label>
      ${error ? `<p class="license-error" role="alert">${escapeHtml(error)}</p>` : ""}
      <button class="license-submit" type="submit" ${busy ? "disabled" : ""}>${busy ? "Validando…" : "Activar licencia"}</button>
    </form>
    <p class="license-hint">¿No tienes licencia? <button type="button" class="license-link" data-license-buy ${busy ? "disabled" : ""}>Comprar licencia</button> — el pago se hace en el navegador y la llave aparece al terminar.</p>`;
  return `<div class="license-gate">
    <div class="license-card">
      <p class="license-brand">ContaIA <span>Escritorio</span></p>
      <h1>${escapeHtml(heading)}</h1>
      <p>${escapeHtml(intro)}</p>
      ${form}
      <p class="license-note">La llave se guarda cifrada en este equipo y la validación se cachea ${LICENSE_OFFLINE_GRACE_DAYS} días: sin internet, la app sigue funcionando hasta que caduca la gracia.</p>
      <p class="license-note">¿Prefieres probar gratis? <a href="${LICENSE_WEB_URL}" target="_blank" rel="noopener noreferrer">Usar la versión web gratuita</a> (se abre en tu navegador).</p>
    </div>
  </div>`;
}
