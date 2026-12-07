import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { dayInZone } from "../../src/lib/domain";
import { createClient, credentials, exerciseName, seedCalendar, seedPlan, testZone } from "./seed";
import { closeDialog, imageFile, main, navigate, signIn, submitLogin, test } from "./support";

const savedPlan = "Plan asignado. El historial se conserva.";

async function capture(element: Locator, info: TestInfo, title: string) {
  await info.attach(title, {
    body: await element.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
}

function article(page: Page, title: string) {
  return main(page).getByRole("article").filter({ hasText: title });
}

async function reviseTraining(page: Page, title: string) {
  await main(page).getByRole("button", { name: "Actualizar plan", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Actualizar plan" });
  await editor.getByLabel("Nombre del plan").fill(title);
  await editor.getByLabel("Inicio de la nueva versión").fill(dayInZone(testZone));
  await editor.getByRole("button", { name: "Asignar plan" }).click();
  await expect(editor.getByRole("status")).toContainText("Plan asignado.");
  const result = await editor.getByRole("status").innerText();
  await closeDialog(page);
  return result;
}

// The single ASCII text line is enough to exercise browser PDF extraction.
function textPdf(text: string) {
  const content = `BT /F1 12 Tf 30 700 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += "xref\n0 6\n0000000000 65535 f \n";
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name: "Rutina QA.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) };
}

test.describe("tercera ronda de QA", { tag: "@tercera-ronda" }, () => {
  test("asesorado: revisar el plan en el mismo día conserva el cumplimiento registrado", async ({
    page, browser, coach, asesorado,
  }, info) => {
    await seedPlan(coach, asesorado, "training");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Mi entrenamiento", "/app/entrenamiento");
    await main(page).getByLabel(`${exerciseName}, serie 1, peso en kg`).fill("55");
    await main(page).getByLabel(`${exerciseName}, serie 1, repeticiones`).fill("10");
    await main(page).getByRole("button", { name: "Finalizar entrenamiento" }).click();
    await expect(main(page).getByText("Completado", { exact: true })).toBeVisible();
    await page.goto("/app");
    const compliance = main(page).getByText(/de \d+ entrenamientos hasta hoy/);
    await expect(compliance).toHaveText(/^1 de /);
    const previousCompliance = await compliance.innerText();
    await capture(compliance, info, "Cumplimiento antes de revisar el plan");

    const coachPage = await browser.newPage();
    try {
      await signIn(coachPage, coach, "/admin");
      await coachPage.goto(`/admin/entrenamiento?cliente=${asesorado.id}`);
      const title = "Rutina QA · título revisado";
      expect(await reviseTraining(coachPage, title)).toBe(savedPlan);
      await expect(main(coachPage).locator(".section-heading")).toContainText(title);
    } finally {
      await coachPage.close();
    }

    await page.reload();
    await capture(compliance, info, "Cumplimiento después de revisar solo el título");
    await expect(compliance).toHaveText(previousCompliance);
    await navigate(page, "Mi progreso", "/app/progreso");
    const history = main(page).getByText(/Completado · Rutina de fuerza QA/);
    await expect(history).toBeVisible();
    await history.click();
    await expect(main(page).getByRole("row").filter({ hasText: exerciseName })).toContainText("55");
  });

  test("admin: copiar un día sobre otros con ejercicios pide confirmación", async ({
    page, coach,
  }, info) => {
    await signIn(page, coach, "/admin");
    await navigate(page, "Entrenamientos", "/admin/entrenamiento");
    await main(page).getByRole("button", { name: "Diseñar entrenamiento" }).click();
    const editor = page.getByRole("dialog", { name: "Diseñar entrenamiento" });
    const days = editor.getByRole("group", { name: "Día del plan" });
    const monday = days.getByRole("button", { name: /^Lun/ });
    const tuesday = days.getByRole("button", { name: /^Mar/ });
    const exercise = editor.getByRole("textbox", { name: "Nombre del ejercicio" });
    const add = editor.getByRole("button", { name: "Añadir ejercicio", exact: true });
    await editor.getByLabel("Título del día").fill("Pierna");
    await add.click();
    await exercise.fill("Sentadilla QA");
    await tuesday.click();
    await editor.getByLabel("Título del día").fill("Tren superior");
    await add.click();
    await exercise.fill("Press de banca QA");
    await monday.click();
    await editor.getByRole("button", { name: "Copiar este día a todos" }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText(/sobrescribir.*martes/i);
    await confirmation.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(confirmation).toBeHidden();
    await tuesday.click();
    await expect(exercise).toHaveValue("Press de banca QA");

    await monday.click();
    await editor.getByRole("button", { name: "Copiar este día a todos" }).click();
    await confirmation.getByRole("button", { name: "Copiar solo a días vacíos" }).click();
    await tuesday.click();
    await expect(exercise).toHaveValue("Press de banca QA");
    await days.getByRole("button", { name: /^Mié/ }).click();
    await expect(exercise).toHaveValue("Sentadilla QA");
    await monday.click();
    await editor.getByRole("button", { name: "Copiar este día a todos" }).click();
    await confirmation.getByRole("button", { name: "Sobrescribir y copiar" }).click();
    await tuesday.click();
    await expect(exercise).toHaveValue("Sentadilla QA");
    await capture(editor.locator(".editor-items"), info, "Ejercicio del martes después de confirmar");
  });

  test("asesorado: el acceso pausado explica qué sucede con credenciales válidas", async ({
    page, browser, coach, asesorado,
  }, info) => {
    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await clientPage.context().clearCookies();
      await signIn(page, coach, "/admin");
      await navigate(page, "Asesorados", "/admin/asesorados");
      await main(page).getByRole("link", { name: `Ver ficha de ${asesorado.name}` }).click();
      const status = main(page).getByRole("combobox", { name: "Estado", exact: true });
      const save = main(page).getByRole("button", { name: "Guardar cambios", exact: true });
      const badge = main(page).locator(".section-heading").locator(".badge");
      await status.selectOption("paused");
      await save.click();
      await expect(badge).toHaveText("Pausado");

      await clientPage.goto("/login");
      const notice = main(clientPage).getByRole("alert");
      await submitLogin(clientPage, { ...asesorado, password: "contraseña incorrecta" });
      await expect(notice).toHaveText("Correo o contraseña incorrectos.");
      await submitLogin(clientPage, asesorado);
      await expect(notice).toHaveText("Tu asesoría está pausada. Contacta con tu entrenador por el medio en que recibiste la invitación.");
      expect((await clientPage.context().cookies()).find((cookie) => cookie.name === "fitness_session"))
        .toBeUndefined();
      await capture(notice, info, "Mensaje al entrar con una asesoría pausada");

      await status.selectOption("active");
      await save.click();
      await expect(badge).toHaveText("Activo");
      await signIn(clientPage, asesorado, "/app");
    } finally {
      await clientPage.close();
    }
  });

  test("ambos: el comprobante de un pago confirmado queda en el historial", async ({
    page, browser, coach, asesorado,
  }, info) => {
    const title = "Mensualidad con comprobante QA";
    await signIn(page, coach, "/admin");
    await navigate(page, "Pagos", "/admin/pagos");
    await main(page).getByRole("button", { name: "Registrar cobro" }).click();
    const charge = page.getByRole("dialog", { name: "Registrar cobro" });
    await charge.getByLabel("Asesorado").selectOption(asesorado.id);
    await charge.getByLabel("Concepto").fill(title);
    await charge.getByLabel("Importe (COP)").fill("95000");
    await charge.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(charge.getByRole("status")).toHaveText("Registro guardado.");
    await closeDialog(page);
    const adminPayment = article(page, title);

    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await navigate(clientPage, "Mis pagos", "/app/pagos");
      const payment = article(clientPage, title);
      await payment.getByRole("button", { name: "Adjuntar comprobante" }).click();
      const upload = clientPage.getByRole("dialog", { name: "Adjuntar comprobante" });
      await upload.locator('input[type="file"]').setInputFiles(imageFile);
      await upload.getByRole("button", { name: "Subir archivo" }).click();
      await expect(upload.getByRole("status")).toHaveText("Archivo guardado.");
      await closeDialog(clientPage);
      const remove = payment.getByRole("button", { name: /^Eliminar .+\.webp$/i });
      await expect(remove).toBeVisible();

      await page.reload();
      const receipt = adminPayment.getByRole("link", { name: /\.webp$/i });
      await expect(receipt).toBeVisible();
      await adminPayment.getByRole("button", { name: "Revisar pago" }).click();
      const review = page.getByRole("dialog", { name: "Revisar pago" });
      await review.getByLabel("Estado").selectOption("paid");
      await review.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(review.getByRole("status")).toHaveText("Revisión guardada.");
      await closeDialog(page);
      await remove.click();
      await expect(payment.getByRole("alert")).toHaveText("El comprobante aprobado se conserva en el historial.");
      await clientPage.reload();
      await expect(payment.getByText("Pagado", { exact: true })).toBeVisible();
      const clientReceipt = payment.getByRole("link", { name: /\.webp$/i });
      await expect(clientReceipt).toBeVisible();
      await expect(remove).toBeHidden();

      await page.reload();
      await expect(adminPayment.getByText("Pagado", { exact: true })).toBeVisible();
      await expect(receipt).toBeVisible();
      expect((await page.request.get((await receipt.getAttribute("href"))!)).ok()).toBe(true);
      await adminPayment.getByRole("button", { name: "Revisar pago" }).click();
      await review.getByLabel("Estado").selectOption("rejected");
      const reason = "La transferencia se reversó después de la aprobación.";
      await review.getByLabel("Motivo de la rectificación").fill(reason);
      await review.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(review.getByRole("status")).toHaveText("Revisión guardada.");
      await closeDialog(page);
      await clientPage.reload();
      await expect(payment.getByText("Comprobante rechazado", { exact: true })).toBeVisible();
      for (const charge of [adminPayment, payment]) {
        await charge.getByText("Historial de rectificaciones", { exact: true }).click();
        await expect(charge.getByRole("listitem")).toContainText(reason);
      }
      await expect(remove).toBeHidden();
      await expect(receipt).toBeVisible();
      await expect(clientReceipt).toBeVisible();
      await capture(adminPayment, info, "Comprobante y rectificación en el historial del entrenador");
    } finally {
      await clientPage.close();
    }
  });

  test("asesorado: si se ocupa un turno, Agenda pide elegir otro", async ({
    page, browser, coach, asesorado,
  }, info) => {
    await seedCalendar(coach, "Videollamada QA");
    const other = await createClient(coach);
    await signIn(page, asesorado, "/app");
    await navigate(page, "Agenda", "/app/agenda");
    await main(page).getByRole("button", { name: "Ver horarios disponibles" }).click();
    const time = main(page).getByLabel("Hora de Bogotá");
    const slot = await time.inputValue();

    const otherPage = await browser.newPage();
    try {
      await signIn(otherPage, other, "/app");
      await navigate(otherPage, "Agenda", "/app/agenda");
      await main(otherPage).getByRole("button", { name: "Ver horarios disponibles" }).click();
      await expect(main(otherPage).getByLabel("Hora de Bogotá")).toHaveValue(slot);
      await main(otherPage).getByRole("button", { name: "Confirmar reserva" }).click();
      await expect(main(otherPage).getByText("Confirmada", { exact: true })).toBeVisible();

      await main(page).getByRole("button", { name: "Confirmar reserva" }).click();
      const alert = main(page).getByRole("alert");
      await expect(alert).toContainText(/turno|horario/i);
      await expect(time).toHaveValue("");
      await expect(time.locator(`option[value="${slot}"]`)).toHaveCount(0);
      await expect(time).toBeFocused();
      await expect(main(page).getByRole("button", { name: "Confirmar reserva" })).toBeDisabled();
      await capture(main(page).locator(".agenda-slot-picker"), info, "Alternativas después del rechazo del turno");
      await time.selectOption({ index: 1 });
      await main(page).getByRole("button", { name: "Confirmar reserva" }).click();
      await expect(main(page).getByText("Confirmada", { exact: true })).toBeVisible();
    } finally {
      await otherPage.close();
    }
  });

  test("asesorado: la fecha completa de Agenda cabe en móvil a 390 px", async ({
    page, coach, asesorado,
  }, info) => {
    test.skip(info.project.name !== "mobile", "Comprobación de diseño a 390 px.");
    await seedCalendar(coach, "Videollamada QA");
    await signIn(page, asesorado, "/app");
    await navigate(page, "Agenda", "/app/agenda");
    await main(page).getByRole("button", { name: "Ver horarios disponibles" }).click();
    const day = main(page).getByRole("combobox", { name: "Día", exact: true });
    const time = main(page).getByRole("combobox", { name: "Hora de Bogotá", exact: true });
    await expect(day).toBeVisible();
    const longestDate = await day.locator("option").evaluateAll((options) =>
      options.map((option) => ({ value: (option as HTMLOptionElement).value, label: option.textContent ?? "" }))
        .sort((a, b) => b.label.length - a.label.length)[0],
    );
    await day.selectOption(longestDate.value);
    await page.evaluate(() => document.fonts.ready);
    const measurement = await day.evaluate((select: HTMLSelectElement) => {
      const style = getComputedStyle(select);
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      return {
        text: Math.ceil(context.measureText(select.selectedOptions[0].text).width),
        space: select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24,
      };
    });
    const dayBox = (await day.boundingBox())!;
    const timeBox = (await time.boundingBox())!;
    expect(page.viewportSize()?.width).toBe(390);
    expect(dayBox.y + dayBox.height).toBeLessThan(timeBox.y);
    expect(measurement.text).toBeLessThanOrEqual(measurement.space);
    await capture(main(page).locator(".agenda-slot-fields"), info, "Fecha y hora en el selector móvil");
  });

  test("ambos: al revisar un plan en PDF se mantiene el texto publicado o se advierte que hay que publicarlo", async ({
    page, browser, coach, asesorado,
  }, info) => {
    test.setTimeout(60_000);
    const content = "Sentadilla: realiza tres series de diez repeticiones.";
    const file = textPdf(content);
    const path = `/admin/entrenamiento?cliente=${asesorado.id}`;
    await seedPlan(coach, asesorado, "training", { documentOnly: true });
    await signIn(page, coach, "/admin");
    await page.goto(path);
    await main(page).locator('input[type="file"]').setInputFiles(file);
    await main(page).getByRole("button", { name: "Subir archivo", exact: true }).click();
    await expect(main(page).getByText("Archivo guardado.", { exact: true })).toBeVisible();
    await main(page).getByText("Preparar PDF para el chat", { exact: true }).click();
    await main(page).getByRole("button", { name: "Leer el PDF", exact: true }).click();
    await expect(main(page).getByLabel("Texto de la sección")).toHaveValue(content);
    await main(page).getByRole("button", { name: "Publicar para el chat" }).click();
    await expect(main(page).getByText("Documento publicado para el asesorado y su chat.")).toBeVisible();

    const clientPage = await browser.newPage();
    try {
      await signIn(clientPage, asesorado, "/app");
      await navigate(clientPage, "Mi entrenamiento", "/app/entrenamiento");
      const excerpt = main(clientPage).getByText(content, { exact: true });
      await expect(excerpt).toBeVisible();
      await capture(excerpt, info, "Texto del PDF publicado antes de revisar el plan");
      const result = await reviseTraining(page, "Rutina PDF QA revisada");
      await info.attach("Confirmación de la revisión del plan", {
        body: result,
        contentType: "text/plain",
      });
      await clientPage.reload();
      await expect(main(clientPage).getByRole("link", { name: file.name, exact: true })).toBeVisible();
      await expect(excerpt).toBeVisible();
      await capture(excerpt, info, "Texto del PDF conservado en la nueva versión");
    } finally {
      await clientPage.close();
    }
  });

  test("ambos: pegar un código de referido con espacios da crédito a quien refirió", async ({
    page, browser, coach, asesorado,
  }, info) => {
    const referrer = await browser.newPage();
    try {
      await signIn(referrer, asesorado, "/app");
      await navigate(referrer, "Referidos", "/app/referidos");
      const code = await main(referrer).locator(".referral-hero h2").innerText();
      expect(code).toMatch(/^[A-F0-9]{8}$/);
      await signIn(page, coach, "/admin");
      await navigate(page, "Asesorados", "/admin/asesorados");
      const invalidAccount = credentials("codigo-invalido");
      const invalid = page.getByRole("dialog", { name: "Invitar asesorado" });
      await main(page).getByRole("button", { name: "Invitar asesorado" }).click();
      await invalid.getByLabel("Nombre completo").fill("Referido inválido QA");
      await invalid.getByLabel("Correo electrónico").fill(invalidAccount.email);
      await invalid.getByLabel("Código de referido (opcional)").fill(" NO-VALIDO ");
      await invalid.getByRole("button", { name: "Crear invitación" }).click();
      await expect(invalid.getByRole("alert")).toHaveText("El código de referido no es válido para este entrenador.");
      await closeDialog(page);
      await expect(main(page).getByText(invalidAccount.email, { exact: true })).toHaveCount(0);
      for (const { name, value } of [
        { name: "Referido con código exacto QA", value: code },
        { name: "Referido con código pegado QA", value: ` ${code} ` },
      ]) {
        await main(page).getByRole("button", { name: "Invitar asesorado" }).click();
        const invite = page.getByRole("dialog", { name: "Invitar asesorado" });
        await invite.getByLabel("Nombre completo").fill(name);
        await invite.getByLabel("Correo electrónico").fill(credentials("referido").email);
        await invite.getByLabel("Código de referido (opcional)").fill(value);
        await invite.getByRole("button", { name: "Crear invitación" }).click();
        await expect(invite.getByRole("status")).toContainText(`Atribución aplicada a ${asesorado.name}.`);
        await closeDialog(page);
      }
      await referrer.reload();
      await expect(main(referrer).getByText("Referido con código exacto QA", { exact: true })).toBeVisible();
      const history = main(referrer).locator("section").filter({
        has: referrer.getByRole("heading", { name: "Historial de referidos" }),
      });
      await capture(history, info, "Historial después de enviar las dos invitaciones");
      await expect(history.getByText("Referido con código pegado QA", { exact: true })).toBeVisible({ timeout: 1_000 });
    } finally {
      await referrer.close();
    }
  });
});
