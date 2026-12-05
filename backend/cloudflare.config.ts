import { bindings, defineConfig } from "cf/config";
import resources from "./resources.json" with { type: "json" };

export default defineConfig(({ mode }) => {
  const environment = mode === "production" ? "production" : "staging";
  const resource = resources[environment];
  return {
    accountId: resources.accountId,
    worker: {
      name: `fitness-coach-api-${environment}`,
      entrypoint: "./src/index.ts",
      compatibilityDate: "2026-12-05",
      compatibilityFlags: ["nodejs_compat"],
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
