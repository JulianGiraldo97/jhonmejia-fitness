import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { canonicalJson } from "../src/lib/backend/protocol.ts";

const directory = path.resolve("migration-private");
const tables = [
  "profiles",
  "clients",
  "library_items",
  "academy_assignments",
  "plans",
  "activity_logs",
  "measurements",
  "check_ins",
  "coach_notes",
  "messages",
  "ai_conversations",
  "ai_messages",
  "payments",
  "referrals",
  "support_tickets",
  "files",
  "academy_progress",
  "notifications",
  "invitations",
  "app_settings",
];
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
function privateWrite(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, content, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}
async function checked(response) {
  if (!response.ok)
    throw new Error(
      `Migration request failed (${response.status}). Source and destination remain intact. Inspect the service logs; no secrets printed.`,
    );
  return response.json();
}
async function exportSource() {
  if (!fs.existsSync(path.join(directory, "source.env")))
    throw new Error(
      "Save the source .env.local privately as migration-private/source.env first.",
    );
  process.loadEnvFile(path.join(directory, "source.env"));
  let token =
    process.env.SOURCE_SUPABASE_ACCESS_TOKEN ||
    process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) {
    token = execFileSync(
      "security",
      ["find-generic-password", "-s", "Supabase CLI", "-a", "supabase", "-w"],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    if (token.startsWith("go-keyring-base64:"))
      token = Buffer.from(token.slice(18), "base64").toString();
  }
  const ref =
    process.env.SUPABASE_PROJECT_REF ||
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  const query = `select jsonb_build_object('version',1,'users',coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',email,'name',coalesce(raw_user_meta_data->>'full_name',email),'created_at',created_at,'email_verified',email_confirmed_at is not null,'password_hash',nullif(encrypted_password,''))) from auth.users),'[]'::jsonb),'tables',jsonb_build_object(${tables.map((table) => `'${table}',coalesce((select jsonb_agg(t order by id) from public.${table} t),'[]'::jsonb)`).join(",")})) as snapshot`;
  const rows = await checked(
    await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ query }),
    }),
  );
  const snapshot = rows[0].snapshot;
  const text = JSON.stringify(snapshot);
  privateWrite(path.join(directory, "snapshot.json"), text);
  const objects = [];
  for (const file of snapshot.tables.files) {
    if (
      file.path.includes("..") ||
      file.path.startsWith("/") ||
      file.path.includes("\\")
    )
      throw new Error("Unsafe source object path; export stopped.");
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/coach-private/${file.path.split("/").map(encodeURIComponent).join("/")}`,
      {
        headers: {
          apikey: process.env.SUPABASE_SECRET_KEY,
          authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
        },
      },
    );
    if (!response.ok)
      throw new Error(
        "A private source file could not be downloaded. Migration has not modified the destination.",
      );
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 3 * 1024 * 1024)
      throw new Error(
        "A source file exceeds the supported limit; export stopped.",
      );
    const filename = hash(file.path) + ".bin";
    privateWrite(path.join(directory, "objects", filename), bytes);
    objects.push({
      path: file.path,
      filename,
      sha256: hash(bytes),
      size: bytes.length,
      contentType:
        response.headers.get("content-type") || "application/octet-stream",
    });
  }
  const manifest = {
    source_ref: ref,
    exported_at: new Date().toISOString(),
    snapshot_sha256: hash(text),
    counts: Object.fromEntries(
      tables.map((table) => [table, snapshot.tables[table].length]),
    ),
    users: snapshot.users.length,
    objects,
  };
  privateWrite(
    path.join(directory, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  console.log(
    JSON.stringify({
      exported: true,
      users: manifest.users,
      counts: manifest.counts,
      files: objects.length,
      snapshot_sha256: manifest.snapshot_sha256,
    }),
  );
}
function target() {
  const config = JSON.parse(
    fs.readFileSync(path.join(directory, "target.json"), "utf8"),
  );
  const secrets = JSON.parse(
    fs.readFileSync(
      path.join(
        directory,
        config.environment
          ? `backend-secrets.${config.environment}.json`
          : "backend-secrets.json",
      ),
      "utf8",
    ),
  );
  if (
    !/^https:\/\//.test(config.url) &&
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(config.url)
  )
    throw new Error(
      "The migration target must use HTTPS or explicit local development.",
    );
  return {
    url: config.url,
    headers: {
      "x-backend-key": secrets.BACKEND_API_KEY,
      "x-migration-key": secrets.MIGRATION_KEY,
    },
  };
}
async function importTarget() {
  const snapshot = fs.readFileSync(path.join(directory, "snapshot.json"));
  const manifest = JSON.parse(
    fs.readFileSync(path.join(directory, "manifest.json"), "utf8"),
  );
  if (hash(snapshot) !== manifest.snapshot_sha256)
    throw new Error("Snapshot checksum mismatch.");
  const t = target();
  await checked(
    await fetch(t.url + "/internal/import", {
      method: "POST",
      headers: { ...t.headers, "content-type": "application/json" },
      body: snapshot,
    }),
  );
  for (const object of manifest.objects) {
    const bytes = fs.readFileSync(
      path.join(directory, "objects", object.filename),
    );
    if (hash(bytes) !== object.sha256)
      throw new Error("Object checksum mismatch.");
    await checked(
      await fetch(
        t.url +
          `/internal/object?path=${encodeURIComponent(object.path)}&sha256=${object.sha256}`,
        {
          method: "POST",
          headers: { ...t.headers, "content-type": object.contentType },
          body: bytes,
        },
      ),
    );
  }
  const inventory = await checked(
    await fetch(t.url + "/internal/inventory", {
      method: "POST",
      headers: t.headers,
    }),
  );
  for (const table of tables)
    if (inventory.data[table] !== manifest.counts[table])
      throw new Error(
        `Destination row count mismatch for ${table}. Do not switch the application.`,
      );
  const verification = await checked(
    await fetch(t.url + "/internal/verify", {
      method: "POST",
      headers: t.headers,
    }),
  );
  const source = JSON.parse(snapshot.toString());
  const byId = (a, b) =>
    String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
  for (const table of tables) {
    const expected = hash(canonicalJson(source.tables[table].sort(byId)));
    if (verification.data.tables[table] !== expected)
      throw new Error(
        `Destination content checksum mismatch for ${table}. Do not switch the application.`,
      );
  }
  const users = source.users
    .map((user) => ({
      ...user,
      created_at: new Date(user.created_at).getTime(),
    }))
    .sort(byId);
  if (verification.data.users !== hash(canonicalJson(users)))
    throw new Error(
      "Destination identity/credential checksum mismatch. Do not switch the application.",
    );
  privateWrite(
    path.join(directory, "verification.json"),
    JSON.stringify(
      {
        verified_at: new Date().toISOString(),
        source_ref: manifest.source_ref,
        target: t.url,
        source_sha256: manifest.snapshot_sha256,
        ...verification.data,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      imported: true,
      verifiedRowCounts: inventory.data,
      verifiedFiles: manifest.objects.length,
      verifiedContentDigests: tables.length,
      verifiedIdentities: source.users.length,
    }),
  );
}
async function bootstrap() {
  const t = target();
  const response = await checked(
    await fetch(t.url + "/internal/bootstrap", {
      method: "POST",
      headers: t.headers,
    }),
  );
  privateWrite(
    path.resolve(".env.bootstrap.local"),
    `FITNESS_SUPERADMIN_ACTIVATION_URL=${response.data.url}\n`,
  );
  console.log(
    "One-use activation link saved privately in .env.bootstrap.local. No email sent, no password set, no token printed.",
  );
}
const action = process.argv[2];
try {
  if (action === "export") await exportSource();
  else if (action === "import") await importTarget();
  else if (action === "bootstrap") await bootstrap();
  else
    throw new Error(
      "Commands: export, import, bootstrap. Target is explicitly set in private migration-private/target.json.",
    );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
