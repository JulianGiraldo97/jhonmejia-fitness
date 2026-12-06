import { expect } from "@playwright/test";
import { exerciseName, mealName, seedPlan } from "./seed";
import {
  closeDialog,
  heading,
  imageFile,
  loginPath,
  main,
  navigate,
  signIn,
  signOut,
  test,
} from "./support";

test.describe("asesorado", { tag: "@flujo" }, () => {
  test("inicia sesión, navega por su espacio y cierra sesión", async ({ page, asesorado }) => {
    await page.goto("/app/entrenamiento");
    await expect(page).toHaveURL(loginPath);
    await signIn(page, asesorado, "/app");
    await expect(heading(page)).toContainText(/VAMOS POR MÁS/i);
    await page.goto("/admin/asesorados");
    await expect(page).toHaveURL("/app");
    await navigate(page, "Mi perfil", "/app/perfil");
    await expect(heading(page)).toHaveText("Mi perfil");
    await expect(main(page).getByLabel("Nombre completo")).toHaveValue(asesorado.name);
    await navigate(page, "Agenda", "/app/agenda");
    await expect(heading(page)).toHaveText("Agenda");
    await signOut(page, "/app/agenda");
  });

  test("registra cargas y finaliza el entrenamiento con persistencia", async ({
    page, coach, asesorado,
  }) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    await expect(heading(page)).toHaveText("Mi entrenamiento");
    await expect(main(page).getByRole("heading", { name: exerciseName })).toBeVisible();

    await page.getByRole("button", { name: "Iniciar descanso", exact: true }).click();
    await page.getByRole("button", { name: "Pausar descanso" }).click();
    await expect(page.getByRole("button", { name: "Iniciar descanso", exact: true })).toBeVisible();
    const weight = page.getByLabel(`${exerciseName}, serie 1, peso en kg`);
    const repetitions = page.getByLabel(`${exerciseName}, serie 1, repeticiones`);
    const notes = page.getByLabel("¿Cómo te fue hoy?");
    await weight.fill("42.5");
    await repetitions.fill("10");
    await notes.fill("Sesión QA: técnica controlada.");
    await page.getByRole("button", { name: "Guardar avance" }).click();
    await expect(main(page).getByRole("status").filter({ hasText: "Registro guardado." })).toBeVisible();
    await page.reload();
    await expect(weight).toHaveValue("42.5");
    await expect(repetitions).toHaveValue("10");
    await expect(notes).toHaveValue("Sesión QA: técnica controlada.");

    await page.getByRole("button", { name: "Finalizar entrenamiento" }).click();
    await expect(main(page).getByText("Completado", { exact: true })).toBeVisible();
    await page.reload();
    await expect(main(page).getByText("Completado", { exact: true })).toBeVisible();
    await expect(weight).toHaveValue("42.5");
  });

  test("consulta macros y marca y desmarca una comida", async ({ page, coach, asesorado }) => {
    await seedPlan(coach, asesorado, "nutrition");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi alimentación", "/app/alimentacion");
    const meal = main(page).getByRole("article").filter({
      has: page.getByRole("heading", { name: mealName, exact: true }),
    });
    await expect(meal).toContainText("420 kcal");
    const mark = meal.getByRole("button", { name: "Marcar como realizada" });
    const unmark = meal.getByRole("button", { name: "Comida registrada · desmarcar" });
    await mark.click();
    await expect(unmark).toBeVisible();
    await page.reload();
    await expect(unmark).toBeVisible();
    await unmark.click();
    await expect(mark).toBeVisible();
    await page.reload();
    await expect(mark).toBeVisible();
  });

  test("guarda la ficha mensual y recupera la foto privada tras recargar", async ({
    page, asesorado,
  }) => {
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi progreso", "/app/progreso");
    const weight = main(page).getByLabel("Peso (kg)");
    await weight.fill("82.5");
    await main(page).getByLabel("Cintura (cm)").fill("78.5");
    await main(page).getByLabel("Resultados y notas del mes").fill("Datos mensuales QA.");
    await main(page).getByRole("button", { name: "Guardar ficha mensual" }).click();
    await expect(main(page).getByRole("status").filter({ hasText: "Ficha mensual guardada." })).toBeVisible();
    await page.getByRole("button", { name: "Subir foto del mes" }).click();
    const upload = page.getByRole("dialog", { name: "Subir foto del mes" });
    await upload.getByLabel("Vista").selectOption("side");
    await upload.locator('input[type="file"]').setInputFiles(imageFile);
    await upload.getByRole("button", { name: "Subir archivo" }).click();
    await expect(upload.getByRole("status")).toHaveText("Foto mensual guardada.");
    await closeDialog(page);

    await page.reload();
    await expect(weight).toHaveValue("82.5");
    await expect(main(page).getByLabel("Cintura (cm)")).toHaveValue("78.5");
    await main(page).locator("summary").filter({ hasText: "82.5 kg" }).click();
    await expect(main(page).getByRole("group").getByText("Datos mensuales QA.", { exact: true }))
      .toBeVisible();
    const photo = main(page).getByRole("link", { name: "Ver perfil", exact: true });
    await expect(photo).toBeVisible();
    const href = await photo.getAttribute("href");
    expect(href).toMatch(/^\/api\/files\//);
    const response = await page.request.get(href!);
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["content-type"]).toContain("image/webp");
  });

  test("envía la revisión semanal y recibe la respuesta del entrenador", async ({
    page, browser, coach, asesorado,
  }) => {
    const comments = "Revisión QA: completé las sesiones.";
    const response = "Respuesta QA: mantén las cargas esta semana.";
    await signIn(page, asesorado, "/app");
    await navigate(page, "Seguimiento", "/app/seguimiento");
    await main(page).getByRole("button", { name: "Mi revisión semanal" }).click();
    const entry = page.getByRole("dialog", { name: "Mi revisión semanal" });
    await entry.getByLabel("Energía (1 a 5)").selectOption("4");
    await entry.getByLabel("Horas de sueño promedio").fill("7.5");
    await entry.getByLabel("Cumplimiento, dificultades, molestias y dudas para Jhon").fill(comments);
    await entry.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(entry.getByRole("status")).toHaveText("Registro guardado.");
    await closeDialog(page);
    const review = main(page).getByRole("article").filter({ hasText: comments });
    await expect(review.getByText("Por revisar")).toBeVisible();

    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await navigate(coachPage, "Seguimiento", "/admin/seguimiento");
      const card = main(coachPage).getByRole("article").filter({ hasText: comments });
      await expect(card).toContainText("4/5");
      await expect(card).toContainText("7.5 h");
      await card.getByRole("button", { name: "Responder revisión" }).click();
      const dialog = coachPage.getByRole("dialog", { name: "Responder revisión" });
      await dialog.getByLabel("Respuesta de Jhon").fill(response);
      await dialog.getByRole("button", { name: "Guardar revisión" }).click();
      await expect(dialog.getByRole("status")).toHaveText("Revisión guardada.");
      await page.reload();
      await expect(review.getByText("Revisado", { exact: true })).toBeVisible();
      await expect(review.getByText(response, { exact: true })).toBeVisible();
    } finally {
      await coachPage.close();
    }
  });

  test("intercambia mensajes con el entrenador y conserva la conversación", async ({
    page, browser, coach, asesorado,
  }) => {
    const question = "Mensaje QA: ¿revisamos mi rutina?";
    const answer = "Mensaje QA: revisemos las cargas.";
    await signIn(page, asesorado, "/app");
    await navigate(
      page,
      await page.getByRole("button", { name: "Abrir menú", exact: true }).isVisible()
        ? "Mensajes con tu entrenador"
        : "Mensajes",
      "/app/mensajes",
    );

    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await navigate(coachPage, "Mensajes", "/admin/mensajes");
      await main(coachPage).getByRole("link", { name: new RegExp(asesorado.name) }).click();
      await expect(coachPage).toHaveURL(`/admin/mensajes?cliente=${asesorado.id}`);
      await expect(main(coachPage).getByRole("button", { name: "Enviar mensaje" })).toBeVisible();

      await page.getByLabel("Mensaje para Jhon").fill(question);
      await page.getByRole("button", { name: "Enviar mensaje" }).click();
      await expect(main(page).getByText(question, { exact: true })).toBeVisible();
      await expect(main(coachPage).getByText(question, { exact: true })).toBeVisible({ timeout: 15_000 });
      await main(coachPage).getByRole("textbox").fill(answer);
      await coachPage.getByRole("button", { name: "Enviar mensaje" }).click();
      await expect(main(page).getByText(answer, { exact: true })).toBeVisible({ timeout: 15_000 });
      await page.reload();
      await expect(main(page).getByText(question, { exact: true })).toBeVisible();
      await expect(main(page).getByText(answer, { exact: true })).toBeVisible();
    } finally {
      await coachPage.close();
    }
  });
});
