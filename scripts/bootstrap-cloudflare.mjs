import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
const local = process.argv.includes("--local");
const environment =
  local || process.argv.includes("--staging") ? "staging" : "production";
const resources = JSON.parse(fs.readFileSync("backend/resources.json", "utf8"));
const email = "julian09426@gmail.com",
  userId = crypto.randomUUID(),
  current = Date.now();
const token = crypto.randomBytes(32).toString("hex");
const hash = crypto.createHash("sha256").update(token).digest("hex");
const batch = [
  {
    sql: "INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) SELECT ?,?,?,0,?,? WHERE NOT EXISTS(SELECT 1 FROM user WHERE email=?)",
    params: [userId, "Julian Giraldo", email, current, current, email],
  },
  {
    sql: "INSERT INTO profiles(id,email,full_name,role) SELECT id,email,name,'superadmin' FROM user u WHERE u.email=? AND NOT EXISTS(SELECT 1 FROM profiles p WHERE p.id=u.id)",
    params: [email],
  },
  {
    sql: "UPDATE profiles SET role='superadmin',status='active' WHERE id=(SELECT id FROM user WHERE email=?)",
    params: [email],
  },
  {
    sql: "DELETE FROM activation_tokens WHERE user_id=(SELECT id FROM user WHERE email=?)",
    params: [email],
  },
  {
    sql: "INSERT INTO activation_tokens(hash,user_id,kind,expires_at) SELECT ?,id,'recovery',? FROM user WHERE email=?",
    params: [hash, current + 3600000, email],
  },
];
fs.mkdirSync("migration-private", { recursive: true, mode: 0o700 });
const file = path.resolve(
  `migration-private/bootstrap-${crypto.randomUUID()}.json`,
);
fs.writeFileSync(file, JSON.stringify(batch), { mode: 0o600 });
try {
  execFileSync(
    process.execPath,
    [
      path.resolve("node_modules/cf/bin/cf"),
      "d1",
      "raw",
      resources[environment].databaseId,
      "--batch",
      `@${file}`,
      ...(local ? ["--local"] : []),
    ],
    {
      cwd: path.resolve("backend"),
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: resources.accountId },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const url = new URL(
    "/auth/confirm",
    process.env.FITNESS_APP_ORIGIN ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3300",
  );
  url.searchParams.set("token_hash", token);
  url.searchParams.set("type", "recovery");
  url.searchParams.set("next", "/activar");
  fs.writeFileSync(
    ".env.bootstrap.local",
    `FITNESS_SUPERADMIN_ACTIVATION_URL=${url}\n`,
    { mode: 0o600 },
  );
  fs.chmodSync(".env.bootstrap.local", 0o600);
  console.log(
    `Superadmin activation link renewed for ${local ? "local" : environment} in .env.bootstrap.local. No password set or email sent. No token printed.`,
  );
} catch {
  console.error(
    "Bootstrap failed. Check the selected Cloudflare account and database; no secret values printed.",
  );
  process.exitCode = 1;
} finally {
  fs.rmSync(file, { force: true });
}
