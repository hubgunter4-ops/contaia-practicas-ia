// ContaIA · Descargas (beta de escritorio).
//
// Apartado de descargas del instalador de Windows, solo para cuentas
// con sesión iniciada (Supabase Auth). Es un módulo puro: no toca el
// DOM ni la red; main.js lo monta como sección "downloads" (#descargas)
// y le pasa el usuario actual (currentUser()) y authState.ready.
//
// Estado honesto (2026-12-07): el instalador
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
export const BETA_BUILD_COMMAND = "npx electron-builder --config electron-builder.beta.yml --win nsis";
export const BETA_STATUS_PENDING = "En construcción — pendiente del build en Windows";

/** Archivo real del instalador, o null mientras no exista.
 *  href es la ruta local canónica; externalHref es la URL de la
 *  GitHub Release, que es la que se sirve en produccion porque el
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

const ICON_LOCK = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>`;
const ICON_CHECK = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>`;
const ICON_CLOCK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`;

function specTable(rows) {
  return `<table class="downloads-spec"><tbody>${rows
    .map(([label, value]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${value}</td></tr>`)
    .join("")}</tbody></table>`;
}

function renderSkeleton() {
  const bars = ["86", "62", "74", "55"]
    .map((width) => `<tr><th scope="row"><span class="sk sk-line" style="width:${width}%"></span></th><td><span class="sk sk-line" style="width:64%"></span></td></tr>`)
    .join("");
  return `<div class="downloads-card downloads-card--loading" role="status" aria-label="Comprobando tu sesión">
    <span class="downloads-pill downloads-pill--pending sk sk-pill" aria-hidden="true"></span>
    <span class="sk sk-line" style="width:52%" aria-hidden="true"></span>
    <table class="downloads-spec" aria-hidden="true"><tbody>${bars}</tbody></table>
  </div>`;
}

function renderGate() {
  return `<article class="downloads-card downloads-gate">
    <span class="downloads-gate-icon" aria-hidden="true">${ICON_LOCK}</span>
    <div class="downloads-gate-copy">
      <h2>Beta de escritorio para cuentas con sesión</h2>
      <p>Inicia sesión para descargar la beta de escritorio de ContaIA. Sin sesión no se muestra ningún archivo.</p>
    </div>
    <ul class="downloads-points">
      <li>${ICON_CHECK}<span>Instalador para Windows 10/11 de 64 bits</span></li>
      <li>${ICON_CHECK}<span>Hash SHA-256 publicado para verificar el archivo</span></li>
      <li>${ICON_CHECK}<span>Solo herramientas: sin cursos ni datos de la cuenta</span></li>
    </ul>
    <p class="downloads-gate-actions"><button class="button button-primary" type="button" data-action="auth-toggle">Iniciar sesión</button></p>
  </article>`;
}

function infoGrid({ withVerification }) {
  const verification = withVerification
    ? `<article class="downloads-info">
        <h3>Verifica la integridad</h3>
        <ol>
          <li>Descarga el instalador desde esta página.</li>
          <li>En PowerShell ejecuta <code>Get-FileHash .\\${escapeHtml(BETA_INSTALLER_FILENAME)} -Algorithm SHA256</code>.</li>
          <li>Compara el resultado con el SHA-256 de la ficha técnica.</li>
        </ol>
      </article>`
    : `<article class="downloads-info">
        <h3>Verifica la integridad</h3>
        <p>Cuando el build exista, esta tarjeta mostrará el comando para calcular el SHA-256 en tu equipo y compararlo con el hash publicado en la ficha.</p>
      </article>`;
  return `<div class="downloads-grid">
    ${verification}
    <article class="downloads-info">
      <h3>Requisitos</h3>
      <ul>
        <li>${escapeHtml(BETA_PLATFORM_LABEL)}</li>
        <li>Espacio en disco del orden de 400 MB</li>
        <li>Cuenta de ContaIA con sesión iniciada</li>
      </ul>
    </article>
    <article class="downloads-info downloads-info--warn">
      <h3>Beta sin firmar</h3>
      <p>Windows SmartScreen mostrará una advertencia de editor desconocido. Instálalo solo en el equipo de pruebas y solo si descargaste el archivo desde ContaIA.</p>
    </article>
  </div>`;
}

function renderPending() {
  const rows = [
    ["Versión", escapeHtml(BETA_VERSION)],
    ["Sistema", escapeHtml(BETA_PLATFORM_LABEL)],
    ["Tamaño esperado", escapeHtml(BETA_EXPECTED_SIZE_LABEL)],
    ["Firma", "Sin firmar · beta interna, solo pruebas"],
  ];
  return `<article class="downloads-card">
    <header class="downloads-card-head">
      <div>
        <h2>Beta de escritorio · Windows</h2>
        <p class="downloads-sub">Empaquetado listo; falta el paso final (NSIS) en una máquina Windows.</p>
      </div>
      <span class="downloads-pill downloads-pill--pending">${escapeHtml(BETA_STATUS_PENDING)}</span>
    </header>
    ${specTable(rows)}
    <div class="downloads-empty">
      <span class="downloads-empty-icon" aria-hidden="true">${ICON_CLOCK}</span>
      <p>El instalador aún no existe. Cuando el build esté listo, el enlace de descarga aparecerá aquí con su tamaño real y su SHA-256.</p>
      <p>Comando del build en Windows 10/11 con Node 24, dentro de <code>beta/build/app/</code>:</p>
      <p><code class="downloads-command">${escapeHtml(BETA_BUILD_COMMAND)}</code></p>
    </div>
  </article>
  ${infoGrid({ withVerification: false })}`;
}

function renderReady(state) {
  const { file } = state;
  const href = getInstallerDownloadHref(file);
  const size = formatDownloadSize(file.sizeBytes);
  const rows = [
    ["Versión", escapeHtml(BETA_VERSION)],
    ["Sistema", escapeHtml(BETA_PLATFORM_LABEL)],
    ["Tamaño", escapeHtml(size)],
    ["Firma", "Sin firmar · beta interna, solo pruebas"],
    ["SHA-256", `<span class="downloads-sha"><code>${escapeHtml(file.sha256)}</code><button type="button" class="downloads-copy" data-action="downloads-copy-sha256" data-sha="${escapeHtml(file.sha256)}" aria-label="Copiar hash SHA-256">Copiar</button></span>`],
  ];
  return `<article class="downloads-card downloads-card--ready">
    <header class="downloads-card-head">
      <div>
        <h2>${escapeHtml(BETA_INSTALLER_FILENAME)}</h2>
        <p class="downloads-sub">Beta ${escapeHtml(BETA_VERSION)} · ${escapeHtml(BETA_PLATFORM_LABEL)}</p>
      </div>
      <span class="downloads-pill downloads-pill--ready"><span class="downloads-pill-dot" aria-hidden="true"></span>Listo para descargar</span>
    </header>
    <p class="downloads-action"><a class="button button-primary downloads-download" href="${escapeHtml(href)}" download="${escapeHtml(BETA_INSTALLER_FILENAME)}">Descargar instalador<small>${escapeHtml(size)} · Windows</small></a></p>
    ${specTable(rows)}
    <p class="downloads-hint">Beta sin firmar: Windows SmartScreen mostrará una advertencia de editor desconocido. Solo en el equipo de pruebas, con el archivo obtenido desde ContaIA.</p>
  </article>
  ${infoGrid({ withVerification: true })}`;
}

/** HTML de la sección Descargas. Con la sesión aún sin resolver
 *  (authReady falso y sin usuario) muestra un skeleton; sin sesión
 *  resuelta: aviso de inicio de sesión y botón que abre el diálogo
 *  de acceso; ningún enlace al instalador. */
export function renderDownloadsSection({ user = null, file = BETA_INSTALLER_FILE, authReady = true } = {}) {
  const state = resolveDownloads({ user, file });
  const body = !user && !authReady
    ? renderSkeleton()
    : state.gated
      ? renderGate()
      : state.status === "ready"
        ? renderReady(state)
        : renderPending();
  return `<main id="contenido" class="content downloads-content" tabindex="-1">
    <section class="downloads-page" data-testid="downloads-page" aria-labelledby="downloads-title">
      <header class="downloads-header">
        <p class="eyebrow">CONTAIA HERRAMIENTAS · ESCRITORIO</p>
        <h1 id="downloads-title">Descargas</h1>
        <p class="downloads-lede">Instalador de ContaIA para Windows (beta 0.1.0-beta.1, solo herramientas, sin cursos). La descarga requiere iniciar sesión con tu cuenta de ContaIA.</p>
      </header>
      ${body}
    </section>
  </main>`;
}
