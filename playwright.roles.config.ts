import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3302";
if (
  process.env.FITNESS_APP_ORIGIN !== baseURL ||
  !process.env.FITNESS_E2E_ROLE_KEY_FILE
) {
  throw new Error("Ejecuta npm run test:e2e:roles para iniciar el entorno aislado.");
}

export default defineConfig({
  testDir: "./tests/e2e-roles",
  globalSetup: "./tests/e2e-roles/seed.ts",
  outputDir: "./test-results/roles",
  reporter: [["list"], ["html", { outputFolder: "playwright-report/roles", open: "never" }]],
  fullyParallel: true,
  workers: 2,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run build && npm run start -- --hostname localhost --port 3302",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } },
    },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
});
