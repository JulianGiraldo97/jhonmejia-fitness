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
      await expect.soft(button).toHaveAccessibleName(/Entrando|Iniciando sesión/i, { timeout: 500 });
    } finally {
      release();
    }
    await expect(main(page).getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
    await capture(page, info, "Formulario tras un error de credenciales");
    await expect(main(page).getByLabel("Correo electrónico")).toHaveValue(coach.email, { timeout: 1_000 });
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
      await skipLink.focus();
      await expect(skipLink).toBeFocused();
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const element = document.activeElement;
        return {
          text: element?.getAttribute("aria-label") || element?.textContent,
          right: element?.getBoundingClientRect().right,
          insideSidebar: Boolean(element?.closest(".sidebar")),
        };
      });
      expect.soft(focus.insideSidebar, JSON.stringify(focus)).toBe(false);
      await capture(page, info, "Foco con el menú cerrado a 320 px");

      await page.getByRole("button", { name: "Abrir menú" }).click();
      const close = page.getByRole("button", { name: "Cerrar menú", exact: true });
      await expect(close).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect.soft(close, "Escape debe cerrar el menú").not.toBeInViewport({ timeout: 1_000 });
      await capture(page, info, "Menú móvil tras Escape");
    });
  }

  test("admin: distingue una lista vacía de un filtro sin resultados", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    await expect(main(page).getByRole("table")).toContainText(asesorado.name);
    await main(page).getByLabel("Filtrar por estado").selectOption("paused");
    await expect(main(page).getByRole("table")).toHaveCount(0);
    await capture(page, info, "Filtro Pausado con un asesorado Activo");
    await expect(main(page).getByText("Tu equipo comienza aquí")).toHaveCount(0, { timeout: 1_000 });
  });

  test("admin: el listado móvil muestra el estado a primera vista", async ({
    page, coach, asesorado,
  }, info) => {
    test.skip(info.project.name !== "mobile", "Caso de lectura a 390 px.");
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    const row = main(page).getByRole("row").filter({ hasText: asesorado.email });
    const state = row.getByRole("cell", { name: "Activo", exact: true });
    const edges = await state.evaluate((element) => ({
      statusRight: element.getBoundingClientRect().right,
      containerRight: element.closest(".table-scroll")?.getBoundingClientRect().right ?? innerWidth,
    }));
    await capture(page, info, "Estado fuera de la vista inicial del listado móvil");
    expect(edges.statusRight, JSON.stringify(edges)).toBeLessThanOrEqual(edges.containerRight);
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
  });

  test("admin: el chat identifica al destinatario al escribirle", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await page.goto(`/admin/mensajes?cliente=${asesorado.id}`);
    const composer = main(page).getByRole("textbox");
    await expect(composer).toBeVisible();
    await capture(page, info, "Conversación abierta desde el panel del entrenador");
    await expect.soft(heading(page)).toHaveText(new RegExp(asesorado.name), { timeout: 500 });
    await expect(composer).toHaveAccessibleName(new RegExp(asesorado.name), { timeout: 500 });
  });

  test("asesorado: la búsqueda reconoce Alimentación sin tilde", async ({
    page, asesorado,
  }, info) => {
    test.skip(info.project.name !== "desktop", "La búsqueda global solo se muestra en escritorio ancho.");
    await signIn(page, asesorado, "/app");
    const search = page.getByRole("textbox", { name: "Buscar sección", exact: true });
    await search.fill("alimentacion");
    await search.press("Enter");
    await expect.soft(page).toHaveURL("/app/alimentacion", { timeout: 1_000 });
    await capture(page, info, "Búsqueda sin tilde tras pulsar Enter");
    if (new URL(page.url()).pathname === "/app") {
      await search.fill("alimentación");
      await search.press("Enter");
      await expect(page).toHaveURL("/app/alimentacion");
    }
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
    await capture(page, info, "Destino del acceso rápido Chat");
  });

  test("asesorado: editar el avance conserva un entrenamiento finalizado", async ({
    page, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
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
    await page.reload();
    await expect(page.getByLabel("¿Cómo te fue hoy?")).toHaveValue("Corrijo la nota de la sesión.");
    await capture(page, info, "Entrenamiento después de guardar la corrección");
    await expect(completed).toBeVisible({ timeout: 1_000 });
  });
});
