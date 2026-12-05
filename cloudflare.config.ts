import { bindings, defineConfig } from "cf/config";
import deployedBackend from "./backend/deployments.json" with { type: "json" };

export default defineConfig(({ mode }) => {
  const environment = mode === "production" ? "production" : "staging";
  return {
    worker: {
      name: `fitness-coach-web-${environment}`,
      entrypoint: "vinext/server/fetch-handler",
      compatibilityDate: "2026-12-05",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "auto-trailing-slash",
        notFoundHandling: "none",
        runWorkerFirst: [
          "/app/*",
          "/admin/*",
          "/superadmin/*",
          "/auth/*",
          "/api/*",
        ],
      },
      env: {
        ASSETS: bindings.assets(),
        ...(!process.env.FITNESS_WEB_BACKEND_URL ? {
          FITNESS_API: bindings.worker({ worker: `fitness-coach-api-${environment}`, dev: { remote: true } }),
        } : {}),
        CLOUDFLARE_BACKEND_URL: bindings.text(
          process.env.FITNESS_WEB_BACKEND_URL || deployedBackend[environment],
        ),
        CLOUDFLARE_BACKEND_KEY: bindings.secret(),
        FITNESS_APP_ORIGIN: bindings.text(
          process.env.FITNESS_APP_ORIGIN ||
            `https://fitness-coach-web-${environment}.julian09426.workers.dev`,
        ),
      },
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, headSamplingRate: 0.1 },
        traces: { enabled: true, headSamplingRate: 0.01 },
      },
    },
  };
});
