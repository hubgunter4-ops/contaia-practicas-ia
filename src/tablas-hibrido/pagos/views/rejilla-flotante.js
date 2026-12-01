// F1 — Ventana flotante con la tabla editable (rejilla Genspark) y el
// lateral de Nora (petición de Manuel, 2026-11-30): la rejilla de
// Detalle/Registro deja de ir incrustada en las pestañas y se abre
// como ventana flotante, con el chat de Nora abierto en un lateral
// junto a la tabla, como en el prototipo de referencia
// (`Prototipo_de_edici_n_tipo_Genspark_1_4uv2.html`: `.workspace` en
// flex, Nora a la izquierda y la hoja a la derecha).
//
// Módulo puro (como `excel-modal.js`): estado + render, sin DOM y sin
// estado global. Todo lo que necesita lo recibe explícito: el HTML de
// la rejilla y el HTML del panel de Nora los construye `workspace.js`
// con las funciones que ya existen (`renderRejillaDetallePagos`,
// `renderRejillaRegistroPagos`, `renderNoraPanel`) y se los pasa a
// `renderRejillaFlotante`. Este módulo nunca toca el estado de la
// isla ni el motor de la rejilla.
//
// La ventana NO guarda ediciones propias: la rejilla que muestra es
// la misma de G1–G3 (mismo overlay `pagosEdicionesRejilla`, misma
// pila de deshacer compartida, misma propuesta de Nora). Cerrar la
// ventana no descarta nada — las ediciones viven en el overlay y se
// persisten por las rutas de borrador que ya existen; la vía de
// descartarlas sigue siendo Restablecer. Por eso el cierre no pide
// confirmación (a diferencia de la ventana de Excel, cuyo borrador
// es solo de la ventana y se pierde al cerrar).
//
// La ventana no tiene hoja propia: muestra la rejilla de la pestaña
// activa de la isla (Detalle o Registro) y sus pestañas cambian
// `pagosPestana`, como la barra de pestañas de Pagos. Así todos los
// manejadores delegados de la rejilla y de Nora siguen resolviendo la
// rejilla activa por `pagosPestana` sin ningún cambio.

// escapeHtml local (como en excel-modal.js: este módulo no importa
// de workspace.js para no cerrar un ciclo de importaciones).
function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Hojas que la ventana puede mostrar: las dos que tienen rejilla.
// Resumen, Catálogo y Libro diario no tienen tabla editable.
export const HOJAS_REJILLA_FLOTANTE = Object.freeze(["detalle", "registro"]);

// ---------- Estado ----------

// Crea un estado fresco por apertura: ventana abierta y lateral de
// Nora abierto por defecto (petición de Manuel: "con el lateral
// abierto del chat de Nora").
export function crearEstadoRejillaFlotante() {
  return { abierto: true, noraAbierta: true };
}

// Cierra la ventana. Devuelve false sin estado o si ya estaba
// cerrada. No descarta nada: el overlay, la selección, el historial
// y la propuesta de Nora siguen en `tablasHibridoState` y la ventana
// los vuelve a mostrar al reabrir.
export function cerrarRejillaFlotante(estado) {
  if (!estado || !estado.abierto) return false;
  estado.abierto = false;
  return true;
}

// Muestra u oculta el lateral de Nora dentro de la ventana.
// Devuelve false sin estado o con la ventana cerrada.
export function cambiarNoraRejillaFlotante(estado) {
  if (!estado || !estado.abierto) return false;
  estado.noraAbierta = !estado.noraAbierta;
  return true;
}

// ---------- Botón "Abrir tabla" ----------

// Las mismas reglas que el botón "Ver tabla en Excel" (Fase 4,
// Paso 11): nunca se oculta; deshabilitado con su motivo visible.
// La ventana muestra solo los datos de la sesión activa, así que sin
// jerarquía completa o sin carga lista no hay nada que abrir.
export function estadoBotonRejillaFlotante({ breadcrumb, carga } = {}) {
  if (!breadcrumb?.completo) {
    return { habilitado: false, motivo: "Elige un RFC o cliente y una sesión para abrir la tabla." };
  }
  if (carga?.estado !== "lista" || !carga?.modelo) {
    return { habilitado: false, motivo: "Sube un ZIP de complementos para abrir la tabla." };
  }
  const documentos = carga.modelo?.documentos ?? [];
  if (!documentos.length) {
    return { habilitado: false, motivo: "El ZIP cargado no trae documentos relacionados para mostrar en la tabla." };
  }
  return { habilitado: true, motivo: "" };
}

export function renderBotonRejillaFlotante({ breadcrumb, carga } = {}) {
  const estado = estadoBotonRejillaFlotante({ breadcrumb, carga });
  if (estado.habilitado) {
    return `<button type="button" class="th-pagos-rejilla-flotante-boton" data-th-rejilla-flotante-abrir>Abrir tabla</button>`;
  }
  return `<button type="button" class="th-pagos-rejilla-flotante-boton" data-th-rejilla-flotante-abrir disabled title="${escapeHtml(estado.motivo)}">Abrir tabla <small class="th-pagos-rejilla-flotante-boton-motivo">${escapeHtml(estado.motivo)}</small></button>`;
}

// ---------- Render de la ventana ----------

// Dibuja la ventana flotante. `rejillaHtml` es el bloque
// `<div class="th-rejilla">` de la pestaña activa (Detalle o
// Registro) y `noraHtml` el panel "Pídesela a Nora", ambos ya
// renderizados por `workspace.js`. Sin estado, con la ventana
// cerrada o sin rejilla no hay HTML: la ventana no existe en el DOM.
export function renderRejillaFlotante(estado, { hoja = "detalle", rejillaHtml = "", noraHtml = "" } = {}) {
  if (!estado?.abierto) return "";
  if (!rejillaHtml) return "";
  const hojaActiva = hoja === "registro" ? "registro" : "detalle";
  const pestañas = HOJAS_REJILLA_FLOTANTE.map((hojaTab) => {
    const etiqueta = hojaTab === "registro" ? "Registro" : "Detalle";
    return `<button type="button" role="tab" class="th-rejilla-flotante-hoja-tab" data-th-rejilla-flotante-hoja="${hojaTab}" aria-selected="${hojaTab === hojaActiva ? "true" : "false"}">${etiqueta}</button>`;
  }).join("");
  const lateralNora = estado.noraAbierta && noraHtml
    ? `<aside class="th-rejilla-flotante-nora" aria-label="Panel de Nora">${noraHtml}</aside>`
    : "";
  return `
    <div class="th-rejilla-flotante" data-th-rejilla-flotante role="dialog" aria-modal="true" aria-label="Tabla editable">
      <div class="th-rejilla-flotante-panel">
        <div class="th-rejilla-flotante-cabecera">
          <h3>Tabla editable</h3>
          <div class="th-rejilla-flotante-hojas" role="tablist" aria-label="Hoja">${pestañas}</div>
          <button type="button" class="th-rejilla-flotante-nora-boton" data-th-rejilla-flotante-nora aria-pressed="${estado.noraAbierta ? "true" : "false"}">${estado.noraAbierta ? "Ocultar Nora" : "Mostrar Nora"}</button>
          <button type="button" class="th-rejilla-flotante-cerrar" data-th-rejilla-flotante-cerrar aria-label="Cerrar la ventana">×</button>
        </div>
        <div class="th-rejilla-flotante-cuerpo">
          ${lateralNora}
          <section class="th-rejilla-flotante-hoja" aria-label="Hoja de cálculo">${rejillaHtml}</section>
        </div>
      </div>
    </div>`;
}
