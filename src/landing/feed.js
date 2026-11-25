// ContaIA · Feed público de avisos (Bloque 27).
// La base vive en data/feed.json (servida en /data/feed.json: el build
// copia data/ a dist/data/). Actualizar el feed es editar ese JSON y
// desplegar: no hace falta tocar código. Una fase futura podría mover
// la base a Supabase para editarla sin desplegar; eso no está prometido
// aquí y no cambia nada de este módulo.
// Los avisos se presentan como tarjetas en cuadrícula. Un aviso puede
// llevar sello de verificación SAT (campos opcionales `verificado`,
// `fuente` y `fuenteUrl`): solo se muestra cuando `verificado` es true
// y `fuenteUrl` es una URL oficial de sat.gob.mx; los ítems viejos sin
// estos campos se renderizan igual que siempre, sin sello.
// El módulo es puro en la importación (sin acceso al DOM ni a la red al
// cargar) para poder probarlo en Node, igual que src/landing/reveal.js.

export const FEED_CATEGORIES = Object.freeze(["Aviso", "Calendario fiscal", "Cambio fiscal", "Consejo"]);
export const FEED_URL = "/data/feed.json";
export const FEED_VISIBLE_COUNT = 5;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));

const CATEGORY_CLASS = Object.freeze({
  Aviso: "aviso",
  "Calendario fiscal": "calendario",
  "Cambio fiscal": "cambio",
  Consejo: "consejo",
});

function parseFeedDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function todayUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// Solo rutas internas o el portal oficial del SAT. Cualquier otro
// enlace se descarta en la normalización, nunca se renderiza.
export function isValidFeedLink(value) {
  if (typeof value !== "string" || !value) return false;
  if (value.startsWith("/")) return true;
  return value === "https://www.sat.gob.mx" || value.startsWith("https://www.sat.gob.mx/");
}

// Solo el portal oficial del SAT puede respaldar un aviso verificado:
// las rutas internas valen como enlace, pero nunca como fuente.
export function isSatFeedUrl(value) {
  return typeof value === "string" && (value === "https://www.sat.gob.mx" || value.startsWith("https://www.sat.gob.mx/"));
}

// Normaliza, filtra y ordena los ítems: fijados primero, luego fecha
// descendente (con id como desempate estable). Descarta ítems sin
// id/título/resumen, con fecha inválida, con categoría fuera de la
// lista cerrada, o vencidos por vigenteHasta (el día de vencimiento
// sigue visible; se oculta a partir del día siguiente). Los campos de
// verificación SAT (`verificado`, `fuente`, `fuenteUrl`) son opcionales:
// una fuenteUrl que no sea del SAT se descarta sin ocultar el ítem.
export function normalizeFeedItems(items, now = new Date()) {
  if (!Array.isArray(items)) return [];
  const today = todayUtc(now);
  const valid = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const titulo = typeof raw.titulo === "string" ? raw.titulo.trim() : "";
    const resumen = typeof raw.resumen === "string" ? raw.resumen.trim() : "";
    const fecha = parseFeedDate(raw.fecha);
    if (!id || !titulo || !resumen || !fecha) continue;
    if (!FEED_CATEGORIES.includes(raw.categoria)) continue;
    const vigenteHasta = raw.vigenteHasta == null ? null : parseFeedDate(raw.vigenteHasta);
    if (raw.vigenteHasta != null && !vigenteHasta) continue;
    if (vigenteHasta && vigenteHasta < today) continue;
    // Verificación SAT: solo se conserva una fuenteUrl oficial del SAT;
    // cualquier otra se descarta y el ítem queda sin sello (sigue
    // visible). El sello exige verificado === true Y fuenteUrl válida.
    const fuenteUrl = isSatFeedUrl(raw.fuenteUrl) ? raw.fuenteUrl : null;
    const fuente = typeof raw.fuente === "string" && raw.fuente.trim() ? raw.fuente.trim() : null;
    valid.push({
      id,
      fecha: raw.fecha,
      categoria: raw.categoria,
      titulo,
      resumen,
      enlace: isValidFeedLink(raw.enlace) ? raw.enlace : null,
      fijado: raw.fijado === true,
      vigenteHasta: vigenteHasta ? raw.vigenteHasta : null,
      verificado: raw.verificado === true && fuenteUrl !== null,
      fuente,
      fuenteUrl,
    });
  }
  valid.sort((a, b) => {
    if (a.fijado !== b.fijado) return a.fijado ? -1 : 1;
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return valid;
}

export function formatFeedDate(isoDate) {
  const date = parseFeedDate(isoDate);
  if (!date) return "";
  return new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(date);
}

function feedLinkHTML(item) {
  if (!item.enlace) return "";
  const external = item.enlace.startsWith("http");
  return `<a href="${escapeHtml(item.enlace)}"${external ? ` target="_blank" rel="noopener noreferrer"` : ""}>${external ? "Ir al portal del SAT" : "Abrir en ContaIA"} <span aria-hidden="true">${external ? "↗" : "→"}</span></a>`;
}

// Sello de verificación: solo aparece cuando la normalización confirmó
// un aviso verificado contra una fuente oficial del SAT. El texto sale
// de la fuente declarada (por defecto "SAT") y siempre se escapa.
function verifiedBadgeHTML(item) {
  if (!item.verificado || !item.fuenteUrl) return "";
  const fuente = escapeHtml(item.fuente || "SAT");
  return `<span class="public-feed-verified" title="Verificado contra el portal del SAT"><span aria-hidden="true">✓</span> Verificado · ${fuente}</span>`;
}

// Enlaces de la tarjeta. Una tarjeta verificada enlaza a su fuente
// oficial ("Ir al portal del SAT ↗"); si su enlace general es el mismo
// que la fuente, no se duplica. Sin verificación, manda el enlace de
// siempre (o ninguno).
function feedLinksHTML(item) {
  const links = [];
  if (item.verificado && item.fuenteUrl) {
    links.push(`<a href="${escapeHtml(item.fuenteUrl)}" target="_blank" rel="noopener noreferrer">Ir al portal del SAT <span aria-hidden="true">↗</span></a>`);
  }
  if (item.enlace && item.enlace !== item.fuenteUrl) {
    links.push(feedLinkHTML(item));
  }
  return links.join(" ");
}

export function renderFeedItem(item, { hidden = false, extra = false } = {}) {
  const verified = Boolean(item.verificado && item.fuenteUrl);
  return `<article class="public-feed-item${extra ? " public-feed-item--extra" : ""}${verified ? " public-feed-item--verified" : ""}"${hidden ? " hidden" : ""}>
    <div class="public-feed-meta"><span class="public-feed-badge public-feed-badge--${CATEGORY_CLASS[item.categoria]}">${escapeHtml(item.categoria)}</span><time datetime="${escapeHtml(item.fecha)}">${escapeHtml(formatFeedDate(item.fecha))}</time>${item.fijado ? `<span class="public-feed-pinned">Fijado</span>` : ""}${verifiedBadgeHTML(item)}</div>
    <h3>${escapeHtml(item.titulo)}</h3>
    <p>${escapeHtml(item.resumen)}</p>
    ${feedLinksHTML(item)}
  </article>`;
}

// Sección completa del feed. Los ítems más allá de FEED_VISIBLE_COUNT
// se renderizan ocultos (hidden) y el botón "Ver todos los avisos"
// los muestra en la misma página, sin navegar ni recargar.
export function renderFeedSection(items, { expanded = false } = {}) {
  const list = Array.isArray(items) ? items : [];
  const body = list.length
    ? `<div class="public-feed-list public-feed-grid" data-feed-list>${list.map((item, index) => renderFeedItem(item, { hidden: !expanded && index >= FEED_VISIBLE_COUNT, extra: index >= FEED_VISIBLE_COUNT })).join("")}</div>`
    : `<p class="public-feed-empty" role="status">Aún no hay avisos publicados. Vuelve pronto: el equipo actualiza esta lista con fechas y recordatorios fiscales.</p>`;
  const toggle = list.length > FEED_VISIBLE_COUNT
    ? `<button class="public-feed-toggle" type="button" data-action="${expanded ? "feed-show-less" : "feed-show-all"}" data-feed-total="${list.length}" aria-expanded="${expanded}">${expanded ? "Ver menos avisos" : `Ver todos los avisos (${list.length})`}</button>`
    : "";
  return `<p class="public-lead-eyebrow" data-reveal>AVISOS Y CALENDARIO FISCAL</p>
    <h2 id="public-feed-title" data-reveal data-reveal-delay="80">Avisos y calendario fiscal</h2>
    <p class="public-feed-copy" data-reveal data-reveal-delay="160">Reglas y fechas generales de contabilidad en México, actualizadas por el equipo de ContaIA. Sin registro.</p>
    ${body}
    ${toggle}
    <p class="public-feed-note" data-reveal>Información general, no es un aviso oficial del SAT; verifica fechas y obligaciones en el portal del SAT. <a href="https://www.sat.gob.mx" target="_blank" rel="noopener noreferrer">sat.gob.mx ↗</a></p>`;
}

// Carga la base desde /data/feed.json. Si el archivo falta, no es
// JSON válido o la red falla, devuelve [] (estado vacío honesto, no
// un error): la landing sigue completa sin el feed.
export async function loadFeedItems(fetchImpl = globalThis.fetch) {
  try {
    if (typeof fetchImpl !== "function") return [];
    const response = await fetchImpl(FEED_URL, { cache: "no-store" });
    if (!response?.ok) return [];
    const data = await response.json();
    return normalizeFeedItems(data?.items ?? data);
  } catch {
    return [];
  }
}
