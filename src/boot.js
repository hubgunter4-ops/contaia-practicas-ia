// Bloque 57: marca JavaScript activo antes del primer pintado.
//
// El texto estático de #app (contenido para buscadores y sin JavaScript)
// se oculta con CSS cuando esta clase está presente, para que el primer
// pintado muestre solo el esqueleto de arranque y no un texto plano sin
// diseño mientras main.js (módulo, diferido) carga y monta la app.
//
// Si la app no monta en 10 s (main.js no cargó), se quita la marca y
// vuelve el texto estático como respaldo. main.js añade la clase
// `contaia-app-mounted` en su primer render() para cancelar ese repliegue.
//
// Script clásico y síncrono en <head> a propósito: debe correr durante el
// parseo, antes de que se pinte el <body>. No es un módulo (no se
// versiona por import) y no toca la sesión ni la autenticación.
document.documentElement.classList.add("contaia-js");
window.setTimeout(() => {
  if (!document.documentElement.classList.contains("contaia-app-mounted")) {
    document.documentElement.classList.remove("contaia-js");
  }
}, 10000);
