// ContaIA · Formulario de interés de la landing (Bloque 10).
// El correo prellena el registro (sessionStorage
// "contaia.signup.prefill-email") y la ruta elegida viaja como
// ?destino= en la redirección a /registro. La lógica vive en el
// manejador de [data-interest-form] de src/main.js; este módulo solo
// renderiza el formulario, para usarlo en la tarjeta compacta bajo
// el hero. El id del campo se conserva (public-lead-email) porque
// las pruebas E2E lo referencian.
// Módulo puro (sin acceso al DOM al importar) para poder probarlo
// en Node.

export function renderInterestForm({ desktop = false } = {}) {
  // Bloque 61 (alcance: solo herramientas): en la app de escritorio el
  // registro no ofrece la ruta Aprende; solo Herramientas y Nora.
  return `<form class="public-lead-form" data-interest-form>
          <label class="public-lead-email-label" for="public-lead-email">Tu correo electrónico</label>
          <input id="public-lead-email" name="email" type="email" autocomplete="email" placeholder="tu@correo.com" required />
          <fieldset><legend>Me interesa:</legend>
            <label class="public-interest-option"><input type="radio" name="destino" value="cfdi" required /><span>ContaIA Herramientas</span></label>
            <label class="public-interest-option"><input type="radio" name="destino" value="asistente" /><span>Nora · Asistente de Nora</span></label>
            ${desktop ? "" : `<label class="public-interest-option"><input type="radio" name="destino" value="curso" /><span>ContaIA Aprende</span></label>`}
          </fieldset>
          <button class="public-lead-submit" type="submit">Continuar con mi correo <span aria-hidden="true">→</span></button>
          <p class="public-lead-disclosure">El correo se usa para prellenar el registro; no se agrega a una lista de marketing.</p>
          <div class="public-lead-toast" data-lead-toast role="status" aria-live="polite" hidden>
            <span class="public-lead-toast-check" aria-hidden="true">✓</span>
            <span class="public-lead-toast-copy"><b>Ruta seleccionada</b><small data-lead-toast-message>Abriendo el registro…</small></span>
          </div>
        </form>`;
}
