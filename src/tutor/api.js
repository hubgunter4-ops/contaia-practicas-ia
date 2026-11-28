import { answerLocalTutor, LOCAL_PROVIDER, resetLocalTutor } from "./local-tutor.js";

export { LOCAL_PROVIDER, resetLocalTutor };
export const LOCAL_PROVIDER_ID = LOCAL_PROVIDER.id;

// Proveedor de AI Gateway con el modelo gratuito (Bloque 20). El modelo
// está fijado en código, no se elige por variable ni por el usuario.
export const GATEWAY_PROVIDER_ID = "gateway";
export const GATEWAY_FREE_MODEL = "moonshotai/kimi-k2";
// D-04: la etiqueta visible nunca nombra el proveedor ni el modelo; eso
// vive en la configuración del servidor y en "Detalles técnicos y
// privacidad". Nora responde con reglas fiscales y, si hace falta, con IA.
export const GATEWAY_MODE_LABEL = "Nora responde con reglas fiscales y, si hace falta, con IA";

// Etiqueta del modo que respondió de verdad. Vacía para otros proveedores,
// cuya etiqueta vive en la configuración del servidor.
export function tutorModeLabel(mode) {
  if (mode === LOCAL_PROVIDER.id) return "Nora responde con reglas fiscales";
  if (mode === GATEWAY_PROVIDER_ID) return GATEWAY_MODE_LABEL;
  return "";
}

// Insignia del panel: refleja el modo real que respondió, nunca el
// proveedor seleccionado. Vacía cuando el modo no tiene insignia propia.
export function tutorModeBadgeHTML(mode) {
  if (mode === LOCAL_PROVIDER.id) return `<span class="tutor-local-badge" data-testid="nora-local-badge">Nora responde con reglas fiscales</span>`;
  if (mode === GATEWAY_PROVIDER_ID) return `<span class="tutor-gateway-badge" data-testid="nora-gateway-badge">Nora responde con reglas fiscales y, si hace falta, con IA</span>`;
  return "";
}

// Añade el modo local a la lista de proveedores del servidor. El modo
// local siempre está disponible (no necesita claves) y es el valor por
// defecto cuando no hay ningún proveedor remoto configurado.
export function withLocalProvider(config = {}) {
  const remote = Array.isArray(config.providers)
    ? config.providers.filter((provider) => provider?.id !== LOCAL_PROVIDER.id)
    : [];
  const providers = [...remote, LOCAL_PROVIDER];
  const defaultProvider = remote.some(({ id }) => id === config.defaultProvider)
    ? config.defaultProvider
    : (remote[0]?.id ?? LOCAL_PROVIDER.id);
  return { providers, defaultProvider };
}

function apiBase(defaultValue = globalThis.CONTAIA_TUTOR_API_BASE ?? "") {
  return String(defaultValue).trim().replace(/\/+$/, "");
}

async function readError(response) {
  const payload = await response.json().catch(() => ({}));
  return payload.error || `El servidor del tutor respondió con HTTP ${response.status}.`;
}

export async function loadTutorConfig({ fetchImpl = fetch, apiBaseUrl } = {}) {
  const response = await fetchImpl(`${apiBase(apiBaseUrl)}/api/tutor/config`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = await response.json();
  const providers = Array.isArray(payload.providers)
    ? payload.providers.filter((provider) => typeof provider?.id === "string" && typeof provider?.label === "string")
    : [];
  return { providers, defaultProvider: providers.some(({ id }) => id === payload.defaultProvider) ? payload.defaultProvider : providers[0]?.id ?? "" };
}

export async function requestLocalTutorReply({ message, context, pagosContext, onToken = () => {} } = {}) {
  const result = answerLocalTutor(message, { context, pagosContext });
  onToken(result.text);
  return result.text;
}

export async function requestTutorReply({ message, context, history = [], provider = "", documentText = "", cfdiContext, pagosContext, accessToken = "", idempotencyKey = "", onToken = () => {}, onMode = () => {}, fetchImpl = fetch, apiBaseUrl, signal } = {}) {
  // Modo local: se responde en el navegador, sin red ni modelo.
  if (provider === LOCAL_PROVIDER.id) {
    const text = await requestLocalTutorReply({ message, context, pagosContext, onToken });
    onMode(LOCAL_PROVIDER.id);
    return text;
  }
  // Bloque 20 + Reparación G (Problema 2): si el proveedor remoto
  // elegido falla antes de entregar ningún fragmento (403, 503 de
  // modelo no aprobado, sin clave, sin red, límite), responde el tutor
  // local por reglas y se avisa con onMode("local", { fallback: true }).
  // Si ya llegó algún fragmento remoto, no se mezcla: el error se
  // propaga como antes. La cancelación del usuario nunca dispara el
  // fallback. Antes solo el proveedor de gateway usaba este repliegue
  // y openai/anthropic mantenían el error: en vivo el proveedor por
  // defecto es openai sin aprobar, así que Nora se quedaba sin
  // responder ("Revisa la conexión de Nora") aunque el tutor local
  // supiera responder desde el contexto de la sesión. Sin proveedor
  // elegido no hay remoto del que replegar: el error se mantiene.
  const useLocalFallback = typeof provider === "string" && provider !== "" && provider !== LOCAL_PROVIDER.id;
  let streamed = false;
  const trackingOnToken = (token) => {
    if (typeof token === "string" && token) streamed = true;
    onToken(token);
  };
  try {
    const reply = await requestRemoteTutorReply({ message, context, history, provider, documentText, cfdiContext, pagosContext, accessToken, idempotencyKey, onToken: trackingOnToken, fetchImpl, apiBaseUrl, signal });
    onMode(provider);
    return reply;
  } catch (error) {
    if (!useLocalFallback || error?.name === "AbortError" || streamed) throw error;
    const localText = await requestLocalTutorReply({ message, context, pagosContext, onToken });
    onMode(LOCAL_PROVIDER.id, { fallback: true, error: error?.message || "" });
    return localText;
  }
}

async function requestRemoteTutorReply({ message, context, history = [], provider = "", documentText = "", cfdiContext, pagosContext, accessToken = "", idempotencyKey = "", onToken = () => {}, fetchImpl = fetch, apiBaseUrl, signal } = {}) {
  const headers = { "Content-Type": "application/json", Accept: "text/event-stream, application/json" };
  if (typeof accessToken === "string" && accessToken.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;
  if (typeof idempotencyKey === "string" && idempotencyKey.trim()) headers["Idempotency-Key"] = idempotencyKey.trim();
  const response = await fetchImpl(`${apiBase(apiBaseUrl)}/api/tutor/stream`, {
    method: "POST",
    headers,
    cache: "no-store",
    signal,
    body: JSON.stringify({ message, context, history, provider, ...(documentText ? { documentText } : {}), ...(cfdiContext ? { cfdiContext } : {}), ...(pagosContext ? { pagosContext } : {}) }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream")) {
    const payload = await response.json();
    if (typeof payload.reply !== "string" || !payload.reply.trim()) throw new Error("El tutor terminó sin devolver texto.");
    onToken(payload.reply);
    return payload.reply;
  }
  return readTutorEventStream(response, onToken);
}

export async function readTutorEventStream(response, onToken = () => {}) {
  if (!response.body) throw new Error("El servidor no abrió el flujo SSE.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let reply = "";
  let completed = false;
  const handleFrame = (frame) => {
    let event = "message";
    const data = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trim());
    }
    if (!data.length) return;
    let payload;
    try { payload = JSON.parse(data.join("\n")); }
    catch { throw new Error("El servidor envió un evento SSE inválido."); }
    if (event === "error") throw new Error(payload.error || "La respuesta del tutor se interrumpió.");
    if (event === "done") { completed = true; return; }
    if (event === "token" && typeof payload.text === "string") {
      reply += payload.text;
      onToken(payload.text);
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer = (buffer + decoder.decode(value || new Uint8Array(), { stream: !done })).replace(/\r\n/g, "\n");
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        handleFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
      }
      if (done) break;
    }
    if (buffer.trim()) handleFrame(buffer);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (!completed) throw new Error("El flujo se cerró antes de completar la respuesta.");
  if (!reply.trim()) throw new Error("El tutor terminó sin devolver texto.");
  return reply;
}
