import { requestTools } from "./client.js";
import { getToolStateClient, getToolStateUserId, loadToolState, scheduleToolStateSave } from "../app/tool-state-store.js";

const RFC_PATTERN = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{2,3}$/;
const ZIP_PATTERN = /^[0-9]{5}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOOL_KEYS = new Set(["cfdi", "accounting", "payroll", "diot", "monitor"]);

/** Clave de tool_states donde vive la selección del perfil fiscal del
 *  usuario (una fila por usuario): así la selección es guardado en la
 *  nube por usuario, no memoria local que se pierde al recargar o al
 *  cambiar de dispositivo. */
export const TOOLS_STATE_TOOL_KEY = "tools";
export const TOOLS_STATE_SCHEMA_VERSION = "1";

export const toolsWorkspace = {
  profiles: [],
  connections: [],
  alerts: [],
  deadlines: [],
  selectedProfileId: "",
  loading: false,
  connectionsLoading: false,
  signalsLoading: false,
  signalsError: "",
  saving: false,
  loaded: false,
  error: "",
  notice: "",
  profileForm: null,
  connectionForm: null,
};

let loadSequence = 0;
let connectionSequence = 0;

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
  toolsWorkspace.connections = [];
  toolsWorkspace.alerts = [];
  toolsWorkspace.deadlines = [];
  toolsWorkspace.connectionsLoading = false;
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
      toolsWorkspace.connections = [];
      toolsWorkspace.alerts = [];
      toolsWorkspace.deadlines = [];
      toolsWorkspace.selectedProfileId = "";
      toolsWorkspace.connectionsLoading = false;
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
  const sequence = ++connectionSequence;
  const previousSelectedProfileId = toolsWorkspace.selectedProfileId;
  toolsWorkspace.selectedProfileId = profileId || "";
  // La selección cambió (o es la primera tras restaurar): guardarla en
  // la nube para que navegar, recargar o cambiar de dispositivo no
  // obligue a volver a elegir el perfil.
  if (toolsWorkspace.selectedProfileId !== previousSelectedProfileId) persistSelectedProfileId();
  toolsWorkspace.connections = [];
  toolsWorkspace.alerts = [];
  toolsWorkspace.deadlines = [];
  toolsWorkspace.error = "";
  toolsWorkspace.signalsError = "";
  if (!profileId) {
    toolsWorkspace.connectionsLoading = false;
    toolsWorkspace.signalsLoading = false;
    notify();
    return;
  }
  toolsWorkspace.connectionsLoading = true;
  toolsWorkspace.signalsLoading = true;
  notify();
  const [connectionsResult, alertsResult, deadlinesResult] = await Promise.allSettled([
    requestTools("connections", { profileId }),
    requestTools("alerts", { profileId }),
    requestTools("deadlines", { profileId }),
  ]);
  if (sequence !== connectionSequence || toolsWorkspace.selectedProfileId !== profileId) return;
  if (connectionsResult.status === "fulfilled") {
    toolsWorkspace.connections = Array.isArray(connectionsResult.value.data) ? connectionsResult.value.data : [];
  } else {
    const error = connectionsResult.reason;
    toolsWorkspace.error = error instanceof Error ? error.message : "No se pudieron cargar las conexiones.";
  }
  if (alertsResult.status === "fulfilled" && deadlinesResult.status === "fulfilled") {
    toolsWorkspace.alerts = Array.isArray(alertsResult.value.data) ? alertsResult.value.data : [];
    toolsWorkspace.deadlines = Array.isArray(deadlinesResult.value.data) ? deadlinesResult.value.data : [];
  } else {
    toolsWorkspace.signalsError = "No se pudieron consultar todos los registros de alertas y vencimientos.";
  }
  toolsWorkspace.connectionsLoading = false;
  toolsWorkspace.signalsLoading = false;
  notify();
}

export function openFiscalProfileForm(profile = null) {
  toolsWorkspace.error = "";
  toolsWorkspace.notice = "";
  toolsWorkspace.connectionForm = null;
  toolsWorkspace.profileForm = profile ? { ...profile } : {};
  notify();
}

export function openToolConnectionForm(toolKey = "accounting", environment = "sandbox") {
  if (!TOOL_KEYS.has(toolKey)) return;
  if (!["sandbox", "production"].includes(environment)) environment = "sandbox";
  if (!toolsWorkspace.selectedProfileId) {
    toolsWorkspace.error = "Primero crea o selecciona un perfil fiscal.";
    notify();
    return;
  }
  toolsWorkspace.error = "";
  toolsWorkspace.notice = "";
  toolsWorkspace.profileForm = null;
  toolsWorkspace.connectionForm = { tool_key: toolKey, environment };
  notify();
}

export function closeToolsForms() {
  toolsWorkspace.profileForm = null;
  toolsWorkspace.connectionForm = null;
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
    return true;
  } catch (error) {
    toolsWorkspace.error = error instanceof Error ? error.message : "No se pudo guardar el perfil fiscal.";
    return false;
  } finally {
    toolsWorkspace.saving = false;
    notify();
  }
}

export async function saveToolConnection(input = {}) {
  const profileId = toolsWorkspace.selectedProfileId;
  const toolKey = String(input.tool_key ?? "");
  const environment = String(input.environment ?? "sandbox");
  if (!profileId || !TOOL_KEYS.has(toolKey) || !["sandbox", "production"].includes(environment)) {
    toolsWorkspace.error = "Selecciona un perfil, herramienta y ambiente válidos.";
    notify();
    return false;
  }
  // El panel solo registra el estado pendiente; no recibe credenciales ni se conecta al proveedor.
  const existing = toolsWorkspace.connections.find((item) => item.tool_key === toolKey && item.environment === environment);
  const body = { profile_id: profileId, tool_key: toolKey, provider: existing?.provider || "pending", environment, status: existing?.status || "pending" };
  toolsWorkspace.saving = true;
  toolsWorkspace.error = "";
  toolsWorkspace.notice = "";
  notify();
  try {
    await requestTools("connections", { method: existing ? "PATCH" : "POST", ...(existing ? { id: existing.id } : {}), body: existing ? { provider: body.provider, status: body.status } : body });
    toolsWorkspace.connectionForm = null;
    toolsWorkspace.notice = existing
      ? "Registro actualizado sin cambiar el estado de la conexión. No se envió información al proveedor."
      : "Registro pendiente guardado. Esto no conecta ni envía información al proveedor.";
    if (toolsWorkspace.selectedProfileId === profileId) await loadProfileConnections(profileId);
    return true;
  } catch (error) {
    toolsWorkspace.error = error instanceof Error ? error.message : "No se pudo guardar el registro de conexión.";
    return false;
  } finally {
    toolsWorkspace.saving = false;
    notify();
  }
}

export function resetToolsWorkspace() {
  loadSequence += 1;
  connectionSequence += 1;
  Object.assign(toolsWorkspace, {
    profiles: [], connections: [], alerts: [], deadlines: [], selectedProfileId: "", loading: false,
    connectionsLoading: false, signalsLoading: false, signalsError: "", saving: false, loaded: false,
    error: "", notice: "", profileForm: null, connectionForm: null,
  });
  notify();
}

