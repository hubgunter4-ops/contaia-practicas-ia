// ContaIA Escritorio · Bloque 62: licencia de la app de escritorio.
//
// La licencia es correo + llave (CTIA-XXXX-XXXX-XXXX-XXXX). La llave
// se valida contra POST /api/license/validate y se guarda cifrada en
// el almacén seguro (secure-store.js, AES-256-GCM con la llave en
// safeStorage). La validación se cachea: con la última validación
// dentro de la gracia offline (7 días) la app arranca sin internet;
// caducada la gracia, revalida en línea con la llave guardada y, si
// no hay red o la licencia ya no es válida, pide activar de nuevo.
//
// `normalizeLicenseKey` es la misma regla que src/app/license.js (el
// renderer): el test del Bloque 62 fija que ambas coincidan, porque
// el proceso principal no puede importar ../src (escaparía del asar).
// Sin licencia no hay CONTPAQi ni aula: el alcance sigue siendo solo
// herramientas (Bloque 61).

export const LICENSE_OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export const LICENSE_OFFLINE_GRACE_DAYS = 7;
export const LICENSE_STORE_KEY = "license";
export const LICENSE_KEY_RE = /^CTIA-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/;

export function normalizeLicenseKey(input) {
  if (typeof input !== "string") return "";
  const alnum = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = alnum.startsWith("CTIA") ? alnum.slice(4) : alnum;
  if (body.length !== 16 || !/^[A-Z2-7]{16}$/.test(body)) return "";
  return `CTIA-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
}

export function isLicenseKeyFormat(key) {
  return typeof key === "string" && LICENSE_KEY_RE.test(key);
}

export function isValidEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

async function validateOnline({ email, key, fetchImpl, apiBase, timeoutMs = 10000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${apiBase}/api/license/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, key }),
      signal: controller.signal,
    });
    if (!response.ok) return { valid: false, error: "El servidor no pudo validar la licencia." };
    const data = await response.json();
    return { valid: data?.valid === true, plan: typeof data?.plan === "string" ? data.plan : "" };
  } catch {
    return { valid: false, error: "No hay conexión con contaia.site para validar la licencia." };
  } finally {
    clearTimeout(timer);
  }
}

export function createLicenseManager({ store, fetchImpl = fetch, apiBase, now = Date.now }) {
  const base = String(apiBase || "").replace(/\/+$/, "") || "https://contaia.site";

  function readRecord() {
    const { ok, value } = store.get(LICENSE_STORE_KEY);
    if (!ok || !value || typeof value !== "object") return null;
    if (typeof value.email !== "string" || typeof value.key !== "string" || !Number.isSafeInteger(value.validatedAt)) return null;
    return value;
  }

  async function revalidate(record) {
    const result = await validateOnline({ email: record.email, key: record.key, fetchImpl, apiBase: base });
    if (!result.valid) return { ok: false, error: result.error || "La licencia ya no es válida." };
    store.set(LICENSE_STORE_KEY, { ...record, validatedAt: now(), plan: result.plan || record.plan || "desktop" });
    return { ok: true, email: record.email, plan: result.plan || "desktop" };
  }

  return {
    // Estado al arrancar: active (en gracia o revalidada), inactive
    // (sin licencia guardada), expired (gracia caducada y sin poder
    // revalidar) o unavailable (sin cifrado local disponible).
    async getStatus() {
      if (!store.isAvailable()) {
        return { state: "unavailable", email: "", reason: "secure-storage-unavailable" };
      }
      const record = readRecord();
      if (!record) return { state: "inactive", email: "" };
      if (now() - record.validatedAt < LICENSE_OFFLINE_GRACE_MS) {
        return {
          state: "active",
          email: record.email,
          offline: true,
          validatedAt: record.validatedAt,
          expiresAt: record.validatedAt + LICENSE_OFFLINE_GRACE_MS,
        };
      }
      const renewed = await revalidate(record);
      if (renewed.ok) {
        return { state: "active", email: renewed.email, offline: false, validatedAt: now(), expiresAt: now() + LICENSE_OFFLINE_GRACE_MS };
      }
      return { state: "expired", email: record.email, reason: renewed.error };
    },

    async activate(emailInput, keyInput) {
      const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
      const key = normalizeLicenseKey(keyInput);
      if (!isValidEmail(email)) return { ok: false, error: "Escribe el correo con el que compraste la licencia." };
      if (!key) return { ok: false, error: "La llave no tiene el formato CTIA-XXXX-XXXX-XXXX-XXXX." };
      if (!store.isAvailable()) {
        return { ok: false, error: "Este equipo no permite guardar la licencia cifrada (cifrado del sistema no disponible)." };
      }
      const result = await validateOnline({ email, key, fetchImpl, apiBase: base });
      if (!result.valid) {
        return { ok: false, error: result.error || "Ese correo y esa llave no coinciden con ninguna licencia activa." };
      }
      const saved = store.set(LICENSE_STORE_KEY, { email, key, plan: result.plan || "desktop", validatedAt: now() });
      if (!saved) return { ok: false, error: "No se pudo guardar la licencia en este equipo." };
      return { ok: true, email, plan: result.plan || "desktop" };
    },

    async deactivate() {
      store.remove(LICENSE_STORE_KEY);
      return { ok: true };
    },
  };
}
