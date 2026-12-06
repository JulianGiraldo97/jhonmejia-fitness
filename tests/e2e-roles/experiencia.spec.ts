import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { seedPlan } from "./seed";
import { heading, main, navigate, signIn, submitLogin, test } from "./support";

const adminRoutes = [
  "/admin",
  "/admin/asesorados",
  "/admin/entrenamiento",
  "/admin/alimentacion",
  "/admin/agenda",
  "/admin/seguimiento",
  "/admin/pagos",
  "/admin/configuracion",
];
const clientRoutes = [
  "/app",
  "/app/entrenamiento",
  "/app/alimentacion",
  "/app/progreso",
  "/app/fotos",
  "/app/agenda",
  "/app/seguimiento",
  "/app/pagos",
  "/app/mensajes",
  "/app/chat",
  "/app/perfil",
];

async function capture(page: Page, info: TestInfo, name: string) {
  await info.attach(name, {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
}

async function auditRoutes(page: Page, info: TestInfo, routes: string[]) {
  const browserErrors: string[] = [];
  const serverErrors: string[] = [];
  const notes = [];
  page.on("pageerror", (error) => browserErrors.push(`${new URL(page.url()).pathname}: ${error.message}`));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === new URL(page.url()).origin && response.status() >= 400) {
      serverErrors.push(`${response.status()} ${url.pathname}`);
    }
  });

  for (const path of routes) {
    const response = await page.goto(path, { waitUntil: "load" });
    await expect(heading(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const measurements = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      return {
        viewport: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        ttfbMs: Math.round(nav.responseStart - nav.startTime),
        domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
        resources: resources
          .filter((item) => item.decodedBodySize >= 25_000)
          .map((item) => ({
            path: new URL(item.name).pathname,
            transferKiB: Math.round(item.transferSize / 1024),
            bodyKiB: Math.round(item.decodedBodySize / 1024),
          })),
      };
    });
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const accessibility = violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    }));
    notes.push({ path, status: response?.status(), ...measurements, accessibility });
    expect.soft(response?.status(), path).toBe(200);
    expect.soft(measurements.scrollWidth, `Ancho de ${path}`).toBeLessThanOrEqual(measurements.viewport);
    expect.soft(accessibility, `axe-core en ${path}`).toEqual([]);
    await capture(page, info, path);
  }
  await info.attach("Mediciones y resultados de axe-core", {
    body: JSON.stringify({ notes, browserErrors, serverErrors }, null, 2),
    contentType: "application/json",
  });
  expect.soft(browserErrors).toEqual([]);
  expect.soft(serverErrors).toEqual([]);
}

test.describe("experiencia de uso", { tag: "@auditoria" }, () => {
  test("ambos: accesibilidad y recursos de la primera carga de acceso", async ({ page }, info) => {
    await auditRoutes(page, info, ["/login"]);
    const fonts = await page.evaluate(() => {
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      return {
        files: resources
          .filter((resource) => /\.(woff2?|ttf|otf)$/.test(new URL(resource.name).pathname))
          .map(({ name, decodedBodySize, transferSize }) => ({
            path: new URL(name).pathname,
            bodyBytes: decodedBodySize,
            transferBytes: transferSize,
          })),
        preloads: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="font"]'),
          (link) => new URL(link.href).pathname,
        ),
      };
    });
    await info.attach("Fuentes de la primera carga", {
      body: JSON.stringify(fonts, null, 2),
      contentType: "application/json",
    });
    expect(fonts.files).toHaveLength(2);
    for (const { path, bodyBytes } of fonts.files) {
      expect(path).toMatch(/\.woff2$/);
      expect(bodyBytes).toBeGreaterThan(0);
    }
    expect(fonts.preloads).toHaveLength(1);
    expect(fonts.files.map(({ path }) => path)).toContain(fonts.preloads[0]);
    const totalTransfer = fonts.files.reduce((total, font) => total + font.transferBytes, 0);
    expect(totalTransfer).toBeLessThan(150 * 1024);
  });

  test("ambos: feedback y preservación del correo al corregir el acceso", async ({
    page, coach,
  }, info) => {
    let release = () => {};
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/login", async (route) => {
      if (route.request().method() === "POST") await pending;
      await route.continue();
    });
    const button = main(page).getByRole("button");
    try {
      await page.goto("/login");
      await submitLogin(page, { ...coach, password: "contraseña incorrecta" });
      await expect(button).toBeDisabled();
      await capture(page, info, "Inicio de sesión en curso");
      await expect.soft(button).toHaveAccessibleName("Iniciando sesión…");
    } finally {
      release();
    }
    await expect(main(page).getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
    await capture(page, info, "Formulario tras un error de credenciales");
    await expect(main(page).getByLabel("Correo electrónico")).toHaveValue(coach.email);
    await expect(main(page).getByLabel("Contraseña")).toBeFocused();
  });

  test("admin: pantallas, contraste y ancho de página", async ({
    page, coach, asesorado,
  }, info) => {
    test.setTimeout(90_000);
    await signIn(page, coach, "/admin");
    await auditRoutes(page, info, [
      ...adminRoutes,
      `/admin/asesorados/${asesorado.id}`,
    ]);
  });

  test("asesorado: pantallas, contraste y ancho de página", async ({
    page, coach, asesorado,
  }, info) => {
    test.setTimeout(90_000);
    await seedPlan(coach, asesorado, "training");
    await seedPlan(coach, asesorado, "nutrition");
    await signIn(page, asesorado, "/app");
    await auditRoutes(page, info, clientRoutes);
  });

  for (const role of ["admin", "asesorado"] as const) {
    test(`${role}: foco del menú móvil al tabular y al pulsar Escape`, async ({
      page, coach, asesorado,
    }, info) => {
      test.skip(info.project.name !== "mobile", "El menú lateral colapsable se usa en móvil.");
      await page.setViewportSize({ width: 320, height: 740 });
      await signIn(page, role === "admin" ? coach : asesorado, role === "admin" ? "/admin" : "/app");
      await page.reload();
      const skipLink = page.getByRole("link", { name: "Saltar al contenido" });
      const open = page.getByRole("button", { name: "Abrir menú", exact: true });
      const more = page.getByRole("button", { name: "Más", exact: true });
      const menu = page.getByRole("dialog", { name: "Menú de navegación" });
      const close = menu.getByRole("button", { name: "Cerrar menú", exact: true });
      await skipLink.focus();
      await expect(skipLink).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(open).toBeFocused();
      await capture(page, info, "Foco con el menú cerrado a 320 px");

      for (const trigger of [open, more]) {
        await trigger.click();
        await expect(close).toBeInViewport();
        await expect(close).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(trigger).toBeFocused();
      }
      await capture(page, info, "Menú móvil tras Escape");
    });
  }

  test("admin: distingue una lista vacía de un filtro sin resultados", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    await expect(main(page).getByRole("table")).toContainText(asesorado.name);
    await expect(main(page).getByText("1 asesorado", { exact: true })).toBeVisible();
    const status = main(page).getByLabel("Filtrar por estado");
    await status.selectOption("paused");
    await expect(main(page).getByRole("table")).toHaveCount(0);
    await expect(main(page).getByText("Sin asesorados pausados")).toBeVisible();
    await capture(page, info, "Filtro Pausado con un asesorado Activo");
    await expect(main(page).getByText("Tu equipo comienza aquí")).toHaveCount(0);
    await main(page).getByRole("button", { name: "Quitar filtros" }).click();
    await expect(status).toHaveValue("all");
    await expect(main(page).getByRole("table")).toContainText(asesorado.name);
  });

  test("admin: el listado móvil muestra el estado a primera vista", async ({
    page, coach, asesorado,
  }, info) => {
    test.skip(info.project.name !== "mobile", "Caso de lectura a 390 px.");
    await seedPlan(coach, asesorado, "training");
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    const row = main(page).getByRole("row").filter({ hasText: asesorado.email });
    await expect(row.getByText(asesorado.name, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(row.getByText("Activo", { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(row.getByRole("img", { name: "Entrenamiento vigente", exact: true })).toBeInViewport({ ratio: 1 });
    const detail = row.getByRole("link", { name: `Ver ficha de ${asesorado.name}` });
    await expect(detail).toBeInViewport({ ratio: 1 });
    await capture(page, info, "Datos y ficha a la vista en el listado móvil");
    await detail.click();
    await expect(heading(page)).toHaveText(asesorado.name);
  });

  test("admin: el texto de ayuda del buscador cumple el contraste mínimo", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    await expect(main(page).getByRole("table")).toContainText(asesorado.name);
    const search = main(page).getByRole("textbox", { name: "Buscar asesorados" });
    const contrast = await search.evaluate((element) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      const backgrounds = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        backgrounds.unshift(getComputedStyle(node).backgroundColor);
      }
      for (const color of ["white", ...backgrounds]) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const luminance = () => {
        const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
        const [red, green, blue] = channels.map((value) => {
          const srgb = value / 255;
          return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      const background = luminance();
      const placeholder = getComputedStyle(element, "::placeholder");
      context.fillStyle = placeholder.color;
      context.globalAlpha = Number(placeholder.opacity);
      context.fillRect(0, 0, 1, 1);
      const foreground = luminance();
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
    await capture(page, info, "Texto de ayuda del buscador de asesorados");
    expect(contrast, `Contraste medido: ${contrast.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    await info.attach("Contraste del texto de ayuda", {
      body: `${contrast.toFixed(2)}:1`,
      contentType: "text/plain",
    });
    await search.fill(asesorado.name);
    await expect(main(page).getByText("Buscar asesorados", { exact: true })).toBeVisible();
  });

  test("admin: el chat identifica al destinatario al escribirle", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await page.goto(`/admin/mensajes?cliente=${asesorado.id}`);
    const composer = main(page).getByRole("textbox");
    await expect(composer).toBeVisible();
    await capture(page, info, "Conversación abierta desde el panel del entrenador");
    await expect(heading(page)).toHaveText(`Conversación con ${asesorado.name}`);
    await expect(composer).toHaveAccessibleName(`Mensaje para ${asesorado.name}`);
  });

  test("asesorado: la búsqueda reconoce Alimentación sin tilde", async ({
    page, asesorado,
  }, info) => {
    test.skip(info.project.name !== "desktop", "La búsqueda global solo se muestra en escritorio ancho.");
    await signIn(page, asesorado, "/app");
    const search = page.getByRole("textbox", { name: "Buscar sección", exact: true });
    await search.fill("sección inexistente");
    await search.press("Enter");
    await expect(page).toHaveURL("/app");
    await expect(page.getByRole("status").filter({ hasText: "No encontramos secciones" })).toBeVisible();
    await search.fill("alimentacion");
    await search.press("Enter");
    await expect(page).toHaveURL("/app/alimentacion");
    await capture(page, info, "Búsqueda sin tilde tras pulsar Enter");
    await page.goto("/app");
    await search.fill("  MI   ALIMENTACIÓN  ");
    await search.press("Enter");
    await expect(page).toHaveURL("/app/alimentacion");
  });

  test("asesorado: el acceso directo de chat identifica al asistente IA", async ({
    page, asesorado,
  }, info) => {
    test.skip(info.project.name !== "mobile", "El acceso directo se usa en móvil.");
    await signIn(page, asesorado, "/app");
    const quickNav = page.getByRole("navigation", { name: "Accesos rápidos" });
    const ai = quickNav.locator('a[href="/app/chat"]');
    await capture(page, info, "Accesos rápidos del asesorado");
    await expect.soft(ai).toHaveAccessibleName(/IA|asistente/i, { timeout: 500 });
    await ai.click();
    await expect(page).toHaveURL("/app/chat");
    await expect(heading(page)).toHaveText("Asistente IA de Jhon");
    await capture(page, info, "Destino del acceso rápido Asistente IA");
    await quickNav.getByRole("button", { name: "Más", exact: true }).click();
    await page.getByRole("link", { name: "Mensajes con tu entrenador", exact: true }).click();
    await expect(page).toHaveURL("/app/mensajes");
    await expect(heading(page)).toHaveText("Conversación con Jhon");
  });

  test("asesorado: editar el avance conserva un entrenamiento finalizado", async ({
    page, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    await expect(main(page).getByText(/^1 ejercicio ·/)).toBeVisible();
    const olderTab = await page.context().newPage();
    await olderTab.goto("/app/entrenamiento");
    await expect(olderTab.getByLabel("¿Cómo te fue hoy?")).toHaveValue("");
    const completed = main(page).getByText("Completado", { exact: true });
    await page.getByRole("button", { name: "Finalizar entrenamiento" }).click();
    await expect(completed).toBeVisible();
    await capture(page, info, "Entrenamiento completado");
    await page.getByLabel("¿Cómo te fue hoy?").fill("Corrijo la nota de la sesión.");
    const save = page.getByRole("button", { name: "Guardar avance" });
    await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/app/entrenamiento"),
      save.click(),
    ]);
    await expect(save).toBeEnabled();
    await expect(main(page).getByRole("status").filter({ hasText: "Registro guardado." })).toBeVisible();
    await expect(completed).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("¿Cómo te fue hoy?")).toHaveValue("Corrijo la nota de la sesión.");
    await capture(page, info, "Entrenamiento después de guardar la corrección");
    await expect(completed).toBeVisible();

    await olderTab.getByLabel("¿Cómo te fue hoy?").fill("Nota desde otra pestaña.");
    await olderTab.getByRole("button", { name: "Guardar avance" }).click();
    await expect(main(olderTab).getByRole("alert")).toContainText("La sesión cambió en otra pestaña.");
    await expect(olderTab.getByLabel("¿Cómo te fue hoy?")).toHaveValue("Nota desde otra pestaña.");
    await page.reload();
    await expect(page.getByLabel("¿Cómo te fue hoy?")).toHaveValue("Corrijo la nota de la sesión.");
    await expect(completed).toBeVisible();
  });
});
