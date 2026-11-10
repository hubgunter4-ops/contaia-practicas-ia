# Bloque 16 — El botón Cerrar (×) del inicio de sesión cierra de verdad

## El fallo

Hallazgo en vivo de la revisión del Bloque 7: el botón Cerrar (×) del
diálogo de inicio de sesión no cerraba tras dos clics ni con Escape;
había que recargar la página. El clic en el fondo, fuera del panel, sí
cerraba.

## Causa confirmada en el código (HEAD 8ab491e, antes de tocar nada)

- En `src/auth/client.js:182` (`renderAuthPanel`) el botón ×
  (`data-action="auth-close"`) está **dentro** de
  `<section class="auth-panel" data-auth-panel>`, y el fondo (backdrop)
  también lleva `data-action="auth-close"`.
- En `src/main.js:2765` la rama de cierre era:

  ```js
  if (event.target.closest("[data-action='auth-close']") && !event.target.closest("[data-auth-panel]")) {
  ```

  Como la × está dentro del panel, la segunda condición la excluía
  siempre: el clic en la × nunca llegaba a cerrar.
- El manejador de Escape en `src/main.js` (~2732-2739) solo cerraba el
  menú de navegación público y nunca tocaba `authState.open`.

## Arreglo

- **Nuevo helper puro `isAuthCloseClick(target)`** en
  `src/auth/client.js` (exportado, testeable en Node): cierra cuando el
  objetivo es el propio botón `.auth-close` (aunque esté dentro del
  panel) o cuando el clic cae en el fondo, fuera del panel. Un clic en
  el formulario o en un enlace dentro del panel no cierra.
- **`closeAuthDialog()`** en `src/main.js`: pone `authState.open =
  false`, re-renderiza y devuelve el foco al botón "Iniciar sesión"
  (`[data-action='auth-toggle']`, presente en la cabecera pública y en
  la barra superior de la app).
- La rama de clic del diálogo ahora usa `isAuthCloseClick(event.target)`
  y llama a `closeAuthDialog()`; la condición vieja desapareció.
- **Escape** comprueba primero si el diálogo está abierto y lo cierra
  con `closeAuthDialog()` antes que el menú de navegación.
- Sin cambios de diseño ni de autenticación; el marcado del diálogo no
  cambia; Turnstile no se toca.

## Archivos

- Modificados: `src/auth/client.js`, `src/main.js`.
- Nuevos: `tests/block16-auth-close.test.js` (7 tests), `BLOCK16.md`.

## Verificación

- `npm test`: **488/488** (481 previas + 7 nuevas: × cierra, hijo de la
  × cierra, fondo cierra, formulario/enlace no cierran, fuera del
  diálogo no cierra, cableado del clic y de Escape, marcado intacto).
- `npm run build:vercel`: OK; `dist/` contiene `isAuthCloseClick`.
- Servidor local: `/`, `/src/auth/client.js` y `/src/main.js` devuelven
  200. Ningún servidor queda corriendo.

## No verificado

- Sin pasada visual en navegador real: el cierre con × y con Escape en
  vivo se verifica en el próximo despliegue en producción.
