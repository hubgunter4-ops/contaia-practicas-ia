// ContaIA · Descargas (beta de escritorio).
//
// Apartado de descargas del instalador de Windows, solo para cuentas
// con sesión iniciada (Supabase Auth). Es un módulo puro: no toca el
// DOM ni la red; main.js lo monta como sección "downloads" (#descargas)
// y le pasa el usuario actual (currentUser()).
//
// Estado honesto (2026-11-22): el instalador
// Contaia-Setup-0.1.0-beta.1.exe YA existe (producido 2026-11-22
// 15:12 CST, 161.662.764 bytes, SHA-256 verificado) y está en
// public/downloads/. La sección muestra el enlace con tamaño y hash
// solo con sesión iniciada; sin sesión sigue cerrada.
//
// El .exe NO viaja por git (GitHub bloquea archivos >100 MiB) ni
// por el despliegue de Vercel (Hobby limita los estáticos a 100 MB),
// así que el dist/ desplegado no lo contiene. Por eso el enlace
// real es la URL externa de la GitHub Release v0.1.0-beta.1
// (externalHref): la Release debe existir ANTES de que el despliegue
// salga en vivo, o el enlace dará 404. El href local se conserva
// como ruta canónica y como fallback para despliegues locales.
//
// Para activar el enlace cuando el build de Windows exista:
// 1. Coloca el instalador en public/downloads/
//    Contaia-Setup-0.1.0-beta.1.exe (el build lo copia a /downloads/).
// 2. Calcula su hash real: sha256sum public/downloads/<archivo>.
// 3. Pon href, sizeBytes y sha256 reales en BETA_INSTALLER_FILE.
// 4. Publica la Release v0.1.0-beta.1 en GitHub con el .exe como
//    asset y pon su URL en BETA_INSTALLER_EXTERNAL_URL.
// Sin un sha256 real de 64 caracteres hexadecimales, el enlace no se
// muestra: nunca se inventa un hash ni un tamaño.

export const BETA_VERSION = "0.1.0-beta.1";
export const BETA_INSTALLER_FILENAME = "Contaia-Setup-0.1.0-beta.1.exe";
export const BETA_INSTALLER_PATH = "/downloads/Contaia-Setup-0.1.0-beta.1.exe";
/** URL del asset en la GitHub Release v0.1.0-beta.1: el único
 *  origen externo admitido para el instalador. */
export const BETA_INSTALLER_EXTERNAL_URL = "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe";
export const BETA_PLATFORM_LABEL = "Windows 10/11 de 64 bits";
export const BETA_EXPECTED_SIZE_LABEL = "del orden de 150–160 MB";
export const BETA_BUILD_COMMAND = "npx electron-builder --config electron-builder.beta.yml --win dir && \"C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe\" beta\\build\\app\\installer.iss";
export const BETA_STATUS_PENDING = "En construcción — pendiente del build en Windows";

/** Archivo real del instalador, o null mientras no exista.
 *  href es la ruta local canónica; externalHref es la URL de la
 *  GitHub Release, que es la que se sirve en producción porque el
 *  .exe no cabe en git ni en el despliegue de Vercel. */
export const BETA_INSTALLER_FILE = Object.freeze({
  href: "/downloads/Contaia-Setup-0.1.0-beta.1.exe",
  externalHref: "https://github.com/hubgunter4-ops/contaia-practicas-ia/releases/download/v0.1.0-beta.1/Contaia-Setup-0.1.0-beta.1.exe",
  sizeBytes: 161662764,
  sha256: "62dae6af0803b2b6a67c0a17a65b64214e9ba6813c34d8f891b31e311ae5affb",
});

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/** Un descriptor de archivo solo vale si trae la ruta definida del
 *  instalador (local, o la URL exacta de la Release en href),
 *  tamaño positivo y un sha256 real (64 hexadecimales). Cuando trae
 *  externalHref, este debe ser exactamente la URL de la Release
 *  v0.1.0-beta.1: cualquier otro origen externo se rechaza. */
export function isValidInstallerFile(file) {
  if (!file || typeof file !== "object") return false;
  const hrefOk = typeof file.href === "string"
    && (file.href === BETA_INSTALLER_PATH || file.href === BETA_INSTALLER_EXTERNAL_URL);
  if (!hrefOk) return false;
  if (file.externalHref !== undefined
    && (typeof file.externalHref !== "string" || file.externalHref !== BETA_INSTALLER_EXTERNAL_URL)) return false;
  return Number.isFinite(file.sizeBytes)
    && file.sizeBytes > 0
    && typeof file.sha256 === "string"
    && SHA256_PATTERN.test(file.sha256);
}

/** URL que debe usar el enlace de descarga: la externa de la
 *  Release cuando está presente, si no la ruta local. Devuelve
 *  null para un descriptor inválido. */
export function getInstallerDownloadHref(file) {
  if (!isValidInstallerFile(file)) return null;
  return file.externalHref ?? file.href;
}

/** Tamaño en bytes a texto legible (MB, un decimal como mucho;
 *  sin depender de la configuración regional del entorno). */
export function formatDownloadSize(sizeBytes) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "tamaño no disponible";
  return `${Math.round((sizeBytes / 1048576) * 10) / 10} MB`;
}

/**
 * Resuelve el estado de la sección para un usuario y un archivo.
 * Sin usuario la sección está cerrada (gated), aunque el archivo
 * exista: nunca se revela la existencia ni la ruta del instalador.
 * Devuelve un objeto congelado: { gated, status, file } con status
 * "login-required" | "pending" | "ready".
 */
export function resolveDownloads({ user = null, file = BETA_INSTALLER_FILE } = {}) {
  if (!user) {
    return Object.freeze({ gated: true, status: "login-required", file: null });
  }
  if (!isValidInstallerFile(file)) {
    return Object.freeze({ gated: false, status: "pending", file: null });
  }
  return Object.freeze({ gated: false, status: "ready", file: Object.freeze({ ...file }) });
}

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

function renderBetaCard(state) {
  const rows = [
    ["Versión", BETA_VERSION],
    ["Sistema", BETA_PLATFORM_LABEL],
    ["Tamaño esperado", BETA_EXPECTED_SIZE_LABEL],
    ["Firma", "Sin firmar · beta interna, solo pruebas"],
  ].map(([label, value]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("");
  if (state.status === "ready") {
    const { file } = state;
    const downloadHref = getInstallerDownloadHref(file);
    return `<article class="downloads-card" aria-label="Instalador beta de ContaIA para Windows">
      <h2>${escapeHtml(BETA_INSTALLER_FILENAME)}</h2>
      <p><span class="status-pill">Listo para descargar</span></p>
      <table><tbody>${rows}
        <tr><th scope="row">Tamaño</th><td>${escapeHtml(formatDownloadSize(file.sizeBytes))}</td></tr>
        <tr><th scope="row">SHA-256</th><td><code>${escapeHtml(file.sha256)}</code></td></tr>
      </tbody></table>
      <p><a class="button button-primary" href="${escapeHtml(downloadHref)}" download="${escapeHtml(BETA_INSTALLER_FILENAME)}">Descargar ${escapeHtml(BETA_INSTALLER_FILENAME)}</a></p>
      <p class="hint">Beta sin firmar: Windows SmartScreen mostrará una advertencia de editor desconocido. Solo en el equipo de pruebas, con el archivo obtenido desde ContaIA.</p>
    </article>`;
  }
  return `<article class="downloads-card" aria-label="Instalador beta de ContaIA para Windows">
    <h2>${escapeHtml(BETA_INSTALLER_FILENAME)}</h2>
    <p><span class="status-pill">${escapeHtml(BETA_STATUS_PENDING)}</span></p>
    <table><tbody>${rows}</tbody></table>
    <p>El instalador aún no existe: el empaquetado de Windows está listo, pero el paso final (Inno Setup) debe correrse en una máquina Windows. Cuando el build exista, el enlace de descarga aparecerá aquí con su tamaño real y su SHA-256.</p>
    <p>Comando del build en Windows 10/11 con Node 24, desde la raíz del repo (Inno Setup 6 instalado):</p>
    <p><code>${escapeHtml(BETA_BUILD_COMMAND)}</code></p>
  </article>`;
}

/** HTML de la sección Descargas. Sin sesión: aviso de inicio de sesión
 *  y botón que abre el diálogo de acceso; ningún enlace al instalador. */
export function renderDownloadsSection({ user = null, file = BETA_INSTALLER_FILE } = {}) {
  const state = resolveDownloads({ user, file });
  const body = state.gated
    ? `<p>Inicia sesión para descargar la beta de escritorio de ContaIA. Sin sesión no se muestra ningún archivo.</p>
      <p><button class="button button-primary" type="button" data-action="auth-toggle">Iniciar sesión</button></p>`
    : renderBetaCard(state);
  return `<main id="contenido" class="content downloads-content" tabindex="-1">
    <section class="downloads-page" data-testid="downloads-page" aria-labelledby="downloads-title">
      <p class="eyebrow">CONTAIA HERRAMIENTAS · ESCRITORIO</p>
      <h1 id="downloads-title">Descargas</h1>
      <p>Instalador de ContaIA para Windows (beta 0.1.0-beta.1, solo herramientas, sin cursos). La descarga requiere iniciar sesión con tu cuenta de ContaIA.</p>
      ${body}
    </section>
  </main>`;
}
