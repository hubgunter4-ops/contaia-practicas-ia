import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderInterestForm } from "../src/landing/signup-form.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

// --- El formulario de interés (misma lógica de prellenado) ---

test("Bloque 10: el formulario de registro pide correo y una ruta", () => {
  const html = renderInterestForm();
  assert.match(html, /data-interest-form/, "falta el marcador del formulario");
  assert.match(html, /id="public-lead-email"[^>]*type="email"/, "falta el campo de correo");
  assert.match(html, /id="public-lead-email"[^>]*required/, "el correo sigue siendo obligatorio");
  const radios = html.match(/name="destino" value="(cfdi|asistente|curso)"/g) ?? [];
  assert.deepEqual([...radios].sort(), [
    'name="destino" value="asistente"',
    'name="destino" value="cfdi"',
    'name="destino" value="curso"',
  ]);
  assert.match(html, /Continuar con mi correo/, "falta el botón de continuar");
  assert.match(
    html,
    /El correo se usa para prellenar el registro; no se agrega a una lista de marketing\./,
    "falta la nota de privacidad",
  );
  assert.match(html, /data-lead-toast/, "falta el aviso de ruta seleccionada");
});

// --- La tarjeta compacta bajo el hero ---

test("Bloque 10: la tarjeta de registro está justo debajo del hero", () => {
  const heroClose = main.indexOf("</section>", main.indexOf('class="public-hero"'));
  const signup = main.indexOf('id="crear-cuenta"');
  const products = main.indexOf('id="productos"');
  assert.ok(signup > heroClose, "la tarjeta debe ir después del hero");
  assert.ok(signup < products, "la tarjeta debe ir antes de los productos");
  assert.match(main, /Crea tu cuenta gratis/, "falta el título de la tarjeta");
  assert.match(main, /renderInterestForm\(\{ desktop \}\)/, "la tarjeta usa el formulario de interés");
  const forms = main.match(/data-interest-form/g) ?? [];
  assert.equal(forms.length, 1, "debe haber un solo formulario de interés en la landing");
});

// --- Al final solo queda un recordatorio corto ---

test("Bloque 10: al final ya no hay formulario grande, solo un recordatorio", () => {
  assert.doesNotMatch(main, /public-lead-section/, "el formulario grande del final debe desaparecer");
  assert.match(main, /class="public-lead-reminder"/, "falta el recordatorio final");
  assert.match(main, /href="#crear-cuenta"/, "el recordatorio debe enlazar a la tarjeta superior");
  assert.match(main, /¿Ya sabes por dónde empezar\?/, "falta el texto del recordatorio");
});

// --- El flujo de registro no cambia ---

test("Bloque 10: el correo sigue prellenando el registro y el pie conserva su enlace", () => {
  assert.match(main, /contaia\.signup\.prefill-email/, "falta la clave de prellenado");
  assert.match(main, /\/registro\?destino=/, "falta la redirección al registro con destino");
  assert.match(main, /href="\/registro">Crear una cuenta<\/a>/, "el pie debe conservar Crear una cuenta");
});

test("Bloque 10: existen los estilos de la tarjeta y del recordatorio", () => {
  assert.match(styles, /\.public-landing--dark \.public-signup-card \{/, "faltan los estilos de la tarjeta");
  assert.match(styles, /\.public-landing--dark \.public-lead-reminder \{/, "faltan los estilos del recordatorio");
  assert.match(styles, /@media \(max-width: 760px\) \{ \.public-landing--dark \.public-signup-card \{/, "la tarjeta debe apilarse en móvil");
});
