import fs from "node:fs";
import crypto from "node:crypto";
if (fs.existsSync(".env.local") || fs.existsSync("backend/.dev.vars"))
  throw new Error(
    "An environment already exists. Back it up deliberately before creating a different local environment.",
  );
const secrets = Object.fromEntries(
  ["BACKEND_API_KEY", "AUTH_SECRET", "FILE_SIGNING_KEY", "MIGRATION_KEY"].map(
    (key) => [key, crypto.randomBytes(32).toString("base64url")],
  ),
);
secrets.EMAIL_API_KEY = "";
fs.writeFileSync(
  "backend/.dev.vars",
  Object.entries(secrets)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n",
  { mode: 0o600 },
);
fs.writeFileSync(
  ".env.local",
  `NEXT_PUBLIC_APP_URL=http://localhost:3300\nCLOUDFLARE_BACKEND_URL=http://127.0.0.1:8787\nCLOUDFLARE_BACKEND_KEY=${secrets.BACKEND_API_KEY}\nAI_GATEWAY_MODEL=openai/gpt-5.4-mini\nAI_GATEWAY_API_KEY=\n`,
  { mode: 0o600 },
);
console.log(
  "Created private local frontend/Worker settings. Run db:apply:local, backend:dev and admin:bootstrap -- --local. No secret values printed.",
);
