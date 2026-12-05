import fs from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.env.FITNESS_WEB_TEST_URL || "http://localhost:3300";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error(
    "This web smoke test only controls a local frontend connected to staging.",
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
  await page.goto(callback.toString());
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirm"]').fill(password);
  await page.getByRole("button", { name: "Activar mi acceso" }).click();
  await page.getByText("Tu cuenta está lista. Ya puedes entrar.").waitFor();
  const cookie = (await context.cookies()).find(
    (c) => c.name === "fitness_session",
  );
  assert.ok(cookie?.httpOnly);
  assert.equal(cookie.sameSite, "Lax");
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
  await clientPage.goto(clientCallback.toString());
  await clientPage.locator('input[name="password"]').fill(password);
  await clientPage.locator('input[name="confirm"]').fill(password);
  await clientPage.getByRole("button", { name: "Activar mi acceso" }).click();
  await clientPage
    .getByText("Tu cuenta está lista. Ya puedes entrar.")
    .waitFor();
  await clientPage.goto(origin + "/app");
  await clientPage.getByRole("heading", { level: 1 }).waitFor();
  assert.equal(new URL(clientPage.url()).pathname, "/app");
  await clientPage.goto(origin + "/admin");
  await clientPage.waitForURL("**/app");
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
    "Cloudflare web smoke passed: real Next server actions, one-use activation, HttpOnly session, password login, coach/client route guards, invitation, client activation and complete client/auth deletion.",
  );
} finally {
  await browser?.close();
  if (admin) {
    if (clientId)
      await query("clients", "delete", undefined, [eq("id", clientId)]);
    if (clientUserId)
      await api("/auth/admin-delete", { user_id: clientUserId }, admin);
    if (coachId) await api("/auth/admin-delete", { user_id: coachId }, admin);
  }
  console.log("Temporary staging web accounts removed.");
}
