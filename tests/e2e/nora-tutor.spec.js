import { test, expect } from "@playwright/test";

test.describe("Experiencia pública de ContaIA", () => {
  test("la portada presenta Aprende y Herramientas como los dos productos y conserva Nora como apoyo", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/ContaIA/);
    const logoResponse = await page.request.get("/brand/contaia-logo-home.jpg");
    expect(logoResponse.status()).toBe(200);
    expect(logoResponse.headers()["content-type"]).toMatch(/image\/jpeg/);
    // Bloque 41: la marca ya no es una sola imagen de 622 px; el logo
    // animado trae póster webp (480×480) e imagen fija PNG (512×512).
    await expect(page.locator(".public-brand img.brand-logo-still")).toHaveJSProperty("naturalWidth", 512);
    await expect(page.locator(".public-brand img.brand-logo-poster")).toHaveJSProperty("naturalWidth", 480);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Dos maneras de avanzar con ContaIA\./);
    await expect(page.locator(".public-header .public-nav")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Explorar ContaIA Herramientas/ })).toHaveAttribute("href", "/descripcion/cfdi");
    await expect(page.getByRole("link", { name: /Explorar ContaIA Aprende/ })).toHaveAttribute("href", "/descripcion/curso");
    await expect(page.getByRole("link", { name: /Conoce el Asistente de Nora/ })).toHaveAttribute("href", "/descripcion/asistente");
    await expect(page.locator(".public-card")).toHaveCount(2);
    await expect(page.locator(".public-card").filter({ hasText: "PRODUCTO 01 · OPERACIÓN" })).toContainText("Asistente IA local-first");
    await expect(page.locator(".public-card").filter({ hasText: "PRODUCTO 02 · FORMACIÓN" })).toContainText("diez módulos semanales");
    await expect(page.locator("[data-testid=classroom-stage], .classroom-content, .classroom-scene")).toHaveCount(0);
  });

  test("la portada acomoda los dos productos sin desbordamiento horizontal en móvil", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const products = page.locator(".public-product-card");
    await expect(products).toHaveCount(2);
    await expect(products.nth(0)).toBeVisible();
    await expect(products.nth(1)).toBeVisible();
    const first = await products.nth(0).boundingBox();
    const second = await products.nth(1).boundingBox();
    expect(second.y).toBeGreaterThan(first.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("la navegación móvil se abre, se cierra con Escape y sigue enlaces", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const toggle = page.locator(".public-nav-toggle");
    const nav = page.locator(".public-nav");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAccessibleName("Abrir menú de navegación");
    await expect(nav).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveAccessibleName("Cerrar menú de navegación");
    await expect(nav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();

    await toggle.click();
    await nav.getByRole("link", { name: "Aprende" }).click();
    await expect(page).toHaveURL(/#aprende$/);
    await expect(nav).toBeHidden();

    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("Privacidad y Ayuda abren sus páginas informativas desde una ruta directa", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const routes = [
      { path: "/privacidad", heading: "Aprende con claridad sobre tus datos." },
      { path: "/ayuda", heading: "Una ruta clara cuando algo no sale como esperabas." },
    ];

    for (const route of routes) {
      const response = await page.goto(route.path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
      await expect(page.getByRole("button", { name: "Abrir menú de navegación" })).toBeVisible();
    }
  });

  test("las preguntas frecuentes describen el alcance actual de CFDI, Anam y el curso", async ({ page }) => {
    await page.goto("/");

    const cfdiFaq = page.locator(".public-faq-item").filter({ hasText: "¿Qué incluye ContaIA Herramientas?" });
    await cfdiFaq.locator("summary").click();
    await expect(cfdiFaq).toContainText("El procesamiento del XML ocurre localmente en tu navegador");
    // Bloque 47: la validación ante el SAT existe a petición y confirma el
    // estado del folio; la redacción anterior ("No es una validación ante
    // el SAT") quedó desfasada.
    await expect(cfdiFaq).toContainText("confirma el estado del folio, no que los importes estén bien");

    const anamFaq = page.locator(".public-faq-item").filter({ hasText: "¿Cómo se integra Anam en el aprendizaje?" });
    await anamFaq.locator("summary").click();
    await expect(anamFaq).toContainText("acompañamiento opcional con voz y video");
    await expect(anamFaq).toContainText("solo cuando tú lo decides");

    const courseFaq = page.locator(".public-faq-item").filter({ hasText: "¿Qué incluye ContaIA Aprende?" });
    await courseFaq.locator("summary").click();
    await expect(courseFaq).toContainText("diez módulos semanales y 40 horas");
  });

  test("las fichas públicas muestran información y CTA correspondiente a cada ruta", async ({ page }) => {
    const features = [
      { path: "/descripcion/cfdi", heading: "Revisa tus comprobantes con más claridad y control.", cta: "Crear cuenta y explorar Herramientas", destination: "cfdi" },
      { path: "/descripcion/asistente", heading: "Conversa con Nora sobre tus dudas contables.", cta: "Crear cuenta y explorar el asistente", destination: "asistente" },
      { path: "/descripcion/curso", heading: "Aprende IA aplicada a la práctica contable.", cta: "Crear cuenta y empezar Aprende", destination: "curso" },
    ];

    for (const feature of features) {
      await page.goto(feature.path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(feature.heading);
      await expect(page.getByRole("region", { name: "Detalles de la ruta" })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(feature.cta) })).toHaveAttribute("href", `/registro?destino=${feature.destination}`);
      await expect(page.getByRole("link", { name: /Volver a ContaIA/ })).toHaveAttribute("href", "/");
      await expect(page.locator("[data-testid=classroom-stage], .classroom-content")).toHaveCount(0);
    }
  });

  test("la ruta histórica de Anam redirige su descripción al Asistente de Nora", async ({ page }) => {
    await page.goto("/descripcion/anam");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Conversa con Nora sobre tus dudas contables.");
    await expect(page.getByRole("link", { name: /Crear cuenta y explorar el asistente/ })).toHaveAttribute("href", "/registro?destino=asistente");
  });

  test("el formulario de interés solicita correo y una ruta antes del registro", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#public-lead-email")).toHaveAttribute("type", "email");
    await expect(page.locator("#public-lead-email")).toHaveAttribute("required", "");
    await expect(page.locator('[data-interest-form] input[type="radio"]')).toHaveCount(3);
    await expect(page.getByRole("button", { name: /Continuar con mi correo/ })).toBeVisible();
  });

  test("el CTA de una ficha envía al registro con su destino", async ({ page }) => {
    await page.goto("/descripcion/cfdi");
    await page.getByRole("link", { name: /Crear cuenta y explorar Herramientas/ }).click();

    await expect(page).toHaveURL(/\/registro\?destino=cfdi$/);
    await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();
  });

  test("la portada abre el diálogo de acceso privado", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();

    const dialog = page.getByRole("dialog", { name: "Continúa donde lo dejaste." });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Correo o alias")).toBeVisible();
    await expect(dialog.getByLabel("Contraseña")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Crear una cuenta" })).toHaveAttribute("href", "/registro");
  });

  test("el registro directo ofrece los campos básicos sin abrir el aula", async ({ page }) => {
    await page.goto("/registro?destino=curso");

    await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();
    await expect(page.getByLabel("Correo electrónico")).toBeVisible();
    await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
    await expect(page.locator("[data-register-form]")).toBeVisible();
    await expect(page.locator("[data-testid=classroom-stage], .classroom-content")).toHaveCount(0);
  });
});
