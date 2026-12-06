import { expect } from "@playwright/test";
import { dayInZone } from "../../src/lib/domain";
import { credentials, testZone } from "./seed";
import {
  closeDialog,
  heading,
  imageFile,
  loginPath,
  main,
  navigate,
  signIn,
  signOut,
  submitLogin,
  test,
} from "./support";

test.describe("admin", { tag: "@flujo" }, () => {
  test("valida las credenciales, navega y cierra sesión", async ({ page, coach }) => {
    await page.goto("/admin/asesorados");
    await expect(page).toHaveURL(loginPath);
    await submitLogin(page, { ...coach, password: "contraseña incorrecta" });
    await expect(main(page).getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
    await expect(page).toHaveURL("/login");

    await submitLogin(page, coach);
    await expect(page).toHaveURL("/admin");
    await expect(heading(page)).toBeVisible();
    const cookie = (await page.context().cookies()).find((item) => item.name === "fitness_session");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    await page.goto("/superadmin");
    await expect(page).toHaveURL("/admin");

    await navigate(page, "Asesorados", "/admin/asesorados");
    await expect(heading(page)).toHaveText("Tu equipo de asesorados");
    await signOut(page, "/admin/asesorados");
  });

  test("invita, verifica la activación y encuentra al asesorado por estado", async ({
    page, browser, coach, baseURL,
  }, info) => {
    const invited = credentials("invitado");
    const name = "Ana Torres QA";
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    await page.getByRole("button", { name: "Invitar asesorado", exact: true }).click();
    const invitation = page.getByRole("dialog", { name: "Invitar asesorado" });
    await invitation.getByLabel("Nombre completo").fill(name);
    await invitation.getByLabel("Correo electrónico").fill(invited.email);
    await invitation.getByRole("button", { name: "Crear invitación" }).click();
    await expect(invitation.getByRole("status")).toContainText("Invitación creada");
    const link = await invitation.getByLabel("Enlace privado de invitación").inputValue();
    expect(new URL(link).origin).toBe(baseURL);
    await closeDialog(page);
    const row = main(page).getByRole("row").filter({ hasText: invited.email });
    await expect(row).toContainText("Invitado");

    const clientPage = await browser.newPage();
    try {
      await clientPage.goto(link);
      await expect(clientPage).toHaveURL("/activar");
      await clientPage.getByLabel("Nueva contraseña").fill(invited.password);
      await clientPage.getByLabel("Confirmar contraseña").fill("otra contraseña");
      await clientPage.getByRole("button", { name: "Activar mi acceso" }).click();
      await expect(main(clientPage).getByRole("alert")).toHaveText("Las contraseñas no coinciden.");
      await expect(clientPage.getByLabel("Nueva contraseña")).toHaveValue(invited.password);
      await expect(clientPage.getByLabel("Confirmar contraseña")).toBeFocused();
      await expect(clientPage.getByLabel("Confirmar contraseña")).toHaveValue("otra contraseña");
      await info.attach("Validación de contraseñas en la activación", {
        body: await clientPage.screenshot(),
        contentType: "image/png",
      });
      await clientPage.getByLabel("Confirmar contraseña").fill(invited.password);
      await clientPage.getByRole("button", { name: "Activar mi acceso" }).click();
      await expect(clientPage.getByRole("status")).toHaveText("Tu cuenta está lista. Ya puedes entrar.");
      await clientPage.getByRole("link", { name: "Ir al inicio de sesión" }).click();
      await submitLogin(clientPage, invited);
      await expect(clientPage).toHaveURL("/app");
    } finally {
      await clientPage.close();
    }

    await page.reload();
    const search = main(page).getByRole("textbox", { name: "Buscar asesorados" });
    await search.fill("sin coincidencias");
    await expect(main(page).getByText("No encontramos coincidencias")).toBeVisible();
    await search.fill(invited.email);
    await main(page).getByLabel("Filtrar por estado").selectOption("active");
    await expect(row).toContainText("Activo");
    await row.getByRole("link", { name: `Ver ficha de ${name}` }).click();
    await expect(heading(page)).toHaveText(name);
  });

  test("guarda un horario de atención y lo recupera en Agenda", async ({ page, coach }) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Agenda", "/admin/agenda");
    const details = main(page).getByLabel("Medio o enlace de llamada");
    const monday = page.getByRole("checkbox", { name: "Lunes", exact: true });
    const mondayRow = main(page).locator(".agenda-hours-row").filter({ has: monday });
    await details.fill("Videollamada de prueba");
    await monday.check();
    await mondayRow.getByLabel("Desde").fill("09:00");
    await mondayRow.getByLabel("Hasta").fill("11:30");
    await main(page).getByRole("button", { name: "Guardar disponibilidad" }).click();
    await expect(main(page).getByRole("status")).toHaveText("Horario de atención guardado.");
    await page.reload();
    await expect(details).toHaveValue("Videollamada de prueba");
    await expect(monday).toBeChecked();
    await expect(mondayRow.getByLabel("Desde")).toHaveValue("09:00");
    await expect(mondayRow.getByLabel("Hasta")).toHaveValue("11:30");
  });

  test("modifica el objetivo y conserva la nota privada y el plan asignado", async ({
    page, browser, coach, asesorado,
  }) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Asesorados", "/admin/asesorados");
    await main(page).getByRole("link", { name: `Ver ficha de ${asesorado.name}` }).click();
    await expect(heading(page)).toHaveText(asesorado.name);

    const goal = "Mejorar la técnica de sentadilla";
    const profile = main(page).locator("section").filter({
      has: page.getByRole("heading", { name: "Perfil y objetivos" }),
    });
    await profile.getByLabel("Objetivo principal").fill(goal);
    await profile.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(profile.getByRole("status")).toHaveText("Cambios guardados.");
    const note = "Nota interna QA sobre la planificación";
    await page.getByLabel("Solo visible para administradores").fill(note);
    await page.getByRole("button", { name: "Añadir nota" }).click();
    await expect(main(page).getByText(note, { exact: true })).toBeVisible();

    const plan = "Plan de fuerza asignado por QA";
    const exercise = "Sentadilla goblet QA";
    await page.getByRole("button", { name: "Diseñar entrenamiento" }).click();
    const editor = page.getByRole("dialog", { name: "Diseñar entrenamiento" });
    await editor.getByLabel("Nombre del plan").fill(plan);
    await editor.getByLabel("Fecha de inicio").fill(dayInZone(testZone));
    await editor.getByLabel("Título del día").fill("Fuerza QA");
    await editor.getByRole("button", { name: "Añadir ejercicio", exact: true }).click();
    await editor.getByRole("textbox", { name: "Nombre del ejercicio" }).fill(exercise);
    await editor.getByRole("button", { name: "Copiar este día a todos" }).click();
    await editor.getByRole("button", { name: "Asignar plan" }).click();
    await expect(editor.getByRole("status")).toHaveText("Plan asignado. El historial se conserva.");
    await closeDialog(page);
    await page.reload();
    await expect(profile.getByLabel("Objetivo principal")).toHaveValue(goal);
    await expect(main(page).getByText(note, { exact: true })).toBeVisible();
    await expect(main(page).getByRole("heading", { name: plan })).toBeVisible();

    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await navigate(clientPage, "Mi entrenamiento", "/app/entrenamiento");
      await expect(main(clientPage).getByRole("heading", { name: exercise })).toBeVisible();
      await navigate(clientPage, "Mi perfil", "/app/perfil");
      await expect(main(clientPage).getByLabel("Objetivo principal")).toHaveValue(goal);
      await expect(main(clientPage).getByText(note, { exact: true })).toHaveCount(0);
    } finally {
      await clientPage.close();
    }
  });

  test("registra el cobro, revisa un comprobante y publica el pago confirmado", async ({
    page, browser, coach, asesorado,
  }) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Pagos", "/admin/pagos");
    await main(page).getByRole("button", { name: "Registrar cobro" }).click();
    const charge = page.getByRole("dialog", { name: "Registrar cobro" });
    const title = "Mensualidad QA";
    await charge.getByLabel("Asesorado").selectOption(asesorado.id);
    await charge.getByLabel("Concepto").fill(title);
    await charge.getByLabel("Importe (COP)").fill("95000");
    await charge.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(charge.getByRole("status")).toHaveText("Registro guardado.");
    await closeDialog(page);
    const adminPayment = main(page).getByRole("article").filter({ hasText: title });
    await expect(adminPayment.getByText("Pendiente", { exact: true })).toBeVisible();

    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await navigate(clientPage, "Mis pagos", "/app/pagos");
      const clientPayment = main(clientPage).getByRole("article").filter({ hasText: title });
      await clientPayment.getByRole("button", { name: "Adjuntar comprobante" }).click();
      const receipt = clientPage.getByRole("dialog", { name: "Adjuntar comprobante" });
      await receipt.locator('input[type="file"]').setInputFiles(imageFile);
      await receipt.getByRole("button", { name: "Subir archivo" }).click();
      await expect(receipt.getByRole("status")).toHaveText("Archivo guardado.");
      await closeDialog(clientPage);
      await expect(clientPayment.getByText("En revisión", { exact: true })).toBeVisible();

      await page.reload();
      await expect(adminPayment.getByText("En revisión", { exact: true })).toBeVisible();
      await adminPayment.getByRole("button", { name: "Revisar pago" }).click();
      const review = page.getByRole("dialog", { name: "Revisar pago" });
      await review.getByLabel("Estado").selectOption("paid");
      await review.getByLabel("Respuesta o instrucciones").fill("Comprobante verificado en QA.");
      await review.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(review.getByRole("status")).toHaveText("Revisión guardada.");
      await closeDialog(page);

      await clientPage.reload();
      await expect(clientPayment.getByText("Pagado", { exact: true })).toBeVisible();
      await expect(clientPayment.getByText("Comprobante verificado en QA.")).toBeVisible();
      await expect(clientPayment.getByRole("button", { name: "Adjuntar comprobante" })).toHaveCount(0);
    } finally {
      await clientPage.close();
    }
  });
});
