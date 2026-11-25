import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  NORA_MASCOT_SETTLE_MS,
  NORA_MASCOT_TRANSIENT_STATES,
  NORA_REACTIONS,
  cfdiReactionForAnalysis,
  isTransientMascotState,
  noraReactionFor,
} from "../src/tutor/nora-reactions.js";

const projectRoot = new URL("..", import.meta.url).pathname;
const mainSource = readFileSync(`${projectRoot}src/main.js`, "utf8");
const styles = readFileSync(`${projectRoot}src/styles.css`, "utf8");
const mascotSource = readFileSync(`${projectRoot}src/mascot/nora-mascot.js`, "utf8");

// Estados que la mascota conoce (src/mascot/nora-mascot.js).
const KNOWN_STATES = new Set(["idle", "thinking", "explaining", "celebrating", "listening", "greeting", "attention", "review"]);

test("cada evento de reacción tiene un estado de mascota válido y frases solo locales", () => {
  const events = ["typing", "send", "answer", "celebrate", "attention", "review", "greet", "file-received", "analysis-clean", "analysis-alerts", "analysis-error"];
  for (const event of events) {
    const reaction = noraReactionFor(event);
    assert.ok(reaction, `${event}: existe la reacción`);
    assert.ok(KNOWN_STATES.has(reaction.mascotState), `${event}: estado ${reaction.mascotState} conocido`);
    if (reaction.anamPhrase !== null) {
      assert.equal(typeof reaction.anamPhrase, "string", `${event}: la frase es texto`);
      assert.ok(reaction.anamPhrase.length > 10, `${event}: la frase no está vacía`);
      assert.doesNotMatch(reaction.anamPhrase, /\{\{|\$\{|%s/, `${event}: sin plantillas sin rellenar`);
    }
  }
  assert.equal(noraReactionFor("inexistente"), null, "evento desconocido: sin reacción");
  // La escucha no necesita que Anam hable; el envío solo marca actividad.
  assert.equal(NORA_REACTIONS.typing.anamPhrase, null);
  assert.equal(NORA_REACTIONS.send.anamActivity, "Nora está pensando…");
  assert.equal(NORA_REACTIONS["file-received"].anamPhrase, "Recibí tu archivo, lo estoy revisando.");
  assert.equal(NORA_REACTIONS["analysis-clean"].anamPhrase, "Tu CFDI está en orden, no encontré alertas.");
  assert.match(NORA_REACTIONS["analysis-error"].anamPhrase, /versión 4\.0/);
});

test("la reacción del analizador depende de las alertas del resumen", () => {
  assert.equal(cfdiReactionForAnalysis({ summary: { alerts: [] } }), "analysis-clean");
  assert.equal(cfdiReactionForAnalysis({ summary: { alerts: [{ code: "amount_missing" }] } }), "analysis-alerts");
  assert.equal(cfdiReactionForAnalysis(null), "analysis-clean");
  assert.equal(cfdiReactionForAnalysis({}), "analysis-clean");
  assert.equal(cfdiReactionForAnalysis({ summary: {} }), "analysis-clean");
});

test("los estados transitorios vuelven solos a reposo; thinking y listening no", () => {
  assert.deepEqual([...NORA_MASCOT_TRANSIENT_STATES].sort(), ["attention", "celebrating", "explaining", "greeting", "review"]);
  for (const state of ["greeting", "explaining", "celebrating", "attention", "review"]) {
    assert.equal(isTransientMascotState(state), true, `${state}: transitorio`);
  }
  for (const state of ["idle", "thinking", "listening"]) {
    assert.equal(isTransientMascotState(state), false, `${state}: no transitorio`);
  }
  assert.ok(Number.isInteger(NORA_MASCOT_SETTLE_MS) && NORA_MASCOT_SETTLE_MS >= 3000, "el regreso a reposo da tiempo al gesto");
});

test("la mascota no tiene bucle en ningún estado y los gestos son de un solo ciclo", () => {
  assert.doesNotMatch(mascotSource, /autoplay muted loop playsinline/, "el vídeo de Nora ya no lleva loop");
  // Gestos CSS de una sola vez para los estados nuevos.
  assert.match(styles, /\.nora-mascot--listening[^{]*\{[^}]*rotate\(-3deg\)/, "escucha: inclinación");
  assert.match(styles, /\.nora-mascot--attention \{[^}]*animation: nora-attention [^;]* 1;/, "atención: un solo ciclo");
  assert.match(styles, /\.nora-mascot--review \{[^}]*animation: nora-review [^;]* 1;/, "revisión: un solo ciclo");
  assert.match(styles, /@keyframes nora-attention/, "existe el gesto de atención");
  assert.match(styles, /@keyframes nora-review/, "existe el gesto de revisión");
  // La tarjeta de Nora del analizador usa los mismos gestos únicos.
  assert.match(styles, /\.nora-context-avatar--celebrating \{[^}]*animation: nora-celebrate/, "la tarjeta celebra");
  assert.match(styles, /\.nora-context-avatar--attention \{[^}]*animation: nora-attention/, "la tarjeta avisa");
  // En reposo el avatar del panel flota con suavidad: nora-float se
  // restauró tras el PR #14 (antes `animation: none`); con movimiento
  // reducido se apaga (ver el bloque prefers-reduced-motion del panel).
  assert.match(styles, /@keyframes nora-float/, "reposo: existe la flotación");
  assert.match(styles, /\.tutor-avatar-idle img \{[^}]*animation: nora-float 6s ease-in-out infinite;/, "reposo: el avatar flota");
  assert.match(styles, /\.tutor-avatar-thinking img \{[^}]*animation: nora-thinking [^;]* 1 alternate;/, "pensando: un solo ciclo");
});

test("con movimiento reducido no hay gestos ni vídeo", () => {
  const blocks = styles.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g) ?? [];
  const block = blocks.find((item) => item.includes(".nora-mascot-video")) ?? "";
  assert.ok(block, "existe el bloque de movimiento reducido de la mascota");
  assert.match(block, /\.nora-mascot--celebrating[^}]*animation: none !important/, "sin celebración");
  assert.match(block, /\.nora-context-avatar--celebrating[^}]*animation: none !important/, "sin gesto en la tarjeta");
});

test("la app engancha las reacciones: escritura, envío, CFDI y saludo", () => {
  assert.match(mainSource, /document\.addEventListener\("contaia:cfdi-updated", handleCfdiStatusChange\)/, "el analizador avisa de sus cambios");
  assert.match(mainSource, /document\.addEventListener\("contaia:nora-greet"/, "el toque a Nora pide el saludo");
  assert.match(mainSource, /function triggerNoraReaction\(eventId\)/, "existe el disparador de reacciones");
  assert.match(mainSource, /function speakAnamPhrase\(text/, "Anam dice las frases locales");
  assert.match(mainSource, /createTalkMessageStream/, "Anam habla por el canal en vivo existente");
  assert.match(mainSource, /function scheduleMascotSettle\(\)/, "el regreso a reposo existe");
  assert.match(mainSource, /isTransientMascotState\(state\.tutor\.avatarState\)\) scheduleMascotSettle\(\)/, "la respuesta programa el regreso");
  assert.match(mainSource, /event\.target\.matches\?\.\("\[data-tutor-input\]"\)/, "la escritura se detecta en el campo");
  assert.match(mainSource, /classList\?\.toggle\?\.\("is-listening"/, "escribir pone la escucha sin re-render");
  assert.match(mainSource, /queueMicrotask\(\(\) => animateCfdiNoraCard\(reaction\.mascotState\)\)/, "el gesto de la tarjeta va tras el re-render");
  assert.match(mainSource, /Nora te está escuchando\./, "etiqueta de escucha");
  assert.match(mainSource, /Nora te saluda\./, "etiqueta de saludo");
});

test("la imagen de clases no se rompe con los estados nuevos (sin asset propio)", () => {
  assert.match(
    mainSource,
    /\["idle", "thinking", "explaining", "celebrating"\]\.includes\(state\.tutor\.avatarState\) \? state\.tutor\.avatarState : "idle"/,
    "los estados nuevos usan la imagen de reposo en clases",
  );
});
