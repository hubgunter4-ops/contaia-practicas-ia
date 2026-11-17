// ContaIA · Bloque 57: navegación sin blanco, sesión que no salta a público
// y carga inicial sin texto plano.
// (a) El esqueleto sobrevive mientras carga la isla (gestor, en el navegador).
// (b) Una pérdida de sesión que getSession desmiente no desmonta la app;
//     una pérdida real sí la cierra tras la gracia.
// (c) Con main.js bloqueado, el texto estático no se ve y el esqueleto sí.
// (d) Flujo real del video: Conciliación → Pólizas renderiza y sigue logueado.
import { test, expect } from "@playwright/test";

const AUTH_USER = { id: "11111111-1111-4111-8111-111111111111", email: "block57@test.local" };

// Inicia sesión con un cliente Supabase falso: la sesión se controla por
// test (getSession) y las lecturas/escrituras de la persistencia no tocan
// red. La config real queda desactivada para que el cliente real no se
// cree (sin red ni sesión huérfana que pueda sobreescribir la de pruebas).
async function loginAs(page, sessionUser) {
  await page.route("**/api/cfdi/config", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, url: "https://127.0.0.1:1", publishableKey: "sb_publishable_00000000000000000000000000000000" }) });
  });
  await page.route("**/api/tutor/config", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, providers: [] }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // La bandera de listo vive en authState (patrón de auth-captcha.spec.js);
  // window.__contaiaAuth solo lleva { client, user }. Con enabled: false
  // el cliente queda en null a propósito (ver initializeAuthClient).
  await page.waitForFunction(async () => {
    const { authState } = await import("/src/auth/client.js");
    return authState.ready === true;
  });
  await page.evaluate((user) => {
    window.__block57SessionUser = user;
    const fakeClient = {
      auth: {
        getSession: async () => ({ data: { session: window.__block57SessionUser ? { user: window.__block57SessionUser } : null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        setSession: async () => ({ error: null }),
      },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), maybeSingle: async () => ({ data: null, error: null }) }),
        upsert: async () => ({ error: null }),
        delete: () => ({ eq: async () => ({ error: null }) }),
      }),
    };
    return import("/src/auth/client.js").then(({ setAuthClient }) => setAuthClient(fakeClient, user));
  }, sessionUser);
  await expect(page.locator(".app-shell")).toBeVisible();
}

test("Bloque 57 (a): el esqueleto sobrevive mientras carga la isla", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    const { createIslandRegistry } = await import("/src/app/island-registry.js");
    const { createIslandManager } = await import("/src/app/island-manager.js");
    const host = document.createElement("div");
    host.innerHTML = '<div class="skeleton-table"><div class="skeleton-line"></div></div>';
    document.body.appendChild(host);
    let resolveLoad;
    const load = new Promise((resolve) => { resolveLoad = resolve; });
    const registry = createIslandRegistry({ journal: () => load });
    const manager = createIslandManager({ host, registry });
    const navigating = manager.navigate("journal");
    const skeletonVisibleDuringLoad = host.querySelector(".skeleton-table") !== null;
    resolveLoad({ mountIsland: async ({ host: root }) => { root.innerHTML = "<div data-journal-page></div>"; return { destroy: async () => {} }; } });
    await navigating;
    const mounted = host.querySelector("[data-journal-page]") !== null;
    host.remove();
    return { skeletonVisibleDuringLoad, mounted };
  });
  expect(result.skeletonVisibleDuringLoad).toBe(true);
  expect(result.mounted).toBe(true);
});

test("Bloque 57 (b): una pérdida de sesión que getSession desmiente no desmonta la app", async ({ page }) => {
  await loginAs(page, AUTH_USER);
  // Pérdida transitoria, como un SIGNED_OUT: updateAuthUser(null) limpia
  // el usuario en memoria y notifica, pero la sesión sigue viva según
  // getSession del cliente de pruebas.
  await page.evaluate(() => {
    window.__contaiaAuth.user = null;
    document.dispatchEvent(new CustomEvent("contaia:auth-updated", { detail: { user: null } }));
  });
  // Más que la gracia de 1.5 s: la app debe seguir montada y logueada.
  await page.waitForTimeout(2500);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(page.locator(".public-landing")).toHaveCount(0);
  const email = await page.evaluate(() => window.__contaiaAuth?.user?.email);
  expect(email).toBe(AUTH_USER.email);
});

test("Bloque 57 (b): una pérdida real de sesión sí cierra tras la gracia", async ({ page }) => {
  await loginAs(page, AUTH_USER);
  await page.evaluate(() => {
    window.__block57SessionUser = null;
    window.__contaiaAuth.user = null;
    document.dispatchEvent(new CustomEvent("contaia:auth-updated", { detail: { user: null } }));
  });
  await expect(page.locator(".app-shell")).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(".public-landing")).toBeVisible();
  const email = await page.evaluate(() => window.__contaiaAuth?.user?.email);
  expect(email).toBeUndefined();
});

test("Bloque 57 (c): sin la app montada, el texto estático no se ve y el esqueleto sí", async ({ page }) => {
  await page.route("**/src/main.js*", (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // boot.js corre en <head> antes del primer pintado.
  await expect(page.locator("html")).toHaveClass(/contaia-js/);
  await expect(page.locator("#app > header")).toBeHidden();
  await expect(page.locator("#app h1")).toBeHidden();
  await expect(page.locator(".boot-skeleton")).toBeVisible();
});

test("Bloque 57 (d): Conciliación → Pólizas renderiza y sigue logueado", async ({ page }) => {
  await loginAs(page, AUTH_USER);
  await page.evaluate(() => { location.hash = "#conciliacion"; });
  await expect(page.locator("[data-reconciliation-island-host]")).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => { location.hash = "#polizas"; });
  await expect(page.getByRole("heading", { name: "Pólizas contables sugeridas" })).toBeVisible({ timeout: 15000 });
  // El flujo del video: tras renderizar Pólizas, la app no debe saltar
  // sola a la vista pública.
  await page.waitForTimeout(3000);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(page.locator(".public-landing")).toHaveCount(0);
  const email = await page.evaluate(() => window.__contaiaAuth?.user?.email);
  expect(email).toBe(AUTH_USER.email);
});
