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

function programarReanudacionCadena() {
  if (reanudacionCadenaTimer) return;
  if (reanudacionesCadena >= MAX_REANUDACIONES_CADENA) return;
  if (!getToolStateClient() || !getToolStateUserId()) return;
  reanudacionCadenaTimer = setTimeout(() => {
    reanudacionCadenaTimer = null;
    if (toolsWorkspace.loaded) {
      reanudacionesCadena = 0;
      return;
    }
    if (!getToolStateClient() || !getToolStateUserId()) return;
    reanudacionesCadena += 1;
    reintentoCargaPerfilesIndice = 0;
    programarReintentoCargaPerfiles();
  }, pausaReanudacionCadenaMs);
  if (typeof reanudacionCadenaTimer?.unref === "function") reanudacionCadenaTimer.unref();
}

function programarReintentoCargaPerfiles() {
  if (reintentoCargaPerfilesTimer) return;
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
    if (toolsWorkspace.loaded) {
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
}

function notify() {
  if (typeof document !== "undefined") document.dispatchEvent(new CustomEvent("contaia:tools-updated"));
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
 *  Nunca lanza ni retrasa la carga: si no hay sesión o falla la
 *  lectura, devuelve "" y se usa el primer perfil activo. */
async function loadSavedSelectedProfileId() {
  try {
    const client = getToolStateClient();
    const userId = getToolStateUserId();
    if (!client || !userId) return "";
    const loaded = await loadToolState(client, TOOLS_STATE_TOOL_KEY);
    const selected = loaded?.state?.selectedProfileId;
    return typeof selected === "string" ? selected : "";
  } catch { return ""; }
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
    const result = await requestTools("profiles");
    // Reparación G — El éxito nunca se descarta por haber arrancado
    // una carga más nueva mientras esta volaba: con peticiones lentas
    // cada peldaño descartaba el éxito anterior. Solo se descarta una
    // carga más antigua que una que ya aplicó (su selección guardada
    // puede ser anterior a la vigente).
    if (sequence < ultimaCargaPerfilesAplicada) return;
    ultimaCargaPerfilesAplicada = sequence;
    toolsWorkspace.profiles = Array.isArray(result.data) ? result.data : [];
    toolsWorkspace.selectedProfileId = resolveSelectedProfileId(toolsWorkspace.profiles, await savedSelection);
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
    // Reparación G — Avisar en cuanto hay perfiles, antes de las
    // alertas y los vencimientos: la isla adopta el perfil y la sesión
    // con una sola petición lenta, no con dos en serie.
    notify();
    await loadProfileConnections(toolsWorkspace.selectedProfileId);
  } catch (error) {
    // Reparación G — Un fallo solo vacía y rearma cuando ninguna otra
    // carga aplicó durante su vuelo: si una sí aplicó, el fallo es de
    // una actualización en vuelo y no desadopta nada. Sin esta guarda,
    // una carga lenta que falla tras un éxito anterior borraría los
    // perfiles buenos y rearmaría la cadena.
    if (ultimaCargaPerfilesAplicada === aplicadaAlEmpezar) {
      toolsWorkspace.profiles = [];
      toolsWorkspace.alerts = [];
      toolsWorkspace.deadlines = [];
      toolsWorkspace.selectedProfileId = "";
      toolsWorkspace.signalsLoading = false;
      toolsWorkspace.signalsError = "";
      toolsWorkspace.error = error instanceof Error ? error.message : "No se pudieron cargar tus perfiles.";
      toolsWorkspace.loaded = false;
      // Reparación E: sin este reintento, un fallo en la ventana de
      // arranque dejaba la isla en "Sin perfil fiscal" para siempre.
      programarReintentoCargaPerfiles();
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

