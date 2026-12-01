// Reparación chat flotante de Nora (AV 146) — creación desde el flotante.
//
// Dos roturas independientes, cada una suficiente por sí sola (ver
// ~/workspace/contaia-nora-flotante/DIAGNOSTICO.md):
//
// (A) El dispatch de creación solo existía en el panel inline de la
// isla (`propose()` en src/tablas-hibrido/workspace.js): el chat
// flotante iba directo a `requestTutorReply` y el tema «balanza» del
// tutor local secuestraba «catálogo de cuentas» (su keyword).
// (B) Desde el Creador, el flotante no recibía contexto de sesión:
// `buildPagosContextForNora` solo aceptaba la sección «pagos», no
// «hibrido».
//
// Este módulo es puro (sin DOM ni red) para poder probarlo en Node:
// `main.js` no es importable (ejecuta render() a nivel superior).
// Precedente: Reparación P, src/app/sincronizar-isla-hibrido.js —
// la cáscara conserva envoltorios finos y la lógica vive aquí, con
// sus colaboradores inyectados (detectar/ejecutar/publicar), como
// hace el sincronizador.
//
// Reglas de la reparación:
// - La creación es determinista y no necesita al tutor local ni a la
//   ruta remota: se atiende ANTES de ambas, solo desde superficie
//   Pagos/Creador y solo con sesión activa (perímetro Fase 5: nada
//   sin sesión activa). Sin sesión no se crea nada: se le dice al
//   usuario que abra el Creador con sesión, en vez de la explicación
//   de balanza.
// - La propuesta queda en `tablasHibridoState.propuestaRejilla` y se
//   revisa/aplica/descarta en el Creador, donde ya existen vista
//   previa, Aplicar/Descartar y «Creados». El flotante NO renderiza
//   vista previa: su mensaje avisa que la propuesta quedó lista y
//   lleva el botón «Ir al Creador de Pagos» (acción `nora-ir-creador`,
//   pone `section="hibrido"`).
// - Fuera de superficie Pagos/Creador, o sin intención de creación,
//   no se intercepta nada: la pregunta sigue su ruta normal.
// - Si faltan los colaboradores inyectados, se devuelve false
//   (fallo cerrado a la ruta normal) en vez de romper el chat.

// Secciones desde las que Nora ve Pagos: la herramienta vieja
// («pagos») y el Creador («hibrido»).
export const SECCIONES_PAGOS_NORA = Object.freeze(["pagos", "hibrido"]);

// ¿Viene la pregunta de superficie Pagos/Creador? Es el predicado
// que antes vivía dentro de `buildPagosContextForNora` (main.js),
// ahora con «hibrido»: el panel flotante abierto desde el Creador
// (`section`/`returnSection` «hibrido») es superficie de Pagos igual
// que el abierto desde «pagos». `returnSection` solo cuenta con el
// panel abierto (`openMode`); `desdeIsla` es la vía del asistente
// inline de la isla, que ya era Pagos.
export function esSuperficiePagosNora({ section = "", openMode = false, returnSection = "", desdeIsla = false } = {}) {
  return SECCIONES_PAGOS_NORA.includes(section)
    || (openMode && SECCIONES_PAGOS_NORA.includes(returnSection))
    || desdeIsla;
}

// Mensajes del flotante cuando atiende una creación. Sin sesión no
// se inventa nada: se pide abrir el Creador con sesión. Cuando el
// creador necesita carga y no la hay, el ejecutor devuelve null y se
// dice que no se pudo, sin prometer nada.
export const MENSAJE_CREACION_SIN_SESION = "Para crear ese artefacto necesito una sesión activa del Creador de Pagos: abre el Creador, elige un perfil fiscal y una sesión, y vuelve a pedírmelo.";
export const MENSAJE_CREACION_FALLIDA = "No pude crear ese artefacto con los datos de esta sesión. Revisa que la carga esté completa o pide otra función.";
export function mensajeCreacionLista(titulo) {
  return `Te dejé la propuesta «${titulo}» lista en el Creador de Pagos, con su vista previa: ábrelo para revisarla y aplicar o descartar.`;
}

// Atiende una creación pedida en el chat flotante de Nora.
// `publicar(role, texto, extra)` deja el mensaje en la conversación
// que se ve (flotante y página completa comparten `openAssistant`);
// `extra` lleva `{ accionCreador: true }` cuando el mensaje ofrece
// ir al Creador. Devuelve true cuando la creación quedó atendida
// (el llamador retorna sin llamar al tutor) y false cuando no hay
// nada que interceptar (superficie, intención o colaboradores).
export async function atenderCreacionFlotanteNora({
  pregunta = "",
  enSuperficiePagos = false,
  haySesionActiva = false,
  detectar = null,
  ejecutar = null,
  publicar = null,
} = {}) {
  if (!enSuperficiePagos) return false;
  if (typeof detectar !== "function" || typeof ejecutar !== "function" || typeof publicar !== "function") return false;
  const creadorId = detectar(pregunta);
  if (!creadorId) return false;
  publicar("user", String(pregunta ?? "").trim());
  if (!haySesionActiva) {
    publicar("assistant", MENSAJE_CREACION_SIN_SESION, { accionCreador: true });
    return true;
  }
  const propuesta = await ejecutar(creadorId);
  if (propuesta) {
    publicar("assistant", mensajeCreacionLista(propuesta.titulo), { accionCreador: true });
  } else {
    publicar("assistant", MENSAJE_CREACION_FALLIDA);
  }
  return true;
}
