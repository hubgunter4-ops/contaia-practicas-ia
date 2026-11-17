// ContaIA · Bloque 58: clases para las herramientas en ambos hosts.
// (a) En clases.localhost el aula lidera con la lista de clases; abrir
//     una clase sin video muestra el hueco «Próximamente» con su guion
//     y sin reproductor; el botón de volver regresa a la lista.
// (b) La clase del CFDI muestra su video real y su enlace directo
//     navega a la herramienta (#cfdi) sin cerrar la sesión.
// (c) En tools.localhost la vista principal de una sesión nueva son
//     las herramientas, no el aula.
// (d) La portada pública prioriza Aprende en el host de clases y las
//     herramientas en el host de herramientas.
// Los hosts *.localhost resuelven al servidor local (verificado con
// curl contra el dev server); el login usa el cliente Supabase falso
// del Bloque 57, sin red ni sesión real.
import { test, expect } from "@playwright/test";

const AUTH_USER = { id: "22222222-2222-4222-8222-222222222222", email: "block58@test.local" };
const CLASSES_URL = "http://clases.localhost:3000/";
const TOOLS_URL = "http://tools.localhost:3000/";

async function loginAs(page, baseUrl, sessionUser) {
  await page.route("**/api/cfdi/config", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, url: "https://127.0.0.1:1", publishableKey: "sb_publishable_00000000000000000000000000000000" }) });
  });
  await page.route("**/api/tutor/config", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, providers: [] }) });
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(async () => {
    const { authState } = await import("/src/auth/client.js");
    return authState.ready === true;
  });
  await page.evaluate((user) => {
    window.__block58SessionUser = user;
    const fakeClient = {
      auth: {
        getSession: async () => ({ data: { session: window.__block58SessionUser ? { user: window.__block58SessionUser } : null } }),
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

test("Bloque 58 (a): en el host de clases la lista lidera el aula y la clase sin video es un hueco planificado", async ({ page }) => {
  await loginAs(page, CLASSES_URL, AUTH_USER);
  const stage = page.locator("#classroom-stage");
  await expect(stage).toBeVisible();
  // La lista de clases va antes del encabezado del escenario.
  const listFirst = await page.evaluate(() => {
    const stageEl = document.querySelector("#classroom-stage");
    const list = stageEl?.querySelector('[data-testid="classroom-tool-classes"]');
    const heading = stageEl?.querySelector(".classroom-stage-heading");
    return Boolean(list && heading && (list.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(listFirst).toBe(true);
  await page.locator('[data-tool-class="clase-accounting"]').first().click();
  const detail = page.locator('[data-testid="tool-class-detail"]');
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("Próximamente");
  await expect(detail).toContainText("De un CFDI a tu primera póliza");
  await expect(detail.locator("video")).toHaveCount(0);
  await expect(detail.locator('a[href="#polizas"]')).toBeVisible();
  await detail.locator('[data-action="classroom-tool-class-back"]').click();
  await expect(page.locator('[data-testid="tool-class-detail"]')).toHaveCount(0);
  await expect(stage.locator('[data-testid="classroom-tool-classes"]')).toBeVisible();
});

test("Bloque 58 (b): la clase del CFDI muestra su video real y su enlace navega a la herramienta", async ({ page }) => {
  await loginAs(page, CLASSES_URL, AUTH_USER);
  await page.locator('[data-tool-class="clase-cfdi"]').first().click();
  const detail = page.locator('[data-testid="tool-class-detail"]');
  await expect(detail).toBeVisible();
  await expect(detail.locator('video[src="/brand/cfdi-demo-video.mp4"]')).toBeVisible();
  await detail.locator('a[href="#cfdi"]').click();
  await expect(page).toHaveURL(/#cfdi$/);
  await expect(page.locator('[data-testid="tool-class-detail"]')).toHaveCount(0);
  await expect(page.locator(".app-shell")).toBeVisible();
});

test("Bloque 58 (c): en el host de herramientas la vista principal de una sesión nueva son las herramientas", async ({ page }) => {
  await loginAs(page, TOOLS_URL, AUTH_USER);
  await expect(page.locator("#tools-flow-title")).toBeVisible();
  await expect(page.locator("#classroom-stage")).toHaveCount(0);
});

test("Bloque 58 (d): la portada pública prioriza Aprende en el host de clases", async ({ page }) => {
  await page.goto(CLASSES_URL, { waitUntil: "domcontentloaded" });
  const cta = page.locator(".public-secondary-cta");
  await expect(cta).toBeVisible();
  await expect(cta).toContainText("Ver las clases");
  const order = await page.evaluate(() => {
    const learn = document.querySelector("#aprende");
    const tools = document.querySelector("#herramientas");
    return learn && tools && (learn.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING) ? "aprende-first" : "herramientas-first";
  });
  expect(order).toBe("aprende-first");
});

test("Bloque 58 (d): la portada pública prioriza las herramientas en el host de herramientas", async ({ page }) => {
  await page.goto(TOOLS_URL, { waitUntil: "domcontentloaded" });
  const cta = page.locator(".public-secondary-cta");
  await expect(cta).toBeVisible();
  await expect(cta).toContainText("Probar el analizador");
  const order = await page.evaluate(() => {
    const learn = document.querySelector("#aprende");
    const tools = document.querySelector("#herramientas");
    return learn && tools && (tools.compareDocumentPosition(learn) & Node.DOCUMENT_POSITION_FOLLOWING) ? "herramientas-first" : "aprende-first";
  });
  expect(order).toBe("herramientas-first");
});
