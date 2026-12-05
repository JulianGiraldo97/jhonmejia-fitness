import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
export async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
    grant usage on schema auth,storage,public to authenticated,service_role;
    grant execute on all functions in schema auth to authenticated,service_role;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    create publication supabase_realtime;
  `);
  for (const name of readdirSync("migration/supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(`migration/supabase/migrations/${name}`, "utf8"));
  return db;
}
export const ids = {
  owner: "10000000-0000-4000-8000-000000000001",
  coach: "10000000-0000-4000-8000-000000000002",
  coach2: "10000000-0000-4000-8000-000000000003",
  a: "10000000-0000-4000-8000-000000000004",
  b: "10000000-0000-4000-8000-000000000005",
  other: "10000000-0000-4000-8000-000000000006",
  ca: "20000000-0000-4000-8000-000000000001",
  cb: "20000000-0000-4000-8000-000000000002",
  co: "20000000-0000-4000-8000-000000000003",
};
export async function seed(db: PGlite) {
  for (const [name, id] of Object.entries(ids).filter(
    ([k]) => !["ca", "cb", "co"].includes(k),
  ))
    await db.query(
      `insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)`,
      [
        id,
        `${name}@test.invalid`,
        JSON.stringify({ full_name: name, role: "superadmin" }),
      ],
    );
  await db.exec(
    `update public.profiles set role='superadmin' where id='${ids.owner}'; update public.profiles set role='coach' where id in ('${ids.coach}','${ids.coach2}');`,
  );
  for (const [id, user, coach] of [
    [ids.ca, ids.a, ids.coach],
    [ids.cb, ids.b, ids.coach],
    [ids.co, ids.other, ids.coach2],
  ])
    await db.query(
      `insert into public.clients(id,user_id,coach_id,full_name,email,status) values($1,$2,$3,$5,$4,'active')`,
      [id, user, coach, `${user}@test.invalid`, user],
    );
}
export async function asUser(
  db: PGlite,
  id: string,
  query: string,
  params: unknown[] = [],
) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);select set_config('request.jwt.claim.role','authenticated',false);`,
  );
  try {
    return await db.query(query, params);
  } finally {
    await db.exec(
      `reset role;select set_config('request.jwt.claim.sub','',false);select set_config('request.jwt.claim.role','',false);`,
    );
  }
}
