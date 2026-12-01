// ContaIA · Aviso de versión nueva.
//
// Causa raíz (reparación N2, AV 141): el panel de Nora en vivo solo
// aceptaba ZIP aunque el código N2 (XLSX/CSV) ya estaba en main y en
// producción. No había ninguna compuerta en el panel: su cabecera
// («ZIP · Excel · CSV»), su `accept` y su enrutado por extensión son
// correctos en main. Lo que corría en esa sesión era el código de la
// versión anterior (AV 139, solo ZIP): la página se cargó antes de que
// el despliegue nuevo estuviera en vivo y nunca se recargó. La app es
// una SPA con hash: los módulos cargados quedan en memoria y nada
// vuelve a pedirlos; el versionado ?v=N del build y la caché del
// service worker solo protegen la SIGUIENTE carga de página, no la
// sesión que ya está abierta. Sin detección, una sesión varada corre
// código viejo indefinidamente y las funciones nuevas «no existen»
// para ella, aunque producción ya las tenga.
//
// Este módulo detecta esa situación y la cáscara muestra un aviso con
// un botón de recarga. No recarga solo: una recarga automática podría
// perder ediciones en memoria (borradores de la rejilla sin guardar).
// El aviso no bloquea nada y el chequeo nunca rompe el arranque: si
// la red falla o la versión no se puede leer, no hay aviso.

export const VERSION_CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Versión del código que está ejecutando esta página, leída de la URL
// del módulo de entrada (`import.meta.url`): en dist lleva ?v=N; en
// desarrollo o sin versionar no lleva query y devuelve null (entonces
// nunca se considera obsoleta).
export function versionEjecutada(urlEntrada) {
  try {
    const version = new URL(String(urlEntrada ?? ""), "http://localhost").searchParams.get("v");
    if (version === null || !/^\d+$/.test(version)) return null;
    const numero = Number(version);
    return Number.isInteger(numero) && numero > 0 ? numero : null;
  } catch {
    return null;
  }
}

// Versión desplegada, leída del HTML vivo de la portada (que se sirve
// con max-age=0): la entrada `/src/main.js?v=N`. Sin esa referencia
// devuelve null y no hay aviso.
export function versionDesplegadaDesdeHtml(html) {
  const match = String(html ?? "").match(/\/src\/main\.js\?v=(\d+)/);
  if (!match) return null;
  const numero = Number(match[1]);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

// Hay versión nueva solo cuando las dos se conocen y la desplegada es
// mayor: un retroceso (desplegada menor) no es aviso, y sin versión
// conocida no se inventa nada.
export function hayVersionNueva({ ejecutada = null, desplegada = null } = {}) {
  return (
    Number.isInteger(ejecutada) &&
    Number.isInteger(desplegada) &&
    desplegada > ejecutada
  );
}

// HTML del aviso (puro, sin estado): va en la cáscara, fuera del
// contenido de cada vista, para sobrevivir a la navegación dentro de
// la app. El botón recarga la página (`data-action="version-reload"`).
export function versionBannerHTML() {
  return `<aside class="version-banner" role="region" aria-label="Versión nueva disponible" data-version-banner><p><strong>Hay una versión nueva de ContaIA.</strong> Esta página cargó antes de la última actualización: recárgala para usar las funciones nuevas.</p><button type="button" data-action="version-reload">Recargar ahora</button></aside>`;
}

// Comprueba si hay versión nueva. `fetchHtml` se inyecta para probar
// sin red; por defecto pide la portada viva sin usar caché. Nunca
// lanza: cualquier fallo (sin red, HTML sin versión, URL inválida)
// devuelve `hayNueva: false` y la app sigue como si nada.
export async function comprobarVersionNueva({
  urlEntrada = "",
  fetchHtml = () =>
    fetch("/", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error(`La portada respondió ${response.status}.`);
      return response.text();
    }),
} = {}) {
  const ejecutada = versionEjecutada(urlEntrada);
  let desplegada = null;
  try {
    desplegada = versionDesplegadaDesdeHtml(await fetchHtml());
  } catch {
    desplegada = null;
  }
  return { ejecutada, desplegada, hayNueva: hayVersionNueva({ ejecutada, desplegada }) };
}
