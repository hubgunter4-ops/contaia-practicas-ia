const RESOURCES = new Set(["profiles", "connections", "alerts", "deadlines"]);
const FORBIDDEN_FIELDS = /secret|password|private[_-]?key|csd|certificate|credential|token|api[_-]?key/i;

// Reparación J — Un await sin tiempo límite cuelga la carga para
// siempre: client.auth.getSession() estaba fuera del timeout de 20 s
// (que solo cubría el fetch, con AbortController). Si getSession se
// queda colgado (un refresco de token en vuelo, un bloqueo interno
// del cliente), la carga nunca resuelve ni falla, el perro guardián
// arranca cargas nuevas que también se cuelgan ahí y loaded nunca
// llega a true, aunque la cadena y la cola larga sigan vivas. La
// misma espera cubre ahora getSession: al expirar, la carga falla y
// la cadena reintenta, y la siguiente carga sale cuando el cuelgue
// despeja.
function conTiempoLimite(promesa, ms, mensaje) {
  let timer = null;
  const espera = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(mensaje)), ms);
    if (typeof timer?.unref === "function") timer.unref();
  });
  return Promise.race([
    Promise.resolve(promesa).finally(() => { if (timer) clearTimeout(timer); }),
    espera,
  ]);
}

export async function requestTools(resource, {
  method = "GET",
  id = "",
  profileId = "",
  body,
  fetchImpl = globalThis.fetch,
  client = globalThis.window?.__contaiaAuth?.client,
  // Reparación I — Ninguna petición a /api/tools puede quedarse colgada
  // para siempre: sin tiempo límite, una petición que no resuelve deja
  // la carga de perfiles atascada (el perro guardián arranca cargas en
  // paralelo, pero la primera nunca completa ni falla). 20 s cubre con
  // margen un arranque en frío; el reintento lo decide quien llama.
  timeoutMs = 20000,
} = {}) {
  if (!RESOURCES.has(resource)) throw new Error("El recurso de herramientas no es válido.");
  if (!client?.auth?.getSession) throw new Error("La sesión segura todavía no está disponible.");
  // Reparación J — getSession con el mismo tiempo límite que el
  // fetch: sin él, un getSession colgado dejaba la carga atascada
  // sin fallar y sin completar (ver conTiempoLimite arriba).
  const { data, error } = await conTiempoLimite(
    client.auth.getSession(),
    timeoutMs,
    `La sesión tardó demasiado en responder (${timeoutMs} ms).`,
  );
  if (error) throw new Error("No se pudo verificar la sesión. Inicia sesión nuevamente.");
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error("Inicia sesión para consultar el Centro de herramientas.");
  if (typeof fetchImpl !== "function") throw new Error("La conexión con el servidor no está disponible.");

  if (body && typeof body === "object") {
    const forbiddenKey = Object.keys(body).find((key) => FORBIDDEN_FIELDS.test(key));
    if (forbiddenKey) throw new Error("No ingreses secretos ni credenciales en el Centro de herramientas.");
  }

  const query = new URLSearchParams({ resource });
  if (id) query.set("id", id);
  if (profileId) query.set("profileId", profileId);
  const headers = { Accept: "application/json", Authorization: `Bearer ${accessToken}` };
  const options = { method, headers, cache: "no-store" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  if (controller) options.signal = controller.signal;
  let timeoutTimer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutTimer = setTimeout(() => {
      if (controller) controller.abort();
      reject(Object.assign(new Error("La petición a Herramientas tardó demasiado. Inténtalo nuevamente."), { code: "tools_timeout" }));
    }, timeoutMs);
    if (typeof timeoutTimer?.unref === "function") timeoutTimer.unref();
  });
  try {
    const response = await Promise.race([fetchImpl(`/api/tools?${query}`, options), timeoutPromise]);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof payload.error === "string" && payload.error.length <= 240
        ? payload.error
        : "No se pudo completar la operación. Inténtalo nuevamente.";
      const thrown = new Error(message);
      thrown.status = response.status;
      // Reparación N — Marca de que el SERVIDOR respondió con error
      // (aunque su status no venga, como en un mock sin `status`):
      // quien lo recibe distingue este fallo — el servidor está
      // alcanzable y rechazó la petición — de un fallo PREVIO a
      // cualquier respuesta (getSession sin sesión o colgado, timeout
      // de red), que no dice nada sobre la sesión ni los datos. Sin
      // la marca, un mock de respuesta de error se confundiría con
      // un fallo previo al fetch y conservaría datos que ya no se
      // pueden verificar (ver el test de privacidad en
      // tests/tools-workspace.test.js).
      thrown.respuestaServidor = true;
      // Reparación I — El 429 trae Retry-After (segundos hasta que la
      // ventana rueda); quien reintenta lo necesita para esperar en vez
      // de quemar los peldaños contra la ventana.
      const retryAfter = response.headers?.get?.("Retry-After");
      const retryAfterSeconds = Number.parseInt(String(retryAfter ?? ""), 10);
      if (response.status === 429 && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
        thrown.retryAfterSeconds = retryAfterSeconds;
      }
      throw thrown;
    }
    return payload;
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
  }
}
