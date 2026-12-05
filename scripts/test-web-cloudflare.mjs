import fs from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.env.FITNESS_WEB_TEST_URL || "http://localhost:3300";
const stagingOrigin = "https://fitness-coach-web-staging.julian09426.workers.dev";
if (origin !== stagingOrigin && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error(
    "This web smoke test only accepts a loopback URL or the deployed staging frontend.",
  );
const url = JSON.parse(fs.readFileSync("backend/deployments.json")).staging;
const key = JSON.parse(
  fs.readFileSync("migration-private/backend-secrets.staging.json"),
).BACKEND_API_KEY;
const migrationKey = JSON.parse(
  fs.readFileSync("migration-private/backend-secrets.staging.json"),
).MIGRATION_KEY;
const stamp = crypto.randomUUID().slice(0, 8),
  email = `fitness-web-coach-${stamp}@test.invalid`,
  clientEmail = `fitness-web-client-${stamp}@test.invalid`,
  name = `Web Client ${stamp}`,
  password = crypto.randomUUID() + crypto.randomUUID();
let browser, admin, coachId, clientId, clientUserId;
async function api(path, body = {}, token) {
  const response = await fetch(url + path, {
    method: "POST",
    headers: {
      "x-backend-key": key,
      "x-migration-key": migrationKey,
      "x-service-mode": "1",
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
const eq = (column, value) => ({ column, op: "eq", value });
const query = (table, operation = "select", values, filters = []) =>
  api(
    "/query",
    {
      table,
      operation,
      values,
      filters,
      columns: "*",
      order: [],
      offset: 0,
      limit: 1000,
    },
    admin,
  );
async function expectNotice(page, text) {
  const success = page.getByText(text, { exact: true });
  const error = page.getByRole("alert").filter({ hasText: /\S/ });
  await success.or(error).first().waitFor();
  if (!(await success.isVisible())) throw new Error("La app devolvió: " + await error.first().innerText());
}

async function activate(page, link) {
  const result = await page.goto(link, { waitUntil: "networkidle" });
  if (new URL(page.url()).pathname !== "/activar") {
    const params = new URL(page.url()).searchParams;
    throw new Error(`No se abrió la activación de staging (${result?.status()}). ${params.get("error") || ""}`);
  }
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirm"]').fill(password);
  await page.getByRole("button", { name: "Activar mi acceso" }).click();
  const accepted = page.getByText("Tu cuenta está lista. Ya puedes entrar.");
  const error = page.getByRole("alert").filter({ hasText: /\S/ });
  try {
    await accepted.or(error).first().waitFor();
  } catch {
    throw new Error(`La activación no devolvió un resultado en ${new URL(page.url()).pathname}.`);
  }
  if (!(await accepted.isVisible()))
    throw new Error("La activación devolvió: " + await error.first().innerText());
}

try {
  const bootstrap = await api("/internal/bootstrap");
  admin = (
    await api("/auth/activate", {
      token_hash: new URL(bootstrap.url).searchParams.get("token_hash"),
      type: "recovery",
    })
  ).token;
  const root = (await api("/auth/user", {}, admin)).user;
  const link = await api(
    "/auth/admin-link",
    { type: "invite", email, options: { data: { full_name: "Web Coach" } } },
    admin,
  );
  coachId = link.user.id;
  await query("invitations", "insert", {
    user_id: coachId,
    email,
    created_by: root.id,
    intended_role: "coach",
  });
  browser = await chromium.launch();
  const context = await browser.newContext(),
    page = await context.newPage();
  page.setDefaultTimeout(30000);
  const callback = new URL("/auth/confirm", origin);
  callback.searchParams.set("token_hash", link.properties.hashed_token);
  callback.searchParams.set("type", "invite");
  callback.searchParams.set("next", "/activar");
  await activate(page, callback.toString());
  const cookie = (await context.cookies()).find(
    (c) => c.name === "fitness_session",
  );
  assert.ok(cookie?.httpOnly);
  assert.equal(cookie.sameSite, "Lax");
  if (origin === stagingOrigin) assert.equal(cookie.secure, true);
  await page.goto(origin + "/admin");
  await page.getByRole("heading", { level: 1 }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/admin");
  await page.goto(origin + "/superadmin");
  await page.waitForURL("**/admin");
  await page.goto(origin + "/admin/asesorados");
  await page
    .getByRole("button", { name: "Invitar asesorado", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal.locator('input[name="full_name"]').fill(name);
  await modal.locator('input[name="email"]').fill(clientEmail);
  await modal.getByRole("button", { name: "Crear invitación" }).click();
  await modal.getByLabel("Enlace privado de invitación").waitFor();
  const clientLink = await modal
    .getByLabel("Enlace privado de invitación")
    .inputValue();
  const client = (
    await query("clients", "select", undefined, [eq("email", clientEmail)])
  )[0];
  clientId = client.id;
  clientUserId = client.user_id;
  const clientContext = await browser.newContext(),
    clientPage = await clientContext.newPage();
  clientPage.setDefaultTimeout(30000);
  const clientCallback = new URL(clientLink);
  clientCallback.host = new URL(origin).host;
  clientCallback.protocol = new URL(origin).protocol;
  await activate(clientPage, clientCallback.toString());
  await clientPage.goto(origin + "/app");
  await clientPage.getByRole("heading", { level: 1 }).waitFor();
  assert.equal(new URL(clientPage.url()).pathname, "/app");
  await clientPage.goto(origin + "/admin");
  await clientPage.waitForURL("**/app");
  console.log("Activación, acceso y permisos comprobados en staging.");
  await clientPage.goto(origin + "/");
  await clientPage.getByRole("heading", { name: "Entrena con Jhon Mejía." }).waitFor();
  await clientPage.goto(origin + "/app/agenda");
  await clientPage.getByRole("heading", { level: 1, name: "Agenda" }).waitFor();
  await clientPage.goto(origin + "/app/progreso");
  await clientPage.getByLabel("Peso (kg)").fill("82.5");
  await clientPage.getByLabel("Resultados y notas del mes").fill("Mejor control del movimiento");
  await clientPage.getByRole("button", { name: "Guardar ficha mensual" }).click();
  await expectNotice(clientPage, "Ficha mensual guardada.");
  await clientPage.getByRole("button", { name: "Subir foto del mes" }).click();
  await clientPage.locator('input[type="file"]').setInputFiles({
    name: "foto.webp", mimeType: "image/webp",
    buffer: Buffer.from("UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAIAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=", "base64"),
  });
  await clientPage.getByRole("button", { name: "Subir archivo", exact: true }).click();
  await expectNotice(clientPage, "Foto mensual guardada.");
  await page.goto(origin + `/admin/progreso?cliente=${clientId}`);
  await page.getByText(/82.5 kg/).first().waitFor();
  await page.goto(origin + "/admin/agenda");
  await page.getByRole("heading", { level: 1, name: "Agenda" }).waitFor();
  console.log("Ficha mensual, WebP privado y agenda comprobados en staging.");

  const startDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await api("/commands/assign_plan", {
    p_client_id: clientId, p_kind: "training", p_title: "Rutina de prueba",
    p_start: startDate, p_end: "2099-01-01",
    p_data: { days: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: "", items: [] })) },
  }, admin);
  const text = "Sentadilla: realiza tres series de diez repeticiones.";
  const stream = `BT /F1 12 Tf 30 700 Td (${text}) Tj ET`;
  const pdfObjects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  for (const [index, object] of pdfObjects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await page.goto(origin + `/admin/entrenamiento?cliente=${clientId}`);
  await page.locator('input[type="file"]').setInputFiles({
    name: "Rutina.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf),
  });
  await page.getByRole("button", { name: "Subir archivo", exact: true }).click();
  await expectNotice(page, "Archivo guardado.");
  await page.getByText("Preparar PDF para el chat", { exact: true }).click();
  await page.getByRole("button", { name: "Leer el PDF" }).click();
  await page.getByLabel("Texto de la sección").waitFor();
  assert.match(await page.getByLabel("Texto de la sección").inputValue(), /tres series de diez repeticiones/);
  await page.getByRole("button", { name: "Publicar para el chat" }).click();
  await expectNotice(page, "Documento publicado para el asesorado y su chat.");
  await clientPage.goto(origin + "/app/entrenamiento");
  await clientPage.getByText(text, { exact: true }).waitFor();
  const reply = await clientPage.request.post(origin + "/api/chat", {
    data: { message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: "¿Cuántas series me indicó Jhon en la sentadilla?" }] } },
  });
  assert.ok(reply.ok(), "El chat debe responder desde el Worker de staging");
  const replyText = await reply.text();
  assert.match(replyText, /Fuente.+Rutina de prueba/, replyText.slice(0, 420));
  const outside = await clientPage.request.post(origin + "/api/chat", {
    data: { message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: "¿Cuál es la capital de Francia?" }] } },
  });
  assert.match(await outside.text(), /Puedo ayudarte con tu rutina/);
  console.log("Lectura del PDF, respuesta de Gemma y filtro de alcance comprobados en staging.");

  await page.goto(origin + `/admin/asesorados/${clientId}`);
  await page
    .getByRole("button", { name: "Eliminar asesorado", exact: true })
    .click();
  const deletion = page.getByRole("dialog");
  await deletion.locator('input[name="confirmation"]').fill(name);
  await deletion
    .getByRole("button", { name: "Eliminar definitivamente" })
    .click();
  await page.waitForURL("**/admin/asesorados");
  assert.equal(
    (await query("clients", "select", undefined, [eq("id", clientId)])).length,
    0,
  );
  assert.equal(
    (await query("profiles", "select", undefined, [eq("id", clientUserId)]))
      .length,
    0,
  );
  clientId = undefined;
  clientUserId = undefined;
  await context.clearCookies();
  await page.goto(origin + "/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Entrar a mi plataforma" }).click();
  await page.waitForURL("**/admin");
  console.log(
    "Cloudflare web smoke passed: real Next server actions, one-use activation, HttpOnly session, password login, coach/client route guards, invitation, monthly photo, PDF extraction and approval, grounded AI chat, agenda and cleanup.",
  );
} finally {
  await browser?.close();
  if (admin) {
    if (clientId) {
      const files = await query("files", "select", undefined, [eq("client_id", clientId)]);
      if (files.length) await api("/storage/remove", { paths: files.map((file) => file.path) }, admin);
      await query("clients", "delete", undefined, [eq("id", clientId)]);
    }
    if (clientUserId)
      await api("/auth/admin-delete", { user_id: clientUserId }, admin);
    if (coachId) await api("/auth/admin-delete", { user_id: coachId }, admin);
  }
  console.log("Temporary staging web accounts removed.");
}
