import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { dayInZone } from "../../src/lib/domain";
import { exerciseName, mealName, seedCalendar, seedPlan, testZone } from "./seed";
import { closeDialog, imageFile, main, navigate, signIn, test } from "./support";

async function capture(element: Locator, info: TestInfo, name: string) {
  await info.attach(name, {
    body: await element.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
}

function card(page: Page, title: string) {
  return main(page).getByRole("article").filter({ hasText: title });
}

test.describe("segunda ronda de QA", { tag: "@exploratoria" }, () => {
  test("ambos: el pago vencido mantiene visible el rechazo del comprobante", async ({
    page, browser, coach, asesorado,
  }, info) => {
    const title = "Mensualidad vencida QA";
    const reason = "El comprobante corresponde a otro cobro.";
    await signIn(page, coach, "/admin");
    await navigate(page, "Pagos", "/admin/pagos");
    await main(page).getByRole("button", { name: "Registrar cobro" }).click();
    const charge = page.getByRole("dialog", { name: "Registrar cobro" });
    await charge.getByLabel("Asesorado").selectOption(asesorado.id);
    await charge.getByLabel("Concepto").fill(title);
    await charge.getByLabel("Importe (COP)").fill("95000");
    await charge.getByLabel("Vencimiento").fill(dayInZone(testZone, new Date(Date.now() - 86_400_000)));
    await charge.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(charge.getByRole("status")).toHaveText("Registro guardado.");
    await closeDialog(page);
    const adminCard = card(page, title);
    await expect(adminCard.getByText("Vencido", { exact: true })).toBeVisible();

    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await navigate(clientPage, "Mis pagos", "/app/pagos");
      const clientCard = card(clientPage, title);
      await clientCard.getByRole("button", { name: "Adjuntar comprobante" }).click();
      const upload = clientPage.getByRole("dialog", { name: "Adjuntar comprobante" });
      await upload.locator('input[type="file"]').setInputFiles(imageFile);
      await upload.getByRole("button", { name: "Subir archivo" }).click();
      await expect(upload.getByRole("status")).toHaveText("Archivo guardado.");
      await closeDialog(clientPage);
      await expect(clientCard.getByText("En revisión", { exact: true })).toBeVisible();

      await page.reload();
      await adminCard.getByRole("button", { name: "Revisar pago" }).click();
      const review = page.getByRole("dialog", { name: "Revisar pago" });
      await review.getByLabel("Estado").selectOption("rejected");
      await review.getByLabel("Respuesta o instrucciones").fill(reason);
      await review.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(review.getByRole("status")).toHaveText("Revisión guardada.");
      await closeDialog(page);
      await page.reload();
      await clientPage.reload();
      await expect(clientCard.getByText(reason, { exact: true })).toBeVisible();
      await expect(adminCard.getByText(reason, { exact: true })).toBeVisible();
      await capture(adminCard, info, "Cobro rechazado visto por admin");
      await capture(clientCard, info, "Cobro rechazado visto por asesorado");
      await adminCard.getByRole("button", { name: "Revisar pago" }).click();
      await expect(review.getByLabel("Estado")).toHaveValue("rejected");
      await closeDialog(page);
      for (const payment of [adminCard, clientCard]) {
        await expect(payment.getByText("Comprobante rechazado", { exact: true })).toBeVisible();
        await expect(payment.getByText("Vencido", { exact: true })).toBeVisible();
      }
    } finally {
      await clientPage.close();
    }
  });

  for (const plan of [
    {
      kind: "training", label: "Mi entrenamiento", path: "/app/entrenamiento",
      title: exerciseName, action: "Guardar avance",
    },
    {
      kind: "nutrition", label: "Mi alimentación", path: "/app/alimentacion",
      title: mealName, action: "Marcar como realizada",
    },
  ] as const) {
    test(`asesorado: las acciones de ${plan.label} distinguen una fecha futura`, async ({
      page, coach, asesorado,
    }, info) => {
      await seedPlan(coach, asesorado, plan.kind);
      await signIn(page, asesorado, "/app");
      await navigate(page, plan.label, plan.path);
      const previousDate = await page.locator(".week-days .active").innerText();
      await main(page).getByRole("button", { name: "Semana siguiente" }).click();
      await expect(page.locator(".week-days .active")).not.toHaveText(previousDate);
      await expect(main(page).getByRole("heading", { name: plan.title })).toBeVisible();
      const action = main(page).getByRole("button", { name: plan.action, exact: true });
      await expect(action).toBeHidden();
      const consultation = main(page).getByRole("status").filter({ hasText: "Modo consulta" });
      await expect(consultation).toContainText("El registro se habilita el");
      if (plan.kind === "training") {
        await expect(page.getByLabel(`${exerciseName}, serie 1, peso en kg`)).not.toBeEditable();
        await expect(page.getByLabel("¿Cómo te fue hoy?")).not.toBeEditable();
      }
      await capture(consultation, info, "Aviso de consulta para una fecha futura");
      await main(page).getByRole("button", { name: "Semana anterior" }).click();
      await expect(action).toBeEnabled();
    });
  }

  test("asesorado: cambiar de semana conserva lo escrito en la sesión del día", async ({
    page, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    const weight = main(page).getByLabel(`${exerciseName}, serie 1, peso en kg`);
    const notes = main(page).getByLabel("¿Cómo te fue hoy?");
    const notesText = "Borrador QA: tres series con buena técnica.";
    await weight.fill("42.5");
    await notes.fill(notesText);
    await capture(notes, info, "Nota del borrador antes de consultar otra semana");
    await main(page).getByRole("button", { name: "Semana siguiente" }).click();
    await expect(notes).toHaveValue("");
    await main(page).getByRole("button", { name: "Semana anterior" }).click();
    await capture(notes, info, "Nota al volver a la sesión original");
    await expect.soft(weight).toHaveValue("42.5", { timeout: 1_000 });
    await expect(notes).toHaveValue(notesText, { timeout: 1_000 });
  });

  test("asesorado: guardar solo una nota en otra pestaña conserva las cargas registradas", async ({
    page, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    const olderTab = await page.context().newPage();
    try {
      await olderTab.goto("/app/entrenamiento");
      const weightLabel = `${exerciseName}, serie 1, peso en kg`;
      const repsLabel = `${exerciseName}, serie 1, repeticiones`;
      await expect(main(olderTab).getByLabel(weightLabel)).toHaveValue("");
      const weight = main(page).getByLabel(weightLabel);
      const reps = main(page).getByLabel(repsLabel);
      await weight.fill("52.5");
      await reps.fill("11");
      await main(page).getByRole("button", { name: "Finalizar entrenamiento" }).click();
      const completed = main(page).getByText("Completado", { exact: true });
      await expect(completed).toBeVisible();
      await page.reload();
      await expect(weight).toHaveValue("52.5");
      await expect(reps).toHaveValue("11");
      await capture(card(page, exerciseName), info, "Series guardadas antes de actualizar la nota");

      const note = "Solo actualizo la nota desde la otra pestaña.";
      await main(olderTab).getByLabel("¿Cómo te fue hoy?").fill(note);
      await main(olderTab).getByRole("button", { name: "Guardar avance" }).click();
      await expect(main(olderTab).getByText("Registro guardado.", { exact: true })).toBeVisible();
      await page.reload();
      await expect(main(page).getByLabel("¿Cómo te fue hoy?")).toHaveValue(note);
      await expect(completed).toBeVisible();
      await capture(card(page, exerciseName), info, "Series después de actualizar solo la nota");
      await expect.soft(weight).toHaveValue("52.5", { timeout: 1_000 });
      await expect(reps).toHaveValue("11", { timeout: 1_000 });

      const olderWeight = main(olderTab).getByLabel(weightLabel);
      await expect(olderWeight).toHaveValue("52.5");
      await weight.fill("57.5");
      await main(page).getByRole("button", { name: "Guardar avance" }).click();
      await expect(main(page).getByText("Registro guardado.", { exact: true })).toBeVisible();

      await olderWeight.fill("45");
      await main(olderTab).getByRole("button", { name: "Guardar avance" }).click();
      await expect(main(olderTab).getByRole("alert")).toContainText("La sesión cambió en otra pestaña.");
      await expect(olderWeight).toHaveValue("45");
      await page.reload();
      await expect(weight).toHaveValue("57.5");
      await expect(reps).toHaveValue("11");
      await expect(main(page).getByLabel("¿Cómo te fue hoy?")).toHaveValue(note);
      await expect(completed).toBeVisible();

      await main(olderTab).getByRole("button", { name: "Descartar borrador y ver el registro guardado" }).click();
      await expect(olderWeight).toHaveValue("57.5");
    } finally {
      await olderTab.close();
    }
  });

  test("admin: la búsqueda por nombre encuentra a un asesorado aunque se omitan las tildes", async ({
    page, coach, asesorado,
  }, info) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    const search = main(page).getByRole("textbox", { name: "Buscar asesorados", exact: true });
    const result = main(page).getByRole("row").filter({ hasText: asesorado.email });
    await search.fill(asesorado.name);
    await expect(result).toBeVisible();
    await search.fill(asesorado.name.normalize("NFD").replace(/\p{M}/gu, ""));
    const noResults = main(page).getByRole("heading", { name: "No encontramos coincidencias" });
    if (await noResults.isVisible()) await capture(main(page).locator(".list-toolbar"), info, "Filtro de asesorados sin tildes");
    await expect(result).toBeVisible({ timeout: 1_000 });
  });

  test("asesorado: el día seleccionado del calendario se expone a tecnología asistiva", async ({
    page, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    const week = main(page).locator(".week-days");
    const selected = week.locator(".active");
    const today = week.locator('[aria-current="date"]');
    await expect(today).toHaveAttribute("aria-pressed", "true");
    const previousDay = await selected.innerText();
    await week.locator("button:not(.active)").first().click();
    await expect(selected).not.toHaveText(previousDay);
    await info.attach("Árbol de accesibilidad de la semana", {
      body: await week.ariaSnapshot(),
      contentType: "text/plain",
    });
    await capture(week, info, "Día seleccionado en el calendario");
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(week.getByRole("button", { pressed: true })).toHaveCount(1);
    await expect(today).toHaveAttribute("aria-pressed", "false");
  });

  test("ambos: el asesorado abre una solicitud y recibe la resolución", async ({
    page, browser, coach, asesorado,
  }) => {
    const title = "Duda sobre mi plan QA";
    const resolution = "El plan ya está disponible en tu portal.";
    await signIn(page, asesorado, "/app");
    await navigate(page, "Soporte", "/app/soporte");
    await main(page).getByRole("button", { name: "Crear solicitud" }).click();
    const form = page.getByRole("dialog", { name: "Crear solicitud" });
    await form.getByLabel("Asunto").fill(title);
    await form.getByLabel("¿Cómo podemos ayudarte?").fill("¿Dónde consulto el plan actualizado?");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(form.getByRole("status")).toHaveText("Registro guardado.");
    await closeDialog(page);
    const ticket = card(page, title);
    await expect(ticket.getByText("Abierto", { exact: true })).toBeVisible();

    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await navigate(coachPage, "Soporte", "/admin/soporte");
      const inbox = card(coachPage, title);
      await inbox.getByLabel("Respuesta").fill(resolution);
      await inbox.getByLabel("Estado").selectOption("closed");
      await inbox.getByRole("button", { name: "Responder solicitud" }).click();
      await expect(inbox.getByRole("status")).toHaveText("Revisión guardada.");
      await page.reload();
      await expect(ticket.getByText("Resuelto", { exact: true })).toBeVisible();
      await expect(ticket.getByText(resolution, { exact: true })).toBeVisible();
    } finally {
      await coachPage.close();
    }
  });

  test("ambos: reserva, cambio de horario y cancelación aparecen en Agenda", async ({
    page, browser, coach, asesorado,
  }) => {
    const details = "Videollamada QA";
    await seedCalendar(coach, details);
    await signIn(page, asesorado, "/app");
    await navigate(page, "Agenda", "/app/agenda");
    await main(page).getByRole("button", { name: "Ver horarios disponibles" }).click();
    const time = main(page).getByLabel("Hora de Bogotá");
    const initial = await time.inputValue();
    await main(page).getByRole("button", { name: "Confirmar reserva" }).click();
    const meeting = card(page, details);
    await expect(meeting.getByText("Confirmada", { exact: true })).toBeVisible();
    await meeting.getByRole("button", { name: "Reprogramar", exact: true }).click();
    await meeting.getByRole("button", { name: "Ver horarios disponibles" }).click();
    const next = await meeting.getByLabel("Hora de Bogotá").inputValue();
    expect(next).not.toBe(initial);
    await meeting.getByRole("button", { name: "Confirmar nuevo horario" }).click();
    const formatted = new Intl.DateTimeFormat("es-CO", {
      timeZone: testZone, dateStyle: "medium", timeStyle: "short",
    }).format(Number(next));
    await expect(meeting).toContainText(formatted);
    await expect(meeting.getByText("Confirmada", { exact: true })).toBeVisible();

    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await navigate(coachPage, "Agenda", "/admin/agenda");
      const trainerMeeting = card(coachPage, details);
      await expect(trainerMeeting).toContainText(formatted);
      await expect(trainerMeeting).toContainText(asesorado.name);

      await meeting.getByRole("button", { name: "Cancelar llamada" }).click();
      await page.getByRole("dialog", { name: "Cancelar llamada" })
        .getByRole("button", { name: "Confirmar cancelación" }).click();
      await expect(meeting.getByText("Cancelada", { exact: true })).toBeVisible();
      await coachPage.reload();
      await expect(trainerMeeting.getByText("Cancelada", { exact: true })).toBeVisible();
    } finally {
      await coachPage.close();
    }
  });

  test("asesorado: favorito y visto se conservan aunque se marquen seguidos", async ({
    page, browser, coach, asesorado,
  }, info) => {
    const title = "Técnica de sentadilla QA";
    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await navigate(coachPage, "Academia", "/admin/academia");
      await main(coachPage).getByRole("button", { name: "Publicar contenido" }).click();
      const editor = coachPage.getByRole("dialog", { name: "Publicar contenido" });
      await editor.getByLabel("Título").fill(title);
      await editor.getByLabel("Descripción del contenido").fill("Recurso de prueba.");
      await editor.getByRole("checkbox", { name: "Publicado y aprobado por Jhon" }).check();
      await editor.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(editor.getByRole("status")).toHaveText("Contenido guardado.");
    } finally {
      await coachPage.close();
    }

    await signIn(page, asesorado, "/app");
    await navigate(page, "Charlas y academia", "/app/academia");
    const open = card(page, title).getByRole("button", { name: title });
    await open.click();
    const lesson = page.getByRole("dialog", { name: title });
    const favorite = lesson.getByRole("button", { name: "Guardar favorito" });
    const watched = lesson.getByRole("button", { name: "Marcar como visto" });
    let release = () => {};
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/app/academia", async (route) => {
      if (route.request().method() === "POST") await waiting;
      await route.continue();
    });
    try {
      await favorite.click();
      await expect(favorite).toBeDisabled();
      await expect(watched).toBeEnabled();
      await watched.click();
    } finally {
      release();
    }
    await expect(lesson.getByRole("button", { name: "Visto · desmarcar" })).toBeVisible();
    await page.reload();
    await open.click();
    await expect(lesson.getByRole("button", { name: "Visto · desmarcar" })).toBeVisible();
    await capture(lesson, info, "Estado del recurso después de guardar y recargar");
    await expect(lesson.getByRole("button", { name: "Quitar favorito" })).toBeVisible({ timeout: 1_000 });
  });
});
