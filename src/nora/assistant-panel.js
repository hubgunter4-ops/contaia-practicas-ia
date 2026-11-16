// Bloque 56: panel flotante del Asistente de Nora.
//
// La burbuja (Bloque 25) abría la página completa del Asistente con una
// navegación; ahora abre este panel flotante en el mismo lugar, montado
// en la cáscara (fuera del contenido de cada vista) para que sobreviva
// a la navegación dentro de la app. La página completa del Asistente
// sigue existiendo y se alcanza por la pestaña «Nora» y los enlaces
// data-section="advisor".
//
// Regla de un solo punto de entrada por vista: la burbuja es la entrada
// en páginas públicas y herramientas; en Aprende (course, lab, study)
// la entrada es el avatar del panel persistente de Nora; cuando el
// asistente ya está abierto (panel flotante o página completa) no hay
// burbuja. El panel tiene su propio botón de cierre y no navega.
//
// El vídeo de Anam vive en un solo lugar del DOM: la figura
// `data-open-anam-panel` es la misma aquí y en la página completa, así
// que `refreshClassroomVisual` la actualiza en ambos casos. El aula
// (course) no renderiza su propio <video> mientras el panel está
// abierto (ver src/classroom.js).
// Módulo puro (sin DOM ni red) para poder probarlo en Node.

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

// El asistente está abierto si el panel flotante lo está o si se está
// viendo su página completa.
export function isAssistantOpen({ section = "", panelOpen = false } = {}) {
  return Boolean(panelOpen) || section === "advisor";
}

// Figura del avatar Anam + botón de conexión + estado. Es la misma en la
// página completa del Asistente y en el panel flotante: mismo
// data-open-anam-panel, mismo data-anam-video y mismo data-action, para
// que el refresco de la vista en vivo no distinga entre ambos.
// Bloque 56: cuando el inicio falla, el error exacto
// (`state.anam.error`) se muestra visible bajo el botón (clase
// `is-error`, role="alert") y el botón pasa a «Reintentar conexión»: es
// la única pista para saber por qué no inicia en el teléfono (micrófono
// denegado, límite de intentos o fallo de WebRTC).
export function anamPanelHTML({ live = false, connecting = false, statusText = "", buttonLabel = "", error = "" } = {}) {
  const label = buttonLabel || (live ? "Desconectar avatar" : connecting ? "Conectando…" : error ? "Reintentar conexión" : "Conectar avatar Anam");
  return `<figure class="open-anam-screen" data-open-anam-panel aria-label="Panel del avatar de Nora"><div class="open-anam-placeholder" data-anam-placeholder ${live ? "hidden" : ""}><div class="open-anam-mark" aria-hidden="true"><span>ANAM</span><b>N</b></div><strong>Avatar Anam de Nora</strong><p>Conecta cuando quieras conversar con voz y video.</p></div><video id="nora-live-video" class="open-anam-video" data-anam-video autoplay playsinline ${live ? "" : "hidden"} aria-label="Video en vivo de Nora"></video></figure>`
    + `<button type="button" class="open-anam-button" data-action="anam-toggle" data-testid="open-anam-toggle" aria-pressed="${live}" ${connecting ? "disabled" : ""}>${escapeHtml(label)} <span aria-hidden="true">${live ? "Ⅱ" : connecting ? "…" : "◉"}</span></button>`
    + `<p class="open-anam-status${error ? " is-error" : ""}" data-anam-status role="${error ? "alert" : "status"}" aria-live="polite">${error ? "⚠ " : ""}${escapeHtml(statusText)}</p>`
    + `<p class="open-anam-privacy">El video y el micrófono se activan únicamente al pulsar el botón. Puedes usar el chat sin conectarlos.</p>`;
}

// Aviso del resumen CFDI preparado (mismo `cfdi-summary-v1` depurado:
// conteos, importes y alertas; sin RFC, nombres, UUID, folios, archivo
// ni XML). Igual en la página completa y en el panel flotante.
export function assistantCfdiNoticeHTML() {
  return `<aside class="open-cfdi-context" role="status"><span>RESUMEN CFDI PREPARADO · AÚN NO ENVIADO</span><p>Nora recibirá solo conteos, importes y alertas sin identificadores cuando envíes tu pregunta.</p><button type="button" data-action="cfdi-context-clear">Quitar resumen</button></aside>`;
}

// El panel flotante. `messagesHtml` ya viene renderizado (el mismo
// `renderOpenAssistantMessages()` de la página completa): el panel
// comparte la conversación `state.openAssistant`, no una copia.
// `open === false` no renderiza nada; la burbuja es la que aparece.
export function renderFloatingAssistantPanel({ open = false, messagesHtml = "", draft = "", cfdiContext = false, statusText = "", anam = {} } = {}) {
  if (!open) return "";
  return `<aside class="floating-assistant" data-floating-assistant role="dialog" aria-label="Chat con Nora" aria-modal="false">`
    + `<header class="floating-assistant-header"><div><p class="eyebrow">ASISTENTE · NORA</p><h2>Conversación con Nora</h2><span class="floating-assistant-status" data-floating-status role="status" aria-live="polite">${escapeHtml(statusText)}</span></div><button type="button" class="floating-assistant-close" data-action="assistant-panel-close" aria-label="Cerrar chat con Nora">✕</button></header>`
    + `<div class="floating-assistant-anam">${anamPanelHTML(anam)}</div>`
    + `<div class="floating-assistant-log" data-floating-log role="log" aria-live="polite" aria-relevant="additions text">${messagesHtml}</div>`
    + `${cfdiContext ? assistantCfdiNoticeHTML() : ""}`
    + `<form class="floating-assistant-form" data-tutor-form data-floating-form><label class="sr-only" for="floating-assistant-input">Pregunta a Nora</label><input id="floating-assistant-input" data-floating-input data-tutor-input maxlength="2000" autocomplete="off" value="${escapeHtml(draft)}" placeholder="Escribe tu pregunta…" /><button class="button button-primary" type="submit">Enviar <span aria-hidden="true">→</span></button></form>`
    + `<button type="button" class="tutor-stop floating-stop" data-action="tutor-cancel" hidden>Detener respuesta</button>`
    + `<p class="floating-assistant-privacy">El chat y los documentos no se guardan en ContaIA. No compartas claves, identificadores personales ni datos confidenciales.</p>`
    + `</aside>`;
}
