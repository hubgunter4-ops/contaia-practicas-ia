// Reparación I (Paso 8, recarga) — Verificar la sesión en vivo antes de
// declarar su pérdida.
//
// El temporizador de pérdida de sesión (1,5 s, main.js) declara la
// pérdida cuando un evento sin usuario llega con la cáscara montada y
// nadie lo cancela. Un evento sin usuario TARDÍO (INITIAL_SESSION nulo
// tras un getSession con usuario, o un refresco transitorio) puede llegar
// con la sesión viva: declarar la pérdida ahí cancelaba la cadena de
// reintentos de perfiles y la guarda de secuencia descartaba la carga en
// vuelo, sin más eventos detrás (la app quedaba en "Sin perfil fiscal"
// hasta navegar). Antes de declarar la pérdida, se pregunta a Supabase
// si la sesión vive: si vive, main.js reinyecta el usuario y el
// manejador recarga los perfiles; si no vive (o la comprobación no
// resuelve en 5 s), la pérdida se declara como antes. Sin imports: este
// módulo no puede fallar por dependencias.

export async function verificarSesionViva({ timeoutMs = 5000 } = {}) {
  try {
    const client = globalThis.window?.__contaiaAuth?.client;
    if (!client?.auth?.getSession) return null;
    const { data } = await Promise.race([
      client.auth.getSession(),
      new Promise((resolve) => setTimeout(() => resolve({ data: {} }), timeoutMs)),
    ]);
    return data?.session?.user ?? null;
  } catch { return null; }
}
