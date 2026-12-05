import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig, loadEnv, type Plugin } from "vite";
import {
  landingDescription,
  landingMarkup,
  landingTitle,
} from "./src/lib/landing";

function staticLanding(phone: string, publicIndex: boolean): Plugin {
  return {
    name: "fitness-static-landing",
    apply: "build",
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({
        type: "asset",
        fileName: "landing.css",
        source: readFileSync(new URL("./src/app/landing.css", import.meta.url)),
      });
      this.emitFile({
        type: "asset",
        fileName: "index.html",
        source: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${landingDescription}">${publicIndex ? "" : '<meta name="robots" content="noindex,nofollow">'}<title>${landingTitle}</title><link rel="stylesheet" href="/landing.css"></head><body class="promo">${landingMarkup(phone)}</body></html>`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const values = loadEnv(mode, process.cwd(), "FITNESS_PUBLIC_");
  return {
    resolve: {
      alias: [{
        find: "@/lib/backend/worker-transport",
        replacement: fileURLToPath(new URL("./src/lib/backend/worker-transport.cloudflare.ts", import.meta.url)),
      }],
    },
    plugins: [
      vinext(),
      staticLanding(
        values.FITNESS_PUBLIC_WHATSAPP || "",
        mode === "production",
      ),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      }),
    ],
  };
});
