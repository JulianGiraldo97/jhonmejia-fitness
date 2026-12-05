import { z } from "zod";
import { encode, decode } from "./database";
import { canonicalJson } from "../../src/lib/backend/protocol";
import { authentication, generateActivation } from "./auth";
import { boundedBody, digest, HttpError, jsonBody } from "./security";
import { tables } from "./tables";

export async function migrationCommand(
  request: Request,
  env: Env,
  name: string,
) {
  if (env.MIGRATION_ENABLED !== "true")
    throw new HttpError(404, "No existe esta operación.");
  if (name === "object") {
    const url = new URL(request.url),
      path = z.string().min(1).max(500).parse(url.searchParams.get("path"));
    const hash = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(url.searchParams.get("sha256"));
    if (
      !(await env.DB.prepare("SELECT id FROM files WHERE path=?")
        .bind(path)
        .first())
    )
      throw new HttpError(
        400,
        "El archivo no está en el inventario importado.",
      );
    const body = await boundedBody(request, 3 * 1024 * 1024);
    const actual = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", body)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    if (actual !== hash)
      throw new HttpError(400, "El archivo no coincide con su checksum.");
    const existing = await env.FILES.head(path);
    if (existing && existing.customMetadata?.sha256 !== hash)
      throw new HttpError(409, "Ya existe otro archivo en esta ruta.");
    if (!existing)
      await env.FILES.put(path, body, {
        httpMetadata: {
          contentType:
            request.headers.get("content-type") || "application/octet-stream",
        },
        customMetadata: { sha256: hash },
      });
    return { sha256: hash };
  }
  if (name === "bootstrap") {
    const email = "julian09426@gmail.com",
      auth = authentication(env);
    let user = await env.DB.prepare("SELECT id FROM user WHERE email=?")
      .bind(email)
      .first<{ id: string }>();
    if (!user) {
      const created = await auth.api.signUpEmail({
        body: {
          email,
          name: "Julian Giraldo",
          password: crypto.randomUUID() + crypto.randomUUID(),
        },
      });
      user = { id: created.user.id };
      await env.DB.prepare(
        "INSERT INTO profiles(id,email,full_name,role) VALUES(?,?,?,'superadmin')",
      )
        .bind(user.id, email, "Julian Giraldo")
        .run();
    }
    await env.DB.prepare(
      "UPDATE profiles SET role='superadmin',status='active' WHERE id=?",
    )
      .bind(user.id)
      .run();
    const activation = await generateActivation(env, email, "recovery");
    const url = new URL("/auth/confirm", env.APP_ORIGIN);
    url.searchParams.set("token_hash", activation.properties.hashed_token);
    url.searchParams.set("type", "recovery");
    url.searchParams.set("next", "/activar");
    return { url: url.toString() };
  }
  if (name === "import") {
    const raw = z
      .object({
        version: z.literal(1),
        users: z
          .array(
            z.object({
              id: z.string().uuid(),
              email: z.email(),
              name: z.string(),
              created_at: z.string(),
              email_verified: z.boolean(),
              password_hash: z.string().nullable(),
            }),
          )
          .max(1000),
        tables: z.record(
          z.enum(tables),
          z.array(z.record(z.string(), z.unknown())).max(10000),
        ),
      })
      .parse(await jsonBody(request));
    const hash = await digest(JSON.stringify(raw));
    const state = await env.DB.prepare(
      "SELECT source_hash FROM migration_state WHERE id=1",
    ).first<{ source_hash: string | null }>();
    if (state?.source_hash === hash) return { alreadyImported: true, hash };
    const count = await env.DB.prepare("SELECT count(*) as n FROM user").first<{
      n: number;
    }>();
    if (count?.n || state?.source_hash)
      throw new HttpError(
        409,
        "La importación solo admite una base nueva. No se sobrescriben datos.",
      );
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("PRAGMA defer_foreign_keys=ON"),
      env.DB.prepare("UPDATE migration_state SET importing=1 WHERE id=1"),
    ];
    for (const user of raw.users) {
      const created = new Date(user.created_at).getTime();
      statements.push(
        env.DB.prepare(
          "INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)",
        ).bind(
          user.id,
          user.name,
          user.email,
          user.email_verified ? 1 : 0,
          created,
          created,
        ),
      );
      if (user.password_hash) {
        if (!/^\$2[aby]\$/.test(user.password_hash))
          throw new HttpError(
            400,
            "Formato de credencial no soportado; requiere activación individual.",
          );
        statements.push(
          env.DB.prepare(
            "INSERT INTO account(id,userId,accountId,providerId,password,createdAt,updatedAt) VALUES(?,?,?,'credential',?,?,?)",
          ).bind(
            crypto.randomUUID(),
            user.id,
            user.id,
            user.password_hash,
            created,
            created,
          ),
        );
      }
    }
    for (const table of tables) {
      const metadata = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{
        name: string;
      }>();
      const columns = new Set(metadata.results.map((c) => c.name));
      for (const record of raw.tables[table] || []) {
        const keys = Object.keys(record);
        if (keys.some((k) => !columns.has(k)))
          throw new HttpError(400, `Columnas incompatibles en ${table}.`);
        if (table === "app_settings")
          statements.push(
            env.DB.prepare("DELETE FROM app_settings WHERE id=1"),
          );
        statements.push(
          env.DB.prepare(
            `INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`,
          ).bind(...keys.map((k) => encode(record[k]))),
        );
      }
    }
    statements.push(
      env.DB.prepare(
        "UPDATE migration_state SET importing=0,source_hash=? WHERE id=1",
      ).bind(hash),
    );
    await env.DB.batch(statements);
    return { hash, counts: await inventory(env) };
  }
  if (name === "inventory") return inventory(env);
  if (name === "verify") {
    const fingerprints: Record<string, string> = {};
    for (const table of tables) {
      const rows = await env.DB.prepare(
        `SELECT * FROM ${table} ORDER BY id`,
      ).all<Record<string, unknown>>();
      fingerprints[table] = await digest(
        canonicalJson(rows.results.map(decode)),
      );
    }
    const users = await env.DB.prepare(
      "SELECT u.id,u.email,u.name,u.emailVerified as email_verified,u.createdAt as created_at,a.password as password_hash FROM user u LEFT JOIN account a ON a.userId=u.id AND a.providerId='credential' ORDER BY u.id",
    ).all<Record<string, unknown>>();
    const normalized = users.results.map((user) => ({
      ...user,
      email_verified: Boolean(user.email_verified),
      created_at: Number(user.created_at),
    }));
    return {
      tables: fingerprints,
      users: await digest(canonicalJson(normalized)),
      counts: await inventory(env),
    };
  }
  throw new HttpError(404, "No existe esta operación.");
}
async function inventory(env: Env) {
  return Object.fromEntries(
    await Promise.all(
      tables.map(async (table) => [
        table,
        (await env.DB.prepare(`SELECT count(*) as n FROM ${table}`).first<{
          n: number;
        }>())!.n,
      ]),
    ),
  );
}
