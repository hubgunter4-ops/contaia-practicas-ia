# Bloque 10 — Registro justo debajo del hero

## Problema

El formulario de correo para registrarse estaba enterrado al final de la
landing, después de todo (flujo, confianza, disclaimer y preguntas
frecuentes). Para crear una cuenta había que bajar hasta el final.

## Qué se hizo

- **Tarjeta compacta de registro bajo el hero** (`#crear-cuenta`): "Crea tu
  cuenta gratis", con el mismo formulario de interés de siempre (correo +
  ruta: ContaIA Herramientas / Nora · Asistente abierto / ContaIA Aprende)
  y el botón "Continuar con mi correo". Está entre el hero y la sección
  de productos, en la landing oscura del Bloque 8.
- **El formulario es el mismo, extraído a un módulo**
  (`src/landing/signup-form.js`, `renderInterestForm()`): mismo campo de
  correo con el mismo id (`public-lead-email`, que las pruebas E2E
  referencian), mismos tres destinos, mismo aviso de ruta seleccionada y
  misma nota de privacidad ("El correo se usa para prellenar el registro;
  no se agrega a una lista de marketing"). La lógica no cambió: el
  manejador de `[data-interest-form]` en `src/main.js` sigue guardando el
  correo en `sessionStorage` (`contaia.signup.prefill-email`) y
  redirigiendo a `/registro?destino=<ruta>`.
- **Al final solo queda un recordatorio corto** (`.public-lead-reminder`):
  "¿Ya sabes por dónde empezar? Crea tu cuenta gratis y elige tu ruta.",
  con un botón que enlaza a la tarjeta superior (`#crear-cuenta`). El
  formulario grande del final desapareció (`public-lead-section` ya no
  existe en `src/main.js`).
- **El pie de página conserva su enlace** "Crear una cuenta" a `/registro`.

## Qué NO cambió

Autenticación, Turnstile, lógica de registro y prellenado. Solo se movió
y compactó el punto de entrada.

## Verificación

- `npm test`: 441/441 (436 previas + 5 nuevas en
  `tests/block10-signup.test.js`).
- `npm run build:vercel`: OK.
- Servidor local: `/` y `/src/landing/signup-form.js` devuelven 200.

## No verificado

Sin pasada visual en navegador real: la tarjeta bajo el hero y el
recordatorio final se verifican por tests, build y servidor local.
Conviene revisar en vivo antes de mergear a `main`.
