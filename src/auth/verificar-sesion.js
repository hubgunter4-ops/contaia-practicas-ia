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
// manejador recarga los perfiles; si no vive, la pérdida se declara
// como antes.
//
// Reparación K — Tri-estado: la versión de I devolvía null tanto con
// "sin sesión" como con "no se pudo comprobar" (getSession colgado por
// un refresco atascado, o cliente aún sin inicializar), y main.js
// declaraba la pérdida en ambos casos. Con el refresco colgado no
// llega ningún evento de auth detrás, así que el reset de la pérdida
// falsa mataba la cadena de reintentos y vaciaba la isla sin
// recuperación (en vivo: hasta el reporte de parseo en caché
// desapareció tras la segunda recarga). Ahora:
//   "viva" — hay sesión y usuario.
//   "muerta" — getSession resolvió sin sesión: no hay sesión que
//     perder, la pérdida se declara.
//   "desconocida" — sin cliente, getSession no resolvió en el tiempo
//     límite, o getSession LANZÓ: no se sabe; NO es una pérdida,
//     main.js vuelve a comprobar en vez de declarar. Un lanzamiento
//     no prueba que no haya sesión (contención del refresco en la
//     ventana de recarga); la versión K lo trataba como "muerta" y
//     declaraba la pérdida por un error que no la atestigua. Sin
//     imports: este módulo no puede fallar por dependencias.
// Reparación L — El lanzamiento pasa de "muerta" a "desconocida"
// (ver arriba); main.js acota las recomprobaciones (12 × 5 s = 60 s,
// la ventana de caché de un refresco fallido) antes de declarar.

export async function verificarSesionViva({ timeoutMs = 5000 } = {}) {
  try {
    const client = globalThis.window?.__contaiaAuth?.client;
    if (!client?.auth?.getSession) return { estado: "desconocida", usuario: null };
    const resultado = await Promise.race([
      client.auth.getSession()
        .then((respuesta) => {
          const usuario = respuesta?.data?.session?.user ?? null;
          return usuario ? { estado: "viva", usuario } : { estado: "muerta", usuario: null };
        })
        .catch(() => ({ estado: "desconocida", usuario: null })),
      new Promise((resolve) => setTimeout(() => resolve({ estado: "desconocida", usuario: null }), timeoutMs)),
    ]);
    return resultado;
  } catch { return { estado: "desconocida", usuario: null }; }
}
