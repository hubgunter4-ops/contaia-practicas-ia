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
  toolsWorkspace.loading = true;
  toolsWorkspace.error = "";
  toolsWorkspace.profiles = [];
  toolsWorkspace.alerts = [];
  toolsWorkspace.deadlines = [];
  toolsWorkspace.signalsLoading = false;
  toolsWorkspace.signalsError = "";
  notify();
  try {
    // La selección guardada se lee en paralelo a los perfiles para no
    // alargar la carga: al volver a Herramientas (o recargar) el perfil
    // elegido se restaura desde la nube, no desde la memoria.
    const savedSelection = loadSavedSelectedProfileId();
    const result = await requestTools("profiles");
    if (sequence !== loadSequence) return;
    toolsWorkspace.profiles = Array.isArray(result.data) ? result.data : [];
    toolsWorkspace.selectedProfileId = resolveSelectedProfileId(toolsWorkspace.profiles, await savedSelection);
    toolsWorkspace.loaded = true;
    await loadProfileConnections(toolsWorkspace.selectedProfileId);
  } catch (error) {
    if (sequence === loadSequence) {
      toolsWorkspace.profiles = [];
      toolsWorkspace.alerts = [];
      toolsWorkspace.deadlines = [];
      toolsWorkspace.selectedProfileId = "";
      toolsWorkspace.signalsLoading = false;
      toolsWorkspace.signalsError = "";
      toolsWorkspace.error = error instanceof Error ? error.message : "No se pudieron cargar tus perfiles.";
      toolsWorkspace.loaded = false;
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
  Object.assign(toolsWorkspace, {
    profiles: [], alerts: [], deadlines: [], selectedProfileId: "", loading: false,
    signalsLoading: false, signalsError: "", saving: false, loaded: false,
    error: "", notice: "", profileForm: null,
  });
  notify();
}

