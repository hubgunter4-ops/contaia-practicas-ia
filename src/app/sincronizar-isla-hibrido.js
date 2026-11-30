// Sincronización de la isla híbrida (Creador de Pagos 2.0) con la cáscara.
//
// Extraído de src/main.js (syncHibridoIsland / refreshHibridoIsland) en
// la Reparación P para poder probarlo con los módulos reales: main.js no
// es importable en Node (ejecuta render() a nivel superior) y la
// sincronización es justo lo que se rompía. main.js conserva dos
// envoltorios finos con los mismos nombres; los puntos de llamada no
// cambian.
//
// Reparación P (P1) — La isla visible quedaba huérfana en la recarga:
// render() sustituye app.innerHTML y recrea el host en cada llamada, así
// que syncHibridoIsland destruye el gestor anterior y vuelve a montar.
// El `await clearSession("host-replaced")` dejaba el puntero a null y,
// en esa ventana, el manejador de auth llamaba a render() y luego a
// refreshHibridoIsland(), que al ver el gestor a null volvía a llamar a
// render(): un segundo sync creaba un segundo gestor sobre el host nuevo
// y el primero, al reanudarse, sobrescribía el puntero con un gestor
// montado en el host ya desprendido. Los update() iban al host
// desprendido y la isla visible no se repintaba jamás: «Sin perfil
// fiscal» ~10 min con los perfiles ya en el almacén (loaded=true), la
// cadena correctamente parada y silencio total en Vercel (v131: una sola
// ráfaga de 14×200 y 11 min 50 s de silencio). Solo una navegación, que
// vuelve a montar todo, la recuperaba. El syncId existía pero se
// incrementaba DESPUÉS del await y no se leía nunca: la guarda estaba a
// medias. Aquí el id se toma ANTES del await y al reanudarse se
// comprueba, junto con que el host capturado siga siendo el vivo.
export function crearSincronizadorIslaHibrido({
  consultarHost,
  seccion,
  crearGestor,
  perfilesCargados,
  cargarPerfiles,
  alFallarMontaje,
  repintar,
}) {
  let gestor = null;
  let hostActual = null;
  let syncId = 0;

  async function sincronizar() {
    if (seccion() !== "hibrido") {
      const previo = gestor;
      gestor = null;
      hostActual = null;
      if (previo) {
        // Como las demás islas: al salir se destruye la isla (clearSession),
        // no solo se desecha el gestor. Sin destroy() no corría el flush
        // del borrador (<600 ms) ni la limpieza, y al volver el borrador
        // guardado pisaba la edición hecha justo antes de salir.
        await previo.clearSession("route-change");
        previo.dispose();
      }
      return;
    }
    const host = consultarHost();
    if (!host) return;
    if (gestor && hostActual === host) return;
    // Reparación P (P1) — El id se toma antes del await: es la marca
    // de este sync. Si otro sync empieza durante el await (otra
    // render()), el id queda obsoleto y este sync no debe seguir.
    const id = ++syncId;
    const previo = gestor;
    gestor = null;
    hostActual = host;
    if (previo) {
      await previo.clearSession("host-replaced");
      previo.dispose();
    }
    // Un sync más nuevo ya tomó el relevo: este es obsoleto y no debe
    // sobrescribir su gestor con uno montado en un host desprendido.
    if (id !== syncId) return;
    // El host vivo ya no es el capturado (sección cambiada durante el
    // await, sin que ningún sync nuevo incrementara el id): no montar
    // en un host que ya no está en el documento.
    if (consultarHost() !== host) return;
    const nuevo = crearGestor(host);
    gestor = nuevo;
    // Como en Pólizas: si los perfiles aún no se cargaron (entrada directa
    // a esta herramienta), se cargan una vez y al terminar se repinta la
    // isla con el perfil seleccionado.
    if (!perfilesCargados()) {
      void cargarPerfiles().then(() => {
        if (gestor === nuevo) nuevo.update();
      });
    }
    try {
      await nuevo.navigate("hibrido", { reason: "navigation" });
    } catch (error) {
      if (gestor === nuevo) {
        gestor = null;
        hostActual = null;
        alFallarMontaje(host, error);
        nuevo.dispose();
      }
    }
  }

  function refrescar() {
    if (seccion() === "hibrido" && gestor) {
      gestor.update();
      return;
    }
    repintar();
  }

  return { sincronizar, refrescar };
}
