// Bloque 46: reporte de uso desde el navegador, fire-and-forget.
//
// Nunca bloquea ni rompe la herramienta: sin sesión no hace nada, si la
// petición falla se ignora en silencio y el llamador no la espera (void).
// El servidor autentica y toma el user_id del token; el cliente nunca
// envía user_id, tokens ni contenido de archivos.

export async function reportUsageEvent({ toolKey, action, quantity = 1, accessToken = "", fetchImpl = fetch } = {}) {
  try {
    let token = typeof accessToken === "string" ? accessToken.trim() : "";
    if (!token && typeof window !== "undefined") {
      const client = window.__contaiaAuth?.client;
      if (!client) return false;
      const session = await client.auth.getSession();
      token = session?.data?.session?.access_token || "";
    }
    if (!token) return false;
    const response = await fetchImpl("/api/usage", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tool_key: toolKey, action, quantity }),
      keepalive: true,
    });
    return Boolean(response?.ok);
  } catch {
    return false;
  }
}
