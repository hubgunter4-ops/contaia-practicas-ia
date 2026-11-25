import { test, expect } from "@playwright/test";

async function measure(page, name, action, ready) {
  const mark = `learning-${name}-${Date.now()}`;
  await page.evaluate((markName) => performance.mark(`${markName}-start`), mark);
  await action();
  await ready();
  return page.evaluate((markName) => {
    performance.mark(`${markName}-end`);
    performance.measure(markName, `${markName}-start`, `${markName}-end`);
    const entry = performance.getEntriesByName(markName).at(-1);
    return Number((entry?.duration || 0).toFixed(2));
  }, mark);
}

test.describe("ContaIA Aprende · presupuesto de isla", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/tutor/config", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, providers: [] }) }));
  });

  test("mantiene presupuestos de montaje, actualización y navegación", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const mountMs = await measure(
      page,
      "mount",
      () => page.evaluate(async () => {
        const { setAuthClient } = await import("/src/auth/client.js");
        setAuthClient({ signOut: async () => ({}) }, { id: "11111111-1111-4111-8111-111111111111", email: "performance@test.local" });
      }),
      () => expect(page.locator("[data-learning-island-host] [data-learning-island]")).toBeVisible(),
    );

    // La vista inicial es la lección de apertura (vídeo); las fases y el
    // botón de avance solo existen en la sesión guiada (rediseño del aula,
    // lecciones M1–M3). Abrirla es preparación, no parte de la medición.
    await page.locator('[data-classroom-lesson="modulo-01-sesion"]').click();
    await expect(page.locator(".classroom-phase-next")).toBeVisible();

    const updateMs = await measure(
      page,
      "update",
      async () => {
        await page.evaluate(() => {
          const host = document.querySelector("[data-learning-island-host]");
          if (host) host.dataset.performanceToken = "host-stable";
        });
        await page.locator(".classroom-phase-next").click();
      },
      () => expect(page.locator('[data-class-phase="1"]')).toHaveClass(/is-active/),
    );
    await expect(page.locator('[data-learning-island-host][data-performance-token="host-stable"]')).toHaveCount(1);

    const navigationMs = await measure(
      page,
      "navigation",
      () => page.evaluate(() => document.querySelector('.mobile-nav-item[data-section="study"]')?.click()),
      () => expect(page.locator("[data-learning-island-host] [data-study-search]")).toBeVisible(),
    );

    process.stdout.write(`[learning-performance] ${JSON.stringify({ mountMs, updateMs, navigationMs })}\n`);
    expect(mountMs, "el montaje educativo debe quedar dentro del presupuesto de transición").toBeLessThan(2500);
    // Presupuesto de actualización 500 → 1000 ms en escritorio: la
    // actualización del DOM en sí es ~8 ms (medido con MutationObserver),
    // pero la medición incluye el clic de Playwright y el trace
    // retain-on-failure del runner; en esta VM ese overhead la llevó a
    // 600–885 ms (471 ms con --trace off). En mobile-chromium el
    // presupuesto es 2000 ms: en CI (run 43829464083, job mobile) los 3
    // intentos midieron 1574 / 1606,3 / 1604,2 ms — estables, no un pico
    // — mientras el DOM sigue actualizándose en ~8 ms; el resto es el
    // mismo overhead de clic + traza, mayor bajo la emulación Pixel 5.
    // 2000 ms deja ~25 % de margen sobre lo medido y sigue siendo más
    // estricto que los 2500 ms de montaje/navegación, así que una
    // regresión real de render seguiría cazándose.
    const updateBudgetMs = test.info().project.name === "mobile-chromium" ? 2000 : 1000;
    expect(updateMs, "una actualización local debe completar dentro del presupuesto de interacción").toBeLessThan(updateBudgetMs);
    expect(navigationMs, "la navegación entre vistas educativas debe completar la transición").toBeLessThan(2500);
  });
});
