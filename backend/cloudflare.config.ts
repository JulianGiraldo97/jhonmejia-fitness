import { bindings, defineConfig, triggers } from "cf/config";
import resources from "./resources.json" with { type: "json" };

export default defineConfig(({ mode }) => {
  const environment = mode === "production" ? "production" : "staging";
  const resource = resources[environment];
  const calendarEnabled = environment === "production" || process.env.FITNESS_GOOGLE_ENABLED === "true";
  const whatsappEnabled = environment === "production" || process.env.FITNESS_WHATSAPP_ENABLED === "true";
  return {
    accountId: resources.accountId,
    worker: {
      name: `fitness-coach-api-${environment}`,
      entrypoint: "./src/index.ts",
      compatibilityDate: "2026-12-05",
      compatibilityFlags: ["nodejs_compat"],
      triggers: environment === "production" || process.env.FITNESS_ENABLE_CRON === "true"
        ? [triggers.scheduled({ schedule: "*/15 * * * *" })] : [],
      env: {
        DB: bindings.d1({
          id: resource.databaseId,
          name: resource.databaseName,
          dev: { remote: false },
        }),
        FILES: bindings.r2({
          name: resource.bucketName,
          dev: { remote: false },
        }),
        APP_ORIGIN: bindings.text(
          process.env.FITNESS_APP_ORIGIN || "http://localhost:3300",
        ),
        BACKEND_API_KEY: bindings.secret(),
        AUTH_SECRET: bindings.secret(),
        FILE_SIGNING_KEY: bindings.secret(),
        MIGRATION_KEY: bindings.secret(),
        MIGRATION_ENABLED: bindings.text(
          process.env.FITNESS_MIGRATION_ENABLED || "false",
        ),
        EMAIL_API_KEY: bindings.secret(),
        EMAIL_FROM: bindings.text(process.env.FITNESS_EMAIL_FROM || ""),
        AI: bindings.ai(),
        GOOGLE_CLIENT_ID: calendarEnabled ? bindings.secret() : bindings.text(""),
        GOOGLE_CLIENT_SECRET: calendarEnabled ? bindings.secret() : bindings.text(""),
        GOOGLE_TOKEN_KEY: calendarEnabled ? bindings.secret() : bindings.text(""),
        TEXTMEFLOW_API_KEY: whatsappEnabled ? bindings.secret() : bindings.text(""),
        R2_MAX_BYTES: bindings.text(process.env.FITNESS_R2_MAX_BYTES || (environment === "production" ? "1900000000" : "100000000")),
        R2_EXISTING_BYTES: bindings.text(process.env.FITNESS_R2_EXISTING_BYTES || "0"),
      },
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, headSamplingRate: 1 },
        traces: { enabled: true, headSamplingRate: 0.01 },
      },
    },
  };
});
