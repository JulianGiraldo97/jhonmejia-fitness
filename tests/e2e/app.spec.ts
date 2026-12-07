import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("landing pública y acceso al portal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Entrena con Jhon Mejía." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tu asesoría incluye" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Entrar a mi portal" }).click();
  await expect(page).toHaveURL(/login/);
});

test("acceso, recuperación y redirecciones protegidas", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "BIENVENIDO AL TEAM." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
  await expect(page).toHaveURL(/recuperar/);
  await expect(page.getByLabel("Correo electrónico")).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/login/);
  await page.goto("/activar");
  await expect(page).toHaveURL(/login/);
  expect(
    (
      await request.post("/api/chat", {
        data: { message: { role: "user", parts: [] } },
      })
    ).status(),
  ).toBe(403);
  await page.goto("/auth/confirm?next=//evil.example");
  await expect(page).toHaveURL(/localhost:3301\/login/);
});
test("diseño accesible y sin desbordamiento", async ({ page }, testInfo) => {
  await page.goto("/login");
  await expect(page.locator("h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({
    path: `test-results/login-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/qa-preview?role=coach");
  await expect(
    page.getByRole("heading", { name: "HAZ QUE TU TEAM EVOLUCIONE." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({
    path: `test-results/dashboard-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
test("panel del asesorado y versiones históricas", async ({
  page,
}, testInfo) => {
  await page.goto("/qa-preview");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "¡VAMOS POR MÁS",
  );
  await page.evaluate(() => document.fonts.ready);
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({
    path: `test-results/client-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/qa-preview?section=training");
  await page
    .getByRole("button", { name: "Historial de planes", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Fuerza e hipertrofia");
  await expect(page.getByRole("dialog")).toContainText("registros completados");
});
test("búsqueda, filtros e invitación de asesorados", async ({ page }) => {
  await page.goto("/qa-preview?role=coach&section=clients");
  await page
    .locator(".list-toolbar")
    .getByRole("textbox", { name: "Buscar asesorados", exact: true })
    .fill("Ana");
  await expect(page.getByRole("table")).toContainText("Ana Torres");
  await expect(page.getByRole("table")).not.toContainText("Luis García");
  await page.getByLabel("Filtrar por estado").selectOption("active");
  await expect(page.getByText("No encontramos coincidencias")).toBeVisible();
  await page
    .getByRole("button", { name: "Invitar asesorado", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Correo electrónico")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});
test("invitación con la lista visible y sin desbordamiento", async ({
  page,
}, testInfo) => {
  await page.goto("/qa-preview?role=coach&section=clients");
  await expect(page.getByRole("table")).toBeVisible();
  const viewport = page.viewportSize()!;
  await expect
    .poll(() => page.locator("html").evaluate((root) => root.scrollWidth))
    .toBeLessThanOrEqual(viewport.width);

  await page
    .getByRole("button", { name: "Invitar asesorado", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Invitar asesorado" });
  await dialog.getByLabel("Nombre completo").fill("Asesorado de prueba");
  await dialog.getByLabel("Correo electrónico").fill("invitacion@test.invalid");
  const submit = dialog.getByRole("button", { name: "Crear invitación" });
  await page.route(
    (url) => url.pathname === "/qa-preview",
    (route) => route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await Promise.all([
    page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/qa-preview",
    ),
    testInfo.project.name === "mobile" ? submit.tap() : submit.click(),
  ]);
});

for (const [section, title, pdf] of [
  ["training", "entrenamiento", "Rutina de prueba.pdf"],
  ["nutrition", "alimentación", "Menú de prueba.pdf"],
]) {
  test(`contraste del plan vigente de ${title}`, async ({ page }) => {
    await page.goto(`/qa-preview?section=${section}`);
    await expect(page.getByRole("link", { name: pdf, exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { violations } = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(
      violations.flatMap(({ nodes }) => nodes.map(({ target }) => target)),
    ).toEqual([]);
  });
}

test("Configuración identifica los servicios de Cloudflare", async ({ page }) => {
  await page.goto("/qa-preview?role=superadmin&section=settings");
  const services = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Servicios de la plataforma", exact: true }),
  });
  await expect(services.locator("strong")).toHaveText([
    "Better Auth · Cloudflare D1",
    "Cloudflare Workers",
    "Cloudflare R2 privado",
    "Workers AI",
  ]);
});

test("rutina, cargas, descanso y alimentación diaria", async ({ page }) => {
  await page.goto("/qa-preview?section=training");
  await expect(
    page.getByRole("heading", { name: "Sentadilla con barra" }),
  ).toBeVisible();
  await page.getByLabel("Sentadilla con barra, serie 1, peso en kg").fill("60");
  await page
    .getByLabel("Sentadilla con barra, serie 1, repeticiones", { exact: true })
    .fill("12");
  await page
    .getByRole("button", { name: "Iniciar descanso", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Pausar descanso" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pausar descanso" }).click();
  await page.goto("/qa-preview?section=nutrition");
  await expect(
    page.getByRole("heading", { name: "Desayuno · avena y frutas" }),
  ).toBeVisible();
  await expect(page.getByText("970 kcal", { exact: true })).toBeVisible();
});
test("editor estructurado, plantilla y copia por días", async ({ page }) => {
  await page.goto("/qa-preview?role=coach&section=training");
  await page
    .getByRole("button", { name: "Actualizar plan", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: "Añadir ejercicio", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Nombre del ejercicio" }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Copiar este día a todos" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sobrescribir y copiar" }).click();
  await page.getByRole("group", { name: "Día del plan" }).getByRole("button", { name: /^Mar/ }).click();
  await expect(
    page.getByRole("textbox", { name: "Nombre del ejercicio" }),
  ).toHaveCount(2);
});
for (const [section, heading] of [
  ["progress", "Tu evolución cuenta"],
  ["photos", "Tu progreso en imágenes"],
  ["followup", "Seguimiento semanal"],
  ["academy", "Charlas y academia"],
  ["payments", "Mis pagos"],
  ["referrals", "Programa de referidos"],
  ["support", "Soporte"],
  ["profile", "Mi perfil"],
  ["ai", "Asistente IA de Jhon"],
])
  test(`módulo ${section}: contenido y accesibilidad`, async ({ page }) => {
    await page.goto(`/qa-preview?section=${section}`);
    await expect(
      page.getByRole("heading", { name: heading, exact: true, level: 1 }),
    ).toBeVisible();
    if (section === "progress") {
      await page
        .getByRole("combobox", { name: "Indicador", exact: true })
        .selectOption("reps");
      await expect(page.getByText("10 reps", { exact: true })).toBeVisible();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
  });
test("navegación móvil y avisos de privacidad de IA", async ({
  page,
}, testInfo) => {
  await page.goto("/qa-preview?section=ai");
  await expect(
    page.getByText("Estás hablando con una IA.", { exact: false }),
  ).toBeVisible();
  if (testInfo.project.name === "mobile") {
    const nav = page.getByRole("navigation", { name: "Accesos rápidos" });
    await expect(
      nav.getByRole("link", { name: "Hoy", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Asistente IA", exact: true }),
    ).toBeVisible();
    await nav.getByRole("button", { name: "Más", exact: true }).click();
    await expect(
      page.getByRole("navigation", { name: "Navegación principal" }),
    ).toBeVisible();
  }
});

test("comprueba tamaño de adjuntos antes de enviarlos", async ({ page }) => {
  await page.goto("/qa-preview?section=photos");
  await page
    .getByRole("button", { name: "Subir foto de progreso", exact: true })
    .click();
  await page.locator("input[type=file]").setInputFiles({
    name: "grande.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(20 * 1024 * 1024 + 1),
  });
  await page
    .getByRole("button", { name: "Subir archivo", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("supera los 20 MB");
});
