import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAssistantOpen, anamPanelHTML, assistantCfdiNoticeHTML, renderFloatingAssistantPanel } from "../src/nora/assistant-panel.js";
import { renderNoraBubble, shouldShowNoraBubble } from "../src/nora/nora-bubble.js";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const classroom = readFileSync(new URL("../src/classroom.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const assetVersion = readFileSync(new URL("../ASSET_VERSION", import.meta.url), "utf8").trim();

// --- Módulo puro: panel flotante ------------------------------------------
// Bloque 56: la burbuja ya no navega a la página completa del Asistente:
// abre este panel en el mismo lugar, montado en la cáscara.

test("el asistente está abierto con el panel o con la página completa", () => {
  assert.equal(isAssistantOpen({ section: "cfdi", panelOpen: true }), true);
  assert.equal(isAssistantOpen({ section: "advisor", panelOpen: false }), true);
  assert.equal(isAssistantOpen({ section: "cfdi", panelOpen: false }), false);
  assert.equal(isAssistantOpen({}), false);
});

test("el panel cerrado no renderiza nada; abierto es un diálogo con su formulario", () => {
  assert.equal(renderFloatingAssistantPanel({ open: false }), "");
  const html = renderFloatingAssistantPanel({
    open: true,
    messagesHtml: "<article class=\"open-message\"><p>Hola</p></article>",
    draft: "pregunta",
    statusText: "Disponible",
  });
  assert.match(html, /data-floating-assistant/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-label="Chat con Nora"/);
  assert.match(html, /data-action="assistant-panel-close"/);
  assert.match(html, /data-floating-log/);
  assert.match(html, /<article class="open-message"><p>Hola<\/p><\/article>/);
  assert.match(html, /data-floating-form/);
  assert.match(html, /data-floating-input/);
  assert.match(html, /value="pregunta"/);
  assert.match(html, /data-action="tutor-cancel"/);
  assert.match(html, /El chat y los documentos no se guardan en ContaIA/);
  // El borrador se escapa como en la página completa.
  assert.doesNotMatch(renderFloatingAssistantPanel({ open: true, draft: "\"><script>alert(1)</script>" }), /<script>/);
});

test("el panel lleva Anam dentro: un solo vídeo y el botón de conexión", () => {
  const html = renderFloatingAssistantPanel({ open: true });
  assert.match(html, /id="nora-live-video"/);
  assert.equal(html.match(/id="nora-live-video"/g).length, 1, "un solo vídeo en el panel");
  assert.match(html, /data-action="anam-toggle"/);
  assert.match(html, /Conectar avatar Anam/);
  assert.match(html, /data-anam-status/);
  assert.match(html, /El video y el micrófono se activan únicamente al pulsar el botón/);
});

test("el panel muestra el aviso CFDI solo cuando hay resumen preparado", () => {
  assert.doesNotMatch(renderFloatingAssistantPanel({ open: true, cfdiContext: false }), /RESUMEN CFDI PREPARADO/);
  const html = renderFloatingAssistantPanel({ open: true, cfdiContext: true });
  assert.match(html, /RESUMEN CFDI PREPARADO · AÚN NO ENVIADO/);
  assert.match(html, /data-action="cfdi-context-clear"/);
  // DLP: el aviso no contiene identificadores ni promete enviar nada.
  assert.doesNotMatch(html, /RFC|UUID|folio/i);
});

test("el aviso CFDI es el mismo resumen depurado de siempre", () => {
  const html = assistantCfdiNoticeHTML();
  assert.match(html, /solo conteos, importes y alertas sin identificadores/);
  assert.doesNotMatch(html, /RFC|UUID|folio|XML/);
});

// --- Error de Anam visible en el panel ------------------------------------
// Bloque 56: el fallo NO es por falta del elemento de vídeo (el usuario
// lo intentó en el Asistente, donde sí existe). El error exacto debe
// verse en el panel, con su causa y su remedio.

test("con error, el panel muestra el error visible y el botón reintenta", () => {
  const html = anamPanelHTML({ error: "Se alcanzó el límite de intentos (8 en 10 minutos).", statusText: "Se alcanzó el límite de intentos (8 en 10 minutos)." });
  assert.match(html, /class="open-anam-status is-error"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /⚠ Se alcanzó el límite de intentos/);
  assert.match(html, /Reintentar conexión/);
  assert.doesNotMatch(html, /Conectar avatar Anam/);
});

test("sin error, el estado es normal y el botón conecta", () => {
  const html = anamPanelHTML({ statusText: "El micrófono solo se solicita al conectar." });
  assert.match(html, /class="open-anam-status"/);
  assert.doesNotMatch(html, /is-error/);
  assert.match(html, /role="status"/);
  assert.match(html, /Conectar avatar Anam/);
  assert.doesNotMatch(html, /Reintentar conexión/);
  const live = anamPanelHTML({ live: true, statusText: "En vivo." });
  assert.match(live, /Desconectar avatar/);
  assert.match(live, /aria-pressed="true"/);
});

// --- Una sola entrada por vista --------------------------------------------

test("con el panel abierto no hay burbuja en ninguna vista", () => {
  assert.equal(shouldShowNoraBubble("cfdi", { assistantOpen: true }), false);
  assert.equal(shouldShowNoraBubble("", { assistantOpen: true }), false);
  assert.equal(renderNoraBubble({ section: "cfdi", hasCfdiAnalysis: true, assistantOpen: true }), "");
  assert.equal(shouldShowNoraBubble("cfdi", { assistantOpen: false }), true);
});

// --- Cableado en main.js (aserciones sobre la fuente) ----------------------

test("renderView monta el panel en todas las ramas y la burbuja sabe si el asistente está abierto", () => {
  const mounts = main.match(/renderFloatingAssistant\(\)/g) || [];
  assert.ok(mounts.length >= 4, `el panel debe montarse en las 4 ramas de renderView (hay ${mounts.length} usos)`);
  assert.match(main, /renderNoraBubble\(\{ section: state\.section, hasCfdiAnalysis: [^}]+, assistantOpen: isAssistantPanelOpen\(\) \}\)/);
  assert.match(main, /renderNoraBubble\(\{ assistantOpen: isAssistantPanelOpen\(\) \}\)/);
});

test("la sesión Anam se conserva con el panel abierto y se detiene al cerrarlo", () => {
  assert.match(main, /const keepAnamVideo = \(\["course", "advisor"\]\.includes\(state\.section\) \|\| isAssistantPanelOpen\(\)\) && \["live", "connecting"\]\.includes\(state\.anam\.status\);/);
  assert.match(main, /function isAssistantPanelOpen\(\) \{\n  return Boolean\(state\.assistantPanel\.open\) && state\.section !== "advisor" && Boolean\(currentUser\(\)\);/);
  assert.match(main, /assistantPanel: \{ open: false \}/);
});

test("el botón Conectar avatar Anam tiene manejador en la app y en la isla", () => {
  assert.match(main, /async function toggleAnamSession\(\)/);
  assert.match(main, /if \(action\.dataset\.action === "anam-toggle"\) \{\n    \/\/ Bloque 56: «Conectar avatar Anam» \(aula, página completa y panel/);
  assert.match(main, /if \(action\.dataset\.action === "anam-toggle"\) \{\n    \/\/ Bloque 56: el botón «Conectar avatar Anam» del aula/);
});

test("la isla conserva el vídeo de Anam entre re-renderizados", () => {
  assert.match(main, /let preservedAnamVideo = null;/);
  assert.match(main, /function attachPreservedAnamVideo\(\)/);
  assert.match(main, /preservedAnamVideo = video; video\.remove\(\);/);
  assert.match(main, /attachPreservedAnamVideo\(\);/);
  assert.match(main, /app\.querySelector\("\[data-anam-video\]"\) \|\| preservedAnamVideo/);
});

test("atrás/adelante y cambios de hash vuelven a montar la cáscara y la burbuja", () => {
  assert.match(main, /window\.addEventListener\("hashchange", syncViewFromUrl\);/);
  assert.match(main, /window\.addEventListener\("popstate", syncViewFromUrl\);/);
  assert.match(main, /function syncViewFromUrl\(\) \{\n  if \(!currentUser\(\) \|\| location\.pathname !== "\/"\) return;/);
  assert.match(main, /const section = SECTION_BY_VIEW_HASH\.get\(hash\);/);
  // En páginas públicas los hashes son anclas de la landing, no vistas.
  assert.match(main, /en las páginas públicas los/);
});

test("entrar en la página completa cierra el panel; la burbuja y el CFDI abren el panel en el mismo lugar", () => {
  assert.match(main, /if \(state\.section === "advisor"\) \{\n      state\.openAssistant\.returnSection = "";\n      \/\/ Bloque 56: al entrar en la página completa el panel flotante se\n      \/\/ cierra;/);
  assert.match(main, /state\.assistantPanel\.open = true;\n    render\(\);\n    app\.querySelector\("\[data-floating-input\]"\)\?\.focus/);
  assert.match(main, /if \(action\.dataset\.action === "assistant-panel-close"\)/);
  assert.match(main, /state\.assistantPanel\.open = false;\n    render\(\);/);
  assert.doesNotMatch(main, /state\.section = "advisor";\n  render\(\);\n  app\.querySelector\("\[data-open-input\]"\)\?\.focus/);
});

test("el formulario flotante envía a la conversación abierta y conserva el borrador", () => {
  assert.match(main, /const isOpenForm = form\.hasAttribute\("data-open-form"\) \|\| form\.hasAttribute\("data-floating-form"\);/);
  assert.match(main, /event\.target\.closest\?\.\("\[data-open-form\], \[data-floating-form\]"\)/);
});

test("la transcripción de voz y el streaming llegan al panel aunque cambie la sección", () => {
  assert.match(main, /void sendTutorMessage\(transcript, \{ openMode: isAssistantPanelOpen\(\) \|\| state\.section === "advisor" \}\);/);
  assert.match(main, /if \(state\.section === requestSection \|\| isAssistantPanelOpen\(\)\) \{\n          const streamed = app\.querySelector\(openMode \? "\[data-open-stream\]" : "\[data-tutor-stream\]"\);/);
  assert.match(main, /if \(state\.anam\.client !== client \|\| \(!\["course", "advisor"\]\.includes\(state\.section\) && !isAssistantPanelOpen\(\)\) \|\| !Array\.isArray\(messages\)\) return;/);
});

test("el refresco del Asistente abierto refresca también el panel flotante", () => {
  assert.match(main, /function refreshOpenAssistant\(\) \{\n  \/\/ Bloque 56: el panel flotante comparte la conversación y se refresca\n  \/\/ aunque la página completa no esté montada\.\n  refreshFloatingAssistant\(\);/);
  assert.match(main, /function refreshFloatingAssistant\(\) \{/);
  assert.match(main, /const panel = app\.querySelector\("\[data-floating-assistant\]"\);/);
});

test("el aula no duplica el vídeo cuando el panel lo hospeda", () => {
  assert.match(main, /anam: \{ \.\.\.state\.anam, panelOpen: isAssistantPanelOpen\(\) \},/);
  assert.match(classroom, /const videoInPanel = Boolean\(anam\.panelOpen\);/);
  assert.match(classroom, /\$\{videoInPanel \? "" : `<video id="nora-live-video"/);
  assert.match(classroom, /anam\.error \? "Reintentar conexión" : "Conectar avatar en vivo"/);
});

// --- Inicio de Anam robusto y con la causa exacta --------------------------

test("el límite de intentos se responde con su espera, no con el genérico", () => {
  assert.match(main, /if \(response\.status === 429\) throw new Error\("Se alcanzó el límite de intentos \(8 en 10 minutos\)\. Espera unos minutos antes de reintentar: cada intento cuenta, incluso los fallidos\."\);/);
  assert.match(main, /function describeAnamStartError\(error\) \{/);
  assert.match(main, /if \(error\?\.name === "NotAllowedError"/);
  assert.match(main, /No se concedió el micrófono/);
  assert.match(main, /No se pudo contactar con el servidor de Nora en vivo\. Revisa tu conexión a internet/);
  assert.match(main, /No se pudo establecer la conexión de video en este teléfono/);
  assert.match(main, /algunas redes Wi-Fi las bloquean/);
});

test("el refresco de la vista en vivo marca el error en todos los paneles Anam", () => {
  assert.match(main, /liveStatus\.classList\.toggle\("is-error", Boolean\(state\.anam\.error\)\);/);
  assert.match(main, /const idleLabel = state\.anam\.error \? "Reintentar conexión" : inOpenPanel \? "Conectar avatar Anam" : "Conectar avatar en vivo";/);
  assert.match(main, /app\.querySelectorAll\("\[data-anam-status\]"\)\.forEach/);
  assert.match(main, /app\.querySelectorAll\("\[data-action='anam-toggle'\]"\)\.forEach/);
});

// --- CSS y versión ----------------------------------------------------------

test("el panel flotante y el error visible tienen estilos", () => {
  assert.match(styles, /\.floating-assistant \{ position: fixed; z-index: 70;/);
  assert.match(styles, /\.floating-assistant-anam \.open-anam-screen \{ aspect-ratio: 16 \/ 10;/);
  assert.match(styles, /\.floating-assistant-log \{/);
  assert.match(styles, /\.floating-assistant-form \{/);
  assert.match(styles, /\.open-anam-status\.is-error, \.classroom-live-status\.is-error \{ color: #8a423d !important; font-weight: 700; \}/);
  assert.match(styles, /@media \(max-width: 760px\) \{\n  \.floating-assistant \{ right: 14px; bottom: calc\(var\(--mobile-nav-height, 68px\)/);
});

// Bloque 61: la versión sube a 60 (app de escritorio: conectividad y
// chip en main.js y styles.css, guardas offline en auth y CFDI, nuevo
// módulo src/app/connectivity.js); el pin vive en el test del bloque
// vigente.
test("ASSET_VERSION es 60", () => {
  assert.equal(assetVersion, "60");
});
