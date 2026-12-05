// Optional live smoke test against a dedicated development Supabase project.
// Creates only temporary test accounts. Does not send email or call paid AI models.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !key || !secret) {
  console.error(
    "Configure .env.local for a dedicated development Supabase project before running test:live.",
  );
  process.exit(1);
}
if (process.env.FITNESS_LIVE_TESTS !== "1") {
  console.error(
    "Set FITNESS_LIVE_TESTS=1 to explicitly enable temporary account creation in this development project.",
  );
  process.exit(1);
}
const service = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
  users = [],
  connections = [],
  clients = [],
  objects = [];
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
const stamp = crypto.randomUUID().slice(0, 8),
  password = crypto.randomUUID() + crypto.randomUUID();
async function user(name) {
  const email = `fitness-${name}-${stamp}@test.invalid`;
  const created = checked(
    await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Integration ${name}`, role: "superadmin" },
    }),
  ).user;
  users.push(created.id);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  checked(await db.auth.signInWithPassword({ email, password }));
  connections.push(db);
  return { id: created.id, db, email };
}
try {
  const coach = await user("coach");
  checked(
    await service.from("profiles").update({ role: "coach" }).eq("id", coach.id),
  );
  const a = await user("a"),
    b = await user("b");
  assert.equal(
    checked(await a.db.from("profiles").select("role").eq("id", a.id).single())
      .role,
    "client",
  );
  for (const person of [a, b]) {
    const c = checked(
      await service
        .from("clients")
        .insert({
          coach_id: coach.id,
          user_id: person.id,
          email: person.email,
          full_name: "Integration client",
          status: "active",
        })
        .select("id")
        .single(),
    );
    person.clientId = c.id;
    clients.push(c.id);
  }
  assert.equal(checked(await a.db.from("clients").select("*")).length, 1);
  assert.equal(checked(await b.db.from("clients").select("*")).length, 1);
  checked(
    await a.db
      .from("measurements")
      .insert({ client_id: a.clientId, day: "2026-10-01", weight: 70 }),
  );
  assert.equal(
    checked(
      await b.db.from("measurements").select("*").eq("client_id", a.clientId),
    ).length,
    0,
  );
  assert.ok(
    (
      await b.db
        .from("measurements")
        .insert({ client_id: a.clientId, day: "2026-10-02", weight: 70 })
    ).error,
  );
  checked(
    await coach.db
      .from("coach_notes")
      .insert({
        client_id: a.clientId,
        author_id: coach.id,
        body: "Integration private note",
      }),
  );
  assert.equal(checked(await a.db.from("coach_notes").select("*")).length, 0);
  let realtimeResolve;
  await coach.db.realtime.setAuth((await coach.db.auth.getSession()).data.session.access_token);
  const realtimeMessage = new Promise((resolve) => { realtimeResolve = resolve; });
  const channel = coach.db.channel(`fitness-integration-${stamp}`).on(
    "postgres_changes",
    { event: "INSERT", schema: "public", table: "messages", filter: `client_id=eq.${a.clientId}` },
    (event) => realtimeResolve(event.new),
  ).on("system", {}, (event) => console.log(`Realtime system: ${event.status}: ${event.message}`));
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Realtime subscription timed out")), 15000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") { clearTimeout(timeout); resolve(); }
      else if (["CHANNEL_ERROR", "TIMED_OUT"].includes(status)) { clearTimeout(timeout); reject(new Error(`Realtime: ${status}`)); }
    });
  });
  const sent = checked(await a.db.from("messages").insert({ client_id: a.clientId, sender_id: a.id, body: "Integration message" }).select("id").single());
  assert.equal(checked(await coach.db.from("messages").select("id").eq("id", sent.id)).length, 1);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Realtime message delivery timed out")), 15000);
    realtimeMessage.then((message) => {
      clearTimeout(timeout);
      try { assert.equal(message.id, sent.id); resolve(); } catch(error) { reject(error); }
    });
  });
  await coach.db.removeChannel(channel);
  assert.equal(
    checked(await b.db.from("messages").select("*").eq("client_id", a.clientId))
      .length,
    0,
  );
  const path = `${a.clientId}/${crypto.randomUUID()}.pdf`;
  objects.push(path);
  checked(
    await a.db.storage
      .from("coach-private")
      .upload(path, Buffer.from("%PDF-1.4\n% integration test"), {
        contentType: "application/pdf",
      }),
  );
  const file = checked(
    await a.db
      .from("files")
      .insert({
        client_id: a.clientId,
        uploaded_by: a.id,
        path,
        name: "Integration.pdf",
        kind: "pdf",
      })
      .select("id")
      .single(),
  );
  assert.equal(
    checked(await b.db.from("files").select("*").eq("id", file.id)).length,
    0,
  );
  assert.ok(
    (await b.db.storage.from("coach-private").createSignedUrl(path, 60)).error,
  );
  const signed = checked(
    await a.db.storage.from("coach-private").createSignedUrl(path, 60),
  );
  assert.equal((await fetch(signed.signedUrl)).status, 200);
  const publicResponse = await fetch(
    `${url}/storage/v1/object/public/coach-private/${path}`,
  );
  assert.notEqual(publicResponse.status, 200);
  const request = crypto.randomUUID();
  checked(
    await a.db.rpc("reserve_ai_message", {
      p_client_id: a.clientId,
      p_request_id: request,
      p_content: "Integration quota test",
    }),
  );
  assert.ok(
    (
      await b.db.rpc("reserve_ai_message", {
        p_client_id: a.clientId,
        p_request_id: crypto.randomUUID(),
        p_content: "Forbidden",
      })
    ).error,
  );
  const invitationEmail = `fitness-invite-${stamp}@test.invalid`;
  const invite = checked(
    await service.auth.admin.generateLink({
      type: "invite",
      email: invitationEmail,
    }),
  );
  users.push(invite.user.id);
  const invited = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  checked(
    await invited.auth.verifyOtp({
      token_hash: invite.properties.hashed_token,
      type: "invite",
    }),
  );
  checked(await invited.auth.updateUser({ password }));
  const replay = await createClient(url, key, {
    auth: { persistSession: false },
  }).auth.verifyOtp({
    token_hash: invite.properties.hashed_token,
    type: "invite",
  });
  assert.ok(replay.error);
  console.log(
    "Live checks passed: authenticated roles, client isolation, private notes/messages/files, Realtime delivery, signed downloads, AI reservation and one-use invitations.",
  );
} catch (error) {
  console.error(`Live checks failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  for (const connection of connections) await connection.removeAllChannels();
  if (objects.length)
    checked(await service.storage.from("coach-private").remove(objects));
  for (const id of clients)
    checked(await service.from("clients").delete().eq("id", id));
  for (const id of users.reverse())
    checked(await service.auth.admin.deleteUser(id));
  console.log("Temporary test records cleaned up.");
}
