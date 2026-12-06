import { test as base, expect, type Page } from "@playwright/test";
import { createClient, createCoach, type ClientAccount, type Coach, type Credentials } from "./seed";

export const test = base.extend<{ coach: Coach; asesorado: ClientAccount }>({
  coach: async ({}, provide) => {
    await provide(await createCoach());
  },
  asesorado: async ({ coach }, provide) => {
    await provide(await createClient(coach));
  },
});

export const imageFile = {
  name: "imagen-qa.webp",
  mimeType: "image/webp",
  buffer: Buffer.from(
    "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAIAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=",
    "base64",
  ),
};

const shell = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
export const main = (page: Page) => page.getByRole("main");
export const heading = (page: Page) => main(page).getByRole("heading", { level: 1 });
export const loginPath = /\/login(?:\?|$)/;

export async function submitLogin(page: Page, account: Credentials) {
  await page.getByLabel("Correo electrónico").fill(account.email);
  await page.getByLabel("Contraseña", { exact: false }).fill(account.password);
  await page.getByRole("button", { name: "Entrar a mi plataforma" }).click();
}

export async function signIn(page: Page, account: Credentials, home: "/admin" | "/app") {
  await page.goto("/login");
  await submitLogin(page, account);
  await expect(page).toHaveURL(home);
  await expect(heading(page)).toBeVisible();
}

export async function signOut(page: Page, protectedPath: string) {
  await page.getByRole("button", { name: "Tu cuenta", exact: true }).click();
  await page.getByRole("dialog", { name: "Tu cuenta" })
    .getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await expect(page).toHaveURL(loginPath);
  expect((await page.context().cookies()).find((cookie) => cookie.name === "fitness_session"))
    .toBeUndefined();
  await page.goto(protectedPath);
  await expect(page).toHaveURL(loginPath);
}

export async function navigate(page: Page, label: string, path: string) {
  await expect(page.getByRole("button", { name: "Tu cuenta", exact: true })).toBeVisible();
  const openMenu = page.getByRole("button", { name: "Abrir menú", exact: true });
  if (await openMenu.isVisible()) await openMenu.click();
  const link = shell(page).getByRole("link", { name: label, exact: true });
  await link.click();
  await expect(page).toHaveURL(path);
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('.sidebar a[aria-current="page"]')).toHaveAttribute("href", path);
}

export async function closeDialog(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(dialog).toBeHidden();
}
