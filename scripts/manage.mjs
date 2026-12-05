import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
for (const file of [".env.local", ".env.provision.local"])
  if (fs.existsSync(file)) process.loadEnvFile(file);
export function managementToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN)
    return process.env.SUPABASE_ACCESS_TOKEN;
  let value = execFileSync(
    "security",
    ["find-generic-password", "-s", "Supabase CLI", "-a", "supabase", "-w"],
    { stdio: ["ignore", "pipe", "ignore"] },
  )
    .toString()
    .trim();
  if (value.startsWith("go-keyring-base64:"))
    value = Buffer.from(value.slice(18), "base64").toString();
  return value;
}
export async function management(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(`https://api.supabase.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${managementToken()}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok)
    throw new Error(
      `Supabase Management ${response.status}: ${(await response.text()).slice(0, 200)}`,
    );
  return response.json();
}
export const sql = (query) =>
  management(`/projects/${process.env.SUPABASE_PROJECT_REF}/database/query`, {
    query,
  });
async function run() {
  const command = process.argv[2];
  if (command === "migration:new") {
    const name = process.argv[3];
    if (!/^[a-z_]+$/.test(name || ""))
      throw new Error("Use a snake_case migration name.");
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const file = `supabase/migrations/${stamp}_${name}.sql`;
    fs.writeFileSync(file, "", { flag: "wx" });
    console.log(file);
    return;
  }
  if (!process.env.SUPABASE_PROJECT_REF)
    throw new Error("Set SUPABASE_PROJECT_REF in .env.local.");
  if (command === "configure") {
    const ref = process.env.SUPABASE_PROJECT_REF;
    const keys = await management(`/projects/${ref}/api-keys?reveal=true`);
    const publicKey =
      keys.find((k) => k.type === "publishable" && !k.disabled) ||
      keys.find((k) => k.name === "anon");
    const secret =
      keys.find((k) => k.type === "secret" && !k.disabled) ||
      keys.find((k) => k.name === "service_role");
    if (!publicKey || !secret)
      throw new Error("Project API keys are not ready.");
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3300";
    const existing = fs.existsSync(".env.local")
      ? fs.readFileSync(".env.local", "utf8")
      : "";
    const vars = {
      NEXT_PUBLIC_APP_URL: appUrl,
      NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey.api_key,
      SUPABASE_SECRET_KEY: secret.api_key,
      SUPABASE_PROJECT_REF: ref,
      AI_GATEWAY_MODEL: process.env.AI_GATEWAY_MODEL || "openai/gpt-5.4-mini",
    };
    const retained = existing
      .split("\n")
      .filter(
        (line) =>
          line && !Object.keys(vars).some((k) => line.startsWith(`${k}=`)),
      );
    fs.writeFileSync(
      ".env.local",
      [
        ...Object.entries(vars).map(([k, v]) => `${k}=${v}`),
        ...retained,
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    fs.chmodSync(".env.local", 0o600);
    await management(
      `/projects/${ref}/config/auth`,
      {
        disable_signup: true,
        site_url: appUrl,
        uri_allow_list: `http://localhost:3300/**,http://localhost:3000/**,${appUrl}/**`,
        password_min_length: 12,
        mailer_otp_exp: 3600,
      },
      "PATCH",
    );
    try {
      await management(`/projects/${ref}/config/auth`, {
        mailer_templates_invite_content: fs.readFileSync("supabase/templates/invite.html", "utf8"),
        mailer_templates_recovery_content: fs.readFileSync("supabase/templates/recovery.html", "utf8"),
      }, "PATCH");
      console.log("Configured invitation and recovery email templates.");
    } catch (error) {
      if (!error.message.includes("Email template modification is not available for free tier projects using the default email provider")) throw error;
      console.log("Email templates pending: Supabase Free requires custom SMTP before template changes. Local templates are ready; no plan upgrade requested.");
    }
    console.log(
      "Configured private signup, password policy, redirect URLs and local environment. No secrets printed.",
    );
  } else if (command === "migrate") {
    await sql(
      "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations(version text primary key, statements text[], name text);",
    );
    const history = await sql(
      "select version from supabase_migrations.schema_migrations",
    );
    for (const file of fs
      .readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const version = file.split("_")[0];
      if (history.some((row) => row.version === version)) continue;
      const source = fs.readFileSync(`supabase/migrations/${file}`, "utf8");
      const quote = (value) => `'${value.replaceAll("'", "''")}'`;
      await sql(
        `begin;\n${source}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values(${quote(version)},${quote(file)},array[${quote(source)}]);\ncommit;`,
      );
      console.log(`Applied ${file}`);
    }
  } else if (command === "bootstrap" || command === "bootstrap:link") {
    const email = "julian09426@gmail.com";
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY,
      { auth: { persistSession: false } },
    );
    const users = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (users.error) throw users.error;
    let user = users.data.users.find((u) => u.email?.toLowerCase() === email);
    let activation;
    if (command === "bootstrap:link") {
      const type = user ? "recovery" : "invite";
      const result = await db.auth.admin.generateLink({ type, email });
      if (result.error) throw result.error;
      user = result.data.user;
      const url = new URL("/auth/confirm", process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3300");
      url.searchParams.set("token_hash", result.data.properties.hashed_token);
      url.searchParams.set("type", type);
      url.searchParams.set("next", "/activar");
      activation = url.toString();
    } else if (!user) {
      console.log(
        "Enter initial password on stdin (use a hidden-input terminal; at least 12 characters).",
      );
      let password = "";
      for await (const chunk of process.stdin) password += chunk;
      password = password.trim();
      if (password.length < 12) throw new Error("Use at least 12 characters.");
      const result = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Julian Giraldo" },
      });
      if (result.error) throw result.error;
      user = result.data.user;
    }
    const result = await db
      .from("profiles")
      .update({
        role: "superadmin",
        status: "active",
        full_name: "Julian Giraldo",
      })
      .eq("id", user.id);
    if (result.error) throw result.error;
    if (activation) {
      fs.writeFileSync(".env.bootstrap.local", `FITNESS_SUPERADMIN_ACTIVATION_URL=${activation}\n`, { mode: 0o600 });
      fs.chmodSync(".env.bootstrap.local", 0o600);
      console.log("One-use activation link saved privately in .env.bootstrap.local. No password set and no email sent. Open it to choose your password.");
    }
    console.log("Superadmin ready.");
  } else if (command === "check") {
    console.log(
      await sql(
        "select tablename, rowsecurity from pg_tables where schemaname='public' order by tablename",
      ),
    );
  } else
    throw new Error(
      "Commands: migration:new, configure, migrate, bootstrap, bootstrap:link, check",
    );
}
if (process.argv[1]?.endsWith("manage.mjs"))
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
