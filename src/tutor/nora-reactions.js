// ContaIA · Reacciones de Nora (Bloque 19, modo híbrido).
// Tabla pura evento → reacción. Sin acceso al DOM: se puede probar en Node.
// - Mascota (Anam no conectado): Nora queda quieta en reposo y solo se
//   mueve una vez por interacción (gesto breve, como el saludo con la mano
//   del vídeo de referencia del usuario: robotito blanco con detalles teal
//   que saluda una sola vez y luego se queda quieto, con un cambio sutil
//   de expresión). Nada de bucles.
// - Anam en vivo: el avatar reacciona y habla. Las frases son plantillas
//   locales fijas, no las genera ningún modelo: el tutor es local por
//   reglas y Anam solo pone voz y cara al texto que el tutor ya produjo.
// - Con movimiento reducido la mascota nunca reproduce el vídeo (lo
//   garantiza src/mascot/nora-mascot.js); Anam en vivo no se ve afectado
//   porque es un avatar en directo, no una animación en bucle.

// Una reacción de la mascota es transitoria cuando debe volver sola a
// reposo tras el gesto (el vídeo de 3 s dura ~3 s; el margen cubre la
// carga). "thinking" no es transitoria: dura lo que tarde el tutor en
// responder. "listening" tampoco: dura mientras se escribe o se procesa.
export const NORA_MASCOT_SETTLE_MS = 3600;
export const NORA_MASCOT_TRANSIENT_STATES = Object.freeze([
  "greeting",
  "explaining",
  "celebrating",
  "attention",
  "review",
]);

export function isTransientMascotState(state) {
  return NORA_MASCOT_TRANSIENT_STATES.includes(state);
}

// mascotState: estado de la mascota (src/mascot/nora-mascot.js).
// anamPhrase: frase corta que Anam dice en vivo (null = no dice nada).
// anamActivity: texto de estado que se muestra mientras Anam reacciona.
export const NORA_REACTIONS = Object.freeze({
  // El usuario empieza a escribir en el chat: Nora escucha (inclinación
  // breve, sin vídeo). Sin frase de Anam: escuchar no necesita hablar.
  typing: { mascotState: "listening", anamPhrase: null, anamActivity: null },
  // El usuario envía la pregunta: Nora piensa mientras el tutor calcula.
  send: { mascotState: "thinking", anamPhrase: null, anamActivity: "Nora está pensando…" },
  // Llega la respuesta del tutor: Nora explica una vez y vuelve a reposo.
  answer: { mascotState: "explaining", anamPhrase: null, anamActivity: null },
  // La respuesta es un cálculo o un logro: Nora celebra una vez.
  celebrate: { mascotState: "celebrating", anamPhrase: null, anamActivity: null },
  // El análisis tiene alertas: gesto de atención, una vez.
  attention: { mascotState: "attention", anamPhrase: null, anamActivity: null },
  // El archivo no es válido: gesto de "revisar", una vez.
  review: { mascotState: "review", anamPhrase: null, anamActivity: null },
  // El usuario toca a Nora: saludo con la mano, una sola vez.
  greet: { mascotState: "greeting", anamPhrase: null, anamActivity: null },
  // El analizador empieza a procesar el archivo.
  "file-received": {
    mascotState: "listening",
    anamPhrase: "Recibí tu archivo, lo estoy revisando.",
    anamActivity: "Nora está revisando tu archivo…",
  },
  // El análisis terminó sin alertas.
  "analysis-clean": {
    mascotState: "celebrating",
    anamPhrase: "Tu CFDI está en orden, no encontré alertas.",
    anamActivity: "Nora celebra el resultado.",
  },
  // El análisis terminó con alertas.
  "analysis-alerts": {
    mascotState: "attention",
    anamPhrase: "Encontré algunas alertas en tu análisis. Te las explico en el chat.",
    anamActivity: "Nora revisa las alertas.",
  },
  // El análisis falló (archivo no válido, no 4.0, XML roto).
  "analysis-error": {
    mascotState: "review",
    anamPhrase: "No pude analizar ese archivo. Revisa que sea un XML de CFDI versión 4.0 e inténtalo de nuevo.",
    anamActivity: "Nora revisa el archivo.",
  },
});

export function noraReactionFor(event) {
  return NORA_REACTIONS[event] ?? null;
}

// Reacción del analizador según el resultado: celebra solo cuando el
// análisis no trae alertas. `analysis` es el objeto de
// src/cfdi/analysis.js (las alertas viven en summary.alerts).
export function cfdiReactionForAnalysis(analysis) {
  const alerts = analysis?.summary?.alerts;
  return Array.isArray(alerts) && alerts.length > 0 ? "analysis-alerts" : "analysis-clean";
}
