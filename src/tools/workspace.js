import { requestTools } from "./client.js";
import { getToolStateClient, getToolStateUserId, loadToolState, scheduleToolStateSave } from "../app/tool-state-store.js";

const RFC_PATTERN = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{2,3}$/;
const ZIP_PATTERN = /^[0-9]{5}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Clave de tool_states donde vive la selección del perfil fiscal del
 *  usuario (una fila por usuario): así la selección es guardado en la
 *  nube por usuario, no memoria local que se pierde al recargar o al
 *  cambiar de dispositivo. */
export const TOOLS_STATE_TOOL_KEY = "tools";
export const TOOLS_STATE_SCHEMA_VERSION = "1";

export const toolsWorkspace = {
  profiles: [],
  alerts: [],
  deadlines: [],
  selectedProfileId: "",
  loading: false,
  signalsLoading: false,
  signalsError: "",
  saving: false,
  loaded: false,
  error: "",
  notice: "",
  profileForm: null,
};

let loadSequence = 0;
let profileSequence = 0;

// Reparación I — Contador de resets (cierre de sesión o pérdida
// declarada): la guarda tras la espera de la selección lo usa para
// descartar solo las cargas invalidadas por un reset, no las
// invalidadas por otra carga que aplicó después (ver loadToolsWorkspace).
let reiniciosWorkspace = 0;

// Reparación G (Paso 8, recarga con v109): la secuencia de la última
// carga que APLICÓ sus perfiles. El guarda de la Reparación F
// comparaba contra la última carga que ARRANCÓ: con peticiones
// /api/tools lentas (T por recurso) cada peldaño de la cadena
// descartaba el éxito de la carga anterior — la primera carga que
// completaba no podía aplicar — y el perfil solo aparecía en el
// peldaño cuyo hueco hasta el siguiente superara T (en vivo, entre
// ~70 s y ~2 min tras recargar, fuera de la cadena declarada). Ahora
// solo se descarta una carga más antigua que una que ya aplicó (su
// selección guardada puede ser anterior a la vigente); el primer
// éxito aplica y la isla adopta el perfil con una sola petición.
let ultimaCargaPerfilesAplicada = 0;

// Reparación E (Paso 8, recarga): reintento de la carga de perfiles
// cuando falla.
//
// En la recarga, todas las cargas de perfiles ocurren en la ventana
// de arranque — el primer render corre antes de initializeAuthClient,
// los reintentos del manejador de auth y de syncHibridoIsland corren
// mientras la sesión se resuelve o el token se renueva — y si todas
// fallan (sin cliente, sesión aún sin verificar, 429 por la ráfaga
// de peticiones concurrentes o red móvil lenta), nada volvía a
// intentarlo: el manejador solo reintenta ante un evento de auth y
// syncHibridoIsland solo al repintar, y tras el arranque la app queda
// quieta con loaded=false y la isla montada en "Sin perfil fiscal"
// para siempre, aunque la sesión sea válida y una carga posterior
// (navegar a Herramientas) funcione. Por eso el Creador perdía el
// perfil y la sesión en cada recarga mientras Herramientas sí los
// mostraba.
//
// Un solo reintento con retraso tras el fallo, solo si los perfiles
// siguen sin cargar: a los 2 s la sesión ya está resuelta y la carga
// tiene las mismas condiciones que la de Herramientas. Acotado: un
// reintento por episodio de fallo (sin bucle si el fallo persiste) y
// se resetea al cargar con éxito, para que un fallo posterior pueda
// reintentar de nuevo. El cierre de sesión lo cancela.
//
// Reparación F (Paso 8, recarga con v108): el reintento ÚNICO no
// bastaba, y un repro determinista con los módulos reales mostró
// por qué. El primer fallo de cada recarga es el esperado "sin
// cliente" (el primer render corre antes de initializeAuthClient) y
// ESE fallo ya consumía el único reintento. Además el guarda de
// secuencia (loadSequence) puede descartar una carga que SÍ tuvo
// éxito cuando el reintento arranca otra mientras vuela: la única
// carga que puede aplicar los perfiles es la del reintento, y si
// esa falla una vez (red móvil) o se queda colgada (la petición no
// resuelve nunca y el catch no corre), la app queda con loaded=false,
// sin reintento pendiente y sin ningún otro disparador: "Sin perfil
// fiscal" para siempre, aunque la sesión sea válida.
// Por eso el reintento ya no es de un solo disparo: es una cadena
// acotada con backoff (2 s, 5 s, 10 s, 20 s, 30 s; intentos a ~2 s,
// ~7 s, ~17 s, ~37 s y ~67 s) y cada intento arma el siguiente como
// perro guardián: si la carga de ese intento sigue sin resolver
// (lenta o colgada) cuando llega el siguiente peldaño, arranca otra
// carga. El éxito cancela la cadena y resetea el peldaño; el cierre
// de sesión la cancela. Acotada: cinco intentos como mucho por
// episodio, sin bucle si el fallo persiste. La cadena cubre también
// el enfriado de 60 s de Supabase Auth tras un refresco de token
// fallido: el último peldaño (~67 s) cae después de que expire.
// Reparación G: la cadena ya no descarta éxitos — una carga lenta
// que completa aplica sus perfiles aunque un peldaño posterior haya
// arrancado otra mientras volaba (ver ultimaCargaPerfilesAplicada);
// la cadena queda como red de seguridad para fallos y cuelgues, no
// como el camino que decide cuándo aparece el perfil.
const ESCALON_REINTENTO_CARGA_PERFILES_MS = [2000, 5000, 10000, 20000, 30000];
let escalonReintentoCargaPerfilesMs = [...ESCALON_REINTENTO_CARGA_PERFILES_MS];
let reintentoCargaPerfilesTimer = null;
let reintentoCargaPerfilesIndice = 0;

// Reparación H (Paso 8, recarga con v112): la cadena se agota y la
// app se queda sin reintento vivo.
//
// El repro (tests/zz-repro-recarga-h.test.js, borrado antes de
// entregar) muestra el régimen: si TODAS las peticiones a /api/tools
// se quedan colgadas durante una ventana de parada, cada peldaño
// arranca una carga que también se cuelga y, agotados los 5 peldaños,
// no queda ningún reintento pendiente ni ningún otro disparador: la
// app queda en "Sin perfil fiscal" con loaded=false para siempre
// aunque la sesión sea válida, y solo una navegación (que dispara
// loadToolsWorkspace() sin condición) la restaura. En vivo la
// restauración tardaba 70 s–2 min (v109) y con v112 no llegaba ni a
// +130 s; la cadena (2, 7, 17, 37, 67 s) ya estaba agotada mucho
// antes y nada volvía a intentarlo.
//
// Por eso la cadena, al agotarse, se reanuda tras una pausa mientras
// falten los perfiles y haya sesión: la parada (o el 429, o el
// enfriado de un refresco de token fallido) despeja tarde o temprano
// y la siguiente cadena lo recoge. Acotada: como mucho 3 reanudaciones
// por episodio (la primera cadena + 3 ≈ 6 min de cobertura); el éxito
// y el cierre de sesión la cancelan y resetean el contador. Sin
// sesión no se reanuda: el manejador de auth dispara la carga cuando
// la sesión se resuelve, y reintentar sin sesión sería un bucle.
const PAUSA_REANUDACION_CADENA_MS = 30000;
const MAX_REANUDACIONES_CADENA = 3;
let pausaReanudacionCadenaMs = PAUSA_REANUDACION_CADENA_MS;
let reanudacionCadenaTimer = null;
let reanudacionesCadena = 0;

// Reparación I (Paso 8, recarga con v116): el presupuesto de H se agota
// dentro de la ventana que lo causó.
//
// El repro (tests/zz-repro-recarga-i.test.js, borrado antes de entregar)
// aisló tres regímenes con los módulos reales, todos con el mismo
// síntoma en vivo (recarga: "Sin perfil fiscal" 6 min; navegación: el
// perfil aparece) y todos fuera del alcance de H:
//   R1. La ventana 429 (10 min, límite de /api/tools) es más larga que
//       el presupuesto (cadena + 3 reanudaciones ≈ 6 min): el cliente
//       ignora el Retry-After que el servidor sí envía y quema los
//       peldaños a 2/7/17/37/67 s; agotado el presupuesto no queda
//       ningún temporizador vivo aunque el servidor volvería a aceptar
//       peticiones al rodar la ventana. Por eso el 429 se espera (con
//       su Retry-After) en vez de reintentarse, sin gastar presupuesto.
//   R2. La lectura de la selección guardada (PostgREST directo) se
//       cuelga DESPUÉS de que lleguen los perfiles pero ANTES de
//       loaded=true: los perfiles ya están en el store y la isla no los
//       ve, y cada carga nueva se atasca en el mismo punto. Por eso los
//       perfiles se aplican sin esperar la selección (carrera de 500 ms
//       y refinado tardío), y la petición lleva tiempo límite.
//   R3b. Un evento sin usuario TARDÍO (INITIAL_SESSION nulo tras un
//       getSession con usuario) hace que el temporizador de pérdida de
//       1,5 s declare una pérdida falsa: el reset cancela la cadena y
//       la guarda de secuencia descarta la carga en vuelo, sin más
//       eventos detrás. La verificación en vivo antes de declarar la
//       pérdida vive en main.js; aquí la cola larga cubre además
//       cualquier parada más larga que el presupuesto: tras agotar las
//       3 reanudaciones, se reintenta cada 60 s (1 petición/min, muy
//       por debajo del límite 60/10 min) mientras falten los perfiles
//       y haya sesión. El éxito y el cierre la cancelan.
const PAUSA_COLA_LARGA_MS = 60000;
let colaLargaMs = PAUSA_COLA_LARGA_MS;
let colaLargaTimer = null;
let limiteTasaHastaMs = 0;
let limiteTasaTimer = null;

// Reparación I — Tiempo límite de la petición de perfiles (la de
// requestTools, 20 s, no cubre un cuelgue de la lectura de la selección
// guardada, que va por PostgREST directo y no pasa por requestTools).
const TIEMPO_LIMITE_CARGA_PERFILES_MS = 20000;
let tiempoLimiteCargaPerfilesMs = TIEMPO_LIMITE_CARGA_PERFILES_MS;

function programarColaLarga() {
  if (colaLargaTimer) return;
  // Reparación K — La cola larga es el último recurso mientras falten
  // los perfiles: se arma SIEMPRE, también sin usuario de tool-state.
  // Antes, sin cliente o sin usuario al armar (o al expirar) se
  // retornaba en silencio y la cadena moría: en recarga el usuario
  // llega tarde (el refresco del token aún no resolvió) y la cadena
  // podía agotarse en esa ventana sin dejar ningún temporizador vivo.
  // La carga sin sesión falla rápido en requestTools (antes del fetch)
  // y no quema presupuesto de /api/tools; sin usuario el tick solo
  // rearma la cola (una comprobación por minuto, sin petición).
  colaLargaTimer = setTimeout(() => {
    colaLargaTimer = null;
    // Reparación L — "loaded" con la lista vacía no es una carga
    // completa: un 200 con [] puede ser una lectura transitoria (en
    // vivo v122 la app se asentaba ahí y no volvía a preguntar en
    // 10 min). La cola larga sigue vigilando mientras no haya
    // perfiles; con perfiles sí se detiene como antes.
    if (toolsWorkspace.loaded && toolsWorkspace.profiles.length > 0) return;
    // Reparación M — La cola larga NO depende de __contaiaAuth.user
    // (ver repro M1c): tras la ráfaga de la recarga la única
    // temporización viva es esta cola (la cadena muere porque el
    // refinado tardío no rearma con selección ""), y un evento
    // tardío sin usuario (INITIAL_SESSION nulo tras un getSession
    // con usuario, o un refresco transitorio — R3b de K) borra al
    // usuario con la sesión válida. Cada tick encontraba al usuario
    // en null y rearmaba en silencio: en vivo v124, cero peticiones
    // a /api/tools en 10 min 55 s pese a la cola. La carga falla
    // rápido sin sesión (requestTools no hace fetch sin token) y no
    // quema presupuesto de /api/tools, así que el tick intenta la
    // carga y deja que requestTools decida. Solo sin cliente se
    // difiere (el inicio de auth aún no lo creó).
    if (!getToolStateClient()) {
      programarColaLarga();
      return;
    }
    // La cola se rearma al delegar en la cadena: si la cadena no
    // puede arrancar (espera por 429 activa), la cola sigue viva
    // como respaldo; el éxito la cancela como antes.
    programarColaLarga();
    reintentoCargaPerfilesIndice = 0;
    reanudacionesCadena = 0;
    programarReintentoCargaPerfiles();
  }, colaLargaMs);
  if (typeof colaLargaTimer?.unref === "function") colaLargaTimer.unref();
}

function programarEsperaLimiteTasa(segundos) {
  // 429 con Retry-After: esperar la ventana en vez de quemar peldaños.
  // Se cancelan el peldaño y la reanudación pendientes (la carga que
  // falló ya armó el siguiente al arrancar) y al expirar la espera la
  // cadena vuelve a empezar desde el primer peldaño, con el
  // presupuesto de reanudaciones intacto: el 429 no es un fallo de la
  // cadena, es una espera ordenada por el servidor.
  if (reintentoCargaPerfilesTimer) {
    clearTimeout(reintentoCargaPerfilesTimer);
    reintentoCargaPerfilesTimer = null;
  }
  if (reanudacionCadenaTimer) {
    clearTimeout(reanudacionCadenaTimer);
    reanudacionCadenaTimer = null;
  }
  const esperaMs = Math.max(1000, segundos * 1000) + 2000;
  limiteTasaHastaMs = Date.now() + esperaMs;
  if (limiteTasaTimer) return;
  limiteTasaTimer = setTimeout(() => {
    limiteTasaTimer = null;
    limiteTasaHastaMs = 0;
    // Reparación M — "loaded" con la lista vacía no es una carga
    // completa (principio L1): al expirar la espera por 429 la
    // cadena se reanuda también en ese caso; solo con perfiles se
    // detiene. Antes, un asentamiento en vacío + una espera por 429
    // dejaba la cadena muerta hasta la siguiente navegación.
    if (toolsWorkspace.loaded && toolsWorkspace.profiles.length > 0) return;
    // Reparación M — La reanudación tras la espera no depende de
    // __contaiaAuth.user (ver M1c y el tick de la cola larga): sin
    // usuario la cadena no se detiene, la carga falla rápido sin
    // sesión y no quema presupuesto. Solo sin cliente se difiere
    // a la cola larga.
    if (!getToolStateClient()) {
      programarColaLarga();
      return;
    }
    reintentoCargaPerfilesIndice = 0;
    reanudacionesCadena = 0;
    programarReintentoCargaPerfiles();
  }, esperaMs);
  if (typeof limiteTasaTimer?.unref === "function") limiteTasaTimer.unref();
}

function programarReanudacionCadena() {
  if (reanudacionCadenaTimer) return;
  if (reanudacionesCadena >= MAX_REANUDACIONES_CADENA) {
    // Reparación I — Presupuesto agotado: no dar la app por terminada.
    // La cola larga (60 s) es el último recurso mientras falten los
    // perfiles y haya sesión; sin sesión no se programa nada.
    programarColaLarga();
    return;
  }
  // Reparación K — Se arma SIEMPRE, también sin usuario de tool-state
  // (ver programarColaLarga): antes, si la cadena se agotaba antes de
  // que llegara el usuario, la reanudación no se armaba y no quedaba
  // ningún temporizador vivo. Sin usuario al expirar, la reanudación
  // no gasta presupuesto: pasa a la cola larga.
  reanudacionCadenaTimer = setTimeout(() => {
    reanudacionCadenaTimer = null;
    // Reparación M — "loaded" con la lista vacía no es una carga
    // completa (principio L1): la reanudación no se detiene por un
    // asentamiento en vacío; solo con perfiles se resetea y se para.
    if (toolsWorkspace.loaded && toolsWorkspace.profiles.length > 0) {
      reanudacionesCadena = 0;
      return;
    }
    // Reparación M — La reanudación no depende de
    // __contaiaAuth.user (ver M1c y el tick de la cola larga): sin
    // usuario la cadena no se detiene, la carga falla rápido sin
    // sesión y no quema presupuesto. Solo sin cliente se difiere
    // a la cola larga.
    if (!getToolStateClient()) {
      programarColaLarga();
      return;
    }
    reanudacionesCadena += 1;
    reintentoCargaPerfilesIndice = 0;
    programarReintentoCargaPerfiles();
  }, pausaReanudacionCadenaMs);
  if (typeof reanudacionCadenaTimer?.unref === "function") reanudacionCadenaTimer.unref();
}

function programarReintentoCargaPerfiles() {
  if (reintentoCargaPerfilesTimer) return;
  // Reparación I — En espera por 429: el temporizador de la espera ya
  // está armado y es el que reinicia la cadena al expirar; no armar
  // peldaños contra la ventana.
  if (Date.now() < limiteTasaHastaMs) return;
  if (reintentoCargaPerfilesIndice >= escalonReintentoCargaPerfilesMs.length) {
    // Reparación H — La cadena se agotó sin cargar: no darla por
    // terminada mientras falten los perfiles y haya sesión; la
    // reanudación (pausa + cadena nueva) es lo que recoge la carga
    // cuando la parada despeja.
    programarReanudacionCadena();
    return;
  }
  const retraso = escalonReintentoCargaPerfilesMs[reintentoCargaPerfilesIndice];
  reintentoCargaPerfilesIndice += 1;
  reintentoCargaPerfilesTimer = setTimeout(() => {
    reintentoCargaPerfilesTimer = null;
    // Reparación L — "loaded" con la lista vacía no es una carga
    // completa: un 200 con [] puede ser una lectura transitoria (en
    // vivo v122 la app se asentaba ahí y no volvía a preguntar en
    // 10 min). El peldaño sigue cargando mientras no haya perfiles;
    // con perfiles sí se detiene como antes.
    if (toolsWorkspace.loaded && toolsWorkspace.profiles.length > 0) {
      reintentoCargaPerfilesIndice = 0;
      return;
    }
    void loadToolsWorkspace();
    // Perro guardián: el siguiente peldaño ya queda armado aunque
    // esta carga siga volando, falle o se cuelgue; si tiene éxito,
    // la cancelación del éxito lo desarma.
    programarReintentoCargaPerfiles();
  }, retraso);
  if (typeof reintentoCargaPerfilesTimer?.unref === "function") reintentoCargaPerfilesTimer.unref();
}

function cancelarReintentoCargaPerfiles() {
  if (reintentoCargaPerfilesTimer) {
    clearTimeout(reintentoCargaPerfilesTimer);
    reintentoCargaPerfilesTimer = null;
  }
  // Reparación H — El éxito y el cierre cancelan también la
  // reanudación pendiente: sin ella, una reanudación armada
  // resucitaría la cadena después de cargar o de cerrar sesión.
  if (reanudacionCadenaTimer) {
    clearTimeout(reanudacionCadenaTimer);
    reanudacionCadenaTimer = null;
  }
  // Reparación I — El éxito y el cierre cancelan también la espera
  // por 429 y la cola larga, por el mismo motivo.
  if (limiteTasaTimer) {
    clearTimeout(limiteTasaTimer);
    limiteTasaTimer = null;
  }
  limiteTasaHastaMs = 0;
  if (colaLargaTimer) {
    clearTimeout(colaLargaTimer);
    colaLargaTimer = null;
  }
}

function notify() {
  if (typeof document === "undefined") return;
  // Reparación O (O1) — Un listener que lanza no puede romper al
  // que avisa: dispatchEvent propaga el throw y la carga exitosa
  // de perfiles saltaba al catch de cargarPerfiles, donde la guarda
  // G bloqueaba el reintento (la carga ya aplicó) y la cadena moría
  // con loaded=true, los perfiles en el almacén y la UI sin
  // repintar (en vivo v129: «Sin perfil fiscal» ~10 min con
  // silencio total). El aviso se contiene y se registra; el
  // repintado se reintenta en el próximo aviso.
  try {
    document.dispatchEvent(new CustomEvent("contaia:tools-updated"));
  } catch (error) {
    if (typeof console !== "undefined" && typeof console.error === "function") {
      console.error("[contaia] tools-updated: un listener lanzó al avisar", error);
    }
  }
}

export function normalizeFiscalProfile(input = {}) {
  const profile = {
    legal_name: String(input.legal_name ?? "").trim(),
    rfc: String(input.rfc ?? "").trim().toUpperCase(),
    tax_regime: String(input.tax_regime ?? "").trim(),
    fiscal_zip: String(input.fiscal_zip ?? "").trim() || null,
    fiscal_email: String(input.fiscal_email ?? "").trim(),
    phone: String(input.phone ?? "").trim(),
    active: input.active === false || input.active === "false" ? false : true,
  };
  if (!profile.legal_name || profile.legal_name.length > 300) throw new Error("Escribe la razón o nombre fiscal (máximo 300 caracteres).");
  if (!RFC_PATTERN.test(profile.rfc)) throw new Error("El RFC no tiene un formato válido.");
  if (profile.tax_regime.length > 120) throw new Error("El régimen fiscal no debe exceder 120 caracteres.");
  if (profile.fiscal_zip && !ZIP_PATTERN.test(profile.fiscal_zip)) throw new Error("El código postal fiscal debe tener 5 dígitos.");
  if (profile.fiscal_email && (profile.fiscal_email.length > 254 || !EMAIL_PATTERN.test(profile.fiscal_email))) throw new Error("El correo fiscal no tiene un formato válido.");
  if (profile.phone.length > 120) throw new Error("El teléfono no debe exceder 120 caracteres.");
  return profile;
}

export function maskRfc(value = "") {
  const rfc = String(value);
  if (rfc.length < 6) return "RFC protegido";
  return `${rfc.slice(0, 3)}••••••${rfc.slice(-3)}`;
}

/** Elige el perfil seleccionado: primero el guardado en la nube por el
 *  usuario (si sigue existiendo), y si no hay ninguno, el primer perfil
 *  activo o el primero de la lista. Sin guardado, la selección se
 *  rehace sola en cada carga y el usuario tiene que volver a elegir. */
export function resolveSelectedProfileId(profiles = [], savedSelectedProfileId = "") {
  if (savedSelectedProfileId && profiles.some((profile) => profile.id === savedSelectedProfileId)) return savedSelectedProfileId;
  return profiles.find((profile) => profile.active !== false)?.id ?? profiles[0]?.id ?? "";
}

/** Lee la selección guardada en la nube (tool_states, clave "tools").
 *  Nunca lanza ni retrasa la carga. Devuelve null cuando la lectura no
 *  pudo correr (sin cliente o sin usuario: la selección es DESCONOCIDA,
 *  no "ninguna") y "" cuando corrió y no hay selección guardada.
 *  Reparación K — Antes devolvía "" en ambos casos y una lista vacía
 *  con la selección desconocida se asentaba en loaded=true sin
 *  reintento: en recarga el usuario llega tarde y la lectura no puede
 *  correr justo cuando la lista llega vacía. */
async function loadSavedSelectedProfileId() {
  try {
    const client = getToolStateClient();
    const userId = getToolStateUserId();
    if (!client || !userId) return null;
    const loaded = await loadToolState(client, TOOLS_STATE_TOOL_KEY);
    const selected = loaded?.state?.selectedProfileId;
    return typeof selected === "string" ? selected : "";
  } catch { return null; }
}

/** Guarda la selección actual en la nube (debounce del store, como el
 *  resto de herramientas). Best-effort: si no hay sesión o falla, la
 *  sesión sigue y la selección se vuelve a derivar en la próxima carga. */
function persistSelectedProfileId() {
  try {
    const client = getToolStateClient();
    const userId = getToolStateUserId();
    if (!client || !userId) return;
    scheduleToolStateSave(client, {
      toolKey: TOOLS_STATE_TOOL_KEY,
      userId,
      state: { selectedProfileId: toolsWorkspace.selectedProfileId },
      schemaVersion: TOOLS_STATE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
    });
  } catch { /* el guardado en la nube no debe romper la sesión */ }
}

export async function loadToolsWorkspace() {
  const sequence = ++loadSequence;
  // Reparación H — Armar el reintento al ARRANCAR cada carga, no
  // solo al fallar: una carga que nunca resuelve (petición colgada)
  // no llega al catch y, sin este ancla, no deja ningún reintento
  // vivo detrás. Es idempotente (si ya hay un peldaño pendiente no
  // arma otro) y el éxito lo cancela; una carga que arranca fuera
  // de la cadena (montaje, manejador de auth) queda así cubierta
  // por el mismo perro guardián que las de la cadena.
  programarReintentoCargaPerfiles();
  // Reparación G — Lo último que aplicó cuando esta carga arrancó:
  // si otra carga aplica durante su vuelo, su fallo ya no vacía nada
  // (el fallo es de una actualización en vuelo, no de la carga que
  // puso los datos en pantalla).
  const aplicadaAlEmpezar = ultimaCargaPerfilesAplicada;
  // Reparación I — Resets vistos al arrancar (ver la guarda tras la
  // espera de la selección).
  const reiniciosAlEmpezar = reiniciosWorkspace;
  toolsWorkspace.loading = true;
  toolsWorkspace.error = "";
  // Reparación G — No vaciar los perfiles ya cargados al empezar un
  // intento: cada reintento repintaba "Sin perfil fiscal" y el fallo
  // tardío de una carga en vuelo desadoptaba un perfil bueno. Se
  // conserva la última lista buena hasta que una carga nueva la
  // sustituya con datos frescos.
  notify();
  try {
    // La selección guardada se lee en paralelo a los perfiles para no
    // alargar la carga: al volver a Herramientas (o recargar) el perfil
    // elegido se restaura desde la nube, no desde la memoria.
    const savedSelection = loadSavedSelectedProfileId();
    const result = await requestTools("profiles", { timeoutMs: tiempoLimiteCargaPerfilesMs });
    // Reparación G — El éxito nunca se descarta por haber arrancado
    // una carga más nueva mientras esta volaba: con peticiones lentas
    // cada peldaño descartaba el éxito anterior. Solo se descarta una
    // carga más antigua que una que ya aplicó (su selección guardada
    // puede ser anterior a la vigente).
    if (sequence < ultimaCargaPerfilesAplicada) return;
    ultimaCargaPerfilesAplicada = sequence;
    toolsWorkspace.profiles = Array.isArray(result.data) ? result.data : [];
    // Reparación I — La selección guardada no bloquea los perfiles: se
    // espera como mucho 500 ms (lleva corriendo en paralelo desde que
    // arrancó la carga); si no llegó, se aplica el primer perfil activo
    // y la guardada se adopta cuando aterrice, solo si la selección no
    // cambió entretanto (un cambio manual del usuario no se pisa).
    const seleccionRapida = await Promise.race([
      savedSelection.then((valor) => ({ valor, confirmada: true })),
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ valor: "", confirmada: false }), 500);
        if (typeof timer?.unref === "function") timer.unref();
      }),
    ]);
    // Reparación K — Lista vacía con selección DESCONOCIDA (la lectura
    // no resolvió en 500 ms o devolvió null porque el usuario aún no
    // llegó): no asentarse en loaded=true. El fix J1 solo rearmaba
    // cuando la selección NOMBRA un perfil; con la selección
    // desconocida la app se asentaba en el vacío sin temporizador vivo
    // y la recarga quedaba en "Sin perfil fiscal" hasta navegar. La
    // cadena sigue viva y la próxima carga relee la selección con el
    // usuario ya disponible; si entonces confirma que no hay selección
    // (usuario nuevo), la lista vacía sí se asienta como antes.
    if (toolsWorkspace.profiles.length === 0 && (!seleccionRapida.confirmada || seleccionRapida.valor === null)) {
      toolsWorkspace.loaded = false;
      toolsWorkspace.error = "No se pudo cargar tu perfil fiscal; reintentando.";
      notify();
      programarReintentoCargaPerfiles();
      return;
    }
    // Reparación I — Revalidar tras la espera: un reset (cierre de
    // sesión o pérdida declarada) durante la espera vacía los perfiles;
    // sin esta guarda, la carga reanudaría marcando loaded=true con la
    // lista vacía y la app quedaría en "Sin perfil fiscal" sin
    // reintento vivo (loaded=true apaga la cadena, el manejador de auth
    // y el montaje). Es el mismo hueco que tenía el `await
    // savedSelection` de v116: la espera era el único punto entre
    // asignar los perfiles y marcar loaded. La guarda es precisa: solo
    // descarta si hubo un reset durante la espera o si una carga más
    // nueva ya completó (su selección es más fresca). Descartar por el
    // mero hecho de que otra carga aplicara después (sequence <
    // ultimaCargaPerfilesAplicada) dejaría la app en un bloqueo
    // transitorio: con cargas solapadas cada aplicación nueva
    // invalidaría la anterior y ninguna llegaría a completar.
    if (reiniciosWorkspace !== reiniciosAlEmpezar) return;
    if (toolsWorkspace.loaded && ultimaCargaPerfilesAplicada > sequence) return;
    toolsWorkspace.selectedProfileId = resolveSelectedProfileId(toolsWorkspace.profiles, seleccionRapida.valor ?? "");
    const seleccionAplicada = toolsWorkspace.selectedProfileId;
    toolsWorkspace.loaded = true;
    toolsWorkspace.loading = false;
    // La carga salió: la cadena de reintentos ya no hace falta y un
    // fallo posterior vuelve a empezar desde el primer peldaño.
    cancelarReintentoCargaPerfiles();
    reintentoCargaPerfilesIndice = 0;
    // Reparación H — El éxito resetea también el contador de
    // reanudaciones: el próximo episodio de fallo vuelve a tener
    // sus 3 reanudaciones completas.
    reanudacionesCadena = 0;
    // Reparación L — Un 200 con la lista vacía se asienta como éxito
    // (es el estado correcto de un usuario nuevo) pero no puede
    // apagar la vigilancia: si el [] fue transitorio, nada volvería
    // a preguntar (en vivo v122: silencio total 9 min 56 s tras las
    // ráfagas iniciales de 200). La cola larga queda viva y relee
    // cada 60 s (1 petición/min, muy por debajo del límite 60/10
    // min) hasta que aparezcan perfiles; con perfiles no vacíos se
    // cancela como antes. El refinado tardío (J1) sigue cubriendo el
    // caso en que la selección guardada nombra un perfil.
    if (toolsWorkspace.profiles.length === 0) programarColaLarga();
    // Reparación G — Avisar en cuanto hay perfiles, antes de las
    // alertas y los vencimientos: la isla adopta el perfil y la sesión
    // con una sola petición lenta, no con dos en serie.
    notify();
    void savedSelection.then((tarde) => {
      if (!tarde || tarde === toolsWorkspace.selectedProfileId) return;
      if (!toolsWorkspace.loaded) return;
      if (toolsWorkspace.selectedProfileId !== seleccionAplicada) return;
      // Reparación J — La lista llegó vacía pero la selección
      // guardada nombra un perfil: la lista no trae el perfil que el
      // usuario tenía elegido (lectura vacía transitoria del
      // servidor). Asentarse en loaded=true con la lista vacía
      // apagaría la cadena sin reintento vivo y la app quedaría en
      // "Sin perfil fiscal" hasta navegar. Se rearma la cadena para
      // releer la lista; la cadencia sigue siendo la de la cadena
      // (acotada, por debajo del límite de /api/tools). Con lista no
      // vacía y selección huérfana no se hace nada (selección vieja:
      // se ignora, como antes).
      if (toolsWorkspace.profiles.length === 0) {
        toolsWorkspace.loaded = false;
        toolsWorkspace.error = "No se pudo cargar tu perfil fiscal; reintentando.";
        notify();
        programarReintentoCargaPerfiles();
        return;
      }
      if (!toolsWorkspace.profiles.some((profile) => profile.id === tarde)) return;
      void loadProfileConnections(tarde);
    }).catch(() => { /* la selección tardía es best-effort */ });
    await loadProfileConnections(toolsWorkspace.selectedProfileId);
  } catch (error) {
    // Reparación G — Un fallo solo vacía y rearma cuando ninguna otra
    // carga aplicó durante su vuelo: si una sí aplicó, el fallo es de
    // una actualización en vuelo y no desadopta nada. Sin esta guarda,
    // una carga lenta que falla tras un éxito anterior borraría los
    // perfiles buenos y rearmaría la cadena.
    if (ultimaCargaPerfilesAplicada === aplicadaAlEmpezar) {
      // Reparación N — Un fallo PREVIO a cualquier respuesta (timeout
      // de red o de getSession, getSession sin sesión) no vacía una
      // lista buena recién aplicada. En vivo v127 la ráfaga de la
      // recarga cargaba los perfiles (200 + deadlines con profileId)
      // y una carga posterior — la que dispara el manejador de auth
      // en "tools" ante un TOKEN_REFRESHED, sin condición de loaded
      // — fallaba en getSession (refresco en contención) y su catch
      // vaciaba el almacén; la cadena rearmada moría igual en
      // getSession (sin token no hay fetch: silencio total 9 min
      // 33 s en Vercel) y el perfil no volvía hasta cerrar sesión.
      // Solo una respuesta de ERROR del servidor (el servidor está
      // alcanzable y rechazó la petición: 401/403 de sesión muerta,
      // 429, 5xx — marca respuestaServidor de requestTools) o no
      // tener nada que conservar vacía: un fallo previo al fetch no
      // dice nada sobre la sesión ni los datos, así que la lista
      // buena, la selección y las señales se conservan y loaded
      // pasa a false para que la cadena rearmada sí relea (el
      // peldaño no se salta un almacén con perfiles); la isla y el
      // panel siguen mostrando el perfil desde la lista conservada
      // mientras el refresco llega. El test de privacidad de
      // tests/tools-workspace.test.js («una recarga fallida no deja
      // visibles datos privados de un workspace anterior») sigue en
      // verde: ese fallo es una respuesta de error del servidor.
      const respuestaServidor = error?.respuestaServidor === true;
      const mensaje = error instanceof Error ? error.message : "No se pudieron cargar tus perfiles.";
      if (respuestaServidor || toolsWorkspace.profiles.length === 0) {
        toolsWorkspace.profiles = [];
        toolsWorkspace.alerts = [];
        toolsWorkspace.deadlines = [];
        toolsWorkspace.selectedProfileId = "";
        toolsWorkspace.signalsLoading = false;
        toolsWorkspace.signalsError = "";
        toolsWorkspace.error = mensaje;
        toolsWorkspace.loaded = false;
      } else {
        toolsWorkspace.error = mensaje;
        toolsWorkspace.loaded = false;
      }
      // Reparación I — 429: esperar la ventana (Retry-After) en vez de
      // quemar peldaños contra ella; cualquier otro fallo rearma la
      // cadena como antes.
      if (error?.retryAfterSeconds > 0) programarEsperaLimiteTasa(error.retryAfterSeconds);
      else programarReintentoCargaPerfiles();
    }
  } finally {
    if (sequence === loadSequence) {
      toolsWorkspace.loading = false;
      notify();
    }
  }
}

export async function loadProfileConnections(profileId = toolsWorkspace.selectedProfileId) {
  const sequence = ++profileSequence;
  const previousSelectedProfileId = toolsWorkspace.selectedProfileId;
  toolsWorkspace.selectedProfileId = profileId || "";
  // La selección cambió (o es la primera tras restaurar): guardarla en
  // la nube para que navegar, recargar o cambiar de dispositivo no
  // obligue a volver a elegir el perfil.
  if (toolsWorkspace.selectedProfileId !== previousSelectedProfileId) persistSelectedProfileId();
  toolsWorkspace.alerts = [];
  toolsWorkspace.deadlines = [];
  toolsWorkspace.error = "";
  toolsWorkspace.signalsError = "";
  if (!profileId) {
    toolsWorkspace.signalsLoading = false;
    notify();
    return;
  }
  toolsWorkspace.signalsLoading = true;
  notify();
  // Todo local: la página ya no muestra conexiones (ni las pide). Solo se
  // consultan las alertas y los vencimientos del perfil, que alimentan la
  // tarjeta "Actividad y alertas". El endpoint de conexiones y la tabla
  // tool_connections siguen en el servidor, dormidos.
  const [alertsResult, deadlinesResult] = await Promise.allSettled([
    requestTools("alerts", { profileId }),
    requestTools("deadlines", { profileId }),
  ]);
  if (sequence !== profileSequence || toolsWorkspace.selectedProfileId !== profileId) return;
  if (alertsResult.status === "fulfilled" && deadlinesResult.status === "fulfilled") {
    toolsWorkspace.alerts = Array.isArray(alertsResult.value.data) ? alertsResult.value.data : [];
    toolsWorkspace.deadlines = Array.isArray(deadlinesResult.value.data) ? deadlinesResult.value.data : [];
  } else {
    toolsWorkspace.signalsError = "No se pudieron consultar todos los registros de alertas y vencimientos.";
  }
  toolsWorkspace.signalsLoading = false;
  notify();
}

export function openFiscalProfileForm(profile = null) {
  toolsWorkspace.error = "";
  toolsWorkspace.notice = "";
  toolsWorkspace.profileForm = profile ? { ...profile } : {};
  notify();
}

export function closeToolsForms() {
  toolsWorkspace.profileForm = null;
  toolsWorkspace.error = "";
  notify();
}

export async function saveFiscalProfile(input = {}) {
  let profile;
  try { profile = normalizeFiscalProfile(input); }
  catch (error) {
    toolsWorkspace.error = error instanceof Error ? error.message : "Revisa los datos del perfil.";
    notify();
    return false;
  }
  const editingId = toolsWorkspace.profileForm?.id;
  toolsWorkspace.saving = true;
  toolsWorkspace.error = "";
  toolsWorkspace.notice = "";
  notify();
  try {
    await requestTools("profiles", { method: editingId ? "PATCH" : "POST", ...(editingId ? { id: editingId } : {}), body: profile });
    toolsWorkspace.profileForm = null;
    toolsWorkspace.notice = editingId ? "Perfil fiscal actualizado." : "Perfil fiscal creado en tu cuenta privada.";
    await loadToolsWorkspace();
    // Al crear un perfil nuevo queda seleccionado de inmediato: si no,
    // la selección guardada (o el primer perfil activo) seguiría siendo
    // el anterior y la herramienta que abrió el formulario mostraría el
    // cliente viejo al volver. La selección se persiste en la nube con
    // loadProfileConnections, como cualquier cambio de perfil.
    if (!editingId) {
      // Reparación A (hipótesis 2 del Paso 8): la comparación del RFC
      // es normalizada (trim + mayúsculas en ambos lados). El RFC que
      // se guarda va en mayúsculas, pero si la lista recargada lo
      // devuelve en otro caso, la igualdad exacta no encontraba el
      // perfil creado, loadProfileConnections nunca se llamaba y la
      // selección quedaba vacía aunque el perfil existía. La ruta de
      // edición no cambia: editar nunca re-selecciona.
      const rfcCreado = String(profile.rfc ?? "").trim().toUpperCase();
      const created = toolsWorkspace.profiles.find(
        (item) => String(item.rfc ?? "").trim().toUpperCase() === rfcCreado,
      );
      if (created?.id && created.id !== toolsWorkspace.selectedProfileId) {
        await loadProfileConnections(created.id);
      }
    }
    return true;
  } catch (error) {
    toolsWorkspace.error = error instanceof Error ? error.message : "No se pudo guardar el perfil fiscal.";
    return false;
  } finally {
    toolsWorkspace.saving = false;
    notify();
  }
}

export function resetToolsWorkspace() {
  loadSequence += 1;
  profileSequence += 1;
  // Reparación I — Un reset invalida las cargas en vuelo (ver la guarda
  // tras la espera de la selección en loadToolsWorkspace).
  reiniciosWorkspace += 1;
  // Reparación G — El reset invalida las cargas en vuelo del episodio
  // anterior (cierre de sesión o cambio de ámbito): su secuencia queda
  // por debajo de la última aplicada y ya no pueden aplicar sus
  // perfiles tras el reset. Sin esto, una carga lenta del usuario
  // anterior reaparecería tras el cambio.
  ultimaCargaPerfilesAplicada = loadSequence;
  // Reparación E: al cerrar sesión o cambiar de ámbito no debe
  // dispararse el reintento de una carga vieja.
  cancelarReintentoCargaPerfiles();
  reintentoCargaPerfilesIndice = 0;
  // Reparación H — El cierre resetea también el contador de
  // reanudaciones: el próximo inicio de sesión vuelve a tenerlas.
  reanudacionesCadena = 0;
  // Reparación L — El reset no debe dejar cero temporizadores vivos:
  // tras un reset, si no llega ningún evento de auth detrás (el
  // refresco no dispara otro), nada volvería a cargar hasta navegar
  // (en vivo v122 la segunda ráfaga sugiere un reset sin rescate).
  // La cola larga queda viva y su tick solo pide cuando hay cliente
  // y usuario; sin ellos rearma sin petición, así que un cierre de
  // sesión real no cuesta nada.
  programarColaLarga();
  Object.assign(toolsWorkspace, {
    profiles: [], alerts: [], deadlines: [], selectedProfileId: "", loading: false,
    signalsLoading: false, signalsError: "", saving: false, loaded: false,
    error: "", notice: "", profileForm: null,
  });
  notify();
}

export const __test = {
  cancelarReintentoCargaPerfiles,
  reintentoCargaPendiente: () => reintentoCargaPerfilesTimer !== null,
  // Reparación H — Reanudación de la cadena tras agotarse.
  reanudacionCadenaPendiente: () => reanudacionCadenaTimer !== null,
  reanudacionesCadena: () => reanudacionesCadena,
  pausaReanudacionCadenaMs: () => pausaReanudacionCadenaMs,
  // Solo para tests: acortar la pausa para comprobar la reanudación
  // sin esperar 30 s. No tocar en producción.
  establecerPausaReanudacionCadenaMs: (ms) => {
    pausaReanudacionCadenaMs = ms;
  },
  restablecerPausaReanudacionCadenaMs: () => {
    pausaReanudacionCadenaMs = PAUSA_REANUDACION_CADENA_MS;
  },
  // Reparación I — Cola larga y espera por 429.
  colaLargaPendiente: () => colaLargaTimer !== null,
  limiteTasaPendiente: () => limiteTasaTimer !== null,
  limiteTasaHastaMs: () => limiteTasaHastaMs,
  // Solo para tests: acortar la pausa de la cola larga para comprobar
  // la recuperación sin esperar 60 s. No tocar en producción.
  establecerPausaColaLargaMs: (ms) => {
    colaLargaMs = ms;
  },
  restablecerPausaColaLargaMs: () => {
    colaLargaMs = PAUSA_COLA_LARGA_MS;
  },
  // Solo para tests: acortar el tiempo límite de la petición de
  // perfiles para comprobar el timeout sin esperar 20 s.
  establecerTiempoLimiteCargaPerfilesMs: (ms) => {
    tiempoLimiteCargaPerfilesMs = ms;
  },
  restablecerTiempoLimiteCargaPerfilesMs: () => {
    tiempoLimiteCargaPerfilesMs = TIEMPO_LIMITE_CARGA_PERFILES_MS;
  },
  // Primer peldaño de la cadena (compatibilidad con los tests del PR #149).
  retrasoReintentoCargaMs: () => escalonReintentoCargaPerfilesMs[0],
  escalonReintentoCargaMs: () => [...escalonReintentoCargaPerfilesMs],
  // Solo para tests: acortar la cadena para comprobar el tope sin
  // esperar ~67 s. No tocar en producción.
  establecerEscalonReintentoCargaMs: (lista) => {
    escalonReintentoCargaPerfilesMs = [...lista];
  },
  restablecerEscalonReintentoCargaMs: () => {
    escalonReintentoCargaPerfilesMs = [...ESCALON_REINTENTO_CARGA_PERFILES_MS];
  },
};

